import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import { examine, verdictIn } from "../mods/tern/review.js";
import { phaseOf } from "../mods/tern/flowlog.js";

const task = (id, after = []) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" });
const made = () => { const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea"); t.applyPlan(b, idea, { summary: "Goal", tasks: [task("A"), task("B", ["A"]), task("C", ["B"])] }); return reload(b); };
const at = (b, x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), reload = (b) => t.parse(t.write(b)), go = (b, x, k) => t.move(b, at(b, x).id, t.laneOf(b, k));

test("who looks at it: the card's own word, or that of its process", () => {
  let b = made(); const is = (x) => { const c = t.checks(b, at(b, x)); return `${c.me ? "me" : ""}${c.ai ? "ai" : ""}`; };
  assert.equal(is("A"), "meai"); t.setLink(at(b, "Idea"), { look: "0" }); t.setLink(at(b, "B"), { look: "1", ai: "0" }); b = reload(b);
  assert.deepEqual([is("A"), is("B"), is("Idea")], ["ai", "me", "ai"]);
});
test("what is next in Review", () => {
  const b = made(), a = at(b, "A"), next = () => t.nextCheck(b, a); go(b, "A", "review");
  assert.equal(next(), null); // it never said that it is done
  t.tell(b, a, "made it"); assert.equal(next(), "review"); t.setLink(a, { rs: "on" }); assert.equal(next(), "hear"); assert.equal(phaseOf(b, b.lanes[t.laneOf(b, "review")], a, "idle"), "checking");
  t.setLink(a, { rs: "ok" }); assert.equal(next(), null); t.setLink(at(b, "Idea"), { look: "0" }); assert.equal(next(), "finish"); t.setLink(a, { rs: "held" }); assert.equal(next(), null);
  t.setLink(a, { rs: null, stale: true }); assert.equal(next(), null); assert.equal(t.tell(b, a, "made it"), null); assert.equal(next(), null); t.tell(b, a, "fixed it"); assert.equal(next(), "review"); // after a fix the old word doesn't count
  t.setLink(a, { ai: "0" }); assert.equal(next(), "finish"); t.setLink(a, { rs: "on" }); assert.equal(next(), "cancel");
});
test("the reviewer is told the whole, and its verdict is read", () => {
  const b = made(), a = at(b, "A"); t.setResult(a, "Changed x.js"); t.setReview(a, "x.js: --> breaks"); go(b, "A", "review");
  const s = examine(b, a); for (const x of ["Changed x.js", "Goal", "[the one to review]", "- B (@", "after A", "x.js: --› breaks", "git diff"]) assert.ok(s.includes(x), x); assert.ok(!s.includes("<!--"));
  assert.equal(verdictIn(s), null); assert.deepEqual(t.foundIn(s), []);
  assert.deepEqual(verdictIn("[[review fix: old]]\n● [[review ok: all\n  good]] "), { is: "ok", text: "all good" }); assert.equal(verdictIn("[[review maybe: x]]"), null);
  assert.equal(t.reviewOf(at(reload(b), "A")), "x.js: --› breaks"); assert.equal(t.notes(a), "");
  t.setLink(a, { copy: { at: "/c", root: "/r", sub: "", branch: "b", base: "abc1" } }); assert.match(examine(b, a), /git diff abc1/);
});
test("what agents come up with starts by itself: at once where it hangs on nothing, but not without end", () => {
  let b = made(); const names = (x) => x.map((c) => t.meta(c.text).plain).sort().join(), up = () => names(t.thoughtUp(b)), grow = (x, text) => { t.grow(b, at(b, x), t.foundIn(text)); b = reload(b); };
  t.setLink(at(b, "A"), { run: "t1", dir: "/w", look: "0", pick: "codex:x#high" }); go(b, "A", "doing");
  grow("A", "[[todo next: Join]] [[todo part: P1 | only p.js]] [[todo beside: S]]\n[[todo part me: Key]]"); assert.equal(up(), "P1,S");
  const after = (x) => names(t.before(b, at(b, x))); assert.deepEqual(["P1", "S", "Join", "B", "C"].map(after), ["", "", "A,Key,P1", "A,Key,P1", "B"]);
  const l = t.link(at(b, "P1")); assert.deepEqual([l.part, l.look, l.pick, t.folderOf(b, at(b, "P1"))], [true, "0", "codex:x#high", "/w"]); assert.match(examine(b, at(b, "A")), /# Given away[^]*- P1: only p\.js/); assert.ok(!/# Given away/.test(examine(b, at(b, "B"))));
  grow("A", "[[todo part: P1]] [[todo next: Later]]"); assert.equal(after("Later"), "A,Key,P1"); assert.equal(t.cardsOf(b).filter((c) => t.meta(c.text).plain === "P1").length, 1);
  grow("P1", "[[todo beside: Deep]]"); assert.equal(up(), "Deep,P1,S"); grow("Deep", "[[todo beside: Deeper]]"); assert.equal(up(), "Deep,P1,S"); assert.ok(names(t.ready(b)).includes("Deeper"));
  grow("A", Array.from({ length: 9 }, (_, i) => `[[todo beside: x${i}]]`).join("\n")); assert.equal(t.thoughtUp(b).length, 6); // ten open ones: Key, Join, Later and Deeper are among them
});
test("a block without an idea grows too, and only what an agent says at the start of a line counts", () => {
  let b = t.parse(t.NEW); const a = t.block(b, {}); a.text = "A"; const n = t.block(b, { after: a }); n.text = "N"; go(b, "A", "doing"); t.grow(b, at(b, "A"), t.foundIn("● [[todo\n  part: P | x]]")); b = reload(b);
  assert.deepEqual(t.before(b, at(b, "N")).map((c) => t.meta(c.text).plain).sort(), ["A", "P"]); assert.deepEqual(t.thoughtUp(b), [at(b, "P")]);
  assert.deepEqual(t.foundIn('  12  grow("[[todo part: Q]]")\n+ see [[todo next: R]] there\n> [[todo next: S]]'), []); assert.deepEqual(t.foundIn("[[todo part: ...]]\n[[todo next: … | x]]\n[[note @a1: ...]]"), []); assert.deepEqual(t.foundIn(t.order(b, at(b, "A"))), []);
});
test("each block has its own say, and follows its process again when it is like it", () => {
  let b = made(); t.turnCheck(b, at(b, "B"), "look"); b = reload(b); assert.deepEqual([t.checks(b, at(b, "B")).me, t.checks(b, at(b, "A")).me], [false, true]);
  assert.deepEqual(t.checked(b, at(b, "Idea")), { me: 2, alone: 1, look: 1, ai: 0 });
  t.turnCheck(b, at(b, "Idea"), "look"); assert.equal(t.checked(b, at(b, "Idea")).alone, 3); t.turnCheck(b, at(b, "A"), "look"); assert.equal(t.link(at(b, "A")).look, "1"); t.turnCheck(b, at(b, "A"), "look"); assert.equal(t.link(at(b, "A")).look, null);
  t.turnCheck(b, at(b, "C"), "ai"); assert.deepEqual([t.checks(b, at(b, "C")).ai, t.checks(b, at(b, "B")).ai], [false, true]);
});
