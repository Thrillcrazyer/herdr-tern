// Bots on screen: the sidebar's list, a bot's own page (what needs you, its conversations, workers,
// schedules and memory) and the dialog that makes or changes one. bridge/bots.mjs keeps them.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea, TextView } from "gpui-base";
import { theme, settings, window as win, run, exec, hc, openOverlay, closeOverlay, focused, panes, spaces, terminals, notify, shared, setShared, checking, home, appHome, readTextFile, pickFolder, knownAgents } from "herdr";
import { AGENTS, MOD, agentOf, announce, api, arrived, baseName, newKey, openChats, ownPane, place, placeNow } from "./api.js";
import { button, duration, glyph, iconButton, mark, mono, sideTheme, spinner, tint } from "./ui.js";

const CLEAR = "#00000000";
const FACES = ["🤖", "🦉", "🦊", "🐙", "🐝", "🐳", "🦫", "🌱", "🔭", "🧪", "📚", "🛠️"];
const COLORS = ["#61afef", "#98c379", "#e5c07b", "#e06c75", "#c678dd", "#56b6c2"];
const TEMPLATES = [
  { name: "Briefing", emoji: "🌱", color: "#98c379", purpose: "Look at what changed in the working folder since yesterday and sum up briefly what to pick up today. Don't change files.",
    schedules: [{ name: "Morning briefing", when: "weekdays 09:00", prompt: "Look at the files and commits that changed since yesterday, and give me today's work in five lines or fewer." }] },
  { name: "Reviewer", emoji: "🦉", color: "#61afef", purpose: "Read uncommitted changes and recent commits, and report only real bugs. Give the file, the line and an input that goes wrong. Don't change code.", schedules: [] },
  { name: "Paper scout", emoji: "🔭", color: "#c678dd", purpose: "Find new papers on the research topic I set, and sum up the main point and how it relates. Only link sources you have opened yourself.",
    schedules: [{ name: "Weekly papers", when: "weekly mon 09:00", prompt: "Find related papers from the past week and sum up at most five. Add a link to each and how it relates to our topic." }] },
  { name: "Note keeper", emoji: "📚", color: "#e5c07b", purpose: "Group scattered notes by topic and find missing links. Ask before deleting or moving an original.", schedules: [] },
];
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ---- what the bridge knows, asked for once for all copies

let data = null, failed = null, asking = false, askedAt = 0, seen = "";
export const bots = () => data ?? [];
export const botOf = (id) => bots().find((b) => b.id === id) ?? null;

async function refresh() {
  // The copy that asked may close before the answer: its request never settles, so another may ask again.
  if (asking && Date.now() - askedAt < 6000) return;
  const turn = askedAt = Date.now();
  asking = true;
  try {
    const next = (await api("bots")).bots, text = JSON.stringify(next);
    if (turn !== askedAt) return; // a later one is under way
    failed = null;
    if (text !== seen) { tell(data, next); data = next; seen = text; setShared("tern.bots.rev", Date.now()); }
  } catch (e) { if (failed !== e.message) { failed = e.message; setShared("tern.bots.rev", Date.now()); } }
  finally { if (turn === askedAt) asking = false; }
}

/** Any copy may call this often. */
export function follow(cx) {
  if (Date.now() - askedAt < (win()?.visible ? 1800 : 8000)) return;
  cx.spawn(() => refresh());
}

async function act(op, body) { const r = await api(op, body); asking = false; await refresh(); return r; }

// A conversation with a panel tells about itself (chat.js).
function tell(before, now) {
  if (!before) return;
  const shown = new Set(openChats().map((c) => c.key));
  for (const b of now) for (const c of b.chats) {
    const old = before.find((x) => x.id === b.id)?.chats.find((x) => x.key === c.key);
    if (shown.has(c.key)) continue;
    const say = (title, level) => notify({ title: `${b.emoji} ${b.name}: ${title}`, body: c.title ?? "", level, action: { name: "tab.new", args: { name: b.name, mod: MOD, props: { view: "bot", id: b.id, key: newKey() } } } });
    if (c.asks.length > (old?.asks.length ?? 0)) say(c.asks.at(-1).options.length ? "Needs your approval" : "Has a question", "warning");
    else if (c.unread && !old?.unread) say(c.state === "failed" ? "Stopped" : "Done", c.state === "failed" ? "error" : "success");
  }
}

// ---- opening

export function openBotChat(bot, chat, where = placeNow()) {
  const there = openChats().find((c) => c.key === chat.key);
  if (there) return run("pane.focus", { pane: there.pane });
  place(where, { view: "chat", agent: chat.agent ?? bot.agent, cwd: bot.cwd, key: chat.key }, bot.name);
}
export const openHome = (bot, where) => openBotChat(bot, bot.chats.find((c) => c.home), where);

export function openBot(id = null, where = "tab") {
  const all = shared("tern.pages") ?? {}, there = Object.values(all).find((p) => p.bot === (id ?? "all") && panes().some((x) => x.pane === p.pane));
  if (there) return run("pane.focus", { pane: there.pane });
  place(where, { view: "bot", id, key: newKey() }, botOf(id)?.name ?? "Bot");
}
export const editBot = (id = null) => openOverlay({ mod: MOD, kind: "dialog", width: 560, height: 700, props: { view: "bot-edit", id } });

/** Terminals in Herdr that work for a bot: started here, or by the bot itself with the same label. */
export const workersOf = (id) => terminals().filter((x) => x.state === "live" && x.labels?.["tern.bot"] === id);
/** What a worker is called: its own name, else its tab's. */
function workerName(x) {
  const tab = panes().find((p) => p.terminal === x.address)?.tab, at = tab && spaces().flatMap((s) => s.tabs).find((y) => y.id === tab);
  return x.name ?? (at?.named ? at.name : null) ?? x.address;
}
function openWorker(x) {
  const pane = panes().find((p) => p.terminal === x.address);
  if (pane) run("pane.focus", { pane: pane.pane }); else run("terminal.peek", { terminal: x.address });
}

