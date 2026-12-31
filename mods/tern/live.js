// The Live panel at the right: what the person asked the agents and chats of the Space that is shown, from the top down as time
// goes, the latest at the bottom, where it opens (journal.js). The board (todo.js) follows the sessions, keeps the record and has it summed up, also while this is
// closed; here it is only drawn, and what is clicked is done by the board.
import { PathBuilder, div } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { checking, focused, settings, window as win } from "herdr";
import { AGENTS, agentOf, isThere, openChats, present } from "./api.js";
import { gallop } from "./gallop.js";
import { herdy } from "./herd.js";
import * as jr from "./journal.js";
import { forShort, labelOf, lightest, modelsOn, split, unread } from "./models.js";
import { onLayout } from "./shell.js";
import { BAR, sliding } from "./slide.js";
import { HUES, bright, plainOf, plainly, prefs, save, theBoard } from "./todo.js";
import * as t9 from "./todos.js";
import { button, duration, glyph, iconButton, mark, sideTheme, spinner, tint } from "./ui.js";

const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const zoomOf = () => settings()?.zoom ?? 1;
/** How long, in short: under a minute the seconds, else no seconds. */
const ago = (ms) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : duration(ms).replace(/ \d+s$/, ""));
/** `ink` as it looks on `ground` when it is faint, but not see-through: where lines cross nothing shows twice. */
const faint = (ink, ground, k = 0.38) => { const n = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), a = n(ink), b = n(ground); return `#${a.map((v, i) => Math.round(v * k + b[i] * (1 - k)).toString(16).padStart(2, "0")).join("")}`; };
const LINE_W = 4, TURN = 9, DOT = 12; // how thick a session's line is, how round it turns, and how large a turn's dot is
// The sessions' colors after the accent, on a dark theme and on a light one: the categories' first, then more for when there are many sessions.
// None is the orange of what is at work or the red of what needs you.
const INKS = [...HUES, ["#a3e635", "#4d7c0f"], ["#38bdf8", "#0369a1"], ["#94a3b8", "#475569"], ["#34d399", "#047857"], ["#818cf8", "#3730a3"]];
const strokes = new Map(); // "x,to,y,down" -> its line
/** One stroke: from the dot at `to` across to the line at `x`, round, and down to `down`. */
function stroke(x, to, y, down) {
  const id = `${x},${to},${y},${down}`;
  if (!strokes.has(id)) { if (strokes.size > 400) strokes.clear(); strokes.set(id, PathBuilder.stroke(LINE_W).move_to(to, y).line_to(x + TURN, y).curve_to(x, y + TURN, x, y).line_to(x, Math.max(down, y + TURN + 1)).build()); }
  return strokes.get(id);
}
/** A drawn line's round end, and a plain line down: as paths too, since a box is moved to whole pixels and would stand beside the stroke. */
function cap(x, y) {
  const id = `o${x},${y}`, k = LINE_W / 2;
  if (!strokes.has(id)) strokes.set(id, PathBuilder.fill().move_to(x - k, y).arc_to(k, k, 0, false, true, x + k, y).arc_to(k, k, 0, false, true, x - k, y).close().build());
  return strokes.get(id);
}
function thread(x, from, to) {
  const id = `|${x},${from},${to}`;
  if (!strokes.has(id)) strokes.set(id, PathBuilder.stroke(1.5).move_to(x, from).line_to(x, to).build());
  return strokes.get(id);
}
const LEFT = 12, LINE = 17; // before the first line of a session; how high a line of a request is
const HEAD = 26, HERDY = 24, RUNS = 32; // how high a turn's head is with its agent in it, how large that one is, and at a run

export class LiveView {
  constructor(_p, cx) {
    this.width = 368;
    this.menu = null; // "models": the list of who sums up; "wipe": asks before the record goes
    this.most = null; // how many turns show, once the person wanted more
    this.written = new Map(); // what stands for a turn: {ask, n, since, waits}, since when it is being written
    this.count = 0; // of what was written out
    this.drawn = null; // the Space that was drawn last
    this.frame = 0;
    this.along = ScrollHandle.new();
    this.latest = null; // the turn at the end when it was drawn last
    this.pinned = true; // it stays at the end, whatever is added, until the person scrolls up
    this.marked = null; // {spot, at, place}: the turn of the chosen pane, since when, and where it was when it was brought into sight
    this.was = null; // {y, high}: where it was scrolled to when that was last looked at
    if (checking()) return;
    // The board tells nobody when it has read something.
    cx.timer.every(500, (cx) => { if (!win()?.visible || !this.onScreen()) return; const now = this.facts(); if (now !== this.had) { this.had = now; cx.notify(); } });
    cx.timer.every(150, (cx) => { if (win()?.visible && this.onScreen()) this.pin(cx); });
  }

