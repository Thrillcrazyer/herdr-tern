// Reads Tern's chats, for agents and people in a terminal. It only reads: it starts, sends and changes nothing.
//   node read-chats.mjs                 the chats: id, state, agent, folder, title
//   node read-chats.mjs <id or title>   one chat's last turns   [--turns 5 | --all] [--tools]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const DATA = process.env.HERDR_TERN_HOME || join(homedir(), ".local", "share", "herdr-tern");
const json = (name) => { try { return JSON.parse(readFileSync(join(DATA, name), "utf8")); } catch { return null; } };
const stop = (text) => { console.error(text); process.exit(1); };

const args = process.argv.slice(2), flags = { turns: 5, all: false, tools: false }, words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--turns") { flags.turns = Number(args[++i]); if (!(flags.turns > 0)) stop("--turns needs a number"); }
  else if (args[i] === "--all" || args[i] === "--tools") flags[args[i].slice(2)] = true;
  else if (args[i].startsWith("--")) stop(`Unknown option ${args[i]}. Options: --turns N, --all, --tools`);
  else words.push(args[i]);
}

/** Every chat as it is now, `null` for one that isn't open. Asks the running bridge; never starts one. */
async function now(keys) {
  const b = json("bridge.json");
  if (!b || !keys.length) return {};
  try {
    const r = await fetch(`http://127.0.0.1:${b.port}/watch`, { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", "x-tern-token": b.token },
      body: JSON.stringify({ want: Object.fromEntries(keys.map((k) => [k, { rev: 0, epoch: null }])), wait: 0 }) });
    return r.ok ? (await r.json()).chats : {};
  } catch { return {}; }
}

/** Where the agent itself keeps a conversation: what is left of a chat that isn't open. */
function log(c) {
  if (!c.sessionId) return null;
  const root = c.agent === "claude" ? join(homedir(), ".claude", "projects") : c.agent === "codex" ? join(homedir(), ".codex", "sessions") : null;
  if (!root || !existsSync(root)) return null;
  const file = readdirSync(root, { recursive: true }).find((f) => f.endsWith(`${c.sessionId}.jsonl`));
  return file ? join(root, file) : null;
}

const saved = Object.values(json("chats.json") ?? {}).sort((a, b) => b.at - a.at);
const live = await now(saved.map((c) => c.key));
const chats = saved.map((c) => { const r = live[c.key], open = Boolean(r?.head); return { ...c, ...(open ? r.head : {}), key: c.key, open, id: c.key.split("-").pop(), entries: open ? r.entries : null }; }).filter((c) => c.open || c.sessionId);
const stateOf = (c) => (!c.open ? "closed" : c.permissions?.length ? "asks the person" : c.state);

if (!words.length) {
  if (!chats.length) console.log("No chats.");
  for (const c of chats) console.log([c.id, stateOf(c), c.agent, c.cwd, (c.title ?? "New chat").replace(/\s+/g, " ")].join("  "));
} else {
  const want = words.join(" "), low = want.toLowerCase();
  const same = chats.filter((c) => c.id === want || c.key === want), found = same.length ? same : chats.filter((c) => (c.title ?? "").toLowerCase().includes(low));
  if (!found.length) stop(`No chat "${want}". Without a name this lists them.`);
  if (found.length > 1) stop(`Several chats match:\n${found.map((c) => `${c.id}  ${c.title}`).join("\n")}`);
  const c = found[0];
  console.log(`# ${c.title ?? "New chat"}\n${c.agent} · ${stateOf(c)} · ${c.cwd}`);
  if (!c.open) {
    const file = log(c);
    console.log(file ? `\nThis chat isn't open. ${c.agent}'s own log of it (JSON lines): ${file}` : "\nThis chat isn't open, so there is nothing to read here. It can be read once the person opens it in Herdr.");
  } else {
    const turns = [];
    for (const e of c.entries) { if (e.kind === "user" || !turns.length) turns.push([]); turns.at(-1).push(e); }
    const shown = flags.all ? turns : turns.slice(-flags.turns), time = (e) => new Date(e.at).toTimeString().slice(0, 5);
    if (shown.length < turns.length) console.log(`(${turns.length - shown.length} earlier turns: --all)`);
    for (const e of shown.flat()) {
      if (e.kind === "user" || e.kind === "assistant") console.log(`\n## ${e.kind === "user" ? "User" : c.name ?? c.agent} · ${time(e)}\n${e.text}`);
      else if (e.kind === "tool") {
        console.log(`\n[tool · ${e.status}] ${e.title}`);
        if (flags.tools && e.output) console.log(e.output);
        if (flags.tools) for (const d of e.diffs ?? []) console.log(`${d.path} +${d.added} -${d.removed}\n${d.lines.map((l) => l.t + l.s).join("\n")}`);
      } else if (e.kind === "plan") console.log(`\n[plan]\n${e.items.map((p) => `- ${p.status}: ${p.text}`).join("\n")}`);
      else if (e.kind === "note") console.log(`\n[note] ${e.text}`);
      else if (e.kind === "end" && e.reason && e.reason !== "end_turn") console.log(`\n[ended: ${e.reason}]`);
    }
    for (const p of c.permissions ?? []) console.log(`\n[asks the person] ${p.title}`);
    for (const q of c.queue ?? []) console.log(`\n[queued] ${q.text}`);
  }
}