/** Where Herdr's own New worktree puts them; `settings()` doesn't tell. */
async function worktreesAt() {
  try { const at = JSON.parse(await readTextFile(`${appHome()}/settings.json`))?.worktrees?.directory; if (typeof at === "string" && at.trim()) return at.trim().replaceAll("\\", "/"); } catch {}
  return "~/.herdr/worktrees";
}

/**
 * An agent in a terminal of its own, as a tab of `space` (default: the shown one) on that space's
 * machine; in a git worktree when its folder is in a repository. Herdr starts it and gives it its task.
 */
async function startWorker(bot, task, space, cx) {
  space ??= spaces().find((s) => s.active);
  if (!space) throw new Error("No Space is open");
  const on = space.machine ?? null, folder = bot.spaces.some((s) => s.id === space.id) || on ? space.folder : bot.cwd;
  const slug = `${bot.name}-${task}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 18).replace(/-+$/, "") || "work";
  const name = `${slug}-${Date.now().toString(36).slice(-5)}`;
  const key = { agy: "antigravity" }[bot.agent] ?? bot.agent, agent = (await knownAgents({ on })).find((a) => a.key === key || a.run[0] === bot.agent);
  if (!agent?.installed) throw new Error(`${agentOf(bot.agent).name} isn't installed on ${on ?? "this computer"}`);
  let cwd = folder || null;
  const git = (args, options = {}) => exec("git", args, { on, timeout: 120000, ...options });
  const top = cwd ? await git(["rev-parse", "--show-toplevel"], { cwd }).catch(() => null) : null;
  if (top?.code === 0) {
    const root = top.stdout.trim(), at = on ? (await exec("sh", ["-c", "printf %s \"$HOME\""], { on })).stdout.trim() : home();
    if (!at) throw new Error(`Can't tell the home folder on ${on}`);
    cwd = `${(await worktreesAt()).replace(/^~(?=$|[\\/])/, at)}/${baseName(root)}/bot-${name}`;
    const made = await git(["worktree", "add", "-b", `bot/${name}`, cwd, "HEAD"], { cwd: root });
    if (made.code !== 0) throw new Error(made.stderr.trim() || "Couldn't make the worktree");
  }
  run("tab.new", { space: space.id, name, argv: agent.run, task, focus: false, ...(cwd ? { folder: cwd } : {}) });
  for (let i = 0; i < 60; i++) {
    await cx.sleep(250);
    const tab = spaces().find((s) => s.id === space.id)?.tabs.find((x) => x.name === name), at = tab && panes().find((p) => p.tab === tab.id)?.terminal;
    if (!at) continue;
    const r = await hc(["label", at, `tern.bot=${bot.id}`]);
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
    return;
  }
  throw new Error("The worker's tab didn't open");
}

// ---- small parts

const face = (t, bot, size) => div().size(size).flex().flex_none().items_center().justify_center().rounded(Math.round(size * 0.3)).bg(tint(bot.color, "2e")).text_size(Math.round(size * 0.58)).child(bot.emoji);
export { face as botFace };

const rank = { blocked: 0, failed: 1, working: 2, starting: 2, ready: 3, idle: 3 };
const needsYou = (bot) => bot.chats.reduce((n, c) => n + (c.asks.length ? 1 : 0) + (c.state === "failed" ? 1 : 0), 0) + bot.automations.filter((a) => a.proposed).length + workersOf(bot.id).filter((x) => x.status === "blocked").length;
function dot(t, c) {
  if (c.state === "working" || c.state === "starting") return spinner(t.working, 11);
  const color = c.state === "blocked" || c.state === "failed" ? t.blocked : c.unread ? t.done : null;
  return div().size(11).flex().flex_none().items_center().justify_center().child(div().size(7).rounded(4).bg(color ?? CLEAR).border_1().border_color(color ?? t.dim));
}
const name = (c) => c.title ?? (c.home ? "Home chat" : "New chat");

function ago(at) {
  const s = (Date.now() - at) / 1000;
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}

/** Cron, in words where there are some. */
function spoken(cron) {
  const [m, h, d, mo, w] = cron.split(" "), two = (n) => String(n).padStart(2, "0"), every = d === "*" && mo === "*";
  if (every && w === "*" && h === "*" && /^\*\/\d+$/.test(m)) return `Every ${m.slice(2)} min`;
  if (every && w === "*" && h === "*" && m === "0") return "Hourly";
  if (every && /^\d+$/.test(m) && /^\d+$/.test(h)) {
    const time = `${two(h)}:${two(m)}`;
    if (w === "*") return `Daily ${time}`;
    if (w === "1-5") return `Weekdays ${time}`;
    if (/^[0-7]$/.test(w)) return `Every ${WEEK[w % 7]} ${time}`;
  }
  return cron;
}
const when = (at) => { const d = new Date(at), two = (n) => String(n).padStart(2, "0"); return `${d.getMonth() + 1}/${d.getDate()} (${WEEK[d.getDay()]}) ${two(d.getHours())}:${two(d.getMinutes())}`; };

/** A bot's space as it is now, else as it was when it was chosen (`gone`). */
const spaceNow = (s) => { const now = spaces().find((x) => x.id === s.id); return now ? { ...s, name: now.name, folder: now.folder || s.folder, status: now.status, tabs: now.tabs.length } : { ...s, gone: true }; };
const spaceName = (bot, id) => { const s = bot.spaces.find((x) => x.id === id); return s ? spaceNow(s).name : null; };

// ---- the sidebar

