// Words in the files of the folder in use, or of its whole repository: git's grep, on whichever computer that is.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { checking, exec, run } from "herdr";
import { baseName, here, openFile } from "./api.js";
import { fileKind } from "./filekind.js";
import { MOST, around, grepArgs, parseHits } from "./filesdata.js";
import { READ } from "./gitdata.js";
import { onLayout } from "./shell.js";
import { chip, glyph, iconButton, mono, sideTheme, spinner } from "./ui.js";

const ROWS = 400;
let view = null, wanted = null; // the one in the panel, and what to search before it is there

/** Shows the Search panel with the keyboard in it. `place`: {root, on}, a folder to stay in. */
export function openSearch(place = null) {
  run("layout.select", { stack: "panel-body", child: "search" });
  run("layout.show", { id: "panel-body" }); // hidden while only the Todo shelf is there
  run("layout.show", { id: "panel" });
  wanted = { place };
  view?.come();
}

export class SearchView {
  constructor(_p, cx) {
    this.place = null; // a folder picked in the tree; else it goes along with the focus
    this.how = { exact: false, pattern: false };
    this.shut = new Set();
    this.scroll = ScrollHandle.new();
    this.field = InputState.new({ placeholder: "Search in files" });
    this.field.on("change", (_e, cx) => this.soon(cx));
    this.field.on("submit", (_e, cx) => this.find(cx));
    if (checking()) return;
    view = this;
    cx.timer.after(120, () => this.come());
    // Sleeps until another folder is asked for: from outside there is no `cx` to search with.
    cx.spawn(async (cx) => { for (;;) { if (!this.fresh) await new Promise((go) => { this.stir = go; }); this.fresh = false; this.find(cx); cx.notify(); } });
  }
  close() { if (view === this) view = null; }
  come() {
    if (!wanted) return;
    if (wanted.place || this.place) { this.place = wanted.place; this.fresh = true; this.stir?.(); }
    wanted = null;
    this.field.focus();
  }

  onScreen() { return onLayout("search"); }
  reads() { this.now = here(); return JSON.stringify(this.now); }
  where() { const n = this.now ?? here(); return this.place ?? (n.cwd ? { root: n.cwd, on: n.machine } : null); }

  soon(cx) {
    this.waiting?.cancel();
    this.waiting = cx.timer.after(250, (cx) => { if (this.field.value().trim().length !== 1) this.find(cx, true); });
  }

  /** `typing`: outside a repository a folder can be anything, a whole home too, so there it waits for Enter. */
  find(cx, typing = false) {
    const words = this.field.value(), at = this.where(), turn = this.turn = (this.turn ?? 0) + 1;
    this.error = this.hint = null;
    if (!words.trim() || !at) { this.found = null; this.busy = false; return cx.notify(); }
    this.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let found = null, error = null, hint = null;
      try {
        const git = (args, cwd) => exec("git", [...READ, ...args], { cwd, on: at.on, timeout: 60_000 });
        const top = await git(["rev-parse", "--show-toplevel"], at.root), repo = top.code === 0;
        if (turn !== this.turn) return;
        const root = repo && !this.place ? top.stdout.trim() : at.root;
        if (!repo && typing) hint = "Enter to search this folder";
        else {
          const r = await git(grepArgs(words, { repo, ...this.how }), root);
          if (r.code > 1) error = r.stderr.trim().split("\n")[0] || "Git couldn't search here";
          else found = { ...parseHits(r.stdout), root, on: at.on, words, how: { ...this.how } };
        }
      } catch (e) { error = /too (large|much|long)|MiB|limit/i.test(String(e)) ? "Too much was found. Try more words." : String(e?.message ?? e); }
      if (turn !== this.turn) return;
      Object.assign(this, { busy: false, found, error, hint });
      this.shut.clear();
      this.scroll.release();
      this.scroll = ScrollHandle.new();
      cx.notify();
    });
  }

  flip(key, cx) { this.how[key] = !this.how[key]; this.find(cx); }

  render() {
    const t = sideTheme(), at = this.where(), f = this.found, rows = [];
    for (const file of f?.files ?? []) {
      if (rows.length >= ROWS) break;
      const shut = this.shut.has(file.path), dir = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
      rows.push(h_flex().id(`sf-${file.path}`).h(26).mt(2).px(6).gap(6).flex_none().items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(file.path)
        .on_click((_e, cx) => { if (shut) this.shut.delete(file.path); else this.shut.add(file.path); cx.notify(); })
        .child(glyph(shut ? "right" : "down", 11, t.dim)).child(glyph(`files/${fileKind(file.path)}`, 14, t.muted)).child(div().flex_none().max_w("65%").truncate().child(baseName(file.path)))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(dir)).child(div().flex_none().text_size(11.5).text_color(t.dim).child(String(file.hits.length))));
      if (!shut) for (const h of file.hits.slice(0, ROWS - rows.length)) {
        const [before, hit, after] = around(h.text, f.words, f.how);
        rows.push(h_flex().id(`sh-${file.path}-${h.line}`).h(23).pl(29).pr(8).gap(8).flex_none().items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover)).text_size(12)
          .on_click(() => openFile(`${f.root.replace(/[\\/]+$/, "")}/${file.path}`, { on: f.on, line: h.line }))
          .child(h_flex().flex_1().min_w(0).overflow_hidden().font_family(mono()).text_size(11.5).text_color(t.muted).child(div().flex_none().child(before)).child(div().flex_none().font_semibold().text_color(t.accent).child(hit)).child(div().flex_1().min_w(0).truncate().child(after)))
          .child(div().flex_none().text_size(11).text_color(t.dim).child(String(h.line))));
      }
    }
    const says = this.error ?? this.hint ?? (f ? (f.count ? `${f.count > MOST ? `${MOST}+` : f.count} in ${f.files.length} file${f.files.length === 1 ? "" : "s"}` : "Nothing found") : null);
    return v_flex().id("tern-search").size_full().min_h(0).text_size(12.8).text_color(t.foreground)
      .child(v_flex().flex_none().p(8).gap(6)
        .child(h_flex().h(32).px(10).gap(7).items_center().rounded(8).border_1().border_color(t.border).child(glyph("search", 13, t.dim)).child(Input.new(this.field).flex_1().min_w(0).text_size(12.8).text_color(t.foreground)).when(Boolean(this.busy), (e) => e.child(spinner(t.dim))))
        .child(h_flex().gap(4).items_center().child(chip(t, "s-exact", "Aa", (cx) => this.flip("exact", cx), { on: this.how.exact, tip: "Match case", chevron: false })).child(chip(t, "s-pattern", ".*", (cx) => this.flip("pattern", cx), { on: this.how.pattern, tip: "Regular expression", chevron: false }))
          .child(div().flex_1().min_w(0).truncate().text_right().text_size(11.5).text_color(this.error ? t.blocked : t.dim).child(says ?? baseName(at?.root ?? "")))
          .when(Boolean(this.place), (e) => e.child(iconButton(t, "s-all", "close", `Only in ${this.place.root}. Click to search everywhere`, (cx) => { this.place = null; this.find(cx); }).size(20)))))
      .child(v_flex().id("search-list").flex_1().min_h(0).px(6).pb(6).overflow_y_scrollbar().track_scroll(this.scroll).children(rows)
        .when(rows.length >= ROWS, (e) => e.child(div().px(8).py(6).text_size(11.5).text_color(t.dim).child(`The first ${ROWS} are shown`))));
  }
}
