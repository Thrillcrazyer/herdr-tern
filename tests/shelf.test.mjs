// node --test tests/   (the person's own to-dos)
import test from "node:test"; import assert from "node:assert/strict";
import * as sh from "../mods/tern/shelf.js";
const DAY = "2026-12-31";
const names = (text, stays) => sh.groups(sh.list(text), DAY, stays).map((g) => [g.id, g.items.map((x) => x.plain)]);
test("written, checked, changed and deleted; the rest of the file stays", () => {
  let f = sh.add(null, "메일 답장 #work due:2026-12-31"); assert.equal(f, "# Todo\n\n- [ ] 메일 답장 #work due:2026-12-31\n");
  f = sh.add(f, "buy milk"); assert.deepEqual(sh.list(f).map((x) => x.plain), ["buy milk", "메일 답장"]);
  f = `${f}\nmy own note\n`;
  const { key } = sh.list(f)[1]; f = sh.check(f, key, true, DAY);
  assert.match(f, /- \[x\] 메일 답장 #work due:2026-12-31 done:2026-12-31\n/); assert.equal(sh.list(f)[1].key, key);
  assert.deepEqual(sh.progress(sh.list(f), DAY), { done: 1, all: 2 });
  f = sh.check(f, key, false, DAY); assert.doesNotMatch(f, /done:/);
  f = sh.reword(f, "buy milk|0", "buy oat milk"); assert.ok(sh.list(f).some((x) => x.plain === "buy oat milk"));
  f = sh.clear(sh.check(f, key, true, DAY)); assert.equal(f, "# Todo\n\n- [ ] buy oat milk\n\nmy own note\n");
  assert.equal(sh.remove(f, "gone|0"), f);
});
test("two of the same are two, and notes go with their to-do", () => {
  const f = "- [ ] a\n  a note\n- [ ] a\n- [ ] b\n"; assert.deepEqual(sh.list(f).map((x) => x.key), ["a|0", "a|1", "b|0"]);
  assert.equal(sh.remove(f, "a|0"), "- [ ] a\n- [ ] b\n"); assert.equal(sh.check(f, "a|1", true, DAY), `- [ ] a\n  a note\n- [x] a done:${DAY}\n- [ ] b\n`);
  assert.equal(sh.clear("- [x] a\n- [x] a\n- [ ] b\n"), "- [ ] b\n");
});
test("groups by day; what was just checked stands still for a moment", () => {
  const f = "- [ ] any\n- [ ] far due:2027-02-01\n- [ ] late due:2026-12-01\n- [ ] near due:2027-01-01\n- [ ] now due:2026-12-31\n- [x] was done:2026-12-30\n";
  assert.deepEqual(names(f), [["late", ["late"]], ["today", ["now"]], ["next", ["near", "far"]], ["any", ["any"]], ["done", ["was"]]]);
  const g = sh.check(f, "any|0", true, DAY); assert.deepEqual(names(g, new Set(["any|0"])).at(-2), ["any", ["any"]]); assert.deepEqual(names(g).at(-1), ["done", ["any", "was"]]);
});
test("a click gives the next day", () => {
  assert.deepEqual([null, "2026-12-01", DAY, "2027-01-01", "2027-01-07"].map((d) => sh.nextDue(d, DAY)), [DAY, DAY, "2027-01-01", "2027-01-07", null]);
  assert.equal(sh.redue("- [ ] a #x due:2026-12-31\n", "a #x due:2026-12-31|0", null), "- [ ] a #x\n");
  assert.equal(sh.asTyped(sh.list("- [ ] a #x due:2026-12-31")[0]), "a #x @2026-12-31");
});
test("what the bar in the tab row is told", () => {
  const f = `- [ ] any\n- [ ] late due:2026-12-01\n- [x] was done:${DAY}\n- [x] old done:2026-12-30\n`;
  assert.deepEqual(sh.told(sh.list(f), DAY), { open: 2, dues: ["2026-12-01"], first: "late", done: { day: DAY, n: 1 } });
  assert.deepEqual(sh.told([], DAY), { open: 0, dues: [], first: "", done: { day: DAY, n: 0 } });
});
