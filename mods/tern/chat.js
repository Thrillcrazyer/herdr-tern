// The chat: a transcript over a floating composer, after Tern's (app/tern-acpchat). The bridge
// keeps the conversation; this copy follows it with a long poll and draws it.
import { div, image } from "gpui-kit";
import { h_flex, v_flex, TextareaState, Textarea, ScrollHandle, Input } from "gpui-base";
import { theme, settings, window as win, focused, panes, notify, run, exec, setShared, checking, home, appHome } from "herdr";
import { agentOf, announce, api, arrived, baseName, drafts, elsewhere, forChat, gather, join, leave, lookAgents, next, openChat, openPage, newKey, ownPane, rooms, openTerminal, pickPages } from "./api.js";
import { botFace, openBot } from "./bots.js";
import { button, chip, compact, duration, glyph, iconButton, mark, mono, needs, spinner, tint } from "./ui.js";
import { swatch } from "./palette.js";
import { inTab } from "./shell.js";
import { begin, body, pieces, prepare } from "./math.js";
import { GAP, PAD, Window } from "./window.js";
import { agentsCard, agentsOf, agentsPanel, grouped, runningAgents, syncAgents } from "./agents.js";
import { RESUME_COMMANDS, openPicker, picker, recentList, recentOnce, resumeCommand, startNew } from "./resume.js";
import { BTW_COMMAND, askAside, asideCard, btwColor, btwOf, dismissAside } from "./btw.js";
import { readable } from "./bridge/plan.mjs";
import { proposal } from "./manager.js";
import { askCard, askInput, syncAsk } from "./ask.js";
import { addFiles, chooseFiles, lookUp, mention, mentions, pastePicture } from "./files.js";
import { findPanel, openFind, startNaming } from "./find.js";
import { activityMoves, activityRows, closeActivity } from "./activity.js";
import { openMenu } from "./chatmenu.js";
import { Recall, bindKeys, context, edges } from "./history.js";

const SHOWN = 50; // entries drawn at first; "earlier" shows more
const TOOL_ICON = { read: "read", edit: "edit", delete: "edit", move: "edit", search: "search", execute: "terminal", think: "think", fetch: "globe" };
const isHtml = (p) => /\.(x?html?|pdf)$/i.test(p ?? "");

export class ChatView {
  constructor(p, cx) {
    this.key = p.key ?? "chat";
    this.agent = agentOf(p.agent ?? "claude");
    this.machine = p.machine ?? null; // the computer it runs on, null for this one
    this.cwd = p.cwd ?? (this.machine ? "~" : home());
    this.first = { session: p.session ?? null, title: p.title ?? null }; // opened on a past conversation
    this.agentLogs = new Map(); // what the opened agents did (agents.js)
    this.opened = Date.now();
    this.entries = new Map();
    this.head = null;
    this.rev = 0;
    this.epoch = null;
    this.open = new Map(); // folds the person set, by entry
    this.shown = SHOWN;
    this.stick = true;
    this.menu = null;
    this.asides = []; // side questions (btw.js)
    this.asideId = null;
    this.asideFolded = false;
    this.activity = null; // swarm, schedules, goal, mods (activity.js)
    this.activityOpen = null;
    this.feed = ScrollHandle.new(); // the swarm board
    this.width = 700;
    this.scroll = ScrollHandle.new();
    this.window = new Window(this.scroll);
    this.input = TextareaState.new({ placeholder: `Message ${this.agent.short}…  ( / for commands )` });
    this.input.set_auto_grow(1, 10);
    localStorage.setItem("key", this.key);
    if (drafts.has(this.key)) { this.input.set_value(drafts.get(this.key)); drafts.delete(this.key); }
    this.recall = new Recall();
    this.other = askInput(this); // an answer in the person's own words (ask.js)
    this.picked = 0; // in the list of commands
    this.input.on("change", (_e, cx) => { const typed = this.input.value().trimEnd(); // Enter puts a line break in before it submits
      if (typed !== this.typed) this.picked = 0;
      this.typed = typed;
      this.menu = null;
      lookUp(this, cx);
      cx.notify();
    });
    this.input.on("submit", (e, cx) => { if (!e?.shift) this.entered(cx, e?.secondary === true); else this.files = null; });
    this.input.on("paste_other", (_e, cx) => pastePicture(this, cx));
    this.input.on("focus", (_e, cx) => {
      this.typing = true;
      this.menu = null;
      cx.notify();
      cx.timer.after(60, () => { if (this.typing) { this.claim(true); setShared("tern.last", this.key); } });
    });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    if (checking()) return;
    bindKeys(cx);
    // A pane that comes back beside others must not take the keyboard from them.
    let tries = 0;
    const settle = (cx) => {
      if (this.gone) return;
      this.claim();
      if (!this.pane) { if (++tries < 40) cx.timer.after(tries < 10 ? 60 : 400, settle); return; }
      if (focused()?.pane === this.pane) this.input.focus();
      arrived(this.key);
    };
    cx.timer.after(60, settle);
    cx.spawn((cx) => this.follow(cx));
    cx.timer.every(3000, (cx) => { if (win()?.visible) bindKeys(cx); });
    cx.timer.every(120, (cx) => { if (win()?.visible && this.window.due()) cx.notify(); });
    cx.timer.every(1000, (cx) => { if ((this.head?.state === "working" || this.head?.agentsRunning || this.asides.some((a) => a.state === "working") || activityMoves(this, this.tick = (this.tick ?? 0) + 1)) && win()?.visible) cx.notify(); });
  }

  close() {
    this.gone = true;
    if (this.input.value()) drafts.set(this.key, this.input.value());
    if (this.pane) rooms.delete(this.pane);
    leave(this.key);
    announce("tern.chats", this.key, null);
  }

  onScreen() { return inTab(this, focused, panes); }

  // ---- following the bridge

  async follow(cx) {
    let wait = 500;
    while (!this.gone) {
      try {
        if (!this.epoch) {
          const late = cx.sleep(15_000).then(() => { throw new Error("The bridge doesn't answer"); });
          const r = await Promise.race([api("open", { key: this.key, agent: this.agent.id, cwd: this.cwd, machine: this.machine, ...this.first }), late]);
          if (this.gone) return;
          this.apply(r);
          this.draw(cx, r.entries);
          await join(this.key, r);
        } else { const r = await next(this.key, cx); this.apply(r); this.draw(cx, r.entries); }
        syncAgents(this, cx);
        recentOnce(this, cx);
        if (this.stale) { this.stale = false; this.remember(cx); }
        this.offline = null;
        wait = 500;
      } catch (e) {
        if (this.gone) return;
        this.epoch = null; // a new bridge, or one that put this chat away: open it again
        if (e.status !== 404) this.offline = e.message;
        cx.notify();
        await cx.sleep(wait);
        wait = Math.min(15_000, wait * 2);
        continue;
      }
      cx.notify();
    }
  }

  atEnd() { return this.stick || this.scroll.offset().y + this.scroll.viewport_size().height >= this.scroll.content_size().height - 48; }

