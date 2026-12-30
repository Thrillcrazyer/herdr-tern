<div align="center">

# Tern for Herdr

**一款将 [Herdr](https://herdr.dev) 升级为原生多 Agent 工作空间的自定义 Herdr 布局（Layout）—— 基于 [Agent Client Protocol (ACP)](https://agentclientprotocol.com) 直接驱动 Claude Code、Codex 与 Antigravity，而非终端套壳。**

[![Type](https://img.shields.io/badge/Herdr-Custom%20Layout-8b5cf6?style=flat-square)](https://herdr.dev)
[![Herdr](https://img.shields.io/badge/Herdr-%E2%89%A5%200.1.21-6366f1?style=flat-square)](https://herdr.dev)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Protocol](https://img.shields.io/badge/Protocol-ACP-0ea5e9?style=flat-square)](https://agentclientprotocol.com)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-f59e0b?style=flat-square)](LICENSE)

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **简体中文**

<br />

<img src="preview.png" alt="Tern 布局工作区预览" width="100%" />

</div>

<br />

> [!NOTE]
> **Tern for Herdr** 是一个即装即用的 **Herdr 自定义布局（`layouts/tern.json`）**，由三个配套 Mod（`tern`、`tern-tabs`、`tern-pane`）驱动，沿用 Herdr 原生的 **Atom One Dark** 与 **Paper** 主题。它不会破坏你原有的任何布局，随时可按 `Ctrl+Shift+L` 切回默认布局。
>
> 灵感源自 [Tern](https://github.com/stencil-hq/tern)，代码完全从零重写；本项目为独立开源项目，与 Tern、Herdr 及各 AI Agent 厂商无隶属关系。

---

## 🎬 使用场景

看看 Tern 在日常场景中的样子。*窗口是真实截图；商店项目、Agent 的回答和程序列表均为示例。*

### 两个 Agent 正在工作，你还想再问一句

左侧的 Agent 把审查分给了三个助手，每个都可以单独停止。右侧的 Agent 还在忙，你接下来的消息会在队列中等待。用 `/btw` 提问，不会打扰正在进行的工作。

<img src="docs/images/agents.png" alt="两个 Agent 正在工作，你还想再问一句" width="100%" />

### Agent 在等你答复

审批和提问以卡片形式出现在输入框正上方，点一下即可回答，无需打字。侧边栏中它也会升到 **Needs you**，在任何 Space 都能看到。

<img src="docs/images/approve.png" alt="Agent 在等你答复" width="100%" />

### 把想法变成完成的工作

写下想法，点击 **Plan**，聊天会问几个问题，再把答案拆成步骤。每个步骤有自己的 Agent，选择、并行和审查都在流程之中。**Auto start** 会自动推进，到需要你决定的地方停下。

<img src="docs/images/board.png" alt="把想法变成完成的工作" width="100%" />

### 看看 Agent 改了什么

点击改动的文件即可逐词对比，宽度足够时左右并排。旁边就能暂存和提交。文件树与提交图在右侧面板。

<img src="docs/images/diff.png" alt="看看 Agent 改了什么" width="100%" />

### 报告还在写，就能边写边看

HTML 和 PDF 会在新窗格中按原样打开。Agent 重新写入文件后，窗格会自动显示新内容。

<img src="docs/images/pages.png" alt="报告还在写，就能边写边看" width="100%" />

### 像在 GitHub 上一样阅读 Markdown

支持表格、任务列表、提示框、代码和数学公式。点击铅笔按钮或按 `Ctrl+Shift+V` 切换到文本。

<img src="docs/images/markdown.png" alt="像在 GitHub 上一样阅读 Markdown" width="78%" />

### 把每天早上的工作交出去

Bot 有自己的职责、记忆和日程。这个 Bot 在工作日 9 点审查未合并的 PR，并记住团队看重什么。

<img src="docs/images/bots.png" alt="把每天早上的工作交出去" width="100%" />

### 电脑还撑得住吗

显示每台拥有 Space 的电脑的 CPU、内存、GPU、网络和磁盘，以及占用最多的程序。

<img src="docs/images/resource.png" alt="电脑还撑得住吗" width="56%" />

---

## 🗺️ 布局结构一览

无需替换 Herdr 或打开额外应用，**Tern** 在 Herdr 默认 `main` 布局的基础上，将原生聊天面板、机器人、TODO 看板、Git/Diff、HTML/PDF 阅读器与实时监控直接编排进 Herdr 的原生布局区块中：

```text
┌───────────────┬─────────────────────────────────────────┬──────────────────┐
│ Search / Run  │  Tabs                  Files │ Resource │                  │
├───────────────┼─────────────────────────────────────────┤   Files Tree     │
│ Claude│Codex│A│  ▼ TODO 看板 (想法 │ 步骤流程)          │ ──────────────── │
│ Bots          ├────────────────────┬────────────────────┤   Git & Graph    │
│ ───────────── │                    │                    │   (或多机资源    │
│ Spaces        │   原生 ACP 聊天     │   终端 / 聊天       │    监控面板)     │
│ ───────────── │   / Bot 窗格        │   / HTML·PDF·Diff  │                  │
│ Agents Roster │                    │                    │                  │
├───────────────┴────────────────────┴────────────────────┴──────────────────┤
│ 机器 · 分支                     CPU · 内存 · GPU · 磁盘 · 时钟 (32 px)       │
└────────────────────────────────────────────────────────────────────────────┘
```

- **左侧边栏**：**Bots** 列表、Herdr **Spaces**，以及整合了终端 Agent、助手、原生聊天和已打开网页/PDF 的统一 **Agents 列表**。
- **主工作区**：支持调整间距（4 / 8 / 12 px）的圆角卡片分屏窗格、位于窗格上方、每个 Space 各有一个的可折叠 **TODO 看板**，以及在标题栏按钮与右键菜单中内置 **Chatting** 快捷入口的终端窗格。
- **右侧面板**：在 **Files + Git**（提交图、工作区变更、增强 Diff 视图）与 **Resource**（多机 CPU/内存/GPU/VRAM/网络监控）、**Live**（按时间显示你在此 Space 中向智能体提出的请求）之间一键切换。
- **底部状态栏（32 px）**：展示当前目录/分支，以及可点击展开详细曲线与进程列表的CPU、内存、GPU、磁盘与时钟小组件。

---

## ✨ 为什么选择 Tern 布局？

在传统终端窗格里使用 AI 编程 Agent，意味着不断翻找刷屏的 ANSI 日志、干等当前轮次结束才能输入下一条指令，还要在代码 Diff、文档浏览和任务看板之间来回切换窗口。切换到 **Tern 布局** 后即可获得：

| 核心优势 | 实际体验提升 |
|---|---|
| **无侵入式 Herdr 布局** | 以可切换的 Herdr 布局（`layouts/tern.json`）优雅接入，完整保留现有 Space、终端与布局，随时按 `Ctrl+Shift+L` 切回。 |
| **原生 ACP，而非终端套壳** | 通过 [ACP](https://agentclientprotocol.com) 协议直接通信，以原生 UI 呈现结构化工具卡片、内联 Diff、一键审批卡片、多选交互问答表单、实时上下文进度条与用量额度。 |
| **多 Agent 同屏指挥中心** | 在卡片分屏内并行运行 **Claude Code**、**Codex** 和 **Antigravity**；支持终端与聊天无缝切换（`tern.mode`），也可在任意终端旁一键开启聊天。 |
| **零等待工作流（队列 + `/btw`）** | Agent 运行时可继续发送消息进入队列 —— Claude Code 与 Codex 会在当前工具完成后立即中途接入（Steering）。使用 `/btw` 随时提支线问题，既不中断主任务，也不污染主对话。 |
| **跨 Space 的自主机器人（Bots）** | 为 Bot 配置人设（`SOUL.md`）、长期记忆（`MEMORY.md`）和 Cron 定时任务，可跨本地与远程多个 Space 派发并行会话或独立的 git worktree 终端 Worker。 |
| **无缝远程机器聊天** | 在 SSH 连接的远程 Linux / macOS Space 中直接发起原生聊天，直访远程文件、命令与 `@` 文件补全，并内置一键远程安装缺失组件的能力。 |
| **区块联动的一站式驾驶舱** | 一键让 Agent 开始 TODO 步骤，Agent 修改本地 HTML 后旁侧视图自动刷新，词级 Diff 与多机资源监控尽收眼底。 |
| **关闭窗口不中断会话** | 关闭或重载 Herdr 不会终止正在执行的轮次，重新打开即可恢复完整对话；搭配附带的 `herdr-chats` 技能，终端 Agent 也能读取聊天面板记录。 |

---

## 🧩 布局内置核心功能

### 💬 原生多 Agent 聊天窗格
- **三大 Agent 统一入口**：可通过启动器（`Ctrl+P`），或终端标题栏按钮与右键菜单（`mods/tern-pane`），随时开启 **Claude Code**、**Codex**、**Antigravity** 对话。
- **结构化对话流**：已完成的轮次自动折叠为单行摘要（耗时、工具调用数、代码增删行数），点击即可展开。权限审批以及 Agent 的交互式提问（`AskUserQuestion`、`request_user_input`、`ask_question` 及 MCP 表单）均以卡片形式呈现在输入框上方。
- **增强型输入框（Composer）**：内置顶部上下文进度条、模型 / 推理强度（Effort）/ 权限模式切换标签、用量限额与 Token 计数、图片粘贴/拖拽/附件、本地与远程 `@` 文件补全、基于 MathJax 的 **LaTeX 数学公式渲染**、`Ctrl+F` 会话搜索与 Markdown 导出、重命名、删除以及对话回溯（Claude Code `session/rewind`）。
- **统一历史记录（`/resume`）**：支持在当前目录或所有目录中搜索历史会话，连同终端里发起过的会话也会一并列出。对于 Codex 正在终端中打开的会话，会自动以临时副本（fork）安全打开，未写入时自动清理。

### ⚡ 子 Agent · Swarm · 消息队列 · `/btw`
- **子 Agent 实时追踪**：可展开卡片实时展示每个子 Agent 的运行状态、工具数、耗时、任务提示与返回结果；Claude Code 与 Codex 支持按单个子 Agent 精准停止。
- **状态活动标签**：当 Antigravity Swarm、定时任务、`/goal` 或 Claude Mod 状态处于活跃时，输入框上方自动显示对应信息卡片入口。
- **智能消息队列与中途引导**：Agent 忙碌时发送的消息会在输入框上方排队，支持**立即发送**、**编辑**和**移除**。Claude Code 与 Codex 会在当前工具结束时自动吸收队列消息（`_session/steering`）；按 `Ctrl+Enter` 可立即交接。
- **`/btw` 支线提问**：三大 Agent 均支持在不打断当前轮次的前提下，于独立的紫色卡片中进行支线问答。底层通过只读 Fork 会话执行，不会污染主会话历史，且支持一键复制或插入输入框。

### 🤖 自主机器人（Bots）与定时任务
- **身份与长期记忆**：借鉴 Orca Bots 设计，每个 Bot 拥有独立的 `SOUL.md`（目标/职责）与 `MEMORY.md`（长期记忆），通过回复中的 `<remember>` 和 `<forget>` 标签自主维护记忆。
- **跨 Space 协同派发**：勾选多个本地或远程 Herdr Space 并注明各自用途后，Bot 可自动挑选合适的 Space，或一键向多个 Space 并行开启会话与基于 git worktree 的独立终端 Worker。
- **Cron 定时调度**：支持按小时至按周或标准 5 字段 Cron 表达式（最小间隔 10 分钟）运行，每次触发均开启全新对话；若因电脑关机错过调度，12 小时内会自动补跑。

### 🌐 远程机器聊天
- 在属于远程电脑的 Space（需已通过 `hc machine ls` 注册，支持 Linux / macOS）中发起的聊天会直接运行在远程机器上，原生访问其文件系统、命令、`@` 文件列表与终端历史会话。
- **一键远程部署**：若远程机器缺少 Agent、Node.js 20 或 ACP 适配器，聊天面板会提供 **Install** 按钮，仅将缺失组件安装到远程用户目录的 `~/.local/share/herdr-tern`（最高约 1.4 GB），随后引导在远程终端完成登录。
- 每个远程聊天使用独立的 SSH 连接，请确保已配置免密 SSH 登录。

### 🛠️ 集成工作区模块
- **Web、HTML 与 PDF 并排窗格**：在聊天旁边直接打开网页、本地 HTML 和高清 PDF。支持 **Reader（阅读模式）** 与 **Page（渲染页面）** 切换及一键附加到聊天；当 Agent 修改本地 HTML 文件后，视图会自动刷新。
- **TODO 看板**：每个 Space 一个，位于主工作区上方，可折叠。**Plan** 通过聊天梳理想法并拆成步骤，以流程展示先后顺序、并行、选择与审查。可逐步点击启动 Agent，也可交给 **Auto start**。支持 `#分类` 彩色标签和截止日期（`@fri`、`@+3`），以纯 Markdown（`data/tern/todo-<space>.md`）保存。
- **Git 与增强 Diff 视图**：集成在右侧 Files 面板下方，展示 HEAD 状态、领先/落后提交数、未提交文件列表与多分支轨道提交图，支持 stage、commit、fetch、pull、push 与分支操作。点击任意文件即可打开实时同步的**左右分栏 / 上下合并词级 Diff 视图**。
- **多机资源监控面板与底部小组件**：通过 `mods/tern-tabs` 集成至顶部标签栏。跨机器对比所有关联 Space 电脑的 CPU、内存、GPU、VRAM 与网络，支持 5 分钟至 1 小时历史曲线、单核网格、磁盘与高占用进程列表。
- **让终端 Agent 读取聊天记录（`herdr-chats` 技能）**：将 `skills/herdr-chats` 复制到 `~/.claude/skills`、`~/.agents/skills` 或 `~/.gemini/skills`，终端中的 Agent 即可通过 `mods/tern/read-chats.mjs` 只读查看 Tern 聊天面板内容。

---

## 🎛️ 内置布局选项（Layout Options）

作为原生 Herdr 布局，你可以直接在 Herdr 的 **Layout Options** 中按需定制界面与交互：

| 选项 | 可选值 / 开关 | 说明 |
|---|---|---|
| **Agent chats open** | `One screen` · `New tab` · `Right` · `Below` | 新聊天面板的打开方式 |
| **Helper panes** | 开 / 关 | 自动为 Agent 通过 `hc run` 启动的助手分配旁侧窗格 |
| **To-do board** | 开 / 关 | 显示或隐藏主工作区上方的 TODO 看板 |
| **Git under Files** | 开 / 关 | 显示或隐藏文件树下方的 Git 面板 |
| **Widget bar 与各小组件** | 开 / 关 *（状态栏 + CPU / 内存 / GPU / 磁盘 / 时钟）* | 独立控制底部 32 px 状态栏及各监控项 |
| **Pane gaps** | `4` · `8` · `12` px | 调整卡片式分屏窗格之间的间距 |
| **Sidebar / Space / Helpers** | Rail 或 Hide · Color 或 Letter · Show 或 Folded | 自定义侧边栏折叠方式、Space 标记样式与助手默认折叠状态 |

---

## 🚀 快速开始

### 环境要求
- **[Herdr](https://herdr.dev)** `0.1.21` 或更高版本（需至少启动过一次）
- **Node.js** `20` 或更高版本（含 `npm`）
- 已安装并完成登录的对应 Agent（**Claude Code**、**Codex** 和/或 **Antigravity**）

### 安装布局

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

> [!TIP]
> 你也可以直接在 Herdr 里对任意 Agent 说：
> *"Add the layout github.com/Thrillcrazyer/herdr-tern"*

- **随时切换布局**：按 `Ctrl+Shift+L` 即可在 Tern 与原有布局之间自由切换（也可运行 `herdr-app do layout.switch '{"name":"tern"}'`）。
- **后续更新**：运行 `git pull && node install.mjs`。被替换的 Tern 文件会自动备份到 `~/.local/share/herdr-tern/backup`，且绝不会覆盖你自己创建的同名 Mod 或布局。
- **首次启动下载说明**：首次启动时界面会提供按钮，用于从 npm 安装 Claude Code 与 Codex 的 ACP 适配器（约 900 MB）。**在你点击之前不会自动下载任何内容。** HTML/PDF 阅读器与 LaTeX 数学组件同样按需安装。

<details>
<summary><b>卸载布局</b></summary>

1. 先切换到其他布局（`Ctrl+Shift+L`）。
2. 从 Herdr 配置目录（`~/.config/herdr-app`）中删除 `mods/tern`、`mods/tern-tabs`、`mods/tern-pane` 以及 `layouts/tern.json`。
3. 删除 `~/.local/share/herdr-tern` 目录。

</details>

---

## ⌨️ 快捷键一览

### 聊天面板

| 快捷键 | 功能 |
|---|---|
| `Enter` | 发送消息（Agent 运行中则加入待发队列） |
| `Ctrl+Enter` | 立即交接消息（在 Antigravity 中会先停止当前轮次） |
| `Shift+Enter` | 换行 |
| `↑` / `↓` | 按 Agent 与文件夹浏览历史输入（跨会话保留；多行文本中优先移动光标） |
| `↑` *（输入框为空时）* | 撤回队列中最后一条消息进行修改 |
| `/` 后按 `↑` `↓` `Tab` | 补全并选择 Agent 的斜杠命令 |
| `Ctrl+F` | 在当前会话中搜索，或将全部对话复制为 Markdown |
| `Esc` | 关闭弹层、退出历史浏览，或停止当前轮次 *（连按两次重启进程）* |

> **队列机制说明：** Claude Code 和 Codex 会在当前正在执行的工具结束后立刻接收排队消息（否则在轮次结束时接收）。Antigravity 不支持轮次中途接入，排队消息将作为下一轮执行，按 `Ctrl+Enter` 会先停止当前轮次。点击**停止（Stop）**后，队列中的消息会暂存，等待你手动发送或移除。

### Diff 视图与布局切换

| 快捷键 / 命令 | 功能 |
|---|---|
| `N` / `P` | 跳转到下一个 / 上一个变更块（Hunk） |
| `J` / `K` | 切换到下一个 / 上一个变更文件 |
| `S` / `W` | 切换左右对比视图 / 切换完整文件视图 |
| `Ctrl+Shift+L` | 切换 Herdr 布局 |
| `tern.mode` | 命令面板动作：在终端与聊天面板间快速切换 *（可在 `keys.json` 中绑定，如 `ctrl-shift-m`）* |
| `tern-tabs.detach` | 将标签页移到独立窗口，也可直接拖出标签栏；关闭该窗口后标签页会回到原处 *（可在 `keys.json` 中绑定）* |

---

## 🔒 安全、权限与配置

- **仅限本地的桥接进程**：Mod 启动的 Node.js 桥接服务仅绑定在 `127.0.0.1` 的随机端口，并通过随机 Token 鉴权。
- **Agent 权限说明**：Agent 拥有与在终端中运行完全一致的系统权限，请留意输入框下方的**模式标签（mode chip）**。
- **输入历史存储**：为了支持 `↑` / `↓` 历史回溯，你发送的消息会以明文形式保存在 `~/.local/share/herdr-tern/history.json`。
- **可选：默认无确认全权限模式**：默认情况下，聊天以各 Agent 自身的询问确认模式启动。如需让 Codex 或 Antigravity 默认以全权限（无需逐次确认，含远程机器）启动，可在 `~/.local/share/herdr-tern/settings.json` 中写入：

```json
{
  "modes": {
    "codex": "agent-full-access",
    "agy": "full"
  }
}
```

*（输入框下的模式标签可针对单个会话随时覆盖；Bot 则保持各自的独立设置。）*

- **平台支持说明**：本项目主要在 **Windows 11** 上开发并实测。macOS 与 Linux 的路径逻辑已编写在代码中，但尚未经过充分实机验证。

---

## 🛠️ 架构与测试

- **[RECIPE.md](RECIPE.md)** 完整记录了布局规范、各视图模块、桥接机制及注意事项，方便开发者或 AI Agent 快速理解与扩展此布局。
- **运行测试**：
  ```sh
  cd tests && node --test
  ```

---

## 📄 开源协议

本项目主体采用 **[MIT License](LICENSE)** 开源；其中 `mods/tern-tabs` 与 `mods/tern-pane` 基于 Herdr 的 `sheet-tabs`、`sheet-pane` 与 `menu` Mod 修改而来，遵循 **[Apache License 2.0](licenses/Apache-2.0.txt)**。详见 [NOTICE](NOTICE)。
