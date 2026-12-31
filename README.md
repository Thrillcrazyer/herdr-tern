<div align="center">

# Tern for Herdr

**A custom [Herdr](https://herdr.dev) Layout that turns Herdr into a native multi-agent workspace — running Claude Code, Codex, and Antigravity directly over the [Agent Client Protocol (ACP)](https://agentclientprotocol.com) instead of inside a terminal.**

[![Type](https://img.shields.io/badge/Herdr-Custom%20Layout-8b5cf6?style=flat-square)](https://herdr.dev)
[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern Layout for Herdr workspace preview" width="100%" />

</div>

<br />

> [!NOTE]
> **Tern for Herdr** is a drop-in **Herdr Layout** (`layouts/tern.json`) powered by three companion mods (`tern`, `tern-tabs`, `tern-pane`), themed in Herdr's own **Atom One Dark** and **Paper**, with a soft aqua for lines, borders and blocks, a vivid orange for what is at work and a jasmine green for what is done (`themes/`). It adds a complete chat-first multi-agent workspace on top of Herdr without altering your existing layouts — switch back anytime with `Ctrl+Shift+L`.
>
> The idea is inspired by [Tern](https://github.com/stencil-hq/tern); the code is written from scratch. This project is independent and not affiliated with Tern, Herdr, or the makers of the AI agents.

---

## 🎬 In Action

What Tern does in the moments you meet every day. *The window is real; the shop, the agents' answers and the list of programs are examples.*

### Two agents at work, and one more question

The left agent split a review among three helpers, and you can stop each one. The right agent is still busy, so your next messages wait in a queue. `/btw` answers a side question without disturbing the work.

<img src="docs/images/agents.png" alt="Two agents at work, and one more question" width="100%" />

### An agent needs you

Approvals and questions come up as cards right above the message box: click an answer, no typing. In the sidebar the agent moves up to **Needs you**, so you see it from any Space.

<img src="docs/images/approve.png" alt="An agent needs you" width="100%" />

### From an idea to finished work

Write an idea and press **Plan**. A chat asks a few questions and turns the answer into steps. Each step gets its own agent; choices, parallel work and reviews are part of the flow. **Auto start** goes on by itself and stops where you have to decide.

<img src="docs/images/board.png" alt="From an idea to finished work" width="100%" />

### What did the agent change?

Click a changed file to see it word by word, side by side when there is room. Stage and commit next to it. Files and the commit graph stay in the right panel.

<img src="docs/images/diff.png" alt="What did the agent change?" width="100%" />

### Read the report while it is written

HTML and PDF files open in a new pane, just as they look. When an agent writes the file again, the pane shows the new version by itself.

<img src="docs/images/pages.png" alt="Read the report while it is written" width="100%" />

### Read Markdown as on GitHub

Tables, task lists, alerts, code and math. The pencil, or `Ctrl+Shift+V`, switches to the text.

<img src="docs/images/markdown.png" alt="Read Markdown as on GitHub" width="78%" />

### Work that comes back every morning

A bot has a purpose, a memory and a schedule. This one reviews the open pull requests on weekdays at 9 and remembers what your team cares about.

<img src="docs/images/bots.png" alt="Work that comes back every morning" width="100%" />

### Is the computer keeping up?

CPU, memory, GPU, network and disks of every computer that has a Space, with the programs that use the most.

<img src="docs/images/resource.png" alt="Is the computer keeping up?" width="56%" />

---

## 🗺️ Layout Architecture

Instead of replacing Herdr or forcing you into a separate app, **Tern** extends Herdr's shipped `main` layout by slotting native chat panels, bots, a TODO board, Git/Diff, HTML/PDF viewing, and live telemetry straight into Herdr's native layout blocks:

```text
┌───────────────┬─────────────────────────────────────────┬──────────────────┐
│ Search / Run  │  Tabs                  Files │Search│Res│                  │
├───────────────┼─────────────────────────────────────────┤   Files Tree     │
│ Claude│Codex│A│  ▼ TODO Board (Ideas │ Flow of steps)    │ ──────────────── │
│ Bots          ├────────────────────┬────────────────────┤   Git & Graph    │
│ ───────────── │                    │                    │   (or Multi-PC   │
│ Spaces        │   Native ACP Chat  │   Terminal / Chat  │    Resource      │
│ ───────────── │   / Bot Pane       │   / HTML·PDF·Diff  │    Monitor)      │
│ Agents Roster │                    │                    │                  │
├───────────────┴────────────────────┴────────────────────┴──────────────────┤
│ Machine · Branch                 CPU · Memory · GPU · Disk · Clock (32 px) │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Left Sidebar**: **Agent usage** (used % and reset time for Claude, Codex and Antigravity), a **Bots** list, your **Spaces** by machine (agents, commits to push or pull), and a unified **Agents Roster** (combining terminal agents, helpers, native chats, and open pages/PDFs).
- **Main Stage**: Card-styled split panes with customizable gaps (4 / 8 / 12 px), a collapsible **TODO board** for each Space above the panes, and terminal headers/menus upgraded with instant **Chatting** buttons.
- **Todo Shelf**: Your own to-dos at the top right, for all Spaces: beside the board and as high as it, or over the side panel when one is open. A click on its bar folds and unfolds it; folded, it is a part of the board's bar. It takes days (`@fri`), tags (`#work`), and one click to hand one to the board for an agent.
- **Right Side Panel**: Toggle between **Files + Git** (file tree with a built-in editor and a GitHub-style Markdown preview, commit graph, working tree, rich diff viewer), **Search** (words in every file, on any machine with git), **Resource** (multi-machine CPU/RAM/GPU/VRAM/network monitor) and **Live** (what you asked the agents of this Space, by time).
- **Bottom Footer (32 px)**: Active folder/branch plus clickable live widgets for CPU, memory, GPU, disk, and clock, and **Back / Forward** through the tabs you looked at.

---

## ✨ Why Use the Tern Layout?

Running AI coding agents inside raw terminal panes means scrolling past walls of ANSI text, waiting for turns to finish before typing follow-ups, and juggling separate apps for diffs, docs, and tasks. Switching to the **Tern Layout** gives you:

| Advantage | What It Gives You |
|---|---|
| **Non-Destructive Herdr Layout** | Installs cleanly as a switchable Herdr layout (`layouts/tern.json`). Keep all your existing Spaces, terminals, and layouts — flip back anytime with `Ctrl+Shift+L`. |
| **Native ACP, Not Terminal Wrapping** | Speaks directly over [ACP](https://agentclientprotocol.com) to render structured tool cards, inline diffs, clickable approval cards, multi-choice question forms, live context meters, and usage limits. |
| **Multi-Agent, One-Screen Command Center** | Run **Claude Code**, **Codex**, and **Antigravity** side by side in card panes. Toggle between terminal and chat (`tern.mode`) or open a chat right beside any terminal. |
| **Zero-Wait Workflow (Queue + `/btw`)** | Queue messages while an agent works — Claude Code and Codex steer mid-turn as soon as the active tool finishes. Ask `/btw` side questions without stopping or polluting the main thread. |
| **Autonomous Bots Across Spaces** | Give bots a persona (`SOUL.md`), long-term `MEMORY.md`, and cron schedules to dispatch parallel sessions or git-worktree workers across local and remote Spaces. |
| **Seamless Remote Machine Chats** | Open chats inside remote Linux/macOS Spaces over SSH — remote files, remote commands, `@` completions, and one-click remote agent/Node/ACP installation included. |
| **All-in-One Dev Cockpit** | Every layout block works together: start an agent on a TODO step in one click, auto-reload local HTML when an agent edits it, inspect word-level diffs, and monitor every machine's resources. |
| **Resilient Sessions** | Closing or reloading Herdr never interrupts a running turn. Reopening restores your full conversation, and terminal agents can read chat histories via the included `herdr-chats` skill. |

---

## 🧩 Features Built Into the Layout

### 💬 Native Multi-Agent Chat Panes
- **Three Agents, One Layout**: Start **Claude Code**, **Codex**, and **Antigravity** from the launcher (`Ctrl+P`), or directly from a terminal pane's header button and right-click menu (`mods/tern-pane`). A chat's right-click menu has the same: another chat, Split right or down, Rename, Zoom and End chat.
- **Structured Transcripts**: Finished turns fold into a single summary line (elapsed time, tool count, +/- lines) that expands on click. Tool approvals and interactive questions (`AskUserQuestion`, `request_user_input`, `ask_question`, MCP form elicitation) appear as clean cards right above the composer.
- **Power Composer**: Thin context meter, model/effort/mode chips, usage limits, token counts, image paste/drop/attach, `@` file picker (local & remote), **LaTeX math** via MathJax, `Ctrl+F` search & Markdown copy, inline rename, delete, and rewind (`session/rewind` on Claude Code).
- **Unified History (`/resume`)**: Search past conversations in the current folder or across all folders — including conversations started in terminals. Open Codex terminal sessions are safely inspected via a temporary fork that deletes itself unless you write in it.

### ⚡ Subagents, Swarms, Queue & `/btw`
- **Live Subagent Tracking**: Expandable cards show each subagent's status, tools, duration, prompt, and answer — with per-subagent stop controls for Claude Code and Codex.
- **Activity Chips**: Contextual chips appear above the composer whenever an Antigravity swarm, scheduled task, `/goal`, or Claude mod status is active.
- **Smart Message Queue**: Keep typing while the agent works. Queued messages sit above the composer with **Send Now**, **Edit**, and **Drop** controls. Claude Code and Codex absorb queued prompts as soon as the current tool finishes (`_session/steering`); `Ctrl+Enter` hands over immediately.
- **`/btw` Side Questions**: Ask quick tangent questions across all three agents in a forked read-only session. Answers appear in a dedicated purple card with copy and insert buttons — never interrupting the turn or cluttering your transcript.

### 🤖 Autonomous Bots & Schedules
- **Identity & Memory**: Inspired by Orca Bots, each bot keeps its own `SOUL.md` purpose and `MEMORY.md` persistent memory updated automatically through `<remember>` and `<forget>` tags.
- **Multi-Space Dispatch**: Assign multiple Herdr Spaces (local or remote) with notes on what each Space is for. Dispatch work across Spaces as parallel chat sessions or isolated git-worktree terminal workers.
- **Cron Schedules**: Configure hourly, daily, weekly, or 5-field cron schedules (minimum 10-minute interval). Each run starts fresh, and missed runs while offline catch up within 12 hours.

### 🌐 Remote Machine Chats
- In any Space belonging to a remote computer (`hc machine ls`, Linux or macOS), chats run natively on that machine with full access to its files, commands, `@` mentions, and past terminal histories.
- **One-Click Remote Bootstrap**: If the agent, Node.js 20, or the ACP adapter is missing there, click **Install** inside the chat to install only the missing parts into `~/.local/share/herdr-tern` on that machine (up to ~1.4 GB), then sign in via a remote terminal.
- Each remote chat opens its own SSH connection, so passwordless SSH must be configured.

### 🛠️ Integrated Workspace Blocks
- **Web, HTML & PDF Side-by-Side Panes**: Open links, local HTML reports, and sharp PDFs right beside your chat. Switch between **Reader** and rendered **Page** mode, attach pages to a chat, and watch local HTML auto-reload whenever an agent updates it.
- **TODO Board**: One collapsible board for each Space, above the main panes. **Plan** shapes an idea in a chat and turns it into steps that show as a flow: what comes after what, what runs side by side, choices and reviews. Start each step's agent with a click, or let **Auto start** go through them. Supports `#category` color tags, due dates (`@fri`, `@+3`), and is kept as plain Markdown (`data/tern/todo-<space>.md`).
- **Git & Rich Diff Viewer**: Built into the right Files panel — displays HEAD status, ahead/behind counts, uncommitted files, and a lane commit graph with stage, commit, fetch, pull, push, and branch controls. Clicking any file opens a live-updating **side-by-side or unified word-level diff viewer**.
- **Multi-Machine Resource Panel & Footer Widgets**: Added to the tab bar via `mods/tern-tabs`. Compare CPU, memory, GPU, VRAM, and network across every computer that has a Space, with 5-minute to 1-hour charts, per-core grids, disks, and live processes, each with its recent trend, PIDs and command line.
- **Agent-Readable Chat Logs (`herdr-chats` skill)**: Copy `skills/herdr-chats` into `~/.claude/skills`, `~/.agents/skills`, or `~/.gemini/skills` so terminal agents can read Tern chat transcripts (read-only) via `mods/tern/read-chats.mjs`.

---

## 🎛️ Built-in Layout Options

Because Tern is a native Herdr Layout, you can tailor its appearance and behavior directly from Herdr's **Layout Options**:

| Option | Choices / Toggle | Description |
|---|---|---|
| **Agent chats open** | `One screen` · `New tab` · `Right` · `Below` | Where new Claude, Codex, and AGY chats open |
| **Helper panes** | On / Off | Automatically open a pane beside an agent for helpers started with `hc run` |
| **To-do board** | On / Off | Show or hide the TODO board above the main panes |
| **Git under Files** | On / Off | Show or hide the Git panel under the Files tree |
| **Widget bar & Widgets** | On / Off *(bar + Live ticker, CPU, Memory, GPU, Disk, Clock)* | Toggle the 32 px footer bar or any individual widget |
| **Pane gaps** | `4` · `8` · `12` px | Adjust spacing between rounded card panes |
| **Sidebar button / Space marks / Helpers** | Rail or Hide · Color or Letter · Show or Folded | Fine-tune sidebar folding, space markers, and helper folding |

---

## 🚀 Quick Start

### Prerequisites
- **[Herdr](https://herdr.dev)** `0.1.21` or later (launched at least once)
- **Node.js** `20` or later (with `npm`)
- Each agent you want to use (**Claude Code**, **Codex**, and/or **Antigravity**) installed and signed in

### Install the Layout

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> You can also just ask an agent inside Herdr:
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **Switch layouts anytime**: Press `Ctrl+Shift+L` to return to your own layout (or run `herdr-app do layout.switch '{"name":"tern"}'`).
- **Update later**: Run `git pull && node install.mjs`. Replaced Tern files are backed up to `~/.local/share/herdr-tern/backup`, and any custom mod or layout of yours with the same name is never overwritten.
- **First-launch setup**: On first launch, a button lets you install the Claude Code and Codex ACP adapters from npm (~900 MB). **Nothing is downloaded before you click it.** Optional components for HTML/PDF viewing and LaTeX math install on demand the same way.

<details>
<summary><b>Uninstall the layout</b></summary>

1. Switch to another layout (`Ctrl+Shift+L`).
2. Delete `mods/tern`, `mods/tern-tabs`, `mods/tern-pane`, `layouts/tern.json`, and `themes/tern-teal*.json` from your Herdr home (`~/.config/herdr-app`).
3. Delete `~/.local/share/herdr-tern`.

</details>

---

## ⌨️ Keyboard Shortcuts

### Chat Panel

| Key | Action |
|---|---|
| `Enter` | Send message (or queue it while the agent is working) |
| `Ctrl+Enter` | Hand queued message over immediately (stops current turn first on Antigravity) |
| `Shift+Enter` | Insert a new line |
| `↑` / `↓` | Browse prompt history per agent and folder (persists across chats; moves cursor first in multiline text) |
| `↑` *(empty field)* | Pull back the last queued message to edit it |
| `/` then `↑` `↓` `Tab` | Autocomplete and select agent slash commands |
| `Ctrl+F` | Search inside the current chat & export as Markdown |
| `Esc` | Close popup list, exit history, or stop the current turn *(press twice to restart process)* |

> **How the queue works:** Claude Code and Codex pick up queued messages as soon as the currently running tool finishes (or at the end of the turn). Antigravity runs queued messages as the next turn, and `Ctrl+Enter` stops the current turn first. Clicking **Stop** holds queued messages until you choose to send or drop them.

### Diff Viewer & Layout Switching

| Key / Command | Action |
|---|---|
| `N` / `P` | Next / previous hunk in diff viewer |
| `J` / `K` | Next / previous changed file |
| `S` / `W` | Toggle side-by-side view / toggle whole-file view |
| `Ctrl+Shift+L` | Switch Herdr layouts |
| `Ctrl+S` | Save the file open in a file pane |
| `tern-tabs.detach` | Move the tab to a window of its own, as dragging it out of the row does; closing that window puts it back *(bindable in `keys.json`)* |
| `tern.search` · `tern.todo` · `tern.back` · `tern.forward` | Search in files · fold or unfold your to-dos · previous / next tab you looked at *(bindable in `keys.json`)* |
| `tern.mode` | Command palette action to toggle between terminal and chat *(bindable in `keys.json`, e.g. `ctrl-shift-m`)* |

---

## 🔒 Security, Permissions & Configuration

- **Local-only Bridge**: The mod runs a local Node.js bridge bound strictly to `127.0.0.1` on a random port, protected by a random token.
- **Agent Permissions**: Each agent has the same capabilities as running it in a terminal — check the **mode chip** beneath the message box.
- **Prompt History**: Sent messages are saved as plain text in `~/.local/share/herdr-tern/history.json` to power `↑` / `↓` history recall.
- **Optional Full-Access Default**: Chats start in each agent's asking mode by default. To start Codex or Antigravity with full unprompted access (including on remote machines), write the following to `~/.local/share/herdr-tern/settings.json`:

```json
{
  "modes": {
    "codex": "agent-full-access",
    "agy": "full"
  }
}
```

*(The mode chip overrides this per chat; bots maintain their own mode setting.)*

- **Platform Support**: Built and tested on **Windows 11**. macOS and Linux paths are implemented in the code but have not been extensively tested yet.

---

## 🛠️ Architecture & Development

- **[RECIPE.md](RECIPE.md)** documents the complete layout specification, mod views, bridge architecture, and edge cases — written so an AI agent or contributor can inspect or extend the layout reliably.
- **Run tests**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 License

Licensed under the **[MIT License](LICENSE)**, except `mods/tern-tabs` and `mods/tern-pane`, which are modified copies of Herdr's `sheet-tabs`, `sheet-pane`, and `menu` mods under the **[Apache License 2.0](licenses/Apache-2.0.txt)**. See [NOTICE](NOTICE) for details.
