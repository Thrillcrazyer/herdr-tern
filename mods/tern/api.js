// The mod's side of the bridge (bridge/server.mjs): finds or starts it, then asks over 127.0.0.1.
import { exec, appHome, shared, setShared, panes, focused, spaces, home, run, layoutOptions, machines, pickFiles, terminals } from "herdr";
import { isThere, lookNow, present } from "./present.js";

export const MOD = "tern";
export const AGENTS = [
  { id: "claude", name: "Claude Code", short: "Claude", icon: "mods/tern/icons/herdy/claude.svg" },
  { id: "codex", name: "Codex", short: "Codex", icon: "mods/tern/icons/herdy/codex.svg" },
  { id: "agy", name: "Antigravity", short: "AGY", icon: "mods/tern/icons/herdy/antigravity.svg" },
];
export const agentOf = (id) => AGENTS.find((a) => a.id === id) ?? { id, name: id, short: id, icon: null, tint: null };

/** The agents a chat can be with: those installed here. On another computer all of them: a chat there offers to install what is missing. */
export const forChat = (machine = null) => (machine ? AGENTS : present(AGENTS));
/** Looks again which are installed, for a view that offers them. */
export const lookAgents = (cx, machine = null) => lookNow(cx, AGENTS, machine);
export { isThere, present };

let bridge = null; // {port, token}, shared by every copy of the mod
let checked = 0;

// Not shared between copies: a program started by a copy that closes never answers, and everyone who
// waited for it would wait forever. `ensure` itself lets only one bridge start.
async function connect() {
  const r = await exec("node", [`${appHome()}/mods/${MOD}/bridge/server.mjs`, "ensure"], { timeout: 30000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || "The bridge didn't start");
  checked = Date.now();
  return bridge = JSON.parse(r.stdout.trim().split("\n").pop());
}

/** Asks the bridge. An error the bridge answers with is thrown as is; a lost bridge is started again, once. */
export async function api(op, body = {}) {
  for (let attempt = 0; ; attempt++) {
    // An older bridge is finishing its turns: look now and then whether it can be replaced.
    const b = bridge && !(bridge.old && Date.now() - checked > 20_000) ? bridge : await connect();
    let r;
    try {
      r = await fetch(`http://127.0.0.1:${b.port}/${op}`, { method: "POST", headers: { "content-type": "application/json", "x-tern-token": b.token }, body: JSON.stringify(body) });
    } catch (e) {
      if (bridge === b) bridge = null;
      // A prompt may have arrived before the connection broke: never send one twice.
      if (attempt || op === "prompt" || op === "btw" || op === "unqueue" || op === "bot_start" || op === "bot_run") throw e;
      continue;
    }
    if (r.status === 403 && !attempt) { if (bridge === b) bridge = null; continue; }
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error ?? `Error ${r.status}`), { status: r.status, need: data.need });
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

/** Where a new chat works: the shown space's computer (null: this one), and there the focused pane's folder. */
export function here() {
  const f = focused(), space = spaces().find((s) => s.active), machine = space?.machine ?? null;
  const chat = openChats().find((c) => c.pane === f?.pane && (c.machine ?? null) === machine);
  const cwd = chat?.cwd || f?.cwd || panes().find((p) => p.tab === f?.tab && p.cwd)?.cwd || space?.folder || null;
  return { machine, cwd: machine ? cwd : cwd || home() }; // the bridge knows another computer's home
}
/** The same for what only this computer can do. */
export const folderHere = () => { const h = here(); return h.machine ? home() : h.cwd; };

// ---- who is open: chats and pages say so in shared state, by key

export const entries = (name) => { const v = shared(name); return v && typeof v === "object" ? v : {}; };
/** `all`: the panes, by who has asked for them already. Each `panes()` copies the whole list. */
export function openChats(all = panes()) { const at = new Set(all.map((p) => p.pane)); return Object.values(entries("tern.chats")).filter((c) => at.has(c.pane)); }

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
  const key = localStorage.getItem("key");
  // One that was moved is told its pane (moving.js).
  const told = ["tern.chats", "tern.pages", "tern.files"].map((name) => entries(name)[key]?.pane).find((id) => id && all.some((p) => p.pane === id && p.mod === MOD));
  if (told) { localStorage.setItem("pane", told); return told; }
  // One that was just asked for is the pane that wasn't there before.
  const made = making && key === making.key ? all.find((p) => p.mod === MOD && !making.before.has(p.pane))?.pane : null;
  if (made) { localStorage.setItem("pane", made); return made; }
  if (making && !clicked) return null;
  const pane = focused()?.pane;
  if (!pane || all.find((p) => p.pane === pane)?.mod !== MOD) return null;
  const taken = [...Object.values(entries("tern.chats")), ...Object.values(entries("tern.pages")), ...Object.values(entries("tern.files"))].some((o) => o.pane === pane);
  if (taken && !clicked) return null;
  localStorage.setItem("pane", pane);
  return pane;
}

