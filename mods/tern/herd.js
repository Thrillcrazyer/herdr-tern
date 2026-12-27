// Herdy, the ram of Herdr's logo, in the colors of Claude Code, Codex or Antigravity: awake it looks about, asleep when its work is over.
// The same file is in tern, tern-tabs and tern-pane: a mod has its own files only.
import { div, image, svg } from "gpui-kit";

const AT = "mods/tern/icons/herdy/";
/** Which of the three a program's icon is of, or null: any other program keeps its own. */
export const herdy = (path) => /(?:^icons|\/herdy)\/(claude|codex|antigravity)\.svg$/.exec(path ?? "")?.[1] ?? null;

/** Larger while there is something to see: at work, and done until somebody looked. */
export const grown = (size, status) => (status === "working" || status === "done" ? Math.round(size * 1.3) : size);

/** `el`, `size` large, rests in the middle and glances aside now and then: `x` and `y` px far, about 0.45 s out, a second there, 0.45 s back.
 *  Left comes at the start of each `period` and right in its middle, up and down likewise in two thirds of it: so some glances are aslant.
 *  A loop can't rest by itself. Here it drives the width (or height) of a spacer before `el` far beyond what the spacer may have, and
 *  only the bit between 0 and its most is seen. Drawn natively, without a render. */
export function glance(el, size, x, y, period) {
  const OUT = 450, STAY = 500;
  const spacer = (across, by, ms, late) => {
    const top = by * (1 + STAY / OUT), low = top - (by / OUT) * (ms / 2), [from, to] = late ? [low, top] : [by - top, by - low], s = div().flex_none();
    return across ? s.min_w(0).max_w(by).h(1).loop("width", { from, to, period: ms, easing: "linear" }) : s.min_h(0).max_h(by).w(1).loop("height", { from, to, period: ms, easing: "linear" });
  };
  const wide = Math.round(period), high = Math.round(period * 2 / 3);
  return div().absolute().left(-x).top(-y).w(size + 2 * x).h(size + 2 * y).flex().flex_col().items_start().child(spacer(false, y, high, false)).child(spacer(false, y, high, true))
    .child(div().flex().flex_none().items_start().child(spacer(true, x, wide, false)).child(spacer(true, x, wide, true)).child(div().relative().flex_none().size(size).child(el)));
}

const EYES = { working: "work", blocked: "ask", awake: "idle" }, PACE = { claude: 21000, codex: 24000, antigravity: 27000 };
/** `status` is an agent's: "working" has a prompt for eyes, "blocked" large ones, and both look about now and then, as "awake" does (no agent's
 *  status: for a list that shows them calm). "done" sleeps with a z going up, "idle" sleeps, any other is awake and still.
 *  Moved natively, without a render. Herdr paints a picture at the size its file says and shrinks that coarsely, so large ones have their own. */
export function herd(who, size, status = null, color = "#ffffff") {
  const big = size > 20 ? "-big" : "", box = () => div().absolute().left(0).top(0).size(size), whole = div().relative().size(size).flex_none();
  if (EYES[status]) {
    // A head that turns: the eyes go further than the face, wool and horns stay.
    const part = (name, ink) => box().child(svg(`${AT}${name}.svg`).size(size).flex_none().text_color(ink)), turn = (el, by) => glance(el, size, size * by, size * by * 0.75, PACE[who]);
    return whole.child(box().child(image(`${AT}${who}-wool${big}.svg`).size(size).flex_none())).child(turn(part("face", "#2b2f36"), 0.03)).child(part("horns", "#f0eee9")).child(turn(part(`eyes-${EYES[status]}`, "#f0eee9"), 0.075));
  }
  const asleep = status === "done" || status === "idle";
  return whole.child(box().child(image(`${AT}${who}${asleep ? "-sleep" : ""}${big}.svg`).size(size).flex_none()))
    .when(status === "done", (e) => e.child(div().absolute().left(size * 0.74).top(0).child(svg(`${AT}zz.svg`).size(Math.max(5, size * 0.36)).flex_none().text_color(color)).loop("top", { from: size * 0.05, to: -size * 0.28, period: 3200 }).loop("opacity", { from: 1, to: 0.15, period: 3200 })));
}
