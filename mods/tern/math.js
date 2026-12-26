// A message as markdown with its formulas drawn (found by tex.js, made into SVGs by bridge/math.mjs).
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { appHome } from "herdr";
import { api } from "./api.js";
import { mono } from "./ui.js";
import { reader, formulas } from "./tex.js";

const readers = new Map();  // text -> what reads it (tex.js), the last used at the end
const pictures = new Map(); // formula -> {file, w, h, depth} in em, {error}, or {asked}
const raw = new Set();      // texts shown as they are, until they are read
const id = (tex, display) => (display ? "D" : "I") + tex;

// Herdr stops a script that runs for about 50 ms, and the window stands still meanwhile: reading takes
// slices, and what a draw has no time for is shown as plain markdown until `prepare` has read it.
const SLICE = 10;
let stop = 0;
/** A draw starts: this long it may read. */
export const begin = () => { stop = Date.now() + SLICE; };
const spare = () => Date.now() < stop;

function readerOf(text) {
  let r = readers.get(text);
  if (r) return r;
  // An answer that grows goes on with the reader it had.
  let n = 0;
  if (text.length > 200) for (const k of [...readers.keys()].reverse()) {
    if (++n > 40) break;
    if (k.length > 200 && text.startsWith(k)) { r = readers.get(k); readers.delete(k); raw.delete(k); break; }
  }
  if (readers.size > 600) for (const k of [...readers.keys()].slice(0, 300)) { readers.delete(k); raw.delete(k); }
  readers.set(text, r ??= reader());
  return r;
}

function blocks(text) {
  const b = readerOf(text).read(text, spare);
  if (b) raw.delete(text); else raw.add(text);
  return b;
}

/** Reads these texts, `rest()` between slices, and has their formulas drawn. True when there is something new to show. */
export async function prepare(texts, rest) {
  const want = new Map();
  let news = false;
  for (const text of texts) {
    if (!text) continue;
    let b;
    begin();
    while (!(b = readerOf(text).read(text, spare))) { await rest(); begin(); }
    if (raw.delete(text)) news = true;
    for (const f of formulas(b)) if (!pictures.has(id(f.tex, f.display))) want.set(id(f.tex, f.display), f);
  }
  if (!want.size) return news;
  const all = [...want];
  for (const [k] of all) pictures.set(k, { asked: true });
  try {
    for (let i = 0; i < all.length; i += 150) {
      const part = all.slice(i, i + 150), { items } = await api("math", { items: part.map(([, f]) => f), home: appHome() });
      part.forEach(([k], n) => pictures.set(k, items[n]));
    }
  } catch (e) { for (const [k] of all) if (pictures.get(k)?.asked) pictures.delete(k); throw e; }
  return true;
}

const SCALE = 1.13;  // the TeX font is smaller than a UI font of the same size
const MIDDLE = 0.35; // a text line's middle above its baseline, in em

function formula(t, tex, size, color, key) {
  const p = pictures.get(id(tex, false));
  if (!p?.file) return div().id(key).font_family(mono()).text_size(size * 0.9).text_color(t.dim).whitespace_normal().tooltip(p?.error ?? "Drawing the formula").child(tex);
  // Its baseline goes on the text's: the box is as high above the line's middle as below it.
  const s = size * SCALE, up = (p.h - p.depth) * s - MIDDLE * size, down = p.depth * s + MIDDLE * size, half = Math.max(up, down);
  return div().relative().flex_none().w(p.w * s).h(2 * half).child(svg(p.file).absolute().left(0).top(half - up).w(p.w * s).h(p.h * s).text_color(color));
}

function display(t, tex, size, width, key) {
  const p = pictures.get(id(tex, true));
  if (!p?.file) return div().w_full().px(12).py(8).rounded(8).bg(t.surface).font_family(mono()).text_size(size * 0.9).line_height(1.5).text_color(t.muted).whitespace_normal().id(key).tooltip(p?.error ?? "Drawing the formula").child(tex);
  const s = size * SCALE * 1.05, fit = Math.max(0.55, Math.min(1, width / (p.w * s))), w = p.w * s * fit, h = p.h * s * fit;
  const picture = svg(p.file).flex_none().w(w).h(h).text_color(t.foreground);
  return w > width + 1 ? div().id(key).w_full().py(4).overflow_x_scroll().child(picture) : h_flex().w_full().py(4).justify_center().child(picture);
}

