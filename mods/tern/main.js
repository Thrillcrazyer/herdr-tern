// Tern's agent chat, for Herdr. One mod, a few faces (props.view):
//   chat   an agent (Claude Code, Codex, Antigravity) over the Agent Client Protocol, drawn natively
//   chat-menu   a chat's right-click menu
//   page   an HTML page or a PDF read without a web view: as text, or as it looks
//   bot, bot-edit   a bot's page (no id: all of them), and the dialog that makes or changes one
//   bots   the sidebar's Bots list
//   agents the sidebar's Agents list: agents in terminals, chats and pages together
//   usage  the sidebar's block of the agents' limits: how much is used, and when it starts over; usage-card is what it opens
//   spaces, files, file-menu, file, search   the Spaces list, the file tree with its menu, a file in a pane, and words in files
//   widgets, meter   the skin's widget bar (CPU, memory, GPU…) and the card a widget opens
//   stack  stage 0 of a card's stack: machine, folder, agent and details
//   git    the focused pane's repository: graph, inspector, diff
//   todo   the to-do board over the panes
//   shelf  the Todo shelf at the top right: the person's own to-dos
//   live   the Live panel: what was asked in the Space, by time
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
import { LiveView } from "./live.js";
import { ShelfView } from "./shelfview.js";
import { SetupView } from "./setup.js";
import { MachinesView } from "./machines.js";
import { UsageCard, UsageView } from "./usage.js";
import { SpacesView } from "./spaces.js";
import { FileMenu, TreeView } from "./tree.js";
import { FileView } from "./file.js";
import { SearchView } from "./search.js";
import { Shell } from "./shell.js";

export default class Tern extends View {
  init(_props, cx) {
    const p = props() ?? {};
    const Face = p.view === "agents" ? RosterView : p.view === "chat" ? ChatView : p.view === "chat-menu" ? ChatMenu : p.view === "page" ? PageView : p.view === "bots" ? BotList : p.view === "bot" ? BotView : p.view === "bot-edit" ? BotEdit : p.view === "git" ? GitView : p.view === "todo" ? TodoView : p.view === "live" ? LiveView : p.view === "shelf" ? ShelfView : p.view === "machines" ? MachinesView : p.view === "stack" ? SetupView : p.view === "usage" ? UsageView : p.view === "usage-card" ? UsageCard
      : p.view === "spaces" ? SpacesView : p.view === "files" ? TreeView : p.view === "file-menu" ? FileMenu : p.view === "file" ? FileView : p.view === "search" ? SearchView
      : p.view === "widgets" ? WidgetsView : p.view === "meter" ? MeterView : LaunchView;
    this.shell = new Shell(Face, p, cx);
  }
  render(cx) { return this.shell.render(cx); }
  async close(cx) { await this.shell.face?.close?.(cx); }
}
