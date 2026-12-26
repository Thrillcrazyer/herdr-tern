#!/usr/bin/env node
// Takes one card through the stack: node run.mjs <record.json>. It stands in a herdr-core terminal and
// starts each stage's agent as its child (`hc run`), so the agents can be watched and talked to, end with
// it, and are found again by their labels. The record is what the to-do board reads.
// The work can be on another machine: this runs here, and reaches its files, git and agents through `hc`.
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DIR, STAGES, resultOf, task, taskOf, verdict } from "./stages.mjs";

const words = (text) => { try { const e = JSON.parse(text).error; return `${e.message} (${e.kind})`; } catch { return text.split("\n").slice(-3).join("\n"); } };
const exec = (command, args, input = null) => new Promise((ok, no) => {
  const p = execFile(command, args, { windowsHide: true, timeout: 310_000, maxBuffer: 16 << 20, env: { ...process.env, LC_ALL: "C" } }, (e, out, err) => (e ? no(new Error(words(String(err).trim() || String(out).trim() || e.message))) : ok(String(out))));
  p.stdin.on("error", () => {});
  p.stdin.end(input ?? "");
});
export const realHc = async (...args) => JSON.parse((await exec("hc", args)).trim() || "null");
const GONE = /not[ _]found|no such|no terminal|unknown terminal/i;

