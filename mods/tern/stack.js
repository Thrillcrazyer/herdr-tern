// A card's stack, seen from the board: Design, Tidy, Build, Check, each by an agent of its own. The work
// is done by stack/run.mjs in a herdr-core terminal; here it is started, found again and shown.
import { appHome, exec, home, panes, readTextFile, run, spaces, writeTextFile } from "herdr";
import { here } from "./api.js";
import { STAGES } from "./stack/stages.mjs";

const fileOf = (id) => `${appHome()}/data/tern/stack/${id}.json`;
const same = (a, b) => { const f = (p) => String(p ?? "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase(); return Boolean(a) && f(a) === f(b); };
/** A whole home folder is no place for agents to work in. */
const whole = (on, f) => /^~?[\\/]*$/.test(f.trim()) || (on ? /^(\/root|\/home\/[^/]+|[a-z]:[\\/]users[\\/][^\\/]+)[\\/]*$/i.test(f.trim()) : same(f.trim(), home()));
export const AGENTS_FOR = ["claude", "codex", "agy"];

/** The folders of a machine (null: this computer) a stack could work in: [{folder, branch, name}], those with git first.
 *  Another stack's worktree (`records`) stands for the repository it came from. */
export function folders(records = [], on = null) {
  const local = spaces().filter((s) => (s.machine ?? null) === on), tabs = new Set(local.flatMap((s) => s.tabs.map((x) => x.id))), out = [];
  const add = (at, branched, name) => { if (!at || whole(on, at)) return; const from = records.find((r) => r.branch && (r.machine ?? null) === on && same(r.work, at)), folder = from?.folder ?? at, branch = from ? "git" : branched; const old = out.find((x) => same(x.folder, folder)); if (old) { if (!old.branch || old.branch === "git") old.branch = branch ?? old.branch; } else out.push({ folder, branch, name }); };
  for (const p of panes()) if (tabs.has(p.tab) && p.cwd) add(p.cwd, p.branch, null);
  for (const s of local) add(s.folder, s.branch, s.name);
  return out.sort((a, b) => Boolean(b.branch) - Boolean(a.branch)).map((x) => ({ ...x, name: x.name ?? x.folder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() }));
}
/** Where to begin: {machine, folder}. Where the person is when that is a repository, else where the last one was. */
export function placeNow(records, last = null) {
  const at = here(), on = at.machine ?? null, from = records.find((r) => r.branch && (r.machine ?? null) === on && same(r.work, at.cwd))?.folder ?? at.cwd, all = folders(records, on);
  const now = all.find((x) => x.branch && same(x.folder, from));
  return now ? { machine: on, folder: now.folder } : last ?? { machine: on, folder: all[0]?.folder ?? "" };
}
/** What is in a folder there: {good, text}. */
export async function probe(on, folder) {
  if (whole(on, folder)) return { good: false, text: folder.trim() ? "Not the whole home folder: write the path of the code." : "Which folder? Write its path." };
  const f = folder.trim(), at = !/^~(?=$|[\\/])/.test(f) ? f : on ? f.slice(2) || "." : home() + f.slice(1);
  const r = await exec("git", ["-C", at, "status", "--porcelain", "--branch"], { on, timeout: 20_000 }), [head, ...rest] = r.stdout.split("\n").filter(Boolean);
  if (r.code === 0) return { good: true, text: `On ${/^## (?:No commits yet on )?(.+?)(?:\.\.\.|$)/.exec(head)?.[1] ?? "a commit"}, in a branch and folder of its own.${rest.length ? ` ${rest.length} uncommitted file${rest.length === 1 ? "" : "s"} won't be in it.` : ""}`, warn: rest.length > 0 };
  return /not a git repository/i.test(r.stderr) ? { good: true, warn: true, text: "No git here: the agents work in the folder itself, without an undo." } : { good: false, text: /cannot change to/i.test(r.stderr) ? "No such folder there." : r.stderr.trim().split("\n")[0] || "Git didn't answer." };
}

export const newId = () => Math.random().toString(36).slice(2, 7).padEnd(5, "0");
/** Where worktrees go: the app's own setting, as for the worktrees it makes itself. */
export async function trees() { try { return JSON.parse(await readTextFile(`${appHome()}/settings.json`)).worktrees.directory || "~/.herdr/worktrees"; } catch { return "~/.herdr/worktrees"; } }
export async function create(id, { title, card, machine = null, folder, agent }) {
  await writeTextFile(fileOf(id), JSON.stringify({ id, title, card, machine, folder, agent, worktrees: await trees(), created: Date.now(), state: "starting" }));
}
/** Starts it, or starts it again where it was: a tab of its own, whose agents get panes beside it (helpers.js). */
export function open(id, title) {
  const s = spaces().find((x) => x.active && !x.machine) ?? spaces().find((x) => !x.machine);
  run("tab.new", { name: title.slice(0, 28), folder: home(), argv: ["node", `${appHome()}/mods/tern/stack/run.mjs`, fileOf(id)], ...(s ? { space: s.id } : {}) });
}
export async function load(id) { try { return JSON.parse(await readTextFile(fileOf(id))); } catch { return null; } }

/** Whether its runner is there: it signs the record every ten seconds. */
const runs = (r) => r.state !== "paused" && Date.now() - Math.max(r.beat ?? 0, r.created ?? 0) < 30_000;
/** The pane to look at: the agent at work, else the stack's own. Null: there is none, or nobody runs it. */
export function paneOf(r) {
  if (r.state !== "done" && !runs(r)) return null;
  const at = (x) => x && panes().find((p) => p.terminal === x)?.pane;
  const s = r.stages?.findLast((x) => x.terminal);
  return at(s?.view) ?? at(s?.terminal) ?? at(r.runner) ?? null;
}

/** In a word: {text, tone: working | needs | done | paused, n, of}. */
export function told(r) {
  const n = r.stages?.findIndex((s) => s.state !== "done" && s.state !== "skipped") ?? 0, of = STAGES.length;
  if (r.state === "done") return { text: "Stack done", tone: "done", n: of, of };
  const at = Math.max(0, n);
  return { text: `${STAGES[at].name} ${at + 1}/${of}`, tone: !runs(r) ? "paused" : r.state === "needs" || r.state === "stopped" ? "needs" : "working", n: at, of };
}
export { STAGES };
