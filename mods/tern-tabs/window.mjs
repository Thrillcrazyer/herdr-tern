// A tab in a window of its own. Herdr has one window for each home folder, and every one of them shows the same Spaces,
// tabs and terminals, which herdr-core keeps. So such a window is Herdr once more, with a small home of its own whose
// layout has nothing but the tab.
//   node window.mjs open '{"home", "tab", "space", "drop"?: {"x", "y"}}'   opens it, prints {"slot"}
//   node window.mjs list <home>    prints {"dir", "open": [{"tab", "slot"}]}
//   node window.mjs raise <home> <tab>
// (keep: what stands behind a window until it closes, and then takes its note away.)
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const START = 15_000; // ms a window may take until it answers
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const read = (path, or = null) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return or; } };
const write = (path, value) => { writeFileSync(`${path}.new`, JSON.stringify(value, null, 2)); renameSync(`${path}.new`, path); };

const all = (node) => (!node || typeof node !== "object" ? [] : [node, ...(node.children ?? []).flatMap(all)]);

/** The layout with only the tab: its row at the top, its panes below. */
export function ownLayout(layout, own) {
  const nodes = all(layout), tabs = nodes.find((n) => n.content?.mod === "tern-tabs"), main = nodes.find((n) => n.content?.tab === "active");
  if (!tabs || !main) throw new Error("This layout has no Tern tabs");
  const { children, options, preview, ...root } = layout, { size, ...panes } = main;
  const edge = (id) => ({ id, type: "row", size: { px: 8 }, children: [] });
  const made = {
    ...root, type: "column", resizable: false,
    children: [
      { ...tabs, hidden: false, content: { mod: "tern-tabs", props: { own } } },
      { id: "own-body", type: "row", resizable: false, children: [edge("own-left"), { ...panes, hidden: false }, edge("own-right")] },
      edge("own-foot"),
    ],
  };
  // The gaps between panes are chosen in Settings; what else the choice sets isn't in this window.
  const gaps = options?.pane_gaps, here = new Set(all(made).map((n) => n.id));
  if (gaps) made.options = { pane_gaps: { ...gaps, set: Object.fromEntries(Object.entries(gaps.set ?? {}).map(([k, set]) => [k, Object.fromEntries(Object.entries(set).filter(([id]) => here.has(id)))])) } };
  return made;
}

/** The keys without those that go somewhere else: this window stays with its tab. */
export function ownKeys(keys) {
  const away = /^(space|agent|layout|tern|tern-tabs)\.|^tab\.(new|next|prev|select|move|settle)|^mod\.open/;
  return Object.fromEntries(Object.entries(keys ?? {}).map(([section, map]) => [section,
    map && typeof map === "object" ? Object.fromEntries(Object.entries(map).filter(([, a]) => !away.test(typeof a === "string" ? a : a?.command ?? ""))) : map]));
}

/** What the window shows when it opens. */
export function ownView(view, { tab, space }) {
  const v = view ?? {}, mine = v.tabs?.[tab];
  return { ...v, active: space, spaces: { ...v.spaces, [space]: tab }, tabs: { ...v.tabs, ...(mine ? { [tab]: { ...mine, settled: null } } : {}) } };
}

