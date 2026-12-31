// The Todo shelf at the top right: the person's own to-dos (shelf.js), over whichever panel is open. Its bar is always there; a click
// on it folds and unfolds the rest, as with the board over the panes, and so does the grip at its lower edge. It belongs to no Space; that board is what agents do.
import { PathBuilder, div } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, ScrollHandle } from "gpui-base";
import { appHome, checking, layout, notify, readTextFile, run, settings, setShared, shared, window as win, writeTextFile } from "herdr";
import { Moves } from "./motion.js";
import * as sh from "./shelf.js";
import { onLayout } from "./shell.js";
import * as sl from "./slide.js";
import { HUES, bright, prefs, save, textWide, theBoard } from "./todo.js";
import * as t9 from "./todos.js";
import { glyph, iconButton, sideTheme, tint } from "./ui.js";

const BLOCK = "tern-shelf", KEY = "tern.shelf", HEIGHT = 320, LEAST = 150, ROLL = 90, GRIP = 14, AROUND = 74; // AROUND: the rows over and under the column; dragged under ROLL, it folds
const STAY = 650, UNDO = 6000, LINE = 18, SHOWN = 30;
const { BAR } = sl;
const zoom = () => settings()?.zoom ?? 1;
/** "Thu, Dec 31": Herdr's JavaScript has no names of days. */
const dayName = (d) => `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]}, ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getDate()}`;
const HINT = "Add a to-do   @fri  #tag";
const today = () => t9.dayOf(new Date());
const node = (id, at = layout()) => (!at || typeof at !== "object" ? null : at.id === id ? at : (at.children ?? []).reduce((found, c) => found ?? node(id, c), null));

/** Part of a ring, clockwise from the top. */
const rings = new Map();
function arc(share, size, width) {
  const id = `${share.toFixed(3)}|${size}`; if (rings.has(id)) return rings.get(id);
  const p = PathBuilder.stroke(width), r = (size - width) / 2, n = Math.max(2, Math.ceil(share * 48));
  for (let i = 0; i <= n; i++) { const a = share * 2 * Math.PI * (i / n) - Math.PI / 2, x = size / 2 + r * Math.cos(a), y = size / 2 + r * Math.sin(a); if (i) p.line_to(x, y); else p.move_to(x, y); }
  if (rings.size > 100) rings.clear();
  rings.set(id, p.build());
  return rings.get(id);
}

let shelf = null; // the one in the layout
/** Folds it, or unfolds it: from a key or the palette, where there is no `cx`. */
export function flipShelf() { if (shelf) { shelf.asks = true; shelf.stir?.(); } else setShared(KEY, { ...(shared(KEY) ?? {}), folded: !shared(KEY)?.folded }); } // not made yet while its column is hidden

export class ShelfView {
  constructor(_p, cx) {
    this.text = null; this.items = []; this.width = 368; this.stays = new Set(); this.shut = true;
    this.over = this.editing = this.gone = this.edge = null;
    this.scroll = ScrollHandle.new();
    this.moves = new Moves("shelf");
    this.field = InputState.new({ placeholder: HINT });
    this.field.on("submit", (_e, cx) => {
      const said = t9.typed(this.field.value(), today()); if (!said) return;
      this.field.set_value(""); this.change(cx, (text) => sh.add(text, said));
      cx.timer.after(60, () => this.scroll.scroll_to_item(0));
    });
    if (checking()) return;
    shelf = this;
    // It is there: drawn as it stays, and what was asked on the way is done. With this face's own `cx`: another's would draw another face.
    cx.spawn(async (cx) => { for (;;) { await new Promise((go) => { this.stirs = go; }); this.fit(); cx.notify(); if (this.again) { this.again = false; this.fold(cx, !this.folded()); } } });
    cx.spawn(async (cx) => { for (;;) { if (!this.asks) await new Promise((go) => { this.stir = go; }); this.asks = false; this.fold(cx, !this.folded()); } });
    cx.spawn((cx) => this.load(cx));
    cx.timer.every(4000, (cx) => { if (win()?.visible && !this.busy) cx.spawn((cx) => this.load(cx)); });
  }

  close() { if (shelf === this) shelf = null; }

  onScreen() { return onLayout("shelf"); }
  /** Whether no panel is under it: then it has the whole height. */
  alone() { return Boolean(node("panel-body")?.hidden); }
  reads() { return JSON.stringify([this.alone(), today(), prefs().colors, node(BLOCK)?.size, shared(KEY)?.folded, shared(KEY)?.height]); }

