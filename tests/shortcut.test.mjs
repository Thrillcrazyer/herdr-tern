import { test } from "node:test";
import assert from "node:assert/strict";
import { shortcut } from "../mods/tern/shortcut.js";

const keys = [["pane.split:right", "ctrl-shift-o"], ["app.zoom_out", "ctrl--"], ["tab.next", "ctrl-pagedown"], ["two", "ctrl-k x"]].map(([action, keys]) => ({ section: "global", action, keys }));
test("a menu shows the key of a command", () => {
  assert.equal(shortcut(keys, "pane.split:right"), "Ctrl ⇧ O");
  assert.equal(shortcut(keys, "pane.split:right", true), "⌃⇧O");
  assert.equal(shortcut(keys, "app.zoom_out"), "Ctrl -");
  assert.equal(shortcut(keys, "tab.next"), "Ctrl Page Down");
  assert.equal(shortcut(keys, "two"), "Ctrl K, X");
  assert.equal(shortcut(keys, "pane.close"), "");
});
