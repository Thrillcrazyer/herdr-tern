import { planIn, readable } from "../mods/tern/bridge/plan.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import * as d from "../mods/tern/gates.js";
import { decisionIn, weigh } from "../mods/tern/judge.js";

const task = (id, after = []) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" }), reload = (b) => t.parse(t.write(b));
const made = (...tasks) => { const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea"); t.applyPlan(b, idea, { summary: "", tasks: tasks.map((x) => (Array.isArray(x) ? task(...x) : task(x))) }); return reload(b); };
const at = (b, x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), names = (x) => x.map((c) => t.meta(c.text).plain).join(), stage = (b, x) => t.kindOf(b.lanes.find((l) => l.cards.includes(at(b, x))));
const go = (b, x, k, did = `did ${x}`) => { t.setLink(at(b, x), { run: `r-${x}`, stale: false }); t.setResult(at(b, x), did); t.move(b, at(b, x).id, t.laneOf(b, k)); };
const okay = (r) => assert.equal(typeof r, "object", String(r)), g = (b, id) => d.gateAt(b, id).g;
/** Nothing on another, lines level or upright and over no node. */
const sound = (f) => {
  for (const [i, a] of f.nodes.entries()) { assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= f.width && a.y + a.h <= f.height); for (const b of f.nodes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, "two nodes on one place"); }
  for (const { points } of f.lines) for (let i = 1; i < points.length; i++) { const [[p, q], [u, v]] = [points[i - 1], points[i]]; assert.ok(p === u || q === v, JSON.stringify(points)); assert.ok(Math.min(p, u, q, v) >= 0); for (const n of f.nodes) assert.ok(!(Math.max(p, u) > n.x && Math.min(p, u) < n.x + n.w && Math.max(q, v) > n.y && Math.min(q, v) < n.y + n.h), "over a node"); }
};

