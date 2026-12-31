// The files of the folder in use, at the right. A folder opens in place, a file opens beside the terminals (file.js), and a
// row can be dragged onto a terminal. What git ignores is faint; what changed has its letter, and the folders around it a dot.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import * as fs from "fs/promises";
import { checking, closeOverlay, exec, home, openOverlay, props, readTextFile, run, settings, watchFolder, writeTextFile, window as win } from "herdr";
import { MOD, baseName, fileHere, here, openFile } from "./api.js";
import { fileKind } from "./filekind.js";
import { PER_FOLDER, badName, markOf, parseMarks, sorted, statusArgs } from "./filesdata.js";
import { READ } from "./gitdata.js";
import { swatch } from "./palette.js";
import { openSearch } from "./search.js";
import { onLayout } from "./shell.js";
import { glyph, icon, iconButton, sideTheme, spinner } from "./ui.js";

const NEAR = 15_000, FAR = 30_000, ROWS = 1500;
export const join = (root, path) => (path ? `${root.replace(/[\\/]+$/, "")}/${path}` : root);
const windows = () => win()?.platform === "windows" && !settings()?.wsl;
const native = (path, on) => (!on && windows() ? path.replaceAll("/", "\\") : path);
const shell = (script) => exec("powershell", ["-NoProfile", "-Command", `[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); $ErrorActionPreference = 'Stop'; ${script}`]);
const quoted = (s) => `'${s.replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`; // PowerShell takes curly ones for quotes too

async function ok(promise, what) { const r = await promise; if (r.code !== 0) throw new Error((r.stderr || r.stdout || what).trim().split("\n")[0]); return r.stdout; }
const LIST = 'cd "$1" || exit 1; for p in * .[!.]* ..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; if [ -d "$p" ]; then printf "d%s\\0" "$p"; else printf "f%s\\0" "$p"; fi; done';
const NODE_LIST = 'const f=require("fs"),p=require("path"),d=process.argv[1];for(const e of f.readdirSync(d,{withFileTypes:true})){let k=e.isDirectory();if(!k&&e.isSymbolicLink())try{k=f.statSync(p.join(d,e.name)).isDirectory()}catch{}process.stdout.write((k?"d":"f")+e.name+"\\0")}';
const parseList = (out) => out.split("\0").filter(Boolean).map((e) => ({ name: e.slice(1), dir: e[0] === "d" }));
async function list(path, on) {
  let all;
  if (!on && !settings()?.wsl) try { all = (await fs.readdir(path, { withFileTypes: true })).map((e) => ({ name: e.name, dir: e.isDirectory() })); }
  catch (e) { if (!/granted read root|capabilities\.fs/i.test(String(e?.message ?? e))) throw e; }
  if (!all) all = parseList(await ok(on || !windows() ? exec("sh", ["-c", LIST, "tern", path], { on, timeout: 15_000 }) : exec("node", ["-e", NODE_LIST, native(path)], { timeout: 15_000 }), "This folder can't be read"));
  return sorted(all.filter((e) => e.name !== ".git"));
}

