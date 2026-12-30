// Whether a color can be read on another.
const parts = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const light = (c) => parts(c).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
/** How far two colors stand apart, 1 to 21. */
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** The faint color, moved toward the text's until it reads on every one of the grounds. */
export function legible(dim, ink, grounds, least = 4.5) {
  if (![dim, ink, ...grounds].every((c) => /^#[0-9a-f]{6}/i.test(c ?? ""))) return dim;
  const from = parts(dim), to = parts(ink);
  for (let k = 0; k <= 20; k++) {
    const c = `#${from.map((v, i) => Math.round(v + (to[i] - v) * k / 20).toString(16).padStart(2, "0")).join("")}`;
    if (grounds.every((g) => contrast(c, g) >= least)) return c;
  }
  return ink;
}
/** `ink` as it looks on `ground` when it is faint, but not see-through: where lines cross nothing shows twice. */
export function faint(ink, ground, k) {
  if (![ink, ground].every((c) => /^#[0-9a-f]{6}/i.test(c ?? ""))) return ink;
  const a = parts(ink), b = parts(ground);
  return `#${a.map((v, i) => Math.round(v * k + b[i] * (1 - k)).toString(16).padStart(2, "0")).join("")}`;
}