// ---- where a new pane goes

export const PLACES = [["grid", "One screen"], ["tab", "New tab"], ["right", "Right"], ["down", "Below"]];
/** Where the sidebar opens a chat: the layout's option, else what the launcher was last set to. */
export const placeNow = () => { const v = layoutOptions()?.chat_place ?? shared("tern.place"); return PLACES.some(([id]) => id === v) ? v : "grid"; };

/** Each chat pane's size on screen: it says so itself, as `panes()` has no sizes. */
export const rooms = new Map(); // pane -> {w, h}
export const drafts = new Map(); // key -> text not sent yet, when a chat moves to another pane
/** From a terminal to a chat of the same tab and back: there, or beside it when the tab has none. */
export function otherMode() {
  const f = focused(), here = panes().filter((p) => p.tab === f?.tab), chats = openChats(), isChat = (p) => chats.some((c) => c.pane === p.pane);
  const now = here.find((p) => p.pane === f?.pane);
  if (!now) return;
  const other = here.find((p) => (isChat(now) ? p.terminal : isChat(p)));
  if (other) return run("pane.focus", { pane: other.pane });
  if (isChat(now)) return run("terminal.open", { place: "right", folder: chats.find((c) => c.pane === now.pane).cwd });
  const app = /codex/i.test(now.app ?? now.program?.key ?? "") ? "codex" : /antigravity|agy/i.test(now.app ?? now.program?.key ?? "") ? "agy" : "claude";
  openChat(app, "right");
}

const LEAST = { w: 240, h: 240 };

export const openPages = (all = panes()) => Object.entries(entries("tern.pages")).filter(([, p]) => p.bot == null && all.some((x) => x.pane === p.pane)).map(([key, p]) => ({ key, ...p }));

/** A pane's size: a terminal says how many cells it has, about 9 by 21 each. */
export function roomOf(p) {
  const known = rooms.get(p.pane), x = !known && p.terminal ? terminals().find((k) => k.address === p.terminal) : null;
  return known ?? (x?.cols && x.rows ? { w: x.cols * 9 + 16, h: x.rows * 21 + 40, cells: true } : null);
}

/** Beside a pane or below it, whichever leaves both a better shape. */
export const beside = (pane) => { const r = roomOf(panes().find((p) => p.pane === pane) ?? { pane }); return r && r.w <= r.h * 1.15 ? "down" : "right"; };

/** A new terminal beside the focused pane, in the same folder. A space on another computer starts it there. */
export function openTerminal(where = placeNow()) {
  const f = focused(), folder = spaces().find((s) => s.active)?.machine ? {} : { folder: folderHere() };
  run("terminal.open", { place: where === "tab" || !f?.pane ? "tab" : where === "grid" ? beside(f.pane) : where, ...folder });
}

/** Asks for PDF or HTML files and shows each beside what is open. */
export async function pickPages(where = placeNow(), from = null) {
  for (const file of (await pickFiles({ prompt: "Open", multiple: true })) ?? []) openPage(file, { from, where });
}

/** The pane to split in a tab, so that all stay about as large, and which way. */
export function roomiest(tab, but = null) {
  const all = panes().filter((p) => p.tab === tab && p.pane !== but).map((p) => ({ pane: p.pane, ...roomOf(p) })).filter((r) => r.w).sort((a, b) => b.w * b.h - a.w * a.h);
  for (const r of all) {
    const wide = r.w > r.h * 1.15, right = r.w / 2 >= (r.cells ? 340 : LEAST.w), down = r.h / 2 >= LEAST.h;
    if (right || down) return { pane: r.pane, direction: (wide && right) || !down ? "right" : "down" };
  }
  return null;
}

// Panes are made one by one: a command runs after this script's turn, so where the next one goes is
// only known when the last one is on screen (`arrived`).
const jobs = [];
let making = null; // {key, at, before}

