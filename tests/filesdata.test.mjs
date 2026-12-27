import test from "node:test"; import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process"; import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { ahead, around, badName, grepArgs, lineStart, markOf, newTrail, parseHits, parseMarks, sorted, statusArgs, step, visit } from "../mods/tern/filesdata.js";
import { READ } from "../mods/tern/gitdata.js";

const made = (repo) => {
  const dir = mkdtempSync(join(tmpdir(), "tern-files-")), git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: dir });
  mkdirSync(join(dir, "app", "한글 폴더"), { recursive: true }); mkdirSync(join(dir, "app", "out"));
  writeFileSync(join(dir, ".gitignore"), "out/\n"); writeFileSync(join(dir, "app", "a.js"), "one\nTwo needle.x\n"); writeFileSync(join(dir, "app", "out", "b.txt"), "needle.x\n");
  if (repo) { git("init", "-q"); git("add", "."); git("commit", "-qm", "x"); }
  writeFileSync(join(dir, "app", "한글 폴더", "c.md"), "a: Needle.x: b\r\nneedleyx\n");
  return dir;
};
const run = (dir, args) => spawnSync("git", [...READ, ...args], { cwd: dir, encoding: "utf8" }).stdout;

test("git's marks are by the folder shown, reach the folders around a change, and cover what is in an ignored one", () => {
  const dir = made(true); writeFileSync(join(dir, "app", "a.js"), "changed\n"); writeFileSync(join(dir, "top.txt"), "new");
  const whole = parseMarks(run(dir, statusArgs)), app = parseMarks(run(join(dir, "app"), statusArgs), "app/");
  assert.equal(whole.get("app/a.js"), "M"); assert.equal(whole.get("app"), "•"); assert.equal(whole.get("top.txt"), "U");
  assert.equal(app.get("a.js"), "M"); assert.ok(!app.has("top.txt"));
  assert.equal(markOf(app, "out/b.txt"), "ignored"); assert.equal(markOf(app, "한글 폴더/c.md"), "U"); assert.equal(markOf(app, "none"), null);
});
test("a search finds words as they are, in new files too, and leaves out what is ignored, in a repository or not", () => {
  for (const repo of [true, false]) {
    const dir = made(repo), r = parseHits(run(dir, grepArgs("needle.x", { repo })));
    assert.deepEqual(r.files.map((f) => f.path).sort(), repo ? ["app/a.js", "app/한글 폴더/c.md"] : r.files.map((f) => f.path).sort());
    assert.deepEqual(r.files.find((f) => f.path.endsWith("c.md")).hits, [{ line: 1, text: "a: Needle.x: b" }]);
    assert.equal(parseHits(run(dir, grepArgs("needle.x", { repo, exact: true }))).files.some((f) => f.path.endsWith("c.md")), false);
    assert.equal(parseHits(run(dir, grepArgs("needle.x", { repo, pattern: true }))).files.find((f) => f.path.endsWith("c.md")).hits.length, 2);
  }
  assert.deepEqual(around("  a.b here", "a.b"), ["", "a.b", " here"]); assert.deepEqual(around("xx", "(", { pattern: true }), ["xx", "", ""]);
});
test("names, order and lines", () => {
  assert.ok(badName("a/b") && badName(" ") && badName("..")); assert.equal(badName("a b.txt"), null);
  assert.deepEqual(sorted([{ name: "b10", dir: false }, { name: "b2", dir: false }, { name: "z", dir: true }]).map((e) => e.name), ["z", "b2", "b10"]);
  assert.equal(lineStart("a\nbb\nc", 3), 5); assert.equal(lineStart("a", 9), 0);
});
test("back and forward go by tab, skip closed ones, and don't take the tab still shown for a new step", () => {
  const t = newTrail(), all = new Set(["1", "2", "3"]);
  for (const tab of ["1", "2", "2", "3"]) visit(t, { tab, pane: `p${tab}` }, 0);
  assert.equal(t.list.length, 3); assert.equal(ahead(t, 1, all), -1);
  assert.equal(step(t, -1, new Set(["1", "3"]), 0).tab, "1"); visit(t, { tab: "3", pane: "p3" }, 10); assert.equal(t.at, 0);
  visit(t, { tab: "1", pane: "other" }, 20); assert.equal(t.list[0].pane, "other"); assert.equal(step(t, 1, all, 30).tab, "2");
  visit(t, { tab: "2" }, 40); visit(t, { tab: "1", pane: "p1" }, 50); assert.deepEqual(t.list.map((s) => s.tab), ["1", "2", "1"]);
});
