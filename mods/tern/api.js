// The mod's side of the bridge (bridge/server.mjs): finds or starts it, then asks over 127.0.0.1.
import { exec, appHome, shared, setShared, panes, focused, spaces, home, run } from "herdr";

export const MOD = "tern";
export const AGENTS = [
  { id: "claude", name: "Claude Code", short: "Claude", icon: "icons/claude.svg", tint: "#d97757" },
  { id: "codex", name: "Codex", short: "Codex", icon: "icons/codex.svg", tint: null },
  { id: "agy", name: "Antigravity", short: "AGY", icon: "icons/antigravity.svg", tint: null },
];
export const agentOf = (id) => AGENTS.find((a) => a.id === id) ?? { id, name: id, short: id, icon: null, tint: null };

let bridge = null; // {port, token}, shared by every copy of the mod
let starting = null;

function connect() {
  starting ??= (async () => {
    try {
      const r = await exec("node", [`${appHome()}/mods/${MOD}/bridge/server.mjs`, "ensure"], { timeout: 30000 });
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "브리지를 시작하지 못했습니다");
      bridge = JSON.parse(r.stdout.trim().split("\n").pop());
      return bridge;
    } finally { starting = null; }
  })();
  return starting;
}

/** Asks the bridge. An error the bridge answers with is thrown as is; a lost bridge is started again, once. */
export async function api(op, body = {}) {
  for (let attempt = 0; ; attempt++) {
    const b = bridge ?? await connect();
    let r;
    try {
      r = await fetch(`http://127.0.0.1:${b.port}/${op}`, { method: "POST", headers: { "content-type": "application/json", "x-tern-token": b.token }, body: JSON.stringify(body) });
    } catch (e) {
      if (bridge === b) bridge = null;
      // A prompt may have arrived before the connection broke: never send one twice.
      if (attempt || op === "prompt" || op === "btw") throw e;
      continue;
    }
    if (r.status === 403 && !attempt) { if (bridge === b) bridge = null; continue; }
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error ?? `오류 ${r.status}`), { status: r.status, need: data.need });
    return data;
  }
}

// ---- following chats: one long request for all of them, held by one copy at a time (the leader)

const watched = new Map(); // key -> {rev, epoch, ready: answers not taken yet, wake}
let leader = null; // {key, at}

/** Follows a chat from what `open` answered. */
export async function join(key, { rev, epoch }) {
  watched.set(key, { rev, epoch, ready: [], wake: null });
  if (leader) await api("rewatch"); // the request under way doesn't know this chat
}

export function leave(key) {
  watched.delete(key);
  if (leader?.key === key) leader = null;
}

/** The chat's next change. A copy can close at any time, so the others look every 2 s for a leader. */
export async function next(key, cx) {
  for (;;) {
    const mine = watched.get(key);
    if (!mine) throw new Error("Not following");
    if (mine.ready.length) {
      const r = mine.ready.shift();
      if (r.missing) throw Object.assign(new Error("No such chat"), { status: 404 });
      return r;
    }
    if (leader && leader.key !== key && Date.now() - leader.at < 35_000) {
      await Promise.race([new Promise((ok) => { mine.wake = ok; }), cx.sleep(2000)]);
      continue;
    }
    const me = leader = { key, at: Date.now() };
    try {
      const { chats } = await api("watch", { want: Object.fromEntries([...watched].map(([k, w]) => [k, { rev: w.rev, epoch: w.epoch }])) });
      for (const [k, r] of Object.entries(chats)) {
        const w = watched.get(k);
        // An answer to an older question (the chat was joined again meanwhile, or two leaders overlapped).
        if (!w || (!r.missing && r.epoch === w.epoch && r.rev <= w.rev)) continue;
        if (!r.missing) { w.rev = r.rev; w.epoch = r.epoch; }
        w.ready.push(r);
        w.wake?.();
      }
    } finally { if (leader === me) leader = null; }
  }
}

export const newKey = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export const baseName = (p) => String(p ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || String(p ?? "");

/** The folder a new chat works in: the focused terminal's, on this computer. */
export function folderHere() {
  const f = focused(), space = spaces().find((s) => s.active);
  if (space?.machine) return home();
  const chat = openChats().find((c) => c.pane === f?.pane);
  return chat?.cwd || f?.cwd || panes().find((p) => p.tab === f?.tab && p.cwd)?.cwd || space?.folder || home();
}

// ---- who is open: chats and pages say so in shared state, by key

const entries = (name) => { const v = shared(name); return v && typeof v === "object" ? v : {}; };
export const openChats = () => Object.values(entries("tern.chats")).filter((c) => panes().some((p) => p.pane === c.pane));

export function announce(name, key, value) {
  const all = { ...entries(name) };
  if (value == null) { if (!(key in all)) return; delete all[key]; }
  else { if (JSON.stringify(all[key]) === JSON.stringify(value)) return; all[key] = value; }
  setShared(name, all);
}

/**
 * A mod pane isn't told its own id. A new one has the keyboard, so the focused pane is it, unless
 * another copy has that one; from then on it's kept in the copy's own storage (`props.key` makes it
 * this copy's alone), which a restart keeps, as it does the pane's id.
 */
export function ownPane(clicked = false) {
  const all = panes(), saved = localStorage.getItem("pane");
  if (saved && all.some((p) => p.pane === saved)) return saved;
  const pane = focused()?.pane;
  if (!pane || all.find((p) => p.pane === pane)?.mod !== MOD) return null;
  const taken = [...Object.values(entries("tern.chats")), ...Object.values(entries("tern.pages"))].some((o) => o.pane === pane);
  if (taken && !clicked) return null;
  localStorage.setItem("pane", pane);
  return pane;
}

/** Opens a mod pane: a tab of its own, or beside the focused pane. */
export function place(where, props, name) {
  if (where === "right" || where === "down") run("pane.split", { direction: where, mod: MOD, props });
  else run("tab.new", { name, mod: MOD, props });
}

export function openChat(agent, where = "tab", cwd = folderHere()) {
  place(where, { view: "chat", agent, cwd, key: newKey() }, agentOf(agent).short);
}

/** Shows a page: in the page pane `from` opened before if it's still there, else in a new one. */
export function openPage(url, { from = null, cwd = null, where = "right" } = {}) {
  const pages = entries("tern.pages");
  const mine = Object.entries(pages).find(([, p]) => from && p.from === from && panes().some((x) => x.pane === p.pane));
  if (mine) return setShared("tern.goto", { key: mine[0], url, cwd, n: Date.now() });
  place(where, { view: "page", key: newKey(), url, cwd, from }, "Page");
}