/** The name over the list, with how many there are and whether one needs you. */
function botsHead(t) {
  const need = bots().reduce((n, b) => n + needsYou(b), 0);
  return h_flex().h(24).flex_none().px(8).gap(6).items_center().text_size(11.5).font_medium().text_color(t.muted).child("Bots")
    .when(bots().length > 0, (e) => e.child(String(bots().length))).when(need > 0, (e) => e.child(div().size(6).rounded(3).bg(t.blocked)));
}

function botRows(t) {
  const folds = shared("tern.bots.open") ?? {}, here = focused()?.pane, open = new Map(openChats().map((c) => [c.key, c.pane]));
  const rows = [];
  for (const b of bots()) {
    const need = needsYou(b), list = [...b.chats].sort((x, y) => (y.home ? 1 : 0) - (x.home ? 1 : 0) || rank[x.state] - rank[y.state] || y.at - x.at), work = workersOf(b.id);
    const busy = b.chats.filter((c) => c.state === "working").length + work.filter((x) => x.status === "working").length, many = folds[b.id] === true;
    rows.push(h_flex().id(`bot-${b.id}`).h(32).flex_none().px(6).gap(8).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(b.purpose.split("\n")[0].slice(0, 160) || b.name)
      .on_click(() => openHome(b)).on_mouse_down("right", () => openBot(b.id))
      .child(face(t, b, 22)).child(div().flex_1().min_w(0).truncate().child(b.name))
      .when(busy > 0, (e) => e.child(h_flex().gap(4).items_center().text_size(11).text_color(t.dim).child(spinner(t.working, 11)).when(busy > 1, (x) => x.child(String(busy)))))
      .when(need > 0, (e) => e.child(div().px(5).rounded(6).bg(tint(t.blocked, "2e")).text_size(11).text_color(t.blocked).child(String(need))))
      .when(!need && !busy && b.chats.some((c) => c.unread), (e) => e.child(div().size(7).rounded(4).bg(t.done)))
      .child(iconButton(t, `bot-page-${b.id}`, "list", "Bot page: sessions, schedules, memory", () => openBot(b.id)))
      .child(iconButton(t, `bot-fold-${b.id}`, many ? "down" : "right", many ? "Collapse" : `Sessions: ${list.length + work.length}`, () => setShared("tern.bots.open", { ...folds, [b.id]: !many }))));
    if (!many) continue;
    for (const c of list.slice(0, 12)) rows.push(h_flex().id(`botchat-${c.key}`).h(26).flex_none().ml(17).pl(12).pr(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12)
      .bg(open.has(c.key) && open.get(c.key) === here ? t.selected : CLEAR).text_color(open.has(c.key) ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click(() => openBotChat(b, c))
      .child(dot(t, c)).child(div().flex_1().min_w(0).truncate().child(name(c))).when(Boolean(c.space), (e) => e.child(div().flex_none().max_w(80).truncate().text_size(11).text_color(t.dim).child(spaceName(b, c.space) ?? ""))).when(Boolean(c.automation), (e) => e.child(glyph("clock", 11, t.dim))));
    for (const x of work) rows.push(h_flex().id(`worker-${x.address}`).h(26).flex_none().ml(17).pl(12).pr(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover)).on_click(() => openWorker(x))
      .child(dot(t, { state: x.status === "error" ? "failed" : x.status ?? "idle" })).child(div().flex_1().min_w(0).truncate().child(workerName(x))).child(glyph("branch", 11, t.dim)));
  }
  rows.push(h_flex().id("bot-new").h(28).flex_none().px(8).gap(8).items_center().rounded(8).cursor_pointer().text_size(12).text_color(failed ? t.blocked : t.dim).hover((s) => s.bg(t.hover)).on_click(() => editBot())
    .child(glyph("plus", 13, t.dim)).child(div().min_w(0).truncate().child(failed ?? "New bot")));
  return rows;
}

/** The sidebar's Bots block; folded to a rail it shows faces only. */
export class BotList {
  constructor(_p, cx) {
    this.width = 268;
    if (checking()) return;
    cx.timer.every(1000, (cx) => follow(cx));
  }

  render() {
    const t = sideTheme(), narrow = this.width < 130;
    const root = v_flex().id("tern-bots").size_full().px(8).py(6).gap(4).text_size(12.5).text_color(t.foreground)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    if (narrow) return root.items_center().overflow_y_scrollbar().children(bots().map((b) => div().id(`bot-${b.id}`).flex_none().cursor_pointer().tooltip(b.name).on_click(() => openHome(b)).on_mouse_down("right", () => openBot(b.id)).child(face(t, b, 22))));
    return root.child(botsHead(t)).child(v_flex().id("tern-bot-rows").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(botRows(t)));
  }
}

// ---- a bot's page

export class BotView {
  constructor(p, cx) {
    this.id = p.id ?? null;
    this.key = p.key ?? "bot";
    this.count = 1;
    this.where = new Set(); // the spaces new work goes to; none: the bot's own folder
    this.width = 700;
    this.task = TextareaState.new({ placeholder: "Describe the work. Each session does it on its own." });
    this.task.set_auto_grow(2, 8);
    this.task.on("change", (_e, cx) => cx.notify());
    this.notes = TextareaState.new({ placeholder: "One per line" });
    this.notes.set_auto_grow(4, 16);
    this.job = { name: InputState.new({ placeholder: "Name (e.g. Morning briefing)" }), when: InputState.new({ placeholder: "weekdays 09:00" }), prompt: TextareaState.new({ placeholder: "What to do then" }) };
    this.job.prompt.set_auto_grow(2, 6);
    this.handle = cx.focus_handle();
    for (const s of [this.task, this.notes, this.job.name, this.job.when, this.job.prompt]) s.on("focus", (_e, cx) => cx.timer.after(60, () => this.claim(true)));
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
    follow(cx);
    cx.timer.every(1000, (cx) => { if (!win()?.visible) return; follow(cx); this.title(); if (botOf(this.id)?.chats.some((c) => c.state === "working")) cx.notify(); });
  }

