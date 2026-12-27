// Agents speaking the Agent Client Protocol on stdio, and the chats they hold. The chats of one agent
// share one process (a session each): the second chat opens in a tenth of the time, in a third of the memory.
// The same launch table as Tern's (lib/acp/src/catalog.rs): `agy acp` is native, Claude Code and
// Codex go through the official ACP adapters installed in ~/.local/share/herdr-tern/agents.
import { spawn, execFile } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, delimiter, resolve } from "node:path";
import { Subagents } from "./subagents.mjs";
import { Activity } from "./activity.mjs";
import { keep } from "./files.mjs";
import { fillForm, readForm, shownForm } from "./form.mjs";
import { loginThere, machineOf, reach, startScript, why } from "./remote.mjs";

export const DATA = process.env.HERDR_TERN_HOME || join(homedir(), ".local", "share", "herdr-tern");
const ADAPTERS = join(DATA, "agents", "node_modules", "@agentclientprotocol");
const isWin = process.platform === "win32";
const MAX_OUTPUT = 24_000; // characters of one tool's output kept for the screen

export function which(name) {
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
  codex: { name: "Codex", cli: "codex", login: ["codex", "login"], steer: true, adapter: "codex-acp" },
  claude: { name: "Claude Code", cli: "claude", login: ["claude", "/login"], steer: true, adapter: "claude-agent-acp" },
};

// The adapters at the versions this bridge was made for, here and on other computers.
export const PACKS = { "claude-agent-acp": ["@agentclientprotocol/claude-agent-acp", "0.119.2"], "codex-acp": ["@agentclientprotocol/codex-acp", "2.18.0"] };

/** The command that starts `id` speaking ACP, on `machine` if there is one. Throws with what's missing. */
export function launch(id, machine = null) {
  const agent = AGENTS[id];
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  if (machine) return machineOf(machine, which("hc")).then((m) => reach(m, startScript(agent, PACKS[agent.adapter], m.windows), { ssh: which("ssh") ?? "ssh" }));
  const cli = which(agent.cli);
  if (!agent.adapter) {
    if (!cli) throw new Error(`${agent.cli} is not on PATH`);
    return { command: cli, args: ["acp"], env: {} };
  }
  const script = join(ADAPTERS, agent.adapter, "dist", "index.js");
  if (!existsSync(script)) throw new Error(`${agent.name}'s ACP adapter isn't installed`);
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
    if (/^(CLAUDECODE$|CLAUDE_CODE_(ENTRYPOINT|SESSION|CHILD|SSE)|HC_(?!SESSION$))/.test(key)) delete env[key];
  }
  return env;
}

const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\r(?=\n)/g;
const plainText = (s) => String(s).replace(ANSI, "");
const clip = (s) => (s.length > MAX_OUTPUT ? s.slice(0, MAX_OUTPUT) + "\n…" : s);
/** Antigravity writes a Windows path as `/C:/…`. */
const nativePath = (p) => String(p ?? "").replace(/^\/(?=[A-Za-z]:[\\/])/, "");

const shownAttachment = ({ name, uri, shot }) => ({ name, uri, ...(shot ? { shot } : {}) });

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

/** The mode new and reopened chats start in, by agent: {"modes": {"codex": "agent-full-access", "agy": "full"}} in settings.json. */
const modeSet = (id) => { try { return JSON.parse(readFileSync(join(DATA, "settings.json"), "utf8")).modes?.[id] ?? null; } catch { return null; } };
// Antigravity has no mode that never asks: "full" is its Auto, and the bridge says yes to what it still asks.
const FULL = { value: "full", name: "Full access", description: "Never ask: every edit and command is approved" };

const live = new Map(); // agent id -> the process new chats join
const STOP_WAIT = 8_000; // how long an agent gets to end a turn it was told to stop
const IDLE = 20 * 60_000; // a process without a chat stays this long, for the next one: starting one takes 1 to 2.5 s
const RECENT = 7 * 24 * 60 * 60_000;

/** The agents of this computer's chats of the last week: the ones worth starting before they are asked for. */
export const recentAgents = (saved, now = Date.now()) => [...new Set(Object.values(saved).filter((c) => !c.machine && Object.hasOwn(AGENTS, c.agent) && now - c.at < RECENT).map((c) => c.agent))];

/** One agent process and the sessions in it. */
export class Agent {
  static of(id, spec = launch, machine = null) {
    const slot = machine ? `${id} ${machine}` : id, now = live.get(slot);
    if (now && !now.dead && now.spec === spec) return now;
    const a = new Agent(id, spec, machine);
    live.set(a.slot = slot, a);
    return a;
  }

  /**
   * Starts an agent before a chat asks for it. Codex and Antigravity do most of their starting at the first
   * request about sessions; listing them is one that leaves no empty conversation behind.
   */
  static async warm(id, spec = launch) {
    const a = Agent.of(id, spec);
    a.rest();
    if (a.warmed) return;
    a.warmed = true;
    try {
      await a.ready();
      if (a.canList) await a.request("session/list", { cwd: homedir() }, 60_000);
    } catch (e) { console.error("warm", id, e.message); } // a chat that needs it says what's wrong
  }

  static stopAll() { for (const a of [...live.values()]) a.stop(); }

  constructor(id, spec, machine = null) {
    Object.assign(this, { id, spec, machine, slot: id, name: AGENTS[id]?.name ?? id });
    this.home = machine ? null : homedir();
    this.pending = new Map(); // JSON-RPC requests we sent
    this.chats = new Set();
    this.sessions = new Map(); // session id -> chat
    this.early = new Map();    // what a session said before its `session/new` was answered
    this.rpcId = 0;
    this.quota = this.account = null;
  }

  /** New chats get another process; this one ends with its last chat. */
  retire() { if (live.get(this.slot) === this) live.delete(this.slot); this.retired = true; if (!this.chats.size) this.stop(); }

