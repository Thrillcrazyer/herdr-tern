// Herdy looks about, but nothing is drawn while it rests; and a Space's repository is asked for once.
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../mods/tern/herd.js", import.meta.url), "utf8").replace(/^import .*$/gm, "");
const { again, facing, lively } = await import(`data:text/javascript,${encodeURIComponent(`const checking = () => false;${source}`)}`);
test("a glance goes left, rests, goes right and rests, and says when that changes", () => {
  const seen = [];
  for (let now = 0; now < 21000;) { const [way, ms] = facing(21000, now); assert.ok(ms > 0); seen.push([way, ms]); now += ms; }
  assert.deepEqual(seen, [[-1, 1450], [0, 9050], [1, 1450], [0, 9050]]);
  for (let now = 0; now < 40000; now += 77) { const [way, ms] = facing(14000, now); assert.equal(facing(14000, now + ms - 1)[0], way); assert.notEqual(facing(14000, now + ms)[0], way); }
});
test("a view is drawn again once, when the first of its heads turns, and never without one", () => {
  const timers = []; let told = 0;
  const cx = { notify: () => told++, timer: { after: (ms, f) => { const t = { ms, f, gone: false, cancel() { this.gone = true; } }; timers.push(t); return t; } } }, view = {};
  assert.equal(lively(view, cx, () => "still"), "still"); assert.equal(timers.length, 0);
  lively(view, cx, () => { again(9000); again(4000); }); assert.equal(timers.length, 1); assert.equal(timers[0].ms, 4010);
  lively(view, cx, () => again(4000)); assert.equal(timers.length, 1); // that one is waited for already
  lively(view, cx, () => again(500)); assert.equal(timers.length, 2); assert.ok(timers[0].gone);
  timers[1].f(cx); assert.equal(told, 1);
  lively(view, cx, () => again(3000)); assert.equal(timers.length, 3);
});
const body = /async ask\(\{ cwd, machine, key \}\) (\{[\s\S]*?\n  \})/.exec(readFileSync(new URL("../mods/tern/spaces.js", import.meta.url), "utf8").replaceAll("\r\n", "\n"))[1];
test("git is asked twice for a new folder, once for a known one, and never more", async () => {
  const asks = []; let upstream = true, repo = true;
  const exec = async (_git, [what]) => { asks.push(what); return what === "rev-list" ? { code: upstream && repo ? 0 : 128, stdout: "2\t3\n" } : { code: repo ? 0 : 128, stdout: "/r/.git\n/r/.git/worktrees/w\n" }; };
  const ask = new Function("exec", "READ", `return async function ask({ cwd, machine, key }) ${body}`)(exec, []), me = { git: new Map() };
  const once = async () => { asks.length = 0; const r = await ask.call(me, { cwd: "/w", machine: null, key: "k" }); me.git.set("k", r); return r; };
  const known = { repo: "\0/r/.git", linked: true, ahead: 2, behind: 3 };
  assert.deepEqual(await once(), known); assert.deepEqual(asks, ["rev-parse", "rev-list"]);
  assert.deepEqual(await once(), known); assert.deepEqual(asks, ["rev-list"]);
  upstream = false; assert.deepEqual(await once(), { ...known, ahead: 0, behind: 0 }); assert.equal(asks.length, 2);
  repo = false; assert.deepEqual(await once(), {}); assert.equal(asks.length, 2);
  repo = upstream = true; assert.deepEqual(await once(), known); assert.equal(asks.length, 2);
});
