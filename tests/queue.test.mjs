// node --test tests/   (no agent and no network: a stand-in speaks ACP)
import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const home = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-test-"));
const mod = new URL("../mods/tern/", import.meta.url);
const { Chat, Agent } = await import(new URL("bridge/acp.mjs", mod));
const { record, recall } = await import(new URL("bridge/history.mjs", mod));
// The panel's file imports Herdr: only that line is left out here.
writeFileSync(join(home, "history.mjs"), readFileSync(new URL("history.js", mod), "utf8").replace(/^import .* from "herdr";$/m, "const keys = () => [];"));
const { Recall, edges, context } = await import("file://" + join(home, "history.mjs").replaceAll("\\", "/"));
const fake = () => ({ command: process.execPath, args: [fileURLToPath(new URL("fake-agent.mjs", import.meta.url))], env: {} });
const until = async (f, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await new Promise((r) => setTimeout(r, 15)); } };
const chat = async (agent = "claude") => { const c = new Chat({ key: `k${Math.random()}`, agent, cwd: home }, () => {}, fake); c.start(); await until(() => c.state === "ready"); return c; };
const said = (c) => c.entries.filter((e) => e.kind === "assistant").map((e) => e.text);
const idle = (c) => until(() => c.state === "ready" && !c.queue.length);
test.after(() => Agent.stopAll());

test("a message waits, and goes in when the tool ends", async () => {
  const c = await chat(); c.prompt("tool wait 1 a"); c.prompt("b"); c.prompt("c");
  assert.deepEqual(c.head().queue.map((q) => q.text), ["b", "c"]);
  await idle(c); assert.deepEqual(said(c), ["Done: tool wait 1 a + b + c"]); c.close();
});
test("without a tool it is the next turn", async () => {
  const c = await chat(); c.prompt("wait 0.3 a"); c.prompt("wait 0.1 b"); await idle(c);
  assert.deepEqual(said(c), ["Done: wait 0.3 a", "Done: wait 0.1 b"]); c.close();
});
test("send now goes into the turn", async () => {
  const c = await chat("codex"); c.prompt("wait 0.6 a"); c.prompt("later /x"); c.prompt("now", true); await idle(c);
  assert.equal(said(c)[0], "Done: wait 0.6 a + now"); assert.match(said(c)[1], /later/); c.close();
});
test("Antigravity: send now stops the turn, and that message is first", async () => {
  const c = await chat("agy"); c.prompt("wait 5 a"); c.prompt("wait 0.1 second"); c.prompt("wait 0.1 first", true); await idle(c);
  assert.deepEqual(c.entries.filter((e) => e.kind === "user").map((e) => e.text), ["wait 5 a", "wait 0.1 first", "wait 0.1 second"]);
  assert.equal(c.entries.find((e) => e.kind === "end").reason, "cancelled"); c.close();
});
test("Stop stops: what waits is held until the person sends it", async () => {
  const c = await chat("agy"); c.prompt("wait 5 a"); c.prompt("wait 0.1 b"); c.prompt("wait 0.1 c"); c.cancel(); await until(() => c.state === "ready");
  await new Promise((r) => setTimeout(r, 250)); assert.equal(c.state, "ready"); assert.equal(c.head().queue.every((q) => q.held), true); assert.equal(c.queue.length, 2);
  c.prompt("wait 0.1 d"); await until(() => c.state === "ready"); c.sendNow(c.queue[1].id); await until(() => c.state === "ready"); c.release(); await idle(c); assert.deepEqual(c.entries.filter((e) => e.kind === "user").map((e) => e.text), ["wait 5 a", "wait 0.1 d", "wait 0.1 c", "wait 0.1 b"]); c.close();
});
test("an adapter without steering: nothing is lost", async () => {
  const c = await chat(); c.link.noSteer = true; c.prompt("tool wait 0.4 a"); c.prompt("wait 0.1 b"); await idle(c); assert.equal(said(c).length, 2); c.close();
});
test("commands are never put into a turn", async () => {
  const c = await chat(); c.prompt("tool wait 0.6 a"); c.prompt("/compact"); await idle(c); assert.deepEqual(said(c), ["Done: tool wait 0.6 a", "Done: /compact"]); c.close();
});
test("taking a message back gives its attachments back, dropping it doesn't", async () => {
  const c = await chat(); c.prompt("wait 0.5 a"); c.attach({ name: "n", uri: "u", text: "t" }); c.prompt("b"); const id = c.queue[0].id;
  assert.equal(c.unqueue(id), "b"); assert.equal(c.attachments.length, 1); assert.throws(() => c.unqueue(id));
  c.prompt("d"); c.unqueue(c.queue[0].id, true); assert.equal(c.attachments.length, 0); await idle(c); c.close();
});
test("a message in the middle of an answer doesn't cut it", async () => {
  const c = await chat(); c.stream("assistant", "Rivers are", "m"); c.said({ text: "x", attachments: [] }, true); c.stream("assistant", " long", "m");
  assert.equal(said(c)[0], "Rivers are long"); c.close();
});
test("history: by agent and folder, newest last, once each", () => {
  for (const x of ["a", "b", "a"]) record({ agent: "claude", cwd: home }, x); record({ agent: "codex", cwd: home }, "z"); record({ agent: "claude", cwd: home, machine: "box" }, "there");
  assert.deepEqual(recall({ agent: "claude", cwd: home + "/", entries: [{ kind: "user", text: "b" }, { kind: "user", text: "<command-name>/x</command-name>" }] }), ["a", "b"]);
});
test("recall walks and gives the draft back", () => {
  const r = new Recall(); r.set(["1", "2"]);
  assert.equal(r.step(-1, "draft"), "2"); assert.equal(r.step(-1, "2"), "1"); assert.equal(r.step(-1, "1"), null);
  assert.equal(r.step(1, "1"), "2"); assert.equal(r.step(1, "2"), "draft"); assert.equal(r.step(1, "draft"), null);
  assert.equal(r.step(-1, "draft"), "2"); assert.equal(r.on("2 changed"), false); assert.equal(r.step(-1, "2 changed"), "2");
});
test("edges: only the first and last row leave the text", () => {
  assert.deepEqual(edges("ab\ncd", 5, 50), { first: false, last: true }); assert.deepEqual(edges("ab\ncd", 1, 50), { first: true, last: false });
  assert.equal(edges("가".repeat(60), 60, 50).first, false); assert.equal(edges("가".repeat(60), 10, 50).last, false); assert.equal(context({ up: true }), "TernComposer TernUp");
});
