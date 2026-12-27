import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const home = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-warm-")), LOG = process.env.FAKE_LOG = join(home, "log");
const { Agent, Chat, recentAgents } = await import("../mods/tern/bridge/acp.mjs");
let started = 0;
const spec = () => { started++; return { command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), "fake-agent.mjs")], env: {} }; };
const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 8000) throw new Error("timeout"); await new Promise((ok) => setTimeout(ok, 15)); } };
const asked = () => readFileSync(LOG, "utf8").trim().split("\n").map((l) => JSON.parse(l)[0]);
test.afterEach(() => Agent.stopAll());

test("a warmed agent is the one the next chat joins, and makes no conversation by itself", async () => {
  await Agent.warm("codex", spec); await Agent.warm("codex", spec);
  assert.equal(started, 1); assert.ok(asked().includes("session/list")); assert.ok(!asked().includes("session/new"));
  const c = new Chat({ key: "k", agent: "codex", cwd: home }, () => {}, spec); c.start(); await until(() => c.state === "ready");
  assert.equal(started, 1); c.close();
});
test("one that can't start says nothing, and the next chat tries again", async () => {
  await Agent.warm("claude", () => { throw new Error("not installed"); });
  const c = new Chat({ key: "k", agent: "claude", cwd: home }, () => {}, spec); c.start(); await until(() => c.state === "ready"); c.close();
});
test("only agents used here in the last week are started early", () => {
  const now = Date.now(), day = 86_400_000;
  assert.deepEqual(recentAgents({ a: { agent: "claude", at: now }, b: { agent: "claude", at: now - day }, c: { agent: "codex", at: now - 8 * day }, d: { agent: "agy", at: now, machine: "box" }, e: { agent: "gone", at: now } }, now), ["claude"]);
});
