import test from "node:test";
import assert from "node:assert/strict";
import { cardIn, grill, interview, planIn, readable } from "../mods/tern/bridge/plan.mjs";

const block = (x) => `Here you go.\n\n\`\`\`tern-plan\n${typeof x === "string" ? x : JSON.stringify(x)}\n\`\`\`\n`;

test("the plan is read from the agent's message", () => {
  const p = planIn(block({ summary: " Two steps ", tasks: [{ id: "a", title: "First\nthing", tags: ["x"], subtasks: ["one", ""], notes: "n" }, { id: "b", title: "Second", after: ["a", "a", "nope"] }, { title: "" }] }));
  assert.equal(p.summary, "Two steps");
  assert.deepEqual(p.tasks, [{ id: "a", title: "First thing", after: [], tags: ["x"], subtasks: ["one"], notes: "n" }, { id: "b", title: "Second", after: ["a"], tags: [], subtasks: [], notes: "" }]);
});
test("what isn't a plan is none", () => {
  for (const x of ["", null, "```json\n{\"tasks\":[{\"title\":\"x\"}]}\n```", block("{broken"), block({ tasks: [] }), block("null"), "```tern-plan\n{\"tasks\":[{\"title\":\"half"]) assert.equal(planIn(x), null);
  assert.equal(planIn(block({ tasks: [{ title: "old" }] }) + block({ tasks: [{ title: "new" }] })).tasks[0].title, "new");
});
test("a circle is opened", () => {
  const p = planIn(block({ tasks: [{ id: "a", title: "A", after: ["c", "a"] }, { id: "b", title: "B", after: ["a"] }, { id: "c", title: "C", after: ["b"] }] }));
  assert.deepEqual(p.tasks.map((x) => x.after), [["c"], ["a"], []]);
});
test("the interview says what there is, and isn't itself a plan", () => {
  const s = interview({ idea: "앱 만들기", notes: "메모", board: [{ id: "h", title: "하나", stage: "Todo", own: true }], into: "앱", there: { machine: "pc", folder: "D:/x" } });
  for (const x of ["앱 만들기", "메모", "`@h` [Todo] 하나", "hc exec --on pc"]) assert.ok(s.includes(x), x);
});

test("plan: the person reads a list, not the block", () => {
  const b = 'Good.\n\n```tern-plan\n{"tasks":[{"id":"a","title":"One"},{"id":"b","title":"Two","after":["a"]}]}\n```';
  assert.equal(readable(b), "Good.\n\n**To-dos for the board**\n\n1. One\n2. Two (after 1)");
  assert.equal(readable(b.slice(0, 40)), "Good.\n\n_The to-dos…_");
  assert.equal(readable(interview({ idea: "앱", notes: "메모", board: [{ id: "k", title: "x", stage: "Todo" }] })), "**Plan this idea**\n\n앱\n\n메모"); assert.equal(readable(interview({ idea: "앱" })), "**Plan this idea**\n\n앱");
  assert.equal(readable("```js\n1\n```"), "```js\n1\n```");
});

