import test from "node:test";
import assert from "node:assert/strict";
import * as t9 from "../mods/tern/todos.js";
import * as ef from "../mods/tern/execflow.js";

test("auto-track: syncSession creates Live in Space, deduplicates manual cards, and transitions stages", () => {
  const b = t9.whole(t9.parse(t9.NEW));
  // Inactive session is ignored.
  assert.equal(t9.syncSession(b, { sk: "term:t1", run: "t1", agent: "claude", title: "Empty", state: "idle", active: false }, 1000), null);
  assert.equal(t9.liveIdea(b), null);

  // Active session creates Live in Space idea + Doing card.
  const c1 = t9.syncSession(b, { sk: "term:t1", run: "t1", tab: "tab1", agent: "claude", title: "Fix auth bug", state: "working", active: true, cwd: "/repo" }, 2000);
  assert.ok(c1);
  assert.equal(t9.liveIdea(b) && t9.meta(t9.liveIdea(b).text).plain, t9.LIVE_TITLE);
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
  assert.equal(t9.partsOf(b2, t9.liveIdea(b2)).filter((c) => c !== t9.liveIdea(b2)).length, 1);

  // Placeholder title gets replaced once a real title arrives.
  const cChat = t9.syncSession(b2, { sk: "chat:c2", chat: "c2", agent: "agy", title: "New chat", state: "working", active: true }, 5000);
  assert.ok(cChat);
  t9.syncSession(b2, { sk: "chat:c2", chat: "c2", agent: "agy", title: "Build search index", state: "working", active: true }, 6000);
  assert.equal(t9.meta(t9.ownerOf(b2, { chat: "c2" }).text).plain, "Build search index");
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
  assert.ok(layout.width >= 400 && layout.height >= 160);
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
  assert.equal(ct[0].status, "error");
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
