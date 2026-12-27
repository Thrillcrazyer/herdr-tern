// Tern's agent chat, for Herdr. One mod, a few faces (props.view):
//   chat   an agent (Claude Code, Codex, Antigravity) over the Agent Client Protocol, drawn natively
//   chat-menu   a chat's right-click menu
//   page   an HTML page or a PDF read without a web view: as text, or as it looks
//   bot, bot-edit   a bot's page (no id: all of them), and the dialog that makes or changes one
//   bots   the sidebar's Bots list
//   agents the sidebar's Agents list: agents in terminals, chats and pages together
//   usage  the sidebar's block of the agents' limits: how much is used, and when it starts over; usage-card is what it opens
//   widgets, meter   the skin's widget bar (CPU, memory, GPU…) and the card a widget opens
//   stack  stage 0 of a card's stack: machine, folder, agent and details
//   git    the focused pane's repository: graph, inspector, diff
//   todo   the to-do board over the panes
//   machines   the Resource panel: graphs of each computer
//   (none) the launcher dialog
import { View } from "gpui-kit";
import { props } from "herdr";
import { ChatView } from "./chat.js";
import { ChatMenu } from "./chatmenu.js";
import { PageView } from "./page.js";
import { LaunchView } from "./launch.js";
import { RosterView } from "./roster.js";
import { BotEdit, BotList, BotView } from "./bots.js";
import { WidgetsView, MeterView } from "./widgets.js";
import { GitView } from "./git.js";
import { TodoView } from "./todo.js";
import { SetupView } from "./setup.js";
import { MachinesView } from "./machines.js";
import { UsageCard, UsageView } from "./usage.js";

export default class Tern extends View {
  init(_props, cx) {
    const p = props() ?? {};
    const Face = p.view === "agents" ? RosterView : p.view === "chat" ? ChatView : p.view === "chat-menu" ? ChatMenu : p.view === "page" ? PageView : p.view === "bots" ? BotList : p.view === "bot" ? BotView : p.view === "bot-edit" ? BotEdit : p.view === "git" ? GitView : p.view === "todo" ? TodoView : p.view === "machines" ? MachinesView : p.view === "stack" ? SetupView : p.view === "usage" ? UsageView : p.view === "usage-card" ? UsageCard
      : p.view === "widgets" ? WidgetsView : p.view === "meter" ? MeterView : LaunchView;
    this.face = new Face(p, cx);
  }
  render(cx) { return this.face.render(cx); }
  async close(cx) { await this.face.close?.(cx); }
}
