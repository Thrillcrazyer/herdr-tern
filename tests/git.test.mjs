import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as g from "../mods/tern/gitdata.js";
import { language, pieces } from "../mods/tern/code.js";
import { fileKind } from "../mods/tern/filekind.js";
import { arrange, cutPieces, marks, ready, words, wrap } from "../mods/tern/diffdata.js";

test("git: what isn't pushed yet", () => {
  const c = (sha, ...parents) => ({ sha, parents });
  const commits = [c("d", "c", "x"), c("x", "b"), c("c", "b"), c("b", "a"), c("a")];
  assert.deepEqual([...g.unpushed(commits, [{ name: "origin/main", sha: "c" }])], ["d", "x"]);
  assert.equal(g.unpushed(commits, []).size, 0);
});

test("git: a file's icon and its code's colors", () => {
  const of = { "src/Dockerfile": "config", "a/b.d.ts": "ts", "m.PY": "python", "n.ipynb": "python", "uv.lock": "uv", "pyproject.toml": "python", ".python-version": "python", "a.jsx": "js", "x.rb": "ruby", "Gemfile": "ruby", "Gemfile.lock": "lock", "k.h": "c", "k.cpp": "cpp", "main.rs": "rust", "Cargo.toml": "rust", "q.sql": "code", "constructor": "file", "README.ko.md": "markdown", "LICENSE": "text", ".gitignore": "git", ".env.local": "lock", "a.b/run.SH": "shell", "package-lock.json": "lock", "C:\\x\\t.csv": "table", "x.unknown": "file", "": "file" };
  for (const [path, kind] of Object.entries(of)) assert.equal(fileKind(path), kind, path);
  for (const kind of ["file", "folder", ...Object.values(of)]) assert.ok(existsSync(new URL(`../mods/tern/icons/files/${kind}.svg`, import.meta.url)), kind);
  assert.deepEqual([language("a/x.PY"), language("Dockerfile"), language("README.md")], ["hash", "data", null]);
  const line = 'const a = "x // y"; // 한글 1';
  const p = pieces(line, "c");
  assert.deepEqual(p.filter((x) => x.tone).map((x) => [x.tone, x.text]), [["keyword", "const"], ["string", '"x // y"'], ["comment", "// 한글 1"]]);
  assert.equal(p.map((x) => x.text).join(""), line);
  assert.equal(pieces("a = b", "hash"), null);
  assert.deepEqual(pieces("port: 80 # note", "data").at(-1), { text: "# note", tone: "comment" });
});

test("git: a diff folds, unfolds and stands side by side", () => {
  const same = (from, to, shift = 0) => Array.from({ length: to - from + 1 }, (_, i) => ` line ${from + i + shift}`);
  const text = ["diff --git a/x b/x", "@@ -1,60 +1,61 @@", " function top() {", ...same(2, 29), "-const a = 1;", "+const a = 2;", "+more();", ...same(31, 60), ""].join("\n");
  const d = g.parseDiff(text, 20000);
  assert.equal(d.more, 0);
  const rows = ready(d.rows.slice(1)), one = arrange(rows), folds = (x) => x.rows.filter((r) => "fold" in r).map((r) => r.n);
  assert.deepEqual(folds(one), [26, 27]);
  assert.equal(one.rows[0].s, "line 26"); // the last line at the margin
  assert.deepEqual(one.stops, [4]);
  assert.equal(one.rows.length, 1 + 3 + 3 + 3 + 1);
  assert.deepEqual(folds(arrange(rows, { open: new Map([[1, { top: 20, bottom: 0 }]]) })), [6, 27]);
  assert.equal(arrange(rows, { whole: true }).rows.length, rows.length);
  const two = arrange(rows, { split: true }), at = two.rows[two.stops[0]];
  assert.deepEqual([at.l.row.a, at.r.row.b, two.rows[two.stops[0] + 1].l], [30, 30, null]);
  assert.deepEqual([marks(at.l.row), marks(at.r.row)], [[[10, 11]], [[10, 11]]]);
});

test("git: changed words, their colors, and long lines", () => {
  assert.deepEqual(words("foo(a, b)", "foo(a, c, d)"), [[[7, 8]], [[7, 11]]]);
  assert.equal(words("return null;", "import x from y"), null);
  assert.deepEqual(cutPieces([{ text: "const", tone: "keyword" }, { text: " a = 1", tone: null }], [[3, 8]], 1, 10), [
    { text: "on", tone: "keyword", on: false }, { text: "st", tone: "keyword", on: true }, { text: " a ", tone: null, on: true }, { text: "= ", tone: null, on: false }]);
  assert.deepEqual(wrap("aaaa bbbb cccc", 10), [[0, 10], [10, 14]]);
  assert.deepEqual(wrap("가나다라마", 4), [[0, 2], [2, 4], [4, 5]]);
  const long = "x".repeat(95);
  assert.equal(wrap(long, 30).map(([a, b]) => long.slice(a, b)).join(""), long);
  assert.equal(ready([{ t: " ", s: "\ta\tb", a: 1, b: 1 }])[0].v, "    a   b");
});

test("git: a changed line stands beside the one it became", () => {
  const at = (t, s, n) => ({ t, s, a: t === "-" ? n : null, b: t === "+" ? n : null });
  const rows = ready([at("-", "drop();", 1), at("-", 'return { a, name: "x" };', 2), at("+", "if (a < 0) throw a;", 1), at("+", "log(1);", 2), at("+", 'return { a, name: "y" };', 3), at("+", "end;", 4)]);
  assert.deepEqual(arrange(rows, { split: true }).rows.map((r) => [r.l?.row.a ?? 0, r.r?.row.b ?? 0]), [[1, 1], [0, 2], [2, 3], [0, 4]]);
  assert.deepEqual(marks(rows[1]), [[19, 20]]);
});

test("git: where the files stand and what isn't committed", () => {
  assert.deepEqual(g.parsePlace("C:/a/b\nsrc/x/\n../../.git\n"), { root: "C:/a/b", inside: "src/x", worktree: false });
  assert.deepEqual(g.parsePlace("/a/b2\n\n/a/b/.git/worktrees/b2\n"), { root: "/a/b2", inside: "", worktree: true });
  const st = (...head) => g.parseStatus([`# branch.oid ${"a".repeat(40)}`, ...head].join("\0")), says = (s, remotes = [{}]) => g.standing(s, remotes)?.text ?? null;
  const files = st("# branch.head main", "1 M. N... 1 1 1 a b s.js", "1 MM N... 1 1 1 a b both.js", "1 .D N... 1 1 1 a b gone.js", "? new file.js", "u UU N... 1 1 1 1 a b c clash.js");
  assert.deepEqual(g.tally(files), [["conflict", 1], ["staged", 2], ["changed", 2], ["new", 1]]);
  assert.deepEqual([says(files), says(files, []), says(st("# branch.head (detached)"))], ["This branch isn't on a remote yet", null, "Not on a branch (detached)"]);
  const on = (ab) => says(st("# branch.head main", "# branch.upstream origin/main", ...(ab ? [`# branch.ab ${ab}`] : [])));
  assert.deepEqual(["+0 -0", "+1 -0", "+0 -3", "+2 -1", null].map(on), ["Same as origin/main", "1 commit to push · origin/main", "3 commits to pull · origin/main", "2 commits to push, 1 to pull · origin/main", "origin/main is gone"]);
  assert.deepEqual([20, 10, 3].map((n) => g.tail("~/one/two/three/", n)), ["~/one/two/three/", "…/three/", "…/"]);
});