  close() { this.gone = true; announce("tern.pages", this.key, null); }

  claim(clicked = false) {
    const pane = ownPane(clicked);
    if (!pane) return;
    this.pane = pane;
    this.title();
    announce("tern.pages", this.key, { pane, from: null, bot: this.id ?? "all" });
  }

  /** The pane's header says whose page it is, once that is known. */
  title() {
    const name = this.id ? botOf(this.id)?.name : "Bots", pane = panes().find((p) => p.pane === this.pane);
    if (name && pane && !pane.name) run("pane.rename", { pane: this.pane, name });
  }

  do(cx, work) {
    cx.spawn(async (cx) => {
      this.problem = null;
      this.busy = true;
      cx.notify();
      try { await work(cx); } catch (e) { this.problem = e.message; }
      this.busy = false;
      cx.notify();
    });
  }

  render() {
    const t = theme(), bot = this.id ? botOf(this.id) : null;
    const root = v_flex().id("tern-bot").size_full().bg(t.background).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    const page = (...parts) => v_flex().id("bot-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(h_flex().w_full().justify_center().px(this.width < 460 ? 12 : 20).py(18)
      .child(v_flex().w_full().max_w(760).min_w(0).gap(22).children(parts.filter(Boolean))));
    if (this.id && !bot) return root.items_center().justify_center().text_color(t.dim).child(failed ?? (data ? "This bot was deleted" : spinner(t.accent, 16)));
    if (!bot) return root.child(page(...this.gallery(t)));
    return root.child(this.top(t, bot)).child(page(
      this.problem && div().px(12).py(9).rounded(10).bg(tint(t.blocked, "1c")).text_color(t.blocked).text_size(12.5).whitespace_normal().child(this.problem),
      this.needs(t, bot), this.composer(t, bot), this.places(t, bot), this.chats(t, bot), this.workers(t, bot), this.schedules(t, bot), this.memory(t, bot)));
  }

