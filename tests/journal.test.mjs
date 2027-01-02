// The record of what was asked in a Space, and the lines a light model writes about it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as j from "../mods/tern/journal.js";
import { fromJsonl } from "../mods/tern/execflow.js";
import { ASKED, argsOf, digest, linesIn, order } from "../mods/tern/bridge/digest.mjs";

const T = (at, ask, more = {}) => ({ at, ask, got: "", state: "done", ...more }), day = (ms) => String(Math.floor(ms / 100));
const asks = (l) => l.map((t) => t.ask);

test("the sessions become one record from the top down, as time goes, each along a line", () => {
  const f = j.layout({ a: { turns: [T(10, "a1"), T(120, "a2")] }, b: { turns: [T(110, "b1")] }, c: { turns: [T(5, "c1")] } }, day), turns = f.rows.filter((r) => r.turn), of = (k) => turns.filter((r) => r[k]).map((r) => r.turn.ask);
  assert.deepEqual(f.rows.map((r) => r.turn?.ask ?? `day ${r.day}`), ["day 0", "c1", "a1", "day 1", "b1", "a2"]);
  assert.deepEqual(of("last"), ["c1", "b1", "a2"]); assert.deepEqual(of("lead"), ["c1", "a1", "b1", "a2"]);
  assert.deepEqual(f.lines.map((l) => [l.id, l.lane]), [["c", 0], ["a", 0], ["b", 1]]); assert.equal(f.lanes, 2); // a begins under where c ended
  assert.equal(f.height, 2 * j.DAY + 4 * j.ROW); assert.deepEqual([f.lines[1].from, f.lines[1].to], [turns[1].y + j.DOT, turns[3].y + j.DOT]);
  const few = j.layout({ o: { turns: [T(0, "w")] }, a: { turns: [T(1, "x"), T(2, "y"), T(3, "z")] } }, day, { most: 2, high: ({ turn }) => (turn.ask === "z" ? 30 : 50) }); assert.equal(few.more, 2); assert.equal(few.height, j.DAY + 80);
  assert.deepEqual(few.rows.filter((r) => r.turn).map((r) => [r.turn.ask, r.lead, r.hue]), [["y", true, 1], ["z", false, 1]]); // the color it has when all are there
  assert.deepEqual(j.layout({}, day), { rows: [], lines: [], lanes: 0, height: 0, more: 0 });
});

test("what was at work at the same time has lines beside each other", () => {
  const see = (s) => { const f = j.layout(s, day), rows = f.rows.filter((r) => r.turn); return rows.map((r) => [r.turn.ask, r.lane, r.down === r.y + j.DOT ? "" : rows.find((x) => x.y + x.h - 8 === r.down).turn.ask]); };
  // a1 runs while b1 and b2 are asked one after the other; c1 comes when all are done, under a1's line.
  assert.deepEqual(see({ a: { turns: [T(10, "a1", { till: 50 })] }, b: { turns: [T(20, "b1", { till: 25 }), T(30, "b2", { till: 40 })] }, c: { turns: [T(60, "c1")] } }), [["a1", 0, "b2"], ["b1", 1, "b1"], ["b2", 1, "b2"], ["c1", 0, ""]]);
  // One still at work goes down to the end, and no other session is on its line.
  assert.deepEqual(see({ a: { turns: [T(10, "a1", { state: "working" })] }, b: { turns: [T(20, "b1", { till: 25 })] }, c: { turns: [T(30, "c1", { state: "working" })] } }), [["a1", 0, "c1"], ["b1", 1, "b1"], ["c1", 1, "c1"]]);
  assert.deepEqual(see({ a: { turns: [T(1, "x", { till: 5 })] }, b: { turns: [T(5, "y", { till: 9 })] } }).map((r) => r[2]), ["x", "y"]); // one after the other
});

test("a request goes into lines between its words", () => {
  assert.deepEqual(j.folded("Live 선 색", 20, 2), { n: 1, text: "Live 선 색" }); assert.deepEqual(j.folded("메인 색 추가", 10, 2), { n: 2, text: "메인 색\n추가" });
  assert.deepEqual(j.folded("가나다라", 6, 2), { n: 2, text: "가나다\n라" }); assert.deepEqual(j.folded("가나다라마바사", 6, 2), { n: 2, text: "가나다\n라마…" });
  assert.deepEqual(j.folded("one two six", 5, 2), { n: 2, text: "one\ntwo…" }); assert.equal(j.folded("a".repeat(12), 5, 4).n, 3); assert.deepEqual(j.folded("", 5, 2), { n: 1, text: "" });
});

