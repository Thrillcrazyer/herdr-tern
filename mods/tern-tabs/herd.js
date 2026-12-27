// Herdy, the ram of Herdr's logo, in the colors of Claude Code, Codex or Antigravity: awake it looks left and right, asleep when its work is over.
// The same file is in tern, tern-tabs and tern-pane: a mod has its own files only.
import { div, image, svg } from "gpui-kit";

const AT = "mods/tern/icons/herdy/";
/** Which of the three a program's icon is of, or null: any other program keeps its own. */
export const herdy = (path) => /(?:^icons|\/herdy)\/(claude|codex|antigravity)\.svg$/.exec(path ?? "")?.[1] ?? null;

/** Larger while there is something to see: at work, and done until somebody looked. */
export const grown = (size, status) => (status === "working" || status === "done" ? Math.round(size * 1.3) : size);

const EYES = { working: "work", blocked: "ask", awake: "idle" }, PACE = { claude: 9000, codex: 10200, antigravity: 11400 };
/** `status` is an agent's: "working" has a prompt for eyes, "blocked" large ones, and both look slowly left and right, as "awake" does (no agent's
 *  status: for a list that shows them calm). "done" sleeps with a z going up, "idle" sleeps, any other is awake and still.
 *  Moved natively, without a render. Herdr paints a picture at the size its file says and shrinks that coarsely, so large ones have their own. */
export function herd(who, size, status = null, color = "#ffffff") {
  const big = size > 20 ? "-big" : "", box = () => div().absolute().left(0).top(0).size(size), whole = div().relative().size(size).flex_none();
  if (EYES[status]) {
    // A head that turns: the eyes go further than the face, wool and horns stay.
    const part = (name, ink) => box().child(svg(`${AT}${name}.svg`).size(size).flex_none().text_color(ink)), turn = (el, by) => el.loop("left", { from: -size * by, to: size * by, period: PACE[who] });
    return whole.child(box().child(image(`${AT}${who}-wool${big}.svg`).size(size).flex_none())).child(turn(part("face", "#2b2f36"), 0.03)).child(part("horns", "#f0eee9")).child(turn(part(`eyes-${EYES[status]}`, "#f0eee9"), 0.075));
  }
  const asleep = status === "done" || status === "idle";
  return whole.child(box().child(image(`${AT}${who}${asleep ? "-sleep" : ""}${big}.svg`).size(size).flex_none()))
    .when(status === "done", (e) => e.child(div().absolute().left(size * 0.74).top(0).child(svg(`${AT}zz.svg`).size(Math.max(5, size * 0.36)).flex_none().text_color(color)).loop("top", { from: size * 0.05, to: -size * 0.28, period: 3200 }).loop("opacity", { from: 1, to: 0.15, period: 3200 })));
}
