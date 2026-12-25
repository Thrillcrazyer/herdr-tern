// What an agent keeps going beside the conversation, read-only: Antigravity's swarm board, schedules,
// the goal, and what Claude's mods say. A panel shows it as one row of chips (activity.js).
//   swarm      the plugin's own files, brain/<conversation>/.system_generated/swarm (its README's contract)
//   schedules  Claude: the Cron and ScheduleWakeup tools' answers; Antigravity: its transcript
//   goal       Codex: its goals database; Claude and Antigravity: the /goal that was sent, and
//              `active_goal` from a Claude Code that says it
//   mods       Claude Code's ui_status, ui_toast and ui_panes. A pane's content never leaves Claude Code.
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BRAIN = process.env.HERDR_TERN_BRAIN || join(homedir(), ".gemini", "antigravity-cli", "brain");
const CODEX = process.env.CODEX_HOME || join(homedir(), ".codex");
const EVERY = 1500, POSTS = 80, TAIL = 96 * 1024, MAX_FILE = 4 * 1024 * 1024;
const isId = (s) => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const str = (v, max = 300) => (typeof v === "string" ? v.slice(0, max) : v == null ? "" : String(v).slice(0, max));
const list = (v) => (Array.isArray(v) ? v : []);
const parse = (s) => { try { return JSON.parse(s); } catch { return null; } };
const stamp = (path) => { try { const s = statSync(path); return `${s.mtimeMs}:${s.size}`; } catch { return ""; } };

/** The end of a file, as whole lines. A line still being written is left for the next look. */
function tail(path, max) {
  let fd;
  try {
    fd = openSync(path, "r");
    const size = statSync(path).size, from = Math.max(0, size - max), buf = Buffer.alloc(size - from);
    const text = buf.subarray(0, readSync(fd, buf, 0, buf.length, from)).toString("utf8");
    const lines = text.slice(0, text.lastIndexOf("\n") + 1).split("\n").filter(Boolean);
    return { lines: from ? lines.slice(1) : lines, whole: !from };
  } catch { return { lines: [], whole: true }; } finally { if (fd != null) closeSync(fd); }
}

// ---- cron, in local time

function cronField(field, min, max) {
  const out = new Set();
  for (const part of String(field).split(",")) {
    const m = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const step = Number(m[3] ?? 1), from = m[1] === "*" ? min : Number(m[1]), to = m[1] === "*" ? max : Number(m[2] ?? (m[3] ? max : m[1]));
    if (!step) return null;
    for (let n = from; n <= to; n += step) out.add(n);
  }
  return out;
}

/** When a five-field cron next fires after `from`, or null (one it can't read, or nothing in a year). */
export function cronNext(cron, from = Date.now()) {
  const f = String(cron ?? "").trim().split(/\s+/);
  if (f.length !== 5) return null;
  const [min, hour, dom, mon, dow] = [cronField(f[0], 0, 59), cronField(f[1], 0, 23), cronField(f[2], 1, 31), cronField(f[3], 1, 12), cronField(f[4], 0, 7)];
  if (![min, hour, dom, mon, dow].every(Boolean)) return null;
  if (dow.has(7)) dow.add(0);
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  for (let i = 0; i < 367; i++, day.setDate(day.getDate() + 1)) {
    if (!mon.has(day.getMonth() + 1)) continue;
    const d = dom.has(day.getDate()), w = dow.has(day.getDay());
    // Cron's own rule: with both days given, either will do.
    if (!(f[2] !== "*" && f[4] !== "*" ? d || w : d && w)) continue;
    for (const h of [...hour].sort((a, b) => a - b)) for (const m of [...min].sort((a, b) => a - b)) {
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
      if (at > from) return at;
    }
  }
  return null;
}

