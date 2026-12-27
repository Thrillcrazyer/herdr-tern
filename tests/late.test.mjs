// A block or a line where what comes next was begun already.
import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import * as d from "../mods/tern/gates.js";

const task = (id, after = []) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" }), title = (c) => t.meta(c.text).plain, names = (l) => l.map(title).join();
function made(...list) { const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea"); t.applyPlan(b, idea, { summary: "", tasks: list.map(([x, ...a]) => task(x, a)) }); return world(t.parse(t.write(b))); }
function world(b) {
  const w = { b, at: (x) => t.cardsOf(w.b).find((c) => title(c) === x), kind: (x) => t.kindOf(w.b.lanes[t.find(w.b, w.at(x).id).lane]), pre: (x) => names(t.before(w.b, w.at(x))),
    // As the board does it for every change.
    do: (f) => { const was = t.parse(t.write(w.b)), r = f(w.b); t.age(w.b, was); w.b = t.parse(t.write(w.b)); return r; },
    go: (x, k) => w.do((b) => t.move(b, w.at(x).id, t.laneOf(b, k))), old: () => names(t.cardsOf(w.b).filter((c) => t.link(c).old)), ready: () => names(t.ready(w.b)),
    add: (o, n = "X") => w.do((b) => { const c = t.block(b, o); c.text = n; return c; }) };
  return w;
}
const chain = (...k) => { const w = made(["A"], ["B", "A"], ["C", "B"]); k.forEach((x, i) => w.go("ABC"[i], x)); return w; };

test("a block before one that was begun: it follows that one, and what is still to do waits for it", () => {
  for (const k of ["done", "review", "doing"]) {
    const w = chain("done", k); w.add({ after: w.at("A") });
    assert.deepEqual(t.late(w.b, w.at("X"), w.at("B")), { follow: true, redo: true }, k);
    w.do((b) => t.follow(b, w.at("X"), w.at("B"))); assert.deepEqual([w.pre("B"), w.pre("X"), w.pre("C")], ["A", "B", "X"], k); assert.equal(w.kind("B"), k); assert.equal(w.ready(), k === "done" ? "X" : ""); assert.equal(w.old(), "");
  }
  const w = chain("done", "done", "done"); w.add({ idea: w.at("Idea") }); w.do((b) => t.follow(b, w.at("X"), w.at("B"))); assert.deepEqual([w.pre("X"), w.pre("C")], ["B", "B"]); // C was made already
});
test("it takes the place before an XOR and in a process too", () => {
  const w = made(["A"], ["B", "A"], ["C"], ["D"]); let g; w.do((b) => { g = d.make(b, w.at("Idea"), "xor"); d.join(b, w.at("B").id, `gate ${g.id}`); d.join(b, `gate ${g.id}`, w.at("C").id); d.join(b, `gate ${g.id}`, w.at("D").id); });
  w.go("A", "done"); w.go("B", "done"); w.add({}); assert.equal(t.link(w.at("X")).from, null); w.do((b) => t.follow(b, w.at("X"), w.at("B")));
  assert.deepEqual([w.pre("C"), w.pre("D"), w.pre("X")], ["X", "X", "B"]); assert.equal(t.link(w.at("X")).from, t.link(w.at("Idea")).id);
  w.do((b) => t.choose(b, g.id, 0)); assert.equal(w.ready(), "X"); w.go("X", "done"); assert.equal(w.ready(), "C"); w.go("C", "doing");
  assert.match(d.join(w.b, w.at("A").id, `gate ${g.id}`), /begun already/); assert.match(d.cut(w.b, w.at("X").id, `gate ${g.id}`), /begun already/); assert.match(d.cut(w.b, `gate ${g.id} 0`, w.at("C").id), /begun already/); assert.equal(typeof d.cut(w.b, `gate ${g.id} 1`, w.at("D").id), "object");
});
test("doing it again: it waits for the new one, and what was made from it has to be looked at", () => {
  const w = chain("done", "done", "done"); w.do((b) => t.setResult(w.at("B"), "b.js")); w.add({ after: w.at("A") }); w.do((b) => t.setLink(w.at("B"), { run: "x1" })); w.do((b) => t.redo(b, w.at("B"), w.at("X")));
  assert.deepEqual([w.kind("B"), w.pre("B"), w.old(), w.ready(), t.resultOf(w.at("B")), t.link(w.at("B")).run], ["todo", "A,X", "C", "X", "b.js", "x1"]); assert.equal(t.flow(w.b).groups[0].over, false);
  w.do((b) => t.setResult(w.at("X"), "x.js")); w.go("X", "done"); assert.equal(w.ready(), "B"); assert.match(t.redone(w.b, w.at("B"), ["q.js"]), /- X: x\.js[^]*markers in: q\.js/);
  assert.equal(names(t.waiting(w.b).stuck), ""); w.do(() => t.setLink(w.at("B"), { redo: false })); w.go("B", "done"); assert.equal(names(t.waiting(w.b).stuck), "C"); // only when all before it is settled
});
test("a finished one that is opened again: what is after it doesn't start by itself until the person says it holds", () => {
  const w = made(["A"], ["B", "A"], ["C", "B"], ["D", "C"], ["E"]); for (const x of "ABC") w.go(x, "done"); assert.equal(w.ready(), "D,E"); w.go("A", "doing"); assert.equal(w.old(), "B,C"); assert.equal(w.ready(), "E"); assert.equal(names(t.waiting(w.b).stuck), "");
  assert.match(t.report(w.b, { space: "S" }, () => null), /has changed since/); w.go("A", "done"); assert.equal(names(t.waiting(w.b).stuck).length, 3); assert.equal(names(t.shaky(w.b, w.at("D"))), "C"); assert.equal(t.opened(w.b, t.link(w.at("C")).id).agents.length, 0);
  w.do(() => t.setLink(w.at("C"), { old: false })); assert.equal(w.ready(), "D,E"); assert.equal(w.old(), "B");
  const r = chain("done", "review"); r.do(() => t.setLink(t.setResult(r.at("B"), "b"), { look: "0", ai: "0", run: "x" })); assert.equal(t.nextCheck(r.b, r.at("B")), "finish"); r.go("A", "doing"); assert.equal(t.nextCheck(r.b, r.at("B")), null);
});
test("what isn't about that: circles, what is joined already, ideas; and lines of what was done stay", () => {
  const w = chain("done", "done"); assert.equal(t.late(w.b, w.at("A"), w.at("B")), null); assert.equal(t.late(w.b, w.at("C"), w.at("B")), null); assert.equal(t.late(w.b, w.at("Idea"), w.at("B")), null); assert.equal(t.late(w.b, w.at("B"), w.at("B")), null);
  w.add({ idea: w.at("Idea") }); assert.equal(t.late(w.b, w.at("X"), w.at("C")), null); assert.match(d.cut(w.b, w.at("A").id, w.at("B").id), /begun already/); assert.equal(w.pre("B"), "A"); assert.equal(d.cut(w.b, w.at("B").id, w.at("C").id), w.at("C"));
  w.go("X", "done"); assert.deepEqual(t.late(w.b, w.at("X"), w.at("B")), { follow: false, redo: true });
});
