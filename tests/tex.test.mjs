// The reader of growing texts gives what reading the whole text gives, wherever it was cut.
import test from "node:test"; import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { pathToFileURL } from "node:url";
const file = join(mkdtempSync(join(tmpdir(), "tern-tex-")), "tex.mjs");
writeFileSync(file, readFileSync(new URL("../mods/tern/tex.js", import.meta.url), "utf8"));
const { parse, reader, formulas } = await import(pathToFileURL(file));

const PARTS = ["Some **bold** words and `code`.", "The value $x^2$ is *small*, as $a<b$.", "$$", "x = y", "$$ and after", "- item with $n$", "  - deeper", "1. one", "> quoted $q$", "> more", "```js", "const a = '$x$';", "```", "```math", "E = mc^2", "", "", "| a | b |", "|---|---|", "| $x$ | 2 |", "# Head $h$", "\\[ z \\]", "\\begin{align}", "a &= b", "\\end{align}", "It costs $5 and $HOME.", "~~~", "\\(k\\) here", "[link](https://a.b) _it_", "$$ t $$ tail $u$", "한글 문장 $v$ 끝"];
let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
const plain = (x) => JSON.parse(JSON.stringify(x));

test("grown piece by piece it is the same as read whole", () => {
  for (let round = 0; round < 300; round++) {
    const text = Array.from({ length: 3 + rnd(25) }, () => PARTS[rnd(PARTS.length)]).join("\n"), r = reader();
    for (let at = 0; at < text.length;) { at = Math.min(text.length, at + 1 + rnd(30)); const now = text.slice(0, at); assert.deepEqual(plain(r.read(now)), plain(parse(now)), JSON.stringify(now)); }
  }
});
test("read in slices it is the same", () => {
  for (let round = 0; round < 200; round++) {
    const text = Array.from({ length: 30 }, () => PARTS[rnd(PARTS.length)]).join("\n"), r = reader();
    let got = null, turns = 0;
    while (!got) { let n = 0; got = r.read(text, () => n++ < 2); assert.ok(++turns < 100); }
    assert.deepEqual(plain(got), plain(parse(text)));
  }
});
test("another text starts over, and formulas are found", () => {
  const r = reader(); r.read("a $x$ b"); assert.deepEqual(plain(r.read("c $y$")), plain(parse("c $y$")));
  assert.deepEqual(formulas(parse("a $x$\n\n$$\ny\n$$")), [{ tex: "x", display: false }, { tex: "y", display: true }]);
});
test("a growing text isn't read again from its start", () => {
  const r = reader(), long = "A line with $x$ in it.\n\n".repeat(2000); r.read(long);
  let steps = 0; r.read(long + "And $y$ more.", () => ++steps); assert.ok(steps < 10, `${steps} blocks`);
});
