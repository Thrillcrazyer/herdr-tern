#!/usr/bin/env node
// Copies the layout and its mod into the Herdr home. Run it again after a `git pull`.
//   node install.mjs            install or update
//   node install.mjs --switch   and show the layout
//   node install.mjs --check    only say what differs
// HERDR_APP_HOME picks another home. What it replaces is kept in ~/.local/share/herdr-tern/backup.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const home = process.env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
const data = process.env.HERDR_TERN_HOME || join(homedir(), ".local", "share", "herdr-tern");
const fail = (text) => { console.error(text); process.exit(1); };
const OWN = new Set(["gpui-kit.d.ts", "jsconfig.json"]); // Herdr writes these into every mod
const files = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !OWN.has(f.name)).map((f) => relative(dir, join(f.parentPath ?? f.path, f.name))) : []);
const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
const title = (path) => { try { return JSON.parse(readFileSync(path, "utf8")).title; } catch { return null; } };

if (Number(process.versions.node.split(".")[0]) < 20) fail("Tern needs Node.js 20 or later.");
if (!existsSync(join(home, "mods"))) fail(`No Herdr home at ${home}. Start Herdr once, or set HERDR_APP_HOME.`);

const parts = [
  ...readdirSync(join(here, "mods")).map((n) => ({ from: join(here, "mods", n), to: join(home, "mods", n), mark: "mod.json" })),
  ...readdirSync(join(here, "layouts")).filter((n) => n.endsWith(".json")).map((n) => ({ from: join(here, "layouts", n), to: join(home, "layouts", n), mark: "" })),
  ...readdirSync(join(here, "themes")).map((n) => ({ from: join(here, "themes", n), to: join(home, "themes", n), mark: "" })),
];
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
let changed = 0;
for (const { from, to, mark } of parts) {
  const name = relative(home, to), folder = mark !== "";
  const differs = folder ? [...new Set([...files(from), ...files(to)])].some((f) => !same(join(from, f), join(to, f))) : !same(from, to);
  if (!differs) { console.log(`= ${name}`); continue; }
  const taken = existsSync(to);
  // A mod or layout of the same name that isn't Tern's is somebody's own.
  if (taken && title(join(to, mark)) !== title(join(from, mark))) fail(`${name} already exists and isn't Tern's. Nothing more was changed; rename yours first.`);
  changed++;
  console.log(`${taken ? "~" : "+"} ${name}`);
  if (args.includes("--check")) continue;
  if (taken) { const kept = join(data, "backup", stamp, name); mkdirSync(dirname(kept), { recursive: true }); cpSync(to, kept, { recursive: true }); }
  if (!folder) { cpSync(from, to); continue; }
  cpSync(from, to, { recursive: true });
  for (const f of files(to)) if (!existsSync(join(from, f))) rmSync(join(to, f)); // gone from this version, kept in the backup
}
if (args.includes("--check")) process.exit(changed ? 1 : 0);

const herdr = (...a) => spawnSync("herdr-app", a, { encoding: "utf8", windowsHide: true });
for (const { to, mark } of parts) if (mark) {
  const r = herdr("check", to);
  if (r.error) { console.log("herdr-app isn't on the PATH: the mod wasn't checked."); break; }
  if (r.status !== 0) fail(`${r.stdout}${r.stderr}`.trim());
}
if (args.includes("--switch")) { const r = herdr("do", "layout.switch", '{"name":"tern"}'); if (r.status !== 0) fail(`The layout wasn't switched: ${(r.stderr || r.stdout || r.error?.message || "").trim()}`); }
console.log(args.includes("--switch") ? "Tern is on. Ctrl+Shift+L goes back to your layout." : `Done. Show it: herdr-app do layout.switch '{"name":"tern"}' (or Ctrl+Shift+L)`);
