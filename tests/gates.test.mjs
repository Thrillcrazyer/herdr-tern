import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import * as d from "../mods/tern/gates.js";
import { examine } from "../mods/tern/review.js";

const task = (id, after = []) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" }), reload = (b) => t.parse(t.write(b));
const made = (...ids) => { const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea"); t.applyPlan(b, idea, { summary: "", tasks: ids.map((x) => task(x)) }); return reload(b); };
const at = (b, x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), key = (b, x) => at(b, x).id, go = (b, x, k) => t.move(b, key(b, x), t.laneOf(b, k)), names = (x) => x.map((c) => t.meta(c.text).plain).join();
const okay = (r) => assert.equal(typeof r, "object", r);

test("AND: what is behind it waits for all before it", () => {
  let b = made("A", "B", "C", "D"); const g = d.make(b, at(b, "Idea"), "and"), k = `gate ${g.id}`;
  okay(d.join(b, key(b, "A"), k)); okay(d.join(b, key(b, "B"), k)); okay(d.join(b, k, key(b, "C"))); okay(d.join(b, k, key(b, "D"))); b = reload(b);
  assert.equal(names(t.ready(b)), "A,B"); assert.equal(names(t.waits(b, at(b, "C"))), "A,B"); go(b, "A", "done"); assert.equal(names(t.opened(b, t.link(at(b, "A")).id).agents), "");
  t.setResult(at(b, "A"), "made A"); go(b, "B", "done"); assert.equal(names(t.opened(b, t.link(at(b, "B")).id).agents), "C,D");
  const s = t.order(b, at(b, "C")); assert.match(s, /What its agent said: made A/); assert.ok(!/Decided/.test(s) && !/All of it/.test(s)); assert.ok(!/All of it/.test(t.report(b, { space: "x" }, () => null)));
  const f = t.flow(b); assert.equal(f.nodes.filter((n) => n.type === "option").length, 0); assert.equal(f.lines.filter((l) => l.a.type === "gate" || l.b.type === "gate").length, 4);
  assert.equal(typeof t.choose(b, g.id, 0), "string"); assert.ok(examine(b, at(b, "C")).includes("What came of it: made A"));
});
test("no circle through a gate, no two gates for one block, none right after another", () => {
  const b = made("A", "B", "C"), i = at(b, "Idea"), x = `gate ${d.make(b, i, "and").id}`, y = `gate ${d.make(b, i, "xor").id}`;
  okay(d.join(b, key(b, "A"), x)); okay(d.join(b, x, key(b, "B"))); assert.match(d.join(b, key(b, "B"), x), /circle/); assert.match(d.join(b, x, key(b, "A")), /circle/); assert.match(d.join(b, key(b, "B"), key(b, "A")), /circle/);
  assert.match(d.join(b, y, key(b, "B")), /another XOR/); assert.match(d.join(b, x, y), /block between/); assert.match(d.join(b, x, key(b, "B")), /already/); assert.match(d.join(b, key(b, "A"), x), /already/);
  assert.equal(d.fits(reload(b), y, key(b, "C")), true); assert.equal(d.fits(reload(b), y, key(b, "B")), false); go(b, "C", "doing"); assert.match(d.join(b, y, key(b, "C")), /begun/);
});
test("XOR by hand: blocks become its options, named after them", () => {
  let b = made("A", "B", "C"); const g = d.make(b, at(b, "Idea"), "xor"), k = `gate ${g.id}`, now = () => d.gateAt(b, g.id).g;
  okay(d.join(b, key(b, "A"), k)); okay(d.join(b, k, key(b, "B"))); okay(d.join(b, k, key(b, "C"))); d.addOption(b, g.id, "Leave it"); b = reload(b);
  assert.deepEqual([0, 1, 2].map((n) => t.labelOf(b, now(), n)), ["B", "C", "Leave it"]); go(b, "A", "done"); assert.equal(names(t.ready(b)), "");
  okay(t.take(b, g.id, ["c"])); assert.equal(names(t.ready(b)), "C"); assert.ok(t.fates(b).left(at(b, "B"))); assert.match(t.order(b, at(b, "C")), /Decided: Which one\? C/);
  d.cut(b, `${k} 0`, key(b, "B")); assert.deepEqual([now().options, now().picked, t.link(at(b, "C")).in], [["", "Leave it"], [0], `${g.id}:0`]); // the option of B went with it
  d.nameOption(b, g.id, 0, "Fast"); d.ask(b, g.id, "How?"); b = reload(b); t.remove(b, key(b, "C")); assert.deepEqual([now().question, now().options], ["How?", ["Fast", "Leave it"]]);
  d.cut(b, k, `${k} 0`); assert.deepEqual([now().options, now().picked], [["Leave it"], []]); d.cut(b, key(b, "A"), k); assert.deepEqual(now().after, []); t.ungate(b, g.id); assert.equal(d.gateAt(b, g.id), null);
});
test("a line let go on free ground makes a block there; an AND that goes leaves the order", () => {
  let b = made("A", "B"); const g = d.make(b, at(b, "Idea"), "and"), k = `gate ${g.id}`; okay(d.join(b, k, key(b, "B")));
  const x = d.grown(b, k, false); x.text = "X"; const y = d.grown(b, k, true); y.text = "Y"; b = reload(b); assert.equal(names(t.before(b, at(b, "B"))), "X"); assert.equal(names(t.before(b, at(b, "Y"))), "X");
  t.ungate(b, g.id); assert.equal(names(t.before(b, at(b, "B"))), "X"); const h = d.make(b, at(b, "Idea"), "or"); d.grown(b, `gate ${h.id}`, true).text = "Z"; assert.equal(t.labelOf(b, d.gateAt(b, h.id).g, 0), "Z");
  for (const n of t.flow(reload(b)).nodes) assert.ok(n.w && n.h && n.x >= 0);
});
test("an XOR or OR put into a flow that is there", () => {
  for (const kind of ["xor", "or"]) {
    const line = () => { const b = made("A", "B"); okay(t.connect(b, at(b, "A"), at(b, "B"))); return reload(b); };
    let b = line(), { g } = d.fork(b, kind, at(b, "Idea")); assert.deepEqual(d.gateAt(b, g.id).g.after, [t.link(at(b, "B")).id]); assert.equal(d.gateAt(b, g.id).idea, at(b, "Idea")); // after the last
    b = reload(b); let f = t.flow(b); assert.equal(f.groups.length, 1); assert.equal(f.nodes.filter((n) => n.type === "option").length, 2); assert.equal(f.nodes.filter((n) => n.type === "task").length, 4); assert.equal(names(t.ready(b)), "A");
    b = line(); g = d.fork(b, kind, at(b, "A")).g; assert.deepEqual(d.gateAt(b, g.id).g.after, [t.link(at(b, "A")).id]); // after the open one
    // Between blocks without an idea.
    b = t.parse(t.NEW); t.block(b).text = "One"; t.block(b).text = "Two"; b = reload(b); g = d.fork(b, kind, at(b, "One")).g; b = reload(b); f = t.flow(b);
    assert.equal(b.lanes[t.laneOf(b, "idea")].cards.length, 0); assert.equal(f.groups.length, 1); assert.equal(f.groups[0].idea, null); assert.equal(f.nodes.filter((n) => n.type === "gate").length, 1); assert.equal(f.nodes.filter((n) => n.type === "ref").length, 0);
    okay(d.join(b, `gate ${g.id}`, key(b, "Two"))); assert.equal(t.link(at(b, "Two")).from, null); b = reload(b); assert.equal(d.gateAt(b, g.id).g.options.length, 3);
    // The block it is kept on goes: it stays.
    t.remove(b, d.gateAt(b, g.id).idea.id); b = reload(b); assert.ok(d.gateAt(b, g.id)); assert.equal(t.flow(b).groups.length, 1);
    okay(t.choose(b, g.id, 0) ?? {}); assert.ok(t.flow(reload(b)).nodes.length);
  }
});
