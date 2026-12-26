// The repository of the focused pane, drawn as Tern draws it: a commit graph with its lanes, branch chips and
// authors, an inspector for the commit or the working tree, and a file's diff (diff.js). Colors are the theme's; only the
// lanes have their own ten, as in Tern.
import { Background, div, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState, Input, InputState, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { appHome, home, readTextFile, shared, setShared, theme, settings, exec, run, focused, panes, spaces, layout, checking, window as win } from "herdr";
import { MOD, baseName, newKey, openChats, ownPane, place } from "./api.js";
import { button, glyph, iconButton, mono, spinner, tint } from "./ui.js";
import { iconFor, iconTable } from "./code.js";
import { DiffView, look as diffLook } from "./diff.js";
import { ready } from "./diffdata.js";
import * as g from "./gitdata.js";
import { colorsFor } from "./todos.js";

const DARK = ["#5b8dff", "#b98cff", "#3ecf8e", "#ff7a4d", "#35c7e6", "#f5b13d", "#ff6b9e", "#8fcf4f", "#9d86ff", "#d99a62"];
const LIGHT = ["#3d6fff", "#a86af4", "#2fae74", "#e8552d", "#16a3c4", "#d98a0b", "#e0457b", "#5b8c2a", "#7c5cff", "#b0703a"];
const ROW = 26, STEP = 17, PAD = 14, BEND = 6, MOST = 9, PAGE = 300;
const lane = (n) => (settings()?.dark === false ? LIGHT : DARK)[n % 10];
const EVERY = 3000, FAR = 9000; // between looks at the repository: here, and on another computer

const MARKS = { M: "Changed", A: "Added", D: "Deleted", U: "New, not in Git yet", "!": "Conflict" };
const look = () => ({ folded: false, ...shared("tern.git") });

const ICONS = "mods/file-explorer/icons"; // Herdr's own
let icons = null;
if (!checking()) readTextFile(`${appHome()}/${ICONS}/map.js`).then((x) => { icons = iconTable(x); }, () => {});
const fileMark = (path) => (icons ? image(`${ICONS}/${iconFor(icons, path, settings()?.dark !== false)}.svg`).size(15).flex_none() : null);

const shapes = new Map();
function shape(x1, y1, x2, y2, dashed) {
  const id = `${x1},${y1},${x2},${y2},${dashed ? 1 : 0}`;
  let p = shapes.get(id);
  if (!p) {
    // Level at the node's height, then a round corner into the other lane.
    const b = PathBuilder.stroke(2).move_to(x1, y1), r = Math.min(BEND, Math.abs(x2 - x1)), side = Math.sign(x2 - x1);
    if (x1 === x2) b.line_to(x2, y2);
    else if (y1 === 0) b.line_to(x1, y2 - r).curve_to(x1 + side * r, y2, x1, y2).line_to(x2, y2);
    else b.line_to(x2 - side * r, y1).curve_to(x2, y1 + r, x2, y1).line_to(x2, y2);
    if (dashed) b.dash_array([2.6, 2.2]);
    if (shapes.size > 3000) shapes.clear();
    shapes.set(id, p = b.build());
  }
  return p;
}

function band(from, to) {
  const id = `${from}-${to}`;
  if (!shapes.has(id)) shapes.set(id, PathBuilder.fill().add_polygon([[from, 3], [to, 3], [to, ROW - 3], [from, ROW - 3]], true).build());
  return shapes.get(id);
}

/** Whether the layout's block with this view is on screen. */
function visible(at, node = layout(), shown = true) {
  if (!node || typeof node !== "object") return false;
  const here = shown && !node.hidden;
  if (node.content?.mod === MOD && node.content?.props?.view === "git" && (node.content.props.at ?? null) === at) return here;
  return (node.children ?? []).some((c) => visible(at, c, here && (node.type !== "stack" || node.active === c.id)));
}

export class GitView {
  constructor(p, cx) {
    this.pin = p.cwd ? { cwd: p.cwd, on: p.on ?? null } : null; // a pane of its own keeps its repository
    this.pick = p.pick ?? null; // the file a pane of its own was opened for
    this.at0 = p.at ?? null; // which of the layout's blocks this is: under Files, or the panel of its own
    this.width = 360;
    this.height = 700;
    this.count = PAGE;
    this.commits = [];
    this.selected = null;
    this.message = TextareaState.new({ placeholder: "Commit message" });
    this.message.set_auto_grow(2, 8);
    this.message.on("change", (_e, cx) => cx.notify());
    this.filter = InputState.new({ placeholder: "Find a branch, or name a new one" });
    this.filter.on("change", (_e, cx) => cx.notify());
    this.filter.on("submit", (_e, cx) => { const hit = this.branches()[0]; if (hit) this.checkout(hit, cx); else this.create(cx); });
    this.file = new DiffView(this, cx);
    this.scroll = VirtualListScrollHandle.new();
    if (checking()) return;
    cx.spawn((cx) => this.look(cx));
    cx.timer.every(500, (cx) => {
      if (this.pin && !this.named) {
        const pane = ownPane();
        if (pane) { this.named = true; if (!panes().find((p) => p.pane === pane)?.name) run("pane.rename", { pane, name: `Git · ${baseName(this.pin.cwd)}` }); }
      }
      if (this.busy || this.looking || !win()?.visible || !(this.pin || visible(this.at0))) return;
      const at = this.where(), moved = JSON.stringify(at) !== this.place;
      if (moved || Date.now() - (this.at ?? 0) > (win()?.active === false ? 30_000 : at?.on ? FAR : EVERY)) cx.spawn((cx) => this.look(cx));
    });
  }

  // ---- reading

  where() {
    if (this.pin) return this.pin;
    const f = focused(), space = spaces().find((s) => s.active), all = panes();
    const chat = openChats().find((c) => c.pane === f?.pane);
    if (chat?.cwd) return { cwd: chat.cwd, on: chat.machine ?? null };
    const here = all.find((p) => p.pane === f?.pane), pane = here?.terminal ? here : all.find((p) => p.tab === f?.tab && p.terminal && p.cwd);
    const cwd = pane?.cwd ?? f?.cwd ?? space?.folder;
    return cwd ? { cwd, on: space?.machine ?? null } : null;
  }

  async git(args, { write = false, timeout = 20_000 } = {}) {
    const r = await exec("git", [...(write ? ["-c", "core.quotepath=false", "--literal-pathspecs"] : g.READ), ...args], { cwd: this.root, on: this.on, timeout });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout || `git ${args[0]}: ${r.code}`).trim());
    return r.stdout;
  }

  /** The merge or rebase git stopped in, or null. */
  async middle() {
    const there = await Promise.all(g.GOING.map(([, mark]) => this.git(g.goingArgs(mark)).then(() => true, () => false)));
    return g.GOING[there.indexOf(true)]?.[0] ?? null;
  }

  async look(cx, again = false) {
    if (this.looking) { this.again = true; return; }
    this.looking = true;
    const at = this.where(), place = JSON.stringify(at);
    try {
      if (place !== this.place || again || !this.root) {
        const same = place === this.place;
        this.place = place;
        const r = at ? await exec("git", g.placeArgs, { cwd: at.cwd, on: at.on, timeout: 15_000 }) : null;
        const spot = r?.code === 0 ? g.parsePlace(r.stdout) : null, root = spot?.root ?? null;
        if (root !== this.root || at?.on !== this.on) { this.commits = []; this.selected = this.detail = this.diff = this.stamp = this.status = this.raw = this.head = this.counts = this.going = null; this.count = PAGE; this.menu = false; this.problem = null; this.people = {}; }
        this.root = root;
        this.spot = spot;
        this.on = at?.on ?? null;
        if (!same) cx.notify();
      }
      if (this.root) {
        const root = this.root;
        const [status, refs] = await Promise.all([this.git(g.statusArgs), this.git(g.refsArgs)]);
        const st = g.parseStatus(status), stamp = `${root}\0${st.oid}\0${this.count}\0${refs}`;
        const log = stamp !== this.stamp ? await this.git(g.logArgs(this.count, Boolean(st.oid))) : null;
        const news = log != null || status !== this.raw, going = news ? await this.middle() : this.going;
        // The commit the files stand on can be older than all that is listed.
        const listed = log != null ? g.parseLog(log) : this.commits;
        let head = listed.find((c) => c.sha === st.oid) ?? (this.head?.sha === st.oid ? this.head : null);
        if (st.oid && !head) head = g.parseLog(await this.git(g.headArgs(st.oid)))[0] ?? null;
        if (root === this.root && place === JSON.stringify(this.where())) {
          if (log != null) { this.stamp = stamp; this.commits = listed; this.refs = g.parseRefs(refs); this.full = this.commits.length < this.count; }
          if (news) { this.raw = status; this.status = st; this.head = head; this.going = going; this.arrange(); cx.notify(); }
          if (this.dirty()) this.numbers(cx); // the same files can have more lines by now
          if (this.pick && !this.selected) { const { sha } = this.pick; if (sha !== g.WORK || this.status.staged.length + this.status.unstaged.length) this.select(sha, cx); else this.pick = null; }
          if (this.diff && this.diff.side !== "commit") this.reread(cx);
          this.failed = null;
        }
      }
    } catch (e) { if (this.failed !== e.message) { this.failed = e.message; cx.notify(); } }
    this.looking = false;
    this.at = Date.now();
    if (this.again) { this.again = false; await this.look(cx); }
  }

  dirty() { return this.status ? this.status.staged.length + this.status.unstaged.length : 0; }

  arrange() {
    const st = this.status, dirty = this.dirty();
    this.rows = [...(dirty ? [{ sha: g.WORK, parents: st.oid ? [st.oid] : [], author: "", time: 0, subject: "Uncommitted changes" }] : []), ...this.commits];
    this.people = colorsFor(this.people ?? {}, this.commits.map((c) => c.author).reverse(), 10); // the first author first, so new ones don't change it
    this.local = g.unpushed(this.commits, this.refs?.remotes ?? []);
    const { rows, width } = g.lanes(this.rows);
    this.graph = rows;
    this.lanes = Math.min(MOST, width);
    this.chips = new Map();
    const add = (sha, c) => { if (!this.chips.has(sha)) this.chips.set(sha, []); this.chips.get(sha).push(c); };
    const { heads, remotes, tags } = this.refs ?? { heads: [], remotes: [], tags: [] };
    if (!st.branch && st.oid) add(st.oid, { name: "HEAD", kind: "head" });
    for (const h of [...heads].sort((a, b) => (b.name === st.branch) - (a.name === st.branch))) add(h.sha, { name: h.name, kind: h.name === st.branch ? "head" : "branch", synced: h.upstream && remotes.some((r) => r.name === h.upstream && r.sha === h.sha) });
    for (const r of remotes) if (!heads.some((h) => h.upstream === r.name && h.sha === r.sha)) add(r.sha, { name: r.name, kind: "remote" });
    for (const x of tags) add(x.sha, { name: x.name, kind: "tag" });
    if (this.selected === g.WORK && !dirty) { this.selected = null; this.diff = null; }
  }

  async numbers(cx) {
    try {
      const [a, b] = await Promise.all([this.git(["diff", "--cached", "--numstat", "-z", "--no-renames"]), this.git(["diff", "--numstat", "-z", "--no-renames"])]);
      if (this.counts?.raw === `${a}\n${b}`) return;
      this.counts = { raw: `${a}\n${b}`, staged: g.parseNumstat(a), unstaged: g.parseNumstat(b) };
      cx.notify();
    } catch {}
  }

  select(sha, cx) {
    this.menu = false;
    this.diff = null;
    this.selected = this.selected === sha ? null : sha;
    this.detail = null;
    cx.notify();
    if (!this.selected) return;
    const picked = () => { const p = this.pick, hit = p && this.files().find((f) => f.file.path === p.path && f.side === p.side); this.pick = null; if (hit) this.show(hit.file, hit.side, cx); };
    if (sha === g.WORK) { picked(); cx.spawn((cx) => this.numbers(cx)); return; }
    const c = this.commits.find((x) => x.sha === sha) ?? (this.head?.sha === sha ? this.head : this.pick?.commit);
    cx.spawn(async (cx) => {
      try {
        const [m, names, numbers] = await Promise.all([this.git(g.messageArgs(sha)), ...g.filesArgs(c).map((a) => this.git(a))]);
        if (this.selected !== sha) return;
        const [name, mail, time, committer, , ...body] = m.split("\x1f");
        this.detail = { sha, commit: c, name, mail, time: Number(time), committer, body: body.join("\x1f").trim(), files: g.parseFiles(names, numbers) };
        picked();
      } catch (e) { this.problem = e.message; }
      cx.notify();
    });
  }

  /** An uncommitted file's diff, from the list over the graph. */
  open(file, side, cx) {
    if (this.selected !== g.WORK) this.select(g.WORK, cx);
    this.show(file, side, cx);
  }

  /** Shows the commit the files stand on, and its row in the graph. */
  reveal(cx) {
    const sha = this.status?.oid;
    if (!sha) return;
    if (this.selected !== sha) this.select(sha, cx);
    cx.spawn(async (cx) => {
      while (!this.commits.some((c) => c.sha === sha) && !this.full && this.count < 6000) { this.count *= 2; await this.look(cx); }
      cx.timer.after(80, () => { // the commit's own part has taken its room by then
        const i = this.rows.findIndex((r) => r.sha === sha), at = Math.round(this.scroll.offset().y / ROW), shown = Math.max(1, Math.floor(this.scroll.viewport_size().height / ROW));
        if (i < 0 || (i > at && i < at + shown - 1)) return;
        // The list only scrolls as far as it must to show a row: ask for one a little further on.
        this.scroll.scroll_to_item(i > at ? Math.min(this.rows.length - 1, i + Math.floor(shown / 2)) : Math.max(0, i - Math.floor(shown / 2)), "top");
      });
    });
  }

  /** The files beside the one shown, in the inspector's order. */
  files() {
    if (this.selected !== g.WORK) return (this.detail?.files ?? []).map((file) => ({ file, side: "commit" }));
    return ["staged", "unstaged"].flatMap((side) => (this.status?.[side] ?? []).map((file) => ({ file, side })));
  }

  step(by, cx) {
    const all = this.files(), at = all.findIndex((f) => f.file.path === this.diff?.file.path && f.side === this.diff?.side), next = at < 0 ? all[0] : all[at + by];
    if (next) this.show(next.file, next.side, cx);
  }

  back(cx) { this.diff = null; cx.notify(); }

  enlarge() {
    const { file, side } = this.diff;
    place("tab", { view: "git", key: newKey(), cwd: this.root, on: this.on, pick: { sha: this.selected, commit: this.detail?.commit ?? null, path: file.path, side } }, `Diff · ${baseName(file.path)}`);
  }

  show(file, side, cx) {
    this.diff = { id: `${this.selected}\0${side}\0${file.path}`, file, side, commit: this.detail?.commit, open: new Map(), fresh: true };
    cx.notify();
    this.reread(cx, true);
  }

  /** Reads the shown file's diff, with the file's other lines too, to unfold. Working files change while they are looked at. */
  reread(cx, now = false) {
    const d = this.diff;
    if (!d || (d.reading && !now)) return;
    const turn = d.reading = {}, { space } = diffLook();
    cx.spawn(async (cx) => {
      try {
        let text = await this.patch(d, 1_000_000, space).catch(() => null), parsed = text == null || text === d.raw ? null : g.parseDiff(text, 20_000);
        // Too much for one answer: only the changes, then.
        if (text == null || parsed?.more) { text = await this.patch(d, 3, space); parsed = text === d.raw ? null : g.parseDiff(text, 20_000); }
        if (d.reading !== turn) return;
        if (parsed) {
          const n = (t) => parsed.rows.reduce((k, r) => k + (r.t === t), 0);
          // One hunk from the first line on is the whole file; its header says nothing.
          if (parsed.rows[0]?.t === "@" && parsed.rows.findLastIndex((r) => r.t === "@") === 0 && (parsed.rows[1]?.a ?? 1) <= 1 && (parsed.rows[1]?.b ?? 1) <= 1) parsed.rows.shift();
          Object.assign(d, parsed, { rows: ready(parsed.rows), raw: text, added: n("+"), removed: n("-"), stop: null, error: null });
        }
      } catch (e) { if (d.reading === turn) d.error = e.message; }
      if (d.reading === turn) d.reading = null;
      if (this.diff === d) cx.notify();
    });
  }

  async patch({ file, side, commit }, around, space) {
    const how = [`-U${around}`, ...(space ? ["-w"] : [])];
    if (side === "commit") return this.git(g.diffArgs(commit, file.path, how));
    if (file.mark !== "U") return this.git(["diff", ...(side === "staged" ? ["--cached"] : []), "--no-color", "--no-ext-diff", "--no-renames", ...how, "--", file.path]);
    // `--no-index` ends with 1 when the two differ, which here is always.
    const r = await exec("git", [...g.READ, "diff", "--no-color", "--no-ext-diff", "--no-index", ...how, "--", "/dev/null", file.path], { cwd: this.root, on: this.on, timeout: 20_000 });
    if (r.code > 1) throw new Error(r.stderr.trim());
    return r.stdout;
  }

  // ---- writing: only what a button says, and git's own words when it refuses

  act(name, args, cx, { done = null, timeout = 120_000 } = {}) {
    if (this.busy) return;
    this.busy = name;
    this.problem = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try { for (const a of args) await this.git(a, { write: true, timeout }); done?.(); } catch (e) { this.problem = e.message; }
      this.busy = null;
      cx.notify();
      await this.look(cx);
      if (this.selected === g.WORK) await this.numbers(cx);
    });
  }

  stage(paths, cx) { this.act("stage", [["add", "-A", "--", ...paths]], cx); }
  unstage(paths, cx) { this.act("unstage", [this.status.oid ? ["reset", "-q", "--", ...paths] : ["rm", "-r", "-q", "--cached", "--", ...paths]], cx); }
  commit(cx) {
    const text = this.message.value().trim();
    if (!text || !this.status?.staged.length) return;
    this.act("commit", [["commit", "-m", text]], cx, { done: () => this.message.set_value("") });
  }
  push(cx) {
    const b = this.status?.branch;
    if (!b) { this.problem = "Not on a branch, so there is nothing to push"; return cx.notify(); }
    if (this.status.upstream) return this.act("push", [["push"]], cx);
    this.act("push", [["push", "-u", this.refs.remotes[0]?.name.split("/")[0] ?? "origin", b]], cx);
  }

  branches() {
    const q = this.filter.value().trim().toLowerCase(), { heads = [], remotes = [] } = this.refs ?? {};
    return [...heads.map((h) => ({ ...h, local: true })), ...remotes.filter((r) => !heads.some((h) => h.name === r.name.split("/").slice(1).join("/")))].filter((b) => b.name.toLowerCase().includes(q)).slice(0, 60);
  }
  checkout(b, cx) {
    this.menu = false;
    if (b.name === this.status?.branch) return cx.notify();
    this.act("switch", [b.local ? ["switch", b.name] : ["switch", "--track", b.name]], cx, { done: () => this.filter.set_value("") });
  }
  create(cx) {
    const name = this.filter.value().trim(), bad = g.badName(name);
    if (bad) { this.problem = bad; return cx.notify(); }
    this.menu = false;
    this.act("switch", [["switch", "-c", name]], cx, { done: () => this.filter.set_value("") });
  }

  // ---- drawing

  render() {
    const t = theme();
    const root = v_flex().id("tern-git").size_full().bg(t.background).text_color(t.foreground).text_size(12.5)
      .on_size_change((s, cx) => { const z = settings()?.zoom ?? 1; this.width = s.width / z; this.height = s.height / z; cx.notify(); });
    if (!this.root) return root.items_center().justify_center().gap(8).text_color(t.dim).child(glyph("branch", 22, t.dim))
      .child(div().px(16).text_center().whitespace_normal().child(this.failed ?? (this.at ? "This folder isn't a Git repository" : "Reading the repository…")));
    const wide = this.width >= 760, open = Boolean(this.selected);
    root.child(this.top(t));
    if (this.problem || this.failed) root.child(h_flex().id("git-problem").flex_none().mx(8).mt(8).px(10).py(7).gap(8).items_start().rounded(9).bg(tint(t.blocked, "18")).border_1().border_color(tint(t.blocked, "55")).text_size(12)
      .child(div().flex_1().min_w(0).max_h(110).overflow_hidden().whitespace_normal().child(this.problem ?? this.failed)).child(iconButton(t, "git-problem-x", "close", "Close", (cx) => { this.problem = this.failed = null; cx.notify(); })));
    if (this.menu) root.child(this.branchMenu(t));
    if (this.diff && !wide) return root.child(this.diffView(t));
    const graph = this.diff ? this.diffView(t) : v_flex().size_full().min_h(0).child(this.hereView(t, wide)).child(this.graphView(t, wide));
    if (wide) return root.child(h_flex().flex_1().min_h(0).items_stretch().child(v_flex().flex_1().min_w(0).child(graph)).when(open, (e) => e.child(this.inspector(t).w(Math.min(380, this.width * 0.42)).flex_none().border_l_1().border_color(t.border))));
    return root.child(v_flex().flex_1().min_h(0).child(graph)).when(open, (e) => e.child(this.inspector(t).h(Math.round(Math.max(this.height * 0.52, Math.min(300, this.height - 190)))).flex_none().border_t_1().border_color(t.border)));
  }

  top(t) {
    const s = this.status, busy = (n) => this.busy === n;
    const act = (id, name, tip, n, run) => h_flex().id(`git-${id}`).h(26).px(n ? 7 : 6).gap(4).items_center().flex_none().rounded(7).tooltip(tip).text_size(11.5).text_color(n ? t.foreground : t.muted)
      .child(busy(id) ? spinner(t.accent, 13) : glyph(name, 14, n ? (id === "pull" ? lane(4) : lane(2)) : t.muted)).when(Boolean(n), (e) => e.child(div().font_semibold().text_color(id === "pull" ? lane(4) : lane(2)).child(String(n))))
      .when(!this.busy, (e) => e.cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => run(cx)));
    return h_flex().h(40).flex_none().px(10).gap(4).items_center().border_b_1().border_color(t.border)
      .child(h_flex().id("git-branch").min_w(0).h(26).px(8).gap(6).items_center().rounded(8).cursor_pointer().bg(this.menu ? t.selected : tint(lane(0), "1a")).border_1().border_color(tint(lane(0), "42")).hover((x) => x.bg(tint(lane(0), "2c")))
        .tooltip(`${baseName(this.root)}${this.on ? ` · ${this.on}` : ""}\nSwitch branch`).on_click((_e, cx) => { this.menu = !this.menu; if (this.menu) this.filter.focus(); cx.notify(); })
        .child(busy("switch") ? spinner(lane(0), 13) : glyph("branch", 13, lane(0))).child(div().min_w(0).truncate().font_medium().child(s?.branch ?? (s?.oid ? s.oid.slice(0, 8) : "…"))).child(glyph("down", 10, t.dim)))
      .when(this.width >= 420, (e) => e.child(div().min_w(0).truncate().px(4).text_size(12).text_color(t.dim).child(baseName(this.root))))
      .child(div().flex_1())
      .child(act("fetch", "fetch", "Fetch", 0, (cx) => this.act("fetch", [["fetch", "--all", "--prune"]], cx)))
      .child(act("pull", "pull", "Pull (fast-forward only)", s?.behind, (cx) => this.act("pull", [["pull", "--ff-only"]], cx)))
      .child(act("push", "push", s?.upstream ? "Push" : "Push and create the remote branch", s?.ahead, (cx) => this.push(cx)))
      .when(!this.pin, (e) => e.child(iconButton(t, "git-pane", "columns", "Open in a larger panel", () => place("right", { view: "git", key: newKey(), cwd: this.root, on: this.on }, "Git"))));
  }

  /** Over the graph: the folder, the commit its files stand on, and what isn't committed. */
  hereView(t, wide) {
    const s = this.status, spot = this.spot, h = this.head, tight = !wide && Boolean(this.selected);
    if (!s) return null;
    const color = lane(this.graph[this.rows.findIndex((r) => r.sha === s.oid)]?.color ?? 0), far = g.standing(s, this.refs?.remotes ?? []);
    const base = home().replaceAll("\\", "/").replace(/\/$/, ""), path = !this.on && this.root.toLowerCase().startsWith(`${base.toLowerCase()}/`) ? `~${this.root.slice(base.length)}` : this.root, cut = path.lastIndexOf("/") + 1;
    const full = `${this.root}${spot?.inside ? `/${spot.inside}` : ""}`, badge = (id, name, text, tip) => h_flex().id(id).h(17).px(5).gap(4).items_center().flex_none().rounded(5).bg(t.raised).text_size(10.5).text_color(t.muted).tooltip(tip).child(glyph(name, 10, t.muted)).child(text);
    const row = (id) => h_flex().id(id).h(23).flex_none().px(6).gap(7).items_center().rounded(7).cursor_pointer().hover((x) => x.bg(t.hover));
    const where = row("git-where").tooltip(`${full}\nCopy the path`).on_click((_e, cx) => cx.write_to_clipboard(full)).child(glyph("folder", 13, t.dim))
      .child(h_flex().min_w(0).flex_1().text_size(12).when(this.width >= 340, (e) => e.child(div().min_w(0).truncate().text_color(t.dim).child(g.tail(path.slice(0, cut), Math.floor((Math.min(this.width, 900) - 60 - (spot?.worktree ? 80 : 0) - (this.on ? this.on.length * 7 + 25 : 0)) / 7.4) - path.length + cut - (spot?.inside ? spot.inside.length + 1 : 0))))).child(div().flex_none().max_w("70%").truncate().font_medium().child(path.slice(cut)))
        .when(Boolean(spot?.inside), (e) => e.child(div().min_w(0).truncate().text_color(t.muted).child(`/${spot.inside}`))))
      .when(Boolean(spot?.worktree), (e) => e.child(badge("git-wt", "branch", "worktree", "A worktree: another folder of the same repository, on a branch of its own")))
      .when(Boolean(this.on), (e) => e.child(badge("git-on", "server", this.on, `On ${this.on}`)));
    const at = h ? row("git-head").tooltip(`Your files stand on this commit\n${h.subject}\n${h.author} · ${new Date(h.time * 1000).toLocaleString()}\nShow it in the graph`).on_click((_e, cx) => this.reveal(cx)).child(glyph("pin", 13, color))
      .child(div().flex_none().text_size(11.5).font_family(mono()).text_color(color).child(h.sha.slice(0, 7))).child(div().flex_1().min_w(0).truncate().text_size(12).child(h.subject)).child(div().flex_none().text_size(11.5).text_color(t.dim).child(g.ago(h.time)))
      : h_flex().h(23).px(6).gap(7).items_center().text_size(12).text_color(t.dim).child(glyph("pin", 13, t.dim)).child("No commits yet");
    const ink = { ahead: lane(2), behind: lane(4), warn: t.ansi3, same: t.dim }[far?.tone], stand = far && h_flex().h(20).px(6).gap(7).min_w(0).flex_none().items_center().text_size(11.5).text_color(ink)
      .child(glyph({ ahead: "push", behind: "pull", warn: "branch", same: "cloud" }[far.tone], 12, ink)).child(div().min_w(0).truncate().child(far.text));
    const going = this.going && h_flex().h(22).px(7).gap(7).flex_none().items_center().rounded(6).bg(tint(t.blocked, "1c")).text_size(11.5).text_color(t.blocked).child(glyph("branch", 12, t.blocked)).child(div().min_w(0).truncate().child(`${this.going} in progress`));
    return v_flex().flex_none().px(6).py(5).gap(1).border_b_1().border_color(t.border)
      .when(!tight, (e) => e.child(where)).child(at).when(Boolean(going), (e) => e.child(going)).when(!tight && Boolean(stand), (e) => e.child(stand)).child(this.pending(t, wide, tight));
  }

  kinds(t) { return { conflict: t.ansi1, staged: t.ansi2, changed: t.ansi3, new: lane(4) }; }

  /** What isn't committed: how many of each kind, and the files, unless the inspector has them. */
  pending(t, wide, tight) {
    const s = this.status, n = this.dirty();
    if (!n) return h_flex().h(24).flex_none().px(6).gap(7).items_center().text_size(12).text_color(t.dim).child(glyph("check", 12, t.ansi2)).child("Nothing uncommitted");
    const listed = !tight && this.selected !== g.WORK, open = listed && !look().folded, kinds = g.tally(s);
    const all = [...s.unstaged.filter((f) => f.mark === "!").map((file) => ({ file, side: "unstaged" })), ...s.staged.map((file) => ({ file, side: "staged" })), ...s.unstaged.filter((f) => f.mark !== "!").map((file) => ({ file, side: "unstaged" }))];
    const head = h_flex().id("git-pending").h(26).flex_none().pl(6).pr(2).gap(7).items_center().rounded(7).cursor_pointer().hover((x) => x.bg(t.hover)).tooltip(listed ? (open ? "Fold the list" : "Show the files") : "Uncommitted files")
      .on_click((_e, cx) => { if (listed) setShared("tern.git", { ...look(), folded: open }); else if (this.selected !== g.WORK) return this.select(g.WORK, cx); cx.notify(); })
      .child(glyph(open ? "down" : "right", 11, t.dim)).child(div().min_w(0).truncate().text_size(12).font_semibold().child("Uncommitted"))
      .children(kinds.map(([kind, k]) => this.pill(this.kinds(t)[kind], this.width >= (kinds.length > 3 ? 420 : 340) ? `${k} ${kind}` : k, `${k} ${kind}`, `k-${kind}`))).child(div().flex_1())
      .when(this.selected !== g.WORK, (e) => e.child(iconButton(t, "git-work-open", "commit", "Stage and commit", (cx) => this.select(g.WORK, cx))));
    const room = Math.max(3, Math.min(wide ? 9 : 7, Math.floor(this.height * 0.32 / 26)));
    return v_flex().flex_none().child(head).when(open, (e) => e.child(v_flex().id("git-pending-files").max_h(room * 26 + (all.length > room ? 12 : 0)).overflow_y_scrollbar()
      .children(all.slice(0, 80).map(({ file, side }) => this.fileRow(t, file, side, side === "staged" ? { icon: "minus", tip: "Unstage", run: (cx) => this.unstage([file.path], cx) } : { icon: "plus", tip: "Stage", run: (cx) => this.stage([file.path], cx) }, true)))
      .when(all.length > 80, (x) => x.child(h_flex().id("git-pending-more").h(26).flex_none().px(8).items_center().cursor_pointer().text_size(12).text_color(t.muted).hover((y) => y.text_color(t.foreground)).on_click((_e, cx) => this.select(g.WORK, cx)).child(`${all.length - 80} more`)))));
  }

  branchMenu(t) {
    const list = this.branches(), q = this.filter.value().trim();
    return v_flex().flex_none().m(8).p(6).gap(4).max_h(320).rounded(12).bg(t.popover).border_1().border_color(t.border)
      .child(h_flex().h(30).px(8).gap(7).flex_none().items_center().rounded(8).bg(t.background).child(glyph("search", 12, t.dim)).child(Input.new(this.filter).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)))
      .child(v_flex().id("git-branches").flex_1().min_h(0).overflow_y_scrollbar().children(list.map((b) => h_flex().id(`b-${b.name}`).h(26).flex_none().px(8).gap(7).items_center().rounded(7).cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.checkout(b, cx))
        .child(glyph(b.local ? "branch" : "cloud", 12, b.name === this.status?.branch ? lane(0) : t.dim)).child(div().flex_1().min_w(0).truncate().child(b.name))
        .when(b.name === this.status?.branch, (e) => e.child(glyph("check", 12, lane(0)))).when(b.ahead > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(`↑${b.ahead}`))).when(b.behind > 0, (e) => e.child(div().text_size(11).text_color(t.dim).child(`↓${b.behind}`))))))
      .when(Boolean(q && !list.some((b) => b.name === q)), (e) => e.child(button(t, "git-new-branch", `New branch "${q.slice(0, 40)}"`, (cx) => this.create(cx), { iconName: "plus" })));
  }

  chip(t, c, color, n) {
    const dark = settings()?.dark !== false, base = h_flex().id(`ref-${c.kind}-${c.name}-${n}`).h(18).px(6).gap(4).items_center().flex_none().max_w(150).rounded(5).text_size(11).tooltip(c.kind === "tag" ? `Tag ${c.name}` : c.synced ? `${c.name} · same as the remote` : c.name);
    const label = div().min_w(0).truncate().child(c.name);
    if (c.kind === "head") return base.bg(color).text_color(dark ? "#10131a" : "#ffffff").font_semibold().child(glyph("check", 10, dark ? "#10131a" : "#ffffff")).child(label).when(Boolean(c.synced), (e) => e.child(glyph("cloud", 10, dark ? "#10131a" : "#ffffff")));
    const ink = c.kind === "tag" ? lane(5) : c.kind === "remote" ? t.muted : color;
    return base.bg(c.kind === "remote" ? t.raised : tint(ink, "1a")).border_1().border_color(c.kind === "remote" ? t.border : tint(ink, "42")).text_color(ink)
      .child(glyph({ tag: "tag", branch: "branch" }[c.kind] ?? "cloud", 10, c.kind === "remote" ? color : ink)).child(label).when(Boolean(c.synced), (e) => e.child(glyph("cloud", 10, ink)));
  }

  /** A person's own color. */
  hue(name) { return lane(this.people?.[name.toLowerCase()] ?? 0); }

  avatar(t, name, color, size = 18) {
    const own = this.hue(name);
    return div().size(size).flex_none().rounded(size / 2).bg(t.background).child(div().size_full().rounded(size / 2).bg(tint(own, "38")).border(1.5).border_color(color ?? own).flex().items_center().justify_center().text_size(size * 0.42).font_semibold().text_color(own).child(g.initials(name)));
  }

  lanesCell(t, row, c, linked) {
    const w = PAD * 2 + (this.lanes - 1) * STEP, x = (n) => PAD + Math.min(n, MOST - 1) * STEP, mid = ROW / 2, color = lane(row.color), at = x(row.lane);
    const work = c.sha === g.WORK, merge = c.parents.length > 1, rim = work || merge ? 5 : 8;
    const ring = (size, el) => div().absolute().left(at - size).top(mid - size).size(size * 2).rounded(size).child(el);
    const el = div().relative().w(w).h(ROW).flex_none().overflow_hidden();
    // A band of the lane's color from the node to the message, and a line to it from the branch chips.
    if (!work) el.child(window.paint_path(band(at, w), Background.linear_gradient(90, tint(color, "08"), tint(color, "38"))).absolute().top(0).left(0).size_full());
    if (linked) el.child(div().absolute().left(0).top(mid - 0.5).w(Math.max(0, at - rim)).h(1).bg(tint(color, "80")));
    const lines = [...row.lines].sort((a, b) => (a[0] !== a[2]) - (b[0] !== b[2])); // the turning ones cross over the straight
    for (const [a, half, b, col, dashed] of lines) el.child(window.paint_path(shape(x(a), half === 1 ? mid : 0, x(b), half === 0 ? mid : ROW, dashed), lane(col)).absolute().top(0).left(0).size_full());
    if (work) return el.child(div().absolute().left(at - 5).top(mid - 5).size(10).rounded(5).bg(t.background).border(1.6).border_dashed().border_color(color));
    if (c.sha === this.status?.oid) el.child(ring(rim + 3.5, div().size_full().rounded(rim + 3.5).bg(tint(color, "42"))));
    else if (this.local?.has(c.sha)) el.child(ring(rim + 2.5, div().size_full().rounded(rim + 2.5).border_1().border_color(tint(color, "80"))));
    if (merge) return el.child(div().absolute().left(at - 5).top(mid - 5).size(10).rounded(5).bg(t.background).border(2).border_color(color));
    return el.child(div().absolute().left(at - 8).top(mid - 8).child(this.avatar(t, c.author, color, 16)));
  }

  pill(color, n, tip, id) { return div().id(id).h(17).px(6).flex().items_center().flex_none().rounded(9).bg(tint(color, "24")).text_color(color).text_size(11).font_medium().tooltip(tip).child(String(n)); }

  graphView(t, wide) {
    if (!this.rows) return h_flex().flex_1().items_center().justify_center().child(spinner(t.accent, 16));
    if (!this.rows.length) return h_flex().flex_1().items_center().justify_center().text_color(t.dim).child("No commits yet");
    const room = this.width - (wide && this.selected ? Math.min(380, this.width * 0.42) : 0);
    const refs = room >= 760 ? 190 : room >= 620 ? 160 : 0, author = room >= 760, date = room >= 300, sha = room >= 900;
    const head = (w, label) => div().w(w).flex_none().px(8).child(label);
    const s = this.status;
    const line = (i) => {
      const c = this.rows[i], here = c.sha === s.oid, row = this.graph[i], on = this.selected === c.sha, work = c.sha === g.WORK, chips = this.chips.get(c.sha) ?? [], color = lane(row.color);
      const shown = chips.slice(0, refs ? 2 : 1), more = chips.length - shown.length;
      const marks = [...shown.map((x, n) => this.chip(t, x, color, n).when(!refs, (e) => e.max_w(Math.max(70, room * 0.3))).when(refs > 0 && chips.length > 1, (e) => e.max_w((refs - (more ? 46 : 26)) / 2))), ...(more > 0 ? [div().id(`more-${c.sha}`).flex_none().text_size(10.5).text_color(t.dim).tooltip(chips.map((x) => x.name).join("\n")).child(`+${more}`)] : [])];
      return h_flex().id(`row-${c.sha}`).relative().w_full().h(ROW).items_center().cursor_pointer()
        .child(div().absolute().left(5).right(5).top(1).bottom(1).rounded(7).bg(on ? t.selected : here ? tint(color, "1c") : "#00000000").hover((x) => x.bg(on ? t.selected : here ? tint(color, "2a") : t.hover)))
        .when(here, (e) => e.child(div().absolute().left(0).top(4).bottom(4).w(3).rounded(2).bg(color)))
        .when(refs > 0, (e) => e.child(h_flex().relative().w(refs).flex_none().h_full().pl(12).pr(4).gap(4).items_center().overflow_hidden().children(marks).when(marks.length > 0, (x) => x.child(div().flex_1().min_w(0).h(1).mr(-4).bg(tint(color, "80"))))))
        .child(this.lanesCell(t, row, c, refs > 0 && marks.length > 0))
        .when(!work, (e) => e.child(div().relative().w(2).h(ROW - 6).flex_none().bg(color)))
        .child(h_flex().relative().flex_1().min_w(0).px(6).gap(6).items_center()
          .when(!refs, (e) => e.children(marks))
          .when(here, (e) => e.child(div().id("git-here").flex_none().tooltip("Your files stand on this commit").child(glyph("pin", 13, color))))
          .child(div().min_w(0).truncate().text_color(work ? t.muted : t.foreground).when(work, (x) => x.italic()).when(here, (x) => x.font_semibold()).child(c.subject))
          .when(work, (e) => e.children(g.tally(s).map(([kind, k]) => this.pill(this.kinds(t)[kind], k, `${k} ${kind}`, `wip-${kind}`)))))
        .when(author, (e) => e.child(h_flex().relative().w(126).flex_none().px(8).gap(6).items_center().text_size(12).text_color(t.muted).when(!work, (x) => x.child(div().size(7).flex_none().rounded(4).bg(this.hue(c.author)))).child(div().min_w(0).truncate().child(c.author))))
        .when(date, (e) => e.child(div().relative().w(refs ? 70 : 52).flex_none().pr(12).truncate().text_right().text_size(11.5).text_color(t.dim).child(work ? "" : g.ago(c.time))))
        .when(sha, (e) => e.child(div().relative().w(78).flex_none().pr(12).text_size(11).font_family(mono()).text_color(t.dim).child(work ? "" : c.sha.slice(0, 7))));
    };
    const n = this.rows.length + (this.full ? 0 : 1);
    return v_flex().flex_1().min_h(0)
      .when(refs > 0, (e) => e.child(h_flex().h(28).flex_none().items_center().text_size(11).font_medium().text_color(t.dim).border_b_1().border_color(t.border)
        .child(head(refs, "Branch / tag").pl(14)).child(head(PAD * 2 + (this.lanes - 1) * STEP, "Graph").px(6).truncate()).child(div().flex_1().px(6).child("Commit"))
        .when(author, (x) => x.child(head(126, "Author"))).child(head(70, "Date").text_right().pr(12)).when(sha, (x) => x.child(head(78, "SHA")))))
      .child(div().flex_1().min_h(0).w_full().py(4).child(v_virtual_list("git-rows", n, ROW, (i) => this.rows[i]?.sha ?? "more", (r) => {
        const out = [];
        for (let i = r.start; i < Math.min(r.end, n); i++) out.push(i < this.rows.length ? line(i) : h_flex().id("git-more").h(ROW).w_full().items_center().justify_center().cursor_pointer().text_size(12).text_color(t.muted).hover((x) => x.text_color(t.foreground))
          .child("Show more"));
        return out;
      }).track_scroll(this.scroll).size_full().on_item_click((key, cx) => {
        if (key !== "more") return this.select(key, cx);
        this.count += PAGE * 2;
        cx.spawn((cx) => this.look(cx));
      })));
  }

  // ---- the inspector

  inspector(t) {
    const work = this.selected === g.WORK, d = this.detail;
    return v_flex().id("git-inspector").min_h(0).bg(t.surface)
      .child(h_flex().h(36).flex_none().pl(12).pr(6).gap(8).items_center().border_b_1().border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().font_semibold().child(work ? "Uncommitted changes" : this.selected === this.status?.oid ? "Commit · you are here" : "Commit"))
        .when(!work && Boolean(this.selected), (e) => e.child(h_flex().id("git-sha").h(20).px(7).gap(5).items_center().rounded(6).bg(t.raised).cursor_pointer().font_family(mono()).text_size(11).text_color(t.muted).tooltip("Copy SHA").hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => cx.write_to_clipboard(this.selected)).child(this.selected.slice(0, 7)).child(glyph("copy", 10, t.dim))))
        .child(iconButton(t, "git-close", "close", "Close", (cx) => this.select(this.selected, cx))))
      .child(work ? this.working(t) : d ? this.commitView(t, d) : h_flex().flex_1().items_center().justify_center().child(spinner(t.accent)));
  }

  commitView(t, d) {
    const [subject, ...rest] = d.body.split("\n"), body = rest.join("\n").trim(), at = new Date(d.time * 1000);
    const kinds = [["modified", t.ansi3, "M"], ["added", t.ansi2, "A"], ["deleted", t.ansi1, "D"]].map(([s, color, m]) => [s, color, d.files.filter((f) => f.mark === m).length]).filter((k) => k[2]);
    const added = d.files.reduce((n, f) => n + (f.added ?? 0), 0), removed = d.files.reduce((n, f) => n + (f.removed ?? 0), 0);
    return v_flex().id("git-commit").flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(10)
      .child(div().text_size(14).font_semibold().whitespace_normal().line_height(1.4).child(subject))
      .when(Boolean(body), (e) => e.child(div().text_size(12.5).whitespace_normal().line_height(1.55).text_color(t.muted).child(body)))
      .child(h_flex().gap(9).items_center().child(this.avatar(t, d.name, null, 26)).child(v_flex().min_w(0).flex_1().child(div().truncate().child(d.name)).child(div().truncate().text_size(11.5).text_color(t.dim).child(`${at.toLocaleString()} · ${g.ago(d.time)}`))))
      .child(h_flex().gap(8).text_size(12).text_color(t.dim).items_center().children(kinds.map(([s, color, n]) => h_flex().gap(4).child(div().font_medium().text_color(color).child(String(n))).child(s))).child(div().flex_1())
        .when(added + removed > 0, (e) => e.child(h_flex().w(44).h(5).gap(1).rounded(3).overflow_hidden().when(added > 0, (x) => x.child(div().h_full().flex_grow(added).flex_basis(3).bg(t.ansi2))).when(removed > 0, (x) => x.child(div().h_full().flex_grow(removed).flex_basis(3).bg(t.ansi1)))))
        .child(div().text_color(t.ansi2).child(`+${added}`)).child(div().text_color(t.ansi1).child(`−${removed}`)))
      .child(v_flex().mx(-6).children(d.files.slice(0, 400).map((f) => this.fileRow(t, f, "commit"))).when(d.files.length > 400, (e) => e.child(div().px(8).text_color(t.dim).child(`… ${d.files.length - 400} more`))));
  }

  fileRow(t, f, side, action = null, over = false) {
    const color = { A: t.ansi2, U: t.ansi2, D: t.ansi1, "!": t.ansi1 }[f.mark] ?? t.ansi3, cut = f.path.lastIndexOf("/"), n = side === "commit" ? f : this.counts?.[side].get(f.path);
    const on = this.diff?.file.path === f.path && this.diff?.side === side;
    const icon = fileMark(f.path), bad = f.mark === "!";
    return h_flex().id(`f-${side}-${f.path}`).h(26).flex_none().px(6).gap(7).items_center().rounded(7).cursor_pointer().bg(on ? t.selected : "#00000000").hover((s) => s.bg(t.hover)).on_click((_e, cx) => (over ? this.open(f, side, cx) : this.show(f, side, cx)))
      .child(div().size(15).flex_none().flex().items_center().justify_center().rounded(4).bg(bad ? color : tint(color, "28")).text_color(bad ? "#ffffff" : color).text_size(9.5).font_bold().child(f.mark)).when(Boolean(icon), (e) => e.child(icon))
      .child(h_flex().flex_1().min_w(0).id(`p-${side}-${f.path}`).tooltip(`${f.path}\n${side === "staged" ? `${MARKS[f.mark] ?? "Changed"}, staged` : MARKS[f.mark] ?? "Changed"}`).child(div().flex_none().max_w("75%").truncate().child(f.path.slice(cut + 1))).child(div().flex_1().min_w(0).pl(7).truncate().text_size(11.5).text_color(t.dim).child(cut > 0 ? f.path.slice(0, cut) : "")))
      .when(over && side === "staged", (e) => e.child(div().flex_none().text_size(10.5).text_color(t.ansi2).child("staged"))).when(Boolean(n?.added), (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi2).child(`+${n.added}`))).when(Boolean(n?.removed), (e) => e.child(div().flex_none().text_size(11).text_color(t.ansi1).child(`−${n.removed}`)))
      .when(Boolean(action), (e) => e.child(iconButton(t, `do-${side}-${f.path}`, action?.icon, action?.tip, action?.run, { disabled: Boolean(this.busy) })));
  }

  working(t) {
    const s = this.status, ready = Boolean(this.message.value().trim() && s.staged.length && !this.busy);
    const group = (title, files, side, all, tip, icon, one) => (files.length ? v_flex().flex_none()
      .child(h_flex().h(28).pl(6).pr(6).items_center().text_size(12).text_color(t.dim).gap(6).child(div().size(7).rounded(4).flex_none().bg(side === "staged" ? t.ansi2 : t.ansi3)).child(title).child(this.pill(side === "staged" ? t.ansi2 : t.ansi3, files.length, title, `n-${side}`)).child(div().flex_1()).child(iconButton(t, `all-${side}`, icon, tip, (cx) => all(files.map((f) => f.path).slice(0, 500), cx), { disabled: Boolean(this.busy) })))
      .children(files.slice(0, 300).map((f) => this.fileRow(t, f, side, { icon, tip: one, run: (cx) => all([f.path], cx) }))).when(files.length > 300, (e) => e.child(div().px(8).text_color(t.dim).child(`… ${files.length - 300} more`))) : null);
    return v_flex().flex_1().min_h(0)
      .child(v_flex().id("git-work").flex_1().min_h(0).overflow_y_scrollbar().px(6).py(4).gap(4).children([
        group("Staged", s.staged, "staged", (p, cx) => this.unstage(p, cx), "Unstage all", "minus", "Unstage"),
        group("Changed", s.unstaged, "unstaged", (p, cx) => this.stage(p, cx), "Stage all", "plus", "Stage"),
      ].filter(Boolean)))
      .child(v_flex().flex_none().p(8).gap(8).border_t_1().border_color(t.border)
        .child(div().w_full().px(10).py(7).rounded(9).bg(t.background).border_1().border_color(t.border).child(Textarea.new(this.message).w_full().text_size(12.5).text_color(t.foreground)))
        .child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(s.staged.length ? `${s.staged.length} file${s.staged.length === 1 ? "" : "s"} to ${s.branch ?? "HEAD"}` : "Stage files first"))
          .child(h_flex().id("git-commit-go").h(28).px(12).gap(6).items_center().rounded(8).text_size(12).font_medium().bg(ready ? t.accent : t.raised).text_color(ready ? t.accent_foreground : t.dim)
            .when(ready, (e) => e.cursor_pointer().hover((x) => x.opacity(0.88)).on_click((_e, cx) => this.commit(cx))).child(this.busy === "commit" ? spinner(t.accent, 13) : glyph("commit", 13, ready ? t.accent_foreground : t.dim)).child("Commit"))));
  }

  diffView(t) {
    const d = this.diff;
    return this.file.render(t, { icon: fileMark(d.file.path), label: { staged: "Staged", unstaged: "Changed", commit: this.selected?.slice(0, 7) }[d.side] });
  }
}
