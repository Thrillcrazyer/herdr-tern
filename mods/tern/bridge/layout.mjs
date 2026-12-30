// Puts a pane somewhere else in Herdr's own record of what stands where: the document "herdr-app" in herdr-core. The pane
// keeps its id, so Herdr moves what it shows: a chat isn't closed and opened, a terminal isn't parked.
//   node layout.mjs '{"pane", "space", "tab"?, "beside"?: {"pane", "direction": "right" | "down"}, "on"?: machine}'   prints {"tab"}
// Herdr doesn't describe the document. When it looks different from what is known here nothing is written, and this fails.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const DOC = "herdr-app", id = (kind) => kind + randomBytes(16).toString("hex");
const known = (n) => Boolean(n?.id) && (n.type === "block" ? Boolean(n.content) : (n.type === "row" || n.type === "column") && Array.isArray(n.children) && n.children.every(known));
const weight = (n) => n.size?.weight ?? 1;

/** Where a pane is: what holds it, from the outside in. */
function way(node, pane) {
  for (const n of node.children ?? []) { if (n.id === pane) return [node]; const more = way(n, pane); if (more) return [node, ...more]; }
  return null;
}

/** The document with the pane in its new place, and the tab that is; null when it isn't as expected. The one given stays as it is. */
export function shifted(doc, { pane, space, tab = null, beside = null }, make = id) {
  const next = structuredClone(doc), all = next?.spaces;
  if (!Array.isArray(all) || !all.every((s) => s.id && Array.isArray(s.tabs) && s.tabs.every((x) => x.id && known(x.root) && x.root.type !== "block"))) return null;
  const from = all.find((s) => s.tabs.some((x) => way(x.root, pane))), old = from?.tabs.find((x) => way(x.root, pane)), to = all.find((s) => s.id === space), there = tab ? to?.tabs.find((x) => x.id === tab) : null;
  if (!old || !to || (tab && (!there || there === old))) return null;
  // Out of its place. What held only it goes too; what holds one now gives that its place.
  const path = way(old.root, pane), holder = path.at(-1), one = holder.children.find((n) => n.id === pane);
  if (one.type !== "block") return null;
  holder.children.splice(holder.children.indexOf(one), 1);
  for (let i = path.length - 1; i > 0; i--) {
    const n = path[i], up = path[i - 1], at = up.children.indexOf(n);
    if (!n.children.length) up.children.splice(at, 1);
    else if (n.children.length === 1) { const { size, ...rest } = n.children[0]; up.children.splice(at, 1, { ...rest, ...(n.size ? { size: n.size } : {}) }); }
  }
  delete one.size;
  let where = there;
  if (!there) { const t = make("t"); where = { id: t, name: "", root: { id: t, type: "row", children: [one] } }; to.tabs.push(where); }
  else {
    const side = beside && way(there.root, beside.pane), next_ = side?.at(-1) ?? there.root, by = side ? next_.children.find((n) => n.id === beside.pane) : next_.children.at(-1), type = beside?.direction === "down" ? "column" : "row";
    if (!by) next_.children.push(one);
    else if (next_.type === type) { const half = weight(by) / 2; by.size = { weight: half }; one.size = { weight: half }; next_.children.splice(next_.children.indexOf(by) + 1, 0, one); }
    else { const { size, ...rest } = by; one.size = { weight: 0.5 }; next_.children.splice(next_.children.indexOf(by), 1, { id: make("s"), type, ...(size ? { size } : {}), children: [{ ...rest, size: { weight: 0.5 } }, one] }); }
  }
  if (!old.root.children.length) { from.tabs.splice(from.tabs.indexOf(old), 1); if (!from.tabs.length) all.splice(all.indexOf(from), 1); }
  return { doc: next, tab: where.id };
}

function core() {
  const p = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }), wait = new Map();
  let n = 0;
  const lost = (e) => { for (const [, no] of wait.values()) no(e instanceof Error ? e : new Error("herdr-core is gone")); wait.clear(); };
  p.on("error", lost); p.on("exit", lost); p.stdin.on("error", lost);
  createInterface({ input: p.stdout }).on("line", (l) => { let m; try { m = JSON.parse(l); } catch { return; } const w = wait.get(m.id); if (!w) return; wait.delete(m.id); if (m.error) w[1](Object.assign(new Error(m.error.message), { data: m.error })); else w[0](m.result); });
  return { ask: (method, params) => new Promise((ok, no) => { wait.set(++n, [ok, no]); p.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`); }), end: () => p.kill() };
}

async function move({ on = null, ...go }) {
  const c = core(), at = on ? { on } : {};
  try {
    for (let tries = 0; ; tries++) {
      const { value, version } = await c.ask("doc.get", { name: DOC, ...at }), r = version && value ? shifted(value, go) : null;
      if (!r) throw new Error("Herdr's layout isn't as expected");
      // Herdr may have written meanwhile: then the version is another, nothing was changed, and it is read again.
      try { await c.ask("doc.set", { name: DOC, version, value: r.doc, ...at }); return { tab: r.tab }; } catch (e) { if (tries >= 4 || (await c.ask("doc.get", { name: DOC, ...at })).version === version) throw e; }
    }
  } finally { c.end(); }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try { console.log(JSON.stringify(await move(JSON.parse(process.argv[2])))); process.exit(0); } catch (e) { console.error(e.message); process.exit(1); }
}
