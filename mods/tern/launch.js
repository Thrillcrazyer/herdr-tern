// The launcher dialog and the skin's sidebar strip.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, run, openOverlay, closeOverlay, focused, layoutOptions, settings, shared, setShared, checking } from "herdr";
import { AGENTS, MOD, agentOf, api, baseName, folderHere, openChat, openChats, openPage } from "./api.js";
import { glyph, iconButton, mark, needs, spinner, tint } from "./ui.js";

export const placeNow = () => { const v = layoutOptions()?.chat_place ?? shared("tern.place"); return ["tab", "right", "down"].includes(v) ? v : "tab"; };

export class LaunchView {
  constructor(p, cx) {
    this.overlay = p.overlay;
    this.cwd = p.cwd ?? folderHere();
    this.where = placeNow();
    this.at = 0;
    this.missing = {};
    this.url = InputState.new({ placeholder: "주소 또는 .html · .pdf 파일 경로" });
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

  start(agent) { closeOverlay(this.overlay); openChat(agent.id, this.where, this.cwd); }
  page() { const url = this.url.value().trim(); if (!url) return; closeOverlay(this.overlay); openPage(url, { cwd: this.cwd, where: this.where }); }

  render() {
    const t = theme();
    const places = [["tab", "새 탭"], ["right", "오른쪽"], ["down", "아래"]];
    return v_flex().size_full().p(16).gap(12).bg(t.popover).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % AGENTS.length;
        else if (e.key === "up") this.at = (this.at + AGENTS.length - 1) % AGENTS.length;
        else if (/^[1-3]$/.test(e.key) && this.handle.is_focused?.() !== false && !this.url.value()) return this.start(AGENTS[e.key - 1]);
        else if (e.key === "enter" && !this.url.value()) return this.start(AGENTS[this.at]);
        else return;
        cx.notify();
      })
      .child(h_flex().items_center().gap(8)
        .child(div().text_size(15).font_semibold().child("새 에이전트 채팅"))
        .child(div().flex_1())
        .child(h_flex().p(2).gap(2).rounded(8).bg(t.background).border_1().border_color(t.border).children(places.map(([id, label]) =>
          div().id(`place-${id}`).px(9).py(3).rounded(6).cursor_pointer().text_size(11.5).bg(this.where === id ? t.selected : "#00000000")
            .text_color(this.where === id ? t.foreground : t.muted)
            .on_click((_e, cx) => { this.where = id; setShared("tern.place", id); cx.notify(); }).child(label)))))
      .child(h_flex().gap(6).items_center().text_size(12).text_color(t.dim).child(glyph("terminal", 12, t.dim)).child(div().truncate().child(this.cwd)))
      .child(v_flex().gap(4).children(AGENTS.map((a, i) => h_flex().id(`agent-${a.id}`).h(54).px(12).gap(12).items_center().rounded(12).cursor_pointer()
        .border_1().border_color(i === this.at ? t.accent : t.border).bg(i === this.at ? tint(t.accent, "14") : t.surface).hover((s) => s.bg(t.hover))
        .on_click(() => this.start(a))
        .child(mark(t, a, 22))
        .child(v_flex().flex_1().min_w(0).child(div().font_medium().child(a.name))
          .child(div().text_size(11.5).truncate().text_color(this.missing[a.id] ? t.blocked : t.dim).child(this.missing[a.id] ?? "ACP로 직접 연결 · 이 컴퓨터")))
        .child(div().px(6).py(1).rounded(5).bg(t.raised).text_size(11).text_color(t.dim).child(String(i + 1))))))
      .when(Boolean(this.error), (e) => e.child(div().text_size(12).text_color(t.blocked).child(this.error)))
      .children((this.needed ?? []).slice(0, 1).map((n) => needs(t, this, n.id, n.label, (cx) => this.look(cx))))
      .child(div().flex_1())
      .child(h_flex().gap(8).items_center().h(36).px(10).rounded(10).bg(t.background).border_1().border_color(t.border)
        .child(glyph("globe", 14, t.muted)).child(Input.new(this.url).flex_1().min_w(0).text_size(12.5).text_color(t.foreground))
        .child(iconButton(t, "open-page", "right", "페이지 열기", () => this.page())));
  }
}

const STATE = { working: "working", blocked: "blocked", failed: "blocked", ready: "idle", starting: "unknown" };

// The list is short: a chat that waits for an answer comes first, then the working ones.
const urgent = (c) => (c.state === "blocked" ? 0 : c.state === "failed" ? 1 : c.state === "working" ? 2 : 3);

export class StripView {
  constructor() { this.width = 300; }

  render() {
    const t = theme(), chats = openChats().sort((a, b) => urgent(a) - urgent(b) || a.opened - b.opened), here = focused()?.pane;
    const narrow = this.width < 130;
    const root = v_flex().id("tern-strip").size_full().px(8).py(6).gap(4).text_size(12.5).text_color(t.foreground)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    const starters = AGENTS.map((a) => h_flex().id(`new-${a.id}`).h(30).flex_1().min_w(0).gap(6).items_center().justify_center().rounded(9).cursor_pointer()
      .bg(t.raised).border_1().border_color(t.border).hover((s) => s.bg(t.hover)).tooltip(`${a.name} 채팅 열기 (우클릭: 오른쪽에 나란히)`)
      .on_click(() => openChat(a.id, placeNow())).on_mouse_down("right", () => openChat(a.id, "right"))
      .child(mark(t, a, 14)).when(this.width >= 235, (e) => e.child(div().truncate().text_size(12).child(a.short))));
    if (narrow) return root.items_center().children(starters.map((e) => e.w(30).flex_none()));
    return root
      .child(h_flex().gap(5).children(starters)
        .child(iconButton(t, "launcher", "plus", "채팅 / HTML · PDF 열기…", () => openOverlay({ mod: MOD, kind: "dialog", width: 460, height: 470, props: { cwd: folderHere() } }))))
      .child(v_flex().id("tern-chats").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(chats.map((c) => {
        const color = t[STATE[c.state] ?? "unknown"];
        return h_flex().id(`chat-${c.key}`).h(28).flex_none().px(8).gap(8).items_center().rounded(8).cursor_pointer()
          .bg(c.pane === here ? t.selected : "#00000000").hover((s) => s.bg(t.hover)).on_click(() => run("pane.focus", { pane: c.pane }))
          .child(mark(t, agentOf(c.agent), 13))
          .child(div().flex_1().min_w(0).truncate().child(c.title || agentOf(c.agent).name))
          .child(div().flex_none().max_w(90).truncate().text_size(11).text_color(t.dim).child(baseName(c.cwd)))
          .child(c.state === "working" ? spinner(color, 11) : div().size(7).flex_none().rounded(4).bg(color));
      })).when(!chats.length, (e) => e.child(div().px(8).py(4).text_size(11.5).text_color(t.dim).child("열린 채팅이 없습니다"))));
  }
}