test("the interview looks at the other cards, and the plan can name them", () => {
  const s = interview({ idea: "x", board: [{ id: "k1", title: "로그인", stage: "Doing", idea: "앱", after: ["k0"], notes: "auth.js" }] });
  for (const x of ["`@k1` [Doing] 로그인", "after @k0", "auth.js", '"related"', "has to do with each card"]) assert.ok(s.includes(x), x);
  assert.ok(!/related|on the board/.test(interview({ idea: "x" })));
  assert.equal(planIn(s), null); // an agent that quotes what it was told has made no plan
  const p = planIn(block({ tasks: [{ id: "a", title: "A", after: ["@k1", "zz"] }], changes: [{ card: "@k2", after: ["a"], note: "n" }, { card: "a" }], related: [{ a: "a", b: "@k3", why: "same file" }, { a: "a", b: "a" }] }));
  assert.deepEqual([p.tasks[0].after, p.changes, p.related], [["@k1"], [{ card: "@k2", after: ["a"], note: "n" }], [{ a: "a", b: "@k3", why: "same file" }]]);
});
test("choices: one of, or one or more of, and where it is added", () => {
  const tasks = ["a", "b", "c", "d"].map((id) => ({ id, title: id.toUpperCase(), after: id === "a" ? [] : id === "d" ? ["b", "c"] : ["a"] }));
  const p = planIn(block({ tasks, into: "@k9", choices: [{ kind: "xor", question: "Which?", after: ["a", "d", "b", "zz"], options: [{ label: "This", tasks: ["b", "nope"] }, { label: "That", tasks: ["c", "b"] }, { label: "" }] }, { kind: "or", question: "Alone", options: [{ label: "x" }] }, null] }));
  assert.equal(p.into, "@k9"); assert.deepEqual(p.choices, [{ kind: "xor", question: "Which?", after: ["a"], options: [{ label: "This", tasks: ["b"] }, { label: "That", tasks: ["c"] }] }]);
  assert.match(readable(block({ tasks, choices: [{ kind: "or", question: "Which?", options: [{ label: "This", tasks: ["b"] }, { label: "None" }] }] })), /\*\*One or more of:\*\* Which\?\n- This \(2\)\n- None/);
  assert.equal(planIn(block({ tasks, into: "k9" })).into, null); assert.deepEqual(planIn(block({ tasks })).choices, []);
});
test("one to-do is the rule, and an addition can go into a card that is there", () => {
  const s = interview({ idea: "x", board: [{ id: "k1", title: "A", stage: "Todo" }] }), alone = interview({ idea: "x" });
  for (const x of [s, alone]) { assert.match(x, /One to-do is the rule/); assert.ok(!/2 to 8|undefined/.test(x)); }
  assert.match(s, /still in Todo/); assert.ok(!/still in Todo/.test(alone));
  const only = block({ tasks: [], changes: [{ card: "@k1", note: "Also in dark" }] });
  assert.equal(planIn(only).changes[0].note, "Also in dark"); assert.match(readable(only), /\*\*Added to to-dos that are there\*\*\n\n- Also in dark/);
  assert.equal(planIn(block({ tasks: [], changes: [{ card: "@k1", after: [] }] })), null);
  assert.deepEqual(planIn(block({ tasks: [{ title: "a", fresh: true }, { title: "b", fresh: "no" }] })).tasks.map((x) => x.fresh), [true, undefined]);
});
test("a plan can hold steps of the person", () => {
  const b = block({ tasks: [{ id: "a", title: "Ask", who: "me" }, { id: "b", title: "Build", after: ["a"], who: "you" }] });
  assert.deepEqual(planIn(b).tasks.map((x) => x.me), [true, undefined]); assert.match(readable(b), /1\. Ask \(yours\)\n2\. Build \(after 1\)/);
  assert.match(interview({ idea: "x", board: [{ id: "k", title: "Ask", stage: "Todo", me: true }] }), /Ask \(I do this one myself\)/);
});
test("questions about one step: what it says, and what it came to", () => {
  const ask = grill({ task: "로그인 만들기", notes: "메모", subtasks: ["하나"], idea: { title: "앱", notes: "" }, prior: [{ title: "설정", result: "db.js" }], others: [{ title: "배포", stage: "Todo" }], there: { machine: "pc", folder: "D:/x" } });
  for (const x of ["로그인 만들기\n\n- 하나\n\n메모", "step of: 앱", "- 설정: db.js", "- [Todo] 배포", "hc exec --on pc"]) assert.ok(ask.includes(x), x);
  assert.equal(cardIn(ask), null); assert.equal(readable(grill({ task: "x" })), "**Make this step clear**\n\nx"); assert.equal(planIn(ask), null);
  const said = (x) => `OK\n\n\`\`\`tern-card\n${JSON.stringify(x)}\n\`\`\``, is = { title: "Login", subtasks: ["a", ""], notes: "Use X", more: [{ title: "Key", where: "before" }, { title: "Docs", where: "?" }, {}] };
  assert.deepEqual(cardIn(said(is)), { title: "Login", subtasks: ["a"], notes: "Use X", more: [{ title: "Key", where: "before", notes: "" }, { title: "Docs", where: "after", notes: "" }] });
  for (const x of ["", null, said({ title: "only" }), "```tern-card\n{broken\n```"]) assert.equal(cardIn(x), null);
  assert.equal(readable(said(is)), "OK\n\n**Written on the step: Login**\n\n- a\n\nUse X\n\n**Also to do**\n\n- Key\n- Docs"); assert.equal(readable(said(is).slice(0, 30)), "OK\n\n_The step…_");
});
