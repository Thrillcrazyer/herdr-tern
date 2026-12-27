import test from "node:test";
import assert from "node:assert/strict";
import { contrast, legible } from "../mods/tern/shade.js";

test("side panels: faint words are read on every ground, dark and light", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  for (const [dim, ink, grounds] of [["#5c6370", "#abb2bf", ["#21252b", "#1b1e23"]], ["#b0aca4", "#2b2a27", ["#ffffff", "#f3f1ec"]]]) {
    const c = legible(dim, ink, grounds);
    for (const g of grounds) assert.ok(contrast(c, g) >= 4.5, `${c} on ${g}`);
    assert.ok(contrast(c, grounds[0]) < contrast(ink, grounds[0]), "still fainter than the text");
  }
  assert.equal(legible("#dddddd", "#ffffff", ["#000000"]), "#dddddd", "what can be read stays as it is");
  assert.equal(legible("#808080", "#888888", ["#7f7f7f"]), "#888888", "never past the text's own color");
  assert.equal(legible("red", "#ffffff", ["#000000"]), "red");
});