  isAtEnd() { const o = this.along; return o.offset().y + o.viewport_size().height >= o.content_size().height - 24; }
  /** Holds it at the end. Only the person scrolls up while nothing changes its height: that lets go, and coming back to the end holds it again. */
  pin(cx) {
    const y = this.along.offset().y, high = this.along.content_size().height, was = this.was; this.was = { y, high };
    if (this.isAtEnd()) this.pinned = true;
    else if (was && was.high === high && y < was.y - 1) this.pinned = false;
    else if (this.pinned) { this.along.scroll_to_item(this.endAt ?? 1); this.frame++; cx.notify(); }
  }
  /** The list in its room. While the Todo shelf slides over it (slide.js) it is as high as it is without the shelf and stands on the lower edge: so only
   *  its room gets smaller or larger, and what is read stays where it is. */
  held(list) {
    const s = sliding();
    if (!s && this.roomNow) { this.room = this.roomNow; this.roomNow = null; }
    if (s && this.heldFor !== s.n) { this.heldFor = s.n; this.heldHigh = (this.room ?? 0) + (s.folded ? s.high - BAR : 0); }
    return div().id("live-room").relative().flex_1().min_h(0).overflow_hidden().on_size_change((z) => { if (sliding()) this.roomNow = z.height / zoomOf(); else { this.room = z.height / zoomOf(); this.roomNow = null; } })
      .child(v_flex().absolute().left(0).right(0).bottom(0).when(Boolean(s), (e) => e.h(this.heldHigh)).when(!s, (e) => e.h_full()).child(list.flex_1().min_h(0)));
  }
  /** Each time it is opened it shows the end. */
  onScreen() { const on = onLayout("live"); if (on && !this.open) { this.pinned = true; this.was = this.latest = this.marked = null; } this.open = on; return on; }
  topic() { return theBoard()?.space ?? null; }
  wake(cx) { this.menu = this.most = null; cx.notify(); }
  facts() {
    const b = theBoard(); if (!b) return "";
    const { ai, sum, hideDone } = prefs(), end = b.board.lanes[t9.doneLane(b.board)].cards;
    return JSON.stringify([b.space, b.journal?.sessions, b.followed().map((c) => [t9.link(c).id, plainOf(c), b.live.get(t9.link(c).id), end.includes(c)]), [...b.summing], b.sumFailed, b.tracking(), ai, sum, hideDone, Math.floor(Date.now() / 60_000)]);
  }
  /** The pane that has the keyboard: its terminal, or the chat in it. */
  chosen() { const f = focused(); return !f?.pane ? null : { tab: f.tab, terminal: f.terminal, chat: f.terminal ? null : openChats().find((c) => c.pane === f.pane)?.key ?? null }; }
  reads() { return this.onScreen() ? `${this.facts()}|${JSON.stringify(this.chosen())}|${this.menu}|${this.most}|${this.frame}|${this.width}|${this.menu ? JSON.stringify(modelsOn(null)) : ""}` : ""; }

  setAi(cx, ai) { const b = theBoard(); if (b) b.setAi(cx, ai); cx.notify(); }

  /** What stands for a turn, in its lines. A new request is written out as it was put, and so is its title once it takes that one's place:
   *  each line is uncovered from the left, by GPUI itself. Here it is drawn only twice for that: covered, and on its way. */
  write(cx, key, ask, text, fresh, cells, room) {
    let w = this.written.get(key);
    if (w?.ask !== ask) {
      const goes = Boolean(w || fresh);
      this.written.set(key, w = { ask, n: ++this.count, since: goes ? Date.now() : 0, waits: goes });
      if (goes) { const mine = w; cx.timer.after(0, (cx) => { mine.waits = false; mine.since = Date.now(); cx.notify(); }); }
    }
    if (!w.since) return text;
    const { lines, take, end } = jr.writing(text, cells);
    if (!w.waits && Date.now() - w.since > end + 100) { w.since = 0; return text; }
    return v_flex().children(lines.map((l, i) => div().id(`ink-${w.n}-${i}`).h(LINE).flex_none().overflow_hidden().w(w.waits ? 0 : room)
      .transition("width", w.waits ? { duration: 0 } : { duration: take, delay: l.delay, easing: "linear" }).child(div().w(room).whitespace_nowrap().child(l.text))));
  }

