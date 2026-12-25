// One agent speaking the Agent Client Protocol on stdio, and the chat it holds.
// The same launch table as Tern's (lib/acp/src/catalog.rs): `agy acp` is native, Claude Code and
// Codex go through the official ACP adapters installed in ~/.local/share/herdr-tern/agents.
import { spawn, execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, delimiter } from "node:path";

export const DATA = process.env.HERDR_TERN_HOME || join(homedir(), ".local", "share", "herdr-tern");
const ADAPTERS = join(DATA, "agents", "node_modules", "@agentclientprotocol");
const isWin = process.platform === "win32";
const MAX_OUTPUT = 24_000; // characters of one tool's output kept for the screen

function which(name) {
  const exts = isWin ? [".exe", ".cmd", ".bat"] : [""];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const file = join(dir, name + ext);
      if (existsSync(file)) return file;
    }
  }
  return null;
}

export const AGENTS = {
  agy: { name: "Antigravity", cli: "agy", login: ["agy", "login"] },
  codex: { name: "Codex", cli: "codex", login: ["codex", "login"], adapter: "codex-acp" },
  claude: { name: "Claude Code", cli: "claude", login: ["claude", "/login"], adapter: "claude-agent-acp" },
};

/** The command that starts `id` speaking ACP. Throws with what's missing. */
export function launch(id) {
  const agent = AGENTS[id];
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  const cli = which(agent.cli);
  if (!agent.adapter) {
    if (!cli) throw new Error(`${agent.cli} is not on PATH`);
    return { command: cli, args: ["acp"], env: {} };
  }
  const script = join(ADAPTERS, agent.adapter, "dist", "index.js");
  if (!existsSync(script)) throw new Error(`${agent.name}'s ACP 어댑터가 설치되지 않았습니다`);
  // Node won't spawn a .cmd shim without a shell; then the adapter uses its own bundled CLI.
  const direct = cli && !/\.(cmd|bat)$/i.test(cli);
  const env = id === "claude" && direct ? { CLAUDE_CODE_EXECUTABLE: cli }
    : id === "codex" && direct ? { CODEX_PATH: cli } : {};
  return { command: process.execPath, args: [script], env };
}

export function available() {
  return Object.fromEntries(Object.keys(AGENTS).map((id) => {
    try { launch(id); return [id, { ok: true }]; } catch (e) { return [id, { ok: false, error: e.message }]; }
  }));
}

// What an agent must not inherit when the bridge was itself started from an agent's terminal.
function cleanEnv(extra) {
  const env = { ...process.env, ...extra };
  for (const key of Object.keys(env)) {
    if (/^(CLAUDECODE$|CLAUDE_CODE_(ENTRYPOINT|SESSION|CHILD|SSE)|HC_)/.test(key)) delete env[key];
  }
  return env;
}

const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\r(?=\n)/g;
const plainText = (s) => String(s).replace(ANSI, "");
const clip = (s) => (s.length > MAX_OUTPUT ? s.slice(0, MAX_OUTPUT) + "\n…" : s);
/** Antigravity writes a Windows path as `/C:/…`. */
const nativePath = (p) => String(p ?? "").replace(/^\/(?=[A-Za-z]:[\\/])/, "");

const textOf = (content) => {
  if (!content) return "";
  if (content.type === "text") return content.text ?? "";
  if (content.type === "resource_link") return `[${content.name ?? content.uri}](${content.uri})`;
  if (content.type === "resource") return `\`${content.resource?.uri ?? "resource"}\``;
  if (content.type === "image") return "_[image]_";
  return "";
};

