// A pane dragged by its header to another tab, another Space, or another pane.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";

const names = {};
for (const dir of ["../mods/tern/", "../mods/tern-pane/"].map((d) => new URL(d, import.meta.url))) for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) for (const [, list, from] of readFileSync(new URL(f, dir), "utf8").matchAll(/^import \{([^}]*)\} from "(herdr|gpui-kit|gpui-base)"/gm)) for (const n of list.split(",")) (names[from] ??= new Set()).add(n.trim().split(" as ")[0]);
const did = [], store = {};
globalThis.fake = { shared: (k) => store[k] ?? null, setShared: (k, v) => { store[k] = v; }, run: (...a) => { did.push(a); globalThis.onRun?.(...a); }, notify: (n) => did.push(["notify", n.body]), panes: () => globalThis.all, spaces: () => globalThis.list,
  terminals: () => globalThis.terms ?? [], exec: async (...a) => { did.push(a); return globalThis.labelled(a); }, focused: () => null, layoutOptions: () => ({}) };
registerHooks({ resolve: (name, at, next) => (names[name] ? { url: `data:text/javascript,${encodeURIComponent([...names[name]].filter(Boolean).map((n) => `export const ${n} = ${n === "View" ? "class {}" : `fake.${n} ?? (() => null)`};`).join("\n"))}`, shortCircuit: true } : next(name, at)) });
const { again, labels, moves, plan } = await import("../mods/tern/moving.js"), { under } = await import("../mods/tern-pane/drag.js");

const tabs = (...ids) => ids.map((id) => ({ id }));
globalThis.list = [{ id: "s1", machine: null, tabs: tabs("a", "b") }, { id: "s2", machine: null, tabs: tabs("c") }, { id: "far/s3", machine: "far", tabs: tabs("far/d", "far/e") }];
globalThis.all = [{ pane: "p1", tab: "a", terminal: "t1", name: "Mine" }, { pane: "p2", tab: "b", terminal: "t2" }, { pane: "p3", tab: "b", mod: "tern" }, { pane: "p4", tab: "far/d", terminal: "far/t1" }];

test("where a pane goes", () => {
  const go = (ask) => { const p = plan(ask, all, list); return p && (p.error ? "no" : [p.space, p.tab]); };
  assert.deepEqual(go({ pane: "p1", tab: "b" }), ["s1", "b"]);
  assert.deepEqual(go({ pane: "p1", space: "s2" }), ["s2", null], "a new tab there");
  assert.deepEqual(go({ pane: "p2", space: "s1" }), ["s1", null], "out of a tab it shares, into one of its own");
  assert.equal(go({ pane: "p1", tab: "a" }), null); assert.equal(go({ pane: "p1", space: "s1" }), null, "it is alone in its tab");
  assert.equal(go({ pane: "gone", tab: "b" }), null); assert.equal(go({ pane: "p1", tab: "gone" }), null);
  assert.equal(go({ pane: "p1", space: "far/s3" }), "no"); assert.equal(go({ pane: "p4", tab: "b" }), "no");
  assert.deepEqual(go({ pane: "p4", tab: "far/e" }), ["far/s3", "far/e"]);
});

test("a computer's own labels don't name it", () => {
  assert.deepEqual(labels({ machine: "far", space: "far/s3" }, "far/e"), ["herdr.space=s3", "herdr.tab=e"]);
  assert.deepEqual(labels({ machine: null, space: "s1" }, "b"), ["herdr.space=s1", "herdr.tab=b"]);
});

test("a chat, a page and a file are opened again as they were", () => {
  Object.assign(store, { "tern.chats": { k: { pane: "x", agent: "codex", cwd: "/w", machine: null } }, "tern.pages": { g: { pane: "y", url: "/a.pdf", cwd: "/w", from: null }, b: { pane: "z", bot: "all" } }, "tern.files": { f: { pane: "w", path: "/a.js", on: "far" } } });
  assert.deepEqual(again("x"), { kind: "tern.chats", name: "Codex", props: { view: "chat", agent: "codex", cwd: "/w", key: "k" } });
  assert.equal(again("y").props.url, "/a.pdf"); assert.equal(again("y").props.key, "g");
  assert.deepEqual(again("w").props, { view: "file", key: "f", path: "/a.js", on: "far" });
  assert.equal(again("z"), null, "a bot's page stays"); assert.equal(again("p1"), null);
});

