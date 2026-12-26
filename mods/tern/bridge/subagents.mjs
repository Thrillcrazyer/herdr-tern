// The agents an agent starts. Claude Code and Codex send each one's own session beside the main one
// (`subagent_update`, once the client says it can read them); Antigravity only says that it started
// one, and the rest is read from the records it keeps in ~/.gemini/antigravity-cli/brain.
// Each has an entry in the main transcript with where it stands; its own transcript is asked for apart.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BRAIN = process.env.HERDR_TERN_AGY_BRAIN || join(homedir(), ".gemini", "antigravity-cli", "brain");
const UUID = /^[0-9a-f-]{36}$/i;
const LOST = 10 * 60_000; // an Antigravity agent whose record hasn't grown for this long isn't followed further
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const cut = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
const textIn = (content) => [].concat(content ?? []).map((c) => (c?.type === "text" ? c.text : "")).filter(Boolean).join("\n");

export class Subagents {
  /** `chat` holds the entries; `blank` makes an empty transcript that follows ACP updates. */
  constructor(chat, blank) { this.chat = chat; this.blank = blank; this.all = new Map(); this.foreign = new Set(); }

  has(id) { return this.all.has(id); }
  get running() { return [...this.all.values()].filter((a) => a.entry.state === "running").length; }

  reset() {
    clearTimeout(this.timer);
    this.timer = null;
    for (const [id, a] of this.all) a.link?.sessions.delete(id);
    this.all.clear();
    this.foreign.clear();
  }

  begin(id, { name, type = null, task = "", parent = null }) {
    let a = this.all.get(id);
    if (a) return a;
    const live = !this.chat.loading;
    const entry = this.chat.add({ kind: "agent", agent: id, name: oneLine(name) || "Agent", type, parent, state: "running", tools: 0, last: cut(oneLine(task), 200), canStop: false, started: live ? Date.now() : null, took: null, version: 1 });
    const log = this.blank();
    a = { id, entry, log, task, result: "" };
    log.touch = (e) => { if (e) e.rev = ++log.rev; this.changed(a); };
    this.all.set(id, a);
    return a;
  }

  changed(a) {
    const e = a.entry, work = a.log.entries;
    e.version++;
    e.tools = work.filter((x) => x.kind === "tool").length;
    const now = work.findLast((x) => x.kind === "tool" || x.kind === "assistant");
    if (now) e.last = cut(oneLine(now.kind === "tool" ? now.title : now.text.slice(-400)), 200);
    this.chat.touch(e);
  }

  state(a, state) {
    const e = a.entry;
    if (e.state === state) return;
    e.state = state;
    if (state === "running") { e.took = null; if (!this.chat.loading) e.started = Date.now(); }
    else {
      if (e.started) e.took = Date.now() - e.started;
      e.canStop = false;
      a.log.endTurn(state === "done" ? null : state);
    }
    this.changed(a);
  }

  /** `subagent_update`, told by the session that started it (which can be an agent itself). */
  update(u, teller) {
    const by = this.all.get(teller);
    const a = this.begin(u.sessionId, { name: u.title, type: u.description, parent: by?.entry.name ?? null });
    if (!a.link && this.chat.link) (a.link = this.chat.link).bind(u.sessionId, { update: (x) => this.hear(u.sessionId, x), ask: (msg) => this.chat.ask(msg), question: (msg) => this.chat.question(msg) });
    if (u.title) a.entry.name = oneLine(u.title);
    if (u.description) a.entry.type = oneLine(u.description);
    if (u.capabilities) a.entry.canStop = u.capabilities.cancel != null && a.entry.state === "running";
    const s = u.state;
    if (s?.state === "running" || s?.state === "requires_action") this.state(a, "running");
    else if (s?.state === "idle") this.state(a, s.stopReason === "cancelled" ? "cancelled" : !s.stopReason || s.stopReason === "end_turn" ? "done" : "failed");
    else this.changed(a);
  }

  /** A message between two sessions: the task on the way in, the answer on the way back. */
  message(u) {
    const text = textIn(u.content);
    if (!text) return;
    const to = this.all.get(u.recipientSessionId), from = this.all.get(u.senderSessionId);
    if (to && !to.task) { to.task = text; if (!to.log.entries.length) to.entry.last = cut(oneLine(text), 200); this.changed(to); }
    if (from) { from.result = text; this.changed(from); }
  }

  /** What an agent's own session says. */
  hear(id, u) {
    const a = this.all.get(id);
    if (u.sessionUpdate === "subagent_update") return this.update(u, id);
    if (u.sessionUpdate === "session_message") return this.message(u);
    if (["agent_message_chunk", "agent_thought_chunk", "tool_call", "tool_call_update", "plan"].includes(u.sessionUpdate)) a.log.update(u);
  }

  /** The whole of one agent, for the panel that opened it. */
  detail(id) {
    const a = this.all.get(id);
    if (!a) throw new Error("No such agent");
    const own = a.log.entries, said = own.findLast((e) => e.kind === "assistant")?.text ?? "";
    const result = a.entry.state === "running" ? "" : a.result || said;
    return { version: a.entry.version, task: cut(a.task, 6000), result: cut(result, 12_000), total: own.length,
      entries: own.filter((e) => e.kind !== "end").slice(-60).map((e) => (e.output ? { ...e, output: cut(e.output, 4000) } : e)) };
  }

  /** Nothing runs any more: the process is gone, or a conversation was read back. */
  settle(state) {
    if (state !== "done") clearTimeout(this.timer);
    for (const a of this.all.values()) if (a.entry.state === "running" && !(state === "done" && a.agy)) this.state(a, state);
  }

  // ---- Antigravity

