// Herdy at a run, seen from the side, where it stands. A sheet for each agent (icons/herdy/<who>-run.svg) has its poses beside each other,
// from the legs under it to stretched, and below them the same the other way. Drawn natively, without a render.
import { div, image } from "gpui-kit";

export const POSES = 5;
const STRIDE = 560, SHARP = 4000, HOP = 0.07; // ms for there and back through the poses; how sudden a change is; how high it hops, of its size

/** A loop that is under 0 for the part `at` of its way, and soon after it beyond `size`: held between the two it is a switch. */
export const flips = (size, at) => ({ from: -size * SHARP * at, to: size * SHARP * (1 - at) });
/** Where on the way each next pose comes: all show for as long. */
export const STEPS = Array.from({ length: POSES - 1 }, (_, i) => (i + 0.5) / (POSES - 1));
/** Left or right: by chance, but the same whenever `key` is drawn. */
export const toLeft = (key) => { let h = 2166136261; for (const c of String(key)) h = Math.imul(h ^ c.codePointAt(0), 16777619); h ^= h >>> 15; return ((h ^ (h >>> 7)) & 1) === 1; };

/** `size`: of one pose. `key`: what it runs for. */
export function gallop(who, size, key) {
  const next = (at) => div().flex_none().h(1).min_w(0).max_w(size).loop("width", { ...flips(size, at), period: STRIDE, easing: "linear" });
  // The sheet stands at its last pose, and what opens before it pushes it on, one by one, to the first. It is up with the legs under it and stretched.
  const sheet = div().absolute().left(-(POSES - 1) * size).top(toLeft(key) ? -size : 0).w(2 * POSES * size).flex().items_start().children(STEPS.map(next)).child(image(`mods/tern/icons/herdy/${who}-run.svg`).w(POSES * size).h(2 * size).flex_none());
  return div().relative().size(size).flex_none().child(div().absolute().left(0).size(size).overflow_hidden().loop("top", { from: -size * HOP, to: size * HOP * 0.4, period: STRIDE / 2 }).child(sheet));
}
