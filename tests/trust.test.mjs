import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
register("data:text/javascript," + encodeURIComponent('export async function resolve(s,c,n){return s==="herdr"?{url:"data:text/javascript,export const exec=(...a)=>globalThis.EXEC(...a)",shortCircuit:true}:n(s,c)}'));
const { vouch, forget } = await import("../mods/tern/trust.js");

test("a copy is trusted by Antigravity only when the folder it came from is, and only as long as it is there", async () => {
  const home = mkdtempSync(join(tmpdir(), "tern-trust-")), dir = join(home, ".gemini/antigravity-cli"), file = join(dir, "settings.json"), at = (x) => resolve(home, x); let ran = 0;
  globalThis.EXEC = async (_c, a) => { ran++; const r = spawnSync(process.execPath, a, { env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; };
  const list = () => JSON.parse(readFileSync(file, "utf8")).trustedWorkspaces, copy = { root: at("my proj"), sub: "", at: at("trees/todo 1") };
  try {
    assert.equal(await vouch("agy", copy), false); assert.ok(!existsSync(dir)); // no list, none is made
    mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify({ model: "M", trustedWorkspaces: [home, at("other")] }));
    assert.equal(await vouch("agy", copy), false); assert.equal(list().length, 2); // a folder above it isn't enough
    writeFileSync(file, JSON.stringify({ model: "M", trustedWorkspaces: [at("my proj")] })); ran = 0;
    assert.equal(await vouch("claude", copy), false); assert.equal(await vouch("agy", null), false); assert.equal(ran, 0);
    assert.equal(await vouch("agy", { ...copy, sub: "app" }), false); // another folder of it was trusted, not this one
    assert.equal(await vouch("agy", copy), true); assert.equal(await vouch("agy", copy), true); assert.deepEqual(list(), [at("my proj"), at("trees/todo 1")]); assert.equal(JSON.parse(readFileSync(file, "utf8")).model, "M");
    await forget(copy); assert.deepEqual(list(), [at("my proj")]); await forget({ root: at("my proj"), sub: "", at: at("my proj") }); assert.deepEqual(list(), [at("my proj")]);
    writeFileSync(file, "{ // mine"); assert.equal(await vouch("agy", copy), false); assert.equal(readFileSync(file, "utf8"), "{ // mine"); assert.deepEqual(readdirSync(dir), ["settings.json"]);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