  gallery(t) {
    return [h_flex().items_center().child(div().flex_1().text_size(18).font_semibold().child("Bots")).child(button(t, "gallery-new", "New bot", () => editBot(), { primary: true, iconName: "plus" })),
      bots().length ? v_flex().gap(8).children(bots().map((b) => h_flex().id(`card-${b.id}`).p(14).gap(14).items_center().rounded(14).bg(t.surface).border_1().border_color(t.border).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click(() => openBot(b.id)).child(face(t, b, 40))
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().font_semibold().child(b.name)).child(div().truncate().text_size(12).text_color(t.dim).child(b.purpose.split("\n")[0] || b.cwd)))
        .when(needsYou(b) > 0, (e) => e.child(div().text_size(12).text_color(t.blocked).child(`Needs you ${needsYou(b)}`)))
        .child(div().flex_none().text_size(12).text_color(t.dim).child(`Sessions ${b.chats.length}`))))
        : div().text_color(t.muted).whitespace_normal().line_height(1.6).child(failed ?? "A bot is an agent with a name, a purpose and a memory. Give it several conversations at once, or work at set times.")];
  }

  top(t, bot) {
    return h_flex().h(52).flex_none().px(14).gap(11).items_center().border_b_1().border_color(t.border)
      .child(face(t, bot, 30))
      .child(v_flex().flex_1().min_w(0).child(div().truncate().font_semibold().child(bot.name)).child(h_flex().gap(5).items_center().text_size(11.5).text_color(t.dim).child(mark(t, agentOf(bot.agent), 11)).child(div().min_w(0).truncate().child(`${agentOf(bot.agent).short} · ${bot.own ? "Bot folder" : baseName(bot.cwd)}`))))
      .child(iconButton(t, "bot-edit", "edit", "Bot settings", () => editBot(bot.id)))
      .child(button(t, "bot-home", "Home chat", () => openHome(bot, "right"), { iconName: "send" }));
  }

  head(t, title, note = null, ...actions) {
    return h_flex().h(26).gap(8).items_center().child(div().font_semibold().child(title)).when(note != null, (e) => e.child(div().text_size(12).text_color(t.dim).child(String(note)))).child(div().flex_1()).children(actions.filter(Boolean));
  }

  needs(t, bot) {
    const asks = bot.chats.filter((c) => c.asks.length || c.state === "failed"), proposed = bot.automations.filter((a) => a.proposed);
    if (!asks.length && !proposed.length) return null;
    const card = (id, title, detail, ...actions) => v_flex().id(id).w_full().p(12).gap(10).rounded(12).bg(t.surface).border_1().border_color(tint(t.blocked, "66"))
      .child(div().text_size(12.5).truncate().child(title)).when(Boolean(detail), (e) => e.child(div().px(10).py(7).rounded(8).bg(t.background).font_family(mono()).text_size(11.5).text_color(t.muted).whitespace_normal().child(detail)))
      .child(h_flex().flex_wrap().gap(8).children(actions));
    return v_flex().gap(8).child(this.head(t, "Needs you", asks.length + proposed.length))
      .children(asks.map((c) => { const p = c.asks[0]; return p
        ? card(`ask-${c.key}`, name(c), [p.title, p.detail !== p.title && p.detail].filter(Boolean).join("\n"), ...p.options.map((o, i) => button(t, `ask-${c.key}-${i}`, o.name, (cx) => this.do(cx, () => act("answer", { key: c.key, id: p.id, option: o.id })), { primary: o.kind === "allow_once", danger: /^reject/.test(o.kind) })), button(t, `ask-open-${c.key}`, "Open chat", () => openBotChat(bot, c, "right")))
        : card(`fail-${c.key}`, name(c), c.error ?? "The agent stopped", button(t, `fail-open-${c.key}`, "Open chat", () => openBotChat(bot, c, "right"), { primary: true }), button(t, `fail-again-${c.key}`, "Restart", (cx) => this.do(cx, () => act("restart", { key: c.key })))); }))
      .children(proposed.map((a) => card(`plan-${a.id}`, `Suggested schedule: ${a.name}, ${spoken(a.cron)}`, a.prompt, button(t, `plan-on-${a.id}`, "Turn on", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, enabled: true })), { primary: true }),
        button(t, `plan-no-${a.id}`, "Delete", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, drop: true })), { danger: true }))));
  }

  start(cx, bot, show) {
    const text = this.task.value().trim();
    if (!text && !show) return;
    this.do(cx, async () => {
      const { keys } = await act("bot_start", { id: bot.id, text, count: this.count, spaces: this.targets(bot).map((s) => s.id) });
      this.task.set_value("");
      if (show) for (const key of keys) openBotChat(bot, botOf(bot.id).chats.find((c) => c.key === key), "grid");
    });
  }

  targets(bot) { return bot.spaces.map(spaceNow).filter((s) => this.where.has(s.id)); }

  places(t, bot) {
    return v_flex().gap(4).child(this.head(t, "Spaces", bot.spaces.length || null, button(t, "spaces-edit", bot.spaces.length ? "Change" : "Add Spaces", () => editBot(bot.id), { iconName: "columns" })))
      .when(!bot.spaces.length, (e) => e.child(div().text_size(12.5).text_color(t.dim).whitespace_normal().child("Bundle several Spaces and note what each is for. The bot picks the right one and splits the work.")))
      .children(bot.spaces.map(spaceNow).map((s) => h_flex().id(`sp-${s.id}`).min_h(40).px(10).py(5).gap(10).items_center().rounded(9).cursor_pointer().hover((x) => x.bg(t.hover)).tooltip(s.folder || s.name).on_click(() => { if (!s.gone) run("space.select", { id: s.id }); })
        .child(dot(t, { state: s.status ?? "idle", unread: s.status === "done" }))
        .child(v_flex().flex_1().min_w(0).child(div().truncate().text_color(s.gone ? t.dim : t.foreground).child(s.name)).child(div().truncate().text_size(11.5).text_color(t.dim).child(s.gone ? "This Space is closed" : s.role || "No use noted")))
        .when(Boolean(s.machine), (e) => e.child(div().flex_none().px(6).rounded(5).bg(t.raised).text_size(11).text_color(t.muted).child(s.machine)))
        .child(div().flex_none().max_w(150).truncate().text_size(11.5).text_color(t.dim).child(baseName(s.folder)))));
  }

  composer(t, bot) {
    const at = this.targets(bot), pill = (id, on, label, tip, action) => div().id(id).h(24).px(9).flex().items_center().rounded(7).cursor_pointer().max_w(180).truncate().text_size(12).tooltip(tip)
      .bg(on ? tint(t.accent, "26") : CLEAR).border_1().border_color(on ? tint(t.accent, "80") : t.border).text_color(on ? t.foreground : t.muted).on_click((_e, cx) => { action(); cx.notify(); }).child(label);
    const total = this.count * Math.max(1, at.length);
    const text = this.task.value().trim(), n = this.count, step = (by) => (cx) => { this.count = Math.max(1, Math.min(6, n + by)); cx.notify(); };
    return v_flex().gap(8).child(this.head(t, "New session"))
      .child(v_flex().w_full().rounded(14).bg(t.surface).border_1().border_color(t.border)
        .child(div().px(14).pt(11).pb(4).child(Textarea.new(this.task).w_full().text_size(13.5).text_color(t.foreground)))
        .when(bot.spaces.length > 0, (e) => e.child(h_flex().flex_wrap().px(12).pt(4).gap(6).items_center()
          .child(pill("to-own", !at.length, bot.own ? "Bot folder" : baseName(bot.cwd), bot.cwd, () => this.where.clear()))
          .children(bot.spaces.map(spaceNow).filter((s) => !s.gone).map((s) => pill(`to-${s.id}`, this.where.has(s.id), s.name, `${s.role || s.folder}${s.machine ? `\non ${s.machine}` : ""}`, () => { if (!this.where.delete(s.id)) this.where.add(s.id); })))))
        .child(h_flex().flex_wrap().px(10).pb(10).pt(6).gap(8).items_center()
          .child(h_flex().gap(1).items_center().child(iconButton(t, "fewer", "minus", "One session fewer", step(-1), { disabled: n === 1 })).child(div().min_w(48).text_center().text_size(12).text_color(t.muted).child(at.length > 1 ? `${n} each` : `${n}`)).child(iconButton(t, "more", "plus", "Same work in more sessions", step(1), { disabled: n === 6 })))
          .child(div().flex_1())
          .when(Boolean(text), (e) => e.child(button(t, "as-worker", "As worker", (cx) => this.do(cx, async (cx) => { for (const s of at.length ? at : [null]) await startWorker(bot, text, s, cx); this.task.set_value(""); }), { iconName: "branch" }).tooltip("Runs in a Herdr terminal. In a Git repository it gets a new worktree"))
            .child(button(t, "behind", "In background", (cx) => this.start(cx, bot, false))))
          .child(this.busy ? spinner(t.accent, 14) : button(t, "start", text ? (total > 1 ? `Start ${total} and show` : "Start and show") : total > 1 ? `Open ${total} empty sessions` : "Open empty session", (cx) => this.start(cx, bot, true), { primary: true, iconName: "columns" }))));
  }

  chats(t, bot) {
    const list = [...bot.chats].sort((a, b) => rank[a.state] - rank[b.state] || (b.home ? 1 : 0) - (a.home ? 1 : 0) || b.at - a.at), shown = new Set(openChats().map((c) => c.key));
    const live = list.filter((c) => !shown.has(c.key) && (c.home || c.unread || rank[c.state] < 3)).slice(0, 6);
    return v_flex().gap(4).child(this.head(t, "Sessions", list.length, live.length > 1 && button(t, "all-grid", `Show ${live.length} side by side`, () => { for (const c of live) openBotChat(bot, c, "grid"); }, { iconName: "columns" })))
      .children(list.map((c) => h_flex().id(`row-${c.key}`).h(36).px(10).gap(10).items_center().rounded(9).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openBotChat(bot, c, "right"))
        .child(dot(t, c)).child(div().flex_1().min_w(0).truncate().text_color(shown.has(c.key) || c.unread ? t.foreground : t.muted).child(name(c)))
        .when(c.home, (e) => e.child(div().flex_none().px(6).rounded(5).bg(tint(bot.color, "24")).text_size(11).text_color(t.muted).child("Home")))
        .when(Boolean(c.space), (e) => e.child(div().flex_none().max_w(130).truncate().px(6).rounded(5).bg(t.raised).text_size(11).text_color(t.muted).child(spaceName(bot, c.space) ?? "Closed Space")))
        .when(Boolean(c.automation), (e) => e.child(glyph("clock", 12, t.dim)))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(c.state === "working" && c.turnStarted ? duration(Date.now() - c.turnStarted) : ago(c.at)))
        .when(!c.home, (e) => e.child(this.sure(t, `drop-${c.key}`, "Remove from the list", (cx) => this.do(cx, () => act("bot_chat", { key: c.key, drop: true })))))));
  }

  /** A delete button that asks once more in its place. */
  sure(t, id, tip, action) {
    if (this.asked !== id) return iconButton(t, id, "trash", tip, (cx) => { this.asked = id; cx.notify(); });
    return h_flex().gap(4).flex_none().child(button(t, `${id}-yes`, "Delete", (cx) => { this.asked = null; action(cx); }, { danger: true })).child(iconButton(t, `${id}-no`, "close", "Cancel", (cx) => { this.asked = null; cx.notify(); }));
  }

  workers(t, bot) {
    const list = workersOf(bot.id);
    if (!list.length) return null;
    return v_flex().gap(4).child(this.head(t, "Workers", list.length)).children(list.map((x) => h_flex().id(`w-${x.address}`).h(36).px(10).gap(10).items_center().rounded(9).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openWorker(x))
      .child(dot(t, { state: x.status === "error" ? "failed" : x.status ?? "idle", unread: x.status === "done" })).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(workerName(x)))
      .child(div().flex_none().max_w(220).truncate().text_size(11.5).text_color(t.dim).child(baseName(x.cwd))).child(glyph("terminal", 12, t.dim))));
  }

  editJob(a, cx) {
    this.editing = a?.id ?? "new";
    this.job.name.set_value(a?.name ?? "");
    this.job.when.set_value(a?.cron ?? "weekdays 09:00");
    this.job.prompt.set_value(a?.prompt ?? "");
    cx.notify();
  }

  schedules(t, bot) {
    const list = bot.automations.filter((a) => !a.proposed);
    const paint = { done: t.ansi2, failed: t.blocked, running: t.working, skipped: t.dim, cancelled: t.dim }, word = { done: "Done", failed: "Failed", running: "Running", skipped: "Skipped (the run before was still going)", cancelled: "Stopped" };
    return v_flex().gap(6).child(this.head(t, "Schedules", list.length || null, this.editing !== "new" && button(t, "job-new", "Add schedule", (cx) => this.editJob(null, cx), { iconName: "plus" })))
      .when(this.editing === "new", (e) => e.child(this.jobForm(t, bot, null)))
      .when(!list.length && this.editing !== "new", (e) => e.child(div().text_size(12.5).text_color(t.dim).whitespace_normal().child("Starts work in a new chat at a set time. You can also ask the bot for one in a chat.")))
      .children(list.map((a) => (this.editing === a.id ? this.jobForm(t, bot, a) : h_flex().id(`job-${a.id}`).px(10).py(7).gap(10).items_center().rounded(9).hover((s) => s.bg(t.hover))
        .child(div().id(`job-on-${a.id}`).w(28).h(16).flex_none().rounded(8).p(2).cursor_pointer().tooltip(a.enabled ? "Pause" : "Turn on").bg(a.enabled ? t.accent : t.raised).on_click((_e, cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, enabled: !a.enabled })))
          .child(div().size(12).rounded(6).bg(a.enabled ? t.accent_foreground : t.dim).ml(a.enabled ? 12 : 0)))
        .child(v_flex().flex_1().min_w(0).child(div().truncate().text_color(a.enabled ? t.foreground : t.muted).child(a.name)).child(div().truncate().text_size(11.5).text_color(t.dim).child(`${spoken(a.cron)}${a.nextAt ? ` · next ${when(a.nextAt)}` : ""}`)))
        .child(h_flex().gap(3).flex_none().children(a.runs.slice(0, 6).reverse().map((r, i) => div().id(`run-${a.id}-${i}`).w(5).h(14).rounded(2).bg(paint[r.state] ?? t.dim).tooltip(`${when(r.at)} ${word[r.state] ?? r.state}${r.late ? " (started late)" : ""}${r.took ? ` · ${duration(r.took)}` : ""}${r.error ? `\n${r.error}` : ""}`))))
        .child(iconButton(t, `job-run-${a.id}`, "play", "Run now", (cx) => this.do(cx, () => act("bot_run", { id: bot.id, automation: a.id }))))
        .child(iconButton(t, `job-edit-${a.id}`, "edit", "Edit", (cx) => this.editJob(a, cx)))
        .child(this.sure(t, `job-drop-${a.id}`, "Delete schedule", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, drop: true })))))));
  }

  jobForm(t, bot, a) {
    const set = [["Hourly", "hourly"], ["Daily 9:00", "daily 09:00"], ["Weekdays 9:00", "weekdays 09:00"], ["Every Monday", "weekly mon 09:00"]];
    const box = (child) => h_flex().min_h(32).px(10).py(5).items_center().rounded(8).bg(t.background).border_1().border_color(t.border).child(child);
    return v_flex().p(12).gap(9).rounded(12).bg(t.surface).border_1().border_color(t.border)
      .child(box(Input.new(this.job.name).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)))
      .child(h_flex().flex_wrap().gap(6).items_center().child(box(Input.new(this.job.when).w(150).text_size(12.5).font_family(mono()).text_color(t.foreground))).children(set.map(([label, value]) => button(t, `when-${value}`, label, (cx) => { this.job.when.set_value(value); cx.notify(); }))))
      .child(box(Textarea.new(this.job.prompt).w_full().text_size(12.5).text_color(t.foreground)))
      .child(div().text_size(11.5).text_color(t.dim).whitespace_normal().child("Five cron fields work too. It runs while the computer is on, once Herdr has been opened. Work that needs approval waits for you."))
      .child(h_flex().gap(8).justify_end().child(button(t, "job-cancel", "Cancel", (cx) => { this.editing = null; cx.notify(); }))
        .child(button(t, "job-save", a ? "Save" : "Add", (cx) => this.do(cx, async () => { await act("bot_schedule", { id: bot.id, automation: a?.id, name: this.job.name.value(), when: this.job.when.value(), prompt: this.job.prompt.value() }); this.editing = null; }), { primary: true })));
  }

  memory(t, bot) {
    const write = this.writing;
    return v_flex().gap(8).pb(12).child(this.head(t, "Memory", null, write ? button(t, "mem-cancel", "Cancel", (cx) => { this.writing = false; cx.notify(); }) : null,
      write ? button(t, "mem-save", "Save", (cx) => this.do(cx, async () => { await act("bot_memory", { id: bot.id, text: this.notes.value() }); this.writing = false; }), { primary: true })
        : button(t, "mem-edit", "Edit", (cx) => { this.notes.set_value(bot.memory); this.writing = true; cx.notify(); }, { iconName: "edit" })))
      .child(div().px(14).py(11).rounded(12).bg(t.surface).border_1().border_color(t.border).child(write ? Textarea.new(this.notes).w_full().text_size(12.5).text_color(t.foreground)
        : bot.memory ? TextView.markdown(`memory-${bot.id}`, bot.memory).raw_html(false).selectable(true).text_size(12.5).line_height(1.6)
          : div().text_size(12.5).text_color(t.dim).whitespace_normal().child("Nothing yet. The bot writes down what is worth keeping from its chats.")));
  }
}

