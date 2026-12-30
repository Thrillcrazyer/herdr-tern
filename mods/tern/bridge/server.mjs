// The bridge between Herdr's `tern` mod and the agents. One per user, on 127.0.0.1 only.
//   node server.mjs ensure   prints {"port", "token"} of a running bridge, starting one if needed
//   node server.mjs stop     ends it, with its agents
// Conversations live here, not in the window: closing or reloading Herdr doesn't end a turn.
// Whoever holds the token can run agents as you, so it stays in a file in your own folder.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync, openSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Agent, Chat, AGENTS, DATA, PACKS, available, recentAgents, which } from "./acp.mjs";
import { fetchFile, installOn, isAbsoluteThere, machineOf } from "./remote.mjs";
import { address, openPage, shotsIn, stamp, sweep } from "./page.mjs";
import { isPdf, openPdf, paint } from "./pdf.mjs";
import { Bots } from "./bots.mjs";
import { stats, processes, command as commandOf } from "./stats.mjs";
import { limits } from "./limits.mjs";
import { digest } from "./digest.mjs";
import { install, needed } from "./setup.mjs";
import { recall, record } from "./history.mjs";
import { math } from "./math.mjs";
import { find, pasted, picture, pictures, showIn } from "./files.mjs";
import { cardIn, planIn } from "./plan.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
// A bridge from other source than this one is replaced: an updated mod gets its own.
const VERSION = createHash("sha256").update(readdirSync(HERE).filter((f) => f.endsWith(".mjs")).sort().map((f) => readFileSync(join(HERE, f), "utf8")).join("\0")).digest("hex").slice(0, 16);
const STATE = join(DATA, "bridge.json"), CHATS = join(DATA, "chats.json"), LOG = join(DATA, "bridge.log");
const UNSEEN = 20 * 60_000;  // an idle agent nobody shows is stopped; its conversation reopens later
const QUIET = 30 * 60_000;   // with no agent and nobody asking, the bridge ends too
const json = (path) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };
function save(path, value) { const next = `${path}.${process.pid}.tmp`; writeFileSync(next, JSON.stringify(value), { mode: 0o600 }); renameSync(next, path); }

async function call(state, op, body = {}, ms = 3000) {
  const r = await fetch(`http://127.0.0.1:${state.port}/${op}`, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(ms),
    headers: { "content-type": "application/json", "x-tern-token": state.token } });
  return r.json();
}

async function alive() {
  const state = json(STATE);
  if (!state?.port) return null;
  try { const r = await call(state, "hello"); return r.ok ? { ...state, version: r.version, busy: r.busy ?? 0 } : null; } catch { return null; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensure() {
  mkdirSync(DATA, { recursive: true });
  const lock = join(DATA, "start.lock");
  for (let i = 0; i < 100; i++) {
    const state = await alive();
    if (state?.version === VERSION) return print(state);
    // An updated mod waits for the turns under way: the old bridge serves until they end (api.js asks again).
    if (state?.busy) return print({ ...state, old: true });
    if (state) await call(state, "stop").catch(() => {});
    let mine = false;
    try { writeFileSync(lock, String(process.pid), { flag: "wx" }); mine = true; } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > 15_000) rmSync(lock, { force: true }); } catch {}
    }
    if (mine) {
      try {
        const log = openSync(LOG, "w");
        spawn(process.execPath, [fileURLToPath(import.meta.url), "serve"], { detached: true, stdio: ["ignore", log, log], windowsHide: true, cwd: homedir() }).unref();
        for (let n = 0; n < 60; n++) { await sleep(100); const now = await alive(); if (now?.version === VERSION) return print(now); }
        throw new Error(`The bridge didn't start; see ${LOG}`);
      } finally { rmSync(lock, { force: true }); }
    }
    await sleep(150);
  }
  throw new Error("The bridge is busy starting");
}

const print = ({ port, token, old }) => console.log(JSON.stringify({ port, token, old }));

