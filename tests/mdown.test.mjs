import test from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
import { flat, lead, slug, split } from "../mods/tern/mdown.js";
const keys = (s) => split(s).map((b) => ["front", "head", "alert", "code", "pictures", "tex", "fold", "md"].find((k) => k in b) + (b.center ? "*" : ""));

test("blocks are taken out as GitHub reads them", () => {
  assert.deepEqual(keys("---\ntitle: 'A'\ntags:\n  - x\n  - y\n---\n# One\ntext\n\n> [!WARNING]\n> careful\n> ```js\n> a\n> ```\n\n```py\nx = 1\n# not a heading\n```\n![p](a.png) ![q](b.png)\n\n$$\nx^2\n$$\n\nTitle\n---\nend"), ["front", "head", "md", "alert", "code", "pictures", "tex", "head", "md"]);
  const [front] = split("---\ntitle: 'A'\ntags:\n  - x\n  - y\n---\n"); assert.deepEqual(front.front, [["title", "A"], ["tags", "x, y"]]);
  const a = split("> [!tip]\n> one\n>\n> - two")[0]; assert.equal(a.alert, "tip"); assert.equal(a.list[0].md, "one\n\n- two");
  assert.deepEqual(keys("---\n\ntext"), ["md"]); assert.deepEqual(keys("> [!NOTE] inline\n> x"), ["md"]);
});
test("lists keep their code, tables and rules stay whole", () => {
  assert.deepEqual(keys("- a\n\n  ```js\n  # x\n  ```\n\n    more\n- b"), ["md"]); assert.deepEqual(keys("| a | b |\n|---|---|\n| 1 | 2 |"), ["md"]);
  assert.deepEqual(keys("a\n\n---\n\nb"), ["md"]); assert.deepEqual(keys("```\nnever closed\n# x"), ["code"]);
});
test("HTML of a README: centered, pictures with links, folds, comments", () => {
  const s = '<div align="center">\n\n# T\n\n[![b](https://x/y.svg)](https://z)\n![c][ref]\n\n<img src="p.png"\n  width="50%" />\n\n<p>hi</p>\n</div>\n\n<!-- a\nb -->\nafter\n\n<details><summary>More <b>x</b></summary>\n\n## In\n\n</details>\n\n[ref]: q.png';
  assert.deepEqual(keys(s), ["head*", "pictures*", "pictures*", "md*", "md", "fold"]);
  const p = flat(split(s)).filter((b) => b.pictures); assert.deepEqual(p[0].pictures.map((x) => [x.src, x.link]), [["https://x/y.svg", "https://z"], ["q.png", null]]); assert.equal(p[1].pictures[0].width, "50%");
  assert.equal(split(s).at(-1).fold, "More x"); assert.equal(split('<h1 align="center">A<br>B</h1>')[0].md, "A B");
  assert.deepEqual(keys('<p align="center">\n  <a href="u">\n    <img src="a.png">\n  </a>\n</p>\nx'), ["pictures*", "md"]);
});
test("small things in the text, but not in code", () => {
  assert.equal(split("H<sub>2</sub>O <kbd>S</kbd> :rocket: `:rocket:` :nope: see ![i](x.png)")[0].md, "H₂O `S` 🚀 `:rocket:` :nope: see [i](x.png)");
  assert.match(split("see [a][b]\n\n[b]: http://c")[0].md, /\[b\]: http:\/\/c$/); assert.deepEqual(split("one\n\nis $x^2$ ok\n\ntwo").map((b) => Boolean(b.math)), [false, true, false]);
});
test("footnotes are numbered as the text comes to them, and stand at the end", () => {
  const l = split("a[^z] b[^Q] c[^no]\n\n[^q]: Q\n  more\n[^z]: Z `[^q]`\n\nend"); assert.match(l[0].md, /^a¹ b² c\[\^no\]\n{2,}end$/); assert.deepEqual(l.at(-1).notes, ["Z `[^q]`", "Q\nmore"]);
  assert.deepEqual(split("\n\n<!-- x -->\n\nis $x$ y").map((b) => Boolean(b.math)), [true]);
});
test("names of headings, and where links lead", () => {
  assert.equal(slug("Hello, `World`! 한글 A-b"), "hello-world-한글-a-b"); assert.deepEqual(split("# A\n# A").map((b) => b.slug), ["a", "a-1"]);
  assert.deepEqual(lead("C:\\r\\docs\\a.md", "../src/b%20c.js#L12"), { path: "C:/r/src/b c.js", line: 12 }); assert.deepEqual(lead("/r/a.md", "#Hi"), { slug: "hi" });
  assert.deepEqual(lead("/r/a.md", "/x.md"), { root: "x.md" }); for (const bad of ["file:///c:/x", "javascript:1", "\\\\host\\x"]) assert.equal(lead("/r/a.md", bad), null); assert.equal(lead("/r/a.md", "//h/x").url, "https://h/x");
});
test("this repository's own files are read quickly and nothing is lost", () => {
  for (const f of ["README.md", "README.ko.md", "RECIPE.md"]) { const s = readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), at = performance.now(), n = split(s).length, ms = performance.now() - at; console.log(f, s.length, n, ms.toFixed(1)); assert.ok(n > 5 && ms < 60); }
});
