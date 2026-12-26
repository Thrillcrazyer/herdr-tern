// The to-do board over the panes. Each Space has one, also those on other computers: ideas, and what comes of them, on to
// Done. An idea is shaped in a chat that asks with choices (bridge/plan.mjs); its to-dos then stand in Todo, joined by what
// comes after what, and by choices (one of several, or one or more). They show as a flow beside the ideas, where a card's
// stage is its status and doesn't move it. The person starts each: its agent gets a tab in the Space, and the card goes where the agent is: Doing
// while it works, Review / Fix when it stops, Done when the person says so. Only ideas are written by hand.
// The files are data/tern/todo-<space>.md in Herdr's folder; agents and people may edit them too.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, InputState, ScrollHandle, Input, TextareaState, Textarea } from "gpui-base";
import { agents, appHome, checking, exec, focused, home, notify, panes, readTextFile, run, setShared, settings, shared, spaces, theme, window as win, writeTextFile } from "herdr";
import { AGENTS, agentOf, api, here, newKey, openChats, place } from "./api.js";
import { interview } from "./bridge/plan.mjs";
import { brief } from "./bridge/manage.mjs";
import { agreed, nameCards, settle } from "./manager.js";
import { button, glyph, iconButton, mark, spinner, tint } from "./ui.js";
import { send } from "./send.js";
import * as stack from "./stack.js";
import * as copies from "./copies.js";
import { order, setup } from "./setup.js";
import * as t9 from "./todos.js";
import * as past from "./flowlog.js";

const BLOCK = "tern-todo", PANES = "main", PREFS = "tern.board", BAR = 36, HEIGHT = 320, SHEET = 330, IDEAS = 236;
const STAGES = { todo: "To do", doing: "Doing", review: "Review", done: "Done" };
const prefs = () => ({ folded: false, zoomed: false, height: HEIGHT, hideDone: false, runner: "claude", ...(shared(PREFS) ?? {}) });
const save = (v) => setShared(PREFS, { ...prefs(), ...v });
const today = () => t9.dayOf(new Date());
const zoom = () => settings()?.zoom ?? 1;
const read = (text) => t9.whole(t9.parse(text ?? t9.NEW));
const active = () => spaces().find((s) => s.active) ?? null;
const OLD = () => t9.spaceFile(appHome(), null); // the one board there was before each Space had its own
// The categories' colors, on a dark theme and on a light one. Red is last: it is also what a late date wears.
const HUES = [["#60a5fa", "#1d4ed8"], ["#fb923c", "#c2410c"], ["#4ade80", "#15803d"], ["#f472b6", "#be185d"], ["#a78bfa", "#6d28d9"], ["#22d3ee", "#0e7490"], ["#facc15", "#854d0e"], ["#f87171", "#b91c1c"]];
const bright = (c) => { const n = parseInt(/^#([0-9a-f]{6})/i.exec(c ?? "")?.[1] ?? "0", 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 128; };
const hue = (t, tag) => { const at = prefs().colors?.[tag.toLowerCase()]; return at == null ? t.muted : HUES[at % HUES.length][bright(t.background) ? 1 : 0]; };
const plainOf = (c) => t9.meta(c.text).plain || "Untitled";

const curves = new Map();
/** A line of the flow: level and upright by turns, its corners rounded. */
function curve(points, dashed) {
  const id = `${dashed}${points}`;
  if (!curves.has(id)) {
    const b = PathBuilder.stroke(1).move_to(...points[0]);
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i], [px, py] = points[i - 1], end = points[i + 1];
      if (!end) { b.line_to(x, y); break; }
      const near = Math.abs(x - px) + Math.abs(y - py), far = Math.abs(end[0] - x) + Math.abs(end[1] - y), k = Math.min(8, near / 2, far / 2);
      b.line_to(x - Math.sign(x - px) * k, y - Math.sign(y - py) * k).curve_to(x + Math.sign(end[0] - x) * k, y + Math.sign(end[1] - y) * k, x, y);
    }
    if (dashed) b.dash_array([3, 3]);
    if (curves.size > 500) curves.clear();
    curves.set(id, b.build());
  }
  return curves.get(id);
}

/** The arrow at a line's end: an open tip, as thin as the line, a little before the card. */
function arrow(points) {
  const [x, y] = points.at(-1), to = Math.sign(x - points.at(-2)[0]), id = `>${to}${x},${y}`;
  if (!curves.has(id)) curves.set(id, PathBuilder.stroke(1.25).move_to(x - to * 5, y - 3.5).line_to(x, y).line_to(x - to * 5, y + 3.5).build());
  return curves.get(id);
}

export class TodoView {
  constructor(_p, cx) {
    this.width = 900;
    this.space = active()?.id ?? null;
    this.text = null; // the file as last read; null: not there yet
    this.board = read(null);
    this.old = []; // the open cards of the board from before the Spaces had their own
    this.filter = InputState.new({ placeholder: "Filter" });
    this.filter.on("change", (_e, cx) => cx.notify());
    this.draft = null; // {input}: an idea being written
    this.open = null; // the id of the card whose details show
    this.fields = null; // its inputs
    this.scroll = ScrollHandle.new(); // of the ideas
    this.flowing = ScrollHandle.new();
    this.only = null; // the status that is looked for: the others fade
    this.stacks = new Map(); // stack id -> its record, as last read
    this.live = new Map(); // a card's own id -> what its agent or chat is at: starting | working | needs | idle | gone
    this.menu = null; // "old": the list of the old board's cards shows; "archive": that of what was put away
    this.log = null; // what happened on this board: {path, text, events, last} (flowlog.js)
    this.archive = []; // what was put away: [{id, title, n, done}], the latest first
    this.turns = new Map(); // a card's own id -> its agent's `since` when its turns were last counted
    this.sent = new Map(); // card -> "copied" | "starting", for its buttons
    if (checking()) return;
    if (prefs().zoomed) this.zoom(cx, false);
    cx.spawn((cx) => this.load(cx));
    cx.timer.every(300, (cx) => { const o = order(); if (o) this.begun(cx, o); this.turn(cx); const yes = !this.doing && agreed(this.boss()?.key); if (yes) this.carryOut(cx, yes); if (this.over && prefs().zoomed) { const now = this.where(); if (now && now !== this.over) this.zoom(cx, false); } });
    cx.timer.every(1200, (cx) => {
      if (win()?.visible && !this.busy && !this.looking) { this.looking = true; cx.spawn(async (cx) => { try { await this.load(cx); await this.look(cx); await this.follow(cx); await this.record(cx); await this.tidy(cx); await this.inform(cx); } finally { this.looking = false; } }); }
      this.fit(); const minute = Math.floor(Date.now() / 60_000); if (this.minute !== minute) { this.minute = minute; cx.notify(); } // the day, and how long things take
    });
  }

  // ---- the file

  /** Which file, taken once: the person may go to another Space while something is under way. */
  at() { return { space: this.space, path: t9.spaceFile(appHome(), this.space ? { id: this.space } : null) }; }

  /** Another Space is shown: so is its board. */
  turn(cx) {
    const now = active()?.id ?? null;
    if (now === this.space || (now == null && spaces().length)) return;
    this.space = now;
    this.text = null; this.seen = false; this.problem = null; this.board = read(null); this.old = []; this.archive = []; this.log = null;
    this.draft = this.menu = this.sure = null;
    this.close();
    cx.notify();
    cx.spawn((cx) => this.load(cx));
  }

  async load(cx) {
    const { space, path } = this.at();
    let text, old = null;
    try { text = await readTextFile(path); if (space) old = await readTextFile(OLD()); } catch (e) { if (this.space === space && this.problem !== e.message) { this.problem = e.message; cx.notify(); } return; }
    if (this.space !== space) return;
    if (this.problem) { this.problem = null; cx.notify(); }
    if (old !== this.oldText || (old && !this.seen)) { this.oldText = old; const b = old ? t9.parse(old) : null; this.old = b ? b.lanes.flatMap((l, i) => (i === t9.doneLane(b) ? [] : l.cards.filter((c) => !t9.done(c)))) : []; cx.notify(); }
    if (text !== this.text || !this.seen) { this.seen = true; this.take(text); cx.notify(); }
  }

  take(text) {
    this.text = text;
    this.board = read(text);
    const had = prefs().colors ?? {}, colors = t9.colorsFor(had, t9.tagsOf(this.board), HUES.length);
    if (colors !== had) save({ colors });
    if (this.open && !t9.find(this.board, this.open)) this.close();
  }

  /** Changes the file as it is now, not as it was drawn: `edit(board)` returns the card it touched. */
  async change(cx, edit, at = this.at()) {
    // One after another, or two quick clicks would write over each other.
    const turn = (this.busy ?? Promise.resolve()).then(async () => {
      for (let again = 0; ; again++) {
        const was = await readTextFile(at.path), board = read(was), card = edit(board) ?? null, text = (t9.stamp(board, read(was), Date.now()), t9.write(board));
        if (text !== was) try { await writeTextFile(at.path, text, was); } catch (e) { if (again < 2) continue; throw e; }
        const id = this.idOf(text, board, card);
        if (text !== was && this.space === at.space) this.take(text);
        return id;
      }
    });
    const mine = this.busy = turn.then(() => {}, () => {}).then(() => { if (this.busy === mine) this.busy = null; }); // null again, or the file is never looked at anymore
    try { return await turn; } catch (e) { notify({ title: "The to-do file wasn't saved", body: e.message, level: "error" }); return null; }
    finally { cx.notify(); }
  }
  /** Changes the card with this link id, wherever it is by now. */
  relink(cx, id, how, at) { return this.change(cx, (b) => { const c = t9.cardsOf(b).find((x) => t9.link(x).id === id); return c ? how(b, c, t9.find(b, c.id)) : null; }, at); }

  // A card's id is its text, so it is another one after an edit.
  idOf(text, board, card) {
    if (!card) return null;
    for (let i = 0; i < board.lanes.length; i++) { const at = board.lanes[i].cards.indexOf(card); if (at >= 0) return t9.parse(text).lanes[i]?.cards[at]?.id ?? null; }
    return null;
  }

  /** Changes one card, and keeps its details open when they were. */
  edit(cx, id, how) {
    const was = this.open === id;
    cx.spawn(async (cx) => {
      const now = await this.change(cx, (board) => how(board, t9.find(board, id)?.card));
      if (was && now) { this.open = now; cx.notify(); }
    });
  }
  text4(card, change) { card.text = t9.compose({ ...t9.meta(card.text), ...change }); return card; }

  // ---- the block's height: the bar alone, or what the person dragged it to

  tall(cx, px) { const height = Math.round(Math.max(140, px)); this.sized = Date.now(); this.asked = null; save({ height }); run("layout.resize", { id: BLOCK, px: height }); cx.notify(); }

  /** Over the whole main area, as a zoomed pane, and back. The panes only hide, so no terminal changes size.
   *  Going to another tab or space brings them back. */
  zoom(cx, on) {
    this.over = on ? this.where() : null;
    this.asked = null; this.settled = false; this.sized = Date.now();
    save(on ? { zoomed: true, folded: false } : { zoomed: false });
    run(on ? "layout.hide" : "layout.show", { id: PANES });
    run("layout.resize", on ? { id: BLOCK, weight: 1 } : { id: BLOCK, px: this.wanted() });
    cx.notify();
  }
  where() { const f = focused(); return f ? `${f.space}/${f.tab}` : null; }

  // Taller while a card's details show, which need the room.
  wanted() { const p = prefs(); return p.folded ? BAR : Math.max(this.open ? (this.cal ? 510 : 420) : 140, p.height); }
  fit() {
    if (prefs().zoomed) return;
    const want = this.wanted(), now = this.height;
    if (now == null || Math.abs(now - want) < 3 || this.asked === `${want}/${Math.round(now)}`) return;
    this.asked = `${want}/${Math.round(now)}`;
    run("layout.resize", { id: BLOCK, px: want });
  }
  fold(cx, folded) { if (prefs().zoomed) this.zoom(cx, false); save({ folded }); this.asked = null; this.sized = Date.now(); run("layout.resize", { id: BLOCK, px: this.wanted() }); cx.notify(); }
  resized(s, cx) {
    this.width = s.width / zoom(); this.height = s.height / zoom();
    const p = prefs();
    if (!p.folded && !p.zoomed && !this.open && this.height >= 120 && Math.abs(this.height - p.height) > 3 && this.settled && Date.now() - (this.sized ?? 0) > 1000) save({ height: Math.round(this.height) });
    if (Math.abs(this.height - this.wanted()) < 3) this.settled = true;
    cx.notify();
  }

  // ---- what happened: each card's way through the lanes is written down as it goes

