// The to-do board over the panes. Each Space has one, also those on other computers: ideas, and what comes of them, on to
// Done. An idea is shaped in a chat that asks with choices (bridge/plan.mjs); its to-dos then stand in Todo, joined by what
// comes after what, and by choices (one of several, or one or more). They show as a flow beside the ideas, where a card's
// stage is its status and doesn't move it. The person starts each: its agent gets a pane in the Space, beside those of the others, and the card goes where the agent is: Doing
// while it works, Review / Fix when it stops, Done when the person says so. Only ideas are written by hand.
// The files are data/tern/todo-<space>.md in Herdr's folder; agents and people may edit them too.
import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, InputState, ScrollHandle, Input, TextareaState, Textarea } from "gpui-base";
import { agents, appHome, checking, exec, focused, home, notify, panes, readTextFile, run, setShared, settings, shared, spaces, theme, window as win, writeTextFile } from "herdr";
import { AGENTS, agentOf, api, here, newKey, openChats, place, roomOf } from "./api.js";
import { grill, interview } from "./bridge/plan.mjs";
import { brief } from "./bridge/manage.mjs";
import { agreed, nameCards, settle } from "./manager.js";
import { button, glyph, iconButton, mark, spinner, tint } from "./ui.js";
import { send } from "./send.js";
import * as stack from "./stack.js";
import * as copies from "./copies.js";
import { forget, vouch } from "./trust.js";
import * as together from "./together.js";
import * as doors from "./gates.js";
import { ROUNDS, examine, verdictIn } from "./review.js";
import { decisionIn, weigh } from "./judge.js";
import { order, setup } from "./setup.js";
import * as t9 from "./todos.js";
import * as past from "./flowlog.js";
import * as ef from "./execflow.js";
import * as jr from "./journal.js";
import { between, changed } from "./glide.js";
import { argvOf, choices, isModel, labelOf, modelsOn, pickOf, readModels, split, whole } from "./models.js";