test("when a turn ended: from its log, or when its screen says so", () => {
  const row = (type, content, s) => JSON.stringify({ type, timestamp: new Date(s * 1000).toISOString(), message: { content } }), log = [row("user", "Go", 1), row("assistant", [{ type: "text", text: "Done" }], 9), row("user", "More", 20), row("assistant", [{ type: "text", text: "On it" }], 22)].join("\n");
  assert.deepEqual(j.fromTurns(fromJsonl(log, "claude", { working: true })).map((t) => [t.at, t.till]), [[1000, 9000], [20000, undefined]]);
  assert.equal(j.fromTurns([{ at: 1, fullPrompt: "Go", fullResult: "Ok", status: "done", subagents: [{}, {}], groups: [{ kind: "read", label: "Read", count: 3 }] }])[0].did, "Agents 2 · Read 3");
  const t = j.seen(j.seen([], j.talkIn(S(["a", ""])), { working: true, now: 50 }), j.talkIn(S(["a", "A"])), { now: 70 }); assert.deepEqual(t.map((x) => [x.at, x.till]), [[50, 70]]);
  assert.equal(j.seen(t, j.talkIn(S(["a", "A"])), { now: 90 })[0].till, 70);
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

test("a chat that is opened again doesn't tell its turns twice", () => {
  const had = [T(1, "a", { got: "A", till: 2, sum: { ask: "1", got: "x" } }), T(5, "b", { got: "B" })];
  const now = j.renew(had, [T(90, "a", { got: "A", till: 91 }), T(90, "b", { got: "B" }), T(95, "c", { got: "C" })]);
  assert.deepEqual(now.map((t) => [t.at, t.ask, t.till, t.sum?.ask]), [[1, "a", 2, "1"], [5, "b", undefined, undefined], [95, "c", undefined, undefined]]);
  assert.deepEqual(j.renew([T(1, "go", { got: "A" })], [T(9, "go", { got: "B" })]).map((t) => t.at), [1, 9]); // the same words, asked once more
  assert.deepEqual(j.renew([T(1, "go", { got: "A" })], [T(1, "go", { got: "A" }), T(9, "go", { got: "A" })]).map((t) => t.at), [1, 9]);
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

test("a screen looked at again and again adds nothing, also when it differs from the record further up", () => {
  const again = (t, s, more) => { for (let i = 0; i < 3; i++) t = j.seen(t, j.talkIn(s), { now: 100 + i, ...more }); return t; };
  assert.deepEqual(asks(again([T(1, "a")], S(["x", "X"], ["y", "Y"]))), ["a", "y"]); // cleared, then read three times
  assert.deepEqual(asks(again([T(1, "a"), T(2, "other"), T(3, "b"), T(4, "c")], S(["a", "A"], ["b", "B"], ["c", "C"], ["d", ""]), { working: true })), ["a", "other", "b", "c", "d"]);
  assert.deepEqual(asks(again([T(1, "a"), T(2, "b"), T(3, "taken back")], S(["a", "A"], ["b", "B"]))), ["a", "b", "taken back"]);
  const t = again([T(1, "a", { state: "working" })], S(["y", ""]), { working: true }); assert.deepEqual(t.map((x) => x.state), ["done", "working"]);
});

test("a screen: no spinner is an answer, and no picked answer a request", () => {
  const s = (end) => `────\n> go\n\n? [1] Which one?\n> (Recommended) This\none\n? [2] And?\n> That\n\n○ Thought for 3s (Hm)\n${end}\n────\n>\n────\n`;
  assert.deepEqual(j.talkIn(s("")).map((x) => x.ask), ["go"]);
  const t = j.seen([], j.talkIn(s("⣾ Loading...\n└ Tip: Press ctrl+b")), { now: 5 }); assert.ok(!/Loading|Tip|Thought/.test(t[0].got)); assert.ok(!/Loading/.test(t[0].text));
  const u = j.seen([T(5, "go", { sum: { ask: "Go", got: "" } })], j.talkIn(S(["go", "Done"])), { now: 9 }); assert.equal(u[0].got, "Done"); assert.equal(u[0].sum, undefined); // summed up too early
});

test("a record with a request written down many times is put right when it is read", () => {
  const read = (turns) => j.parse(JSON.stringify({ sessions: { a: { turns } } })).a.turns, w = { state: "working" };
  const t = read([T(1, "x", { got: "⣾ Loading..." }), T(1, "x", w), T(1, "x", w), T(1, "y", w), T(1, "y", w), T(7, "y", { got: "Y", sum: { ask: "s", got: "" } }), T(9, "y", { got: "Y" })]);
  assert.deepEqual(t.map((x) => [x.at, x.ask, x.got, x.state, x.sum?.ask]), [[1, "x", "", "done", undefined], [1, "y", "Y", "done", "s"]]);
  assert.deepEqual(read([T(1, "a b", { got: "○ Thought for 3s" }), T(5, "a  b", { got: "○ Thought for 3s" })]).map((x) => [x.at, x.got]), [[1, ""]]);
  const own = [T(1, "go", { got: "A" }), T(2, "go", { got: "B" }), T(3, "z", w)]; assert.deepEqual(read(own), own); // asked twice, answered twice
});

test("only what is done and long is summed up, once", () => {
  const long = "Please look at why the login fails after the redirect", s = { a: { turns: [T(1, "ok", { text: "yes" }), T(2, long, { text: "Fixed", got: "Fixed" }), T(3, long, { state: "working" })] } };
  const [p] = j.pending(s); assert.deepEqual(p.map((x) => x.turn.at), [2]);
  j.told(s, p, [{ id: 1, ask: "Login", got: "Fixed it" }]); assert.equal(j.askOf(s.a.turns[1], true), "Login"); assert.equal(j.askOf(s.a.turns[1], false), long); assert.equal(j.pending(s).length, 0);
  const u = { a: { turns: [T(2, long, { text: "Fixed", got: "Fixed" })] } }; j.told(u, j.pending(u)[0], []); assert.equal(j.askOf(u.a.turns[0], true), long); assert.equal(j.gotOf(u.a.turns[0], true), "Fixed"); assert.equal(j.pending(u).length, 0);
});

test("a request is written out, and one of a few words needs no title", () => {
  assert.deepEqual(j.writing("한글 ok", 10), { lines: [{ text: "한글 ok", delay: 0 }], take: 200, end: 200 });
  assert.deepEqual(j.writing("한글\nab", 10).lines, [{ text: "한글", delay: 0 }, { text: "ab", delay: 80 }]); // a line begins when the one before it is there
  { const long = j.writing(["x".repeat(100), "x".repeat(100), "x".repeat(100), "x".repeat(100)].join("\n"), 100); assert.equal(long.end, 1600); assert.equal(long.take, 400); }
  assert.deepEqual(j.writing("", 10).lines, [{ text: "", delay: 0 }]);
  const s = { a: { turns: [T(1, "Go on", { text: "Fine" }), T(2, "Show it from left to right", { text: "Fine" }), T(3, "Show it from left to right")] } };
  assert.deepEqual(j.pending(s)[0].map((x) => x.turn.at), [3, 2]);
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
  assert.equal(a[a.indexOf("--effort") + 1], "low"); assert.equal(ASKED.claude.env.MAX_THINKING_TOKENS, "0"); assert.ok(argsOf("codex", "g").includes("model_reasoning_effort=low")); // as little thinking as can be
  assert.throws(() => argsOf("claude", 'x" & del')); assert.throws(() => argsOf("claude", "--x")); assert.throws(() => argsOf("nope", "")); assert.throws(() => argsOf("toString", ""));
  assert.match(order([{ ask: "q", text: "r" }]), /"asked": "q"/); await assert.rejects(digest({ agent: "nope", items: [] }));
});

test("every agent can sum up, and Antigravity's answer is found and its conversation taken away", () => {
  const ids = [...readFileSync(new URL("../mods/tern/api.js", import.meta.url), "utf8").matchAll(/\{ id: "(\w+)", name:/g)].map((m) => m[1]);
  assert.ok(ids.length >= 3); assert.deepEqual(ids.filter((id) => !ASKED[id]), []);
  const id = "9bf1d970-7e3a-4bc4-9b0a-eb2247e0fd6b", said = (r) => `warning: x\n{"event":"init","conversation_id":"${id}"}\n${JSON.stringify({ event: "result", result: r })}\n`, { read, after, input } = ASKED.agy;
  assert.equal(read(said({ status: "SUCCESS", response: "[1]" })), "[1]"); assert.throws(() => read(said({ status: "ERROR", error: "Not signed in" })), /Not signed in/); assert.throws(() => read("")); assert.equal(JSON.parse(input("a\nb")).message.content, "a\nb");
  assert.deepEqual(after(said({})), ["conversations", "clean", "--yes", id]); assert.equal(after(""), null); assert.equal(after('{"conversation_id":"--all"}'), null);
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

test("the chosen pane's latest turn is found by its terminal, its tab or its chat", () => {
  const { rows } = j.layout({ a: { turns: [T(10, "a1"), T(120, "a2")] }, b: { turns: [T(110, "b1"), T(130, "b2")] }, c: { turns: [T(5, "c1")] } }, day);
  const links = [{ id: "a", run: "t1" }, { id: "b", chat: "k" }, { id: "c", run: "tab1" }, { id: "gone", run: "t9" }], ask = (at) => j.chosen(rows, links, at)?.turn.ask ?? null;
  assert.equal(ask({ terminal: "t1", tab: "tab1", chat: null }), "a2");
  assert.equal(ask({ terminal: "t2", tab: "tab1", chat: null }), "c1");
  assert.equal(ask({ terminal: null, tab: "tab1", chat: "k" }), "b2");
  assert.equal(ask({ terminal: null, tab: "tab1", chat: null }), null, "a file, a page");
  assert.equal(ask({ terminal: "t9", tab: "x", chat: null }), null);
  assert.equal(ask(null), null);
});