/** `Dec 26 3:47am`, which has no year: the nearest one. */
export function wordsTime(text, now = Date.now()) {
  const m = /^(\w{3}) (\d+),? (\d+)(?::(\d+))?(am|pm)$/i.exec(String(text ?? "").trim());
  const month = m ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].toLowerCase()) : -1;
  if (month < 0) return null;
  const year = new Date(now).getFullYear(), at = (y) => new Date(y, month, Number(m[2]), (Number(m[3]) % 12) + (/pm/i.test(m[5]) ? 12 : 0), Number(m[4] ?? 0)).getTime();
  return [at(year - 1), at(year), at(year + 1)].sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

/** `Daily 03:17`, `Every 5 min`, `Weekdays 09:00`; the expression itself when it says more than that. */
export function cronText(cron) {
  const f = String(cron ?? "").trim().split(/\s+/);
  if (f.length !== 5) return String(cron ?? "");
  const [min, hour, dom, mon, dow] = f, two = (n) => String(n).padStart(2, "0"), days = dom === "*" && mon === "*";
  const every = /^\*\/(\d+)$/;
  if (days && dow === "*") {
    if (min === "*" && hour === "*") return "Every minute";
    if (every.test(min) && hour === "*") return `Every ${every.exec(min)[1]} min`;
    if (/^\d+$/.test(min) && hour === "*") return `Hourly at :${two(min)}`;
    if (/^\d+$/.test(min) && every.test(hour)) return `Every ${every.exec(hour)[1]} h`;
  }
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return cron;
  const time = `${two(hour)}:${two(min)}`;
  if (days && dow === "*") return `Daily ${time}`;
  if (days && dow === "1-5") return `Weekdays ${time}`;
  if (days && /^\d(,\d)*$/.test(dow)) return `${dow.split(",").map((n) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][n]).join(", ")} ${time}`;
  if (/^\d+$/.test(dom) && mon === "*" && dow === "*") return `Monthly on day ${dom}, ${time}`;
  if (/^\d+$/.test(dom) && /^\d+$/.test(mon) && dow === "*") return `${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[mon - 1]} ${dom}, ${time}`;
  return cron;
}

// ---- Antigravity's transcript: string arguments come JSON-quoted