/** A small line diff (LCS, bounded), as [{t: " " | "+" | "-", s}] with unchanged runs folded. */
export function lineDiff(before, after) {
  const a = (before ?? "").split("\n"), b = (after ?? "").split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const x = a.slice(head, a.length - tail), y = b.slice(head, b.length - tail);
  const mid = [];
  if (x.length * y.length > 400_000) {
    x.forEach((s) => mid.push({ t: "-", s }));
    y.forEach((s) => mid.push({ t: "+", s }));
  } else {
    const w = y.length + 1, lcs = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) {
      lcs[i * w + j] = x[i] === y[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { mid.push({ t: " ", s: x[i] }); i++; j++; }
      else if (i < x.length && (j >= y.length || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) mid.push({ t: "-", s: x[i++] });
      else mid.push({ t: "+", s: y[j++] });
    }
  }
  const added = mid.filter((l) => l.t === "+").length, removed = mid.filter((l) => l.t === "-").length;
  const lines = [
    ...a.slice(Math.max(0, head - 2), head).map((s) => ({ t: " ", s })),
    ...mid,
    ...a.slice(a.length - tail, a.length - tail + 2).map((s) => ({ t: " ", s })),
  ];
  return { added, removed, lines: lines.slice(0, 160).map((l) => ({ t: l.t, s: l.s.slice(0, 300) })), more: Math.max(0, lines.length - 160) };
}

// A side question ("by the way") runs in a fork of the conversation, which is deleted afterwards.
// Antigravity can't delete one, and a crash can leave one behind: their ids stay out of the history.
const FORKS = join(DATA, "btw.json");
const forks = () => { try { return JSON.parse(readFileSync(FORKS, "utf8")); } catch { return []; } };
const rememberFork = (id) => { try { writeFileSync(FORKS, JSON.stringify([...forks(), id].slice(-1000)), { mode: 0o600 }); } catch (e) { console.error("btw", e.message); } };
/** The mode that asks before it acts; the bridge then says no. */
const ASKING = { claude: "default", codex: "read-only", agy: "default" };
const sideQuestion = (text) => `The user is asking a side question ("by the way") while the main task goes on elsewhere, in another copy of this conversation. Answer only the question below, directly and concisely, from what you already know here. Don't continue, repeat or finish the main task or an unfinished reply. Don't change files or run commands. If the answer isn't in this conversation or your own knowledge, say so. Use Markdown where it helps reading, and the language of the question.

Side question: ${text}`;

export class Chat {
  constructor({ key, agent, cwd, sessionId = null, title = null }, onSave = () => {}, spec = launch) {
    Object.assign(this, { key, agent, cwd, sessionId, title, onSave, spec });
    this.rev = 1;
    this.nextEntry = 1;
    this.entries = [];
    this.waiters = new Set();
    this.queue = [];
    this.attachments = []; // what goes with the next prompt
    this.pending = new Map(); // JSON-RPC requests we sent
    this.permissions = [];
    this.asides = []; // side questions, newest last
    this.asideRev = 0;
    this.nextAside = 1;
    this.config = [];
    this.commands = [];
    this.usage = null;
    this.quota = null;
    this.account = null;
    this.state = "starting"; // starting | ready | working | failed | closed
    this.error = null;
    this.login = null;
    this.turnStarted = null;
    this.rpcId = 0;
    this.loading = false;
    this.seen = Date.now();
    this.epoch = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---- what the panel reads

  head() {
    return {
      key: this.key, agent: this.agent, name: AGENTS[this.agent]?.name ?? this.agent, cwd: this.cwd,
      sessionId: this.sessionId, title: this.title, state: this.state, error: this.error, login: this.login,
      config: this.config, commands: this.commands, usage: this.usage, quota: this.quota, account: this.account,
      permissions: this.permissions.map(({ id, title, detail, options }) => ({ id, title, detail, options })),
      queue: this.queue.map((q) => q.text), attachments: this.attachments.map((a) => ({ name: a.name, uri: a.uri })), turnStarted: this.turnStarted, loading: this.loading,
      canList: this.canList === true, canBtw: this.canFork === true,
    };
  }

  /** Everything after `rev`; a different `epoch` means the panel holds another life of this chat. */
  since(rev, epoch) {
    const full = epoch !== this.epoch || rev < (this.cleared ?? 0);
    return {
      epoch: this.epoch, rev: this.rev, full, head: this.head(), now: Date.now(),
      entries: full ? this.entries : this.entries.filter((e) => e.rev > rev),
      asides: full || this.asideRev > rev ? this.asides.map(({ id, question, text, state, error, at, took }) => ({ id, question, text, state, error, at, took })) : null,
    };
  }

  // Many small chunks arrive at once: wake the panel at most every 70 ms (each redraw is a window's).
  touch(entry) {
    this.rev++;
    if (entry) entry.rev = this.rev;
    if (!this.waiters.size || this.waking) return;
    this.waking = setTimeout(() => { this.waking = null; for (const done of [...this.waiters]) done(); }, 70);
  }

  add(entry) {
    const e = { id: this.nextEntry++, at: Date.now(), ...entry };
    this.entries.push(e);
    this.touch(e);
    return e;
  }

  // ---- the process

  async start() {
    this.state = "starting";
    this.error = this.login = null;
    this.touch();
    try {
      const { command, args, env } = this.spec(this.agent);
      const proc = this.proc = spawn(command, args, { cwd: this.cwd, env: cleanEnv(env), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      let stderr = "";
      proc.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
      proc.stdin.on("error", () => {});
      proc.on("error", (e) => this.gone(proc, e.message));
      proc.on("exit", (code) => this.gone(proc, `${AGENTS[this.agent]?.name ?? this.agent} stopped (exit ${code}).${stderr ? "\n" + stderr.trim().split("\n").slice(-4).join("\n") : ""}`));
      createInterface({ input: proc.stdout }).on("line", (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        try { this.receive(msg); } catch (e) { console.error("receive", e); }
      });
      const init = await this.request("initialize", {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: "herdr-tern", title: "Herdr", version: "0.1.0" },
      }, 60_000);
      const caps = init.agentCapabilities ?? {};
      this.canLoad = caps.loadSession === true;
      this.canList = caps.sessionCapabilities?.list != null;
      this.canFork = caps.sessionCapabilities?.fork != null;
      this.canDelete = caps.sessionCapabilities?.delete != null;
      this.canEmbed = caps.promptCapabilities?.embeddedContext === true;
      this.canImage = caps.promptCapabilities?.image === true;
      await this.session(this.sessionId);
    } catch (e) {
      this.fail(e);
    }
  }

  async session(sessionId) {
    const params = { cwd: this.cwd, mcpServers: [] };
    let result;
    if (sessionId && this.canLoad) {
      this.clear();
      this.loading = true;
      this.sessionId = sessionId;
      this.touch();
      try {
        result = await this.request("session/load", { ...params, sessionId }, 180_000);
        this.endTurn(null);
      } catch (e) {
        this.loading = false;
        if (this.isAuth(e)) throw e;
        this.clear();
        this.add({ kind: "note", tone: "warning", text: `Couldn't reopen the last conversation (${e.message}). This is a new one.` });
        sessionId = null;
      }
      this.loading = false;
    }
    if (!sessionId || !this.canLoad) {
      result = await this.request("session/new", params, 180_000);
      this.sessionId = result.sessionId;
      this.title = null;
      this.used = false;
    } else this.used = true;
    this.config = this.options(result ?? {});
    this.state = "ready";
    this.save();
    this.touch();
    this.next();
  }

  // Agents without `configOptions` still say their models and modes in the older fields.
  options(result) {
    if (Array.isArray(result.configOptions) && result.configOptions.length) return this.flat(result.configOptions);
    const list = [];
    if (result.models?.availableModels) list.push({ id: "model", legacy: "model", name: "Model", category: "model", value: result.models.currentModelId, options: result.models.availableModels.map((m) => ({ value: m.modelId, name: m.name, description: m.description })) });
    if (result.modes?.availableModes) list.push({ id: "mode", legacy: "mode", name: "Mode", category: "mode", value: result.modes.currentModeId, options: result.modes.availableModes.map((m) => ({ value: m.id, name: m.name, description: m.description })) });
    return list;
  }

  flat(options) {
    return options.filter((o) => o.type === "select").map((o) => ({
      id: o.id, name: o.name, category: o.category ?? null, value: o.currentValue,
      options: (o.options ?? []).flatMap((v) => v.options ?? [v]).map((v) => ({ value: v.value, name: v.name, description: v.description })),
    }));
  }

  isAuth(e) { return e.code === -32000 || /auth|sign.?in|log.?in|credential/i.test(e.message ?? ""); }

  fail(e) {
    this.state = "failed";
    this.error = e.message ?? String(e);
    this.login = this.isAuth(e) ? AGENTS[this.agent]?.login ?? null : null;
    this.stop();
    this.touch();
  }

  gone(proc, message) {
    if (proc !== this.proc) return;
    this.proc = null;
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(new Error(message)); }
    this.pending.clear();
    this.permissions = [];
    if (this.state !== "closed" && this.state !== "failed") { this.endTurn("stopped"); this.state = "failed"; this.error = message; }
    this.touch();
  }

  /** Ends the agent and what it started (on Windows a kill leaves the children). */
  stop() {
    const proc = this.proc;
    this.proc = null;
    if (!proc?.pid) return;
    if (isWin) execFile("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { windowsHide: true }, () => {});
    else proc.kill();
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(new Error("Stopped")); }
    this.pending.clear();
  }

  close() {
    this.state = "closed";
    this.permissions = [];
    this.stop();
    this.touch();
  }

  save() { this.onSave({ key: this.key, agent: this.agent, cwd: this.cwd, sessionId: this.used ? this.sessionId : null, title: this.title, at: Date.now() }); }

  // ---- JSON-RPC

  write(msg) { this.proc?.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n"); }

  request(method, params, timeout = 0) {
    if (!this.proc) return Promise.reject(new Error("The agent isn't running"));
    const id = ++this.rpcId;
    return new Promise((resolve, reject) => {
      const timer = timeout ? setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timed out`)); }, timeout) : null;
      this.pending.set(id, { resolve, reject, timer });
      this.write({ id, method, params });
    });
  }

  receive(msg) {
    if (msg.method == null) {
      const waiting = this.pending.get(msg.id);
      if (!waiting) return;
      this.pending.delete(msg.id);
      clearTimeout(waiting.timer);
      if (msg.error) waiting.reject(Object.assign(new Error(msg.error.data?.message ?? msg.error.data?.details ?? msg.error.message ?? "Failed"), { code: msg.error.code }));
      else waiting.resolve(msg.result ?? {});
      return;
    }
    const aside = msg.params?.sessionId && this.asides.find((a) => a.sessionId === msg.params.sessionId);
    if (aside && msg.method === "session/update") return this.hear(aside, msg.params.update ?? {});
    if (aside && msg.method === "session/request_permission") {
      const no = (msg.params.options ?? []).find((o) => o.kind === "reject_once");
      return this.write({ id: msg.id, result: { outcome: no ? { outcome: "selected", optionId: no.optionId } : { outcome: "cancelled" } } });
    }
    if (msg.method === "session/update") {
      // A late update of a conversation this chat has left behind isn't ours.
      if (this.sessionId && msg.params?.sessionId && msg.params.sessionId !== this.sessionId) return;
      return this.update(msg.params?.update ?? {});
    }
    if (msg.method === "session/request_permission") return this.ask(msg);
    if (msg.method === "quota/status_update") {
      const meters = (msg.params?.pools ?? []).flatMap((p) => p.meters ?? []).filter((m) => typeof m.usedPercent === "number")
        .map((m) => ({ label: m.label, used: m.usedPercent, resetsAt: m.resetsAt ?? null }));
      if (meters.length) { this.quota = meters; this.touch(); }
      return;
    }
    if (msg.method === "auth/status_update") {
      this.account = msg.params?.accounts?.find((a) => a.active)?.label ?? null;
      return this.touch();
    }
    if (msg.id != null) this.write({ id: msg.id, error: { code: -32601, message: `Not supported: ${msg.method}` } });
  }

  // ---- the transcript

  update(u) {
    switch (u.sessionUpdate) {
      case "user_message_chunk": return this.loading ? this.stream("user", textOf(u.content), u.messageId) : undefined;
      case "agent_message_chunk": return this.stream("assistant", textOf(u.content), u.messageId);
      case "agent_thought_chunk": return this.stream("thought", textOf(u.content), u.messageId);
      case "tool_call": case "tool_call_update": return this.tool(u);
      case "plan": {
        const items = (u.entries ?? []).map((p) => ({ text: p.content, status: p.status }));
        const last = this.entries.findLast((e) => e.kind === "plan" || e.kind === "user");
        if (last?.kind === "plan") { last.items = items; this.touch(last); } else this.add({ kind: "plan", items });
        return;
      }
      case "available_commands_update":
        this.commands = (u.availableCommands ?? []).map((c) => ({ name: c.name, description: (c.description ?? "").slice(0, 200), hint: c.input?.hint ?? null }));
        return this.touch();
      case "current_mode_update": return this.setValue("mode", u.currentModeId);
      case "config_option_update": this.config = this.flat(u.configOptions ?? []); return this.touch();
      case "session_info_update":
        if (u.title) { this.title = u.title; this.save(); this.touch(); }
        return;
      case "usage_update":
        this.usage = { used: u.used ?? 0, size: u.size ?? 0, cost: u.cost ?? this.usage?.cost ?? null };
        return this.touch();
    }
  }

  setValue(category, value) {
    const option = this.config.find((o) => o.category === category);
    if (option) { option.value = value; this.touch(); }
  }

  stream(kind, text, messageId = null) {
    if (!text) return;
    const last = this.entries.at(-1);
    if (last?.kind === kind && !last.sealed && (last.messageId ?? null) === messageId) { last.text += text; last.ended = Date.now(); return this.touch(last); }
    if (kind === "user" && this.loading) this.endTurn(null);
    this.add({ kind, text, messageId });
  }

  tool(u) {
    let e = this.entries.findLast((x) => x.kind === "tool" && x.call === u.toolCallId);
    if (!e) e = this.add({ kind: "tool", call: u.toolCallId, title: "Tool", tool: "other", status: "pending", output: "", diffs: [], files: [] });
    if (u.title) e.title = String(u.title).replace(/\/(?=[A-Za-z]:[\\/])/g, "").slice(0, 600);
    if (u.kind) e.tool = u.kind;
    if (u.locations) e.files = u.locations.map((l) => ({ path: nativePath(l.path), line: l.line ?? null })).slice(0, 20);
    if (u.rawInput?.command && !e.command) e.command = [].concat(u.rawInput.command).join(" ").slice(0, 4000);
    if (u.content) {
      e.diffs = u.content.filter((c) => c.type === "diff").map((c) => ({ path: nativePath(c.path), ...lineDiff(c.oldText, c.newText) }));
      const text = u.content.filter((c) => c.type === "content").map((c) => textOf(c.content)).join("\n").trim();
      if (text) e.output = clip(plainText(text));
    }
    if (!e.output && u.rawOutput != null && !e.diffs.length) {
      const raw = typeof u.rawOutput === "string" ? u.rawOutput : u.rawOutput.output ?? u.rawOutput.stdout ?? u.rawOutput.formatted_output ?? "";
      if (typeof raw === "string") e.output = clip(plainText(raw));
    }
    // Codex streams a command's output beside the update.
    const delta = u._meta?.terminal_output_delta?.data;
    if (delta && e.output.length < MAX_OUTPUT) e.output = clip(e.output + plainText(delta));
    if (u._meta?.terminal_output?.data) e.output = clip(plainText(u._meta.terminal_output.data));
    if (u._meta?.terminal_exit?.exit_code) e.exit = u._meta.terminal_exit.exit_code;
    if (u.status) {
      e.status = u.status;
      if (u.status === "completed" || u.status === "failed") e.ended = Date.now();
    }
    this.touch(e);
  }

  // ---- permission

  ask(msg) {
    const p = msg.params ?? {}, call = p.toolCall ?? {};
    if (call.toolCallId) this.tool({ ...call, status: call.status ?? "pending" });
    const e = this.entries.findLast((x) => x.kind === "tool" && x.call === call.toolCallId);
    this.permissions.push({
      id: `p${msg.id}`, rpc: msg.id, call: call.toolCallId ?? null, title: call.title ?? e?.title ?? "Permission needed",
      detail: (e?.tool === "execute" ? e.command : null) ?? e?.files?.map((f) => f.path).join("\n") ?? "",
      options: (p.options ?? []).map((o) => ({ id: o.optionId, name: o.name, kind: o.kind })),
    });
    this.touch();
  }

  answer(id, optionId) {
    const i = this.permissions.findIndex((p) => p.id === id);
    if (i < 0) throw new Error("That question was already answered");
    const [p] = this.permissions.slice(i, i + 1);
    if (optionId != null && !p.options.some((o) => o.id === optionId)) throw new Error("Unknown option");
    this.permissions.splice(i, 1);
    this.write({ id: p.rpc, result: { outcome: optionId == null ? { outcome: "cancelled" } : { outcome: "selected", optionId } } });
    this.touch();
  }

  // ---- side questions: each in its own fork, so the main turn and its history never notice

  btw(question) {
    question = String(question ?? "").trim();
    if (!question) throw new Error("질문을 입력하세요");
    if (!this.proc || !this.sessionId || !["ready", "working"].includes(this.state)) throw new Error("아직 연결 중입니다");
    if (!this.canFork) throw new Error("이 에이전트 버전은 BTW를 지원하지 않습니다");
    const a = { id: this.nextAside++, question, text: "", state: "working", error: null, at: Date.now(), took: null, sessionId: null };
    for (const old of this.asides.filter((x) => x.state !== "working").slice(0, Math.max(0, this.asides.length - 9))) this.asides.splice(this.asides.indexOf(old), 1);
    this.asides.push(a);
    this.touchAside();
    this.answerAside(a);
    return a.id;
  }

  touchAside() { this.touch(); this.asideRev = this.rev; }

  async answerAside(a) {
    let id = null;
    try {
      const params = { cwd: this.cwd, mcpServers: [] };
      // A conversation nobody has written in has nothing to copy.
      const fork = this.used ? await this.request("session/fork", { ...params, sessionId: this.sessionId }, 60_000) : await this.request("session/new", params, 60_000);
      id = fork.sessionId;
      rememberFork(id);
      if (a.gone) return;
      // The copy has the chat's mode, which may let it act without asking.
      const mode = ASKING[this.agent];
      if (mode && fork.modes?.currentModeId !== mode) await this.request("session/set_mode", { sessionId: id, modeId: mode }, 30_000);
      if (a.gone) return;
      a.sessionId = id;
      const r = await this.request("session/prompt", { sessionId: id, prompt: [{ type: "text", text: sideQuestion(a.question) }] }, 300_000);
      if (!a.text.trim()) throw new Error(r.stopReason === "refusal" ? "답변이 거절되었습니다" : "답변이 비어 있습니다");
      a.state = "done";
    } catch (e) {
      a.state = "failed";
      a.error = e.message;
    } finally {
      a.took = Date.now() - a.at;
      if (!a.gone) this.touchAside();
      if (id) this.dropFork(id);
    }
  }

  hear(a, u) {
    if (u.sessionUpdate !== "agent_message_chunk" || a.state !== "working") return;
    const text = textOf(u.content), message = u.messageId ?? null;
    if (!text || a.text.length > MAX_OUTPUT) return;
    if (a.text && a.message !== message) a.text += "\n\n";
    a.message = message;
    a.text = clip(a.text + text);
    this.touchAside();
  }

  async dropFork(sessionId) {
    await this.request("session/close", { sessionId }, 15_000).catch(() => {});
    if (this.canDelete) await this.request("session/delete", { sessionId }, 15_000).catch(() => {});
  }

  /** Puts a side question away; one still being answered is stopped. */
  dismiss(id) {
    const a = this.asides.find((x) => x.id === id);
    if (!a) return;
    a.gone = true;
    if (a.state === "working" && a.sessionId) this.write({ method: "session/cancel", params: { sessionId: a.sessionId } });
    this.asides.splice(this.asides.indexOf(a), 1);
    this.touchAside();
  }

  // ---- turns

  attach(a) {
    this.attachments = [...this.attachments.filter((x) => x.uri !== a.uri), a].slice(-8);
    this.touch();
  }

  detach(index) { this.attachments.splice(index, 1); this.touch(); }

  prompt(text) {
    text = String(text ?? "").trim();
    const attachments = this.attachments;
    if (!text && !attachments.length) throw new Error("Nothing to send");
    this.attachments = [];
    this.queue.push({ text, attachments });
    this.touch();
    this.next();
  }

  unqueue(index) { const [q] = this.queue.splice(index, 1); this.touch(); return q?.text ?? ""; }

  async next() {
    if (this.state !== "ready" || !this.queue.length) return;
    const { text, attachments } = this.queue.shift();
    const blocks = text ? [{ type: "text", text }] : [];
    for (const a of attachments) {
      if (a.image) { if (this.canImage) blocks.push({ type: "image", mimeType: a.mime ?? "image/png", data: a.image }); }
      else if (this.canEmbed) blocks.push({ type: "resource", resource: { uri: a.uri, mimeType: "text/markdown", text: a.text } });
      else blocks.push({ type: "text", text: `<context uri="${a.uri}">\n${a.text}\n</context>` });
    }
    this.state = "working";
    this.used = true;
    this.turnStarted = Date.now();
    if (!this.title) this.title = (text || attachments[0]?.name || "").split("\n")[0].slice(0, 80);
    this.add({ kind: "user", text, attachments: attachments.map((a) => ({ name: a.name, uri: a.uri })) });
    this.save();
    const proc = this.proc;
    try {
      const result = await this.request("session/prompt", { sessionId: this.sessionId, prompt: blocks });
      this.endTurn(result.stopReason);
    } catch (e) {
      if (proc !== this.proc) return; // stopped or restarted: said elsewhere
      this.endTurn("error");
      this.add({ kind: "note", tone: "error", text: e.message });
      if (this.isAuth(e)) return this.fail(e);
    }
    if (this.state === "working") this.state = "ready";
    this.touch();
    this.next();
  }

  endTurn(reason) {
    const last = this.entries.at(-1);
    if (last) last.sealed = true;
    for (const e of this.entries) if (e.kind === "tool" && (e.status === "pending" || e.status === "in_progress")) { e.status = reason ? "cancelled" : "completed"; e.ended = Date.now(); this.touch(e); }
    if (this.turnStarted) this.add({ kind: "end", reason, took: Date.now() - this.turnStarted, sealed: true });
    this.turnStarted = null;
  }

  cancel() {
    if (this.state !== "working") return;
    for (const p of [...this.permissions]) this.answer(p.id, null);
    this.write({ method: "session/cancel", params: { sessionId: this.sessionId } });
  }

  async configure(id, value) {
    const option = this.config.find((o) => o.id === id);
    if (!option?.options.some((o) => o.value === value)) throw new Error("Unknown setting");
    if (option.legacy) {
      await this.request(option.legacy === "model" ? "session/set_model" : "session/set_mode", { sessionId: this.sessionId, [option.legacy === "model" ? "modelId" : "modeId"]: value }, 60_000);
      option.value = value;
    } else {
      const result = await this.request("session/set_config_option", { sessionId: this.sessionId, configId: id, value }, 60_000);
      if (result.configOptions) this.config = this.flat(result.configOptions); else option.value = value;
    }
    this.touch();
  }

  async sessions(cursor) {
    if (!this.canList) return { sessions: [], next: null };
    const r = await this.request("session/list", { cwd: this.cwd, ...(cursor ? { cursor } : {}) }, 60_000);
    const hidden = new Set(forks());
    return { sessions: (r.sessions ?? []).filter((s) => !hidden.has(s.sessionId)).map((s) => ({ id: s.sessionId, title: s.title ?? "Untitled", at: s.updatedAt ?? null })), next: r.nextCursor ?? null };
  }

  clear() { for (const a of [...this.asides]) this.dismiss(a.id); this.entries = []; this.usage = null; this.rev++; this.cleared = this.rev; }

  /** Another conversation in this chat: a past one, or (null) a new one. */
  async switchTo(sessionId) {
    if (this.state === "starting") throw new Error("Still starting");
    if (this.state === "working") throw new Error("Stop the current turn first");
    this.queue = [];
    if (!this.proc) { this.sessionId = sessionId; this.clear(); return this.start(); }
    this.state = "starting";
    this.clear();
    this.sessionId = null;
    this.touch();
    try { await this.session(sessionId); } catch (e) { this.fail(e); }
  }
}
