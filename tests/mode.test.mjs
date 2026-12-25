import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const home = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-mode-"));
const { Chat, Agent } = await import("../mods/tern/bridge/acp.mjs");
const AGENT = join(home, "agent.mjs"), LOG = join(home, "log");
// Asks before it acts and says what it was answered.
writeFileSync(AGENT, `import { createInterface } from "node:readline"; import { appendFileSync } from "node:fs";
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n"); let mode = "default", turn;
const options = () => [{ type: "select", id: "mode", name: "Mode", category: "mode", currentValue: mode, options: ["default", "auto", "agent-full-access"].map((value) => ({ value, name: value })) }];
createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l), r = (result) => out({ id: m.id, result }), sessionId = "s";
  if (m.method === "initialize") r({ agentCapabilities: { loadSession: true } });
  else if (m.method === "session/new" || m.method === "session/load") r({ sessionId, configOptions: options() });
  else if (m.method === "session/set_config_option") { mode = m.params.value; r({ configOptions: options() }); }
  else if (m.method === "session/prompt") { turn = m.id; out({ id: "q", method: "session/request_permission", params: { sessionId, toolCall: { toolCallId: "t", title: "rm x" }, options: [{ optionId: "always", name: "Always", kind: "allow_always" }, { optionId: "yes", name: "Yes", kind: "allow_once" }, { optionId: "no", name: "No", kind: "reject_once" }] } }); }
  else if (m.id === "q") { out({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: mode + ":" + (m.result.outcome.optionId ?? m.result.outcome.outcome) } } } }); out({ id: turn, result: { stopReason: "end_turn" } }); }
  else if (m.id != null) r({}); });`);
const spec = () => ({ command: process.execPath, args: [AGENT], env: {} });
const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 8000) throw new Error("timeout"); await new Promise((ok) => setTimeout(ok, 15)); } };
const saves = [], open = [];
const chat = async (agent, more = {}) => { const c = new Chat({ key: "k", agent, cwd: home, ...more }, (e) => saves.push(e), spec); open.push(c); c.start(); await until(() => c.state === "ready"); return c; };
const mode = (c) => c.config.find((o) => o.id === "mode").value, said = (c) => c.entries.filter((e) => e.kind === "assistant").map((e) => e.text);
const settings = (v) => writeFileSync(join(home, "settings.json"), JSON.stringify(v));
// Closed first: a chat whose agent ends by itself starts another.
test.afterEach(() => { for (const c of open.splice(0)) c.close(); Agent.stopAll(); });

test("without the setting an agent asks", async () => {
  settings({});
  const c = await chat("agy"); assert.equal(mode(c), "default"); c.prompt("go"); await until(() => c.permissions.length); c.answer("pq", "no"); await until(() => c.state === "ready"); assert.deepEqual(said(c), ["default:no"]);
});
test("the setting: Codex in its own mode, Antigravity answered yes once each time", async () => {
  settings({ modes: { codex: "agent-full-access", agy: "full" } });
  const x = await chat("codex"); assert.equal(mode(x), "agent-full-access"); assert.equal(x.config[0].options.some((o) => o.value === "full"), false);
  const c = await chat("agy"); assert.equal(mode(c), "full"); c.prompt("go"); await until(() => said(c).length && c.state === "ready"); assert.deepEqual(said(c), ["auto:yes"]); assert.equal(c.permissions.length, 0);
});
test("another mode picked in a chat stays, also when it is opened again", async () => {
  settings({ modes: { agy: "full" } });
  const c = await chat("agy"); await c.configure("mode", "default"); assert.equal(mode(c), "default"); c.prompt("go"); await until(() => c.permissions.length); assert.equal(saves.at(-1).mode, "default");
  // Turned on while it asks: that one is answered too.
  await c.configure("mode", "full"); await until(() => c.state === "ready"); assert.deepEqual(said(c), ["auto:yes"]);
  c.close();
  const again = await chat("agy", { sessionId: "s", mode: "default" }); assert.equal(mode(again), "default");
});
test("Codex keeps asking when its mode does", async () => { settings({ modes: { codex: "nonsense" } }); const c = await chat("codex"); assert.equal(mode(c), "default"); });
