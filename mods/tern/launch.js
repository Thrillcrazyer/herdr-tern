// The launcher dialog and the skin's sidebar strip.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, run, openOverlay, closeOverlay, settings, setShared, checking, nextCommand, notify } from "herdr";
import { AGENTS, MOD, PLACES, agentOf, api, elsewhere, gather, here, openChat, otherMode, reap, openChats, openPage, openTerminal, pickPages, placeNow, unstick } from "./api.js";
import { gather as readMeters } from "./meters.js";
import { helpers, refocus } from "./helpers.js";
import { follow as followBots, botsHead, stripBots } from "./bots.js";
import { button, glyph, iconButton, mark, needs, tint } from "./ui.js";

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
  }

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
  startAll() { closeOverlay(this.overlay); for (const a of AGENTS) for (let i = 0; i < (this.counts[a.id] ?? 0); i++) openChat(a.id, "grid", this.spot); }
  count(id, by, cx) { this.counts[id] = Math.max(0, Math.min(6, (this.counts[id] ?? 0) + by)); cx.notify(); }
  page() { const url = this.url.value().trim(); if (!url) return; closeOverlay(this.overlay); openPage(url, { cwd: this.spot.cwd, machine: this.spot.machine, where: this.where === "grid" ? "right" : this.where }); }

  render() {
    const t = theme();
    const total = Object.values(this.counts).reduce((a, b) => a + b, 0);
    return v_flex().size_full().p(16).gap(12).bg(t.popover).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % AGENTS.length;
        else if (e.key === "up") this.at = (this.at + AGENTS.length - 1) % AGENTS.length;
        else if (/^[1-3]$/.test(e.key) && this.handle.is_focused?.() !== false && !this.url.value()) return this.start(AGENTS[e.key - 1]);
        else if (e.key === "enter" && !this.url.value()) return total ? this.startAll() : this.start(AGENTS[this.at]);
        else if ((e.key === "right" || e.key === "left") && !this.url.value()) return this.count(AGENTS[this.at].id, e.key === "right" ? 1 : -1, cx);
        else return;
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(15).font_semibold().child("New agent chat"))
        .child(div().flex_1())
        .child(h_flex().p(2).gap(2).rounded(8).bg(t.background).border_1().border_color(t.border).children(PLACES.map(([id, label]) =>
          div().id(`place-${id}`).px(9).py(3).rounded(6).cursor_pointer().text_size(11.5).bg(this.where === id ? t.selected : "#00000000")
            .text_color(this.where === id ? t.foreground : t.muted)
            .on_click((_e, cx) => { this.where = id; setShared("tern.place", id); cx.notify(); }).child(label)))))
      .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim).child(glyph("terminal", 12, t.dim)).child(div().truncate().child(this.spot.machine ? `${this.spot.machine} · ${this.cwd}` : this.cwd)))
      .child(v_flex().gap(4).children(AGENTS.map((a, i) => h_flex().id(`agent-${a.id}`).h(54).px(12).gap(12).items_center().rounded(12).cursor_pointer()
        .border_1().border_color(i === this.at ? t.accent : t.border).bg(i === this.at ? tint(t.accent, "14") : t.surface).hover((s) => s.bg(t.hover))
        .on_click(() => this.start(a))
        .child(mark(t, a, 22))
        .child(v_flex().flex_1().min_w(0).child(div().font_medium().child(a.name))
          .child(div().text_size(11.5).truncate().text_color(this.missing[a.id] && !this.spot.machine ? t.blocked : t.dim).child(this.spot.machine ? `Direct over ACP · ${this.spot.machine}` : this.missing[a.id] ?? "Direct over ACP · this computer")))
        .child(h_flex().flex_none().gap(2).items_center().text_size(12.5)
          .child(iconButton(t, `less-${a.id}`, "minus", "One fewer", (cx) => this.count(a.id, -1, cx), { disabled: !this.counts[a.id] }))
          .child(div().w(16).text_center().text_color(this.counts[a.id] ? t.foreground : t.dim).child(String(this.counts[a.id] ?? 0)))
          .child(iconButton(t, `plus-${a.id}`, "plus", "Open several: one more", (cx) => this.count(a.id, 1, cx)))))))
      .when(total > 0, (e) => e.child(h_flex().items_center().gap(10).child(div().flex_1().text_size(12).text_color(t.dim).child("Side by side in one tab")).child(button(t, "start-all", `Open ${total}`, () => this.startAll(), { primary: true, iconName: "columns" }))))
      .when(Boolean(this.error), (e) => e.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .children((this.needed ?? []).slice(0, 1).map((n) => needs(t, this, n.id, n.label, (cx) => this.look(cx))))
      .child(div().flex_1())
      .child(h_flex().gap(8).items_center().h(36).px(10).rounded(10).bg(t.background).border_1().border_color(t.border)
        .child(glyph("globe", 14, t.muted)).child(Input.new(this.url).flex_1().min_w(0).text_size(12.5).text_color(t.foreground))
        .child(iconButton(t, "open-page", "right", "Open page", () => this.page())));
  }
}