/** Files and programs of the machine the work is on; `on` null: this one. */
export class Place {
  constructor(on = null) { this.on = on; }
  run(...argv) { return this.on ? exec("hc", ["exec", "--on", this.on, "--timeout", "300", "--env", "LC_ALL=C", "--", ...argv]) : exec(argv[0], argv.slice(1)); }
  async git(at, ...args) { return (await this.run("git", "-C", at, ...args)).trim(); }
  /** The text, or null when there is no such file. */
  async read(path) {
    if (this.on) return exec("hc", ["file", "read", "--on", this.on, path]).catch((e) => { if (GONE.test(e.message)) return null; throw e; });
    try { return readFileSync(path, "utf8"); } catch (e) { if (e.code === "ENOENT" || e.code === "ENOTDIR") return null; throw e; }
  }
  async write(path, text) { if (this.on) await exec("hc", ["file", "write", "--on", this.on, path], text); else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); } }
  /** {home, windows}, asked once. */
  who() {
    return (this.known ??= (async () => {
      if (!this.on) return { home: posix(homedir()), windows: process.platform === "win32" };
      const home = await this.run("sh", "-c", 'printf %s "$HOME"').catch((e) => { if (/cannot start|spawn_failed/.test(e.message)) return null; throw e; });
      // A Windows with a `sh` of its own answers in that one's way.
      if (home && !/^\/[a-z]\//i.test(home) && !/^[a-z]:/i.test(home)) return { home, windows: false };
      return { home: posix((await this.run("cmd", "/c", "echo %USERPROFILE%")).trim()), windows: true };
    })().catch((e) => { this.known = null; throw e; }));
  }
  /** An absolute path: `~` and names without a start are in the home folder. */
  async path(p) { const { home, windows } = await this.who(), s = windows ? posix(p.trim()) : p.trim(); return s === "~" || !s ? home : s.startsWith("~/") ? `${home}${s.slice(1)}` : /^(\/|[a-z]:)/i.test(s) ? s : `${home}/${s}`; }
}
// Over there programs start without the person's shell, which is what knows where the agents are.
const SHELL = 'case "$SHELL" in *bash|*zsh) exec "$SHELL" -lic \'exec "$@"\' sh "$@";; *) PATH="$HOME/.local/bin:$PATH" exec "$@";; esac';
const posix = (p) => p.replaceAll("\\", "/"), up = (p) => p.replace(/\/[^/]*\/*$/, "") || "/";

/** How each agent is started with a first message and goes on as usual. `grill`: the person has that skill there. */
export function command(agent, n, text, grill = false) {
  if (agent === "codex") return ["codex", text];
  if (agent === "agy") return ["agy", "--prompt-interactive", text];
  // The person's own /grill-me leads the interview when they have it.
  return ["claude", n === 0 && grill ? `/grill-me ${text}` : text];
}

export class Stack {
  constructor(file, { hc = realHc, draw = () => {}, now = Date.now, place = null } = {}) {
    Object.assign(this, { file, hc, draw, now });
    this.r = JSON.parse(readFileSync(file, "utf8"));
    this.r.stages ??= STAGES.map(({ key }) => ({ key, state: "waiting" }));
    this.place = place ?? new Place(this.r.machine ?? null);
    this.quiet = null; // since when the agent has been idle without a result
  }

  save() {
    this.r.beat = this.now();
    const next = `${this.file}.${process.pid}.tmp`;
    writeFileSync(next, JSON.stringify(this.r, null, 1));
    for (let i = 0; ; i++) try { renameSync(next, this.file); break; } catch (e) { if (i > 20) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } // the board is reading it
    this.draw(this.r);
  }

  /** A branch and a worktree of its own, so the person's folder stays as it is. A folder without git is worked in directly. */
  async prepare() {
    const r = this.r, at = this.place, git = (...a) => at.git(...a), mark = (work) => at.read(`${work}/${DIR}/stack`).then((x) => x?.trim() === r.id);
    if (r.work && await mark(r.work)) return;
    const folder = await at.path(r.folder);
    // Only git itself may say that there is none: a machine out of reach must not count as "no git".
    let top = await git(folder, "rev-parse", "--show-toplevel").catch((e) => { if (/not a git repository/i.test(e.message)) return null; throw e; });
    // Begun from another stack's worktree: this card isn't built on that one's unfinished work.
    if (top && !r.branch && (await git(top, "branch", "--show-current")).startsWith("stack/")) top = await git(up(await git(top, "rev-parse", "--path-format=absolute", "--git-common-dir")), "rev-parse", "--show-toplevel").catch(() => top);
    if (!top) { r.work = folder.replace(/(.)\/+$/, "$1"); r.branch = null; }
    else {
      const slug = r.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "");
      const branch = r.branch ?? `stack/${slug ? `${slug}-` : ""}${r.id}`;
      const main = up(await git(top, "rev-parse", "--path-format=absolute", "--git-common-dir"));
      const { windows } = await at.who(), trees = /^[a-z]:/i.test(r.worktrees) && !windows ? "~/.herdr/worktrees" : r.worktrees; // a folder of this computer says nothing about that one
      const work = `${(await at.path(trees)).replace(/\/+$/, "")}/${main.split("/").pop()}/${branch.replaceAll("/", "-")}`;
      const base = r.base ?? await git(top, "rev-parse", "HEAD");
      r.dirty = (await git(top, "status", "--porcelain")).split("\n").filter(Boolean).length;
      await git(top, "worktree", "prune");
      if (r.branch) await git(top, "worktree", "add", work, branch); // its folder was removed
      else await git(top, "worktree", "add", "-b", branch, work, base);
      Object.assign(r, { folder: top, branch, base, work });
    }
    // The folder keeps itself out of git. One without git may hold another stack's results: they aren't this one's.
    await at.write(`${r.work}/${DIR}/.gitignore`, "*\n");
    for (let n = 0; n < STAGES.length; n++) if (await at.read(`${r.work}/${resultOf(n)}`)) await at.write(`${r.work}/${resultOf(n)}`, "");
    await at.write(`${r.work}/${DIR}/stack`, r.id);
  }

  get at() { return this.r.stages.findIndex((s) => s.state !== "done" && s.state !== "skipped"); }
  result(n) { return this.place.read(`${this.r.work}/${resultOf(n)}`).catch(() => null); }
  async verdict(n) { return verdict(await this.result(n)); }

  async launch(n) {
    const r = this.r, s = r.stages[n], text = `Read ${taskOf(n)} and do what it says.`;
    const at = this.place, grill = n === 0 && r.agent === "claude" && Boolean(await at.read(`${(await at.who()).home}/.claude/skills/grill-me/SKILL.md`));
    if (await at.read(`${r.work}/${resultOf(n)}`)) await at.write(`${r.work}/${resultOf(n)}`, "");
    await at.write(`${r.work}/${taskOf(n)}`, task(r, n) + (s.from ? "\nAn agent before you began this stage and was stopped: look at what is there before you go on.\n" : ""));
    const t = await this.hc("run", "--json", "--bg", ...(at.on ? ["--on", at.on] : []), "--cwd", r.work, "--label", `tern.stack=${r.id}`, "--label", `tern.stage=${s.key}`, "--", ...(at.on && !(await at.who()).windows ? ["sh", "-c", SHELL, "sh"] : []), ...command(r.agent, n, text, grill));
    // A tab holds terminals of its own machine only: one here, attached to that one, is what the person sees and types in.
    const view = at.on ? await this.hc("run", "--json", "--bg", "--no-notify", "--rm", "--label", `tern.stack=${r.id}`, "--label", `tern.stage=${s.key}`, "--", "hc", "attach", t.address).catch(() => null) : null;
    Object.assign(s, { state: "working", terminal: t.address, view: view?.address ?? null, from: s.from ?? this.now(), error: null });
    this.quiet = null;
    r.state = "running";
    this.save();
  }

  /** Ends a stage's agent; its conversation stays in the agent's own history. */
  async end(s) {
    const all = [s.terminal, s.view].filter(Boolean);
    s.terminal = s.view = null;
    for (const t of all) {
      // After a restart of herdr-core the address may be someone else's.
      if ((await this.hc("get", "--json", t).catch(() => null))?.labels?.["tern.stack"] !== this.r.id) continue;
      await this.hc("kill", t).catch(() => {});
      await this.hc("rm", t).catch(() => {});
    }
  }

  async finish(n, state) {
    const r = this.r, s = r.stages[n];
    Object.assign(s, { state, to: this.now() });
    r.state = "running";
    const text = await this.result(n);
    if (text) try { const kept = join(dirname(this.file), r.id); mkdirSync(kept, { recursive: true }); writeFileSync(join(kept, basename(resultOf(n))), text); } catch {}
  }

  /** One look: starts what is to start, and goes on when a stage has its result. */
  async step() {
    const r = this.r, n = this.at;
    if (n < 0) { if (r.state !== "done") { r.state = "done"; this.save(); } return; }
    const s = r.stages[n];
    if (s.state === "stopped") return;
    if (!s.terminal) {
      const says = await this.verdict(n);
      if (["done", "skipped"].includes(says)) { await this.finish(n, says); return this.save(); } // from before a restart
      return this.launch(n);
    }
    const t = await this.hc("get", "--json", s.terminal).catch((e) => (GONE.test(e.message) ? { state: "finished" } : null));
    if (!t) return; // herdr-core didn't answer: look again
    // Codex can go on working while a question of its is open: only its title says so.
    const asks = /^\[ . \] Action Required\b/.test(t.title ?? ""), word = typeof t.status === "string" ? t.status : t.status?.state ?? null, says = await this.verdict(n), live = t.state === "live";
    if (says === "done" && (!live || (word !== "working" && !asks))) {
      await this.finish(n, "done");
      // The last one stays, for questions about the work.
      if (n < STAGES.length - 1) await this.end(s);
      return this.save();
    }
    if (!live) { Object.assign(s, { state: "stopped", terminal: null, error: "The agent ended without a result" }); r.state = "stopped"; return this.save(); }
    this.quiet = word === "working" ? null : this.quiet ?? this.now();
    const needs = asks || word === "blocked" || says === "blocked" || (this.quiet != null && this.now() - this.quiet > 8000), state = needs ? "needs" : "working";
    if (s.state !== state || r.state !== (needs ? "needs" : "running") || this.now() - r.beat > 10_000) { s.state = state; r.state = needs ? "needs" : "running"; this.save(); }
  }

  async again() { const n = this.at, s = r0(this, n); if (!s) return; await this.end(s); s.state = "waiting"; await this.launch(n); }
  async skip() {
    const n = this.at, s = r0(this, n);
    if (!s) return;
    await this.end(s);
    await this.place.write(`${this.r.work}/${resultOf(n)}`, "Status: skipped\n\nThe person skipped this stage.\n");
    await this.finish(n, "skipped");
    this.save();
  }
}
const r0 = (x, n) => (n < 0 || !x.r.work ? null : x.r.stages[n]);

