// What an agent drew with characters, as lines, dots and words of the app (found by sketch.js). Fine lines, room around
// what they lead to, and color only for what is told apart by it.
import { PathBuilder, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { lane, swatch } from "./palette.js";
import { faint } from "./shade.js";
import { darkGround, iconButton, mono } from "./ui.js";

const PAD = 20, DOT = 8, CLEAR = 16; // a dot, and the gap the line leaves around it
const RAIL = 1.75, FINE = 1.1, HEAD = 2, STEP = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
const ALSO = { blue: ["#6ea8fe", "#1d4ed8"], brown: ["#d9b99b", "#7c5a3a"] }; // what the palette has no color for
const THIN = 5; // how high a bar is
const paths = new WeakMap(); // sketch -> {size, list: [{ink, path}]}

/** All lines of one color are one path. */
function pathsOf(s, cw, ch) {
  const had = paths.get(s);
  if (had?.size === cw) return had.list;
  const pens = new Map(), X = (x) => (x + 0.5) * cw, Y = (y) => (y + 0.5) * ch, round = Math.min(s.rails ? 11 : 7, ch / 2);
  const pen = (ink) => { if (!pens.has(ink)) pens.set(ink, PathBuilder.stroke(ink === "head" ? HEAD : s.rails ? RAIL : FINE)); return pens.get(ink); };
  // A bend is rounder than its cell: the line across it leads to begins that much later.
  const starts = new Map(), ends = new Map();
  for (const c of s.corners) (c.side === "R" ? starts : ends).set(`${c.y},${c.side === "R" ? c.x + 1 : c.x}`, c);
  const bends = new Map(s.corners.map((c) => [c, cw / 2]));
  // The first line across a whole box parts its head from what it holds.
  const heads = new Set(s.boxes.map((b) => s.lines.filter((l) => l.way === "across" && l.at > b.y && l.at < b.y + b.h && l.from === b.x + 0.5 && l.to === b.x + b.w + 0.5).sort((a, c) => a.at - c.at)[0]));
  for (const own of s.lines) {
    if (heads.has(own)) { pen("head").move_to(own.from * cw, Y(own.at)).line_to(own.to * cw, Y(own.at)); continue; }
    // A stub after a dot, as in "●─ Codex", would be a speck beside the gap.
    const stub = own.way === "across" && s.dots.find((d) => d.y === own.at && d.x + 0.5 >= own.from && own.to > d.x + 0.5 && own.to - d.x - 0.5 <= 2), l = stub ? { ...own, to: stub.x + 0.5 } : own;
    if (l.to <= l.from) continue;
    if (l.way === "down") { pen(l.ink).move_to(X(l.at), l.from * ch).line_to(X(l.at), l.to * ch); continue; }
    const a = starts.get(`${l.at},${l.from}`), b = ends.get(`${l.at},${l.to}`), more = Math.max(0, Math.min(round - cw / 2, ((l.to - l.from) * cw) / (a && b ? 2 : 1)));
    for (const c of [a, b]) if (c) bends.set(c, cw / 2 + more);
    const from = l.from * cw + (a ? more : 0), to = l.to * cw - (b ? more : 0);
    if (to > from) pen(l.ink).move_to(from, Y(l.at)).line_to(to, Y(l.at));
  }
  for (const [c, r] of bends) {
    const x = X(c.x), y = Y(c.y), down = c.way === "D" ? 1 : -1, p = pen(c.ink).move_to(x + (c.side === "R" ? r : -r), y).curve_to(x, y + down * r, x, y);
    if (!c.off && r < ch / 2) p.line_to(x, y + (down * ch) / 2);
  }
  // An arrow is open, and reaches to the end of its cell.
  for (const h of s.heads) {
    const [dx, dy] = STEP[h.way], x = X(h.x), y = Y(h.y), tx = x + (dx * cw) / 2, ty = y + (dy * ch) / 2, k = 4.5;
    pen(h.ink).move_to(x, y).line_to(tx, ty).move_to(tx - dx * k + dy * k, ty - dy * k + dx * k).line_to(tx, ty).line_to(tx - dx * k - dy * k, ty - dy * k - dx * k);
  }
  const list = [...pens].map(([ink, p]) => ({ ink, path: p.build() }));
  paths.set(s, { size: cw, list });
  return list;
}

/** `width`: the room it has. A wide one gets smaller, and scrolls when that isn't enough. */
export function drawing(t, s, { key, size, width }) {
  const room = width - 2 * PAD, fit = Math.max(0.8, Math.min(1, room / (s.w * size * 0.62))), font = size * fit, cw = font * 0.62, ch = Math.round(font * (s.rails ? 1.75 : 1.65));
  const ground = t.surface, quiet = faint(t.foreground, ground, s.boxes.length ? 0.42 : 0.28), strong = faint(t.foreground, ground, 0.8);
  const inkOf = (n) => (n === "head" ? strong : n == null ? quiet : n ? lane(n) : t.accent), tones = { good: t.done, bad: t.blocked, time: t.dim, note: t.dim };
  const wide = Math.max(s.w * cw + 8, room), all = div().relative().flex_none().w(wide).h(s.h * ch).when(s.tight, (e) => e.font_family(mono()));
  for (const b of s.boxes) all.child(div().absolute().left((b.x + 0.5) * cw).top((b.y + 0.5) * ch).w(b.w * cw).h(b.h * ch).rounded(7).bg(faint(t.foreground, ground, 0.045)));
  // The best one's line stands on a ground of its own.
  for (const y of s.wins) { const from = Math.min(...s.marks.map((m) => m.x)); all.child(div().absolute().left(from * cw - 6).top(y * ch).w(wide - from * cw + 6).h(ch).rounded(6).bg(faint(t.foreground, ground, 0.07))); }
  for (const b of s.bars) {
    const w = b.w * cw, y = (b.y + 0.5) * ch - THIN / 2, part = () => div().absolute().left(b.x * cw).top(y).h(THIN).rounded(THIN / 2);
    all.child(part().w(w).bg(faint(t.foreground, ground, 0.14)));
    if (b.value > 0) all.child(part().w(Math.max(THIN, w * b.value)).bg(t.accent));
  }
  for (const m of s.marks) all.child(div().absolute().left((m.x + 1) * cw - 4.5).top((m.y + 0.5) * ch - 4.5).size(9).rounded(4.5).bg(m.hue === "plain" ? t.muted : ALSO[m.hue]?.[darkGround() ? 0 : 1] ?? swatch(m.hue)));
  for (const { ink, path } of pathsOf(s, cw, ch)) all.child(window.paint_path(path, inkOf(ink)).absolute().top(0).left(0).size_full());
  const circle = (d, n) => div().absolute().left((d.x + 0.5) * cw - n / 2).top((d.y + 0.5) * ch - n / 2).size(n).rounded(n / 2);
  for (const d of s.dots) {
    const ink = inkOf(d.ink);
    all.child(circle(d, CLEAR).bg(ground));
    if (d.look === "full") all.child(circle(d, DOT).bg(ink));
    else { all.child(circle(d, d.look === "now" ? 13 : DOT + 1).border(1.75).border_color(ink)); if (d.look === "now") all.child(circle(d, 5).bg(ink)); }
  }
  // A title stands over a strong line, when the drawing left room for one.
  const title = s.runs.find((r) => r.kind === "title");
  if (title && !s.runs.some((r) => r.y === 1) && !s.dots.some((d) => d.y === 1)) all.child(div().absolute().left(0).top(1.3 * ch).w(wide).h(2).bg(strong));
  for (const r of s.runs) {
    const number = r.parts[0].tone === "number" && !s.rails && !r.mid, time = r.parts[0].tone === "time", small = r.kind === "sub" || r.kind === "title" || time, color = r.kind === "sub" ? t.muted : t.foreground;
    const at = h_flex().absolute().top(r.y * ch).h(ch).items_center().whitespace_nowrap().text_size(font * (small ? 0.88 : 0.97)).text_color(color);
    if (r.mid) at.left((r.mid.x + 0.5) * cw).w(r.mid.w * cw).justify_center(); else if (number) at.left((r.x + r.w - 12) * cw).w(12 * cw).justify_end(); else at.left(r.kind === "title" ? 0 : r.x * cw);
    // A button in a drawing does nothing: it looks like one, and isn't to be clicked.
    if (r.button) all.child(at.top(r.y * ch + 0.5).h(ch - 1).w(r.w * cw).justify_center().rounded(ch / 2).border_1().border_color(faint(t.foreground, ground, 0.28)).text_size(font * 0.84).child(r.parts[0].text));
    else all.child(at.when(!time && (number || r.kind === "title" || r.kind === "head"), (e) => e.font_semibold()).children(r.parts.map((p) => div().flex_none().when(Boolean(tones[p.tone]), (e) => e.text_color(tones[p.tone])).child(p.text))));
  }
  return div().relative().w_full().rounded(10).bg(ground)
    .child(div().id(key).w_full().px(PAD).py(16).overflow_x_scroll().child(all))
    .child(div().absolute().top(6).right(6).rounded(7).bg(ground).child(iconButton(t, `${key}-copy`, "copy", "Copy as text", (cx) => cx.write_to_clipboard(s.code), { color: t.dim })));
}
