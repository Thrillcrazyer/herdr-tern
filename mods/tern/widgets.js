// The widget bar at the window's foot, and the card a widget opens.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window as win, agents, focused, layout, panes, openOverlay, layoutOptions, settings, checking } from "herdr";
import { MOD, agentOf, api, baseName, openChats } from "./api.js";
import { duration, glyph, mark, mono, sideTheme, spinner, tint } from "./ui.js";

const EVERY = 2000;
export const gb = (n) => { const v = n / 1073741824; return v >= 1000 ? `${(v / 1024).toFixed(1)} TB` : v >= 100 ? `${Math.round(v)} GB` : `${v.toFixed(1)} GB`; };
const heat = (t, v) => (v >= 90 ? t.blocked : v >= 70 ? t.working : t.accent);

/** Recent values as bars; the newest at the right. */
function bars(t, values, count, height, width, gap) {
  const shown = values.slice(-count), empty = Array(Math.max(0, count - shown.length)).fill(0);
  return h_flex().h(height).gap(gap).items_end().flex_none().rounded(2).bg(tint(t.foreground, "12")).children([...empty, ...shown].map((v) => div().w(width).h(Math.max(2, (height * v) / 100)).rounded(1).bg(v ? heat(t, v) : t.border)));
}

/** Follows the machine's meters while the window shows. */
function follow(face, cx) {
  const ask = async (cx) => {
    if (face.asking || !win()?.visible) return;
    face.asking = true;
    try { face.stats = await api("stats"); face.error = null; } catch (e) { face.error = e.message; }
    face.asking = false;
    cx.notify();
  };
  cx.spawn(ask);
  cx.timer.every(EVERY, (cx) => cx.spawn(ask));
}

/** Whether a layout has Herdr's own status bar too, which says the branch already. */
const barred = (n = layout()) => Boolean(n && !n.hidden && (n.id === "status" || (n.children ?? []).some((c) => barred(c))));

export class WidgetsView {
  constructor(_p, cx) { this.width = 1200; if (!checking()) follow(this, cx); }

  // A card stands over its widget, at the window's foot.
  card(e, kind) { openOverlay({ mod: MOD, kind: "popup", at: "pointer", width: 340, height: kind === "usage" ? 260 : 400, props: { view: "meter", kind } }); }

  item(t, id, name, label, tip, action, extra = null) {
    return h_flex().id(id).h(24).px(8).gap(6).items_center().flex_none().rounded(7).text_size(11.5).text_color(t.muted).tooltip(tip)
      .when(Boolean(action), (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((e) => action(e)))
      .child(glyph(name, 12, t.dim)).when(Boolean(extra), (e) => e.child(extra)).child(label);
  }

  render() {
    const t = sideTheme(), s = this.stats, o = layoutOptions() ?? {}, on = (k) => o[`widget_${k}`] !== false;
    const f = focused(), pane = panes().find((p) => p.pane === f?.pane), chat = openChats().find((c) => c.pane === f?.pane);
    const folder = chat?.cwd ?? pane?.cwd ?? f?.cwd, roomy = this.width > 900;
    const list = [...agents().map((a) => a.status), ...openChats().map((c) => (c.state === "failed" ? "blocked" : c.state))];
    const working = list.filter((x) => x === "working").length, blocked = list.filter((x) => x === "blocked").length;
    const quota = openChats().flatMap((c) => (c.quota ?? []).map((q) => ({ ...q, agent: c.agent }))).sort((a, b) => b.used - a.used)[0];
    const time = new Date(), two = (n) => String(n).padStart(2, "0");
    return h_flex().id("tern-widgets").size_full().px(8).gap(2).items_center().text_color(t.muted)
      .on_size_change((z, cx) => { this.width = z.width / (settings()?.zoom ?? 1); cx.notify(); })
      .when(Boolean(folder), (e) => e.child(this.item(t, "w-dir", "terminal", div().max_w(220).truncate().child(baseName(folder)), folder, null)))
      .when(Boolean(pane?.branch) && !barred(), (e) => e.child(this.item(t, "w-branch", "branch", div().max_w(180).truncate().child(pane.branch), "Git branch", null)))
      .child(div().flex_1())
      .when(working + blocked > 0, (e) => e.child(h_flex().h(24).px(8).gap(6).items_center().flex_none().text_size(11.5)
        .when(working > 0, (x) => x.child(spinner(t.working, 11)).child(`Working ${working}`)).when(blocked > 0, (x) => x.child(div().size(7).rounded(4).bg(t.blocked)).child(`Waiting ${blocked}`))))
      .when(Boolean(quota && on("usage")), (e) => e.child(this.item(t, "w-usage", "gauge", `${agentOf(quota.agent).short} ${Math.round(quota.used)}%`, `${quota.label} usage`, (ev) => this.card(ev, "usage"))))
      .when(Boolean(s && on("cpu")), (e) => e.child(this.item(t, "w-cpu", "cpu", div().w(28).text_right().child(`${s.cpu}%`), `CPU ${s.cpu}% · ${s.cores.length} cores`, (ev) => this.card(ev, "cpu"), roomy ? bars(t, s.history.cpu, 14, 13, 2, 1) : null)))
      .when(Boolean(s && on("memory")), (e) => e.child(this.item(t, "w-mem", "memory", roomy ? `${gb(s.mem.used)}` : `${Math.round(100 * s.mem.used / s.mem.total)}%`, `Memory ${gb(s.mem.used)} / ${gb(s.mem.total)}`, (ev) => this.card(ev, "mem"))))
      .when(Boolean(s?.gpu?.length && on("gpu")), (e) => e.child(this.item(t, "w-gpu", "gpu", div().w(28).text_right().child(`${s.gpu[0].use}%`), `${s.gpu[0].name} · ${gb(s.gpu[0].used)} / ${gb(s.gpu[0].total)}`, (ev) => this.card(ev, "gpu"), roomy ? bars(t, s.history.gpu, 14, 13, 2, 1) : null)))
      .when(Boolean(s?.disk && on("disk") && roomy), (e) => e.child(this.item(t, "w-disk", "disk", gb(s.disk.free), `Disk ${gb(s.disk.free)} free of ${gb(s.disk.total)}`, null)))
      .when(Boolean(!s && this.error), (e) => e.child(this.item(t, "w-error", "close", "Widgets offline", this.error, null)))
      .when(on("clock"), (e) => e.child(this.item(t, "w-clock", "clock", `${two(time.getHours())}:${two(time.getMinutes())}`, time.toLocaleDateString(), null)));
  }
}

export class MeterView {
  constructor(p, cx) {
    this.kind = p.kind ?? "cpu";
    this.overlay = p.overlay;
    if (checking()) return;
    follow(this, cx);
    if (this.kind !== "cpu" && this.kind !== "mem") return;
    const look = async (cx) => {
      if (this.looking || !win()?.visible) return;
      this.looking = true;
      try { this.top = await api("processes"); } catch { this.top ??= { cpu: [], mem: [] }; }
      this.looking = false;
      cx.notify();
    };
    cx.spawn(look);
    cx.timer.every(3000, (cx) => cx.spawn(look));
  }

