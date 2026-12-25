import test from "node:test";
import assert from "node:assert/strict";
import * as g from "../mods/tern/gitdata.js";
import { iconFor, iconTable, language, pieces } from "../mods/tern/code.js";

test("git: what isn't pushed yet", () => {
  const c = (sha, ...parents) => ({ sha, parents });
  const commits = [c("d", "c", "x"), c("x", "b"), c("c", "b"), c("b", "a"), c("a")];
  assert.deepEqual([...g.unpushed(commits, [{ name: "origin/main", sha: "c" }])], ["d", "x"]);
  assert.equal(g.unpushed(commits, []).size, 0);
});

test("git: a file's icon and its code's colors", () => {
  const table = iconTable('// x\nexport const FILE = "file";\nexport const NAMES = {"dockerfile":"docker",".github/x.yml":"gh"};\nexport const EXTS = {"ts":"ts","d.ts":"dts"};\nexport const LIGHT = {"exts":{"ts":"ts_light"}};\n');
  assert.deepEqual(["src/Dockerfile", "a/b.d.ts", "b.ts", "constructor", ".github/x.yml"].map((p) => iconFor(table, p)), ["docker", "dts", "ts", "file", "gh"]);
  assert.equal(iconFor(table, "b.ts", false), "ts_light");
  assert.equal(iconTable("export const FILE = 1 + 1;"), null);
  assert.deepEqual([language("a/x.PY"), language("Dockerfile"), language("README.md")], ["hash", "data", null]);
  const line = 'const a = "x // y"; // 한글 1';
  const p = pieces(line, "c");
  assert.deepEqual(p.filter((x) => x.tone).map((x) => [x.tone, x.text]), [["keyword", "const"], ["string", '"x // y"'], ["comment", "// 한글 1"]]);
  assert.equal(p.map((x) => x.text).join(""), line);
  assert.equal(pieces("a = b", "hash"), null);
  assert.deepEqual(pieces("port: 80 # note", "data").at(-1), { text: "# note", tone: "comment" });
});
