<div align="center">

# Tern for Herdr

**Claude Code, Codex, and Antigravity as native chat panels inside [Herdr](https://herdr.dev) — driven directly over the [Agent Client Protocol (ACP)](https://agentclientprotocol.com) instead of a terminal.**

[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br />

<img src="preview.png" alt="Tern for Herdr workspace preview" width="100%" />

</div>

<br />

> [!NOTE]
> The design idea is inspired by [Tern](https://github.com/stencil-hq/tern), built from scratch as a Herdr layout with three mods (`tern`, `tern-tabs`, `tern-pane`). This project is independent and not affiliated with Tern, Herdr, or the makers of the AI agents.

---

## ✨ Why Tern for Herdr?

Running AI coding agents inside raw terminal panes means scrolling past walls of ANSI text, waiting for turns to finish before typing follow-ups, and juggling separate apps for diffs, docs, and tasks. **Tern for Herdr** turns Herdr into a unified, native multi-agent workspace:

| Advantage | What It Gives You |
|---|---|
| **Native ACP, Not Terminal Wrapping** | Speaks directly over [ACP](https://agentclientprotocol.com) to render structured tool cards, inline diffs, clickable approval cards, multi-choice question forms, live context meters, and usage limits. |
| **Multi-Agent Command Center** | Run **Claude Code**, **Codex**, and **Antigravity** side by side on one screen. Jump between terminal and chat (`tern.mode`) or spawn a chat right next to any terminal. |
| **Zero-Wait Workflow** | Queue messages while an agent works — Claude Code and Codex steer mid-turn as soon as the active tool finishes. Use `/btw` to ask side questions without stopping or polluting the main thread. |
| **Autonomous Bots Across Spaces** | Create persistent bots with their own persona (`SOUL.md`), long-term `MEMORY.md`, and cron schedules that dispatch parallel sessions or git-worktree workers across local and remote Spaces. |
| **Seamless Remote Execution** | Chat directly inside remote Linux/macOS Spaces over SSH — remote files, remote commands, `@` file completions, and one-click remote agent setup included. |
| **All-in-One Dev Cockpit** | Built-in Kanban **TODO board** (send cards straight to agents), **Git commit graph + rich diff viewer**, live-reloading **HTML/PDF viewer**, **LaTeX math**, and a **multi-machine Resource monitor**. |
| **Resilient Sessions** | Closing or reloading Herdr never interrupts a running turn. Reopening restores your full conversation, and terminal agents can read chat histories via the included `herdr-chats` skill. |

---

## 🧩 Core Features

### 💬 Native Multi-Agent Chat Panels
- **Three Agents, One Interface**: Launch **Claude Code**, **Codex**, and **Antigravity** from the sidebar strip, launcher (`Ctrl+P`), or directly from a terminal's header button and right-click menu.
- **Structured Transcripts**: Finished turns fold into a compact summary (elapsed time, tool count, added/removed lines) that expands on click. Tool approvals and interactive agent questions (`AskUserQuestion`, `request_user_input`, `ask_question`, and MCP form elicitation) appear as clean cards right above the composer.
- **Power Composer**: Thin context meter, model/effort/mode chips, usage limits, token counts, image paste/drop/attach, `@` file picker (local & remote), **LaTeX math** rendering via MathJax, `Ctrl+F` search & Markdown copy, inline rename, delete, and conversation rewind (`session/rewind` on Claude Code).
- **Unified History (`/resume`)**: Search past conversations in the current folder or across all folders — including conversations started in terminals. Open Codex terminal sessions are safely inspected via a temporary fork that cleans itself up unless you write in it.

### ⚡ Subagents, Swarms, Queue & `/btw`
- **Live Subagent Tracking**: Expandable cards show every subagent's live status, tool calls, duration, prompt, and answer — with per-subagent stop controls for Claude Code and Codex.
- **Activity Chips**: Contextual chips appear above the composer whenever an Antigravity swarm, scheduled task, `/goal`, or Claude mod status is active.
- **Smart Message Queue**: Keep typing while the agent works. Queued messages sit above the composer with **Send Now**, **Edit**, and **Drop** controls. Claude Code and Codex absorb queued prompts as soon as the current tool finishes (`_session/steering`); `Ctrl+Enter` hands over immediately.
- **`/btw` Side Questions**: Ask quick tangent questions across all three agents via a forked read-only session. Answers appear in a dedicated purple card with copy and insert buttons — never interrupting the turn or cluttering your transcript.

### 🤖 Autonomous Bots & Schedules
- **Identity & Memory**: Inspired by Orca Bots, each bot keeps its own `SOUL.md` purpose and `MEMORY.md` persistent memory updated automatically through `<remember>` and `<forget>` tags.
- **Multi-Space Dispatch**: Assign multiple Herdr Spaces (local or remote) with descriptions of what each Space is for. Dispatch work to several Spaces at once as parallel chat sessions or isolated git-worktree terminal workers.
- **Cron Schedules**: Configure hourly, daily, weekly, or custom 5-field cron schedules (minimum 10-minute interval). Each scheduled run starts in a fresh conversation, and missed runs while offline catch up within 12 hours.

### 🌐 Remote Machine Chats
- In any Space belonging to a remote computer (`hc machine ls`, Linux or macOS), chats run natively on that machine with full access to its files, commands, `@` mentions, and past terminal histories.
- **One-Click Remote Bootstrap**: Missing the agent, Node.js 20, or the ACP adapter on the remote machine? Click the **Install** button inside the chat to install only the missing components into `~/.local/share/herdr-tern` on that machine (up to ~1.4 GB), then sign in via a remote terminal.
- Each remote chat maintains its own SSH connection, so passwordless SSH must be configured.

### 🛠️ Built-in Workspace Tools
- **Web, HTML & PDF Side-by-Side Viewer**: Open links, local HTML reports, and sharp PDFs right beside your chat. Switch between **Reader** and rendered **Page** mode, attach pages to a chat, and watch local HTML files auto-reload whenever an agent updates them.
- **Kanban TODO Board**: A collapsible Todo / Doing / Done board positioned above the panes, backed by plain Markdown (`data/tern/TODO.md`). Supports `#category` color tags, due dates (`@fri`, `@+3`, or calendar picker), subtasks, notes, drag-and-drop lanes, and **1-click Copy or Send to Agent** (works with both chat panels and terminals via `hc send`).
- **Git & Rich Diff Viewer**: Built into the Files panel — displays HEAD status, ahead/behind counts, uncommitted files, and a lane commit graph with stage, commit, fetch, pull, push, and branch controls. Clicking any file opens a live-updating **side-by-side or unified word-level diff viewer**.
- **Multi-Machine Resource Monitor & Footer Widgets**: Compare CPU, memory, GPU, VRAM, and network across every computer that has a Space, with 5-minute to 1-hour history charts, per-core grids, disk usage, and busiest processes. Compact live widgets sit in the 32 px footer bar.
- **Agent-Readable Chat Logs (`herdr-chats` skill)**: Copy `skills/herdr-chats` into `~/.claude/skills`, `~/.agents/skills`, or `~/.gemini/skills` so terminal agents can read Tern chat transcripts (read-only) via `mods/tern/read-chats.mjs`.

---

## 🚀 Quick Start

### Prerequisites
- **[Herdr](https://herdr.dev)** `0.1.21` or later (launched at least once)
- **Node.js** `20` or later (with `npm`)
- Each agent you plan to use (**Claude Code**, **Codex**, and/or **Antigravity**) installed and signed in

### Install

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> You can also just ask an agent inside Herdr:
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **Switch back to your previous layout**: Press `Ctrl+Shift+L`.
- **Update later**: Run `git pull && node install.mjs`. Existing files replaced by Tern are automatically backed up to `~/.local/share/herdr-tern/backup`, and any custom mod or layout of yours with the same name is never overwritten.
- **First-launch setup**: On first launch, a button lets you install the Claude Code and Codex ACP adapters from npm (~900 MB). **Nothing is downloaded before you click it.** Optional components for HTML/PDF viewing and LaTeX math are installed on demand the same way.

<details>
<summary><b>Uninstall instructions</b></summary>

1. Switch to another layout (`Ctrl+Shift+L`).
2. Delete `mods/tern`, `mods/tern-tabs`, `mods/tern-pane`, and `layouts/tern.json` from your Herdr home (`~/.config/herdr-app`).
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

### Diff Viewer & Layout

| Key / Command | Action |
|---|---|
| `N` / `P` | Next / previous hunk in diff viewer |
| `J` / `K` | Next / previous changed file |
| `S` / `W` | Toggle side-by-side view / toggle whole-file view |
| `Ctrl+Shift+L` | Switch Herdr layouts |
| `tern.mode` | Command palette action to toggle between terminal and chat *(bindable in `keys.json`, e.g. `ctrl-shift-m`)* |

---

## 🔒 Security, Permissions & Configuration

- **Local-only Bridge**: The mod runs a local Node.js bridge bound strictly to `127.0.0.1` on a random port, authenticated with a random token.
- **Agent Permissions**: Each agent has the same capabilities as running it in a terminal — check the **mode chip** beneath the message box.
- **Prompt History**: Messages you send are saved in plain text at `~/.local/share/herdr-tern/history.json` to power `↑` / `↓` history recall.
- **Optional Full-Access Default**: By default, chats start in each agent's asking mode. To start Codex or Antigravity with full unprompted access (including on remote machines), add the following to `~/.local/share/herdr-tern/settings.json`:

```json
{
  "modes": {
    "codex": "agent-full-access",
    "agy": "full"
  }
}
```

*(The mode chip overrides this per chat; bots maintain their own mode setting.)*

- **Platform Support**: Built and tested on **Windows 11**. macOS and Linux code paths are implemented but have not been extensively tested yet.

---

## 🛠️ Architecture & Development

- **[RECIPE.md](RECIPE.md)** documents the complete layout, mod views, bridge architecture, and edge cases — written specifically so an AI agent or contributor can inspect or extend Tern reliably.
- **Run tests**:
  ```sh
  cd tests && node --test
  ```

---

## 📄 License

Licensed under the **[MIT License](LICENSE)**, except `mods/tern-tabs` and `mods/tern-pane`, which are modified copies of Herdr's `sheet-tabs`, `sheet-pane`, and `menu` mods under the **[Apache License 2.0](licenses/Apache-2.0.txt)**. See [NOTICE](NOTICE) for details.
