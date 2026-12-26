import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import * as l from "../mods/tern/flowlog.js";

const MIN = 60_000, T0 = Date.parse("2026-12-26T09:00:00Z");
/** A board with an idea and two to-dos, the second after the first, and a log that is kept as todo.js keeps it. */
function start() {
  const b = t.whole(t.parse(t.NEW)), idea = t.setLink(t.add(b, 0, "Big idea"), { id: "i", chat: "c" });
  const s = { b, idea, live: new Map(), text: "" };
  s.look = (min, since) => { const had = l.parse(s.text), more = l.changes(s.b, s.live, l.lastOf(had), T0 + min * MIN, since); s.text += l.write(more); return more.map((e) => `${e.card}:${e.was}>${e.phase}`); };
  s.to = (id, kind) => { s.b = t.parse(t.write(s.b)); const c = t.cardsOf(s.b).find((x) => t.link(x).id === id); t.move(s.b, c.id, t.laneOf(s.b, kind)); };
  s.plan = () => { t.applyPlan(b, idea, { summary: "", tasks: [{ id: "a", title: "One", after: [], tags: [], subtasks: [], notes: "" }, { id: "b", title: "Two", after: ["a"], tags: [], subtasks: [], notes: "" }] }); [s.a, s.z] = t.partsOf(b, idea).map((c) => t.link(c).id); };
  return s;
}

test("every change of phase is written once, whoever made it", () => {
  const s = start();
  assert.deepEqual(s.look(0), ["i:null>planning"]);
  assert.deepEqual(s.look(1), []);
  s.plan();
  assert.deepEqual(s.look(5), ["i:planning>idea", `${s.a}:null>todo`, `${s.z}:null>waits`]);
  s.to(s.a, "doing"); assert.deepEqual(s.look(10), [`${s.a}:todo>doing`]);
  s.live.set(s.a, "needs"); assert.deepEqual(s.look(12), [`${s.a}:doing>needs`]);
  s.live.clear(); assert.deepEqual(s.look(13), [], "after a restart its agent isn't known yet");
  s.live.set(s.a, "working"); assert.deepEqual(s.look(15), [`${s.a}:needs>doing`]);
  s.to(s.a, "review"); s.look(20);
  s.to(s.a, "doing"); s.look(30);
  s.to(s.a, "review"); s.look(35);
  s.to(s.a, "done"); assert.deepEqual(s.look(40).sort(), [`${s.a}:review>done`, `${s.z}:waits>todo`].sort());
});

test("a process: how long, agents, the person, fixes; and it stays as it was when put away and brought back", () => {
  const s = start(); s.look(0); s.plan(); s.look(5);
  for (const [min, id, kind] of [[10, "a", "doing"], [20, "a", "review"], [30, "a", "doing"], [35, "a", "review"], [40, "a", "done"], [45, "z", "doing"]]) { s.to(s[id], kind); s.look(min); }
  let p = l.process(l.parse(s.text), "i", T0 + 50 * MIN);
  assert.deepEqual([p.open, p.to - p.from, p.agents, p.you, p.fixes].map((x) => (x > 1000 ? x / MIN : x)), [true, 50, 20, 15, 1]);
  assert.deepEqual(p.parts.map((x) => x.title), ["One", "Two"]);
  s.to(s.z, "done"); s.look(60);
  const full = s.b; s.b = t.whole(t.parse(t.NEW)); assert.equal(s.look(80).length, 3);
  p = l.process(l.parse(s.text), "i", T0 + 900 * MIN);
  assert.deepEqual([p.open, (p.to - p.from) / MIN, p.parts.length], [false, 60, 2]);
  s.b = full; s.look(500);
  p = l.process(l.parse(s.text), "i", T0 + 900 * MIN);
  assert.deepEqual([p.open, (p.to - p.from) / MIN], [false, 60]);
});

test("a deleted to-do leaves the process, not the log", () => {
  const s = start(); s.look(0); s.plan(); s.look(5);
  s.b = t.parse(t.write(s.b)); t.remove(s.b, t.cardsOf(s.b).find((c) => t.link(c).id === s.a).id);
  assert.deepEqual(s.look(6).sort(), [`${s.a}:todo>gone`, `${s.z}:waits>todo`].sort());
  assert.deepEqual(l.process(l.parse(s.text), "i", T0 + 7 * MIN).parts.map((p) => p.id), [s.z]);
});

test("the agent's own time counts where it is later than the last line and not to come", () => {
  const s = start(); s.look(0); s.plan(); s.look(5);
  s.to(s.a, "doing"); s.look(10, () => T0 + 7 * MIN);
  assert.equal(l.parse(s.text).at(-1).time, T0 + 10 * MIN, "started by the person");
  s.to(s.a, "review"); s.look(60, () => T0 + 25 * MIN);
  assert.equal(l.parse(s.text).at(-1).time, T0 + 25 * MIN);
  s.to(s.a, "doing"); s.look(70, () => T0 + 25 * MIN);
  assert.equal(l.parse(s.text).at(-1).time, T0 + 70 * MIN);
});

test("broken lines are passed over, and a long log keeps what is on the board", () => {
  const s = start(); s.look(0); s.plan(); s.look(5);
  const n = l.parse(s.text).length, gone = l.write([{ time: T0, case: "old", card: "old", phase: "done", was: null, title: "Old" }]);
  const all = l.parse(`${gone}{"half\n\nnull\n{"card":"x","phase":"nope"}\n${s.text}`);
  assert.equal(all.length, n + 1);
  assert.equal(l.recent(all, s.b).length, n);
  assert.deepEqual(l.parse(null), []);
});

test("lengths of time", () => {
  assert.deepEqual([0, 12 * MIN, 60 * MIN, 125 * MIN, 28 * 60 * MIN].map(l.lasted), ["<1m", "12m", "1h", "2h 5m", "1d 4h"]);
});
