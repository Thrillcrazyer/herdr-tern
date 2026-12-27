import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";
import { between, changed } from "../mods/tern/glide.js";

const today = "2026-12-26"; // a Saturday

test("a card as a prompt: its text, open subtasks and notes", () => {
  const b = t.parse("## Todo\n\n- [ ] Fix the login #web due:2026-12-31\n  - [x] read it\n  - [ ] write a test\n  Look at `auth.js`.\n- [ ] Only this\n");
  assert.equal(t.said(b.lanes[0].cards[0]), "Fix the login\n\n- write a test\n\nLook at `auth.js`.");
  assert.equal(t.said(b.lanes[0].cards[1]), "Only this");
});
const FILE = `---
title: x
---
# Launch

Some prose.

## Todo

- [ ] Write the changelog for \`v1.0\` #docs
  - [x] Collect merged PRs
  - [ ] Group by area

- [ ] Audit [events](https://example.com/a#b) #privacy 📅 2026-03-01
  Waiting on the *renewal*.
\`\`\`
## not a lane
- [ ] not a card
\`\`\`

***

## Doing ##
* plain card
1. [ ] numbered

## Done

- [x] Ship #release
- [-] Dropped
`;

test("board: a file comes back as it was", () => {
  for (const f of [FILE, FILE.replaceAll("\n", "\r\n"), FILE.trimEnd(), "", "no lanes", t.NEW, "## A\n- [ ] x\n## B\n\n\n- y\n\n\n"]) assert.equal(t.write(t.parse(f)), f);
  const b = t.parse(FILE);
  assert.deepEqual(b.lanes.map((l) => [l.title, l.cards.length]), [["Todo", 2], ["Doing", 2], ["Done", 2]]);
  assert.deepEqual(t.subs(b.lanes[0].cards[0]).map((s) => [s.done, s.text]), [[true, "Collect merged PRs"], [false, "Group by area"]]);
});
test("board: tags and due dates", () => {
  assert.deepEqual(t.meta("Audit [e](https://x.y/a#b) #privacy #1 📅 2026-03-01"), { plain: "Audit [e](https://x.y/a#b) #1", tags: ["privacy"], due: "2026-03-01" });
  assert.deepEqual(t.meta("그림 고치기 #논문 #a/b due:2026-12-31"), { plain: "그림 고치기", tags: ["논문", "a/b"], due: "2026-12-31" });
  assert.deepEqual(t.meta("x @{2026-01-02} due:2026-02-30"), { plain: "x due:2026-02-30", tags: [], due: "2026-01-02" });
  assert.equal(t.compose(t.meta("#b do it due:2026-12-31 #a")), "do it #b #a due:2026-12-31");
  assert.equal(t.typed("서버 백업 @내일 #연구 a@b.c @nobody", today), "서버 백업 due:2026-12-27 #연구 a@b.c @nobody");
  assert.equal(t.tagOf(" #my tag! "), "my-tag");
});
test("board: days", () => {
  for (const [w, d] of [["today", today], ["+3", "2026-12-29"], ["sat", today], ["friday", "2027-01-01"], ["1/5", "2027-01-05"], ["12/20", "2026-12-20"], ["2/30", null], ["fr", null]]) assert.equal(t.dayFrom(w, today), d, w);
  assert.equal(t.plus("2028-02-28", 1), "2028-02-29");
  assert.deepEqual(["2026-12-24", "2026-12-25", today, "2026-12-28", "2027-01-05"].map((d) => Object.values(t.dueLabel(d, today)).join()), ["Dec 24,late", "Yesterday,late", "Today,today", "Dec 28,soon", "Jan 5, 2027,none"]);
  const w = t.weeks(2026, 11);
  assert.equal(w.length, 5); assert.equal(w[0][0], "2026-11-29"); assert.equal(w.at(-1)[6], "2027-01-02");
});
test("board: cards move, and Done means done", () => {
  let b = t.parse("# TODO\n\n## Todo\n\n- [ ] one\n- [ ] two\n\n## Doing\n\n## Done\n\n- [x] old\n");
  t.move(b, "one\n0", 1);
  assert.equal(t.write(b), "# TODO\n\n## Todo\n\n- [ ] two\n\n## Doing\n\n- [ ] one\n\n## Done\n\n- [x] old\n");
  b = t.parse(t.write(b)); t.check(b, "one\n0", true);
  assert.deepEqual(b.lanes[2].cards.map((c) => [c.mark, c.text]), [["x", "one"], ["x", "old"]]);
  t.move(b, "one\n0", 1); assert.equal(b.lanes[1].cards[0].mark, " ");
  t.check(b, "old\n0", false); assert.deepEqual(b.lanes[0].cards.map((c) => c.mark + c.text), [" two", " old"]);
  t.move(b, "two\n0", 0, 2); assert.deepEqual(b.lanes[0].cards.map((c) => c.text), ["old", "two"]);
  t.move(b, "two\n0", 0, 0); assert.deepEqual(b.lanes[0].cards.map((c) => c.text), ["two", "old"]);
  t.remove(b, "two\n0"); assert.equal(t.find(b, "two\n0"), null);
  const p = t.parse(FILE); t.move(p, p.lanes[0].cards[0].id, 1, 0);
  assert.deepEqual(p.lanes[1].cards[0].body.filter(Boolean), ["  - [x] Collect merged PRs", "  - [ ] Group by area"]);
});
test("board: subtasks and notes keep apart", () => {
  const c = t.parse(FILE).lanes[0].cards[0];
  t.addSub(c, "Third"); t.checkSub(c, 1); t.setNotes(c, "a\n\nb");
  assert.deepEqual(c.body, ["  - [x] Collect merged PRs", "  - [x] Group by area", "  - [ ] Third", "  a", "", "  b"]);
  assert.equal(t.notes(c), "a\n\nb"); t.dropSub(c, 0); assert.equal(t.subs(c).length, 2);
});

