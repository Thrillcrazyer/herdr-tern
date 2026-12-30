// The launcher dialog.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { closeOverlay, setShared, checking } from "herdr";
import { PLACES, api, baseName, forChat, here, lookAgents, openChat, openPage, placeNow } from "./api.js";
import { button, glyph, iconButton, mark, needs, sideTheme, tint } from "./ui.js";

export class LaunchView {
  constructor(p, cx) {
    this.overlay = p.overlay;
    this.spot = p.at ?? here();
    this.cwd = this.spot.cwd ?? "~";
    this.where = placeNow();
    this.at = 0;
    this.counts = {};
    this.missing = {};
    this.url = InputState.new({ placeholder: "Address, or path to an .html or .pdf file" });
    this.url.on("submit", () => this.page());
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    this.look(cx);
    if (!this.spot.machine) lookAgents(cx);
  }

  list() { return forChat(this.spot.machine); }

  look(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await api("hello");
        this.missing = Object.fromEntries(Object.entries(r.agents).filter(([, a]) => !a.ok).map(([id, a]) => [id, a.error]));
        this.needed = r.needed;
      } catch (e) { this.error = e.message; }
      cx.notify();
    });
  }

  start(agent) { closeOverlay(this.overlay); openChat(agent.id, this.where, this.spot); }
  /** Several at once, on one screen. */
  startAll() { closeOverlay(this.overlay); for (const a of this.list()) for (let i = 0; i < (this.counts[a.id] ?? 0); i++) openChat(a.id, "grid", this.spot); }
  count(id, by, cx) { this.counts[id] = Math.max(0, Math.min(6, (this.counts[id] ?? 0) + by)); cx.notify(); }
  page() { const url = this.url.value().trim(); if (!url) return; closeOverlay(this.overlay); openPage(url, { cwd: this.spot.cwd, machine: this.spot.machine, where: this.where === "grid" ? "right" : this.where }); }

  render() {
    const t = sideTheme(), list = this.list();
    const total = list.reduce((n, a) => n + (this.counts[a.id] ?? 0), 0);
    this.at = Math.max(0, Math.min(this.at, list.length - 1));
    return v_flex().size_full().p(14).gap(10).bg(t.popover).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (!list.length) return;
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (/^[1-3]$/.test(e.key) && this.handle.is_focused?.() !== false && !this.url.value()) return list[e.key - 1] && this.start(list[e.key - 1]);
        else if (e.key === "enter" && !this.url.value()) return total ? this.startAll() : this.start(list[this.at]);
        else if ((e.key === "right" || e.key === "left") && !this.url.value()) return this.count(list[this.at].id, e.key === "right" ? 1 : -1, cx);
        else return;
        cx.notify();
      })
      .child(v_flex().gap(8)
        .child(div().text_size(15).font_semibold().child("New agent chat"))
        .child(h_flex().w_full().p(2).gap(2).rounded(8).bg(t.background).border_1().border_color(t.border).children(PLACES.map(([id, label]) =>
          div().id(`place-${id}`).flex_grow(1).flex().justify_center().px(4).py(3).rounded(6).cursor_pointer().text_size(11.5).bg(this.where === id ? t.selected : "#00000000")
            .text_color(this.where === id ? t.foreground : t.muted)
            .on_click((_e, cx) => { this.where = id; setShared("tern.place", id); cx.notify(); }).child(label)))))
      .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim).child(glyph("terminal", 12, t.dim)).child(div().flex_none().max_w("60%").truncate().text_color(t.foreground).child(baseName(this.cwd) || this.cwd))
        .child(div().id("launch-cwd").flex_1().min_w(0).truncate().tooltip(this.cwd).child(this.spot.machine || "This computer")))
      .child(v_flex().gap(4).children(list.map((a, i) => h_flex().id(`agent-${a.id}`).h(48).px(12).gap(12).items_center().rounded(10).cursor_pointer()
        .border_1().border_color(i === this.at ? t.accent : t.border).bg(i === this.at ? tint(t.accent, "14") : t.surface).hover((s) => s.bg(t.hover))
        .on_click(() => this.start(a))
        .child(mark(t, a, 22))
        .child(v_flex().flex_1().min_w(0).child(div().font_medium().child(a.name))
          .when(Boolean(this.missing[a.id]) && !this.spot.machine, (e) => e.child(div().text_size(11.5).truncate().text_color(t.blocked).child(this.missing[a.id]))))
        .child(h_flex().flex_none().gap(2).items_center().text_size(12.5)
          .when(this.counts[a.id] > 0, (e) => e.child(iconButton(t, `less-${a.id}`, "minus", "One fewer", (cx) => this.count(a.id, -1, cx))).child(div().w(16).text_center().font_medium().child(String(this.counts[a.id]))))
          .child(iconButton(t, `plus-${a.id}`, "plus", "Open several: one more", (cx) => this.count(a.id, 1, cx)))))))
      .when(!list.length, (e) => e.child(div().text_size(12).text_color(t.dim).whitespace_normal().child("Neither Claude Code, Codex nor Antigravity is installed on this computer.")))
      .when(total > 0, (e) => e.child(h_flex().items_center().gap(10).child(div().flex_1().text_size(12).text_color(t.dim).child("Side by side in one tab")).child(button(t, "start-all", `Open ${total}`, () => this.startAll(), { primary: true, iconName: "columns" }))))
      .when(Boolean(this.error), (e) => e.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .children((this.needed ?? []).slice(0, 1).map((n) => needs(t, this, n.id, n.label, (cx) => this.look(cx))))
      .child(div().flex_1())
      .child(h_flex().gap(8).items_center().h(36).px(10).rounded(10).bg(t.background).border_1().border_color(t.border)
        .child(glyph("globe", 14, t.muted)).child(Input.new(this.url).flex_1().min_w(0).text_size(12.5).text_color(t.foreground))
        .child(iconButton(t, "open-page", "right", "Open page", () => this.page())));
  }
}
