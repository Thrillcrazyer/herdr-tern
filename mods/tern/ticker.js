// The Live record flowing by at the window's foot, from right to left (news.js says what). A strip of parts goes left: one that is out
// of sight is dropped, and a new one with what is known by then comes in at the end. So nothing jumps, and what is new comes in from the
// right. A native `loop` moves it, without a drawing: a `transition` would jump where the system's animations are off. Where the loop is
// nobody says, so a ruler is laid for a moment and read.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, settings, window as win } from "herdr";
import { FAR, HALF, goneBy, halfOf, news, zeroOf } from "./news.js";
import { onLayout } from "./shell.js";
import { plainOf, prefs, theBoard } from "./todo.js";
import * as t9 from "./todos.js";
import { spinner } from "./ui.js";

const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export class Ticker {
  constructor(cx, wanted) {
    this.wanted = wanted; // whether it is on, and there is room
    this.wide = 0; // of what shows
    this.parts = []; // [{n, list, width}], from the left
    this.count = 0;
    this.x = 0; // where the first part is, while the strip rests
    this.from = null; // where it is on the strip that goes left; null: it rests
    this.zero = null; // when the loop's clock began; null: the ruler is laid
    this.half = 0; // of its swing
    this.looks = []; // at the ruler
    this.held = false; // the pointer is on it
    if (!checking()) cx.timer.every(250, (cx) => this.step(cx));
  }

  now() {
    const b = theBoard(); if (!b?.journal) return [];
    return news(b.journal.sessions, { ai: Boolean(prefs().ai), live: (id) => b.live.get(id) });
  }
  part(list) { return { n: ++this.count, list, width: 0 }; }
  place() { return this.from == null ? this.x : this.from - goneBy(this.zero, Date.now()); }
  begin(list) { this.parts = list.length ? [this.part(list), this.part(list)] : []; this.x = 0; this.from = null; }
  rest() { this.x = this.place(); this.from = null; }
  go() { const now = Date.now(); this.half = halfOf(this.zero, now); this.from = this.x + goneBy(this.zero, now); }

  step(cx) {
    if (!this.wanted()) return;
    // Not seen, not moved: after that the clock is read again.
    if (!win()?.visible) { if (this.zero != null) { this.rest(); this.zero = null; this.looks = []; } return; }
    const space = theBoard()?.space ?? null, list = this.now();
    // Another Space, or the first there is to say: from the start.
    if (space !== this.space || !this.parts.length || !list.length) {
      if (space === this.space && !this.parts.length && !list.length) return;
      this.space = space; this.begin(list); return cx.notify();
    }
    if (this.zero == null || this.held) return;
    if (this.from == null) { this.go(); return cx.notify(); }
    let other = false;
    if (halfOf(this.zero, Date.now()) !== this.half) { this.half = halfOf(this.zero, Date.now()); this.from -= FAR; other = true; }
    const [first] = this.parts;
    if (first.width && this.place() < -first.width) { this.from += first.width; this.parts.shift(); other = true; }
    if (this.parts.every((p) => p.width) && this.place() + this.parts.reduce((n, p) => n + p.width, 0) < this.wide + 200) { this.parts.push(this.part(list)); other = true; }
    if (other) cx.notify();
  }

  /** The ruler was seen: twice, a little apart, says where the clock is and which way it goes. */
  measure(px, cx) {
    if (this.zero != null) return;
    const now = Date.now(), [first] = this.looks;
    if (!first) { this.looks.push([now, px]); return; }
    if (now - first[0] < 200) return;
    this.zero = zeroOf(first, [now, px]); this.looks = [];
    cx.notify();
  }

  /** It stands still under the pointer, to be read and clicked. */
  hold(on, cx) {
    if (on === this.held) return;
    this.held = on;
    if (on) this.rest(); else if (this.zero != null && this.parts.length) this.go();
    cx.notify();
  }

  /** Its steps, over the board; without a board on screen its agent. */
  open(id, at) {
    theBoard()?.later((cx) => {
      const b = theBoard(), card = b.followed().find((c) => t9.link(c).id === id); if (!card) return;
      if (!onLayout("todo")) return b.goTo(cx, card);
      if (prefs().folded) b.fold(cx, false);
      b.openFlow(cx, card, at);
    });
  }

  item(t, x, key, names) {
    const color = { working: t.working, needs: t.blocked, error: t.blocked }[x.state] ?? t.done, got = x.state === "needs" ? "Needs you" : x.state === "working" ? "Working" : x.got;
    return h_flex().id(key).h(24).px(8).mr(14).gap(6).flex_none().items_center().rounded(7).cursor_pointer().whitespace_nowrap().hover((s) => s.bg(t.hover)).tooltip(`${names.get(x.id) ?? "Live"}: click for its steps`).on_click(() => this.open(x.id, x.at))
      .child(x.state === "working" ? spinner(color, 10) : div().size(6).flex_none().rounded(3).bg(color))
      .child(div().flex_none().text_color(t.dim).child(clock(x.at))).child(div().flex_none().text_color(t.foreground).child(x.ask))
      .when(Boolean(got), (e) => e.child(div().flex_none().text_color(x.state === "done" ? t.muted : color).child(got)));
  }

  render(t) {
    const zoom = settings()?.zoom ?? 1, box = div().id("ticker").relative().flex_1().min_w(0).h(24).mx(8).overflow_hidden().text_size(11.5)
      .on_size_change((s, cx) => { const w = Math.floor(s.width / zoom); if (w !== this.wide) { this.wide = w; cx.notify(); } });
    if (!this.parts.length || !this.wide) return box;
    const names = new Map((theBoard()?.followed() ?? []).map((c) => [t9.link(c).id, plainOf(c)])), goes = this.from != null, back = this.half % 2 !== 0;
    const loop = (el, property, from, to) => el.loop(property, { from: from * zoom, to: to * zoom, period: 2 * HALF, easing: "linear" }); // it takes real pixels
    if (this.zero == null) box.child(loop(div().id("ticker-ruler").absolute().left(0).top(0).h(1), "width", 0, FAR).on_size_change((s, cx) => this.measure(s.width / zoom, cx)));
    const strip = div().absolute().top(0).left(0).h(24);
    return box.on_hover((on, cx) => this.hold(on, cx)).child((goes ? loop(strip, "left", back ? -FAR : 0, back ? 0 : -FAR) : strip)
      // Each at least as wide as what shows: a short one isn't there twice.
      .child(h_flex().absolute().top(0).h(24).left(goes ? this.from : this.x).children(this.parts.map((p) => h_flex().id(`ticker-part-${p.n}`).flex_none().min_w(this.wide).on_size_change((s) => { p.width = s.width / zoom; })
        .children(p.list.map((x, n) => this.item(t, x, `news-${p.n}-${n}`, names)))))));
  }
}