// ---- on screen

const paint = (n, s) => `\x1b[${n}m${s}\x1b[0m`, dim = (s) => paint(2, s);
const long = (ms) => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m < 1 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`; };
export function screen(r, now, sure = null) {
  const mark = { waiting: dim("○"), working: paint(33, "●"), needs: paint(31, "●"), stopped: paint(31, "×"), done: paint(32, "✓"), skipped: dim("–") };
  const says = { working: "working", needs: paint(31, "needs you"), stopped: paint(31, "stopped"), done: "done", skipped: "skipped" };
  const lines = ["", `  ${paint(1, r.title)}`, `  ${dim(r.branch ? `${r.branch}` : r.work ? "no git here: works in the folder itself" : "preparing…")}`, ...(r.work ? [`  ${dim(r.work)}`] : []), "",
    `  ${paint(32, "✓")} 0 ${paint(1, "Setup  ")} ${r.machine ? `on ${r.machine}` : "on this computer"}${dim(`  ${r.agent}`)}`];
  (r.stages ?? []).forEach((s, i) => lines.push(`  ${mark[s.state]} ${i + 1} ${paint(s.state === "waiting" || s.state === "skipped" ? 2 : 1, STAGES[i].name.padEnd(7))} ${says[s.state] ?? dim(STAGES[i].doing)}${s.from ? dim(`  ${long((s.to ?? now) - s.from)}`) : ""}${s.terminal ? dim(`  ${s.terminal}`) : ""}`, ...(s.error ? [`      ${paint(31, s.error)}`] : [])));
  lines.push("");
  if (r.dirty) lines.push(`  ${paint(33, `${r.dirty} uncommitted files in ${r.folder} are not in this branch`)}`, "");
  if (r.error) lines.push(...r.error.split("\n").map((l) => `  ${paint(31, l)}`), "");
  if (r.state === "done") lines.push(`  ${paint(32, "Finished.")} Read ${resultOf(STAGES.length - 1)}${r.branch ? `, then merge ${r.branch} yourself.` : "."}`, "");
  lines.push(`  ${sure ? paint(33, sure) : dim(r.state === "done" ? "Ctrl+C twice closes this" : "Ctrl+R stage again · Ctrl+N skip stage · Ctrl+C pause · each twice")}`);
  return lines.join("\r\n");
}

async function main(file) {
  let sure = null, busy = Promise.resolve();
  const show = (r) => process.stdout.write(`\x1b[?25l\x1b[H\x1b[2J${screen(r, Date.now(), sure?.text)}`);
  const stack = new Stack(resolve(file), { draw: show }), r = stack.r, me = process.env.HC_TERMINAL_ID;
  if (me) await stack.hc("label", me, `tern.stack=${r.id}`, "tern.stage=run").catch(() => {});
  Object.assign(r, { runner: me ?? null, error: null, state: "running" });
  // The one that ran before may have left its agent behind.
  for (const s of r.stages) { if (s.state !== "done") await stack.end(s); if (["working", "needs", "stopped"].includes(s.state)) s.state = "waiting"; s.error = null; }
  stack.save();
  const turn = (f) => (busy = busy.then(f).then(() => { r.error = null; }, (e) => { r.error = e.message; r.state = "stopped"; stack.save(); }));
  let ready = false;
  const work = async () => { if (!ready) { await stack.prepare(); ready = true; stack.save(); } await stack.step(); };
  const quit = async () => { if (r.state !== "done") { const s = r.stages[stack.at]; r.state = "paused"; if (s) { await stack.end(s); s.state = "waiting"; } r.runner = null; } stack.save(); process.stdout.write("\x1b[?25h\r\n"); process.exit(0); };
  process.on("SIGTERM", quit);
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.on("data", (d) => {
      const key = String(d), ask = { "\x12": "Ctrl+R again: end this agent and start the stage anew", "\x0e": "Ctrl+N again: skip this stage", "\x03": "Ctrl+C again: end this agent and pause (the card begins this stage anew)" }[key];
      if (!ask) return;
      if (sure?.key !== key) { const mine = sure = { key, text: ask }; show(r); setTimeout(() => { if (sure === mine) { sure = null; show(r); } }, 3000); return; }
      sure = null;
      if (key === "\x03") return quit();
      turn(() => (!ready ? work() : key === "\x12" ? stack.again() : stack.skip()));
    });
  }
  for (;;) { if (!r.error) await turn(work); else await busy; if (r.state !== "done" && Date.now() - r.beat > 10_000) stack.save(); else show(r); await new Promise((ok) => setTimeout(ok, r.state === "done" ? 10_000 : r.machine ? 3000 : 2000)); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv[2]).catch((e) => { console.error(e.message); process.exitCode = 1; });
