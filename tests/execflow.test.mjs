import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as t9 from "../mods/tern/todos.js";
import * as ef from "../mods/tern/execflow.js";

test("auto-track: syncSession follows a session without an idea, deduplicates manual cards, and transitions stages", () => {
  const b = t9.whole(t9.parse(t9.NEW));
  // Inactive session is ignored.
  assert.equal(t9.syncSession(b, { sk: "term:t1", run: "t1", agent: "claude", title: "Empty", state: "idle", active: false }, 1000), null);
  assert.equal(t9.followed(b).length, 0);

  // Active session comes as a Doing card, and makes no idea and no process.
  const c1 = t9.syncSession(b, { sk: "term:t1", run: "t1", tab: "tab1", agent: "claude", title: "Fix auth bug", state: "working", active: true, cwd: "/repo" }, 2000);
  assert.ok(c1);
  assert.equal(b.lanes[t9.laneOf(b, "idea")].cards.length, 0); assert.equal(t9.link(c1).from, null); assert.deepEqual(t9.processesOf(b), []);
  assert.equal(t9.link(c1).auto, true);
  assert.equal(t9.link(c1).sk, "term:t1");
  assert.ok(b.lanes[t9.laneOf(b, "doing")].cards.includes(c1));

  // Round-trip through markdown preserves auto and sk fields.
  const b2 = t9.whole(t9.parse(t9.write(b)));
  const found = t9.ownerOf(b2, { sk: "term:t1" });
  assert.ok(found);
  assert.equal(t9.link(found).auto, true);
  assert.equal(t9.link(found).sk, "term:t1");

  // Transitioning to idle moves auto card to review.
  t9.syncSession(b2, { sk: "term:t1", run: "t1", tab: "tab1", agent: "claude", title: "Fix auth bug", state: "idle", active: true }, 3000);
  assert.equal(t9.kindOf(b2.lanes[t9.find(b2, t9.ownerOf(b2, { sk: "term:t1" }).id).lane]), "review");

  // Manual card owning a chat is never overwritten or duplicated.
  const manual = t9.add(b2, t9.laneOf(b2, "doing"), "My manual task");
  t9.setLink(manual, { chat: "chat-xyz" });
  assert.equal(t9.syncSession(b2, { sk: "chat:chat-xyz", chat: "chat-xyz", agent: "codex", title: "Other title", state: "working", active: true }, 4000), null);
  assert.equal(t9.followed(b2).length, 1); assert.deepEqual(t9.processesOf(b2).map((p) => p.parts), [[manual]]);

  // Placeholder title gets replaced once a real title arrives.
  const cChat = t9.syncSession(b2, { sk: "chat:c2", chat: "c2", agent: "agy", title: "New chat", state: "working", active: true }, 5000);
  assert.ok(cChat);
  t9.syncSession(b2, { sk: "chat:c2", chat: "c2", agent: "agy", title: "Build search index", state: "working", active: true }, 6000);
  assert.equal(t9.meta(t9.ownerOf(b2, { chat: "c2" }).text).plain, "Build search index");
});

test("auto-track: a board that had the sessions under an idea gives them free", () => {
  const old = (more = "", note = "") => `# TODO\n\n## Idea\n\n- [ ] Live in Space\n${note}  <!-- flow id=idea01 on=5 keep=1 auto=1 -->\n- [ ] Mine\n\n## Todo\n\n${more}## Doing\n\n- [ ] Fix it\n  <!-- flow id=sess01 from=idea01 n=1 run=t1 did=1 at=5 on=5 who=claude auto=1 sk=term:t1 -->\n`;
  const read = (x) => t9.whole(t9.parse(x)), ideas = (b) => b.lanes[t9.laneOf(b, "idea")].cards.map((c) => c.text);
  let b = read(old()); assert.deepEqual(ideas(b), ["Mine"]); assert.deepEqual(t9.followed(b).map((c) => [t9.link(c).id, t9.link(c).from, t9.link(c).run]), [["sess01", null, "t1"]]);
  assert.equal(t9.write(read(t9.write(b))), t9.write(b));
  // What the person put into it isn't lost: the idea stays, as one of theirs.
  b = read(old("- [ ] By hand\n  <!-- flow id=hand01 from=idea01 n=2 -->\n\n")); assert.deepEqual(ideas(b), ["Live in Space", "Mine"]);
  assert.deepEqual(t9.processesOf(b).map((p) => [p.idea.text, p.parts.map((c) => c.text)]), [["Live in Space", ["By hand"]]]); assert.equal(t9.followed(b).length, 1); assert.deepEqual(ideas(read(t9.write(b))), ["Live in Space", "Mine"]);
  assert.deepEqual(ideas(read(old("", "  A note\n"))), ["Live in Space", "Mine"]);
});

