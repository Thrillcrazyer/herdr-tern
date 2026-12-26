// The transcript's rows near what shows; the others stand in as empty room of their height. Laying out
// fifty long messages with every word that comes keeps a processor busy. (Herdr's own lazy lists take no
// buttons in a row, and can't be told to stay at the end.)
import { div } from "gpui-kit";

export const PAD = 16, GAP = 12; // above and below the transcript, and between its rows
const TIGHT = 4;                 // so much closer is a piece of a message to the one before it
const SPARE = 500;               // drawn beyond the edges at least, so a turn of the wheel finds it there
const TIME = 18;                 // ms a draw spends on rows out of sight, to learn their heights

export class Window {
  constructor(scroll) {
    this.scroll = scroll;
    this.heights = new Map(); // key -> height, as last laid out
    this.guess = new Map();   // at another width
    this.drawn = new Set();   // the keys of the last draw
    this.width = 0;
    this.from = this.to = 0;  // what was drawn, in the transcript's own px
    this.unknown = false;     // rows are left whose height is a guess
  }

  /** Is what shows about to leave what is drawn, or are there heights to learn? */
  due() {
    if (this.unknown || (this.stale && Date.now() - this.stale > 250)) return true;
    const top = this.scroll.offset().y, bottom = top + this.scroll.viewport_size().height;
    return (top < this.from + SPARE / 3 && this.from > 0) || (bottom > this.to - SPARE / 3 && this.to < this.total);
  }

  /** `rows`: [{key, make, size?: a guess, tight?: goes on the row above}]. `end`: the draw will scroll to the end; `to`: to the
   *  row with this key, whose place among what is returned is then `at`. */
  draw(rows, { end, width, zoom, to = null }) {
    // Another width, other heights: the old ones do while the edge is dragged, then those out of sight are
    // taken again. The drawn ones told theirs already, and tell nothing when it stays as it was.
    if (width !== this.width) { this.width = width; this.stale = this.heights.size ? Date.now() : null; }
    else if (this.stale && Date.now() - this.stale > 250) {
      this.stale = null;
      for (const [k, h] of this.heights) if (!this.drawn.has(k)) { this.guess.set(k, h); this.heights.delete(k); }
    }
    const known = this.heights, high = rows.map((r) => (known.get(r.key) ?? this.guess.get(r.key) ?? r.size ?? 60) - (r.tight ? TIGHT : 0));
    this.total = high.reduce((a, h) => a + h + GAP, 2 * PAD - GAP);
    const view = this.scroll.viewport_size().height || 900, spare = Math.max(SPARE, view * 0.6);
    const goal = to == null ? -1 : rows.findIndex((r) => r.key === to);
    const top = goal >= 0 ? high.slice(0, goal).reduce((a, h) => a + h + GAP, PAD) - view / 3 : end ? this.total - view : Math.min(this.scroll.offset().y, this.total - view);
    this.from = top - spare;
    this.to = top + view + spare;

    const made = new Array(rows.length);
    const one = (i) => {
      const { key, make, tight } = rows[i];
      made[i] = div().id(`row-${key}`).w_full().flex_none().on_size_change((s) => { known.set(key, s.height / zoom); }).when(tight === true, (e) => e.mt(-TIGHT)).child(make());
    };
    let y = PAD;
    for (let i = 0; i < rows.length; i++) { if (y + high[i] >= this.from && y <= this.to) one(i); y += high[i] + GAP; }
    // Then those never laid out, the nearest to the end first, as far as the time goes.
    const stop = Date.now() + TIME;
    this.unknown = false;
    for (let i = rows.length - 1; i >= 0; i--) if (!made[i] && !known.has(rows[i].key)) { if (Date.now() < stop) one(i); else { this.unknown = true; break; } }
    if (known.size > 2000) { const now = new Set(rows.map((r) => r.key)); for (const k of [...known.keys()]) if (!now.has(k)) known.delete(k); this.guess.clear(); }

    this.drawn = new Set(rows.filter((_, i) => made[i]).map((r) => r.key));

    const out = [];
    this.at = null;
    for (let i = 0, room = -GAP; i <= rows.length; i++) {
      if (i < rows.length && !made[i]) { room += high[i] + GAP; continue; }
      if (room >= 0) out.push(div().h(room).flex_none());
      room = -GAP;
      if (i === goal) this.at = out.length;
      if (i < rows.length) out.push(made[i]);
    }
    return out;
  }
}