// ---- making or changing one

export class BotEdit {
  constructor(p) {
    this.overlay = p.overlay;
    this.id = p.id ?? null;
    const bot = botOf(this.id);
    this.bot = bot;
    Object.assign(this, { emoji: bot?.emoji ?? FACES[bots().length % FACES.length], color: bot?.color ?? COLORS[bots().length % COLORS.length], agent: bot?.agent ?? "claude", cwd: bot && !bot.own ? bot.cwd : null, keepMode: bot?.keepMode === true, schedules: [] });
    this.roles = new Map((bot?.spaces ?? []).map((s) => [s.id, { space: s, on: true, input: this.role(s.role) }]));
    this.name = InputState.new({ placeholder: "Name", value: bot?.name ?? "" });
    this.name.on("submit", (_e, cx) => this.save(cx));
    this.purpose = TextareaState.new({ placeholder: "Who is this bot, and what does it do?", value: bot?.purpose ?? "" });
    if (!checking()) this.name.focus();
  }

  role(value = "") { return InputState.new({ placeholder: "What for (e.g. frontend, experiments, notes)", value }); }
  flip(s) { const r = this.roles.get(s.id); if (r) r.on = !r.on; else this.roles.set(s.id, { space: s, on: true, input: this.role() }); }
  chosen() { return [...this.roles.values()].filter((r) => r.on).map((r) => { const s = spaceNow(r.space); return { id: s.id, name: s.name, folder: s.folder, machine: s.machine, role: r.input.value() }; }); }