test("a terminal that can't be labelled gets a pane again", async () => {
  let ended; const over = new Promise((go) => { ended = go; });
  const cx = { spawn: async (f) => { await f({ sleep: () => new Promise((go) => setTimeout(go, 1)) }); ended(); } };
  globalThis.terms = [{ address: "t1", labels: {} }];
  did.length = 0; globalThis.labelled = () => ({ code: 1, stdout: "", stderr: "no such machine" });
  const before = all; let first = true;
  store["tern.move"] = { pane: "p1", tab: "b", n: Date.now() + 5 };
  const all1 = all.filter((p) => p.pane !== "p1"); Object.defineProperty(globalThis, "all", { configurable: true, get: () => { if (first) { first = false; return before; } return all1; } });
  moves(cx); await over;
  assert.deepEqual(did.map((d) => d[0]), ["node", "terminal.park", "hc", "terminal.keep", "notify"]);
  moves(cx); assert.equal(did.length, 5, "asked once, done once");
});

test("the pane under the pointer is that of the header nearest above it", () => {
  const list = [{ pane: "left", x: 0, y: 40, width: 100, height: 30 }, { pane: "up", x: 108, y: 40, width: 100, height: 30 }, { pane: "down", x: 108, y: 300, width: 100, height: 30 }];
  const at = (x, y) => under({ x, y }, list, 600);
  assert.deepEqual([at(50, 500), at(150, 200), at(150, 310), at(150, 20), at(300, 200), at(50, 590)], ["left", "up", "down", null, null, null]);
});

test("a header is dragged once it is pulled, and says where to", async () => {
  const { Drag } = await import("../mods/tern-pane/drag.js");
  Object.defineProperty(globalThis, "all", { configurable: true, writable: true, value: [{ pane: "p1", tab: "a" }, { pane: "p2", tab: "a" }, { pane: "p3", tab: "b" }] });
  globalThis.window = { viewport_size: () => ({ width: 800, height: 600 }) };
  let later = []; const cx = { notify() {}, timer: { after: (_ms, f) => later.push(f) } }, one = new Drag("p1"), two = new Drag("p2");
  const box = { p1: { x: 0, y: 40, width: 100, height: 30 }, p2: { x: 108, y: 40, width: 100, height: 30 } };
  const to = (x, y, pressed_button = "left") => { for (const d of [one, two]) d.move({ position: { x, y }, bounds: box[d.pane], pressed_button }, cx); };
  const up = () => { one.up(cx); two.up(cx); for (const f of later) f(cx); later = []; };
  did.length = 0;
  to(10, 50, null); one.press({ position: { x: 10, y: 50 } }); to(13, 50); assert.equal(store["tern.drag"] ?? null, null, "only a press"); up();
  one.press({ position: { x: 10, y: 50 } }); to(30, 50); assert.deepEqual(store["tern.drag"], { pane: "p1", machine: null });
  to(150, 300); assert.deepEqual([one.on, two.over], [true, true]); up();
  assert.deepEqual(did, [["pane.swap", { pane: "p1", target: "p2" }]]); assert.equal(store["tern.drag"], null);
  one.press({ position: { x: 10, y: 50 } }); to(300, 10); up(); assert.equal(did.length, 1, "over nothing of its own");
  one.press({ position: { x: 10, y: 50 } }); to(150, 300); to(150, 300, null); up(); assert.equal(did.length, 1, "let go outside the window"); assert.equal(store["tern.drag"], null);
});

test("where its record can't be written, a chat goes with its conversation, is told its pane, and is shown", async () => {
  const { ownPane } = await import("../mods/tern/api.js");
  let ended; const over = new Promise((go) => { ended = go; }), cx = { spawn: async (f) => { await f({ sleep: () => new Promise((go) => setTimeout(go, 1)) }); ended(); } };
  globalThis.all = [{ pane: "x", tab: "a", mod: "tern" }, { pane: "p2", tab: "b", terminal: "t2" }]; did.length = 0;
  store["tern.chats"] = { k: { pane: "x", agent: "codex", cwd: "/w", machine: null, title: "Talk", state: "working" } };
  globalThis.onRun = (name, a) => { if (name === "pane.close") { all = all.filter((p) => p.pane !== a.pane); store["tern.chats"] = {}; } if (name === "pane.split") all = [...all, { pane: "new", tab: "b", mod: "tern" }]; };
  store["tern.move"] = { pane: "x", tab: "b", n: Date.now() + 1e6 };
  moves(cx); await over;
  assert.deepEqual(did.map((d) => d[0]), ["node", "pane.close", "pane.split", "pane.focus"]);
  assert.deepEqual([did[2][1].pane, did[2][1].props.key, did[3][1].pane], ["p2", "k", "new"]);
  assert.deepEqual([store["tern.chats"].k.pane, store["tern.chats"].k.state], ["new", "working"]);
  const kept = { key: "k" }; globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  assert.equal(ownPane(), "new"); assert.equal(kept.pane, "new");
});

