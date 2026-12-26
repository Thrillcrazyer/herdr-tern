// The stack with a stand-in for herdr-core and a real git repository.
import test from "node:test"; import assert from "node:assert/strict";
import { execFileSync } from "node:child_process"; import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { Place, Stack, command, screen } from "../mods/tern/stack/run.mjs"; import { task, verdict } from "../mods/tern/stack/stages.mjs"; import * as todos from "../mods/tern/todos.js";

const sh = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
function make(git = true) {
  const at = mkdtempSync(join(tmpdir(), "tern-stack-")), folder = join(at, "repo"); mkdirSync(folder); writeFileSync(join(folder, "a.txt"), "one\n");
  if (git) { sh(folder, "init", "-q"); sh(folder, "add", "."); sh(folder, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "one"); writeFileSync(join(folder, "b.txt"), "not committed"); }
  const file = join(at, "abc12.json"); writeFileSync(file, JSON.stringify({ id: "abc12", title: "Fix the 로그인 page", card: "Fix the 로그인 page\n\n- write a test", folder, agent: "claude", worktrees: join(at, "trees") }));
  const terms = new Map(), calls = []; let n = 0, clock = 1000;
  const hc = async (...a) => { calls.push(a); if (a[0] === "run") { const t = { address: `t${++n}`, state: "live", status: { state: "working" }, labels: { "tern.stack": "abc12" }, cwd: a[a.indexOf("--cwd") + 1], argv: a.slice(a.indexOf("--") + 1) }; terms.set(t.address, t); return t; } const t = terms.get(a.at(-1)); if (!t) throw new Error('no terminal "x" (not_found)'); if (a[0] === "kill") t.state = "finished"; if (a[0] === "rm") terms.delete(t.address); return t; };
  return { at, folder, file, terms, calls, hc, tick: (ms) => { clock += ms; }, stack: new Stack(file, { hc, now: () => clock }) };
}
const write = (x, name, text) => writeFileSync(join(x.stack.r.work, ".stack", name), text);

