// HC-Core's helpers on screen: an agent that another one starts with `hc run` gets a pane beside it.
import { focused, layoutOptions, panes, run, terminals } from "herdr";
import { openChats } from "./api.js";

const MOST = 4;          // helper panes beside one agent
const began = Date.now();
const settled = new Set(); // terminals decided about: one the person parks or closes stays away
const beside = new Map();  // agent -> its helpers' terminals, in the order they came

const AGENT = /(^|[\\/])(claude|codex|agy|antigravity|gemini|opencode|pi|amp|cursor-agent|copilot|aider|goose|droid)(\.(exe|cmd|bat))?$/i;
const isAgent = (x) => x.program?.agent === true || x.reported === true || x.status != null || Boolean(x.template)
  || AGENT.test(x.argv?.[0] ?? "") || (/(^|[\\/])(node|bun|npx)(\.(exe|cmd))?$/i.test(x.argv?.[0] ?? "") && AGENT.test(x.argv?.[1] ?? ""));

let back = null; // {terminal, pane, until}: a helper's pane takes the keyboard when it opens, and `pane` gets it back

/** Typing goes on where it was: `terminal.keep` opens the pane, and moves the keyboard, some time after its call. */
export function refocus() {
  if (!back) return;
  const p = panes().find((x) => x.terminal === back.terminal);
  if (p && focused()?.pane === p.pane) { run("pane.focus", { pane: back.pane }); back = null; }
  else if (Date.now() > back.until) back = null;
}

/** Looks for a new helper and gives it a pane: one each time, as the next one's place depends on it. */
export function helpers() {
  if (back || layoutOptions()?.helper_panes === false) return;
  const all = terminals(), here = focused();
  if (!here?.tab || !here.pane) return; // a dialog or a layout's own terminal has the keyboard
  const shown = panes(), paneOf = (address) => shown.find((p) => p.terminal === address);
  const by = new Map(all.map((x) => [x.address, x]));
  for (const x of all) {
    if (settled.has(x.address)) continue;
    // Those from before this window opened are where the person left them.
    if (x.state !== "live" || x.created_ms < began - 3000 || paneOf(x.address) || x.labels?.["herdr.space"]) { settled.add(x.address); continue; }
    const own = x.labels?.["tern.stack"]; // a card's stack: all of its terminals but the runner
    // One on another machine shows through a terminal here that is attached to it (stack/run.mjs).
    if (own && (x.labels["tern.stage"] === "run" || x.address.includes("/"))) { settled.add(x.address); continue; }
    if (!own && !isAgent(x)) { if (Date.now() - x.created_ms > 30_000) settled.add(x.address); continue; }
    let parent = x.parent, pane = null, root = null;
    for (let n = 0; parent && n < 8 && !pane; n++) { root = parent; pane = paneOf(parent); parent = by.get(parent)?.parent; }
    if (own && !pane) { const r = all.find((y) => y.state === "live" && y.labels?.["tern.stack"] === own && y.labels["tern.stage"] === "run" && paneOf(y.address)); if (r) { root = r.address; pane = paneOf(r.address); } }
    else if (!x.parent) {
      // The agent of a chat has no terminal to be a parent: the folder it works in tells.
      const chat = openChats().filter((c) => c.state === "working" && same(c.cwd, x.cwd) && !x.address.includes("/"));
      if (chat.length === 1) { root = chat[0].key; pane = shown.find((p) => p.pane === chat[0].pane); }
    }
    if (!pane) { if (Date.now() - x.created_ms > 30_000) settled.add(x.address); continue; }
    if (pane.tab !== here.tab) continue; // when its tab shows
    const list = (beside.get(root) ?? []).filter((a) => paneOf(a));
    settled.add(x.address);
    if (list.length >= MOST) continue;
    // Two columns: right of the agent, below that one, below the agent, and so on.
    const [target, direction] = list.length === 0 ? [pane.pane, "right"] : list.length === 1 ? [paneOf(list[0]).pane, "down"]
      : list.length === 2 ? [pane.pane, "down"] : [paneOf(list[1]).pane, "down"];
    beside.set(root, [...list, x.address]);
    // `terminal.keep` splits the focused pane.
    if (target !== here.pane) run("pane.focus", { pane: target });
    run("terminal.keep", { terminal: x.address, place: direction });
    // A stack's agent is there to be talked to: it keeps the keyboard.
    if (own) return;
    back = { terminal: x.address, pane: here.pane, until: Date.now() + 4000 };
    return;
  }
}

const same = (a, b) => { const f = (p) => String(p ?? "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase(); return Boolean(a) && f(a) === f(b); };
