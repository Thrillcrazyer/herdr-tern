// Only the agents that are installed are offered.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
globalThis.herdr = { shared: {}, agents: [], asked: 0 };
const fake = `const h = globalThis.herdr;
export const checking = () => false, shared = (k) => h.shared[k], setShared = (k, v) => { h.shared[k] = v; };
export const knownAgents = async ({ on }) => { h.asked++; if (h.fail) throw new Error("no"); return h.agents[on ?? ""] ?? []; };`;
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s,c,n){return s==="herdr"?{url:${JSON.stringify("data:text/javascript," + encodeURIComponent(fake))},shortCircuit:true}:n(s,c)}`));
const { look, present, read, usual } = await import("../mods/tern/present.js");
const LIST = [{ id: "claude" }, { id: "codex" }, { id: "agy" }], ids = (...a) => present(LIST, ...a).map((x) => x.id);

test("until somebody looked all are offered, then only what is installed", async () => {
  assert.deepEqual(ids(), ["claude", "codex", "agy"]);
  herdr.agents = { "": [{ key: "claude", run: ["claude"], installed: false }, { key: "codex", run: ["codex"], installed: true }, { key: "antigravity", run: ["agy"], installed: false }], box: [{ key: "claude", run: ["claude"], installed: true }] };
  assert.equal(await look(LIST), true);
  assert.deepEqual(ids(), ["codex"]);
  assert.deepEqual(ids(null, "agy"), ["codex", "agy"]); // picked before
  assert.equal(usual(LIST, "claude"), "codex"); assert.equal(usual(LIST, "codex"), "codex");
  assert.equal(await look(LIST), false); assert.equal(herdr.asked, 1); // not again so soon
});
test("each computer has its own, and one that can't be asked keeps what was known", async () => {
  assert.equal(await look(LIST, "box"), true);
  assert.deepEqual(ids("box"), ["claude", "codex", "agy"]); // it said nothing of the other two
  herdr.fail = true; assert.equal(await look(LIST, "away"), false); assert.deepEqual(ids("away"), ["claude", "codex", "agy"]);
  assert.deepEqual(ids(), ["codex"]);
});
test("none installed: none offered", () => {
  herdr.shared["tern.installed"] = { "": { claude: false, codex: false, agy: false } };
  assert.deepEqual(ids(), []); assert.equal(usual(LIST, "claude"), "claude");
});
test("an agent is told by its key or by its command", () => assert.deepEqual(read([{ key: "claude-code", run: ["claude"], installed: true }, { key: "x" }], LIST), { claude: true }));
test("both mods have the same file", () => assert.equal(readFileSync(new URL("../mods/tern/present.js", import.meta.url), "utf8"), readFileSync(new URL("../mods/tern-pane/present.js", import.meta.url), "utf8")));