  /** Writes down which cards are in another phase than the log says, whoever moved them. */
  async record(cx) {
    const at = this.at(), text = this.text, path = past.logFile(at.path), now = Date.now(), since = (c) => this.agentAt(c)?.since ?? null;
    if (!at.space || text == null) return; // a file that isn't there says nothing about its cards
    const look = async () => { const was = await readTextFile(path), events = past.parse(was); return { path, text: was, events, last: past.lastOf(events) }; };
    try {
      let log = this.log?.path === path ? this.log : await look();
      if (past.changes(this.board, this.live, log.last, now, since).length) {
        log = await look(); // another window may have written it
        if (this.space !== at.space || this.text !== text) return; // the next look sees it
        const more = past.changes(this.board, this.live, log.last, now, since);
        if (more.length) {
          let had = log.text ?? "";
          if (had && !had.endsWith("\n")) had += "\n";
          if (had.length > past.LIMIT) { await writeTextFile(path.replace(/\.jsonl$/, `-${now}.jsonl`), had, null); had = past.write(past.recent(log.events, this.board)); }
          const next = had + past.write(more), events = past.parse(next);
          await writeTextFile(path, next, log.text);
          log = { path, text: next, events, last: past.lastOf(events) };
        }
      }
      this.unlogged = 0;
      if (this.space !== at.space || this.log === log) return;
      this.log = log;
      cx.notify();
    } catch (e) { // once can be another window's write; the next look tries again
      this.unlogged = (this.unlogged ?? 0) + 1;
      if (this.unlogged === 5) notify({ title: "The board's history isn't being written", body: e.message, level: "warning" });
    }
  }

  // ---- what is finished or old leaves the board; it can be brought back

  shelf(at = this.at()) { return { space: "archive", path: at.path.replace(/\.md$/, "-archive.md") }; }

  async tidy(cx) {
    const at = this.at();
    if (!at.space || this.space !== at.space) return;
    if (t9.unstamped(this.board)) await this.change(cx, () => null, at); // counted from now on
    const busy = (c) => c.id === this.open || ["working", "starting", "needs"].includes(this.live.get(t9.link(c).id)) && t9.kindOf(this.board.lanes[t9.find(this.board, c.id).lane]) === "doing";
    for (const { idea, why } of t9.toArchive(this.board, Date.now(), busy)) {
      const { id } = t9.link(idea), from = this.board;
      // First into the archive, then off the board: if the second fails it is in both, never in none.
      if (await this.change(cx, (b) => (t9.carry(from, id, b), idea), this.shelf(at)) == null && !(await this.kept(at, id))) return;
      const gone = t9.partsOf(from, idea).map((c) => t9.link(c).copy).filter(Boolean), on = active()?.machine ?? null;
      await this.change(cx, (b) => { t9.drop(b, id); return null; }, at);
      for (const c of gone) try { await copies.away((args) => this.git(args, on), c); } catch {} // it stays then, with its branch
      notify({ title: why === "finished" ? "Finished and put away" : "Put away: nothing happened to it for two weeks", body: plainOf(idea), level: "success" });
    }
  }
  async kept(at, id) { try { return t9.cardsOf(read(await readTextFile(this.shelf(at).path))).some((c) => t9.link(c).id === id); } catch { return false; } }

  openArchive(cx) {
    if (this.menu === "archive") { this.menu = null; return cx.notify(); }
    const at = this.at();
    cx.spawn(async (cx) => {
      try { const b = read(await readTextFile(this.shelf(at).path)); this.archive = b.lanes[t9.laneOf(b, "idea")].cards.map((c) => { const parts = t9.partsOf(b, c); return { id: t9.link(c).id, title: plainOf(c), n: parts.length, done: parts.filter((x) => t9.done(x)).length }; }).reverse(); } catch (e) { return notify({ title: "The archive can't be read", body: e.message, level: "error" }); }
      if (this.space !== at.space) return;
      this.menu = "archive";
      if (prefs().folded) this.fold(cx, false);
      cx.notify();
    });
  }

  /** Back onto the board, where it stays until the person deletes it. */
  bringBack(cx, id) {
    const at = this.at();
    this.menu = null;
    cx.spawn(async (cx) => {
      try {
        const b = read(await readTextFile(this.shelf(at).path));
        if (!await this.change(cx, (to) => { t9.carry(b, id, to, { keep: 1 }); return t9.cardsOf(to).find((c) => t9.link(c).id === id); }, at)) return;
        await this.change(cx, (x) => { t9.drop(x, id); return null; }, this.shelf(at));
      } catch (e) { notify({ title: "It didn't come back", body: e.message, level: "error" }); }
    });
    cx.notify();
  }

  // ---- writing ideas; everything else comes from them

  /** `into`: the id of the idea whose process it is to be added to; it is planned at once then. */
  start(cx, into = null) {
    const input = InputState.new({ placeholder: into ? "What to add to it" : "An idea  #category" }), draft = { input, into };
    const put = (cx, next) => {
      if (this.draft !== draft) return;
      const text = t9.typed(input.value(), today());
      this.draft = null;
      if (text) cx.spawn(async (cx) => { const made = await this.change(cx, (b) => { const c = t9.add(b, t9.laneOf(b, "idea"), text); return into ? t9.setLink(c, { into }) : c; }); if (made && into && next) this.shape(cx, made); });
      if (text && next && !into) this.start(cx);
      cx.notify();
    };
    input.on("submit", (_e, cx) => put(cx, true));
    input.on("blur", (_e, cx) => put(cx, false));
    this.draft = draft;
    if (prefs().folded) this.fold(cx, false);
    cx.notify();
    input.focus();
    cx.timer.after(60, () => this.scroll.scroll_to_item(0));
  }

  /** A card of the old board becomes an idea of this Space. */
  adopt(cx, id) {
    const at = this.at(), c = this.old.find((x) => x.id === id);
    if (!c) return;
    cx.spawn(async (cx) => {
      if (!await this.change(cx, (b) => { const made = t9.add(b, t9.laneOf(b, "idea"), c.text); made.body = [...c.body]; return made; }, at)) return;
      try { const was = await readTextFile(OLD()), b = t9.parse(was); t9.remove(b, id); await writeTextFile(OLD(), t9.write(b), was); } catch (e) { notify({ title: "It is still on the old board too", body: e.message, level: "warning" }); }
      await this.load(cx);
      if (!this.old.length) this.menu = null;
      cx.notify();
    });
  }

  close() { this.open = null; this.fields = null; this.cal = null; this.sized = Date.now(); this.settled = false; this.fit(); }
  show(cx, card) {
    if (this.open === card.id) { this.close(); return cx.notify(); }
    this.open = card.id;
    this.cal = null;
    const f = this.fields = { title: InputState.new({ value: t9.meta(card.text).plain }), tag: InputState.new({ placeholder: "#category" }), due: InputState.new({ placeholder: "YYYY-MM-DD", value: t9.meta(card.text).due ?? "" }), sub: InputState.new({ placeholder: "Add a subtask" }), notes: TextareaState.new({ placeholder: "Notes", value: t9.notes(card) }), fix: TextareaState.new({ placeholder: "What should it do as well, or differently?" }) };
    f.notes.set_auto_grow(2, 6); f.fix.set_auto_grow(2, 5);
    const id = () => (this.fields === f ? this.open : null);
    const title = (_e, cx) => {
      const v = t9.typed(f.title.value(), today()), now = id() && t9.find(this.board, id());
      if (!now || !v || v === t9.meta(now.card.text).plain) return;
      const m = t9.meta(v);
      this.edit(cx, id(), (_b, c) => { if (!c) return null; const old = t9.meta(c.text); return this.text4(c, { plain: m.plain || old.plain, tags: [...new Set([...old.tags, ...m.tags])], due: m.due ?? old.due }); });
      if (m.plain !== v) f.title.set_value(m.plain);
    };
    f.title.on("submit", title); f.title.on("blur", title);
    f.tag.on("submit", (_e, cx) => { const v = t9.tagOf(f.tag.value()); f.tag.set_value(""); if (v && !/^\d+$/.test(v)) this.tag(cx, id(), v); });
    const due = (_e, cx) => {
      const v = f.due.value().trim(), now = id() && t9.find(this.board, id());
      if (!now) return;
      const day = v ? t9.dayFrom(v.replace(/^@/, ""), today()) : null, old = t9.meta(now.card.text).due;
      if (v && !day) return f.due.set_value(old ?? "");
      if (day !== old) this.due(cx, id(), day);
    };
    f.due.on("submit", due); f.due.on("blur", due);
    f.sub.on("submit", (_e, cx) => { const v = f.sub.value().trim(); f.sub.set_value(""); if (v) this.edit(cx, id(), (_b, c) => c && t9.addSub(c, v)); });
    f.notes.on("blur", (_e, cx) => { const now = id() && t9.find(this.board, id()); if (now && f.notes.value().trim() !== t9.notes(now.card)) this.edit(cx, id(), (_b, c) => c && t9.setNotes(c, f.notes.value())); });
    this.sized = Date.now(); this.fit();
    cx.notify();
  }
  tag(cx, id, tag) { this.edit(cx, id, (_b, c) => c && this.text4(c, { tags: [...new Set([...t9.meta(c.text).tags, tag])] })); }
  due(cx, id, due) { this.fields?.due.set_value(due ?? ""); this.edit(cx, id, (_b, c) => c && this.text4(c, { due })); }

  // ---- a card's stack: design, tidy, build, check (stack.js)

  async look(cx) {
    const cards = this.board.lanes.flatMap((l) => l.cards), ids = cards.map(t9.stackOf).filter(Boolean);
    let news = false;
    for (const id of ids) {
      const was = this.stacks.get(id), r = await stack.load(id);
      if (!r) continue;
      if (was && JSON.stringify(was.r) === JSON.stringify(r) && was.tone === stack.told(r).tone) continue;
      news = true;
      this.stacks.set(id, { r, tone: stack.told(r).tone });
      const c = cards.find((x) => t9.stackOf(x) === id), f = c && t9.find(this.board, c.id);
      if (r.state === "done" && f && !t9.link(c).run && t9.kindOf(this.board.lanes[f.lane]) === "doing") await this.change(cx, (b) => t9.move(b, c.id, t9.laneOf(b, "review"), 0));
      if (was && was.r.state !== "done" && r.state === "done") notify({ title: "Stack done", body: r.title, level: "success", action: stack.paneOf(r) ? { name: "pane.focus", args: { pane: stack.paneOf(r) } } : undefined });
    }
    for (const id of this.stacks.keys()) if (!ids.includes(id)) this.stacks.delete(id);
    if (news) cx.notify();
  }

  records() { return [...this.stacks.values()].map((x) => x.r); }

  /** To its agent; a stack that isn't running goes on where it was. */
  visit(id) {
    const r = this.stacks.get(id)?.r, pane = r && stack.paneOf(r);
    if (pane) return run("pane.focus", { pane });
    if (r && !(Date.now() - (this.reopened ?? 0) < 5000)) { this.reopened = Date.now(); stack.open(id, r.title); }
  }

  /** Stage 0: the dialog (setup.js) asks for the machine, the folder, the agent and the details. */
  begin(cx, id) {
    cx.spawn(async (cx) => {
      const c = await this.fresh(cx, id), had = c && t9.stackOf(c);
      if (!c) return;
      if (had && this.stacks.has(had)) return this.visit(had);
      setup({ card: c.id, title: t9.meta(c.text).plain, notes: t9.notes(c), subs: t9.subs(c).filter((s) => !s.done).length, agent: prefs().stackAgent ?? prefs().runner, records: this.records(), ...stack.placeNow(this.records(), prefs().stackAt ?? null) });
    });
  }

  /** The dialog is done: keeps the details, and starts when it says so. */
  begun(cx, o) {
    cx.spawn(async (cx) => {
      try {
        const card = await this.fresh(cx, o.card), was = card && this.open === card.id;
        if (!card) throw new Error("The card has changed or is gone. Its details are on the clipboard.");
        const own = o.start ? stack.newId() : null, title = t9.meta(card.text).plain || "Untitled";
        if (own) {
          save({ stackAgent: o.agent, stackAt: { machine: o.machine, folder: o.folder } });
          await stack.create(own, { title, card: t9.order(this.board, t9.setNotes({ ...card, body: [...card.body] }, o.notes)), machine: o.machine, folder: o.folder, agent: o.agent });
        }
        const now = await this.change(cx, (b) => {
          const f = t9.find(b, card.id), doing = t9.laneOf(b, "doing");
          if (!f) return null;
          t9.setNotes(f.card, o.notes);
          if (own) t9.setStack(f.card, own);
          return own && doing !== f.lane ? t9.move(b, card.id, doing, 0) : f.card;
        });
        if (was) { this.close(); const f = now && t9.find(this.board, now); if (f) this.show(cx, f.card); }
        if (!now || !own) return;
        await this.look(cx);
        stack.open(own, title);
      } catch (e) { if (o.notes.trim()) cx.write_to_clipboard(o.notes); notify({ title: o.start ? "The stack didn't start" : "The details weren't saved", body: e.message, level: "error" }); }
      finally { cx.notify(); }
    });
  }

