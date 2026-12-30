// The record of what was asked in a Space, and the lines a light model writes about it.
import test from "node:test";
import assert from "node:assert/strict";
import * as j from "../mods/tern/journal.js";
import { argsOf, digest, linesIn, order } from "../mods/tern/bridge/digest.mjs";

const T = (at, ask, more = {}) => ({ at, ask, got: "", state: "done", ...more }), day = (ms) => String(Math.floor(ms / 100));
const asks = (l) => l.map((t) => t.ask);

test("the sessions become one record, the latest first, each with a line", () => {
  const f = j.layout({ a: { turns: [T(10, "a1"), T(120, "a2")] }, b: { turns: [T(110, "b1")] }, c: { turns: [T(5, "c1")] } }, day);
  assert.deepEqual(f.rows.map((r) => r.turn?.ask ?? `day ${r.day}`), ["day 1", "a2", "b1", "day 0", "a1", "c1"]);
  assert.deepEqual(f.rows.filter((r) => r.head).map((r) => r.turn.ask), ["a2", "b1", "c1"]);
  assert.deepEqual(f.lines.map((l) => [l.id, l.lane]), [["a", 0], ["b", 1], ["c", 0]]); // c begins under where a ended
  assert.equal(f.lanes, 2); assert.equal(f.height, 2 * j.DAY + 4 * j.ROW); assert.ok(f.lines[0].to > f.lines[0].from);
  const few = j.layout({ a: { turns: [T(1, "x"), T(2, "y"), T(3, "z")] } }, day, { most: 2 }); assert.equal(few.more, 1);
  assert.deepEqual(j.layout({}, day), { rows: [], lines: [], lanes: 0, height: 0, more: 0 });
});

test("turns of the same time stay in their order", () => {
  assert.deepEqual(j.entries({ a: { turns: [T(1, "x"), T(1, "y")] } }).map((e) => e.turn.ask), ["y", "x"]);
});

test("a log read again keeps what it no longer shows, and what was summed up", () => {
  const had = [T(1, "one"), T(2, "two", { sum: { ask: "2", got: "ok" } }), T(3, "three", { state: "working" })];
  const now = j.renew(had, j.fromTurns([{ at: 2, fullPrompt: "two", fullResult: "Fine", status: "done" }, { at: 3, fullPrompt: "three", fullResult: "## All **done**\nmore", status: "done" }]));
  assert.deepEqual(asks(now), ["one", "two", "three"]); assert.equal(now[1].sum.ask, "2"); assert.equal(now[1].text, undefined);
  assert.equal(now[2].got, "All done"); assert.equal(now[2].state, "done"); assert.deepEqual(j.renew(had, []), had);
});

const S = (...t) => `${t.map(([a, b]) => `────\n> ${a}\n\n● Bash(x)\n\n  ${b}\n`).join("\n")}\n────\n>\n────\n`;
test("a screen: what was asked, what was answered, and what is new", () => {
  assert.deepEqual(j.talkIn(S(["첫째\n  이어서", "Done it"])).map((x) => x.ask), ["첫째 이어서"]);
  let t = j.seen([], j.talkIn(S(["a", "A"], ["b", ""])), { working: true, now: 50, began: 10 });
  assert.deepEqual(t.map((x) => [x.ask, x.at, x.old ?? false, x.state, x.got]), [["a", 10, true, "done", "A"], ["b", 50, false, "working", ""]]);
  t = j.seen(t, j.talkIn(S(["a", "A"], ["b", "B"])), { now: 60 }); assert.deepEqual([t.length, t[1].at, t[1].got, t[1].state], [2, 50, "B", "done"]);
  assert.deepEqual(j.seen(t, j.talkIn(S(["a", "A"], ["b", "B"])), { now: 70 }), t);
  t = j.seen(t, j.talkIn(S(["b", "B"], ["b", "again"])), { now: 80 }); assert.deepEqual(t.map((x) => [x.ask, x.at]), [["a", 10], ["b", 50], ["b", 80]]); // the same words once more
  t = j.seen(t, j.talkIn(S(["x", "X"], ["y", "Y"])), { now: 90 }); assert.deepEqual(asks(t), ["a", "b", "b", "y"]); // the screen was cleared
  assert.deepEqual(j.seen(t, [], { now: 99 }), t);
});

