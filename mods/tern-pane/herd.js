// Herdy, the ram of Herdr's logo, in the colors of Claude Code, Codex or Antigravity: awake it looks about, asleep when its work is over.
// The same file is in tern, tern-tabs and tern-pane: a mod has its own files only.
import { div, image, svg } from "gpui-kit";
import { checking } from "herdr";

const AT = "mods/tern/icons/herdy/";
/** Which of the three a program's icon is of, or null: any other program keeps its own. */
export const herdy = (path) => /(?:^icons|\/herdy)\/(claude|codex|antigravity)\.svg$/.exec(path ?? "")?.[1] ?? null;

/** Larger while there is something to see: at work, and done until somebody looked. */
export const grown = (size, status) => (status === "working" || status === "done" ? Math.round(size * 1.3) : size);

export const SMALL = 32; // px: up to this size what moves in a head moves a pixel or two
const OUT = 450, STAY = 1000; // ms on the way aside, and there
let next = Infinity; // in how many ms something drawn since `lively` began has to be drawn again
/** What is being drawn looks different in `ms`. */
export const again = (ms) => { next = Math.min(next, ms); };

/** Where a glance goes: -1 at the start of each `period`, 1 from its middle, and 0 between; and in how many ms that changes. */
export function facing(period, now = Date.now()) {
  const half = period / 2, at = now % period, t = at % half, look = OUT + STAY;
  return t < look ? [at < half ? -1 : 1, look - t] : [0, half - t];
}

/** `el`, `size` large, rests in the middle and glances aside now and then: `x` and `y` px far, about 0.45 s out, a second there, 0.45 s back.
 *  Left comes at the start of each `period` and right in its middle, up and down likewise in two thirds of it: so some glances are aslant.
 *  Its place is drawn when it changes: a loop that only seems to rest has the whole window drawn 30 times a second. The way there is native,
 *  but for one as short as a pixel or two there is nothing to see on it. */
export function glance(el, size, x, y, period) {
  const [side, a] = facing(period), [up, b] = facing(period * 2 / 3), go = { duration: OUT, easing: "linear" };
  again(Math.min(a, b));
  return div().id(`glance ${size} ${x} ${y} ${period}`).absolute().size(size).left(x * side).top(y * up).when(size > SMALL, (e) => e.transition("left", go).transition("top", go)).child(el);
}

const due = new WeakMap(); // view -> {at, task}
/** What `draw` gives, for `view`'s render; and the view is drawn again when a head in it turns. Every view that draws Herdy needs it. */
export function lively(view, cx, draw) {
  next = Infinity;
  const el = draw(), now = Date.now(), at = now + next, was = due.get(view);
  if (next === Infinity || checking() || (was && was.at <= at && was.at > now - 1000)) return el;
  was?.task.cancel();
  due.set(view, { at, task: cx.timer.after(next + 10, (cx) => { due.delete(view); cx.notify(); }) });
  return el;
}

const EYES = { working: "work", blocked: "ask", awake: "idle" }, PACE = { claude: 21000, codex: 24000, antigravity: 27000 };
/** `status` is an agent's: "working" has a prompt for eyes, "blocked" large ones, and both look about now and then, as "awake" does (no agent's
 *  status: for a list that shows them calm). "done" sleeps with a z going up, "idle" sleeps, any other is awake and still.
 *  Herdr paints a picture at the size its file says and shrinks that coarsely, so large ones have their own. */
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