test("a category keeps its color, and new ones get different ones", () => {
  const board = t.parse("## Todo\n\n- [ ] a #LLM #Web\n- [ ] b #Docs #llm\n\n## Done\n");
  assert.deepEqual(t.tagsOf(board), ["LLM", "Web", "Docs", "llm"]);
  const first = t.colorsFor({}, t.tagsOf(board), 4);
  assert.deepEqual(first, { llm: 0, web: 1, docs: 2 });
  assert.equal(t.colorsFor(first, ["Docs"], 4), first);
  assert.deepEqual(t.colorsFor(first, ["new", "Docs", "Web", "x", "constructor"], 4), { ...first, new: 0, x: 3, constructor: 0 });
});

const reload = (b) => t.parse(t.write(b));
const plan = { summary: "Decided.", tasks: [{ id: "a", title: "A", after: [], tags: ["core"], subtasks: ["s"], notes: "n" }, { id: "b", title: "B", after: ["a"], tags: [], subtasks: [], notes: "" }, { id: "c", title: "C", after: ["a"], tags: [], subtasks: [], notes: "" }, { id: "d", title: "D", after: ["b", "c", "a"], tags: [], subtasks: [], notes: "" }] };
const planned = () => { const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea #web"); t.applyPlan(b, idea, plan); return reload(b); };
const named = (b, x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), go = (b, x, kind) => t.move(b, named(b, x).id, t.laneOf(b, kind));

test("one board for a Space: missing stages are added, several projects join", () => {
  const b = t.whole(t.parse("# TODO\n\n## Todo\n\n- [ ] one\n\n## Doing\n\n## Done\n"));
  assert.equal(t.write(b), "# TODO\n\n## Idea\n\n## Todo\n\n- [ ] one\n\n## Doing\n\n## Review / Fix\n\n## Done\n");
  const two = "# A\n\n## Idea\n\n- [ ] i\n\n## Todo\n\n- [ ] x\n\n## Done\n\n# B\n\nProse.\n\n## Idea\n\n- [ ] j\n\n## Todo\n\n- [ ] y\n";
  assert.equal(t.write(t.parse(two)), two);
  const w = reload(t.whole(t.parse(two)));
  assert.deepEqual(w.lanes.map((l) => [t.kindOf(l), l.cards.map((c) => c.text)]), [["idea", ["i", "j"]], ["todo", ["x", "y"]], ["doing", []], ["review", []], ["done", []]]);
  assert.ok(t.write(w).includes("Prose."));
  assert.equal(t.spaceFile("/h", { id: "pc/sp1" }), "/h/data/tern/todo-pc_sp1.md"); assert.equal(t.spaceFile("/h", null), "/h/data/tern/TODO.md");
});
test("a plan becomes to-dos that know their order", () => {
  const b = planned(), idea = b.lanes[0].cards[0];
  assert.deepEqual(b.lanes[1].cards.map((c) => c.text), ["A #web #core", "B #web", "C #web", "D #web"]);
  assert.equal(t.notes(idea), "Decided."); assert.equal(t.notes(named(b, "A")), "n"); assert.deepEqual(t.partsOf(b, idea).map((c) => t.meta(c.text).plain), ["A", "B", "C", "D"]);
  assert.deepEqual(t.waits(b, named(b, "D")).length, 3); assert.equal(t.waits(b, named(b, "A")).length, 0);
  go(b, "A", "done"); assert.equal(t.waits(b, named(b, "B")).length, 0); assert.equal(t.waits(b, named(b, "D")).length, 2);
  t.setNotes(named(b, "B"), "Changed"); t.setStack(named(b, "B"), "abc12"); const c = named(reload(b), "B"); assert.equal(t.link(c).after.length, 1); assert.equal(t.notes(c), "Changed"); assert.equal(t.stackOf(c), "abc12"); assert.equal(t.said(c), "B\n\nChanged");
});
test("deleting a step joins what was around it; no circles by hand", () => {
  const b = planned(); t.remove(b, named(b, "B").id);
  assert.deepEqual(t.before(b, named(b, "D")).map((c) => t.meta(c.text).plain).sort(), ["A", "C"]);
  assert.equal(t.canFollow(b, named(b, "A"), named(b, "D")), false); assert.equal(t.canFollow(b, named(b, "C"), named(b, "A")), true); assert.equal(t.canFollow(b, named(b, "A"), named(b, "A")), false);
});
test("what an agent is told", () => {
  const b = planned(), s = t.order(b, named(b, "B"));
  assert.match(s, /^B\n\nIt is one step of this idea: Idea\nDecided\.\n\nDone before it:\n- A\n\nOther steps[^\n]*\n- C \(@\w+\)\n- D \(@\w+\)\n/); assert.ok(!s.includes("<!--"));
  assert.match(t.order(b, named(b, "B"), "too slow"), /^This was looked at and needs a fix:\n\ntoo slow\n/);
});
const sound = (f) => {
  // Nothing on top of anything, lines level or upright, none over a node, and each comes in from the left.
  for (const [i, a] of f.nodes.entries()) { assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= f.width && a.y + a.h <= f.height); for (const b of f.nodes.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, "two nodes on one place"); }
  for (const { points } of f.lines) {
    const [[a, c], [d, e]] = points.slice(-2); assert.ok(c === e && d - a >= 7, JSON.stringify(points));
    for (let i = 1; i < points.length; i++) { const [[p, q], [u, v]] = [points[i - 1], points[i]]; assert.ok(p === u || q === v); for (const n of f.nodes) assert.ok(!(Math.max(p, u) > n.x && Math.min(p, u) < n.x + n.w && Math.max(q, v) > n.y && Math.min(q, v) < n.y + n.h), `over ${n.card ? t.meta(n.card.text).plain : n.type}`); }
  }
};
const node = (f, x) => f.nodes.find((n) => n.type === "task" && t.meta(n.card.text).plain === x), states = (f) => f.lines.map((l) => l.state).sort().join(" ");
test("the flow in little room: narrower, then thin and in more lines, always with the same arrows", () => {
  const k = (id, after = []) => ({ id, title: id.toUpperCase(), after, tags: [], subtasks: [], notes: "" }), big = t.parse(t.NEW); t.applyPlan(big, t.add(big, 0, "Big"), { summary: "", tasks: [k("a"), k("b", ["a"]), k("c", ["a"]), k("d", ["b"]), k("e", ["d"]), k("f", ["e", "c"]), k("g", ["f"]), k("h", ["a"]), k("i", ["g", "h"])] });
  const joins = (f) => f.lines.map((l) => [l.a, l.b].map((n) => (n.card ? t.meta(n.card.text).plain : n.type)).join(">")).sort().join();
  for (const b of [planned(), big]) {
    t.cardsOf(b).forEach((c, i) => { c.id = `c${i}`; });
    const wide = t.flow(b), seen = new Set(); let was = wide;
    for (let room = 2600; room > 200; room -= 37) {
      const f = t.flow(b, undefined, room), thin = f.nodes[0].thin; seen.add(thin); sound(f); assert.equal(joins(f), joins(wide));
      if (room >= 330) assert.ok(f.width <= room, `${f.width} in ${room}`); for (const n of f.nodes) if (n.type === "task") assert.ok(thin ? n.h === t.THIN.h && n.w >= t.THIN.least : n.h === t.NODE.h && n.w >= t.THIN.from);
      for (const at of [0, 0.4, 1]) assert.ok(between(was, f, at).lines.every((l) => l.points.flat().every(Number.isFinite)));
      { const end = between(was, f, 1).nodes; assert.ok(f.nodes.every((n, i) => ["x", "y", "w", "h"].every((q) => Math.abs(end[i][q] - n[q]) < 1e-6))); } was = f;
    }
    assert.equal(seen.size, 2); assert.ok(changed(wide, was)); assert.ok(!changed(was, was)); assert.equal(t.flow(b, undefined, 5000).width, wide.width);
  }
});
test("the flow: steps to the right, side by side under each other, from the start to the end", () => {
  const b = planned(); let f = t.flow(b); sound(f);
  assert.ok(node(f, "A").x < node(f, "B").x && node(f, "B").x < node(f, "D").x); assert.equal(node(f, "B").x, node(f, "C").x); assert.equal(node(f, "A").y, node(f, "B").y); assert.ok(node(f, "C").y > node(f, "B").y);
  assert.equal(f.lines.length, 6); assert.equal(states(f), "waiting waiting waiting waiting waiting waiting"); // Start-A, A-B, A-C, B-D, C-D, D-End; A-D is said by the others
  go(b, "A", "done"); go(b, "B", "doing"); f = t.flow(b); assert.equal(states(f), "active done done done waiting waiting"); assert.equal(f.nodes.find((n) => n.type === "end").count, "1/4");
  // Status doesn't move a card.
  const where = (x) => ["A", "B", "C", "D"].map((n) => `${node(x, n).x},${node(x, n).y}`).join(); assert.equal(where(f), where(t.flow(planned())));
  // An idea alone has no process; another's card shows as a small one.
  const alone = t.add(b, 0, "Alone"); assert.equal(t.flow(b).groups.length, 1);
  t.applyPlan(b, alone, { summary: "", tasks: [{ id: "n", title: "N", after: [`@${t.link(node(f, "D").card).id}`], tags: [], subtasks: [], notes: "" }] }); f = t.flow(b); sound(f); assert.equal(f.groups.length, 2); assert.equal(f.nodes.filter((n) => n.type === "ref").length, 1);
  // Any tangle still draws.
  for (let n = 0; n < 60; n++) {
    const c = t.parse(t.NEW), i = t.add(c, 0, "I"), ids = [..."abcdefghij"].slice(0, 3 + (n % 8)), pick = (k) => ((n * 7919 + k * 104729) % 97) / 97;
    t.applyPlan(c, i, { summary: "", tasks: ids.map((id, k) => ({ id, title: id, after: ids.slice(0, k).filter((_, q) => pick(k * 11 + q) < 0.35), tags: [], subtasks: [], notes: "" })), choices: n % 3 ? [{ kind: n % 2 ? "xor" : "or", question: "?", after: [ids[0]], options: [{ label: "x", tasks: [ids[1]] }, { label: "y", tasks: [ids[2]] }, { label: "z", tasks: [] }] }] : [] });
    sound(t.flow(c));
  }
  // Lines of nodes that don't belong together never run on each other.
  const x = t.parse(t.NEW), xi = t.add(x, 0, "I"), k = (id, after = []) => ({ id, title: id.toUpperCase(), after, tags: [], subtasks: [], notes: "" }); t.applyPlan(x, xi, { summary: "", tasks: [k("a"), k("b"), k("c"), k("p", ["a", "c"]), k("q", ["a"]), k("r", ["b"]), k("s", ["b", "c"])] }); f = t.flow(x); sound(f);
  const level = f.lines.flatMap((l) => l.points.slice(1).map((e, i) => ({ l, a: l.points[i], b: e }))).filter((s) => s.a[1] === s.b[1]), start = (l) => String(l.points[0]), end = (l) => String(l.points.at(-1));
  for (const m of level) for (const o of level) if (start(m.l) !== start(o.l) && end(m.l) !== end(o.l) && m.a[1] === o.a[1]) assert.ok(Math.max(m.a[0], o.a[0]) >= Math.min(m.b[0], o.b[0]), "one line on another");
  // A circle or a missing idea, written by hand, still draws.
  const h = t.parse("## Todo\n- [ ] p\n  <!-- flow id=p after=q from=zz -->\n- [ ] q\n  <!-- flow id=q after=p -->\n- [ ] r\n"); f = t.flow(t.whole(h)); sound(f); assert.equal(f.nodes.filter((n) => n.type === "task").length, 3);
  assert.equal(t.flow(t.whole(t.parse(""))).nodes.length, 0);
});
test("choices: one of, or one or more; what isn't taken is left out", () => {
  const task = (id, after = []) => ({ id, title: id.toUpperCase(), after, tags: [], subtasks: [], notes: "" }), make = (kind) => { const b = t.parse(t.NEW), i = t.add(b, 0, "I"); t.applyPlan(b, i, { summary: "", tasks: [task("a"), task("b"), task("c"), task("e", ["c"]), task("d", ["b", "e"])], choices: [{ kind, question: "Which -- one?", after: ["a"], options: [{ label: "This", tasks: ["b"] }, { label: "That", tasks: ["c", "e"] }] }] }); return t.whole(t.parse(t.write(b))); };
  const at = (b, x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), names = (x) => x.map((c) => t.meta(c.text).plain).join(""), left = (b) => names(t.cardsOf(b).filter(t.fates(b).left));
  const b = make("xor"), g = () => t.gates(at(b, "I"))[0]; assert.equal(g().question, "Which — one?"); assert.deepEqual(g().options, ["This", "That"]); assert.equal(left(b), "");
  assert.equal(names(t.waits(b, at(b, "B"))), "A"); assert.equal(t.fates(b).open(at(b, "B")).id, g().id); assert.equal(t.fates(b).open(at(b, "D")), null); assert.equal(names(t.waits(b, at(b, "D"))), "BE");
  sound(t.flow(b)); assert.ok(t.flow(b).lines.length >= 8);
  t.choose(b, g().id, 1); assert.equal(left(b), "B"); assert.equal(names(t.waits(b, at(b, "D"))), "E"); t.choose(b, g().id, 0); assert.equal(left(b), "CE"); assert.equal(names(t.waits(b, at(b, "D"))), "B"); assert.match(t.order(b, at(b, "B")), /Decided: Which — one\? This/);
  go(b, "A", "done"); go(b, "B", "doing"); assert.match(t.choose(b, g().id, 1), /begun already/); assert.equal(t.fates(b).open(at(b, "B")), null);
  go(b, "B", "done"); go(b, "D", "done"); assert.ok(t.flow(b).groups[0].over); t.stamp(b, t.parse(""), 5); assert.equal(t.toArchive(b, 5 + t.FINISHED)[0].why, "finished"); assert.equal(t.flow(b).nodes.find((n) => n.type === "end").count, "3/3");
  const o = make("or"), k = () => t.gates(at(o, "I"))[0].id; t.choose(o, k(), 0); t.choose(o, k(), 1); assert.equal(left(o), ""); t.choose(o, k(), 0); assert.equal(left(o), "B");
  assert.match(t.take(o, k(), ["This", "nope"]), /no such/); t.take(o, k(), ["this", "That"]); assert.deepEqual(t.gates(at(o, "I"))[0].picked, [0, 1]); t.setKind(o, k(), "xor"); assert.equal(left(o), "CE"); assert.match(t.take(o, k(), ["This", "That"]), /Only one/); t.take(o, k(), ["That"]); assert.equal(left(o), "B");
  t.ungate(o, k()); assert.equal(left(o), ""); assert.equal(t.gates(at(o, "I")).length, 0); assert.equal(names(t.waits(o, at(o, "C"))), "A");
  const m = make("xor"); t.remove(m, at(m, "A").id); assert.deepEqual(t.gates(at(m, "I"))[0].after, []); assert.match(t.report(m, { space: "s" }, () => null), /choice @\S+ \(one of\): Which — one\? This \/ That; open/);
});
test("an idea can be added to a process that is there", () => {
  const b = planned(), home = t.cardsOf(b)[0], more = t.add(b, 0, "More"); t.setLink(more, { into: t.link(home).id }); assert.equal(t.told(b, more).filter((c) => c.own).length, 5);
  t.applyPlan(b, more, { summary: "why", tasks: [{ id: "n", title: "N", after: [`@${t.link(t.cardsOf(b).find((c) => t.meta(c.text).plain === "D")).id}`], tags: [], subtasks: [], notes: "" }] });
  assert.equal(b.lanes[0].cards.length, 1); assert.equal(t.partsOf(b, home).length, 5); assert.match(t.notes(home), /Added: More/); assert.equal(t.flow(b).groups.length, 1);
});
test("a plan joins its to-dos to the cards that are there", () => {
  const b = planned(), at = (x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), id = (x) => `@${t.link(at(x)).id}`;
  go(b, "A", "done"); go(b, "B", "doing");
  const other = t.add(b, 0, "Other"), task = (id, after) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" }), board = t.told(b, other);
  assert.deepEqual(board.map((c) => `${c.stage}:${c.title}`).sort(), ["Doing:B", "Done:A", "Idea:Idea", "Todo:C", "Todo:D"]);
  t.applyPlan(b, other, { summary: "", tasks: [task("n1", [id("B"), "@nope", id("Idea")]), task("n2", ["n1"])], changes: [{ card: id("D"), after: ["n1"], note: "Use n1" }, { card: id("B"), after: ["n2"], note: "too late" }], related: [{ a: "n2", b: id("C"), why: "same file" }] });
  assert.deepEqual(t.waits(b, at("n1")), [at("B")]); assert.ok(t.waits(b, at("D")).includes(at("n1"))); assert.match(t.notes(at("D")), /Use n1/);
  assert.ok(!t.waits(b, at("B")).length && !/too late/.test(t.notes(at("B"))));
  assert.deepEqual(t.related(b, at("C")), [at("n2")]); assert.match(t.notes(at("n2")), /Related to "C": same file/);
  const again = t.parse(t.write(b)), c = t.cardsOf(again).find((x) => t.meta(x.text).plain === "C");
  // No circle, whatever the plan says.
  const third = t.add(b, 0, "Third"); t.applyPlan(b, third, { summary: "", tasks: [task("m", [id("D")])], changes: [{ card: id("C"), after: ["m"], note: "" }] });
  assert.equal(t.waits(b, at("C")).includes(at("m")), false);
});
test("what is finished or old leaves the board, and can come back", () => {
  const T = 1e12, b = planned(), fresh = () => t.parse(t.write(b)), step = (how, now) => { const was = fresh(); how(); t.stamp(b, was, now); }, names = (x) => t.cardsOf(x).map((c) => t.meta(c.text).plain).sort().join("");
  t.add(b, 0, "Alone"); assert.ok(t.unstamped(b)); step(() => {}, T); assert.ok(!t.unstamped(b));
  assert.deepEqual(t.toArchive(b, T + t.OLD - 1), []); assert.equal(t.toArchive(b, T + t.OLD)[0].why, "old"); // the idea alone isn't a process
  assert.deepEqual(t.toArchive(b, T + t.OLD, (c) => t.meta(c.text).plain === "B"), []);
  step(() => go(b, "A", "done"), T + 1000); assert.deepEqual(t.toArchive(b, T + t.OLD), []); // something happened
  step(() => {}, T + 5000); assert.equal(t.toArchive(b, T + 1000 + t.OLD).length, 1); // and nothing since
  for (const x of ["B", "C", "D"]) step(() => go(b, x, "done"), T + 2000);
  assert.deepEqual(t.toArchive(b, T + 2000 + t.FINISHED - 1), []); const [p] = t.toArchive(b, T + 2000 + t.FINISHED); assert.equal(p.why, "finished");
  const shelf = t.whole(t.parse(t.NEW)), id = t.link(p.idea).id, all = names(b);
  t.carry(b, id, shelf); t.carry(b, id, shelf); assert.equal(names(shelf), "ABCDIdea"); t.drop(b, id); assert.equal(names(b), "Alone");
  const again = t.parse(t.write(shelf)); t.carry(again, id, b, { keep: 1 }); assert.equal(names(b), all); assert.equal(b.lanes[t.doneLane(b)].cards.length, 4);
  assert.deepEqual(t.toArchive(b, T * 2), []);
  // One that others wait for stays.
  const c = planned(), next = t.add(c, 0, "Next"); t.applyPlan(c, next, { summary: "", tasks: [{ id: "n", title: "N", after: [`@${t.link(t.cardsOf(c).find((x) => t.meta(x.text).plain === "D")).id}`], tags: [], subtasks: [], notes: "" }] });
  t.stamp(c, t.parse(""), T); assert.deepEqual(t.toArchive(c, T + t.OLD).map((x) => t.meta(x.idea.text).plain), ["Next"]);
});
test("what an agent is asked later stays on its card, sent or typed", () => {
  const b = planned(), c = t.cardsOf(b).find((x) => t.meta(x.text).plain === "A"), had = t.notes(c), texts = (x) => t.asked(x).map((q) => `${q.turn}${q.run}:${q.text}`);
  t.setLink(c, { run: "tab1" }); t.count(c, 1, ["the task"], 5); assert.deepEqual(t.asked(c), []); assert.equal(t.turnOf(c), 1);
  t.count(c, 3, ["the task", "two", "three"], 5); assert.deepEqual(texts(c), ["2tab1:two", "3tab1:three"]);
  t.setAsked(c, [...t.asked(c), { at: 6, turn: 0, run: "tab1", text: "sent --> from\nthe board" }]);
  const again = t.cardsOf(t.parse(t.write(b))).find((x) => t.meta(x.text).plain === "A");
  t.count(again, 5, ["three", "sent", "typed"], 7); assert.deepEqual(texts(again), ["2tab1:two", "3tab1:three", "4tab1:sent —› from the board", "5tab1:typed"]);
  assert.equal(t.notes(again), had); assert.match(t.order(b, c), /Asked for since then:\n- two/);
  // Another tab counts from its own beginning; what can't be read is still counted.
  t.setLink(again, { run: "tab2" }); assert.equal(t.turnOf(again), 1); t.count(again, 2, [], 8); assert.equal(texts(again).at(-1), "2tab2:");
});
test("what was typed is read off the three agents' screens", () => {
  assert.deepEqual(t.promptsIn("❯ Say one\n\n● one\n\n✻ Cooked for 2s\n\n❯ 둘째\n  이어서\n\n● 2\n\n────\n❯ a suggestion\n────\n"), ["Say one", "둘째 이어서"]);
  assert.deepEqual(t.promptsIn("› Say one\n\n• one\n\n› two\n  more\n\n• 2\n\n› Ask Codex to do anything\n\n  GPT"), ["Say one", "two more"]);
  assert.deepEqual(t.promptsIn("────\n> Say one\n\n  one\n────\n> [?2027;1$ytwo\n  more\n\n  2\n\n────\n>\n────\n? for shortcuts"), ["Say one", "two more"]);
  assert.deepEqual(t.promptsIn(""), []);
});
test("the manager reads the board as it is", () => {
  const b = planned(), at = (x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x); go(b, "A", "doing"); t.setAsked(at("A"), [{ at: 1, turn: 2, run: "", text: "also X" }]);
  const s = t.report(b, { space: "앱", machine: "box", folder: "/w" }, (c) => (c === at("A") ? { agent: "Codex", now: "is working", address: "t9" } : null));
  for (const x of ["# The board of 앱", "/w on box", "## Doing (1)", "### A", `- id: @${t.link(at("A")).id}`, "agent: Codex is working, address `t9`", "asked again (2): also X", "still waits for"]) assert.ok(s.includes(x), x);
});
test("what comes up while it is done goes into the process, once", () => {
  const b = planned(), at = (x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), id = (x) => t.link(at(x)).id, names = (x) => x.map((c) => t.meta(c.text).plain).join();
  const told = t.order(b, at("A")); assert.deepEqual(t.foundIn(told), []); assert.ok(told.includes(`@${id("B")}`));
  const screen = `● Done.\n  - [[todo first: Move the\n    settings | they block B]]\n  [[todo next: Docs]] [[todo beside: Clean up | old files]]\n  [[note @${id("B")}: use the new API]]\n  [[skip ${id("C")}: A did it]] [[skip @zz: no]] [[todo later: x]] [[todo next: ]]\n`;
  const list = t.foundIn(screen); assert.deepEqual(list.map((x) => x.do), ["first", "next", "beside", "note", "skip", "skip"]); assert.equal(list[0].title, "Move the settings");
  const r = t.grow(b, at("A"), list); assert.equal(names(r.made), "Move the settings,Docs,Clean up"); assert.deepEqual([r.noted, r.skipped], [1, 1]);
  assert.ok(t.link(at("B")).after.includes(id("Move the settings"))); assert.ok(!t.link(at("D")).after.includes(id("Docs"))); assert.deepEqual(t.link(at("Clean up")).after, []); assert.deepEqual(t.link(at("Docs")).after, [id("A")]);
  assert.match(t.notes(at("B")), /From "A": use the new API/); assert.equal(t.link(t.cardsOf(t.parse(t.write(b))).find((c) => t.meta(c.text).plain === "C")).skip, "A did it");
  assert.equal(t.grow(b, at("A"), list), null); t.remove(b, at("Docs").id ?? t.cardsOf(t.parse(t.write(b))).find((c) => t.meta(c.text).plain === "Docs").id); assert.equal(t.grow(b, at("A"), t.foundIn(screen)), null); sound(t.flow(b));
});
test("what can start now, and the copy it works in", () => {
  const b = planned(), at = (x) => t.cardsOf(b).find((c) => t.meta(c.text).plain === x), names = () => t.ready(b, b.lanes[0].cards[0]).map((c) => t.meta(c.text).plain).join();
  assert.equal(names(), "A"); go(b, "A", "done"); assert.equal(names(), "B,C"); t.setLink(at("C"), { skip: "x" }); assert.equal(names(), "B");
  const copy = { at: "C:/my trees/한글 --> x", root: "/r", sub: "", branch: "todo/b", base: "abc" }; t.setLink(at("B"), { copy }); const again = t.cardsOf(t.parse(t.write(b))).find((c) => t.meta(c.text).plain === "B"); assert.deepEqual(t.link(again).copy, copy); assert.equal(t.notes(again), ""); assert.match(t.order(b, at("B")), /a copy of the code of your own/);
});
test("what an agent did is told to the next one, once", () => {
  const b = planned(), A = () => named(b, "A"), B = () => named(b, "B");
  assert.equal(t.didIn(t.order(b, A())), null); // what it was told isn't what it says
  const did = t.didIn("● [[did: old]]\n● [[did: Ran node --test,\n    Map<string> --> x]]\n [[todo next: y]]"); assert.equal(did, "Ran node --test, Map<string> --> x");
  assert.ok(t.tell(b, A(), did)); assert.equal(t.tell(b, A(), did), null); assert.equal(t.tell(b, B(), did), null); // the same screen, seen from the next card
  const again = named(reload(b), "A"); assert.equal(t.resultOf(again), "Ran node --test, Map<string> --› x"); assert.equal(t.notes(again), "n");
  assert.match(t.order(b, B()), /Done before it:\n- A\n  What its agent said: Ran node --test/);
  const on = t.order(b, B(), null, A()); assert.match(on, /^Your last step, "A", was looked at and is good/); assert.ok(!on.includes("What its agent said"));
});
test("who goes on in the same session, and from which turn it counts", () => {
  const b = planned(), at = (x) => named(b, x), heir = () => { const c = t.heirOf(b, at("B")); return c && t.meta(c.text).plain; };
  t.setLink(at("A"), { run: "t1", at: 5 }); assert.equal(heir(), null); go(b, "A", "done"); assert.equal(heir(), "A");
  t.setLink(at("B"), { fresh: true }); assert.equal(t.link(named(reload(b), "B")).fresh, true); assert.equal(heir(), null); t.setLink(at("B"), { fresh: false });
  t.setLink(at("A"), { copy: { at: "/x" } }); assert.equal(heir(), null); t.setLink(at("A"), { copy: null });
  t.setLink(at("B"), { run: "t1", turn: 4 }); assert.equal(heir(), null); assert.equal(t.turnOf(at("B")), 4);
  t.count(at("B"), 5, ["more"], 1); assert.deepEqual(t.asked(at("B")).map((x) => [x.turn, x.text]), [[5, "more"]]);
});
test("an addition goes into a card in Todo, or after one that was started meanwhile", () => {
  const add = (start) => { const b = planned(); if (start) go(b, "C", "doing"); const x = t.add(b, 0, "Also dark"), made = t.applyPlan(b, x, { summary: "", tasks: [], changes: [{ card: `@${t.link(named(b, "C")).id}`, after: [], note: "In dark too" }] }); return { b, made }; };
  const a = add(false); assert.equal(a.made.length, 0); assert.match(t.notes(named(a.b, "C")), /In dark too/); assert.equal(named(a.b, "Also dark"), undefined); assert.match(t.notes(named(a.b, "Idea")), /Added: Also dark/);
  const l = add(true); assert.equal(l.made.length, 1); assert.ok(!/dark/.test(t.notes(named(l.b, "C")))); assert.equal(t.notes(l.made[0]), "In dark too"); assert.deepEqual(t.waits(l.b, l.made[0]), [named(l.b, "C")]);
});
const titles = (x) => x.map((c) => t.meta(c.text).plain).join();
test("a step of the person: no agent gets it, and those after it hear what came of it", () => {
  const b = planned(), at = (x) => named(b, x), open = (x) => { const o = t.opened(b, t.link(at(x)).id); return [titles(o.agents), titles(o.mine), titles(o.asks)]; };
  t.setLink(at("B"), { me: true }); t.setLink(at("A"), { run: "t1", at: 5, dir: "C:/my work" }); go(b, "A", "done"); t.setResult(at("A"), "made it");
  assert.equal(t.link(named(reload(b), "B")).me, true); assert.equal(titles(t.ready(b)), "C"); assert.deepEqual(open("A"), ["C", "B", ""]);
  go(b, "C", "done"); go(b, "B", "done"); t.setResult(at("B"), "They said yes"); assert.deepEqual(open("B"), ["D", "", ""]);
  assert.match(t.order(b, at("D")), /- B\n  What the person who did it said: They said yes/); assert.match(t.order(b, at("D")), /- A\n  What its agent said: made it/);
  assert.equal(t.folderOf(reload(b), named(reload(b), "D")), "C:/my work");
  t.setLink(at("D"), { after: [t.link(at("B")).id] }); assert.equal(titles([t.heirOf(b, at("D"))]), "A"); // the same agent goes on after the person
  assert.equal(t.tell(b, at("D"), "made it"), null); assert.match(t.order(b, at("D")), /- A \(@\w+\): done: made it/);
});
test("what a finished step opens: not what an agent thought up; and what keeps Auto start going", () => {
  let b = planned(); const at = (x) => named(b, x), idea = b.lanes[0].cards[0], open = (x) => { const o = t.opened(b, t.link(at(x)).id); return [titles(o.agents), titles(o.mine), titles(o.asks)]; };
  t.block(b, { idea }).text = "Free"; assert.deepEqual(open("A"), ["", "", ""]); go(b, "A", "done"); assert.deepEqual(open("A"), ["B,C", "", ""]);
  t.grow(b, at("A"), t.foundIn("[[todo next: Extra]] [[todo beside me: Ask for a key | needed]]")); assert.equal(t.link(at("Ask for a key")).me, true); assert.deepEqual(open("A"), ["B,C", "", ""]); assert.equal(titles(t.thoughtUp(b)), "Extra");
  t.setLink(at("A"), { who: "codex", ran: "agy:Gemini Helium (High)", pick: "claude:opus[1m]" }); const l = t.link(named(reload(b), "A")); assert.deepEqual([l.who, l.ran, l.pick], ["codex", "agy:Gemini Helium (High)", "claude:opus[1m]"]);
  b = reload(b); assert.equal(t.still(b), false); go(b, "Ask for a key", "done"); assert.equal(t.still(b), true); go(b, "B", "doing"); assert.equal(t.still(b), false); go(b, "B", "review"); t.setLink(at("B"), { run: "t1", ai: "0" });
  assert.deepEqual([titles(t.waiting(b).good), titles(t.waiting(b).stuck), t.still(b)], ["", "B", true]); t.setResult(at("B"), "made"); assert.equal(titles(t.waiting(b).good), "B"); assert.equal(titles(t.waiting(b, () => true).good), "");
  t.setLink(at("B"), { look: "0" }); assert.deepEqual([titles(t.waiting(b).good), t.still(b)], ["", false]); const n = t.block(b, {}); assert.ok(t.blank(n)); n.text = "X"; assert.ok(!t.blank(n));
});
test("a pane in a copy of the code stands for the folder it was copied from", () => {
  const b = planned(); t.setLink(named(b, "A"), { copy: { at: "C:/trees/x/todo-1", root: "D:/my code" } });
  assert.equal(t.outOfCopy(b, "c:\\trees\\x\\todo-1\\sub"), "D:/my code/sub"); assert.equal(t.outOfCopy(b, "C:/trees/x/todo-1/"), "D:/my code"); assert.equal(t.outOfCopy(b, "C:/trees/x/todo-12"), "C:/trees/x/todo-12"); assert.equal(t.outOfCopy(b, null), null);
});
test("notes with headings and open code stay in their card", () => {
  const b = planned(), a = named(b, "A"), n = t.cardsOf(b).length; t.setNotes(a, "## Goal\n- one\n\n## Files\n# Title\n```js\n## x\n- [y");
  const r = reload(b); assert.equal(r.lanes.length, b.lanes.length); assert.equal(t.cardsOf(r).length, n); assert.equal(t.notes(named(r, "A")), "## Goal\n- one\n\n## Files\n# Title\n```js\n## x\n- [y\n```");
  assert.deepEqual(t.parse("## Todo\n\n- [ ] A\n ## Done\n").lanes.map((l) => l.title), ["Todo", "Done"]);
});
test("what a to-do came to is written on it, and it can't start while it is asked about", () => {
  const b = planned(), at = (x) => named(b, x), id = (x) => t.link(at(x)).id, a = at("A"); a.text = "A #web due:2026-01-02"; a.body = a.body.filter((l) => l.includes("<!--")); t.setNotes(a, "old"); t.addSub(a, "done"); t.addSub(a, "open"); t.checkSub(a, t.subs(a)[0].at);
  assert.equal(titles(t.ready(b)), "A"); t.setLink(a, { chat: "k", at: 5 }); assert.equal(titles(t.ready(b)), ""); assert.equal(t.still(b), false); assert.deepEqual(t.about(b, a).subtasks, ["open"]); assert.equal(t.about(b, at("D")).prior.length, 3);
  const made = t.settle(b, a, { title: "A2 #x", subtasks: ["done", "new"], notes: "decided", more: [{ title: "Key", where: "before", notes: "k" }, { title: "Docs", where: "after", notes: "" }, { title: "Side", where: "beside", notes: "" }] }), r = reload(b), c = named(r, "A2");
  assert.equal(titles(made), "Key,Docs,Side"); assert.equal(c.text, "A2 #web due:2026-01-02"); assert.equal(t.notes(c), "decided"); assert.deepEqual(t.subs(c).map((s) => [s.text, s.done]), [["done", true], ["new", false]]); assert.equal(t.link(c).chat, null);
  assert.equal(titles(t.before(r, c)), "Key"); assert.equal(titles(t.before(r, named(r, "Docs"))), "A2"); assert.equal(titles(t.ready(r)), "Key,Side"); sound(t.flow(r));
  const late = planned(); go(late, "A", "doing"); assert.equal(t.settle(late, named(late, "A"), { title: "x", subtasks: [], notes: "n", more: [] }), null);
});
test("a block made by hand stands in the process, after a card, or alone", () => {
  const b = planned(), idea = b.lanes[0].cards[0], one = t.block(b, { idea }), id = (c) => t.link(c).id; one.text = "One"; assert.deepEqual([t.link(one).from, t.link(one).after, t.link(one).n], [id(idea), [], 5]);
  const next = t.block(b, { after: one }); next.text = "Next"; assert.deepEqual([t.link(next).from, t.link(next).after], [id(idea), [id(one)]]);
  const alone = t.block(b); alone.text = "Alone"; assert.equal(t.link(alone).from, null); const f = t.flow(reload(b)); sound(f); assert.equal(f.groups.length, 2); for (const x of ["One", "Next", "Alone"]) assert.ok(node(f, x), x);
  const empty = t.parse(t.NEW), own = t.add(empty, 0, "Mine #web"); assert.equal(t.block(empty, { idea: own }).text, "New block #web"); assert.equal(t.partsOf(empty, own).length, 1);
});
test("lines drawn by hand: next and before, no circle, nothing said twice", () => {
  const b = planned(), at = (x) => named(b, x), pre = (x) => titles(t.before(b, at(x)));
  assert.match(t.connect(b, at("D"), at("A")), /circle/); assert.match(t.connect(b, at("A"), at("B")), /already/); assert.match(t.connect(b, at("B"), at("B")), /itself/); assert.match(t.connect(b, b.lanes[0].cards[0], at("B")), /Only blocks/);
  assert.equal(t.connect(b, at("B"), at("C")), at("C")); assert.equal(pre("C"), "A,B"); assert.ok(t.disconnect(at("A"), at("C"))); assert.equal(pre("C"), "B"); assert.equal(t.disconnect(at("A"), at("C")), null);
  assert.match(t.connect(b, at("A"), at("C")), /in between/); const f = t.flow(b); sound(f); assert.deepEqual(f.lines.filter((l) => l.first).map((l) => titles([l.first, l.next])).sort(), ["A,B", "B,C", "C,D"]);
  const n = node(f, "B"); assert.equal(t.blockAt(f, n.x + 5, n.y + 5), n); assert.equal(t.blockAt(f, n.x + n.w + 18, n.y), null);
  const x = t.block(b, { before: at("D") }); x.text = "X"; assert.equal(t.link(x).from, t.link(at("D")).from); assert.ok(pre("D").endsWith("X")); assert.deepEqual(t.link(x).after, []);
  go(b, "C", "doing"); assert.match(t.connect(b, x, at("C")), /begun already/); assert.equal(typeof t.connect(b, at("C"), x), "object");
});
test("what a card says is read once, and anew when it changes", () => {
  const b = t.parse("## Todo\n\n- [ ] One #a\n  <!-- flow id=x1 after=y -->\n"), [c] = t.cardsOf(b);
  assert.equal(t.link(c), t.link(c)); assert.throws(() => t.link(c).after.push("z")); assert.throws(() => t.meta(c.text).tags.push("z"));
  t.setLink(c, { after: ["q"] }); assert.deepEqual(t.link(c).after, ["q"]);
  c.body[0] = "  <!-- flow id=x2 -->"; assert.equal(t.link(c).id, "x2"); // also when a line is changed in its place
  t.setGates(c, [{ id: "g1", kind: "xor", after: [], picked: [], question: "Q", options: ["A", "B"] }]); t.gates(c)[0].picked.push(1); assert.deepEqual(t.gates(c)[0].picked, []);
});
test("in little room the steps stay inside, and a line of them has no empty rows", () => {
  const b = t.parse(t.NEW), idea = t.add(b, 0, "Idea"), task = (id, ...after) => ({ id, title: id, after, tags: [], subtasks: [], notes: "" });
  t.applyPlan(b, idea, { summary: "", tasks: [task("A"), task("B", "A"), task("C", "A"), task("D", "A"), task("E", "D"), task("F", "E"), task("G", "D")] });
  for (let room = 230; room < 700; room += 10) { const f = t.flow(b, () => true, room), steps = f.nodes.filter((n) => n.type === "task"); if (!steps[0].thin) continue; for (const n of steps) assert.ok(n.x + n.w <= room, `${n.x + n.w} in ${room}`);
    const ys = [...new Set(steps.map((n) => n.y))].sort((x, y) => x - y); ys.slice(1).forEach((y, i) => assert.ok(y - ys[i] <= 100, `${y - ys[i]} in ${room}`)); }
});
