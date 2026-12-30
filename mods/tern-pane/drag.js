// A pane is dragged by its header: on another pane of the tab the two change places; a tab (tern-tabs) and a Space (tern) see to
// themselves what is let go on them. A header knows only its own place, so each says it here, and which one is meant is reckoned from all.
import { panes, run, setShared, shared, spaces } from "herdr";

const DRAG = "tern.drag", FAR = 6, FOOT = 40; // px: the way that makes a press a drag, and the bar at the window's foot
const boxes = new Map(); // pane -> its header {x, y, width, height}
let drag = null; // {pane, over}

/** The pane at `at`: under the header, among `list`, that is nearest above. */
export function under(at, list, tall) {
  if (at.y > tall - FOOT) return null;
  return list.filter((b) => at.x >= b.x && at.x < b.x + b.width && at.y >= b.y).sort((a, b) => b.y - a.y)[0]?.pane ?? null;
}

export class Drag {
  constructor(pane) { this.pane = pane; this.from = null; this.was = null; }
  get on() { return drag?.pane === this.pane; }
  get over() { return Boolean(drag) && drag.over === this.pane && drag.pane !== this.pane; }

  press(e) { this.from = e.position; }
  move(e, cx) {
    if (e.bounds) boxes.set(this.pane, e.bounds);
    if (e.pressed_button !== "left") { this.from = null; if (drag) this.end(); } // let go outside the window, or its pane is gone
    else if (this.from && !drag && Math.hypot(e.position.x - this.from.x, e.position.y - this.from.y) > FAR) {
      const tab = panes().find((p) => p.pane === this.pane)?.tab;
      drag = { pane: this.pane, over: null };
      setShared(DRAG, { pane: this.pane, machine: spaces().find((s) => s.tabs.some((x) => x.id === tab))?.machine ?? null });
    }
    if (this.on) {
      const all = panes(), tab = all.find((p) => p.pane === this.pane)?.tab, here = all.filter((p) => p.tab === tab && !p.zoomed && boxes.has(p.pane));
      drag.over = under(e.position, here.map((p) => ({ pane: p.pane, ...plain(boxes.get(p.pane)) })), globalThis.window.viewport_size().height);
    }
    const now = `${this.on} ${this.over}`;
    if (now !== this.was) { this.was = now; cx.notify(); }
  }
  up(cx) {
    this.from = null;
    if (!this.on) return;
    if (drag.over && drag.over !== this.pane) run("pane.swap", { pane: this.pane, target: drag.over });
    cx.timer.after(50, (cx) => { this.end(); cx.notify(); }); // what it was let go on reads it still
  }
  end() { drag = null; if (shared(DRAG)) setShared(DRAG, null); }
}
const plain = ({ x, y, width, height }) => ({ x, y, width, height });
