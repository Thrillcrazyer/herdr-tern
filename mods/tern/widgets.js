// The widget bar at the window's foot, and the card a widget opens.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { window as win, agents, focused, layout, panes, openOverlay, layoutOptions, settings, checking } from "herdr";
import { MOD, api, baseName, openChats } from "./api.js";
import { canGo, go } from "./trail.js";
import { Ticker } from "./ticker.js";
import { glyph, iconButton, mono, sideTheme, spinner, tint } from "./ui.js";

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
    const was = face.told;
    try { face.stats = await api("stats"); face.error = null; } catch (e) { face.error = e.message; }
    face.asking = false;
    // The same numbers aren't drawn again: a drawing is the whole window's.
    if (was !== (face.told = JSON.stringify([face.stats, face.error]))) cx.notify();
  };
  cx.spawn(ask);
  cx.timer.every(EVERY, (cx) => cx.spawn(ask));
}

/** Whether a layout has Herdr's own status bar too, which says the branch already. */
const barred = (n = layout()) => Boolean(n && !n.hidden && (n.id === "status" || (n.children ?? []).some((c) => barred(c))));

export class WidgetsView {
  constructor(_p, cx) { this.width = 1200; this.ticker = new Ticker(cx, () => this.flows()); if (!checking()) follow(this, cx); }

  /** Whether the Live record flows by in the middle. */
  flows() { return layoutOptions()?.widget_live !== false && this.width > 640; }

  /** What the bar says about the window itself. */
  facts() {
    const all = panes(), chats = openChats(all), f = focused(), pane = all.find((p) => p.pane === f?.pane), chat = chats.find((c) => c.pane === f?.pane);
    const list = [...agents().map((a) => a.status), ...chats.map((c) => (c.state === "failed" ? "blocked" : c.state))];
    return { folder: chat?.cwd ?? pane?.cwd ?? f?.cwd, branch: pane?.branch ?? null, blocked: list.filter((x) => x === "blocked").length, barred: barred(), way: canGo() };
  }
  reads() { this.now = this.facts(); return JSON.stringify([this.now, layoutOptions(), Math.floor(Date.now() / 60_000)]); }

  // A card stands over its widget, at the window's foot.
  card(e, kind) { openOverlay({ mod: MOD, kind: "popup", at: "pointer", width: 340, height: 400, props: { view: "meter", kind } }); }

  item(t, id, name, label, tip, action, extra = null) {
    return h_flex().id(id).h(24).px(8).gap(6).items_center().flex_none().rounded(7).text_size(11.5).text_color(t.muted).tooltip(tip)
      .when(Boolean(action), (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((e) => action(e)))
      .child(glyph(name, 12, t.dim)).when(Boolean(extra), (e) => e.child(extra)).child(label);
  }

  render() {
    const t = sideTheme(), s = this.stats, o = layoutOptions() ?? {}, on = (k) => o[`widget_${k}`] !== false;
    const { folder, branch, blocked, barred, way } = this.now ?? this.facts(), roomy = this.width > 900;
    const time = new Date(), two = (n) => String(n).padStart(2, "0");
    return h_flex().id("tern-widgets").size_full().px(8).gap(2).items_center().text_color(t.muted)
      .on_size_change((z, cx) => { this.width = z.width / (settings()?.zoom ?? 1); cx.notify(); })
      .when(Boolean(folder), (e) => e.child(this.item(t, "w-dir", "terminal", div().max_w(220).truncate().child(baseName(folder)), folder, null)))
      .when(Boolean(branch) && !barred, (e) => e.child(this.item(t, "w-branch", "branch", div().max_w(180).truncate().child(branch), "Git branch", null)))
      .child(this.flows() ? this.ticker.render(t) : div().flex_1())
      .when(blocked > 0, (e) => e.child(h_flex().h(24).px(8).gap(6).items_center().flex_none().text_size(11.5).child(div().size(7).rounded(4).bg(t.blocked)).child(`Waiting ${blocked}`)))
      .when(Boolean(s && on("cpu")), (e) => e.child(this.item(t, "w-cpu", "cpu", div().w(28).text_right().child(`${s.cpu}%`), `CPU ${s.cpu}% · ${s.cores.length} cores`, (ev) => this.card(ev, "cpu"), roomy ? bars(t, s.history.cpu, 14, 13, 2, 1) : null)))
      .when(Boolean(s && on("memory")), (e) => e.child(this.item(t, "w-mem", "memory", roomy ? `${gb(s.mem.used)}` : `${Math.round(100 * s.mem.used / s.mem.total)}%`, `Memory ${gb(s.mem.used)} / ${gb(s.mem.total)}`, (ev) => this.card(ev, "mem"))))
      .when(Boolean(s?.gpu?.length && on("gpu")), (e) => e.child(this.item(t, "w-gpu", "gpu", div().w(28).text_right().child(`${s.gpu[0].use}%`), `${s.gpu[0].name} · ${gb(s.gpu[0].used)} / ${gb(s.gpu[0].total)}`, (ev) => this.card(ev, "gpu"), roomy ? bars(t, s.history.gpu, 14, 13, 2, 1) : null)))
      .when(Boolean(s?.disks?.length && on("disk") && roomy), (e) => e.child(this.item(t, "w-disk", "disk", gb(s.disks[0].free), s.disks.map((d) => `${d.at} ${gb(d.free)} free of ${gb(d.total)}`).join("  ·  "), null)))
      .when(Boolean(!s && this.error), (e) => e.child(this.item(t, "w-error", "close", "Widgets offline", this.error, null)))
      .when(on("clock"), (e) => e.child(this.item(t, "w-clock", "clock", `${two(time.getHours())}:${two(time.getMinutes())}`, time.toLocaleDateString(), null)))
      .child(iconButton(t, "w-back", "back", "Back to the tab before", () => go(-1), { disabled: !way.back }).size(24)).child(iconButton(t, "w-forward", "right", "Forward", () => go(1), { disabled: !way.forward }).size(24));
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
