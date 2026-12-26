// The to-do board over the panes: Tern's board block (Todo, Doing, Done lanes over a Markdown file) in Herdr.
// The file is data/tern/TODO.md in Herdr's folder; agents and people may edit it too.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, ScrollHandle, Input, TextareaState, Textarea } from "gpui-base";
import { appHome, checking, focused, notify, readTextFile, run, setShared, settings, shared, theme, window as win, writeTextFile } from "herdr";
import { button, glyph, iconButton, mark, spinner, tint } from "./ui.js";
import { send, targetOf, targets } from "./send.js";
import * as stack from "./stack.js";
import { order, setup } from "./setup.js";
import * as t9 from "./todos.js";

const BLOCK = "tern-todo", PANES = "main", PREFS = "tern.board", BAR = 36, HEIGHT = 264, SHEET = 320;
const file = () => `${appHome()}/data/tern/TODO.md`;
const prefs = () => ({ folded: false, zoomed: false, height: HEIGHT, view: "board", hideDone: false, ...(shared(PREFS) ?? {}) });
const save = (v) => setShared(PREFS, { ...prefs(), ...v });
const today = () => t9.dayOf(new Date());
const zoom = () => settings()?.zoom ?? 1;
// The categories' colors, on a dark theme and on a light one. Red is last: it is also what a late date wears.
const HUES = [["#60a5fa", "#1d4ed8"], ["#fb923c", "#c2410c"], ["#4ade80", "#15803d"], ["#f472b6", "#be185d"], ["#a78bfa", "#6d28d9"], ["#22d3ee", "#0e7490"], ["#facc15", "#854d0e"], ["#f87171", "#b91c1c"]];
const bright = (c) => { const n = parseInt(/^#([0-9a-f]{6})/i.exec(c ?? "")?.[1] ?? "0", 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 128; };
const hue = (t, tag) => { const at = prefs().colors?.[tag.toLowerCase()]; return at == null ? t.muted : HUES[at % HUES.length][bright(t.background) ? 1 : 0]; };

export class TodoView {
  constructor(_p, cx) {
    this.width = 900;
    this.text = null; // the file as last read; null: not there yet
    this.board = t9.parse(t9.NEW);
    this.filter = InputState.new({ placeholder: "Filter" });
    this.filter.on("change", (_e, cx) => cx.notify());
    this.draft = null; // {lane, input}: a new card being written
    this.open = null; // the id of the card whose details show
    this.fields = null; // its inputs
    this.scrolls = Array.from({ length: 12 }, () => ScrollHandle.new()); // where each lane is scrolled to
    this.drag = null; // {id, x, y, moving, at: {lane, slot}}
    this.last_agent = null; // the agent used last: who gets a card while the keyboard is elsewhere
    this.stacks = new Map(); // stack id -> its record, as last read
    this.menu = null; // {card}: the list of agents shows, to send that card, or (null) to say who gets them from now on
    this.sent = new Map(); // card -> "copied" | "sending" | "sent", for its buttons
    if (checking()) return;
    if (prefs().zoomed) this.zoom(cx, false);
    cx.spawn((cx) => this.load(cx));
    cx.timer.every(300, (cx) => { const o = order(); if (o) this.begun(cx, o); const f = focused(), a = f && targets().find((x) => (f.pane ? x.pane === f.pane : x.id === f.terminal)); if (a) this.last_agent = a.id; if (this.over && prefs().zoomed) { const now = this.where(); if (now && now !== this.over) this.zoom(cx, false); } });
    cx.timer.every(1200, (cx) => { if (win()?.visible && !this.busy) cx.spawn(async (cx) => { await this.load(cx); await this.look(cx); }); this.fit(); if (this.day !== today()) { this.day = today(); cx.notify(); } });
  }

  // ---- the file

  async load(cx) {
    let text;
    try { text = await readTextFile(file()); this.problem = null; } catch (e) { if (this.problem !== e.message) { this.problem = e.message; cx.notify(); } return; }
    if (text == null && !this.loaded) {
      // The list from before the board becomes its first cards.
      const old = shared("tern.todos")?.items;
      if (Array.isArray(old) && old.length) { this.loaded = true; return this.change(cx, null, t9.fromList(old)); }
    }
    this.loaded = true;
    if (text !== this.text || !this.seen) { this.seen = true; this.take(text); cx.notify(); }
  }

  take(text) {
    this.text = text;
    this.board = t9.parse(text ?? t9.NEW);
    const had = prefs().colors ?? {}, colors = t9.colorsFor(had, t9.tagsOf(this.board), HUES.length);
    if (colors !== had) save({ colors });
    if (this.open && !t9.find(this.board, this.open)) this.close();
  }

  /** Changes the file as it is now, not as it was drawn: `edit(board)` returns the card it touched. */
  async change(cx, edit, whole = null) {
    // One after another, or two quick clicks would write over each other.
    const turn = (this.busy ?? Promise.resolve()).then(async () => {
      for (let again = 0; ; again++) {
        const before = await readTextFile(file());
        const board = t9.parse(before ?? t9.NEW), card = edit?.(board) ?? null, text = whole ?? t9.write(board);
        if (text === before) return this.idOf(text, board, card);
        try { await writeTextFile(file(), text, before); } catch (e) { if (again < 2) continue; throw e; }
        const id = this.idOf(text, board, card);
        this.take(text);
        return id;
      }
    });
    const mine = this.busy = turn.then(() => {}, () => {}).then(() => { if (this.busy === mine) this.busy = null; }); // null again, or the file is never looked at anymore
    try { return await turn; } catch (e) { notify({ title: "The to-do file wasn't saved", body: e.message, level: "error" }); return null; }
    finally { cx.notify(); }
  }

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

  // ---- writing cards

  start(cx, lane, top = false) {
    const input = InputState.new({ placeholder: "Task  #category  @fri" }), draft = { lane, input, top };
    const put = (cx, next) => {
      if (this.draft !== draft) return;
      const text = t9.typed(input.value(), today());
      this.draft = null;
      if (text) cx.spawn((cx) => this.change(cx, (b) => (b.lanes[lane] ? t9.add(b, lane, text, top) : null)).then(() => { if (this.draft) this.reveal(cx, lane, top); }));
      if (text && next) this.start(cx, lane, top);
      cx.notify();
    };
    input.on("submit", (_e, cx) => put(cx, true));
    input.on("blur", (_e, cx) => put(cx, false));
    this.draft = draft;
    if (prefs().folded) this.fold(cx, false);
    cx.notify();
    input.focus();
    this.reveal(cx, lane, top);
  }

  // Once the new card is drawn, its lane shows it.
  reveal(cx, lane, top) { cx.timer.after(60, () => { const n = this.board.lanes[lane]?.cards.length ?? 0; this.scrolls[lane]?.scroll_to_item(top ? 0 : n); }); }

  close() { this.open = null; this.fields = null; this.cal = null; this.sized = Date.now(); this.settled = false; this.fit(); }
  show(cx, card) {
    if (this.open === card.id) { this.close(); return cx.notify(); }
    this.open = card.id;
    this.cal = null;
    const f = this.fields = { title: InputState.new({ value: t9.meta(card.text).plain }), tag: InputState.new({ placeholder: "#category" }), due: InputState.new({ placeholder: "YYYY-MM-DD", value: t9.meta(card.text).due ?? "" }), sub: InputState.new({ placeholder: "Add a subtask" }), notes: TextareaState.new({ placeholder: "Notes", value: t9.notes(card) }) };
    f.notes.set_auto_grow(2, 6);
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
      setup({ card: c.id, title: t9.meta(c.text).plain, notes: t9.notes(c), subs: t9.subs(c).filter((s) => !s.done).length, agent: prefs().stackAgent ?? "claude", records: this.records(), ...stack.placeNow(this.records(), prefs().stackAt ?? null) });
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
          await stack.create(own, { title, card: t9.said(t9.setNotes({ ...card, body: [...card.body] }, o.notes)), machine: o.machine, folder: o.folder, agent: o.agent });
        }
        const now = await this.change(cx, (b) => {
          const f = t9.find(b, card.id), doing = b.lanes.findIndex((l) => /^(doing|in progress|진행 ?중?)$/i.test(l.title.trim()));
          if (!f) return null;
          t9.setNotes(f.card, o.notes);
          if (own) t9.setStack(f.card, own);
          return own && doing >= 0 && doing !== f.lane ? t9.move(b, card.id, doing, 0) : f.card;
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

  // ---- a card for an agent

  target(all = targets()) { return targetOf(all, prefs().target, this.last_agent); }

  flag(cx, id, what, ms = 0) {
    this.sent.set(id, what);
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

  /** Straight to the agent; asks who only when nothing tells. */
  give(cx, id, to = this.target()) {
    if (this.sent.get(id) === "sending") return;
    if (!to) { this.menu = { card: id }; return cx.notify(); }
    this.menu = null;
    this.flag(cx, id, "sending");
    cx.spawn(async (cx) => {
      let now = id;
      try {
        const c = await this.fresh(cx, id), text = c && t9.said(c);
        if (c && c.id !== id) { this.sent.delete(id); this.flag(cx, now = c.id, "sending"); }
        if (!text) return this.flag(cx, now, null, 1);
        const began = await send(to, text);
        this.flag(cx, now, "sent", 2000);
        // Pressing Enter for the person could answer a question that has just come up.
        if (!began) notify({ title: `${to.name} hasn't started`, body: "The card may still be in its input: look, and press Enter there.", level: "warning", action: { name: "pane.focus", args: { pane: to.pane } } });
      } catch (e) {
        this.flag(cx, now, null, 1);
        notify({ title: `Not sent to ${to.name}`, body: to.status === "blocked" ? "It waits for your answer first." : e.message, level: "error", action: { name: "pane.focus", args: { pane: to.pane } } });
      }
    });
  }

  face(t, x, size) {
    if (x.kind === "chat") return mark(t, x.agent, size);
    const p = x.program;
    return !p?.icon ? glyph("terminal", size, t.muted) : p.tint ? svg(p.icon).size(size).flex_none().text_color(t.foreground) : image(p.icon).size(size).flex_none();
  }

  /** Copy and Send, on a card. */
  hands(t, c, to) {
    const now = this.sent.get(c.id), small = (id, name, tip, act, color = t.dim) => iconButton(t, id, name, tip, act, { color }).size(20).rounded(5).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
    return h_flex().flex_none().gap(1)
      .child(small(`copy-${c.id}`, now === "copied" ? "check" : "copy", "Copy", (cx) => this.copy(cx, c.id), now === "copied" ? t.ansi2 : t.dim))
      .when(!t9.done(c) && !this.stacks.has(t9.stackOf(c)), (e) => e.child(small(`begin-${c.id}`, "stack", "Start a stack: set up, design, tidy, build, check", (cx) => this.begin(cx, c.id))))
      .child(now === "sending" ? div().size(20).flex().flex_none().items_center().justify_center().child(spinner(t.working, 11))
        : small(`send-${c.id}`, now === "sent" ? "check" : "send", to ? `Send to ${to.name} · ${to.title}` : "Send to an agent…", (cx) => this.give(cx, c.id), now === "sent" ? t.ansi2 : t.dim));
  }

  /** Under the bar: every agent, those of this tab first. */
  who(t) {
    const all = targets(), tab = focused()?.tab, card = this.menu.card, picked = prefs().target, list = [...all.filter((x) => x.tab === tab), ...all.filter((x) => x.tab !== tab)];
    const row = (id, act) => h_flex().id(id).h(28).flex_none().px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(11.5).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
    const pick = (target) => (cx) => { save({ target }); this.menu = null; cx.notify(); }, on = (yes) => (e) => e.when(yes, (e) => e.child(glyph("check", 11, t.accent)));
    return div().id("todo-who-back").absolute().left(0).right(0).top(BAR).bottom(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { this.menu = null; cx.notify(); })
      .child(div().absolute().right(8).top(2).w(Math.min(330, this.width - 16)).child(v_flex().id("todo-who-list").w_full().max_h(Math.max(90, (this.height ?? HEIGHT) - BAR - 12)).overflow_y_scrollbar().p(5).gap(1).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg()
        .child(div().px(8).py(4).flex_none().text_size(10).text_color(t.dim).child(card ? "Send this card to" : "Cards go to"))
        .when(!card, (e) => { const el = row("who-auto", pick(null)).child(glyph("agents", 13, t.muted)).child(div().flex_1().min_w(0).truncate().child("The agent in use")); return e.child(on(!picked)(el)); })
        .children(list.map((x) => { const el = row(`who-${x.id}`, card ? (cx) => { this.last_agent = x.id; this.give(cx, card, x); } : pick(x.id)).child(this.face(t, x, 13)).child(div().flex_none().child(x.name)).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(x.title === x.name ? "" : x.title)).child(div().flex_none().max_w(110).truncate().text_size(10).text_color(x.status === "blocked" ? t.blocked : t.dim).child(x.status === "blocked" ? "Needs you" : x.where)); return on(!card && picked === x.id)(el); }))
        .when(!list.length, (e) => e.child(div().px(8).py(6).text_color(t.dim).child("No agent is running")))));
  }

  // ---- dragging a card: it moves once the pointer left the spot, and lands at the line

  aim(cx, lane, slot) { const d = this.drag; if (!d?.moving || (d.at?.lane === lane && d.at.slot === slot)) return; d.at = { lane, slot }; cx.notify(); }
  drop(cx) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moving) return;
    this.dropped = Date.now(); // the click that ends a drag opens nothing
    if (d.at) this.edit(cx, d.id, (b) => t9.move(b, d.id, d.at.lane, d.at.slot));
    cx.notify();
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

  card(t, c, lane, slot, list) {
    const m = t9.meta(c.text), on = t9.done(c), open = this.open === c.id, d = this.drag, held = d?.moving && d.id === c.id, chips = this.chips(t, c, m);
    const el = h_flex().id(`card-${c.id}`).relative().w_full().flex_none().gap(8).items_start().rounded(list ? 7 : 6).cursor_pointer().text_size(12).text_color(on ? t.dim : t.foreground).opacity(held ? 0.35 : 1)
      .bg(open ? t.selected : list ? "#00000000" : t.raised).hover((s) => s.bg(t.hover))
      .when(!list, (e) => e.py(7).pl(8).pr(5).border_1().border_color(open ? t.accent : t.border)).when(list, (e) => e.py(5).px(8).items_center())
      .on_mouse_down("left", (e) => { this.drag = { id: c.id, x: e.position.x, y: e.position.y }; })
      .on_mouse_move((e, cx) => this.aim(cx, lane, slot + (e.local_position.y > e.bounds.height / 2 ? 1 : 0)))
      .on_click((_e, cx) => { if (Date.now() - (this.dropped ?? 0) > 300) this.show(cx, c); })
      .child(div().pt(1).child(this.tick(t, `tick-${c.id}`, on, 15, (cx) => this.edit(cx, c.id, (b) => t9.check(b, c.id, !on)))));
    const title = div().min_w(0).child(m.plain || "Untitled").when(list, (e) => e.truncate()).when(!list, (e) => e.whitespace_normal().line_height(1.4)).when(on && list, (e) => e.line_through());
    if (list) el.child(title).child(div().flex_1()).children(chips).child(this.hands(t, c, this.to));
    else el.child(v_flex().flex_1().min_w(0).gap(5).child(title).when(chips.length > 0, (e) => e.child(h_flex().flex_wrap().gap(4).children(chips)))).child(this.hands(t, c, this.to));
    // Where a held card would land.
    if (d?.moving && d.at?.lane === lane && (d.at.slot === slot || (d.at.slot === slot + 1 && slot === this.last?.[lane]))) el.child(div().absolute().left(0).right(0).h(2).rounded(1).bg(t.accent).when(d.at.slot === slot, (e) => e.top(-4)).when(d.at.slot !== slot, (e) => e.bottom(-4)));
    return el;
  }

  lane(t, l, i, isDone, list, solo) {
    const q = this.filter.value().trim().toLowerCase(), p = prefs(), all = l.cards.map((c, slot) => ({ c, slot })).filter(({ c }) => (!p.hideDone || !t9.done(c)) && (!q || c.text.toLowerCase().includes(q)));
    this.last[i] = all.at(-1)?.slot;
    const aimed = this.drag?.moving && this.drag.at?.lane === i;
    const head = h_flex().h(34).flex_none().pl(12).pr(6).gap(6).items_center().child(div().min_w(0).truncate().text_size(11.5).font_semibold().child(l.title || "Untitled"))
      .child(div().text_size(10).text_color(t.dim).child(String(all.length))).when(isDone, (e) => e.child(glyph("check", 12, t.ansi2))).child(div().flex_1()).child(iconButton(t, `add-${i}`, "plus", `Add to ${l.title}`, (cx) => this.start(cx, i, true), { color: t.dim }));
    const draft = this.draft?.lane === i ? h_flex().w_full().flex_none().gap(8).py(6).pl(8).pr(10).items_center().rounded(6).bg(t.raised).border_1().border_color(t.accent)
      .on_key_down((e, cx) => { if (e.keystroke !== "escape") return; this.draft = null; cx.stop_propagation(); cx.notify(); })
      .child(div().size(15).flex_none().rounded(8).border(1.5).border_color(tint(t.foreground, "33"))).child(Input.new(this.draft.input).flex_1().min_w(0).text_size(12).text_color(t.foreground)) : null;
    const cards = all.map(({ c, slot }) => this.card(t, c, i, slot, list));
    if (draft) this.draft.top ? cards.unshift(draft) : cards.push(draft);
    const add = h_flex().id(`new-${i}`).h(28).flex_none().px(8).gap(6).items_center().rounded(8).cursor_pointer().text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.start(cx, i)).child(glyph("plus", 12, t.dim)).child("Add card");
    const el = v_flex().id(`lane-${i}`).min_w(0).rounded(10).bg(list ? "#00000000" : tint(t.foreground, "0a")).border_1().border_color(aimed && !list ? tint(t.accent, "80") : "#00000000")
      .on_mouse_move((_e, cx) => { if (this.drag?.moving && this.drag.at?.lane !== i) this.aim(cx, i, all.length ? this.last[i] + 1 : 0); });
    if (list) return el.w_full().flex_none().child(head).child(v_flex().gap(1).children(cards)).when(!draft, (e) => e.child(add));
    return el.flex_1().min_h(0).when(!solo, (e) => e.child(head)).child(v_flex().id(`cards-${i}`).flex_1().min_h(0).overflow_y_scrollbar().when(Boolean(this.scrolls[i]), (e) => e.track_scroll(this.scrolls[i])).px(8).pt(solo ? 8 : 2).pb(6).gap(6).children(cards).when(!draft, (e) => e.child(add)));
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
    const { card, lane } = f, id = card.id, m = t9.meta(card.text), i = this.fields, on = t9.done(card), subs = t9.subs(card), now = today();
    const known = [...new Set(this.board.lanes.flatMap((l) => l.cards.flatMap((c) => t9.meta(c.text).tags)))].filter((x) => !m.tags.includes(x)).slice(0, 8);
    const label = (s) => div().text_size(10).font_medium().text_color(t.dim).child(s), well = (e) => e.w_full().min_h(28).px(8).items_center().rounded(8).bg(t.background).border_1().border_color(t.border);
    const pick = (k, text, act, hot = false) => h_flex().id(k).h(22).px(8).items_center().flex_none().rounded(11).cursor_pointer().text_size(10).bg(hot ? t.selected : tint(t.foreground, "14")).text_color(hot ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click((_e, cx) => act(cx)).child(text);
    return v_flex().id("todo-sheet").min_h(0).bg(t.surface).when(!full, (e) => e.w(SHEET).flex_none().border_l_1().border_color(t.border)).when(full, (e) => e.flex_1())
      .on_key_down((e, cx) => { if (e.keystroke === "escape") { this.close(); cx.stop_propagation(); cx.notify(); } })
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(4).items_center().children(this.board.lanes.slice(0, 5).map((l, n) => pick(`to-${n}`, l.title || "Untitled", (cx) => { if (n !== lane) this.edit(cx, id, (b) => t9.move(b, id, n)); }, n === lane).max_w(90)))
        .child(div().flex_1()).child(iconButton(t, "sheet-close", "close", "Close (Esc)", (cx) => { this.close(); cx.notify(); })))
      .child(v_flex().id("sheet-body").flex_1().min_h(0).overflow_y_scrollbar().px(12).pb(12).gap(9)
        .child(h_flex().gap(9).items_center().child(this.tick(t, "sheet-tick", on, 18, (cx) => this.edit(cx, id, (b) => t9.check(b, id, !on)))).child(Input.new(i.title).flex_1().min_w(0).text_size(13).font_medium().text_color(t.foreground)))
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
        .child(h_flex().flex_wrap().gap(6).child(button(t, "todo-copy", this.sent.get(id) === "copied" ? "Copied" : "Copy", (cx) => this.copy(cx, id), { iconName: "copy" }))
          .when(!this.stacks.has(t9.stackOf(card)), (e) => e.child(button(t, "todo-stack", "Stack", (cx) => this.begin(cx, id), { iconName: "stack" })))
          .child(button(t, "todo-send", { sending: "Sending…", sent: "Sent" }[this.sent.get(id)] ?? "Send", (cx) => this.give(cx, id), { primary: true, iconName: "send" })).child(div().flex_1()).child(button(t, "todo-delete", "Delete", (cx) => { this.close(); cx.spawn((cx) => this.change(cx, (b) => t9.remove(b, id))); cx.notify(); }, { danger: true, iconName: "trash" }))));
  }

  bar(t, folded, view) {
    const all = this.board.lanes.flatMap((l) => l.cards), n = all.filter((c) => t9.done(c)).length, p = prefs(), last = t9.doneLane(this.board), wide = this.width >= 620;
    // Folded, the bar tells what is being done and what is due next.
    const next = !folded ? [] : [...(this.board.lanes.find((l) => /^(doing|in progress)$/i.test(l.title))?.cards ?? []), ...all.filter((c) => t9.meta(c.text).due).sort((a, b) => t9.meta(a.text).due.localeCompare(t9.meta(b.text).due))].filter((c, i, a) => !t9.done(c) && a.indexOf(c) === i).slice(0, this.width >= 900 ? 3 : 2);
    return h_flex().id("todo-bar").h(BAR - 2).flex_none().pl(8).pr(6).gap(6).items_center()
      .on_mouse_down("left", (e, cx) => { if (e.click_count === 2) this.zoom(cx, !prefs().zoomed); })
      .child(h_flex().id("todo-fold").h(26).px(6).gap(7).flex_none().items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(folded ? "Show the board" : "Fold").on_click((_e, cx) => this.fold(cx, !folded))
        .child(glyph(folded ? "right" : "down", 9, t.dim)).child(glyph("kanban", 14, t.muted)).child(div().font_semibold().child("TODO")))
      .when(!wide || folded, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child(`${all.length - n} open`)))
      .child(h_flex().flex_1().min_w(0).gap(6).overflow_hidden().children(next.map((c) => { const m = t9.meta(c.text); return h_flex().id(`next-${c.id}`).h(24).min_w(0).max_w(300).px(8).gap(6).items_center().rounded(7).cursor_pointer().bg(tint(t.foreground, "0c")).hover((s) => s.bg(t.hover)).text_size(11)
        .on_click((_e, cx) => { this.fold(cx, false); if (this.open !== c.id) this.show(cx, c); }).child(div().min_w(0).truncate().child(m.plain)).children(this.chips(t, { ...c, body: [] }, m)); })))
      .when(!folded && wide, (e) => e.child(div().flex_none().text_size(10.5).text_color(t.dim).child(`${all.length - n} open · ${n} done${p.hideDone && n ? " hidden" : ""}`))
        .child(h_flex().h(24).w(140).flex_none().px(8).gap(5).items_center().rounded(7).bg(t.background).border_1().border_color(this.filter.value() ? t.accent : t.border).child(glyph("search", 11, t.dim)).child(Input.new(this.filter).flex_1().min_w(0).text_size(11).text_color(t.foreground))))
      .when(!folded, (e) => e.child(iconButton(t, "todo-hide", "eye-off", p.hideDone ? "Show done" : "Hide done", (cx) => { save({ hideDone: !p.hideDone }); cx.notify(); }, { on: p.hideDone }))
        .child(h_flex().p(2).gap(1).flex_none().rounded(8).bg(t.background).children([["board", "Board"], ["list", "List"]].map(([v, s]) => div().id(`view-${v}`).h(20).px(8).flex().items_center().rounded(6).cursor_pointer().text_size(10.5).bg(view === v ? t.selected : "#00000000").text_color(view === v ? t.foreground : t.dim).on_click((_e, cx) => { save({ view: v }); cx.notify(); }).child(s))))
        .when(n > 0 && last >= 0, (x) => x.child(iconButton(t, "todo-clear", "trash", `Delete the ${this.board.lanes[last].cards.length} cards in ${this.board.lanes[last].title}`, (cx) => this.clear(cx, last), { color: this.sure ? t.blocked : null, on: Boolean(this.sure) }))))
      .when(!folded, (e) => e.child(h_flex().id("todo-to").h(24).px(7).gap(5).flex_none().max_w(150).items_center().rounded(7).cursor_pointer().text_size(10.5).text_color(t.muted).bg(this.menu ? t.selected : "#00000000").hover((s) => s.bg(t.hover))
        .tooltip(this.to ? `Cards go to ${this.to.name} · ${this.to.title}${p.target === this.to.id ? "" : " (the agent in use)"}` : "Choose who gets the cards you send").on_click((_e, cx) => { this.menu = this.menu ? null : { card: null }; cx.notify(); })
        .child(glyph("send", 11, t.dim)).when(Boolean(this.to), (x) => x.child(this.face(t, this.to, 12))).when(wide, (x) => x.child(div().min_w(0).truncate().child(this.to?.title ?? "Agent"))).child(glyph("down", 8, t.dim))))
      .child(iconButton(t, "todo-new", "plus", "New card", (cx) => this.start(cx, 0, true)))
      .child(iconButton(t, "todo-zoom", p.zoomed ? "shrink" : "expand", p.zoomed ? "Back to its size" : "Fill the main area", (cx) => this.zoom(cx, !p.zoomed), { on: p.zoomed }));
  }

  // Asks by turning red: the second press within three seconds deletes.
  clear(cx, lane) {
    if (!this.sure) { const mine = this.sure = {}; cx.notify(); cx.timer.after(3000, (cx) => { if (this.sure === mine) { this.sure = null; cx.notify(); } }); return; }
    this.sure = null;
    cx.spawn((cx) => this.change(cx, (b) => { if (b.lanes[lane]) b.lanes[lane].cards = []; return null; }));
  }

  render() {
    const t = theme(), p = prefs(), folded = p.folded, list = p.view === "list", found = this.open ? t9.find(this.board, this.open) : null, full = Boolean(found) && this.width < SHEET + 420, narrow = this.width < 480 && !list, last = t9.doneLane(this.board), d = this.drag;
    this.last = [];
    this.to = this.target();
    const root = v_flex().id("tern-todo").relative().size_full().overflow_hidden().rounded(12).bg(t.background).border_1().border_color(t.border).text_size(11.5).text_color(t.foreground)
      .on_size_change((s, cx) => this.resized(s, cx))
      .on_mouse_move((e, cx) => {
        const h = this.drag;
        if (!h) return;
        if (e.pressed_button !== "left") { this.drag = null; return cx.notify(); }
        if (!h.moving && Math.hypot(e.position.x - h.x, e.position.y - h.y) < 5 * zoom()) return;
        h.moving = true; h.left = e.local_position.x / zoom(); h.top = e.local_position.y / zoom();
        cx.notify();
      })
      .on_mouse_up("left", (_e, cx) => this.drop(cx))
      .child(this.bar(t, folded, list ? "list" : "board"));
    if (folded) return root;
    const only = Math.min(this.tab ?? 0, this.board.lanes.length - 1);
    const lanes = !this.board.lanes.length ? v_flex().flex_1().items_center().justify_center().gap(10).text_color(t.dim).child("No lanes yet").child(button(t, "todo-lanes", "Todo, Doing, Done", (cx) => cx.spawn((cx) => this.change(cx, null, `${(this.text ?? "").trimEnd()}\n\n${t9.NEW.slice(8)}`.trimStart()))))
      : list ? v_flex().id("todo-list").flex_1().min_w(0).min_h(0).overflow_y_scrollbar().px(10).pb(10).children(this.board.lanes.map((l, i) => this.lane(t, l, i, i === last, true)))
        : narrow ? v_flex().flex_1().min_w(0).min_h(0).p(8).gap(6).child(h_flex().gap(4).children(this.board.lanes.map((l, i) => div().id(`tab-${i}`).h(24).px(10).flex().items_center().rounded(8).cursor_pointer().text_size(11).bg(i === only ? t.selected : "#00000000").text_color(i === only ? t.foreground : t.dim).on_click((_e, cx) => { this.tab = i; cx.notify(); }).child(`${l.title} ${l.cards.length}`)))).child(this.lane(t, this.board.lanes[only], only, only === last, false, true))
          : h_flex().id("todo-lanes").flex_1().min_w(0).min_h(0).items_stretch().p(8).gap(8).children(this.board.lanes.map((l, i) => this.lane(t, l, i, i === last, false)));
    root.child(div().h(1).w_full().flex_none().bg(t.border)).when(Boolean(this.problem), (e) => e.child(div().px(12).py(4).text_size(10.5).text_color(t.blocked).child(this.problem)))
      .child(h_flex().flex_1().min_h(0).items_stretch().when(!full, (e) => e.child(lanes)).when(Boolean(found), (e) => e.child(this.sheet(t, found, full))));
    // The lower edge sets the height, like the edge between two panes. A double click: the usual height.
    if (!p.zoomed) root.child(div().id("todo-edge").absolute().left(0).right(0).bottom(0).h(6).cursor_row_resize().hover((s) => s.bg(tint(t.accent, "80"))).when(Boolean(this.edge), (e) => e.bg(tint(t.accent, "80")))
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); if (e.click_count === 2) return this.tall(cx, HEIGHT); this.edge = { y: e.position.y, from: this.height }; })
      .on_window_mouse_move((e, cx) => { const g = this.edge; if (!g) return; if (e.pressed_button !== "left") { this.edge = null; return cx.notify(); } this.tall(cx, g.from + (e.position.y - g.y) / zoom()); })
      .on_window_mouse_up("left", (_e, cx) => { if (this.edge) { this.edge = null; cx.notify(); } }));
    if (this.menu) root.child(this.who(t));
    if (d?.moving) { const c = t9.find(this.board, d.id)?.card; if (c) root.child(div().absolute().left(d.left + 10).top(d.top + 6).max_w(240).px(10).py(6).rounded(6).bg(t.popover).border_1().border_color(t.accent).truncate().child(t9.meta(c.text).plain)); }
    return root;
  }
}
