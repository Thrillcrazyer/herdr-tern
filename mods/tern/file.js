// A file in a pane: its text to read and change, or a picture. Ctrl+S saves, and never over what somebody else wrote since.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState, ScrollHandle } from "gpui-base";
import * as fs from "fs/promises";
import { appHome, checking, exec, focused, panes, readTextFile, run, settings, shared, theme, writeTextFile, window as win } from "herdr";
import { MOD, announce, api, arrived, baseName, openFile, ownPane, rooms } from "./api.js";
import { fileKind } from "./filekind.js";
import { lineStart } from "./filesdata.js";
import { begin, prepare } from "./math.js";
import { flat, lead, split } from "./mdown.js";
import { formulasOf, page } from "./mdview.js";
import { inTab } from "./shell.js";
import { button, glyph, iconButton, mono, needs, spinner } from "./ui.js";

const MARKDOWN = /\.(md|markdown|mdown|mkd|mdx)$/i, READ = 300_000; // a longer one shows as text only
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i, LONG = 1_500_000, SENT = 90_000; // what a remote command line still takes
const LANG = { js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "tsx", py: "python", pyi: "python", rs: "rust", md: "markdown", sh: "bash", zsh: "bash", yml: "yaml", h: "c", hpp: "cpp", cc: "cpp", rb: "ruby", cs: "csharp", htm: "html" };
/** What a pane shows and what isn't saved in it, by the pane's key: a pane's own `localStorage` can be another one after a restart. */
const home = () => `${appHome()}/data/tern/files`;
const left = new Map(); // path -> the changes of a pane that was closed with them, for the next one with that file
const KEPT = 200;
const unix = (s) => s.replaceAll("\r\n", "\n");

export class FileView {
  constructor(p, cx) {
    this.key = p.key ?? "file";
    this.seen = shared("tern.show")?.n ?? 0;
    this.path = p.path ?? null;
    this.on = p.on ?? null;
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    if (checking()) return;
    localStorage.setItem("key", this.key);
    let tries = 0;
    const settle = (cx) => {
      if (this.gone) return;
      if (!this.pane) this.claim();
      if (!this.pane) { if (++tries < 40) cx.timer.after(tries < 10 ? 60 : 400, settle); return; }
      if (this.told) this.keep(cx);
      arrived(this.key);
    };
    cx.timer.after(60, settle);
    // After a restart it is the file shown last, with what wasn't saved.
    cx.spawn(async (cx) => {
      let last = null;
      try { last = JSON.parse(await fs.readFile(`${home()}/${this.key}.json`, "utf8")); } catch {}
      // The pane it had is still its own, whatever `localStorage` says.
      if (!this.pane && last?.pane && !this.gone && panes().some((x) => x.pane === last.pane && x.mod === MOD)) { localStorage.setItem("pane", last.pane); this.claim(); }
      if (this.gone || this.turn) return; // another file was asked for meanwhile
      if (last?.path) this.open(last.path, last.on ?? null, null, cx, last.draft ?? null);
      else if (this.path) this.open(this.path, this.on, p.line, cx, left.get(this.path) ?? null);
    });
    cx.timer.every(200, (cx) => {
      const ask = shared("tern.show");
      if (ask?.key !== this.key || ask.n <= this.seen) return;
      this.seen = ask.n;
      if (ask.path !== this.path || (ask.on ?? null) !== this.on) this.open(ask.path, ask.on ?? null, ask.line, cx);
      else if (ask.line) this.goTo(ask.line);
    });
    cx.timer.every(2500, (cx) => { this.present(); if (!win()?.visible || !this.onScreen() || (this.on && Date.now() - (this.far ?? 0) < 10_000)) return;
      this.far = Date.now();
      if (this.picture) this.repaint(cx); else this.recheck(cx);
    });
  }

