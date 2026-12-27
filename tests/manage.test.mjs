import test from "node:test";
import assert from "node:assert/strict";
import { actionsIn, brief, idOf, inWords, plain } from "../mods/tern/bridge/manage.mjs";
import { planIn, readable } from "../mods/tern/bridge/plan.mjs";

const block = (x) => `Two things.\n\n\`\`\`tern-board\n${typeof x === "string" ? x : JSON.stringify(x)}\n\`\`\``;

test("a proposal is read, and only what the board can do", () => {
  const p = actionsIn(block({ actions: [{ do: "start", card: "@a1" }, { do: "tell", card: "a1", text: " also this " }, { do: "tell", card: "@a1" }, { do: "idea", title: "New\nwork", plan: true }, { do: "idea" }, { do: "after", card: "@b", after: ["@a1", ""] }, { do: "after", card: "@b" }, { do: "edit", card: "@b", notes: "" }, { do: "edit", card: "@b" }, { do: "format", card: "@b" }, { do: "delete" }, { do: "choose", card: "@g", options: ["This"] }, { do: "choose", card: "@g" }, null] }));
  assert.deepEqual(p, [{ do: "start", card: "a1" }, { do: "tell", card: "a1", text: "also this" }, { do: "idea", title: "New work", notes: "", plan: true }, { do: "after", card: "b", after: ["a1"] }, { do: "edit", card: "b", notes: "" }, { do: "choose", card: "g", options: ["This"] }]);
  for (const x of ["", null, "tern-board", block("{broken"), block({ actions: [] }), block({}), block("null"), block({ actions: [{ do: "start", card: "@a" }] }).slice(0, -8)]) assert.equal(actionsIn(x), null);
});
test("what it is told is no proposal, and the person doesn't read the blocks", () => {
  const b = brief({ space: "앱", file: "C:/x/now.md", folder: "/w", there: "box" });
  assert.equal(actionsIn(b), null); assert.equal(planIn(b), null); for (const x of ["앱", "C:/x/now.md", "hc exec --on box"]) assert.ok(b.includes(x), x);
  assert.equal(plain(b), "**Manage this board**"); assert.equal(readable(b), "**Manage this board**");
  assert.equal(readable(block({ actions: [] })), "Two things."); assert.equal(readable(block({ actions: [1] }).slice(0, 40)), "Two things."); assert.equal(readable("plain"), "plain");
});
test("actions in words name the cards as the board does", () => {
  const n = { a: "Login", b: "Tests" };
  assert.deepEqual(inWords({ do: "after", card: "b", after: ["a", "zz"] }, n), { verb: "Order", what: "Tests", more: "after Login, a card that is gone" });
  assert.equal(inWords({ do: "after", card: "b", after: [] }, n).more, "waits for nothing"); assert.equal(inWords({ do: "delete", card: "q" }, n).what, "a card that is gone");
  const x = block({ actions: [{ do: "start", card: "@a" }] }); assert.equal(idOf("k", x), idOf("k", x)); assert.notEqual(idOf("k", x), idOf("k", block({ actions: [{ do: "start", card: "@b" }] })));
});
test("the manager can say what came of a step of the person", () => {
  const [a, b] = actionsIn(block({ actions: [{ do: "done", card: "@a", text: "They agreed" }, { do: "done", card: "@b" }] }));
  assert.deepEqual([a, b], [{ do: "done", card: "a", text: "They agreed" }, { do: "done", card: "b" }]); assert.equal(inWords(a, { a: "Ask" }).more, "They agreed");
});
