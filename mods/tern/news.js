// What flows by at the window's foot (ticker.js): the latest turns of the Space's record, and where the strip is. Nothing here is drawn.
import { askOf, entries, gotOf } from "./journal.js";

export const MOST = 12, SPEED = 40, HALF = 3_600_000, FAR = SPEED * HALF / 1000; // turns that flow by; px a second; ms until the native loop turns round, and how far it is by then
const DAY = 24 * 3_600_000, cut = (s, n) => { const x = [...String(s ?? "").replace(/\*\*|`+/g, "").replace(/\s+/g, " ").trim()]; return x.length > n ? `${x.slice(0, n - 1).join("")}…` : x.join(""); };

/** The latest first: [{id, at, state, ask, got}], of the last day. `live`: how a session is now. */
export function news(sessions, { ai = false, live = () => null, now = Date.now(), most = MOST } = {}) {
  return entries(sessions ?? {}).filter(({ turn: x }) => !x.old && x.ask && (x.state === "working" || now - (x.till ?? x.at) < DAY)).slice(0, most).map(({ id, turn: x }) => {
    const works = x.state === "working", state = works && live(id) === "needs" ? "needs" : x.state;
    return { id, at: x.at, state, ask: cut(askOf(x, ai && !works), 60), got: works ? "" : cut(gotOf(x, ai), 90) };
  });
}

// Herdr moves the strip with a `loop`, which swings there and back by a clock of its own: `zero` is when that began. On its way back the loop
// is turned round (Ticker.render), so the strip goes left in both halves and starts over once in each.
/** When the clock began, from two looks at a ruler that the same clock makes longer and shorter: [ms, px] each. */
export const zeroOf = ([, a], [at, b]) => at - (b >= a ? b : 2 * FAR - b) / SPEED * 1000;
export const halfOf = (zero, now) => Math.floor((now - zero) / HALF);
/** How far left it is. */
export const goneBy = (zero, now) => ((((now - zero) % HALF) + HALF) % HALF) / 1000 * SPEED;
