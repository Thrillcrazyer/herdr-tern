// A pane goes to another tab or Space of the same computer: its header is dragged there (tern-pane), and the tab (tern-tabs) or the
// Space (spaces.js) it is let go on asks for it in shared `tern.move`. Herdr has no command for it, but its record of what
// stands where can be written (bridge/layout.mjs): the pane is the same one, with all it shows. Should that not work, a terminal goes by
// its labels, and a chat, a page or a file is opened there again, with the same key. The person goes along.
import { appHome, exec, notify, panes, run, shared, spaces, terminals } from "herdr";
import { MOD, agentOf, announce, entries, hold, place, roomiest } from "./api.js";

export const DRAG = "tern.drag"; // shared {pane, machine} while a header is dragged
export const ASK = "tern.move";  // shared {pane, tab} or {pane, space}, and n: when

/** What is to be done, or null: it is there already. `all` and `list`: Herdr's panes and spaces. */
export function plan(ask, all, list) {
  const p = all.find((x) => x.pane === ask.pane), of = (tab) => list.find((s) => s.tabs.some((x) => x.id === tab)), from = p && of(p.tab), to = ask.tab ? of(ask.tab) : list.find((s) => s.id === ask.space);
  if (!from || !to) return null;
  if (ask.tab ? ask.tab === p.tab : from === to && all.filter((x) => x.tab === p.tab).length < 2) return null;
  if ((from.machine ?? null) !== (to.machine ?? null)) return { error: "A pane can only go to a Space on the same computer" };
  return { pane: p, space: to.id, tab: ask.tab ?? null, machine: to.machine ?? null };
}

/** A computer's own ids don't name it. */
const ownId = (go, id) => (go.machine && id?.startsWith(`${go.machine}/`) ? id.slice(go.machine.length + 1) : id);
export const labels = (go, tab) => { const own = (id) => ownId(go, id); return [`herdr.space=${own(go.space)}`, `herdr.tab=${own(tab)}`]; };
const fresh = () => `t${Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("")}`;

/** How a pane of Tern's is opened again, or null. */
export function again(pane) {
  const find = (name) => Object.entries(entries(name)).find(([, x]) => x.pane === pane) ?? [], on = (m) => (m ? { machine: m } : {});
  const [chat, c] = find("tern.chats"), [page, g] = find("tern.pages"), [file, f] = find("tern.files");
  if (c) return { kind: "tern.chats", name: agentOf(c.agent).short, props: { view: "chat", agent: c.agent, cwd: c.cwd, key: chat, ...on(c.machine) } };
  if (g?.url) return { kind: "tern.pages", name: "Page", props: { view: "page", key: page, url: g.url, cwd: g.cwd ?? null, from: g.from ?? null, ...on(g.machine) } };
  if (f) return { kind: "tern.files", name: "File", props: { view: "file", key: file, path: f.path, ...(f.on ? { on: f.on } : {}) } };
  return null;
}

async function until(cx, true_, ms) { for (const end = Date.now() + ms; Date.now() < end; await cx.sleep(60)) if (true_()) return true; return false; }

/** The pane itself goes. False: that isn't possible, and nothing was changed. */
async function shift(cx, go) {
  const { pane, terminal: id } = go.pane, own = (x) => ownId(go, x), last = go.tab && panes().findLast((p) => p.tab === go.tab)?.pane, beside = go.tab ? roomiest(go.tab) ?? (last ? { pane: last, direction: "right" } : null) : null;
  let r;
  try { r = await exec("node", [`${appHome()}/mods/tern/bridge/layout.mjs`, JSON.stringify({ pane: own(pane), space: own(go.space), tab: own(go.tab), beside: beside && { ...beside, pane: own(beside.pane) }, on: go.machine })], { timeout: 15_000 }); } catch { return false; }
  if (r.code !== 0) { console.warn(`Tern moves a pane the other way: ${(r.stderr || r.stdout).trim()}`); return false; }
  const { tab } = JSON.parse(r.stdout), full = go.machine ? `${go.machine}/${tab}` : tab;
  // Its labels say where it belongs when Herdr starts again.
  if (id) await exec("hc", ["label", id, ...labels(go, full)], { timeout: 15_000 }).catch(() => {});
  if (!(await until(cx, () => panes().some((p) => p.pane === pane && p.tab === full), 8000))) throw new Error("It didn't come up there");
  run("pane.focus", { pane });
  return true;
}

async function terminal(cx, go) {
  const { terminal: id, name } = go.pane, at = () => panes().find((p) => p.terminal === id);
  run("terminal.park", { terminal: id });
  try {
    // Parking takes the labels away: new ones before that would go too.
    if (!(await until(cx, () => !at() && !terminals().find((x) => x.address === id)?.labels?.["herdr.tab"], 8000))) throw new Error("The terminal didn't leave its pane");
    const r = await exec("hc", ["label", id, ...labels(go, go.tab ?? fresh())], { timeout: 15_000 });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "hc label failed");
    if (!(await until(cx, at, 8000))) throw new Error("It didn't come up there");
  } catch (e) {
    if (!at()) run("terminal.keep", { terminal: id, place: "tab" }); // it runs on: it must not be lost
    throw e;
  }
  if (name) run("pane.rename", { pane: at().pane, name });
  run("pane.focus", { pane: at().pane });
}

async function face(cx, go) {
  const own = again(go.pane.pane);
  if (!own) throw new Error("This kind of pane can't be moved");
  const { key } = own.props, last = go.tab && panes().findLast((p) => p.tab === go.tab)?.pane, was = entries(own.kind)[key], before = new Set(panes().map((p) => p.pane));
  const made = () => panes().find((p) => p.mod === MOD && !before.has(p.pane));
  hold(key);
  run("pane.close", { pane: go.pane.pane });
  place(last ? roomiest(go.tab) ?? { pane: last, direction: "right" } : { space: go.space }, own.props, own.name);
  if (!(await until(cx, made, 8000))) { place("tab", own.props, own.name); throw new Error("It didn't come up there"); }
  // Herdr makes what a hidden tab holds only when that shows: till then nobody else could say which pane it has.
  announce(own.kind, key, { ...was, pane: made().pane });
  run("pane.focus", { pane: made().pane });
}

let done = Date.now(), busy = false;
/** Looks whether something was let go somewhere. */
export function moves(cx) {
  const ask = shared(ASK);
  if (busy || !(ask?.n > done)) return;
  done = ask.n;
  const go = plan(ask, panes(), spaces());
  if (!go) return;
  busy = true;
  cx.spawn(async (cx) => {
    try { if (go.error) throw new Error(go.error); if (!go.pane.terminal && !again(go.pane.pane)) throw new Error("This kind of pane can't be moved"); if (await shift(cx, go)) return; if (go.pane.terminal) await terminal(cx, go); else await face(cx, go); }
    catch (e) { notify({ title: "The pane wasn't moved", body: e.message, level: "warning" }); }
    finally { busy = false; }
  });
}