function line(t, list, { size, color, weight, link, key, center = false }) {
  const lh = size * 1.6;
  let n = 0;
  return h_flex().w_full().min_w(0).flex_wrap().items_center().gap_x(size * 0.29).text_size(size).line_height(1.6).text_color(color).when(center, (e) => e.justify_center())
    .children(list.map((word) => {
      const parts = word.map((p) => {
        const k = `${key}-${n++}`;
        if (p.tex != null) return formula(t, p.tex, size, p.url ? t.accent : color, k);
        const e = div().min_w(0).whitespace_normal().min_h(lh).child(p.text)
          .when(Boolean(p.b || weight), (x) => x.font_semibold()).when(Boolean(p.i), (x) => x.italic()).when(Boolean(p.s), (x) => x.line_through())
          .when(Boolean(p.code), (x) => x.font_family(mono()).text_size(size * 0.92).px(3).rounded(4).bg(t.raised));
        return p.url ? e.id(k).text_color(t.accent).cursor_pointer().on_click((_e, cx) => link(p.url, cx)) : e;
      });
      return parts.length === 1 ? parts[0].max_w("100%") : h_flex().min_w(0).max_w("100%").items_center().children(parts);
    }));
}

const HEAD = { h1: 1.5, h2: 1.3, h3: 1.15, h4: 1.05, h5: 1, h6: 1 };

const PIECE = 8;
/** How many pieces a long message with formulas is drawn in (`part` of `body`), so those out of sight can be left out. */
export function pieces(text) { const n = blocks(text)?.length ?? 1; return n > 2 * PIECE ? Math.ceil(n / PIECE) : 1; }

/** The message as one element. `width`: the room it has, for a display formula to fit in. */
export function body(t, { key, text, size, width, link, pick, color = t.foreground, part = null }) {
  const list = blocks(text) ?? [{ md: text }];
  const md = (k, s) => TextView.markdown(k, s).raw_html(false).selectable(true).text_size(size).line_height(1.6).on_link_click(link).on_selection_change((s, cx) => pick?.(s, cx));
  if (list.length === 1 && list[0].md != null) return md(key, text);
  return v_flex().w_full().min_w(0).gap(8).children((part == null ? list : list.slice(part * PIECE, (part + 1) * PIECE)).map((b, n) => {
    const i = n + (part ?? 0) * PIECE, k = `${key}-${i}`;
    if (b.md != null) return md(k, b.md);
    if (b.tex != null) return display(t, b.tex, size, width, k);
    if (b.table) return v_flex().w_full().rounded(8).border_1().border_color(t.border).overflow_hidden().children(b.table.map((row, r) => h_flex().w_full().items_stretch().bg(r ? "#00000000" : t.surface).when(r > 0, (e) => e.border_t_1().border_color(t.border))
      .children(row.map((c, n) => div().flex_1().flex_basis(0).min_w(0).px(10).py(6).when(n > 0, (e) => e.border_l_1().border_color(t.border)).child(line(t, c, { size: size * 0.95, color, weight: !r, link, key: `${k}-${r}-${n}` }))))));
    const own = line(t, b.flow, { size: size * (HEAD[b.kind] ?? 1), color: b.kind === "quote" ? t.muted : color, weight: Boolean(HEAD[b.kind]), link, key: k });
    if (b.kind === "li") return h_flex().w_full().items_start().pl(4 + b.indent * 18).gap(8).child(div().flex_none().text_size(size).line_height(1.6).min_w(14).text_color(b.mark === "•" ? t.muted : color).child(b.mark)).child(div().flex_1().min_w(0).child(own));
    if (b.kind === "quote") return div().w_full().pl(12).border_l_2().border_color(t.border).child(own);
    return own;
  }));
}