function serve() {
  showIn(join(HERE, "..", "..", "..")); // Herdr's folder, where this mod is
  const token = randomBytes(32).toString("hex"), expected = Buffer.from(token);
  const chats = new Map(), saved = json(CHATS) ?? {};
  const watching = new Set(), bots = new Bots(chats);
  let asked = Date.now(), swept = false, answered = 0;

  const remember = (entry) => {
    saved[entry.key] = entry;
    const keys = Object.keys(saved);
    if (keys.length > 200) for (const k of keys.sort((a, b) => saved[a].at - saved[b].at).slice(0, keys.length - 200)) delete saved[k];
    save(CHATS, saved);
  };
  const get = (key) => { const c = chats.get(key); if (!c) throw Object.assign(new Error("No such chat"), { status: 404 }); return c; };
  const isDir = (path) => { try { return statSync(path).isDirectory(); } catch { return false; } };

  // At the start, and when a window or the launcher opens: a chat is likely next.
  const warm = () => { for (const id of recentAgents(saved)) Agent.warm(id); };

  const ops = {
    hello: () => (setTimeout(warm), { version: VERSION, busy: [...chats.values()].filter((c) => c.state === "working").length, agents: available(), needed: needed() }),
    install: ({ part }) => install(part).then(() => {}),
    // This chat's agent and what connects it, on the chat's computer; then the chat starts.
    async setup({ key }) {
      const c = get(key), agent = AGENTS[c.agent];
      if (!c.machine) throw new Error("Nothing to install");
      await machineOf(c.machine, which("hc"));
      await installOn(c.machine, agent, PACKS[agent.adapter], which("hc"));
      if (c.state === "failed") c.restart();
    },
    stats, processes, limits, digest, command: commandOf,
    paint,
    math,
    pictures: (q) => pictures(q, (machine, path) => fetchFile(machine, path, which("hc"))),
    // The to-do board follows the chat that shapes an idea: whether it waits for the person, and the plan it ended with.
    plan({ key }) {
      const c = chats.get(key);
      if (!c) { const old = Object.hasOwn(saved, key) ? saved[key] : null; return { state: "gone", ...(old ? { agent: old.agent, cwd: old.cwd, machine: old.machine ?? null } : {}) }; } // it can be taken up again
      c.seen = Date.now();
      const last = c.state === "working" ? [] : c.entries.filter((e) => e.kind === "assistant").slice(-6), of = (read) => last.map((e) => read(e.text)).findLast(Boolean) ?? null;
      return { state: c.state, agent: c.agent, cwd: c.cwd, machine: c.machine ?? null, asks: c.permissions.length > 0, error: c.error ?? null, plan: of(planIn), card: of(cardIn) };
    },
    open({ key, agent, cwd, machine = null, session = null, title = null }) {
      if (typeof key !== "string" || !key || key.length > 100) throw new Error("A chat needs a key");
      if (bots.has(key)) return bots.open(key).since(0, null);
      if (key.startsWith("bot-")) throw Object.assign(new Error("This bot chat was deleted"), { status: 410 });
      let chat = chats.get(key);
      if (!chat || chat.state === "closed") {
        const old = Object.hasOwn(saved, key) ? saved[key] : null;
        const id = old?.agent ?? agent;
        if (!Object.hasOwn(AGENTS, id)) throw new Error(`Unknown agent: ${id}`);
        const on = old ? old.machine ?? null : typeof machine === "string" && machine ? machine : null;
        const folder = on ? old?.cwd ?? cwd ?? null : [old?.cwd, cwd].find((d) => d && isDir(d)) ?? homedir();
        chat = new Chat({ key, agent: id, cwd: folder, machine: on, sessionId: old ? old.sessionId ?? null : session, title: old ? old.title ?? null : title, mode: old?.mode ?? null }, remember);
        chats.set(key, chat);
        chat.start();
      }
      return chat.since(0, null);
    },
    // One request waits for every chat a window shows: Herdr runs only a few requests at a time, and
    // one per chat would leave none for the rest.
    watch({ want = {}, wait = 25_000 }) {
      const asked = Object.entries(want).slice(0, 200);
      const news = () => {
        const out = {};
        for (const [key, { rev, epoch }] of asked) {
          const c = chats.get(key);
          if (!c) { out[key] = { missing: true }; continue; }
          c.seen = Date.now();
          if (epoch !== c.epoch || c.rev > rev) out[key] = c.since(rev, epoch);
        }
        return out;
      };
      const now = news();
      // Several chats streaming at once would each end the wait: all of them together, every 70 ms.
      if (Object.keys(now).length) {
        const early = 70 - (Date.now() - answered);
        if (early <= 0) { answered = Date.now(); return { chats: now }; }
        return new Promise((ok) => setTimeout(() => { answered = Date.now(); ok({ chats: news() }); }, early));
      }
      return new Promise((resolve) => {
        const seen = asked.map(([key]) => chats.get(key));
        const done = () => { clearTimeout(timer); watching.delete(done); for (const c of seen) c.waiters.delete(done); answered = Date.now(); resolve({ chats: news() }); };
        const timer = setTimeout(done, Math.min(25_000, wait));
        watching.add(done);
        for (const c of seen) c.waiters.add(done);
      });
    },
    rewatch: () => { for (const done of [...watching]) done(); },
    prompt: ({ key, text, now }) => { const c = get(key); c.prompt(text, now === true); try { record(c, text); } catch (e) { console.error("history", e); } },
    history: ({ key }) => ({ items: recall(get(key)) }),
    btw: ({ key, text }) => ({ id: get(key).btw(text) }),
    goalclear: ({ key }) => get(key).activityFor.clearGoal(),
    dismiss: ({ key, id }) => { get(key).dismiss(id); },
    release: ({ key, drop }) => { get(key).release(drop === true); },
    attach({ key, name, uri, text }) {
      if (typeof uri !== "string" || typeof text !== "string") throw new Error("Nothing to attach");
      get(key).attach({ name: String(name || uri).slice(0, 200), uri, text: text.slice(0, 80_000) });
    },
    files: async ({ key, words }) => ({ files: await find(get(key), words, which("hc")) }),
    picture: ({ key, path }) => { get(key).attachPicture(picture(String(path))); },
    async paste({ key }) {
      const c = get(key), file = await pasted(join(DATA, "pasted"));
      if (!file) throw new Error("There is no text or picture on the clipboard");
      c.attachPicture(picture(file));
    },
    rename: ({ key, title }) => get(key).rename(title),
    rewind: ({ key, id }) => get(key).rewind(id),
    forget({ key, session }) {
      const c = get(key);
      if ([...chats.values()].some((o) => o.agent === c.agent && o.machine === c.machine && o.state !== "closed" && (o.sessionId === session || o.copy === session))) throw new Error("This chat is open in a panel: end it first");
      return c.forget(String(session));
    },
    detach: ({ key, index }) => { get(key).detach(Number(index) || 0); },
    cancel: ({ key }) => { get(key).cancel(); },
    unqueue: ({ key, id, drop }) => ({ text: get(key).unqueue(id, drop === true) }),
    sendNow: ({ key, id }) => { get(key).sendNow(id); },
    answer: ({ key, id, option }) => { get(key).answer(id, option ?? null); },
    reply: ({ key, id, given, skip }) => { get(key).reply(id, given, skip === true); },
    config: ({ key, id, value }) => get(key).configure(id, value).then(() => {}),
    async sessions({ key, cursor, all }) {
      const c = get(key), r = await c.sessions(cursor, all === true);
      const open = new Map([...chats.values()].filter((o) => o !== c && o.sessionId && o.state !== "closed").map((o) => [o.sessionId, o.key]));
      return { ...r, sessions: r.sessions.map((s) => (open.has(s.id) ? { ...s, chat: open.get(s.id) } : s)) };
    },
    agent: ({ key, id }) => get(key).agents.detail(id),
    stopagent: ({ key, id }) => { get(key).stopAgent(id); },
    switch({ key, session, cwd, title }) {
      const c = get(key);
      if (cwd && !c.machine && !isDir(cwd)) throw new Error(`No such folder: ${cwd}`);
      const other = session && [...chats.values()].find((o) => o !== c && o.agent === c.agent && o.machine === c.machine && o.sessionId === session && o.state !== "closed");
      if (other) throw Object.assign(new Error("This chat is already open in another panel"), { status: 409 });
      return c.switchTo(session ?? null, { cwd, title }).then(() => {});
    },
    restart: ({ key }) => { get(key).restart(); },
    close: ({ key }) => { const c = chats.get(key); c?.close(); chats.delete(key); },
    async page({ target, cwd, dark, home, machine }) {
      if (machine && !/^[a-z]+:\/\//i.test(target)) {
        // A file of another computer: a copy of it is shown.
        const path = isAbsoluteThere(target) ? target : `${cwd ?? "."}/${target}`, dir = join(DATA, "pages", createHash("sha256").update(`${machine}:${path}`).digest("hex").slice(0, 16));
        const bytes = await fetchFile(machine, path, which("hc"));
        mkdirSync(dir, { recursive: true });
        writeFileSync(target = join(dir, path.split(/^\//.test(path) ? "/" : /[\\/]/).pop().replace(/[<>:"|?*\\]/g, "_")), bytes, { mode: 0o600 });
      }
      if (!swept) { swept = true; sweep(shotsIn(home)).catch(() => {}); }
      const url = address(target, cwd);
      return isPdf(url) ? openPdf(url) : openPage(url, { dark, home });
    },
    stamp: async ({ target }) => { let mark = null; try { mark = await stamp(address(target)); } catch {} return { mark }; },
    ...bots.ops,
    stop: () => { setTimeout(quit, 50); },
  };

  const quit = () => {
    for (const c of chats.values()) c.close();
    Agent.stopAll();
    if (json(STATE)?.token === token) rmSync(STATE, { force: true });
    setTimeout(() => process.exit(0), 400);
  };

  const server = createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    // A web page can reach 127.0.0.1 too: the token header, and the Host it can't fake, keep it out.
    const given = Buffer.from(String(req.headers["x-tern-token"] ?? ""));
    if (req.method !== "POST" || req.headers.host !== `127.0.0.1:${server.address().port}` || given.length !== expected.length || !timingSafeEqual(given, expected)) return reply(403, { error: "Forbidden" });
    asked = Date.now();
    try {
      const parts = [];
      let size = 0;
      for await (const part of req) { size += part.length; if (size > 24 * 1024 * 1024) return reply(413, { error: "Too large" }); parts.push(part); }
      const op = req.url.slice(1);
      if (!Object.hasOwn(ops, op)) return reply(404, { error: "Unknown request" });
      const result = await ops[op](JSON.parse(Buffer.concat(parts).toString("utf8") || "{}"));
      reply(200, { ok: true, ...(result ?? {}) });
    } catch (e) { reply(e.status ?? 400, { error: e.message ?? String(e), need: e.need }); }
  });
  server.requestTimeout = 0;
  server.listen(0, "127.0.0.1", () => { save(STATE, { port: server.address().port, token, pid: process.pid }); console.log(`listening on ${server.address().port}`); });
  process.on("unhandledRejection", (e) => console.error("unhandled", e));
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, quit);
  setInterval(() => {
    const now = Date.now();
    for (const [key, c] of chats) if (!c.waiters.size && c.state !== "working" && c.state !== "starting" && !c.agents.running && now - c.seen > UNSEEN && !c.activityFor.keeps()) { c.close(); chats.delete(key); }
    if (!chats.size && !bots.waiting() && now - asked > QUIET) quit();
  }, 60_000);
  setInterval(() => bots.tick(), 15_000);
}

const command = process.argv[2];
if (command === "serve") serve();
else if (command === "ensure") ensure().catch((e) => { console.error(e.message); process.exit(1); });
else if (command === "stop") { const s = await alive(); if (s) await call(s, "stop"); console.log(s ? "stopped" : "not running"); }
else { console.error("usage: server.mjs ensure | stop | serve"); process.exit(2); }
