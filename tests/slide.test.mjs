// node --test tests/   (the Todo shelf on its way over the panel)
import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
// The module asks Herdr for the room between panes, which isn't needed here.
const text = readFileSync(new URL("../mods/tern/slide.js", import.meta.url), "utf8").replace(/^import .*"herdr";$/m, "const layoutOptions = () => null;");
const { way, step, edge, begin, end, BAR } = await import(`data:text/javascript,${encodeURIComponent(text)}`);
test("over a panel the layout comes last going down, and first going up", () => {
  const down = { folded: false, high: 300, alone: false }, up = { ...down, folded: true };
  assert.deepEqual(way(down, BAR + 8, 8), { from: BAR, to: 300 }); assert.equal(way(down, 308, 8), null);
  assert.equal(way(up, 308, 8), null); assert.deepEqual(way(up, BAR + 8, 8), { from: 300, to: BAR });
});
test("alone it is the other way round", () => {
  const down = { folded: false, high: 700, alone: true };
  assert.equal(way(down, BAR + 8, 8), null); assert.deepEqual(way(down, null, 8), { from: BAR, to: 700 }); assert.deepEqual(way({ ...down, folded: true }, null, 8), { from: 700, to: BAR });
});
test("the first who draws it has the clock started; it slows down and ends where it goes", () => {
  const view = {}, other = {}, later = [], cx = { timer: { after: (_ms, f) => later.push(f) }, notify() {} };
  assert.equal(step(view, cx, 44), null); begin(false, 300, false, null, () => {});
  assert.ok(step(view, cx, 44).at === 36); step(view, cx, 44); assert.equal(later.length, 1); step(other, cx, 44); assert.equal(later.length, 2); assert.equal(step(view, cx, 308), null);
  end(); assert.equal(step(view, cx, 44), null); later[0](cx); assert.equal(later.length, 2);
  const w = { from: 36, to: 300 }, at = [0, 60, 120, 180, 5000].map((ms) => edge(w, ms)); assert.equal(at[0], 36); assert.equal(at[4], 300); assert.ok(at[1] - at[0] > at[2] - at[1] && at[2] - at[1] > at[3] - at[2]);
});