export const trashable = (on) => !on && (windows() || win()?.platform === "macos");
const act = {
  async file(path, on) {
    if (on) return ok(exec("sh", ["-c", 'set -C; : > "$1"', "tern", path], { on }), "It couldn't be made");
    if ((await readTextFile(path).catch(() => "")) !== null) throw new Error("There is one with this name already");
    await writeTextFile(path, "", null);
  },
  async folder(path, on) {
    if (!on && windows()) return ok(exec("node", ["-e", 'const f=require("fs"),p=process.argv[1];if(f.lstatSync(p,{throwIfNoEntry:false})){console.error("There is one with this name already");process.exit(1)}f.mkdirSync(p)', native(path)]), "It couldn't be made");
    return ok(exec("sh", ["-c", 'if [ -e "$1" ] || [ -L "$1" ]; then echo "There is one with this name already"; exit 1; fi; mkdir -- "$1"', "tern", path], { on }), "It couldn't be made");
  },
  async rename(path, on, name) {
    const to = `${path.slice(0, path.lastIndexOf("/") + 1)}${name}`;
    if (!on && windows()) return ok(exec("node", ["-e", 'const f=require("fs"),[a,b]=process.argv.slice(1);if(a.toLowerCase()!==b.toLowerCase()&&f.lstatSync(b,{throwIfNoEntry:false})){console.error("There is one with this name already");process.exit(1)}f.renameSync(a,b)', native(path), native(to)]), "It couldn't be renamed");
    return ok(exec("sh", ["-c", 'if { [ -e "$2" ] || [ -L "$2" ]; } && ! [ "$1" -ef "$2" ]; then echo "There is one with this name already"; exit 1; fi; mv -- "$1" "$2"', "tern", path, to], { on }), "It couldn't be renamed");
  },
  async trash(path, on, dir) {
    if (!trashable(on)) return;
    if (windows()) return ok(shell(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::Delete${dir ? "Directory" : "File"}(${quoted(native(path))}, 'OnlyErrorDialogs', 'SendToRecycleBin')`), "It couldn't be put in the bin");
    return ok(exec("osascript", ["-e", "on run argv", "-e", 'tell application "Finder" to delete (POSIX file (item 1 of argv))', "-e", "end run", path]), "It couldn't be put in the bin");
  },
};

const menus = new Map(); // number -> {items, open, pick}: a popup gets plain props only
let count = 0;

export class TreeView {
  constructor(_p, cx) {
    this.known = new Map(); // "machine\0folder" -> {root, on, open, dirs: path -> entries, marks}
    this.field = InputState.new({ placeholder: "Name" });
    this.field.on("submit", (_e, cx) => this.named(cx));
    this.field.on("blur", (_e, cx) => { this.naming = null; cx.notify(); });
    if (checking()) return;
    cx.timer.every(1000, (cx) => {
      if (!win()?.visible || !onLayout("files")) return;
      const p = this.spot();
      if (p && (p.stale || Date.now() - (p.at ?? 0) > (p.on ? FAR : NEAR))) this.look(cx);
    });
  }

  spot(at = this.now ?? here()) {
    if (!at.cwd) return null;
    const key = `${at.machine ?? ""}\0${at.cwd}`;
    if (!this.known.has(key)) {
      if (this.known.size > 30) this.known.delete(this.known.keys().next().value);
      this.known.set(key, { key, root: at.cwd, on: at.machine, open: new Set(), dirs: new Map(), marks: new Map() });
    }
    return this.known.get(key);
  }
  reads() { this.now = here(); return JSON.stringify([this.now, fileHere()?.path]); }
  topic() { return JSON.stringify(this.now); }
  onScreen() { return onLayout("files"); }
  wake(cx) { if (this.onScreen()) this.look(cx); }

  look(cx) {
    const p = this.spot();
    if (!p || p.busy) { if (p) p.stale = true; return; }
    p.busy = true;
    p.stale = false;
    this.watch(p, cx);
    cx.spawn(async (cx) => {
      const was = p.told;
      try {
        // The folder first, so that it is there to be read while git still thinks.
        await Promise.all(["", ...p.open].map((d) => this.read(p, d)));
        p.error = null;
        if (!p.first) { p.first = true; cx.notify(); }
        p.marks = await this.ask(p);
      } catch (e) { p.error = String(e?.message ?? e); }
      p.busy = false;
      p.at = Date.now();
      p.told = JSON.stringify([[...p.dirs], [...p.marks], p.error]);
      if (p.told !== was) cx.notify();
    });
  }
  async read(p, dir) {
    try { p.dirs.set(dir, await list(join(p.root, dir), p.on)); }
    catch (e) { if (!dir) throw e; p.open.delete(dir); p.dirs.delete(dir); } // a folder that is gone
  }
  async ask(p) {
    const git = (args) => exec("git", [...READ, ...args], { cwd: p.root, on: p.on, timeout: 20_000 });
    try {
      const at = await git(["rev-parse", "--show-prefix"]);
      if (at.code !== 0) return new Map();
      const r = await git(statusArgs);
      return r.code === 0 ? parseMarks(r.stdout, at.stdout.replace(/\r?\n$/, "")) : p.marks;
    } catch { return p.marks; }
  }

  /** Only the folder shown is watched, on this computer, and never the whole home folder. */
  watch(p, cx) {
    if (this.watched === p) return;
    this.watched = p;
    this.watching?.cancel();
    this.watching = null;
    if (p.on || native(p.root) === native(home())) return;
    cx.spawn(async () => { try { while (this.watched === p) { const w = this.watching = watchFolder(p.root); if ((await w).length) p.stale = true; } } catch { if (this.watched === p) this.watching = null; } });
  }

  toggle(p, dir, cx) {
    if (p.open.has(dir)) { for (const d of [...p.open]) if (d === dir || d.startsWith(`${dir}/`)) p.open.delete(d); return cx.notify(); }
    p.open.add(dir);
    cx.notify();
    cx.spawn(async (cx) => { await this.read(p, dir); cx.notify(); });
  }

  // ---- making, renaming and throwing away

  name(p, how, path, cx) {
    const dir = how === "rename" ? path.slice(0, Math.max(0, path.lastIndexOf("/"))) : path;
    this.naming = { p, how, path, dir };
    this.problem = null;
    if (dir && !p.open.has(dir)) this.toggle(p, dir, cx);
    this.field.set_value(how === "rename" ? baseName(path) : "");
    cx.notify();
    cx.timer.after(90, () => { if (this.naming) this.field.focus(); });
  }
  named(cx) {
    const n = this.naming, name = this.field.value().trim();
    if (!n) return;
    const bad = badName(name);
    if (bad) { this.problem = bad; return cx.notify(); }
    this.naming = null;
    cx.notify();
    if (n.how === "rename") { if (name !== baseName(n.path)) this.run(n.p, () => act.rename(join(n.p.root, n.path), n.p.on, name), cx); return; }
    const path = n.dir ? `${n.dir}/${name}` : name;
    this.run(n.p, async () => { await act[n.how](join(n.p.root, path), n.p.on); if (n.how === "file") openFile(join(n.p.root, path), { on: n.p.on }); }, cx);
  }
  run(p, job, cx) {
    this.problem = null;
    cx.spawn(async (cx) => { try { await job(); } catch (e) { this.problem = String(e?.message ?? e); } p.stale = true; this.look(cx); cx.notify(); });
  }

  menu(p, path, dir, cx) {
    const full = join(p.root, path), into = dir ? path : path.slice(0, Math.max(0, path.lastIndexOf("/")));
    const items = [
      ...(path && !dir ? [["file", "Open", () => openFile(full, { on: p.on })]] : []),
      ["plus", "New file", (cx) => this.name(p, "file", into, cx)], ["folder", "New folder", (cx) => this.name(p, "folder", into, cx)],
      ...(dir ? [["search", "Search in this folder", () => openSearch({ root: full, on: p.on })], ["terminal", "Terminal here", () => run("terminal.open", { folder: native(full, p.on) })]] : []),
      ["copy", "Copy path", (cx) => cx.write_to_clipboard(native(full, p.on))],
      ...(path ? [["edit", "Rename", (cx) => this.name(p, "rename", path, cx)]] : []),
      ...(path && trashable(p.on) ? [["trash", windows() ? "Move to Recycle Bin" : "Move to Bin", (cx) => this.run(p, () => act.trash(full, p.on, dir), cx)]] : []),
    ];
    const n = ++count, now = { items, open: true, pick: null };
    menus.set(n, now);
    // What is picked runs in the tree's own turn: the menu's goes away with it.
    cx.spawn(async (cx) => { while (now.open) await cx.sleep(40); menus.delete(n); now.pick?.(cx); });
    openOverlay({ mod: MOD, kind: "popup", at: "pointer", width: 220, height: items.length * 30 + 12, props: { view: "file-menu", n } });
  }

  // ---- drawing

  input(t, depth) {
    return h_flex().id("tree-name").h(28).flex_none().pl(26 + depth * 14).pr(8).gap(7).items_center().child(glyph(this.naming.how === "folder" ? "files/folder" : "files/file", 14, t.muted))
      .child(div().flex_1().min_w(0).px(6).py(2).rounded(5).border_1().border_color(t.accent).child(Input.new(this.field).w_full().text_size(12.5).text_color(t.foreground)));
  }

  rows(t, p, dir, depth, shown, out) {
    const n = this.naming?.p === p ? this.naming : null;
    if (n && n.how !== "rename" && n.dir === dir) out.push(this.input(t, depth));
    const all = p.dirs.get(dir) ?? [];
    for (const e of all.slice(0, PER_FOLDER)) {
      if (out.length >= ROWS) return out;
      const path = dir ? `${dir}/${e.name}` : e.name, open = e.dir && p.open.has(path), mark = markOf(p.marks, path), full = join(p.root, path);
      if (n?.how === "rename" && n.path === path) { out.push(this.input(t, depth)); continue; }
      const faint = mark === "ignored", color = { M: swatch("sun"), A: swatch("jasmine"), U: swatch("jasmine"), D: swatch("coral"), "!": t.blocked, "•": swatch("sun") }[mark];
      out.push(h_flex().id(`file-${path}`).h(26).flex_none().pl(8 + depth * 14).pr(8).gap(6).items_center().rounded(6).cursor_pointer().when(native(full, p.on) === shown, (x) => x.bg(t.selected)).hover((s) => s.bg(t.hover)).when(faint, (x) => x.opacity(0.5))
        .drag_paths([native(full, p.on)], { on: p.on })
        .on_click((_e, cx) => (e.dir ? this.toggle(p, path, cx) : openFile(full, { on: p.on }))).on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(p, path, e.dir, cx); })
        .child(e.dir ? glyph(open ? "down" : "right", 11, t.dim) : div().w(11).flex_none())
        .child(glyph(e.dir ? `files/folder${open ? "-open" : ""}` : `files/${fileKind(path)}`, 14, t.muted))
        .child(div().flex_1().min_w(0).truncate().text_color(color && mark !== "•" ? color : t.foreground).child(e.name))
        .when(Boolean(color), (x) => x.child(div().flex_none().text_size(11).text_color(color).child(mark))));
      if (open) this.rows(t, p, path, depth + 1, shown, out);
    }
    if (all.length > PER_FOLDER) out.push(div().h(24).flex_none().pl(28 + depth * 14).text_size(11.5).text_color(t.dim).child(`… ${all.length - PER_FOLDER} more`));
    return out;
  }

  render() {
    const t = sideTheme(), p = this.spot(), file = fileHere(), shown = p && file && (file.on ?? null) === (p.on ?? null) ? native(file.path, p.on) : null, ready = p?.dirs.has("");
    const root = v_flex().id("tern-tree").size_full().min_h(0).text_size(12.8).text_color(t.foreground);
    const says = (text) => div().px(14).py(6).text_size(12).text_color(t.dim).whitespace_normal().child(text);
    if (!p) return root.child(says("No folder"));
    return root
      .child(h_flex().id("tree-head").h(34).flex_none().pl(14).pr(6).gap(4).items_center().on_mouse_down("right", (_e, cx) => this.menu(p, "", true, cx))
        .child(div().id("tree-root").flex_1().min_w(0).truncate().font_medium().tooltip(native(p.root, p.on)).child(baseName(p.root)))
        .child(iconButton(t, "tree-file", "plus", "New file", (cx) => this.name(p, "file", "", cx))))
      .when(Boolean(this.problem ?? p.error), (e) => e.child(div().px(14).py(4).text_size(12).text_color(t.blocked).whitespace_normal().child(this.problem ?? p.error)))
      .child(v_flex().id("tree-list").flex_1().min_h(0).px(6).pb(6).overflow_y_scrollbar().on_mouse_down("right", (_e, cx) => this.menu(p, "", true, cx))
        .children(ready ? this.rows(t, p, "", 0, shown, []) : p.error ? [] : [h_flex().p(8).child(spinner(t.dim))]).when(Boolean(ready && !p.dirs.get("").length && !this.naming), (e) => e.child(says("This folder is empty"))));
  }
}

export class FileMenu {
  constructor(p, cx) { this.from = menus.get(p.n); this.at = 0; this.handle = cx.focus_handle(); this.handle.focus(); }
  close() { if (this.from) this.from.open = false; }
  choose(pick) { this.from.pick = pick; this.from.open = false; closeOverlay(props()?.overlay); }
  render() {
    const t = sideTheme(), all = this.from?.items ?? [];
    return v_flex().id("file-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape" || !all.length) return closeOverlay(props()?.overlay);
        if (e.key === "enter") return this.choose(all[this.at][2]);
        if (e.key !== "down" && e.key !== "up") return;
        this.at = (this.at + (e.key === "down" ? 1 : all.length - 1)) % all.length;
        cx.notify();
      })
      .children(all.map(([sign, label, pick], i) => h_flex().id(`fm-${i}`).h(30).px(8).gap(9).rounded(7).items_center().cursor_pointer().text_color(t.foreground).when(i === this.at, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).on_click(() => this.choose(pick))
        .child(svg(icon(sign === "file" ? "files/file" : sign)).size(13).flex_none().text_color(t.muted)).child(label)));
  }
}
