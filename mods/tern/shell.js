// What stands between Herdr and a face. Herdr renders every mod again whenever anything changes anywhere, and
// building a face takes 3 to 7 ms of the one thread that also draws and hears the keys. A face that can say what
// it reads is a view of its own: its last drawing is kept, and another is made only when that is different.
// A face can have:
//   reads()     what it shows of Herdr's, as text: the same text, the same drawing. Without it, it is always drawn.
//   onScreen()  whether it shows: it fades in when it comes.
//   topic()     what it is about (a Space, a computer): at another one it fades, and
//   wake(cx)    is called at once, so it needn't wait for its next look.
import { View, div } from "gpui-kit";
import { checking, layout, settings, theme } from "herdr";

const FADE = { duration: 150, easing: "ease-out" }, FAINT = 0.25;
const born = new Map(); // number -> {Face, p, shell}: a nested view gets plain props only
let count = 0;

class Body extends View {
  init({ n }, cx) { const { Face, p, shell } = born.get(n); born.delete(n); this.face = shell.face = new Face(p, cx); }
  render(cx) { return this.face.render(cx); }
}

/** The colors and sizes every face goes by. */
const look = () => { const s = settings() ?? {}; return JSON.stringify([theme(), s.zoom, s.dark, s.font_family, s.font_size, s.ui_font_size]); };

export class Shell {
  constructor(Face, p, cx) {
    this.face = this.body = null;
    if (!Face.prototype.reads) { this.face = new Face(p, cx); return; }
    born.set(++count, { Face, p, shell: this });
    this.body = cx.new(Body, { n: count });
  }

  render(cx) {
    const f = this.face;
    if (f) { if (this.body) this.compare(f, cx); this.watch(f, cx); }
    // Only this layer changes while it fades, natively.
    return div().id("tern-shell").size_full().opacity(this.faint ? FAINT : 1).when(!this.faint, (e) => e.transition("opacity", FADE)).child(this.body ?? f.render(cx));
  }

  compare(f, cx) {
    const now = look() + f.reads();
    if (now === this.was) return;
    this.was = now;
    if (this.due) return;
    this.due = true; // a view can't be told while another is drawn
    cx.timer.after(0, (cx) => { this.due = false; cx.notify(this.body); });
  }

  watch(f, cx) {
    const shown = f.onScreen?.() ?? true, topic = f.topic?.() ?? null, other = this.topic !== undefined && this.topic !== topic;
    const comes = shown && (other || (f.onScreen && !this.shown));
    this.shown = shown;
    this.topic = topic;
    if (checking()) return;
    if (other && f.wake) cx.timer.after(0, (cx) => f.wake(cx));
    if (!comes) return;
    this.faint = true;
    cx.timer.after(0, (cx) => { this.faint = false; cx.notify(); });
  }
}

/** Whether the tab with `face.pane` is the one that shows. The panes are asked for only when another tab does. */
export function inTab(face, focused, panes) {
  const tab = focused()?.tab;
  if (tab !== face.tabNow || !face.tabMine) { face.tabNow = tab; face.tabMine = face.pane ? panes().find((p) => p.pane === face.pane)?.tab ?? null : null; }
  return Boolean(tab) && face.tabMine === tab;
}

/** Whether the layout's block with this view is on screen: not hidden, and the one its stack shows. */
export function onLayout(view, node = layout()) {
  if (!node || typeof node !== "object" || node.hidden) return false;
  if (node.content?.mod === "tern" && node.content.props?.view === view) return true;
  return (node.children ?? []).some((c) => (node.type !== "stack" || node.active === c.id) && onLayout(view, c));
}
