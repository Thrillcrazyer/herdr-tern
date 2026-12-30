// Which agents nobody has looked at yet: the Agents list lets them shiver (states.js judges).
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";

// Herdr's own modules, with every name that Tern takes from them.
const dir = new URL("../mods/tern/", import.meta.url), names = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) for (const [, list, from] of readFileSync(new URL(f, dir), "utf8").matchAll(/^import \{([^}]*)\} from "(herdr|gpui-kit|gpui-base)"/gm)) for (const n of list.split(",")) (names[from] ??= new Set()).add(n.trim().split(" as ")[0]);
const any = new Proxy(function () {}, { get: (_o, k) => (k === Symbol.toPrimitive ? () => "" : k === Symbol.iterator ? function* () {} : any), apply: () => any, construct: () => any });
globalThis.fake = { any, herdr: { checking: () => true, shared: () => null, setShared: () => {}, layoutOptions: () => ({}), spaces: () => [], panes: () => [], terminals: () => [], agents: () => globalThis.list, focused: () => ({ pane: globalThis.here }) } };
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
registerHooks({ resolve: (name, at, next) => (names[name] ? { url: `data:text/javascript,${encodeURIComponent([...names[name]].filter(Boolean).map((n) => `export const ${n} = ${n === "View" ? "class {}" : `fake["${name}"]?.${n} ?? fake.any`};`).join("\n"))}`, shortCircuit: true } : next(name, at)) });
const { RosterView } = await import("../mods/tern/roster.js");

let now = 1e12; Date.now = () => now;
const view = new RosterView({}, any), see = (status, focused = false) => { let x; for (let n = 0; n < 2; n++) { now += 10_000; globalThis.list = [{ address: "a", pane: "p", title: "Fix it", status, focused, seq: 1 }]; [x] = view.items().items; } return [x.status, x.unseen]; };

test("a terminal's agent that ended while the person was elsewhere is done until they go to it", () => {
  assert.deepEqual(see("idle"), ["idle", false], "nobody knows since when");
  assert.deepEqual(see("working"), ["working", false]);
  assert.deepEqual(see("idle"), ["done", true]);
  assert.deepEqual(see("idle", true), ["idle", false]);
  assert.deepEqual(see("idle"), ["idle", false], "it was looked at");
});

test("the row says since when it is done and how long it took, and is drawn", () => {
  see("working"); see("idle");
  const [x] = view.items().items;
  assert.match(view.said(x), /^(just now|\d+m ago) · took \d+s$/);
  view.render(any);
});
