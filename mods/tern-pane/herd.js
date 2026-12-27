// Herdy, the ram of Herdr's logo, in the colors of Claude Code, Codex or Antigravity: awake, hopping at work, asleep when its work is over.
// The same file is in tern, tern-tabs and tern-pane: a mod has its own files only.
import { div, image, svg } from "gpui-kit";

const AT = "mods/tern/icons/herdy/";
/** Which of the three a program's icon is of, or null: any other program keeps its own. */
export const herdy = (path) => /(?:^icons|\/herdy)\/(claude|codex|antigravity)\.svg$/.exec(path ?? "")?.[1] ?? null;

/** Larger while there is something to see: at work, and done until somebody looked. */
export const grown = (size, status) => (status === "working" || status === "done" ? Math.round(size * 1.3) : size);

const HOW = { working: "-work", blocked: "-ask" };
/** `status` is an agent's: "working" hops with a prompt for eyes, "blocked" looks at you with large ones, "done" sleeps with a z going up, "idle" sleeps still, any other is awake.
 *  Moved natively, without a render. Herdr paints a picture at the size its file says and shrinks that coarsely, so large ones have their own. */
export function herd(who, size, status = null, color = "#ffffff") {
  const asleep = status === "done" || status === "idle", rise = Math.max(1, size * 0.09);
  const ram = div().absolute().left(0).top(0).size(size).child(image(`${AT}${who}${asleep ? "-sleep" : HOW[status] ?? ""}${size > 20 ? "-big" : ""}.svg`).size(size).flex_none());
  return div().relative().size(size).flex_none()
    .child(status === "working" ? ram.loop("top", { from: rise * 0.6, to: -rise, period: 640 }) : status === "done" ? ram.loop("top", { from: rise * 0.5, to: 0, period: 3200 }) : ram)
    .when(status === "done", (e) => e.child(div().absolute().left(size * 0.74).top(0).child(svg(`${AT}zz.svg`).size(Math.max(5, size * 0.36)).flex_none().text_color(color)).loop("top", { from: size * 0.05, to: -size * 0.28, period: 3200 }).loop("opacity", { from: 1, to: 0.15, period: 3200 })));
}
