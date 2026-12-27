// Whole processes deleted at once.
import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import * as d from "../mods/tern/gates.js";

const task = (id, after = []) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" }), title = (c) => t.meta(c.text).plain;
const again = (b) => t.parse(t.write(b)), all = (b) => t.cardsOf(b).map(title).sort().join(), at = (b, x) => t.cardsOf(b).find((c) => title(c) === x);
const names = (list) => list.flatMap((p) => [p.idea, ...p.parts]).filter(Boolean).map(t.nameOf);
function board() {
  let b = t.parse(t.NEW); const one = t.add(b, 0, "One"), two = t.add(b, 0, "Two"); t.add(b, 0, "Later");
  t.applyPlan(b, one, { summary: "", tasks: [task("A"), task("B", ["A"])] }); t.applyPlan(b, two, { summary: "", tasks: [task("C"), task("D", ["C"])] });
  t.block(b, {}).text = "Loose"; b = again(b); const g = d.make(b, at(b, "One"), "while"); d.join(b, at(b, "B").id, `gate ${g.id}`);
  t.move(b, at(b, "A").id, t.laneOf(b, "done")); t.move(b, at(b, "C").id, t.laneOf(b, "doing"));
  return again(b);
}
test("all processes go, in every lane, and those without an idea; an idea not planned yet stays", () => {
  const b = board(); assert.equal(t.processesOf(b).length, 3);
  t.wipe(b, names(t.processesOf(b))); assert.equal(all(again(b)), "Later"); assert.equal(t.processesOf(again(b)).length, 0);
});
test("one process goes, and nothing left waits for it or hangs on its questions", () => {
  const b = board(), a = t.link(at(b, "B")).id, g = t.gates(at(b, "One"))[0].id;
  t.setLink(at(b, "D"), { after: [a, t.link(at(b, "C")).id], near: [a], in: `${g}:1` }); t.setLink(at(b, "Later"), { into: t.link(at(b, "One")).id });
  const h = d.make(b, at(b, "Two"), "xor"); t.setGates(at(b, "Two"), t.gates(at(b, "Two")).map((x) => (x.id === h.id ? { ...x, after: [a] } : x)));
  t.wipe(b, names(t.processesOf(b).filter((p) => p.idea && title(p.idea) === "One")));
  const c = again(b); assert.equal(all(c), "C,D,Later,Loose,Two");
  assert.deepEqual([t.link(at(c, "D")).after, t.link(at(c, "D")).near, t.link(at(c, "D")).in, t.link(at(c, "Later")).into], [[t.link(at(c, "C")).id], [], null, null]);
  assert.deepEqual(t.gates(at(c, "Two")).find((x) => x.id === h.id).after, []);
});
test("a process made after it was asked stays", () => {
  const b = board(), list = names(t.processesOf(b)), n = t.add(b, 0, "New"); t.applyPlan(b, n, { summary: "", tasks: [task("N")] });
  t.wipe(b, list); assert.equal(all(again(b)), "Later,N,New");
});
