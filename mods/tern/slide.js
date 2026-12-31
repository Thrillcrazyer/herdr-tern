// How the Todo shelf comes down over the panel at the right, and goes up again. A layout's block can't be moved natively, and a new size for it
// at each step takes a tenth of a second. So the layout changes once, at the end (down) or at the start (up), and between them both blocks draw
// where things are on their way: the panel's block (shell.js) draws the shelf's lower part, which would be cut off at the edge of the shelf's own,
// and its card goes along under it. Only these few are drawn again on the way.
import { layoutOptions } from "herdr";

export const BAR = 36;
const LONG = 260, NEXT = 4; // ms
/** The room between the shelf and the panel's card. It belongs to the shelf's block, or there would be a seam through the shelf on its way. */
export const gap = () => Number(layoutOptions()?.pane_gaps) || 8;

let now = null, count = 0;
/** `high`: how high the shelf is when it is down. `alone`: without a panel under it, in one block. `ghost()`: draws the shelf for the panel's block.
 *  `done(cx)`: called once, when it is there. */
export const begin = (folded, high, alone, ghost, done) => (now = { n: ++count, folded, high, alone, ghost, done });
export const end = () => { now = null; };
export const sliding = () => now;

/** From where to where the shelf's lower edge goes now, or null: it is at its place. `px`: the height the layout gives its block, null for all of it.
 *  Down with a panel under it, the layout comes last; up, first: until then nothing moves. Alone it is the other way round. */
export function way(s, px, room) {
  if (!s) return null;
  const low = px === BAR + room;
  if (s.alone) return s.folded ? { from: s.high, to: BAR } : low ? null : { from: BAR, to: s.high };
  if (s.folded) return low ? { from: s.high, to: BAR } : null;
  return low ? { from: BAR, to: s.high } : null;
}

/** Where the edge is after `ms`: fast at first, slower toward its end. */
export const edge = ({ from, to }, ms) => { const k = Math.min(1, Math.max(0, ms / LONG)); return from + (to - from) * (1 - (1 - k) ** 3); };

/** Where the shelf's lower edge is in this drawing, or null when nothing moves. The clock starts after the first drawing, when all is in its place for it; each `view` has its own next
 *  drawing made, as only the one that is told is drawn again.
 *  A transition would need two drawings, but does nothing in Herdr 0.1.21 on Windows, and a loop starts anywhere in its round. */
export function step(view, cx, px) {
  const s = now, w = way(s, px, gap());
  if (!w) return null;
  if (view.slid !== s.n) {
    view.slid = s.n;
    const next = (cx) => { if (now !== s) return; s.at ??= Date.now(); cx.notify(); if (Date.now() - s.at >= LONG) s.done?.(cx); else cx.timer.after(NEXT, next); };
    cx.timer.after(0, next);
  }
  return { at: edge(w, s.at ? Date.now() - s.at : 0), s };
}