const BLOCK = "tern-todo", PANES = "main", PREFS = "tern.board", BAR = 36, HEIGHT = 320, SHEET = 330, IDEAS = 236, SLIDE = 320, NARROW = 190; // under NARROW a block shows its name over the whole width, and of its buttons only the main one
const LIGHT = "claude:haiku"; // who sums up in AI mode when none was picked
const STAGES = { todo: "To do", doing: "Doing", review: "Review", done: "Done" };
const prefs = () => ({ folded: false, zoomed: false, height: HEIGHT, hideDone: false, runner: "claude", ...(shared(PREFS) ?? {}) });
const save = (v) => setShared(PREFS, { ...prefs(), ...v });
const today = () => t9.dayOf(new Date());
const zoom = () => settings()?.zoom ?? 1;
const read = (text) => t9.whole(t9.parse(text ?? t9.NEW));
const active = () => spaces().find((s) => s.active) ?? null;
const OLD = () => t9.spaceFile(appHome(), null); // the one board there was before each Space had its own
// The categories' colors, on a dark theme and on a light one: none that says something else on the board (the accent, a blue-green, is a button,
// orange at work, green done, red needs you).
const HUES = [["#a78bfa", "#6d28d9"], ["#6ea8fe", "#1d4ed8"], ["#f472b6", "#be185d"], ["#facc15", "#a16207"], ["#d9b99b", "#7c5a3a"], ["#e879f9", "#a21caf"]];
const bright = (c) => { const n = parseInt(/^#([0-9a-f]{6})/i.exec(c ?? "")?.[1] ?? "0", 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 128; };
const hue = (t, tag) => { const at = prefs().colors?.[tag.toLowerCase()]; return at == null ? t.muted : HUES[at % HUES.length][bright(t.background) ? 1 : 0]; };
const plainOf = (c) => t9.meta(c.text).plain || "Untitled";

// A block that got narrower has smaller letters too, down to 85 %: under that they can't be read. Set while a block is drawn.
let scale = 1;
const size = (n) => Math.round(n * scale * 4) / 4;
const scaleOf = (w) => 0.85 + 0.15 * Math.max(0, Math.min(1, (w - t9.LEAST) / (t9.NODE.w - t9.LEAST)));

// How wide a chip is, about: letters are as wide as each other here, and Korean, Chinese and Japanese ones wider.
const widths = new WeakMap(), textWide = (text, px) => [...String(text)].reduce((a, c) => a + (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff\uff00-\uff60]/.test(c) ? 1 : 0.61), 0) * px;
/** Notes how wide `el` is: its text, and `more` for what stands around it. */
const wide_ = (el, text, more) => { widths.set(el, textWide(text, size(10)) + more); return el; };

const dots = new WeakMap(); // a tag's chip -> its tag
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

/** A question's shape: a diamond, or where there is little room a box with pointed ends. As a fill, or as its edge. */
function diamond(w, h, thin, edge) {
  const id = `<>${w},${h},${thin},${edge}`;
  if (!curves.has(id)) {
    const k = thin ? Math.min(12, w / 4) : w / 2, m = edge / 2, p = [[m, h / 2], [k, m], ...(thin ? [[w - k, m]] : []), [w - m, h / 2], ...(thin ? [[w - k, h - m]] : []), [k, h - m]], b = edge ? PathBuilder.stroke(edge) : PathBuilder.fill();
    b.move_to(...p[0]); for (const q of p.slice(1)) b.line_to(...q);
    if (curves.size > 500) curves.clear();
    curves.set(id, b.close().build());
  }
  return curves.get(id);
}

/** What an agent wrote, without the marks of its Markdown. */
const plainly = (s) => String(s ?? "").replace(/\*\*|`+/g, "").replace(/^#+ /gm, "");

/** The arrow at a line's end: an open tip, as thin as the line, a little before the card. */
function arrow(points) {
  const [x, y] = points.at(-1), to = Math.sign(x - points.at(-2)[0]), id = `>${to}${x},${y}`;
  if (!to) { if (!curves.has(id)) curves.set(id, PathBuilder.stroke(1.25).move_to(x - 3.5, y - 5).line_to(x, y).line_to(x + 3.5, y - 5).build()); return curves.get(id); }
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
    this.gate = null; // {id, …}: the XOR, OR or AND whose details show instead, and its inputs
    this.scroll = ScrollHandle.new(); // of the ideas
    this.flowing = ScrollHandle.new();
    this.flowScroll = ScrollHandle.new(); // of the detailed Execution Flow view
    this.flow = null; // {cardId, sk, source, loading, error, turns, selected}
    this.journal = null; // what was asked in this Space: {path, text, sessions} (journal.js)
    this.looked = new Map(); // a followed card's own id -> {key, at, again}: what its agent was at when its turns were last read
    this.summing = new Set(); // the followed cards that a model sums up now
    this.most = null; // how many rows of the record show, once the person wanted more
    this.above = 0; // how high the record over the flow is
    this.wire = null; // {id, next, …}: a line being drawn from a block's dot
    this.cutting = null; // the line that was clicked
    this.heard = new Map(); // a card's own id -> when its agent's screen was last read while it worked
    this.spun = new Set(); // what agents came up with and Auto start has started: once each
    this.hand = new Set(); // blocks the person made or wants done again: with Auto start on they begin once they are written and can
    this.late = null; // {first, next, made}: a line to a block that was begun already, and the person says what to do
    this.deleting = null; // the card whose agent is there while it is to be deleted
    this.passed = new Set(); // cards that waited for the person when they clicked Auto start: it doesn't stop at those again
    this.judging = new Set(); // cards whose review is being started, read or acted on
    this.only = null; // the status that is looked for: the others fade
    this.halves = new Map(); // pane -> its size since it was split, until its tab shows: only then its terminal says so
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
    // While the blocks go to their new places the board is drawn for each step of the way: their lines go along.
    cx.timer.every(30, (cx) => { if (!this.moving || this.gliding) return; this.gliding = true; cx.spawn(async (cx) => { try { while (this.moving) { cx.notify(); await cx.sleep(16); } } finally { this.gliding = false; } }); });
    cx.timer.every(1200, (cx) => {
      if ((win()?.visible || this.board.lanes.some((l) => ["doing", "review"].includes(t9.kindOf(l)) && l.cards.some((c) => t9.link(c).run)) || this.going() || this.doors().some((g) => g.rs === "on")) && !this.busy && !this.looking) { this.looking = true; cx.spawn(async (cx) => { try { await this.load(cx); await this.look(cx); await this.follow(cx); await this.decisions(cx); this.spread(cx); this.rest(cx); await this.record(cx); await this.tidy(cx); await this.inform(cx); } finally { this.looking = false; } }); }
      if (win()?.visible && !prefs().folded && !this.journaling && this.seen) { this.journaling = true; cx.spawn(async (cx) => { try { await this.journalize(cx); } catch {} finally { this.journaling = false; } }); } // the next look tries again
      cx.spawn(async (cx) => { if (win()?.visible && await readModels(active()?.machine)) cx.notify(); });
      this.fit(); const minute = Math.floor(Date.now() / 60_000); if (this.minute !== minute) { this.minute = minute; cx.notify(); } // the day, and how long things take
    });
  }

  // ---- the file

  /** Which file, taken once: the person may go to another Space while something is under way. */
  at() { return { space: this.space, path: t9.spaceFile(appHome(), this.space ? { id: this.space } : null) }; }

  topic() { return active()?.id ?? null; }
  wake(cx) { this.turn(cx); }

  /** Another Space is shown: so is its board. */
  turn(cx) {
    const now = active()?.id ?? null;
    if (now === this.space || (now == null && spaces().length)) return;
    this.space = now;
    this.text = null; this.seen = false; this.problem = null; this.board = read(null); this.old = []; this.archive = []; this.log = this.journal = this.most = null; this.looked.clear();
    this.draft = this.menu = this.sure = this.wire = this.cutting = this.flow = null;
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
    if ((this.open && !t9.find(this.board, this.open)) || (this.gate && !doors.gateAt(this.board, this.gate.id))) this.close();
  }

  /** Changes the file as it is now, not as it was drawn: `edit(board)` returns the card it touched. */
  async change(cx, edit, at = this.at()) {
    // One after another, or two quick clicks would write over each other.
    const turn = (this.busy ?? Promise.resolve()).then(async () => {
      for (let again = 0; ; again++) {
        const was = await readTextFile(at.path), board = read(was), card = edit(board) ?? null, old = read(was), text = (t9.age(board, old), t9.rounds(board), t9.stamp(board, old, Date.now()), t9.write(board));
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
  wanted() { const p = prefs(); return p.folded ? BAR : Math.max(this.flow ? 440 : this.open || this.gate || this.late ? (this.cal ? 510 : 420) : 140, p.height); }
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
    if (!p.folded && !p.zoomed && !this.open && !this.gate && this.height >= 120 && Math.abs(this.height - p.height) > 3 && this.settled && Date.now() - (this.sized ?? 0) > 1000) save({ height: Math.round(this.height) });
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
      for (const c of gone) try { if (await copies.away((args) => this.git(args, on), c)) await forget(c, on); } catch {} // it stays then, with its branch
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
    this.listing = true; // where there is room for one side only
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

  close() { this.open = this.gate = this.late = this.deleting = this.flow = null; this.fields = null; this.cal = null; this.sized = Date.now(); this.settled = false; this.fit(); }
  show(cx, card) {
    if (this.open === card.id) { this.close(); return cx.notify(); }
    this.open = card.id; this.gate = this.late = this.deleting = null;
    this.cal = null;
    const f = this.fields = { result: TextareaState.new({ placeholder: "What came of it: the agents after it read this", value: t9.resultOf(card) }), title: InputState.new({ placeholder: "What has to be done", value: t9.meta(card.text).plain }), tag: InputState.new({ placeholder: "#category" }), due: InputState.new({ placeholder: "YYYY-MM-DD", value: t9.meta(card.text).due ?? "" }), sub: InputState.new({ placeholder: "Add a subtask" }), model: InputState.new({ placeholder: "Another model: its name, then Enter" }), notes: TextareaState.new({ placeholder: "Notes", value: t9.notes(card) }), fix: TextareaState.new({ placeholder: "What should it do as well, or differently?" }) };
    f.notes.set_auto_grow(2, 6); f.fix.set_auto_grow(2, 5); f.result.set_auto_grow(2, 6);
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
    f.model.on("submit", (_e, cx) => { const v = f.model.value().trim(), c = id() && t9.find(this.board, id())?.card; if (!v || !c) return; if (!isModel(v)) return notify({ title: "That isn't a model's name", body: v, level: "warning" }); f.model.set_value(""); this.setPick(cx, id(), `${this.picked(c).agent}:${v}`); });
    f.notes.on("blur", (_e, cx) => { const now = id() && t9.find(this.board, id()); if (now && f.notes.value().trim() !== t9.notes(now.card)) this.edit(cx, id(), (_b, c) => c && t9.setNotes(c, f.notes.value())); });
    f.result.on("blur", (_e, cx) => { const now = id() && t9.find(this.board, id()); if (now && t9.link(now.card).me && f.result.value().replace(/\s+/g, " ").trim() !== t9.resultOf(now.card)) this.edit(cx, id(), (_b, c) => c && t9.setResult(c, f.result.value())); });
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
      setup({ card: c.id, title: t9.meta(c.text).plain, notes: t9.notes(c), subs: t9.subs(c).filter((s) => !s.done).length, agent: prefs().stackAgent ?? this.picked(c).agent, records: this.records(), ...stack.placeNow(this.records(), prefs().stackAt ?? null) });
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
    const s = stack.told(r), ink = { working: t.working, needs: t.blocked, done: t.done, paused: t.muted }[s.tone];
    return h_flex().id(`stack-${id}`).h(16).max_w_full().min_w(0).px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).cursor_pointer().bg(tint(ink, "26")).text_color(ink).hover((x) => x.opacity(0.8))
      .tooltip({ working: "At work: click to look", needs: "It needs you: click to go there", done: "Finished: click for its last agent", paused: "Not running: click to go on" }[s.tone])
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.visit(id); })
      .child(s.tone === "working" ? spinner(ink, 9) : glyph(s.tone === "done" ? "check" : "stack", 10, ink)).child(div().min_w(0).truncate().child(s.tone === "needs" ? `${s.text} · needs you` : s.text));
  }

  // ---- an idea becomes to-dos: a chat asks, the person chooses and says yes, and the board makes the cards

  /** Opens the chat that shapes an idea, or that asks about a to-do until it is clear; or goes to it. */
  shape(cx, id) {
    const at = this.at(), spot = here();
    if (this.sent.get(id)) return;
    this.flag(cx, id, "starting");
    cx.spawn(async (cx) => {
      try {
        // Every card gets its id, so that the plan can name it.
        await this.change(cx, (b) => { for (const c of t9.cardsOf(b)) if (!t9.link(c).id) t9.setLink(c, {}); return t9.find(b, id)?.card; }, at);
        const card = await this.fresh(cx, id), chat = card && t9.link(card).chat, open = chat && openChats().find((c) => c.key === chat);
        if (!card) return;
        const kind = t9.kindOf(this.board.lanes[t9.find(this.board, card.id).lane]), word = kind === "todo" ? "Questions" : "Idea", { agent } = this.picked(card);
        if (open) return run("pane.focus", { pane: open.pane });
        if (prefs().zoomed) this.zoom(cx, false);
        // A chat can't run on another Windows computer: it runs here then, and reads there through hc.
        const away = spot.machine && (await exec("cmd", ["/c", "ver"], { on: spot.machine, timeout: 15_000 }).catch(() => null))?.code === 0;
        const to = away ? { cwd: home(), machine: null } : spot, key = newKey();
        if (kind === "todo") Object.assign(spot, { cwd: t9.folderOf(this.board, card) ?? t9.outOfCopy(this.board, spot.cwd) });
        const there = away ? { machine: spot.machine, folder: spot.cwd } : null;
        const text = kind === "todo" ? grill({ ...t9.about(this.board, card), there }) : interview({ idea: plainOf(card), notes: t9.notes(card), board: t9.told(this.board, card), into: this.goes(card), there });
        await api("open", { key, agent, cwd: to.cwd, machine: to.machine, title: `${word}: ${plainOf(card).slice(0, 60)}` });
        await api("prompt", { key, text });
        await this.change(cx, (b) => { const f = t9.find(b, card.id); return f && t9.setLink(f.card, { chat: key, at: Date.now(), ...(kind === "idea" && !t9.link(f.card).pick ? { pick: `${agent}:` } : {}) }); }, at);
        place("right", { view: "chat", agent, cwd: to.cwd, ...(to.machine ? { machine: to.machine } : {}), key }, word);
      } catch (e) { notify({ title: "The chat didn't open", body: e.message, level: "error" }); }
      finally { this.flag(cx, id, null); }
    });
  }

  /** What the choices make of the shown board, worked out once for it. */
  fates() { if (this.fated?.board !== this.board) this.fated = { board: this.board, is: t9.fates(this.board) }; return this.fated.is; }

  doors() { if (this.doored?.board !== this.board) this.doored = { board: this.board, is: t9.cardsOf(this.board).flatMap((c) => t9.gates(c)) }; return this.doored.is; }
  /** What is decided now: this.asks(id) says whether it is this one's turn. */
  asks(id) { if (this.asked_?.board !== this.board) this.asked_ = { board: this.board, is: new Set(t9.asking(this.board, this.fates()).map((g) => g.id)) }; return this.asked_.is.has(id); }

  /** The name of the process an idea is to be added to. */
  goes(card) { const { into } = t9.link(card), o = into && t9.cardsOf(this.board).find((c) => t9.link(c).id === into); return o ? plainOf(o) : null; }

  /** The person takes an option of a choice, or gives it back. */
  choose(cx, gate, n) {
    const at = this.at(), rev = this.doors().find((g) => g.id === gate.id)?.rev;
    cx.spawn(async (cx) => {
      let why = null; await this.change(cx, (b) => { const x = t9.choose(b, gate.id, n); if (typeof x === "string") { why = x; return null; } return x; }, at);
      if (why) return notify({ title: "It stays as it is", body: why, level: "warning" });
      if (rev) this.shut(rev);
      // The person has looked at the tries: what they take is good.
      const best = gate.kind === "best" && this.cardOf(this.doors().find((g) => g.id === gate.id)?.won);
      if (best && t9.kindOf(this.board.lanes[t9.find(this.board, best.id).lane]) === "review") { try { await this.finish(cx, best.id); } catch (e) { await this.hold(cx, t9.link(best).id, at, e.message); } return; }
      this.decided(cx, gate.id);
    });
  }
  /** What follows from a decision: a new round is counted anew, and with Auto start on what comes after it begins. */
  decided(cx, id) {
    const g = this.doors().find((x) => x.id === id), body = g ? t9.bodyOf(this.board, g) : [];
    for (const c of body) if (t9.kindOf(this.board.lanes[t9.find(this.board, c.id).lane]) === "todo") { const own = t9.link(c).id; this.live.delete(own); this.turns.delete(own); this.heard.delete(own); this.spun.delete(own); }
    const next = () => (this.going() ? (() => { const f = this.fates(), ids = t9.beyond(this.board, id); return this.able().filter((c) => { const g = f.of(c)?.g; return g?.id === id || g?.after.some((x) => ids.has(x)) || t9.link(c).after.some((x) => ids.has(x)); }); })() : []);
    if (next().length) this.startThese(cx, next, true);
  }

  // ---- an agent decides: whether a loop goes round again, which way it goes, which of several tries is the best (judge.js)

  setDoor(cx, id, how, at = this.at()) { return this.change(cx, (b) => doors.set(b, id, how), at); }
  /** With Auto start on each decision an agent has to make is given to one when it is time; what one says is heard. */
  async decisions(cx) {
    const at = this.at();
    for (const g of this.doors()) if (g.rs === "on") await this.answer(cx, g.id, at);
    if (this.going() && !this.many && !this.resuming) for (const g of t9.due(this.board, this.fates())) await this.letDecide(cx, g.id, at);
  }
  decider(g, home) { const idea = t9.kindOf(this.board.lanes[t9.find(this.board, home.id)?.lane]) === "idea" ? home : t9.ideaOf(this.board, home); return split(g.pick ?? (idea ? t9.link(idea).pick : null), prefs().runner); }
  async letDecide(cx, id, at = this.at()) {
    const key = `gate:${id}`, now = () => doors.gateAt(this.board, id), had = now();
    if (!had || this.judging.has(key) || this.space !== at.space) return;
    if (t9.mute(had.g)) return notify({ title: "It doesn't know by what to decide", body: "Open it and write what the agent should look at", level: "info" });
    if (!this.asks(id)) return notify({ title: "Not yet", body: "First all that leads to it has to be done", level: "info" });
    this.judging.add(key);
    try {
      // Written down first, so that it isn't started twice.
      if (await this.change(cx, (b) => { const x = doors.gateAt(b, id); return x && x.g.rs !== "on" ? doors.set(b, id, { rs: "on", rev: null, rat: Date.now() }) : null; }, at) == null) return;
      const { g, idea } = now(), own = [...doors.tries(this.board, g), ...t9.bodyOf(this.board, g)], on = active()?.machine ?? null, { agent, model, effort } = this.decider(g, idea);
      if (g.kind === "best") for (const c of own) { const { copy, lost } = t9.link(c); if (copy && !lost) await copies.keep((a) => this.git(a, on), copy); }
      const folder = own.map((c) => t9.link(c).dir ?? t9.folderOf(this.board, c)).find(Boolean) ?? t9.folderOf(this.board, idea) ?? t9.outOfCopy(this.board, here().cwd);
      const rev = await this.stand(cx, active(), { name: `Decide: ${g.question}`.slice(0, 28), argv: argvOf(agent, model, effort), task: weigh(this.board, g), folder, still: true, who: agentOf(agent).name });
      if (await this.change(cx, (b) => { const x = doors.gateAt(b, id); return x?.g.rs === "on" ? doors.set(b, id, { rev, rat: Date.now() }) : null; }, at) == null) this.shut(rev); // it was decided meanwhile
    } catch (e) { await this.unsure(cx, id, at, e.message); }
    finally { this.judging.delete(key); cx.notify(); }
  }
  /** The person has to decide it. */
  async unsure(cx, id, at, why) {
    const g = doors.gateAt(this.board, id)?.g; if (!g) return;
    await this.setDoor(cx, id, { rs: "held", why: why.replace(/\s+/g, " ").slice(0, 1500) }, at);
    notify({ title: "You have to decide", body: `${g.question} ${why}`.slice(0, 400), level: "warning" });
  }
  async answer(cx, id, at) {
    const key = `gate:${id}`, g = doors.gateAt(this.board, id)?.g; if (!g || this.judging.has(key)) return;
    const a = g.rev && agents().find((x) => x.address === g.rev), long = Date.now() - (g.rat ?? 0);
    if (!a) { if (long > 60_000) await this.unsure(cx, id, at, g.rev ? "The agent that decides is gone before it said anything" : "The agent that decides didn't start"); return; }
    const now = a.status === "blocked" || /^\[ . \] Action Required\b/.test(a.title ?? "") ? "needs" : a.status === "working" ? "working" : "idle";
    if (this.live.get(key) !== now) { this.live.set(key, now); if (now === "needs") notify({ title: "The agent that decides asks you something", body: g.question, level: "warning", action: { name: "pane.focus", args: { pane: a.pane } } }); cx.notify(); }
    if (now !== "idle") return;
    let said = null; try { said = decisionIn((await exec("hc", ["read", "--lines", "300", g.rev], { timeout: 15_000 })).stdout); } catch { return; } // the next look
    if (!said) { if (long > 60_000 && Date.now() - (a.since ?? g.rat) > 60_000) await this.unsure(cx, id, at, "The agent stopped without deciding: see what it says"); return; }
    if (said.ask) return this.unsure(cx, id, at, said.text);
    let why = null, still = true;
    await this.change(cx, (b) => { const x = doors.gateAt(b, id); still = x?.g.rs === "on" && x.g.rev === g.rev; if (!still) return null; const y = t9.decide(b, id, said.take, said.text); if (typeof y === "string") { why = y; return null; } return y; }, at);
    if (!still) return;
    if (why) return this.unsure(cx, id, at, `${why}: ${said.text}`);
    this.live.delete(key); this.shut(g.rev);
    const best = g.kind === "best" ? this.cardOf(g.after[said.take[0]]) : null, name = g.kind === "best" ? `Try ${said.take[0] + 1}` : g.kind === "and" ? "It is good" : said.take.map((n) => t9.labelOf(this.board, g, n)).join(", ");
    notify({ title: `${g.question} ${name}`.slice(0, 120), body: `${said.text}${best && t9.checks(this.board, best).me ? " · Your check, then it goes on" : ""}`.slice(0, 400), level: "success" });
    this.decided(cx, id);
  }
  /** It isn't left to the agent any longer. */
  stopDecide(cx, id) { const rev = this.doors().find((g) => g.id === id)?.rev; cx.spawn(async (cx) => { await this.setDoor(cx, id, { rs: null, rev: null, rat: 0 }); this.live.delete(`gate:${id}`); if (rev) this.shut(rev); cx.notify(); }); }

  // ---- a to-do is done: its agent gets a pane in this Space, on one screen with the others'

  /** Who does a card, or asks about it: {agent, model, effort, own, label, name}. `own`: picked for this card; else it is as with its idea, or the one an idea got last. */
  picked(card) {
    const all = modelsOn(active()?.machine), l = t9.link(card);
    if (this.picks?.board !== this.board) this.picks = { board: this.board, of: new Map(this.board.lanes.filter((x) => t9.kindOf(x) === "idea").flatMap((x) => x.cards.map((c) => [t9.link(c).id, t9.link(c).pick]))) };
    const p = { ...split(l.pick ?? this.picks.of.get(l.from), prefs().runner), own: Boolean(l.pick) };
    const is = whole(all, p), label = labelOf(all, p.agent, is.model, is.effort);
    return { ...p, label, name: [label.name, label.effort].filter(Boolean).join(" · ") };
  }
  /** On an idea it is also for its to-dos, and for the ideas that come: what stands on the board already keeps who it had. */
  setPick(cx, id, pick) {
    const idea = t9.kindOf(this.board.lanes[t9.find(this.board, id)?.lane]) === "idea", was = prefs().runner, now = split(pick, was).agent;
    this.edit(cx, id, (b, c) => {
      if (!c) return null;
      if (idea && now !== was) for (const x of t9.cardsOf(b)) { const l = t9.link(x); if (x !== c && !l.pick && !l.from) t9.setLink(x, { pick: `${was}:` }); }
      return t9.setLink(c, idea ? { pick } : { pick, me: false });
    });
    if (idea && now !== was) save({ runner: now });
  }

  launch(cx, id, fix = null) {
    cx.spawn(async (cx) => { try { await this.launched(cx, id, fix); } catch (e) { notify({ title: fix ? "It wasn't sent" : "It didn't start", body: e.message, level: "error" }); } });
  }

  /** `fix`: what its agent is asked on top of the task. It goes to the same agent while that is there. */
  /** The agent of the to-do before, when it can go on with this one: it is there, has nothing to do, is the kind that is
   *  picked and was started in this folder. {card, run, address, pane, turn}, or null: then a new one starts. */
  async heir(card, { agent, model, effort }, spot, ran) {
    const last = t9.heirOf(this.board, card), had = last && t9.link(last).ran;
    if (last && (had ? had !== ran : model || effort)) return null; // another model
    const a = last && this.agentAt(last), same = (x) => String(x ?? "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
    if (!a || !["idle", "done"].includes(a.status)) return null;
    try {
      const x = JSON.parse((await exec("hc", ["ls", "--json"], { timeout: 15_000 })).stdout).terminals.find((y) => y.address === a.address);
      if (!x || !(x.turn > 0) || x.agent !== { claude: "claude-code", codex: "codex", agy: "antigravity" }[agent] || !["idle", "done"].includes(x.status) || (spot.cwd && same(t9.link(last).dir ?? x.cwd) !== same(spot.cwd))) return null; // a shell around the agent may say another folder than the one it was started in
      return { card: last, run: t9.link(last).run, address: a.address, pane: a.pane, turn: x.turn };
    } catch { return null; }
  }

  async launched(cx, id, fix = null, { beside = false, still = false, folder = null, tries = 0 } = {}) {
    const at = this.at(), space = active(), near = here(), first = t9.find(this.board, id)?.card, spot = { ...near, cwd: folder ?? (first && (t9.link(first).dir ?? t9.folderOf(this.board, first))) ?? t9.outOfCopy(this.board, near.cwd) };
    if (this.sent.get(id) || !space) throw new Error("It is starting already");
    this.flag(cx, id, "starting");
    try {
      let card = await this.fresh(cx, id);
      if (!card) throw new Error("The card is gone");
      if (t9.link(card).me) throw new Error("This one is yours: say when you did it, or give it to an agent");
      if (!fix && t9.link(card).chat) throw new Error("Its questions are still open: answer them first, or close that chat");
      const wait = t9.waits(this.board, card);
      const fate = this.fates(), open = fate.open(card);
      if (!fix && fate.left(card)) throw new Error("It is left out: another option was taken");
      if (!fix && open) throw new Error(`First choose: ${open.question}`);
      if (wait.length && !fix) throw new Error(`It comes after: ${wait.map(plainOf).join(", ")}`);
      if (!fix && t9.link(card).redo) {
        // It was done once: its agent goes on from there, and a copy it works in gets what the folder has now.
        const c = t9.link(card).copy, on = space.machine ?? null; let both = [];
        if (c) {
          const turn = (this.joining ?? Promise.resolve()).catch(() => {}).then(() => copies.renew((args) => this.git(args, on), c)); this.joining = turn;
          const r = await turn; both = r.conflicts;
          const to = await this.relink(cx, t9.link(card).id, (_b, x) => t9.setLink(x, { copy: { ...c, base: r.base } }), at); card = to && t9.find(this.board, to)?.card; if (!card) throw new Error("The card changed: start it again");
        }
        fix = t9.redone(this.board, card, both);
      }
      // Beside others it works in a copy of the code of its own, so that they can't get in each other's way.
      const doing = this.board.lanes[t9.laneOf(this.board, "doing")].cards.some((c) => c.id !== card.id && t9.link(c).run && this.live.get(t9.link(c).id) !== "gone");
      const contest = t9.contestOf(this.board, card); // one of several tries is always apart from the others
      if (!t9.link(card).copy && !t9.link(card).run && (beside || doing || contest) && spot.cwd) {
        const copy = await this.split_(card, spot), at_ = copy && await this.change(cx, (b) => { const f = t9.find(b, card.id); return f && t9.setLink(f.card, { copy }); }, at);
        if (copy) { card = at_ && t9.find(this.board, at_)?.card; if (!card) throw new Error("The card changed: start it again"); }
      }
      const { copy } = t9.link(card), who = this.picked(card), { agent, model, effort } = who, is = whole(modelsOn(space.machine), who), ran = pickOf(agent, is.model, is.effort);
      const own = t9.link(card).id ?? t9.newId(), there = this.agentAt(card), was = t9.link(card).run, next = fix ? null : await this.heir(card, who, spot, ran);
      const go = (tab, turn = 0) => this.change(cx, (b) => { const mine = t9.link(card).id && t9.cardsOf(b).find((c) => t9.link(c).id === t9.link(card).id), f = t9.find(b, mine?.id ?? card.id); if (!f) return null; t9.setLink(f.card, { id: own, run: tab, did: null, at: Date.now(), turn: tab === was ? t9.link(f.card).turn : turn, dir: tab === was ? t9.link(f.card).dir : spot.cwd, who: tab === was ? t9.link(f.card).who : agent, ran: tab === was ? t9.link(f.card).ran : ran, rs: null, rev: null, rat: 0, tries, stale: Boolean(fix), redo: false, ...(next && tab === next.run ? { found: t9.link(next.card).found } : {}) }); // what it said for the card before still stands on its screen
        if (!fix) t9.setReview(t9.setResult(f.card, ""), ""); if (fix) t9.setAsked(f.card, [...t9.asked(f.card), { at: Date.now(), turn: tab === was ? 0 : 1, run: tab, text: fix }]); return t9.move(b, card.id, t9.laneOf(b, "doing"), 0); }, at);
      if (prefs().zoomed) this.zoom(cx, false);
      this.dismiss(card);
      if (fix && there) {
        await send(there.address, fix);
        await go(was);
        if (!still) run("pane.focus", { pane: there.pane });
      } else if (next && await this.pass(cx, next, null, at)) {
        // The agent is this card's from here on. The one before lets go of it first, or it would be taken for at work again.
        const last = t9.link(next.card).id;
        try { await send(next.address, t9.order(this.board, card, null, next.card)); } catch (e) { await this.pass(cx, next, next.run, at); throw e; }
        this.live.delete(last); this.turns.delete(last);
        await go(next.run, next.turn + 1);
        if (!still) run("pane.focus", { pane: next.pane });
      } else {
        const text = t9.order(this.board, card, fix);
        await vouch(agent, copy, space.machine);
        await go(await this.stand(cx, space, { name: plainOf(card).slice(0, 28), argv: argvOf(agent, model, effort), task: text, folder: copy ? copies.inside(copy) : spot.cwd ?? null, still, who: agentOf(agent).name }));
      }
      this.live.set(own, "starting");
    } finally { this.flag(cx, id, null); }
  }

  /** A finished card gives its agent away, or gets it back (`to`). Null: it isn't its own anymore. */
  pass(cx, { card, run: had }, to, at) { return this.relink(cx, t9.link(card).id, (_b, c) => (t9.link(c).run === (to ? null : had) ? t9.setLink(c, { run: to }) : null), at); }

  /** Starts an agent in a pane beside those of the other to-dos, or in a tab where there is no room. Its terminal's address. */
  stand(cx, space, job) {
    // One after another: the new pane is known by not having been there before.
    const turn = (this.standing ?? Promise.resolve()).catch(() => {}).then(() => this.stand_(cx, space, job));
    this.standing = turn;
    return turn;
  }
  async stand_(cx, space, { name, argv, task, folder, still, who }) {
    const on = space.machine ?? null, now = spaces().find((s) => s.id === space.id) ?? space, tabs = new Set(now.tabs.map((x) => x.id)), all = panes(), had = new Set(all.map((p) => p.pane)), was = focused()?.pane ?? null;
    const runs = new Set(t9.cardsOf(this.board).flatMap((c) => [t9.link(c).run, t9.link(c).rev, ...t9.gates(c).map((g) => g.rev)]).filter(Boolean)), can = folder && (!together.windows(folder) || (await exec("where", ["pwsh"], { on, timeout: 20_000 }).then((r) => r.code === 0, () => false)));
    let at = null;
    for (const tab of can ? together.tabsFor(now.tabs.find((x) => x.active)?.id ?? null, all.filter((p) => tabs.has(p.tab)), runs) : []) {
      const s = together.spot(all.filter((p) => p.tab === tab).map((p) => ({ pane: p.pane, ...this.sizeOf(p) })));
      if (s) { at = { ...s, tab }; break; }
    }
    if (at) run("pane.split", { pane: at.pane, direction: at.direction, argv: together.command(folder, [...argv, task]) });
    else run("tab.new", { space: space.id, name: "TODO", argv, task, ...(folder ? { folder } : {}), ...(still ? { focus: false } : {}) });
    let made = null;
    for (let i = 0; i < 60 && !made; i++) { await cx.sleep(250); const ours = new Set(spaces().find((s) => s.id === space.id)?.tabs.map((x) => x.id)); made = panes().find((p) => p.terminal && !had.has(p.pane) && (at ? p.tab === at.tab : ours.has(p.tab) && !tabs.has(p.tab))) ?? null; }
    if (!made) throw new Error(`No pane came up${on ? ` on ${on}` : ""}. Is ${who} installed there?`);
    // A tab that isn't shown doesn't lay out its panes: until it shows, they count as halved.
    if (at?.half) for (const pane of [at.pane, made.pane]) this.halves.set(pane, { ...at.half, at: Date.now() });
    run("pane.rename", { pane: made.pane, name });
    if (!still) run("pane.focus", { pane: made.pane });
    else if (was && focused()?.pane === made.pane) run("pane.focus", { pane: was });
    return made.terminal;
  }
  /** A pane's size, or null. */
  sizeOf(p) { const h = this.halves.get(p.pane); return h ? { w: h.w, h: h.h } : roomOf(p); }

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
    if (!this.many) this.startThese(cx, () => t9.ready(this.board, idea));
  }

  /** Auto start is one switch for the board: it runs until a card comes to a look of the person, and then turns itself off. */
  going() { return Boolean(prefs().autos?.[this.space]); }
  setGoing(on, space = this.space) { const { [space]: _, ...rest } = prefs().autos ?? {}; save({ autos: on ? { ...rest, [space]: true } : rest }); }
  waiting() { return t9.waiting(this.board, (c) => ["working", "needs", "starting"].includes(this.live.get(t9.link(c).id)) || this.judging.has(t9.link(c).id)); }
  /** Is it one the person put in, open now, that could start as soon as it is written? */
  able_(id) { const c = id && t9.find(this.board, id)?.card; return Boolean(c) && this.hand.has(t9.link(c).id) && t9.ready(this.board, null, this.fates()).includes(c); }
  /** What it would begin with. A block that says nothing yet has no work for an agent. */
  able() { return t9.ready(this.board, null, this.fates()).filter((c) => !t9.blank(c)); }

  /** The person clicks it: what waits only for their look is done with that, and it goes on. While it runs: nothing new starts. */
  auto(cx) {
    if (this.going()) { this.setGoing(false); return cx.notify(); }
    if (this.resuming || !this.seen) return;
    const at = this.at(), good = this.waiting().good.map((c) => t9.link(c).id);
    this.resuming = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        for (const own of good) {
          const c = this.space === at.space && this.cardOf(own);
          if (c) try { await this.finish(cx, c.id); } catch (e) { await this.hold(cx, own, at, e.message); }
        }
        if (this.space !== at.space) return;
        const w = this.waiting();
        this.passed = new Set([...w.good, ...w.stuck].map((c) => t9.link(c).id));
        if (!this.able().length && t9.still(this.board)) return notify({ title: "Nothing to start", body: t9.cardsOf(this.board).some(t9.blank) ? "Write into the new blocks what has to be done" : w.stuck.length ? `Look at this first: ${w.stuck.map(plainOf).join(", ")}` : "Every block is done", level: "info" });
        this.spun.clear(); this.setGoing(true);
        if (this.able().length) this.startThese(cx, () => this.able(), true);
      } finally { this.resuming = false; cx.notify(); }
    });
  }

  /** With Auto start on, what agents came up with starts too, and what the person puts in once they have written it: also while they still work: side by side, a few at once. */
  spread(cx) {
    if (!this.going() || this.many || this.resuming || !this.seen) return;
    const w = this.waiting(); if ([...w.good, ...w.stuck].some((c) => !this.passed.has(t9.link(c).id))) return; // it is about to stop
    const room = t9.LIMITS.once - this.board.lanes[t9.laneOf(this.board, "doing")].cards.filter((c) => !t9.link(c).auto).length, own = this.able().filter((c) => this.hand.has(t9.link(c).id) && c.id !== this.open && ![this.late?.first, this.late?.next].includes(t9.link(c).id)), ids = [...new Set([...t9.thoughtUp(this.board, this.fates()), ...own])].map((c) => t9.link(c).id).filter((x) => !this.spun.has(x)).slice(0, Math.max(0, room));
    if (!ids.length) return;
    for (const x of ids) this.spun.add(x);
    this.startThese(cx, () => (this.going() ? this.able().filter((c) => ids.includes(t9.link(c).id)) : []), true);
  }

  /** It stops where the person has to look, and when nothing is left. */
  rest(cx) {
    if (!this.going() || this.many || this.resuming || this.judging.size || this.sent.size || !this.seen) return;
    const w = this.waiting(), all = [...w.good, ...w.stuck], ids = new Set(all.map((c) => t9.link(c).id));
    for (const x of this.passed) if (!ids.has(x)) this.passed.delete(x);
    const now = all.filter((c) => !this.passed.has(t9.link(c).id));
    if (!now.length && (this.late || !t9.still(this.board, this.fates()) || this.able_(this.open))) return; // the person is writing a block
    this.setGoing(false); cx.notify();
    if (!now.length && t9.ready(this.board, null, this.fates()).some(t9.blank)) notify({ title: "Auto start ended: a new block says nothing yet", body: "Write into it what has to be done, then click Auto start again", level: "info" });
    if (now.length) notify({ title: "Auto start stopped: look at it", body: `${now.map(plainOf).join(", ")}. ${now.some((c) => w.stuck.includes(c)) ? "It needs an answer from you." : "Is it good? Click Auto start again, and it goes on."}`, level: "success" });
  }

  /** A card is done: with Auto start on, the agents of what comes after it begin; and the person hears what is theirs. */
  advance(cx, own) {
    if (!own) return;
    const { mine, asks } = t9.opened(this.board, own);
    const me = t9.cardsOf(this.board).find((c) => t9.link(c).id === own), idea = me && t9.ideaOf(this.board, me), f = this.fates(), end = this.board.lanes[t9.doneLane(this.board)].cards;
    if (idea && t9.partsOf(this.board, idea).every((c) => (end.includes(c) || t9.done(c) || f.left(c)) && !t9.link(c).old) && !t9.undecided(this.board, [idea, ...t9.partsOf(this.board, idea)], f)) notify({ title: "The whole process is done", body: plainOf(idea), level: "success" });
    const ask = this.doors().filter((g) => !g.ai && (g.after.includes(own) || t9.bodyOf(this.board, g).includes(me)) && this.asks(g.id)); if (ask.length) notify({ title: "Your turn: decide", body: ask.map((g) => g.question).join(", "), level: "info" });
    if (mine.length) notify({ title: "Your turn", body: mine.map(plainOf).join(", "), level: "info" });
    if (asks.length && this.going()) notify({ title: "Agents came up with more: look, then start it", body: asks.map(plainOf).join(", "), level: "info" });
    const next = () => (this.going() ? t9.opened(this.board, own).agents.filter((c) => !t9.blank(c)) : []);
    if (next().length) this.startThese(cx, next, true);
  }

  /** Starts what `which` names, once what was asked before is started: two cards can be done at nearly the same time. `there`: in the folder their process is worked on in. */
  startThese(cx, which, there = false) {
    const space = this.space, last = this.starting;
    let ended;
    this.starting = new Promise((r) => { ended = r; });
    this.many = true; cx.notify();
    cx.spawn(async (cx) => {
      await last;
      const list = this.space === space ? which().map((c) => c.id) : [], names = [];
      let n = 0;
      // Every card gets its name first: positions in the file change as cards go to Doing.
      try {
        await this.change(cx, (b) => { for (const c of t9.cardsOf(b)) if (!t9.link(c).id) t9.setLink(c, {}); return null; });
        const own = list.map((x) => t9.find(this.board, x)?.card).filter(Boolean).map((c) => t9.link(c).id);
        for (const x of own) {
          if (this.space !== space) break;
          const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === x);
          if (c) try { await this.launched(cx, c.id, null, { beside: own.length > 1, still: true, folder: t9.folderOf(this.board, c) }); n++; names.push(plainOf(c)); } catch (e) { notify({ title: `It didn't start: ${plainOf(c)}`, body: e.message, level: "error" }); }
        }
        if (n === 1 && there) notify({ title: "It goes on", body: `Started: ${names[0]}`, level: "info" });
        if (n > 1) notify({ title: `${n} started side by side`, body: "Each in a pane, and with git in a copy of the code of its own", level: "success" });
      } finally { this.many = false; ended(); cx.notify(); }
    });
  }

  /** It is good: what was made in a copy is brought over to the folder, one after another; then it is done. */
  async finish(cx, id) {
    const at = this.at(), card = await this.fresh(cx, id), { copy, id: own } = card ? t9.link(card) : {};
    if (!card) throw new Error("The card is gone");
    // "Good" on one of several tries takes it.
    const contest = t9.contestOf(this.board, card);
    if (contest && !contest.picked.length) {
      let why = null; await this.change(cx, (b) => { const x = t9.win(b, contest.id, contest.after.indexOf(own)); if (typeof x === "string") { why = x; return null; } return x; }, at);
      if (why) throw new Error(why);
      if (contest.rev) this.shut(contest.rev);
      return this.finish(cx, this.cardOf(own).id);
    }
    this.dismiss(card);
    if (!copy) { const to = await this.change(cx, (b) => { const c = t9.find(b, card.id)?.card; return c && t9.move(b, t9.setLink(c, { old: false }).id, t9.laneOf(b, "done"), 0); }, at); if (to != null) this.advance(cx, own); return to; }
    const on = active()?.machine ?? null, turn = (this.joining ?? Promise.resolve()).catch(() => {}).then(() => copies.bring((args) => this.git(args, on), copy, plainOf(card)));
    this.joining = turn;
    this.flag(cx, id, "starting");
    try {
      const r = await turn;
      await this.relink(cx, own, (b, c) => { t9.setLink(c, { copy: { ...copy, base: r.base }, ...(r.conflicts ? {} : { old: false }) }); return r.conflicts ? c : t9.move(b, c.id, t9.laneOf(b, "done"), 0); }, at);
      if (!r.conflicts) { this.advance(cx, own); return true; }
    // Its own agent knows what it meant: it settles what both changed.
      this.flag(cx, id, null);
      const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === own);
      if (c) await this.launched(cx, c.id, `The folder has changed since in the same places. Both versions are marked with conflict markers now, in: ${r.conflicts.slice(0, 20).join(", ")}. Settle them so that both changes hold, take the markers out, check it, and leave the merge itself to me.`, { still: true, tries: t9.link(c).tries });
      notify({ title: "Two to-dos changed the same places", body: `Its agent joins them now, then it comes back to Review: ${plainOf(card)}`, level: "warning" });
      return false;
    } finally { this.flag(cx, id, null); }
  }

  /** The agent in a card's pane. Cards from before had a tab each, and its id: `follow` gives them the terminal's address. */
  agentAt(card) { const { run: at } = t9.link(card); return at ? agents().find((a) => a.address === at || a.tab === at) ?? null : null; }
  paneAt(card) { const { run: at } = t9.link(card); return at ? panes().find((p) => p.terminal && (p.terminal === at || p.tab === at)) ?? null : null; }

  /** To the card's agent, or to the chat of its idea. */
  goTo(cx, card) {
    const l = t9.link(card), pane = l.chat ? openChats().find((c) => c.key === l.chat)?.pane : this.agentAt(card)?.pane ?? this.paneAt(card)?.pane;
    if (pane) return run("pane.focus", { pane });
    // The chat's pane was closed: it goes on where it was.
    if (l.chat) cx.spawn(async () => { try { const r = await api("plan", { key: l.chat }); if (r.agent) place("right", { view: "chat", agent: r.agent, cwd: r.cwd, ...(r.machine ? { machine: r.machine } : {}), key: l.chat }, "Questions"); } catch (e) { notify({ title: "The chat didn't open", body: e.message, level: "error" }); } });
  }

  // ---- auto-tracking live Space sessions (terminal agents + Tern chats)

  tracking() { return prefs().autoTracks?.[this.space] !== false; }
  setTracking(on, space = this.space) { save({ autoTracks: { ...(prefs().autoTracks ?? {}), [space]: Boolean(on) } }); }
  suppressedSet(space = this.space) { return new Set(prefs().suppressed?.[space] ?? []); }
  suppress(sk, space = this.space) {
    if (!sk || !space) return;
    const all = prefs().suppressed ?? {}, next = [...new Set([...(all[space] ?? []), sk])];
    save({ suppressed: { ...all, [space]: next } });
  }

  hasFlow(card) { const l = t9.link(card); return Boolean(l.chat || l.run); }

  /** Collects active AI sessions in the current Space and syncs them into the board. */
  async syncLive(cx, at) {
    if (!this.tracking()) return;
    const space = spaces().find((s) => s.id === at.space);
    if (!space) return;
    const tabIds = new Set(space.tabs.map((x) => x.id));
    const spacePanes = panes().filter((p) => tabIds.has(p.tab));
    const paneIds = new Set(spacePanes.map((p) => p.pane));
    const bossKey = this.boss()?.key;
    const stackTerms = new Set([...this.stacks.values()].flatMap(({ r }) => [r.runner, ...(r.stages ?? []).flatMap((s) => [s.terminal, s.view])]).filter(Boolean));
    const blocked = this.suppressedSet(at.space);
    const appMap = { "claude-code": "claude", codex: "codex", antigravity: "agy" };
    const sessions = [];

    for (const a of agents()) {
      if (!tabIds.has(a.tab) && !paneIds.has(a.pane)) continue;
      if (stackTerms.has(a.address)) continue;
      const sk = `term:${a.address}`;
      if (blocked.has(sk)) continue;
      const asks = /^\[ . \] Action Required\b/.test(a.title ?? "");
      const state = asks || a.status === "blocked" ? "needs" : a.status === "working" ? "working" : "idle";
      const pane = spacePanes.find((p) => p.pane === a.pane || p.terminal === a.address);
      sessions.push({
        sk,
        run: a.address,
        tab: a.tab,
        chat: null,
        agent: appMap[a.app] ?? a.app,
        title: a.title || (pane?.cwd ? pane.cwd.replace(/[\\/]+$/, "").split(/[\\/]/).pop() : ""),
        cwd: pane?.cwd ?? space.folder ?? null,
        state,
        active: state === "working" || state === "needs" || a.status === "done",
      });
    }

    for (const c of openChats()) {
      if (!paneIds.has(c.pane) || c.lasting || c.key === bossKey) continue;
      const sk = `chat:${c.key}`;
      if (blocked.has(sk)) continue;
      const state = c.state === "working" ? "working" : c.state === "needs" ? "needs" : "idle";
      const hasTitle = Boolean(c.title) && !/^(new chat|untitled)$/i.test(String(c.title).trim());
      sessions.push({
        sk,
        run: null,
        tab: null,
        chat: c.key,
        agent: c.agent,
        title: c.title || "",
        cwd: c.cwd ?? space.folder ?? null,
        state,
        active: state === "working" || state === "needs" || hasTitle,
      });
    }

    for (const c of t9.cardsOf(this.board)) { const l = t9.link(c), s = l.auto && l.chat && sessions.find((x) => x.sk === l.sk); if (s) this.live.set(l.id, s.state); }
    // Check against a dry-run copy first so we avoid unnecessary disk writes.
    const probe = t9.parse(t9.write(this.board));
    let dirty = false;
    for (const s of sessions) if (t9.syncSession(probe, s)) dirty = true;
    const liveKeys = new Set(sessions.map((s) => s.sk));
    for (const c of probe.lanes[t9.laneOf(probe, "doing")]?.cards ?? []) {
      const l = t9.link(c);
      if (l.auto && l.sk && !liveKeys.has(l.sk)) dirty = true;
    }
    if (!dirty) return;

    await this.change(cx, (b) => {
      let last = null;
      const now = Date.now();
      for (const s of sessions) last = t9.syncSession(b, s, now) ?? last;
      for (const c of [...(b.lanes[t9.laneOf(b, "doing")]?.cards ?? [])]) {
        const l = t9.link(c);
        if (l.auto && l.sk && !liveKeys.has(l.sk)) {
          last = t9.move(b, c.id, t9.laneOf(b, "review"), 0);
        }
      }
      return last;
    }, at);
  }

  /** Opens the full Execution Flow view for a card with a linked chat or terminal agent. */
  openFlow(cx, card, want = null) {
    const l = t9.link(card);
    this.open = null; this.gate = null; this.late = null; this.deleting = null; this.fields = null;
    this.flow = { cardId: card.id, linkId: l.id, sk: l.sk, source: null, loading: true, error: null, turns: [], selected: null, want };
    this.sized = Date.now(); this.settled = false; this.fit();
    cx.notify();
    cx.spawn((cx) => this.loadFlow(cx, card.id));
  }

  /** Its card, also after its words or its lane changed. */
  flowAt() { const f = this.flow; if (!f) return null; const c = f.linkId ? this.cardOf(f.linkId) : null; return t9.find(this.board, c?.id ?? f.cardId); }

  /** What a card's chat or its agent's session log says of its turns: {turns, source, total}, or null. */
  async turnsOf(card) {
    const l = t9.link(card), a = this.agentAt(card);
    if (l.chat) {
      const r = (await api("watch", { want: { [l.chat]: { rev: 0, epoch: null } }, wait: 0 }))?.chats?.[l.chat];
      if (r?.entries?.length) return { turns: ef.fromChatEntries(r.entries, r.head), source: "chat", total: 0 };
    }
    // Which log is this terminal's is known on its own computer only.
    if (l.run && (a?.address || l.log) && !active()?.machine) try {
      const out = await exec("node", [`${appHome()}/mods/tern/read-flow.mjs`, a?.address ?? "", l.log ?? ""], { timeout: 15_000 }), r = out.code === 0 ? JSON.parse(out.stdout) : {};
      if (r.turns?.length) return { turns: r.turns, source: "log", total: r.total };
    } catch {}
    return null;
  }

  // ---- the record of the Space: what the person asked its agents and chats, by time (journal.js)

  followed() { const idea = t9.liveIdea(this.board); return idea ? t9.partsOf(this.board, idea).filter((c) => t9.link(c).auto && t9.link(c).id) : []; }

  /** Reads the turns of those that came to something else since, and has a light model sum up what is new, when one is picked. */
  async journalize(cx) {
    const at = this.at(), cards = this.followed(), path = jr.journalFile(at.path);
    if (!at.space || (!cards.length && !this.journal)) return;
    if (this.journal?.path !== path) { const text = await readTextFile(path); if (this.space !== at.space) return; this.journal = { path, text, sessions: jr.parse(text) }; cx.notify(); }
    const mine = this.journal, was = JSON.stringify(mine.sessions);
    await jr.abreast(cards, jr.READS, async (card) => {
      const l = t9.link(card), a = this.agentAt(card), live = this.live.get(l.id), key = `${live} ${a?.since ?? ""}`, had = this.looked.get(l.id), turns = mine.sessions[l.id]?.turns ?? [], now = Date.now();
      // Once more a little later: its log can come after its state. While it works: now and then.
      if (had?.key === key && !(had.again && now - had.at > 5000) && !(live === "working" && now - had.at > 20_000)) return;
      this.looked.set(l.id, { key, at: now, again: had?.key !== key });
      if (!a && !l.chat && turns.length && !turns.some((x) => x.state === "working")) return; // it is closed, and all is known
      let read = (old) => old;
      try {
        const got = await this.turnsOf(card);
        if (got) read = (old) => jr.renew(old, jr.fromTurns(got.turns));
        else if (a?.address) { const talk = jr.talkIn((await exec("hc", ["read", "--lines", "400", a.address], { timeout: 15_000 })).stdout); read = (old) => jr.seen(old, talk, { working: ["working", "needs"].includes(live), now: a.since ?? now, began: l.at || now }); }
      } catch {} // out of reach: the next change reads it
      if (this.journal !== mine) return;
      // From what is there now: it may have been summed up meanwhile.
      const next = read(mine.sessions[l.id]?.turns ?? []);
      mine.sessions[l.id] = { turns: a || ["working", "needs"].includes(live) ? next : next.map((x) => (x.state === "working" ? { ...x, state: "done" } : x)) };
      cx.notify();
    });
    if (this.journal !== mine) return;
    if (JSON.stringify(mine.sessions) !== was) await this.keepJournal(mine);
    this.sumUp(cx, mine);
  }
  /** One write after another: several sessions can be summed up at the same time. */
  keepJournal(mine) {
    return this.keeping = (this.keeping ?? Promise.resolve()).then(async () => {
      const text = jr.write(mine.sessions, new Set(this.followed().map((c) => t9.link(c).id)));
      if (this.journal !== mine || text === mine.text) return;
      try { await writeTextFile(mine.path, text, mine.text); mine.text = text; } catch { mine.text = await readTextFile(mine.path); } // another window wrote it: the next time over that
    }).catch(() => {});
  }

  /** The model of AI mode: {agent, model}; null while it is off, and the rows are made by rule. */
  summer() { const { ai, sum } = prefs(); return ai ? split(sum || LIGHT, "claude") : null; }
  setAi(cx, ai) { save({ ai }); this.sumFailed = null; this.sumAfter = 0; cx.notify(); }
  /** Each session is a question of its own, a few side by side; nothing on the board waits for them. */
  sumUp(cx, mine) {
    const by = this.summer(); if (!by || Date.now() < (this.sumAfter ?? 0)) return;
    for (const list of jr.pending(mine.sessions, this.summing).slice(0, Math.max(0, jr.ASKS - this.summing.size))) {
      const { id } = list[0];
      this.summing.add(id); cx.notify();
      cx.spawn(async (cx) => {
        try {
          const { lines } = await api("digest", { agent: by.agent, model: by.model, items: list.map(({ turn: x }) => ({ ask: x.ask, text: x.text })) });
          jr.told(mine.sessions, list, lines); this.sumFailed = null;
          await this.keepJournal(mine);
        } catch (e) { this.sumFailed = e.message; this.sumAfter = Date.now() + 5 * 60_000; }
        finally { this.summing.delete(id); cx.notify(); }
      });
    }
  }

  async loadFlow(cx, cardId) {
    const mine = this.flow, card = mine?.cardId === cardId ? this.flowAt()?.card : null;
    if (!card) return;
    const l = t9.link(card);
    let turns = [], source = "screen", error = null, total = 0;
    try {
      const had = await this.turnsOf(card);
      if (had) ({ turns, source, total } = had);
      if (!turns.length && l.run) {
        const a = this.agentAt(card);
        if (a?.address) {
          try {
            const screen = (await exec("hc", ["read", "--lines", "400", a.address], { timeout: 10_000 })).stdout;
            turns = ef.fromScreen(t9.promptsIn(screen), t9.asked(card), t9.resultOf(card), this.live.get(l.id));
            source = "screen";
          } catch {}
        }
      }
      if (!turns.length) {
        turns = ef.fromScreen([], t9.asked(card), t9.resultOf(card), this.live.get(l.id));
        source = "summary";
      }
    } catch (e) {
      error = e.message;
    }
    if (this.flow?.cardId !== cardId) return;
    this.flow = { ...this.flow, loading: false, error, source, turns: turns.slice(-30), total: total || turns.length, at: Date.now(), going: ["working", "needs"].includes(this.live.get(l.id)) };
    // It opens at what is latest; after that the person's place stays.
    if (mine.loading) {
      const shown = this.flow.turns, at = mine.want == null ? -1 : shown.findIndex((x) => x.at === mine.want);
      if (at >= 0) this.flow.selected = `t${shown[at].index}-result`;
      cx.timer.after(60, () => this.flowScroll.scroll_to_item(at >= 0 ? at : shown.length - 1));
    }
    cx.notify();
  }

  /** Cards go where their agents are, and a chat that ended with a plan becomes cards. */
  async follow(cx) {
    const at = this.at(), had = JSON.stringify([...this.live]);
    if (this.halves.size) for (const p of panes()) if (p.tab === focused()?.tab && Date.now() - this.halves.get(p.pane)?.at > 1500) this.halves.delete(p.pane);
    if (!spaces().some((s) => s.id === at.space)) return;
    await this.syncLive(cx, at);
    for (const lane of this.board.lanes) {
      const kind = t9.kindOf(lane);
      for (const c of [...lane.cards]) {
        const l = t9.link(c);
        if (["idea", "todo"].includes(kind) && l.chat) { await this.hear(cx, c, l, at); continue; }
        if (!l.run || !["doing", "review", "done"].includes(kind)) continue;
        const own = this.agentAt(c)?.address ?? this.paneAt(c)?.terminal;
        if (own && own !== l.run) { await this.relink(cx, l.id, (_b, card) => t9.moved(card, own), at); continue; }
        const a = this.agentAt(c), asks = /^\[ . \] Action Required\b/.test(a?.title ?? ""), young = Date.now() - l.at < 20_000;
        const now = !a ? (young ? "starting" : this.paneAt(c) ? "quiet" : "gone") : asks || a.status === "blocked" ? "needs" : a.status === "working" ? "working" : kind !== "doing" || l.did || a.status === "done" || (a.since ?? 0) > l.at + 60_000 ? "idle" : Date.now() - l.at < 30_000 ? "starting" : "needs"; // still nothing: it may ask to be signed in
        // Kept with the card, so that one that waits before its first step isn't taken for finished, also after a restart.
        if (now === "working" && !l.did) await this.relink(cx, l.id, (_b, card) => t9.setLink(card, { did: 1 }), at);
        this.live.set(l.id, now);
        if (a && now !== "starting" && this.turns.get(l.id) !== a.since) { this.turns.set(l.id, a.since); if (l.auto) await this.noteLog(cx, l, a, at); else await this.recount(cx, c, a, at); if (now !== "working" && !l.auto) await this.harvest(cx, c, a, at); }
        // What it sees is needed is there at once, so that others can begin with it beside it.
        if (a && now === "working" && kind === "doing" && !l.auto && Date.now() - (this.heard.get(l.id) ?? 0) > 5000) { this.heard.set(l.id, Date.now()); await this.harvest(cx, c, a, at, true); }
        if (now === "idle" && kind === "doing") {
          await this.relink(cx, l.id, (b, card, f) => (t9.kindOf(b.lanes[f.lane]) === "doing" ? t9.move(b, card.id, t9.laneOf(b, "review"), 0) : null), at);
          const now_ = t9.cardsOf(this.board).find((x) => t9.link(x).id === l.id);
          if (now_ && !l.auto && !this.made(now_, "review") && !t9.nextCheck(this.board, now_) && !this.going()) notify({ title: t9.resultOf(now_) && !t9.link(now_).stale ? "Ready to look at" : "It stopped, and didn't say that it is done", body: plainOf(c), level: "success", action: { name: "pane.focus", args: { pane: a.pane } } });
        } else if (now === "working" && kind !== "doing") { this.dismiss(c); await this.relink(cx, l.id, (b, card, f) => (t9.kindOf(b.lanes[f.lane]) !== "doing" ? t9.move(b, t9.setLink(card, { rs: null, rev: null, stale: true }).id, t9.laneOf(b, "doing"), 0) : null), at); }
        if (kind === "review" && (!l.auto || l.rs) && !["working", "needs", "starting"].includes(now)) this.judge(cx, l.id, at);
      }
    }
    if (JSON.stringify([...this.live]) !== had) cx.notify();
    // The flow that is shown goes along with its agent, and once more when that stops.
    const f = this.flow, on = f && ["working", "needs"].includes(this.live.get(f.linkId));
    if (f && !f.loading && (on || f.going) && Date.now() - f.at > 4000) await this.loadFlow(cx, f.cardId);
  }

  /** Which log is its agent's, so that its steps are still there when the terminal is closed. */
  async noteLog(cx, l, a, at) {
    if (spaces().find((s) => s.id === at.space)?.machine) return;
    try { const { log } = JSON.parse((await exec("node", [`${appHome()}/mods/tern/read-flow.mjs`, a.address, "", "only"], { timeout: 15_000 })).stdout); if (log && log !== l.log) await this.relink(cx, l.id, (_b, c) => t9.setLink(c, { log }), at); } catch {} // the next turn tries again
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
  async harvest(cx, card, a, at, midway = false) {
    let list = [], got = null, did = null;
    try { const screen = (await exec("hc", ["read", "--lines", "300", a.address], { timeout: 15_000 })).stdout; list = t9.foundIn(screen); did = midway ? null : t9.didIn(screen); } catch {}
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
    const text = t9.report(this.board, { space: space.name, machine: space.machine, folder: boss.folder, auto: this.going() }, (c) => {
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
            if (a.do === "done" && t9.link(c).me) { only(kind, "todo"); await this.complete(cx, c.id, a.text ?? null); }
            else if (a.do === "done") { only(kind, "review"); if (!await this.finish(cx, c.id)) throw new Error("Not yet: its agent joins it with what the others changed"); }
            if (a.do === "delete") { if (kind === "doing" && ["working", "needs", "starting"].includes(this.live.get(a.card))) throw new Error("Its agent is at it: delete it on the board, where you can stop the agent too"); if (this.open === c.id) this.close(); await this.change(cx, (b) => t9.remove(b, c.id), at); }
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
    if (this.board.lanes[t9.laneOf(this.board, "todo")].cards.some((c) => t9.link(c).id === l.id)) {
      if (r.card) {
        let made = null;
        await this.relink(cx, l.id, (b, c) => { if (t9.link(c).chat !== l.chat) return null; made = t9.settle(b, c, r.card); return made && c; }, at);
        if (!made) return;
        this.live.delete(l.id);
        notify({ title: made.length ? `The step is clear, and ${made.length} more to do` : "The step is clear", body: r.card.title || plainOf(card), level: "success" });
        this.goOn(cx, l.id, at);
        return;
      }
    } else if (r.plan) {
      let n = null;
      await this.relink(cx, l.id, (b, idea) => { if (t9.link(idea).chat !== l.chat) return null; n = t9.applyPlan(b, idea, r.plan).length; return idea; }, at);
      if (n == null) return;
      this.live.delete(l.id);
      if (this.space === at.space && prefs().folded) this.fold(cx, false);
      notify({ title: n ? `${n} to-do${n === 1 ? "" : "s"} made` : "Added to what is in Todo", body: plainOf(card), level: "success" });
      return;
    }
    if (["gone", "closed", "failed"].includes(r.state) && !shown && Date.now() - l.at > 20_000) {
      this.live.delete(l.id);
      await this.relink(cx, l.id, (_b, idea) => t9.setLink(idea, { chat: null, at: 0 }), at);
      this.goOn(cx, l.id, at);
    } else this.live.set(l.id, r.asks || r.state === "failed" || r.state === "ready" ? "needs" : "working");
  }

  /** The questions about a to-do are over: with Auto start on, its agent begins. */
  goOn(cx, own, at) {
    const next = () => (this.going() ? this.able().filter((c) => t9.link(c).id === own) : []);
    if (this.space === at.space && next().length) this.startThese(cx, next, true);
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
  /** The person did one of their own: what they say came of it is there for the agents after it. */
  async complete(cx, id, text = null) {
    const at = this.at(), card = await this.fresh(cx, id), own = card && t9.link(card).id, wait = card ? t9.waits(this.board, card) : [];
    if (!own || !t9.link(card).me) throw new Error("The card is gone");
    if (wait.length) throw new Error(`It comes after: ${wait.map(plainOf).join(", ")}`);
    const to = await this.relink(cx, own, (b, c, f) => { if (t9.kindOf(b.lanes[f.lane]) !== "todo") return null; if (text != null) t9.setResult(c, text); return t9.move(b, c.id, t9.laneOf(b, "done"), 0); }, at);
    if (to == null) throw new Error("It wasn't saved");
    this.advance(cx, own);
  }
  did(cx, id, text = null) { cx.spawn(async (cx) => { try { await this.complete(cx, id, text); if (this.open === id) this.close(); } catch (e) { notify({ title: "It isn't done yet", body: e.message, level: "warning" }); } cx.notify(); }); }

  /** A block made by hand opens at once, to be named. */
  block(cx, { idea = null, after = null, before = null, gate = null, next = true } = {}) {
    cx.spawn(async (cx) => {
      let late = null;
      const id = await this.change(cx, (b) => { if (gate) { const c = doors.grown(b, gate, next); if (typeof c === "string") { notify({ title: "Not connected", body: c, level: "warning" }); return null; } return c; } const of = (x) => (x ? t9.find(b, x)?.card ?? null : null), i = of(idea), a = of(after), n = of(before); return (idea && !i) || (after && !a) || (before && !n) ? null : n && t9.begun(b, n) ? (late = t9.link(n).id ?? t9.link(t9.setLink(n, {})).id, t9.block(b, { idea: t9.ideaOf(b, n) })) : t9.block(b, { idea: i, after: a, before: n }); }), card = id && t9.find(this.board, id)?.card;
      if (!card) return;
      this.hand.add(t9.link(card).id);
      if (late) return this.ask(cx, t9.link(card).id, late, true);
      this.name(cx, card);
    });
  }
  name(cx, card) {
    if (this.open !== card.id) this.show(cx, card);
    this.fields.title.set_value(""); this.fields.title.focus();
    cx.notify();
  }

  // ---- a block before one that was begun already: that one was made without it, so the person says what is to happen

  ask(cx, first, next, made = false) { this.close(); this.late = { first, next, made }; this.sized = Date.now(); this.fit(); cx.notify(); }
  /** `how`: follow | redo | leave. */
  settleLate(cx, how) {
    const l = this.late, at = this.at(); if (!l) return;
    this.close(); cx.notify();
    cx.spawn(async (cx) => {
      if (how === "follow") await this.relink(cx, l.first, (b, c) => { const n = t9.cardsOf(b).find((x) => t9.link(x).id === l.next); return n && t9.late(b, c, n)?.follow ? t9.follow(b, c, n) : null; }, at);
      if (how === "redo") await this.redo(cx, l.next, l.first, at);
      const c = l.made && this.space === at.space && this.cardOf(l.first);
      if (c) this.name(cx, c);
    });
  }
  /** To do again, after `first`. An agent that is at it is stopped; it begins at once when it waits for nothing and `now` or Auto start says so. */
  async redo(cx, own, first = null, at = this.at(), now = false) {
    const card = this.cardOf(own), kind = card && t9.kindOf(this.board.lanes[t9.find(this.board, card.id).lane]); if (!card) return;
    if (this.sent.get(card.id)) return notify({ title: "It is just starting: try again in a moment", body: plainOf(card), level: "warning" });
    const to = await this.relink(cx, own, (b, c) => { const f = first && t9.cardsOf(b).find((x) => t9.link(x).id === first); return first && !(f && t9.late(b, f, c)) ? null : t9.redo(b, c, f || null); }, at);
    if (to == null) return;
    this.dismiss(card);
    if (kind === "doing" && this.agentAt(card)) this.shut(t9.link(card).run);
    this.live.delete(own); this.spun.delete(own); this.hand.add(own);
    const c = this.cardOf(own);
    if (now && c && !t9.link(c).me && this.able().includes(c)) this.launch(cx, c.id);
    cx.notify();
  }
  /** The person says that it holds, though what it was made from has changed. */
  holds(cx, own) {
    const at = this.at();
    cx.spawn(async (cx) => { const id = await this.relink(cx, own, (_b, c) => t9.setLink(c, { old: false }), at); if (id == null || this.space !== at.space) return; if (this.cardOf(own) && t9.kindOf(this.board.lanes[t9.find(this.board, this.cardOf(own).id).lane]) === "done") this.advance(cx, own); cx.notify(); });
  }
  lateSheet(t, full) {
    const l = this.late, a = this.cardOf(l.first), b = this.cardOf(l.next), can = a && b && t9.late(this.board, a, b), kind = b && t9.kindOf(this.board.lanes[t9.find(this.board, b.id).lane]), agent = kind === "doing" && Boolean(this.agentAt(b)), new_ = l.made ? "the new block" : a ? `"${plainOf(a)}"` : "";
    const say = (s) => div().whitespace_normal().text_size(11).text_color(t.muted).child(s), way = (id, text, tip, how, primary = false) => v_flex().w_full().gap(3).child(h_flex().child(button(t, id, text, (cx) => this.settleLate(cx, how), { primary }))).child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(tip));
    return v_flex().id("todo-late").on_key_down((e, cx) => { if (e.keystroke === "escape") { cx.stop_propagation(); this.settleLate(cx, "leave"); } }).min_h(0).bg(t.surface).when(!full, (e) => e.w(SHEET).flex_none().border_l_1().border_color(t.border)).when(full, (e) => e.flex_1().min_w(0))
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(7).items_center().child(div().flex_1().min_w(0).truncate().font_medium().child(kind === "done" ? "That one is done already" : "That one was begun already")).child(iconButton(t, "late-close", "close", "Leave it as it is", (cx) => this.settleLate(cx, "leave"))))
      .child(v_flex().id("late-body").w_full().flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(12).when(!can, (e) => e.child(say("The board has changed since. Draw the line again.")))
        .when(Boolean(can), (e) => e.child(say(`"${plainOf(b)}" ${kind === "done" ? "was made" : "is being made"} without ${new_}. What should happen?`))
          .when(can.follow, (x) => x.child(way("late-follow", "Put it after that one", `"${plainOf(b)}" stays as it is. ${l.made ? "The new block" : new_} builds on it, and what is still to do after it waits for that.`, "follow", true)))
          .child(way("late-redo", agent ? "Stop its agent, and do it again" : "Do that one again", `${can.follow ? `When ${new_} is done, ` : "With what came of that, "}"${plainOf(b)}" is done again. ${agent ? "Its agent is stopped now; the files it changed stay. " : ""}What was begun after it is marked "Check again".`, "redo", !can.follow))
          .child(way("late-leave", "Leave them apart", "The two have nothing to do with each other.", "leave"))));
  }

  // ---- the review: an agent that didn't do it looks at it, and what it says is done

  cardOf(own) { return t9.cardsOf(this.board).find((c) => t9.link(c).id === own) ?? null; }

  /** The next step of a card in Review, one at a time. */
  judge(cx, own, at) {
    const card = this.cardOf(own), next = card && t9.nextCheck(this.board, card);
    if (!next || this.judging.has(own) || this.space !== at.space || this.sent.get(card.id)) return;
    this.judging.add(own);
    cx.spawn(async (cx) => {
      try {
        if (next === "review") await this.inspect(cx, own, at);
        if (next === "hear") await this.verdict(cx, own, at);
        if (next === "cancel") { this.dismiss(card); await this.relink(cx, own, (_b, c) => t9.setLink(c, { rs: null, rev: null }), at); }
        if (next === "finish" && await this.finish(cx, card.id)) notify({ title: "Done", body: plainOf(card), level: "success" });
      } catch (e) { await this.hold(cx, own, at, e.message); }
      finally { this.judging.delete(own); cx.notify(); }
    });
  }

  /** From here on it is the person's. */
  async hold(cx, own, at, why) {
    const card = this.cardOf(own);
    await this.relink(cx, own, (_b, c) => t9.setLink(t9.setReview(c, why), { rs: "held" }), at);
    notify({ title: "You have to look at it", body: `${card ? plainOf(card) : ""}: ${why}`.slice(0, 400), level: "warning" });
  }

  async inspect(cx, own, at) {
    const card = this.cardOf(own), { agent } = this.picked(card), { copy, dir } = t9.link(card);
    // Written down first, so that it isn't started twice.
    if (await this.relink(cx, own, (b, c) => (t9.nextCheck(b, c) === "review" ? t9.setLink(c, { rs: "on", rev: null, rat: Date.now() }) : null), at) == null) return;
    await vouch(agent, copy, active()?.machine);
    const rev = await this.stand(cx, active(), { name: `Review: ${plainOf(card)}`.slice(0, 28), argv: argvOf(agent, ""), task: examine(this.board, card), folder: copy ? copies.inside(copy) : dir ?? here().cwd, still: true, who: agentOf(agent).name });
    if (await this.relink(cx, own, (_b, c) => (t9.link(c).rs === "on" ? t9.setLink(c, { rev, rat: Date.now() }) : null), at) == null) this.shut(rev); // it was decided meanwhile
  }

  /** What the reviewer is at, and what follows from what it said. */
  async verdict(cx, own, at) {
    const card = this.cardOf(own), { rev, rat, tries } = t9.link(card), a = rev && agents().find((x) => x.address === rev), long = Date.now() - rat, key = `review:${own}`;
    if (!a) { if (long > 60_000) await this.hold(cx, own, at, rev ? "The reviewing agent is gone before it said anything" : "The reviewing agent didn't start"); return; }
    const now = a.status === "blocked" || /^\[ . \] Action Required\b/.test(a.title ?? "") ? "needs" : a.status === "working" ? "working" : "idle";
    if (this.live.get(key) !== now) { this.live.set(key, now); if (now === "needs") notify({ title: "The reviewing agent asks you something", body: plainOf(card), level: "warning", action: { name: "pane.focus", args: { pane: a.pane } } }); cx.notify(); }
    if (now !== "idle") return;
    const screen = (await exec("hc", ["read", "--lines", "300", rev], { timeout: 15_000 })).stdout, v = verdictIn(screen);
    if (!v) { if (long > 60_000 && Date.now() - (a.since ?? rat) > 60_000) await this.hold(cx, own, at, "The reviewing agent stopped without a verdict: see what it says"); return; }
    const notes = t9.foundIn(screen).filter((x) => x.do === "note");
    if (await this.relink(cx, own, (b, c) => { if (t9.link(c).rev !== rev || t9.link(c).rs !== "on") return null; if (notes.length) t9.grow(b, c, notes); return t9.setLink(t9.setReview(c, v.text), v.is === "ok" ? { rs: "ok" } : {}); }, at) == null) return;
    const { me } = t9.checks(this.board, this.cardOf(own));
    if (v.is === "ok") { if (me && !this.going()) notify({ title: "An agent found it good: your check", body: `${plainOf(card)}: ${v.text}`.slice(0, 400), level: "success" }); return; }
    if (v.is === "ask") return this.hold(cx, own, at, v.text);
    if (tries >= ROUNDS) return this.hold(cx, own, at, `Sent back ${tries} times, and still: ${v.text}`);
    notify({ title: "The review sends it back", body: `${plainOf(card)}: ${v.text}`.slice(0, 400), level: "info" });
    await this.launched(cx, this.cardOf(own).id, `Another agent reviewed it and found this. Put right what is true of it; what isn't, say why. ${v.text}`, { still: true, tries: tries + 1 });
  }

  /** The reviewer of a card is no longer needed. */
  dismiss(card) { const { rev, id } = t9.link(card); this.live.delete(`review:${id}`); if (rev) this.shut(rev); }
  shut(terminal) {
    const pane = panes().find((p) => p.terminal === terminal)?.pane;
    if (!pane && !agents().some((x) => x.address === terminal)) return; // it is closed already
    run("terminal.kill", { terminal });
    if (pane) run("pane.close", { pane });
  }

  again(cx, id) { this.edit(cx, id, (_b, c) => { if (!c) return null; this.dismiss(c); return t9.setLink(c, { rs: null, rev: null, tries: 0, ai: "1", stale: false }); }); }

  /** A box to tick: does the person check, does an agent review? On an idea for all of its to-dos. */
  box(t, id, on, text, tip, act) {
    return h_flex().id(id).h(18).px(5).gap(4).flex_none().items_center().rounded(9).cursor_pointer().text_size(10).text_color(on ? t.foreground : t.dim).hover((x) => x.bg(t.hover)).tooltip(tip).on_click((_e, cx) => act(cx))
      .child(div().size(12).flex().flex_none().items_center().justify_center().rounded(3).border_1().border_color(on ? t.accent : t.dim).bg(on ? t.accent : "#00000000").when(on, (e) => e.child(glyph("check", 8, t.accent_foreground)))).child(text);
  }
  boxes(t, card, short = false) {
    if (t9.link(card).auto) return []; // only followed: nobody is sent to it
    const { me, ai } = t9.checks(this.board, card), set = (k) => (cx) => this.edit(cx, card.id, (b, c) => c && t9.turnCheck(b, c, k)), n = t9.partsOf(this.board, card).length ? t9.checked(this.board, card) : { look: 0, ai: 0 }, but = (x) => (x ? ` (${x} not)` : "");
    return [
      this.box(t, `ai-${card.id}`, ai, short ? "AI" : `AI review${but(n.ai)}`, "Another agent looks at the work: does it fit the whole process, and is the code right? It sends it back when something is wrong", set("ai")),
      this.box(t, `look-${card.id}`, me, short ? "Me" : `I check${but(n.look)}`, me ? "Nothing is done before you say so. Click: it goes through to the end without you" : "It goes through to the end without you. Click: nothing is done before you say so", set("look")),
    ];
  }

  /** The same two on a block itself, for it alone. */
  minis(t, c) {
    const { me, ai } = t9.checks(this.board, c), mini = (k, on, text, tip) => div().id(`${k}-of-${c.id}`).h(16).px(5).flex().flex_none().items_center().rounded(5).cursor_pointer().text_size(size(9.5)).font_medium().border_1().border_color(on ? tint(t.accent, "90") : t.border).bg(on ? tint(t.accent, "26") : "#00000000").text_color(on ? t.accent : t.dim).hover((s) => s.border_color(t.accent)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.edit(cx, c.id, (b, x) => x && t9.turnCheck(b, x, k)); }).child(text);
    return h_flex().flex_none().gap(3).child(mini("ai", ai, "AI", ai ? "Another agent reviews this block. Click: it doesn't" : "No agent reviews this block. Click: one does")).child(mini("look", me, "Me", me ? "You check this block before it is done. Click: it goes on without you" : "This block goes on without you. Click: you check it"));
  }

  /** An XOR, OR or AND made by hand: lines are drawn to and from it. */
  door(cx, idea, kind) {
    cx.spawn(async (cx) => { let g = null; await this.change(cx, (b) => { const c = t9.find(b, idea)?.card; if (c) g = doors.make(b, c, kind); return c ?? null; }); if (g && kind !== "and") this.enter(cx, g.id); });
  }
  /** The process a card is of, by its idea: {id}, null for the blocks without one. */
  homeOf(c) { const idea = t9.kindOf(this.board.lanes[t9.find(this.board, c.id)?.lane]) === "idea" ? c : t9.ideaOf(this.board, c); return { id: idea?.id ?? null }; }
  /** An XOR, OR, loop or best of in a process: after the open block when that is of it, else after its last one. `home`: the idea's id, null for the blocks without one. */
  fork(cx, kind, home) {
    const open = this.open ? t9.find(this.board, this.open)?.card : null, to = { id: open && this.homeOf(open).id === home ? open.id : home };
    cx.spawn(async (cx) => {
      let made = null; await this.change(cx, (b) => { const c = to.id ? t9.find(b, to.id)?.card : null; made = to.id && !c ? null : doors.fork(b, kind, c); return made?.card ?? null; });
      if (typeof made === "string") return notify({ title: "It wasn't put in", body: made, level: "warning" });
      if (made && this.gate?.id !== made.g.id) this.enter(cx, made.g.id);
    });
  }
  enter(cx, id) {
    if (this.gate?.id === id) { this.close(); return cx.notify(); }
    this.close(); this.shape_(id); this.sized = Date.now(); this.fit(); cx.notify();
  }
  /** Its inputs, made anew when its options change. */
  shape_(id) {
    const at = doors.gateAt(this.board, id); if (!at) return;
    const g = { id, n: at.g.options.length, ask: InputState.new({ placeholder: "What is chosen here?", value: at.g.question }), more: InputState.new({ placeholder: "Add an option" }), names: at.g.options.map((o, n) => InputState.new({ placeholder: t9.labelOf(this.board, at.g, n), value: o })),
      say: TextareaState.new({ placeholder: { best: "What makes one better than the others? For example: the faster one, all tests pass, less code", while: "When does it go round again? For example: run the tests; as long as one fails, yes", and: "What has to be true before it goes on?" }[at.g.kind] ?? "By what should it choose? For example: measure both, take the faster one", value: at.g.say ?? "" }),
      task: at.g.kind === "best" ? ((c) => TextareaState.new({ placeholder: "What each of them does: a title, then the details in the lines below", value: !c || t9.blank(c) ? "" : [t9.meta(c.text).plain, t9.notes(c)].filter(Boolean).join("\n") }))(doors.tries(this.board, at.g)[0]) : null }, save = (how) => (cx) => cx.spawn(async (cx) => { await this.change(cx, how); cx.notify(); }), now = () => (this.gate === g ? doors.gateAt(this.board, id)?.g : null);
    const ask = (_e, cx) => { const v = g.ask.value().trim(); if (now() && v && v !== now().question) save((b) => doors.ask(b, id, v))(cx); };
    g.ask.on("submit", ask); g.ask.on("blur", ask);
    g.say.on("blur", (_e, cx) => { const v = g.say.value().trim(); if (now() && v !== (now().say ?? "")) save((b) => doors.judge(b, id, { say: v }))(cx); });
    g.task?.on("blur", (_e, cx) => { const v = g.task.value().trim(); if (now() && v) save((b) => doors.task(b, id, v))(cx); });
    g.names.forEach((x, n) => { const put = (_e, cx) => { const v = x.value().trim(); if (now()?.options.length === g.n && v !== now().options[n]) save((b) => doors.nameOption(b, id, n, v))(cx); }; x.on("submit", put); x.on("blur", put); });
    g.more.on("submit", (_e, cx) => { const v = g.more.value().trim(); g.more.set_value(""); if (v && now()) save((b) => doors.addOption(b, id, v))(cx); });
    this.gate = g; this.late = null;
  }
  gateSheet(t, { g, idea }, full) {
    if (this.gate.n !== g.options.length) this.shape_(g.id);
    const i = this.gate, and = g.kind === "and", way = ["xor", "or"].includes(g.kind), loop = g.kind === "while", best = g.kind === "best", turn = this.asks(g.id), tries = best ? doors.tries(this.board, g) : [], on = g.rs === "on", who = this.decider(g, idea), body = loop ? t9.bodyOf(this.board, g) : [], label = (s) => div().text_size(10).font_medium().text_color(t.dim).child(s), say = (s) => div().whitespace_normal().text_size(10.5).text_color(t.dim).child(s), well = () => h_flex().w_full().h(28).px(8).gap(6).items_center().rounded(8).bg(t.background).border_1().border_color(t.border);
    const edit = (how) => cx_ => cx_.spawn(async (cx) => { await this.change(cx, how); cx.notify(); });
    const tab = (id, text, lit, act) => h_flex().id(id).h(22).px(8).flex_none().items_center().rounded(11).cursor_pointer().text_size(10).bg(lit ? t.selected : tint(t.foreground, "14")).text_color(lit ? t.foreground : t.muted).hover((x) => x.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(text), area = (x) => div().w_full().min_h(28).px(8).py(6).rounded(8).bg(t.background).border_1().border_color(t.border).child(Textarea.new(x).w_full().text_size(11.5).text_color(t.foreground));
    return v_flex().id("todo-gate").min_h(0).bg(t.surface).when(!full, (e) => e.w(SHEET).flex_none().border_l_1().border_color(t.border)).when(full, (e) => e.flex_1().min_w(0))
      .on_key_down((e, cx) => { if (e.keystroke === "escape") { this.close(); cx.stop_propagation(); cx.notify(); } })
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(7).items_center().child(glyph("branch", 12, t.accent)).child(div().text_size(11).font_medium().text_color(t.muted).child(doors.NAMES[g.kind])).child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(((c) => (c ? plainOf(c) : "Without an idea"))(t9.find(this.board, this.homeOf(idea).id)?.card))).child(iconButton(t, "gate-close", "close", "Close (Esc)", (cx) => { this.close(); cx.notify(); })))
      .child(v_flex().id("gate-body").w_full().flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(9)
        .child(say(and ? "What comes after it begins when all that leads to it is done." : loop ? "The blocks that lead to it are done first, then it is asked. With a yes they are done again, with a no it goes on." : best ? "All of them do the same, side by side, each apart from the others. Then they are compared: only the best comes into your folder, and what comes after goes on with it." : g.kind === "xor" ? "One option is taken, the others are left out." : "One or more options are taken, the others are left out."))
        .child(say(loop ? "Drag from its left dot to a block that belongs in the loop, from its right dot to what comes after the loop." : "Drag from its left dot to what comes before, from its right dot to what comes after."))
        .when(way, (e) => e.child(h_flex().gap(4).children([["xor", "One of them"], ["or", "One or more"]].map(([k, s]) => tab(`gate-${k}`, s, g.kind === k, edit((b) => t9.setKind(b, g.id, k)))))))
        .when(best, (e) => e.child(label("What each of them does")).child(area(i.task))
          .child(h_flex().gap(6).items_center().child(label("How many")).child(iconButton(t, "tries-less", "minus", "One less", edit((b) => doors.many(b, g.id, g.after.length - 1)), { disabled: g.picked.length > 0 || tries.length <= 2 }).size(20)).child(div().text_size(12).font_medium().child(String(tries.length))).child(iconButton(t, "tries-more", "plus", "One more", edit((b) => doors.many(b, g.id, g.after.length + 1)), { disabled: g.picked.length > 0 || tries.length >= 8 }).size(20)))
          .children(tries.map((c, n) => { const at = t9.kindOf(this.board.lanes[t9.find(this.board, c.id).lane]), won = g.won === t9.link(c).id, can = turn && at === "review" || turn && at === "done"; return h_flex().id(`try-${n}`).w_full().h(28).px(8).gap(7).items_center().rounded(8).cursor_pointer().bg(won ? tint(t.accent, "26") : t.background).border_1().border_color(won ? t.accent : t.border).text_size(11).text_color(t9.link(c).lost ? t.dim : t.foreground).hover((x) => x.bg(t.hover)).tooltip("Open it: another agent or model for this one, and what it made").on_click((_e, cx) => this.show(cx, c))
            .child(div().w(12).flex_none().text_color(t.dim).child(String(n + 1))).child(div().flex_1().min_w(0).truncate().child(t9.link(c).me ? "Me" : this.picked(c).name || agentOf(this.picked(c).agent).name)).child(div().flex_none().text_size(10).text_color(won ? t.accent : t.dim).child(won ? "Taken" : t9.link(c).lost ? "Not taken" : at === "review" ? "Made" : STAGES[at] ?? "")).when(can, (x) => x.child(tab(`try-take-${n}`, "Take it", true, (cx) => this.choose(cx, g, n)))); })))
        .when(!and || Boolean(g.ai), (e) => e.child(label("The question")).child(well().child(Input.new(i.ask).w_full().text_size(11.5).text_color(t.foreground))))
        .child(label("Who decides")).child(h_flex().gap(4).child(tab("gate-ai", "An agent", Boolean(g.ai), edit((b) => doors.judge(b, g.id, { ai: true })))).child(tab("gate-me", and ? "Nobody: it only waits" : "Me", !g.ai, (cx) => { if (on) this.stopDecide(cx, g.id); edit((b) => doors.judge(b, g.id, { ai: false }))(cx); })))
        .when(Boolean(g.ai), (e) => e.child(label("What it should go by")).child(area(i.say))
          .child(h_flex().flex_wrap().gap(4).children(AGENTS.map((a) => tab(`gate-agent-${a.id}`, a.short, who.agent === a.id, edit((b) => doors.judge(b, g.id, { pick: `${a.id}:` }))))))
          .when(loop, (x) => x.child(label("At most so many rounds, then it asks you")).child(h_flex().gap(4).children([3, 5, 10, 20].map((n) => tab(`gate-max-${n}`, String(n), (g.max ?? t9.ROUNDS) === n, edit((b) => doors.judge(b, g.id, { max: n })))))))
          .when(t9.mute(g), (x) => x.child(say("Write by what it should decide: without that it isn't asked.")))
          .when(turn && !on && !t9.mute(g), (x) => x.child(h_flex().child(button(t, "gate-decide", g.rs === "held" ? "Let it decide again" : best ? "Compare them now" : "Decide now", (cx) => { cx.spawn((cx) => this.letDecide(cx, g.id)); }, { primary: true, iconName: "play" }))))
          .when(on, (x) => x.child(h_flex().gap(6).child(button(t, "gate-look", "It is deciding: look", () => { const pane = panes().find((p) => p.terminal === g.rev)?.pane; if (pane) run("pane.focus", { pane }); })).child(button(t, "gate-stop", "Stop", (cx) => this.stopDecide(cx, g.id), { iconName: "stop" })))))
        .when(Boolean(g.why), (e) => e.child(label(g.rs === "held" ? "You have to decide" : "Why")).child(div().whitespace_normal().text_size(11.5).text_color(g.rs === "held" ? t.blocked : t.muted).child(g.why)))
        .when(and && Boolean(g.ai) && turn && g.rs === "held", (e) => e.child(h_flex().child(button(t, "gate-pass", "It is good: go on", (cx) => cx.spawn(async (cx) => { await this.change(cx, (b) => t9.decide(b, g.id, [0], "You said it is good")); this.decided(cx, g.id); })))))
        .when(loop, (e) => e.child(label(`Rounds so far: ${g.round ?? 0}`)).child(h_flex().gap(4).children(g.options.map((o, n) => tab(`gate-way-${n}`, n ? `${o}: go on` : `${o}: once more`, g.picked.includes(n), (cx) => this.choose(cx, g, n))))).when(!body.length, (x) => x.child(say("Nothing stands in the loop yet: drag from its left dot to a block, or to a free place."))))
        .when(way, (e) => e.child(label("Answers: a tick takes one")).children(g.options.map((_o, n) => well().id(`gate-row-${n}`).child(this.tick(t, `gate-take-${n}`, g.picked.includes(n), 15, (cx) => this.choose(cx, g, n)).tooltip(g.picked.includes(n) ? "Give it back" : "Take it")).child(Input.new(i.names[n]).flex_1().min_w(0).text_size(11.5).text_color(t.foreground)).child(iconButton(t, `gate-drop-${n}`, "close", "Take the answer away: its blocks stay", (cx) => edit((b) => t9.dropOption(b, g.id, n))(cx), { color: t.dim }).size(20))))
          .child(well().child(glyph("plus", 11, t.dim)).child(Input.new(i.more).flex_1().min_w(0).text_size(11.5).text_color(t.foreground))).child(say("An answer without blocks is good for \"leave it\". One without a name goes by its block.")))
        .child(h_flex().child(div().flex_1()).child(button(t, "gate-delete", "Delete", (cx) => { if (on) this.stopDecide(cx, g.id); this.close(); edit((b) => t9.ungate(b, g.id))(cx); }, { danger: true, iconName: "trash" }))));
  }

  approve(cx, id) { this.close(); cx.spawn(async (cx) => { try { await this.finish(cx, id); } catch (e) { notify({ title: "It isn't done yet: its changes couldn't be brought over", body: e.message, level: "error" }); } }); cx.notify(); }

  /** What a card's agent or chat is at, in a word that takes the person there. */
  pulse(t, c, kind) {
    const l = t9.link(c), now = this.live.get(l.id);
    const asks = Boolean(l.chat) && ["idea", "todo"].includes(kind);
    if (!(asks || l.run && ["doing", "review"].includes(kind))) return null;
    const [text, ink, tip] = { working: [asks ? "Thinking" : "Working", t.working, "Click to look"], needs: ["Needs you", t.blocked, "It waits for your answer: click to go there"], idle: ["Finished", t.done, "Click to see what its agent said"], quiet: ["Needs you", t.blocked, "No agent is at work in its pane: it may ask something first, or it didn't start"], gone: ["Stopped", t.muted, "Its agent is gone: start it again"] }[now] ?? ["Starting", t.muted, "Click to look"], e = asks ? null : this.log?.last.get(l.id), long = e ? Date.now() - e.time : 0;
    const said = long >= 60_000 ? `${text} ${past.lasted(long)}` : text;
    return wide_(h_flex().id(`pulse-${c.id}`).h(16).flex_none().px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).cursor_pointer().bg(tint(ink, "26")).text_color(ink).hover((x) => x.opacity(0.8)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.goTo(cx, c); })
      .child(now === "working" ? spinner(ink, 9) : div().size(6).flex_none().rounded(3).bg(ink)).child(div().min_w(0).truncate().child(said)), said, size(6) * 2 + 13);
  }

  /** How long a process took, or has been going. */
  took(id) { const p = this.log && past.process(this.log.events, id, Date.now()); return p ? past.lasted(p.to - p.from) : null; }

  phaseInk(t, phase) { return { planning: t.accent, waits: tint(t.foreground, "2e"), todo: tint(t.foreground, "60"), doing: t.working, needs: t.blocked, stopped: t.dim, review: tint(t.blocked, "80"), checking: t.accent, done: t.done }[phase] ?? t.dim; }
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
      .child(div().w(NAME).flex_none().truncate().text_size(10.5).text_color(t.muted).child(name)).child(div().relative().w(w).h(14).flex_none().rounded(2).bg(tint(t.foreground, "0a")).children(spans.map((s, n) => (s.phase === "done" ? div().id(`end-${n}`).absolute().top(2).left(Math.min(x(s.from), w - 10)).size(10).tooltip(`Done, ${this.clock(s.from)}`).child(glyph("check", 10, t.done)) : bar(s, n)))));
    const key = (phase, text) => h_flex().gap(4).items_center().child(div().size(7).rounded(2).bg(this.phaseInk(t, phase))).child(text);
    return v_flex().w_full().gap(3)
      .child(div().text_size(10.5).text_color(t.muted).whitespace_normal().child([`${p.open ? "Going for" : "Took"} ${past.lasted(p.to - p.from)}`, `agents ${past.lasted(p.agents)}`, `waited for you ${past.lasted(p.you)}`, p.fixes && `${p.fixes} fix${p.fixes === 1 ? "" : "es"}`].filter(Boolean).join(" · ")))
      .when(Boolean(p.planned), (e) => e.child(row("plan", "Planning", [p.planned])))
      .children(p.parts.map((part) => row(part.id, part.title, part.spans, (cx) => { const c = t9.cardsOf(this.board).find((y) => t9.link(y).id === part.id); if (c) this.show(cx, c); })))
      .child(h_flex().pl(NAME + 8).text_size(9.5).text_color(t.dim).child(this.clock(p.from)).child(div().flex_1()).child(p.open ? "now" : this.clock(p.to)))
      .child(h_flex().flex_wrap().gap(8).text_size(9.5).text_color(t.dim).children([key("waits", "Waits"), key("todo", "Can start"), key("doing", "Working"), key("needs", "Needs you"), key("review", "Review"), key("stopped", "Stopped")]));
  }

  /** The buttons on a card: what can be done with it where it is. */
  hands(t, c, kind, w = t9.NODE.w) {
    const now = this.sent.get(c.id), small = (id, name, tip, act, color = t.dim) => iconButton(t, `${id}-${c.id}`, name, tip, act, { color }).size(20).rounded(5).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    const el = h_flex().flex_none().gap(1), wait = kind === "todo" ? t9.waits(this.board, c, this.fates()) : [], who = kind === "todo" ? this.picked(c).name || agentOf(this.picked(c).agent).name : agentOf(this.picked(c).agent).name;
    if (now === "starting") return el.child(div().size(20).flex().flex_none().items_center().justify_center().child(spinner(t.working, 11)));
    if (kind === "idea") return el.when(!t9.link(c).chat && !t9.partsOf(this.board, c).length, (e) => e.child(h_flex().id(`shape-${c.id}`).h(20).px(7).gap(4).flex_none().items_center().rounded(6).cursor_pointer().text_size(10.5).bg(tint(t.accent, "26")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip(`Make to-dos of it: ${who} asks, you choose`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); this.shape(cx, c.id); }).child("Plan")));
    const fate = kind === "todo" ? this.fates() : null, open = fate?.open(c);
    if (fate?.left(c)) return el;
    if (kind === "todo" && !t9.link(c).me) {
      const chat = Boolean(t9.link(c).chat), not = chat ? "Its questions are still open: answer them first, or close that chat" : open ? `First choose: ${open.question}` : wait.length ? `It can't start yet. First: ${wait.map(plainOf).join(", ")}` : null;
      return h_flex().flex_none().items_center().gap(2).when(w >= NARROW, (e) => e.child(small("grill", "think", chat ? "To its questions" : `Grill me: ${agentOf(this.picked(c).agent).name} asks about this block with choices until it is clear, and writes it down here`, (cx) => (chat ? this.goTo(cx, c) : this.shape(cx, c.id)), chat ? t.accent : t.muted).size(22)))
        .child(h_flex().id(`run-${c.id}`).size(22).flex_none().items_center().justify_center().rounded(6).tooltip(not ?? `Start it with ${who}, in this Space`).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .bg(not ? tint(t.foreground, "0c") : tint(t.accent, "26")).when(Boolean(not), (e) => e.opacity(0.6).cursor_not_allowed()).when(!not, (e) => e.cursor_pointer().hover((s) => s.bg(tint(t.accent, "40"))))
          .on_click((_e, cx) => { cx.stop_propagation(); if (!not) this.launch(cx, c.id); }).child(glyph(open ? "branch" : not ? "clock" : "play", 11, not ? t.dim : t.accent)));
    }
    if (open) return el.child(div().id(`open-${c.id}`).size(20).flex().flex_none().items_center().justify_center().tooltip(`First choose: ${open.question}`).child(glyph("branch", 12, t.accent)));
    if (kind === "todo" && wait.length) return el.child(div().id(`wait-${c.id}`).size(20).flex().flex_none().items_center().justify_center().tooltip(`After: ${wait.map(plainOf).join(", ")}`).child(glyph("clock", 12, t.dim)));
    if (kind === "todo" && t9.link(c).me) return el.child(small("did", "check", "I did it: what comes after it can start", (cx) => this.did(cx, c.id), t.done));
    if (kind === "doing" && ["gone", "quiet"].includes(this.live.get(t9.link(c).id))) return el.child(small("again", "reload", `Start it again with ${who}`, (cx) => this.launch(cx, c.id), t.accent));
    if (kind === "review") return el.child(small("fix", "edit", "Ask for a fix", (cx) => { if (this.open !== c.id) this.show(cx, c); this.fields?.fix.focus(); })).child(small("approve", "check", "Good: Done", (cx) => this.approve(cx, c.id), t.done));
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
          .child(glyph(kept ? "reload" : "plus", 11, t.dim)).child(div().flex_1().min_w(0).whitespace_normal().child(x.text)).children(x.chips ?? []).when(Boolean(x.end), (e) => e.child(div().flex_none().text_size(10).text_color(t.dim).child(x.end)))))
        .when(kept && this.board.lanes[t9.doneLane(this.board)].cards.length > 0, (e) => { const n = this.board.lanes[t9.doneLane(this.board)].cards.length; return e.child(h_flex().id("todo-clear").flex_none().mt(4).px(8).py(5).gap(8).items_center().rounded(7).cursor_pointer().text_size(11.5).text_color(this.sure ? t.blocked : t.muted).bg(this.sure ? tint(t.blocked, "18") : "#00000000").hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); this.clear(cx, t9.doneLane(this.board)); }).child(glyph("trash", 11, this.sure ? t.blocked : t.dim)).child(this.sure ? "Click again: they are gone for good" : `Delete the ${n} finished on the board`)); })));
  }

  // ---- deleting whole processes: one, or all of the board

  /** What "wipe:<name>" is about: the process of that idea, the blocks without one ("loose"), or every one ("all"). */
  doomed(of) { return t9.processesOf(this.board).filter((p) => of === "all" || (p.idea ? t9.nameOf(p.idea) : "loose") === of); }
  /** Asks first, under the bar. */
  wipeList(t) {
    const of = this.menu.slice(5), list = this.doomed(of); if (!list.length) return null;
    const n = list.reduce((s, p) => s + p.parts.length, 0), at = list.flatMap((p) => p.parts).filter((c) => this.agentAt(c)).length, blocks = `${n} block${n === 1 ? "" : "s"}`, close = (cx) => { this.menu = null; cx.notify(); };
    const what = of !== "all" ? `Delete ${list[0].idea ? `"${plainOf(list[0].idea)}"` : "what has no idea"} with its ${blocks}?` : `Delete ${list.length === 1 ? "the one process" : `all ${list.length} processes`} on this board, ${blocks}?`;
    const more = [at && `${at} agent${at === 1 ? " is" : "s are"} still there.`, "This can't be undone. Files that were changed stay.", of === "all" && "Ideas not planned yet stay too."].filter(Boolean).join(" ");
    return div().id("todo-wipe-back").absolute().left(0).right(0).top(BAR).bottom(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => close(cx))
      .child(div().absolute().right(8).top(2).w(Math.min(330, this.width - 16)).child(v_flex().id("todo-wipe").w_full().p(10).gap(8).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg().on_click((_e, cx) => cx.stop_propagation())
        .child(div().whitespace_normal().text_size(12).font_medium().child(what)).child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(more))
        .child(h_flex().flex_wrap().justify_end().gap(6).child(button(t, "wipe-not", "Keep", close)).when(at > 0, (e) => e.child(button(t, "wipe-only", "Delete only the blocks", (cx) => this.wipe(cx, list)))).child(button(t, "wipe-yes", at ? "Stop agents and delete" : "Delete", (cx) => this.wipe(cx, list, at > 0), { danger: true, iconName: "trash" })))));
  }
  /** Deletes these processes. Agents that only review or decide for them are stopped always, those that do the work with `stop`. */
  wipe(cx, list, stop = false) {
    const cards = list.flatMap((p) => [p.idea, ...p.parts]).filter(Boolean), names = cards.map(t9.nameOf), doing = cards.filter((c) => this.agentAt(c)).map((c) => t9.link(c).run), deciding = cards.flatMap((c) => t9.gates(c));
    this.menu = null; this.close(); this.wire = this.cutting = null;
    const at = this.at();
    cx.spawn(async (cx) => {
      await this.change(cx, (b) => t9.wipe(b, names), at);
      if (this.space !== at.space || t9.cardsOf(this.board).some((c) => names.includes(t9.nameOf(c)))) return; // it wasn't saved: nothing is stopped
      for (const c of cards) { if (t9.link(c).auto && t9.link(c).sk) this.suppress(t9.link(c).sk, at.space); this.dismiss(c); }
      for (const g of deciding) { this.live.delete(`gate:${g.id}`); if (g.rev) this.shut(g.rev); }
      if (stop) for (const x of doing) this.shut(x);
      cx.notify();
    });
    cx.notify();
  }

  /** How wide a process's head is: what of the flow can be seen without scrolling. */
  headWide(wide) { return Math.min(wide, this.room()); }

  /** What can be put into a process, under its "Add". */
  addMenu(t) {
    const id = this.menu.slice(4) || null, g = this.placed?.groups.find((x) => (x.idea?.id ?? null) === id);
    if (!g) return null;
    const open = this.open ? t9.find(this.board, this.open)?.card : null, here_ = open && this.homeOf(open).id === id && open.id !== id ? `after "${plainOf(open)}"` : "after the last block";
    const rows = [
      id && ["plan", "think", "Plan more", "An agent asks first", "Say what is missing: it is planned into this process", (cx) => this.into(cx, id)],
      ["block", "plus", "Block", "One to-do, by hand", "Make a block in this process yourself", (cx) => this.block(cx, id ? { idea: id } : {})],
      ["xor", "branch", doors.NAMES.xor, "One answer is taken", `A question: ${doors.KINDS.xor.toLowerCase()}, ${here_}`, (cx) => this.fork(cx, "xor", id)],
      ["or", "branch", doors.NAMES.or, "One or more answers", `A question: ${doors.KINDS.or.toLowerCase()}, ${here_}`, (cx) => this.fork(cx, "or", id)],
      ["best", "columns", doors.NAMES.best, "Several, the best stays", `The open block several times side by side, or new tries after the last one`, (cx) => this.fork(cx, "best", id)],
      ["while", "reload", doors.NAMES.while, "Again, until it is good", `The open block again and again, or a new one after the last: after each time it is asked whether once more`, (cx) => this.fork(cx, "while", id)],
      ["and", "check", doors.NAMES.and, "Waits for all before it", "What comes after it begins when all that leads to it is done. Draw lines to and from it", (cx) => this.door(cx, id ?? g.parts[0].id, "and")],
    ].filter(Boolean);
    const W = Math.min(270, this.width - 12), H = rows.length * 28 + 10, room = (this.height ?? HEIGHT) - BAR - 8, o = this.flowing.offset(), all = Math.max(this.placed.width, Math.min(920, Math.max(this.room(), 520)));
    const left = this.ideasWide() + this.headWide(all) - g.x - o.x - W, top = BAR + 29 + this.above + g.y - o.y + t9.NODE.head;
    return div().id("todo-add-back").absolute().left(0).right(0).top(BAR).bottom(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { this.menu = null; cx.notify(); })
      .child(div().absolute().left(Math.max(4, Math.min(left, this.width - W - 6))).top(Math.max(2, Math.min(top - BAR, room - H))).w(W).child(v_flex().id("todo-add").w_full().max_h(Math.max(60, room)).overflow_y_scrollbar().p(5).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg()
        .children(rows.map(([k, icon, name, text, tip, act]) => h_flex().id(`add-${k}`).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(tip).on_click((_e, cx) => { cx.stop_propagation(); this.menu = null; act(cx); cx.notify(); })
          .child(glyph(icon, 12, k === "plan" ? t.accent : t.muted)).child(div().w(66).flex_none().text_size(11.5).child(name)).child(div().flex_1().min_w(0).truncate().text_size(10.5).text_color(t.dim).child(text))))));
  }

  // ---- drawing

  chips(t, card, m, take = null) {
    const s = t9.subs(card), n = s.filter((x) => x.done).length, base = (id) => h_flex().id(id).h(16).px(size(6)).gap(3).items_center().flex_none().max_w(170).rounded(8).text_size(size(10));
    const off = (id, act) => div().id(id).cursor_pointer().child(glyph("close", 9, t.dim)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
    const tagged = (x, el) => { dots.set(el, x); return wide_(el, `#${x}`, size(6) * 2); };
    const l = m.due ? t9.dueLabel(m.due, today()) : null, near = l && !t9.done(card) ? l.near : "none", ink = { late: t.blocked, today: t.working, soon: t.foreground, none: t.muted }[near];
    return [
      !take && t9.stackOf(card) && this.badge(t, t9.stackOf(card)),
      ...m.tags.map((x) => tagged(x, base(`tag-${card.id}-${x}`).bg(tint(hue(t, x), "2e")).text_color(hue(t, x)).font_medium().tooltip(`#${x}`).child(div().min_w(0).truncate().child(`#${x}`)).when(Boolean(take), (e) => e.child(off(`untag-${x}`, (cx) => this.edit(cx, card.id, (_b, c) => c && this.text4(c, { tags: t9.meta(c.text).tags.filter((y) => y !== x) }))))))),
      l && wide_(base(`due-${card.id}`).bg(near === "late" || near === "today" ? tint(ink, "26") : tint(t.foreground, "14")).text_color(ink).tooltip(`Due ${m.due}`).child(glyph("calendar", 10, ink)).child(l.text).when(Boolean(take), (e) => e.child(off("undue", (cx) => this.due(cx, card.id, null)))), l.text, size(6) * 2 + 13),
      !take && s.length > 0 && wide_(base(`subs-${card.id}`).bg(n === s.length ? tint(t.done, "26") : tint(t.foreground, "14")).text_color(n === s.length ? t.done : t.muted).tooltip(`${n} of ${s.length} subtasks done`).child(glyph("check", 10, n === s.length ? t.done : t.dim)).child(`${n}/${s.length}`), `${n}/${s.length}`, size(6) * 2 + 13),
      !take && t9.notes(card) && wide_(base(`notes-${card.id}`).px(2).tooltip("Has notes").child(glyph("list", 11, t.dim)), "", 15),
    ].filter(Boolean);
  }

  tick(t, id, on, size, act) {
    return div().id(id).size(size).flex_none().flex().items_center().justify_center().rounded(size / 2).cursor_pointer().tooltip(on ? "Mark open" : "Mark done")
      .when(on, (e) => e.bg(t.accent).child(glyph("check", size * 0.62, t.accent_foreground))).when(!on, (e) => e.border(1.5).border_color(tint(t.foreground, "55")).hover((s) => s.border_color(t.foreground)))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
  }

  /** Where a card is, at its left: only its subtasks are ticked by hand. */
  sign(t, kind, size) {
    const [name, ink] = { idea: ["think", t.accent], todo: ["list", t.muted], doing: ["play", t.working], review: ["reload", t.blocked], done: ["check", t.done] }[kind] ?? ["list", t.dim];
    return glyph(name, size, ink);
  }

  namely(id) { const c = t9.cardsOf(this.board).find((x) => t9.link(x).id === id); return c ? plainOf(c) : "a card that is gone"; }

  /** What stands under a card's title: its agent, its stack, and how far an idea's to-dos are. */
  news(t, c, kind) {
    const fate = kind === "idea" ? this.fates() : null, parts = fate ? t9.partsOf(this.board, c).filter((x) => !fate.left(x)) : [], end = this.board.lanes[t9.doneLane(this.board)].cards, n = parts.filter((x) => end.includes(x) || t9.done(x)).length;
    const own = t9.stackOf(c), more = t9.asked(c), last_ = more.at(-1)?.text;
    return [
      this.pulse(t, c, kind), kind !== "done" && own && this.badge(t, own),
      kind === "todo" && t9.link(c).skip != null && wide_(h_flex().id(`skip-${c.id}`).h(16).px(size(6)).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(t.blocked, "22")).text_color(t.blocked).tooltip(`An agent said it is no longer needed: ${t9.link(c).skip}`).child("Needed?"), "Needed?", size(6) * 2),
      t9.link(c).old && wide_(h_flex().id(`old-${c.id}`).h(16).px(size(6)).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(t.blocked, "22")).text_color(t.blocked).tooltip("What it was made from has changed since: open it, and say whether it still holds").child("Check again"), "Check again", size(6) * 2),
      t9.link(c).redo && wide_(h_flex().id(`redo-${c.id}`).h(16).px(size(6)).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(t.accent, "22")).text_color(t.accent).tooltip("It was done once, and is done again with what has changed before it").child("Again"), "Again", size(6) * 2),
      kind === "todo" && t9.link(c).by && wide_(h_flex().id(`by-${c.id}`).h(16).px(size(6)).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(t.accent, "22")).text_color(t.accent).tooltip(`Came up in: ${this.namely(t9.link(c).by)}`).child("New"), "New", size(6) * 2),
      kind !== "done" && t9.link(c).copy && wide_(div().id(`copy-${c.id}`).flex().h(16).flex_none().items_center().tooltip(`In a copy of the code of its own: ${t9.link(c).copy.at}`).child(glyph("split", 10, t.dim)), "", 10),
      more.length > 0 && wide_(h_flex().id(`asked-${c.id}`).h(16).px(size(6)).gap(3).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(t.foreground, "14")).text_color(t.muted).tooltip(`Asked ${more.length + 1} times${last_ ? `, last: ${last_.slice(0, 200)}` : ""}`).child(glyph("reload", 9, t.muted)).child(String(more.length + 1)), more.length + 1, size(6) * 2 + 12),
      parts.length > 0 && wide_(h_flex().h(16).px(size(6)).gap(3).items_center().flex_none().rounded(8).text_size(size(10)).bg(tint(n === parts.length ? t.done : t.accent, "26")).text_color(n === parts.length ? t.done : t.accent).child(glyph("check", 9, n === parts.length ? t.done : t.accent)).child(`${n}/${parts.length}`), `${n}/${parts.length}`, size(6) * 2 + 12),
    ].filter(Boolean);
  }

  /** One of several tries that only waits to be compared. */
  made(c, kind) { return t9.link(c).auto ? kind === "review" && this.live.get(t9.link(c).id) !== "needs" : kind === "review" && Boolean(t9.resultOf(c)) && !t9.link(c).stale && this.live.get(t9.link(c).id) !== "needs" && t9.contestOf(this.board, c)?.picked.length === 0; }

  /** Where a to-do is, in a word: its agent's word while that is at it. */
  status(t, c, kind, left) {
    const own = !left && this.pulse(t, c, kind), ink = left ? t.dim : { todo: t.muted, doing: t.working, review: t.blocked, done: t.done }[kind] ?? t.muted;
    const says = left ? (t9.link(c).lost ? "Not taken" : "Left out") : STAGES[kind] ?? "", word = wide_(h_flex().h(16).flex_none().px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).bg(tint(ink, "22")).text_color(ink).child(kind === "done" ? glyph("check", 9, ink) : div().size(6).flex_none().rounded(3).bg(ink)).child(says), says, size(6) * 2 + 13);
    if (!left && this.made(c, kind)) return [wide_(h_flex().id(`made-${c.id}`).h(16).flex_none().px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).bg(tint(t.accent, "22")).text_color(t.accent).tooltip("It is made, and is compared with the others when all are").child(glyph("check", 9, t.accent)).child("Made"), "Made", size(6) * 2 + 13)];
    if (!left && kind === "todo" && t9.link(c).me) { const now = !t9.waits(this.board, c, this.fates()).length, hot = now ? t.blocked : t.muted; return [wide_(h_flex().h(16).flex_none().px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).bg(tint(hot, "22")).text_color(hot).child(div().size(6).flex_none().rounded(3).bg(hot)).child(now ? "Your turn" : "Yours"), now ? "Your turn" : "Yours", size(6) * 2 + 10)]; }
    if (kind === "review" && !left) {
      const l = t9.link(c), now = this.live.get(`review:${l.id}`), [text, hot] = l.rs === "on" ? (now === "needs" ? ["Review asks", t.blocked] : ["AI review", t.accent]) : l.rs === "ok" ? ["Your check", t.done] : l.rs === "held" ? ["Look at it", t.blocked] : [null];
      if (text) return [wide_(h_flex().id(`rs-${c.id}`).h(16).flex_none().px(size(6)).gap(4).items_center().rounded(8).text_size(size(10)).cursor_pointer().bg(tint(hot, "22")).text_color(hot).tooltip(t9.reviewOf(c) || "Click to look").on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); const pane = l.rev && panes().find((p) => p.terminal === l.rev)?.pane; if (pane) run("pane.focus", { pane }); else if (this.open !== c.id) this.show(cx, c); }).child(l.rs === "on" && now !== "needs" ? spinner(hot, 9) : div().size(6).flex_none().rounded(3).bg(hot)).child(text), text, size(6) * 2 + 13)];
    }
    return kind === "review" && own ? [word] : [own || word];
  }

  /** Whose it is: the agent that is or was at it, or the one that would start on it. */
  whose(t, c, kind, short = false) {
    const l = t9.link(c), at = l.run && this.agentAt(c)?.app, own = t9.stackOf(c), next = kind === "todo" && !l.run && !own, want = next && !l.me ? this.picked(c) : null, ran = split(l.ran, null), all = modelsOn(active()?.machine);
    const id = { "claude-code": "claude", codex: "codex", antigravity: "agy" }[at] ?? (own ? this.stacks.get(own)?.r?.agent : null) ?? (want ? want.agent : next ? null : l.who);
    if (!id) return null;
    const a = agentOf(id), label = want ? want.label : ran.agent === id ? labelOf(all, id, ran.model, ran.effort) : own ? labelOf(all, id, all[id]?.now) : null, name = label ? [label.name, label.effort].filter(Boolean).join(" · ") : "", model = label?.name?.replace(/^GPT-/, "") || label?.effort || "", effort = label?.name && label.effort ? label.effort : "", shown = Boolean(name) && !short;
    return wide_(h_flex().id(`who-${c.id}`).h(16).pl(4).pr(shown ? 6 : 4).gap(4).flex_none().items_center().rounded(8).text_size(size(10)).bg(tint(t.foreground, "14")).text_color(want?.own ? t.foreground : t.muted).tooltip(`${a.name}${name ? `, ${name}` : ""}${want ? (want.own ? ": picked for this block" : ". Open the block to pick another") : ""}`).child(mark(t, a, kind !== "done" && this.agentAt(c)?.status === "working" ? 14 : 10, kind === "done" ? "idle" : this.agentAt(c)?.status === "working" ? "working" : null)).when(shown, (e) => e.child(model).when(Boolean(effort), (x) => x.child(div().text_color(t.accent).child(effort)))), shown ? model + effort : "", shown ? 24 + (effort ? 4 : 0) : 18);
  }

  /** Which agent does a to-do, on which model and with how much effort; on an idea, who asks about it and does its to-dos. */
  maker(t, card, pick, idea = false) {
    const all = modelsOn(active()?.machine), id = card.id, now = this.picked(card), can = choices(all, now), row = (k, list) => h_flex().flex_wrap().gap(4).children(list.map((x, n) => pick(`${k}-${n}`, x.name, (cx) => this.setPick(cx, id, x.pick), x.on))), small = (text) => div().text_size(10).font_medium().text_color(t.dim).child(text);
    const agent = (k, a, on, text, tip, act) => h_flex().id(k).h(24).px(8).gap(5).flex_none().items_center().rounded(12).cursor_pointer().text_size(10).bg(on ? t.selected : tint(t.foreground, "14")).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).tooltip(tip).on_click((_e, cx) => act(cx)).child(mark(t, a, 11)).child(text);
    return [h_flex().flex_wrap().gap(4).children([...AGENTS.map((a) => agent(`agent-${a.id}`, a, now.agent === a.id, a.short, idea ? `${a.name} asks about this idea, and does its to-dos` : `${a.name} for this block`, (cx) => { if (!now.own || now.agent !== a.id) this.setPick(cx, id, `${a.id}:`); }))]),
      small("Model"), row("model", can.models),
      h_flex().w_full().h(28).px(8).items_center().rounded(8).bg(t.background).border_1().border_color(t.border).child(Input.new(this.fields.model).w_full().text_size(11).text_color(t.foreground)),
      ...(can.efforts.length ? [small("Effort"), row("effort", can.efforts)] : []),
    ];
  }

  /** A to-do where there is little room: its state as a dot and its name, and a button only for what can be done now. */
  thin(t, c, kind, { left, faded, near, h }) {
    const name = plainOf(c), open = this.open === c.id, now = !left && ["doing", "review"].includes(kind) ? this.live.get(t9.link(c).id) : null, needs = (kind === "review" && !this.made(c, kind)) || t9.link(c).old || ["needs", "quiet"].includes(now), fate = this.fates();
    const waits = kind === "todo" && (t9.waits(this.board, c, fate).length > 0 || Boolean(fate.open(c)) || Boolean(t9.link(c).chat)), ink = left ? t.dim : needs ? t.blocked : { doing: t.working, done: t.done }[kind] ?? (waits ? t.dim : t.accent), acts = !left && !waits && (kind === "todo" || this.sent.get(c.id) === "starting" || (kind === "doing" && ["gone", "quiet"].includes(now)));
    return h_flex().id(`card-${c.id}`).w_full().h(h).flex_none().pl(8).pr(acts ? 3 : 8).gap(6).items_center().overflow_hidden().rounded(6).cursor_pointer().text_size(size(11.5)).text_color(kind === "done" || left || waits ? t.muted : t.foreground).opacity(left ? 0.5 : faded ? 0.3 : 1)
      .bg(open ? t.selected : t.raised).border_1().border_color(open || near ? t.accent : kind === "todo" || left ? t.border : tint(ink, "90")).hover((s) => s.bg(t.hover)).tooltip(name).on_click((_e, cx) => { if (t9.link(c).auto && kind !== "idea") return this.openFlow(cx, c); this.show(cx, c); })
      .child(now === "working" ? spinner(ink, 9) : kind === "done" && !left ? glyph(t9.link(c).old ? "reload" : "check", 9, ink) : div().size(6).flex_none().rounded(3).bg(ink)).child(div().flex_1().min_w(0).truncate().child(name)).when(acts, (e) => e.child(this.hands(t, c, kind, 0)));
  }

  /** What of a card's chips fits into `room`, in this order: tags become dots of their color, the agent's model goes, and then what is last. Nothing is cut in the middle. */
  fitting(t, chips, room, shorter) {
    const out = [...chips], wide = () => out.reduce((a, x) => a + (widths.get(x) ?? 40) + 4, -4);
    for (let i = out.length - 1; i > 0 && wide() > room; i--) { const x = dots.get(out[i]); if (x) out[i] = wide_(div().id(`dot-of-${i}`).size(8).flex_none().mt(4).rounded(4).bg(hue(t, x)).tooltip(`#${x}`), "", 8); }
    if (wide() > room && shorter) { const [was, now] = shorter(), i = out.indexOf(was); if (i >= 0) out[i] = now; }
    while (out.length > 1 && wide() > room) out.pop();
    chips.forEach((x, i) => { if (!dots.has(x) || !out[i] || out[i] === x) return; const dot = out[i]; out[i] = x; if (wide() > room) out[i] = dot; }); // what there is room for again
    return out;
  }

  /** An idea on the left, or a to-do in the flow. */
  card(t, c, kind, { left = false, faded = false, near = false, w = t9.NODE.w, h = t9.NODE.h, thin = false } = {}) {
    if (thin) return this.thin(t, c, kind, { left, faded, near, h });
    const slim = kind !== "idea" && w < NARROW;
    const m = t9.meta(c.text), open = this.open === c.id, edge = left ? null : this.made(c, kind) ? t.accent : { doing: t.working, review: t.blocked, done: t.done }[kind], idea = kind === "idea", into = idea && this.goes(c);
    const who = idea || left ? null : this.whose(t, c, kind), minis = !["idea", "done"].includes(kind) && !left && !t9.link(c).me && !t9.link(c).auto && w >= 215, hands = idea ? (t9.link(c).chat || t9.partsOf(this.board, c).length ? 6 : 48) : left ? 0 : kind === "todo" && !t9.link(c).me ? (slim ? 22 : 46) : kind === "review" ? 41 : kind === "todo" ? 20 : 0;
    const all = [...(idea ? [] : [...this.status(t, c, kind, left), who]), ...this.news(t, c, kind).slice(idea || !this.pulse(t, c, kind) ? 0 : 1), into && wide_(h_flex().h(16).flex_none().px(size(6)).max_w(130).items_center().rounded(8).text_size(size(10)).bg(tint(t.accent, "1c")).text_color(t.accent).child(div().min_w(0).truncate().child(`into ${into}`)), "", Math.min(130, textWide(`into ${into}`, size(10)) + 12)), ...this.chips(t, kind === "done" ? { ...c, body: [] } : c, m)].filter(Boolean);
    const chips = this.fitting(t, all, w - size(9) - 6 - (idea ? 18 : 0) - (hands ? hands + 6 : 0) - (minis ? 50 : 0), who && (() => [who, this.whose(t, c, kind, true)]));
    return h_flex().id(`card-${c.id}`).w_full().h(t9.NODE.h).flex_none().pl(size(9)).pr(4).gap(6).items_center().overflow_hidden().rounded(7).cursor_pointer().text_size(size(11.5)).text_color(kind === "done" || left ? t.muted : t.foreground).opacity(left ? 0.5 : faded ? 0.3 : 1)
      .bg(open ? t.selected : t.raised).border_1().border_color(open || near ? t.accent : edge ? tint(edge, "90") : t.border).hover((s) => s.bg(t.hover)).tooltip(m.plain || "Untitled").on_click((_e, cx) => { if (!idea && t9.link(c).auto) return this.openFlow(cx, c); this.show(cx, c); if (idea && this.open) this.reveal(c.id); })
      .when(idea, (e) => e.child(this.sign(t, kind, 12)))
      .child(v_flex().flex_1().min_w(0).gap(slim ? 1 : 4).child(div().w_full().when(chips.length > 0, (e) => e.truncate()).when(!chips.length, (e) => e.whitespace_normal().line_height(1.35).max_h(32).overflow_hidden()).child(m.plain || "Untitled")).when(chips.length > 0, (e) => e.child(h_flex().w_full().h(slim ? 22 : 16).gap(4).items_center().child(h_flex().flex_1().min_w(0).h(16).overflow_hidden().gap(4).children(chips)).when(minis, (x) => x.child(this.minis(t, c))).when(slim, (x) => x.child(this.hands(t, c, kind, w))))))
      .when(!slim, (e) => e.child(this.hands(t, c, kind, w)));
  }

  /** The flow goes to an idea's process. */
  reveal(id) { const n = (this.shown ?? []).indexOf(id); if (n >= 0) this.flowing.scroll_to_item(n); }

  /** How much room the flow has beside the ideas and open details. */
  room() { return Math.round(Math.max(200, this.width - this.ideasWide() - (this.open || this.gate || this.late ? SHEET : 0) - 8)); }

  /** The flow as it is drawn now: on its way from where it was to where it belongs, its lines with it. */
  glide(f) {
    const go = this.moving;
    if (!go) return f;
    const at = Math.min(1, (Date.now() - go.since) / SLIDE);
    if (at >= 1) { this.moving = null; return f; }
    return between(go.from, f, 1 - (1 - at) ** 3);
  }

  /** Too little room for the ideas and the flow beside each other: one of them shows, and a button changes to the other. */
  solo() { return this.width < 400; }

  lanes(t) {
    const w = this.ideasWide();
    if (this.solo()) return h_flex().id("todo-lanes").relative().flex_1().min_w(0).min_h(0).items_stretch().child(this.listing ? this.ideas(t, w) : this.process(t));
    // The edge between the ideas and the flow is dragged like that between two panes. A double click: the usual width.
    return h_flex().id("todo-lanes").relative().flex_1().min_w(0).min_h(0).items_stretch().child(this.ideas(t, w)).child(this.process(t))
      .child(div().id("ideas-edge").absolute().top(0).bottom(0).left(w - 4).w(7).cursor_col_resize().hover((s) => s.bg(tint(t.accent, "80"))).when(Boolean(this.pull), (e) => e.bg(tint(t.accent, "80"))).tooltip("Drag: wider or narrower. Double click: the usual width")
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) { this.pull = null; save({ ideas: null }); } else this.pull = { x: e.position.x, from: w }; cx.notify(); })
        .on_window_mouse_move((e, cx) => { const g = this.pull; if (!g) return; if (e.pressed_button !== "left") this.pull = null; else save({ ideas: this.ideasWide(g.from + (e.position.x - g.x) / zoom()) }); cx.notify(); })
        .on_window_mouse_up("left", (_e, cx) => { if (this.pull) { this.pull = null; cx.notify(); } }));
  }

  /** How wide the ideas are: as the person dragged it, but both sides keep room to be read. */
  ideasWide(px = prefs().ideas ?? (this.width < 620 ? 176 : IDEAS)) {
    if (this.solo()) return this.listing ? Math.round(this.width) - 2 : 0;
    const sheet = (this.open || this.gate || this.late) && !this.covered(), room = this.width - (sheet ? SHEET : 0);
    return Math.round(Math.max(130, Math.min(px, room - (sheet ? 280 : 200))));
  }

  ideas(t, w) {
    const q = this.filter.value().trim().toLowerCase(), hide = prefs().hideDone, end = this.board.lanes[t9.doneLane(this.board)].cards, fate = this.fates(), over = (c) => end.includes(c) || t9.done(c) || fate.left(c);
    const list = this.board.lanes[t9.laneOf(this.board, "idea")].cards, seen = list.filter((c) => { const parts = t9.partsOf(this.board, c); return !(hide && parts.length && parts.every(over)) && (!q || c.text.toLowerCase().includes(q) || parts.some((x) => x.text.toLowerCase().includes(q))); });
    const row = (id, name, text, act) => h_flex().id(id).w_full().h(28).flex_none().px(8).gap(6).items_center().rounded(8).cursor_pointer().text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => act(cx)).child(glyph(name, 12, t.dim)).child(div().min_w(0).truncate().child(text));
    const body = v_flex().id("todo-ideas").flex_1().min_h(0).overflow_y_scroll().track_scroll(this.scroll).px(6).pb(6).gap(6);
    if (this.draft) body.child(h_flex().w_full().h(t9.NODE.h).flex_none().gap(8).pl(8).pr(10).items_center().rounded(8).bg(t.raised).border_1().border_color(t.accent)
      .on_key_down((e, cx) => { if (e.keystroke !== "escape") return; this.draft = null; cx.stop_propagation(); cx.notify(); }).child(this.sign(t, "idea", 12)).child(Input.new(this.draft.input).flex_1().min_w(0).text_size(12).text_color(t.foreground)));
    else body.child(row("new-idea", "plus", "Write an idea", (cx) => this.start(cx)));
    body.children(seen.map((c) => this.card(t, c, "idea", { w: w - 13 })));
    if (this.old.length) body.child(row("old-cards", "history", `${this.old.length} from the board before…`, (cx) => { this.menu = this.menu === "old" ? null : "old"; cx.notify(); }));
    return v_flex().w(w).flex_none().min_h(0).bg(tint(t.foreground, "08")).border_r_1().border_color(t.border)
      .child(h_flex().h(30).flex_none().px(12).gap(6).items_center().child(this.sign(t, "idea", 11)).child(div().text_size(11.5).font_semibold().child("Ideas")).child(div().text_size(10).text_color(t.dim).child(String(list.length))).when(this.solo(), (e) => e.child(div().flex_1()).child(iconButton(t, "ideas-off", "branch", "Back to the flow", (cx) => { this.listing = false; cx.notify(); })))).child(body);
  }

  /** The processes the ideas came to: their steps to the right, a card's stage as its status. */
  process(t) {
    const q = this.filter.value().trim().toLowerCase(), hide = prefs().hideDone, { h, head } = t9.NODE, hit = (c) => !q || c.text.toLowerCase().includes(q);
    const room = this.room(), key = `${hide}|${q}|${room}`, was = this.drawn, seen = was && this.glide(was.f);
    if (this.drawn?.board !== this.board || this.drawn.key !== key) this.drawn = { board: this.board, key, f: t9.flow(this.board, (g) => !this.recorded(g) && !(hide && g.over) && (!q || (g.idea && hit(g.idea)) || g.parts.some(hit)), room) };
    if (was && was !== this.drawn && changed(seen, this.drawn.f)) this.moving = { from: seen, since: Date.now() };
    const f = this.placed = this.glide(this.drawn.f), me = this.open ? t9.find(this.board, this.open)?.card : null, near = me ? t9.related(this.board, me) : [];
    const ink = { out: tint(t.foreground, "2c"), waiting: tint(t.foreground, "70"), done: tint(t.done, "b8"), active: tint(t.working, "c8") }, rank = ["out", "waiting", "done", "active"];
    const record = this.record_(t, room, f.groups.length > 0, q);
    this.above = record?.high ?? 0;
    this.shown = [...(record ? [t9.liveIdea(this.board).id] : []), ...f.groups.map((g) => g.idea?.id ?? null)];
    const count = (k) => this.board.lanes[t9.laneOf(this.board, k)].cards.length;
    const tight = room < 400, bare = room < 300; // the words go first, then the shapes
    const legend = h_flex().h(30).w_full().flex_none().px(tight ? 6 : 10).gap(tight ? 1 : 4).items_center().overflow_hidden().when(this.solo(), (e) => e.child(h_flex().id("ideas-on").h(20).px(7).gap(5).flex_none().items_center().rounded(10).cursor_pointer().text_size(10.5).bg(tint(t.accent, "1c")).text_color(t.accent).hover((s) => s.opacity(0.8)).tooltip("Show the ideas").on_click((_e, cx) => { this.listing = true; cx.notify(); }).child(this.sign(t, "idea", 10)).child(String(count("idea"))))).children(Object.keys(STAGES).map((k) => h_flex().id(`only-${k}`).h(20).px(tight ? 5 : 7).gap(5).flex_none().items_center().rounded(10).cursor_pointer().text_size(10.5).bg(this.only === k ? t.selected : "#00000000").text_color(this.only === k ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).tooltip(this.only === k ? "Show all alike again" : `${STAGES[k]}: click to look for these`)
      .on_click((_e, cx) => { this.only = this.only === k ? null : k; cx.notify(); }).child(this.sign(t, k, 10)).when(!tight, (e) => e.child(STAGES[k])).child(div().text_color(t.dim).child(String(count(k))))));
    const wide = Math.max(f.width, Math.min(920, Math.max(room, 520))); // the settings of a short process need room too
    const all = div().relative().w(wide).h(f.height).flex_none(), draw = (path, color) => all.child(window.paint_path(path, color).absolute().top(0).left(0).size_full());
    const small = (id, text, tip, color, act) => h_flex().id(id).h(18).px(7).flex_none().items_center().rounded(9).cursor_pointer().text_size(10).bg(tint(color, "22")).text_color(color).hover((x) => x.opacity(0.8)).tooltip(tip).on_click((_e, cx) => act(cx)).child(text);
    legend.child(div().flex_1());
    // The blocks without an idea have an "Add" of their own once there are some.
    if (!f.groups.some((g) => !g.idea)) legend.child(small("block-new", tight ? "+" : "+ Block", "Make a block yourself, without an idea", t.muted, (cx) => this.block(cx)));
    for (const g of f.groups) {
      const can = g.idea ? t9.ready(this.board, g.idea, this.fates()) : [];
      all.child(div().absolute().left(4).top(g.y).w(wide - 8).h(g.h).rounded(10).bg(tint(t.foreground, "08")));
      // Its settings stand at the right of what can be seen, under each other from process to process.
      const key = `add:${g.idea?.id ?? ""}`, own = this.headWide(wide) - g.x * 2, less = own < 430;
      all.child(h_flex().absolute().left(g.x).top(g.y).h(head).w(own).gap(less ? 3 : 6).items_center().text_size(11).child(div().flex_1().min_w(0).truncate().font_medium().text_color(g.over ? t.dim : t.muted).child(g.idea ? plainOf(g.idea) : "Without an idea"))
        .when(can.length > 1, (e) => e.child(h_flex().id(`all-${g.idea?.id ?? "loose"}`).h(18).px(7).gap(4).flex_none().items_center().rounded(9).cursor_pointer().text_size(10).bg(tint(t.accent, "26")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip(`Start side by side, each with a copy of the code of its own: ${can.map(plainOf).join(", ")}`).on_click((_e, cx) => this.startAll(cx, g.idea)).child(this.many ? spinner(t.accent, 9) : glyph("play", 9, t.accent)).child(less ? String(can.length) : `Start ${can.length} together`)))
        .when(Boolean(g.idea) && !bare, (e) => e.children(this.boxes(t, g.idea, less)))
        .child(small(key, less ? "+" : "+ Add", "Add a block or a question to this process", this.menu === key ? t.accent : t.muted, (cx) => { this.menu = this.menu === key ? null : key; cx.notify(); }))
        .when(!bare, (e) => { const mine = `wipe:${g.idea ? t9.nameOf(g.idea) : "loose"}`; return e.child(iconButton(t, `wipe-${g.idea?.id ?? "loose"}`, "trash", "Delete this whole process", (cx) => { this.menu = this.menu === mine ? null : mine; cx.notify(); }, { on: this.menu === mine, color: t.dim }).size(20)); }));
    }
    const sorted = [...f.lines].sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state)).map((l) => { const [x, y] = l.points.at(-1); return { ...l, points: [...l.points.slice(0, -1), l.back ? [x, y - 3] : l.b.type === "option" ? [x, y] : [x - 5, y]] }; }); // a little air before the card
    for (const l of sorted) draw(curve(l.points, l.state === "out"), this.cutting && this.cutting === this.ends(l)?.join(">") ? t.blocked : ink[l.state]);
    for (const l of f.lines) if (l.back) {
      const g = l.a.gate, [x, y] = l.points[1], on = g.picked.includes(0) && g.round > 0, yes = g.options[0] || "Yes", w = Math.max(34, 14 + yes.length * 7);
      all.child(h_flex().id(`yes-${g.id}`).absolute().left(x - 22 - w).top(y - 8).h(16).w(w).items_center().justify_center().rounded(8).cursor_pointer().text_size(10.5).bg(t.surface).text_color(on ? t.done : t.muted).hover((s) => s.text_color(t.foreground)).tooltip(`${g.question} ${yes}: once more`).on_click((_e, cx) => this.choose(cx, g, 0)).child(yes));
    }
    // The tips over all lines, so that none is crossed out.
    const tips = new Map(sorted.filter((l) => l.b.type !== "option").map((l) => [`${l.points.at(-1)}`, l])); // an answer stands on its line; one tip where several lines end
    for (const l of tips.values()) draw(arrow(l.points), ink[l.state]);
    for (const n of f.nodes) all.child(div().absolute().left(n.x).top(n.y).w(n.w).h(n.h).child(this.node(t, n, { hit, near })));
    this.cuts(t, all, sorted);
    if (!this.moving) for (const n of f.nodes) if (doors.keyOf(n)) { all.child(this.dot(t, n, true)); if (n.type !== "option") all.child(this.dot(t, n, false)); }
    if (this.wire) this.drawing(t, all, draw);
    all.on_window_mouse_move((e, cx) => { if (!this.wire) return; if (e.pressed_button !== "left") this.wire = null; else this.wire.to = this.aim(e); cx.notify(); })
      .on_window_mouse_up("left", (e, cx) => { if (this.wire) this.drop(cx, e); });
    if (!f.groups.length && !record) all.w_full().child(div().absolute().left(16).top(12).right(16).text_size(11.5).text_color(t.dim).whitespace_normal().child(q ? "Nothing here has that in it" : "Plan an idea: its to-dos come here as a flow, with what comes after what and where you choose. Or make a block yourself"));
    const scroll = div().id("todo-flow").flex_1().min_h(0).overflow_scroll().track_scroll(this.flowing);
    // where to scroll to
    if (record) scroll.child(div().absolute().left(0).top(0).w(1).h(h));
    for (const g of f.groups) scroll.child(div().absolute().left(0).top(this.above + g.y).w(1).h(Math.min(g.h, h)));
    return v_flex().flex_1().min_w(0).min_h(0).child(legend).child(scroll.when(Boolean(record), (e) => e.child(record.el)).when(f.groups.length > 0 || !record, (e) => e.child(all)));
  }

  /** Is it the group of what is only followed? That one is drawn as a record. Blocks put into it by hand keep it in the flow too. */
  recorded(g) { return Boolean(g.idea) && t9.link(g.idea).auto && g.parts.every((c) => t9.link(c).auto); }

  /** The record over the flow: {el, high}, or null when nothing was followed yet. Over other processes only its latest rows show. */
  record_(t, room, others, q) {
    const idea = t9.liveIdea(this.board), cards = new Map(this.followed().map((c) => [t9.link(c).id, c])); if (!cards.size) return null;
    const hide = prefs().hideDone, end = this.board.lanes[t9.doneLane(this.board)].cards, has = this.journal?.sessions ?? {};
    // One whose turns nobody could read has at least its name.
    const sessions = Object.fromEntries([...cards].filter(([, c]) => !(hide && end.includes(c))).map(([id, c]) => { const l = t9.link(c); return [id, has[id]?.turns.length ? has[id] : { turns: [{ at: l.at || l.on || 0, ask: plainOf(c), got: "", state: this.live.get(id) === "working" ? "working" : "done" }] }]; }));
    const by = this.summer(), ai = Boolean(by), bad = ai && this.sumFailed;
    const most = this.most ?? (others ? jr.FEW : jr.SHOWN), f = jr.layout(sessions, (ms) => t9.dayOf(new Date(ms)), { most, shows: ({ id, turn: x }) => !q || [x.ask, jr.askOf(x, ai), jr.gotOf(x, ai), plainOf(cards.get(id))].some((s) => s.toLowerCase().includes(q)) });
    const HEAD = 30, MORE = 28, wide = Math.max(180, room - 8), TIME = 44, left = TIME + 8, text = left + f.lanes * jr.LANE + 8, dark = bright(t.background) ? 1 : 0, ink = new Map(f.lines.map((l) => [l.id, HUES[l.hue % HUES.length][dark]])), lane = new Map(f.lines.map((l) => [l.id, left + l.lane * jr.LANE + 4]));
    const name = by && (labelOf(modelsOn(null), by.agent, by.model).name || agentOf(by.agent).short), on = this.menu === "live", mine = `wipe:${t9.nameOf(idea)}`;
    const head = h_flex().h(HEAD).pl(10).pr(4).gap(4).items_center().text_size(11).child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.muted).child(plainOf(idea)))
      .child(h_flex().id("live-ai").h(20).px(8).gap(5).flex_none().items_center().rounded(10).cursor_pointer().text_size(10).font_medium().bg(bad ? tint(t.blocked, "26") : ai ? tint(t.accent, "26") : tint(t.foreground, "0c")).text_color(bad ? t.blocked : ai ? t.accent : t.muted).hover((s) => s.opacity(0.8)).tooltip(bad ? `It couldn't be summed up: ${this.sumFailed}` : ai ? `${name} sums up what you asked. Click: by rule again, without a model` : "By rule now. Click: a light model sums up what you asked").on_click((_e, cx) => this.setAi(cx, !ai))
        .when(this.summing.size > 0, (e) => e.child(spinner(t.accent, 9))).child(ai && room >= 300 ? `AI mode · ${name}` : "AI mode"))
      .child(iconButton(t, "live-set", "settings", "Which model AI mode uses", (cx) => { this.menu = on ? null : "live"; cx.notify(); }, { on, color: t.muted }).size(20))
      .child(iconButton(t, "live-wipe", "trash", "Delete this record. Its sessions don't come back", (cx) => { this.menu = this.menu === mine ? null : mine; cx.notify(); }, { on: this.menu === mine, color: t.dim }).size(20));
    const body = div().relative().w(wide).h(f.height);
    for (const l of f.lines) if (l.to > l.from) body.child(div().absolute().left(lane.get(l.id) - 1).top(l.from).w(2).h(l.to - l.from).rounded(1).bg(tint(ink.get(l.id), "66")));
    for (const r of f.rows) {
      if (!r.turn) { body.child(h_flex().absolute().left(text + 6).top(r.y).h(r.h).items_center().text_size(10).text_color(t.dim).child(r.day ? t9.dueLabel(r.day, today()).text : "Earlier")); continue; }
      const c = cards.get(r.id), x = r.turn, works = x.state === "working", needs = works && this.live.get(r.id) === "needs", over = end.includes(c), ground = needs ? t.blocked : works ? t.working : ink.get(r.id), got = needs ? "Needs you" : works ? "Working" : jr.gotOf(x, ai), d = new Date(x.at), who = agentOf(t9.link(c).who);
      body.child(h_flex().id(`turn-${r.id}-${r.y}`).absolute().left(4).top(r.y).w(wide - 4).h(r.h).pl(text - 4).pr(8).gap(8).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`${plainOf(c)}\n${x.ask}`).on_click((_e, cx) => this.openFlow(cx, c, x.old ? null : x.at))
        .child(v_flex().flex_1().min_w(0).gap(2).px(6).child(div().w_full().truncate().text_size(12).text_color(over ? t.muted : t.foreground).child(jr.askOf(x, ai)))
          .when(Boolean(got), (e) => e.child(div().w_full().truncate().text_size(10.5).text_color(needs ? t.blocked : works ? t.working : x.state === "error" ? t.blocked : t.muted).child(plainly(got)))))
        .when(r.head, (e) => e.child(h_flex().flex_none().max_w(170).gap(5).items_center().text_size(10).text_color(t.dim).when(room >= 520, (y) => y.child(div().min_w(0).truncate().child(plainOf(c)))).child(mark(t, who, 13, works && !needs ? "working" : null)))));
      if (!x.old) body.child(h_flex().absolute().left(4).top(r.y).w(TIME - 4).h(r.h).items_center().justify_end().text_size(10).text_color(t.dim).child(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`));
      const big = r.head ? 10 : 8;
      body.child(div().absolute().left(lane.get(r.id) - big / 2).top(r.y + r.h / 2 - big / 2).size(big).rounded(big / 2).bg(r.head || works ? ground : t.background).border_2().border_color(ground));
    }
    const more = f.more > 0 && h_flex().id("live-more").h(MORE).pl(text + 6).items_center().cursor_pointer().text_size(10.5).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.most = most + jr.SHOWN; cx.notify(); }).child(`${f.more} earlier`);
    const el = v_flex().w(wide + 4).flex_none().child(head).child(body); if (more) el.child(more);
    return { el, high: HEAD + f.height + (more ? MORE : 0) + (others ? 10 : 0) };
  }

  /** Under the record's button: by rule, or by which model. Of Claude's only the light ones. */
  liveMenu(t) {
    const all = modelsOn(null), ai = Boolean(prefs().ai), now = prefs().sum || LIGHT, bad = ai && this.sumFailed, close = (cx) => { this.menu = null; cx.notify(); };
    const pill = (id, name, on, act) => h_flex().id(id).h(24).px(9).flex_none().items_center().rounded(12).cursor_pointer().text_size(11).bg(on ? tint(t.accent, "30") : tint(t.foreground, "14")).text_color(on ? t.accent : t.foreground).hover((s) => s.opacity(0.8)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(name);
    const pick = (sum) => (cx) => { save({ sum }); this.setAi(cx, true); };
    const row = (agent, list) => list.length > 0 && h_flex().gap(8).items_start().child(h_flex().w(62).h(24).flex_none().gap(5).items_center().text_size(10.5).text_color(t.muted).child(mark(t, agentOf(agent), 11)).child(agentOf(agent).short)).child(h_flex().flex_1().min_w(0).flex_wrap().gap(4).children(list.map(([id]) => pill(`sum-${agent}-${id}`, labelOf(all, agent, id).name, ai && now === pickOf(agent, id), pick(pickOf(agent, id))))));
    return div().id("live-menu-back").absolute().left(0).right(0).top(BAR).bottom(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => close(cx))
      .child(div().absolute().right(8).top(32).w(Math.min(320, this.width - 16)).child(v_flex().id("live-menu").w_full().max_h(Math.max(90, (this.height ?? HEIGHT) - BAR - 42)).overflow_y_scrollbar().p(10).gap(8).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg().on_click((_e, cx) => cx.stop_propagation())
        .child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).text_size(12).font_medium().child("AI mode")).child(pill("sum-off", "By rule", !ai, (cx) => this.setAi(cx, false))))
        .children([row("claude", [...all.claude.list].filter(([id]) => /haiku|sonnet/.test(id)).sort(([a], [b]) => a.localeCompare(b))), row("codex", all.codex?.list ?? [])].filter(Boolean))
        .child(div().whitespace_normal().text_size(10.5).text_color(bad ? t.blocked : t.dim).child(bad ? this.sumFailed : "With a model, what you asked and the end of the answer are sent to it once, for a line about each. It counts toward your plan. By rule nothing is sent."))));
  }

  into(cx, id) {
    cx.spawn(async (cx) => { const at = await this.change(cx, (b) => { const c = t9.find(b, id)?.card; return c && (t9.link(c).id ? c : t9.setLink(c, {})); }), c = at && t9.find(this.board, at)?.card; if (c) this.start(cx, t9.link(c).id); });
  }

  // ---- lines drawn by hand: from the dot at a block's right to what comes next, from the one at its left to what comes before

  /** Where the pointer is on the flow while a line is drawn, and what it would do there. */
  aim(e) {
    const w = this.wire, n = this.placed?.nodes.find((x) => doors.keyOf(x) === w.id);
    if (!n) return null;
    const o = this.flowing.offset(), v = this.flowing.viewport_size(), from = [w.next ? n.x + n.w : n.x, n.y + n.h / 2];
    const x = w.x + (e.position.x - w.px) / zoom() + o.x - w.ox, y = w.y + (e.position.y - w.py) / zoom() + o.y - w.oy, on = t9.blockAt(this.placed, x, y);
    const out = x < o.x || y + this.above < o.y || x > o.x + v.width || y + this.above > o.y + v.height, far = Math.hypot(x - from[0], y - from[1]) > 24;
    return { from, x, y, on: on && on !== n ? on : null, fresh: !on && !out && far };
  }

  /** Can the line that is being drawn end here? Tried once for each place it comes to. */
  fits(n) {
    const w = this.wire, key = doors.keyOf(n);
    if (w.tried?.key !== key) {
      const ends = w.next ? [w.id, key] : [key, w.id], copy = t9.parse(t9.write(this.board)), [a, b] = ends.map((x) => t9.find(copy, x)?.card), late = a && b && t9.late(copy, a, b), was = b && t9.fates(copy).left(b), r = late ? null : doors.join(copy, ...ends);
      w.tried = { key, ok: typeof r !== "string", why: typeof r === "string" ? r : late ? "It was begun already: let go, and say what should happen" : b && !was && t9.fates(copy).left(b) ? "It is left out then: what it would come after wasn't chosen" : null };
    }
    return w.tried.ok;
  }
  /** The same for a new block on free ground: {ok, why}. */
  frees() {
    const w = this.wire;
    return w.free ??= (() => {
      const card = t9.find(this.board, w.id)?.card;
      if (card) return { ok: true, why: w.next ? (this.fates().left(card) ? "It won't start: what it comes after wasn't chosen" : null) : t9.begun(this.board, card) ? "That one was begun already: let go, and say what should happen" : null };
      const r = doors.grown(t9.parse(t9.write(this.board)), w.id, w.next); return { ok: typeof r !== "string", why: typeof r === "string" ? r : null };
    })();
  }

  /** The line was let go: on a block it joins the two, on free ground it makes a new one there. */
  drop(cx, e) {
    const w = this.wire, to = this.aim(e);
    this.wire = null; cx.notify();
    if (!to) return;
    if (to.fresh) return this.block(cx, w.id?.startsWith("gate ") ? { gate: w.id, next: w.next } : w.next ? { after: w.id } : { before: w.id });
    if (!to.on) return;
    const [a, b] = w.next ? [w.id, doors.keyOf(to.on)] : [doors.keyOf(to.on), w.id];
    const [first, next] = [a, b].map((x) => t9.find(this.board, x)?.card);
    if (first && next && t9.late(this.board, first, next)) return cx.spawn(async (cx) => {
      // Both need a name of their own first.
      let ids = null; await this.change(cx, (x) => { const two = [a, b].map((k) => t9.find(x, k)?.card); if (two.some((c) => !c)) return null; for (const c of two) if (!t9.link(c).id) t9.setLink(c, {}); ids = two.map((c) => t9.link(c).id); return null; });
      if (ids) this.ask(cx, ...ids);
    });
    cx.spawn((cx) => this.change(cx, (x) => {
      const r = doors.join(x, a, b);
      if (typeof r === "string") { notify({ title: "Not connected", body: r, level: "warning" }); return null; }
      return r;
    }));
  }

  dot(t, n, next) {
    const key = doors.keyOf(n), mine = this.wire?.id === key && this.wire.next === next;
    return div().id(`dot-${next ? "next" : "before"}-${key}`).absolute().left((next ? n.x + n.w : n.x) - 7).top(n.y + n.h / 2 - 10).w(14).h(20).flex().items_center().justify_center().cursor_crosshair().tooltip(next ? "Drag to the block that comes next, or to a free place for a new one" : "Drag to the block that comes before, or to a free place for a new one")
      .on_click((_e, cx) => cx.stop_propagation())
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); const o = this.flowing.offset(); this.cutting = null; this.wire = { id: key, next, x: next ? n.x + n.w : n.x, y: n.y + n.h / 2, px: e.position.x, py: e.position.y, ox: o.x, oy: o.y, to: null }; cx.notify(); })
      .child(div().size(mine ? 9 : 7).rounded(5).border_1().border_color(mine ? t.accent : t.muted).bg(mine ? t.accent : t.background).hover((s) => s.bg(t.accent).border_color(t.accent)));
  }

  /** The line under the pointer, and what it would do when let go. */
  drawing(t, all, draw) {
    const { to, next } = this.wire;
    if (!to) return;
    const free = to.fresh ? this.frees() : null, ok = to.on ? this.fits(to.on) : Boolean(free?.ok), why = to.on ? this.wire.tried.why : free?.why, ink = ok ? t.accent : to.on || to.fresh ? t.blocked : t.dim, end = to.on ? [next ? to.on.x : to.on.x + to.on.w, to.on.y + to.on.h / 2] : [to.x, to.y], [a, b] = next ? [to.from, end] : [end, to.from], bend = Math.max(24, Math.abs(b[0] - a[0]) / 2);
    draw(PathBuilder.stroke(1.75).move_to(...a).cubic_bezier_to(b[0], b[1], a[0] + bend, a[1], b[0] - bend, b[1]).build(), ink);
    if (to.on) all.child(div().absolute().left(to.on.x - 2).top(to.on.y - 2).w(to.on.w + 4).h(to.on.h + 4).rounded(10).border_2().border_color(ink));
    else if (to.fresh) all.child(h_flex().absolute().left(next ? to.x + 4 : to.x - 84).top(to.y - 11).h(22).w(80).justify_center().items_center().rounded(8).text_size(10.5).bg(t.raised).border_1().border_color(ink).text_color(ink).child("New block"));
    if (why) all.child(div().absolute().left(Math.max(4, (to.on ? to.on.x : to.x) - (next ? 0 : 84))).top((to.on ? to.on.y + to.on.h : to.y + 11) + 5).w(250).px(8).py(4).rounded(7).whitespace_normal().text_size(10.5).bg(t.raised).border_1().border_color(ink).text_color(ok ? t.foreground : t.blocked).child(why));
  }

  /** The names of what a line joins, or null: the start and the end aren't joined by hand. */
  ends(l) { const a = l.a.type === "ref" ? l.a.card.id : doors.keyOf(l.a), b = doors.keyOf(l.b); return a && b ? [a, b] : null; }

  /** A line can be clicked, and then taken away. */
  cuts(t, all, lines) {
    for (const l of lines) {
      const ends = l.back ? null : this.ends(l); if (!ends) continue;
      const id = ends.join(">"), on = this.cutting === id;
      l.points.slice(1).forEach(([x, y], i) => {
        const [u, v] = l.points[i], a = i ? 0 : 8, b = i === l.points.length - 2 ? 8 : 0; // the ends belong to the dots
        const box = v === y ? { x: Math.min(u, x) + (u < x ? a : b), y: y - 4, w: Math.abs(x - u) - a - b, h: 8 } : { x: x - 4, y: Math.min(v, y), w: 8, h: Math.abs(y - v) };
        if (box.w > 0 && box.h > 0) all.child(div().id(`line-${id}-${i}`).absolute().left(box.x).top(box.y).w(box.w).h(box.h).cursor_pointer().tooltip(l.first ? `${plainOf(l.next)}\ncomes after\n${plainOf(l.first)}` : "Click to take this line away").on_click((_e, cx) => { const why = on ? null : doors.fixed(this.board, ...ends); if (why) notify({ title: "This line stays", body: why, level: "info" }); this.cutting = on || why ? null : id; cx.notify(); }));
      });
      if (!on) continue;
      const [[u, v], [x, y]] = l.points.length > 2 ? [l.points[1], l.points[2]] : l.points;
      all.child(div().id("line-cut").absolute().left((u + x) / 2 - 9).top((v + y) / 2 - 9).size(18).flex().items_center().justify_center().rounded(9).cursor_pointer().bg(t.blocked).hover((s) => s.opacity(0.85)).tooltip("Take this line away")
        .on_click((_e, cx) => { this.cutting = null; cx.spawn((cx) => this.change(cx, (z) => { const r = doors.cut(z, ...ends); if (typeof r === "string") { notify({ title: "This line stays", body: r, level: "info" }); return null; } return r; })); cx.notify(); }).child(glyph("close", 9, t.background)));
    }
  }

  /** What stands in the flow: a to-do, a choice and its options, a card of another process, the start and the end. */
  node(t, n, how) {
    scale = n.thin ? 0.92 : n.type === "task" ? scaleOf(n.w) : n.door ? 0.85 + 0.15 * Math.min(1, n.w / t9.DIAMOND.w) : 1;
    try { return this.drawNode(t, n, how); } finally { scale = 1; }
  }
  drawNode(t, n, { hit, near }) {
    if (n.type === "task") return this.card(t, n.card, n.kind, { left: n.left, faded: !hit(n.card) || Boolean(this.only && (this.only !== n.kind || n.left)), near: near.includes(n.card), w: n.w, h: n.h, thin: n.thin });
    if (n.type === "start") return h_flex().size_full().items_center().justify_center().rounded(n.h / 2).border_1().border_color(t.muted).bg(t.background).text_size(10).text_color(t.muted).child("Start");
    if (n.type === "end") return h_flex().size_full().gap(4).items_center().justify_center().rounded(n.h / 2).text_size(10).border_1().border_color(n.done ? t.done : t.border).text_color(n.done ? t.done : t.dim).when(n.done, (e) => e.child(glyph("check", 9, t.done))).child(`End ${n.count}`);
    if (n.type === "ref") return h_flex().id(`ref-${n.card.id}-${n.x}-${n.y}`).size_full().px(8).gap(5).items_center().rounded(8).cursor_pointer().border_1().border_color(t.border).text_size(10.5).text_color(t.muted).hover((s) => s.bg(t.hover)).tooltip(`From another process: ${plainOf(n.card)}`).on_click((_e, cx) => this.show(cx, n.card)).child(this.sign(t, n.kind, 10)).child(div().min_w(0).truncate().child(plainOf(n.card)));
    const g = n.gate, one = g.kind !== "or", open = !g.picked.length && !n.left, lit = this.gate?.id === g.id;
    if (n.type === "gate" && !n.door) return h_flex().id(`gate-${g.id}`).size_full().items_center().justify_center().rounded(n.h / 2).cursor_pointer().opacity(n.left ? 0.5 : 1).bg(lit ? t.selected : t.background).border_1().border_color(lit ? t.accent : t.muted).text_color(t.muted).text_size(n.thin ? 8.5 : 9.5).font_semibold().hover((s) => s.bg(t.hover)).tooltip("What comes after it begins when all that leads to it is done").on_click((_e, cx) => this.enter(cx, g.id)).child("AND");
    if (n.type === "gate") {
      const on = g.rs === "on", asks = this.live.get(`gate:${g.id}`) === "needs", held = g.rs === "held" || asks, turn = open && this.asks(g.id), ink = n.left ? t.dim : held ? t.blocked : on ? t.working : t9.settled(g) ? t.done : t.accent, hot = lit || held || on || turn;
      const mute = t9.mute(g), word = held ? "You decide" : on ? "Deciding" : g.picked.length ? (g.kind === "best" ? `Try ${g.after.indexOf(g.won) + 1}` : g.kind === "while" && g.picked.includes(0) ? `Round ${(g.round ?? 0) + 1}` : "Decided") : mute ? "By what?" : turn ? (g.ai ? "Decide" : "You decide") : g.ai ? agentOf(this.decider(g, doors.gateAt(this.board, g.id).idea).agent).short : "Me";
      const top = { best: `BEST OF ${g.after.length}`, while: `WHILE${g.round ? ` ${g.round}/${g.max ?? t9.ROUNDS}` : ""}`, or: "OR", and: "CHECK", xor: "IF" }[g.kind], plays = turn && g.ai && !on && !mute && !asks;
      const shape = h_flex().id(`gate-${g.id}`).relative().size_full().items_center().justify_center().cursor_pointer().opacity(n.left ? 0.5 : 1).hover((s) => s.opacity(0.85)).tooltip(`${g.question}${g.why ? `\n${g.why}` : ""}\nClick: who decides it, by what, and its answers`).on_click((_e, cx) => this.enter(cx, g.id))
        .child(window.paint_path(diamond(n.w, n.h, n.thin, 0), t.raised).absolute().top(0).left(0).size_full()).child(window.paint_path(diamond(n.w, n.h, n.thin, 0), tint(ink, lit ? "38" : hot ? "24" : "12")).absolute().top(0).left(0).size_full()).child(window.paint_path(diamond(n.w, n.h, n.thin, lit ? 1.75 : 1.25), tint(ink, hot ? "ff" : "90")).absolute().top(0).left(0).size_full());
      const go = (e) => (plays ? e.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); cx.spawn((cx) => this.letDecide(cx, g.id)); }) : e), mark_ = () => (on && !asks ? spinner(ink, 9) : glyph(plays ? "play" : t9.settled(g) ? "check" : g.kind === "while" ? "reload" : g.ai ? "bot" : "think", 9, ink));
      if (n.thin) return shape.child(h_flex().size_full().px(13).gap(5).items_center().child(go(div().id(`go-${g.id}`).flex_none().child(mark_()))).child(div().flex_1().min_w(0).truncate().text_size(size(11)).child(g.question)));
      return shape.child(v_flex().size_full().items_center().justify_center().child(div().h(11).text_size(8).font_semibold().text_color(ink).child(top))
        .child(div().w(Math.round(n.w * 0.62)).h(30).flex().items_center().justify_center().child(div().w_full().text_center().whitespace_normal().text_size(size(11)).line_height(1.25).max_h(29).overflow_hidden().child(g.question)))
        .child(go(h_flex().id(`go-${g.id}`).h(15).px(5).gap(3).items_center().rounded(7).text_size(9).text_color(ink).when(plays, (e) => e.bg(tint(ink, "2e")).hover((s) => s.bg(tint(ink, "50"))).tooltip("Let the agent decide now")).child(mark_()).child(word))));
    }
    // An answer stands on the line that leaves the question.
    const on = g.picked.includes(n.n), off = g.picked.length > 0 && !on && one && !(g.kind === "while" && n.n === 1);
    return h_flex().id(`option-${g.id}-${n.n}`).size_full().px(5).gap(4).items_center().justify_center().rounded(n.h / 2).cursor_pointer().text_size(10.5).opacity(off ? 0.5 : 1).bg(on ? tint(t.done, "24") : "#00000000").text_color(on ? t.done : t.muted).when(on, (e) => e.font_medium()).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(`${t9.labelOf(this.board, g, n.n)}: ${on ? "click to give it back" : "click to take it"}`).on_click((_e, cx) => this.choose(cx, g, n.n))
      .when(on, (e) => e.child(glyph("check", 8, t.done))).child(div().min_w(0).truncate().child(t9.labelOf(this.board, g, n.n)));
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
    const { card, lane } = f, id = card.id, m = t9.meta(card.text), i = this.fields, subs = t9.subs(card), now = today(), kind = t9.kindOf(this.board.lanes[lane]), who = agentOf(this.picked(card).agent).name, busy = this.sent.get(id) === "starting";
    const known = t9.tagsOf(this.board).filter((x) => !m.tags.includes(x)).slice(0, 8), pulse = this.pulse(t, card, kind), wait = kind === "todo" ? t9.waits(this.board, card) : [], own = t9.stackOf(card), gone = ["gone", "quiet"].includes(this.live.get(t9.link(card).id)), more = t9.asked(card);
    const prior = kind === "todo" ? t9.before(this.board, card) : [], near = t9.related(this.board, card);
    const line = kind === "idea" ? this.timeline(t, card, (full ? this.width : SHEET) - 34) : null, way = kind === "idea" ? null : this.way(t, card);
    const fate = this.fates(), only = ["and", "best", "while"].includes(fate.of(card)?.g.kind) ? null : fate.of(card), left = fate.left(card), open_ = kind === "todo" && fate.open(card), choices = kind === "idea" ? t9.gates(card).filter((g) => ["xor", "or"].includes(g.kind)) : [], contest = kind === "idea" ? null : t9.contestOf(this.board, card), mine = Boolean(t9.link(card).me);
    const label = (s) => div().text_size(10).font_medium().text_color(t.dim).child(s), well = (e) => e.w_full().min_h(28).px(8).items_center().rounded(8).bg(t.background).border_1().border_color(t.border);
    const pick = (k, text, act, hot = false) => h_flex().id(k).h(22).px(8).items_center().flex_none().rounded(11).cursor_pointer().text_size(10).bg(hot ? t.selected : tint(t.foreground, "14")).text_color(hot ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click((_e, cx) => act(cx)).child(div().min_w(0).truncate().child(text));
    // What can be done with it stands first, so that no scrolling is needed for it; `stuck` says why it can't start.
    const chat = Boolean(t9.link(card).chat), parts = kind === "idea" ? t9.partsOf(this.board, card).length : 0, into = kind === "idea" && this.goes(card), go = kind === "todo" && !mine && !left;
    const stuck = !go ? null : chat ? "Its questions are still open: answer them, then it can start." : open_ ? `It can start once this is chosen: ${open_.question}` : wait.length ? `It can start after: ${wait.map(plainOf).join(", ")}` : null;
    const acts = [
      kind === "idea" && !pulse && button(t, "sheet-shape", busy ? "Opening…" : parts ? "Plan more to-dos" : into ? `Plan it into ${into.slice(0, 24)}` : "Make to-dos of it", (cx) => this.shape(cx, id), { primary: true, iconName: "think" }).tooltip(`${who} asks about it with choices, then shows the to-dos. They are made when you say yes`),
      kind === "idea" && !parts && button(t, "sheet-block", "By hand", (cx) => this.block(cx, { idea: id }), { iconName: "plus" }).tooltip("Make a block of it yourself"),
      go && !stuck && button(t, "sheet-run", busy ? "Starting…" : "Start", (cx) => this.launch(cx, id), { primary: true, iconName: "play" }).tooltip(`Start it with ${who}, in this Space`),
      go && button(t, "sheet-grill", chat ? "To its questions" : busy ? "Opening…" : "Grill me", (cx) => (chat ? this.goTo(cx, card) : this.shape(cx, id)), { iconName: "think", primary: chat }).tooltip(`${who} asks about it with choices, then writes what you settled on this block`),
      go && !stuck && !this.stacks.has(own) && button(t, "sheet-stack", "Stack", (cx) => this.begin(cx, id), { iconName: "stack" }).tooltip("Start a stack: set up, design, tidy, build, check"),
      kind === "doing" && gone && button(t, "sheet-again", busy ? "Starting…" : "Start again", (cx) => this.launch(cx, id), { primary: true, iconName: "reload" }),
      kind === "review" && button(t, "sheet-done", contest && !contest.picked.length ? "Take this one" : "Good: Done", (cx) => this.approve(cx, id), { primary: true, iconName: "check" }),
      kind === "review" && !t9.link(card).auto && t9.link(card).rs !== "on" && button(t, "sheet-review", t9.reviewOf(card) ? "Review it again" : "Have it reviewed", (cx) => this.again(cx, id), { iconName: "search" }),
      ["doing", "review", "done"].includes(kind) && this.hasFlow(card) && button(t, "sheet-flow", "Steps", (cx) => this.openFlow(cx, card), { iconName: "branch" }).tooltip("What its agent did, step by step"),
    ].filter(Boolean);
    return v_flex().id("todo-sheet").min_h(0).bg(t.surface).when(!full, (e) => e.w(SHEET).flex_none().border_l_1().border_color(t.border)).when(full, (e) => e.flex_1().min_w(0))
      .on_key_down((e, cx) => { if (e.keystroke === "escape") { this.close(); cx.stop_propagation(); cx.notify(); } })
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(7).items_center().child(this.sign(t, kind, 12)).child(div().flex_none().text_size(11).font_medium().text_color(t.muted).child(this.board.lanes[lane].title)).when(Boolean(pulse), (e) => e.child(pulse)).child(div().flex_1())
        .child(iconButton(t, "sheet-close", "close", "Close (Esc)", (cx) => { this.close(); cx.notify(); })))
      .child(v_flex().id("sheet-body").w_full().flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(9)
        .child(Input.new(i.title).w_full().text_size(13).font_medium().text_color(t.foreground))
        .when(acts.length > 0, (e) => e.child(h_flex().flex_wrap().gap(6).children(acts))).when(Boolean(stuck), (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(stuck)))
        .when(kind === "todo", (e) => e.child(label("Who does it")).child(h_flex().gap(4).child(pick("who-agent", "An agent", (cx) => this.edit(cx, id, (_b, c) => c && t9.setLink(c, { me: false })), !mine)).child(pick("who-me", "Me", (cx) => this.edit(cx, id, (_b, c) => c && t9.setLink(c, { me: true })), mine))))
        .when((kind === "todo" && !mine) || (kind === "doing" && gone), (e) => e.children(this.maker(t, card, pick)))
        .when(kind === "idea", (e) => e.child(label("Who plans it and does its to-dos")).children(this.maker(t, card, pick, true)))
        .when(kind !== "done" && !mine && !t9.link(card).auto, (e) => e.child(label(kind === "idea" ? "When a step of it is made" : "When it is made")).child(h_flex().gap(6).children(this.boxes(t, card))))
        .when(Boolean(t9.reviewOf(card)), (e) => e.child(label("What the review said")).child(div().whitespace_normal().text_size(11.5).text_color(t9.link(card).rs === "held" ? t.blocked : t.muted).child(t9.reviewOf(card))))
        .when(kind === "todo" && mine, (e) => e.child(well(div()).py(6).child(Textarea.new(i.result).w_full().text_size(11.5).text_color(t.foreground))).when(!wait.length && !open_ && !left, (x) => x.child(h_flex().child(button(t, "sheet-did", "I did it", (cx) => this.did(cx, id, i.result.value()), { primary: true, iconName: "check" })))))
        .when(kind === "done" && mine, (e) => e.child(h_flex().child(button(t, "sheet-undo", "Not done after all", (cx) => this.edit(cx, id, (b, c) => c && t9.move(b, c.id, t9.laneOf(b, "todo"))), { iconName: "reload" }))))
        .when(t9.link(card).old, (e) => { const own_ = t9.link(card).id, since = t9.before(this.board, card).map(plainOf).join(", "); return e.child(v_flex().w_full().p(8).gap(6).rounded(8).bg(tint(t.blocked, "18")).child(div().whitespace_normal().text_size(11.5).child(`What this was made from has changed since${since ? ` (it comes after: ${since})` : ""}. Until you say whether it still holds, nothing after it starts by itself.`)).child(h_flex().gap(4).child(pick("old-holds", "It still holds", (cx) => this.holds(cx, own_), true)).child(pick("old-redo", kind === "doing" ? "Stop its agent, and do it again" : "Do it again", (cx) => { this.close(); cx.spawn((cx) => this.redo(cx, own_, null, this.at(), true)); cx.notify(); })))); })
        .when(kind === "todo" && !left && t9.shaky(this.board, card, fate).length > 0, (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.blocked).child(`It doesn't start by itself: say first whether this still holds: ${t9.shaky(this.board, card, fate).map(plainOf).join(", ")}`)))
        .when(kind === "todo" && left, (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.blocked).child(t9.link(card).lost ? "Another try was taken. What this one made stays in its copy of the code." : "It is left out and won't start: what it hangs on wasn't chosen. Take that option, or draw its line to another block.")))
        .when(kind === "todo" && t9.link(card).skip != null, (e) => e.child(v_flex().w_full().p(8).gap(6).rounded(8).bg(tint(t.blocked, "18")).child(div().whitespace_normal().text_size(11.5).child(`An agent said this is no longer needed: ${t9.link(card).skip}`)).child(h_flex().gap(4).child(pick("skip-keep", "Keep it", (cx) => this.edit(cx, id, (_b, c) => c && t9.setLink(c, { skip: null })), true)).child(pick("skip-drop", "Delete it", (cx) => { this.close(); cx.spawn((cx) => this.change(cx, (b) => t9.remove(b, id))); cx.notify(); })))))
        .when(Boolean(t9.link(card).by), (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(`Came up in: ${this.namely(t9.link(card).by)}`)))
        .when(Boolean(t9.link(card).copy) && kind !== "done", (e) => e.child(div().whitespace_normal().text_size(10.5).text_color(t.dim).child(`In a copy of the code: ${t9.link(card).copy?.at}. It is brought over to your folder with "Good: Done".`)))
        .when(Boolean(contest), (e) => e.child(h_flex().child(pick("to-contest", `One of ${contest.after.length} tries: ${contest.question}`, (cx) => this.enter(cx, contest.id)))))
        .when(Boolean(only), (e) => e.child(label(only.g.kind === "xor" ? "Only if chosen, one of" : "Only if chosen, one or more of")).child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(only.g.question)).child(h_flex().flex_wrap().gap(4).children(only.g.options.map((_o, n) => pick(`take-${n}`, t9.labelOf(this.board, only.g, n), (cx) => this.choose(cx, only.g, n), only.g.picked.includes(n)).max_w(280).border_1().border_color(n === only.n ? t.accent : "#00000000")))))
        .when(choices.length > 0, (e) => e.child(label("Choices")).children(choices.map((g) => v_flex().w_full().p(8).gap(6).rounded(8).bg(t.background).border_1().border_color(t.border).child(div().whitespace_normal().text_size(11.5).child(g.question))
          .child(h_flex().flex_wrap().gap(4).children(g.options.map((_o, n) => pick(`g-${g.id}-${n}`, t9.labelOf(this.board, g, n), (cx) => this.choose(cx, g, n), g.picked.includes(n)).max_w(280))))
          .child(h_flex().gap(4).items_center().children([["xor", "One of them"], ["or", "One or more"]].map(([k, s]) => pick(`k-${g.id}-${k}`, s, (cx) => this.edit(cx, id, (b, me) => (t9.setKind(b, g.id, k), me)), g.kind === k))).child(div().flex_1()).child(iconButton(t, `ungate-${g.id}`, "trash", "Take the choice away: all its to-dos count then", (cx) => this.edit(cx, id, (b, me) => (t9.ungate(b, g.id), me)), { color: t.dim }).size(20))))))
        .when(Boolean(line), (e) => e.child(label("Progress")).child(line))
        .when(kind === "review" || (kind === "doing" && !gone), (e) => e.child(well(div()).py(6).child(Textarea.new(i.fix).w_full().text_size(11.5).text_color(t.foreground)))
          .child(h_flex().gap(6).child(button(t, "sheet-fix", busy ? "Sending…" : "Ask its agent", (cx) => { const fix = i.fix.value().trim(); if (fix) { this.launch(cx, id, fix); i.fix.set_value(""); } else i.fix.focus(); }, { iconName: "send" }))))
        .when(Boolean(t9.resultOf(card)) && !(mine && kind === "todo"), (e) => e.child(label(mine ? "What came of it" : "What its agent did")).child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(t9.resultOf(card))))
        .when(more.length > 0, (e) => e.child(label(`Asked ${more.length + 1} times`)).child(v_flex().w_full().gap(1).children([{ text: "The task" }, ...more].map((x, n, all) => {
          const now = n === all.length - 1 && kind === "doing";
          return h_flex().id(`turn-${n}`).w_full().gap(8).py(3).items_start().text_size(11.5).child(div().w(12).flex_none().text_color(t.dim).child(String(n + 1)))
            .child(div().flex_1().min_w(0).whitespace_normal().text_color(now ? t.foreground : t.muted).child(x.text ? (x.text.length > 240 ? `${x.text.slice(0, 240)}…` : x.text) : "Something, in its terminal"))
            .child(div().pt(2).flex_none().child(now ? (this.live.get(t9.link(card).id) === "working" ? spinner(t.working, 10) : div().size(6).rounded(3).bg(t.blocked)) : glyph("check", 10, t.done)))
            .when(n > 0 && Boolean(x.text), (y) => y.child(iconButton(t, `split-${n}`, "think", "Work of its own: write it down as an idea too", (cx) => this.split(cx, id, x.text), { color: t.dim }).size(18)));
        }))))
        .when(prior.length > 0, (e) => e.child(label("After")).child(h_flex().flex_wrap().gap(4).children(prior.map((c) => pick(`after-${c.id}`, plainOf(c), (cx) => this.show(cx, c)).max_w(240).tooltip("The lines in the flow say what comes after what: drag from a block's dot, or click a line")))))
        .when(near.length > 0, (e) => e.child(label("Related")).child(h_flex().flex_wrap().gap(4).children(near.map((c) => pick(`near-${c.id}`, plainOf(c), (cx) => this.show(cx, c)).max_w(240).tooltip("They touch each other: see the notes")))))
        .when(Boolean(way), (e) => e.child(label("History")).child(way))
        .child(label("Category"))
        .child(h_flex().flex_wrap().gap(4).items_center().children(this.chips(t, card, { ...m, due: null }, true)).child(h_flex().h(22).w(96).px(8).items_center().rounded(11).bg(t.background).border_1().border_color(t.border).child(Input.new(i.tag).w_full().text_size(10.5).text_color(t.foreground))))
        .when(known.length > 0, (e) => e.child(h_flex().flex_wrap().gap(4).children(known.map((x) => pick(`known-${x}`, `+ #${x}`, (cx) => this.tag(cx, id, x)).bg(tint(hue(t, x), "1f")).text_color(hue(t, x))))))
        .child(label("Due date"))
        .child(h_flex().flex_wrap().gap(5).items_center().child(h_flex().h(26).w(116).pl(4).pr(8).gap(4).items_center().rounded(8).bg(t.background).border_1().border_color(t.border)
          .child(iconButton(t, "cal", "calendar", "Pick a day", (cx) => { const d = t9.dateOf(m.due ?? now); this.cal = this.cal ? null : { y: d.getFullYear(), m: d.getMonth() }; this.fit(); cx.notify(); }).size(20)).child(Input.new(i.due).flex_1().min_w(0).text_size(11).text_color(t.foreground)))
          .children([[0, "Today"], [1, "Tomorrow"], [7, "1 week"]].map(([n, s]) => pick(`in-${n}`, s, (cx) => this.due(cx, id, t9.plus(now, n)), m.due === t9.plus(now, n)))).when(Boolean(m.due), (e) => e.child(pick("no-due", "No date", (cx) => this.due(cx, id, null)))))
        .when(Boolean(this.cal), (e) => e.child(this.calendar(t, id, m.due)))
        .child(label(subs.length ? `Subtasks ${subs.filter((s) => s.done).length}/${subs.length}` : "Subtasks"))
        .children(subs.map((s) => h_flex().id(`sub-${s.at}`).gap(8).items_center().text_size(11.5).text_color(s.done ? t.dim : t.foreground).child(this.tick(t, `st-${s.at}`, s.done, 15, (cx) => this.edit(cx, id, (_b, c) => c && t9.checkSub(c, s.at)))).child(div().flex_1().min_w(0).whitespace_normal().child(s.text)).child(iconButton(t, `sd-${s.at}`, "close", "Remove", (cx) => this.edit(cx, id, (_b, c) => c && t9.dropSub(c, s.at)), { color: t.dim }).size(20))))
        .child(well(h_flex()).h(28).gap(6).child(glyph("plus", 11, t.dim)).child(Input.new(i.sub).flex_1().min_w(0).text_size(11.5).text_color(t.foreground)))
        .child(label("Notes")).child(well(div()).py(6).child(Textarea.new(i.notes).w_full().text_size(11.5).text_color(t.foreground)))
        .when(this.stacks.has(t9.stackOf(card)), (e) => { const own = t9.stackOf(card), r = this.stacks.get(own).r; return e.child(label("Stack")).child(v_flex().w_full().px(8).py(6).gap(4).rounded(8).bg(t.background).border_1().border_color(t.border).text_size(11)
          .child(h_flex().gap(6).items_center().child(this.badge(t, own)).child(div().flex_1()).child(pick("stack-off", "Take off", (cx) => this.edit(cx, id, (_b, c) => c && t9.setStack(c, null))).tooltip("The branch and its files stay")))
          .children([`${r.machine ?? "This computer"} · ${r.agent}`, r.branch, r.work].filter(Boolean).map((s, n) => div().id(`stack-at-${n}`).truncate().text_size(10).text_color(t.dim).tooltip(s).child(s)))); })
        .child(h_flex().flex_wrap().gap(6).child(button(t, "todo-copy", this.sent.get(id) === "copied" ? "Copied" : "Copy", (cx) => this.copy(cx, id), { iconName: "copy" })).child(div().flex_1()).child(button(t, "todo-delete", "Delete", (cx) => { if (["doing", "review"].includes(kind) && this.agentAt(card)) this.deleting = id; else this.erase(cx, card); cx.notify(); }, { danger: true, iconName: "trash" })))
        .when(this.deleting === id, (e) => e.child(v_flex().w_full().p(8).gap(6).rounded(8).bg(tint(t.blocked, "18")).child(div().whitespace_normal().text_size(11.5).child(`Its agent is still there. ${t9.link(card).copy ? `What it changed stays in its copy: ${t9.link(card).copy.at}` : "The files it changed stay."}`)).child(h_flex().flex_wrap().gap(4).child(pick("delete-stop", "Stop its agent and delete", (cx) => this.erase(cx, card, true), true)).child(pick("delete-only", "Delete only the block", (cx) => this.erase(cx, card))).child(pick("delete-not", "Keep it", (cx) => { this.deleting = null; cx.notify(); }))))));
  }
  /** Deletes a block, and stops the agent at it when the person says so. */
  erase(cx, card, stop = false) {
    const l = t9.link(card);
    if (l.auto && l.sk) this.suppress(l.sk);
    this.close(); this.dismiss(card);
    cx.spawn(async (cx) => { const own = l.id; await this.change(cx, (b) => { const c = own ? t9.cardsOf(b).find((x) => t9.link(x).id === own) : t9.find(b, card.id)?.card; return c ? t9.remove(b, c.id) : null; }); if (stop && !this.cardOf(own) && this.agentAt(card)) this.shut(l.run); });
    cx.notify();
  }

  /** Full Execution Flow view inside the board, with a compact action & details side strip. */
  execFlowView(t, f) {
    const card = f.card, l = t9.link(card), kind = t9.kindOf(this.board.lanes[f.lane]);
    const st = this.flow, sideW = Math.min(300, Math.max(220, Math.round(this.width * 0.28)));
    const graphW = Math.max(360, this.width - sideW - 2);
    const rows = st.turns.map((x) => ef.layoutFlow([x], { width: graphW })), wide = Math.max(graphW, ...rows.map((g) => g.width)), nodes = rows.flatMap((g) => g.nodes);
    if (this.live.get(l.id) === "needs") for (const n of nodes) if (n.kind === "result" && n.status === "working") Object.assign(n, { title: "Needs you", status: "error", kind: "needs", subtitle: "It waits for your answer", full: "It waits for your answer: Open takes you there." });
    const sel = nodes.find((n) => n.id === st.selected) ?? nodes.findLast((n) => !n.branch) ?? null;
    const toneOf = (s) => (s === "error" ? t.blocked : s === "working" ? t.working : t.muted);
    const iconOf = (k) => ({ prompt: "think", read: "read", search: "search", edit: "edit", shell: "terminal", subagent: "branch", plan: "list", error: "close", result: "check", needs: "send" }[k] ?? "tool");

    const drawn = rows.map((g, n) => {
      const canvas = div().id(`ef-turn-${st.turns[n].index}`).relative().w(wide).h(g.height).flex_none();
      for (const line of g.lines) {
        const ink = toneOf(line.state);
        canvas.child(window.paint_path(curve(line.points, Boolean(line.branch)), tint(ink, line.branch ? "99" : "66")).absolute().top(0).left(0).size_full());
        if (!line.branch && line.points.length >= 2) canvas.child(window.paint_path(arrow(line.points), tint(ink, "99")).absolute().top(0).left(0).size_full());
      }
      for (const n of g.nodes) {
        const ink = toneOf(n.status), active_ = sel?.id === n.id;
        canvas.child(
          v_flex().id(`ef-${n.id}`).absolute().left(n.x).top(n.y).w(n.w).h(n.h).px(10).py(6).gap(3).justify_center().rounded(n.branch ? 8 : 9).cursor_pointer()
            .bg(active_ ? t.selected : t.raised).border_1().border_color(active_ ? t.accent : n.status === "error" || n.status === "working" ? tint(ink, "77") : t.border).hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { if (this.flow) { this.flow.selected = n.id; cx.notify(); } })
            .when(n.kind === "prompt", (e) => e.child(div().w_full().whitespace_normal().line_height(1.35).max_h(32).overflow_hidden().text_size(11).font_medium().text_color(t.foreground).child(n.title)))
            .when(n.kind !== "prompt", (e) => e.child(h_flex().gap(5).items_center().text_size(10.5).font_medium().text_color(n.status === "error" ? ink : t.foreground)
              .child(n.status === "working" ? spinner(ink, 9) : glyph(iconOf(n.kind), 10, ink))
              .child(div().flex_1().min_w(0).truncate().child(n.title)))
              .when(Boolean(n.subtitle), (x) => x.child(div().w_full().truncate().text_size(10).text_color(t.muted).child(plainly(n.subtitle)))))
        );
      }
      return canvas;
    });

    const header = h_flex().h(38).flex_none().px(12).gap(8).items_center().border_b_1().border_color(t.border).bg(t.surface)
      .child(iconButton(t, "ef-back", "back", "Back to the board (Esc)", (cx) => { this.close(); cx.notify(); }))
      .child(this.sign(t, kind, 12))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).font_semibold().child(plainOf(card)))
      .when(["screen", "summary"].includes(st.source), (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).tooltip("The log of its session isn't there, or it can't be told which one it is").id("ef-source").child(st.source === "screen" ? "Only what its screen shows" : "Only what the card knows")))
      .when((st.total ?? 0) > st.turns.length, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child(`Last ${st.turns.length} of ${st.total} turns`)));

    const body = st.loading
      ? h_flex().flex_1().items_center().justify_center().gap(8).text_color(t.muted).child(spinner(t.accent, 14)).child("Loading execution flow…")
      : st.turns.length === 0
        ? v_flex().flex_1().items_center().justify_center().gap(6).text_color(t.dim).child("No steps recorded yet.").when(Boolean(st.error), (e) => e.child(div().text_color(t.blocked).text_size(10.5).child(st.error)))
        : div().id("exec-flow-scroll").flex_1().min_w(0).min_h(0).overflow_scroll().track_scroll(this.flowScroll).py(8).children(drawn);

    const side = v_flex().w(sideW).flex_none().min_h(0).border_l_1().border_color(t.border).bg(t.surface)
      .child(v_flex().id("ef-side-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(10)
        .child(h_flex().gap(6).items_center()
          .when(Boolean(l.chat || this.agentAt(card) || this.paneAt(card)), (e) => e.child(button(t, "ef-jump", "Open", (cx) => this.goTo(cx, card), { primary: true, iconName: "external" })))
          .when(kind !== "done", (e) => e.child(button(t, "ef-done", "Done", (cx) => { this.flow = null; this.approve(cx, card.id); }, { iconName: "check" })))
          .child(div().flex_1()).child(iconButton(t, "ef-details", "edit", "The card itself: its title, notes and date", (cx) => { this.flow = null; this.show(cx, card); })))
        .when(Boolean(sel), (e) => e.child(v_flex().gap(6).pt(6).border_t_1().border_color(t.border)
          .child(div().text_size(10).font_medium().text_color(t.dim).child(sel.kind === "prompt" ? "Asked" : sel.title))
          .when(Boolean(sel.full || (sel.subtitle && !sel.items?.length)), (x) => x.child(div().whitespace_normal().text_size(11.5).text_color(t.foreground).child(plainly(sel.full || (sel.items?.length ? "" : sel.subtitle)))))
          .children((sel.items ?? []).slice(0, 20).map((it, idx) => v_flex().id(`ef-it-${idx}`).p(7).gap(3).rounded(7).bg(t.background).border_1().border_color(t.border)
            .child(div().whitespace_normal().text_size(10.5).font_medium().text_color(it.status === "failed" || it.status === "error" ? t.blocked : t.foreground).child(it.title))
            .when(Boolean(it.output), (y) => y.child(div().whitespace_normal().text_size(10).text_color(t.muted).child(String(it.output).slice(0, 320))))))
          .children((sel.diffs ?? []).slice(0, 10).map((d, idx) => div().id(`ef-diff-${idx}`).px(7).py(4).rounded(6).bg(t.background).text_size(10).text_color(t.muted).child(`${d.path} +${d.added ?? 0} -${d.removed ?? 0}`)))))
        .when(Boolean(t9.notes(card)), (e) => e.child(v_flex().gap(4).pt(6).border_t_1().border_color(t.border).child(div().text_size(10).font_medium().text_color(t.dim).child("Notes")).child(div().whitespace_normal().text_size(11).text_color(t.muted).child(t9.notes(card))))));

    return v_flex().flex_1().min_h(0).min_w(0)
      .on_key_down((e, cx) => { if (e.keystroke === "escape") { this.flow = null; this.sized = Date.now(); this.fit(); cx.stop_propagation(); cx.notify(); } })
      .child(header)
      .child(h_flex().flex_1().min_h(0).items_stretch().child(body).child(side));
  }

  trackButton(t) {
    const on = this.tracking();
    return iconButton(t, "todo-track", "agents", on ? "The agents and chats of this Space come onto the board by themselves. Click: they don't" : "Agents and chats come onto the board only when you put them there. Click: those of this Space do by themselves", (cx) => { this.setTracking(!on); cx.notify(); }, { on });
  }

  autoButton(t, short) {
    const on = this.going(), good = on ? [] : this.waiting().good, can = on ? [] : this.able(), names = (x) => x.map(plainOf).join(", ");
    const tip = on ? "It runs: what comes after a finished block starts by itself, up to one with Me. Click: nothing new starts" : [good.length && `Good, and done with this click: ${names(good)}`, can.length && `Starts now: ${names(can)}`, "Then it goes on by itself, and stops at a block with Me until you click again"].filter(Boolean).join("\n");
    return h_flex().id("todo-auto").h(24).px(8).gap(5).flex_none().items_center().rounded(7).cursor_pointer().text_size(11).font_medium().bg(on ? t.accent : tint(t.accent, good.length ? "3a" : "14")).text_color(on ? t.background : t.accent).hover((x) => x.opacity(0.8)).tooltip(tip)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.auto(cx)).child(this.resuming || on ? spinner(on ? t.background : t.accent, 10) : glyph("play", 10, t.accent)).when(!short, (e) => e.child(on ? "Auto start: on" : good.length ? "Auto start: go on" : "Auto start"));
  }

  bar(t, folded) {
    const lanes = this.board.lanes, count = (k) => lanes[t9.laneOf(this.board, k)]?.cards.length ?? 0, p = prefs(), wide = this.width >= 660, tiny = this.width < 430, hidden = !folded && this.covered(), space = active(), doneN = count("done");
    const line = ["todo", "doing", "review"].filter(count).map((k) => `${count(k)} ${{ todo: "to do", doing: "doing", review: "to review" }[k]}`).concat(doneN ? `${doneN} done` : []).join(" · ");
    // Folded, the bar tells what waits for the person and what is being done.
    const next = folded ? ["review", "doing"].flatMap((k) => lanes[t9.laneOf(this.board, k)].cards.map((c) => [c, k])).slice(0, this.width >= 900 ? 3 : 2) : [];
    return h_flex().id("todo-bar").h(BAR - 2).flex_none().pl(8).pr(6).gap(6).items_center()
      .on_mouse_down("left", (e, cx) => { if (e.click_count === 2) this.zoom(cx, !prefs().zoomed); })
      .child(h_flex().id("todo-fold").h(26).px(6).gap(7).min_w(0).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(folded ? "Show the board" : "Fold").on_click((_e, cx) => this.fold(cx, !folded))
        .child(glyph(folded ? "right" : "down", 9, t.dim)).child(glyph("kanban", 14, t.muted)).child(div().min_w(0).max_w(220).truncate().font_semibold().child(space?.name ?? "TODO")).when(Boolean(space?.machine), (e) => e.child(h_flex().gap(3).flex_none().items_center().text_size(10).text_color(t.dim).child(glyph("server", 10, t.dim)).child(space.machine))))
      .when(folded && this.width >= 520, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child(line)))
      .child(h_flex().flex_1().min_w(0).gap(6).overflow_hidden().children(next.map(([c, k]) => h_flex().id(`next-${c.id}`).h(24).min_w(0).max_w(300).px(8).gap(6).items_center().rounded(7).cursor_pointer().bg(tint(t.foreground, "0c")).hover((s) => s.bg(t.hover)).text_size(11)
        .on_click((_e, cx) => { this.fold(cx, false); if (this.open !== c.id) this.show(cx, c); }).child(this.sign(t, k, 10)).child(div().min_w(0).truncate().child(plainOf(c))).children(this.news(t, c, k).slice(0, 1)))))
      .when(!folded && (wide || Boolean(this.filter.value())), (e) => e.child(h_flex().h(24).w(wide ? 130 : 90).flex_none().px(8).gap(5).items_center().rounded(7).bg(t.background).border_1().border_color(this.filter.value() ? t.accent : t.border).child(glyph("search", 11, t.dim)).child(Input.new(this.filter).flex_1().min_w(0).text_size(11).text_color(t.foreground))))
      .when(!folded, (e) => e.child(iconButton(t, "todo-hide", "eye-off", p.hideDone ? "Show what is done" : "Hide what is done", (cx) => { save({ hideDone: !p.hideDone }); cx.notify(); }, { on: p.hideDone }))
        .child(iconButton(t, "todo-archive", "history", "What was put away: finished and old", (cx) => this.openArchive(cx), { on: this.menu === "archive" }))
        .when(lanes.some((l) => t9.kindOf(l) !== "idea" && l.cards.length), (x) => x.child(iconButton(t, "todo-wipe-all", "trash", "Delete all processes", (cx) => { this.menu = this.menu === "wipe:all" ? null : "wipe:all"; cx.notify(); }, { on: this.menu === "wipe:all" }))).child(this.trackButton(t)))
      .child(this.autoButton(t, tiny))
      .child(h_flex().id("todo-boss").h(24).px(8).gap(5).flex_none().items_center().rounded(7).cursor_pointer().text_size(11).bg(tint(t.accent, this.boss() ? "26" : "14")).text_color(t.accent).hover((x) => x.opacity(0.8)).tooltip("Ask about this board, or have it changed: a chat that knows every card and agent here")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => this.openBoss(cx)).child(this.hiring ? spinner(t.accent, 11) : glyph("bot", 13, t.accent)).when(this.width >= 760, (x) => x.child("Manager")))
      .when(folded || hidden, (e) => e.child(iconButton(t, "todo-new", "plus", "Write an idea", (cx) => this.start(cx)))) // else it is over the ideas
      .child(iconButton(t, "todo-zoom", p.zoomed ? "shrink" : "expand", p.zoomed ? "Back to its size" : "Fill the main area", (cx) => this.zoom(cx, !p.zoomed), { on: p.zoomed }));
  }

  // Asks by turning red: the second press within three seconds deletes.
  clear(cx, lane) {
    if (!this.sure) { const mine = this.sure = {}; cx.notify(); cx.timer.after(3000, (cx) => { if (this.sure === mine) { this.sure = null; cx.notify(); } }); return; }
    this.sure = null;
    cx.spawn((cx) => this.change(cx, (b) => { const gone = b.lanes[lane]?.cards ?? []; if (b.lanes[lane]) b.lanes[lane].cards = []; for (const c of gone) t9.keepGates(b, c); return null; }));
  }

  /** Do the open details stand over the whole board? */
  covered() { return Boolean(this.open || this.gate || this.late) && this.width < SHEET + 420; }

  render() {
    const t = theme(), p = prefs(), folded = p.folded, flowCard = this.flowAt(), found = !flowCard && this.open ? t9.find(this.board, this.open) : null, door = !flowCard && !found && this.gate ? doors.gateAt(this.board, this.gate.id) : null, full = Boolean(found || door || this.late) && this.width < SHEET + 420;
    const root = v_flex().id("tern-todo").relative().size_full().overflow_hidden().rounded(12).bg(t.background).border_1().border_color(t.border).text_size(11.5).text_color(t.foreground).on_size_change((s, cx) => this.resized(s, cx)).child(this.bar(t, folded));
    if (folded) return root;
    if (flowCard) return root.child(div().h(1).w_full().flex_none().bg(t.border)).child(this.execFlowView(t, flowCard));
    const lanes = full ? null : this.lanes(t);
    root.child(div().h(1).w_full().flex_none().bg(t.border)).when(Boolean(this.problem), (e) => e.child(div().px(12).py(4).text_size(10.5).text_color(t.blocked).child(this.problem)))
      .child(h_flex().flex_1().min_h(0).items_stretch().when(!full, (e) => e.child(lanes)).when(Boolean(found), (e) => e.child(this.sheet(t, found, full))).when(Boolean(door), (e) => e.child(this.gateSheet(t, door, full))).when(Boolean(this.late), (e) => e.child(this.lateSheet(t, full))));
    // The lower edge sets the height, like the edge between two panes. A double click: the usual height.
    if (!p.zoomed) root.child(div().id("todo-edge").absolute().left(0).right(0).bottom(0).h(6).cursor_row_resize().hover((s) => s.bg(tint(t.accent, "80"))).when(Boolean(this.edge), (e) => e.bg(tint(t.accent, "80")))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) return this.tall(cx, HEIGHT); this.edge = { y: e.position.y, from: this.height }; })
      .on_window_mouse_move((e, cx) => { const g = this.edge; if (!g) return; if (e.pressed_button !== "left") { this.edge = null; return cx.notify(); } this.tall(cx, g.from + (e.position.y - g.y) / zoom()); })
      .on_window_mouse_up("left", (_e, cx) => { if (this.edge) { this.edge = null; cx.notify(); } }));
    const list = this.menu?.startsWith("add:") ? (full ? null : this.addMenu(t)) : this.menu?.startsWith("wipe:") ? this.wipeList(t) : this.menu === "live" ? this.liveMenu(t) : this.menu ? this.pickList(t) : null;
    if (list) root.child(list);
    return root;
  }
}
