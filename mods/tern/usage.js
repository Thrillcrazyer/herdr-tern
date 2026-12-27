// The sidebar's usage block: for each agent how much of its plan is used, and when that starts over.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window as win, settings, checking } from "herdr";
import { agentOf, api } from "./api.js";
import { mark, sideTheme, spinner } from "./ui.js";
import { brief, nearest, resets } from "./limits.js";

const EVERY = 5000; // the bridge answers from what it knows, and asks an agent once a minute

export class UsageView {
  constructor(_p, cx) {
    this.width = 268;
    this.agents = null;
    if (checking()) return;
    const ask = async (cx, fresh = false) => {
      if (this.asking || !win()?.visible) return;
      this.asking = true;
      try { this.agents = (await api("limits", { fresh })).agents; this.error = null; } catch (e) { this.error = e.message; }
      this.asking = false;
      cx.notify();
    };
    this.refresh = (cx) => cx.spawn((cx) => ask(cx, true));
    cx.spawn(ask);
    cx.timer.every(EVERY, (cx) => cx.spawn(ask));
  }

  row(t, a, rail) {
    const now = Date.now(), who = agentOf(a.id), w = nearest(a.windows, now), used = w && Math.round(w.used);
    const color = !w ? t.dim : used >= 90 ? t.blocked : used >= 75 ? t.working : t.foreground;
    const tip = w ? a.windows.map((x) => { const v = nearest([x], now); return `${x.label}: ${Math.round(v.used)}%${v.resetsAt ? `, resets ${resets(v.resetsAt, now)}` : ""}`; }).join("\n") : a.failed ? "No usage to read. Is it signed in?" : who.name;
    const value = w ? `${used}%` : a.failed ? "–" : spinner(t.dim, 10);
    if (rail) return v_flex().id(`use-${a.id}`).items_center().gap(2).tooltip(tip).child(mark(t, who, 13)).child(div().text_size(10.5).text_color(color).child(value));
    return h_flex().id(`use-${a.id}`).h(24).flex_none().gap(7).items_center().tooltip(tip).text_size(12.5)
      .child(mark(t, who, 14)).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(this.width < 310 ? who.short : who.name.replace(" Code", "")))
      .child(div().w(34).flex_none().flex().justify_end().font_medium().text_color(color).child(value))
      .child(div().w(28).flex_none().text_size(11).text_color(t.dim).child(w ? brief(w.label) : ""))
      .child(div().w(80).flex_none().text_right().text_size(11).text_color(t.dim).child(w?.resetsAt ? resets(w.resetsAt, now) : ""));
  }

  render() {
    const t = sideTheme(), rail = this.width < 130;
    const root = v_flex().id("tern-usage").size_full().justify_center().overflow_hidden().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); })
      .on_click((_e, cx) => this.refresh?.(cx));
    if (!this.agents) return root.items_center().text_size(11.5).text_color(t.dim).child(this.error ? div().id("use-error").tooltip(this.error).child("Usage offline") : spinner(t.dim));
    return (rail ? root.items_center().gap(5) : root.px(16)).children(this.agents.map((a) => this.row(t, a, rail)));
  }
}
