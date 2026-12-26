// node --test tests/   (questions with choices; a stand-in asks as the Claude and Codex adapters do)
import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const home = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-form-"));
const { Chat, Agent } = await import("../mods/tern/bridge/acp.mjs");
const { readForm, fillForm, shownForm } = await import("../mods/tern/bridge/form.mjs");
const opt = (label, more = {}) => ({ const: label, title: label, ...more });
const CLAUDE = { mode: "form", message: "Please answer the following questions.", requestedSchema: { type: "object", properties: {
  question_0: { type: "string", title: "DB", description: "Which database?", oneOf: [opt("Postgres", { description: "Solid", _meta: { "_claude/askUserQuestionOption": { preview: "a\nb" } } }), opt("SQLite")] },
  question_0_custom: { type: "string", title: "Other" },
  question_1: { type: "array", title: "Extras", description: "Which extras?", items: { anyOf: [opt("Cache"), opt("Queue"), opt("Search")] } },
  question_1_custom: { type: "string", title: "Other" } } } };
const AGENT = join(home, "agent.mjs");
writeFileSync(AGENT, `import { createInterface } from "node:readline";
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n"), sessionId = "s"; let turn, caps;
createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l);
  if (m.method === "initialize") { caps = m.params.clientCapabilities; out({ id: m.id, result: { agentCapabilities: {} } }); }
  else if (m.method === "session/new") out({ id: m.id, result: { sessionId } });
  else if (m.method === "session/prompt") { turn = m.id; if (!caps.elicitation?.form) return out({ id: turn, error: { code: 1, message: "no forms" } });
    out({ id: 0, method: "elicitation/create", params: { sessionId, ...${JSON.stringify(CLAUDE)}, ...(m.params.prompt[0].text === "url" ? { mode: "url" } : {}) } });
    if (m.params.prompt[0].text === "withdraw") setTimeout(() => out({ method: "$/cancel_request", params: { requestId: 0 } }), 50); }
  else if (m.id === 0) { out({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: JSON.stringify(m.result ?? m.error.code) } } } }); out({ id: turn, result: { stopReason: "end_turn" } }); }
});`);
const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 8000) throw new Error("timeout"); await new Promise((ok) => setTimeout(ok, 15)); } };
const open = [], chat = async () => { const c = new Chat({ key: "k", agent: "claude", cwd: home }, () => {}, () => ({ command: process.execPath, args: [AGENT], env: {} })); open.push(c); c.start(); await until(() => c.state === "ready"); return c; };
const said = (c) => JSON.parse(c.entries.findLast((e) => e.kind === "assistant").text);
test.afterEach(() => { for (const c of open.splice(0)) c.close(); Agent.stopAll(); });

test("Claude's questions: one, several, own words", () => {
  const form = readForm(CLAUDE), shown = shownForm(form);
  assert.deepEqual(shown.fields.map((f) => [f.id, f.kind, f.head, f.text, f.other]), [["question_0", "one", "DB", "Which database?", true], ["question_1", "many", "Extras", "Which extras?", true]]);
  assert.equal(shown.fields[0].options[0].preview, "a\nb");
  assert.deepEqual(fillForm(form, { question_0: { picks: [1] }, question_1: { picks: [2, 0], text: " Mail " } }), { question_0: "SQLite", question_1: ["Cache", "Search"], question_1_custom: "Mail" });
  assert.deepEqual(fillForm(form, { question_0: { picks: [], text: "Redis" } }), { question_0_custom: "Redis" });
  assert.deepEqual(fillForm(form, { question_0: { picks: [9] } }), {});
});
test("Codex's questions: the title asks, a note goes with none of the choices, all are required", () => {
  const form = readForm({ mode: "form", requestedSchema: { required: ["a"], properties: { a: { type: "string", title: "Which way?", description: "Way", _meta: { codex: {} }, oneOf: [opt("Left"), opt("None of the above")] }, a_note: { type: "string", _meta: { codex: { role: "user_note", questionId: "a" } } } } } });
  assert.deepEqual([form.fields.length, form.fields[0].head, form.fields[0].text], [1, "Way", "Which way?"]);
  assert.deepEqual(fillForm(form, { a: { picks: [], text: "Up" } }), { a: "None of the above", a_note: "Up" });
  assert.throws(() => fillForm(form, {}), /Still to answer: Way/);
});
test("an MCP server's form keeps its types", () => {
  const form = readForm({ mode: "form", requestedSchema: { properties: { n: { type: "integer", default: 3 }, ok: { type: "boolean", default: false }, e: { type: "string", enum: ["x", "y"], enumNames: ["X", "Y"] } } } });
  assert.equal(form.fields[0].typed, "3"); assert.deepEqual(form.fields[1].picks, [1]); assert.equal(form.fields[2].options[1].label, "Y");
  assert.deepEqual(fillForm(form, { n: { text: "4" }, ok: { picks: [1] }, e: { picks: [0] } }), { n: 4, ok: false, e: "x" });
  assert.throws(() => fillForm(form, { n: { text: "four" } }), /Not a number/);
  assert.equal(readForm({ mode: "form", requestedSchema: { properties: { o: { type: "object" } } } }), null);
});
test("a chat waits for the answer, once", async () => {
  const c = await chat(); c.prompt("go"); await until(() => c.permissions.length);
  const p = c.head().permissions[0]; assert.equal(p.form.fields.length, 2); assert.equal("value" in p.form.fields[0].options[0], false);
  c.reply(p.id, { question_0: { picks: [0] } }); assert.throws(() => c.reply(p.id, {}), /already answered/);
  await until(() => c.state === "ready"); assert.deepEqual(said(c), { action: "accept", content: { question_0: "Postgres" } });
});
test("skipped, stopped, withdrawn, or not to be shown", async () => {
  const c = await chat(); c.prompt("go"); await until(() => c.permissions.length); c.reply(c.permissions[0].id, null, true);
  await until(() => c.state === "ready"); assert.deepEqual(said(c), { action: "decline" });
  c.prompt("go"); await until(() => c.permissions.length); c.cancel(); await until(() => c.state === "ready"); assert.deepEqual(said(c), { action: "cancel" });
  c.prompt("withdraw"); await until(() => c.permissions.length); await until(() => c.state === "ready"); assert.equal(c.permissions.length, 0); assert.equal(said(c), -32800);
  c.prompt("url"); await until(() => c.state === "ready" && said(c) !== -32800); assert.equal(said(c), -32602);
});
test("Antigravity's question: only a title, and a field for other answers", () => {
  const form = readForm({ mode: "form", requestedSchema: { properties: { q1: { type: "string", title: "Which color?", oneOf: [opt("Red")] }, q1_other: { type: "string", title: "Other", description: "Optional free-form answer" } } } });
  assert.deepEqual(form.fields.map((f) => [f.id, f.head, f.text, f.other]), [["q1", "", "Which color?", "q1_other"]]);
});