  async load(cx) {
    try { const text = await readTextFile(sh.fileOf(appHome())); if (!this.busy && (text !== this.text || this.day !== today() || this.problem || !this.read)) { this.problem = null; this.take(text); cx.notify(); } }
    catch (e) { if (this.problem !== e.message) { this.problem = e.message; cx.notify(); } }
  }
  take(text) {
    this.read = true; this.text = text; this.items = sh.list(text);
    const had = prefs().colors ?? {}, colors = t9.colorsFor(had, this.items.flatMap((x) => x.tags), HUES.length);
    if (colors !== had) save({ colors });
    const said = { ...(shared(KEY) ?? {}), ...sh.told(this.items, this.day = today()) };
    if (JSON.stringify(said) !== JSON.stringify(shared(KEY))) setShared(KEY, said);
  }
  /** Changes the file as it is now, one change after another. */
  change(cx, how) {
    const turn = this.busy = (this.busy ?? Promise.resolve()).then(async () => {
      for (let again = 0; ; again++) {
        const was = await readTextFile(sh.fileOf(appHome())), text = how(was);
        if (text === was) return true;
        try { await writeTextFile(sh.fileOf(appHome()), text, was); } catch (e) { if (again < 2) continue; throw e; }
        this.take(text);
        return true;
      }
    }).catch((e) => { notify({ title: "The to-do wasn't saved", body: e.message, level: "error" }); return false; });
    cx.spawn(async (cx) => { await turn; if (this.busy === turn) this.busy = null; cx.notify(); });
    return turn;
  }

  tick(cx, x) {
    const on = !x.done;
    if (on) { this.stays.add(x.key); cx.timer.after(STAY, (cx) => { this.stays.delete(x.key); cx.notify(); }); } else this.stays.delete(x.key);
    this.change(cx, (text) => sh.check(text, x.key, on, today()));
  }
  drop(cx, x) {
    const gone = this.gone = { x };
    this.change(cx, (text) => sh.remove(text, x.key));
    cx.timer.after(UNDO, (cx) => { if (this.gone === gone) { this.gone = null; cx.notify(); } });
  }
  undo(cx) { const { x } = this.gone; this.gone = null; this.change(cx, (text) => { const all = sh.add(text, x.text); return x.done ? sh.check(all, sh.list(all)[0].key, true, x.day ?? today()) : all; }); }
  /** To the ideas of the Space that is shown: for an agent. It leaves this list only when it stands there. */
  give(cx, x) {
    const b = theBoard(); if (!b) return notify({ title: "The board isn't open", body: "Turn on the to-do board in the layout's options.", level: "warning" });
    const at = b.at(), put = new Promise((done) => b.later((cx) => cx.spawn(async (cx) => done(await b.change(cx, (board) => t9.add(board, t9.laneOf(board, "idea"), x.text), at)))));
    cx.spawn(async (cx) => { if (await put) this.change(cx, (text) => sh.remove(text, x.key)); });
  }
  rewrite(cx, x) {
    const input = InputState.new({ value: sh.asTyped(x) }), mine = this.editing = { key: x.key, input };
    const put = (_e, cx) => { if (this.editing !== mine) return; this.editing = null; const said = t9.typed(input.value(), today()); if (said && said !== x.text) this.change(cx, (text) => sh.reword(text, x.key, said)); cx.notify(); };
    input.on("submit", put); input.on("blur", put);
    input.focus(); cx.notify();
  }

  // ---- up and down

  folded() { return Boolean(shared(KEY)?.folded); }
  /** Slides there (slide.js). Asked again on its way, it goes back once it is there. */
  fold(cx, folded) {
    if (sl.sliding()) { this.again = !this.again; return; }
    if (folded) this.editing = this.over = null;
    const alone = this.alone(), high = alone ? Math.round(globalThis.window.viewport_size().height / zoom()) - AROUND : this.high();
    const last = folded === alone, mine = sl.begin(folded, high, alone, () => this.card(sideTheme(), cx, null, true), (cx) => this.there(cx, mine, last)); // `last`: the layout changes when it is there, else at once
    this.asked = null;
    setShared(KEY, { ...(shared(KEY) ?? {}), folded });
    if (!last) this.size(folded);
    cx.notify();
    cx.timer.after(1500, (cx) => this.there(cx, mine, last)); // nobody drew it
  }
  there(cx, mine, last) {
    if (sl.sliding() !== mine || mine.over) return;
    mine.over = true;
    if (last) this.size(this.folded());
    cx.timer.after(60, (cx) => { sl.end(); this.stirs?.(); cx.notify(); });
  }
  high() { return shared(KEY)?.height ?? HEIGHT; }
  tall(cx, px) { this.asked = null; setShared(KEY, { ...(shared(KEY) ?? {}), height: Math.round(Math.max(LEAST, px)) }); cx.notify(); }
  /** What the layout has to give it: its height and the room under it, or all when no panel is there. */
  wanted(folded) { return this.alone() && !folded ? { weight: 1 } : { px: (folded ? BAR : this.high()) + sl.gap() }; }
  size(folded) { run("layout.resize", { id: BLOCK, ...this.wanted(folded) }); }
  fit() {
    if (checking() || sl.sliding() || !this.onScreen()) return;
    const want = this.wanted(this.folded()), size = node(BLOCK)?.size, key = JSON.stringify(want);
    if (want.weight ? size?.weight === 1 : size?.px === want.px) { this.asked = null; return; }
    if (this.asked === key) return;
    this.asked = key;
    this.size(this.folded());
  }