test("while: its blocks are done, then it is asked: again with a yes, on with a no", () => {
  let b = made("A", ["Fix", ["A"]], ["Ship", ["Fix"]], "Check"); const id = d.fork(b, "while", at(b, "Fix")).g.id, k = `gate ${id}`; b = reload(b);
  assert.deepEqual([t.link(at(b, "Fix")).in, t.link(at(b, "Ship")).in, names(t.before(b, at(b, "Fix")))], [`${id}:0`, `${id}:1`, "A"]); okay(d.join(b, at(b, "Fix").id, at(b, "Check").id)); d.judge(b, id, { say: "Run the tests. | <yes> -- while one fails", max: 2 }); b = reload(b);
  assert.deepEqual([g(b, id).say, g(b, id).ai, g(b, id).picked], ["Run the tests. | <yes> -- while one fails", true, [0]]); assert.equal(names(t.bodyOf(b, g(b, id))), "Fix,Check"); assert.match(d.join(b, at(b, "Check").id, k), /in the loop already/); assert.match(d.join(b, at(b, "Ship").id, k), /after the loop/); assert.match(String(d.join(b, at(b, "Ship").id, at(b, "Fix").id)), /circle/);
  let f = t.flow(b); sound(f); const x = (n) => (typeof n === "string" ? f.nodes.find((y) => y.card && t.meta(y.card.text).plain === n) : f.nodes.find((y) => y.type === "gate")).x; assert.ok(x("Fix") < x("Check") && x("Check") < x() && x() < x("Ship")); const back = f.lines.find((l) => l.back); assert.equal(back.a.type, "gate"); assert.equal(back.b.card, at(b, "Fix"));
  assert.equal(names(t.ready(b)), "A"); go(b, "A", "done"); t.rounds(b); assert.equal(names(t.ready(b)), "Fix"); assert.equal(t.due(b).length, 0); assert.match(t.order(b, at(b, "Fix")), /now in round 1/); // done once before anybody is asked
  for (let n = 1; n <= 2; n++) {
    go(b, "Fix", "done"); t.rounds(b); assert.deepEqual(g(b, id).picked, [0]); go(b, "Check", "done", `result ${n}`); t.rounds(b); b = reload(b); assert.deepEqual([g(b, id).picked, g(b, id).round], [[], n]); assert.equal(t.due(b).length, 1); assert.equal(t.still(b), false); assert.ok(t.fates(b).open(at(b, "Ship"))); assert.equal(names(t.ready(b)), "");
    assert.match(weigh(b, g(b, id)), new RegExp(`${n} times?, of 2 at most[^]*result ${n}[^]*\\[\\[decide <number>`)); if (n === 2) break;
    okay(t.decide(b, id, [0], "one fails")); b = reload(b); assert.equal(names(t.ready(b)), "Fix"); assert.ok(!t.fates(b).left(at(b, "Ship"))); assert.ok(t.link(at(b, "Fix")).redo); assert.match(t.redone(b, at(b, "Fix")), /round 2[^]*one fails[^]*Round 2: /); assert.match(t.order(b, at(b, "Check")), /round 2[^]*What came of the last round:/);
  }
  assert.match(t.decide(b, id, [0], "more"), /went round 2 times/); assert.equal(t.flow(b).groups[0].over, false); okay(t.decide(b, id, [1], "all pass")); b = reload(b); assert.equal(names(t.ready(b)), "Ship"); assert.match(t.order(b, at(b, "Ship")), /all pass/); assert.equal(stage(b, "Fix"), "done");
  t.ungate(b, id); assert.equal(names(t.before(b, at(b, "Ship"))), "Check");
});
test("while: ended by a person, choices and loops in it are made anew, and it goes with a way that isn't taken", () => {
  let b = made("Fix", "X", "Y", "End"); const w = d.make(b, at(b, "Idea"), "while").id, k = `gate ${w}`; okay(d.join(b, at(b, "Fix").id, k)); okay(d.join(b, k, at(b, "End").id)); const o = d.make(b, at(b, "Idea"), "xor").id; okay(d.join(b, at(b, "Fix").id, `gate ${o}`)); for (const x of ["X", "Y"]) okay(d.join(b, `gate ${o}`, at(b, x).id)); b = reload(b); sound(t.flow(b));
  assert.match(t.choose(b, w, 0), /already/); const no = reload(b); okay(t.choose(no, w, 1)); assert.ok(["Fix", "X", "Y"].every((x) => t.fates(no).left(at(no, x)))); assert.equal(names(t.ready(no)), "End"); assert.ok(t.mute(g(b, w)));
  go(b, "Fix", "doing"); assert.match(t.choose(b, w, 1), /under way/); go(b, "Fix", "done"); t.rounds(b); assert.deepEqual(g(b, w).picked, [0]); okay(t.choose(b, o, 0)); go(b, "X", "done"); t.rounds(b); assert.equal(g(b, w).round, 1); assert.equal(t.due(b).length, 0); okay(t.choose(b, w, 0)); assert.deepEqual(g(b, o).picked, []); assert.equal(stage(b, "X"), "todo"); sound(t.flow(reload(b)));
  // Behind an answer that isn't taken.
  b = made("Q", "L", "After", "Other"); const i = d.make(b, at(b, "Idea"), "xor").id; okay(d.join(b, at(b, "Q").id, `gate ${i}`)); okay(d.join(b, `gate ${i}`, at(b, "L").id)); okay(d.join(b, `gate ${i}`, at(b, "Other").id)); const m = t.block(b, { after: at(b, "L") }); m.text = "M"; b = reload(b); const l = d.fork(b, "while", at(b, "M")).g.id; okay(d.join(b, `gate ${l}`, at(b, "After").id)); b = reload(b); sound(t.flow(b));
  go(b, "Q", "done"); okay(t.choose(b, i, 1)); const f = t.fates(b); assert.ok(["L", "M", "After"].every((x) => f.left(at(b, x)))); assert.ok(f.gone(g(b, l))); go(b, "Other", "done"); assert.equal(t.flow(b).groups[0].over, true);
});
test("while: lines, blocks and deleting, and one from before", () => {
  let b = made("A", ["B", ["A"]], ["C", ["B"]]); const id = d.fork(b, "while", at(b, "B")).g.id, k = `gate ${id}`; b = reload(b); okay(d.join(b, at(b, "A").id, k)); assert.equal(names(t.bodyOf(b, g(b, id))).split(",").sort().join(), "A,B"); sound(t.flow(b)); assert.equal(t.flow(b).lines.filter((l) => l.back).length, 1); assert.equal(t.meta(t.flow(b).lines.find((l) => l.back).b.card.text).plain, "A");
  const n = d.grown(b, k, false); n.text = "N"; b = reload(b); assert.equal(names(t.before(b, at(b, "N"))), "B"); assert.equal(names(t.bodyOf(b, g(b, id))).split(",").sort().join(), "A,B,N"); const e = d.grown(b, k, true); assert.equal(t.link(e).in, `${id}:1`); b = reload(b);
  t.remove(b, at(b, "A").id); b = reload(b); t.remove(b, at(b, "B").id); b = reload(b); assert.equal(names(t.bodyOf(b, g(b, id))), "N"); sound(t.flow(b)); okay(d.cut(b, at(b, "N").id, k)); assert.equal(t.bodyOf(b, g(b, id)).length, 0); sound(t.flow(reload(b)));
  // Two in one another: what follows a block that has its own question gets a block between.
  b = made("A", ["B", ["A"]]); const one = d.fork(b, "while", at(b, "A")).g.id; b = reload(b); okay(d.fork(b, "while", at(b, "A"))); b = reload(b); assert.equal(t.bodyOf(b, g(b, one)).length, 2); sound(t.flow(b));
  // It used to be asked first: `after` was what led to it.
  b = t.whole(t.parse("## Idea\n- [ ] I\n  <!-- flow id=i -->\n  <!-- gate id=w kind=while after=a picked= ai=1 | Go round again? || Yes || No -->\n## Todo\n- [ ] A\n  <!-- flow id=a from=i -->\n- [ ] B\n  <!-- flow id=b from=i in=w:0 -->\n")); assert.deepEqual(g(b, "w").picked, [0]); sound(t.flow(b)); assert.equal(names(t.ready(b)), "A"); assert.equal(names(t.waits(b, at(b, "B"))), "A"); go(b, "A", "done"); assert.equal(names(t.ready(b)), "B");
});
test("best of: the open block is tried several times, the best is taken, and what comes after goes on with it", () => {
  let b = made("A", ["Build", ["A"]], ["Next", ["Build"]]); t.setNotes(at(b, "Build"), "the details"); const r = d.fork(b, "best", at(b, "Build")); okay(r); const id = r.g.id; b = reload(b);
  let all = d.tries(b, g(b, id)); assert.equal(names(all), "Build,Build,Build"); assert.ok(all.every((c) => t.notes(c) === "the details")); assert.equal(t.link(at(b, "Next")).in, `${id}:0`); assert.equal(names(t.before(b, all[2])), "A"); sound(t.flow(b));
  d.many(b, id, 5); b = reload(b); assert.equal(g(b, id).after.length, 5); d.many(b, id, 3); b = reload(b); assert.equal(g(b, id).after.length, 3); d.task(b, id, "Make it\nfast"); b = reload(b); all = d.tries(b, g(b, id)); assert.equal(names(all), "Make it,Make it,Make it"); assert.equal(t.notes(all[1]), "fast");
  go(b, "A", "done"); assert.equal(t.ready(b).length, 3); assert.match(t.order(b, all[0]), /one of 3 agents[^]*try-/); assert.ok(!/Other steps[^]*Make it/.test(t.order(b, all[0])));
  all.forEach((c, n) => { t.setLink(c, { run: `r${n}`, ...(n ? { copy: { at: `/c${n}`, root: "/r", base: "abc", branch: `todo/${n}` } } : {}) }); t.setResult(c, `way ${n}`); t.move(b, c.id, t.laneOf(b, n < 2 ? "review" : "doing")); });
  assert.equal(t.asking(b).length, 0); assert.match(t.win(b, id, 0), /still at work/); assert.equal(t.waiting(b).good.length, 0); t.move(b, all[2].id, t.laneOf(b, "review")); b = reload(b); all = d.tries(b, g(b, id));
  assert.ok(all.every((c) => t.nextCheck(b, c) === null)); assert.equal(t.due(b).length, 1); assert.equal(t.still(b), false); assert.match(weigh(b, g(b, id)), /`git diff abc todo\/1`[^]*way 1/);
  okay(t.decide(b, id, [1], "shorter")); b = reload(b); all = d.tries(b, g(b, id)); const f = t.fates(b); assert.deepEqual(all.map((c) => f.left(c)), [true, false, true]); assert.equal(names(t.waiting(b).good), "Make it"); assert.equal(names(t.ready(b)), "");
  t.setLink(all[1], { look: "0" }); assert.equal(t.nextCheck(b, all[1]), "finish"); t.move(b, all[1].id, t.laneOf(b, "done")); assert.equal(names(t.ready(b)), "Next"); const s = t.order(b, at(b, "Next")); assert.match(s, /way 1/); assert.ok(!/way 0|way 2/.test(s)); assert.match(s, /shorter/); assert.match(String(t.win(b, id, 0)), /already/); sound(t.flow(reload(b)));
});
test("best of in a loop: the tries begin anew each round; and without an idea", () => {
  let b = made("A"); const w = d.make(b, at(b, "Idea"), "while").id; okay(d.join(b, at(b, "A").id, `gate ${w}`)); const id = d.fork(b, "best", at(b, "A")).g.id; b = reload(b); let all = d.tries(b, g(b, id)); assert.equal(t.bodyOf(b, g(b, w)).length, 3);
  all.forEach((c, n) => { t.setLink(c, { run: `r${n}`, copy: { at: "/c", root: "/r", base: "a", branch: "b" } }); t.setResult(c, "x"); t.move(b, c.id, t.laneOf(b, "review")); }); okay(t.win(b, id, 2)); t.move(b, all[2].id, t.laneOf(b, "done")); t.rounds(b); assert.equal(g(b, w).round, 1); sound(t.flow(b));
  okay(t.choose(b, w, 0)); b = reload(b); all = d.tries(b, g(b, id)); assert.equal(t.ready(b).length, 3); assert.ok(all.every((c) => !t.link(c).lost && !t.link(c).run && !t.link(c).copy)); assert.deepEqual([g(b, id).picked, g(b, id).won], [[], undefined]);
  for (const kind of ["best", "while"]) { b = t.parse(t.NEW); t.block(b).text = "One"; b = reload(b); okay(d.fork(b, kind, at(b, "One"))); b = reload(b); const f = t.flow(b); sound(f); assert.equal(f.groups.length, 1); assert.equal(f.groups[0].idea, null); }
});
test("an AND that an agent checks", () => {
  const b = made("A", "B"), id = d.make(b, at(b, "Idea"), "and").id, k = `gate ${id}`; okay(d.join(b, at(b, "A").id, k)); okay(d.join(b, k, at(b, "B").id)); d.judge(b, id, { say: "Is it right?" }); assert.deepEqual(g(b, id).picked, []); go(b, "A", "done"); assert.equal(names(t.ready(b)), ""); assert.equal(t.due(b).length, 1);
  okay(t.decide(b, id, [0], "right")); assert.equal(names(t.ready(b)), "B"); assert.match(t.order(b, at(b, "B")), /checked: right/); d.judge(b, id, { ai: false }); assert.deepEqual(g(b, id).picked, [0]);
});
test("what the agent decided is read off its screen, not what it was told", () => {
  const b = made("A"), id = d.fork(b, "or", at(b, "A")).g.id; assert.equal(decisionIn(weigh(b, g(b, id))), null);
  assert.deepEqual(decisionIn("x\n[[decide 1, 3: because\n  it is so]]"), { take: [0, 2], text: "because it is so" }); assert.deepEqual(decisionIn("[[decide ask: Which budget?]]"), { ask: true, text: "Which budget?" }); assert.equal(decisionIn("nothing"), null);
});
test("the flowchart in little room: loops go back, nothing covers anything", () => {
  const b = made("A", ["B", ["A"]], ["C", ["B"]], ["D", ["B"]], "E", "F"); const w = d.make(b, at(b, "Idea"), "while").id, k = `gate ${w}`; okay(d.join(b, at(b, "B").id, k)); okay(d.join(b, k, at(b, "E").id)); const x = d.fork(b, "while", at(b, "C")).g.id; assert.equal(t.bodyOf(b, g(b, w)).length, 3); okay(d.join(b, `gate ${x}`, at(b, "F").id)); d.fork(b, "best", at(b, "D"));
  for (let room = 3200; room > 220; room -= 41) { const f = t.flow(b, undefined, room); sound(f); assert.ok(f.lines.some((l) => l.back)); if (room > 400) assert.ok(f.width <= room, `${f.width} in ${room}`); }
});
test("while: the block after the best of is done again and again", () => {
  let b = made("A", ["Fix", ["A"]], ["Ship", ["Fix"]]); const o = d.fork(b, "best", at(b, "A")).g.id; b = reload(b); const w = d.fork(b, "while", at(b, "Fix")).g.id; d.judge(b, w, { say: "Run it." }); b = reload(b);
  assert.deepEqual([t.link(at(b, "Fix")).in, t.link(at(b, "Fix")).loop, t.link(at(b, "Ship")).in, names(t.bodyOf(b, g(b, w)))], [`${o}:0`, w, `${w}:1`, "Fix"]); let f = t.flow(b); sound(f); assert.equal(f.lines.filter((l) => l.back).length, 1); assert.equal(f.nodes.filter((n) => n.type === "task").length, 5);
  for (const c of d.tries(b, g(b, o))) { t.setResult(c, "made"); t.move(b, c.id, t.laneOf(b, "review")); } assert.equal(names(t.ready(b)), ""); okay(t.decide(b, o, [0], "it is")); b = reload(b); t.move(b, d.tries(b, g(b, o))[0].id, t.laneOf(b, "done")); t.rounds(b); assert.equal(names(t.ready(b)), "Fix");
  go(b, "Fix", "done"); t.rounds(b); assert.equal(g(b, w).round, 1); assert.equal(t.due(b).length, 1); okay(t.decide(b, w, [0], "more")); assert.equal(names(t.ready(b)), "Fix"); go(b, "Fix", "done"); t.rounds(b); okay(t.decide(b, w, [1], "good")); assert.equal(names(t.ready(b)), "Ship"); assert.ok(!t.fates(b).left(at(b, "Fix")));
  // Lines: away from the best it stays in the loop, away from the loop it stays behind the best, and both come back.
  b = made("A", ["Fix", ["A"]]); const p = d.fork(b, "best", at(b, "A")).g.id, q = d.fork(b, "while", at(b, "Fix")).g.id; okay(d.cut(b, `gate ${p}`, at(b, "Fix").id)); assert.deepEqual([t.link(at(b, "Fix")).in, t.link(at(b, "Fix")).loop], [`${q}:0`, null]); okay(d.join(b, `gate ${p}`, at(b, "Fix").id)); assert.deepEqual([t.link(at(b, "Fix")).in, t.link(at(b, "Fix")).loop], [`${p}:0`, q]);
  okay(d.cut(b, at(b, "Fix").id, `gate ${q}`)); assert.equal(t.link(at(b, "Fix")).loop, null); okay(d.join(b, at(b, "Fix").id, `gate ${q}`)); assert.equal(t.link(at(b, "Fix")).loop, q); const no = reload(b); okay(t.choose(no, q, 1)); assert.ok(t.fates(no).left(at(no, "Fix"))); t.ungate(b, q); assert.equal(t.link(at(b, "Fix")).loop, null); sound(t.flow(reload(b)));
  // What follows an inner loop is in the outer one.
  b = made("A", ["B", ["A"]], ["C", ["B"]]); const y = d.make(b, at(b, "Idea"), "while").id; okay(d.join(b, at(b, "A").id, `gate ${y}`)); okay(d.fork(b, "while", at(b, "B"))); b = reload(b); assert.equal(names(t.bodyOf(b, g(b, y))).split(",").sort().join(), "A,B,C"); sound(t.flow(b));
});
test("an idea's plan can try, loop, check and decide", () => {
  const task = (id, after = [], more = {}) => ({ id, title: id.toUpperCase(), after, notes: "n", ...more }), text = "```tern-plan\n" + JSON.stringify({ summary: "S", tasks: [task("a"), task("b", ["a"], { tries: 3, best: "Look at both" }), task("c", ["b"]), task("d", ["c"]), task("e", ["c"]), task("f"), task("g")], loops: [{ tasks: ["c", "zz"], question: "Is one failing?", by: "npm test", max: 3 }],
    choices: [{ kind: "and", question: "Do they fit?", by: "Run both", after: ["d", "e"], options: [{ label: "All", tasks: ["f"] }] }, { kind: "xor", question: "Slow?", by: "Measure", after: ["f"], options: [{ label: "Yes", tasks: ["g"] }, { label: "No" }] }] }) + "\n```", p = planIn(text);
  assert.match(readable(text), /B \(3 tries[^]*Checked first[^]*Again and again:\*\* 3, as long as: Is one failing/); let b = made(); t.applyPlan(b, at(b, "Idea"), p); b = reload(b); sound(t.flow(b)); const of = (kind) => t.cardsOf(b).flatMap(t.gates).find((x) => x.kind === kind), bs = () => t.cardsOf(b).filter((c) => t.meta(c.text).plain === "B");
  assert.equal(bs().length, 3); assert.deepEqual([of("best").say, of("while").say, of("while").max, of("and").say, of("xor").say, of("and").picked], ["Look at both", "npm test", 3, "Run both", "Measure", []]); assert.equal(t.cardsOf(b).length, 10); assert.deepEqual([t.link(at(b, "C")).in, t.link(at(b, "C")).loop, t.link(at(b, "D")).in, t.link(at(b, "E")).in], [`${of("best").id}:0`, of("while").id, `${of("while").id}:1`, `${of("while").id}:1`]);
  go(b, "A", "done"); assert.equal(names(t.ready(b)), "B,B,B"); for (const c of bs()) { t.setResult(c, "made"); t.move(b, c.id, t.laneOf(b, "review")); } okay(t.decide(b, of("best").id, [1], "it is")); t.move(b, bs().find((c) => t.link(c).id === of("best").won).id, t.laneOf(b, "done")); t.rounds(b); assert.equal(names(t.ready(b)), "C"); go(b, "C", "done"); t.rounds(b); assert.equal(t.due(b)[0].kind, "while"); okay(t.decide(b, of("while").id, [1], "ok"));
  assert.equal(names(t.ready(b)), "D,E"); go(b, "D", "done"); go(b, "E", "done"); t.rounds(b); assert.equal(t.due(b)[0].kind, "and"); okay(t.decide(b, of("and").id, [0], "fits")); go(b, "F", "done"); t.rounds(b); assert.equal(t.due(b)[0].kind, "xor"); okay(t.decide(b, of("xor").id, [1], "fast")); assert.ok(t.still(b));
});
test("a question right after a loop or tries: the block between is no work", () => {
  let b = made(); const p = planIn("```tern-plan\n" + JSON.stringify({ tasks: [{ id: "a", title: "A", tries: 2 }, { id: "b", title: "B", after: ["a"] }, { id: "x", title: "X" }, { id: "y", title: "Y", after: ["x"] }], loops: [{ tasks: ["a", "b"], question: "More?", by: "z" }], choices: [{ kind: "xor", question: "Go?", after: ["b"], options: [{ label: "1", tasks: ["x"] }, { label: "2" }] }] }) + "\n```"); t.applyPlan(b, at(b, "Idea"), p); b = reload(b); sound(t.flow(b));
  const w = t.cardsOf(b).flatMap(t.gates).find((x) => x.kind === "while"), o = t.cardsOf(b).flatMap(t.gates).find((x) => x.kind === "best"), as = t.cardsOf(b).filter((c) => t.meta(c.text).plain === "A"); assert.equal(names(t.bodyOf(b, w)).split(",").sort().join(), "A,A,B"); for (const c of as) { t.setResult(c, "made"); t.move(b, c.id, t.laneOf(b, "review")); } okay(t.decide(b, o.id, [0], "k")); t.move(b, as[0].id, t.laneOf(b, "done")); t.rounds(b); go(b, "B", "done"); t.rounds(b); assert.equal(g(b, w.id).round, 1);
  okay(t.decide(b, w.id, [1], "all good")); t.rounds(b); assert.equal(stage(b, "Go on after the loop"), "done"); assert.match(t.resultOf(at(b, "Go on after the loop")), /all good/); assert.equal(t.asking(b)[0].question, "Go?"); assert.ok(t.beyond(b, w.id).size === 2);
});
test("while: the last thing in a process, after the best of, is asked too", () => {
  let b = made(["A"], ["Fix", ["A"]]); const o = d.fork(b, "best", at(b, "A")).g.id, w = d.fork(b, "while", at(b, "Fix")).g.id; d.judge(b, w, { say: "Run it." }); b = reload(b); for (const c of d.tries(b, g(b, o))) { t.setResult(c, "made"); t.move(b, c.id, t.laneOf(b, "review")); } okay(t.decide(b, o, [0], "it is")); t.move(b, d.tries(b, g(b, o))[0].id, t.laneOf(b, "done")); go(b, "Fix", "done"); t.rounds(b); assert.equal(names(t.ready(b)), ""); assert.deepEqual(t.due(b).map((x) => x.id), [w]); assert.equal(t.still(b), false);
});