test("execflow: classifyTool buckets common actions and errors", () => {
  assert.equal(ef.classifyTool("read_file: src/a.js"), "read");
  assert.equal(ef.classifyTool("grep search TODO"), "search");
  assert.equal(ef.classifyTool("edit_file: src/a.js"), "edit");
  assert.equal(ef.classifyTool("run_command: npm test"), "shell");
  assert.equal(ef.classifyTool("invoke_subagent: Research"), "subagent");
  assert.equal(ef.classifyTool("run_command: npm test", "failed"), "error");
});

test("execflow: fromChatEntries builds grouped turns, subagents, plans, and layout", () => {
  const entries = [
    { kind: "user", text: "Add caching layer", at: 1000 },
    { kind: "tool", title: "read_file: cache.js", status: "done", output: "ok", at: 1100 },
    { kind: "tool", title: "read_file: store.js", status: "done", output: "ok", at: 1200 },
    { kind: "tool", title: "edit_file: cache.js", status: "done", diffs: [{ path: "cache.js", added: 10, removed: 2 }], at: 1300 },
    { kind: "tool", title: "invoke_subagent: Bench", status: "done", output: "2x faster", at: 1400 },
    { kind: "plan", items: [{ text: "Write cache", status: "done" }, { text: "Add tests", status: "pending" }] },
    { kind: "assistant", text: "Added LRU cache.", at: 1500 },
  ];
  const turns = ef.fromChatEntries(entries);
  assert.equal(turns.length, 1);
  assert.equal(turns[0].subagents.length, 1);
  assert.ok(turns[0].groups.some((g) => g.kind === "read" && g.count === 2));
  assert.ok(turns[0].groups.some((g) => g.kind === "edit" && g.count === 1));
  assert.ok(turns[0].groups.some((g) => g.kind === "plan"));

  const layout = ef.layoutFlow(turns, { width: 800 });
  assert.ok(layout.nodes.some((n) => n.kind === "prompt"));
  assert.ok(layout.nodes.some((n) => n.kind === "subagent" && n.branch));
  assert.ok(layout.nodes.some((n) => n.kind === "result"));
  assert.ok(layout.lines.some((l) => l.branch));
  assert.ok(layout.width >= 400 && layout.height > 56);
});

test("execflow: fromJsonl parses Claude and Codex session logs", () => {
  const claude = [
    JSON.stringify({ type: "user", timestamp: "2026-12-27T01:00:00Z", message: { role: "user", content: "Fix test" } }),
    JSON.stringify({ type: "assistant", timestamp: "2026-12-27T01:00:01Z", message: { role: "assistant", content: [{ type: "tool_use", id: "tu1", name: "Bash", input: { command: "npm test" } }] } }),
    JSON.stringify({ type: "user", timestamp: "2026-12-27T01:00:02Z", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "tu1", content: "boom", is_error: true }] } }),
    JSON.stringify({ type: "assistant", timestamp: "2026-12-27T01:00:03Z", message: { role: "assistant", content: [{ type: "text", text: "Found failure" }] } }),
  ].join("\n");
  const ct = ef.fromJsonl(claude, "claude");
  assert.equal(ct.length, 1);
  assert.equal(ct[0].status, "done"); // a command that failed on the way doesn't make the turn one that failed
  assert.equal(ct[0].groups[0].kind, "error");
  assert.equal(ct[0].result, "Found failure");

  const codex = [
    JSON.stringify({ type: "event_msg", timestamp: "2026-12-27T02:00:00Z", payload: { type: "user_message", message: "Inspect repo" } }),
    JSON.stringify({ type: "response_item", timestamp: "2026-12-27T02:00:01Z", payload: { type: "function_call", call_id: "c1", name: "exec_command", arguments: '{"cmd":"ls"}' } }),
    JSON.stringify({ type: "response_item", timestamp: "2026-12-27T02:00:02Z", payload: { type: "function_call_output", call_id: "c1", output: "README.md" } }),
    JSON.stringify({ type: "event_msg", timestamp: "2026-12-27T02:00:03Z", payload: { type: "agent_message", message: "Done inspecting" } }),
  ].join("\n");
  const xt = ef.fromJsonl(codex, "codex");
  assert.equal(xt.length, 1);
  assert.equal(xt[0].groups.length, 1);
  assert.equal(xt[0].result, "Done inspecting");
});