  // The formulas in what came, drawn aside: the text shows meanwhile. One goes at a time, always on the newest text.
  draw(cx, entries) {
    this.unread ??= new Set();
    for (const e of entries) if (e.kind !== "tool") this.unread.add(e.id);
    if (!this.unread.size || this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        while (this.unread.size && !this.gone) {
          const texts = [...this.unread].reverse().map((id) => this.entries.get(id)?.text).filter(Boolean); // the end is what shows
          this.unread.clear();
          if (!texts.length) continue;
          if (await prepare(texts, () => cx.sleep(1))) { if (this.atEnd()) this.stick = true; cx.notify(); }
          this.need = null;
        }
      } catch (e) { if (e.need && this.need !== e.need) { this.need = e.need; cx.notify(); } }
      finally { this.reading = false; }
    });
  }

  apply(r) {
    const before = this.head;
    const end = this.atEnd();
    if (r.full) this.entries.clear();
    for (const e of r.entries) {
      if (!e.grow) { this.entries.set(e.id, e); continue; }
      const { grow, ...others } = e, old = this.entries.get(e.id);
      if (old?.[grow.field]?.length !== grow.from) throw new Error("Out of step"); // read again from the start
      this.entries.set(e.id, { ...old, ...others, [grow.field]: old[grow.field] + grow.add });
    }
    if (r.asides) this.asides = r.asides;
    if (r.activity) this.activity = r.activity;
    this.head = { ...this.head, ...r.head };
    syncAsk(this);
    if (r.full || before?.sessionId !== this.head.sessionId || (before?.state === "starting" && this.head.state === "ready")) this.stale = true;
    this.rev = r.rev;
    this.epoch = r.epoch;
    this.skew = Date.now() - r.now;
    if (end || r.full) this.stick = true;
    if (r.head.agent !== this.agent.id) this.agent = agentOf(r.head.agent);
    this.cwd = r.head.cwd ?? "~";
    this.machine = r.head.machine ?? null;
    this.tell(before, r.head);
    this.present();
  }

  // Someone looking elsewhere hears when a turn ends or needs them.
  tell(before, now) {
    if (!before || (win()?.active && focused()?.pane === this.pane)) return;
    const action = this.pane ? { name: "pane.focus", args: { pane: this.pane } } : undefined;
    const say = (title, level) => notify({ title, body: now.title ?? baseName(now.cwd), level, icon: this.agent.icon ?? undefined, action });
    if (now.permissions.length > before.permissions.length) say(`${this.agent.name}: ${now.permissions.at(-1).form ? "has a question" : "needs your approval"}`, "warning");
    else if (before.state === "working" && now.state === "ready" && !now.queue.length) say(`${this.agent.name}: done`, "success");
    else if (before.state !== "failed" && now.state === "failed") say(`${this.agent.name}: stopped`, "error");
  }

  claim(clicked = false) {
    const pane = ownPane(clicked);
    if (!pane) return;
    if (this.pane !== pane) {
      if (this.pane) rooms.delete(this.pane);
      this.pane = pane;
      rooms.set(pane, this.room ?? { w: 1000, h: 700 });
      if (!panes().find((p) => p.pane === pane)?.name) run("pane.rename", { pane, name: this.agent.name });
    }
    this.present();
  }

  present() {
    if (!this.pane || !this.head) return;
    const agents = this.head.agentsRunning ?? 0;
    const state = this.head.permissions.length ? "blocked" : agents && this.head.state === "ready" ? "working" : this.head.state;
    const ended = this.head.state === "ready" ? [...this.entries.values()].findLast((e) => e.kind === "end")?.reason ?? null : null; // how its last turn did
    announce("tern.chats", this.key, { key: this.key, lasting: Boolean(this.head.bot), pane: this.pane, agent: this.agent.id, title: this.head.title, cwd: this.cwd, machine: this.machine, state, ended, agents, opened: this.opened, quota: this.head.quota?.slice(0, 4) ?? null });
  }

  ask(cx, op, body = {}) {
    cx.spawn(async (cx) => {
      try { await api(op, { key: this.key, ...body }); this.problem = null; } catch (e) { this.problem = e.message; }
      cx.notify();
    });
  }

  // ---- stopping and ending

  stop(cx) { this.ask(cx, "cancel"); }

  /** Ends the chat as closing a terminal pane ends its terminal. The conversation stays in the agent's history. */
  end(cx) {
    this.gone = true;
    const pane = this.pane ?? ownPane(true);
    cx.spawn(async () => {
      try { await api("close", { key: this.key }); } catch {}
      if (pane) run("pane.close", { pane });
    });
  }

  /** Copies, and shows a check mark on that button for a moment. */
  copy(cx, id, text) {
    cx.write_to_clipboard(text);
    this.copied = id;
    cx.notify();
    cx.timer.after(1400, (cx) => { if (this.copied === id) { this.copied = null; cx.notify(); } });
  }

  /** Marked text goes to the clipboard when the mouse lets go, as in Herdr's terminals (`copy_on_select`). */
  selected(s, cx) {
    if (!s?.text) { this.marked = null; return; }
    if (s.text === this.marked || settings()?.copy_on_select === false) return;
    this.marked = s.text;
    cx.write_to_clipboard(s.text);
  }

  copyButton(t, id, text, tip) {
    return div().id(id).p(3).rounded(5).cursor_pointer().tooltip(tip).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); this.copy(cx, id, text); }).child(glyph(this.copied === id ? "check" : "copy", 12, this.copied === id ? t.done : t.dim));
  }

  // ---- composing

  // Enter sends. The field has already put its line break in: take that one out.
  entered(cx, now = false) {
    const files = now ? [] : mentions(this);
    if (files.length && !files.includes(this.files.words)) return mention(this, cx, files[this.picked] ?? files[0]);
    const at = this.input.selected_range().start, text = this.input.value();
    this.submit(cx, text[at - 1] === "\n" ? text.slice(0, at - 1) + text.slice(at) : text, now);
  }

  // ---- the arrow keys: the list of commands, a waiting message, earlier messages

  remember(cx) {
    cx.spawn(async () => { try { this.recall.set((await api("history", { key: this.key })).items); } catch {} });
  }

  write(text, cx) {
    this.input.set_value(text);
    this.input.set_selected_range({ start: text.length, end: text.length });
    cx.notify();
  }

  /** What the arrow keys, Escape and Tab do now; what isn't here is the text field's own. */
  keysNow() {
    const value = this.input.value(), list = this.commands(value).length > 0 || mentions(this).length > 0, browsing = this.recall.on(value), sel = this.input.selected_range();
    const escape = browsing; // the panel itself takes the other ones
    if (list && !browsing) return { list, up: true, down: true, tab: true, escape };
    if (sel.start !== sel.end) return { escape };
    const at = browsing && sel.start === value.length ? { first: true, last: true } : edges(value, sel.start, (Math.min(784, this.width - 24) - 30) / 13.5);
    return { up: at.first, down: at.last && browsing, escape };
  }

  // The cursor moved without a change of the text: the keys may mean something else now.
  moved(cx) { lookUp(this, cx); if (context(this.keysNow()) !== this.keysDrawn) cx.notify(); }

  /** Up (-1) or Down (1). */
  arrow(by, cx) {
    const value = this.input.value(), on = this.keysNow();
    if (on.list) { const n = mentions(this).length || this.commands(value).length; this.picked = (this.picked + by + n) % n; return cx.notify(); }
    const waiting = by < 0 && !value ? this.head?.queue.findLast((q) => !q.sending) : null;
    if (waiting) return this.takeBack(waiting.id, cx);
    const text = this.recall.step(by, value);
    if (text != null) this.write(text, cx);
  }

  escape(cx) { if (this.recall.on(this.input.value())) this.write(this.recall.leave(), cx); }

  tab(cx) {
    const files = mentions(this);
    if (files.length) return mention(this, cx, files[this.picked] ?? files[0]);
    const c = this.commands(this.input.value())[this.picked];
    if (c) this.write(`/${c.name} `, cx);
  }

  takeBack(id, cx) {
    cx.spawn(async (cx) => {
      try { const r = await api("unqueue", { key: this.key, id }); this.write([r.text, this.input.value()].filter(Boolean).join("\n"), cx); this.input.focus(); }
      catch (e) { this.problem = e.message; }
      cx.notify();
    });
  }

  submit(cx, text = this.input.value(), now = false) {
    const aside = btwOf(text);
    if (aside != null) { if (aside) askAside(this, cx, aside); else this.input.set_value("/btw "); return cx.notify(); }
    if (resumeCommand(this, cx, text)) return;
    const pick = this.commands(text.trimEnd());
    if (pick.length && !pick.some((c) => `/${c.name}` === text.trim())) { return this.write(`/${(pick[this.picked] ?? pick[0]).name} `, cx); }
    text = text.trim();
    if (!text && !this.head?.attachments.length) { this.input.set_value(""); return; }
    this.input.set_value("");
    this.recall.add(text);
    this.stick = true;
    this.menu = null;
    cx.spawn(async (cx) => {
      try { await api("prompt", { key: this.key, text, now }); this.problem = null; }
      catch (e) { this.problem = e.message; if (!this.input.value()) this.input.set_value(text); }
      cx.notify();
    });
  }

  commands(text) {
    if (!/^\/[\w:-]*$/.test(text)) return [];
    const q = text.slice(1).toLowerCase(), own = [...(this.head?.canList ? RESUME_COMMANDS : RESUME_COMMANDS.slice(1)), ...(this.head?.commands ?? []).filter((c) => !["resume", "new", "clear"].includes(c.name))];
    const all = this.head?.canBtw ? [BTW_COMMAND, ...own.filter((c) => c.name !== "btw")] : own;
    return [...all.filter((c) => c.name.toLowerCase().startsWith(q)), ...all.filter((c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q))].slice(0, 7);
  }

  history(cx) {
    if (this.menu === "history") { this.menu = null; return cx.notify(); }
    openPicker(this, cx);
  }

  /** Another conversation is coming into this panel. */
  resumed() { this.shown = SHOWN; this.stick = true; this.problem = null; this.agentLogs.clear(); }

  link(url, cx) {
    if (/^https?:/i.test(url)) return openPage(url, { from: this.key, cwd: this.cwd, machine: this.machine });
    let path = url.replace(/^file:\/\/(localhost)?/i, "").replace(/^\/(?=[A-Za-z]:)/, "").replace(/#.*$/, "").replace(/:\d+(:\d+)?$/, "");
    try { path = decodeURIComponent(path); } catch {}
    this.file(path);
  }

  // A file an agent names is shown, never run: HTML in the reader, others where they are.
  file(path) {
    const full = /^([A-Za-z]:[\\/]|\/)/.test(path) ? path : `${this.cwd}/${path}`;
    if (isHtml(full)) return openPage(full, { from: this.key, cwd: this.cwd, machine: this.machine });
    if (this.machine) { this.problem = `${full} is on ${this.machine}`; return; }
    if (win()?.platform === "windows") exec("explorer.exe", [`/select,${full.replaceAll("/", "\\")}`]).catch(() => {});
    else exec(win()?.platform === "macos" ? "open" : "xdg-open", win()?.platform === "macos" ? ["-R", full] : [full.replace(/\/[^/]*$/, "")]).catch(() => {});
  }

  /** Shows what was found (find.js), also where it is folded away or not drawn yet. */
  jump(cx, { id, at }) {
    const all = [...this.entries.values()], i = all.findIndex((e) => e.id === id);
    if (i < 0) return;
    const first = Math.max(0, all.findLastIndex((e, n) => n <= i && e.kind === "user"));
    for (const e of all.slice(i + 1)) { if (e.kind === "user") break; if (e.kind === "tool" || e.kind === "thought") { this.open.set(`work-${all[first].id}`, true); break; } }
    this.shown = Math.max(this.shown, (all.length - i) * 4 + SHOWN);
    this.stick = false;
    const go = (cx) => { this.target = { id, share: at / Math.max(1, all[i].text.length) }; cx.notify(); };
    go(cx);
    cx.timer.after(220, go); // again when the rows around it have their real heights
  }

  /** Back to before a message; it returns to the composer. Asked twice. */
  goBack(cx, e) {
    if (this.sure !== e.id) { this.sure = e.id; cx.notify(); cx.timer.after(3000, (cx) => { if (this.sure === e.id) { this.sure = null; cx.notify(); } }); return; }
    this.sure = null;
    cx.spawn(async (cx) => {
      try { const { text } = await api("rewind", { key: this.key, id: e.id }); this.problem = null; this.write([text, this.input.value()].filter((s) => s.trim()).join("\n"), cx); this.input.focus(); }
      catch (err) { this.problem = err.message; }
      cx.notify();
    });
  }

  // ---- drawing

  render(cx) {
    const t = theme(), h = this.head;
    begin();
    const zoom = settings()?.zoom ?? 1, end = this.stick;
    const all = this.rows(t), goal = this.target;
    this.target = null;
    const parts = goal ? all.filter((r) => r.key === `user-${goal.id}` || r.key === `assistant-${goal.id}` || r.key.startsWith(`md-${goal.id}-`)) : [];
    const rows = this.window.draw(all, { end, width: this.width, zoom, to: parts[Math.floor(goal?.share * parts.length)]?.key });
    if (this.window.at != null) this.scroll.scroll_to_item(this.window.at);
    if (end) { this.stick = false; this.scroll.scroll_to_item(rows.length); }
    return v_flex().id("tern-chat").size_full().bg(t.background).text_color(t.foreground).text_size(13.5)
      .on_size_change((s, cx) => {
        const zoom = settings()?.zoom ?? 1;
        this.room = { w: s.width / zoom, h: s.height / zoom };
        this.width = this.room.w;
        this.height = this.room.h;
        if (this.pane) rooms.set(this.pane, this.room);
        cx.notify();
      })
      .on_key_down((e, cx) => {
        if (/^(ctrl|cmd)-f$/.test(e.keystroke)) { openFind(this, cx); return cx.stop_propagation(); }
        // Escape closes what is open, then stops the turn, as in Tern.
        if (e.keystroke !== "escape") return;
        if (this.menu) { this.menu = null; cx.notify(); } else if (!closeActivity(this, cx) && !dismissAside(this, cx)) { if (h?.state !== "working") return; this.stop(cx); }
        cx.stop_propagation();
      })
      .on_drop((e, cx) => addFiles(this, cx, e.paths))
      .on_mouse_down("right", (_e, cx) => openMenu(this, cx))
      .child(this.top(t, h))
      .child(v_flex().id("transcript").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).py(PAD).gap(GAP)
        .on_scroll_wheel((_e, cx) => { if (this.window.due()) cx.notify(); })
        .children(rows).child(div().h(1).flex_none()))
      .child(this.dock(t, h, cx));
  }

  /** The room a message's text has. */
  textWidth(share = 1) { return Math.max(120, (Math.min(760, this.width - 2 * this.edge())) * share); }
  edge() { return this.width < 420 ? 12 : 18; }

  text(t, id, text, more = {}) { return body(t, { key: id, text, size: 13.5, width: this.textWidth(), link: (u, cx) => this.link(u, cx), pick: (s, cx) => this.selected(s, cx), ...more }); }

  column(...children) { return h_flex().w_full().flex_none().justify_center().px(this.edge()).child(v_flex().w_full().max_w(760).min_w(0).gap(6).children(children.filter(Boolean))); }

  top(t, h) {
    return h_flex().h(40).flex_none().px(this.width < 300 ? 8 : 12).gap(this.width < 300 ? 4 : 8).items_center().overflow_hidden().border_b_1().border_color(t.border)
      .when(Boolean(h?.bot), (e) => e.child(div().id("bot-page").cursor_pointer().tooltip(`${h.bot?.name}'s page`).on_click(() => openBot(h.bot.id, "right")).child(botFace(t, h.bot, 22))))
      .child(mark(t, this.agent, h?.state === "working" ? 20 : 15, h?.state === "working" ? "working" : h?.state === "ready" && this.entries.size ? "idle" : null))
      .when(this.width >= 300, (e) => e.child(div().id("mode").flex_none().px(5).py(1).rounded(4).bg(tint(t.accent, "22")).text_color(t.accent).text_size(9.5).font_bold().tooltip("Chat mode · Ctrl+Shift+M switches to the terminal").child("CHAT")))
      .when(Boolean(this.machine), (e) => e.child(div().flex_none().max_w(110).truncate().px(5).py(1).rounded(4).bg(tint(t.working, "22")).text_color(t.working).text_size(10.5).child(this.machine)))
      .child(this.naming ? div().flex_1().min_w(0).child(Input.new(this.name).w_full().text_size(12.5).text_color(t.foreground))
        : div().id("title").flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(h?.title ?? baseName(this.cwd))
          .when(Boolean(h?.canName && !h.bot && h.title), (e) => e.cursor_pointer().tooltip("Rename").hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => startNaming(this, cx))))
      .when(this.width >= 340 && this.entries.size > 0, (e) => e.child(iconButton(t, "find", "search", "Find in this chat, or copy all of it (Ctrl+F)", (cx) => openFind(this, cx), { on: this.menu === "find" })))
      .when(Boolean(h?.canList) && this.width >= 250, (e) => e.child(iconButton(t, "history", "history", "Past chats", (cx) => this.history(cx), { on: this.menu === "history" })))
      .when(this.width >= 215, (e) => e.child(iconButton(t, "new", "plus", "New chat", (cx) => startNew(this, cx), { disabled: h?.state === "starting" })))
      .when(this.width >= 180, (e) => e.child(iconButton(t, "beside", "columns", "Open a chat, terminal or PDF beside this", (cx) => { lookAgents(cx); this.menu = this.menu === "beside" ? null : "beside"; cx.notify(); }, { on: this.menu === "beside" })))
      .when(this.width >= 400, (e) => e.child(iconButton(t, "page", "globe", "Open HTML or PDF", () => openPage("", { from: newKey(), cwd: this.cwd, machine: this.machine }))))
      .child(iconButton(t, "end", "close", "End chat (it stays in Past chats)", (cx) => this.end(cx)));
  }

  /** The transcript as {key, make}: only the rows near what shows are made (window.js). */
  rows(t) {
    const all = [...this.entries.values()], h = this.head;
    if (!all.length) return [{ key: "welcome", make: () => this.welcome(t, h) }];
    // Turns: a prompt, its work, its answer. Work of a finished turn folds under one head.
    const turns = [];
    for (const e of all) { if (e.kind === "user" || !turns.length) turns.push([]); turns.at(-1).push(e); }
    // From the end, and only as many as are shown: a long chat is drawn again with every word that comes.
    let shown = [], i = turns.length;
    while (i > 0 && shown.length < this.shown) {
      const turn = turns[--i], out = [];
      const row = (e, live) => ({ key: `${e.kind}-${e.id}`, size: e.kind === "tool" ? 28 : (e.text?.length ?? 0) / 3 + 40, make: () => this.entry(t, e, live) });
      const live = i === turns.length - 1 && h?.state === "working";
      const end = turn.find((e) => e.kind === "end");
      let last = turn.findLastIndex((e) => e.kind === "tool" || e.kind === "thought");
      const user = turn[0].kind === "user" ? 1 : 0;
      const add = (e, live) => {
        const n = e.kind === "assistant" ? pieces(readable(e.text)) : 1;
        if (n === 1) return out.push(row(e, live));
        const more = proposal(this, t, e);
        for (let part = 0; part < n; part++) out.push({ key: `md-${e.id}-${part}`, size: e.text.length / 3 / n, tight: part > 0, make: () => this.column(this.text(t, `md-${e.id}`, readable(e.text), { part })) });
        if (more) out.push({ key: `do-${e.id}`, size: 120, make: () => this.column(more) });
      };
      if (user) out.push(row(turn[0], false));
      if (live || last < user) { for (const e of grouped(turn.slice(user))) if (e.kind !== "end") add(e, live); }
      else {
        const work = turn.slice(user, last + 1), id = `work-${turn[0].id}`, open = this.open.get(id) ?? false;
        const tools = work.filter((e) => e.kind === "tool"), failed = tools.filter((e) => e.status === "failed").length;
        const added = tools.reduce((n, e) => n + e.diffs.reduce((m, d) => m + d.added, 0), 0), removed = tools.reduce((n, e) => n + e.diffs.reduce((m, d) => m + d.removed, 0), 0);
        out.push({ key: id, make: () => this.column(h_flex().id(id).h(26).gap(7).items_center().cursor_pointer().text_size(12.5).text_color(t.muted).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.open.set(id, !open); cx.notify(); })
          .child(glyph(open ? "down" : "right", 11, t.dim))
          .child(end ? `Worked for ${duration(end.took)}` : "Work")
          .child(div().text_color(t.dim).child(`${tools.length} tool${tools.length === 1 ? "" : "s"}`))
          .when(failed > 0, (e) => e.child(div().text_color(t.blocked).child(`${failed} failed`)))
          .when(added + removed > 0, (e) => e.child(div().text_color(swatch("jasmine")).child(`+${added}`)).child(div().text_color(swatch("coral")).child(`−${removed}`)))) });
        for (const e of grouped(work.filter((x) => open || ["plan", "note", "agent"].includes(x.kind)))) out.push(row(e, false));
        const pages = open ? [] : [...new Set(tools.flatMap((e) => e.diffs.map((d) => d.path)).filter(isHtml))];
        if (pages.length) out.push({ key: `${id}-pages`, make: () => this.column(h_flex().flex_wrap().gap(6).children(pages.slice(0, 6).map((p, n) => this.preview(t, `${id}-page-${n}`, p)))) });
        for (const e of grouped(turn.slice(last + 1))) if (e.kind !== "end") add(e, false);
      }
      if (end) out.push({ key: `end-${end.id}`, make: () => this.foot(t, turn, end) });
      shown = [...out, ...shown];
    }
    if (i === 0 && shown.length <= this.shown) return shown;
    return [{ key: "earlier", make: () => this.column(div().id("earlier").self_center().px(12).py(5).rounded(8).cursor_pointer().text_size(12).text_color(t.muted).bg(t.surface).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.shown += SHOWN * 2; cx.notify(); }).child("Show earlier messages")) }, ...shown.slice(-this.shown)];
  }

  welcome(t, h) {
    const failed = h?.state === "failed";
    const small = this.width < 460 || (this.room?.h ?? 700) < 420;
    return this.column(v_flex().w_full().mt(small ? 0 : 40).p(small ? 14 : 24).gap(small ? 8 : 16).rounded(16).bg(t.surface).border_1().border_color(t.border)
      .child(h_flex().gap(16).items_center().child(mark(t, this.agent, small ? 26 : 44))
        .child(v_flex().min_w(0).child(div().text_size(small ? 15 : 20).font_semibold().child(this.agent.name)).child(div().truncate().text_size(12).text_color(t.dim).child(this.machine ? `${this.machine} · ${this.cwd}` : this.cwd))))
      .child(h_flex().gap(8).items_center().text_size(12.5).text_color(t.muted)
        .when(!failed && h?.state !== "ready", (e) => e.child(spinner(t.accent)))
        .child(div().flex_1().min_w(0).whitespace_normal().child(failed ? "Couldn't connect" : h?.state === "ready" ? "Enter to send · Shift+Enter for a new line · ↑↓ earlier messages · / commands · @ files · drop or paste a picture" : h?.loading ? "Loading the past chat…" : "Connecting over ACP…")))
      .when(Boolean(h?.state === "ready" && this.recent?.length), (e) => e.child(recentList(this, t))));
  }

  user(t, e) {
    return this.column(h_flex().w_full().justify_end().child(v_flex().max_w("88%").min_w(0).px(14).py(9).gap(6).rounded(16).bg(t.raised)
      .when(Boolean(e.text), (el) => el.child(this.text(t, `user-${e.id}`, readable(e.text), { width: this.textWidth(0.88) - 28 })))
      .when(Boolean(e.attachments?.length), (el) => el.child(h_flex().flex_wrap().gap(6).children(e.attachments.map((a, i) => this.attachment(t, `att-${e.id}-${i}`, a)))))),
    // What the person wrote: to copy, or to write again.
    e.text && h_flex().w_full().h(20).gap(2).justify_end().items_center().child(this.copyButton(t, `copy-user-${e.id}`, e.text, "Copy my message"))
      .child(div().id(`again-${e.id}`).p(3).rounded(5).cursor_pointer().tooltip("Put back in the composer").hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { this.input.set_value([this.input.value(), e.text].filter((s) => s.trim()).join("\n")); this.input.focus(); cx.notify(); }).child(glyph("edit", 12, t.dim)))
      .when(Boolean(e.cursor && this.head?.state === "ready"), (el) => el.child(h_flex().id(`back-${e.id}`).p(3).gap(4).items_center().rounded(5).cursor_pointer().text_size(11).text_color(t.blocked).hover((s) => s.bg(t.hover))
        .tooltip("Go back to before this message. It and all that followed leave the chat; files stay as they are now").on_click((_e, cx) => this.goBack(cx, e))
        .child(glyph("history", 12, this.sure === e.id ? t.blocked : t.dim)).when(this.sure === e.id, (b) => b.child("Go back here?")))));
  }

  /** Pictures at most `w` by `h`; a click shows the file. */
  pictures(id, list, w = 340, h = 220) {
    return h_flex().flex_wrap().gap(8).children(list.map((p, i) => {
      const k = Math.min(1, w / p.w, h / p.h);
      return div().id(`${id}-pic-${i}`).flex_none().rounded(8).overflow_hidden().cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); this.file(`${appHome()}/${p.path}`); })
        .child(image(p.path).w(Math.max(1, p.w * k)).h(Math.max(1, p.h * k)));
    }));
  }

  attachment(t, id, a, remove = null) {
    if (a.shot) return div().id(id).relative().tooltip(a.name).child(this.pictures(id, [a.shot], remove ? 90 : 260, remove ? 60 : 180))
      .when(Boolean(remove), (e) => e.child(div().absolute().top(2).right(2).id(`${id}-x`).p(3).rounded(8).bg(t.popover).cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); remove(cx); }).child(glyph("close", 9, t.foreground))));
    return h_flex().id(id).h(24).px(8).gap(6).items_center().max_w(260).rounded(7).bg(t.surface).border_1().border_color(t.border).text_size(11.5).tooltip(a.uri)
      .cursor_pointer().on_click((_e, cx) => this.link(a.uri, cx))
      .child(glyph("globe", 11, t.accent)).child(div().min_w(0).truncate().child(a.name))
      .when(Boolean(remove), (e) => e.child(div().id(`${id}-x`).on_click((_e, cx) => { cx.stop_propagation(); remove(cx); }).child(glyph("close", 10, t.dim))));
  }

  entry(t, e, live) {
    if (e.kind === "assistant") return this.column(this.text(t, `md-${e.id}`, readable(e.text)), proposal(this, t, e));
    if (e.kind === "user") return this.user(t, e);
    if (e.kind === "thought") return this.thought(t, e, live);
    if (e.kind === "tool") return this.tool(t, e);
    if (e.kind === "agents") return this.column(agentsCard(this, t, e.list, e.id));
    if (e.kind === "plan") return this.plan(t, e);
    if (e.kind === "picture") return this.column(this.pictures(`entry-${e.id}`, e.images, 520, 400));
    return this.column(div().px(12).py(8).rounded(10).bg(t.surface).text_size(12.5).whitespace_normal().text_color(e.tone === "error" ? t.blocked : t.muted).child(e.text ?? ""));
  }

  thought(t, e, live) {
    const id = `thought-${e.id}`, open = this.open.get(id) ?? false;
    const now = live && [...this.entries.keys()].at(-1) === e.id;
    const line = e.text.trim().split("\n").filter(Boolean).at(-1)?.replace(/[*_`#]/g, "") ?? "";
    return this.column(h_flex().id(id).h(24).gap(7).items_center().cursor_pointer().text_size(12.5).text_color(t.dim).hover((s) => s.text_color(t.muted))
      .on_click((_e, cx) => { this.open.set(id, !open); cx.notify(); })
      .child(now ? spinner(t.accent) : glyph("think", 12, t.dim)).child(div().flex_none().child(now ? "Thinking" : "Thought")).child(div().flex_1().min_w(0).truncate().child(open ? "" : line)),
    open && div().pl(19).text_color(t.muted).child(this.text(t, `think-${e.id}`, e.text, { size: 12.5, color: t.muted, width: this.textWidth() - 19 })));
  }

  preview(t, id, path) {
    return h_flex().id(id).h(28).px(10).gap(7).items_center().rounded(8).cursor_pointer().text_size(12).bg(tint(t.accent, "1c")).text_color(t.accent).hover((s) => s.opacity(0.8))
      .tooltip(path).on_click((_e, cx) => { cx.stop_propagation(); this.file(path); }).child(glyph("globe", 12, t.accent)).child(`Open ${baseName(path)}`);
  }

  tool(t, e) { return this.column(this.toolRow(t, e)); }

  toolRow(t, e) {
    const id = `tool-${e.id}`, open = this.open.get(id) ?? false;
    const running = e.status === "pending" || e.status === "in_progress", failed = e.status === "failed" || e.exit > 0;
    const color = failed ? t.blocked : t.muted, body = e.diffs.length > 0 || Boolean(e.output) || e.title.includes("\n");
    const page = [...e.diffs.map((d) => d.path), ...e.files.map((f) => f.path)].find(isHtml);
    const added = e.diffs.reduce((n, d) => n + d.added, 0), removed = e.diffs.reduce((n, d) => n + d.removed, 0);
    const title = e.title === "Wait for agent activity" ? "Waiting for an agent" : e.title.split("\n")[0].replaceAll(this.cwd.replaceAll("\\", "/") + "/", "").replaceAll(this.cwd + "\\", "").replace(/^`|`$/g, "");
    return v_flex().w_full().rounded(10).border_1().border_color(open ? t.border : "#00000000").bg(open ? t.surface : "#00000000")
      .child(h_flex().id(id).h(28).px(open ? 10 : 0).gap(8).items_center().text_size(12.5).when(body, (el) => el.cursor_pointer().on_click((_e, cx) => { this.open.set(id, !open); cx.notify(); }))
        .child(running ? spinner(t.working) : glyph(TOOL_ICON[e.tool] ?? "tool", 13, color))
        .child(div().min_w(0).truncate().text_color(color).when(e.tool === "execute", (el) => el.font_family(mono()).text_size(12)).child(title))
        .when(added + removed > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(swatch("jasmine")).child(`+${added}`)).child(div().flex_none().text_size(11.5).text_color(swatch("coral")).child(`−${removed}`)))
        .when(failed, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.blocked).child(e.exit ? `Exit ${e.exit}` : "Failed")))
        .when(e.status === "cancelled", (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child("Cancelled")))
        .when(body, (el) => el.child(glyph(open ? "down" : "right", 10, t.dim)))
        .child(div().flex_1())
        .when(Boolean(page && !running), (el) => el.child(div().flex_none().id(`${id}-page`).px(8).py(2).rounded(6).cursor_pointer().text_size(11.5).text_color(t.accent).bg(tint(t.accent, "1c"))
          .on_click((_e, cx) => { cx.stop_propagation(); this.file(page); }).child("Open"))))
      .when(Boolean(e.images?.length), (el) => el.child(div().px(open ? 10 : 21).pb(8).child(this.pictures(id, e.images))))
      .when(open, (el) => el.child(v_flex().id(`${id}-body`).w_full().max_h(340).overflow_y_scrollbar().px(10).pb(10).gap(8).font_family(mono()).text_size(11.5).line_height(1.5)
        .children(e.diffs.map((d) => this.diff(t, d)))
        .when(e.title.includes("\n"), (b) => b.child(this.lines(t, e.title, t.muted)))
        .when(Boolean(e.output), (b) => b.child(this.lines(t, e.output, t.muted)))));
  }

  lines(t, text, color) {
    const all = text.split("\n");
    return v_flex().w_full().text_color(color).children(all.slice(0, 200).map((s) => div().w_full().whitespace_normal().min_h(17).child(s || " ")))
      .when(all.length > 200, (e) => e.child(div().text_color(t.dim).child(`… ${all.length - 200} more lines`)));
  }

  diff(t, d) {
    const paint = { "+": [swatch("jasmine"), tint(swatch("jasmine"), "1a")], "-": [swatch("coral"), tint(swatch("coral"), "1a")], " ": [t.muted, "#00000000"] };
    return v_flex().w_full().gap(4).child(div().truncate().text_color(t.dim).child(d.path))
      .child(v_flex().w_full().rounded(6).overflow_hidden().children(d.lines.map((l) => h_flex().w_full().px(6).gap(8).bg(paint[l.t][1]).text_color(paint[l.t][0])
        .child(div().w(8).flex_none().child(l.t)).child(div().flex_1().min_w(0).whitespace_normal().child(l.s || " "))))
        .when(d.more > 0, (e) => e.child(div().px(6).text_color(t.dim).child(`… ${d.more} more lines`))));
  }

  plan(t, e) {
    const done = e.items.filter((i) => i.status === "completed").length;
    return this.column(v_flex().w_full().p(12).gap(6).rounded(12).bg(t.surface).border_1().border_color(t.border).text_size(12.5)
      .child(div().text_size(12).text_color(t.dim).child(`Plan ${done}/${e.items.length}`))
      .children(e.items.map((i) => h_flex().gap(8).items_start()
        .child(div().h(19).flex().flex_none().items_center().child(i.status === "completed" ? glyph("check", 12, t.done) : i.status === "in_progress" ? spinner(t.accent) : div().size(12).rounded(6).border_1().border_color(t.dim)))
        .child(div().flex_1().min_w(0).whitespace_normal().text_color(i.status === "in_progress" ? t.foreground : i.status === "completed" ? t.dim : t.muted).child(i.text)))));
  }

  foot(t, turn, end) {
    const reply = turn.filter((e) => e.kind === "assistant").map((e) => e.text).join("\n\n");
    const why = { cancelled: "Stopped", stopped: "The agent ended", error: "Error", max_tokens: "Reached the token limit", refusal: "Refused" }[end.reason];
    return this.column(h_flex().h(22).gap(8).items_center().text_size(11.5).text_color(t.dim)
      .child(duration(end.took)).when(Boolean(why), (e) => e.child(div().text_color(t.blocked).child(why)))
      .when(Boolean(reply), (e) => e.child(this.copyButton(t, `copy-${end.id}`, reply, "Copy answer"))));
  }

  // ---- the dock: what needs an answer, the queue, the working row, the composer

  dock(t, h, cx) {
    const value = this.input.value(), found = this.commands(value), working = h?.state === "working";
    const ready = Boolean(value.trim() || h?.attachments.length);
    const parts = [];
    if (this.offline || this.problem) parts.push(this.card(t, t.blocked, div().whitespace_normal().child(this.offline ? `Lost the bridge, reconnecting: ${this.offline}` : this.problem)));
    if (this.need) parts.push(needs(t, this, this.need, "LaTeX math", (cx) => { this.need = null; this.draw(cx, [...this.entries.values()]); }));
    if (h?.state === "failed") parts.push(this.failed(t, h));
    for (const p of (h?.permissions ?? []).slice(0, 1)) parts.push(p.form ? askCard(this, t, p, h.permissions.length) : this.permission(t, p, h.permissions.length));
    (h?.queue ?? []).forEach((q) => parts.push(h_flex().px(14).h(28).gap(8).items_center().rounded(9).bg(t.surface).text_size(12).text_color(t.muted)
      .child(div().flex_none().text_color(t.dim).child(q.sending ? "Sending" : q.held ? "Held" : "Queued")).child(div().flex_1().min_w(0).truncate().child(q.text || "Attachment"))
      .when(!q.sending, (e) => e
        .when(working || q.held, (e) => e.child(iconButton(t, `now-${q.id}`, "send", !working ? "Send" : h.canSteer && !q.text.startsWith("/") ? "Send now (Ctrl+Enter)" : "Stop and send now (Ctrl+Enter)", (cx) => this.ask(cx, "sendNow", { id: q.id }))))
        .child(iconButton(t, `unqueue-${q.id}`, "edit", "Edit again (↑ in an empty composer)", (cx) => this.takeBack(q.id, cx)))
        .child(iconButton(t, `drop-${q.id}`, "close", "Remove", (cx) => this.ask(cx, "unqueue", { id: q.id, drop: true }))))));
    if (h?.held > 0) parts.push(h_flex().px(14).h(30).gap(8).items_center().rounded(9).bg(tint(t.working, "16")).text_size(12).text_color(t.muted)
      .child(div().flex_1().min_w(0).truncate().child(`Held because you stopped: ${h.held}`))
      .child(button(t, "held-go", "Send", (cx) => this.ask(cx, "release")).h(22)).child(button(t, "held-drop", "Discard", (cx) => this.ask(cx, "release", { drop: true })).h(22)));
    const aside = asideCard(this, t);
    if (aside) parts.push(aside);
    parts.push(...activityRows(this, t));
    const running = runningAgents(this), agents = agentsOf(this).length;
    if (working || running) parts.push(h_flex().px(14).h(22).gap(8).items_center().text_size(12).text_color(t.muted).child(spinner(t.working))
      .child(h.stopping ? "Stopping… press again to force it" : h.permissions.length ? (h.permissions[0].form ? "Waiting for your answer" : "Waiting for approval") : working ? "Working" : "Agents working in the background")
      .when(working && Boolean(h.turnStarted), (e) => e.child(div().text_color(t.dim).child(duration(Date.now() - (this.skew ?? 0) - h.turnStarted))))
      .when(running > 0, (e) => e.child(h_flex().id("agents-chip").h(22).px(8).gap(6).items_center().rounded(7).cursor_pointer().bg(tint(t.working, "1c")).text_color(t.working).text_size(11.5).hover((s) => s.opacity(0.8))
        .tooltip("Show agents").on_click((_e, cx) => { this.menu = this.menu === "agents" ? null : "agents"; cx.notify(); })
        .child(glyph("agents", 12, t.working)).child(`Agents ${running} / ${agents} running`))));
    if (this.menu) parts.push(this.options(t, h));
    else if (mentions(this).length) parts.push(this.list(t, mentions(this).map((path, i) => ({ id: `file-${i}`, name: baseName(path), note: path, on: i === this.picked, pick: (cx) => { mention(this, cx, path); this.input.focus(); } }))));
    else if (found.length) parts.push(this.list(t, found.map((c, i) => ({ id: c.name, name: `/${c.name}`, note: c.description, on: i === this.picked, pick: (cx) => { this.write(`/${c.name} `, cx); this.input.focus(); } }))));
    parts.push(this.composer(t, h, working, ready));
    return h_flex().w_full().flex_none().justify_center().px(12).pb(10).pt(4).child(v_flex().w_full().max_w(784).min_w(0).gap(6).children(parts.filter(Boolean)));
  }

  card(t, color, ...children) {
    return v_flex().w_full().p(12).gap(10).rounded(14).bg(t.popover).border_1().border_color(tint(color, "80")).text_size(12.5).children(children.filter(Boolean));
  }

  failed(t, h) {
    return this.card(t, t.blocked, div().whitespace_normal().max_h(120).overflow_hidden().child(h.error ?? "The agent stopped"),
      h_flex().gap(8).when(h.need === "agent", (e) => e.child(this.setting ? h_flex().gap(7).items_center().text_color(t.muted).child(spinner(t.accent)).child(`Installing on ${this.machine}…`) : button(t, "setup", `Install on ${this.machine}`, (cx) => this.setup(cx), { primary: true })))
        .when(Boolean(h.login), (e) => e.child(button(t, "login", "Sign in from a terminal", () => run("terminal.open", { argv: h.login, folder: this.cwd, place: "down" }), { primary: true, iconName: "terminal" })))
        .child(button(t, "restart", "Restart", (cx) => this.ask(cx, "restart"), { iconName: "reload" }))
        .when(Boolean(h.unopened), (e) => e.child(button(t, "fresh", "New chat", (cx) => startNew(this, cx), { iconName: "plus" }))));
  }

  /** Puts the agent's adapter on the chat's computer (npm, in the person's own folder there). */
  setup(cx) {
    this.setting = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await api("setup", { key: this.key }); this.problem = null; } catch (e) { this.problem = e.message; }
      this.setting = false;
      cx.notify();
    });
  }

  permission(t, p, count) {
    return this.card(t, t.blocked,
      h_flex().gap(8).items_center().child(div().font_medium().child("Needs your approval")).when(Boolean(p.by), (e) => e.child(h_flex().min_w(0).gap(5).items_center().text_color(t.muted).child(glyph("agents", 12, t.muted)).child(div().min_w(0).truncate().child(p.by)))).when(count > 1, (e) => e.child(div().text_color(t.dim).child(`+${count - 1} more`))),
      v_flex().id(`perm-${p.id}`).max_h(180).overflow_y_scrollbar().px(10).py(8).rounded(8).bg(t.background).font_family(mono()).text_size(11.5).line_height(1.5)
        .child(this.lines(t, p.title, t.foreground)).when(Boolean(p.detail && p.detail !== p.title), (e) => e.child(this.lines(t, p.detail, t.dim))),
      h_flex().flex_wrap().gap(8).children(p.options.map((o, i) => button(t, `opt-${p.id}-${i}`, o.name, (cx) => this.ask(cx, "answer", { id: p.id, option: o.id }),
        { primary: o.kind === "allow_once", danger: /^reject/.test(o.kind) }))));
  }

  list(t, items, empty = "") {
    return v_flex().id("menu").w_full().max_h(280).p(5).gap(1).overflow_y_scrollbar().rounded(12).bg(t.popover).border_1().border_color(t.border)
      .children(items.map((o) => o.head ? div().flex_none().px(9).pt(6).pb(2).text_size(10.5).font_medium().text_color(t.dim).child(o.head) : h_flex().id(`item-${o.id}`).min_h(28).px(9).py(4).gap(10).items_center().flex_none().rounded(8).cursor_pointer().bg(o.on ? t.selected : "#00000000").hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => o.pick(cx))
        .child(div().min_w(0).max_w(300).when(!o.note, (e) => e.flex_1()).truncate().text_size(12.5).child(o.name)).when(Boolean(o.note), (e) => e.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(o.note)))
        .when(Boolean(o.check), (e) => e.child(glyph("check", 12, t.accent)))))
      .when(!items.length, (e) => e.child(div().px(9).py(6).text_size(12).text_color(t.dim).child(empty)));
  }

  options(t, h) {
    if (this.menu === "beside") {
      const others = elsewhere().length;
      return this.list(t, [...forChat(this.machine).map((a) => ({ id: a.id, name: a.name, note: `New chat in ${baseName(this.cwd)}`, pick: (cx) => { this.menu = null; cx.notify(); openChat(a.id, "grid", this); } })),
        { id: "terminal", name: "Terminal", note: "New terminal beside this", pick: (cx) => { this.menu = null; cx.notify(); openTerminal("grid"); } },
        { id: "page", name: "PDF · HTML", note: "Choose a file to open beside this", pick: (cx) => { this.menu = null; cx.notify(); cx.spawn(async (cx) => { try { await pickPages("grid", this.key); } catch (e) { this.problem = e.message; cx.notify(); } }); } },
        ...(others ? [{ id: "gather", name: "Gather chats from other tabs", note: `${others}`, pick: (cx) => { this.menu = null; cx.notify(); gather(); } }] : [])]);
    }
    if (this.menu === "find") return findPanel(this, t);
    if (this.menu === "history") {
      return picker(this, t);
    }
    if (this.menu === "agents") return agentsPanel(this, t);
    const list = this.menu === "all" ? h.config.filter((o) => o.options.length > 1) : this.menu === "more" ? h.config.filter((o) => !["model", "thought_level", "mode"].includes(o.category)) : h.config.filter((o) => o.id === this.menu);
    return this.list(t, list.flatMap((o) => [...(list.length > 1 || ["more", "all"].includes(this.menu) ? [{ id: `head-${o.id}`, head: o.name }] : []), ...o.options.map((v) => ({ id: `${o.id}-${v.value}`, name: v.name, note: v.description, check: v.value === o.value,
      pick: (cx) => { this.menu = null; if (v.value !== o.value) this.ask(cx, "config", { id: o.id, value: v.value }); cx.notify(); } }))]), "No settings");
  }

  composer(t, h, working, ready) {
    const usage = h?.usage?.size ? h.usage : null, share = usage ? Math.min(1, usage.used / usage.size) : 0;
    const flip = (id) => (cx) => { this.menu = this.menu === id ? null : id; cx.notify(); };
    const now = (c) => h?.config.find((o) => o.category === c && o.options.length > 1);
    const name = (o) => o.options.find((v) => v.value === o.value)?.name ?? o.value;
    const more = (h?.config ?? []).some((o) => !["model", "thought_level", "mode"].includes(o.category));
    const quota = h?.quota?.length ? h.quota.reduce((a, b) => (b.used > a.used ? b : a)) : null;
    const wide = this.width > 520;
    // Where the model, effort and mode can't be read beside each other they go into one menu, and the model stays if it fits.
    const picks = ["model", "thought_level", "mode"].map(now).filter(Boolean), chipWide = (o) => Math.min(190, 30 + name(o).length * 7), left = this.width - 2 * this.edge() - 16 - 30 - 34 - (working ? 28 : 0) - (wide ? 150 : 0);
    const packed = picks.reduce((a, o) => a + chipWide(o) + 2, 0) > left, shown = packed ? picks.slice(0, 1).filter((o) => chipWide(o) <= left - 30) : picks;
    const side = btwOf(this.input.value()) != null, hue = side ? btwColor(t) : t.accent;
    return v_flex().w_full().rounded(16).bg(t.surface).border_1().border_color(this.typing || side ? tint(hue, "99") : t.border).shadow_md().overflow_hidden()
      // The context window, as a hairline along the top edge.
      .child(div().mx(16).h(2).rounded(1).flex_none().bg(t.border).child(div().h(2).w(`${(share * 100).toFixed(1)}%`).bg(share > 0.85 ? t.blocked : t.accent)))
      .when(Boolean(h?.attachments.length), (e) => e.child(h_flex().flex_wrap().gap(6).px(12).pt(10).children(h.attachments.map((a, i) => this.attachment(t, `draft-${i}`, a, (cx) => this.ask(cx, "detach", { index: i }))))))
      .child(div().w_full().px(14).pt(10).pb(4).key_context(this.keysDrawn = context(this.keysNow()))
        .on_action("tern.up", (_e, cx) => this.arrow(-1, cx)).on_action("tern.down", (_e, cx) => this.arrow(1, cx))
        .on_action("tern.escape", (_e, cx) => this.escape(cx)).on_action("tern.tab", (_e, cx) => this.tab(cx))
        .on_key_up((_e, cx) => this.moved(cx)).on_mouse_up("left", (_e, cx) => this.moved(cx))
        .child(Textarea.new(this.input).w_full().text_size(13.5).text_color(t.foreground)))
      .child(h_flex().w_full().h(38).px(8).gap(2).items_center()
        .child(h_flex().flex_1().min_w(0).gap(2).items_center().overflow_hidden()
          .child(iconButton(t, "attach", "clip", "Attach pictures or files", (cx) => chooseFiles(this, cx)))
          .children(shown.map((o) => chip(t, `chip-${o.id}`, name(o), flip(o.id), { on: this.menu === o.id, tip: o.name }).min_w(0)))
          .when(packed && picks.length > 0, (e) => e.child(iconButton(t, "chip-all", "mod", picks.map((o) => `${o.name}: ${name(o)}`).join("\n"), flip("all"), { on: this.menu === "all" })))
          .when(more && wide, (e) => e.child(chip(t, "chip-more", "Settings", flip("more"), { on: this.menu === "more", tip: "Agent settings" })))
          .when(Boolean(h?.canBtw && this.width > 380 && !packed), (e) => e.child(chip(t, "chip-btw", "BTW", (cx) => {
            const text = this.input.value(), q = btwOf(text);
            this.input.set_value(q == null ? `/btw ${text}` : q);
            this.input.focus();
            cx.notify();
          }, { on: side, chevron: false, tip: "Side question: ask without stopping the work (/btw)" }))))
        .when(Boolean(wide && quota), (e) => e.child(div().px(6).text_size(11).text_color(quota.used > 85 ? t.blocked : t.dim).tooltip(h.quota.map((q) => `${q.label}: ${Math.round(q.used)}%`).join("\n")).id("quota").child(`Limit ${Math.round(quota.used)}%`)))
        .when(Boolean(wide && usage), (e) => e.child(div().id("context").px(6).text_size(11).text_color(t.dim).tooltip(`Context ${compact(usage.used)} / ${compact(usage.size)}${usage.cost ? `\nCost $${usage.cost.amount.toFixed(2)}` : ""}`).child(`${compact(usage.used)} / ${compact(usage.size)}`)))
        .when(working, (e) => e.child(iconButton(t, "stop", "stop", h.stopping ? "Force stop" : "Stop (Esc)", (cx) => this.stop(cx), { color: t.blocked, on: Boolean(h.stopping) })))
        .child(div().id("send").size(28).ml(4).flex().flex_none().items_center().justify_center().rounded(14).tooltip(side ? "Send side question (Enter)" : working ? (h.canSteer ? "Queue (Enter): goes in when the running tool ends · Send now (Ctrl+Enter)" : "Queue (Enter): goes in when the turn ends · Stop and send now (Ctrl+Enter)") : "Send (Enter)")
          .bg(ready ? hue : t.raised).when(ready, (e) => e.cursor_pointer().hover((s) => s.opacity(0.85)).on_click((_e, cx) => this.submit(cx)))
          .child(glyph("send", 15, ready ? t.accent_foreground : t.dim))));
  }
}
