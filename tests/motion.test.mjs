import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// An element that takes any call and keeps its id.
const element = () => { const el = new Proxy({}, { get: (o, k) => (k === "name" ? o.name : (v) => { if (k === "id") o.name = v; return el; }) }); return el; };
globalThis.fakeDiv = element;
registerHooks({ resolve: (name, at, next) => (name === "gpui-kit" ? { url: "data:text/javascript,export const div = () => globalThis.fakeDiv(), image = div, svg = div;", shortCircuit: true } : name === "herdr" ? { url: "data:text/javascript,export const checking = () => true;", shortCircuit: true } : next(name, at)) });
const { Ground, Moves, start, sway, wayTo } = await import("../mods/tern/motion.js");

const spaces = [{ tabs: [{ id: "a" }, { id: "b" }, { id: "c" }] }, { tabs: [{ id: "d" }] }];

test("a tab comes from the side it stands on, one of another Space from below", () => {
  assert.equal(wayTo("a", "c", spaces), 1);
  assert.equal(wayTo("c", "b", spaces), -1);
  assert.equal(wayTo("a", "d", spaces), 0);
  assert.equal(wayTo("closed", "b", spaces), 0);
  assert.ok(start(1).left > 0 && start(-1).left < 0 && start(1).top === 0);
  assert.ok(start(0).left === 0 && start(0).top > 0);
});

test("the ground is the same element for every row, and another one after there was none", () => {
  const g = new Ground("g"), first = g.draw("a", 0, 29).name;
  assert.equal(g.draw("b", 58, 29).name, first);
  assert.equal(g.draw("b", 88, 29).name, first);
  g.draw(null);
  assert.notEqual(g.draw("b", 88, 29).name, first);
});

test("in a list what is new comes in, what moved goes there, and it takes two drawings", () => {
  const m = new Moves("m"), due = [], cx = { notify() { this.told = (this.told ?? 0) + 1; }, timer: { after: (_ms, f) => due.push(f) } };
  m.look(cx, [["a", 0], ["b", 30]], "x");
  assert.equal(m.ways.size, 0, "the first time all are there");
  m.look(cx, [["new", 0], ["a", 30], ["b", 60]], "x");
  assert.deepEqual([...m.ways.keys()], ["new", "a", "b"]);
  assert.equal(m.ways.get("a").top, -30);
  assert.equal(m.ways.get("new").faint, 0);
  assert.ok(m.waits);
  due.shift()(cx);
  assert.ok(!m.waits && cx.told === 1);
  m.look(cx, [["new", 0], ["a", 30], ["b", 60]], "x");
  assert.equal(due.length, 0, "nothing changed: no further drawing");
  m.look(cx, [["new", 0], ["a, edited", 30], ["b", 60]], "x");
  assert.equal(due.length, 0, "the same thing with another name");
  m.look(cx, [["c", 0], ["d", 30], ["e", 60], ["f", 90]], "y");
  assert.equal(m.ways.size + due.length, 0, "another Space");
  m.look(cx, [["c", 900], ["d", 30], ["e", 60], ["f", 90]], "y");
  assert.equal(m.ways.get("c").faint, 0, "too far to go: it comes in anew");
});

test("a small swing goes where a loop would, in steps, and is drawn only at those", () => {
  const at = (now, ...a) => sway(...a, now);
  assert.equal(at(0, 0.5, -0.5, 2400, 0.25, undefined), 0.5); assert.equal(at(1200, 0.5, -0.5, 2400, 0.25, undefined), -0.5); assert.equal(at(600, 0.5, -0.5, 2400, 0.25, undefined) + 0, 0);
  const all = Array.from({ length: 240 }, (_, i) => at(i * 10, 0.5, -0.5, 2400, 0.25, undefined));
  assert.equal(all.filter((v, i) => i && v !== all[i - 1]).length, 8); // there and back over five places
  // The lids: open nearly always, shut for a moment in the middle.
  const lids = Array.from({ length: 400 }, (_, i) => at(i * 10, -90, 1, 4000, 0.25, 0)), shut = lids.filter((v) => v > 0).length * 10;
  assert.equal(Math.max(...lids), 1); assert.equal(Math.min(...lids), 0); assert.ok(shut > 200 && shut < 320, String(shut));
});
