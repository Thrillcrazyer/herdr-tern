import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s,c,n){return s==="herdr"?{url:"data:text/javascript,export const exec=async()=>({stdout:String()})",shortCircuit:true}:n(s,c)}'));
const m = await import("../mods/tern/models.js");

test("what each command line offers is read, whatever is missing", () => {
  const home = mkdtempSync(join(tmpdir(), "tern-models-")), run = () => m.found(`hello\n${spawnSync(process.execPath, ["-e", m.SCRIPT], { env: { SystemRoot: process.env.SystemRoot, PATH: "", HOME: home, USERPROFILE: home }, encoding: "utf8" }).stdout}`);
  try {
    assert.deepEqual([run().claude.now, run().codex, run().agy], ["", { now: "", eff: "", list: [] }, { now: "", list: [] }]);
    for (const d of [".claude", ".codex", ".gemini/antigravity-cli"]) mkdirSync(join(home, d), { recursive: true });
    writeFileSync(join(home, ".claude/settings.json"), '{"model":"opus","effortLevel":"high"}'); writeFileSync(join(home, ".gemini/antigravity-cli/settings.json"), '{"model":"Gemini Helium (High)"}');
    writeFileSync(join(home, ".codex/config.toml"), 'model = "gpt-9"\nmodel_reasoning_effort = "medium"\n[profiles.x]\nmodel = "no"\n'); writeFileSync(join(home, ".codex/models_cache.json"), '{"models":[{"slug":"gpt-9","display_name":"GPT-9","visibility":"list","default_reasoning_level":"low","supported_reasoning_levels":[{"effort":"low"},{"effort":"ultra"}]},{"slug":"h","visibility":"hide"}]}');
    const all = run(); assert.deepEqual([all.claude.now, all.codex, all.agy.now], ["opus", { now: "gpt-9", eff: "medium", list: [["gpt-9", "GPT-9", ["low", "ultra"], "low"]] }, "Gemini Helium (High)"]); assert.equal(all.claude.list.length, 4); assert.equal(all.claude.eff, "high");
  } finally { rmSync(home, { recursive: true, force: true }); }
  assert.equal(m.found("nothing"), null);
});
test("names and commands", () => {
  const all = { claude: { list: [["opus", "Opus"]] }, codex: { list: [["gpt-9", "GPT-9"]] }, agy: { list: [["g-high", "Gemini Helium (High)"]] } }, n = (a, x) => m.nameOf(all, a, x);
  assert.deepEqual([n("claude", "opus"), n("claude", "claude-opus-5-6"), n("claude", "claude-haiku-4-5-20251001"), n("claude", "opus[1m]"), n("codex", "gpt-9"), n("agy", "g-high"), n("agy", "Gemini Helium (High)"), n("codex", "")], ["Opus", "Opus 5.6", "Haiku 4.5", "Opus", "GPT-9", "Helium · High", "Helium · High", ""]);
  assert.deepEqual(m.split("agy:x:y", "claude"), { agent: "agy", model: "x:y", effort: "", own: true }); assert.equal(m.split(null, "codex").agent, "codex");
  assert.deepEqual([m.argvOf("agy", "x"), m.argvOf("claude", "opus"), m.argvOf("codex", "")], [["agy", "--model", "x", "--prompt-interactive"], ["claude", "--model", "opus"], ["codex"]]);
  assert.deepEqual(m.split("claude:#high"), { agent: "claude", model: "", effort: "high", own: true }); assert.deepEqual(m.split(m.pickOf("codex", "g", "low")), { agent: "codex", model: "g", effort: "low", own: true });
  assert.deepEqual([m.argvOf("claude", "opus", "max"), m.argvOf("codex", "", "low"), m.argvOf("agy", "x", "low")], [["claude", "--model", "opus", "--effort", "max"], ["codex", "-c", "model_reasoning_effort=low"], ["agy", "--model", "x", "--prompt-interactive"]]);
  assert.ok(m.isModel("claude-opus-5-6[1m]") && !m.isModel("a b") && !m.isModel("x; rm") && !m.isModel(""));
});
test("models and efforts to pick", () => {
  const all = { claude: { now: "opus", eff: "", list: [["opus", "Opus"], ["haiku", "Haiku"]] }, codex: { now: "a", eff: "", list: [["a", "A", ["low", "ultra"], "low"], ["b", "B", ["low"], "low"]] }, agy: { now: "Gemini Neon (Medium)", list: [["n-h", "Gemini Neon (High)"], ["n-m", "Gemini Neon (Medium)"], ["c-m", "Gemini Carbon (Medium)"], ["o", "Orchestrator"]] } };
  const see = (pick) => { const c = m.choices(all, m.split(pick)), f = (l) => l.map((x) => `${x.on ? "*" : ""}${x.name}=${x.pick}`).join(" | "); return [f(c.models), f(c.efforts)]; };
  assert.deepEqual(see("claude:#high"), ["*Usual: Opus=claude:#high | Opus=claude:opus#high | Haiku=claude:haiku#high", "Usual=claude: | Low=claude:#low | Medium=claude:#medium | *High=claude:#high | XHigh=claude:#xhigh | Max=claude:#max"]);
  assert.deepEqual(see("codex:a#ultra"), ["Usual: A=codex:#ultra | *A=codex:a#ultra | B=codex:b", "Usual: Low=codex:a | Low=codex:a#low | *Ultra=codex:a#ultra"]);
  assert.deepEqual(see("agy:"), ["*Usual: Neon=agy: | Neon=agy:n-m | Carbon=agy:c-m | Orchestrator=agy:o", "*Medium=agy:n-m | High=agy:n-h"]);
  assert.deepEqual(see("agy:n-h"), ["Usual: Neon=agy: | *Neon=agy:n-h | Carbon=agy:c-m | Orchestrator=agy:o", "Medium=agy:n-m | *High=agy:n-h"]); assert.equal(see("agy:o")[1], "");
  assert.match(see("claude:claude-x-1")[0], /\*X 1=claude:claude-x-1/); assert.deepEqual(m.whole(all, m.split("codex:")), { agent: "codex", model: "a", effort: "low" });
});
