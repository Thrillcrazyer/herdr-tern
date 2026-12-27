// Programs over time: shares from two looks, the past kept by name, an order that holds still.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { command, processes, usage } from "../mods/tern/bridge/stats.mjs";

// meters.js without Herdr around it: these functions ask it nothing.
const file = join(mkdtempSync(join(tmpdir(), "tern-meters-")), "meters.mjs");
writeFileSync(file, readFileSync(new URL("../mods/tern/meters.js", import.meta.url), "utf8").replace(/^import .*$/gm, ""));
const { follow, largest, parseTop } = await import(pathToFileURL(file));

const p = (pid, name, time, age = 100, mem = 10) => ({ pid, name, time, age, mem });

test("CPU is what was used between two looks, of the whole computer", () => {
  const [node, idle] = usage([p(1, "node", 50), p(2, "node", 5), p(3, "idle", 900)], [p(1, "node", 51), p(2, "node", 7), p(3, "idle", 900)], 2, 4);
  assert.deepEqual(node, { name: "node", cpu: 37.5, mem: 20, count: 2, age: 100, pids: [2, 1] });
  assert.equal(idle.cpu, 0); // however much it used before
});
test("one that just began counts, one whose number was given again doesn't inherit", () => {
  assert.equal(usage([], [p(9, "new", 1, 1)], 2, 1)[0].cpu, 50);
  assert.equal(usage([], [p(9, "unseen", 500, 9000)], 2, 1)[0].cpu, 0);
  assert.equal(usage([p(9, "a", 3)], [p(9, "b", 400, 9000)], 2, 1)[0].cpu, 0);
});
test("the past goes on by program, also through a look that missed it", () => {
  const r = (name, cores, mem = 5) => ({ name, cores, mem, count: 1, pid: 1 });
  let rows = follow(null, { cpu: [r("a", 1)], mem: [r("a", 1), r("b", 0)], gpu: [] }, 1000);
  assert.deepEqual(rows.map((x) => x.key), ["a", "b"]);
  rows = follow(rows, { cpu: [r("b", 2)], mem: [], gpu: [] }, 4000);
  assert.deepEqual(largest(rows, "cores").map((x) => x.key), ["b"]);
  rows = follow(rows, { cpu: [r("a", 3)], mem: [], gpu: [] }, 7000);
  assert.deepEqual(rows.find((x) => x.key === "a").points.map((x) => x.cores), [1, 0, 3]);
  assert.ok(!follow(follow(rows, { cpu: [r("b", 1)], mem: [], gpu: [] }, 10_000), { cpu: [r("b", 1)], mem: [], gpu: [] }, 90_000).some((x) => x.key === "a"));
});
test("the order goes by the last looks together", () => {
  const row = (key, ...v) => ({ key, points: v.map((cores) => ({ cores })) });
  assert.deepEqual(largest([row("steady", 5, 5, 5), row("blip", 0, 0, 9), row("none", 0, 0, 0)], "cores").map((r) => r.key), ["steady", "blip"]);
});
test("another computer's lists: GPU memory beside the rest, `ps` averages left out", () => {
  const rows = follow(null, parseTop("cpu 7 me 250.0 2.0g python\nmem 7 me 99.0 2097152 python\nmem 8 me 40.0 1048576 java\ngpu 7 me 0 4096 python"), 1);
  assert.deepEqual(rows.map((r) => [r.key, r.cores, r.mem, r.vram ?? null]), [["7 python", 2.5, 2147483648, 4294967296], ["8 java", 0, 1073741824, null]]);
});
test("this computer's programs, with this one among them", async () => {
  const until = Date.now() + 1500; const spin = setInterval(() => { const t = Date.now(); while (Date.now() - t < 40 && t < until); }, 50);
  const [a, b] = await Promise.all([processes(), processes()]); clearInterval(spin);
  assert.equal(a, b); assert.ok(a.cpu.length > 0 && a.mem[0].mem > 0);
  assert.ok(a.cpu.some((r) => /node/i.test(r.name) && r.cpu > 0 && r.age >= 0), JSON.stringify(a.cpu.slice(0, 5)));
  assert.match((await command({ pid: process.pid })).command, /node/i);
});
test("the bridge itself loads", () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("../mods/tern/bridge/server.mjs", import.meta.url)), "nothing"], { encoding: "utf8" });
  assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /^usage:/);
});