  track(t, share) { return div().w_full().h(6).rounded(3).bg(t.border).child(div().h(6).rounded(3).w(`${Math.max(0, Math.min(100, share)).toFixed(1)}%`).bg(heat(t, share))); }

  render() {
    const t = sideTheme(), s = this.stats;
    const root = v_flex().id("meter").size_full().p(14).gap(12).bg(t.popover).text_color(t.foreground).text_size(12.5).overflow_y_scrollbar();
    const title = (name, label, value) => h_flex().gap(8).items_center().child(glyph(name, 15, t.accent)).child(div().flex_1().min_w(0).truncate().font_semibold().child(label)).child(div().text_size(18).font_semibold().child(value));
    if (this.kind === "usage") {
      const chats = [...new Map(openChats().filter((c) => c.quota?.length).map((c) => [c.agent, c])).values()];
      return root.child(div().font_semibold().child("Agent usage")).children(chats.map((c) => v_flex().gap(8)
        .child(h_flex().gap(7).items_center().child(mark(t, agentOf(c.agent), 13)).child(agentOf(c.agent).name))
        .children(c.quota.map((q) => v_flex().gap(4).child(h_flex().text_size(11.5).text_color(t.muted).child(div().flex_1().child(q.label)).child(`${Math.round(q.used)}%${q.resetsAt ? ` · resets in ${duration(Math.max(0, new Date(q.resetsAt) - Date.now()))}` : ""}`)).child(this.track(t, q.used))))));
    }
    if (!s) return root.child(h_flex().gap(8).items_center().text_color(t.dim).child(this.error ?? spinner(t.accent)));
    if (this.kind === "gpu") return root.children((s.gpu ?? []).map((g, i) => v_flex().gap(10).child(title("gpu", g.name, `${g.use}%`))
      .when(i === 0, (e) => e.child(bars(t, s.history.gpu, 60, 56, 4, 1)))
      .child(h_flex().text_size(11.5).text_color(t.muted).child(div().flex_1().child("VRAM")).child(`${gb(g.used)} / ${gb(g.total)}`)).child(this.track(t, 100 * g.used / g.total))
      .when(g.temp != null, (e) => e.child(div().text_size(11.5).text_color(t.muted).child(`${g.temp}°C`)))));
    const cpu = this.kind === "cpu", rows = this.top?.[cpu ? "cpu" : "mem"].slice(0, 8);
    return root.child(cpu ? title("cpu", s.model || "CPU", `${s.cpu}%`) : title("memory", "Memory", `${Math.round(100 * s.mem.used / s.mem.total)}%`))
      .child(bars(t, s.history[cpu ? "cpu" : "mem"], 60, 56, 4, 1))
      .when(cpu, (e) => e.child(h_flex().h(22).w_full().gap(2).items_end().children(s.cores.map((v, i) => div().id(`core-${i}`).flex_1().h(Math.max(2, 22 * v / 100)).rounded(1).bg(heat(t, v)).tooltip(`Core ${i + 1}: ${v}%`)))))
      .when(!cpu, (e) => e.child(this.track(t, 100 * s.mem.used / s.mem.total)).child(div().text_size(11.5).text_color(t.muted).child(`${gb(s.mem.used)} / ${gb(s.mem.total)}`)))
      .child(div().h(1).w_full().flex_none().bg(t.border))
      .children(rows ? rows.map((r) => h_flex().gap(8).items_center().text_size(12).child(div().flex_1().min_w(0).truncate().child(r.count > 1 ? `${r.name} ×${r.count}` : r.name)).child(div().text_color(t.muted).font_family(mono()).text_size(11.5).child(cpu ? `${r.cpu.toFixed(1)}%` : gb(r.mem))))
        : [h_flex().gap(8).items_center().text_size(12).text_color(t.dim).child(spinner(t.accent)).child("Looking at processes…")]);
  }
}