  onScreen() { return inTab(this, focused, panes); }
  close() {
    if (this.dirty && this.code) left.set(this.path, { text: this.code.value(), base: this.saved });
    this.gone = true; if (this.pane) rooms.delete(this.pane); announce("tern.files", this.key, null);
  }
  claim(clicked = false) {
    this.pane = ownPane(clicked);
    if (!this.pane) return;
    if (this.room) rooms.set(this.pane, this.room);
    this.present();
  }
  present() {
    if (!this.pane || this.gone) return;
    announce("tern.files", this.key, { pane: this.pane, path: this.path, on: this.on, dirty: Boolean(this.dirty) });
    if (this.titled !== this.path) { this.titled = this.path; run("pane.rename", { pane: this.pane, name: baseName(this.path) }); }
  }
  keep(cx) {
    this.told = JSON.stringify({ path: this.path, on: this.on, pane: this.pane, ...(this.dirty ? { draft: { text: this.code.value(), base: this.saved } } : {}) });
    if (this.keeping) return;
    this.keeping = true;
    cx.spawn(async () => {
      try {
        await fs.mkdir(home(), { recursive: true });
        for (let done; done !== this.told;) { done = this.told; await fs.writeFile(`${home()}/${this.key}.json`, done); }
        const all = (await fs.readdir(home())).sort(); // a key starts with its time
        for (const f of all.slice(0, Math.max(0, all.length - KEPT))) await fs.unlink(`${home()}/${f}`);
      } catch {}
      this.keeping = false;
    });
  }

  open(path, on, line, cx, draft = null) {
    const turn = this.turn = (this.turn ?? 0) + 1;
    this.path = path;
    this.on = on;
    this.dirty = false;
    this.error = this.clash = null;
    this.loading = true;
    this.picture = PICTURE.test(path) && !on;
    this.present();
    cx.notify();
    cx.spawn(async (cx) => {
      let text = null, error = null;
      // Herdr draws pictures of its own folder only: a copy goes where the page pictures are, which the bridge clears.
      let shot = null;
      if (this.picture) try {
        await fs.mkdir(`${appHome()}/data/tern/shots`, { recursive: true });
        shot = `data/tern/shots/file-${this.key}-${turn}${/\.[^.]+$/.exec(path)[0]}`;
        const dest = `${appHome()}/${shot}`;
        try { await fs.writeFile(dest, await fs.readFile(path)); }
        catch { const r = await exec("node", ["-e", 'require("fs").copyFileSync(process.argv[1],process.argv[2])', path, dest]); if (r.code !== 0) throw new Error(); }
      } catch { error = "This picture can't be read"; }
      else try {
        text = await readTextFile(path, { on });
        if (text === null) error = "This file isn't there any more";
        else if (text.includes("\0")) error = "This isn't a text file";
      } catch { error = "This file can't be shown as text: it is too large, or not text"; }
      if (turn !== this.turn || this.gone) return;
      this.loading = false;
      this.code?.release();
      this.code = null;
      this.error = error;
      this.shot = error ? null : shot;
      if (!error && !this.picture) this.show(text, draft, cx);
      this.keep(cx);
      if (this.code && MARKDOWN.test(path)) { this.reading = !line && !draft && Boolean(text.trim()) && text.length < READ; this.folds = new Set(); if (this.reading) this.preview(cx); } else this.reading = null;
      if (line && this.code) cx.timer.after(60, () => this.goTo(line));
      cx.notify();
    });
  }

