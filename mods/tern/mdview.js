// A Markdown file as GitHub shows it, plainer: what mdown.js found in it, drawn.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { language, pieces } from "./code.js";
import { body } from "./math.js";
import { swatch } from "./palette.js";
import { glyph, iconButton, mono } from "./ui.js";

const SIZE = 14, HEAD = [26, 21, 17.5, 15.5, 14, 13], LINES = 400, WIDEST = 860;
const ALERT = { note: ["Note", "aqua"], tip: ["Tip", "jasmine"], important: ["Important", "grape"], warning: ["Warning", "sun"], caution: ["Caution", "coral"] };
const TONES = { keyword: "ansi5", string: "ansi2", number: "ansi1", comment: "dim" };
const ALSO = { javascript: "js", typescript: "ts", python: "py", shell: "sh", console: "sh", zsh: "sh", powershell: "ps1", rust: "rs", golang: "go", "c++": "cpp", "c#": "cs", ruby: "rb", yaml: "yml" };

const text = (key, md, o) => TextView.markdown(key, md).raw_html(true).selectable(true).text_size(o.size ?? SIZE).line_height(o.lead ?? 1.65).on_link_click(o.link);

function code(t, b, key) {
  const all = b.code.split("\n"), kind = language(`x.${ALSO[b.lang] ?? b.lang}`);
  b.rows ??= all.slice(0, LINES).map((l) => (kind && l.length < 600 ? pieces(l, kind) : null) ?? [{ text: l || " ", tone: null }]);
  return div().relative().w_full().rounded(8).bg(t.raised)
    .child(v_flex().id(key).w_full().px(14).py(11).overflow_x_scroll().font_family(mono()).text_size(12.5).line_height(1.55)
      .children(b.rows.map((row) => h_flex().flex_none().children(row.map((p) => div().flex_none().whitespace_nowrap().when(Boolean(p.tone), (e) => e.text_color(t[TONES[p.tone]])).child(p.text)))))
      .when(all.length > LINES, (e) => e.child(div().text_color(t.dim).child(`${all.length - LINES} more lines`))))
    .child(div().absolute().top(5).right(5).rounded(7).bg(t.raised).child(iconButton(t, `${key}-copy`, "copy", "Copy", (cx) => cx.write_to_clipboard(b.code), { color: t.dim })));
}

const measure = (s, room) => { const n = parseFloat(s); return n > 0 ? (/%\s*$/.test(s) ? (room * n) / 100 : n) : null; };
function picture(t, p, key, o) {
  const got = o.pictures.get(p.src);
  const el = (e) => (p.link ? e.id(key).cursor_pointer().tooltip(p.link).on_click((_e, cx) => o.link(p.link, cx)) : e);
  if (!got) return el(div().flex_none().max_w("100%").text_size(12).text_color(t.dim).whitespace_normal().child(got === undefined ? "…" : p.alt || p.src));
  let w = measure(p.width, o.width), h = measure(p.height, 0);
  w ??= h ? (got.w * h) / got.h : got.w;
  h ??= (got.h * w) / got.w;
  const fit = Math.min(1, o.width / w);
  return el(div().flex_none().w(w * fit).h(h * fit).child(image(got.path).w(w * fit).h(h * fit)));
}

/** One block. `o`: {link, pictures, width, folds: Set of keys that were switched, again: draws it again}. */
export function block(t, b, key, o) {
  const mid = (e) => (b.center ? e.text_center() : e);
  if (b.front) return v_flex().w_full().gap(3).pb(12).border_b_1().border_color(t.border).text_size(12).children(b.front.map(([k, v]) => h_flex().w_full().gap(12).items_start().child(div().w(96).flex_none().truncate().text_color(t.dim).child(k)).child(div().flex_1().min_w(0).whitespace_normal().text_color(t.muted).child(v))));
  if (b.notes) return v_flex().w_full().mt(10).pt(12).gap(5).border_t_1().border_color(t.border).text_color(t.muted).children(b.notes.map((md, i) => h_flex().w_full().gap(8).items_start().child(div().w(16).flex_none().text_size(12).line_height(1.6).text_color(t.dim).child(`${i + 1}`)).child(div().flex_1().min_w(0).child(text(`${key}-${i}`, md || " ", { ...o, size: 12, lead: 1.6 })))));
  if (b.head) {
    const size = HEAD[b.head - 1];
    return mid(div().w_full().pt(b.head < 3 ? 10 : 6).font_semibold()).when(b.head === 6, (e) => e.text_color(t.muted)).when(b.head < 3 && !b.center, (e) => e.pb(7).border_b_1().border_color(t.border)).child(text(key, b.md || " ", { ...o, size, lead: 1.35 }));
  }
  if (b.alert) {
    const [name, ink] = ALERT[b.alert], color = swatch(ink);
    return v_flex().w_full().pl(14).py(2).gap(6).border_l_2().border_color(color).child(div().text_size(12.5).font_semibold().text_color(color).child(name)).children(b.list.map((x, i) => block(t, x, `${key}-${i}`, { ...o, width: o.width - 16 })));
  }
  if (b.code != null) return code(t, b, key);
  if (b.pictures) return h_flex().w_full().flex_wrap().gap(6).items_center().when(Boolean(b.center), (e) => e.justify_center()).children(b.pictures.map((p, i) => picture(t, p, `${key}-${i}`, o)));
  if (b.tex != null) return body(t, { key, text: `$$\n${b.tex}\n$$`, size: SIZE, width: o.width, link: o.link });
  if (b.fold != null) {
    const open = b.open !== o.folds.has(key);
    return v_flex().w_full().gap(10).child(h_flex().id(`${key}-fold`).gap(6).items_center().cursor_pointer().text_size(SIZE).font_medium().on_click((_e, cx) => { if (!o.folds.delete(key)) o.folds.add(key); cx.notify(); })
      .child(glyph(open ? "down" : "right", 11, t.dim)).child(div().min_w(0).whitespace_normal().child(b.fold)))
      .when(open, (e) => e.child(v_flex().w_full().pl(17).gap(12).children(b.list.map((x, i) => block(t, x, `${key}-${i}`, { ...o, width: o.width - 17 })))));
  }
  if (b.math) return body(t, { key, text: b.md, size: SIZE, width: o.width, link: o.link });
  return mid(div().w_full()).child(text(key, b.md, o));
}

/** The whole file, each block a child of the scroll area itself, so that a `#link` can scroll to it. */
export function page(t, list, o) {
  const side = o.room < 480 ? 16 : 28, width = Math.max(120, Math.min(WIDEST, o.room - side * 2));
  return v_flex().id("md-page").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(o.scroll).pt(8).pb(40).text_color(t.foreground)
    .children(list.map((b, i) => h_flex().w_full().flex_none().justify_center().pt(i ? (b.head ? 12 : 7) : 4).pb(5).child(div().w(width).flex_none().child(block(t, b, `md-${i}`, { ...o, width })))));
}
export const formulasOf = (b) => (b.tex != null ? `$$\n${b.tex}\n$$` : b.math ? b.md : null);
