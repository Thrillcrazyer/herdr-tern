// The sidebar's Spaces list: by computer, each with its color, how many agents it has and how they are, and how far its
// branch is from the remote one. A click shows it, a right click opens Herdr's own menu for it, a drag moves it.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { agents, checking, exec, layoutOptions, machines, openOverlay, panes, run, setShared, settings, shared, spaces, window as win } from "herdr";
import { openChats } from "./api.js";
import { READ } from "./gitdata.js";
import { Ground, Moves } from "./motion.js";
import { ASK, DRAG } from "./moving.js";
import { lane, spaceInk, swatch } from "./palette.js";
import { asSide } from "./shell.js";
import { iconButton, sideTheme, spinner, tint } from "./ui.js";

const AGAIN = 60_000, AT_ONCE = 4, RAIL = 130;
const RANK = { idle: 1, working: 2, done: 3, blocked: 4 };
const CHAT = { blocked: "blocked", failed: "blocked", working: "working", starting: "working" };
const EMOJI = /^\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u;

/** The color picked in its menu; without one, always the same by its id. */
export function hue(id) {
  const own = shared("space.colors")?.[id];
  if (own) return spaceInk(own);
  let n = 0;
  for (const c of String(id)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return lane(n);
}

export class SpacesView {
  constructor(_p, cx) {
    this.width = 268;
    this.git = new Map(); // "machine\0folder" -> {branch, ahead, behind, repo, linked, at}
    this.scroll = ScrollHandle.new();
    this.ground = new Ground("space-ground");
    this.moves = new Moves("space-row", { left: -12, top: 0 });
    try { this.folded = new Set(JSON.parse(localStorage.getItem("spaces.folded") ?? "[]")); } catch { this.folded = new Set(); }
    if (checking()) return;
    cx.timer.every(1000, (cx) => { if (win()?.visible) this.look(cx); });
  }

  /** The spaces as drawn. Everything of Herdr's is asked for once. */
  gather() {
    const all = panes(), list = spaces(), home = new Map(list.flatMap((s) => s.tabs.map((x) => [x.id, s.id]))), folder = new Map(), agent = new Map();
    const tabOf = new Map(all.map((p) => [p.pane, p.tab]));
    const count = (id, status) => { if (!id) return; const a = agent.get(id) ?? { n: 0, status: "idle" }; a.n++; if (RANK[status] > RANK[a.status]) a.status = status; agent.set(id, a); };
    for (const p of all) { const s = home.get(p.tab); if (s && p.cwd && p.terminal && !folder.has(s)) folder.set(s, p.cwd); }
    const judged = shared("tern.states") ?? {}; // the Agents list's (states.js)
    for (const a of agents()) count(a.space, judged[a.address] ?? a.status);
    for (const c of openChats(all)) count(home.get(tabOf.get(c.pane)), judged[c.key] ?? CHAT[c.state] ?? "idle");
    return list.map((s, i) => {
      const cwd = folder.get(s.id) || s.folder || null;
      return { id: s.id, i, name: s.name, machine: s.machine ?? null, active: s.active, cwd, key: `${s.machine ?? ""}\0${cwd}`, branch: s.branch, agents: agent.get(s.id) ?? null };
    });
  }
  reads() { this.list = this.gather(); return JSON.stringify([this.list, machines(), shared("space.colors"), layoutOptions()?.space_marks, shared(DRAG)]); }

  /** Asks git about the spaces that moved, whose branch changed or whose agents stopped, and about each now and then. */
  look(cx) {
    if (this.looking || !this.list) return;
    const now = Date.now(), away = new Set(machines().filter((m) => m.layout !== "ready").map((m) => m.name)), due = new Map();
    for (const s of this.list) {
      if (!s.cwd || away.has(s.machine) || this.folded.has(s.machine ?? "")) continue;
      const g = this.git.get(s.key), stamp = `${s.branch}\0${s.agents?.status === "working"}`;
      if (!g || g.stamp !== stamp || now - g.at > AGAIN) due.set(s.key, { ...s, stamp });
    }
    if (!due.size) return;
    this.looking = true;
    cx.spawn(async (cx) => {
      const jobs = [...due.values()], was = this.told;
      await Promise.all(Array.from({ length: Math.min(AT_ONCE, jobs.length) }, async () => { for (let s; (s = jobs.shift());) this.git.set(s.key, { ...(await this.ask(s)), stamp: s.stamp, at: Date.now() }); }));
      const used = new Set(this.list.map((s) => s.key));
      for (const k of this.git.keys()) if (!used.has(k)) this.git.delete(k);
      this.looking = false;
      this.told = JSON.stringify([...this.git].map(([k, g]) => [k, g.ahead, g.behind, g.repo, g.linked]));
      if (this.told !== was) cx.notify();
    });
  }

  async ask({ cwd, machine, key }) {
    const git = (...args) => exec("git", [...READ, ...args], { cwd, on: machine, timeout: 15_000 });
    try {
      const count = () => git("rev-list", "--left-right", "--count", "HEAD...@{upstream}"), was = this.git.get(key);
      // Which repository a folder is of stays: asked again only when git has no count to give.
      let r = was?.repo ? await count() : null, { repo, linked } = was ?? {};
      if (r?.code !== 0) {
        const at = await git("rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir");
        if (at.code !== 0) return {};
        const [all, own] = at.stdout.trim().split("\n");
        repo = `${machine ?? ""}\0${all}`; linked = all !== own; r ??= await count();
      }
      const [ahead, behind] = r.code === 0 ? r.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      return { repo, linked, ahead, behind };
    } catch { return this.git.get(key) ?? {}; } // the computer is away: what it was
  }

  /** Worktrees stand under the space of their main checkout. */
  arranged(list) {
    const info = (s) => this.git.get(s.key) ?? {}, mains = new Map();
    for (const s of list) { const g = info(s); if (g.repo && !g.linked && !mains.has(g.repo)) mains.set(g.repo, s.id); }
    const under = (s) => (info(s).linked ? mains.get(info(s).repo) : null) ?? null;
    return list.filter((s) => !under(s)).flatMap((s) => [{ ...s, ...info(s), tree: false }, ...list.filter((x) => under(x) === s.id).map((x) => ({ ...x, ...info(x), tree: true }))]);
  }

  drop(s) {
    const from = this.list.find((x) => x.id === this.held);
    this.held = this.over = null;
    if (!from || from.id === s.id) return run("space.select", { id: s.id });
    if (from.machine === s.machine) run("space.move", { id: from.id, index: s.i + 1 });
  }

  mark(t, s, size) {
    const color = hue(s.id);
    if (layoutOptions()?.space_marks !== "letter") return div().size(size - 6).flex_none().rounded(4).bg(color);
    return h_flex().size(size).flex_none().rounded(5).bg(color).items_center().justify_center().text_size(10).font_bold().text_color(t.chrome).child(EMOJI.exec(s.name)?.[0] ?? [...s.name][0]?.toUpperCase() ?? "?");
  }

  row(t, s, rail) {
    const a = s.agents, loud = RANK[a?.status] > 1, target = this.over === s.id && this.held && this.held !== s.id;
    const pane = shared(DRAG), takes = pane && (pane.machine ?? null) === s.machine; // a pane is dragged here by its header
    const tip = [s.name, s.cwd, s.branch, a && `${a.n} agent${a.n === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
    const row = h_flex().id(`space-${s.id}`).h(29).flex_none().items_center().rounded(7).cursor_pointer().tooltip(tip)
      .when(Boolean(target), (e) => e.bg(t.raised)).hover((x) => (takes ? x.bg(tint(t.accent, "30")) : x.bg(t.hover))).when((this.held === s.id && Boolean(this.over)) || Boolean(pane && !takes), (e) => e.opacity(0.5))
      .on_mouse_down("left", () => { this.held = s.id; if (shared(DRAG)) setShared(DRAG, null); })
      .on_mouse_move((e, cx) => { if (e.pressed_button !== "left") { if (this.held) { this.held = this.over = null; cx.notify(); } } else if (this.held && this.over !== s.id && (this.over || this.held !== s.id)) { this.over = s.id; cx.notify(); } })
      .on_mouse_up("left", (_e, cx) => { if (shared(DRAG)) setShared(ASK, { pane: shared(DRAG).pane, space: s.id, n: Date.now() }); else if (this.held) this.drop(s); cx.notify(); })
      .on_mouse_down("right", () => openOverlay({ mod: "sheet-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: s.id } }));
    const sign = !loud ? null : a.status === "working" ? spinner(t.working, 11) : div().size(7).flex_none().rounded(4).bg(t[a.status]);
    if (rail) return row.justify_center().gap(3).child(this.mark(t, s, 16)).when(Boolean(sign), (e) => e.child(sign));
    return row.pl(s.tree ? 24 : 8).pr(8).gap(8).child(this.mark(t, s, 16))
      .child(div().flex_1().min_w(0).truncate().text_color(s.active || loud ? t.foreground : t.muted).child(s.name))
      .when(s.ahead > 0, (e) => e.child(div().flex_none().text_size(11).text_color(swatch("jasmine")).child(`↑${s.ahead}`)))
      .when(s.behind > 0, (e) => e.child(div().flex_none().text_size(11).text_color(swatch("coral")).child(`↓${s.behind}`)))
      .when(Boolean(a), (e) => e.child(div().flex_none().text_size(11).text_color(loud ? t[a.status] : t.dim).child(String(a.n))))
      .when(Boolean(sign), (e) => e.child(sign));
  }

  render(cx) {
    const t = sideTheme(), list = this.list ?? this.gather(), rail = this.width < RAIL, known = machines(), here = list.find((s) => s.active)?.machine ?? "";
    const names = [...new Set(["", ...known.map((m) => m.name ?? ""), ...list.map((s) => s.machine ?? "")])].sort(), rows = [];
    const places = [], add = (key, high, el) => { places.push([key, y]); y += high; rows.push([key, el]); };
    let at = -1, y = 0, top = 0;
    for (const m of names) {
      const mine = list.filter((s) => (s.machine ?? "") === m), state = known.find((k) => (k.name ?? "") === m)?.layout, shut = this.folded.has(m);
      if (m && !mine.length && state !== "loading") continue;
      if (names.length > 1) add(`machine ${m}`, rows.length ? 30 : 26, h_flex().id(`machine-${m || "here"}`).h(26).mt(rows.length ? 4 : 0).px(rail ? 0 : 8).gap(7).flex_none().items_center().when(rail, (e) => e.justify_center()).rounded(7).cursor_pointer().text_size(11.5).text_color(t.dim).hover((s) => s.bg(t.hover))
        .tooltip(`${m || "This computer"}${shut ? ` · ${mine.length} folded` : ""}`)
        .on_click((_e, cx) => { if (shut) this.folded.delete(m); else this.folded.add(m); localStorage.setItem("spaces.folded", JSON.stringify([...this.folded])); cx.notify(); })
        .child(svg(`mods/workspace-chrome/${m ? "server" : "monitor"}.svg`).size(12).flex_none().text_color(t.dim))
        .when(!rail, (e) => e.child(div().flex_1().min_w(0).truncate().child(m || "This computer")).when(state === "loading", (x) => x.child(spinner(t.dim, 11))).when(state === "unavailable", (x) => x.child("Offline")).when(shut && mine.length > 0, (x) => x.child(String(mine.length)))
          .child(iconButton(t, `space-new-${m || "here"}`, "plus", `New space${m ? ` on ${m}` : ""}`, () => run("space.new", { machine: m })).size(20))));
      if (!shut) for (const s of this.arranged(mine)) { if (s.active) { at = rows.length; top = y; } add(s.id, 29, this.row(t, s, rail)); }
    }
    this.moves.look(cx, places, rail);
    // The shown space comes into view when it, or its place, is another.
    const place = `${list.find((s) => s.active)?.id} ${at}`;
    if (at >= 0 && place !== this.place) this.scroll.scroll_to_item(at + 1); // the ground is the first
    this.place = place;
    return v_flex().id("tern-spaces").size_full().min_h(0).text_size(13).text_color(t.foreground)
      .on_size_change((s, cx) => { const w = s.width / (settings()?.zoom ?? 1); if (Math.abs(w - this.width) > 1) { this.width = w; cx.notify(); } })
      .when(!rail, (e) => e.child(h_flex().h(30).mt(6).mx(8).pl(8).flex_none().items_center().text_size(11.5).font_medium().text_color(t.muted).child(div().flex_1().child("Spaces"))
        .when(names.length < 2, (x) => x.child(iconButton(t, "space-new", "plus", "New space", () => run("space.new", { machine: here }))))))
      .child(v_flex().id("tern-spaces-list").flex_1().min_h(0).px(rail ? 4 : 8).pb(4).overflow_y_scrollbar().track_scroll(this.scroll)
        .child(this.ground.draw(at >= 0 ? list.find((s) => s.active).id : null, top, 29, t.selected).left(rail ? 4 : 8).right(rail ? 4 : 8)).children(rows.map(([key, el]) => this.moves.row(key, el))));
  }
}
asSide(SpacesView);