  show(text, draft, cx) {
    const t = theme(), ext = /\.([^./\\]+)$/.exec(this.path)?.[1]?.toLowerCase() ?? "txt";
    this.crlf = text.includes("\r\n");
    this.saved = draft?.base ?? text; // a draft was made on this, whatever the disk has by now
    const value = unix(draft?.text ?? text);
    this.readonly = text.length > (this.on ? SENT : LONG);
    this.dirty = draft != null;
    this.code = EditorState.new({ language: LANG[ext] ?? ext, value, readonly: this.readonly, font_family: mono(), font_size: settings()?.font_size ?? 13, tab_size: /\n {4}\S/.test(value) && !/\n {2}\S/.test(value) ? 4 : 2, hard_tabs: /\n\t/.test(value),
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
    this.code.on("change", (_e, cx) => {
      const dirty = this.code.value() !== unix(this.saved);
      if (dirty !== this.dirty) { this.dirty = dirty; this.present(); cx.notify(); }
      this.later?.cancel();
      this.later = cx.timer.after(600, (cx) => { if (!this.gone) this.keep(cx); });
    });
    this.present();
  }

  // ---- a Markdown file to read (mdown.js, mdview.js)

  flip(cx) {
    if (!this.code || this.reading == null) return;
    this.reading = !this.reading && this.code.value().length < READ;
    if (this.reading) this.preview(cx); else this.code.focus();
    cx.notify();
  }
  /** Reads the text as it is now; its pictures and formulas come after. */
  preview(cx) {
    const text = this.code.value(), path = this.path;
    if (this.doc?.path !== path) { this.scroll = ScrollHandle.new(); this.pictures = new Map(); }
    if (this.doc?.path === path && this.doc.text === text) return;
    const doc = this.doc = { path, text, list: split(text) }, all = flat(doc.list);
    const items = [...new Set(all.flatMap((b) => b.pictures ?? []).map((p) => p.src))], tex = all.map(formulasOf).filter(Boolean);
    const still = () => doc === this.doc && !this.gone;
    if (items.length) cx.spawn(async (cx) => {
      const r = await api("pictures", { items, path, machine: this.on, home: appHome() }).catch(() => null);
      if (!still()) return;
      items.forEach((src, i) => this.pictures.set(src, r?.pictures[i] ?? null));
      cx.notify();
    });
    if (tex.length) cx.spawn(async (cx) => {
      try { await prepare(tex, () => cx.sleep(1)); this.need = null; } catch (e) { this.need = e.need ?? null; }
      if (still()) cx.notify();
    });
  }
  follow(link, cx) {
    const to = lead(this.path, link), on = this.on;
    if (to?.url) cx.open_url(to.url);
    else if (to?.slug) {
      const i = this.doc.list.findIndex((b) => b.slug === to.slug);
      if (i < 0) return;
      // Coming from below, it ends at the top of the view.
      this.scroll.scroll_to_item(this.doc.list.length - 1);
      cx.notify();
      cx.timer.after(30, (cx) => { this.scroll.scroll_to_item(i); cx.notify(); });
    } else if (to?.path) openFile(to.path, { on, line: to.line });
    else if (to?.root) cx.spawn(async () => {
      const r = await exec("git", ["-C", this.path.replace(/[\\/][^\\/]*$/, ""), "rev-parse", "--show-toplevel"], { on }).catch(() => null);
      if (r?.code === 0) openFile(`${r.stdout.trim()}/${to.root}`, { on, line: to.line });
    });
  }

  goTo(line) {
    if (!this.code) return;
    this.reading &&= false;
    const at = lineStart(this.code.value(), line);
    this.code.focus();
    this.code.set_selected_range({ start: at, end: at });
  }

  /** What an agent or another program wrote shows by itself, unless there are changes of one's own. */
  async reread() { try { return await readTextFile(this.path, { on: this.on }); } catch { return undefined; } }
  repaint(cx) {
    const path = this.path;
    cx.spawn(async (cx) => {
      const { mark } = await api("stamp", { target: path }).catch(() => ({}));
      if (!mark || path !== this.path || this.loading || this.gone) return;
      if (this.mark?.path !== path) this.mark = { path, now: mark };
      else if (this.mark.now !== mark) { this.mark.now = mark; this.open(path, this.on, null, cx); }
    });
  }
  recheck(cx) {
    if (!this.code || this.dirty || this.saving) return;
    const turn = this.turn;
    cx.spawn(async (cx) => {
      const text = await this.reread();
      if (text == null || turn !== this.turn || this.dirty || this.saving || text === this.saved) return;
      const at = this.code.selected_range();
      this.saved = text;
      this.crlf = text.includes("\r\n");
      this.code.set_value(unix(text));
      const end = this.code.value().length;
      this.code.set_selected_range({ start: Math.min(at.start, end), end: Math.min(at.end, end) });
      if (this.reading) this.preview(cx);
      cx.notify();
    });
  }

  save(cx, over = false) {
    if (!this.code || this.saving || this.readonly || (!this.dirty && !over)) return;
    const typed = this.code.value(), text = this.crlf ? unix(typed).replaceAll("\n", "\r\n") : typed, turn = this.turn;
    this.saving = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const disk = await readTextFile(this.path, { on: this.on });
        if (disk !== this.saved && !over) this.clash = disk === null ? "This file was removed since you opened it" : "This file was changed by something else since you opened it";
        else {
          if (!this.on) await writeTextFile(this.path, text, disk);
          else {
            if (text.length > SENT) throw new Error("This file is too large to save on another computer");
            const r = await exec("sh", ["-c", 'printf %s "$2" > "$1"', "tern", this.path, text], { on: this.on });
            if (r.code !== 0) throw new Error(r.stderr.trim() || "It couldn't be saved");
          }
          if (turn === this.turn) { this.saved = text; this.clash = null; this.dirty = this.code.value() !== unix(text); left.delete(this.path); this.keep(cx); this.present(); }
        }
      } catch (e) { this.error = `Not saved: ${e?.message ?? e}`; }
      this.saving = false;
      cx.notify();
    });
  }

  render() {
    begin();
    const t = theme(), name = baseName(this.path);
    const says = (text) => div().p(16).text_size(12.5).text_color(t.dim).whitespace_normal().child(text);
    return v_flex().id("tern-file").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_size_change((s, cx) => { const z = settings()?.zoom ?? 1; this.room = { w: s.width / z, h: s.height / z }; if (this.pane) rooms.set(this.pane, this.room); if (this.picture || this.reading) cx.notify(); })
      .on_mouse_down("left", () => { if (!this.pane) this.claim(true); })
      .on_key_down((e, cx) => { if (/^(ctrl|cmd)-s$/.test(e.keystroke)) { this.save(cx); cx.stop_propagation(); } else if (/^(ctrl|cmd)-shift-v$/.test(e.keystroke) && this.reading != null) { this.flip(cx); cx.stop_propagation(); } })
      .child(h_flex().h(34).flex_none().pl(12).pr(6).gap(7).items_center().text_size(12)
        .child(glyph(`files/${fileKind(this.path)}`, 14, t.muted)).child(div().id("file-path").flex_1().min_w(0).truncate().text_color(t.muted).tooltip(this.path ?? "").child(`${name}${this.on ? ` · ${this.on}` : ""}`))
        .when(Boolean(this.readonly), (e) => e.child(div().flex_none().text_color(t.dim).child("Read only")))
        .when(Boolean(this.saving), (e) => e.child(spinner(t.dim)))
        .when(Boolean(this.dirty && !this.saving && !this.readonly), (e) => e.child(button(t, "file-save", "Save", (cx) => this.save(cx)).h(24)))
        .when(this.reading != null, (e) => e.child(iconButton(t, "file-flip", this.reading ? "edit" : "read", `${this.reading ? "Edit" : "Preview"} · Ctrl+Shift+V`, (cx) => this.flip(cx))))
        .child(iconButton(t, "file-copy", "copy", "Copy path", (cx) => cx.write_to_clipboard(this.path))))
      .when(Boolean(this.clash), (e) => e.child(h_flex().px(12).py(6).gap(8).flex_none().items_center().bg(t.surface).text_size(12).child(div().flex_1().min_w(0).whitespace_normal().text_color(t.blocked).child(this.clash))
        .child(button(t, "file-theirs", "Take theirs", (cx) => this.open(this.path, this.on, null, cx)).h(24)).child(button(t, "file-mine", "Keep mine", (cx) => this.save(cx, true)).h(24))))
      .when(Boolean(this.error), (e) => e.child(says(this.error)))
      .when(Boolean(this.reading && this.need), (e) => e.child(div().flex_none().px(12).py(6).child(needs(t, this, this.need, "LaTeX math", (cx) => { this.need = this.doc = null; this.preview(cx); }))))
      .child(this.picture && this.shot ? h_flex().flex_1().min_h(0).p(16).items_center().justify_center().child(image(this.shot).w(Math.max(40, (this.room?.w ?? 400) - 32)).h(Math.max(40, (this.room?.h ?? 400) - 66)))
        : this.code && this.reading && this.doc ? page(t, this.doc.list, { scroll: this.scroll, room: this.room?.w ?? 600, pictures: this.pictures, folds: this.folds, link: (url, cx) => this.follow(url, cx) })
        : this.code ? Editor.new(this.code).font_family(mono()).text_size(settings()?.font_size ?? 13).flex_1().min_h(0) : div().flex_1().when(Boolean(this.loading), (e) => e.p(16).child(spinner(t.dim))));
  }
}
