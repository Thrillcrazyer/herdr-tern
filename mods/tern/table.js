// A table of a message: words and fine lines across, no box around it. Each column is as wide as what it holds.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { faint } from "./shade.js";
import { widthOf } from "./sketch.js";

const GAP = 22, CLOSE = 14, LEAST = 80;
const NUMBER = /^[~≈<>≤≥±+\-−]?\s?[$€£¥₩]?\d[\d,.]*\s?(%|x|×|[a-zA-Zµ°]{1,4}|[개명건원초분]|시간)?$/, NOTHING = /^[-–—]?$/;
const plain = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*`~]|\\(?=\W)/g, "").trim();
const facts = new WeakMap(); // table -> what its columns are like

function read(b) {
  let f = facts.get(b);
  if (f) return f;
  const text = b.raw.map((r) => r.map(plain)), columns = text[0].map((_, n) => {
    const own = text.slice(1).map((r) => r[n]), numbers = own.some((s) => NUMBER.test(s)) && own.every((s) => NUMBER.test(s) || NOTHING.test(s));
    return { side: b.sides[n] ?? (numbers ? "right" : "left"), numbers, cells: Math.max(3, ...text.map((r) => widthOf(r[n]))) };
  });
  facts.set(b, f = { text, columns, marked: b.raw.map((r, y) => r.map((s, n) => s.trim() !== text[y][n] || /https?:|[<&_]/.test(s))), math: b.table.map((r) => r.map((c) => c.some((w) => w.some((p) => p.tex != null)))) });
  return f;
}

/** Shares out the room: a narrow column has what it needs, the wide ones the rest alike. */
export function shares(needs, room, least = LEAST) {
  const sum = needs.reduce((a, b) => a + b, 0);
  if (sum <= room) return needs.map((n) => n + (room - sum) * (n / sum));
  const out = needs.map(() => 0);
  let left = room, open = needs.map((_, i) => i);
  for (;;) {
    const share = left / open.length, fits = open.filter((i) => needs[i] <= share);
    if (!fits.length || fits.length === open.length) { for (const i of open) out[i] = Math.max(Math.min(least, needs[i]), Math.min(needs[i], share)); return out; }
    for (const i of fits) { out[i] = needs[i]; left -= needs[i]; }
    open = open.filter((i) => !fits.includes(i));
  }
}

/** `line` and `md` draw a cell with a formula, and one of markdown (math.js). */
export function table(t, b, { key, size, width, color, line, md }) {
  const f = read(b), font = size * 0.95, last = f.columns.length - 1, need = (gap) => f.columns.map((c, n) => c.cells * font * 0.62 + (n < last ? gap : 0) + 2), full = need(GAP).reduce((a, n) => a + n, 0), gap = full > width ? CLOSE : GAP;
  // A small table stays together instead of spreading over the whole width.
  const wide = shares(need(gap), Math.min(width, full * 1.5)), all = wide.reduce((a, n) => a + n, 0);
  const rule = faint(t.foreground, t.background, 0.13), strong = faint(t.foreground, t.background, 0.8); // under the head, where the content begins
  const cell = (r, n) => {
    const c = f.columns[n], s = f.text[r][n], head = r === 0, end = c.side === "right", mid = c.side === "center", k = `${key}-${r}-${n}`;
    const ink = head ? t.muted : /^[✓✔✅]/.test(s) ? t.done : /^[✗✘✕✖❌]/.test(s) ? t.blocked : NOTHING.test(s) ? t.dim : color;
    const own = div().flex_none().w(wide[n]).min_w(0).when(n < last, (e) => e.pr(gap)).text_color(ink);
    if (f.math[r][n]) return own.child(line(t, b.table[r][n], { size: font, color: ink, weight: head, key: k, center: mid, end }));
    // A side other than the left is kept by the row; the markdown view always begins at the left.
    if (head || end || mid) return own.child(f.marked[r][n] && !head ? line(t, b.table[r][n], { size: font, color: ink, key: k, center: mid, end }) : h_flex().w_full().min_w(0).when(end, (e) => e.justify_end()).when(mid, (e) => e.justify_center())
      .child(div().min_w(0).whitespace_normal().text_size(head ? font * 0.88 : font).line_height(1.6).when(head, (e) => e.font_medium()).child(s || " ")));
    return own.when(n === 0 && last > 0, (e) => e.font_medium()).child(md(k, b.raw[r][n] || " ", font));
  };
  const body = v_flex().w(all).flex_none().border_t_1().border_color(faint(t.foreground, t.background, 0.32))
    .children(b.raw.map((_, r) => h_flex().id(`${key}-r${r}`).w_full().items_start().py(r ? 8 : 7).when(r > 0, (e) => e.border_t(r === 1 ? 2 : 1).border_color(r === 1 ? strong : rule).hover((h) => h.bg(faint(t.foreground, t.background, 0.04)))).children(f.columns.map((_c, n) => cell(r, n)))));
  return all > width + 1 ? div().id(key).w_full().py(6).overflow_x_scroll().child(body) : div().w_full().py(6).child(body);
}
