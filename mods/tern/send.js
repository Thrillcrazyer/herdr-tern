// Gives a card of the to-do board to an agent as its prompt: a terminal's through herdr-core
// (`hc send`, which waits for what a person is typing there), a chat's through the bridge.
import { agents, exec, focused, panes, spaces } from "herdr";
import { agentOf, api, openChats } from "./api.js";

const clean = (s) => String(s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim(); // agents put a spinner before their title

/** Every agent there is: {id, kind, pane, tab, name, title, where, status, program | agent}. */
export function targets() {
  const at = new Map(panes().map((p) => [p.pane, p.tab])), names = new Map(spaces().flatMap((s) => s.tabs.map((x) => [x.id, s.name])));
  return [
    ...agents().map((a) => ({ id: a.address, kind: "terminal", pane: a.pane, tab: a.tab, name: a.program?.name || a.app || a.address, title: a.pane_name || clean(a.title) || a.program?.name || a.address, where: a.space_name, status: a.status, program: a.program })),
    ...openChats().map((c) => ({ id: c.key, kind: "chat", pane: c.pane, tab: at.get(c.pane), name: agentOf(c.agent).name, title: c.title || agentOf(c.agent).name, where: names.get(at.get(c.pane)) ?? "", status: { ready: "idle", starting: "working", failed: "blocked" }[c.state] ?? c.state, agent: agentOf(c.agent) })),
  ];
}

/** Who gets a card: the one picked on the board, else the agent in use, else the last one used in this tab, else its only one. */
export function targetOf(all, picked, last) {
  const f = focused(), here = all.filter((x) => x.tab === f?.tab);
  return all.find((x) => x.id === picked) ?? here.find((x) => (f.pane ? x.pane === f.pane : x.id === f.terminal)) ?? here.find((x) => x.id === last) ?? (here.length === 1 ? here[0] : null);
}

/** False: it went in, but the agent didn't start on it. Throws with what went wrong, in words for the person. */
export async function send(to, text) {
  if (to.kind === "chat") { await api("prompt", { key: to.id, text }); return true; }
  // A draft in the terminal can hold the message for a minute.
  const r = await exec("hc", ["send", "--json", "--", to.id, text], { timeout: 90_000 });
  if (r.code === 0) { try { const { started, status } = JSON.parse(r.stdout); return started !== false || status === "working" || text.startsWith("/"); } catch { return true; } }
  let said = (r.stderr || r.stdout).trim();
  try { const e = JSON.parse(said); said = e.error?.message ?? e.message ?? e.error ?? said; } catch {}
  throw new Error(String(said).replace(/^error:\s*/i, "") || `hc send ended with ${r.code}`);
}