  /** A turn's steps show over the board; without a board on screen its agent does. */
  look(card, at) {
    theBoard()?.later((cx) => { const b = theBoard(); if (!onLayout("todo")) return b.goTo(cx, card); if (prefs().folded) b.fold(cx, false); b.openFlow(cx, card, at); });
  }

  render(cx) {
    const t = sideTheme(), b = theBoard(), root = v_flex().id("tern-live").size_full().text_size(12).text_color(t.foreground).on_size_change((s, cx) => { const w = Math.round(s.width / zoomOf()); if (w !== this.width) { this.width = w; cx.notify(); } });
    if (!b) return root;
    const all = b.followed(), cards = new Map(all.map((c) => [t9.link(c).id, c])), on = b.tracking(), states = all.map((c) => b.live.get(t9.link(c).id)), works = states.filter((x) => x === "working").length, needs = states.filter((x) => x === "needs").length;
    const { ai: ai_, sum: sum_, hideDone } = prefs(), ai = Boolean(ai_), sum = split(sum_ || lightest(modelsOn(null)), "claude"), name = labelOf(modelsOn(null), sum.agent, sum.model).name || agentOf(sum.agent).short, bad = ai && b.sumFailed;
    const count = (ink, n, sign, tip) => h_flex().id(`live-n-${tip}`).gap(4).flex_none().items_center().text_size(11).text_color(ink).tooltip(`${n} ${tip}`).child(sign).child(String(n));
    root.child(h_flex().h(36).flex_none().pl(14).pr(8).gap(8).items_center().child(div().flex_none().text_size(12.5).font_semibold().child("Live"))
      .when(works > 0, (e) => e.child(count(t.working, works, spinner(t.working, 10), "at work"))).when(needs > 0, (e) => e.child(count(t.blocked, needs, div().size(7).rounded(4).bg(t.blocked), "waiting for you"))).child(div().flex_1())
      .when(all.length > 0, (e) => e.child(this.aiSwitch(t, { sum, name, ai, bad, on: this.menu === "models", room: this.width })))
      .child(iconButton(t, "live-track", "agents", on ? "The agents and chats of this Space are followed. Click: they aren't" : "The agents and chats of this Space aren't followed. Click: they are", (cx) => { b.setTracking(!on); cx.notify(); }, { on }).size(24))
      .when(all.length > 0, (e) => e.child(iconButton(t, "live-wipe", "trash", "Delete this record. Its sessions don't come back", (cx) => { this.menu = this.menu === "wipe" ? null : "wipe"; cx.notify(); }, { on: this.menu === "wipe", color: t.dim }).size(24))));
    root.child(div().h(1).w_full().flex_none().bg(t.border));
    if (this.menu === "wipe" && all.length) root.child(this.asksWipe(t, b, all));
    const empty = (text) => div().px(14).py(12).text_color(t.dim).whitespace_normal().child(text);
    if (!all.length) return root.child(empty(on ? "What you ask the agents and chats of this Space comes here by itself, the latest at the bottom" : "The agents and chats of this Space aren't followed. The button above turns it on"));

    const end = b.board.lanes[t9.doneLane(b.board)].cards, has = b.journal?.sessions ?? {};
    // One whose turns nobody could read has at least its name.
    const sessions = Object.fromEntries([...cards].filter(([, c]) => !(hideDone && end.includes(c))).map(([id, c]) => { const l = t9.link(c); return [id, has[id]?.turns.length ? has[id] : { turns: [{ at: l.at || l.on || 0, ask: plainOf(c), got: "", state: b.live.get(id) === "working" ? "working" : "done" }] }]; }));
    // At work: the request as it was put. After that its title, if a model wrote one.
    const says = ({ id, turn: x }) => { const works = x.state === "working", needs = works && b.live.get(id) === "needs"; return { works, needs, titled: !works && ai && Boolean(x.sum?.ask), ask: jr.askOf(x, ai && !works), got: needs ? "Needs you" : works ? "" : jr.gotOf(x, ai) }; };
    const wide = Math.max(200, this.width), dayOf = (ms) => t9.dayOf(new Date(ms)), most = this.most ?? jr.SHOWN, lanes = jr.layout(sessions, dayOf, { most }).lanes, left = LEFT + lanes * jr.LANE + 20, room = wide - left - 25;
    const cells = Math.floor(room / (12.5 * 0.6)), asks = new Map(), askOf = (x) => { if (!asks.has(x.turn)) { const s = says(x); asks.set(x.turn, jr.folded(s.ask, cells, s.works ? 4 : 2)); } return asks.get(x.turn); }, rowsOf = (x) => askOf(x).n;
    const f = jr.layout(sessions, dayOf, { most, high: (x) => (x.lead || says(x).works ? 32 : 28) + rowsOf(x) * LINE + (says(x).got ? 16 : 0) + (says(x).works ? 16 : 14) });
    const dark = bright(t.background) ? 1 : 0, inks = [t.accent, ...INKS.map((h) => h[dark])], inkOf = (x) => inks[x.hue % inks.length], at = (x) => LEFT + x.lane * jr.LANE + 5, today = dayOf(Date.now()), body = div().relative().w(wide).h(f.height).flex_none();
    // The lines first, all under the words. Each session's goes on faintly from turn to turn; a turn's own part is one stroke with its dot.
    // At work it keeps its session's color, so that several at once are told apart: the dot, the frame and the time say that it runs.
    const dotAt = left - 12, turns = f.rows.filter((r) => r.turn), inkNow = (r) => { const s = says(r); return s.needs ? t.blocked : inkOf(r); };
    for (const l of f.lines) if (l.to > l.from) body.child(window.paint_path(thread(at(l), l.from + TURN, l.to + TURN), faint(inkOf(l), t.background)).absolute().top(0).left(0).size_full());
    for (const r of turns) {
      const y = r.y + jr.DOT, x = at(r), end = Math.max(r.down - LINE_W / 2, y + TURN + 1), ink = inkNow(r);
      body.child(window.paint_path(stroke(x, dotAt, y, end), ink).absolute().top(0).left(0).size_full());
      body.child(window.paint_path(cap(x, end), ink).absolute().top(0).left(0).size_full());
    }
    const mine = jr.chosen(f.rows, all.map((c) => t9.link(c)), this.chosen());
    for (const r of f.rows) {
      if (!r.turn) { body.child(h_flex().absolute().left(left + 8).right(14).top(r.y).h(r.h).gap(10).items_center().text_size(10).font_medium().text_color(t.dim).child(div().flex_none().child(r.day ? t9.dueLabel(r.day, today).text : "Earlier")).child(div().flex_1().h(1).bg(tint(t.foreground, "12")))); continue; }
      const c = cards.get(r.id), x = r.turn, s = says(r), over = end.includes(c), own = inkOf(r), ground = s.needs ? t.blocked : s.works ? t.working : own, y = r.y + jr.DOT, who = agentOf(t9.link(c).who), shows = r.lead || s.works, took = x.old ? "" : s.works ? ago(Date.now() - x.at) : x.till > x.at ? ago(x.till - x.at) : "";
      // Only what is at work has a frame; the rest is words.
      body.child(v_flex().id(`turn-${r.id}-${x.at}-${r.y}`).absolute().left(left).top(r.y).w(wide - left - 8).h(r.h - 6).pt(shows ? 5 : 9).px(8).gap(1).rounded(8).cursor_pointer()
        .when(r === mine, (e) => e.bg(tint(ground, "2e"))) // what was asked last in the chosen pane
        .when(s.works, (e) => e.border_1().border_color(tint(ground, "90")).hover((h) => h.bg(tint(ground, "14")))).when(!s.works, (e) => e.hover((h) => h.bg(tint(t.foreground, "0c"))))
        .tooltip(`${plainOf(c)}${x.old ? "" : `  ${clock(x.at)}${x.till ? `–${clock(x.till)}` : ""}`}\n${x.ask}`).on_click(() => this.look(c, x.old ? null : x.at))
        .child(h_flex().h(shows ? HEAD : 18).w_full().flex_none().gap(6).items_center().text_size(10).text_color(t.dim)
          .when(!x.old, (e) => e.child(div().flex_none().child(clock(x.at))))
          // At work it runs, and when it waits for an answer it stands and looks at the person.
          .when(shows, (e) => e.child(s.works && !s.needs && herdy(who.icon) ? div().flex_none().my((HEAD - RUNS) / 2).child(gallop(herdy(who.icon), RUNS, `${r.id}${x.at}`)) : mark(t, who, who.icon ? HERDY : 14, s.needs ? "blocked" : null)))
          .when(r.lead, (e) => e.child(div().min_w(0).truncate().text_color(tint(own, "d8")).child(plainOf(c))))
          .child(div().flex_1())
          .when(Boolean(took), (e) => e.child(div().flex_none().when(s.works, (y) => y.font_medium().text_color(ground)).child(took))))
        .child(div().w_full().flex_none().h(rowsOf(r) * LINE - 2).mb(2).overflow_hidden().whitespace_normal().text_size(12.5).line_height(LINE / 12.5).when(s.titled, (e) => e.font_medium()).text_color(over ? t.muted : t.foreground).child(this.write(cx, `${r.id}|${x.at}|${x.ask}`, s.ask, askOf(r).text, s.works && this.drawn === b.space, cells, room)))
        .when(Boolean(s.got), (e) => e.child(div().w_full().truncate().text_size(10.5).text_color(s.needs || x.state === "error" ? t.blocked : t.dim).child(plainly(s.got)))));
      // The dot, where the line comes to the words: full for a session's latest, and it breathes while that is at work.
      if (s.works) body.child(div().absolute().left(dotAt - 10).top(y - 10).size(20).rounded(10).bg(tint(ground, "50")).loop("opacity", { from: 1, to: 0.1, period: 2400 }));
      body.child(div().absolute().left(dotAt - DOT / 2).top(y - DOT / 2).size(DOT).rounded(DOT / 2).bg(r.last || s.works ? ground : t.background).border(3).border_color(ground));
    }
    this.drawn = b.space;
    const last = f.rows.at(-1), latest = last ? `${b.space}|${last.id}|${last.turn.at}` : null;
    this.endAt = f.more > 0 ? 2 : 1;
    if (latest !== this.latest) this.pinned = true; // what is new is shown
    if (latest && this.pinned) this.along.scroll_to_item(this.endAt);
    this.latest = latest;
    // Another pane was chosen: its turn comes into sight, and the end is let go for that.
    const spot = mine ? `${b.space}|${mine.id}|${mine.turn.at}` : null;
    // For a moment more it is held there, as the record may still be coming in.
    if (spot !== this.marked?.spot) this.marked = spot ? { spot, at: Date.now(), place: null } : null;
    const place = mine ? `${mine.y} ${f.height}` : null;
    if (spot && spot !== latest && place !== this.marked.place && Date.now() - this.marked.at < 3000) { this.marked.place = place; this.pinned = false; this.along.scroll_to_item(this.endAt + 1); }
    return root.child(this.held(div().id("live-scroll").overflow_y_scrollbar().track_scroll(this.along)
      .when(f.more > 0, (e) => e.child(h_flex().id("live-more").h(30).flex_none().pl(left + 6).items_center().cursor_pointer().text_size(11).text_color(t.dim).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { this.most = most + jr.SHOWN; cx.notify(); }).child(`${f.more} earlier`)))
      .child(f.rows.length ? body : empty("All of it is done, and what is done is hidden")).child(div().h(6).flex_none()) // the end, to scroll to
      .child(div().absolute().left(0).w(1).top((mine?.y ?? 0) + (f.more > 0 ? 30 : 0)).h(mine?.h ?? 1)))); // where the chosen pane's turn is, to scroll to
  }

  asksWipe(t, b, all) {
    const n = all.length, at = all.filter((c) => b.agentAt(c)).length, close = (cx) => { this.menu = null; cx.notify(); };
    const wipe = (stop) => (cx) => { b.later((cx) => b.wipe(cx, [{ idea: null, parts: b.followed() }], stop)); close(cx); };
    return v_flex().flex_none().m(8).p(10).gap(8).rounded(10).bg(tint(t.blocked, "14")).child(div().whitespace_normal().font_medium().child(`Delete the record of ${n} session${n === 1 ? "" : "s"}?`))
      .child(div().whitespace_normal().text_size(11).text_color(t.muted).child(`${at ? `${at} agent${at === 1 ? " is" : "s are"} still there. ` : ""}This can't be undone, and these sessions don't come back here. Files that were changed stay.`))
      .child(h_flex().flex_wrap().justify_end().gap(6).child(button(t, "wipe-not", "Keep", close)).when(at > 0, (e) => e.child(button(t, "wipe-stop", "Stop agents and delete", wipe(true), { danger: true }))).child(button(t, "wipe-yes", at ? "Delete only the record" : "Delete", wipe(false), { danger: true, iconName: "trash" })));
  }

  /** AI mode: at the left on or off, at the right who sums up, with the mark of its agent. That one opens the list. */
  aiSwitch(t, { sum, name, ai, bad, on, room }) {
    const ink = bad ? t.blocked : ai ? t.accent : t.muted, ground = tint(bad ? t.blocked : ai ? t.accent : t.foreground, ai ? "26" : "0c"), over = tint(ink, "26");
    const half = (id, tip, act) => h_flex().id(id).h(20).flex_none().items_center().cursor_pointer().hover((s) => s.bg(over)).tooltip(tip).on_click((_e, cx) => { cx.stop_propagation(); act(cx); });
    return h_flex().h(20).flex_none().items_center().rounded(10).bg(ground).text_size(10).font_medium().text_color(ink)
      .child(half("live-ai", bad ? `It couldn't be summed up: ${theBoard()?.sumFailed}` : ai ? `${name} sums up what you asked. Click: by rule again, without a model` : `By rule now. Click: ${name} sums up what you asked`, (cx) => this.setAi(cx, !ai)).rounded_l(10).pl(9).pr(7).gap(5)
        .when((theBoard()?.summing.size ?? 0) > 0, (e) => e.child(spinner(t.accent, 9))).child("AI mode"))
      .child(div().w(1).h(10).flex_none().bg(tint(ink, "4d")))
      .child(Popover.new("live-models").anchor("top_right").open(on).on_open_change((open, cx) => { this.menu = open ? "models" : null; cx.notify(); }).content(this.liveMenu(t)).trigger(h_flex().id("live-set").h(20).flex_none().items_center().cursor_pointer().hover((s) => s.bg(over)).tooltip(`${name} is the model for AI mode. Click: pick another`).rounded_r(10).pl(6).pr(7).gap(4).when(on, (e) => e.bg(over))
        .when(isThere(sum.agent), (e) => e.child(div().flex_none().opacity(ai ? 1 : 0.6).child(mark(t, agentOf(sum.agent), 13)))).when(room >= 300, (e) => e.child(div().max_w(110).truncate().child(name))).child(glyph(on ? "up" : "down", 9, ink))));
  }

  /** By rule, or by which model. */
  liveMenu(t) {
    const all = modelsOn(null), ai = Boolean(prefs().ai), now = prefs().sum || lightest(modelsOn(null)), bad = ai && theBoard()?.sumFailed;
    const pill = (id, name, on, act) => h_flex().id(id).h(24).px(9).flex_none().items_center().rounded(12).cursor_pointer().text_size(11).bg(on ? tint(t.accent, "30") : tint(t.foreground, "14")).text_color(on ? t.accent : t.foreground).hover((s) => s.opacity(0.8)).on_click((_e, cx) => { cx.stop_propagation(); act(cx); }).child(name);
    const row = (a) => { const list = forShort(all, a.id, now); return h_flex().gap(8).items_start()
      .child(h_flex().w(66).h(24).flex_none().gap(6).items_center().text_size(10.5).text_color(t.muted).child(mark(t, a, 13)).child(a.short))
      .child(h_flex().flex_1().min_w(0).min_h(24).flex_wrap().gap(4).items_center().children(list.map((x) => pill(`sum-${x.pick}`, x.name, ai && x.on, (cx) => { save({ sum: x.pick }); this.setAi(cx, true); })))
        .when(!list.length, (e) => e.child(div().text_size(10.5).text_color(t.dim).child(unread(null) ? "Looking…" : "No models found on this computer")))); };
    return div().pt(4).child(v_flex().id("live-menu").w(340).max_h(520).overflow_y_scrollbar().p(10).gap(10).rounded(10).bg(t.popover).text_color(t.foreground).border_1().border_color(t.border).shadow_lg()
      .child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).text_size(12).font_medium().child("AI mode")).child(pill("sum-off", "By rule", !ai, (cx) => this.setAi(cx, false))))
      .children(present(AGENTS).map(row))
      .child(div().whitespace_normal().text_size(10.5).text_color(bad ? t.blocked : t.dim).child(bad ? theBoard()?.sumFailed : "With a model, what you asked and the end of the answer are sent to it once, for a line about each. It counts toward your plan: a light one is enough. By rule nothing is sent.")));
  }
}
