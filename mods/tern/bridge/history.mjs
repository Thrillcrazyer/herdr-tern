// What was sent, by agent and folder, for the composer's Up key. It outlives the chats, as each
// agent's own terminal history does. Plain text in the person's own folder.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./acp.mjs";

const FILE = join(DATA, "history.json"), MOST = 200, FOLDERS = 60, LONGEST = 20_000;
let all = null;
const load = () => { if (!all) { try { all = JSON.parse(readFileSync(FILE, "utf8")); } catch {} if (!all || typeof all !== "object" || Array.isArray(all)) all = {}; } return all; };
const slot = (agent, cwd, machine) => { if (machine) return `${agent} ${machine}:${cwd}`; const p = String(cwd).replaceAll("\\", "/").replace(/\/+$/, ""); return `${agent} ${process.platform === "win32" ? p.toLowerCase() : p}`; };

export function record({ agent, cwd, machine }, text) {
  text = String(text ?? "").trim();
  if (!text || text.length > LONGEST) return;
  const h = load(), key = slot(agent, cwd, machine), list = [...(h[key] ?? []).filter((x) => x !== text), text].slice(-MOST);
  delete h[key]; // the folder used last comes last
  h[key] = list;
  for (const old of Object.keys(h).slice(0, -FOLDERS)) delete h[old];
  mkdirSync(DATA, { recursive: true });
  const next = `${FILE}.${process.pid}.tmp`;
  writeFileSync(next, JSON.stringify(h), { mode: 0o600 });
  renameSync(next, FILE);
}

/** Oldest first: the folder's, then this conversation's own, so Up starts with what was said here. */
export function recall(chat) {
  const own = chat.entries.filter((e) => e.kind === "user" && e.text && !/^\s*(<[a-z-]+[ >]|\[Request interrupted)/.test(e.text)).map((e) => e.text.trim());
  const seen = new Set(), out = [];
  for (const text of [...(load()[slot(chat.agent, chat.cwd, chat.machine)] ?? []), ...own].reverse()) if (!seen.has(text)) { seen.add(text); out.push(text); }
  return out.slice(0, MOST).reverse();
}
