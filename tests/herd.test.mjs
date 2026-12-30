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
test("at a run it goes through all its poses, one way for each request", async () => {
  const source = readFileSync(at("tern/gallop.js"), "utf8").replace(/^import .*$/m, ""), { POSES, STEPS, flips, toLeft } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  for (const who of ["claude", "codex", "antigravity"]) assert.ok(readFileSync(at(`tern/icons/herdy/${who}-run.svg`), "utf8").includes(`viewBox="0 0 ${128 * POSES} 256"`));
  const open = (on, v) => { const { from, to } = flips(30, on); return Math.max(0, Math.min(30, from + (to - from) * v)); }, seen = {};
  for (let i = 0; i <= 1000; i++) { const x = STEPS.reduce((sum, on) => sum + open(on, i / 1000), 0), k = x % 30 ? "between" : x / 30; seen[k] = (seen[k] ?? 0) + 1; }
  for (let k = 0; k < POSES; k++) assert.ok(seen[k] > (k && k < POSES - 1 ? 230 : 110), JSON.stringify(seen)); // the ends come twice in a row
  assert.ok((seen.between ?? 0) <= 4, JSON.stringify(seen)); // half of two poses would show
  const ways = Array.from({ length: 400 }, (_, i) => toLeft(`s${i % 7}${1798638000000 + i * 1000}`)), left = ways.filter(Boolean).length;
  assert.ok(left > 140 && left < 260, String(left));
  assert.equal(toLeft("a1"), toLeft("a1"));
});
