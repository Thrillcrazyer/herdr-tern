// One file's diff in the Git panel: side by side or one under the other, with the changed words marked, the lines
// around a change unfolded on a click, and long files drawn only where they are looked at.
import { div } from "gpui-kit";
import { h_flex, v_flex, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { settings, shared, setShared } from "herdr";
import { iconButton, glyph, mono, spinner, tint } from "./ui.js";
import { swatch } from "./palette.js";
import { language, pieces } from "./code.js";
import { arrange, cutPieces, marks } from "./diffdata.js";

const ROW = 19, CHAR = 7.3, SIDES = 820, LEAST = 520, LEAD = 3, MORE = 20;
const TONES = { keyword: "ansi5", string: "ansi2", number: "ansi6", comment: "dim" };
export const look = () => ({ split: null, whole: false, space: false, ...shared("tern.diff") });

export class DiffView {
  /** `git` is the panel: its `diff` is the file shown, `step` goes to another file, `reread` asks git again. */
  constructor(git, cx) {
    this.git = git;
    this.width = 0;
    this.scroll = VirtualListScrollHandle.new();
    this.handle = cx.focus_handle();
  }

  split() { return this.width >= LEAST && (look().split ?? this.width >= SIDES); }

  set(part, cx) {
    setShared("tern.diff", { ...look(), ...part });
    if ("space" in part) this.git.reread(cx, true);
    cx.notify();
  }

  /** The rows for this width and these switches, kept until one of them changes. */
  rows(d) {
    const split = this.split(), { whole } = look();
    const last = d.drawn?.from === d.rows ? d.drawn.last : d.rows.reduce((n, r) => Math.max(n, r.a ?? 0, r.b ?? 0), 0), num = Math.max(30, String(last).length * 7.3 + 12);
    const room = split ? this.width / 2 - num : this.width - num * (this.width < LEAST ? 1 : 2), cols = Math.max(16, Math.floor((room - 26) / CHAR));
    const id = `${split} ${whole} ${cols} ${d.turn ?? 0}`;
    if (d.drawn?.id !== id || d.drawn.from !== d.rows) {
      const was = d.drawn?.from === d.rows && !d.fresh ? d.drawn : null, line = (x) => x.l?.row ?? x.r?.row;
      d.drawn = { id, from: d.rows, last, num, split, ...arrange(d.rows, { split, whole, cols, open: d.open }) };
      // Drawn another way, the line looked at stays where it was: the change it was sent to, or the one on top.
      const at = was ? Math.round(this.scroll.offset().y / ROW) : 0;
      if (at > 0) {
        const near = d.stop != null && was.stops[d.stop] >= at ? was.stops[d.stop] : was.rows.findIndex((x, i) => i >= at && line(x)), seen = near >= 0 && line(was.rows[near]);
        const now = seen ? d.drawn.rows.findIndex((x) => x.l?.row === seen || x.r?.row === seen) : -1;
        if (now >= 0) this.top(Math.max(0, now - (near - at)), d.drawn.rows.length);
        d.stopY = null;
      }
    }
    return d.drawn;
  }

  /** A folded row was clicked: some lines of it at each end, or all. */
  unfold(d, i, all, cx) {
    const f = d.drawn?.rows[i];
    if (f?.fold == null) return;
    const o = d.open.get(f.fold) ?? { top: 0, bottom: 0 }, every = all || f.n <= MORE * 2;
    // At the file's start and end only one side is next to what is shown.
    d.open.set(f.fold, { top: o.top + (every ? f.n : i > 0 ? MORE : 0), bottom: o.bottom + (every || i === d.drawn.rows.length - 1 ? 0 : MORE) });
    d.turn = (d.turn ?? 0) + 1;
    d.stop = null;
    cx.notify();
  }

  /** Puts a row at the top: the list itself only scrolls as far as it must to show one. */
  top(i, count) {
    const at = Math.round(this.scroll.offset().y / ROW), shown = Math.max(1, Math.floor(this.scroll.viewport_size().height / ROW));
    this.scroll.scroll_to_item(i > at ? Math.min(count - 1, i + shown - 1) : i, "top");
  }

  /** The next change or the one before; past the last one, the next file. */
  jump(by, cx) {
    const d = this.git.diff;
    if (!d?.rows?.length) return this.git.step(by, cx);
    const { stops } = this.rows(d), y = this.scroll.offset().y, top = Math.round(y / ROW) + LEAD;
    // Near the end of a file the list can't scroll to a change: go on from the one it was sent to.
    const from = d.stop != null && d.stopY === y ? stops[d.stop] : top;
    let i = by > 0 ? stops.findIndex((s) => s > from) : stops.findLastIndex((s) => s < from);
    if (d.stop == null && by > 0 && y === 0) i = stops.length ? 0 : -1;
    if (i < 0) return this.git.step(by, cx);
    d.stop = i;
    d.stopY = null;
    this.top(Math.max(0, stops[i] - LEAD), d.drawn.rows.length);
    cx.timer.after(60, () => { if (d.stop === i) d.stopY = this.scroll.offset().y; });
    cx.notify();
  }

  key(e, cx) {
    const m = e.modifiers, act = { n: () => this.jump(1, cx), p: () => this.jump(-1, cx), j: () => this.git.step(1, cx), k: () => this.git.step(-1, cx), s: () => this.set({ split: !this.split() }, cx), w: () => this.set({ whole: !look().whole }, cx), escape: () => this.git.back(cx) }[e.key];
    if (!act || m.control || m.alt || m.platform || m.cmd || m.ctrl) return;
    cx.stop_propagation();
    act();
  }

  render(t, { icon, label }) {
    const d = this.git.diff, path = d.file.path, cut = path.lastIndexOf("/"), files = this.git.files(), at = files.findIndex((f) => f.file.path === path && f.side === d.side), o = look();
    const drawn = d.rows?.length && this.width ? this.rows(d) : null;
    if (drawn && d.fresh) { d.fresh = false; this.top(o.whole ? Math.max(0, (drawn.stops[0] ?? 0) - LEAD) : 0, drawn.rows.length); }
    const count = drawn?.stops.length ?? 0;
    return v_flex().id("git-file").flex_1().min_h(0).min_w(0).track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).on_mouse_down("left", () => this.handle.focus())
      .on_size_change((s, cx) => { const w = s.width / (settings()?.zoom ?? 1); if (Math.abs(w - this.width) >= 1) { this.width = w; cx.notify(); } })
      .child(h_flex().h(34).flex_none().px(6).gap(6).items_center().child(iconButton(t, "diff-back", "back", "Back to the graph (Esc)", (cx) => this.git.back(cx))).when(Boolean(icon), (e) => e.child(icon))
        .child(div().flex_none().max_w("55%").truncate().font_medium().child(path.slice(cut + 1))).child(div().id("diff-folder").tooltip(path).flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(cut > 0 ? path.slice(0, cut) : ""))
        .when(Boolean(d.added), (e) => e.child(div().flex_none().text_size(11.5).text_color(swatch("jasmine")).child(`+${d.added}`))).when(Boolean(d.removed), (e) => e.child(div().flex_none().text_size(11.5).text_color(swatch("coral")).child(`−${d.removed}`)))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(label))
        .when(!this.git.pin, (e) => e.child(iconButton(t, "diff-large", "expand", "Open in a tab of its own", (cx) => this.git.enlarge(cx)))))
      .child(h_flex().h(30).flex_none().px(6).gap(2).items_center().border_b_1().border_color(t.border).text_size(11.5).text_color(t.dim)
        .child(iconButton(t, "diff-file-prev", "back", "Previous file (K)", (cx) => this.git.step(-1, cx), { disabled: at === 0 || !files.length })).child(iconButton(t, "diff-file-next", "right", "Next file (J)", (cx) => this.git.step(1, cx), { disabled: at === files.length - 1 }))
        .child(div().flex_none().pl(2).pr(8).child(at < 0 ? `${files.length} files` : `${at + 1}/${files.length}`))
        .child(iconButton(t, "diff-prev", "up", "Previous change (P)", (cx) => this.jump(-1, cx), { disabled: !count })).child(iconButton(t, "diff-next", "down", "Next change (N)", (cx) => this.jump(1, cx), { disabled: !count }))
        .child(div().flex_1().min_w(0).truncate().pl(2).child(!drawn ? "" : d.stop != null && d.stop < count ? `${d.stop + 1} of ${count}` : `${count} change${count === 1 ? "" : "s"}`))
        .child(iconButton(t, "diff-space", "space", o.space ? "Show changes in spaces" : "Leave out changes in spaces", (cx) => this.set({ space: !o.space }, cx), { on: o.space }))
        .child(iconButton(t, "diff-whole", "whole", o.whole ? "Only the changes (W)" : "The whole file (W)", (cx) => this.set({ whole: !o.whole }, cx), { on: o.whole }))
        .child(iconButton(t, "diff-split", "split", this.width < LEAST ? "Side by side needs more width" : this.split() ? "One under the other (S)" : "Side by side (S)", (cx) => this.set({ split: !this.split() }, cx), { on: this.split(), disabled: this.width < LEAST })))
      .child(d.error ? div().p(12).whitespace_normal().text_color(t.blocked).child(d.error)
        : !d.rows ? h_flex().flex_1().items_center().justify_center().child(spinner(t.accent))
          : !d.rows.length ? h_flex().flex_1().items_center().justify_center().text_color(t.dim).child(d.binary ? "Binary file" : o.space ? "Only spaces differ" : "No difference in content")
            : !drawn ? div().flex_1() : div().relative().flex_1().min_h(0).w_full().font_family(mono()).text_size(12)
              .child(v_virtual_list("diff-rows", drawn.rows.length, ROW, (i) => String(i), (r) => { const out = []; for (let i = r.start; i < Math.min(r.end, drawn.rows.length); i++) out.push(this.row(t, d, drawn, i)); return out; }).on_item_click((key, cx) => this.unfold(d, Number(key), false, cx)).on_item_secondary_click((key, a, b) => this.unfold(d, Number(key), true, b ?? a)).track_scroll(this.scroll).size_full())
              .child(Scrollbar.vertical("diff-rows").viewport_from_layout().absolute().inset_0()))
      .when(d.more > 0, (e) => e.child(div().flex_none().py(4).text_center().text_size(11.5).text_color(t.dim).child(`${d.more} more lines aren't shown`)));
  }

  row(t, d, drawn, i) {
    const x = drawn.rows[i], { num, split } = drawn;
    if ("fold" in x) return this.fold(t, x, i);
    const now = d.stop != null && i >= drawn.stops[d.stop] && i < drawn.stops[d.stop] + 1;
    const number = (v) => div().w(num).flex_none().pr(6).text_right().text_size(11).text_color(now ? t.accent : t.dim).opacity(now ? 1 : 0.75).child(v == null || !x.first ? " " : String(v));
    const half = (s, numbers, side) => {
      const kind = s?.row.t ?? null, color = kind === "+" ? swatch("jasmine") : kind === "-" ? swatch("coral") : null;
      return h_flex().h(ROW).min_w(0).items_center().overflow_hidden().bg(color ? tint(color, "17") : s || !split ? "#00000000" : tint(t.dim, "12")).when(split, (e) => e.w("50%").flex_none()).when(!split, (e) => e.w_full()).when(side === "r", (e) => e.border_l_1().border_color(t.border))
        .children(numbers.map(number)).child(div().w(14).flex_none().text_center().text_color(color ?? t.dim).child(color && x.first ? kind : " "))
        .child(s ? this.text(t, d, s, color) : div());
    };
    if (split) return h_flex().w_full().h(ROW).child(half(x.l, [x.l?.row.a], "l")).child(half(x.r, [x.r?.row.b], "r"));
    const r = x.l.row;
    return half(x.l, this.width < LEAST ? [r.b ?? r.a] : [r.a, r.b], "l");
  }

  text(t, d, { row, from, to }, color) {
    const kind = language(d.file.path);
    row.p ??= (row.v.length < 600 ? pieces(row.v, kind) : null) ?? [{ text: row.v, tone: null }];
    return h_flex().flex_1().min_w(0).overflow_hidden().text_color(row.t === " " ? t.muted : t.foreground)
      .children(cutPieces(row.p, marks(row), from, to).map((p) => div().flex_none().whitespace_nowrap().when(Boolean(p.tone), (e) => e.text_color(t[TONES[p.tone]])).when(p.on, (e) => e.bg(tint(color, "4d")).rounded(2)).child(p.text.replace(/ /g, "\u00a0"))));
  }

  fold(t, x, i) {
    const can = x.fold != null;
    return h_flex().id(`fold-${i}`).w_full().h(ROW).items_center().bg(tint(t.accent, "14")).text_size(11).text_color(t.dim).overflow_hidden()
      .when(can, (e) => e.cursor_pointer().hover((s) => s.bg(tint(t.accent, "26"))).tooltip(x.n > MORE * 2 ? `Show ${MORE} more lines on each side (right-click: all ${x.n})` : `Show ${x.n} lines`))
      .child(h_flex().flex_none().pl(8).pr(10).gap(5).items_center().text_color(t.accent).when(can, (e) => e.child(glyph("whole", 11, t.accent))).child(can ? `${x.n} lines` : "···")).child(div().flex_1().min_w(0).truncate().child(x.s || " "));
  }
}