/** `where`: one of PLACES, {pane, direction} to split that pane, {space} for a new tab there, or {bot: id} for the bots' own Space (below). */
export function place(where, props, name) {
  // A double click asks twice for a bot's page.
  if (where?.bot && props.view === "bot" && (jobs.some((j) => j.where?.bot === where.bot && j.props.view === "bot") || (making?.page === where.bot && Date.now() - making.at < 3000))) return;
  jobs.push({ where, props, name });
  if (!making || Date.now() - making.at > 3000) more();
}

/** Opens the next waiting pane. */
export function more() {
  making = null;
  const job = jobs.shift();
  if (!job) return;
  if (job.where?.bot) return inBots(job);
  making = { key: job.props.key, at: Date.now(), before: new Set(panes().map((p) => p.pane)) };
  const { where, props, name } = job, tab = focused()?.tab;
  if (where?.space) return run("tab.new", { space: where.space, name, mod: MOD, props, focus: false });
  if (where?.pane) return run("pane.split", { pane: where.pane, direction: where.direction, mod: MOD, props });
  if (where === "right" || where === "down") return run("pane.split", { direction: where, mod: MOD, props });
  let spot = where === "grid" && tab ? roomiest(tab) : null;
  if (!spot && where === "grid" && tab) {
    // No sizes yet: beside the one in use, as a terminal would open.
    const here = panes().filter((p) => p.tab === tab), pane = focused()?.pane ?? here[0]?.pane;
    if (pane && here.length < 6 && !here.some(roomOf)) spot = { pane, direction: here.length % 2 ? "right" : "down" };
  }
  if (!spot) return run("tab.new", { name, mod: MOD, props });
  const r = rooms.get(spot.pane);
  if (r) rooms.set(spot.pane, spot.direction === "right" ? { ...r, w: r.w / 2 } : { ...r, h: r.h / 2 });
  run("pane.split", { pane: spot.pane, direction: spot.direction, mod: MOD, props });
}

// ---- the bots' own Space, "Bot" on this computer: a tab for each bot, its page with its chats beside it

const HERE = "tern.bots.space"; // its id, so that it may be renamed
let roomAsked = 0, spare = null; // a new Space comes with a terminal, which goes once a bot is in
export function botSpace() {
  const all = spaces().filter((s) => !s.machine), kept = shared(HERE), s = all.find((x) => x.id === kept) ?? all.find((x) => x.named && x.name === "Bot") ?? null;
  if (s && s.id !== kept) setShared(HERE, s.id);
  return s;
}
/** A bot's open page; one in that Space before any other. */
export function botPage(id) {
  const at = new Map(panes().map((p) => [p.pane, p.tab])), all = Object.values(entries("tern.pages")).filter((p) => p.bot === id && at.has(p.pane)), tabs = new Set(botSpace()?.tabs.map((x) => x.id));
  return all.find((p) => tabs.has(at.get(p.pane))) ?? all[0] ?? null;
}

function inBots(job) {
  const { where, props, name } = job, space = botSpace();
  if (!space) {
    // Made once; this goes on when it is there (unstick), and in the shown Space when it doesn't come.
    if (!roomAsked) { roomAsked = Date.now(); run("space.new", { name: "Bot", folder: home(), machine: "" }); }
    if (Date.now() - roomAsked < 6000) return void jobs.unshift(job);
    roomAsked = 0;
    jobs.unshift({ ...job, where: "tab" });
    return more();
  }
  if (roomAsked) { spare = space.tabs.length === 1 ? space.tabs[0].id : null; roomAsked = 0; }
  making = { key: props.key, at: Date.now(), before: new Set(panes().map((p) => p.pane)), page: props.view === "bot" ? where.bot : null };
  const page = props.view === "chat" ? botPage(where.bot) : null, tab = page && panes().find((p) => p.pane === page.pane)?.tab;
  if (!tab || !space.tabs.some((x) => x.id === tab)) return run("tab.new", { space: space.id, name, mod: MOD, props });
  // The first chat stands right of the page; the next ones share that side.
  const chats = panes().filter((p) => p.tab === tab && p.pane !== page.pane), spot = chats.length ? roomiest(tab, page.pane) : { pane: page.pane, direction: "right" };
  if (!spot) return run("tab.new", { space: space.id, name, mod: MOD, props });
  const r = rooms.get(spot.pane);
  if (r) rooms.set(spot.pane, spot.direction === "right" ? { ...r, w: r.w / 2 } : { ...r, h: r.h / 2 });
  run("pane.focus", { pane: spot.pane });
  run("pane.split", { pane: spot.pane, direction: spot.direction, mod: MOD, props });
}

