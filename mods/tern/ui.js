// Small parts every view shares.
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings, theme } from "herdr";
import { api } from "./api.js";
import { contrast, legible } from "./shade.js";

export const icon = (name) => `mods/tern/icons/${name}.svg`;
export const mono = () => settings()?.font_family ?? "JetBrains Mono";
/** A theme color at an opacity (two hex digits). */
export const tint = (color, alpha = "1f") => (/^#[0-9a-f]{6}/i.test(color ?? "") ? color.slice(0, 7) + alpha : color);

/** Whether the ground is dark: the layout's own theme can differ from the system's mode. */
export const darkGround = () => { const c = theme().background; return /^#[0-9a-f]{6}/i.test(c ?? "") ? contrast(c, "#ffffff") > 4.5 : settings()?.dark !== false; };
let seen_ = {};
/** The theme for the side panels, whose small faint words have to be read too. */
export function sideTheme() {
  const t = theme(), key = [t.dim, t.foreground, t.chrome, t.background, t.surface].join();
  if (seen_.key !== key) seen_ = { key, dim: legible(t.dim, t.foreground, [t.chrome, t.background, t.surface]) };
  return { ...t, dim: seen_.dim };
}

export function glyph(name, size, color) { return svg(icon(name)).size(size).flex_none().text_color(color); }

/** An agent's mark: its own color where it has one, else the text's. */
export function mark(t, agent, size) {
  if (!agent.icon) return glyph("tool", size, t.muted);
  return agent.id !== "claude" ? image(agent.icon).size(size).flex_none() : svg(agent.icon).size(size).flex_none().text_color(agent.tint ?? t.foreground);
}

export function iconButton(t, id, name, tip, action, { color = null, on = false, disabled = false } = {}) {
  const el = div().id(id).size(26).flex().flex_none().items_center().justify_center().rounded(7).tooltip(tip)
    .when(on, (e) => e.bg(t.selected)).child(glyph(name, 14, color ?? (on ? t.foreground : t.muted)));
  return disabled ? el.opacity(0.4) : el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); action(cx); });
}

export function button(t, id, label, action, { primary = false, danger = false, iconName = null } = {}) {
  const fg = primary ? t.solid_foreground : danger ? t.blocked : t.foreground;
  return h_flex().id(id).h(28).px(11).gap(6).items_center().flex_none().rounded(8).cursor_pointer()
    .bg(primary ? t.solid : t.raised).border_1().border_color(primary ? t.solid : t.border)
    .text_color(fg).text_size(12).font_medium().hover((s) => s.opacity(0.85))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .when(Boolean(iconName), (e) => e.child(glyph(iconName, 13, fg))).child(label);
}

export function chip(t, id, label, action, { on = false, tip = null, chevron = true } = {}) {
  return h_flex().id(id).h(24).px(8).gap(4).items_center().rounded(7).max_w(190).cursor_pointer().text_size(11.5)
    .bg(on ? t.selected : "#00000000").text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
    .when(Boolean(tip), (e) => e.tooltip(tip))
    .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(div().min_w(0).truncate().child(label)).when(chevron, (e) => e.child(glyph("down", 10, t.dim)));
}

/** What the bridge still needs from npm, with the button that installs it. */
export function needs(t, face, part, label, done) {
  return h_flex().id(`need-${part}`).w_full().p(10).gap(10).items_center().rounded(10).bg(t.surface).border_1().border_color(t.border).text_size(12)
    .child(div().flex_1().min_w(0).whitespace_normal().text_color(face.installFailed ? t.blocked : t.muted).child(face.installFailed ?? `${label} needs a component (npm)`))
    .child(face.installing ? h_flex().gap(7).items_center().text_color(t.muted).child(spinner(t.accent)).child("Installing…") : button(t, `install-${part}`, "Install", (cx) => {
      face.installing = true;
      face.installFailed = null;
      cx.notify();
      cx.spawn(async (cx) => {
        try { await api("install", { part }); done(cx); } catch (e) { face.installFailed = e.message; }
        face.installing = false;
        cx.notify();
      });
    }, { primary: true }));
}

export const spinner = (color, size = 12) => svg(icon("spinner")).size(size).flex_none().text_color(color).spin(900);

/** `0.8s`, `12s`, `3m 05s`, `1h 02m`. */
export function duration(ms) {
  if (ms < 10_000) return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000), m = Math.floor(s / 60);
  return s < 60 ? `${s}s` : m < 60 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** `1.2K`, `34K`, `1.1M`. */
export function compact(n) {
  if (n < 1000) return String(n);
  const [v, u] = n < 1e6 ? [n / 1e3, "K"] : [n / 1e6, "M"];
  return (v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)) + u;
}
