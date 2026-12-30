// The sidebar's usage block: for each agent how much of its plan is used, and when that starts over.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window as win, settings, openOverlay, checking } from "herdr";
import { MOD, agentOf, api } from "./api.js";
import { asSide } from "./shell.js";
import { mark, sideTheme, spinner } from "./ui.js";
import { brief, named, nearest, resets, worth } from "./limits.js";

const EVERY = 5000; // the bridge answers from what it knows, and asks an agent once a minute

/** Keeps `face.agents` as the bridge knows them, while the window shows. */
function follow(face, cx, fresh) {
  const ask = async (cx, fresh = false) => {
    if (face.asking || !win()?.visible) return;
    face.asking = true;
    const was = face.told;
    try { face.agents = (await api("limits", { fresh })).agents; face.error = null; } catch (e) { face.error = e.message; }
    face.asking = false;
    if (was !== (face.told = JSON.stringify([face.agents, face.error]))) cx.notify();
  };
  cx.spawn((cx) => ask(cx, fresh));
  cx.timer.every(fresh ? 1000 : EVERY, (cx) => cx.spawn((cx) => ask(cx)));
}

const heat = (t, used) => (used >= 90 ? t.blocked : used >= 75 ? t.working : t.foreground);
const HEAD = 24, ROW = 22, GAP = 12, PAD = 14; // of the card

export class UsageView {
  constructor(_p, cx) {
    this.width = 268;
    this.agents = null;
    if (!checking()) follow(this, cx, false);
  }

  reads() { return String(Math.floor(Date.now() / 60_000)); } // the rest it hears from the bridge

  card() {
    const l = this.agents ?? [], height = 2 * PAD + 2 + l.reduce((n, a) => n + HEAD + ROW * Math.max(1, worth(a.windows).length), 0) + GAP * Math.max(0, l.length - 1);
    openOverlay({ mod: MOD, kind: "popup", at: "pointer", width: 330, height, props: { view: "usage-card", agents: l } });
  }

  row(t, a, rail) {
    const now = Date.now(), who = agentOf(a.id), w = nearest(a.windows, now), used = w && Math.round(w.used);
    const color = !w ? t.dim : heat(t, used);
    const value = w ? `${used}%` : a.failed ? "–" : spinner(t.dim, 10);
    if (rail) return v_flex().id(`use-${a.id}`).items_center().gap(2).child(mark(t, who, 13, "awake")).child(div().text_size(10.5).text_color(color).child(value));
    return h_flex().id(`use-${a.id}`).h(24).flex_none().gap(7).items_center().text_size(12.5)
      .child(mark(t, who, 14, "awake")).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(this.width < 310 ? who.short : who.name.replace(" Code", "")))
      .child(div().w(34).flex_none().flex().justify_end().font_medium().text_color(color).child(value))
      .child(div().w(28).flex_none().text_size(11).text_color(t.dim).child(w ? brief(w.label) : ""))
      .child(div().w(80).flex_none().text_right().text_size(11).text_color(t.dim).child(w?.resetsAt ? resets(w.resetsAt, now) : ""));
  }

  render() {
    const t = sideTheme(), rail = this.width < 130;
    const root = v_flex().id("tern-usage").size_full().justify_center().overflow_hidden().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); })
      .on_click(() => this.agents && this.card());
    if (!this.agents) return root.items_center().text_size(11.5).text_color(t.dim).child(this.error ? div().id("use-error").tooltip(this.error).child("Usage offline") : spinner(t.dim));
    return (rail ? root.items_center().gap(5) : root.px(16)).children(this.agents.map((a) => this.row(t, a, rail)));
  }
}

asSide(UsageView);

/** What a click on the block opens: whose plan each is, and all of its limits. */
export class UsageCard {
  constructor(p, cx) {
    this.agents = p.agents ?? [];
    if (!checking()) follow(this, cx, true);
  }

  render() {
    const t = sideTheme(), now = Date.now();
    return v_flex().id("usage-card").size_full().p(PAD).gap(GAP).bg(t.popover).text_color(t.foreground).text_size(12).overflow_y_scrollbar().children(this.agents.map((a) => {
      const who = agentOf(a.id), list = worth(a.windows);
      return v_flex().id(`card-${a.id}`).flex_none()
        .child(h_flex().h(HEAD).gap(8).items_center().child(mark(t, who, 14, "awake")).child(div().flex_none().font_medium().child(who.name.replace(" Code", "")))
          .child(div().id(`card-who-${a.id}`).flex_1().min_w(0).truncate().text_right().text_size(11).text_color(t.muted).child(a.account ?? "")))
        .children(list.length ? list.map((x) => {
          const v = nearest([x], now), used = Math.round(v.used);
          return h_flex().h(ROW).pl(22).gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(named(x.label)))
            .child(div().w(36).flex_none().text_right().text_color(heat(t, used)).child(`${used}%`)).child(div().w(92).flex_none().text_right().text_size(11).text_color(t.dim).child(v.resetsAt ? resets(v.resetsAt, now) : ""));
        }) : [h_flex().h(ROW).pl(22).items_center().text_color(t.dim).child(a.failed ? "No usage to read. Is it signed in?" : spinner(t.dim, 10))]);
    }));
  }
}
