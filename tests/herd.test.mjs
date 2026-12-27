// Herdy as an agent: one file in three mods, and a picture for each agent, awake and asleep.
import test from "node:test"; import assert from "node:assert/strict"; import { existsSync, readFileSync } from "node:fs";
const at = (p) => new URL(`../mods/${p}`, import.meta.url);
test("the three mods draw it alike, with every picture there", () => {
  const [a, b, c] = ["tern", "tern-tabs", "tern-pane"].map((m) => readFileSync(at(`${m}/herd.js`), "utf8")); assert.equal(a, b); assert.equal(a, c);
  for (const who of ["claude", "codex", "antigravity"]) for (const how of ["", "-sleep", "-wool"]) for (const big of ["", "-big"]) assert.ok(existsSync(at(`tern/icons/herdy/${who}${how}${big}.svg`)), who + how + big);
  for (const part of ["face", "horns", "eyes-idle", "eyes-ask", "eyes-work", "zz"]) assert.ok(existsSync(at(`tern/icons/herdy/${part}.svg`)), part);
});
test("a bot's dog has every mood", () => {
  for (const part of ["head", "ears", "inner", "blaze", "idle", "ask", "done", "sleep", "fail", "work", "cursor", "lids", "shut"]) assert.ok(existsSync(at(`tern/icons/dog/${part}.svg`)), part);
});