  spaces(t) {
    const gone = [...this.roles.values()].map((r) => spaceNow(r.space)).filter((s) => s.gone);
    return v_flex().gap(3).children([...spaces(), ...gone].map((s) => {
      const r = this.roles.get(s.id), on = r?.on === true;
      return h_flex().w_full().min_h(32).px(8).gap(9).items_center().rounded(9).bg(on ? t.surface : CLEAR)
        .child(h_flex().id(`pick-${s.id}`).w(190).flex_none().h(30).gap(9).items_center().cursor_pointer().tooltip([s.machine, s.folder].filter(Boolean).join(" · ")).on_click((_e, cx) => { this.flip(s); cx.notify(); })
          .child(div().size(16).flex().flex_none().items_center().justify_center().rounded(4).border_1().border_color(on ? t.accent : t.border).bg(on ? t.accent : CLEAR).when(on, (e) => e.child(glyph("check", 11, t.accent_foreground))))
          .child(div().min_w(0).truncate().text_color(s.gone ? t.dim : t.foreground).child(s.name)).when(Boolean(s.machine), (e) => e.child(div().flex_none().max_w(70).truncate().text_size(11).text_color(t.dim).child(s.machine))))
        .child(on ? div().flex_1().min_w(0).child(Input.new(r.input).w_full().text_size(12.5).text_color(t.foreground)) : div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(s.gone ? "Closed Space" : baseName(s.folder)));
    }));
  }

