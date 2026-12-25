# Tern

Claude Code, Codex and Antigravity as native chat panels inside Herdr, driven directly over ACP instead of through a terminal. Three buttons in the sidebar start a chat; its panel shows the conversation, folded tool work, diffs and approvals. HTML pages and PDFs open in panels beside it, and a bar along the foot shows CPU, memory, GPU, disk and agent usage. The colors are Herdr's own Atom One Dark and Paper. The interface text is Korean. The idea comes from [Tern](https://github.com/stencil-hq/tern); the code is new.

![Tern](preview.png)

## What you see

- **Sidebar, top:** the shipped search row (42 px), then a 164 px block: three equal buttons (Claude, Codex, AGY), a plus for the launcher, and the open chats, 28 px a row: icon, title, folder, status dot. Below it are the shipped Spaces and Agents lists.
- **Main area:** the shipped tabs (42 px) over panes drawn as cards: 8 px gaps, 12 px corners, a 1 px border.
- **Chat panel:** a title row with past chats, new chat and web page buttons; the transcript in a centered column; the composer, a rounded box with a thin context meter on its top edge, chips for model, effort and mode, the usage limit, the token count and a round send button.
- **Page panel:** back, reload, an address field, a two-way switch (읽기 reader, 화면 page), open in the browser, attach to a chat. A PDF adds its title, zoom and page count.
- **Launcher:** a 460 x 470 dialog with the three agents (keys 1 to 3), where to open (new tab, right, below) and a field for an address or a file path.
- **Foot, 32 px:** the folder and branch on the left; working and waiting agents, usage, CPU, memory, GPU, disk and a clock on the right. Items drop out as the window narrows.

## How it behaves

- **Status:** working is a turning ring, waiting for an answer is a red dot, failed is also red, idle is a gray dot. Waiting chats come first in the sidebar list. A toast tells when a chat you aren't looking at finishes.
- **Sending:** Enter sends, Shift+Enter breaks the line, `/` lists the agent's commands. A message sent while the agent works waits in a queue.
- **BTW:** `/btw question` (or the BTW chip) asks beside the work without stopping it, with all three agents. The answer comes in its own purple card over the composer: question, Markdown answer, copy, put into the composer, fold, and arrows between up to ten. It runs in a `session/fork` in a mode that asks before acting, every request is refused, and the fork is closed and deleted, so the main conversation never holds it. Antigravity can't delete a fork: it's only left out of the history list (`btw.json`).
- **Approvals:** the command or change is shown in a card with the agent's own choices as buttons.
- **Finished turns** fold to one line: how long, how many tools, lines added and removed. Click to open. An HTML or PDF file the agent wrote gets a button that opens it beside the chat.
- **Pages:** links work in both modes. A page from this computer is read again when the agent finishes. PDF pages are drawn as they scroll into view.
- **Widgets:** click CPU, memory, GPU, disk or usage for a card with a graph and the busiest processes.
- **Chats outlive the window:** closing or reloading Herdr doesn't end a turn, and a panel that comes back shows its conversation again.
- **Layout options:** where chats open, the widget bar and each widget, and the pane gap (4, 8 or 12).

## Built from

- `layouts/tern.json`: the shipped `main` layout with two more blocks, `tern-strip` in the sidebar and `tern-widgets` at the foot, and `link_handlers: ["tern"]`. Every other mod it names ships with Herdr. Themes: `paper` and `atom-one-dark`.
- `mods/tern`: one mod; `props().view` picks its face: `chat` {agent, cwd, key}, `page` {url, cwd, key}, `strip`, `widgets`, `meter` {kind}, or none for the launcher.
- Herdr functions: `exec`, `shared`/`setShared` (who is open, by key), `panes`, `focused`, `openOverlay`, `layoutOptions`, `notify`, `run` with `tab.new`, `pane.split` and `pane.rename`; `localStorage` keeps each copy's pane.
- **The bridge**, `mods/tern/bridge/server.mjs`: a Node process on 127.0.0.1 with a random port and token. It holds the conversations and speaks ACP (JSON-RPC on stdio) to `agy acp`, `@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp`. One long request, `watch`, follows every chat. It quits after it has been idle for a while.
- **HTML:** Edge or Chrome, headless, over the DevTools protocol, for the picture and the links; Readability, linkedom and Turndown for the text. **PDF:** pdf.js with @napi-rs/canvas.
- **Files outside the mod:** npm packages, chat ids and the log in `~/.local/share/herdr-tern`; page pictures in Herdr's `data/tern/shots`. Conversations stay in each agent's own history.

## Watch out

- **Needs** Node.js with npm, and each agent installed and signed in on this computer. The first time, the launcher shows an install button for the npm packages (about 900 MB for the Claude and Codex adapters); nothing is installed before it is pressed. Versions are pinned in `bridge/setup.mjs`.
- **What it can do:** it runs programs, reads the files you open and loads the web addresses you give it. An agent has the same powers as in a terminal; check the mode chip.
- `image()` only draws files under Herdr's own folder, by relative path. A picture anywhere else fails with "invalid format".
- A bare number in `line_height` is a multiplier, not pixels.
- A mod pane isn't told its own id: take the focused pane when a new one starts and keep it in `localStorage`.
- Hold one long request for all chats, not one per chat.
- Built and tried on Windows 11 only. macOS and Linux paths are in the code but not tried. Chats run on this computer, not on remote ones. GPU numbers need `nvidia-smi`.
- Without Edge or Chrome, pages show in reader mode only. Pages behind a sign-in aren't reachable: the browser has a profile of its own.

## Done when

- Each of the three buttons opens a chat that connects and answers.
- Asking Codex or Antigravity to run a command shows an approval card, and allowing it finishes the turn.
- Asking for an HTML file shows a button that opens it, and changing the file through the chat updates the open page.
- A PDF opens with its page count and sharp pages.
- After closing and reopening Herdr, a chat shows its earlier conversation.
- `/btw` during a turn answers in its card while the turn goes on, and leaves nothing in the transcript.
- The CPU widget moves, and its card lists processes.
- `herdr-app check` passes for `mods/tern`, and `herdr-app status` has no errors.