export class StripView {
  constructor(_p, cx) {
    this.width = 300;
    if (checking()) return;
    cx.timer.every(1000, (cx) => followBots(cx));
    cx.timer.every(700, () => { unstick(); helpers(); reap(); });
    cx.timer.every(40, () => refocus());
    cx.timer.every(2000, () => readMeters()); // the Resource panel's graphs go on while it is closed
    cx.spawn(async () => { for (;;) if (await nextCommand() === "mode") otherMode(); });
  }

  render() {
    const t = theme(), chats = openChats();
    const narrow = this.width < 130, apart = elsewhere().length;
    const root = v_flex().id("tern-strip").size_full().px(8).py(6).gap(4).text_size(12.5).text_color(t.foreground)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    const starters = AGENTS.map((a) => h_flex().id(`new-${a.id}`).h(30).flex_1().min_w(0).gap(6).items_center().justify_center().rounded(9).cursor_pointer()
      .bg(t.raised).border_1().border_color(t.border).hover((s) => s.bg(t.hover)).tooltip(`New ${a.name} chat (right-click: new tab)`)
      .on_click(() => openChat(a.id, placeNow())).on_mouse_down("right", () => openChat(a.id, "tab"))
      .child(mark(t, a, 16)));
    const other = (id, icon, label, tip, go) => h_flex().id(`new-${id}`).h(28).flex_1().min_w(0).gap(6).items_center().justify_center().rounded(9).cursor_pointer().text_size(12).text_color(t.muted)
      .border_1().border_color(t.border).hover((s) => s.bg(t.hover)).tooltip(`${tip} (right-click: new tab)`).on_click(() => go(placeNow())).on_mouse_down("right", () => go("tab"))
      .child(glyph(icon, 13, t.muted)).when(this.width >= 130, (e) => e.child(div().truncate().child(label)));
    const others = [other("terminal", "terminal", "Terminal", "Open a terminal beside this", (where) => openTerminal(where)),
      other("page", "read", "PDF · HTML", "Choose a PDF or HTML file to open beside this", (where) => pickPages(where).catch((e) => notify({ title: "Couldn't open the file", body: e.message, level: "error" })))];
    if (narrow) return root.items_center().children([...starters, ...others].map((e) => e.w(30).flex_none()));
    return root
      .child(h_flex().gap(5).children(starters)
        .child(iconButton(t, "launcher", "plus", "Open a chat, HTML or PDF…", () => openOverlay({ mod: MOD, kind: "dialog", width: 460, height: 470, props: { at: here() } }))))
      .child(h_flex().gap(5).children(others))
      .when(chats.length > 1 && apart > 0, (e) => e.child(h_flex().id("gather").h(26).flex_none().px(8).gap(8).items_center().rounded(8).cursor_pointer().text_size(11.5).text_color(t.muted).hover((s) => s.bg(t.hover))
        .tooltip("Moves the chats in other tabs to this tab").on_click(() => gather()).child(glyph("columns", 13, t.muted)).child("Gather on one screen")))
      .child(botsHead(t))
      .child(v_flex().id("tern-bots").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(stripBots(t)));
  }
}