  save(cx) {
    cx.spawn(async (cx) => {
      try {
        const { id } = await act("bot_save", { id: this.id, name: this.name.value(), purpose: this.purpose.value(), emoji: this.emoji, color: this.color, agent: this.agent, cwd: this.cwd, keepMode: this.keepMode, spaces: this.chosen(), schedules: this.schedules });
        closeOverlay(this.overlay);
        if (!this.id) openBot(id);
      } catch (e) { this.problem = e.message; cx.notify(); }
    });
  }

  render() {
    const t = theme(), pick = (fn) => (_e, cx) => { fn(); cx.notify(); };
    const label = (text) => div().text_size(12).text_color(t.muted).child(text);
    const box = (child) => h_flex().w_full().min_h(34).px(11).py(6).items_center().rounded(9).bg(t.background).border_1().border_color(t.border).child(child);
    return v_flex().size_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .child(v_flex().id("edit-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(18).gap(14)
        .child(h_flex().gap(12).items_center().child(face(t, this, 40)).child(div().text_size(16).font_semibold().child(this.id ? "Bot settings" : "New bot")))
        .when(!this.id, (e) => e.child(h_flex().flex_wrap().gap(6).children(TEMPLATES.map((m, i) => button(t, `tpl-${i}`, `${m.emoji} ${m.name}`, (cx) => { this.name.set_value(m.name); this.purpose.set_value(m.purpose); Object.assign(this, { emoji: m.emoji, color: m.color, schedules: m.schedules }); cx.notify(); })))))
        .child(box(Input.new(this.name).flex_1().min_w(0).text_size(13.5).text_color(t.foreground)))
        .child(h_flex().flex_wrap().gap(4).children(FACES.map((f, i) => div().id(`face-${i}`).size(30).flex().items_center().justify_center().rounded(8).cursor_pointer().text_size(16).bg(this.emoji === f ? tint(this.color, "40") : CLEAR).hover((s) => s.bg(t.hover)).on_click(pick(() => { this.emoji = f; })).child(f))))
        .child(h_flex().gap(8).children(COLORS.map((c, i) => div().id(`color-${i}`).size(20).rounded(10).cursor_pointer().bg(c).border_2().border_color(this.color === c ? t.foreground : CLEAR).on_click(pick(() => { this.color = c; })))))
        .child(v_flex().gap(6).child(label("Purpose")).child(box(div().w_full().h(92).child(Textarea.new(this.purpose).size_full().text_size(13).text_color(t.foreground)))))
        .child(v_flex().gap(6).child(label("Agent")).child(h_flex().gap(6).children(AGENTS.map((a) => h_flex().id(`edit-agent-${a.id}`).flex_1().h(34).gap(7).items_center().justify_center().rounded(9).cursor_pointer().border_1().border_color(this.agent === a.id ? t.accent : t.border).bg(this.agent === a.id ? tint(t.accent, "14") : t.surface).on_click(pick(() => { this.agent = a.id; })).child(mark(t, a, 14)).child(a.short)))))
        .child(v_flex().gap(6).child(label("Working folder")).child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(this.cwd ? t.foreground : t.dim).child(this.cwd ?? "The bot's own folder"))
          .when(Boolean(this.cwd), (e) => e.child(iconButton(t, "folder-none", "close", "Use the bot's own folder", (cx) => { this.cwd = null; cx.notify(); })))
          .child(button(t, "folder", "Choose", (cx) => cx.spawn(async (cx) => { const d = await pickFolder({ prompt: "Work here" }).catch(() => null); if (d) this.cwd = d; cx.notify(); })))))
        .when(spaces().length > 0 || this.roles.size > 0, (e) => e.child(v_flex().gap(6).child(label("Spaces it works in, and what for")).child(this.spaces(t))))
        .child(h_flex().id("keep-mode").gap(10).items_start().cursor_pointer().on_click(pick(() => { this.keepMode = !this.keepMode; }))
          .child(div().mt(2).size(16).flex().flex_none().items_center().justify_center().rounded(4).border_1().border_color(this.keepMode ? t.accent : t.border).bg(this.keepMode ? t.accent : CLEAR).when(this.keepMode, (e) => e.child(glyph("check", 11, t.accent_foreground))))
          .child(v_flex().flex_1().min_w(0).child("Use the permission mode in all sessions and schedules").child(div().text_size(11.5).text_color(t.dim).whitespace_normal().child("Follows the mode last picked in one of the bot's chats. When off, each session starts in the agent's default mode."))))
        .when(this.schedules.length > 0, (e) => e.child(div().text_size(12).text_color(t.dim).child(`Comes with ${this.schedules.length} schedule${this.schedules.length === 1 ? "" : "s"}, turned off`)))
        .when(Boolean(this.id && this.bot && (this.agent !== this.bot.agent || this.cwd !== (this.bot.own ? null : this.bot.cwd))), (e) => e.child(div().text_size(12).text_color(t.muted).whitespace_normal().child("A new agent or folder starts a new home chat. The old one stays in the session list.")))
        .when(Boolean(this.problem), (e) => e.child(div().text_size(12.5).text_color(t.blocked).whitespace_normal().child(this.problem))))
      .child(h_flex().flex_none().px(18).py(12).gap(8).items_center().border_t_1().border_color(t.border)
        .when(Boolean(this.id), (e) => e.child(button(t, "bot-delete", this.sure ? "Really delete" : "Delete bot", (cx) => { if (!this.sure) { this.sure = true; return cx.notify(); } cx.spawn(async (cx) => { try { await act("bot_delete", { id: this.id }); closeOverlay(this.overlay); } catch (e) { this.problem = e.message; cx.notify(); } }); }, { danger: true })))
        .child(div().flex_1()).child(button(t, "edit-cancel", "Cancel", () => closeOverlay(this.overlay))).child(button(t, "edit-save", this.id ? "Save" : "Create", (cx) => this.save(cx), { primary: true })));
  }
}