test("execflow: fromScreen falls back cleanly", () => {
  const turns = ef.fromScreen(["First question", "Second question"], [], "All done", "idle");
  assert.equal(turns.length, 2);
  assert.equal(turns[1].result, "All done");
});

const row = (type, content, more = {}) => JSON.stringify({ type, timestamp: "2026-12-27T01:00:00Z", message: { role: type, content }, ...more });

test("execflow: a tool is known by its name or kind, not by what it was given", () => {
  for (const [title, is] of [["Read: src/agent/run.js", "read"], ["Bash: git log --grep task", "shell"], ["MultiEdit: a.js", "edit"], ["WebSearch: x", "search"], ["apply_patch", "edit"], ["PowerShell: ls", "shell"], ["Agent: look around", "subagent"], ["TaskCreate: x", "tool"], ["mcp__docs__thing", "tool"]]) assert.equal(ef.classifyTool(title), is, title);
  assert.equal(ef.classifyTool("npm test", "completed", "execute"), "shell");
});

test("execflow: only what the person said begins a turn", () => {
  const turns = ef.fromJsonl([
    row("user", "First"), row("assistant", [{ type: "tool_use", id: "a", name: "Bash", input: { command: "ls" } }]),
    row("user", "<task-notification>x</task-notification>", { origin: { kind: "task-notification" } }), row("user", "Peer", { isMeta: true, origin: { kind: "peer" } }), row("user", "Summary", { isCompactSummary: true }),
    JSON.stringify({ type: "api-request-blob", message: { role: "user", content: [{ type: "text", text: "Tool loaded." }] } }), row("user", "Of a subagent", { isSidechain: true }),
    row("assistant", [{ type: "text", text: "Done" }]),
    JSON.stringify({ type: "attachment", attachment: { type: "queued_command", prompt: "Second", origin: { kind: "human" } } }),
    row("assistant", [{ type: "tool_use", id: "b", name: "Read", input: { file_path: "x" } }]),
  ].join("\n"), "claude", { working: true });
  assert.deepEqual(turns.map((t) => [t.prompt, t.status]), [["First", "done"], ["Second", "working"]]);
  assert.equal(turns[0].groups[0].status, "done"); assert.equal(turns[1].groups[0].status, "working");
});

test("execflow: Codex as it writes its log now", () => {
  const item = (payload) => JSON.stringify({ type: "response_item", timestamp: "2026-12-27T01:00:00Z", payload }), user = (text) => item({ type: "message", role: "user", content: [{ type: "input_text", text }] });
  const turns = ef.fromJsonl([user("<environment_context>\n x"), user("Look"), item({ type: "custom_tool_call", call_id: "1", name: "exec", input: "ls" }), item({ type: "custom_tool_call_output", call_id: "1", output: [{ type: "input_text", text: "0 failed" }] }), item({ type: "message", role: "assistant", content: [{ type: "output_text", text: "Seen" }] })].join("\n"), "codex");
  assert.deepEqual(turns.map((t) => [t.prompt, t.result, t.groups[0].status]), [["Look", "Seen", "done"]]);
});

