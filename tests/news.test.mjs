// What flows by at the window's foot.
import test from "node:test";
import assert from "node:assert/strict";
import { FAR, HALF, MOST, SPEED, goneBy, halfOf, news, zeroOf } from "../mods/tern/news.js";
const now = 100 * 3_600_000, T = (h, ask, more = {}) => ({ at: now - h * 3_600_000, ask, got: "", state: "done", ...more });

test("the latest of the last day, the latest first", () => {
  const s = { a: { turns: [T(30, "long ago"), T(5, "fix it", { got: "**Fixed** `x`" }), T(1, "more", { state: "working" })] }, b: { turns: [T(2, "test", { state: "error", got: "No" }), T(3, "seen before", { old: true })] }, c: { turns: [T(40, "still on", { state: "working" })] } };
  const see = (o) => news(s, { now, ...o }).map((x) => [x.ask, x.state, x.got]);
  assert.deepEqual(see(), [["more", "working", ""], ["test", "error", "No"], ["fix it", "done", "Fixed x"], ["still on", "working", ""]]);
  assert.equal(see({ live: (id) => (id === "a" ? "needs" : null) })[0][1], "needs");
  assert.deepEqual(news(null), []);
});
test("in the model's words with AI mode, and never long", () => {
  const s = { a: { turns: [T(1, "가".repeat(200), { got: "x".repeat(200), sum: { ask: "Title", got: "Done so" } })] } };
  assert.deepEqual(news(s, { now, ai: true }).map((x) => [x.ask, x.got]), [["Title", "Done so"]]);
  const [x] = news(s, { now }); assert.equal([...x.ask].length, 60); assert.equal([...x.got].length, 90);
  assert.equal(news({ a: { turns: Array.from({ length: 40 }, (_, n) => T(n / 10, `${n}`)) } }, { now }).length, MOST);
});
test("the loop's clock is read off a ruler, on its way there and back", () => {
  const zero = 5000, ruler = (t) => { const u = ((t - zero) % (2 * HALF)) / HALF; return [t, FAR * (u < 1 ? u : 2 - u)]; };
  for (const t of [zero, zero + 90_000, zero + HALF + 1000, zero + 2 * HALF - 1000]) assert.ok(Math.abs(zeroOf(ruler(t), ruler(t + 250)) - zero) < 0.01, String(t));
  assert.equal(goneBy(zero, zero + 3000), 3 * SPEED); assert.equal(goneBy(zero, zero + HALF + 3000), 3 * SPEED); // left in both halves
  assert.deepEqual([halfOf(zero, zero + 1), halfOf(zero, zero + HALF + 1)], [0, 1]);
});
