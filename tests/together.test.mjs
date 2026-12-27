import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { command, spot, tabsFor } from "../mods/tern/together.js";
import * as t from "../mods/tern/todos.js";

test("panes stay about as large, and a full tab says so", () => {
  let panes = [{ pane: "a", w: 1900, h: 1400 }];
  for (let i = 0; i < 5; i++) { const s = spot(panes); panes = [...panes.filter((p) => p.pane !== s.pane), { pane: s.pane, ...s.half }, { pane: `n${i}`, ...s.half }]; }
  assert.equal(panes.length, 6);
  const areas = panes.map((p) => p.w * p.h); assert.ok(Math.max(...areas) / Math.min(...areas) <= 2); assert.ok(panes.every((p) => p.w >= 475 && p.h >= 300));
  assert.equal(spot([{ pane: "a", w: 2000, h: 700 }]).direction, "right"); assert.equal(spot([{ pane: "a", w: 700, h: 900 }]).direction, "down");
  const small = (n) => Array.from({ length: n }, (_, i) => ({ pane: `${i}`, w: 500, h: 400 })); assert.ok(spot(small(5))); assert.equal(spot(small(6)), null);
  assert.equal(spot([]), null); assert.deepEqual(spot([{ pane: "x" }]), { pane: "x", direction: "right", half: null });
});

test("a to-do's agent goes where the others are, else to the shown tab", () => {
  const p = [{ tab: "1", terminal: "t1" }, { tab: "2", terminal: "t2" }, { tab: "2", terminal: "t3" }, { tab: "3", terminal: "t4" }, { tab: "1", terminal: null }];
  assert.deepEqual(tabsFor("1", p, new Set()), ["1"]); assert.deepEqual(tabsFor("1", p, new Set(["t4", "t2", "t3"])), ["2", "3", "1"]);
  assert.deepEqual(tabsFor("3", p, new Set(["t4", "t2", "t3"])), ["3", "2"]); assert.deepEqual(tabsFor(null, p, new Set()), []);
});

test("the command goes to the folder and hands the task over unchanged", { timeout: 60_000 }, (x) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "it's ")), say = path.join(dir, "say.mjs"), task = "이건 \"작업\" it's ‘a’ $HOME `x` %PATH%\nline \\ 2 & more";
  fs.writeFileSync(say, "console.log('@@'+JSON.stringify([process.cwd(),process.argv[2]]))");
  const [cmd, ...args] = command(dir, ["node", say, task]);
  if (cmd === "pwsh") { try { execFileSync("where", ["pwsh"], { stdio: "ignore" }); } catch { return x.skip("no pwsh"); } args[0] = "-NoProfile"; }
  // The shell left open afterwards has no terminal here, and on a Mac ends with 1 for that: what counts is what was handed over.
  const r = spawnSync(cmd, args, { input: "", stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, SHELL: cmd === "sh" ? "/bin/sh" : process.env.SHELL ?? "" }, encoding: "utf8" });
  assert.ok(r.stdout?.includes("@@"), `${r.error ?? r.status}: ${r.stdout}`);
  const got = JSON.parse(r.stdout.split("@@")[1].split("\n")[0]);
  const real = fs.realpathSync.native; // also makes one of Windows' short names (RUNNER~1) and the long one
  assert.equal(real(got[0]), real(dir)); assert.equal(got[1], task);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a card from before, known by its tab, keeps its rounds when it is known by its terminal", () => {
  const b = t.parse("## Doing\n\n- [ ] A\n"), c = t.cardsOf(b)[0];
  t.setLink(c, { run: "tab1" }); t.setAsked(c, [{ at: 1, turn: 3, run: "tab1", text: "x" }, { at: 1, turn: 9, run: "older", text: "y" }]);
  t.moved(c, "box/t7"); assert.equal(t.link(c).run, "box/t7"); assert.equal(t.turnOf(c), 3); assert.deepEqual(t.asked(c).map((x) => x.run), ["box/t7", "older"]);
});
