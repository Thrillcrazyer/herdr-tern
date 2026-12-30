// How much of each agent's plan is used and when that starts over, asked of the agents' own programs:
// `claude -p /usage`, `codex app-server` and `agy usage --json`. None of the three asks a model anything.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DATA, which } from "./acp.mjs";

const EVERY = 60_000;      // between two looks at one agent, while somebody asks
const FAILED = 5 * 60_000; // after one that said nothing: a program that doesn't know the question isn't asked every minute
const ACCOUNT = 10 * 60_000; // whose plan it is seldom changes
const LONG = 40_000;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** `Dec 27, 8pm`, `Dec 27 at 8:30pm` or `8pm`, in this computer's time: the first such moment that isn't long past. */
export function moment(text, now = Date.now()) {
  const m = /^(?:([a-z]{3})[a-z]* (\d{1,2})(?:,| at)? *)?(\d{1,2})(?::(\d\d))? *([ap]m)/i.exec(String(text ?? "").trim());
  if (!m) return null;
  const d = new Date(now), hour = Number(m[3]) % 12 + (/p/i.test(m[5]) ? 12 : 0);
  if (m[1]) {
    const month = MONTHS.indexOf(m[1].toLowerCase());
    if (month < 0) return null;
    d.setMonth(month, Number(m[2]));
  }
  d.setHours(hour, Number(m[4] ?? 0), 0, 0);
  if (d.getTime() < now - (m[1] ? 7 * 86_400_000 : 0)) m[1] ? d.setFullYear(d.getFullYear() + 1) : d.setDate(d.getDate() + 1);
  return d.getTime();
}

export const readClaude = (out, now) => [...String(out).matchAll(/^Current (session|week(?: \((.+?)\))?): *([\d.]+)% used(?:.*?resets (.+?))?(?: \([^()]*\))?\s*$/gim)]
  .map(([, kind, which, used, at]) => ({ label: kind === "session" ? "5 hours" : !which || /^all/i.test(which) ? "Week" : `Week, ${which}`, used: Number(used), resetsAt: moment(at, now) }));

const span = (min) => (min >= 10_000 && min <= 10_160 ? "Week" : min >= 1440 ? `${Math.round(min / 1440)} days` : `${Math.round(min / 60)} hours`);
export const readCodex = (answer) => [answer?.rateLimits?.primary, answer?.rateLimits?.secondary].filter((w) => Number.isFinite(w?.usedPercent))
  .map((w) => ({ label: span(w.windowDurationMins ?? 10_080), used: w.usedPercent, resetsAt: w.resetsAt ? w.resetsAt * 1000 : null }));

export const readAgy = (out) => (JSON.parse(out).command?.data?.groups ?? []).flatMap((g) => (g.buckets ?? []).filter((b) => Number.isFinite(b.remaining_fraction))
  .map((b) => ({ label: `${g.name}, ${b.window === "weekly" ? "week" : b.window === "5h" ? "5 hours" : b.window}`, used: 100 * (1 - b.remaining_fraction), resetsAt: Date.parse(b.reset_time) || null })));

/** Whose plan it is, from `claude auth status` and Codex's `account/read`. Antigravity has no command that says. */
export const whoClaude = (out) => { try { const v = JSON.parse(out); return v.loggedIn ? v.email ?? null : null; } catch { return null; } };
export const whoCodex = (answer) => answer?.account?.email ?? (answer?.account?.type === "apiKey" ? "API key" : null);

/** Runs a program to its end. `talk(line, say)` answers what it writes, for one that is spoken to; it ends when that returns true. */
function ask(name, args, talk = null) {
  const file = which(name);
  if (!file) return Promise.resolve(null);
  const cwd = join(DATA, "usage"), shim = /\.(cmd|bat)$/i.test(file); // an own, empty folder: no project's settings
  mkdirSync(cwd, { recursive: true });
  return new Promise((ok, no) => {
    const p = spawn(shim ? [`"${file}"`, ...args].join(" ") : file, shim ? [] : args, { cwd, shell: shim, windowsHide: true, stdio: [talk ? "pipe" : "ignore", "pipe", "ignore"] });
    let out = "", read = 0;
    const timer = setTimeout(() => { p.stdin?.end(); p.kill(); no(new Error("No answer")); }, LONG);
    const done = () => { clearTimeout(timer); ok(out); };
    const say = (o) => p.stdin.write(`${JSON.stringify(o)}\n`);
    p.on("error", (e) => { clearTimeout(timer); no(e); });
    p.stdin?.on("error", () => {});
    p.stdout.setEncoding("utf8").on("data", (d) => {
      out += d;
      for (let end; talk && (end = out.indexOf("\n", read)) >= 0; read = end + 1) {
        let line = null;
        try { line = JSON.parse(out.slice(read, end)); } catch { continue; }
        if (talk(line, say)) { p.stdin.end(); done(); } // its input at an end, it leaves; killing a shim would leave it behind
      }
    });
    p.on("close", done);
    if (talk) say({ id: 1, method: "initialize", params: { clientInfo: { name: "herdr-tern", version: "1" } } });
  });
}

const HOW = {
  claude: async (k) => {
    const old = Date.now() - k.named > ACCOUNT;
    const [out, who] = await Promise.all([ask("claude", ["-p", "/usage", "--no-session-persistence"]), old ? ask("claude", ["auth", "status"]).catch(() => null) : null]);
    if (old) { k.account = whoClaude(who); k.named = Date.now(); }
    return out && readClaude(out);
  },
  codex: async (k) => {
    let got = null, named = false;
    const there = await ask("codex", ["app-server"], (m, say) => {
      if (m.id === 1) { say({ method: "initialized" }); say({ id: 2, method: "account/rateLimits/read" }); say({ id: 3, method: "account/read", params: {} }); }
      if (m.id === 2) got = readCodex(m.result);
      if (m.id === 3) { named = true; k.account = whoCodex(m.result); }
      return got !== null && named;
    });
    return there == null ? null : got ?? [];
  },
  agy: async () => { const out = await ask("agy", ["usage", "--json"]); return out && readAgy(out); },
};

const known = Object.fromEntries(Object.keys(HOW).map((id) => [id, { id, windows: null, account: null, named: 0, at: 0, tried: 0, failed: false, missing: false, busy: false }]));

async function look(k) {
  k.busy = true;
  try {
    const windows = await HOW[k.id](k);
    k.missing = windows === null;
    k.failed = !windows?.length;
    if (windows?.length) { k.windows = windows; k.at = Date.now(); }
  } catch { k.failed = true; }
  k.busy = false;
  k.tried = Date.now();
}

/** What is known now, at once; what has grown old is asked again meanwhile. `fresh`: the person wants it now. */
export function limits({ fresh = false } = {}) {
  for (const k of Object.values(known)) if (!k.busy && Date.now() - k.tried > (fresh ? 3000 : k.failed ? FAILED : EVERY)) look(k);
  return { agents: Object.values(known).filter((k) => !k.missing && (k.tried || which(k.id))).map(({ id, windows, account, at, failed, busy }) => ({ id, windows, account, at, failed, busy })) };
}