  badge(t, id) {
    const r = this.stacks.get(id)?.r;
    if (!r) return null;
    const s = stack.told(r), ink = { working: t.working, needs: t.blocked, done: t.ansi2, paused: t.muted }[s.tone];
    return h_flex().id(`stack-${id}`).h(16).max_w_full().min_w(0).px(6).gap(4).items_center().rounded(8).text_size(10).cursor_pointer().bg(tint(ink, "26")).text_color(ink).hover((x) => x.opacity(0.8))
      .tooltip({ working: "At work: click to look", needs: "It needs you: click to go there", done: "Finished: click for its last agent", paused: "Not running: click to go on" }[s.tone])
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.visit(id); })
      .child(s.tone === "working" ? spinner(ink, 9) : glyph(s.tone === "done" ? "check" : "stack", 10, ink)).child(div().min_w(0).truncate().child(s.tone === "needs" ? `${s.text} · needs you` : s.text));
  }

  // ---- an idea becomes to-dos: a chat asks, the person chooses and says yes, and the board makes the cards

  /** Opens the chat that shapes an idea, or goes to it. */
  shape(cx, id) {
    const at = this.at(), spot = here(), agent = prefs().runner;
    if (this.sent.get(id)) return;
    this.flag(cx, id, "starting");
    cx.spawn(async (cx) => {
      try {
        // Every card gets its id, so that the plan can name it.
        await this.change(cx, (b) => { for (const c of t9.cardsOf(b)) if (!t9.link(c).id) t9.setLink(c, {}); return t9.find(b, id)?.card; }, at);
        const card = await this.fresh(cx, id), chat = card && t9.link(card).chat, open = chat && openChats().find((c) => c.key === chat);
        if (!card) return;
        if (open) return run("pane.focus", { pane: open.pane });
        if (prefs().zoomed) this.zoom(cx, false);
        // A chat can't run on another Windows computer: it runs here then, and reads there through hc.
        const away = spot.machine && (await exec("cmd", ["/c", "ver"], { on: spot.machine, timeout: 15_000 }).catch(() => null))?.code === 0;
        const to = away ? { cwd: home(), machine: null } : spot, key = newKey();
        const text = interview({ idea: plainOf(card), notes: t9.notes(card), board: t9.told(this.board, card), into: this.goes(card), there: away ? { machine: spot.machine, folder: spot.cwd } : null });
        await api("open", { key, agent, cwd: to.cwd, machine: to.machine, title: `Idea: ${plainOf(card).slice(0, 60)}` });
        await api("prompt", { key, text });
        await this.change(cx, (b) => { const f = t9.find(b, card.id); return f && t9.setLink(f.card, { chat: key, at: Date.now() }); }, at);
        place("right", { view: "chat", agent, cwd: to.cwd, ...(to.machine ? { machine: to.machine } : {}), key }, "Idea");
      } catch (e) { notify({ title: "The idea's chat didn't open", body: e.message, level: "error" }); }
      finally { this.flag(cx, id, null); }
    });
  }

  /** What the choices make of the shown board, worked out once for it. */
  fates() { if (this.fated?.board !== this.board) this.fated = { board: this.board, is: t9.fates(this.board) }; return this.fated.is; }

  /** The name of the process an idea is to be added to. */
  goes(card) { const { into } = t9.link(card), o = into && t9.cardsOf(this.board).find((c) => t9.link(c).id === into); return o ? plainOf(o) : null; }

  /** The person takes an option of a choice, or gives it back. */
  choose(cx, gate, n) {
    cx.spawn((cx) => this.change(cx, (b) => { const x = t9.choose(b, gate.id, n); if (typeof x === "string") { notify({ title: "It stays as it is", body: x, level: "warning" }); return null; } return x; }));
  }

  // ---- a to-do is done: its agent gets a tab in this Space

  launch(cx, id, fix = null) {
    cx.spawn(async (cx) => { try { await this.launched(cx, id, fix); } catch (e) { notify({ title: fix ? "It wasn't sent" : "It didn't start", body: e.message, level: "error" }); } });
  }

  /** `fix`: what its agent is asked on top of the task. It goes to the same agent while that is there. */
  /** The agent of the to-do before, when it can go on with this one: it is there, has nothing to do, is the kind that is
   *  picked and stands in this folder. {card, tab, address, pane, turn}, or null: then a new one starts. */
  async heir(card, agent, spot) {
    const last = t9.heirOf(this.board, card), a = last && this.agentAt(last), same = (x) => String(x ?? "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
    if (!a || !["idle", "done"].includes(a.status)) return null;
    try {
      const x = JSON.parse((await exec("hc", ["ls", "--json"], { timeout: 15_000 })).stdout).terminals.find((y) => y.address === a.address);
      if (!x || !(x.turn > 0) || x.agent !== { claude: "claude-code", codex: "codex", agy: "antigravity" }[agent] || !["idle", "done"].includes(x.status) || (spot.cwd && same(x.cwd) !== same(spot.cwd))) return null;
      return { card: last, tab: t9.link(last).run, address: a.address, pane: a.pane, turn: x.turn };
    } catch { return null; }
  }

  async launched(cx, id, fix = null, { beside = false, still = false } = {}) {
    const at = this.at(), space = active(), spot = here(), agent = prefs().runner;
    if (this.sent.get(id) || !space) throw new Error("It is starting already");
    this.flag(cx, id, "starting");
    try {
      let card = await this.fresh(cx, id);
      if (!card) throw new Error("The card is gone");
      const wait = t9.waits(this.board, card);
      const fate = this.fates(), open = fate.open(card);
      if (!fix && fate.left(card)) throw new Error("It is left out: another option was taken");
      if (!fix && open) throw new Error(`First choose: ${open.question}`);
      if (wait.length && !fix) throw new Error(`It comes after: ${wait.map(plainOf).join(", ")}`);
      // Beside others it works in a copy of the code of its own, so that they can't get in each other's way.
      const doing = this.board.lanes[t9.laneOf(this.board, "doing")].cards.some((c) => c.id !== card.id && t9.link(c).run && this.live.get(t9.link(c).id) !== "gone");
      if (!t9.link(card).copy && !t9.link(card).run && (beside || doing) && spot.cwd) {
        const copy = await this.split_(card, spot), at_ = copy && await this.change(cx, (b) => { const f = t9.find(b, card.id); return f && t9.setLink(f.card, { copy }); }, at);
        if (copy) { card = at_ && t9.find(this.board, at_)?.card; if (!card) throw new Error("The card changed: start it again"); }
      }
      const { copy } = t9.link(card);
      const own = t9.link(card).id ?? t9.newId(), there = this.agentAt(card), was = t9.link(card).run, next = fix ? null : await this.heir(card, agent, spot);
      const go = (tab, turn = 0) => this.change(cx, (b) => { const mine = t9.link(card).id && t9.cardsOf(b).find((c) => t9.link(c).id === t9.link(card).id), f = t9.find(b, mine?.id ?? card.id); if (!f) return null; t9.setLink(f.card, { id: own, run: tab, did: null, at: Date.now(), turn: tab === was ? t9.link(f.card).turn : turn }); if (fix) t9.setAsked(f.card, [...t9.asked(f.card), { at: Date.now(), turn: tab === was ? 0 : 1, run: tab, text: fix }]); return t9.move(b, card.id, t9.laneOf(b, "doing"), 0); }, at);
      if (prefs().zoomed) this.zoom(cx, false);
      if (fix && there) {
        await send(there.address, fix);
        await go(was);
        if (!still) run("pane.focus", { pane: there.pane });
      } else if (next && await this.pass(cx, next, null, at)) {
        // The tab is this card's from here on. The one before lets go of it first, or it would be taken for at work again.
        const last = t9.link(next.card).id;
        try { await send(next.address, t9.order(this.board, card, null, next.card)); } catch (e) { await this.pass(cx, next, next.tab, at); throw e; }
        this.live.delete(last); this.turns.delete(last);
        await go(next.tab, next.turn + 1);
        if (!still) run("pane.focus", { pane: next.pane });
      } else {
        const text = t9.order(this.board, card, fix), had = new Set(space.tabs.map((x) => x.id));
        run("tab.new", { space: space.id, name: plainOf(card).slice(0, 28), argv: agent === "agy" ? ["agy", "--prompt-interactive"] : [agent], task: text, ...(copy || spot.cwd ? { folder: copy ? copies.inside(copy) : spot.cwd } : {}), ...(still ? { focus: false } : {}) });
        let tab = null;
        for (let i = 0; i < 60 && !tab; i++) { await cx.sleep(250); tab = spaces().find((s) => s.id === space.id)?.tabs.find((x) => !had.has(x.id))?.id ?? null; }
        if (!tab) throw new Error(`No tab came up${space.machine ? ` on ${space.machine}` : ""}. Is ${agentOf(agent).name} installed there?`);
        await go(tab);
      }
      this.live.set(own, "starting");
    } finally { this.flag(cx, id, null); }
  }

  /** A finished card gives its tab away, or gets it back (`to`). Null: it isn't its own anymore. */
  pass(cx, { card, tab }, to, at) { return this.relink(cx, t9.link(card).id, (_b, c) => (t9.link(c).run === (to ? null : tab) ? t9.setLink(c, { run: to }) : null), at); }

  git(args, on = active()?.machine ?? null) { return exec("git", args, { on, timeout: 300_000 }); }

  /** A copy of the code for a card, or null where there is no git. */
  async split_(card, spot) {
    const on = spot.machine ?? null, git = (args) => this.git(args, on), at = await copies.repo(git, spot.cwd);
    if (!at) return null;
    const said = async (c, a) => { try { const r = await exec(c, a, { on, timeout: 20_000 }); return r.code === 0 ? r.stdout.trim() : ""; } catch { return ""; } };
    const base = await stack.trees(), top = /^~/.test(base) ? (on ? (await said("sh", ["-c", 'printf %s "$HOME"'])) || (await said("cmd", ["/c", "echo %USERPROFILE%"])) : home()) : "";
    if (/^~/.test(base) && !top) throw new Error(`Can't tell the home folder on ${on}`);
    const name = `${t9.link(card).id ?? "card"}-${Date.now().toString(36).slice(-4)}`;
    return copies.make(git, at, `${base.replace(/^~/, top)}/${at.root.split(/[\\/]/).pop()}/todo-${name}`.replaceAll("\\", "/"), `todo/${name}`);
  }

  /** Everything that can begin now, side by side. */
  startAll(cx, idea) {
    const list = t9.ready(this.board, idea).map((c) => c.id), space = this.space;
    if (this.many) return;
    this.many = true; cx.notify();
    cx.spawn(async (cx) => {
      let n = 0;
      // Every card gets its name first: positions in the file change as cards go to Doing.
      try {
        await this.change(cx, (b) => { for (const c of t9.cardsOf(b)) if (!t9.link(c).id) t9.setLink(c, {}); return null; });
        const own = list.map((x) => t9.find(this.board, x)?.card).filter(Boolean).map((c) => t9.link(c).id);
        for (const x of own) {
          if (this.space !== space) break;
          const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === x);
          if (c) try { await this.launched(cx, c.id, null, { beside: own.length > 1, still: true }); n++; } catch (e) { notify({ title: `It didn't start: ${plainOf(c)}`, body: e.message, level: "error" }); }
        }
        if (n > 1) notify({ title: `${n} started side by side`, body: "Each in a tab, and with git in a copy of the code of its own", level: "success" });
      } finally { this.many = false; cx.notify(); }
    });
  }

  /** It is good: what was made in a copy is brought over to the folder, one after another; then it is done. */
  async finish(cx, id) {
    const at = this.at(), card = await this.fresh(cx, id), { copy, id: own } = card ? t9.link(card) : {};
    if (!card) throw new Error("The card is gone");
    if (!copy) return this.change(cx, (b) => t9.move(b, card.id, t9.laneOf(b, "done"), 0), at);
    const on = active()?.machine ?? null, turn = (this.joining ?? Promise.resolve()).catch(() => {}).then(() => copies.bring((args) => this.git(args, on), copy, plainOf(card)));
    this.joining = turn;
    this.flag(cx, id, "starting");
    try {
      const r = await turn;
      await this.relink(cx, own, (b, c) => { t9.setLink(c, { copy: { ...copy, base: r.base } }); return r.conflicts ? c : t9.move(b, c.id, t9.laneOf(b, "done"), 0); }, at);
      if (!r.conflicts) return true;
    // Its own agent knows what it meant: it settles what both changed.
      this.flag(cx, id, null);
      const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === own);
      if (c) await this.launched(cx, c.id, `The folder has changed since in the same places. Both versions are marked with conflict markers now, in: ${r.conflicts.slice(0, 20).join(", ")}. Settle them so that both changes hold, take the markers out, check it, and leave the merge itself to me.`, { still: true });
      notify({ title: "Two to-dos changed the same places", body: `Its agent joins them now, then it comes back to Review: ${plainOf(card)}`, level: "warning" });
      return false;
    } finally { this.flag(cx, id, null); }
  }

  /** The agent in a card's tab. */
  agentAt(card) { const { run: tab } = t9.link(card); return tab ? agents().find((a) => a.tab === tab) ?? null : null; }

  /** To the card's agent, or to the chat of its idea. */
  goTo(cx, card) {
    const l = t9.link(card), pane = l.chat ? openChats().find((c) => c.key === l.chat)?.pane : this.agentAt(card)?.pane ?? panes().find((p) => p.tab === l.run)?.pane;
    if (pane) return run("pane.focus", { pane });
    // The chat's pane was closed: it goes on where it was.
    if (l.chat) cx.spawn(async () => { try { const r = await api("plan", { key: l.chat }); if (r.agent) place("right", { view: "chat", agent: r.agent, cwd: r.cwd, ...(r.machine ? { machine: r.machine } : {}), key: l.chat }, "Idea"); } catch (e) { notify({ title: "The chat didn't open", body: e.message, level: "error" }); } });
  }

  /** Cards go where their agents are, and a chat that ended with a plan becomes cards. */
  async follow(cx) {
    const at = this.at(), had = JSON.stringify([...this.live]);
    if (!spaces().some((s) => s.id === at.space)) return;
    for (const lane of this.board.lanes) {
      const kind = t9.kindOf(lane);
      for (const c of [...lane.cards]) {
        const l = t9.link(c);
        if (kind === "idea" && l.chat) { await this.hear(cx, c, l, at); continue; }
        if (!l.run || !["doing", "review", "done"].includes(kind)) continue;
        const a = this.agentAt(c), asks = /^\[ . \] Action Required\b/.test(a?.title ?? ""), young = Date.now() - l.at < 20_000;
        const now = !a ? (young ? "starting" : panes().some((p) => p.tab === l.run) ? "quiet" : "gone") : asks || a.status === "blocked" ? "needs" : a.status === "working" ? "working" : kind !== "doing" || l.did || a.status === "done" || (a.since ?? 0) > l.at + 60_000 ? "idle" : Date.now() - l.at < 30_000 ? "starting" : "needs"; // still nothing: it may ask to be signed in
        // Kept with the card, so that one that waits before its first step isn't taken for finished, also after a restart.
        if (now === "working" && !l.did) await this.relink(cx, l.id, (_b, card) => t9.setLink(card, { did: 1 }), at);
        this.live.set(l.id, now);
        if (a && now !== "starting" && this.turns.get(l.id) !== a.since) { this.turns.set(l.id, a.since); await this.recount(cx, c, a, at); if (now !== "working") await this.harvest(cx, c, a, at); }
        if (now === "idle" && kind === "doing") {
          await this.relink(cx, l.id, (b, card, f) => (t9.kindOf(b.lanes[f.lane]) === "doing" ? t9.move(b, card.id, t9.laneOf(b, "review"), 0) : null), at);
          notify({ title: "Ready to look at", body: plainOf(c), level: "success", action: { name: "pane.focus", args: { pane: a.pane } } });
        } else if (now === "working" && kind !== "doing") await this.relink(cx, l.id, (b, card, f) => (t9.kindOf(b.lanes[f.lane]) !== "doing" ? t9.move(b, card.id, t9.laneOf(b, "doing"), 0) : null), at);
      }
    }
    if (JSON.stringify([...this.live]) !== had) cx.notify();
  }

  /** What its agent was asked since, also right in its terminal, is kept on the card. */
  async recount(cx, card, a, at) {
    try {
      const { terminals } = JSON.parse((await exec("hc", ["ls", "--json"], { timeout: 15_000 })).stdout), turn = terminals.find((x) => x.address === a.address)?.turn ?? 0;
      if (turn <= t9.turnOf(card)) return;
      const typed = t9.promptsIn((await exec("hc", ["read", "--lines", "400", a.address], { timeout: 15_000 })).stdout);
      await this.relink(cx, t9.link(card).id, (_b, c) => t9.count(c, turn, typed, Date.now()), at);
    } catch {} // the computer is out of reach: the next change counts them
  }

  /** What it says it did stays on its card, for the to-dos after it; what came up while it worked goes into its process. */
  async harvest(cx, card, a, at) {
    let list = [], got = null, did = null;
    try { const screen = (await exec("hc", ["read", "--lines", "300", a.address], { timeout: 15_000 })).stdout; list = t9.foundIn(screen); did = t9.didIn(screen); } catch {}
    if (did) await this.relink(cx, t9.link(card).id, (b, c) => t9.tell(b, c, did), at);
    if (!list.length) return;
    await this.relink(cx, t9.link(card).id, (b, c) => { got = t9.grow(b, c, list); return got && c; }, at);
    const n = got?.made.length ?? 0, said = [n && `${n} new to-do${n === 1 ? "" : "s"}: ${got.made.map(plainOf).join(", ")}`, got?.noted && `${got.noted} changed`, got?.skipped && `${got.skipped} may not be needed anymore`].filter(Boolean);
    if (said.length) notify({ title: `Came up in "${plainOf(card)}"`, body: said.join(" · "), level: "info" });
  }

  /** Something asked of an agent that is work of its own: an idea, related to the card it came up in. */
  split(cx, id, text) {
    cx.spawn((cx) => this.change(cx, (b) => {
      const f = t9.find(b, id); if (!f || !text) return null;
      if (!t9.link(f.card).id) t9.setLink(f.card, {});
      t9.setLink(t9.add(b, t9.laneOf(b, "idea"), t9.typed(text, today())), { near: [t9.link(f.card).id] });
      return f.card;
    }).then((x) => x && notify({ title: "Written down as an idea", body: text, level: "success" })));
  }

  // ---- the manager: a chat that knows this board, and changes it through what the person agrees to

  boss() { return prefs().bosses?.[this.space] ?? null; }

  openBoss(cx) {
    const at = this.at(), space = active(), spot = here(), had = this.boss();
    if (!space || this.hiring) return;
    this.hiring = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const open = had && openChats().find((c) => c.key === had.key);
        if (open) return run("pane.focus", { pane: open.pane });
        if (prefs().zoomed) this.zoom(cx, false);
        const r = had ? await api("plan", { key: had.key }).catch(() => null) : null;
        if (r?.agent && r.state !== "failed") return place("right", { view: "chat", agent: r.agent, cwd: r.cwd, key: had.key }, "Manager");
        // It runs on this computer, where the board is, also for a Space on another one.
        const key = newKey(), agent = prefs().runner, cwd = space.machine ? home() : spot.cwd;
        save({ bosses: { ...prefs().bosses, [at.space]: { key, folder: spot.cwd } } });
        await this.inform(cx);
        await api("open", { key, agent, cwd, title: `Manager: ${space.name}` });
        await api("prompt", { key, text: brief({ space: space.name, file: this.nowFile(at), folder: spot.cwd, there: space.machine }) });
        place("right", { view: "chat", agent, cwd, key }, "Manager");
      } catch (e) { notify({ title: "The manager didn't open", body: e.message, level: "error" }); }
      finally { this.hiring = false; cx.notify(); }
    });
  }

  nowFile(at = this.at()) { return at.path.replace(/\.md$/, "-now.md"); }

  /** Writes down for the manager what is going on, whenever that changed. */
  async inform(cx) {
    const at = this.at(), boss = this.boss(), space = active();
    if (!boss || !space || space.id !== at.space || !this.seen) return;
    // The manager names the cards by their ids.
    if (t9.cardsOf(this.board).some((c) => !t9.link(c).id)) { await this.change(cx, (b) => { for (const c of t9.cardsOf(b)) if (!t9.link(c).id) t9.setLink(c, {}); return null; }, at); if (this.space !== at.space) return; }
    nameCards(Object.fromEntries(t9.cardsOf(this.board).flatMap((c) => [[t9.link(c).id, plainOf(c)], ...t9.gates(c).map((g) => [g.id, g.question])]).filter(([id]) => id)));
    const text = t9.report(this.board, { space: space.name, machine: space.machine, folder: boss.folder }, (c) => {
      const l = t9.link(c), a = this.agentAt(c), now = { working: "is working", needs: "waits for the person's answer", quiet: "did not begin, or asks something first", idle: "finished its turn", gone: "is gone", starting: "is starting" }[this.live.get(l.id)];
      return l.chat || l.run ? { address: a?.address, agent: a?.program?.name ?? "", now: l.chat ? now?.replace("is working", "is thinking") : now } : null;
    });
    if (this.told?.path === at.path && this.told.text === text) return;
    const file = this.nowFile(at), was = await readTextFile(file).catch(() => null);
    try { if (was !== text) await writeTextFile(file, text, was); this.told = { path: at.path, text }; } catch {} // the next round writes it
  }

  /** Does what the person agreed to, one after another, and says what came of each. */
  carryOut(cx, { id, actions }) {
    const at = this.at();
    this.doing = true;
    cx.spawn(async (cx) => {
      const said = [];
      // The cards without a name of their own can't be meant.
      const card = (x) => { if (this.space !== at.space) throw new Error("Another Space is shown now"); const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === x); if (!c) throw new Error("The card is gone"); return { c, kind: t9.kindOf(this.board.lanes[t9.find(this.board, c.id).lane]) }; };
      const only = (kind, ...ok) => { if (!ok.includes(kind)) throw new Error(`Not possible in ${this.board.lanes[t9.laneOf(this.board, kind)].title}`); };
      for (const a of actions) {
        if (!a) { said.push(null); continue; }
        try {
          if (a.do === "idea") {
            const made = await this.change(cx, (b) => { const c = t9.add(b, t9.laneOf(b, "idea"), t9.typed(a.title, today())); if (a.notes) t9.setNotes(c, a.notes); return t9.setLink(c, a.into ? { into: a.into } : {}); }, at);
            if (!made) throw new Error("It wasn't saved");
            if (a.plan) this.shape(cx, made);
          } else if (a.do === "choose") {
            let why = null;
            if (!await this.change(cx, (b) => { const x = t9.take(b, a.card, a.options); if (typeof x === "string") { why = x; return null; } return x; }, at)) throw new Error(why ?? "It wasn't saved");
          } else {
            const { c, kind } = card(a.card);
            if (a.do === "plan") { only(kind, "idea"); this.shape(cx, c.id); }
            if (a.do === "start") { only(kind, "todo", "doing"); if (kind === "doing" && !["gone", "quiet"].includes(this.live.get(a.card))) throw new Error("Its agent is at it already"); await this.launched(cx, c.id, null, { still: true }); }
            if (a.do === "tell") { only(kind, "doing", "review", "done"); await this.launched(cx, c.id, a.text, { still: true }); }
            if (a.do === "done") { only(kind, "review"); if (!await this.finish(cx, c.id)) throw new Error("Not yet: its agent joins it with what the others changed"); }
            if (a.do === "delete") { if (this.open === c.id) this.close(); await this.change(cx, (b) => t9.remove(b, c.id), at); }
            if (a.do === "after") {
              only(kind, "todo");
              let short = false;
              const ok = await this.relink(cx, a.card, (b, me) => { t9.setLink(me, { after: [] }); for (const x of a.after) { const o = t9.cardsOf(b).find((y) => t9.link(y).id === x), k = o && t9.kindOf(b.lanes[t9.find(b, o.id)?.lane ?? 0]); if (o && k !== "idea" && t9.canFollow(b, me, o)) t9.setLink(me, { after: [...t9.link(me).after, x] }); else short = true; } return me; }, at);
              if (!ok) throw new Error("It wasn't saved"); if (short) throw new Error("Not all of it: that would run in a circle, or a card is gone");
            }
            if (a.do === "edit" && !await this.relink(cx, a.card, (_b, me) => { if (a.title != null) me.text = t9.compose({ ...t9.meta(me.text), plain: a.title }); if (a.notes != null) t9.setNotes(me, a.notes); return me; }, at)) throw new Error("It wasn't saved");
          }
          said.push({ ok: true });
        } catch (e) { said.push({ ok: false, text: e.message }); }
      }
      settle(id, { state: "done", said });
      this.doing = false;
      cx.notify();
    });
  }

  async hear(cx, card, l, at) {
    const r = await api("plan", { key: l.chat }).catch(() => null);
    if (!r) return;
    const shown = openChats().some((c) => c.key === l.chat);
    if (r.plan) {
      let n = null;
      await this.relink(cx, l.id, (b, idea) => { if (t9.link(idea).chat !== l.chat) return null; n = t9.applyPlan(b, idea, r.plan).length; return idea; }, at);
      if (n == null) return;
      this.live.delete(l.id);
      if (this.space === at.space && prefs().folded) this.fold(cx, false);
      notify({ title: n ? `${n} to-do${n === 1 ? "" : "s"} made` : "Added to what is in Todo", body: plainOf(card), level: "success" });
    } else if (["gone", "closed", "failed"].includes(r.state) && !shown && Date.now() - l.at > 20_000) {
      this.live.delete(l.id);
      await this.relink(cx, l.id, (_b, idea) => t9.setLink(idea, { chat: null, at: 0 }), at);
    } else this.live.set(l.id, r.asks || r.state === "failed" || r.state === "ready" ? "needs" : "working");
  }

  flag(cx, id, what, ms = 0) {
    if (what) this.sent.set(id, what); else this.sent.delete(id);
    cx.notify();
    if (ms) cx.timer.after(ms, (cx) => { if (this.sent.get(id) === what) { this.sent.delete(id); cx.notify(); } });
  }

  /** The card as it is now. In the details a field may just have been left: its change is written first. */
  async fresh(cx, id) {
    const mine = this.open === id;
    if (mine) { await cx.sleep(40); await this.busy; }
    return t9.find(this.board, mine ? this.open : id)?.card ?? null;
  }

  copy(cx, id) {
    cx.spawn(async (cx) => {
      const c = await this.fresh(cx, id);
      if (c) { cx.write_to_clipboard(t9.said(c)); this.flag(cx, c.id, "copied", 1400); }
    });
  }
  approve(cx, id) { this.close(); cx.spawn(async (cx) => { try { await this.finish(cx, id); } catch (e) { notify({ title: "It isn't done yet: its changes couldn't be brought over", body: e.message, level: "error" }); } }); cx.notify(); }

  /** What a card's agent or chat is at, in a word that takes the person there. */
  pulse(t, c, kind) {
    const l = t9.link(c), now = this.live.get(l.id);
    if (!(kind === "idea" ? l.chat : l.run && ["doing", "review"].includes(kind))) return null;
    const [text, ink, tip] = { working: [kind === "idea" ? "Thinking" : "Working", t.working, "Click to look"], needs: ["Needs you", t.blocked, "It waits for your answer: click to go there"], idle: ["Finished", t.ansi2, "Click to see what its agent said"], quiet: ["Needs you", t.blocked, "No agent is at work in its tab: it may ask something first, or it didn't start"], gone: ["Stopped", t.muted, "Its agent is gone: start it again"] }[now] ?? ["Starting", t.muted, "Click to look"], e = kind === "idea" ? null : this.log?.last.get(l.id), long = e ? Date.now() - e.time : 0;
    return h_flex().id(`pulse-${c.id}`).h(16).flex_none().px(6).gap(4).items_center().rounded(8).text_size(10).cursor_pointer().bg(tint(ink, "26")).text_color(ink).hover((x) => x.opacity(0.8)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.goTo(cx, c); })
      .child(now === "working" ? spinner(ink, 9) : div().size(6).flex_none().rounded(3).bg(ink)).child(div().min_w(0).truncate().child(long >= 60_000 ? `${text} ${past.lasted(long)}` : text));
  }

  /** How long a process took, or has been going. */
  took(id) { const p = this.log && past.process(this.log.events, id, Date.now()); return p ? past.lasted(p.to - p.from) : null; }

  phaseInk(t, phase) { return { planning: t.accent, waits: tint(t.foreground, "2e"), todo: tint(t.foreground, "60"), doing: t.working, needs: t.blocked, stopped: t.dim, review: tint(t.blocked, "80"), done: t.ansi2 }[phase] ?? t.dim; }
  clock(ms) { const d = new Date(ms), day = t9.dayOf(d), time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; return day === today() ? time : `${t9.dueLabel(day, today()).text} ${time}`; }

  /** A card's way so far: each phase, since when and how long. */
  way(t, card) {
    const all = this.log ? past.spans(this.log.events, t9.link(card).id) : [], rows = all.slice(-12), now = Date.now();
    if (!rows.length) return null;
    return v_flex().w_full().gap(3).when(all.length > rows.length, (e) => e.child(div().text_size(10).text_color(t.dim).child(`${all.length - rows.length} earlier`)))
      .children(rows.map((s, n) => h_flex().id(`way-${n}`).gap(7).items_center().text_size(10.5).child(div().size(7).flex_none().rounded(3.5).bg(this.phaseInk(t, s.phase))).child(div().flex_1().min_w(0).truncate().text_color(s.to == null ? t.foreground : t.muted).child(past.PHASES[s.phase]))
        .child(div().flex_none().text_color(t.dim).child(this.clock(s.from))).child(div().w(52).flex_none().text_right().text_color(t.muted).child(s.phase === "done" ? "" : past.lasted((s.to ?? now) - s.from)))));
  }

  /** An idea's to-dos over time, one under the other: what ran side by side, what waited, and for whom. */
  timeline(t, card, width) {
    const p = this.log && past.process(this.log.events, t9.link(card).id, Date.now());
    if (!p) return null;
    const NAME = 92, w = Math.max(60, width - NAME - 8), all = Math.max(1, p.to - p.from), x = (ms) => Math.min(w, Math.max(0, ((ms - p.from) / all) * w)), now = Date.now();
    const bar = (s, n) => { const end = s.to ?? now, left = Math.min(x(s.from), w - 3); return div().id(`span-${n}`).absolute().top(2).left(left).h(10).w(Math.max(2, x(end) - left)).rounded(2).bg(this.phaseInk(t, s.phase)).tooltip(`${past.PHASES[s.phase]}: ${past.lasted(end - s.from)}, from ${this.clock(s.from)}`); };
    const row = (id, name, spans, act = null) => h_flex().id(`line-${id}`).h(18).gap(8).items_center().when(Boolean(act), (e) => e.cursor_pointer().hover((h) => h.bg(t.hover)).on_click((_e, cx) => act(cx)))
      .child(div().w(NAME).flex_none().truncate().text_size(10.5).text_color(t.muted).child(name)).child(div().relative().w(w).h(14).flex_none().rounded(2).bg(tint(t.foreground, "0a")).children(spans.map((s, n) => (s.phase === "done" ? div().id(`end-${n}`).absolute().top(2).left(Math.min(x(s.from), w - 10)).size(10).tooltip(`Done, ${this.clock(s.from)}`).child(glyph("check", 10, t.ansi2)) : bar(s, n)))));
    const key = (phase, text) => h_flex().gap(4).items_center().child(div().size(7).rounded(2).bg(this.phaseInk(t, phase))).child(text);
    return v_flex().w_full().gap(3)
      .child(div().text_size(10.5).text_color(t.muted).whitespace_normal().child([`${p.open ? "Going for" : "Took"} ${past.lasted(p.to - p.from)}`, `agents ${past.lasted(p.agents)}`, `waited for you ${past.lasted(p.you)}`, p.fixes && `${p.fixes} fix${p.fixes === 1 ? "" : "es"}`].filter(Boolean).join(" · ")))
      .when(Boolean(p.planned), (e) => e.child(row("plan", "Planning", [p.planned])))
      .children(p.parts.map((part) => row(part.id, part.title, part.spans, (cx) => { const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === part.id); if (c) this.show(cx, c); })))
      .child(h_flex().pl(NAME + 8).text_size(9.5).text_color(t.dim).child(this.clock(p.from)).child(div().flex_1()).child(p.open ? "now" : this.clock(p.to)))
      .child(h_flex().flex_wrap().gap(8).text_size(9.5).text_color(t.dim).children([key("waits", "Waits"), key("todo", "Can start"), key("doing", "Working"), key("needs", "Needs you"), key("review", "Review"), key("stopped", "Stopped")]));
  }

  /** The buttons on a card: what can be done with it where it is. */
  hands(t, c, kind) {
    const now = this.sent.get(c.id), small = (id, name, tip, act, color = t.dim) => iconButton(t, `${id}-${c.id}`, name, tip, act, { color }).size(20).rounded(5).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    const el = h_flex().flex_none().gap(1), wait = kind === "todo" ? t9.waits(this.board, c, this.fates()) : [], who = agentOf(prefs().runner).name;
    if (now === "starting") return el.child(div().size(20).flex().flex_none().items_center().justify_center().child(spinner(t.working, 11)));
    if (kind === "idea") return el.when(!t9.link(c).chat && !t9.partsOf(this.board, c).length, (e) => e.child(h_flex().id(`shape-${c.id}`).h(20).px(7).gap(4).flex_none().items_center().rounded(6).cursor_pointer().text_size(10.5).bg(tint(t.accent, "26")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip(`Make to-dos of it: ${who} asks, you choose`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.shape(cx, c.id); }).child("Plan")));
    const fate = kind === "todo" ? this.fates() : null, open = fate?.open(c);
    if (fate?.left(c)) return el;
    if (open) return el.child(div().id(`open-${c.id}`).size(20).flex().flex_none().items_center().justify_center().tooltip(`First choose: ${open.question}`).child(glyph("branch", 12, t.accent)));
    if (kind === "todo" && wait.length) return el.child(div().id(`wait-${c.id}`).size(20).flex().flex_none().items_center().justify_center().tooltip(`After: ${wait.map(plainOf).join(", ")}`).child(glyph("clock", 12, t.dim)));
    if (kind === "todo") return el.child(small("stack", "stack", "Start a stack: set up, design, tidy, build, check", (cx) => this.begin(cx, c.id))).child(small("run", "play", `Start it with ${who}, in this Space`, (cx) => this.launch(cx, c.id), t.accent));
    if (kind === "doing" && ["gone", "quiet"].includes(this.live.get(t9.link(c).id))) return el.child(small("again", "reload", `Start it again with ${who}`, (cx) => this.launch(cx, c.id), t.accent));
    if (kind === "review") return el.child(small("fix", "edit", "Ask for a fix", (cx) => { if (this.open !== c.id) this.show(cx, c); this.fields?.fix.focus(); })).child(small("approve", "check", "Good: Done", (cx) => this.approve(cx, c.id), t.ansi2));
    return el;
  }

  /** Under the bar: the cards from before each Space had its board, or what was put away. A click brings one here. */
  pickList(t) {
    const kept = this.menu === "archive", rows = kept ? this.archive.map((x) => ({ id: x.id, text: x.title, end: [`${x.done}/${x.n} done`, this.took(x.id)].filter(Boolean).join(" · "), act: (cx) => this.bringBack(cx, x.id) })) : this.old.map((c) => ({ id: c.id, text: plainOf(c), chips: this.chips(t, { ...c, body: [] }, t9.meta(c.text)), act: (cx) => this.adopt(cx, c.id) }));
    const head = kept ? (rows.length ? "Finished or old, put away: a click brings one back" : "Nothing was put away yet. What is finished comes here after 10 minutes, what lies still after two weeks.") : "From the board before: a click makes it an idea of this Space";
    return div().id("todo-old-back").absolute().left(0).right(0).top(BAR).bottom(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { this.menu = null; cx.notify(); })
      .child(div().absolute().when(kept, (e) => e.right(8)).when(!kept, (e) => e.left(8)).top(2).w(Math.min(420, this.width - 16)).child(v_flex().id("todo-old").w_full().max_h(Math.max(90, (this.height ?? HEIGHT) - BAR - 12)).overflow_y_scrollbar().p(5).gap(1).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg()
        .child(div().px(8).py(4).flex_none().text_size(10).text_color(t.dim).whitespace_normal().child(head))
        .children(rows.map((x) => h_flex().id(`old-${x.id}`).flex_none().px(8).py(5).gap(8).items_center().rounded(7).cursor_pointer().text_size(11.5).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); x.act(cx); })
          .child(glyph(kept ? "reload" : "plus", 11, t.dim)).child(div().flex_1().min_w(0).whitespace_normal().child(x.text)).children(x.chips ?? []).when(Boolean(x.end), (e) => e.child(div().flex_none().text_size(10).text_color(t.dim).child(x.end)))))));
  }

  // ---- drawing

  chips(t, card, m, take = null) {
    const s = t9.subs(card), n = s.filter((x) => x.done).length, base = (id) => h_flex().id(id).h(16).px(6).gap(3).items_center().flex_none().max_w(170).rounded(8).text_size(10);
    const off = (id, act) => div().id(id).cursor_pointer().child(glyph("close", 9, t.dim)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
    const l = m.due ? t9.dueLabel(m.due, today()) : null, near = l && !t9.done(card) ? l.near : "none", ink = { late: t.blocked, today: t.working, soon: t.foreground, none: t.muted }[near];
    return [
      !take && t9.stackOf(card) && this.badge(t, t9.stackOf(card)),
      ...m.tags.map((x) => base(`tag-${card.id}-${x}`).bg(tint(hue(t, x), "2e")).text_color(hue(t, x)).font_medium().tooltip(`#${x}`).child(div().min_w(0).truncate().child(x)).when(Boolean(take), (e) => e.child(off(`untag-${x}`, (cx) => this.edit(cx, card.id, (_b, c) => c && this.text4(c, { tags: t9.meta(c.text).tags.filter((y) => y !== x) })))))),
      l && base(`due-${card.id}`).bg(near === "late" || near === "today" ? tint(ink, "26") : tint(t.foreground, "14")).text_color(ink).tooltip(`Due ${m.due}`).child(glyph("calendar", 10, ink)).child(l.text).when(Boolean(take), (e) => e.child(off("undue", (cx) => this.due(cx, card.id, null)))),
      !take && s.length > 0 && base(`subs-${card.id}`).bg(n === s.length ? tint(t.ansi2, "26") : tint(t.foreground, "14")).text_color(n === s.length ? t.ansi2 : t.muted).tooltip(`${n} of ${s.length} subtasks done`).child(glyph("check", 10, n === s.length ? t.ansi2 : t.dim)).child(`${n}/${s.length}`),
      !take && t9.notes(card) && base(`notes-${card.id}`).px(2).tooltip("Has notes").child(glyph("list", 11, t.dim)),
    ].filter(Boolean);
  }

  tick(t, id, on, size, act) {
    return div().id(id).size(size).flex_none().flex().items_center().justify_center().rounded(size / 2).cursor_pointer().tooltip(on ? "Mark open" : "Mark done")
      .when(on, (e) => e.bg(t.accent).child(glyph("check", size * 0.62, t.accent_foreground))).when(!on, (e) => e.border(1.5).border_color(tint(t.foreground, "55")).hover((s) => s.border_color(t.foreground)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
  }

  /** Where a card is, at its left: only its subtasks are ticked by hand. */
  sign(t, kind, size) {
    const [name, ink] = { idea: ["think", t.accent], todo: ["list", t.muted], doing: ["play", t.working], review: ["reload", t.blocked], done: ["check", t.ansi2] }[kind] ?? ["list", t.dim];
    return glyph(name, size, ink);
  }

  namely(id) { const c = t9.cardsOf(this.board).find((x) => t9.link(x).id === id); return c ? plainOf(c) : "a card that is gone"; }

  /** What stands under a card's title: its agent, its stack, and how far an idea's to-dos are. */
  news(t, c, kind) {
    const fate = kind === "idea" ? this.fates() : null, parts = fate ? t9.partsOf(this.board, c).filter((x) => !fate.left(x)) : [], end = this.board.lanes[t9.doneLane(this.board)].cards, n = parts.filter((x) => end.includes(x) || t9.done(x)).length;
    const own = t9.stackOf(c), more = t9.asked(c), last_ = more.at(-1)?.text;
    return [
      this.pulse(t, c, kind), kind !== "done" && own && this.badge(t, own),
      kind === "todo" && t9.link(c).skip != null && h_flex().id(`skip-${c.id}`).h(16).px(6).items_center().flex_none().rounded(8).text_size(10).bg(tint(t.blocked, "22")).text_color(t.blocked).tooltip(`An agent said it is no longer needed: ${t9.link(c).skip}`).child("Needed?"),
      kind === "todo" && t9.link(c).by && h_flex().id(`by-${c.id}`).h(16).px(6).items_center().flex_none().rounded(8).text_size(10).bg(tint(t.accent, "22")).text_color(t.accent).tooltip(`Came up in: ${this.namely(t9.link(c).by)}`).child("New"),
      kind !== "done" && t9.link(c).copy && div().id(`copy-${c.id}`).flex().h(16).flex_none().items_center().tooltip(`In a copy of the code of its own: ${t9.link(c).copy.at}`).child(glyph("split", 10, t.dim)),
      more.length > 0 && h_flex().id(`asked-${c.id}`).h(16).px(6).gap(3).items_center().flex_none().rounded(8).text_size(10).bg(tint(t.foreground, "14")).text_color(t.muted).tooltip(`Asked ${more.length + 1} times${last_ ? `, last: ${last_.slice(0, 200)}` : ""}`).child(glyph("reload", 9, t.muted)).child(String(more.length + 1)),
      parts.length > 0 && h_flex().h(16).px(6).gap(3).items_center().flex_none().rounded(8).text_size(10).bg(tint(n === parts.length ? t.ansi2 : t.accent, "26")).text_color(n === parts.length ? t.ansi2 : t.accent).child(glyph("check", 9, n === parts.length ? t.ansi2 : t.accent)).child(`${n}/${parts.length}`),
    ].filter(Boolean);
  }

  /** Where a to-do is, in a word: its agent's word while that is at it. */
  status(t, c, kind, left) {
    const own = !left && this.pulse(t, c, kind), ink = left ? t.dim : { todo: t.muted, doing: t.working, review: t.blocked, done: t.ansi2 }[kind] ?? t.muted;
    const word = h_flex().h(16).flex_none().px(6).gap(4).items_center().rounded(8).text_size(10).bg(tint(ink, "22")).text_color(ink).child(kind === "done" ? glyph("check", 9, ink) : div().size(6).flex_none().rounded(3).bg(ink)).child(left ? "Left out" : STAGES[kind] ?? "");
    return kind === "review" && own ? [word] : [own || word];
  }

  /** An idea on the left, or a to-do in the flow. */
  card(t, c, kind, { left = false, faded = false, near = false } = {}) {
    const m = t9.meta(c.text), open = this.open === c.id, edge = left ? null : { doing: t.working, review: t.blocked, done: t.ansi2 }[kind], idea = kind === "idea", into = idea && this.goes(c);
    const chips = [...(idea ? [] : this.status(t, c, kind, left)), ...this.news(t, c, kind).slice(idea || !this.pulse(t, c, kind) ? 0 : 1), into && h_flex().h(16).px(6).max_w(130).items_center().rounded(8).text_size(10).bg(tint(t.accent, "1c")).text_color(t.accent).child(div().min_w(0).truncate().child(`into ${into}`)), ...this.chips(t, kind === "done" ? { ...c, body: [] } : c, m)].filter(Boolean);
    return h_flex().id(`card-${c.id}`).w_full().h(t9.NODE.h).flex_none().pl(9).pr(4).gap(6).items_center().overflow_hidden().rounded(8).cursor_pointer().text_size(11.5).text_color(kind === "done" || left ? t.muted : t.foreground).opacity(left ? 0.5 : faded ? 0.3 : 1)
      .bg(open ? t.selected : t.raised).border_1().border_color(open || near ? t.accent : edge ? tint(edge, "90") : t.border).hover((s) => s.bg(t.hover)).tooltip(m.plain || "Untitled").on_click((_e, cx) => { this.show(cx, c); if (idea && this.open) this.reveal(c.id); })
      .when(idea, (e) => e.child(this.sign(t, kind, 12)))
      .child(v_flex().flex_1().min_w(0).gap(4).child(div().w_full().when(chips.length > 0, (e) => e.truncate()).when(!chips.length, (e) => e.whitespace_normal().line_height(1.35).max_h(32).overflow_hidden()).child(m.plain || "Untitled")).when(chips.length > 0, (e) => e.child(h_flex().w_full().h(16).overflow_hidden().gap(4).children(chips))))
      .child(this.hands(t, c, kind));
  }

  /** The flow goes to an idea's process. */
  reveal(id) { const n = (this.shown ?? []).indexOf(id); if (n >= 0) this.flowing.scroll_to_item(n); }

  lanes(t) {
    const w = this.ideasWide();
    // The edge between the ideas and the flow is dragged like that between two panes. A double click: the usual width.
    return h_flex().id("todo-lanes").relative().flex_1().min_w(0).min_h(0).items_stretch().child(this.ideas(t, w)).child(this.process(t))
      .child(div().id("ideas-edge").absolute().top(0).bottom(0).left(w - 4).w(7).cursor_col_resize().hover((s) => s.bg(tint(t.accent, "80"))).when(Boolean(this.pull), (e) => e.bg(tint(t.accent, "80"))).tooltip("Drag: wider or narrower. Double click: the usual width")
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) { this.pull = null; save({ ideas: null }); } else this.pull = { x: e.position.x, from: w }; cx.notify(); })
        .on_window_mouse_move((e, cx) => { const g = this.pull; if (!g) return; if (e.pressed_button !== "left") this.pull = null; else save({ ideas: this.ideasWide(g.from + (e.position.x - g.x) / zoom()) }); cx.notify(); })
        .on_window_mouse_up("left", (_e, cx) => { if (this.pull) { this.pull = null; cx.notify(); } }));
  }

  /** How wide the ideas are: as the person dragged it, but both sides keep room to be read. */
  ideasWide(px = prefs().ideas ?? (this.width < 620 ? 176 : IDEAS)) {
    const room = this.width - (this.open && this.width >= SHEET + 420 ? SHEET : 0);
    return Math.round(Math.max(130, Math.min(px, room - 200)));
  }

  ideas(t, w) {
    const q = this.filter.value().trim().toLowerCase(), hide = prefs().hideDone, end = this.board.lanes[t9.doneLane(this.board)].cards, fate = this.fates(), over = (c) => end.includes(c) || t9.done(c) || fate.left(c);
    const list = this.board.lanes[t9.laneOf(this.board, "idea")].cards, seen = list.filter((c) => { const parts = t9.partsOf(this.board, c); return !(hide && parts.length && parts.every(over)) && (!q || c.text.toLowerCase().includes(q) || parts.some((x) => x.text.toLowerCase().includes(q))); });
    const row = (id, name, text, act) => h_flex().id(id).w_full().h(28).flex_none().px(8).gap(6).items_center().rounded(8).cursor_pointer().text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => act(cx)).child(glyph(name, 12, t.dim)).child(div().min_w(0).truncate().child(text));
    const body = v_flex().id("todo-ideas").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).px(6).pb(6).gap(6);
    if (this.draft) body.child(h_flex().w_full().h(t9.NODE.h).flex_none().gap(8).pl(8).pr(10).items_center().rounded(8).bg(t.raised).border_1().border_color(t.accent)
      .on_key_down((e, cx) => { if (e.keystroke !== "escape") return; this.draft = null; cx.stop_propagation(); cx.notify(); }).child(this.sign(t, "idea", 12)).child(Input.new(this.draft.input).flex_1().min_w(0).text_size(12).text_color(t.foreground)));
    else body.child(row("new-idea", "plus", "Write an idea", (cx) => this.start(cx)));
    body.children(seen.map((c) => this.card(t, c, "idea")));
    if (this.old.length) body.child(row("old-cards", "history", `${this.old.length} from the board before…`, (cx) => { this.menu = this.menu ? null : "old"; cx.notify(); }));
    return v_flex().w(w).flex_none().min_h(0).bg(tint(t.foreground, "08")).border_r_1().border_color(t.border)
      .child(h_flex().h(30).flex_none().px(12).gap(6).items_center().child(this.sign(t, "idea", 11)).child(div().text_size(11.5).font_semibold().child("Ideas")).child(div().text_size(10).text_color(t.dim).child(String(list.length)))).child(body);
  }

  /** The processes the ideas came to: their steps to the right, a card's stage as its status. */
  process(t) {
    const q = this.filter.value().trim().toLowerCase(), hide = prefs().hideDone, { h, head } = t9.NODE, hit = (c) => !q || c.text.toLowerCase().includes(q);
    const key = `${hide}|${q}`;
    if (this.drawn?.board !== this.board || this.drawn.key !== key) this.drawn = { board: this.board, key, f: t9.flow(this.board, (g) => !(hide && g.over) && (!q || (g.idea && hit(g.idea)) || g.parts.some(hit))) };
    const f = this.drawn.f, me = this.open ? t9.find(this.board, this.open)?.card : null, near = me ? t9.related(this.board, me) : [];
    const ink = { out: tint(t.foreground, "2c"), waiting: tint(t.foreground, "70"), done: tint(t.ansi2, "b8"), active: tint(t.working, "c8") }, rank = ["out", "waiting", "done", "active"];
    this.shown = f.groups.map((g) => g.idea?.id ?? null);
    const count = (k) => this.board.lanes[t9.laneOf(this.board, k)].cards.length;
    const legend = h_flex().h(30).flex_none().px(10).gap(4).items_center().children(Object.keys(STAGES).map((k) => h_flex().id(`only-${k}`).h(20).px(7).gap(5).items_center().rounded(10).cursor_pointer().text_size(10.5).bg(this.only === k ? t.selected : "#00000000").text_color(this.only === k ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).tooltip(this.only === k ? "Show all alike again" : `Look for what is ${STAGES[k].toLowerCase()}`)
      .on_click((_e, cx) => { this.only = this.only === k ? null : k; cx.notify(); }).child(this.sign(t, k, 10)).child(STAGES[k]).child(div().text_color(t.dim).child(String(count(k))))));
    const all = div().relative().w(f.width).h(f.height).flex_none(), draw = (path, color) => all.child(window.paint_path(path, color).absolute().top(0).left(0).size_full());
    for (const g of f.groups) {
      const can = g.idea ? t9.ready(this.board, g.idea, this.fates()) : [];
      all.child(div().absolute().left(4).top(g.y).w(f.width - 8).h(g.h).rounded(10).bg(tint(t.foreground, "08")));
      all.child(h_flex().absolute().left(g.x).top(g.y).h(head).max_w(f.width - g.x * 2).gap(5).items_center().text_size(11).child(div().min_w(0).truncate().font_medium().text_color(g.over ? t.dim : t.muted).child(g.idea ? plainOf(g.idea) : "Without an idea"))
        .when(Boolean(g.idea), (e) => e.child(iconButton(t, `into-${g.idea.id}`, "plus", "Add something to this process: it is planned into it", (cx) => this.into(cx, g.idea.id), { color: t.dim }).size(18)))
        .when(can.length > 1, (e) => e.child(h_flex().id(`all-${g.idea?.id ?? "loose"}`).h(18).px(7).gap(4).flex_none().items_center().rounded(9).cursor_pointer().text_size(10).bg(tint(t.accent, "26")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip(`Start side by side, each with a copy of the code of its own: ${can.map(plainOf).join(", ")}`).on_click((_e, cx) => this.startAll(cx, g.idea)).child(this.many ? spinner(t.accent, 9) : glyph("play", 9, t.accent)).child(`Start ${can.length} together`))));
    }
    const sorted = [...f.lines].sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state)).map((l) => { const [x, y] = l.points.at(-1); return { ...l, points: [...l.points.slice(0, -1), [x - 2, y]] }; }); // a little air before the card
    for (const l of sorted) draw(curve(l.points, l.state === "out"), ink[l.state]);
    // The tips over all lines, so that none is crossed out.
    for (const l of sorted) draw(arrow(l.points), ink[l.state]);
    for (const n of f.nodes) all.child(div().absolute().left(n.x).top(n.y).w(n.w).h(n.h).child(this.node(t, n, { hit, near })));
    if (!f.groups.length) all.w_full().child(div().absolute().left(16).top(12).right(16).text_size(11.5).text_color(t.dim).whitespace_normal().child(q ? "Nothing here has that in it" : "Plan an idea: its to-dos come here as a flow, with what comes after what and where you choose"));
    const scroll = div().id("todo-flow").flex_1().min_h(0).overflow_scroll().track_scroll(this.flowing);
    for (const g of f.groups) scroll.child(div().absolute().left(0).top(g.y).w(1).h(Math.min(g.h, h))); // where to scroll to
    return v_flex().flex_1().min_w(0).min_h(0).child(legend).child(scroll.child(all));
  }

  into(cx, id) {
    cx.spawn(async (cx) => { const at = await this.change(cx, (b) => { const c = t9.find(b, id)?.card; return c && (t9.link(c).id ? c : t9.setLink(c, {})); }), c = at && t9.find(this.board, at)?.card; if (c) this.start(cx, t9.link(c).id); });
  }

  /** What stands in the flow: a to-do, a choice and its options, a card of another process, the start and the end. */
  node(t, n, { hit, near }) {
    if (n.type === "task") return this.card(t, n.card, n.kind, { left: n.left, faded: !hit(n.card) || Boolean(this.only && (this.only !== n.kind || n.left)), near: near.includes(n.card) });
    if (n.type === "start") return div().size_full().rounded(6).border_1().border_color(t.muted).bg(t.background);
    if (n.type === "end") return h_flex().size_full().gap(4).items_center().justify_center().rounded(13).text_size(10.5).border_1().border_color(n.done ? t.ansi2 : t.border).text_color(n.done ? t.ansi2 : t.dim).when(n.done, (e) => e.child(glyph("check", 9, t.ansi2))).child(n.count);
    if (n.type === "ref") return h_flex().id(`ref-${n.card.id}-${n.x}-${n.y}`).size_full().px(8).gap(5).items_center().rounded(8).cursor_pointer().border_1().border_color(t.border).text_size(10.5).text_color(t.muted).hover((s) => s.bg(t.hover)).tooltip(`From another process: ${plainOf(n.card)}`).on_click((_e, cx) => this.show(cx, n.card)).child(this.sign(t, n.kind, 10)).child(div().min_w(0).truncate().child(plainOf(n.card)));
    const g = n.gate, one = g.kind === "xor", idea = t9.cardsOf(this.board).find((c) => t9.gates(c).some((x) => x.id === g.id)), open = !g.picked.length && !n.left;
    if (n.type === "gate") return h_flex().id(`gate-${g.id}`).size_full().px(9).gap(8).items_center().rounded(8).cursor_pointer().overflow_hidden().opacity(n.left ? 0.5 : 1).bg(tint(t.accent, open ? "1c" : "0e")).border_1().border_color(tint(t.accent, open ? "b0" : "50")).hover((s) => s.bg(tint(t.accent, "2a"))).tooltip(`${g.question}\n${one ? "One of them is done" : "One or more of them are done"}: click an option to take it`).on_click((_e, cx) => { if (idea) this.show(cx, idea); })
      .child(h_flex().h(18).px(6).flex_none().items_center().rounded(5).bg(t.accent).text_color(t.accent_foreground).text_size(10).font_semibold().child(one ? "XOR" : "OR"))
      .child(v_flex().flex_1().min_w(0).gap(2).child(div().w_full().whitespace_normal().text_size(11.5).line_height(1.3).max_h(31).overflow_hidden().child(g.question)).when([...g.question].reduce((n, c) => n + (c > "\u1100" ? 2 : 1), 0) < 22, (e) => e.child(div().text_size(10).text_color(open ? t.accent : t.dim).child(open ? (one ? "Choose one" : "Choose one or more") : "Chosen"))));
    const on = g.picked.includes(n.n), off = g.picked.length > 0 && !on && one;
    return h_flex().id(`option-${g.id}-${n.n}`).size_full().px(8).gap(6).items_center().rounded(13).cursor_pointer().text_size(11).opacity(off ? 0.5 : 1).bg(on ? tint(t.accent, "26") : t.raised).border_1().border_color(on ? t.accent : t.border).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).tooltip(`${g.options[n.n]}: ${on ? "click to give it back" : "click to take it"}`).on_click((_e, cx) => this.choose(cx, g, n.n))
      .child(div().size(12).flex().flex_none().items_center().justify_center().rounded(one ? 6 : 3).border_1().border_color(on ? t.accent : t.dim).bg(on ? t.accent : "#00000000").when(on, (e) => e.child(glyph("check", 8, t.accent_foreground)))).child(div().min_w(0).truncate().child(g.options[n.n]));
  }

  calendar(t, id, due) {
    const c = this.cal, turn = (n) => (cx) => { const d = new Date(c.y, c.m + n, 1); this.cal = { y: d.getFullYear(), m: d.getMonth() }; cx.notify(); }, now = today();
    return v_flex().p(8).gap(2).rounded(8).bg(t.background).border_1().border_color(t.border)
      .child(h_flex().items_center().child(iconButton(t, "cal-prev", "back", "Previous month", turn(-1))).child(div().flex_1().text_center().text_size(11).font_medium().child(t9.monthName(c.y, c.m))).child(iconButton(t, "cal-next", "right", "Next month", turn(1))))
      .child(h_flex().children(["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => div().flex_1().text_center().text_size(10).text_color(t.dim).child(d))))
      .children(t9.weeks(c.y, c.m).map((w) => h_flex().children(w.map((d) => { const mine = Number(d.slice(5, 7)) === c.m + 1; return div().id(`day-${d}`).flex_1().h(24).flex().items_center().justify_center().rounded(6).cursor_pointer().text_size(10.5).bg(d === due ? t.accent : "#00000000").text_color(d === due ? t.accent_foreground : d === now ? t.accent : mine ? t.foreground : t.dim).when(d !== due, (e) => e.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { this.cal = null; this.due(cx, id, d); }).child(String(Number(d.slice(8)))); }))));
  }

  sheet(t, f, full) {
    const { card, lane } = f, id = card.id, m = t9.meta(card.text), i = this.fields, subs = t9.subs(card), now = today(), kind = t9.kindOf(this.board.lanes[lane]), who = agentOf(prefs().runner).name, busy = this.sent.get(id) === "starting";
    const known = t9.tagsOf(this.board).filter((x) => !m.tags.includes(x)).slice(0, 8), pulse = this.pulse(t, card, kind), wait = kind === "todo" ? t9.waits(this.board, card) : [], own = t9.stackOf(card), gone = ["gone", "quiet"].includes(this.live.get(t9.link(card).id)), more = t9.asked(card);
    const prior = kind === "todo" ? t9.before(this.board, card) : [], idea = t9.ideaOf(this.board, card), others = kind === "todo" && idea ? [...new Set([...t9.partsOf(this.board, idea), ...["doing", "review", "todo"].flatMap((k) => this.board.lanes[t9.laneOf(this.board, k)].cards)])].filter((c) => !prior.includes(c) && t9.canFollow(this.board, card, c)).slice(0, 8) : [], near = t9.related(this.board, card);
    const line = kind === "idea" ? this.timeline(t, card, (full ? this.width : SHEET) - 34) : null, way = kind === "idea" ? null : this.way(t, card);
    const follow = (cx, c, on) => this.edit(cx, id, (b, me) => { const o = me && t9.find(b, c.id)?.card; if (!o || (on && !t9.canFollow(b, me, o))) return me ?? null; if (!t9.link(o).id) t9.setLink(o, {}); const x = t9.link(o).id, had = t9.link(me).after.filter((y) => y !== x); return t9.setLink(me, { after: on ? [...had, x] : had }); });
    const fate = this.fates(), only = fate.of(card), left = fate.left(card), open_ = kind === "todo" && fate.open(card), choices = kind === "idea" ? t9.gates(card) : [];
    const label = (s) => div().text_size(10).font_medium().text_color(t.dim).child(s), well = (e) => e.w_full().min_h(28).px(8).items_center().rounded(8).bg(t.background).border_1().border_color(t.border);
    const pick = (k, text, act, hot = false) => h_flex().id(k).h(22).px(8).items_center().flex_none().rounded(11).cursor_pointer().text_size(10).bg(hot ? t.selected : tint(t.foreground, "14")).text_color(hot ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click((_e, cx) => act(cx)).child(div().min_w(0).truncate().child(text));
    return v_flex().id("todo-sheet").min_h(0).bg(t.surface).when(!full, (e) => e.w(SHEET).flex_none().border_l_1().border_color(t.border)).when(full, (e) => e.flex_1())
      .on_key_down((e, cx) => { if (e.keystroke === "escape") { this.close(); cx.stop_propagation(); cx.notify(); } })
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(7).items_center().child(this.sign(t, kind, 12)).child(div().flex_none().text_size(11).font_medium().text_color(t.muted).child(this.board.lanes[lane].title)).when(Boolean(pulse), (e) => e.child(pulse)).child(div().flex_1())
        .child(iconButton(t, "sheet-close", "close", "Close (Esc)", (cx) => { this.close(); cx.notify(); })))
      .child(v_flex().id("sheet-body").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(9)
        .child(Input.new(i.title).w_full().text_size(13).font_medium().text_color(t.foreground))
        .when(kind === "idea" && !pulse, (e) => e.child(h_flex().child(button(t, "sheet-shape", busy ? "Opening…" : t9.partsOf(this.board, card).length ? "Plan more to-dos" : this.goes(card) ? `Plan it into ${this.goes(card).slice(0, 24)}` : "Make to-dos of it", (cx) => this.shape(cx, id), { primary: true, iconName: "think" }))).child(div().text_size(10.5).text_color(t.dim).whitespace_normal().child(`${who} asks about it with choices, then shows the to-dos. They are made when you say yes.`)))
        .when(kind === "todo" && t9.link(card).skip != null, (e) => e.child(v_flex().w_full().p(8).gap(6).rounded(8).bg(tint(t.blocked, "18")).child(div().whitespace_normal().text_size(11.5).child(`An agent said this is no longer needed: ${t9.link(card).skip}`)).child(h_flex().gap(4).child(pick("skip-keep", "Keep it", (cx) => this.edit(cx, id, (_b, c) => c && t9.setLink(c, { skip: null })), true)).child(pick("skip-drop", "Delete it", (cx) => { this.close(); cx.spawn((cx) => this.change(cx, (b) => t9.remove(b, id))); cx.notify(); })))))
        .when(Boolean(t9.link(card).by), (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(`Came up in: ${this.namely(t9.link(card).by)}`)))
        .when(Boolean(t9.link(card).copy) && kind !== "done", (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(`In a copy of the code: ${t9.link(card).copy?.at}. It is brought over to your folder with "Good: Done".`)))
        .when(Boolean(only), (e) => e.child(label(only.g.kind === "xor" ? "Only if chosen, one of" : "Only if chosen, one or more of")).child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(only.g.question)).child(h_flex().flex_wrap().gap(4).children(only.g.options.map((o, n) => pick(`take-${n}`, o, (cx) => this.choose(cx, only.g, n), only.g.picked.includes(n)).max_w(280).border_1().border_color(n === only.n ? t.accent : "#00000000")))))
        .when(choices.length > 0, (e) => e.child(label("Choices")).children(choices.map((g) => v_flex().w_full().p(8).gap(6).rounded(8).bg(t.background).border_1().border_color(t.border).child(div().whitespace_normal().text_size(11.5).child(g.question))
          .child(h_flex().flex_wrap().gap(4).children(g.options.map((o, n) => pick(`g-${g.id}-${n}`, o, (cx) => this.choose(cx, g, n), g.picked.includes(n)).max_w(280))))
          .child(h_flex().gap(4).items_center().children([["xor", "XOR: one"], ["or", "OR: one or more"]].map(([k, s]) => pick(`k-${g.id}-${k}`, s, (cx) => this.edit(cx, id, (b, me) => (t9.setKind(b, g.id, k), me)), g.kind === k))).child(div().flex_1()).child(iconButton(t, `ungate-${g.id}`, "trash", "Take the choice away: all its to-dos count then", (cx) => this.edit(cx, id, (b, me) => (t9.ungate(b, g.id), me)), { color: t.dim }).size(20))))))
        .when(kind === "todo" && !wait.length && !open_ && !left, (e) => e.child(h_flex().gap(6).child(button(t, "sheet-run", busy ? "Starting…" : `Start with ${agentOf(prefs().runner).short}`, (cx) => this.launch(cx, id), { primary: true, iconName: "play" })).when(!this.stacks.has(own), (x) => x.child(button(t, "sheet-stack", "Stack", (cx) => this.begin(cx, id), { iconName: "stack" })))))
        .when(kind === "doing" && gone, (e) => e.child(h_flex().child(button(t, "sheet-again", busy ? "Starting…" : "Start again", (cx) => this.launch(cx, id), { primary: true, iconName: "reload" }))))
        .when(Boolean(line), (e) => e.child(label("Progress")).child(line))
        .when(kind === "review" || (kind === "doing" && !gone), (e) => e.child(well(div()).py(6).child(Textarea.new(i.fix).w_full().text_size(11.5).text_color(t.foreground)))
          .child(h_flex().gap(6).child(button(t, "sheet-fix", busy ? "Sending…" : "Ask its agent", (cx) => { const fix = i.fix.value().trim(); if (fix) { this.launch(cx, id, fix); i.fix.set_value(""); } else i.fix.focus(); }, { iconName: "send" })).when(kind === "review", (x) => x.child(button(t, "sheet-done", "Good: Done", (cx) => this.approve(cx, id), { primary: true, iconName: "check" })))))
        .when(Boolean(t9.resultOf(card)), (e) => e.child(label("What its agent did")).child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(t9.resultOf(card))))
        .when(more.length > 0, (e) => e.child(label(`Asked ${more.length + 1} times`)).child(v_flex().w_full().gap(1).children([{ text: "The task" }, ...more].map((x, n, all) => {
          const now = n === all.length - 1 && kind === "doing";
          return h_flex().id(`turn-${n}`).w_full().gap(8).py(3).items_start().text_size(11.5).child(div().w(12).flex_none().text_color(t.dim).child(String(n + 1)))
            .child(div().flex_1().min_w(0).whitespace_normal().text_color(now ? t.foreground : t.muted).child(x.text ? (x.text.length > 240 ? `${x.text.slice(0, 240)}…` : x.text) : "Something, in its terminal"))
            .child(div().pt(2).flex_none().child(now ? (this.live.get(t9.link(card).id) === "working" ? spinner(t.working, 10) : div().size(6).rounded(3).bg(t.blocked)) : glyph("check", 10, t.ansi2)))
            .when(n > 0 && Boolean(x.text), (y) => y.child(iconButton(t, `split-${n}`, "think", "Work of its own: write it down as an idea too", (cx) => this.split(cx, id, x.text), { color: t.dim }).size(18)));
        }))))
        .when(prior.length + others.length > 0, (e) => e.child(label(prior.length ? "After" : "After: nothing, it can start")).child(h_flex().flex_wrap().gap(4)
          .children(prior.map((c) => pick(`after-${c.id}`, plainOf(c), (cx) => follow(cx, c, false), true).max_w(240).gap(5).tooltip("Click: it no longer waits for this one").child(glyph("close", 8, t.dim))))
          .children(others.map((c) => pick(`may-${c.id}`, `+ ${plainOf(c)}`, (cx) => follow(cx, c, true)).max_w(240).tooltip("Click: it waits for this one")))))
        .when(near.length > 0, (e) => e.child(label("Related")).child(h_flex().flex_wrap().gap(4).children(near.map((c) => pick(`near-${c.id}`, plainOf(c), (cx) => this.show(cx, c)).max_w(240).tooltip("They touch each other: see the notes")))))
        .when(Boolean(way), (e) => e.child(label("History")).child(way))
        .child(label("Category"))
        .child(h_flex().flex_wrap().gap(4).items_center().children(this.chips(t, card, { ...m, due: null }, true)).child(h_flex().h(22).w(96).px(8).items_center().rounded(11).bg(t.background).border_1().border_color(t.border).child(Input.new(i.tag).w_full().text_size(10.5).text_color(t.foreground))))
        .when(known.length > 0, (e) => e.child(h_flex().flex_wrap().gap(4).children(known.map((x) => pick(`known-${x}`, `+ ${x}`, (cx) => this.tag(cx, id, x)).bg(tint(hue(t, x), "1f")).text_color(hue(t, x))))))
        .child(label("Due date"))
        .child(h_flex().flex_wrap().gap(5).items_center().child(h_flex().h(26).w(126).pl(4).pr(8).gap(4).items_center().rounded(8).bg(t.background).border_1().border_color(t.border)
          .child(iconButton(t, "cal", "calendar", "Pick a day", (cx) => { const d = t9.dateOf(m.due ?? now); this.cal = this.cal ? null : { y: d.getFullYear(), m: d.getMonth() }; this.fit(); cx.notify(); }).size(20)).child(Input.new(i.due).flex_1().min_w(0).text_size(11).text_color(t.foreground)))
          .children([[0, "Today"], [1, "Tomorrow"], [7, "In a week"]].map(([n, s]) => pick(`in-${n}`, s, (cx) => this.due(cx, id, t9.plus(now, n)), m.due === t9.plus(now, n)))).when(Boolean(m.due), (e) => e.child(pick("no-due", "No date", (cx) => this.due(cx, id, null)))))
        .when(Boolean(this.cal), (e) => e.child(this.calendar(t, id, m.due)))
        .child(label(subs.length ? `Subtasks ${subs.filter((s) => s.done).length}/${subs.length}` : "Subtasks"))
        .children(subs.map((s) => h_flex().id(`sub-${s.at}`).gap(8).items_center().text_size(11.5).text_color(s.done ? t.dim : t.foreground).child(this.tick(t, `st-${s.at}`, s.done, 15, (cx) => this.edit(cx, id, (_b, c) => c && t9.checkSub(c, s.at)))).child(div().flex_1().min_w(0).whitespace_normal().child(s.text)).child(iconButton(t, `sd-${s.at}`, "close", "Remove", (cx) => this.edit(cx, id, (_b, c) => c && t9.dropSub(c, s.at)), { color: t.dim }).size(20))))
        .child(well(h_flex()).h(28).gap(6).child(glyph("plus", 11, t.dim)).child(Input.new(i.sub).flex_1().min_w(0).text_size(11.5).text_color(t.foreground)))
        .child(label("Notes")).child(well(div()).py(6).child(Textarea.new(i.notes).w_full().text_size(11.5).text_color(t.foreground)))
        .when(this.stacks.has(t9.stackOf(card)), (e) => { const own = t9.stackOf(card), r = this.stacks.get(own).r; return e.child(label("Stack")).child(v_flex().w_full().px(8).py(6).gap(4).rounded(8).bg(t.background).border_1().border_color(t.border).text_size(11)
          .child(h_flex().gap(6).items_center().child(this.badge(t, own)).child(div().flex_1()).child(pick("stack-off", "Take off", (cx) => this.edit(cx, id, (_b, c) => c && t9.setStack(c, null))).tooltip("The branch and its files stay")))
          .children([`${r.machine ?? "This computer"} · ${r.agent}`, r.branch, r.work].filter(Boolean).map((s, n) => div().id(`stack-at-${n}`).truncate().text_size(10).text_color(t.dim).tooltip(s).child(s)))); })
        .child(h_flex().flex_wrap().gap(6).child(button(t, "todo-copy", this.sent.get(id) === "copied" ? "Copied" : "Copy", (cx) => this.copy(cx, id), { iconName: "copy" })).child(div().flex_1()).child(button(t, "todo-delete", "Delete", (cx) => { this.close(); cx.spawn((cx) => this.change(cx, (b) => t9.remove(b, id))); cx.notify(); }, { danger: true, iconName: "trash" }))));
  }

  bar(t, folded) {
    const lanes = this.board.lanes, count = (k) => lanes[t9.laneOf(this.board, k)]?.cards.length ?? 0, p = prefs(), last = t9.doneLane(this.board), wide = this.width >= 660, space = active(), doneN = count("done");
    const line = ["todo", "doing", "review"].filter(count).map((k) => `${count(k)} ${{ todo: "to do", doing: "doing", review: "to review" }[k]}`).concat(doneN ? `${doneN} done` : []).join(" · ");
    // Folded, the bar tells what waits for the person and what is being done.
    const next = folded ? ["review", "doing"].flatMap((k) => lanes[t9.laneOf(this.board, k)].cards.map((c) => [c, k])).slice(0, this.width >= 900 ? 3 : 2) : [];
    return h_flex().id("todo-bar").h(BAR - 2).flex_none().pl(8).pr(6).gap(6).items_center()
      .on_mouse_down("left", (e, cx) => { if (e.click_count === 2) this.zoom(cx, !prefs().zoomed); })
      .child(h_flex().id("todo-fold").h(26).px(6).gap(7).min_w(0).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(folded ? "Show the board" : "Fold").on_click((_e, cx) => this.fold(cx, !folded))
        .child(glyph(folded ? "right" : "down", 9, t.dim)).child(glyph("kanban", 14, t.muted)).child(div().min_w(0).max_w(220).truncate().font_semibold().child(space?.name ?? "TODO")).when(Boolean(space?.machine), (e) => e.child(h_flex().gap(3).flex_none().items_center().text_size(10).text_color(t.dim).child(glyph("server", 10, t.dim)).child(space.machine))))
      .when(wide || folded, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child(line)))
      .child(h_flex().flex_1().min_w(0).gap(6).overflow_hidden().children(next.map(([c, k]) => h_flex().id(`next-${c.id}`).h(24).min_w(0).max_w(300).px(8).gap(6).items_center().rounded(7).cursor_pointer().bg(tint(t.foreground, "0c")).hover((s) => s.bg(t.hover)).text_size(11)
        .on_click((_e, cx) => { this.fold(cx, false); if (this.open !== c.id) this.show(cx, c); }).child(this.sign(t, k, 10)).child(div().min_w(0).truncate().child(plainOf(c))).children(this.news(t, c, k).slice(0, 1)))))
      .when(!folded && wide, (e) => e.child(h_flex().h(24).w(130).flex_none().px(8).gap(5).items_center().rounded(7).bg(t.background).border_1().border_color(this.filter.value() ? t.accent : t.border).child(glyph("search", 11, t.dim)).child(Input.new(this.filter).flex_1().min_w(0).text_size(11).text_color(t.foreground))))
      .when(!folded, (e) => e.child(iconButton(t, "todo-hide", "eye-off", p.hideDone ? "Show what is done" : "Hide what is done", (cx) => { save({ hideDone: !p.hideDone }); cx.notify(); }, { on: p.hideDone }))
        .child(iconButton(t, "todo-archive", "history", "What was put away: finished and old", (cx) => this.openArchive(cx), { on: this.menu === "archive" }))
        .when(doneN > 0, (x) => x.child(iconButton(t, "todo-clear", "trash", `Delete the ${doneN} finished`, (cx) => this.clear(cx, last), { color: this.sure ? t.blocked : null, on: Boolean(this.sure) })))
        // Who asks about ideas and does the to-dos.
        .child(h_flex().p(2).gap(1).flex_none().rounded(8).bg(t.background).children(AGENTS.map((a) => div().id(`runner-${a.id}`).w(26).h(20).flex().items_center().justify_center().rounded(6).cursor_pointer().bg(p.runner === a.id ? t.selected : "#00000000").opacity(p.runner === a.id ? 1 : 0.45).tooltip(`${a.name} asks about ideas and does the to-dos`).on_click((_e, cx) => { save({ runner: a.id }); cx.notify(); }).child(mark(t, a, 12))))))
      .child(h_flex().id("todo-boss").h(24).px(8).gap(5).flex_none().items_center().rounded(7).cursor_pointer().text_size(11).bg(tint(t.accent, this.boss() ? "26" : "14")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip("Ask about this board, or have it changed: a chat that knows every card and agent here")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.openBoss(cx)).child(this.hiring ? spinner(t.accent, 11) : glyph("bot", 13, t.accent)).when(this.width >= 760, (x) => x.child("Manager")))
      .child(iconButton(t, "todo-new", "plus", "Write an idea", (cx) => this.start(cx)))
      .child(iconButton(t, "todo-zoom", p.zoomed ? "shrink" : "expand", p.zoomed ? "Back to its size" : "Fill the main area", (cx) => this.zoom(cx, !p.zoomed), { on: p.zoomed }));
  }

  // Asks by turning red: the second press within three seconds deletes.
  clear(cx, lane) {
    if (!this.sure) { const mine = this.sure = {}; cx.notify(); cx.timer.after(3000, (cx) => { if (this.sure === mine) { this.sure = null; cx.notify(); } }); return; }
    this.sure = null;
    cx.spawn((cx) => this.change(cx, (b) => { if (b.lanes[lane]) b.lanes[lane].cards = []; return null; }));
  }

  render() {
    const t = theme(), p = prefs(), folded = p.folded, found = this.open ? t9.find(this.board, this.open) : null, full = Boolean(found) && this.width < SHEET + 420;
    const root = v_flex().id("tern-todo").relative().size_full().overflow_hidden().rounded(12).bg(t.background).border_1().border_color(t.border).text_size(11.5).text_color(t.foreground).on_size_change((s, cx) => this.resized(s, cx)).child(this.bar(t, folded));
    if (folded) return root;
    const lanes = full ? null : this.lanes(t);
    root.child(div().h(1).w_full().flex_none().bg(t.border)).when(Boolean(this.problem), (e) => e.child(div().px(12).py(4).text_size(10.5).text_color(t.blocked).child(this.problem)))
      .child(h_flex().flex_1().min_h(0).items_stretch().when(!full, (e) => e.child(lanes)).when(Boolean(found), (e) => e.child(this.sheet(t, found, full))));
    // The lower edge sets the height, like the edge between two panes. A double click: the usual height.
    if (!p.zoomed) root.child(div().id("todo-edge").absolute().left(0).right(0).bottom(0).h(6).cursor_row_resize().hover((s) => s.bg(tint(t.accent, "80"))).when(Boolean(this.edge), (e) => e.bg(tint(t.accent, "80")))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) return this.tall(cx, HEIGHT); this.edge = { y: e.position.y, from: this.height }; })
      .on_window_mouse_move((e, cx) => { const g = this.edge; if (!g) return; if (e.pressed_button !== "left") { this.edge = null; return cx.notify(); } this.tall(cx, g.from + (e.position.y - g.y) / zoom()); })
      .on_window_mouse_up("left", (_e, cx) => { if (this.edge) { this.edge = null; cx.notify(); } }));
    if (this.menu) root.child(this.pickList(t));
    return root;
  }
}
