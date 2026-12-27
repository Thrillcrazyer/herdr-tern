// The sidebar's Agents list: Herdr's own shows only terminals whose program reports a status, so this one,
// in its place, has those (with their helpers), Tern's chats, and the pages and PDFs that are open.
import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, focused, layoutOptions, nextCommand, openOverlay, panes, run, setAgentOrder, setShared, shared, spaces, terminals, settings, window as win } from "herdr";
import { agentOf, baseName, openChats, openPages, otherMode, reap, unstick } from "./api.js";
import { openBot } from "./bots.js";
import { helpers, refocus } from "./helpers.js";
import { gather as readMeters } from "./meters.js";
import { grown, herd, herdy } from "./herd.js";
import { openSearch } from "./search.js";
import { hue } from "./spaces.js";
import { follow, go } from "./trail.js";
import { glyph, iconButton, mark, sideTheme, spinner, tint } from "./ui.js";

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
const SECTIONS = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle", page: "Documents" };
const UNREAD = { terminal: "agents.unread", chat: "tern.unread" };
const CHAT = { blocked: "blocked", failed: "blocked", working: "working", starting: "working" };
const rank = (s) => RANK[s] ?? 0;
const most = (list) => list.reduce((top, s) => (rank(s) > rank(top) ? s : top), null);
const bySpace = () => shared("agents.sort") === "grouped"; // the choice Herdr's own list keeps
const kept = (name) => { try { const v = JSON.parse(localStorage.getItem(name) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
const age = (ms) => { const m = Math.floor(ms / 60000); return m < 1 ? "<1m" : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`; };
// Agents put a spinner or a mark before their title.
const clean = (s) => String(s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").trim();

// A shell's own title, "root@host: ~" or the path of a program, says nothing of the work: its Space's name does.
const bare = (s) => /^[a-z]:[\\/]/i.test(s) || /^[\w.-]+@[\w.-]+(:|$)/.test(s);

function picture(t, p, size, status) {
  if (!p?.icon) return glyph("terminal", size, t.muted);
  if (herdy(p.icon)) return herd(herdy(p.icon), size, status, t.foreground);
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(t.foreground) : image(p.icon).size(size).flex_none();
}

function sign(t, status, failed = false) {
  if (status === "blocked") return div().flex_none().px(6).rounded(5).bg(tint(t.blocked, "26")).text_size(10.5).font_semibold().text_color(t.blocked).child(failed ? "Stopped" : "Check");
  const slot = h_flex().w(14).flex_none().justify_center().items_center();
  if (status === "working") return slot.child(spinner(t.working, 12));
  if (status === "done") return slot.child(div().size(7).rounded(4).bg(t.done));
  return status === "idle" ? slot.child(div().size(7).rounded(4).border(1.5).border_color(t.idle ?? t.dim)) : slot;
}

export class RosterView {
  constructor(_p, cx) {
    this.width = 268;
    this.folded = new Set(localStorage.getItem("roster.idle") === "folded" ? ["idle"] : []);
    this.since = kept("roster.since"); // id -> {s: status, at, done}: chats don't say when they changed
    if (checking()) return;
    cx.timer.every(30_000, (cx) => { if (win()?.visible) cx.notify(); });
    // This list is always on screen, so the layout's background work runs from here.
    cx.timer.every(700, () => { unstick(); helpers(); reap(); });
    cx.timer.every(40, () => refocus());
    cx.timer.every(2000, () => readMeters()); // the Resource panel's graphs go on while it is closed
    cx.spawn(async () => { for (;;) { const c = await nextCommand(); if (c === "mode") otherMode(); else if (c === "bots") openBot(); else if (c === "search") openSearch(); else if (c === "back") go(-1); else if (c === "forward") go(1); } });
  }

  /** Idle agents marked unread are drawn as done until they're looked at again. A terminal's mark is the
   *  Power Tools mod's own (`mark-agents-unread`), for layouts with it; that mod drops marks it doesn't know, so chats have others. */
  unread(items) {
    for (const [kind, key] of Object.entries(UNREAD)) {
      const next = { ...(shared(key) ?? {}) };
      let dirty = false;
      for (const x of items) {
        const m = x.kind === kind ? next[x.id] : null;
        if (!m) continue;
        if (x.status !== "idle" || (m.left && x.focused)) { delete next[x.id]; dirty = true; continue; }
        if (!m.left && !x.focused) { next[x.id] = { left: true }; dirty = true; }
        x.status = "done"; x.unread = true;
      }
      if (dirty && !checking()) setShared(key, next);
    }
  }

  mark(x) {
    const key = UNREAD[x.kind], { [x.id]: was, ...others } = shared(key) ?? {};
    if (was) setShared(key, others);
    else if (x.status === "idle") setShared(key, { ...others, [x.id]: { left: false } });
  }

  /** A chat that ended its turn while nobody looked is done until someone does. */
  settle(items) {
    const now = Date.now();
    let dirty = false;
    for (const x of items) {
      const was = this.since[x.id];
      if (was?.s !== x.status) { this.since[x.id] = { s: x.status, at: now, done: x.kind === "chat" && was?.s === "working" && x.status === "idle" }; dirty = true; }
      const mine = this.since[x.id];
      if (mine.done && x.focused) { mine.done = false; dirty = true; }
      x.at = mine.at;
      if (mine.done) x.status = "done";
    }
    if (!dirty || checking()) return;
    const here = new Set(items.map((x) => x.id));
    for (const id of Object.keys(this.since)) if (!here.has(id) && now - this.since[id].at > 864e5) delete this.since[id];
    localStorage.setItem("roster.since", JSON.stringify(this.since));
  }

  items() {
    const all = panes(), at = new Map(all.map((p) => [p.pane, p])), here = focused()?.pane, pins = shared("tern.pins") ?? {};
    const home = new Map(spaces().flatMap((s) => s.tabs.map((x) => [x.id, s])));
    const called = (a, { where }) => { const s = clean(a.title); return a.pane_name || (bare(s) && where) || s || a.program?.name || a.address; };
    const place = (pane) => { const s = home.get(at.get(pane)?.tab); return { space: s?.id ?? "", where: s?.name ?? "" }; };
    const live = terminals().filter((k) => k.state === "live" && k.parent), list = agents(), own = new Map(list.map((a) => [a.address, a]));
    const under = (parent, depth = 0) => (depth > 6 ? [] : live.filter((k) => k.parent === parent).flatMap((k) => [
      { address: k.address, name: k.name || k.template || k.program?.name || k.address, program: k.program, depth, status: own.get(k.address)?.status ?? (k.status === "error" ? "blocked" : k.status === "done" ? "idle" : k.status), pane: own.get(k.address)?.pane },
      ...under(k.address, depth + 1)]));
    const helpers = new Map(list.map((a) => [a.address, under(a.address)])), nested = new Set([...helpers.values()].flat().map((k) => k.address));
    const items = [
      ...list.filter((a) => a.pinned || !nested.has(a.address)).map((a) => ({ id: a.address, kind: "terminal", pane: a.pane, title: called(a, place(a.pane)), ...place(a.pane), status: a.status, pinned: a.pinned, focused: a.focused, program: a.program, helpers: helpers.get(a.address), order: a.seq })),
      ...openChats(all).map((c) => ({ id: c.key, kind: "chat", pane: c.pane, title: c.title || agentOf(c.agent).name, ...place(c.pane), folder: baseName(c.cwd), status: CHAT[c.state] ?? "idle", failed: c.state === "failed", pinned: pins[c.key] === true, focused: c.pane === here, agent: agentOf(c.agent), count: c.agents, helpers: [], order: c.opened })),
    ];
    this.settle(items);
    this.unread(items);
    const pages = openPages(all).map((p) => ({ id: p.key, kind: "page", pane: p.pane, title: p.title || "Documents", ...place(p.pane), pinned: pins[p.key] === true, focused: p.pane === here, pdf: p.pdf, helpers: [], status: null }));
    // "Hide names" (Power Tools), for a screenshot: only what kind of agent it is.
    if (shared("names.hidden") === true) for (const x of [...items, ...pages]) Object.assign(x, { title: x.kind === "chat" ? x.agent.name : x.kind === "page" ? "Document" : x.program?.name || "agent", where: "", folder: "", helpers: x.helpers.map((k) => ({ ...k, name: k.program?.name || "agent" })) });
    return { items, pages };
  }

  /** The list as it is (shell.js): kept, so that a row under the pointer doesn't gather it again. */
  reads() { follow(); this.model = this.items(); return JSON.stringify([this.model, shared("agents.sort"), layoutOptions()?.helpers, spaces().map((s) => [s.id, s.active, hue(s.id)])]); }

  pin(x) {
    if (x.kind === "terminal") return run("terminal.pin", { terminal: x.id, pinned: !x.pinned });
    const { [x.id]: was, ...others } = shared("tern.pins") ?? {};
    setShared("tern.pins", was ? others : { ...others, [x.id]: true });
  }

  icon(t, x, size) {
    return x.kind === "chat" ? mark(t, x.agent, size, x.failed ? null : x.status) : x.kind === "page" ? glyph(x.pdf ? "read" : "globe", size, t.muted) : picture(t, x.program, size, x.status);
  }

  /** `under`: the section it stands in. A state its section names already isn't said again. What works, is done or waits has
   *  two lines, with its Space under its title; what is idle has one, and its Space's color. */
  row(t, x, full, under) {
    const kids = x.helpers.length, forced = x.helpers.some((k) => k.status === "blocked"), folds = kept("roster.helpers");
    const shut = !forced && (folds[x.id] ?? layoutOptions()?.helpers === "folded"), over = this.hovered === x.id;
    const what = { chat: "Chat", terminal: "Terminal", page: x.pdf ? "PDF" : "Page" }[x.kind];
    const tall = full && rank(x.status) > 1, calls = x.status === "blocked", since = x.at != null ? age(Date.now() - x.at) : null;
    const row = h_flex().id(`agent-${x.id}`).h(tall ? 44 : 30).px(8).gap(8).flex_none().items_center().rounded(7).cursor_pointer()
      .when(calls, (e) => e.bg(tint(t.blocked, "14"))).when(x.focused, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip([what, x.title, x.where, x.folder, x.unread ? "right-click: mark as read" : x.status === "idle" ? "right-click: mark as unread" : null].filter(Boolean).join(" · "))
      .on_hover((on, cx) => { if (on) this.hovered = x.id; else if (this.hovered === x.id) this.hovered = null; cx.notify(); })
      .on_click(() => run("pane.focus", { pane: x.pane })).when(x.kind !== "page", (e) => e.on_mouse_down("right", () => this.mark(x)))
      .child(h_flex().w(tall ? 26 : 18).flex_none().justify_center().when(x.status === "idle" && !x.focused && !over, (e) => e.opacity(0.6)).child(this.icon(t, x, x.kind === "page" ? 15 : !tall ? 15 : x.kind === "chat" || herdy(x.program?.icon) ? 26 : 18)))
      .child(v_flex().flex_1().min_w(0).gap(1).child(div().w_full().truncate().text_color(x.focused || rank(x.status) > 1 ? t.foreground : t.muted).when(tall, (e) => e.font_medium()).child(x.title))
        .when(tall, (e) => e.child(h_flex().w_full().gap(5).items_center().text_size(11).text_color(t.dim).when(Boolean(x.space), (e) => e.child(div().size(6).flex_none().rounded(2).bg(hue(x.space))))
          .child(div().min_w(0).truncate().child([x.where && x.where !== x.title ? x.where : null, since].filter(Boolean).join(" · "))))))
      .when(x.count > 0, (e) => e.child(h_flex().flex_none().gap(3).items_center().text_size(11).text_color(t.working).child(glyph("agents", 11, t.working)).child(String(x.count))))
      .when(kids > 0, (e) => e.child(iconButton(t, `kids-${x.id}`, shut ? "right" : "down", shut ? `Subagents: ${kids}` : "Collapse", (cx) => { localStorage.setItem("roster.helpers", JSON.stringify({ ...folds, [x.id]: !shut })); cx.notify(); }, { disabled: forced })))
      .when(over, (e) => e.child(iconButton(t, `pin-${x.id}`, x.pinned ? "minus" : "up", x.pinned ? "Unpin" : "Pin to the top", () => this.pin(x))))
      .when(!tall && !over && full && Boolean(x.space), (e) => e.child(div().size(6).flex_none().rounded(2).bg(hue(x.space)).opacity(0.7)))
      .when(!tall && !over && since != null, (e) => e.child(h_flex().w(24).flex_none().justify_end().text_size(11).text_color(t.dim).child(since)))
      .when(x.kind !== "page" && x.status !== "idle" && (x.status !== under || x.failed), (e) => e.child(sign(t, x.status, x.failed)));
    return [row, ...(shut ? [] : x.helpers.map((k) => h_flex().id(`helper-${x.id}-${k.address}`).h(26).pl(34 + k.depth * 12).pr(8).gap(8).flex_none().items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => (k.pane ? run("pane.focus", { pane: k.pane }) : run("terminal.peek", { terminal: k.address })))
      .child(picture(t, k.program, grown(13, k.status), k.status)).child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(k.name)).child(sign(t, k.status))))];
  }

  render() {
    const t = sideTheme(), { items: list, pages } = this.model ?? this.items(), items = [...list], grouped = bySpace(), state = (x) => most([x.status, ...x.helpers.map((k) => k.status)]) ?? "idle";
    const index = new Map(spaces().map((s, i) => [s.id, i]));
    items.sort((a, b) => (grouped ? (index.get(a.space) ?? 99) - (index.get(b.space) ?? 99) : rank(state(b)) - rank(state(a)) || b.at - a.at) || b.order - a.order);
    const groups = [], into = (id, label, x) => { const g = groups.find((g) => g.id === id); if (g) g.list.push(x); else groups.push({ id, label, list: [x] }); };
    for (const x of [...items, ...pages].filter((x) => x.pinned)) into("pinned", "Pinned", x);
    for (const x of items) if (!x.pinned) grouped ? into(`space-${x.space}`, x.where || "Space", x) : into(state(x), SECTIONS[state(x)], x);
    for (const x of pages) if (!x.pinned) grouped ? into(`space-${x.space}`, x.where || "Space", x) : into("page", SECTIONS.page, x);
    setAgentOrder(groups.flatMap((g) => g.list).filter((x) => x.kind === "terminal").map((x) => x.id));
    const root = v_flex().size_full().min_h(0).text_size(13).text_color(t.foreground)
      .on_size_change((s, cx) => { const w = s.width / (settings()?.zoom ?? 1); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } });
    if (this.width < 130) return root.child(v_flex().id("tern-agents").flex_1().min_h(0).py(6).gap(1).overflow_y_scrollbar().children(groups.flatMap((g) => g.list).map((x) => h_flex().flex_none().justify_center()
      .child(h_flex().id(`agent-${x.id}`).w(36).h(26).gap(3).items_center().justify_center().rounded(6).cursor_pointer().when(x.focused, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip([x.title, x.where].filter(Boolean).join(" · "))
        .on_click(() => run("pane.focus", { pane: x.pane })).child(this.icon(t, x, grown(15, x.status))).when(rank(x.status) > 1, (e) => e.child(div().size(6).flex_none().rounded(3).bg(t[x.status])))))));
    const need = items.filter((x) => state(x) === "blocked").length;
    return root
      .child(h_flex().h(30).mt(6).mx(8).px(8).gap(6).flex_none().items_center().text_size(11.5).font_medium().text_color(t.muted).child("Agents")
        .when(items.length > 0 && groups.length > 1, (e) => e.child(div().text_color(t.dim).child(String(items.length)))).when(grouped && need > 0, (e) => e.child(div().text_color(t.blocked).child(`Needs you ${need}`))).child(div().flex_1())
        .child(iconButton(t, "agents-sort", grouped ? "list" : "clock", grouped ? "Sorted by space" : "Sorted by status", () => openOverlay({ mod: "agents", kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))))
      .when(!groups.length, (e) => e.child(div().px(16).text_size(12).text_color(t.dim).whitespace_normal().child("Agents in terminals, chats and PDFs you open show up here")))
      .child(v_flex().id("tern-agents").flex_1().min_h(0).px(8).overflow_y_scrollbar().children(groups.flatMap((g) => {
        const shut = this.folded.has(g.id), top = most(g.list.map(state));
        return [h_flex().id(`agents-${g.id}`).mt(4).h(26).px(8).gap(7).flex_none().items_center().rounded(7).cursor_pointer().text_size(11.5).text_color(["blocked", "done", "working"].includes(g.id) ? t[g.id] : t.muted).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { if (shut) this.folded.delete(g.id); else this.folded.add(g.id); if (g.id === "idle") localStorage.setItem("roster.idle", shut ? "open" : "folded"); cx.notify(); })
          .when(["blocked", "done", "working"].includes(g.id), (e) => e.child(g.id === "working" ? spinner(t.working, 11) : div().size(7).flex_none().rounded(4).bg(t[g.id])))
          .when(grouped && g.id.startsWith("space-") && g.id !== "space-", (e) => e.child(div().size(7).flex_none().rounded(2).bg(hue(g.id.slice(6)))))
          .child(div().min_w(0).truncate().font_medium().child(g.label)).child(div().text_color(t.dim).child(String(g.list.length))).child(div().flex_1())
          .when(shut && grouped && rank(top) > 1, (e) => e.child(sign(t, top))).when(shut, (e) => e.child(glyph("right", 12, t.dim))),
        ...(shut ? [] : g.list.flatMap((x) => this.row(t, x, !grouped || g.id === "pinned", g.id)))];
      })));
  }
}
