# Tern

Claude Code, Codex and Antigravity as native chat panels inside Herdr, driven directly over ACP instead of through a terminal. Three buttons in the sidebar start a chat; its panel shows the conversation, folded tool work, diffs and approvals. HTML pages and PDFs open in panels beside it, and a bar along the foot shows CPU, memory, GPU, disk and agent usage. The colors are Herdr's own Atom One Dark and Paper. The interface text is Korean. The idea comes from [Tern](https://github.com/stencil-hq/tern); the code is new.

![Tern](preview.png)

## What you see

- **Sidebar, top:** the shipped search row (42 px), then a 164 px block: three equal buttons (Claude, Codex, AGY), a plus for the launcher, and the open chats, 28 px a row: icon, title, folder, status dot. Below it are the shipped Spaces and Agents lists.
- **Main area:** the shipped tabs (42 px) over panes drawn as cards: 8 px gaps, 12 px corners, a 1 px border.
- **Chat panel:** a title row with past chats, new chat and web page buttons; the transcript in a centered column; the composer, a rounded box with a thin context meter on its top edge, chips for model, effort and mode, the usage limit, the token count and a round send button.
- **Page panel:** back, reload, an address field, a two-way switch (Reader, Page), open in the browser, attach to a chat. A PDF adds its title, zoom and page count.
- **Agents of an agent:** a card in the transcript with a line for each one: a turning ring, a check or a cross, its name and kind, what it's doing now, tools and time. A line opens to what it was asked, what it did and its answer; Claude's and Codex's can be stopped one by one. While any runs, a chip over the composer opens all of them, the sidebar row shows how many, and an approval says which one asks.
- **Past conversations:** `/resume` (with words to look for) or the clock button opens a searchable list over the composer, of this folder or of every folder; arrows and Enter pick, the arrow button opens one in a new tab. An empty chat offers the latest five. `/new` starts over.
- **Launcher:** a 460 x 470 dialog with the three agents (keys 1 to 3), where to open (new tab, right, below) and a field for an address or a file path.
- **Bots:** a list in the sidebar, under the buttons. A bot row has its emoji on a tinted tile, how much needs you, a button for its page and a fold with its conversations and workers. Its page: what needs you, a box for new work, its spaces, sessions, workers, schedules and memory. The 560 x 700 dialog sets name, face, color, purpose, agent, folder and the spaces it works across, each with what it is for.
- **Foot, 32 px:** the folder and branch on the left; working and waiting agents, usage, CPU, memory, GPU, disk and a clock on the right. Items drop out as the window narrows.

## How it behaves