test("only what is done and long is summed up, once", () => {
  const long = "Please look at why the login fails after the redirect", s = { a: { turns: [T(1, "ok", { text: "yes" }), T(2, long, { text: "Fixed", got: "Fixed" }), T(3, long, { state: "working" })] } };
  const [p] = j.pending(s); assert.deepEqual(p.map((x) => x.turn.at), [2]);
  j.told(s, p, [{ id: 1, ask: "Login", got: "Fixed it" }]); assert.equal(j.askOf(s.a.turns[1], true), "Login"); assert.equal(j.askOf(s.a.turns[1], false), long); assert.equal(j.pending(s).length, 0);
  const u = { a: { turns: [T(2, long, { text: "Fixed", got: "Fixed" })] } }; j.told(u, j.pending(u)[0], []); assert.equal(j.askOf(u.a.turns[0], true), long); assert.equal(j.gotOf(u.a.turns[0], true), "Fixed"); assert.equal(j.pending(u).length, 0);
});

test("the file: only cards that are there, and never too long to be read", () => {
  const s = { a: { turns: [T(1, "x")] }, gone: { turns: [T(1, "y")] } }; assert.deepEqual(Object.keys(j.parse(j.write(s, new Set(["a"])))), ["a"]);
  assert.deepEqual(j.parse("{broken"), {}); assert.deepEqual(j.parse(null), {});
  const big = Object.fromEntries(Array.from({ length: 40 }, (_, n) => [`c${n}`, { turns: Array.from({ length: 60 }, (_, i) => T(i, "z".repeat(400), { text: "t".repeat(900) })) }]));
  const text = j.write(big, new Set(Object.keys(big))); assert.ok(text.length < j.LIMIT); assert.equal(j.parse(text).c0.turns.at(-1).at, 59);
});

test("the model is asked without tools, and its answer is read", async () => {
  assert.deepEqual(linesIn('Here:\n```json\n[{"id":1,"ask":" A\\n b","got":"c"},{"id":"x"}]\n```'), [{ id: 1, ask: "A b", got: "c" }]);
  assert.throws(() => linesIn("Not logged in"), /Not logged in/); assert.throws(() => linesIn(""), /said nothing/);
  const a = argsOf("claude", "haiku"); assert.equal(a[a.indexOf("--tools") + 1], ""); assert.ok(a.includes("--no-session-persistence"));
  assert.throws(() => argsOf("claude", 'x" & del')); assert.throws(() => argsOf("claude", "--x")); assert.throws(() => argsOf("agy", ""));
  assert.match(order([{ ask: "q", text: "r" }]), /"asked": "q"/); await assert.rejects(digest({ agent: "nope", items: [] }));
});

test("sessions are summed up apart from each other, and a few at a time", async () => {
  const long = "x".repeat(50), t = (at) => T(at, long, { text: "done" }), s = { a: { turns: [t(1), t(4)] }, b: { turns: [t(3)] } };
  assert.deepEqual(j.pending(s).map((l) => l.map((e) => `${e.id}${e.turn.at}`)), [["a4", "a1"], ["b3"]]); assert.deepEqual(j.pending(s, new Set(["a"])).map((l) => l[0].id), ["b"]);
  let now = 0, most = 0; const did = [];
  await j.abreast([1, 2, 3, 4, 5], 2, async (x) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; did.push(x); });
  assert.equal(most, 2); assert.deepEqual(did.sort(), [1, 2, 3, 4, 5]); await j.abreast([], 2, () => assert.fail());
});

test("by rule a row counts what was done", () => {
  const [x] = j.fromTurns([{ at: 1, fullPrompt: "Go", fullResult: "Works", status: "done", groups: [{ kind: "read", label: "Read 5", count: 5 }, { kind: "edit", label: "Edit", count: 1 }, { kind: "plan", label: "Plan 1/2", count: 2 }] }]);
  assert.equal(j.gotOf(x, false), "Read 5 · Edit 1  Works");
});