  /** `invoke_subagent` ends as soon as the agent is started. True when `u` was one, and is taken. */
  invoked(u) {
    if (this.foreign.has(u.toolCallId)) return true;
    if (u.name !== "invoke_subagent" && !this.all.get(u.toolCallId)?.agy) return false;
    const args = u.rawInput ?? u.args ?? {};
    if (!this.all.has(u.toolCallId) && !args.Prompt) return false;
    const a = this.begin(u.toolCallId, { name: args.Role, type: args.TypeName, task: String(args.Prompt ?? "") });
    a.agy = true;
    a.at ??= Date.now();
    a.read ??= 0;
    if (u.status === "failed") this.state(a, "failed");
    else this.follow();
    return true;
  }

  /** The Antigravity agent, and its tool, that a permission request of the main session is about. */
  asking(call) {
    if (this.chat.agent !== "agy" || !this.running) return null;
    const said = oneLine(call.rawInput?.CommandLine ?? call.rawInput?.command ?? call.title).replace(/^`|`$/g, "");
    if (!said) return null;
    try { this.look(); } catch (e) { console.error("agy agents", e.message); }
    const asked = new Set(this.chat.permissions.map((p) => p.tool));
    for (const agent of this.all.values()) {
      if (!agent.agy || agent.entry.state !== "running") continue;
      const entry = agent.log.entries.find((x) => x.kind === "tool" && x.status === "in_progress" && !asked.has(x) && oneLine(x.command ?? x.title) === said);
      if (!entry) continue;
      // It may stand in the main transcript already, as if the main agent ran it.
      const at = call.toolCallId ? this.chat.entries.findLastIndex((x) => x.kind === "tool" && x.call === call.toolCallId) : -1;
      if (at >= 0) { this.chat.entries.splice(at, 1); this.chat.touch(); this.chat.cleared = this.chat.rev; }
      if (call.toolCallId) this.foreign.add(call.toolCallId);
      return { agent, entry };
    }
    return null;
  }

  follow() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try { this.look(); } catch (e) { console.error("agy agents", e.message); }
      if ([...this.all.values()].some((a) => a.agy && a.entry.state === "running")) this.follow();
    }, 700);
  }

  look() {
    const session = this.chat.sessionId;
    if (!UUID.test(session ?? "")) return;
    const waiting = [...this.all.values()].filter((a) => a.agy && a.entry.state === "running");
    const taken = new Set([...this.all.values()].map((a) => a.child).filter(Boolean));
    let kids = [];
    if (waiting.some((a) => !a.child)) try { kids = readdirSync(join(BRAIN, session, ".system_generated", "subagents")).map((f) => f.replace(/\.json$/, "")).filter((k) => UUID.test(k)); } catch {}
    for (const a of waiting) {
      // Several can have the same role: the first message each was given tells them apart.
      a.child ??= kids.find((k) => {
        if (taken.has(k)) return false;
        let first;
        try { first = JSON.parse(readFileSync(record(k), "utf8").split("\n")[0]); } catch { return false; }
        return String(first.content ?? "").includes(a.task.trim()) && taken.add(k);
      });
      if (a.child) this.tail(a);
      if (a.entry.state !== "running") continue;
      // Read back from the history and not finished: it was cut off, or its record is gone.
      if (!a.entry.started) this.state(a, a.child ? "cancelled" : "done");
      else if (Date.now() - a.at > LOST) this.state(a, "done");
    }
  }

  // The record is JSON lines that only grow; a line still being written has no line break yet.
  tail(a) {
    let whole;
    try { if (statSync(record(a.child)).size === a.size) return; whole = readFileSync(record(a.child)); } catch { return; }
    a.size = whole.length;
    const end = whole.lastIndexOf(10) + 1;
    const lines = whole.subarray(a.read, end).toString("utf8").split("\n").filter(Boolean);
    a.read = end;
    a.at = Date.now();
    let over = null;
    for (const line of lines) {
      let j;
      try { j = JSON.parse(line); } catch { continue; }
      if (j.type === "PLANNER_RESPONSE") {
        if (j.content) a.log.update({ sessionUpdate: "agent_message_chunk", messageId: `s${j.step_index}`, content: { type: "text", text: j.content } });
        (j.tool_calls ?? []).forEach((c, i) => {
          if (c.name === "send_message") { a.result = String(c.args?.Message ?? ""); a.open = [...(a.open ?? []), null]; return; }
          const id = `s${j.step_index}-${i}`, args = c.args ?? {};
          a.open = [...(a.open ?? []), id];
          a.log.update({ sessionUpdate: "tool_call", toolCallId: id, status: "in_progress", kind: KIND[c.name] ?? "other", title: args.CommandLine ?? args.toolSummary ?? [c.name, args.Path ?? args.Query ?? args.Url ?? ""].join(" ").trim(), rawInput: { command: args.CommandLine } });
        });
        over = !j.tool_calls?.length;
      } else if (j.source === "MODEL") {
        const id = a.open?.shift();
        if (id) a.log.update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", rawOutput: String(j.content ?? "").replace(/^Created At:.*\n(Completed At:.*\n)?/, "") });
        over = false;
      } else over = false; // the parent wrote to it again
    }
    if (over) this.state(a, "done");
    else this.changed(a);
  }
}

const KIND = { read_file: "read", view_file: "read", run_command: "execute", grep_search: "search", find_by_name: "search", list_dir: "search", search_web: "fetch", read_url_content: "fetch", write_to_file: "edit", replace_file_content: "edit", multi_replace_file_content: "edit" };
const record = (id) => join(BRAIN, id, ".system_generated", "logs", "transcript_full.jsonl");