- **Agents list:** `roster.js` (view `agents`) stands where the layout had Herdr's own list, which shows only terminals that report a status. It has agents in terminals with their helpers, chats, and open pages and PDFs, by status or by space, with pins (a terminal's is Herdr's own, a chat's is in shared `tern.pins`). A right click marks an idle one unread. A chat that ended its turn unseen is Done until it's looked at. Herdr's tab and space dots still count terminals only.
- **Status:** working is a turning ring, waiting for an answer is a red dot, failed is also red, idle is a gray dot. Those that wait for an answer come first in the Agents list. A toast tells when a chat you aren't looking at finishes.
- **Sending:** Enter sends, Shift+Enter breaks the line, `/` lists the agent's commands (Up, Down, Tab, Enter choose). Up and Down on the first and last row walk through earlier messages, kept by agent and folder in `history.json`; Down past the newest gives the draft back.
- **Computers:** a chat belongs to the shown space's computer and starts in the focused pane's folder there. For another computer the bridge asks `hc machine ls` how to reach it and runs the same ACP adapter over ssh (or the machine's own command), one process per agent and computer (`bridge/remote.mjs`). `hc exec` can't carry it: it ends after 10 minutes and gives its output at the end. What is missing there (the agent, Node.js 20, the adapter) one button in the chat installs, over `hc exec` and only the missing parts; signing in is a terminal there, for Codex with `--device-auth`. Many new ssh connections in a short time can make a firewall block the computer, so don't reconnect in a loop.
- **Past chats:** those of the agents' terminals are in the list too. Conversations that are only a slash command, as usage meters leave by the hundred, are left out. Codex refuses to load a conversation a terminal has open: it is forked, the copy is read, and the copy is deleted when nobody wrote in it.
- **Queue:** a message sent while the agent works waits in a row above the composer, with buttons to hand it over now, change it or drop it; Up in an empty field takes the last one back. Claude Code and Codex get it when the running tool ends (`_session/steering`, `idleBehavior: "promptRequired"`), else when the turn does. Ctrl+Enter hands it over at once. Antigravity has no steering, and a second `session/prompt` ends its turn: there Ctrl+Enter stops the turn first. `/` commands always wait for the end. Stop holds what waits.
- **BTW:** `/btw question` (or the BTW chip) asks beside the work without stopping it, with all three agents. The answer comes in its own purple card over the composer: question, Markdown answer, copy, put into the composer, fold, and arrows between up to ten. It runs in a `session/fork` in a mode that asks before acting, every request is refused, and the fork is closed and deleted, so the main conversation never holds it. Antigravity can't delete a fork: it's only left out of the history list (`btw.json`).
- **Beside the talk:** one row of chips over the composer, there only while there's something to say: an Antigravity swarm (members, what each is doing, the narrator's overview, the board), schedules, the `/goal`, and what Claude's mods say. A chip opens its card where the BTW card opens. It only reads: the swarm plugin's files, the cron and timer tools' answers, Codex's goals database, Claude Code's `ui_status`, `ui_toast` and `ui_panes`. What a mod draws in its pane isn't sent to other programs, so only the pane's name shows. Claude and Antigravity don't say whether a goal was met. A chat with a schedule to come isn't put away while nobody looks.
- **Approvals:** the command or change is shown in a card with the agent's own choices as buttons.
- **Questions with choices** (`ask.js`, `bridge/form.mjs`): what Claude Code asks with AskUserQuestion, Codex with `request_user_input`, Antigravity with `ask_question` and MCP servers with a form comes as a card over the composer: one or several choices, their previews, an answer in your own words, several questions one after the other, or Skip. It is ACP's form elicitation.
- **Pictures and files** (`files.js`, `bridge/files.mjs`): the clip button, a drop or a paste puts a picture with the next message; of other files the path goes into the text. `@` lists the files of the chat's folder (what git knows, else a walk), on another computer too. Pictures a tool answers with show under it; they are kept in `data/tern/pictures` for two weeks.
- **Going back:** a message of yours to Claude Code can be taken out with all that followed (`session/rewind`, asked twice), and its text returns to the composer. Files stay as they are. The first message has no such point, and Codex and Antigravity don't offer it to this client.
- **Find, copy, rename, delete** (`find.js`): Ctrl+F or the magnifier finds words in the chat and copies all of it as Markdown; a click on the title renames the chat, and the bin in Past chats deletes one for good after a second click (Claude Code and Codex).
- **Bots** are agents with a name, a purpose, a memory and schedules, after [Orca](https://orca.dev/docs/bots)'s. One holds many conversations at once: a home chat and side sessions, opened as Herdr panes on one screen, in tabs, or left to run behind. They share the purpose and memory, not their transcripts.
- **A bot across spaces:** tick Herdr spaces, on any machine, and write what each is for. The bot is told the list and how to work there with `herdr-app` and `hc`, and picks the space that fits. New work can go to several spaces at once, one session or worker in each. A session for a space on another machine runs here and reaches it through `hc`.
- **Workers:** the agent in a terminal of its own, a tab in the chosen space, in a new git worktree when its folder is in a repository. Terminals labeled `tern.bot=<id>` are listed under the bot.
- **Schedules:** hourly to weekly or five cron fields, at least 10 minutes apart; each run is a fresh conversation. A schedule the bot proposes stays off until the person turns it on. One missed while the computer was off is made up within 12 hours.
- **Finished turns** fold to one line: how long, how many tools, lines added and removed. Click to open. An HTML or PDF file the agent wrote gets a button that opens it beside the chat.
- **Stopping:** Esc or the stop button ends the turn, and what waited in the queue is held until the person sends or drops it. A second press, or 8 seconds without an answer from the agent, gives the chat another process and reads the conversation again. The × in the title row, or closing the pane, ends the chat; quitting Herdr doesn't.
- **Copying:** a copy button under each message, the person's own too. Marked text is copied when the mouse lets go.
- **One screen:** new chats, pages and terminals split a pane of the shown tab, the roomiest for chats and pages (a terminal's size comes from its columns and rows) and the focused one for terminals; the sidebar has a button for each (right click: a new tab), and so does the menu in a chat's title row; and a button gathers the space's chats into one tab. An agent that another starts with `hc run` gets a pane beside it, up to four, and typing stays where it was.
- **Chat from a terminal:** a terminal's header has a chat button (right click: which agent), and its right-click menu starts with Chatting, with the three agents on the row. Either opens a chat beside that terminal, in its folder, with the agent that runs in it, else Claude. Both are `mods/tern-pane`, copies of Herdr's `sheet-pane` and `menu`; the layout names it as the pane header and as `terminal_menu`.
- **Terminal and chat:** `tern.mode` in the command palette goes from a terminal to the tab's chat and back, or opens the missing one. For a key, bind `tern.mode` in `keys.json`, for example `ctrl-shift-m`.
- **LaTeX:** MathJax draws it on this computer as pictures, in the size of the text.
- **Git, under Files:** on top, the folder, the commit your files stand on, what is left to push or pull, and every uncommitted file (a click opens its diff); then Tern's commit graph with lanes, branch and tag chips; the commit or the working tree below it; stage, commit, fetch, pull, push, branches and diffs.
- **A file's diff** (`diff.js`, `diffdata.js`): side by side or one under the other, changed words marked, folded lines that open on a click (right-click: all of them), the whole file, changes in spaces left out, and a tab of its own. It follows the file while it changes. Keys after a click in it: N/P change, J/K file, S side by side, W whole file, Esc back.
- **TODO, over the panes:** a board with Todo, Doing and Done, like Tern's. Cards take a `#category`, a due date (`@fri`, `@+3` or the calendar), subtasks and notes; drag them between lanes. Two buttons on a card copy it or send it to an agent (`send.js`): the one in use, or the one picked in the bar; terminals get it through `hc send`, chats through the bridge. It folds, resizes and fills the main area. The cards are plain Markdown in `data/tern/TODO.md` in Herdr's folder, in the format of Tern's board blocks.
- **Chats read by agents:** `node mods/tern/read-chats.mjs` lists the chats and prints one's turns; it only reads. `skills/herdr-chats` tells agents about it: copy that folder into `~/.claude/skills`, `~/.agents/skills` and `~/.gemini/skills`.
- **Resource, at the right beside Files:** every computer that has a space, compared by CPU, memory, GPU, VRAM or network, and for the chosen one graphs over 5 minutes to an hour, a cell for each core, disks and the busiest programs. The hour is kept while Herdr runs. The button is in `mods/tern-tabs`, a copy of Herdr's `sheet-tabs` with Resource in the place of Changes.
- **Pages:** links work in both modes. A page from this computer is read again when the agent finishes. PDF pages are drawn as they scroll into view.
- **Widgets:** click CPU, memory, GPU, disk or usage for a card with a graph and the busiest processes.
- **Chats outlive the window:** closing or reloading Herdr doesn't end a turn, and a panel that comes back shows its conversation again.
- **Layout options:** where chats open, the widget bar and each widget, and the pane gap (4, 8 or 12).

## Built from

- `layouts/tern.json`: the shipped `main` layout with two more blocks, `tern-strip` in the sidebar (first of `sidebar-lists`, so its lower edge can be dragged) and `tern-widgets` at the foot, and `link_handlers: ["tern"]`. Every other mod it names ships with Herdr. Themes: `paper` and `atom-one-dark`.
- `mods/tern`: one mod; `props().view` picks its face: `chat` {agent, cwd, key}, `page` {url, cwd, key}, `strip`, `widgets`, `meter` {kind}, or none for the launcher.
- Herdr functions: `exec`, `shared`/`setShared` (who is open, by key), `panes`, `focused`, `openOverlay`, `layoutOptions`, `notify`, `run` with `tab.new`, `pane.split` and `pane.rename`; `localStorage` keeps each copy's pane.
- **The bridge**, `mods/tern/bridge/server.mjs`: a Node process on 127.0.0.1 with a random port and token. It holds the conversations and speaks ACP (JSON-RPC on stdio) to `agy acp`, `@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp`. One long request, `watch`, follows every chat. It quits after it has been idle for a while.
- **Bots:** `bots.js` (views `bot` {id, key} and `bot-edit` {id}, and the strip's list) and `bridge/bots.mjs`, whose `BotChat` extends the bridge's chat: it puts who the bot is before a conversation's first message, and carries out `<remember>`, `<forget>` and `<schedule>` tags in a reply. Files: `bots/<id>/bot.json`, `SOUL.md` and `MEMORY.md` in the data folder; a deleted bot goes to `bots/.removed`.
- **HTML:** Edge or Chrome, headless, over the DevTools protocol, for the picture and the links; Readability, linkedom and Turndown for the text. **PDF:** pdf.js with @napi-rs/canvas.
- **Files outside the mod:** npm packages, chat ids and the log in `~/.local/share/herdr-tern`; page pictures in Herdr's `data/tern/shots`. Conversations stay in each agent's own history.

## Watch out

- A key bound with `cx.bind_keys` is lost to the text field, and `cx.propagate()` doesn't give it back: bind under a `key_context` that is there only while the key is yours. Old bindings stay until Herdr restarts.
- `keys()` takes about 10 ms: never call it from `render`. Build only the rows shown: a chat of 1,200 entries took 60 ms a frame when all were built, 3 to 4 ms now.
- **Needs** Node.js with npm, and each agent installed and signed in on this computer. The first time, the launcher shows an install button for the npm packages (about 900 MB for the Claude and Codex adapters); nothing is installed before it is pressed. Versions are pinned in `bridge/setup.mjs`.
- **What it can do:** it runs programs, reads the files you open and loads the web addresses you give it. An agent has the same powers as in a terminal; check the mode chip.
- **Schedules** run while the bridge does: from when Herdr was last opened until the computer goes off. A step that needs approval waits for the person. The permission mode picked in one of a bot's chats is used elsewhere only if the dialog's switch is on.
- A worker in a folder Claude Code hasn't seen asks whether to trust it; until then its task waits.
- Not in it from Orca: Slack, GitHub, Linear and Telegram connectors, group rooms, nightly memory upkeep, the phone.
- `image()` only draws files under Herdr's own folder, by relative path. A picture anywhere else fails with "invalid format".
- A bare number in `line_height` is a multiplier, not pixels.
- A mod pane isn't told its own id: take the focused pane when a new one starts and keep it in `localStorage`.
- Hold one long request for all chats, not one per chat.
- Built and tried on Windows 11 only. macOS and Linux paths are in the code but not tried. Chats run on this computer, not on remote ones. GPU numbers need `nvidia-smi`.
- Without Edge or Chrome, pages show in reader mode only. Pages behind a sign-in aren't reachable: the browser has a profile of its own.

## Done when

- Each of the three buttons opens a chat that connects and answers.
- A bot with two spaces, asked about both, looks in the right one for each, and "Start 2 and show" opens a session in each side by side.
- "Remember that…" in one of its chats shows under Memory and is known in the next; running a schedule by hand adds a finished run.
- Asking Codex or Antigravity to run a command shows an approval card, and allowing it finishes the turn.
- Asking for an HTML file shows a button that opens it, and changing the file through the chat updates the open page.
- A PDF opens with its page count and sharp pages.
- After closing and reopening Herdr, a chat shows its earlier conversation.
- `/btw` during a turn answers in its card while the turn goes on, and leaves nothing in the transcript.
- The CPU widget moves, and its card lists processes.
- `herdr-app check` passes for `mods/tern`, and `herdr-app status` has no errors.
