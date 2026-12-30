// A chat's right-click menu, as a terminal's has (tern-pane/menu.js): a chat or a terminal beside it, its name, zoom, end.
// A popup with props { view: "chat-menu", key }. Up and Down move, Enter runs, Esc closes.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, keys, openOverlay, panes, props, run, spaces, theme, window as win } from "herdr";
import { MOD, beside, forChat, lookAgents, openChat } from "./api.js";
import { icon, mark } from "./ui.js";
import { startNaming } from "./find.js";
import { shortcut } from "./shortcut.js";

const ROW = 31, LINE = 9, EDGE = 5;
const views = new Map(); // key -> {view, open, act}: the chat it was opened on, and what was picked
const shipped = (name) => `mods/workspace-chrome/${name}.svg`;

/** A terminal beside the chat, in the chat's folder when that is on the Space's computer. */
function terminal(view, direction) {
  const tab = panes().find((p) => p.pane === view.pane)?.tab, machine = spaces().find((s) => s.tabs.some((x) => x.id === tab))?.machine ?? null;
  run("pane.focus", { pane: view.pane });
  run("terminal.open", { place: direction, ...(machine === view.machine && view.cwd && view.cwd !== "~" ? { folder: view.cwd } : {}) });
}

/** What the menu offers for this chat now: {id, name, icon, pick(cx), command?}. */
export function items(view) {
  const all = panes(), own = all.find((p) => p.pane === view.pane), h = view.head;
  const chat = (agent) => openChat(agent, { pane: view.pane, direction: beside(view.pane) }, view);
  return [
    ...(own ? [{ id: "chat", name: "Chatting", icon: icon("chat"), pick: () => chat(view.agent.id), chat }] : []),
    ...(h?.canName && !h.bot && h.title ? [{ id: "rename", name: "Rename", icon: shipped("square-pen"), pick: (cx) => startNaming(view, cx) }] : []),
    ...(own ? [
      { id: "right", name: "Split right", icon: shipped("panel-right"), command: "pane.split:right", pick: () => terminal(view, "right") },
      { id: "down", name: "Split down", icon: shipped("panel-bottom"), command: "pane.split:down", pick: () => terminal(view, "down") },
    ] : []),
    ...(own && all.some((p) => p.tab === own.tab && p !== own) ? [{ id: "zoom", name: own.zoomed ? "Unzoom" : "Zoom", icon: shipped("square"), command: "pane.zoom", pick: () => run("pane.zoom", { pane: view.pane }) }] : []),
    { id: "end", name: "End chat", icon: shipped("x"), command: "pane.close", line: true, pick: (cx) => view.end(cx) },
  ];
}

export function openMenu(view, cx) {
  view.claim(true);
  view.menu = null;
  cx.notify();
  // What is picked runs in the chat's own turn: the menu's timers and fields go away with the menu.
  const now = { view, open: true, act: null };
  views.set(view.key, now);
  cx.spawn(async (cx) => {
    while (now.open && !view.gone && views.get(view.key) === now) await cx.sleep(40);
    if (views.get(view.key) === now) views.delete(view.key);
    if (now.act && !view.gone) now.act(cx);
  });
  const list = items(view);
  openOverlay({ mod: MOD, kind: "popup", at: "pointer", width: 250, height: list.length * ROW + LINE + 2 * EDGE + 2, props: { view: "chat-menu", key: view.key } });
}

export class ChatMenu {
  constructor(p, cx) {
    this.from = views.get(p.key);
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
    lookAgents(cx);
  }

  choose(act) {
    this.from.act = act;
    this.from.open = false;
    closeOverlay(props()?.overlay);
  }

  close() { if (this.from) this.from.open = false; }

  render() {
    const t = theme(), view = this.from?.view, list = view && !view.gone ? items(view) : [], mac = win()?.platform === "macos";
    return v_flex().id("chat-menu").track_focus(this.handle).w_full().min_h(0).p(EDGE).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape" || !list.length) return closeOverlay(props().overlay);
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") return this.choose(list[this.at].pick);
        else return;
        cx.notify();
      })
      .children(list.map((o, i) => v_flex()
        .when(Boolean(o.line), (e) => e.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex().id(`mi-${o.id}`).h(ROW).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .when(i === this.at, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click(() => this.choose(o.pick))
          .child(svg(o.icon).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().child(o.name))
          .when(Boolean(o.chat), (e) => e.child(h_flex().flex_none().gap(2).children(forChat(view.machine).map((a) => h_flex().id(`chat-${a.id}`).size(24).items_center().justify_center().rounded(6)
            .bg(a.id === view.agent.id ? t.hover : "#00000000").hover((s) => s.bg(t.selected)).tooltip(`Chat with ${a.name}`)
            .on_click((_e, cx) => { cx.stop_propagation(); this.choose(() => o.chat(a.id)); }).child(mark(t, a, 14))))))
          .when(Boolean(o.command), (e) => e.child(div().flex_none().text_size(11).text_color(t.dim).child(shortcut(keys(), o.command, mac)))))));
  }
}
