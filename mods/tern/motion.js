// How things move when another one shows, comes or changes place. All of it is drawn by GPUI itself, in Rust: from here comes only where
// something starts and where it belongs, in two drawings, and never a step between. Where the system's animations are off, it is there at once.
import { div } from "gpui-kit";
import { again } from "./herd.js";

export const MOVE = { duration: 200, easing: "ease-out" };
/** For what may be sent elsewhere while it still moves: it goes on from where it is, at the speed it has. */
export const SPRING = { response: 280, damping: 1 };
const RISE = 8, ASIDE = 18, FAR = 240; // px

/** Which way the tabs went: 1 to the right, -1 to the left, 0 to a tab of another Space, or from one that is gone. */
export function wayTo(from, to, spaces) {
  const tabs = spaces.find((s) => s.tabs.some((x) => x.id === to))?.tabs ?? [], a = tabs.findIndex((x) => x.id === from);
  return a < 0 ? 0 : Math.sign(tabs.findIndex((x) => x.id === to) - a);
}

/** Where something that comes starts from: beside its place, on the right (1) or the left (-1), else a little under it. */
export const start = (way) => (way ? { left: way * ASIDE, top: 0 } : { left: 0, top: RISE });

/** `el`, which has an id, on its way from `from` {left, top, faint} to its place: there at once while `waits`, then it goes.
 *  The start is a transition too, of no length: a move begins only from a place that one knew. */
export function move(el, from, waits, delay = 0) {
  const by = waits ? { ...MOVE, duration: 0 } : { ...MOVE, delay }, at = waits ? from : { left: 0, top: 0, faint: 1 };
  return el.relative().left(at.left ?? 0).top(at.top ?? 0).opacity(at.faint ?? 1).transition("left", by).transition("top", by).transition("opacity", by);
}

/** The things of a list, or of any drawing: a new one comes in, and one that has another place goes there. */
export class Moves {
  constructor(name, from = { left: 0, top: -RISE }, delay = 0) { Object.assign(this, { name, from, delay, was: null, ways: new Map(), waits: false }); }

  /** `places`: [key, top, and where it comes from if not from `from`] of each, before they are drawn. At another `scope`, another Space's say, all are there at once.
   *  `again`: all come in anew. */
  look(cx, places, scope = null, again = false) {
    const now = new Map(places.map(([key, top]) => [key, top])), own = new Map(places.map(([key, , from]) => [key, from ?? this.from])), old = this.scope === scope ? this.was : null, ways = new Map();
    this.was = now; this.scope = scope;
    if (!old) { this.ways = ways; return; }
    for (const [key, top] of now) {
      const before = old.get(key);
      // As many as before: an old one with another name, as a to-do whose text was changed.
      if (again || (before === undefined && now.size > old.size)) ways.set(key, { ...own.get(key), faint: 0 });
      else if (before !== undefined && before !== top) ways.set(key, Math.abs(before - top) > FAR ? { ...own.get(key), faint: 0 } : { left: 0, top: before - top });
    }
    if (!ways.size) return;
    this.ways = ways; this.waits = true;
    cx.timer.after(0, (cx) => { this.waits = false; cx.notify(); });
  }

  /** `el`, with an id, as the thing `key`. */
  put(key, el) { const from = this.ways.get(key); return from ? move(el, from, this.waits, this.delay) : el; }
  /** The same for a row that has its own looks: a box around it moves. */
  row(key, el) { return this.put(key, div().id(`${this.name}-${key}`).flex().flex_col().flex_none()).child(el); }
}

/** The ground under a list's chosen row. It goes along with its row, and to another one that is chosen. */
export class Ground {
  constructor(name) { this.name = name; this.n = 0; this.key = null; }
  /** `key`: the chosen row, or null. `top` and `height`: where it is in the list. */
  draw(key, top, height, color) {
    if (key == null) { this.key = null; return div().absolute(); }
    if (this.key == null) this.n++; // another element: nothing to slide from
    this.key = key;
    return div().id(`${this.name}-${this.n}`).absolute().left(0).right(0).top(top).h(height).rounded(7).bg(color).transition("top", MOVE).transition("height", MOVE);
  }
}

const smooth = (v) => (v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) * (1 - v));
/** What `loop` does with a property, for a swing of a pixel or two: its value now in whole `step`s, not under `least`, and the view is drawn
 *  again just when that is another (herd.js: lively). The picture is the same as with a loop, which has the window drawn 30 times a second. */
export function sway(from, to, period, step, least = -Infinity, now = Date.now()) {
  const at = (t) => { const v = (t % period) / period * 2; return Math.round(Math.max(least, from + (to - from) * smooth(v > 1 ? 2 - v : v)) / step) * step; };
  const is = at(now);
  let ms = 20;
  while (ms < period && at(now + ms) === is) ms += 20;
  again(ms);
  return is;
}

/** `el`, `w` by `h` large, shivers for a moment every few seconds and rests between: it wants to be looked at. It swings only for that
 *  moment, and is drawn as it begins and ends (herd.js: lively). */
export function shiver(el, w, h = w) {
  const FAR = 4, LONG = 800, EVERY = 3200, t = Date.now() % EVERY, on = t < LONG; // px, ms, ms
  again(on ? LONG - t : EVERY - t);
  const push = div().flex_none().h(1);
  return div().relative().w(w).h(h).flex_none().child(div().absolute().left(0).top(0).h(h).flex().items_start()
    .child(on ? push.loop("width", { from: 0, to: FAR, period: 120, easing: "linear" }) : push.w(0)).child(div().w(w).h(h).flex().flex_col().flex_none().child(el)));
}
