// A tab in a window of its own: the small home it gets, and what the main window shows instead.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { displayId, ownKeys, ownLayout, ownView, placed } from "../mods/tern-tabs/window.mjs";

const layout = JSON.parse(readFileSync(new URL("../layouts/tern.json", import.meta.url), "utf8"));
const ids = (n) => [n.id, ...(n.children ?? []).flatMap(ids)];

test("the window has the tab's row and its panes, nothing else", () => {
  const own = ownLayout(layout, { tab: "t", space: "s" });
  assert.deepEqual(ids(own), ["root", "tabs", "own-body", "own-left", "main", "own-right", "own-foot"]);
  assert.deepEqual(own.children[0].content.props, { own: { tab: "t", space: "s" } });
  assert.equal(own.titlebar, "none");
  assert.deepEqual(own.theme, layout.theme);
  assert.deepEqual(Object.keys(own.options), ["pane_gaps"]);
  for (const set of Object.values(own.options.pane_gaps.set)) assert.deepEqual(Object.keys(set), ["main"]);
  assert.throws(() => ownLayout({ id: "root", children: [] }, {}), /no Tern tabs/);
});

test("keys that lead to another tab are left out, the others stay", () => {
  const keys = ownKeys({ global: { a: "tab.next", b: "pane.split:right", c: { command: "space.new", args: {} }, d: "tab.close", e: "tern.mode", f: "tab.select:2" }, terminal: { g: "terminal.copy", h: "send:x" } });
  assert.deepEqual(keys, { global: { b: "pane.split:right", d: "tab.close" }, terminal: { g: "terminal.copy", h: "send:x" } });
});

test("it opens at its tab, which isn't put away there", () => {
  const v = ownView({ active: "a", spaces: { a: "1", b: "2" }, tabs: { 3: { focused: "p", settled: 5 } } }, { tab: "3", space: "b" });
  assert.deepEqual(v, { active: "b", spaces: { a: "1", b: "3" }, tabs: { 3: { focused: "p", settled: null } } });
  assert.equal(ownView(null, { tab: "3", space: "b" }).active, "b");
});

test("a display's id is the one Herdr gives it", () => {
  assert.equal(displayId("\\\\.\\DISPLAY2"), "92ad53a4-b389-52ef-afab-a27406d2e276");
  assert.equal(displayId("\\\\.\\DISPLAY3"), "a0227f8c-fcbc-5e21-999f-94612d0a6d6f");
});

test("the window stands under the pointer and stays on its screen", () => {
  assert.deepEqual(placed("4000 1000 2560 291 5120 3111 120 \\\\.\\DISPLAY3", [900, 640]).bounds, [3120, 780, 900, 640]);
  assert.deepEqual(placed("5110 3100 2560 291 5120 3111 120 \\\\.\\DISPLAY3", [900, 640]).bounds, [3196, 1849, 900, 640]);
  assert.deepEqual(placed("-1079 -280 -1080 -287 0 1633 96 \\\\.\\DISPLAY1", [1200, 640]).bounds, [-1080, -287, 1080, 640]);
  assert.equal(placed("nothing"), null);
});

// detach.js speaks to Herdr: only its plain parts, with an empty "herdr".
const source = readFileSync(new URL("../mods/tern-tabs/detach.js", import.meta.url), "utf8").replace(/^import .* from "herdr";$/m, "");
const { instead, pulled } = await import(`data:text/javascript,${encodeURIComponent(source)}`);

test("in its place comes the tab beside it, else another space", () => {
  const tabs = (...n) => n.map((id, i) => ({ id, active: i === 0 })), all = [
    { id: "far", machine: "vps", tabs: tabs("f") }, { id: "a", machine: null, tabs: tabs("1", "2", "3") }, { id: "b", machine: null, tabs: tabs("4", "5") }];
  assert.deepEqual(instead(all, "2", new Set(["2"])), { space: "a", tab: "3" });
  assert.deepEqual(instead(all, "3", new Set(["3"])), { space: "a", tab: "2" });
  assert.deepEqual(instead(all, "1", new Set(["1", "2", "3"])), { space: "b", tab: "4" });
  assert.deepEqual(instead(all, "1", new Set(["1", "2", "3", "4"])), { space: "b", tab: "5" });
  assert.equal(instead([all[1]], "1", new Set(["1", "2", "3"])), null);
});

test("a tab is pulled out below the row or past the window's edge", () => {
  const view = { width: 1000, height: 800 };
  assert.equal(pulled({ x: 500, y: 60 }, view, 42), false);
  assert.equal(pulled({ x: 500, y: 110 }, view, 42), true);
  assert.equal(pulled({ x: 500, y: 110 }, view, 42, 1.5), false);
  for (const at of [{ x: -1, y: 10 }, { x: 1001, y: 10 }, { x: 5, y: -3 }]) assert.equal(pulled(at, view, 42), true);
});