test("each stage starts when the one before has its result, in a branch of its own", async () => {
  const x = make(), { stack } = x; await stack.prepare(); const r = stack.r;
  assert.match(r.branch, /^stack\/fix-the-page-abc12$/); assert.equal(sh(r.work, "branch", "--show-current"), r.branch); assert.equal(r.dirty, 1); assert.equal(existsSync(join(r.work, "b.txt")), false);
  await stack.step(); assert.equal(r.stages[0].state, "working"); assert.match(x.terms.get("t1").argv.at(-1), /Read \.stack\/1-design\.task\.md/);
  assert.equal(sh(r.work, "status", "--porcelain"), ""); // .stack stays out of git
  write(x, "1-design.md", "Status: done\n\nGoal"); await stack.step(); assert.equal(r.stages[0].state, "working"); // still talking
  x.terms.get("t1").status.state = "idle"; await stack.step(); assert.equal(r.stages[0].state, "done"); assert.equal(x.terms.has("t1"), false);
  assert.equal(readFileSync(join(x.at, "abc12", "1-design.md"), "utf8"), "Status: done\n\nGoal");
  for (const [n, name] of [[2, "tidy"], [3, "build"], [4, "check"]]) { await stack.step(); assert.equal(stack.at, n - 1); write(x, `${n}-${name}.md`, "Status: done"); x.terms.get(`t${n}`).status.state = "idle"; await stack.step(); }
  await stack.step(); assert.equal(r.state, "done"); assert.equal(x.terms.has("t4"), true); assert.equal(sh(x.folder, "branch", "--show-current") === r.branch, false);
  assert.equal(JSON.parse(readFileSync(x.file, "utf8")).state, "done"); assert.match(screen(r, 0), /Finished/);
});
test("on another machine: its files and git there, its agents through hc and the login shell", async () => {
  const x = make(), seen = [], here = new Place(null); // stands in for the other machine
  const there = new (class extends Place { constructor() { super("box"); } run(...a) { seen.push(a[0]); return a[0] === "sh" ? Promise.resolve(x.at.replaceAll("\\", "/").replace(/^[A-Z]:/i, "")) : here.run(...a); } read(p) { return here.read(p); } write(p, t) { return here.write(p, t); } })();
  Object.assign(x.stack.r, { machine: "box" }); x.stack.place = there; there.known = Promise.resolve({ home: x.at.replaceAll("\\", "/"), windows: false }); x.stack.r.folder = "~/repo"; x.stack.r.worktrees = "~/trees";
  await x.stack.prepare(); assert.match(x.stack.r.work, /\/trees\/repo\/stack-fix-the-page-abc12$/); await x.stack.step(); const run = x.calls.find((c) => c[0] === "run");
  assert.equal(run[run.indexOf("--on") + 1], "box"); assert.deepEqual(run.slice(run.indexOf("--") + 1, run.indexOf("--") + 3), ["sh", "-c"]); assert.deepEqual(run.slice(-2), ["claude", "Read .stack/1-design.task.md and do what it says."]); assert.match(task(x.stack.r, 0), /on the machine box/); assert.match(screen(x.stack.r, 0), /on box/);
});
test("a machine out of reach is not a folder without git", async () => {
  const x = make(), { stack } = x; stack.place = new (class extends Place { run() { return Promise.reject(new Error("machine box is offline")); } })("box"); await assert.rejects(stack.prepare(), /offline/); assert.equal(stack.r.work, undefined);
});
test("an agent that waits, is blocked or ends is told apart", async () => {
  const x = make(), { stack } = x, s = stack.r.stages[0]; await stack.prepare(); await stack.step(); const t = x.terms.get("t1");
  t.status.state = "idle"; await stack.step(); assert.equal(s.state, "working"); x.tick(9000); await stack.step(); assert.equal(s.state, "needs"); assert.equal(stack.r.state, "needs");
  t.status.state = "working"; await stack.step(); assert.equal(s.state, "working");
  t.title = "[ . ] Action Required | Follow the task"; await stack.step(); assert.equal(s.state, "needs"); t.title = "Follow the task"; await stack.step(); assert.equal(s.state, "working"); // Codex asks while it works
  write(x, "1-design.md", "Status: blocked\n\nNo key"); t.status.state = "idle"; await stack.step(); assert.equal(s.state, "needs"); assert.equal(stack.at, 0);
  t.state = "finished"; await stack.step(); assert.equal(s.state, "stopped"); await stack.step(); assert.equal(x.terms.size, 1);
  await stack.again(); assert.equal(s.state, "working"); assert.equal(s.terminal, "t2"); await stack.skip(); assert.equal(s.state, "skipped"); assert.equal(stack.at, 1);
});
test("herdr-core not answering ends nothing", async () => {
  const x = make(), { stack } = x; await stack.prepare(); await stack.step(); stack.hc = async () => { throw new Error("connection lost"); }; await stack.step(); assert.equal(stack.r.stages[0].state, "working");
});
test("started again it goes on where it was, in the same worktree", async () => {
  const x = make(), a = x.stack; await a.prepare(); await a.step(); write(x, "1-design.md", "Status: done"); x.terms.get("t1").status.state = "idle"; await a.step();
  const b = new Stack(x.file, { hc: x.hc }); await b.prepare(); await b.step(); assert.equal(b.at, 1); assert.equal(b.r.work, a.r.work); assert.match(x.terms.get("t2").argv.at(-1), /2-tidy/);
});
test("a stack begun in another one's worktree starts from the repository", async () => {
  const x = make(), a = x.stack; await a.prepare(); writeFileSync(join(a.r.work, "c.txt"), "c"); sh(a.r.work, "add", "."); sh(a.r.work, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "two");
  const file = join(x.at, "zzz99.json"); writeFileSync(file, JSON.stringify({ id: "zzz99", title: "Next", card: "Next", folder: a.r.work, agent: "claude", worktrees: join(x.at, "trees") }));
  const b = new Stack(file, { hc: x.hc }); await b.prepare(); assert.equal(b.r.base, a.r.base); assert.equal(existsSync(join(b.r.work, "c.txt")), false); assert.match(b.r.folder, /\/repo$/);
});
test("without git it works in the folder, and another stack's results don't count", async () => {
  const x = make(false), { stack } = x; mkdirSync(join(x.folder, ".stack")); writeFileSync(join(x.folder, ".stack", "1-design.md"), "Status: done"); await stack.prepare();
  assert.equal(stack.r.branch, null); await stack.step(); assert.equal(stack.at, 0); assert.match(task(stack.r, 0), /isn't a git repository/);
});
test("results, commands and a card's link", () => {
  assert.equal(verdict("Status: done\n"), "done"); assert.equal(verdict("**Status:** blocked"), "blocked"); assert.equal(verdict("# Status: done"), "done"); assert.equal(verdict("All good"), null); assert.equal(verdict(null), null);
  assert.deepEqual(command("agy", 0, "x"), ["agy", "--prompt-interactive", "x"]); assert.deepEqual(command("claude", 1, "x"), ["claude", "x"]);
  const b = todos.parse("## Todo\n\n- [ ] One #web\n  - [ ] sub\n  A note.\n"), c = b.lanes[0].cards[0]; todos.setStack(c, "abc12");
  const again = todos.parse(todos.write(b)).lanes[0].cards[0]; assert.equal(todos.stackOf(again), "abc12"); assert.equal(todos.notes(again), "A note."); assert.equal(todos.said(again), "One\n\n- sub\n\nA note.");
  todos.setNotes(again, "Other"); assert.equal(todos.stackOf(again), "abc12"); todos.setStack(again, null); assert.equal(todos.stackOf(again), null); assert.equal(todos.notes(again), "Other");
});
