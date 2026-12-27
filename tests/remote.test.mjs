import test from "node:test"; import assert from "node:assert/strict";
import { spawnSync } from "node:child_process"; import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const tmp = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-remote-"));
const at = (f) => new URL(`../mods/tern/bridge/${f}`, import.meta.url);
const { Chat, Agent } = await import(at("acp.mjs"));
const { installScript, isAbsoluteThere, loginThere, reach, shellLine, startScript, why, words } = await import(at("remote.mjs"));
const fake = fileURLToPath(new URL("fake-agent.mjs", import.meta.url));
const until = async (f, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error("timeout"); await new Promise((r) => setTimeout(r, 15)); } };
test.after(() => Agent.stopAll());

test("resume: conversations that are only a command don't bury the others", async () => {
  const c = new Chat({ key: "l", agent: "claude", cwd: tmp }, () => {}, () => ({ command: process.execPath, args: [fake], env: {} }));
  await c.start();
  assert.deepEqual((await c.sessions(null)).sessions.map((s) => s.title), ["Past talk", "/review the last change"]);
  const { link } = c; c.close(); link.stop();
});

test("a conversation a terminal holds is read in a copy, kept only when written in", async () => {
  const log = join(tmp, "copy.log"), saved = [], notes = () => { try { return readFileSync(log, "utf8").trim().split("\n").map(JSON.parse).filter(([m]) => /delete|prompt/.test(m)); } catch { return []; } };
  const spec = () => ({ command: process.execPath, args: [fake], env: { FAKE_LOG: log } }), make = () => new Chat({ key: "h", agent: "codex", cwd: tmp, sessionId: "held" }, (s) => saved.push(s.sessionId), spec);
  const c = make(); await c.start();
  assert.equal(c.state, "ready"); assert.equal(c.sessionId, "copy-held"); assert.equal(c.head().sessionId, "held"); assert.equal(saved.at(-1), "held");
  assert.deepEqual(c.entries.filter((e) => e.kind === "user").map((e) => e.text), ["old one", "old two\nsecond line"]); assert.equal(c.entries.at(-1).kind, "note");
  c.close(); await until(() => notes().length); assert.deepEqual(notes(), [["session/delete", "copy-held"]]);
  const d = make(); await d.start(); d.prompt("wait 0.1 on"); await until(() => d.state === "ready" && d.entries.at(-1).kind !== "user");
  assert.equal(saved.at(-1), "copy-held"); d.close(); await new Promise((r) => setTimeout(r, 200)); assert.equal(notes().length, 2);
});

test("a chat on another computer: its own process, home and record", async () => {
  // Says where home is first, as the start script does, then is the usual stand-in.
  const file = join(tmp, "there.mjs"); writeFileSync(file, `console.log('{"tern":{"home":"/home/me"}}'); await import(${JSON.stringify("file://" + (process.platform === "win32" ? "/" : "") + fake.replaceAll("\\", "/"))});`);
  const asked = [], saved = [], spec = (id, machine) => { asked.push([id, machine]); return Promise.resolve({ command: process.execPath, args: [file], env: {} }); };
  const a = new Chat({ key: "a", agent: "claude", cwd: null, machine: "box" }, (s) => saved.push(s), spec), b = new Chat({ key: "b", agent: "claude", cwd: tmp }, () => {}, spec);
  await a.start(); await b.start();
  assert.deepEqual(asked, [["claude", "box"], ["claude", null]]); assert.notEqual(a.link, b.link);
  assert.equal(a.cwd, "/home/me"); assert.equal(a.head().machine, "box"); assert.equal(saved.at(-1).machine, "box");
  const c = new Chat({ key: "c", agent: "claude", cwd: "~/work", machine: "box" }, () => {}, spec); await c.start();
  assert.equal(c.cwd, "/home/me/work"); assert.equal(c.link, a.link);
  for (const x of [a, b, c]) x.close();
});

test("how a computer is reached", () => {
  assert.deepEqual(words('wsl.exe -d "My Box" -e sh -c'), ["wsl.exe", "-d", "My Box", "-e", "sh", "-c"]);
  const ssh = reach({ target: "me@box:2222", via: false }, "true"); assert.deepEqual(ssh.args.slice(-4, -1), ["-p", "2222", "me@box"]);
  assert.deepEqual(reach({ target: "wsl.exe -e sh -c", via: true }, "x", { windows: true }).args.slice(0, 3), ["-e", "sh", "-c"]);
  assert.equal(why(92, { name: "Codex", cli: "codex" }, "box").need, "agent"); assert.equal(why(1, {}, "box"), null);
});

const sh = spawnSync("sh", ["-c", "command -v base64"]).status === 0;
test("the start script: quoting survives, stdin stays, and it says what is missing", { skip: !sh }, () => {
  assert.equal(spawnSync("sh", ["-c", shellLine(`read x; printf '%s' "$x \\"q\\" 'one'"`)], { input: "in\n", encoding: "utf8" }).stdout, `in "q" 'one'`);
  const home = join(tmp, "home"); mkdirSync(home, { recursive: true });
  const go = (agent, pack) => spawnSync("sh", ["-c", shellLine(startScript(agent, pack))], { env: { ...process.env, HOME: home }, encoding: "utf8" }).status;
  mkdirSync(join(home, ".local", "bin"), { recursive: true }); writeFileSync(join(home, ".local", "bin", "tern-test-cli"), "#!/bin/sh\n", { mode: 0o755 });
  assert.equal(go({ cli: "tern-test-cli", adapter: "x" }, ["x", "1.0.0"]), 92); assert.equal(go({ cli: "no-such-agent" }), 93);
});

test("a Windows computer: its paths, and a line cmd passes on whole", () => {
  for (const p of ["/x", "C:\\x", "d:/x", "\\\\box\\x"]) assert.equal(isAbsoluteThere(p), true, p);
  for (const p of ["x", "./x", "a:b", "C:x"]) assert.equal(isAbsoluteThere(p), false, p);
  const m = { target: "me@box", via: false }, line = (script) => reach({ ...m, windows: true }, script).args.at(-1);
  assert.equal(reach(m, "true").args.at(-1), shellLine("true")); assert.notEqual(line("true"), shellLine("true"));
  const agy = { cli: "agy", name: "Antigravity" }; // by Herdr's core there, which has the person's sign-in; elsewhere as ever
  assert.match(startScript(agy, undefined, true), /command -v hc/); assert.doesNotMatch(startScript(agy), /\bhc\b/);
  assert.ok(line(startScript(agy, undefined, true)).length < 8191, "cmd takes no longer line");
  if (!sh || process.platform !== "win32") return;
  const r = spawnSync(line("read x; for i in 1 2; do printf '%s' \"$i $x * \"; done; exit 93"), { shell: true, input: "in\n", encoding: "utf8" });
  assert.equal(r.stdout, "1 in * 2 in * "); assert.equal(r.status, 93);
});

test("installing there: the scripts are sound, and signing in shows a code for Codex", { skip: !sh }, () => {
  for (const [cli, pack] of [["claude", ["@a/b", "1.0.0"]], ["codex", ["@a/b", "1.0.0"]], ["agy", undefined]]) {
    const r = spawnSync("sh", ["-n"], { input: installScript({ cli, name: "Agent" }, pack), encoding: "utf8" }); assert.equal(r.status, 0, r.stderr);
  }
  assert.match(loginThere({ cli: "codex", login: ["codex", "login"] })[2], /exec codex login --device-auth$/); assert.match(loginThere({ cli: "claude", login: ["claude", "/login"] })[2], /exec claude \/login$/);
});