  // ---- drawn

  ring(t) {
    const { done, all } = sh.progress(this.items, today()), size = 20, share = all ? done / all : 0, full = all > 0 && done === all;
    return div().id("shelf-ring").relative().size(size).flex_none().tooltip(all ? `${done} of ${all} done today` : "Nothing for today")
      .child(div().absolute().inset_0().rounded(size / 2).border(2.5).border_color(tint(t.foreground, "1c")))
      .when(full, (e) => e.child(div().absolute().inset_0().rounded(size / 2).bg(t.done).flex().items_center().justify_center().child(glyph("check", 13, t.background))))
      .when(share > 0 && !full, (e) => e.child(globalThis.window.paint_path(arc(share, size, 2.5), t.done).absolute().inset_0().size_full()));
  }

  /** The bar, which is always there. Folded it says what comes first. */
  head(t, folded) {
    const { done } = sh.progress(this.items, today()), left = this.items.filter((x) => !x.done), first = folded ? sh.groups(left, today())[0] : null, late = left.some((x) => x.due && x.due < today());
    return h_flex().id("shelf-bar").h(BAR).flex_none().pl(8).pr(8).gap(6).items_center().cursor_pointer().tooltip(folded ? "Show your to-dos" : "Fold").on_click((_e, cx) => this.fold(cx, !folded))
      .child(h_flex().h(26).px(6).gap(8).flex_none().items_center().rounded(7).hover((s) => s.bg(t.hover)).child(glyph(folded ? "right" : "down", 9, t.dim)).child(this.ring(t)).child(div().text_size(12.5).font_semibold().child("Todo")))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(first?.id === "late" ? t.blocked : first ? t.muted : t.dim).child(first ? first.items[0].plain : dayName(new Date())))
      .child(div().flex_none().text_size(11).text_color(late ? t.blocked : t.muted).child(left.length ? `${left.length} left` : done ? "All done" : ""))
      .when(folded, (e) => e.child(iconButton(t, "shelf-new", "plus", "Write a to-do", (cx) => { this.fold(cx, false); cx.timer.after(80, () => this.field.focus()); }).size(24)));
  }

  entry(t, ghost = false) {
    return h_flex().h(34).mx(10).mb(6).px(10).gap(9).flex_none().items_center().rounded(10).bg(tint(t.foreground, "0a")).border_1().border_color(tint(t.foreground, "14")).hover((s) => s.border_color(tint(t.accent, "80")))
      .child(glyph("plus", 13, t.accent)).child(ghost ? div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.dim).child(this.field.value() || HINT) : Input.new(this.field).flex_1().min_w(0).text_size(12.5).text_color(t.foreground));
  }

  /** How high a row is: known before it is drawn, so that it can move. */
  measure(x, group) {
    const under = x.tags.length > 0 || Boolean(x.due && group !== "today" && group !== "done");
    const lines = this.editing?.key === x.key ? 1 : Math.min(3, Math.max(1, Math.ceil((textWide(x.plain || x.text, 12.5) * 1.06) / Math.max(80, this.width - 70))));
    return { lines, under, h: lines * LINE + (under ? 19 : 0) + 12 };
  }

  row(t, x, group, { lines, under, h }) {
    const over = this.over === x.key, editing = this.editing?.key === x.key ? this.editing : null, day = today(), due = x.due ? t9.dueLabel(x.due, day) : null, next = sh.nextDue(x.due, day);
    const small = (id, name, tip, act) => iconButton(t, `${id}-${x.key}`, name, tip, act).size(22);
    const box = div().id(`tick-${x.key}`).size(17).mt(0.5).flex_none().flex().items_center().justify_center().rounded(9).cursor_pointer().tooltip(x.done ? "Not done yet" : "Done")
      .bg(x.done ? t.done : "#00000000").border(1.5).border_color(x.done ? t.done : group === "late" ? t.blocked : group === "today" ? t.accent : t.dim).hover((s) => s.bg(x.done ? t.done : tint(t.done, "40")).border_color(t.done))
      .on_click((_e, cx) => { cx.stop_propagation(); this.tick(cx, x); }).when(x.done, (e) => e.child(glyph("check", 12, t.background)));
    const words = editing ? Input.new(editing.input).h(LINE).w_full().text_size(12.5).text_color(t.foreground)
      : div().id(`words-${x.key}`).w_full().h(lines * LINE).overflow_hidden().whitespace_normal().text_size(12.5).line_height(LINE / 12.5).text_color(x.done ? t.dim : t.foreground).when(x.done, (e) => e.line_through()).when(!x.done, (e) => e.cursor_pointer().on_click((_e, cx) => this.rewrite(cx, x))).child(x.plain || x.text);
    return h_flex().id(`todo-${x.key}`).relative().w_full().h(h).flex_none().px(8).py(6).gap(10).items_start().rounded(9).when(over || Boolean(editing), (e) => e.bg(tint(t.foreground, "0c")))
      .on_hover((on, cx) => { if (on) this.over = x.key; else if (this.over === x.key) this.over = null; else return; cx.notify(); })
      .when(Boolean(editing), (e) => e.on_key_down((k, cx) => { if (k.keystroke === "escape") { cx.stop_propagation(); this.editing = null; cx.notify(); } }))
      .child(box).child(v_flex().flex_1().min_w(0).child(words)
        .when(under, (e) => e.child(h_flex().h(19).pt(3).gap(8).items_center().overflow_hidden().text_size(10.5)
          .when(Boolean(due) && group !== "today" && !x.done, (y) => y.child(h_flex().gap(4).flex_none().items_center().text_color(due.near === "late" ? t.blocked : due.near === "none" ? t.dim : t.accent).child(glyph("calendar", 10, due.near === "late" ? t.blocked : due.near === "none" ? t.dim : t.accent)).child(due.text)))
          .children(x.tags.map((tag) => { const at = prefs().colors?.[tag.toLowerCase()], ink = at == null ? t.muted : HUES[at % HUES.length][bright(t.background) ? 1 : 0]; return h_flex().h(15).px(6).flex_none().items_center().rounded(8).bg(tint(ink, "22")).text_color(ink).text_size(10).opacity(x.done ? 0.5 : 1).child(tag); })))))
      .when(over && !editing, (e) => e.child(h_flex().absolute().right(6).top(4).h(22).gap(1).items_center().rounded(7).bg(t.raised)
        .when(!x.done, (y) => y.child(small("due", "calendar", next ? `Due ${t9.dueLabel(next, day).text.toLowerCase()}` : "No day", (cx) => this.change(cx, (text) => sh.redue(text, x.key, next)))).child(small("give", "kanban", "To this Space's ideas, for an agent", (cx) => this.give(cx, x))))
        .child(small("drop", "trash", "Delete", (cx) => this.drop(cx, x)))));
  }

  body(t, cx, ghost = false) {
    const all = sh.groups(this.items, today(), this.stays), rows = [], places = [];
    let y = 0;
    const put = (key, h, make) => { places.push([key, y]); y += h; rows.push([key, make]); };
    for (const g of all) {
      const done = g.id === "done", ink = g.id === "late" ? t.blocked : g.id === "today" ? t.accent : t.dim;
      put(`group:${g.id}`, 28, () => h_flex().id(`shelf-${g.id}`).h(28).pt(6).px(8).gap(6).flex_none().items_center().text_size(10.5).font_medium().text_color(ink)
        .when(done, (e) => e.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.shut = !this.shut; cx.notify(); }).child(glyph(this.shut ? "right" : "down", 9, t.dim)))
        .child(g.name).child(div().font_normal().text_color(t.dim).child(String(g.items.length))).child(div().flex_1())
        .when(done && !this.shut, (e) => e.child(div().id("shelf-clear").px(6).rounded(5).hover((s) => s.bg(t.hover)).tooltip("Take all that is done off the list").on_click((_e, cx) => { cx.stop_propagation(); this.change(cx, sh.clear); }).child("Clear"))));
      if (!done || !this.shut) for (const x of g.items.slice(0, done ? SHOWN : undefined)) { const m = this.measure(x, g.id); put(x.key, m.h, () => this.row(t, x, g.id, m)); }
    }
    if (!ghost) this.moves.look(cx, places, this.read ? "read" : null);
    const empty = this.read && !this.items.some((x) => !x.done);
    return v_flex().id("shelf-list").flex_1().min_h(0).px(6).pb(4).when(ghost, (e) => e.overflow_hidden()).when(!ghost, (e) => e.overflow_y_scrollbar().track_scroll(this.scroll))
      .when(empty, (e) => e.child(v_flex().py(22).gap(8).flex_none().items_center().text_size(12).text_color(t.dim).child(glyph("goal", 22, tint(t.accent, "b0"))).child(this.items.length ? "All clear. Nice work." : "What's on your mind?")))
      .children(rows.map(([key, make]) => (ghost ? make() : this.moves.row(key, make()))));
  }

  grip(t) {
    return div().id("shelf-grip").w_full().h(GRIP).flex_none().flex().items_center().justify_center().tooltip("Click: fold. Drag: its height").when(!this.alone(), (e) => e.cursor_row_resize()).when(this.alone(), (e) => e.cursor_pointer())
      .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.edge = { y: e.position.y, from: this.height ?? HEIGHT, moved: false }; cx.notify(); })
      .on_window_mouse_move((e, cx) => {
        const g = this.edge; if (!g) return;
        if (e.pressed_button !== "left") { this.edge = null; return cx.notify(); }
        const by = (e.position.y - g.y) / zoom(); if (Math.abs(by) > 3) g.moved = true;
        g.to = g.from + by; if (g.moved && !this.alone()) this.tall(cx, g.to);
      })
      .on_window_mouse_up("left", (_e, cx) => {
        const g = this.edge; if (!g) return; this.edge = null;
        if (!g.moved || g.to < ROLL) { if (g.moved && !this.alone()) this.tall(cx, g.from); this.fold(cx, true); }
        cx.notify();
      })
      .child(div().w(34).h(4).rounded(2).bg(this.edge ? t.accent : tint(t.foreground, "30")));
  }

  /** The shelf, as high as its block, or on its `way` (slide.js). `ghost`: its lower part, as the panel's block draws it: only to look at. */
  card(t, cx, way = null, ghost = false) {
    const folded = this.folded(), s = sl.sliding(), moves = Boolean(way) || ghost, high = s?.high, room = this.alone() ? 0 : sl.gap();
    const root = v_flex().id(ghost ? "shelf-ghost" : "tern-shelf").absolute().left(0).right(0).overflow_hidden().rounded(12).bg(t.background).text_color(t.foreground)
      .top(ghost ? -(BAR + room) : 0).when(way === null, (e) => e.bottom(room)).when(way !== null, (e) => e.h(way.at)).child(this.head(t, folded));
    if (folded && !sl.sliding()) return root;
    // Its rest is as high as it will be from the start, so nothing in it moves while its edge does.
    return root.child(v_flex().id("shelf-body").when(!moves, (e) => e.flex_1().min_h(0)).when(moves, (e) => e.h(high - BAR - GRIP).flex_none()).child(this.entry(t, ghost))
      .when(Boolean(this.problem), (e) => e.child(div().px(14).py(4).text_size(11).text_color(t.blocked).child(this.problem)))
      .child(this.body(t, cx, ghost))).child(!moves ? this.grip(t) : div().absolute().left(0).right(0).bottom(0).h(GRIP).flex().items_center().justify_center().bg(t.background).child(div().w(34).h(4).rounded(2).bg(tint(t.foreground, "30"))))
      .when(Boolean(this.gone) && !moves, (e) => e.child(h_flex().absolute().left(12).right(12).bottom(18).h(32).pl(12).pr(6).gap(8).items_center().rounded(9).bg(t.popover).border_1().border_color(t.border).shadow_lg().text_size(11.5)
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`Deleted: ${this.gone.x.plain}`))
        .child(div().id("shelf-undo").px(8).py(3).rounded(6).cursor_pointer().font_medium().text_color(t.accent).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.undo(cx)).child("Undo"))));
  }

  render(cx) {
    this.fit();
    const go = sl.step(this, cx, node(BLOCK)?.size?.px ?? null);
    return div().id("shelf-block").relative().size_full().overflow_hidden().on_size_change((s, cx) => { const w = s.width / zoom(); this.height = s.height / zoom() - (this.alone() ? 0 : sl.gap()); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } })
      .child(this.card(sideTheme(), cx, go));
  }
}