const unquote = (v) => { if (typeof v !== "string") return v == null ? "" : String(v); const p = /^\s*"[\s\S]*"\s*$/.test(v) ? parse(v) : null; return typeof p === "string" ? p : v; };
const oneLine = (s, max = 110) => { const t = String(s ?? "").replace(/[`*]/g, "").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const BOARD_TOOL = { swarm_wait: "Waiting for new posts", read_board: "Reading the board", post_message: "Writing to the board" };
const FILE_TOOL = { read_file: "Reading", write_file: "Writing", edit_file: "Editing" };

function toolText(call) {
  if (BOARD_TOOL[call?.name]) return BOARD_TOOL[call.name];
  const a = call?.args && typeof call.args === "object" ? call.args : {};
  const said = unquote(a.toolSummary) || unquote(a.toolAction);
  if (said) return oneLine(said);
  const path = unquote(a.Path || a.AbsolutePath || a.TargetFile);
  return path && FILE_TOOL[call.name] ? `${FILE_TOOL[call.name]} ${path.split(/[\\/]/).pop()}` : call?.name ?? "";
}

/** Whether a member is parked and what it last did, from its transcript (the board's `turnEnded`). */
function memberNow(lines) {
  const steps = lines.map(parse).filter((s) => s && typeof s === "object" && !(s.type === "SYSTEM_MESSAGE" && s.source === "SYSTEM_SDK" && s.status === "DONE" && !s.error && !s.content));
  const last = steps.at(-1);
  if (!last) return { idle: null, activity: "", steps: 0, failed: false };
  const at = steps.findLastIndex((s) => s.type === "PLANNER_RESPONSE"), plan = steps[at], after = steps.slice(at + 1);
  const calls = list(plan?.tool_calls), wait = calls.findIndex((c) => c?.name === "swarm_wait");
  const ended = Boolean(plan) && after.every((s) => s.type === "GENERIC") && (calls.length ? wait >= 0 && after.length >= calls.length && after[wait].status === "DONE" : !after.length);
  const fresh = plan && !after.some((s) => s.type === "USER_INPUT");
  return {
    idle: ended, steps: Number.isFinite(last.step_index) ? last.step_index + 1 : steps.length,
    activity: ended || !fresh ? "" : calls.length ? toolText(calls.at(-1)) : "",
    failed: last.type === "ERROR_MESSAGE" || last.status === "ERROR",
  };
}

function readView(path) {
  try { if (statSync(path).size > 64 * 1024) return null; } catch { return null; }
  const v = parse(readFileSync(path, "utf8"));
  if (!v || typeof v !== "object") return null;
  const of = (x, allowed, other) => (allowed.includes(x) ? x : other);
  const phase = v.phase && typeof v.phase === "object" ? { label: str(v.phase.label, 80), index: Number(v.phase.index) || 0, total: Number(v.phase.total) || 0 } : null;
  return {
    headline: str(v.headline, 400), phase,
    attention: list(v.attention).slice(0, 6).map((a) => ({ kind: of(a?.kind, ["decision", "failure", "review", "stuck", "quota", "error"], "fyi"), title: str(a?.title, 200), why: str(a?.why, 400) })).filter((a) => a.title),
    streams: list(v.workstreams).slice(0, 12).map((w) => ({ title: str(w?.title, 160), owners: list(w?.owners).slice(0, 6).map((o) => str(o, 40)), note: str(w?.note, 240), state: of(w?.state, ["active", "blocked", "review", "done", "failed"], "queued") })).filter((w) => w.title),
  };
}

const TASKS_STOPPED = /\[Notice\] All your (?:subagents and )?background tasks have been stopped/;

/** The timers a conversation has set and that haven't ended. A task's id is its result's step. */
export function agySchedules(lines, since, now = Date.now()) {
  const live = new Map();
  let calls = [];
  for (const s of lines.map(parse)) {
    if (!s || typeof s !== "object") continue;
    if (s.type === "PLANNER_RESPONSE") { calls = list(s.tool_calls).slice(); continue; }
    if (s.type !== "GENERIC") { if (typeof s.content === "string" && TASKS_STOPPED.test(s.content)) live.clear(); continue; }
    const call = calls.shift(), a = call?.args ?? {}, at = Date.parse(s.created_at) || now;
    if (call?.name === "manage_task" && /kill/i.test(unquote(a.Action))) live.delete(unquote(a.TaskId).split("/").pop());
    if (call?.name !== "schedule" || s.status === "ERROR" || at < since) continue;
    const cron = unquote(a.CronExpression), seconds = Number(unquote(a.DurationSeconds)) || 0;
    if (cron || seconds) live.set(`task-${s.step_index}`, { id: `task-${s.step_index}`, prompt: str(unquote(a.Prompt), 600), cron: cron || null, next: cron ? null : at + seconds * 1000, once: !cron });
  }
  return [...live.values()].filter((s) => !s.once || s.next > now);
}

export class Activity {
  constructor(chat) {
    this.chat = chat;
    this.rev = 0;
    this.reset();
  }

  reset() {
    this.swarm = null;
    this.schedules = new Map();
    this.goal = null;
    this.status = new Map();
    this.toasts = [];
    this.panes = [];
    this.mods = [];
    this.keys = {};
    this.posts = [];
    this.touch();
  }

  touch() { this.chat.touch(); this.rev = this.chat.rev; }

  /** Whether ending the agent now would lose a schedule still to come. */
  keeps() { return this.snapshot().schedules.some((s) => !s.next || s.next > Date.now()); }

  /** What Claude's adapter is asked to pass on. */
  meta() {
    if (this.chat.agent !== "claude") return {};
    const system = (subtype) => ({ type: "system", subtype });
    return { _meta: { claudeCode: { emitRawSDKMessages: [system("ui_status"), system("ui_toast"), system("ui_panes"), system("init"), { type: "active_goal" }] } } };
  }

  snapshot() {
    const now = Date.now();
    const schedules = [...this.schedules.values()].map((s) => ({ ...s, when: s.cron ? (s.once ? null : cronText(s.cron)) : s.when ?? null, next: s.next > now ? s.next : s.cron && !s.once ? cronNext(s.cron, now) : s.next ?? null }))
      .filter((s) => !s.once || !s.next || s.next > now - 60_000).sort((a, b) => (a.next ?? Infinity) - (b.next ?? Infinity));
    return {
      swarm: this.swarm, schedules, goal: this.goal,
      mods: { list: this.mods, status: [...this.status].map(([plugin, text]) => ({ plugin, text })), panes: this.panes, toasts: this.toasts },
    };
  }

  // ---- from Claude

  /** A raw message of Claude Code's. */
  heard(m) {
    if (!m || typeof m !== "object") return;
    if (m.type === "active_goal") {
      const g = m.value;
      this.goal = g ? { objective: str(g.condition, 2000).trim(), status: "active", rounds: Number(g.iterations) || 0, reason: str(g.last_reason, 600) || null, at: Number(g.set_at) || null }
        : this.goal ? { ...this.goal, status: "complete" } : null;
      return this.touch();
    }
    const plugin = str(m.plugin, 80);
    if (m.subtype === "ui_status") { if (m.text) this.status.set(plugin, str(m.text)); else this.status.delete(plugin); }
    else if (m.subtype === "ui_toast") { if (!m.text) return; this.toasts = [...this.toasts, { plugin, text: str(m.text, 600), at: Date.now(), ms: Math.min(60_000, Number(m.timeout_ms) || 4000) }].slice(-8); }
    else if (m.subtype === "ui_panes") this.panes = list(m.panes).slice(0, 20).map((p) => ({ title: str(p?.title, 120), plugin: str(p?.plugin, 80) }));
    else if (m.subtype === "init") { const mods = this.modsOf(m.plugins), was = JSON.stringify(this.mods); this.mods = mods; if (was === JSON.stringify(mods)) return; }
    else return;
    this.touch();
  }

  // A mod is a plugin with a hooks module.
  modsOf(plugins) {
    const out = [];
    for (const p of list(plugins)) {
      if (typeof p?.path !== "string" || p.path === "builtin") continue;
      let hooks = null, about = null;
      try { hooks = parse(readFileSync(join(p.path, "hooks", "hooks.json"), "utf8")); about = parse(readFileSync(join(p.path, ".claude-plugin", "plugin.json"), "utf8")); } catch {}
      if (list(hooks?.modules).length) out.push({ name: str(p.name, 80), about: str(about?.description, 240) });
    }
    return out.slice(0, 40);
  }

  /** A tool call's update, whoever sent it. */
  tool(u) {
    const name = u._meta?.claudeCode?.toolName, r = u._meta?.claudeCode?.toolResponse;
    if (this.chat.agent !== "claude" || !/^(Cron(Create|Delete|List)|ScheduleWakeup)$/.test(name ?? "")) return;
    const inputs = this.keys.inputs ??= new Map();
    if (u.rawInput) inputs.set(u.toolCallId, u.rawInput);
    if (!r || typeof r !== "object") { if (u.status === "completed") this.replayed(name, inputs.get(u.toolCallId) ?? {}, u.rawOutput); return; }
    const input = inputs.get(u.toolCallId) ?? {};
    const job = (j) => ({ id: str(j.id, 80), prompt: str(j.prompt, 600), cron: j.cron ?? null, next: j.nextFireAt ?? null, once: j.recurring !== true });
    if (name === "CronCreate" && r.id) this.schedules.set(r.id, job({ ...input, ...r }));
    else if (name === "CronDelete") this.schedules.delete(r.id);
    else if (name === "CronList" && Array.isArray(r.jobs)) {
      const wake = this.schedules.get("wakeup");
      this.schedules = new Map(r.jobs.map((j) => [j.id, job(j)]));
      if (wake) this.schedules.set("wakeup", wake);
    } else if (name === "ScheduleWakeup") {
      if (r.stopped || !r.scheduledFor) this.schedules.delete("wakeup");
      else this.schedules.set("wakeup", { id: "wakeup", prompt: str(input.reason || input.prompt, 600), cron: null, when: "Next turn of the loop", next: r.scheduledFor, once: true });
    }
    this.touch();
  }

  // A conversation read again has only the answers' words. Claude Code itself takes its schedules up again.
  replayed(name, input, text) {
    if (typeof text !== "string") return;
    if (name === "CronDelete") { if (!this.schedules.delete(input.id)) return; }
    else if (name === "CronList") { const n = this.schedules.size; for (const id of [...this.schedules.keys()]) if (id !== "wakeup" && !text.includes(id)) this.schedules.delete(id); if (n === this.schedules.size) return; }
    else {
      const id = /\b(?:job|task) (\w+) \(/.exec(text)?.[1], next = wordsTime(/Next run: ([^.]+)\./.exec(text)?.[1]), days = Number(/Auto-expires after (\d+) days/.exec(text)?.[1]) || 0;
      if (name !== "CronCreate" || !id || !input.cron || this.schedules.has(id)) return;
      const once = input.recurring === false;
      if (once ? !next || next < Date.now() : next && days && next + days * 864e5 < Date.now()) return;
      this.schedules.set(id, { id, prompt: str(input.prompt, 600), cron: input.cron, next, once });
    }
    this.touch();
  }

  /** What the person sent. Neither Claude Code (2.1) nor Antigravity reports a goal here, so the
   *  command itself is it: each works on it until its turn ends, and doesn't say here if it was met. */
  sent(text) {
    if (this.chat.agent === "codex") return;
    const m = /^\/goal\s+([\s\S]+)$/.exec(text), was = this.goal;
    if (m) this.goal = /^(clear|stop|cancel)$/i.test(m[1].trim()) ? null : { objective: m[1].trim().slice(0, 2000), status: "active", at: Date.now() };
    else if (this.goal && this.goal.status !== "active") this.goal = null; // over, and the talk goes on
    if (this.goal !== was) this.touch();
  }

  ended() {
    if (this.chat.agent === "codex" || this.goal?.status !== "active") return;
    this.goal = { ...this.goal, status: "ended", seconds: this.goal.at ? Math.round((Date.now() - this.goal.at) / 1000) : null };
    this.touch();
  }

  /** Ends the goal without a turn, where the adapter can. */
  async clearGoal() {
    if (this.goal?.status === "active" && this.chat.agent !== "agy") await this.chat.link.request("_session/goal", { sessionId: this.chat.sessionId, action: "clear" }, 30_000);
    this.goal = null;
    this.keys.cleared = this.keys.goal;
    this.touch();
  }

  // ---- what only files say, looked at while a panel shows the chat

  watch() { this.timer ??= setInterval(() => { if (this.chat.waiters.size) this.look().catch((e) => console.error("activity", e.message)); }, EVERY).unref(); }
  stop() { clearInterval(this.timer); this.timer = null; }

  async look() {
    const id = this.chat.sessionId;
    if (!isId(id) || this.looking) return;
    this.looking = true;
    try {
      if (this.chat.agent === "codex") await this.codexGoal(id);
      if (this.chat.agent === "agy") { this.agyTimers(id); this.agySwarm(id); }
    } finally { this.looking = false; }
  }

  // Its adapter tells goals to one client only; the database is there for all, and only read.
  async codexGoal(id) {
    const file = readdirSync(CODEX).filter((f) => /^goals_\d+\.sqlite$/.test(f)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0];
    if (!file) return;
    const path = join(CODEX, file), key = `${id}|${stamp(path)}|${stamp(`${path}-wal`)}`;
    if (this.keys.db === key) return;
    this.sqlite ??= await import("node:sqlite").catch(() => null);
    if (!this.sqlite) return;
    const db = new this.sqlite.DatabaseSync(path, { readOnly: true });
    let row;
    try { row = db.prepare("SELECT goal_id, objective, status, token_budget, tokens_used, time_used_seconds, created_at_ms FROM thread_goals WHERE thread_id = ?").get(id); } finally { db.close(); }
    this.keys.db = key;
    const now = row ? JSON.stringify(row) : "";
    if (this.keys.goal === now) return;
    this.keys.goal = now;
    if (now && now === this.keys.cleared) return;
    this.goal = row ? { objective: str(row.objective, 2000), status: row.status, tokens: row.tokens_used, budget: row.token_budget, seconds: row.time_used_seconds, at: row.created_at_ms } : null;
    this.touch();
  }

  agyTimers(id) {
    const path = join(BRAIN, id, ".system_generated", "logs", "transcript.jsonl"), key = stamp(path);
    if (!key || this.keys.timers === key) return;
    this.keys.timers = key;
    // Timers live in the agent's process: the ones an earlier one set are gone.
    const next = new Map(agySchedules(tail(path, MAX_FILE).lines, this.chat.startedAt ?? 0).map((s) => [s.id, s]));
    if (JSON.stringify([...next]) === JSON.stringify([...this.schedules])) return;
    this.schedules = next;
    this.touch();
  }

  agySwarm(id) {
    const dir = join(BRAIN, id, ".system_generated", "swarm"), roster = join(dir, "members.json"), board = join(dir, "board.jsonl"), view = join(dir, "view.json");
    if (!existsSync(roster)) { if (this.swarm) { this.swarm = null; this.touch(); } return; }
    const r = parse(readFileSync(roster, "utf8"));
    if (!r?.members || typeof r.members !== "object") return; // half written: next time
    const names = Object.keys(r.members).slice(0, 64);
    const log = (m) => (isId(m?.conversation_id) ? join(BRAIN, m.conversation_id, ".system_generated", "logs", "transcript.jsonl") : null);
    const key = [stamp(roster), stamp(board), stamp(view), ...names.map((n) => { const p = log(r.members[n]); return p ? stamp(p) : ""; })].join("|");
    if (this.keys.swarm === key) return;
    this.keys.swarm = key;
    if (this.keys.board !== stamp(board)) {
      this.keys.board = stamp(board);
      const { lines } = tail(board, MAX_FILE);
      this.posts = lines.map(parse).filter((p) => p && Number.isFinite(p.seq)).map((p) => ({ seq: p.seq, agent: str(p.agent, 60), text: str(p.text, 6000), at: Date.parse(str(p.time).replace(" ", "T")) || null }));
    }
    const head = this.posts.at(-1)?.seq ?? 0, role = (n, m) => str(m.role, 40) || (/^(narrator|monitor)(-\d+)?$/.test(n) ? n.replace(/-\d+$/, "") : "worker");
    const members = names.map((name) => {
      const m = r.members[name] ?? {}, path = log(m), now = path ? memberNow(tail(path, TAIL).lines) : { idle: null, activity: "", steps: 0, failed: false };
      const state = m.killed ? "killed" : now.failed ? "failed" : now.idle ?? /^(mentions|anything)$/.test(m.wake_mode ?? "") ? "waiting" : "working";
      return { name, role: role(name, m), model: str(m.model, 60), state, activity: state === "working" ? now.activity : "", steps: now.steps, unread: Math.max(0, head - (Number(m.last_read_seq) || 0)), posts: this.posts.filter((p) => p.agent === name).length };
    });
    const order = { working: 0, failed: 0, waiting: 1, killed: 2 };
    members.sort((a, b) => (b.role === "coordinator") - (a.role === "coordinator") || order[a.state] - order[b.state] || a.name.localeCompare(b.name));
    this.swarm = { title: str(r.title, 200), members, posts: this.posts.slice(-POSTS), total: this.posts.length, view: readView(view) };
    this.touch();
  }
}
