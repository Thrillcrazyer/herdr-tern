// What stands between Herdr and a face. Herdr renders every mod again whenever anything changes anywhere, and
// building a face takes 3 to 7 ms of the one thread that also draws and hears the keys. A face that can say what
// it reads is a view of its own: its last drawing is kept, and another is made only when that is different.
// A face can have:
//   reads()     what it shows of Herdr's, as text: the same text, the same drawing. Without it, it is always drawn.
//   onScreen()  whether it shows: it comes in with a short move (motion.js), as each does when it is new.
//   topic()     what it is about (a Space, a computer): at another one it comes in again, and
//   wake(cx)    is called at once, so it needn't wait for its next look.
//   aside       it stands in the sidebar (asSide): it comes from the left with it, and when that folds or unfolds.
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, focused, layout, panes, settings, spaces, theme } from "herdr";
import { lively } from "./herd.js";
import { move, start, wayTo } from "./motion.js";
import { BAR, sliding, step } from "./slide.js";

const FAINT = 0.25;
let tab = null, way = 0; // the tab that shows, and which way it was gone to
let opened = 0, beside = null; // when the panel at the right was opened, and whether it is
const seen = new Set(); // the shells whose face shows
/** A face that doesn't know its pane yet is being made: it shows. */
const shows = (f) => (f.onScreen?.() ?? true) || Boolean(f.inTab && !f.pane);
function node(id, at = layout()) { return !at || typeof at !== "object" ? null : at.id === id ? at : (at.children ?? []).reduce((found, c) => found ?? node(id, c), null); }
/** Every shell asks, as those on screen are rendered at any change. One that is hidden isn't rendered any more and can't tell that
 *  it went, so the others see to that; and the way is known before a face in the new tab comes. */
function follow(me) {
  for (const s of seen) if (s !== me && !shows(s.face)) { s.shown = false; seen.delete(s); }
  const panel = node("panel"), open = Boolean(panel && !panel.hidden && !node("panel-body")?.hidden);
  if (open && beside === false) opened = Date.now();
  beside = open;
  const now = focused()?.tab ?? null;
  if (!now || now === tab) return;
  way = tab ? wayTo(tab, now, spaces()) : 0;
  tab = now;
}

const born = new Map(); // number -> {Face, p, shell}: a nested view gets plain props only
let count = 0;

class Body extends View {
  init({ n }, cx) { const { Face, p, shell } = born.get(n); born.delete(n); this.face = shell.face = new Face(p, cx); }
  render(cx) { return lively(this, cx, () => this.face.render(cx)); }
}

/** The colors and sizes every face goes by. */
const look = () => { const s = settings() ?? {}; return JSON.stringify([theme(), s.zoom, s.dark, s.font_family, s.font_size, s.ui_font_size]); };

export class Shell {
  constructor(Face, p, cx) {
    this.face = this.body = null;
    this.view = p?.view;
    this.card = ["live", "search", "machines", "files"].includes(p?.view) ? "top" : p?.view === "git" && p.at === "files" ? "foot" : null; // a part of the panel at the right
    if (!Face.prototype.reads) { this.face = new Face(p, cx); return; }
    born.set(++count, { Face, p, shell: this });
    this.body = cx.new(Body, { n: count });
  }

  render(cx) {
    const f = this.face;
    if (f) { if (this.body) this.compare(f, cx); this.watch(f, cx); }
    // Only this layer changes while it fades, natively.
    const drawn = move(div().id("tern-shell").size_full(), { ...this.from, faint: FAINT }, Boolean(this.from)).child(this.body ?? lively(this, cx, () => f.render(cx)));
    return this.card ? this.inPanel(drawn, cx) : div().size_full().overflow_hidden().child(drawn);
  }

  /** The panel's ground, and the Todo shelf on its way over it (slide.js). Under Files is Git, the lower part of the same card, which stays. */
  inPanel(drawn, cx) {
    const t = theme(), top = this.card === "top", whole = top && (this.view !== "files" || node("files-git")?.hidden !== false), way = top ? step(this, cx, node("tern-shelf")?.size?.px ?? null) : null;
    // The room the shelf takes, with the shelf in it, and under it the card: one height moves both.
    return v_flex().size_full().overflow_hidden()
      .when(Boolean(way), (e) => e.child(div().id("shelf-room").relative().w_full().flex_none().h(way.at - BAR).child(way.s.ghost())))
      .child(div().id("panel-card").w_full().flex_1().min_h(0).overflow_hidden().bg(t.background).when(top, (e) => e.rounded_t(12)).when(whole || !top, (e) => e.rounded_b(12)).child(drawn));
  }

  compare(f, cx) {
    const now = look() + f.reads() + (this.card ? sliding()?.n ?? "" : "");
    if (now === this.was) return;
    this.was = now;
    if (this.due) return;
    this.due = true; // a view can't be told while another is drawn
    cx.timer.after(0, (cx) => { this.due = false; cx.notify(this.body); });
  }

  watch(f, cx) {
    follow(this);
    const shown = shows(f), topic = f.topic?.() ?? null, other = this.topic !== undefined && this.topic !== topic;
    const first = !this.been, comes = shown && (other || !this.shown);
    this.shown = shown;
    this.been ||= shown;
    if (f.onScreen && shown) seen.add(this); else seen.delete(this);
    this.topic = topic;
    if (checking()) return;
    if (other && f.wake) cx.timer.after(0, (cx) => f.wake(cx));
    if (!comes) return;
    this.from = start(this.side(f, first));
    cx.timer.after(0, (cx) => { this.from = null; cx.notify(); });
  }

  /** Where it comes from: a new pane from the right when it is beside others, one of another tab from that tab's side, the panel's from
   *  the right as the panel opens, the sidebar's from the left; and else from below. */
  side(f, first) {
    if (f.aside) return -1;
    if (f.inTab) { const here = focused()?.tab; return !first ? way : panes().filter((p) => p.tab === here).length > 1 ? 1 : 0; }
    return f.onScreen && Date.now() - opened < 300 ? 1 : 0;
  }
}

/** For a face of the sidebar: it shows with it, and is another as a rail. */
export function asSide(Face) {
  const shape = () => { const n = node("sidebar"); return !n ? "own" : n.hidden ? null : (n.size?.px ?? 268) < 160 ? "rail" : "full"; };
  Object.assign(Face.prototype, { aside: true, onScreen: () => shape() !== null, topic: shape });
}

/** Whether the tab with `face.pane` is the one that shows. The panes are asked for only when another tab does. */
export function inTab(face, focused, panes) {
  const tab = focused()?.tab;
  face.inTab = true;
  if (tab !== face.tabNow || !face.tabMine) { face.tabNow = tab; face.tabMine = face.pane ? panes().find((p) => p.pane === face.pane)?.tab ?? null : null; }
  return Boolean(tab) && face.tabMine === tab;
}

/** Whether the layout's block with this view is on screen: not hidden, and the one its stack shows. */
export function onLayout(view, node = layout()) {
  if (!node || typeof node !== "object" || node.hidden) return false;
  if (node.content?.mod === "tern" && node.content.props?.view === view) return true;
  return (node.children ?? []).some((c) => (node.type !== "stack" || node.active === c.id) && onLayout(view, c));
}
