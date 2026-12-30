// Modified from Herdr's `menu` mod (Apache-2.0) for Tern: a terminal's right-click menu, with Chatting first, and a tab's, with a window of its own. See NOTICE.
// Opened as a popup with props { tab: "pane", target: { pane, terminal } }. Up and Down move, Enter runs, Esc closes.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, setShared, props, closeOverlay, theme, keys, window, terminals, panes } from "herdr";
import { agentIcon, agentIn, agentsFor, chatBeside, lookAgents } from "./chat.js";

function items(p) {
  p = p ?? {};
  const tg = p.target ?? {};
  switch (p.tab) {
    case "pane": {
      // A kept sub-agent can go back under its parent, still running.
      const all = terminals();
      const term = all.find((t) => t.address === tg.terminal);
      const parent = term?.parent && all.find((t) => t.address === term.parent);
      // Once they go to the program, Shift+right-click still opens this menu.
      const toProgram = term?.labels?.["herdr.right-click"] === "program";
      // A terminal shown outside a tab (a layout terminal block, a window) has
      // no pane to split, zoom or close: its pane is the block's id.
      const inTab = panes().some((pane) => pane.pane === tg.pane);
      return [
        ...(inTab
          ? [
              ["Chatting", "chat", { pane: tg.pane }],
              ["Rename", "pane.rename", { pane: tg.pane }],
              ["Split right", "pane.split", { direction: "right", pane: tg.pane }],
              ["Split down", "pane.split", { direction: "down", pane: tg.pane }],
              ["Zoom", "pane.zoom", { pane: tg.pane }],
            ]
          : []),
        ...(term
          ? [
              toProgram
                ? ["Use Herdr right-click menu", "terminal.right_click", { terminal: term.address, to: "menu" }]
                : ["Send right-clicks to pane", "terminal.right_click", { terminal: term.address, to: "program" }],
            ]
          : []),
        ...(parent ? [[`Send back to ${parent.name || parent.address}`, "terminal.park", { terminal: term.address }]] : []),
        ...(inTab ? [["Close pane", "pane.close", { pane: tg.pane }]] : []),
      ];
    }
    case "tab":
      return [
        ["Rename", "tab.rename", { id: tg.id }],
        ["New tab", "tab.new", { space: tg.space }],
        ["Move to new window", "detach", { id: tg.id }],
        ["Close", "tab.close", { id: tg.id }],
      ];
    default:
      return [];
  }
}

function menuIcon(command, args) {
  if (command === "chat") return "mods/tern-pane/chat.svg";
  if (command === "detach") return "mods/tabs/win-restore.svg";
  const name = command.endsWith(".close") ? "x" : command.endsWith(".rename") ? "square-pen" : command.endsWith(".new") ? "plus" : command === "worktree" ? "git-branch" : command === "app.help" ? "terminal" : command === "app.theme" ? "settings" : command === "pane.split" ? (args?.direction === "down" ? "panel-bottom" : "panel-right") : command === "pane.zoom" ? "square" : "terminal";
  return `mods/workspace-chrome/${name}.svg`;
}

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

// The key bound to a command, for the hint on the right.
function shortcut(name, args) {
  // `pane.split:right` binds pane.split with { direction: "right" }.
  const value = args && Object.values(args)[0];
  const k = keys().find((b) => b.section === "global" && (b.action === name || b.action === `${name}:${value}`));
  return formatShortcut(k?.keys, window()?.platform === "macos");
}

export class Menu {
  constructor(cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
    lookAgents(cx);
  }

  choose(i, agent) {
    const it = items(props())[i];
    if (!it) return;
    closeOverlay(props()?.overlay);
    if (it[1] === "chat") chatBeside(it[2].pane, agent);
    else if (it[1] === "detach") setShared("tern.detach", { tab: it[2].id, n: Date.now() }); // tern-tabs opens it
    else run(it[1], it[2]);
  }

  render(cx) {
    const t = theme();
    const list = items(props());
    return v_flex()
      .id("menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(this.at);
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.notify();
      })
      .children(
        list.map((it, i) =>
          v_flex()
            .when(i > 0 && (it[1].endsWith(".close") || it[1] === "app.help" || (it[1] === "app.theme" && list[i - 1][1] !== "app.theme")), el => el.child(div().mx(7).my(4).h(1).bg(t.border)))
            .child(h_flex()
            .id(`mi-${i}`)
            .h(31)
            .px(8)
            .gap(9)
            .rounded(7)
            .items_center()
            .justify_between()
            .text_color(t.foreground)
            .when(i === this.at, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click(() => this.choose(i))
            .child(svg(menuIcon(it[1], it[2])).size(14).flex_none().text_color(t.muted))
            .child(div().flex_1().child(it[0]))
            .when(it[1] === "chat", el => el.child(h_flex().flex_none().gap(2).children(agentsFor(it[2].pane).map(a => h_flex().id(`chat-${a.id}`).size(24).items_center().justify_center().rounded(6)
              .bg(a === agentIn(it[2].pane) ? t.hover : "#00000000").hover(s => s.bg(t.selected)).tooltip(`Chat with ${a.name}`)
              .on_click((_e, cx) => { cx.stop_propagation(); this.choose(i, a); }).child(agentIcon(a, 14))))))
            .when(it[1] !== "chat", el => el.child(div().text_size(11).text_color(t.dim).child(shortcut(it[1], it[2]))))),
        ),
      );
  }
}

/** Which agent to chat with: the header button's right click. */
export class Picker {
  constructor(cx) { this.at = Math.max(0, agentsFor(props().pick).indexOf(agentIn(props().pick))); this.handle = cx.focus_handle(); this.handle.focus(); lookAgents(cx); }
  choose(a) { const { pick, overlay } = props(); closeOverlay(overlay); chatBeside(pick, a); }
  render() {
    const t = theme(), list = agentsFor(props().pick);
    return v_flex().id("chat-agents").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down" || e.key === "up") this.at = (this.at + (e.key === "down" ? 1 : list.length - 1)) % list.length;
        else if (e.key === "enter") return list[this.at] && this.choose(list[this.at]);
        else if (e.key === "escape") return closeOverlay(props().overlay);
        else return;
        cx.notify();
      })
      .children(list.map((a, i) => h_flex().id(`pick-${a.id}`).h(31).px(8).gap(9).rounded(7).items_center().text_color(t.foreground).when(i === this.at, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
        .on_click(() => this.choose(a)).child(agentIcon(a, 14)).child(a.name)));
  }
}