test("execflow: the subagents of a chat, and one that was stopped", () => {
  const [t] = ef.fromChatEntries([{ kind: "user", text: "Go" }, { kind: "agent", agent: "x", name: "Scout", state: "running" }, { kind: "tool", title: "npm test", tool: "execute", status: "completed" }, { kind: "end", reason: "cancelled" }]);
  assert.equal(t.subagents[0].title, "Scout"); assert.equal(t.subagents[0].status, "done"); assert.equal(t.status, "done"); assert.equal(t.result, "Stopped");
});

test("auto-track: what is only followed is left alone by the reviews and by Auto start", () => {
  let b = t9.whole(t9.parse(t9.NEW));
  const s = { sk: "term:t1", run: "t1", agent: "claude", title: "Claude Code", state: "working", active: true }, again = () => { b = t9.whole(t9.parse(t9.write(b))); return t9.ownerOf(b, s); };
  t9.syncSession(b, s, 1); again();
  assert.ok(t9.still(b));
  t9.syncSession(b, { ...s, title: "[ ! ] Action Required" }, 2); assert.equal(again().text, "claude session");
  t9.syncSession(b, { ...s, title: "Fix login", state: "idle" }, 3); const c = again();
  assert.equal(c.text, "Fix login");
  assert.deepEqual(t9.waiting(b), { good: [], stuck: [] });
  assert.equal(t9.nextCheck(b, t9.setResult(c, "It did it")), null);
});

test("read-flow: a terminal's own log, or none", async () => {
  const { claudeLog, codexLog, noted } = await import("../mods/tern/read-flow.mjs"), dir = mkdtempSync(join(tmpdir(), "tern-flow-"));
  try {
    for (const d of ["sessions", "projects/a", "projects/b", "codex/2026"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "sessions/7.json"), JSON.stringify({ sessionId: "s-7" })); writeFileSync(join(dir, "projects/b/s-7.jsonl"), ""); writeFileSync(join(dir, "projects/a/s-8.jsonl"), "");
    assert.equal(claudeLog(7, dir), join(dir, "projects", "b", "s-7.jsonl")); assert.equal(claudeLog(8, dir), null);
    const put = (n, cwd) => writeFileSync(join(dir, "codex/2026", n), JSON.stringify({ type: "session_meta", payload: { cwd, source: "cli" } })), root = join(dir, "codex");
    put("1.jsonl", join(dir, "one")); put("2.jsonl", join(dir, "two"));
    assert.equal(codexLog(join(dir, "one"), 0, root), join(root, "2026", "1.jsonl")); assert.equal(codexLog(join(dir, "one"), Date.now() + 60_000, root), null);
    mkdirSync(join(dir, ".claude/projects/a"), { recursive: true }); const kept = join(dir, ".claude", "projects", "a", "x.jsonl"); writeFileSync(kept, "");
    assert.deepEqual(noted(kept, dir), { agent: "claude", file: kept }); assert.equal(noted(join(dir, ".claude", "projects", "..", "..", "codex", "2026", "1.jsonl"), dir), null);
    put("3.jsonl", join(dir, "one")); assert.equal(codexLog(join(dir, "one"), 0, root), null); // which of the two can't be told
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("auto-track: a terminal's address is never a session's title", () => {
  for (const run of ["t4n", "home/t4g"]) {
    const b = t9.parse(t9.NEW), s = { sk: `term:${run}`, run, agent: "claude", title: run, state: "working", active: true }, name = () => t9.meta(t9.cardsOf(b)[0].text).plain;
    t9.syncSession(b, s, 1); assert.equal(name(), "claude session");
    t9.cardsOf(b)[0].text = run; // written before
    t9.syncSession(b, s, 2); assert.equal(name(), "claude session");
    assert.equal(t9.syncSession(b, s, 3), null);
    t9.cardsOf(b)[0].text = run;
    t9.syncSession(b, { ...s, title: "Fix login" }, 4); assert.equal(name(), "Fix login");
    t9.syncSession(b, s, 5); assert.equal(name(), "Fix login");
  }
});
