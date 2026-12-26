import test from "node:test";
import assert from "node:assert/strict";
import * as t from "../mods/tern/todos.js";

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
  let b = t.parse(t.fromList([{ text: "one", done: false }, { text: "two", done: false }, { text: "old", done: true }]));
  assert.equal(t.write(b), "# TODO\n\n## Todo\n\n- [ ] one\n- [ ] two\n\n## Doing\n\n## Done\n\n- [x] old\n");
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
