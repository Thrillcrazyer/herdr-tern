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
test("Claude's models are asked of its command line, and stand by their price", () => {
  const home = mkdtempSync(join(tmpdir(), "tern-models-")), bin = join(home, "bin"), win = process.platform === "win32"; mkdirSync(bin);
  const row = (value, displayName, more = {}) => ({ value, resolvedModel: `claude-${value}-9`, displayName, supportedEffortLevels: ["low", "max"], ...more });
  const say = (models) => writeFileSync(join(home, "say.js"), `let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{if(JSON.parse(s).request.subtype==="initialize")console.log(${JSON.stringify(JSON.stringify({ type: "control_response", response: { response: { models } } }))})})`);
  const cost = (of) => writeFileSync(join(home, ".claude.json"), JSON.stringify({ additionalModelCostsCache: Object.fromEntries(Object.entries(of).map(([k, v]) => [`claude-${k}-9`, { outputTokens: v }])) }));
  if (win) writeFileSync(join(bin, "claude.cmd"), `@"${process.execPath}" "${join(home, "say.js")}"\r\n`); else writeFileSync(join(bin, "claude"), `#!/bin/sh\nexec "${process.execPath}" "${join(home, "say.js")}"\n`, { mode: 0o755 });
  const run = () => m.found(spawnSync(process.execPath, ["-e", m.SCRIPT], { env: { SystemRoot: process.env.SystemRoot, ComSpec: process.env.ComSpec, PATH: win ? bin : `${bin}:/bin:/usr/bin`, HOME: home, USERPROFILE: home, TEMP: home, TMPDIR: home }, encoding: "utf8" }).stdout), ids = (all) => all.claude.list.map(([id]) => id);
  try {
    say([row("default", "Default"), row("opus", "Opus 9"), row("saga", "Saga 1"), row("fable", "Fable 9"), row("haiku", "Haiku 9"), row("claude-opus-8", "Opus 8", { overflow: true })]);
    cost({ opus: 20, saga: 90, fable: 40, haiku: 1 }); const all = run(); assert.deepEqual(ids(all), ["saga", "fable", "opus", "haiku"]); // one nobody here has heard of
    assert.deepEqual(all.claude.list[0], ["saga", "Saga 1", ["low", "max"], ""]); assert.equal(m.labelOf(all, "claude", "opus").name, "Opus 9"); assert.equal(m.lightest(all), "claude:haiku");
    assert.deepEqual(m.forShort(all, "claude", "claude:haiku").map((x) => x.name), ["Haiku 9", "Opus 9", "Fable 9", "Saga 1"]);
    cost({ opus: 20 }); assert.deepEqual(ids(run()), ["saga", "fable", "opus", "haiku"]);
    say([]); assert.deepEqual(ids(run()), ["fable", "opus", "sonnet", "haiku"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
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
test("for a short question: every model once, the light ones first, with the lowest effort", () => {
  const all = { claude: { list: [["opus", "Opus"], ["haiku", "Haiku"]] }, codex: { list: [["a", "A"], ["b", "B"]] }, agy: { list: [["n-h", "Gemini Neon (High)"], ["n-l", "Gemini Neon (Low)"], ["h-l", "Gemini Hydrogen (Low)"], ["o", "Orchestrator (Neon)"], ["p-m", "Claude Opus 5.5 (Medium)"], ["s-m", "Claude Sonnet 5.5 (Medium)"]] } };
  const see = (agent, now) => m.forShort(all, agent, now).map((x) => `${x.on ? "*" : ""}${x.name}=${x.pick}`).join(" | ");
  assert.equal(see("claude", "claude:haiku"), "*Haiku=claude:haiku | Opus=claude:opus"); assert.equal(see("codex", "claude:haiku"), "B=codex:b | A=codex:a");
  assert.equal(see("agy", "agy:n-h"), "Hydrogen=agy:h-l | *Neon=agy:n-l | Orchestrator (Neon)=agy:o | Sonnet 5.5=agy:s-m | Opus 5.5=agy:p-m"); assert.equal(see("codex", "codex:old"), "*old=codex:old | B=codex:b | A=codex:a"); assert.equal(see("new", "claude:haiku"), "");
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
