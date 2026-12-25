// The composer's arrow keys: earlier messages, as in the agents' own terminals. The bridge keeps them
// (bridge/history.mjs); this holds where the person is in the list and the draft they left.
import { keys } from "herdr";

// A bound key is lost to the text field, so each is bound under a context of its own that the composer
// shows only while the key means something else than moving the cursor.
const KEYS = { up: "TernUp", down: "TernDown", escape: "TernEscape", tab: "TernTab" };
export const context = (on) => ["TernComposer", ...Object.keys(KEYS).filter((k) => on[k]).map((k) => KEYS[k])].join(" ");
let bound = null; // the keymap is the app's, not a copy's

/** Again whenever keys.json changed, as Herdr then drops them. Not from `render`: `keys()` takes 10 ms. */
export function bindKeys(cx) {
  const now = JSON.stringify(keys() ?? []);
  if (now === bound) return;
  cx.bind_keys(Object.entries(KEYS).map(([key, name]) => ({ keystroke: key, action: `tern.${key}`, context: `mod == tern > ${name} > Input` })));
  bound = now;
}
/** About how wide a text is, in ems: Hangul, kana and Han are full width. */
const ems = (s) => { let n = 0; for (const c of s) n += c.codePointAt(0) >= 0x1100 ? 1 : 0.6; return n; };
/** Whether the cursor stands on the first / the last row a text is drawn in, `room` ems wide. */
export function edges(text, at, room) {
  const start = text.lastIndexOf("\n", at - 1) + 1, next = text.indexOf("\n", at), row = (s) => Math.floor(ems(s) / Math.max(1, room));
  return {
    first: at === 0 || (start === 0 && row(text.slice(0, at)) === 0),
    last: at === text.length || (next < 0 && row(text.slice(start, at)) === row(text.slice(start))),
  };
}

export class Recall {
  constructor() { this.items = []; this.at = null; this.draft = ""; }
  /** The list as the bridge has it, oldest first. Where the person is in it stays. */
  set(items) { if (this.at == null) this.items = items; }
  add(text) { this.at = null; if (text) this.items = [...this.items.filter((x) => x !== text), text]; }
  /** On an earlier message that wasn't changed since. */
  on(value) { return this.at != null && this.items[this.at] === value; }
  /** The text one step up (-1) or down (1), or null where the list ends. */
  step(by, value) {
    if (!this.on(value)) { if (by > 0) return null; this.at = this.items.length; this.draft = value; }
    const to = this.at + by;
    if (to < 0) return null;
    if (to >= this.items.length) { this.at = null; return by > 0 ? this.draft : null; }
    this.at = to;
    return this.items[to];
  }
  leave() { this.at = null; return this.draft; }
}