/** Nothing arrived (the command failed, or the window was busy): go on without it. */
export function unstick() { if (making ? Date.now() - making.at > 3000 : roomAsked && (botSpace() || Date.now() - roomAsked > 6000)) more(); }
export function arrived(key) {
  if (making?.key !== key) return;
  if (spare) { run("tab.close", { id: spare }); spare = null; }
  more();
}

/** `at`: {cwd, machine}, by default where the person is. */
export function openChat(agent, where = placeNow(), at = here(), past = {}) {
  place(where, { view: "chat", agent, cwd: at.cwd, ...(at.machine ? { machine: at.machine } : {}), key: newKey(), ...past }, agentOf(agent).short);
}

// Closing a chat's panel ends the chat, as closing a terminal pane ends its terminal. The window looks for
// that, so quitting or reloading Herdr, where nobody is left to look, leaves the chats running.
const shown = new Map(); // key -> {pane, away: since when its pane is gone}
const held = new Map(); // key -> until when it is on its way to another pane (moving.js)
export const hold = (key) => held.set(key, Date.now() + 20_000);
export function reap() {
  if (machines().find((m) => m.name == null)?.layout !== "ready" || !spaces().length) return;
  const at = new Set(panes().map((p) => p.pane)), known = Object.values(entries("tern.chats"));
  for (const c of known) if (at.has(c.pane)) shown.set(c.key, { pane: c.pane, lasting: c.lasting === true });
  for (const [key, s] of shown) {
    if (at.has(s.pane) || making || jobs.length || held.get(key) > Date.now()) { s.away = null; continue; }
    s.away ??= Date.now();
    if (Date.now() - s.away < 3000) continue;
    shown.delete(key);
    announce("tern.chats", key, null);
    if (!s.lasting) api("close", { key }).catch(() => {});
  }
}

/** The open chats of this space that stand in other tabs. */
export function elsewhere() {
  const here = focused()?.tab, space = spaces().find((s) => s.active), at = new Map(panes().map((p) => [p.pane, p.tab]));
  return openChats().filter((c) => at.get(c.pane) !== here && space?.tabs.some((x) => x.id === at.get(c.pane)));
}

/** Brings them into the shown tab. The bridge keeps each conversation, so only the pane is another. */
export function gather() {
  for (const c of elsewhere()) {
    run("pane.close", { pane: c.pane });
    place("grid", { view: "chat", agent: c.agent, cwd: c.cwd, key: c.key }, agentOf(c.agent).short);
  }
}

/** Shows a page: in the page pane `from` opened before if it's still there, else in a new one. */
export function openPage(url, { from = null, cwd = null, machine = null, where = "right" } = {}) {
  const pages = entries("tern.pages");
  const mine = Object.entries(pages).find(([, p]) => from && p.from === from && panes().some((x) => x.pane === p.pane));
  if (mine) return setShared("tern.goto", { key: mine[0], url, cwd, machine, n: Date.now() });
  place(where, { view: "page", key: newKey(), url, cwd, ...(machine ? { machine } : {}), from }, "Page");
}

/** Shows a file: a page or a PDF as one, else its text, in the file pane this tab has unless that holds changes not saved. `path` is absolute. */
export function openFile(path, { on = null, line = null } = {}) {
  const f = focused(), where = f?.pane ? "right" : "tab";
  if (/\.(x?html?|pdf)$/i.test(path)) return openPage(path, { machine: on, from: `files-${f?.tab}`, where });
  const at = new Map(panes().map((p) => [p.pane, p.tab])), mine = Object.entries(entries("tern.files")).filter(([, o]) => at.has(o.pane) && at.get(o.pane) === f?.tab);
  const spot = mine.find(([, o]) => o.path === path && (o.on ?? null) === on) ?? mine.find(([, o]) => !o.dirty);
  if (!spot) return place(where, { view: "file", key: newKey(), path, ...(on ? { on } : {}), ...(line ? { line } : {}) }, "File");
  setShared("tern.show", { key: spot[0], path, on, line, n: Date.now() });
  run("pane.focus", { pane: spot[1].pane });
}
/** The file shown in this tab, for the tree's highlight. */
export function fileHere(tab = focused()?.tab, all = panes()) { return Object.values(entries("tern.files")).find((o) => all.some((p) => p.pane === o.pane && p.tab === tab)) ?? null; }
