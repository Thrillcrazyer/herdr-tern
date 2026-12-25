import test from "node:test"; import assert from "node:assert/strict";
import { execFile } from "node:child_process"; import { createServer } from "node:http"; import { mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const home = mkdtempSync(join(tmpdir(), "tern-read-")), script = fileURLToPath(new URL("../mods/tern/read-chats.mjs", import.meta.url));
const run = (...a) => new Promise((ok) => execFile(process.execPath, [script, ...a], { env: { ...process.env, HERDR_TERN_HOME: home } }, (e, out, err) => ok({ code: e?.code ?? 0, out, err })));
const asked = [];
const server = createServer(async (req, res) => {
  let s = ""; for await (const p of req) s += p;
  asked.push(req.url); const { want } = JSON.parse(s), chats = {};
  for (const k of Object.keys(want)) chats[k] = k !== "a-open1" ? { missing: true } : { head: { title: "Fix 한글", state: "ready", agent: "claude", name: "Claude Code", cwd: "/w", permissions: [], queue: [{ text: "later" }] },
    entries: [1, 2, 3].flatMap((n) => [{ kind: "user", at: 0, text: `ask ${n}` }, { kind: "tool", status: "completed", title: "npm test", output: "all ok" }, { kind: "assistant", at: 0, text: `answer ${n}` }, { kind: "end", reason: "end_turn" }]) };
  res.end(JSON.stringify({ ok: true, chats }));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
test.after(() => server.close());
writeFileSync(join(home, "bridge.json"), JSON.stringify({ port: server.address().port, token: "x" }));
writeFileSync(join(home, "chats.json"), JSON.stringify({ "a-open1": { key: "a-open1", agent: "claude", cwd: "/w", sessionId: "s", title: "old", at: 2 }, "b-shut2": { key: "b-shut2", agent: "agy", cwd: "/w", sessionId: "s2", title: "Shut", at: 1 }, "c-none3": { key: "c-none3", agent: "agy", cwd: "/w", sessionId: null, at: 3 } }));

test("chats are listed and read, and only read", async () => {
  const list = (await run()).out; assert.match(list, /open1 {2}ready {2}claude {2}\/w {2}Fix 한글/); assert.match(list, /shut2 {2}closed/); assert.doesNotMatch(list, /none3/);
  const one = (await run("한글", "--turns", "1")).out; assert.match(one, /2 earlier turns/); assert.match(one, /ask 3[\s\S]*npm test[\s\S]*answer 3[\s\S]*\[queued\] later/); assert.doesNotMatch(one, /ask 2|all ok/);
  assert.match((await run("open1", "--all", "--tools")).out, /ask 1[\s\S]*all ok/);
  assert.match((await run("shut2")).out, /isn't open/); assert.equal((await run("nothing")).code, 1);
  assert.deepEqual([...new Set(asked)], ["/watch"]);
});