  /** One that couldn't start makes room for another try. */
  ready() { return this.started ??= this.start().catch((e) => { this.stop(e.message); throw e; }); }

  async start() {
    const { command, args, env } = await this.spec(this.id, this.machine);
    if (this.dead) throw new Error("Stopped");
    // Every session says its own folder; the process itself stands in the person's home.
    const proc = this.proc = spawn(command, args, { cwd: homedir(), env: cleanEnv(env), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
    proc.stdin.on("error", () => {});
    proc.on("error", (e) => this.gone(e.message));
    proc.on("exit", (code) => {
      const known = this.machine && !this.home ? why(code, AGENTS[this.id], this.machine) : null;
      const last = stderr ? "\n" + stderr.trim().split("\n").slice(-4).join("\n") : "";
      this.gone(known ? known.message + (known.more ? last : "") : `${this.name} stopped (exit ${code}).${last}`, known?.need);
    });
    createInterface({ input: proc.stdout }).on("line", (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg?.tern) { this.home = msg.tern.home; return; }
      try { this.receive(msg); } catch (e) { console.error("receive", e); }
    });
    const init = await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, subagents: {}, elicitation: { form: {} }, session: { notices: {}, cursors: {}, rewind: {} } },
      clientInfo: { name: "herdr-tern", title: "Herdr", version: "0.2.0" },
    }, 60_000).catch((e) => { this.stop(); throw e; });
    const caps = init.agentCapabilities ?? {};
    this.canLoad = caps.loadSession === true;
    this.canList = caps.sessionCapabilities?.list != null;
    this.canClose = caps.sessionCapabilities?.close != null;
    this.canFork = caps.sessionCapabilities?.fork != null;
    this.canDelete = caps.sessionCapabilities?.delete != null;
    this.canName = caps.sessionCapabilities?.title != null;
    this.canEmbed = caps.promptCapabilities?.embeddedContext === true;
    this.canImage = caps.promptCapabilities?.image === true;
  }

  join(chat) { clearTimeout(this.idle); this.chats.add(chat); }

  bind(sessionId, chat) {
    this.sessions.set(sessionId, chat);
    const early = this.early.get(sessionId) ?? [];
    this.early.delete(sessionId);
    for (const u of early) chat.update(u);
  }

  /** Ends a session here (its conversation stays on disk), as Claude Code keeps a process for each. */
  release(sessionId, chat) {
    if (!sessionId || this.sessions.get(sessionId) !== chat) return;
    this.sessions.delete(sessionId);
    if (this.dead) return;
    if (chat.state === "working") this.write({ method: "session/cancel", params: { sessionId } });
    if (this.canClose) this.request("session/close", { sessionId }, 30_000).catch(() => {});
  }

  leave(chat) {
    this.release(chat.sessionId, chat);
    this.chats.delete(chat);
    this.rest();
  }

  /** Without a chat it ends after a while. */
  rest() {
    if (this.chats.size || this.dead) return;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (!this.chats.size) this.stop(); }, this.retired ? 1500 : IDLE);
  }

  gone(message, need = null) {
    if (this.dead) return;
    this.dead = true;
    clearTimeout(this.idle);
    if (live.get(this.slot) === this) live.delete(this.slot);
    for (const { reject, timer } of this.pending.values()) { clearTimeout(timer); reject(Object.assign(new Error(message), need ? { need } : {})); }
    this.pending.clear();
    for (const c of [...this.chats]) c.lost(this, message);
    this.chats.clear();
    this.sessions.clear();
  }

  /** Ends the process and what it started (on Windows a kill leaves the children). */
  stop(message = "Stopped") {
    const proc = this.proc;
    this.gone(message);
    if (!proc?.pid || proc.exitCode != null) return;
    if (isWin) execFile("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { windowsHide: true }, () => {});
    else proc.kill();
  }

  // ---- JSON-RPC

  write(msg) { if (!this.dead) this.proc?.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n"); }

  request(method, params, timeout = 0) {
    if (this.dead || !this.proc) return Promise.reject(new Error("The agent isn't running"));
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
    const method = msg.method.replace(/^_/, ""), sessionId = msg.params?.sessionId, chat = this.sessions.get(sessionId);
    // What Claude Code says beside the protocol (activity.mjs asks for it) goes the way of an update.
    if (method === "claude/sdkMessage") msg.params = { sessionId, update: { sessionUpdate: "claude_message", message: msg.params?.message } };
    if (method === "session/update" || method === "claude/sdkMessage") {
      if (chat) return chat.update(msg.params.update ?? {});
      // Not ours yet (a new session's commands come before its answer), or a late word of one left behind.
      if (sessionId && this.early.size < 20) this.early.set(sessionId, [...(this.early.get(sessionId) ?? []), msg.params.update ?? {}].slice(-50));
      return;
    }
    if (method === "session/request_permission") return chat ? chat.ask(msg) : this.write({ id: msg.id, result: { outcome: { outcome: "cancelled" } } });
    // Without a session, or in one nobody looks at (a side question), there's no one to ask.
    if (method === "elicitation/create") return chat?.question ? chat.question(msg) : this.write({ id: msg.id, result: { action: chat ? "decline" : "cancel" } });
    if (method === "$/cancel_request") { for (const c of this.chats) c.withdrawn(msg.params?.requestId); return; }
    if (method === "quota/status_update") {
      const meters = (msg.params?.pools ?? []).flatMap((p) => p.meters ?? []).filter((m) => typeof m.usedPercent === "number")
        .map((m) => ({ label: m.label, used: m.usedPercent, resetsAt: m.resetsAt ?? null }));
      if (!meters.length || JSON.stringify(meters) === JSON.stringify(this.quota)) return;
      this.quota = meters;
      for (const c of this.chats) { c.quota = meters; c.touch(); }
      return;
    }
    if (method === "auth/status_update") {
      this.account = msg.params?.accounts?.find((a) => a.active)?.label ?? null;
      for (const c of this.chats) { c.account = this.account; c.touch(); }
      return;
    }
    if (msg.id != null) this.write({ id: msg.id, error: { code: -32601, message: `Not supported: ${msg.method}` } });
  }
}

export class Chat {
  constructor({ key, agent, cwd, machine = null, sessionId = null, title = null, mode = null }, onSave = () => {}, spec = launch) {
    Object.assign(this, { key, agent, cwd, machine, sessionId, title, mode, onSave, spec }); // mode: what the person picked here
    this.rev = 1;
    this.nextEntry = 1;
    this.entries = [];
    this.waiters = new Set();
    this.queue = [];
    this.attachments = []; // what goes with the next prompt
    this.sizes = new WeakMap(); // how long a growing text was at each revision: the panel gets only the rest
    this.fixedRev = 1;          // when the settings and commands last changed
    this.link = null;           // the agent process this chat is in
    this.permissions = [];
    this.agents = new Subagents(this, () => new Chat({ key, agent, cwd })); // the ones it starts
    this.asides = []; // side questions, newest last
    this.asideRev = 0;
    this.nextAside = 1;
    this.activityFor = new Activity(this); // swarm, schedules, goal, mods
    this.config = [];
    this.commands = [];
    this.usage = null;
    this.quota = null;
    this.account = null;
    this.state = "starting"; // starting | ready | working | failed | closed
    this.error = null;
    this.login = null;
    this.turnStarted = null;
    this.loading = false;
    this.seen = Date.now();
    this.epoch = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---- what the panel reads

  head(all = true) {
    return {
      key: this.key, agent: this.agent, name: AGENTS[this.agent]?.name ?? this.agent, cwd: this.cwd, machine: this.machine, need: this.need ?? null,
      sessionId: this.copy ?? this.sessionId, title: this.title, state: this.state, error: this.error, login: this.login,
      usage: this.usage, quota: this.quota, account: this.account,
      permissions: this.permissions.map(({ id, title, detail, options, by, form }) => ({ id, title, detail, options, by, form: shownForm(form) ?? null })),
      agentsRunning: this.agents.running, unopened: this.state === "failed" && this.unopened === true,
      queue: this.queue.map(({ id, text, sending, held }) => ({ id, text, sending: sending === true, held: held === true })), canSteer: this.canSteer(), attachments: this.attachments.map(shownAttachment), turnStarted: this.turnStarted, loading: this.loading,
      canList: this.link?.canList === true, canBtw: this.link?.canFork === true, canName: this.link?.canName === true, canDelete: this.link?.canDelete === true, stopping: this.stopping ?? null, held: this.queue.filter((q) => q.held).length,
      ...(all ? { config: this.config, commands: this.commands } : {}),
    };
  }

  /** Everything after `rev`; a different `epoch` means the panel holds another life of this chat. */
  since(rev, epoch) {
    const full = epoch !== this.epoch || rev < (this.cleared ?? 0);
    return {
      epoch: this.epoch, rev: this.rev, full, head: this.head(full || this.fixedRev > rev), now: Date.now(),
      entries: full ? this.entries : this.entries.filter((e) => e.rev > rev).map((e) => this.rest(e, rev)),
      activity: full || this.activityFor.rev > rev ? this.activityFor.snapshot() : null,
      asides: full || this.asideRev > rev ? this.asides.map(({ id, question, text, state, error, at, took }) => ({ id, question, text, state, error, at, took })) : null,
    };
  }

  // Many small chunks arrive at once: wake the panel at most every 70 ms (each redraw is a window's).
  // The first after a pause goes at once.
  touch(entry) {
    this.rev++;
    if (entry) entry.rev = this.rev;
    if (!this.waiters.size || this.waking) return;
    this.waking = setTimeout(() => { this.waking = null; this.woke = Date.now(); for (const done of [...this.waiters]) done(); }, Math.max(0, 70 - (Date.now() - (this.woke ?? 0))));
  }

  touchFixed() { this.touch(); this.fixedRev = this.rev; }

  /** Notes that `entry[field]` changed: grown at its end, or another text. Call it after `touch`. */
  sized(entry, field, grown) {
    const length = entry[field].length, s = this.sizes.get(entry);
    if (!s || !grown) { this.sizes.set(entry, { field, base: entry.rev, marks: [[entry.rev, length]] }); return; }
    s.marks.push([entry.rev, length]);
    if (s.marks.length > 80) { s.marks.shift(); s.base = s.marks[0][0]; }
  }

  /** An entry as someone at `rev` needs it: a long text they have the start of is sent from there on. */
  rest(entry, rev) {
    const s = this.sizes.get(entry);
    if (!s || rev < s.base) return entry;
    const from = s.marks.findLast(([r]) => r <= rev)[1];
    if (from < 200) return entry;
    const { [s.field]: text, ...others } = entry;
    return { ...others, grow: { field: s.field, from, add: text.slice(from) } };
  }

  add(entry) {
    const e = { id: this.nextEntry++, at: Date.now(), ...entry };
    this.entries.push(e);
    this.touch(e);
    if (e.kind === "assistant" || e.kind === "thought") this.sized(e, "text", false);
    else if (e.kind === "tool") this.sized(e, "output", false);
    return e;
  }

  // ---- the process

  async start() {
    this.state = "starting";
    this.error = this.login = this.need = null;
    this.touch();
    const link = this.link = Agent.of(this.agent, this.spec, this.machine);
    link.join(this);
    try {
      await link.ready();
      if (this.link !== link) return; // closed or restarted meanwhile
      this.quota = link.quota ?? this.quota;
      this.account = link.account ?? this.account;
      if (this.machine) this.cwd = !this.cwd ? link.home : this.cwd.replace(/^~(?=$|\/)/, link.home);
      await this.session(this.sessionId);
    } catch (e) {
      if (this.link === link || (this.link === null && this.state === "starting")) this.fail(e);
    }
  }

  async session(sessionId) {
    const params = { cwd: this.cwd, mcpServers: [], ...this.activityFor.meta() }, link = this.link;
    let result;
    this.startedAt = Date.now();
    this.activityFor.watch();
    if (sessionId && link.canLoad) {
      this.clear();
      this.loading = true;
      this.sessionId = sessionId;
      this.copy = null;
      this.used = true;
      link.early.delete(sessionId); // late words from before it was put away: the history has them
      link.bind(sessionId, this);
      this.touch();
      try {
        try { result = await link.request("session/load", { ...params, sessionId }, 180_000); } catch (e) {
          // Codex lets one program write a conversation, and a terminal has this one: a copy is read.
          if (!/active writer/i.test(e.message ?? "") || !link.canFork || this.link !== link) throw e;
          link.release(sessionId, this);
          const { sessionId: id } = await link.request("session/fork", { ...params, sessionId }, 60_000);
          this.sessionId = id;
          this.copy = sessionId;
          if (this.link !== link) return this.dropCopy(link);
          link.early.delete(id);
          link.bind(id, this);
          result = await link.request("session/load", { ...params, sessionId: id }, 180_000);
        }
        if (this.link !== link) return;
        this.endTurn(null);
        if (this.copy) this.add({ kind: "note", text: "This chat is open in a terminal, so this is a copy of it up to now. What you write here goes on in the copy." });
      } catch (e) {
        this.loading = false;
        if (this.link !== link || link.dead || this.isAuth(e)) throw e;
        link.release(this.sessionId, this);
        this.dropCopy(link);
        // Its id stays: "Restart" tries again, and a new conversation is the person's choice.
        throw Object.assign(new Error(`Couldn't open the past chat: ${e.message}`), { unopened: true });
      }
      this.agents.settle("done");
      this.loading = false;
    }
    if (!sessionId || !link.canLoad) {
      result = await link.request("session/new", params, 180_000);
      if (this.link !== link) { // closed while it opened
        if (link.canClose) link.request("session/close", { sessionId: result.sessionId }, 30_000).catch(() => {});
        return;
      }
      this.sessionId = result.sessionId;
      this.title = null;
      this.used = false;
      link.bind(result.sessionId, this);
    } else this.used = true;
    this.full = false;
    this.config = this.options(result ?? {});
    // Before its first message goes out. One that can't be set leaves the agent's own, which asks more.
    const mode = this.firstMode(), option = this.config.find((o) => o.category === "mode");
    if (mode && option && option.value !== mode && option.options.some((o) => o.value === mode)) {
      try { await this.setOption(option.id, mode); } catch (e) { console.error("mode", e.message); }
      if (this.link !== link) return;
    }
    this.state = "ready";
    this.save();
    this.touchFixed();
    this.next();
  }

  firstMode() { return this.mode ?? modeSet(this.agent); }

  // Agents without `configOptions` still say their models and modes in the older fields.
  options(result) {
    if (Array.isArray(result.configOptions) && result.configOptions.length) return this.flat(result.configOptions);
    return this.withFull(this.older(result));
  }

  withFull(list) {
    const o = this.agent === "agy" ? list.find((x) => x.category === "mode") : null;
    if (o) { o.options.push({ ...FULL }); if (this.full) o.value = FULL.value; }
    return list;
  }

  older(result) {
    const list = [];
    if (result.models?.availableModels) list.push({ id: "model", legacy: "model", name: "Model", category: "model", value: result.models.currentModelId, options: result.models.availableModels.map((m) => ({ value: m.modelId, name: m.name, description: m.description })) });
    if (result.modes?.availableModes) list.push({ id: "mode", legacy: "mode", name: "Mode", category: "mode", value: result.modes.currentModeId, options: result.modes.availableModes.map((m) => ({ value: m.id, name: m.name, description: m.description })) });
    return list;
  }

  flat(options) {
    return this.withFull(options.filter((o) => o.type === "select").map((o) => ({
      id: o.id, name: o.name, category: o.category ?? null, value: o.currentValue,
      options: (o.options ?? []).flatMap((v) => v.options ?? [v]).map((v) => ({ value: v.value, name: v.name, description: v.description })),
    })));
  }

  /** A copy nobody wrote in isn't kept: the chat is the conversation it came from again. */
  dropCopy(link) {
    if (!this.copy) return;
    const sessionId = this.sessionId;
    this.sessionId = this.copy;
    this.copy = null;
    if (link && !link.dead && link.canDelete) link.request("session/delete", { sessionId }, 30_000).catch(() => rememberFork(sessionId));
    else rememberFork(sessionId);
  }

  isAuth(e) { return e.code === -32000 || /auth|sign.?in|log.?in|credential/i.test(e.message ?? ""); }

  fail(e) {
    this.state = "failed";
    this.unopened = e.unopened === true;
    this.need = e.need ?? null;
    this.loading = false;
    this.error = e.message ?? String(e);
    this.login = !this.isAuth(e) || !AGENTS[this.agent] ? null : this.machine ? loginThere(AGENTS[this.agent]) : AGENTS[this.agent].login;
    // An agent reads who is signed in when it starts.
    if (this.login) this.link?.retire();
    this.unlink();
    this.touch();
  }

  unlink() { const link = this.link; this.agents.settle("cancelled"); this.link = null; this.permissions = []; link?.release(this.sessionId, this); this.dropCopy(link); link?.leave(this); }

  /** The process ended by itself. A chat at rest comes back in a new one, unless that just happened. */
  lost(link, message) {
    if (link !== this.link) return;
    this.link = null;
    this.dropCopy(null);
    this.agents.settle("cancelled");
    this.permissions = [];
    for (const q of this.queue) q.held = true; // what a crash interrupted isn't followed by the next order
    if (this.state === "closed" || this.state === "failed" || this.state === "starting") return;
    const again = this.state === "ready" && Date.now() - (this.lostAt ?? 0) > 60_000;
    this.lostAt = Date.now();
    this.endTurn("stopped");
    if (again) { if (!this.used) this.sessionId = null; this.start(); return; }
    this.state = "failed";
    this.error = message;
    this.touch();
  }

  /** Another process for this chat (and the next ones); the other chats keep theirs. */
  restart(reason = "stopped") {
    if (this.turnStarted) this.endTurn(reason);
    const link = this.link;
    link?.retire();
    this.unlink();
    // Nobody else is in it: gone before the conversation is read again, so two don't write one history.
    if (link && !link.chats.size) link.stop();
    if (!this.used) this.sessionId = null;
    this.start();
  }

  close() {
    clearTimeout(this.giveUp);
    if (this.turnStarted) this.endTurn("cancelled");
    this.queue = [];
    this.unlink();
    this.state = "closed";
    this.activityFor.stop();
    this.touch();
  }

  save() { this.onSave({ key: this.key, agent: this.agent, cwd: this.cwd, ...(this.machine ? { machine: this.machine } : {}), sessionId: this.used ? this.copy ?? this.sessionId : null, title: this.title, ...(this.mode ? { mode: this.mode } : {}), at: Date.now() }); }

  // ---- the transcript

  update(u) {
    switch (u.sessionUpdate) {
      case "claude_message": return this.activityFor.heard(u.message);
      case "user_message_chunk": return this.loading ? this.stream("user", textOf(u.content), u.messageId) : undefined;
      case "agent_message_chunk": {
        const picture = u.content?.type === "image" ? keep(u.content) : null;
        if (picture) { this.add({ kind: "picture", images: [picture] }); return; }
        return this.stream("assistant", textOf(u.content), u.messageId);
      }
      case "cursor_update": return this.cursor(u);
      case "notice": this.add({ kind: "note", ...(u.severity === "error" ? { tone: "error" } : {}), text: [u.title, u.description].filter(Boolean).join("\n").slice(0, 4000) }); return;
      case "agent_thought_chunk": return this.stream("thought", textOf(u.content), u.messageId);
      case "tool_call": case "tool_call_update": return this.agent === "agy" && this.agents.invoked(u) ? undefined : this.tool(u);
      case "subagent_update": return this.agents.update(u, this.sessionId);
      case "session_message": return this.agents.message(u);
      case "plan": {
        const items = (u.entries ?? []).map((p) => ({ text: p.content, status: p.status }));
        const last = this.entries.findLast((e) => e.kind === "plan" || e.kind === "user");
        if (last?.kind === "plan") { last.items = items; this.touch(last); } else this.add({ kind: "plan", items });
        return;
      }
      case "available_commands_update":
        this.commands = (u.availableCommands ?? []).map((c) => ({ name: c.name, description: (c.description ?? "").slice(0, 200), hint: c.input?.hint ?? null }));
        return this.touchFixed();
      case "current_mode_update": return this.setValue("mode", u.currentModeId);
      case "config_option_update": this.config = this.flat(u.configOptions ?? []); return this.touchFixed();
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
    if (option) { option.value = category === "mode" && this.full ? FULL.value : value; this.touchFixed(); }
  }

  stream(kind, text, messageId = null) {
    if (!text) return;
    // A message handed over in the middle of an answer doesn't cut that answer in two.
    let last = this.entries.at(-1);
    if (last?.steered && messageId != null) { const e = this.entries.findLast((x) => !x.steered); if (e?.messageId === messageId) last = e; }
    if (last?.kind === kind && !last.sealed && (last.messageId ?? null) === messageId) { last.text += text; last.ended = Date.now(); this.touch(last); return this.sized(last, "text", true); }
    if (kind === "user" && this.loading) this.endTurn(null);
    this.add({ kind, text, messageId });
  }

  tool(u) {
    this.activityFor.tool(u);
    let e = this.entries.findLast((x) => x.kind === "tool" && x.call === u.toolCallId);
    if (!e) e = this.add({ kind: "tool", call: u.toolCallId, title: "Tool", tool: "other", status: "pending", output: "", diffs: [], files: [] });
    const before = e.output;
    if (u.title) e.title = String(u.title).replace(/\/(?=[A-Za-z]:[\\/])/g, "").slice(0, 600);
    if (u.kind) e.tool = u.kind;
    if (u.locations) e.files = u.locations.map((l) => ({ path: nativePath(l.path), line: l.line ?? null })).slice(0, 20);
    if (u.rawInput?.command && !e.command) e.command = [].concat(u.rawInput.command).join(" ").slice(0, 4000);
    if (u.content) {
      e.diffs = u.content.filter((c) => c.type === "diff").map((c) => ({ path: nativePath(c.path), ...lineDiff(c.oldText, c.newText) }));
      const images = [], text = u.content.filter((c) => c.type === "content").map(({ content: c }) => {
        const picture = c?.type === "image" ? keep(c) : null;
        if (picture) images.push(picture);
        return picture ? "" : textOf(c);
      }).join("\n").trim();
      if (images.length) e.images = images.slice(0, 8);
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
    if (u.status === "completed" || u.status === "failed") this.steer();
    if (e.output !== before) this.sized(e, "output", e.output.startsWith(before));
  }

  // ---- going back: Claude Code says where a conversation can be cut, which is before a message

  cursor(u) {
    const own = this.entries.find((e) => e.cursor === u.cursorId);
    if (own) { if (!u.capabilities?.rewind) { delete own.cursor; this.touch(own); } return; }
    if (!u.capabilities?.rewind) return;
    // Of a message sent here the agent only knows what came before it: it is the last one.
    const id = u.anchor?.type === "user_message" ? u.anchor.messageId : null;
    const e = this.entries.findLast((x) => x.kind === "user" && !x.steered && (id == null || x.messageId === id));
    if (e && !e.cursor) { e.cursor = u.cursorId; this.touch(e); }
  }

  /** Takes a message and all that followed out of the conversation. Files stay as they are now. */
  async rewind(id) {
    const e = this.entries.find((x) => x.id === id), link = this.link;
    if (!e?.cursor) throw new Error("The chat can't go back to this message");
    if (this.state !== "ready" || !link) throw new Error("Stop the work in progress first");
    this.state = "working"; // what is sent meanwhile waits
    this.touch();
    try {
      await link.request("session/rewind", { sessionId: this.sessionId, cursorId: e.cursor }, 60_000);
      if (this.link !== link) return { text: e.text };
      const gone = this.entries.splice(this.entries.indexOf(e));
      for (const x of gone) if (x.kind === "agent") this.agents.all.delete(x.agent);
      this.cleared = ++this.rev;
    } finally {
      if (this.link === link) { this.state = "ready"; this.touch(); this.next(); }
    }
    return { text: e.text };
  }

  async rename(title) {
    title = String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!title) throw new Error("Give it a name");
    if (!this.link?.canName) throw new Error("This agent's chats can't be renamed");
    await this.link.request("session/set_title", { sessionId: this.sessionId, title }, 30_000);
    this.title = title;
    this.save();
    this.touch();
  }

  /** Deletes a past conversation for good. */
  async forget(sessionId) {
    if (!this.link?.canDelete) throw new Error("This agent's chats can't be deleted here");
    if (sessionId === this.sessionId || sessionId === this.copy) throw new Error("This chat is open");
    await this.link.request("session/delete", { sessionId }, 30_000);
  }

  // ---- permission

  ask(msg) {
    const p = msg.params ?? {}, call = p.toolCall ?? {};
    // An agent of the agent can ask too. Antigravity asks for it in the main session's name, with an
    // id of its own: the command tells whose it is.
    const owned = this.agents.asking(call);
    const by = this.agents.all.get(p.sessionId) ?? owned?.agent, log = by?.log ?? this;
    if (call.toolCallId && !owned) log.tool({ ...call, status: call.status ?? "pending" });
    const e = owned?.entry ?? log.entries.findLast((x) => x.kind === "tool" && x.call === call.toolCallId);
    const yes = this.full && !this.stopping && ["allow_once", "allow_always"].map((k) => (p.options ?? []).find((o) => o.kind === k)).find(Boolean);
    if (yes) return this.link?.write({ id: msg.id, result: { outcome: { outcome: "selected", optionId: yes.optionId } } });
    this.permissions.push({
      id: `p${msg.id}`, rpc: msg.id, by: by?.entry.name ?? null, tool: owned?.entry ?? null, call: call.toolCallId ?? null, title: call.title ?? e?.title ?? "Permission needed",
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
    if (p.form) this.link?.write({ id: p.rpc, result: { action: "cancel" } });
    else this.link?.write({ id: p.rpc, result: { outcome: optionId == null ? { outcome: "cancelled" } : { outcome: "selected", optionId } } });
    this.touch();
  }

  // ---- a question with choices; it waits in the row of the permissions

  question(msg) {
    const p = msg.params ?? {}, form = readForm(p);
    if (!form) return this.link?.write({ id: msg.id, error: { code: -32602, message: "This form can't be shown" } });
    this.permissions.push({
      id: `q${this.nextQuestion = (this.nextQuestion ?? 0) + 1}`, rpc: msg.id, by: this.agents.all.get(p.sessionId)?.entry.name ?? null, tool: null, call: p.toolCallId ?? null,
      title: String(p.message ?? "").slice(0, 4000), detail: form.fields.map((f) => f.text).filter(Boolean).join("\n"), options: [], form,
    });
    this.touch();
  }

  /** What the person chose, or (`skip`) that they'd rather not say; the turn goes on either way. */
  reply(id, given, skip = false) {
    const p = this.permissions.find((x) => x.id === id && x.form);
    if (!p) throw new Error("That question was already answered");
    const result = skip ? { action: "decline" } : { action: "accept", content: fillForm(p.form, given) };
    this.permissions = this.permissions.filter((x) => x !== p);
    this.link?.write({ id: p.rpc, result });
    this.touch();
  }

  /** The agent no longer waits for this answer. */
  withdrawn(rpc) {
    const p = this.permissions.find((x) => x.rpc === rpc);
    if (!p) return;
    this.permissions = this.permissions.filter((x) => x !== p);
    this.link?.write({ id: rpc, error: { code: -32800, message: "Request cancelled" } });
    this.touch();
  }

  // ---- side questions: each in its own fork, so the main turn and its history never notice

  btw(question) {
    question = String(question ?? "").trim();
    if (!question) throw new Error("Type a question");
    if (!this.link || !this.sessionId || !["ready", "working"].includes(this.state)) throw new Error("Still connecting");
    if (!this.link.canFork) throw new Error("This version of the agent doesn't support BTW");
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
    const link = this.link;
    try {
      const params = { cwd: this.cwd, mcpServers: [] };
      // A conversation nobody has written in has nothing to copy.
      const fork = this.used ? await link.request("session/fork", { ...params, sessionId: this.sessionId }, 60_000) : await link.request("session/new", params, 60_000);
      id = fork.sessionId;
      rememberFork(id);
      if (a.gone) return;
      // The copy has the chat's mode, which may let it act without asking.
      const mode = ASKING[this.agent];
      if (mode && fork.modes?.currentModeId !== mode) await link.request("session/set_mode", { sessionId: id, modeId: mode }, 30_000);
      if (a.gone) return;
      a.sessionId = id;
      link.bind(id, a.ear = {
        update: (u) => this.hear(a, u),
        ask: (msg) => {
          const no = (msg.params?.options ?? []).find((o) => o.kind === "reject_once");
          link.write({ id: msg.id, result: { outcome: no ? { outcome: "selected", optionId: no.optionId } : { outcome: "cancelled" } } });
        },
      });
      const r = await link.request("session/prompt", { sessionId: id, prompt: [{ type: "text", text: sideQuestion(a.question) }] }, 300_000);
      if (!a.text.trim()) throw new Error(r.stopReason === "refusal" ? "The answer was refused" : "The answer was empty");
      a.state = "done";
    } catch (e) {
      a.state = "failed";
      a.error = e.message;
    } finally {
      a.took = Date.now() - a.at;
      if (!a.gone) this.touchAside();
      if (id) this.dropFork(link, id);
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

  async dropFork(link, sessionId) {
    link.sessions.delete(sessionId);
    await link.request("session/close", { sessionId }, 15_000).catch(() => {});
    if (link.canDelete) await link.request("session/delete", { sessionId }, 15_000).catch(() => {});
  }

  /** Puts a side question away; one still being answered is stopped. */
  dismiss(id) {
    const a = this.asides.find((x) => x.id === id);
    if (!a) return;
    a.gone = true;
    if (a.state === "working" && a.sessionId) this.link?.write({ method: "session/cancel", params: { sessionId: a.sessionId } });
    this.asides.splice(this.asides.indexOf(a), 1);
    this.touchAside();
  }

  // ---- turns

  attach(a) {
    this.attachments = [...this.attachments.filter((x) => x.uri !== a.uri), a].slice(-8);
    this.touch();
  }

  /** A picture for the next message. */
  attachPicture(p) {
    if (!p) throw new Error("That isn't a picture");
    if (this.link && this.state !== "starting" && !this.link.canImage) throw new Error("This agent takes no pictures");
    this.attach({ ...p, shot: keep({ data: p.image, mimeType: p.mime }) });
  }

  detach(index) { this.attachments.splice(index, 1); this.touch(); }

  // A message sent while the agent works waits in the queue, where it can still be changed. As in the
  // agents' own terminals it goes in after the tool that runs, or else when the turn ends.
  prompt(text, now = false) {
    text = String(text ?? "").trim();
    const attachments = this.attachments;
    if (!text && !attachments.length) throw new Error("Nothing to send");
    this.attachments = [];
    const q = { id: this.nextQueued = (this.nextQueued ?? 0) + 1, text, attachments };
    this.queue.push(q);
    this.touch();
    if (now && this.state === "working") this.sendNow(q.id); else this.next();
  }

  queued(id) {
    const q = this.queue.find((x) => x.id === id);
    if (!q || q.sending) throw new Error("That message has already gone out");
    return q;
  }

  /** Takes a message out again; its attachments go back to the draft. */
  unqueue(id, drop = false) {
    const q = this.queued(id);
    this.queue = this.queue.filter((x) => x !== q);
    if (!drop) this.attachments = [...q.attachments, ...this.attachments].slice(0, 8);
    this.touch();
    return q.text;
  }

  canSteer() { return AGENTS[this.agent]?.steer === true && this.link?.noSteer !== true; }

  /** Not waiting for a tool to end. Antigravity takes nothing during a turn: that one is stopped first. */
  sendNow(id) {
    const q = this.queued(id);
    if (this.state === "working" && this.canSteer() && !q.text.startsWith("/")) return this.steer(q);
    this.queue = [q, ...this.queue.filter((x) => x !== q)];
    const others = this.queue.filter((x) => !x.held);
    if (!this.stopping) this.cancel();
    for (const x of [q, ...others]) x.held = false; // stopped for this message, not by the person
    this.touch();
    this.next();
  }

  /** Hands waiting messages to the turn that runs. One the agent can't take now keeps its place. */
  async steer(only = null) {
    if (this.state !== "working" || !this.canSteer() || this.steering) return;
    this.steering = true;
    try {
      for (;;) {
        // A command is for the agent's program, not for the turn; what came after it waits too.
        const q = only ?? this.queue.find((x) => !x.held), link = this.link;
        if (!q || !this.queue.includes(q) || q.text.startsWith("/") || this.state !== "working" || this.stopping) return;
        q.sending = true;
        this.touch();
        let outcome;
        try {
          outcome = (await link.request("_session/steering", { sessionId: this.sessionId, prompt: this.blocks(q, link), _meta: { steering: { idleBehavior: "promptRequired" } } }, 30_000)).outcome;
        } catch (e) { if (e.code === -32601) link.noSteer = true; }
        q.sending = false;
        if (outcome !== "injected") return;
        this.queue = this.queue.filter((x) => x !== q);
        this.said(q, true);
        if (only) return;
      }
    } finally { this.steering = false; this.touch(); this.next(); }
  }

  said({ text, attachments }, steered = false) { this.add({ kind: "user", ...(steered ? { steered } : {}), text, attachments: attachments.map(shownAttachment) }); }

  blocks({ text, attachments }, link) {
    const blocks = text ? [{ type: "text", text }] : [];
    for (const a of attachments) {
      if (a.image) { if (link.canImage) blocks.push({ type: "image", mimeType: a.mime ?? "image/png", data: a.image }); }
      else if (link.canEmbed) blocks.push({ type: "resource", resource: { uri: a.uri, mimeType: "text/markdown", text: a.text } });
      else blocks.push({ type: "text", text: `<context uri="${a.uri}">\n${a.text}\n</context>` });
    }
    return blocks;
  }

  async next() {
    const at = this.queue.findIndex((q) => !q.held);
    if (this.state !== "ready" || at < 0 || this.queue[at].sending) return;
    const [q] = this.queue.splice(at, 1), { text, attachments } = q, blocks = this.blocks(q, this.link);
    this.decorate?.(blocks); // a bot's first message says who it is
    this.state = "working";
    this.used = true;
    this.turnStarted = Date.now();
    if (!this.title) this.title = (text || attachments[0]?.name || "").split("\n")[0].slice(0, 80);
    this.said(q);
    this.copy = null; // written in: from here it is a conversation of its own
    this.save();
    const link = this.link;
    try {
      this.activityFor.sent(text);
      const result = await link.request("session/prompt", { sessionId: this.sessionId, prompt: blocks });
      if (link !== this.link) return;
      this.endTurn(result.stopReason);
    } catch (e) {
      if (link !== this.link) return; // stopped or restarted: said elsewhere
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
    this.activityFor.ended();
    if (this.turnStarted) this.add({ kind: "end", reason, took: Date.now() - this.turnStarted, sealed: true });
    this.turnStarted = null;
    this.stopping = null;
    clearTimeout(this.giveUp);
  }

  /**
   * Stop means stop, as Tern's stop_turn (app/tern-acpchat/src/app/prompts.rs): open questions are answered
   * "cancelled", the agent is told, and nothing that waits in the queue follows by itself. An agent that
   * doesn't listen, or a second press, gets another process that reads the conversation again.
   */
  cancel() {
    if (this.state === "starting") { this.hold(); return this.fail(new Error("Connecting was stopped")); }
    if (this.state !== "working") return;
    this.hold();
    if (this.stopping) return this.force();
    this.stopping = Date.now();
    for (const p of [...this.permissions]) this.answer(p.id, null);
    this.link?.write({ method: "session/cancel", params: { sessionId: this.sessionId } });
    clearTimeout(this.giveUp);
    this.giveUp = setTimeout(() => { if (this.stopping && this.state === "working") this.force(); }, STOP_WAIT);
    this.touch();
  }

  /** Stops one agent the main one started; the turn goes on. */
  stopAgent(id) {
    if (!this.agents.all.get(id)?.entry.canStop) throw new Error("This agent can't be stopped on its own");
    this.link?.write({ method: "session/cancel", params: { sessionId: id } });
  }

  force() { this.restart("cancelled"); }
  hold() { for (const q of this.queue) q.held = true; this.touch(); }
  /** Sends what a stop held back; `drop` throws it away. */
  release(drop = false) {
    if (drop) this.queue = this.queue.filter((q) => !q.held); else for (const q of this.queue) q.held = false;
    this.touch();
    this.next();
  }

  async configure(id, value) {
    await this.setOption(id, value);
    if (this.config.find((o) => o.id === id)?.category === "mode") { this.mode = value; this.save(); }
  }

  async setOption(id, value) {
    if (!this.link) throw new Error("The agent isn't running");
    const option = this.config.find((o) => o.id === id);
    if (!option?.options.some((o) => o.value === value)) throw new Error("Unknown setting");
    const full = this.agent === "agy" && option.category === "mode" ? value === FULL.value : null;
    if (full) value = option.options.find((o) => o.value === "auto")?.value ?? "default";
    else if (full === false) this.full = false; // it asks again from here on, whatever the agent answers
    if (option.legacy) {
      await this.link.request(option.legacy === "model" ? "session/set_model" : "session/set_mode", { sessionId: this.sessionId, [option.legacy === "model" ? "modelId" : "modeId"]: value }, 60_000);
      option.value = value;
    } else {
      const result = await this.link.request("session/set_config_option", { sessionId: this.sessionId, configId: id, value }, 60_000);
      if (result.configOptions) this.config = this.flat(result.configOptions); else option.value = value;
    }
    if (full) { this.full = true; const o = this.config.find((x) => x.id === id); if (o) o.value = FULL.value; for (const q of [...this.permissions]) { const y = q.options.find((x) => x.kind === "allow_once"); if (y) this.answer(q.id, y.id); } }
    this.touchFixed();
  }

  /** Past conversations of this folder, or (`all`) of every folder. */
  async sessions(cursor, all = false) {
    if (!this.link?.canList) return { sessions: [], next: null };
    const hidden = new Set([...forks(), ...(this.copy ? [this.sessionId] : [])]), found = [], folder = all ? {} : { cwd: this.machine ? this.cwd : resolve(this.cwd) };
    // Programs that ask `claude -p /usage` now and then leave a conversation each time, hundreds in all:
    // one that is only such a command has nothing to read, and would bury those from the terminal.
    for (let page = 0; page < 20; page++) {
      const r = await this.link.request("session/list", { ...folder, ...(cursor ? { cursor } : {}) }, 60_000);
      found.push(...(r.sessions ?? []).filter((s) => !hidden.has(s.sessionId) && !/^\s*\/[\w:-]+\s*$/.test(s.title ?? "")));
      cursor = r.nextCursor ?? null;
      if (!cursor || found.length >= 30) break;
    }
    return { sessions: found.map((s) => ({ id: s.sessionId, title: s.title || "Untitled", at: s.updatedAt ?? null, cwd: s.cwd ?? null })), next: cursor };
  }

  clear() { for (const a of [...this.asides]) this.dismiss(a.id); this.agents.reset(); this.activityFor.reset(); this.entries = []; this.usage = null; this.rev++; this.cleared = this.rev; }

  /** Another conversation in this chat: a past one, or (null) a new one. */
  async switchTo(sessionId, { cwd = null, title = null } = {}) {
    if (this.state === "starting") throw new Error("Still connecting");
    if (this.state === "working") throw new Error("Stop the work in progress first");
    this.queue = [];
    if (cwd) this.cwd = cwd;
    this.title = title;
    if (!this.link) { this.sessionId = sessionId; this.clear(); return this.start(); }
    this.state = "starting";
    this.clear();
    this.link.release(this.sessionId, this);
    this.dropCopy(this.link);
    this.sessionId = null;
    this.touch();
    const link = this.link;
    try { await this.session(sessionId); } catch (e) { if (this.link === link || this.state === "starting") this.fail(e); }
  }
}
