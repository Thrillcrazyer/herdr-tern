import test from "node:test"; import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { pathToFileURL } from "node:url";
process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-page-"));
const { stamp } = await import("../mods/tern/bridge/page.mjs");
test("a page's stamp is another when it, or a file it draws with, was written again", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tern-stamp 한글 ")), at = (n) => join(dir, n), url = pathToFileURL(at("a.html")).href;
  writeFileSync(at("a.html"), `<link rel=stylesheet href="s.css?v=1"><img alt=x src='p.png'><script src=https://x.y/z.js></script><a href="b.html">b</a>`);
  writeFileSync(at("s.css"), "a{}"); const first = await stamp(url); assert.equal(await stamp(url), first);
  writeFileSync(at("b.html"), "a link isn't drawn"); assert.equal(await stamp(url), first);
  writeFileSync(at("s.css"), "a{color:red}"); const second = await stamp(url); assert.notEqual(second, first);
  writeFileSync(at("p.png"), "new"); const third = await stamp(url); assert.notEqual(third, second);
  writeFileSync(at("a.html"), "<p>other"); assert.notEqual(await stamp(url), third);
  rmSync(at("a.html")); assert.equal(await stamp(url), null); assert.equal(await stamp("https://example.com/"), null);
});