test("the pane itself goes: nothing is closed, opened or parked", async () => {
  const cxOf = (done) => ({ spawn: async (f) => { await f({ sleep: () => new Promise((go) => setTimeout(go, 1)) }); done(); } });
  const go = async (ask, here, answer) => { globalThis.all = here; did.length = 0; globalThis.onRun = null; globalThis.labelled = answer; store["tern.move"] = { ...ask, n: Date.now() + 2e6 + (go.n = (go.n ?? 0) + 1) }; await new Promise((done) => moves(cxOf(done))); return JSON.parse(did[0][1][1]); };
  store["tern.chats"] = { k: { pane: "x", agent: "codex", cwd: "/w", machine: null } };
  const sent = await go({ pane: "x", tab: "b" }, [{ pane: "x", tab: "a", mod: "tern" }, { pane: "p2", tab: "b", terminal: "t2" }], () => { all = all.map((p) => (p.pane === "x" ? { ...p, tab: "b" } : p)); return { code: 0, stdout: '{"tab":"b"}', stderr: "" }; });
  assert.deepEqual(did.map((d) => d[0]), ["node", "pane.focus"]); assert.deepEqual([sent.pane, sent.space, sent.tab, sent.beside.pane], ["x", "s1", "b", "p2"]); assert.equal(store["tern.chats"].k.pane, "x");
  // On another computer its ids are told as that one knows them, and a terminal gets the labels of its new place.
  const far = await go({ pane: "far/p4", space: "far/s3" }, [{ pane: "far/p4", tab: "far/d", terminal: "far/t1" }, { pane: "far/p5", tab: "far/d", terminal: "far/t2" }], ([cmd]) => { if (cmd === "node") all = all.map((p) => (p.pane === "far/p4" ? { ...p, tab: "far/new" } : p)); return { code: 0, stdout: '{"tab":"new"}', stderr: "" }; });
  assert.deepEqual([far.pane, far.space, far.on, far.tab ?? null], ["p4", "s3", "far", null]); assert.deepEqual(did[1][1], ["label", "far/t1", "herdr.space=s3", "herdr.tab=new"]); assert.deepEqual(did.map((d) => d[0]), ["node", "hc", "pane.focus"]);
});

test("the record of what stands where, with a pane in another place", async () => {
  const { shifted } = await import("../mods/tern/bridge/layout.mjs"), make = (k) => `${k}new`;
  const b = (id, w) => ({ id, type: "block", content: { terminal: id }, ...(w ? { size: { weight: w } } : {}) }), split = (id, type, children, w) => ({ id, type, children, ...(w ? { size: { weight: w } } : {}) }), tab = (id, ...children) => ({ id, name: "", root: split(id, "row", children) });
  const doc = { spaces: [{ id: "A", tabs: [tab("t1", b("a", 0.6), split("s", "column", [b("b", 0.5), b("c", 0.5)], 0.4)), tab("t2", b("d"))] }, { id: "B", tabs: [tab("t3", b("e"))] }] }, was = structuredClone(doc);
  const see = (n) => (n.type === "block" ? n.id : `${n.type[0]}(${n.children.map(see).join(" ")})`), all = (r) => r.doc.spaces.map((s) => `${s.id}: ${s.tabs.map((x) => see(x.root)).join(", ")}`), go = (ask) => shifted(doc, ask, make);
  assert.deepEqual(all(go({ pane: "b", space: "A", tab: "t2", beside: { pane: "d", direction: "down" } })), ["A: r(a c), r(c(d b))", "B: r(e)"]);
  assert.equal(go({ pane: "b", space: "A", tab: "t2" }).doc.spaces[0].tabs[0].root.children[1].size.weight, 0.4, "what is left has the room of both");
  assert.deepEqual(all(go({ pane: "a", space: "A", tab: "t2", beside: { pane: "d", direction: "right" } })), ["A: r(c(b c)), r(d a)", "B: r(e)"]);
  const own = go({ pane: "c", space: "B" }); assert.deepEqual(all(own), ["A: r(a b), r(d)", "B: r(e), r(c)"]); assert.equal(own.tab, "tnew");
  assert.deepEqual(all(go({ pane: "d", space: "B", tab: "t3" })), ["A: r(a c(b c))", "B: r(e d)"], "an empty tab goes"); assert.deepEqual(all(go({ pane: "e", space: "A" })), ["A: r(a c(b c)), r(d), r(e)"], "so does an empty Space");
  assert.deepEqual(doc, was);
  for (const ask of [{ pane: "x", space: "A" }, { pane: "a", space: "x" }, { pane: "a", space: "A", tab: "t1" }, { pane: "a", space: "B", tab: "t2" }, { pane: "s", space: "B" }]) assert.equal(go(ask), null);
  for (const odd of [null, {}, { spaces: [{ id: "A", tabs: [{ id: "t", root: { id: "t", type: "grid", children: [b("a")] } }] }] }]) assert.equal(shifted(odd, { pane: "a", space: "A" }), null);
});
