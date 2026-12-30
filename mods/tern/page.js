// An HTML page or a PDF in a pane. Herdr has no web view: the bridge renders the page once in a headless
// browser, and this draws it as an article (Reader) or as pictures with live links (Page). A PDF's
// pages are painted by the bridge as they come into view.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextView, ScrollHandle } from "gpui-base";
import { exec, theme, settings, appHome, shared, focused, panes, checking, setShared, run, window as win } from "herdr";
import { announce, api, arrived, openChats, agentOf, ownPane, rooms } from "./api.js";
import { button, darkGround, iconButton, needs, spinner } from "./ui.js";
import { inTab } from "./shell.js";

const FAR = 5000, REST = 3000; // how often a file elsewhere is looked at, and the least time between two drawings of a page

export class PageView {
  constructor(p, cx) {
    this.key = p.key ?? "page";
    this.from = p.from ?? null;
    this.cwd = p.cwd ?? null;
    this.machine = p.machine ?? null; // whose files a path names
    this.trail = [];
    this.mode = "reader";
    this.goto = shared("tern.goto")?.n ?? 0;
    this.width = 0;
    this.scroll = ScrollHandle.new();
    this.input = InputState.new({ placeholder: "Address, or path to an .html or .pdf file", value: p.url ?? "" });
    this.input.on("submit", (_e, cx) => this.open(this.input.value(), cx));
    this.input.on("focus", (_e, cx) => cx.timer.after(60, () => this.claim(true)));
    this.handle = cx.focus_handle();
    if (checking()) return;
    localStorage.setItem("key", this.key);
    let tries = 0;
    const settle = (cx) => {
      if (this.gone) return;
      this.claim();
      if (!this.pane) { if (++tries < 40) cx.timer.after(tries < 10 ? 60 : 400, settle); return; }
      if (focused()?.pane === this.pane) this.handle.focus();
      arrived(this.key);
    };
    cx.timer.after(60, settle);
    if (p.url) this.open(p.url, cx);
    cx.timer.every(250, (cx) => this.turnPages(cx));
    cx.timer.every(1000, (cx) => this.follows(cx));
  }

  close() { this.gone = true; if (this.pane) rooms.delete(this.pane); announce("tern.pages", this.key, null); }

  claim(clicked = false) {
    const pane = ownPane(clicked);
    if (!pane) return;
    this.pane = pane;
    if (!panes().find((p) => p.pane === pane)?.name) run("pane.rename", { pane, name: "Page" });
    if (this.room) rooms.set(pane, this.room);
    this.present();
  }