/** The id Herdr gives a display on Windows: a UUID (version 5) of the 32 letters of its name. */
export function displayId(name) {
  const b = Buffer.alloc(64);
  for (let i = 0; i < Math.min(name.length, 32); i++) b.writeUInt16BE(name.charCodeAt(i), i * 2);
  const h = createHash("sha1").update(Buffer.from("6ba7b8109dad11d180b400c04fd430c8", "hex")).update(b).digest().subarray(0, 16);
  h[6] = (h[6] & 15) | 0x50;
  h[8] = (h[8] & 63) | 128;
  return h.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** A window whose tab is under the pointer, all of it on the pointer's screen. `at`: "x y left top right bottom dpi name", in pixels. */
export function placed(at, size = [900, 640]) {
  const m = /^(-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (-?\d+) (\d+) (\S+)$/.exec(at.trim());
  if (!m) return null;
  const k = Number(m[7]) / 96, [x, y, l, t, r, b] = m.slice(1, 7).map((n) => Number(n) / k);
  const w = Math.min(size[0], r - l), h = Math.min(size[1], b - t), within = (v, a, z) => Math.round(Math.max(a, Math.min(v, z)));
  return { state: "windowed", bounds: [within(x - 80, l, r - w), within(y - 20, t, b - h), w, h], display: displayId(m[8]) };
}

const POINTER = `
Add-Type -Namespace W -Name U -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
[StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct MI { public int size, l, t, r, b, wl, wt, wr, wb; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string name; }
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
[DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(P p, uint f);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool GetMonitorInfoW(IntPtr m, ref MI i);
[DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
'@
[void][W.U]::SetThreadDpiAwarenessContext([IntPtr]-4)
$p = New-Object W.U+P; [void][W.U]::GetCursorPos([ref]$p)
$m = [W.U]::MonitorFromPoint($p, 2); $i = New-Object W.U+MI; $i.size = 104; [void][W.U]::GetMonitorInfoW($m, [ref]$i)
$x = 0; $y = 0; [void][W.U]::GetDpiForMonitor($m, 0, [ref]$x, [ref]$y)
"$($p.X) $($p.Y) $($i.wl) $($i.wt) $($i.wr) $($i.wb) $x $($i.name)"
`;

/** Where it was dropped, as window.json has it; null: where this window was last. */
function spot(drop, home, was) {
  if (!drop) return null;
  const size = was?.state === "windowed" && was.bounds ? was.bounds.slice(2) : undefined;
  if (process.platform === "win32") {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(POINTER, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    return placed(r.stdout ?? "", size);
  }
  const [w, h] = size ?? [900, 640], display = read(join(home, "window.json"))?.display;
  return { state: "windowed", bounds: [Math.round(drop.x - 80), Math.round(drop.y - 20), w, h], ...(display ? { display } : {}) };
}

const rootOf = (home) => join(process.env.HERDR_TERN_HOME || join(homedir(), ".local", "share", "herdr-tern"), "windows", createHash("sha1").update(resolve(home)).digest("hex").slice(0, 10));
const env = (own) => ({ ...process.env, HERDR_APP_HOME: own, HERDR_APP_NO_UPDATE: "1", HERDR_TELEMETRY: "0" });
const answers = (own) => spawnSync("herdr-app", ["status"], { env: env(own), windowsHide: true, timeout: 5000 }).status === 0;

/** The windows that are open. A note whose window is gone (the computer went off) goes too. */
function notes(home) {
  const dir = join(rootOf(home), "open");
  mkdirSync(dir, { recursive: true });
  return readdirSync(dir).filter((f) => f.endsWith(".json")).flatMap((f) => {
    const n = read(join(dir, f));
    if (n && (Date.now() - n.at < START || answers(join(rootOf(home), n.slot)))) return [n];
    rmSync(join(dir, f), { force: true });
    return [];
  });
}

/** Makes the window's home as the main one is now. Tern's mods and themes are links: an update is one for all, and the chats' bridge stays the same. */
function furnish(home, own, what) {
  for (const d of ["mods", "layouts", "data/tern"]) mkdirSync(join(own, d), { recursive: true });
  for (const name of ["mods/tern", "mods/tern-tabs", "mods/tern-pane", "themes"]) {
    const to = join(own, name);
    if (!existsSync(join(home, name)) || lstatSync(to, { throwIfNoEntry: false })) continue;
    symlinkSync(join(home, name), to, "junction");
  }
  for (const f of ["programs.json", "installed.json", "seen.json", "shared.json", "update-notes.json"]) if (existsSync(join(home, f))) copyFileSync(join(home, f), join(own, f));
  // Which pane each chat and page is, and what a file had open.
  const kept = join(home, "data", "tern");
  if (existsSync(kept)) for (const f of readdirSync(kept)) if (/^store-.*\.json$/.test(f)) copyFileSync(join(kept, f), join(own, "data", "tern", f));
  const settings = read(join(home, "settings.json"), {}), name = read(join(home, "shared.json"), {}).layout ?? "tern";
  write(join(own, "settings.json"), { ...settings, sounds: { ...settings.sounds, enabled: false } }); // the main window plays them
  write(join(own, "keys.json"), ownKeys(read(join(home, "keys.json"), {})));
  write(join(own, "view.json"), ownView(read(join(home, "view.json")), what));
  write(join(own, "layouts", `${name}.json`), ownLayout(read(join(home, "layouts", `${name}.json`)), { tab: what.tab, space: what.space }));
}

async function open({ home, tab, space, drop = null }) {
  const now = notes(home), there = now.find((n) => n.tab === tab);
  if (there) { raise(home, there); return { slot: there.slot }; }
  const slot = String([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((n) => !now.some((x) => x.slot === String(n))) ?? "");
  if (!slot) throw new Error("Too many windows are open");
  const own = join(rootOf(home), slot), note = join(rootOf(home), "open", `${slot}.json`);
  const at = spot(drop, home, read(join(own, "window.json"))); // first of all: the pointer goes on
  write(note, { tab, slot, at: Date.now() });
  try {
    furnish(home, own, { tab, space });
    if (at) write(join(own, "window.json"), at);
    spawn(process.execPath, [fileURLToPath(import.meta.url), "keep", own, note], { detached: true, stdio: "ignore", windowsHide: true, cwd: homedir() }).unref();
    for (const end = Date.now() + START; Date.now() < end; await sleep(150)) {
      if (!existsSync(note)) throw new Error("The window closed at once");
      if (answers(own)) return { slot };
    }
    throw new Error("The window didn't open");
  } catch (e) {
    // Never a window that nobody knows of: its tab would show in both.
    const { pid } = read(note) ?? {};
    if (pid) try { process.kill(pid); } catch {}
    rmSync(note, { force: true });
    throw e;
  }
}

/** Herdr brings the window of a home to the front when it is started again. */
function raise(home, n) { spawn("herdr-app", [], { env: env(join(rootOf(home), n.slot)), detached: true, stdio: "ignore" }).unref(); }

function keep(own, note) {
  const app = spawn("herdr-app", [], { env: env(own), stdio: "ignore", cwd: homedir() }), gone = () => { rmSync(note, { force: true }); process.exit(0); };
  app.on("error", gone);
  if (app.pid) write(note, { ...read(note), pid: app.pid });
  app.on("exit", gone);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [what, a, b] = process.argv.slice(2);
  try {
    if (what === "open") console.log(JSON.stringify(await open(JSON.parse(a))));
    else if (what === "list") console.log(JSON.stringify({ dir: join(rootOf(a), "open"), open: notes(a).map(({ tab, slot }) => ({ tab, slot })) }));
    else if (what === "raise") { const n = notes(a).find((x) => x.tab === b); if (n) raise(a, n); }
    else if (what === "keep") keep(a, b);
    else throw new Error("usage: window.mjs open | list | raise");
  } catch (e) { console.error(e.message); process.exit(1); }
}
