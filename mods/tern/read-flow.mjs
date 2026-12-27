// What an agent in a terminal did, turn by turn, from its own session log: for the flow of a card (execflow.js). It only reads.
//   node read-flow.mjs <terminal address> [<log>] [only]
// Prints {agent, log, turns, total}, or {} when it can't tell which log is that terminal's. `log`: the one to read when the
// terminal is closed. `only`: just which log it is.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { fromJsonl } from "./execflow.js";

export const LAST = 30; // turns that are shown

const same = (a, b) => Boolean(a && b) && resolve(a).toLowerCase() === resolve(b).toLowerCase();
const inside = (root, deep) => { try { return readdirSync(root, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (deep > 0 ? inside(join(root, e.name), deep - 1) : []) : e.name.endsWith(".jsonl") ? [join(root, e.name)] : [])); } catch { return []; } };
const head = (path) => { const fd = openSync(path, "r"); try { const b = Buffer.alloc(4096); return b.toString("utf8", 0, readSync(fd, b, 0, b.length, 0)); } finally { closeSync(fd); } };

/** Claude Code notes which session each of its processes is in. */
export function claudeLog(pid, root = join(homedir(), ".claude")) {
  let id; try { id = JSON.parse(readFileSync(join(root, "sessions", `${Number(pid)}.json`), "utf8")).sessionId; } catch { return null; }
  if (!/^[\w-]+$/.test(id ?? "")) return null;
  try { return readdirSync(join(root, "projects")).map((d) => join(root, "projects", d, `${id}.jsonl`)).find((f) => existsSync(f)) ?? null; } catch { return null; }
}
/** Codex doesn't: it is the only log of that folder written since the terminal began, or none. A wrong one would show somebody else's work. */
export function codexLog(cwd, since, root = join(homedir(), ".codex", "sessions")) {
  const hits = inside(root, 4).filter((f) => { try { if (statSync(f).mtimeMs < since) return false; const h = head(f), at = /"cwd":("(?:[^"\\]|\\.)*")/.exec(h); return at && same(JSON.parse(at[1]), cwd) && !/"source":(?:"exec"|\{)/.test(h); } catch { return false; } });
  return hits.length === 1 ? hits[0] : null;
}

/** Only as much of it as is shown: a log can be tens of megabytes. */
export const brief = (turns) => turns.slice(-LAST).map((t) => ({ ...t, fullPrompt: t.fullPrompt.slice(0, 4000), fullResult: t.fullResult.slice(0, 6000), groups: t.groups.map((g) => ({ ...g, items: g.items.slice(-20).map((i) => ({ ...i, output: String(i.output ?? "").slice(0, 320) })) })) }));

/** A log a card has noted: only one where the agents keep theirs. */
export function noted(path, home = homedir()) {
  const at = resolve(path), roots = { claude: join(home, ".claude", "projects"), codex: join(home, ".codex", "sessions") }, agent = Object.keys(roots).find((k) => at.toLowerCase().startsWith(roots[k].toLowerCase() + sep));
  return agent && at.endsWith(".jsonl") && existsSync(at) ? { agent, file: at } : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [address, last, only] = process.argv.slice(2);
  let t = null; try { t = address ? JSON.parse(execFileSync("hc", ["get", address], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] })) : null; } catch {} // it is closed
  const agent = { "claude-code": "claude", codex: "codex" }[t?.status?.app], own = agent === "claude" ? claudeLog(t.foreground?.pid) : agent === "codex" ? codexLog(t.foreground?.cwd ?? t.cwd, t.created_ms) : null;
  const is = own ? { agent, file: own } : last && !agent ? noted(last) : null;
  const turns = is && !only ? fromJsonl(readFileSync(is.file, "utf8"), is.agent, { working: ["working", "blocked"].includes(t?.status?.state) }) : [];
  process.stdout.write(JSON.stringify({ ...(is ? { agent: is.agent, log: is.file } : {}), ...(turns.length ? { turns: brief(turns), total: turns.length } : {}) }));
}