  /** What the Agents list shows of it. */
  present() {
    if (!this.pane || this.gone) return;
    const url = this.page?.url ?? "", file = decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || url).slice(0, 120);
    announce("tern.pages", this.key, { pane: this.pane, from: this.from, url: this.source ?? null, cwd: this.cwd, machine: this.machine, title: this.page ? this.page.title || file : null, pdf: this.page?.kind === "pdf" });
  }

  /** How the file shown stands, as text; null for what isn't a file, or isn't there just now. */
  async mark(target) {
    if (!this.machine || /^[a-z]+:\/\//i.test(target)) return (await api("stamp", { target })).mark;
    const path = /^(\/|\\\\|[A-Za-z]:[\\/])/.test(target) ? target : `${this.cwd ?? "."}/${target}`;
    const r = await exec("sh", ["-c", 'stat -c "%Y:%s" "$1" 2>/dev/null || stat -f "%m:%z" "$1"', "tern", path], { on: this.machine, timeout: 10_000 });
    return r.code === 0 ? r.stdout.trim() : null;
  }

  /** A page or a PDF that was written again shows by itself, once it has stood still for a look, and stays where it was read. */
  follows(cx) {
    const target = this.source, now = Date.now(), far = this.machine && !/^[a-z]+:\/\//i.test(target ?? "");
    if (!this.page || !target || this.loading || this.asking || /^https?:/i.test(target) || !win()?.visible || !this.onScreen() || now - (this.asked ?? 0) < (far ? FAR : 900) || now - (this.drawn ?? 0) < REST) return;
    this.asking = true;
    this.asked = now;
    cx.spawn(async (cx) => {
      try {
        const mark = await this.mark(target);
        if (mark && target === this.source && !this.loading) {
          this.seen ??= mark;
          if (mark !== this.seen && mark === this.before) this.open(target, cx, { again: true, quiet: true });
          this.before = mark;
        }
      } catch {} // the bridge or the computer is away: at the next look
      this.asking = false;
    });
  }

  /** `quiet`: the same page again by itself; what shows stays until the new one is there, and what is typed above too. */
  open(target, cx, { back = false, again = false, quiet = false } = {}) {
    target = String(target ?? "").trim();
    if (!target) return;
    const turn = this.turn = (this.turn ?? 0) + 1;
    this.loading = target;
    if (!quiet) { this.error = this.need = null; this.input.set_value(target); cx.notify(); }
    cx.spawn(async (cx) => {
      let mark = null;
      try {
        mark = await this.mark(target).catch(() => null); // before it is read: a change meanwhile is seen after
        const page = await api("page", { target, cwd: this.cwd, machine: this.machine, dark: darkGround(), home: appHome() });
        if (turn !== this.turn) return;
        if (this.page && !back && this.page.url !== page.url) this.trail.push(this.page.url);
        const same = again && this.page?.kind === page.kind;
        this.page = page;
        this.source = target;
        this.seen = mark;
        this.tries = 0;
        if (!same) this.mode = page.kind === "pdf" ? shared("tern.pdfMode") ?? "page" : shared("tern.pageMode") ?? "reader";
        if (!quiet) this.input.set_value(page.url);
        this.present();
        if (!again) { this.scroll.release(); this.scroll = ScrollHandle.new(); }
        this.error = page.warning ?? null;
        // The old pictures stand until the new ones are painted, so that nothing blinks.
        this.shots = new Map(same ? [...this.shots].map(([n, s]) => [n, { ...s, width: 0 }]) : []);
        if (!same) { this.at = 1; this.zoom = 1; }
      } catch (e) {
        // Half written, perhaps: what shows stays, and it is tried again a few times.
        if (quiet && turn === this.turn && (this.tries = (this.tries ?? 0) + 1) < 5) { /* the next look asks again */ }
        else if (turn === this.turn) { if (quiet) this.seen = mark; this.need = e.need ?? null; this.error = e.need ? null : e.message; } }
      if (turn === this.turn) { this.loading = null; this.drawn = Date.now(); }
      cx.notify();
    });
  }

  /** Links to a place in the same page have nowhere to go here. */
  follow(url, cx) {
    if (/^https?:|^file:.*\.(x?html?|pdf)([?#]|$)/i.test(url)) this.open(url, cx);
    else if (/^mailto:/i.test(url)) cx.open_url(url);
    else { this.error = `This link can't be opened here: ${url}`; cx.notify(); }
  }

  send(cx) {
    const chats = openChats(), last = shared("tern.last");
    const chat = chats.find((c) => c.key === this.from) ?? chats.find((c) => c.key === last) ?? chats[0];
    if (!chat) { this.error = "No chat is open. Open an agent chat first."; return cx.notify(); }
    const { title, url } = this.page;
    const markdown = this.page.kind === "pdf" ? this.page.text.map((s, i) => `[page ${i + 1}]\n${s}`).join("\n\n") : this.page.markdown;
    cx.spawn(async (cx) => {
      try {
        await api("attach", { key: chat.key, name: title || url, uri: url, text: `# ${title}\n${url}\n\n${markdown}` });
        run("pane.focus", { pane: chat.pane });
      } catch (e) { this.error = e.message; cx.notify(); }
    });
  }

  // ---- PDF pages: only those near the view are painted

  pdfWidth() { return Math.max(160, Math.min(900, (this.width || 700) - 32) * (this.zoom ?? 1)); }
  spots() { // each page's top, in the scroll area
    let y = 16;
    const w = this.pdfWidth();
    return this.page.pages.map((p) => { const h = (w * p.h) / p.w, spot = { y, h }; y += h + 14; return spot; });
  }

  turnPages(cx) {
    const page = this.page;
    if (page?.kind !== "pdf" || this.mode !== "page" || this.painting || !win()?.visible || !this.width) return;
    const top = this.scroll.offset().y, view = this.scroll.viewport_size().height || 800, spots = this.spots();
    const at = Math.max(1, spots.findIndex((s) => s.y + s.h > top + view / 3) + 1);
    if (at !== this.at) { this.at = at; cx.notify(); }
    const width = Math.min(2400, Math.round((this.pdfWidth() * (settings()?.zoom ?? 1)) / 100) * 100 || 200);
    const want = spots.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => s.y + s.h > top - view && s.y < top + view * 2 && this.shots.get(s.n)?.width !== width)
      .sort((a, b) => Math.abs(a.n - at) - Math.abs(b.n - at)).slice(0, 3).map((s) => s.n);
    if (!want.length) return;
    this.painting = true;
    cx.spawn(async (cx) => {
      try {
        const r = await api("paint", { id: page.id, pages: want, width, home: appHome() });
        if (this.page === page) for (const p of r.pages) this.shots.set(p.n, { path: p.path, width });
      } catch (e) {
        if (this.page === page && e.status === 404) this.open(page.url, cx, { back: true });
        else if (this.page === page) { this.error = e.message; await cx.sleep(3000); }
      }
      this.painting = false;
      cx.notify();
    });
  }

  onScreen() { return inTab(this, focused, panes); }

  render(cx) {
    const t = theme(), page = this.page;
    const go = shared("tern.goto");
    if (go?.key === this.key && go.n > this.goto) { this.goto = go.n; if (go.cwd) { this.cwd = go.cwd; this.machine = go.machine ?? null; } cx.timer.after(0, (cx) => this.open(go.url, cx)); }
    const target = openChats().find((c) => c.key === this.from) ?? openChats().find((c) => c.key === shared("tern.last")) ?? openChats()[0];
    // An agent has just finished: a page of this computer may be what it changed.
    const busy = target?.state === "working" || target?.state === "blocked";
    if (this.busy && !busy && !this.loading && page?.kind !== "pdf" && /^(file:|https?:\/\/(localhost|127\.0\.0\.1)[:/])/.test(page?.url ?? "")) cx.timer.after(0, (cx) => this.open(page.url, cx, { again: true }));
    this.busy = busy;
    const seg = (id, label) => div().id(`mode-${id}`).px(9).py(3).rounded(6).cursor_pointer().text_size(11.5)
      .bg(this.mode === id ? t.selected : "#00000000").text_color(this.mode === id ? t.foreground : t.muted)
      .on_click((_e, cx) => { this.mode = id; setShared(page?.kind === "pdf" ? "tern.pdfMode" : "tern.pageMode", id); cx.notify(); }).child(label);
    return v_flex().id("tern-page").size_full().bg(t.background).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_mouse_down("left", (_e, cx) => cx.timer.after(60, () => this.claim(true)))
      .on_size_change((s, cx) => { const z = settings()?.zoom ?? 1; this.width = s.width / z; this.room = { w: this.width, h: s.height / z }; if (this.pane) rooms.set(this.pane, this.room); cx.notify(); })
      .child(h_flex().h(44).flex_none().px(8).gap(4).items_center().border_b_1().border_color(t.border)
        .child(iconButton(t, "back", "back", "Back", (cx) => this.open(this.trail.pop(), cx, { back: true }), { disabled: !this.trail.length }))
        .child(iconButton(t, "reload", "reload", "Reload", (cx) => this.open(page?.url ?? this.input.value(), cx, { again: Boolean(page) })))
        .child(h_flex().flex_1().min_w(60).h(30).px(10).gap(8).items_center().rounded(9).bg(t.surface).border_1().border_color(t.border)
          .when(Boolean(this.loading), (e) => e.child(spinner(t.accent)))
          .child(Input.new(this.input).flex_1().min_w(0).text_size(12).text_color(t.foreground)))
        .child(h_flex().p(2).gap(2).rounded(8).bg(t.surface).border_1().border_color(t.border).child(seg("reader", "Reader")).child(seg("page", "Page")))
        .child(iconButton(t, "external", "external", "Open in the default browser", (cx) => cx.open_url(page.url), { disabled: !page }))
        .when(Boolean(page && target), (e) => e.child(iconButton(t, "send-page", "clip", `Attach to the ${agentOf(target.agent).short} chat`, (cx) => this.send(cx), { color: t.accent }))))
      .when(Boolean(this.need), (e) => e.child(div().flex_none().p(12).child(needs(t, this, this.need, "HTML · PDF", (cx) => this.open(this.input.value(), cx)))))
      .when(page?.kind === "pdf", (e) => e.child(h_flex().h(30).flex_none().px(12).gap(6).items_center().text_size(11.5).text_color(t.muted).border_b_1().border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().child(page.title))
        .when(this.mode === "page", (x) => x.child(iconButton(t, "zoom-out", "minus", "Zoom out", (cx) => { this.zoom = Math.max(0.4, this.zoom - 0.2); cx.notify(); }))
          .child(div().w(38).flex().justify_center().child(`${Math.round(this.zoom * 100)}%`))
          .child(iconButton(t, "zoom-in", "plus", "Zoom in", (cx) => { this.zoom = Math.min(3, this.zoom + 0.2); cx.notify(); })))
        .child(div().flex_none().child(this.mode === "page" ? `${this.at} / ${page.pages.length}` : `${page.pages.length} page${page.pages.length === 1 ? "" : "s"}`))))
      .when(Boolean(this.error), (e) => e.child(h_flex().flex_none().px(14).py(8).bg(t.surface).text_size(12).text_color(t.blocked).child(div().flex_1().min_w(0).whitespace_normal().child(this.error))))
      .child(page ? this.body(t, page) : v_flex().flex_1().items_center().justify_center().gap(10).text_color(t.dim)
        .child(this.loading ? "Reading the page…" : "Enter an address to read its page")
        .when(Boolean(this.error && !this.loading), (e) => e.child(button(t, "retry", "Try again", (cx) => this.open(this.input.value(), cx)))));
  }

  body(t, page) {
    const area = v_flex().id("page-scroll").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll);
    if (page.kind === "pdf") {
      if (this.mode === "page") {
        const w = this.pdfWidth(), spots = this.spots();
        return area.overflow_x_scroll().child(v_flex().min_w("100%").items_center().pt(16).pb(2).gap(14).children(spots.map((s, i) => {
          const shot = this.shots.get(i + 1), near = Math.abs(i + 1 - this.at) < 12;
          return div().id(`pdf-${i + 1}`).flex_none().w(w).h(s.h).rounded(4).overflow_hidden().bg(shot ? "#ffffff" : t.surface).when(Boolean(shot && near), (e) => e.child(image(shot.path).w(w).h(s.h)));
        })));
      }
      return area.child(v_flex().w_full().items_center().px(24).py(20).child(v_flex().w_full().max_w(720).gap(18)
        .when(page.empty, (e) => e.child(div().text_color(t.dim).child("This PDF has no text (a scan). See it under Page.")))
        .children(page.text.slice(0, this.more ?? 30).map((s, i) => v_flex().gap(6).child(div().text_size(11).text_color(t.dim).child(`Page ${i + 1}`)).child(TextView.markdown(`pdf-${this.turn}-${i}`, s.replace(/([\\`*_{}[\]<>#|~$])/g, "\\$1").replace(/^(\s*)(\d+)\. /gm, "$1$2\\. ").replace(/^(\s*)([-+]) /gm, "$1\\$2 ")).raw_html(false).selectable(true).text_size(13.5).line_height(1.6))))
        .when(page.text.length > (this.more ?? 30), (e) => e.child(button(t, "more-text", "Show more", (cx) => { this.more = (this.more ?? 30) + 50; cx.notify(); })))));
    }
    if (this.mode === "page" && page.shots.length) {
      const scale = Math.max(0.2, (this.width || page.width) / page.width);
      return area.child(div().relative().w(page.width * scale).h(page.height * scale)
        .children(page.shots.map((s) => image(s.path).absolute().left(0).top(s.y * scale).w(s.w * scale).h(s.h * scale)))
        .children(page.links.filter((l) => l.y < page.height).map((l, i) => div().id(`link-${i}`).absolute().left(l.x * scale).top(l.y * scale).w(l.w * scale).h(l.h * scale)
          .rounded(3).cursor_pointer().tooltip(l.url).hover((s) => s.bg(t.selection).opacity(0.35)).on_click((_e, cx) => this.follow(l.url, cx)))));
    }
    return area.child(v_flex().w_full().items_center().px(24).py(24).child(v_flex().w_full().max_w(720).gap(10)
      .when(!/^\s*#\s/.test(page.markdown), (e) => e.child(div().text_size(24).font_semibold().whitespace_normal().child(page.title || page.url)))
      .when(Boolean(page.byline), (e) => e.child(div().text_size(12).text_color(t.dim).child(page.byline)))
      .when(this.mode === "page", (e) => e.child(div().text_size(12).text_color(t.dim).child("No browser (Edge or Chrome) to draw the page, so this is the reader.")))
      .child(TextView.markdown(`md-${this.turn}`, page.markdown || "_Nothing to read._").raw_html(false).selectable(true)
        .text_size(14).line_height(1.6).on_link_click((url, cx) => this.follow(url, cx)))));
  }
}
