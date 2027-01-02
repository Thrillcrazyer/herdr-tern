// Bots on screen: the sidebar's list, a bot's own page (what needs you, one box for new work and
// routines, its chats, memory and spaces) and the dialog that makes or changes one. bridge/bots.mjs keeps them.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea, TextView } from "gpui-base";
import { theme, settings, window as win, run, exec, hc, openOverlay, closeOverlay, focused, panes, spaces, terminals, notify, shared, setShared, checking, home, appHome, readTextFile, pickFolder, knownAgents } from "herdr";
import { AGENTS, MOD, agentOf, lookAgents, present, announce, api, arrived, baseName, botPage, botSpace, newKey, openChats, ownPane, place, rooms } from "./api.js";
import { button, duration, glyph, iconButton, mark, mono, sideTheme, spinner } from "./ui.js";
import { PALETTE } from "./palette.js";
import { SMALL, glance } from "./herd.js";
import { Moves, sway } from "./motion.js";
import { asSide } from "./shell.js";
import { WEEK, clock, cronOf, daily, heard, isDaily, isWeekdays, planOf, spoken, timeOf } from "./when.js";

const CLEAR = "#00000000";
const [AQUA, ORANGE, JASMINE, GRAPE, DOVE, SUN, CORAL] = PALETTE.map((c) => c.dark);
const COLORS = [AQUA, JASMINE, SUN, CORAL, GRAPE, DOVE, ORANGE];
// Bots made with the colors there were before have the nearest of these.
const SOFT = { "#61afef": AQUA, "#98c379": JASMINE, "#e5c07b": SUN, "#e06c75": CORAL, "#c678dd": GRAPE, "#56b6c2": AQUA,
  "#a9cdf0": AQUA, "#b9d9a6": JASMINE, "#f0d79c": SUN, "#f0b0b5": CORAL, "#d6b3e6": GRAPE, "#a3d8dd": AQUA };
const soft = (color) => SOFT[color?.toLowerCase()] ?? color;
const TEMPLATES = [
  { name: "Briefing", color: COLORS[1], purpose: "Look at what changed in the working folder since yesterday and sum up briefly what to pick up today. Don't change files.",
    routine: { name: "Morning briefing", cron: "0 9 * * 1-5", prompt: "Look at the files and commits that changed since yesterday, and give me today's work in five lines or fewer." } },
  { name: "Reviewer", color: COLORS[0], purpose: "Read uncommitted changes and recent commits, and report only real bugs. Give the file, the line and an input that goes wrong. Don't change code.",
    routine: { name: "Evening review", cron: "0 18 * * 1-5", prompt: "Review today's commits and uncommitted changes. Report only real bugs." } },
  { name: "Paper scout", color: COLORS[4], purpose: "Find new papers on the research topic I set, and sum up the main point and how it relates. Only link sources you have opened yourself.",
    routine: { name: "New papers", cron: "0 9 * * *", prompt: "Find related papers that are new since the last run and sum up at most five. Add a link to each and how it relates to our topic." } },
];
const IDEAS = TEMPLATES.map((m) => m.routine);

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
    const say = (title, level) => notify({ title: `${b.name}: ${title}`, body: c.title ?? "", level, action: botPage(b.id) ? { name: "pane.focus", args: { pane: botPage(b.id).pane } } : { name: "tab.new", args: { name: b.name, ...(botSpace() ? { space: botSpace().id } : {}), mod: MOD, props: { view: "bot", id: b.id, key: newKey() } } } });
    if (c.asks.length > (old?.asks.length ?? 0)) say(c.asks.at(-1).options.length ? "Needs your approval" : "Has a question", "warning");
    else if (c.unread && !old?.unread) say(c.state === "failed" ? "Stopped" : "Done", c.state === "failed" ? "error" : "success");
  }
}

// ---- opening

/** Shows what stands in the bots' Space; what was opened elsewhere before moves there. False: it isn't open. */
const moved = new Set(); // panes told to close: they are still listed for a moment
function shownIn(pane) {
  if (moved.has(pane)) return false;
  const tab = panes().find((p) => p.pane === pane)?.tab, space = tab && spaces().find((s) => s.tabs.some((x) => x.id === tab));
  if (!space) return false;
  // Closing a Space's last pane would end that Space.
  if (space.id === botSpace()?.id || (space.tabs.length === 1 && space.tabs[0].panes === 1)) { run("pane.focus", { pane }); return true; }
  moved.add(pane);
  run("pane.close", { pane });
  return false;
}

/** A bot's page (no id: all of them), always at the same place: its tab in the Space "Bot". */
export function openBot(id = null) {
  const page = botPage(id ?? "all");
  if (page && shownIn(page.pane)) return;
  place({ bot: id ?? "all" }, { view: "bot", id, key: newKey() }, botOf(id)?.name ?? "Bots");
}

/** A chat of a bot, beside its page. */
export function openBotChat(bot, chat) {
  const there = openChats().find((c) => c.key === chat.key);
  if (there && shownIn(there.pane)) return;
  openBot(bot.id);
  place({ bot: bot.id }, { view: "chat", agent: chat.agent ?? bot.agent, cwd: bot.cwd, key: chat.key }, chat.title ?? bot.name);
}
export const openHome = (bot) => openBotChat(bot, bot.chats.find((c) => c.home));

export const editBot = (id = null, more = false) => openOverlay({ mod: MOD, kind: "dialog", width: 520, height: more ? 640 : 480, props: { view: "bot-edit", id, more } });

/** Terminals in Herdr that work for a bot: started here, or by the bot itself with the same label. */
let held = null; // all bots' terminals while the sidebar is drawn: asking takes half a millisecond, and each bot asks six times
const allWorkers = () => terminals().filter((x) => x.state === "live" && x.labels?.["tern.bot"]);
export const workersOf = (id) => (held ?? allWorkers()).filter((x) => x.labels["tern.bot"] === id);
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

const needsYou = (bot) => bot.chats.reduce((n, c) => n + (c.asks.length ? 1 : 0) + (c.state === "failed" ? 1 : 0), 0) + bot.automations.filter((a) => a.proposed).length + workersOf(bot.id).filter((x) => x.status === "blocked").length;
const busyOf = (bot) => bot.chats.filter((c) => c.state === "working" || (c.helpers && c.state === "ready")).length + workersOf(bot.id).filter((x) => x.status === "working").length;
const routines = (bot) => bot.automations.filter((a) => !a.proposed);
const nextOf = (bot) => routines(bot).filter((a) => a.enabled && a.nextAt).sort((a, b) => a.nextAt - b.nextAt)[0] ?? null;

/** Herdy's look follows what its bot is up to. */
function moodOf(bot) {
  if (!bot?.chats) return "idle";
  if (bot.chats.some((c) => c.state === "failed")) return "fail";
  if (needsYou(bot)) return "ask";
  if (busyOf(bot)) return "work";
  if (bot.chats.some((c) => c.unread)) return "done";
  return routines(bot).length && !nextOf(bot) ? "sleep" : "idle";
}

/** Each bot blinks at a pace of its own, so that a list of them doesn't blink as one. */
const blinkEvery = (id) => 3400 + [...String(id ?? "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1700, 0) * 577 % 1700;

const EYES = "#15171b";
/** A pixel of the screen, which everything is put at whole ones of. Herdr doesn't tell how fine a screen is: a Mac's has two for one. */
const pixel = () => 1 / ((settings()?.zoom ?? 1) * (win()?.platform === "macos" ? 2 : 1));
/** A Border Collie, over the herd of agents: round, in the bot's color, with a white blaze, ears folded at the tip and two eyes, no more.
 *  It is never quite still. All of it moves at a pace of the bot's own; large, natively and without a render. */
function face(t, bot, size, mood = moodOf(bot.chats ? bot : botOf(bot.id))) {
  const layer = (part, color) => div().absolute().top(0).left(0).child(glyph(`dog/${part}`, size, color)), group = () => div().absolute().top(0).left(0).size(size);
  const coat = soft(bot.color), pace = blinkEvery(bot.id), small = size <= SMALL && mood !== "work"; // small and calm it is drawn only when it looks different
  const up = (el, by, period) => (small ? el.top(sway(size * by, -size * by, Math.round(period), pixel())) : el.loop("top", { from: size * by, to: -size * by, period: Math.round(period) }));
  const ears = group().child(layer("ears", coat)).child(layer("inner", "#0000003d")), eyes = group().child(layer(mood, EYES))
    // At work the cursor blinks. Otherwise the eyes shut for a moment now and then: far below 0 most of the way, the lids show only at the top of the swing.
    .when(mood === "work", (e) => e.child(layer("cursor", EYES).loop("opacity", { from: 1, to: 0.1, period: 1100 })))
    .when(["idle", "ask", "done"].includes(mood), (e) => { const lids = group().child(layer("lids", coat)).child(layer("shut", EYES)); return e.child(small ? lids.opacity(sway(-90, 1, pace, 0.25, 0)) : lids.loop("opacity", { from: -90, to: 1, period: pace })); });
  // Calm, it breathes, pricks its ears and looks about, its eyes going further than its muzzle, as a head that turns; at work it hops; with something new it bobs; asleep it only breathes.
  const [breath, every, prick, beat] = { work: [0.04, 900, 0.03, 450], done: [0.03, 1100, 0.025, 550], ask: [0.02, 1500, 0.03, 700], sleep: [0.012, 3600, 0, 0], fail: [0, 0, 0, 0] }[mood] ?? [0.018, pace * 0.6, 0.022, pace * 0.37];
  const turn = (el, by, high) => (["idle", "done", "ask"].includes(mood) ? glance(el, size, size * by, size * high, pace * 5) : el);
  const dog = group().child(prick ? up(ears, prick, beat) : ears).child(layer("head", coat)).child(turn(group().child(layer("blaze", "#fffffff0")), 0.045, 0.014)).child(turn(eyes, 0.075, 0.055));
  return div().relative().size(size).flex_none().child(breath ? up(dog, breath, every) : dog);
}
export { face as botFace };

const rank = { blocked: 0, failed: 1, working: 2, starting: 2, ready: 3, idle: 3 };
function dot(t, c) {
  if (c.state === "working" || c.state === "starting") return spinner(t.working, 11);
  const color = c.state === "blocked" || c.state === "failed" ? t.blocked : c.unread ? t.done : null;
  return div().size(11).flex().flex_none().items_center().justify_center().child(div().size(7).rounded(4).bg(color ?? CLEAR).border_1().border_color(color ?? t.dim));
}
const name = (c) => c.title ?? (c.home ? "Home chat" : "New chat");

function ago(at) {
  const s = (Date.now() - at) / 1000;
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}
/** "09:00" today, "tomorrow 09:00", else with its day. */
function soon(at) {
  const d = new Date(at), days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400_000), time = clock({ h: d.getHours(), m: d.getMinutes() });
  return days === 0 ? time : days === 1 ? `tomorrow ${time}` : days > 0 && days < 7 ? `${WEEK[d.getDay()]} ${time}` : `${d.getMonth() + 1}/${d.getDate()} ${time}`;
}

/** What a bot is up to, in a few words. */
function status(bot) {
  const need = needsYou(bot), busy = busyOf(bot), next = nextOf(bot);
  return need ? `Needs you${need > 1 ? ` · ${need}` : ""}` : busy ? `Working${busy > 1 ? ` · ${busy}` : ""}` : next ? `Next: ${next.name}, ${soon(next.nextAt)}` : routines(bot).length ? "Routines paused" : "Ready";
}

/** A bot's space as it is now, else as it was when it was chosen (`gone`). */
const spaceNow = (s) => { const now = spaces().find((x) => x.id === s.id); return now ? { ...s, name: now.name, folder: now.folder || s.folder, status: now.status, tabs: now.tabs.length } : { ...s, gone: true }; };
const spaceName = (bot, id) => { const s = bot.spaces.find((x) => x.id === id); return s ? spaceNow(s).name : null; };

/** A choice among a few, as plain words: the chosen one is lit. */
const word = (t, id, on, label, action, tip = null) => div().id(id).h(26).px(9).flex().flex_none().items_center().rounded(7).cursor_pointer().max_w(180).truncate().text_size(12)
  .bg(on ? t.selected : CLEAR).text_color(on ? t.foreground : t.dim).when(!on, (e) => e.hover((s) => s.bg(t.hover))).when(Boolean(tip), (e) => e.tooltip(tip)).on_click((_e, cx) => { cx.stop_propagation(); action(cx); cx.notify(); }).child(label);

function toggle(t, id, on, tip, action) {
  return div().id(id).w(28).h(16).flex_none().rounded(8).p(2).cursor_pointer().tooltip(tip).bg(on ? t.accent : t.raised).on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
    .child(div().size(12).rounded(6).bg(on ? t.accent_foreground : t.dim).ml(on ? 12 : 0));
}

/** Picks when: now (where that can be), every day, some days, every hour, or cron. */
class When {
  constructor(id, plan, { now = false } = {}) {
    this.id = id;
    this.now = now;
    this.time = InputState.new({ placeholder: "09:00" });
    this.cron = InputState.new({ placeholder: "0 9 1 * *" });
    this.time.on("change", (_e, cx) => { const at = timeOf(this.time.value()); if (at && this.plan.kind === "days") Object.assign(this.plan, at); cx.notify(); });
    this.set(plan);
  }

  set(plan) {
    this.plan = plan.kind === "days" ? { ...plan, days: [...plan.days] } : { ...plan };
    this.pick = plan.kind === "days" && !isDaily(plan) && !isWeekdays(plan);
    if (plan.kind === "days") this.time.set_value(clock(plan));
    if (plan.kind === "cron") this.cron.set_value(plan.cron);
  }

  /** As cron; null for now. */
  value() {
    if (this.plan.kind === "days" && !timeOf(this.time.value())) throw new Error("Write the time like 09:00");
    return cronOf(this.plan.kind === "cron" ? { kind: "cron", cron: this.cron.value() } : this.plan);
  }

  render(t, touched = () => {}) {
    const p = this.plan, at = p.kind === "days" ? p : { h: 9, m: 0 }, days = p.kind === "days";
    const to = (plan, pick = false) => () => { this.set(plan); this.pick = pick; touched(); };
    const small = (child) => h_flex().h(26).px(8).items_center().flex_none().rounded(7).bg(t.background).border_1().border_color(t.border).child(child);
    return h_flex().flex_wrap().gap(2).items_center()
      .when(this.now, (e) => e.child(word(t, `${this.id}-now`, p.kind === "now", "Now", to({ kind: "now" }))))
      .child(word(t, `${this.id}-daily`, days && !this.pick && isDaily(p), "Every day", to(daily(at.h, at.m))))
      .child(word(t, `${this.id}-work`, days && !this.pick && isWeekdays(p), "Weekdays", to(daily(at.h, at.m, [1, 2, 3, 4, 5]))))
      .child(word(t, `${this.id}-pick`, days && this.pick, "Days", to(days ? p : daily(9, 0, [new Date().getDay()]), true)))
      .child(word(t, `${this.id}-hour`, p.kind === "hourly", "Hourly", to({ kind: "hourly" })))
      .when(p.kind === "cron" || !this.now, (e) => e.child(word(t, `${this.id}-cron`, p.kind === "cron", "Cron", to({ kind: "cron", cron: this.cron.value() || "0 9 1 * *" }), "Five cron fields, at least 10 minutes apart")))
      .when(days, (e) => e.child(div().w(6)).child(small(Input.new(this.time).w(44).text_size(12).font_family(mono()).text_color(timeOf(this.time.value()) ? t.foreground : t.blocked))))
      .when(p.kind === "cron", (e) => e.child(small(Input.new(this.cron).w(110).text_size(12).font_family(mono()).text_color(t.foreground))))
      .when(days && this.pick, (e) => e.child(h_flex().w_full().pt(4).gap(3).children([1, 2, 3, 4, 5, 6, 0].map((d) => { const on = p.days.includes(d);
        return word(t, `${this.id}-d${d}`, on, WEEK[d], () => { p.days = on ? p.days.filter((x) => x !== d) : [...p.days, d].sort(); touched(); }); }))));
  }
}

// ---- the sidebar

/** The name over the list: opens all bots; beside it, a new one. */
function botsHead(t) {
  return h_flex().h(24).flex_none().pl(8).gap(6).items_center().text_size(11.5).font_medium().text_color(t.muted)
    .child(div().id("bots-all").flex_1().cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => openBot()).child("Bots"))
    .child(iconButton(t, "bot-new", "plus", "New bot", () => editBot()));
}

function botRows(t, cx, moves) {
  const folds = shared("tern.bots.open") ?? {}, here = focused()?.pane, open = new Map(openChats().map((c) => [c.key, c.pane]));
  const rows = [], places = [];
  let y = 0;
  const add = (key, high, el) => { places.push([key, y]); y += high + 1; rows.push(el); };
  for (const b of bots()) {
    const need = needsYou(b), list = [...b.chats].sort((x, y) => (y.home ? 1 : 0) - (x.home ? 1 : 0) || rank[x.state] - rank[y.state] || y.at - x.at), work = workersOf(b.id), many = folds[b.id] === true;
    add(b.id, 34, h_flex().id(`bot-${b.id}`).h(34).flex_none().px(6).gap(9).items_center().rounded(8).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(status(b))
      .on_click(() => openBot(b.id)).on_mouse_down("right", () => openHome(b))
      .child(face(t, b, 26)).child(div().flex_1().min_w(0).truncate().child(b.name))
      .when(need > 0, (e) => e.child(div().size(7).flex_none().rounded(4).bg(t.blocked)))
      .child(iconButton(t, `bot-fold-${b.id}`, many ? "down" : "right", many ? "Collapse" : `Chats: ${list.length + work.length}`, () => setShared("tern.bots.open", { ...folds, [b.id]: !many }))));
    if (!many) continue;
    for (const c of list.slice(0, 12)) add(`chat ${c.key}`, 26, h_flex().id(`botchat-${c.key}`).h(26).flex_none().ml(17).pl(12).pr(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12)
      .bg(open.has(c.key) && open.get(c.key) === here ? t.selected : CLEAR).text_color(open.has(c.key) ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click(() => openBotChat(b, c))
      .child(dot(t, c)).child(div().flex_1().min_w(0).truncate().child(name(c))).when(Boolean(c.space), (e) => e.child(div().flex_none().max_w(80).truncate().text_size(11).text_color(t.dim).child(spaceName(b, c.space) ?? ""))).when(Boolean(c.automation), (e) => e.child(glyph("clock", 11, t.dim))));
    for (const x of work) add(`work ${x.address}`, 26, h_flex().id(`worker-${x.address}`).h(26).flex_none().ml(17).pl(12).pr(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover)).on_click(() => openWorker(x))
      .child(dot(t, { state: x.status === "error" ? "failed" : x.status ?? "idle" })).child(div().flex_1().min_w(0).truncate().child(workerName(x))).child(glyph("branch", 11, t.dim)));
  }
  if (failed || (data && !rows.length)) add("none", 26, div().id("bots-none").px(8).py(4).cursor_pointer().text_size(12).text_color(failed ? t.blocked : t.dim).whitespace_normal().on_click(() => editBot()).child(failed ?? "Make your first bot"));
  moves.look(cx, places);
  return rows.map((el, n) => moves.row(places[n][0], el));
}

/** The sidebar's Bots block; folded to a rail it shows faces only. */
export class BotList {
  constructor(_p, cx) {
    this.width = 268;
    this.moves = new Moves("bot-row", { left: -12, top: 0 });
    if (checking()) return;
    cx.timer.every(1000, (cx) => follow(cx));
  }

  reads() {
    const folds = shared("tern.bots.open") ?? {}, work = this.work = allWorkers(), open = bots().some((b) => folds[b.id] === true);
    return JSON.stringify([seen, failed, folds, Math.floor(Date.now() / 60_000), work.map((x) => [x.address, x.status, workerName(x)]), open && [focused()?.pane, openChats().map((c) => [c.key, c.pane]), spaces().map((s) => [s.id, s.name])]]);
  }

  render(cx) {
    held = this.work ?? null;
    try { return this.draw(cx); } finally { held = null; }
  }

  draw(cx) {
    const t = sideTheme(), narrow = this.width < 130;
    const root = v_flex().id("tern-bots").size_full().px(8).py(6).gap(4).text_size(12.5).text_color(t.foreground)
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    if (narrow) return root.items_center().overflow_y_scrollbar().children(bots().map((b) => div().id(`bot-${b.id}`).flex_none().cursor_pointer().tooltip(`${b.name}\n${status(b)}`).on_click(() => openBot(b.id)).on_mouse_down("right", () => openHome(b)).child(face(t, b, 26))));
    return root.child(botsHead(t)).child(v_flex().id("tern-bot-rows").flex_1().min_h(0).gap(1).overflow_y_scrollbar().children(botRows(t, cx, this.moves)));
  }
}
asSide(BotList);

// ---- a bot's page

export class BotView {
  constructor(p, cx) {
    this.id = p.id ?? null;
    this.key = p.key ?? "bot";
    this.count = 1;
    this.where = new Set(); // the spaces new work goes to; none: the bot's own folder
    this.width = 700;
    this.open = new Set(); // what is unfolded: "options", "chats", "memory", "spaces"
    this.when = new When("when", { kind: "now" }, { now: true });
    this.task = TextareaState.new({ placeholder: "What should it do?  e.g. every morning at 9, find new papers" });
    this.task.set_auto_grow(2, 8);
    this.task.on("change", (_e, cx) => { this.listen(); cx.notify(); });
    this.task.on("submit", (e, cx) => { if (!e?.shift) this.go(cx); });
    this.notes = TextareaState.new({ placeholder: "One per line" });
    this.notes.set_auto_grow(4, 16);
    this.job = { name: InputState.new({ placeholder: "Name" }), when: new When("job", daily()), prompt: TextareaState.new({ placeholder: "What to do then" }) };
    this.job.prompt.set_auto_grow(2, 8);
    this.handle = cx.focus_handle();
    for (const s of [this.task, this.notes, this.job.name, this.job.prompt]) s.on("focus", (_e, cx) => cx.timer.after(60, () => this.claim(true)));
    if (checking()) return;
    localStorage.setItem("key", this.key);
    let tries = 0;
    const settle = (cx) => {
      if (this.gone) return;
      this.claim();
      if (!this.pane) { if (++tries < 40) cx.timer.after(tries < 10 ? 60 : 400, settle); return; }
      if (focused()?.pane === this.pane) this.id ? this.task.focus() : this.handle.focus();
      arrived(this.key);
    };
    cx.timer.after(60, settle);
    follow(cx);
    cx.timer.every(1000, (cx) => { if (!win()?.visible) return; follow(cx); this.title(); if (botOf(this.id)?.chats.some((c) => c.state === "working")) cx.notify(); });
  }

  close() { this.gone = true; if (this.pane) rooms.delete(this.pane); announce("tern.pages", this.key, null); }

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
      this.problem = this.said = null;
      this.busy = true;
      cx.notify();
      try { await work(cx); } catch (e) { this.problem = e.message; }
      this.busy = false;
      cx.notify();
    });
  }

  flip(what) { return (_e, cx) => { if (!this.open.delete(what)) this.open.add(what); cx.notify(); }; }

  render() {
    const t = theme(), bot = this.id ? botOf(this.id) : null;
    const root = v_flex().id("tern-bot").size_full().bg(t.background).text_color(t.foreground).text_size(13).track_focus(this.handle)
      .on_size_change((s, cx) => { const z = settings()?.zoom ?? 1; this.width = s.width / z; if (this.pane) rooms.set(this.pane, { w: this.width, h: s.height / z }); cx.notify(); });
    const page = (...parts) => root.child(v_flex().id("bot-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(h_flex().w_full().justify_center().px(this.width < 460 ? 12 : 24).pt(24).pb(32)
      .child(v_flex().w_full().max_w(640).min_w(0).gap(24).children(parts.filter(Boolean)))));
    if (this.id && !bot) return root.items_center().justify_center().text_color(t.dim).child(failed ?? (data ? "This bot was deleted" : spinner(t.accent, 16)));
    if (!bot) return page(...this.gallery(t));
    return page(this.top(t, bot), this.needs(t, bot), this.composer(t, bot), this.routines(t, bot), this.chats(t, bot), this.rest(t, bot));
  }

  gallery(t) {
    const none = { color: COLORS[0] };
    if (!bots().length) return [v_flex().pt(40).gap(14).items_center().child(face(t, none, 88, failed ? "fail" : "idle")).child(div().text_size(16).font_semibold().child("No bots yet"))
      .child(div().max_w(340).text_center().text_color(t.dim).whitespace_normal().line_height(1.5).child(failed ?? "Give one a job, and it does it every day.")).child(button(t, "gallery-new", "New bot", () => editBot(), { primary: true }))];
    return [h_flex().items_center().child(div().flex_1().text_size(18).font_semibold().child("Bots")).child(button(t, "gallery-new", "New bot", () => editBot(), { iconName: "plus" })),
      v_flex().gap(2).children(bots().map((b) => h_flex().id(`card-${b.id}`).px(10).py(10).gap(14).items_center().rounded(12).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openBot(b.id)).child(face(t, b, 40))
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().truncate().font_semibold().child(b.name)).child(div().truncate().text_size(12).text_color(needsYou(b) ? t.blocked : t.dim).child(status(b))))))];
  }

  top(t, bot) {
    return h_flex().gap(14).items_center().child(face(t, bot, 52, this.said ? "done" : moodOf(bot)))
      .child(v_flex().flex_1().min_w(0).gap(2).child(div().truncate().text_size(18).font_semibold().child(bot.name)).child(div().truncate().text_size(12).text_color(needsYou(bot) ? t.blocked : t.dim).child(status(bot))))
      .child(iconButton(t, "bot-edit", "edit", "Bot settings", () => editBot(bot.id)))
      .child(button(t, "bot-home", "Chat", () => openHome(bot)));
  }

  head(t, title, ...actions) { return h_flex().h(26).px(10).gap(8).items_center().child(div().flex_1().text_size(12).text_color(t.dim).child(title)).children(actions.filter(Boolean)); }

  needs(t, bot) {
    const asks = bot.chats.filter((c) => c.asks.length || c.state === "failed"), proposed = bot.automations.filter((a) => a.proposed);
    if (!asks.length && !proposed.length) return null;
    const card = (id, title, detail, ...actions) => v_flex().id(id).w_full().p(14).gap(10).rounded(12).bg(t.surface).border_1().border_color(t.border)
      .child(div().truncate().font_medium().child(title)).when(Boolean(detail), (e) => e.child(div().text_size(12).text_color(t.muted).whitespace_normal().line_height(1.5).child(detail)))
      .child(h_flex().flex_wrap().gap(8).children(actions));
    return v_flex().gap(8)
      .children(asks.map((c) => { const p = c.asks[0]; return p
        ? card(`ask-${c.key}`, name(c), [p.title, p.detail !== p.title && p.detail].filter(Boolean).join("\n"), ...p.options.map((o, i) => button(t, `ask-${c.key}-${i}`, o.name, (cx) => this.do(cx, () => act("answer", { key: c.key, id: p.id, option: o.id })), { primary: o.kind === "allow_once", danger: /^reject/.test(o.kind) })), button(t, `ask-open-${c.key}`, "Open chat", () => openBotChat(bot, c)))
        : card(`fail-${c.key}`, name(c), c.error ?? "The agent stopped", button(t, `fail-open-${c.key}`, "Open chat", () => openBotChat(bot, c), { primary: true }), button(t, `fail-again-${c.key}`, "Restart", (cx) => this.do(cx, () => act("restart", { key: c.key })))); }))
      .children(proposed.map((a) => card(`plan-${a.id}`, `${a.name} · ${spoken(a.cron)}`, a.prompt, button(t, `plan-on-${a.id}`, "Turn on", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, enabled: true })), { primary: true }),
        button(t, `plan-no-${a.id}`, "Not now", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, drop: true }))))));
  }

  // ---- new work: one box, for now or for every day

  /** A time in the sentence sets the picker, until the person picks one. */
  listen() {
    const text = this.task.value();
    if (!text.trim()) this.picked = false;
    if (this.picked) return;
    const h = heard(text);
    if (h) this.when.set(h.plan); else if (this.heard) this.when.set({ kind: "now" });
    this.heard = Boolean(h);
  }

  clear() { this.task.set_value(""); this.when.set({ kind: "now" }); this.picked = this.heard = false; }

  go(cx) { const bot = botOf(this.id); if (!bot || this.busy || !this.task.value().trim()) return; if (this.when.plan.kind === "now") this.start(cx, bot, true); else this.add(cx, bot); }

  add(cx, bot) {
    this.do(cx, async (cx) => {
      const text = this.task.value().trim(), prompt = (this.heard && heard(text)?.rest) || text, when = this.when.value();
      await act("bot_schedule", { id: bot.id, name: prompt.split("\n")[0], when, prompt });
      this.clear();
      const said = this.said = `Added · ${spoken(when)}`;
      cx.timer.after(5000, (cx) => { if (this.said === said) { this.said = null; cx.notify(); } });
    });
  }

  start(cx, bot, show) {
    const text = this.task.value().trim();
    this.do(cx, async () => {
      const { keys } = await act("bot_start", { id: bot.id, text, count: this.count, spaces: this.targets(bot).map((s) => s.id) });
      this.clear();
      if (show) for (const key of keys) openBotChat(bot, botOf(bot.id).chats.find((c) => c.key === key));
    });
  }

  targets(bot) { return bot.spaces.map(spaceNow).filter((s) => this.where.has(s.id)); }

  composer(t, bot) {
    const text = this.task.value().trim(), now = this.when.plan.kind === "now", more = now && this.open.has("options"), at = this.targets(bot), total = this.count * Math.max(1, at.length);
    const step = (by) => (cx) => { this.count = Math.max(1, Math.min(6, this.count + by)); cx.notify(); };
    return v_flex().gap(8)
      .child(v_flex().w_full().rounded(14).bg(t.surface).border_1().border_color(t.border)
        .child(div().px(14).pt(12).pb(6).child(Textarea.new(this.task).w_full().text_size(13.5).text_color(t.foreground)))
        .child(h_flex().px(8).pb(8).gap(8).items_end()
          .child(div().flex_1().min_w(0).child(this.when.render(t, () => { this.picked = true; })))
          .when(now, (e) => e.child(iconButton(t, "options", more ? "up" : "down", "More ways to start", (cx) => this.flip("options")(null, cx))))
          .child(this.busy ? div().p(7).child(spinner(t.accent, 14)) : button(t, "go", now ? (total > 1 ? `Start ${total}` : "Start") : "Add", (cx) => this.go(cx), { primary: Boolean(text) }).opacity(text ? 1 : 0.5)))
        .when(more, (e) => e.child(v_flex().px(8).pb(8).gap(6)
          .when(bot.spaces.length > 0, (x) => x.child(h_flex().flex_wrap().gap(2).child(word(t, "to-own", !at.length, bot.own ? "Bot folder" : baseName(bot.cwd), () => this.where.clear(), bot.cwd))
            .children(bot.spaces.map(spaceNow).filter((s) => !s.gone).map((s) => word(t, `to-${s.id}`, this.where.has(s.id), s.name, () => { if (!this.where.delete(s.id)) this.where.add(s.id); }, `${s.role || s.folder}${s.machine ? `\non ${s.machine}` : ""}`)))))
          .child(h_flex().flex_wrap().gap(8).items_center()
            .child(iconButton(t, "fewer", "minus", "One chat fewer", step(-1), { disabled: this.count === 1 })).child(div().text_size(12).text_color(t.muted).child(this.count > 1 ? `${this.count} side by side` : "1 chat")).child(iconButton(t, "more", "plus", "The same work in more chats", step(1), { disabled: this.count === 6 }))
            .child(div().flex_1())
            .child(text ? button(t, "behind", "In background", (cx) => this.start(cx, bot, false)) : button(t, "empty", "Empty chat", (cx) => this.start(cx, bot, true)))
            .when(Boolean(text), (x) => x.child(button(t, "as-worker", "As worker", (cx) => this.do(cx, async (cx) => { for (const s of at.length ? at : [null]) await startWorker(bot, text, s, cx); this.clear(); })).tooltip("Runs in a Herdr terminal. In a Git repository it gets a new worktree")))))))
      .when(Boolean(this.problem || this.said), (e) => e.child(div().px(4).text_size(12).text_color(this.problem ? t.blocked : t.dim).whitespace_normal().child(this.problem ?? this.said)))
      .when(!text && !this.said && !bot.automations.length, (e) => e.child(h_flex().flex_wrap().gap(2).children(IDEAS.map((x, i) => word(t, `idea-${i}`, false, x.name, () => { this.when.set(planOf(x.cron)); this.picked = true; this.task.set_value(x.prompt); this.task.focus(); })))));
  }

  // ---- what it does by itself

  editJob(a, cx) {
    this.editing = a?.id ?? null;
    if (a) { this.job.name.set_value(a.name); this.job.when.set(planOf(a.cron)); this.job.prompt.set_value(a.prompt); }
    this.asked = null;
    cx.notify();
  }

  routines(t, bot) {
    const list = routines(bot).sort((a, b) => (a.nextAt ?? Infinity) - (b.nextAt ?? Infinity));
    if (!list.length) return null;
    return v_flex().gap(2).child(this.head(t, "Routines")).children(list.map((a) => (this.editing === a.id ? this.jobForm(t, bot, a) : this.routine(t, bot, a))));
  }

  /** One line for when and what, one for how it went last. */
  routine(t, bot, a) {
    const last = a.runs[0], chat = bot.chats.find((c) => c.key === a.chat), bad = last?.state === "failed";
    const went = !last ? "Hasn't run yet" : last.state === "running" ? "Running…" : last.state === "skipped" ? "Skipped: the run before was still going" : last.state === "cancelled" ? "Stopped" : bad ? last.error ?? "Failed" : last.said ?? "Done";
    return h_flex().id(`job-${a.id}`).px(10).py(9).gap(12).items_center().rounded(10).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(a.enabled && a.nextAt ? `Next: ${soon(a.nextAt)}` : "Paused").on_click((_e, cx) => this.editJob(a, cx))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(8).items_center().child(div().min_w(0).truncate().text_color(a.enabled ? t.foreground : t.dim).child(a.name)).child(div().flex_none().text_size(12).text_color(t.dim).child(spoken(a.cron))))
        .child(h_flex().gap(6).text_size(12).text_color(bad ? t.blocked : t.dim).child(div().min_w(0).truncate().child(went)).when(Boolean(last), (e) => e.child(div().flex_none().child(ago(last.at))))))
      .when(Boolean(chat && last), (e) => e.child(iconButton(t, `job-chat-${a.id}`, "right", "Open the last run", () => openBotChat(bot, chat))))
      .child(toggle(t, `job-on-${a.id}`, a.enabled, a.enabled ? "Pause" : "Turn on", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, enabled: !a.enabled }))));
  }

  jobForm(t, bot, a) {
    return v_flex().id(`form-${a.id}`).p(14).gap(10).rounded(12).bg(t.surface).border_1().border_color(t.border).on_key_down((e, cx) => { if (e.keystroke === "escape") { cx.stop_propagation(); this.editJob(null, cx); } })
      .child(Input.new(this.job.name).w_full().font_medium().text_color(t.foreground))
      .child(Textarea.new(this.job.prompt).w_full().text_size(12.5).text_color(t.muted))
      .child(this.job.when.render(t))
      .child(h_flex().gap(8).items_center().child(this.sure(t, `job-drop-${a.id}`, "Delete", (cx) => this.do(cx, () => act("bot_schedule", { id: bot.id, automation: a.id, drop: true }))))
        .child(button(t, `job-run-${a.id}`, "Run now", (cx) => this.do(cx, async () => { await act("bot_run", { id: bot.id, automation: a.id }); this.editing = null; })))
        .child(div().flex_1()).child(button(t, "job-cancel", "Cancel", (cx) => this.editJob(null, cx)))
        .child(button(t, "job-save", "Save", (cx) => this.do(cx, async () => { await act("bot_schedule", { id: bot.id, automation: a.id, name: this.job.name.value(), when: this.job.when.value(), prompt: this.job.prompt.value() }); this.editing = null; }), { primary: true })));
  }

  // ---- its chats, then what it keeps

  chats(t, bot) {
    const list = bot.chats.filter((c) => !c.automation).sort((a, b) => rank[a.state] - rank[b.state] || (b.home ? 1 : 0) - (a.home ? 1 : 0) || b.at - a.at), shown = new Set(openChats().map((c) => c.key)), work = workersOf(bot.id);
    const live = bot.chats.filter((c) => !shown.has(c.key) && (c.unread || rank[c.state] < 3)).slice(0, 6), all = this.open.has("chats"), few = all ? list : list.slice(0, 4);
    const row = (id, open) => h_flex().id(id).h(34).px(10).gap(10).items_center().rounded(9).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(open);
    return v_flex().gap(1).child(this.head(t, "Chats", live.length > 1 && word(t, "all-grid", false, `Show ${live.length} side by side`, () => { for (const c of live) openBotChat(bot, c); })))
      .children(work.map((x) => row(`w-${x.address}`, () => openWorker(x)).child(dot(t, { state: x.status === "error" ? "failed" : x.status ?? "idle", unread: x.status === "done" })).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(workerName(x))).child(glyph("terminal", 12, t.dim))))
      .children(few.map((c) => row(`row-${c.key}`, () => openBotChat(bot, c))
        .child(dot(t, c)).child(div().flex_1().min_w(0).truncate().text_color(shown.has(c.key) || c.unread ? t.foreground : t.muted).child(name(c)))
        .when(Boolean(c.space), (e) => e.child(div().flex_none().max_w(130).truncate().text_size(11.5).text_color(t.dim).child(spaceName(bot, c.space) ?? "Closed Space")))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child(c.state === "working" && c.turnStarted ? duration(Date.now() - c.turnStarted) : ago(c.at)))
        .when(all && !c.home, (e) => e.child(this.sure(t, `drop-${c.key}`, "Remove from the list", (cx) => this.do(cx, () => act("bot_chat", { key: c.key, drop: true })))))))
      .when(list.length > 4, (e) => e.child(h_flex().child(word(t, "chats-all", false, all ? "Show fewer" : `Show all ${list.length}`, (cx) => this.flip("chats")(null, cx)))));
  }

  /** A delete button that asks once more in its place. */
  sure(t, id, tip, action) {
    if (this.asked !== id) return iconButton(t, id, "trash", tip, (cx) => { this.asked = id; cx.notify(); });
    return h_flex().gap(4).flex_none().child(button(t, `${id}-yes`, "Delete", (cx) => { this.asked = null; action(cx); }, { danger: true })).child(iconButton(t, `${id}-no`, "close", "Cancel", (cx) => { this.asked = null; cx.notify(); }));
  }

  rest(t, bot) {
    const lines = bot.memory ? bot.memory.split("\n").filter((l) => l.trim()).length : 0;
    const fold = (id, label, note, body) => v_flex().child(h_flex().id(`fold-${id}`).h(34).px(10).gap(8).items_center().rounded(9).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(this.flip(id))
      .child(div().flex_1().text_color(t.muted).child(label)).child(div().text_size(12).text_color(t.dim).child(note)).child(glyph(this.open.has(id) ? "down" : "right", 11, t.dim))).when(this.open.has(id), (e) => e.child(div().px(10).pt(6).pb(12).child(body())));
    return v_flex().gap(1).child(fold("memory", "Memory", lines ? String(lines) : "Empty", () => this.memory(t, bot))).child(fold("spaces", "Spaces", bot.spaces.length ? String(bot.spaces.length) : "None", () => this.places(t, bot)));
  }

  memory(t, bot) {
    if (this.writing) return v_flex().gap(8).child(div().p(12).rounded(10).bg(t.surface).child(Textarea.new(this.notes).w_full().text_size(12.5).text_color(t.foreground)))
      .child(h_flex().gap(8).justify_end().child(button(t, "mem-cancel", "Cancel", (cx) => { this.writing = false; cx.notify(); })).child(button(t, "mem-save", "Save", (cx) => this.do(cx, async () => { await act("bot_memory", { id: bot.id, text: this.notes.value() }); this.writing = false; }), { primary: true })));
    return v_flex().gap(10).child(bot.memory ? TextView.markdown(`memory-${bot.id}`, bot.memory).raw_html(false).selectable(true).text_size(12.5).line_height(1.6)
      : div().text_size(12.5).text_color(t.dim).whitespace_normal().child("It writes down what is worth keeping from its chats."))
      .child(h_flex().child(button(t, "mem-edit", "Edit", (cx) => { this.notes.set_value(bot.memory); this.writing = true; cx.notify(); })));
  }

  places(t, bot) {
    return v_flex().gap(8).when(!bot.spaces.length, (e) => e.child(div().text_size(12.5).text_color(t.dim).whitespace_normal().child("Choose Spaces and note what each is for. The bot picks the right one.")))
      .children(bot.spaces.map(spaceNow).map((s) => h_flex().id(`sp-${s.id}`).gap(10).items_center().text_size(12.5).when(!s.gone, (e) => e.cursor_pointer()).tooltip([s.machine, s.folder].filter(Boolean).join(" · ") || s.name).on_click(() => { if (!s.gone) run("space.select", { id: s.id }); })
        .child(div().flex_none().max_w(200).truncate().text_color(s.gone ? t.dim : t.foreground).child(s.name)).child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(s.gone ? "This Space is closed" : s.role))))
      .child(h_flex().child(button(t, "spaces-edit", bot.spaces.length ? "Change" : "Choose", () => editBot(bot.id, true))));
  }
}

// ---- making or changing one

export class BotEdit {
  constructor(p, cx) {
    this.overlay = p.overlay;
    this.id = p.id ?? null;
    const bot = botOf(this.id);
    this.bot = bot;
    this.more = p.more === true;
    Object.assign(this, { emoji: bot?.emoji ?? "🤖", color: soft(bot?.color) ?? COLORS[bots().length % COLORS.length], agent: bot?.agent ?? null, cwd: bot && !bot.own ? bot.cwd : null, keepMode: bot?.keepMode === true, routine: null });
    this.roles = new Map((bot?.spaces ?? []).map((s) => [s.id, { space: s, on: true, input: this.role(s.role) }]));
    this.when = new When("first", daily());
    this.name = InputState.new({ placeholder: "Name", value: bot?.name ?? "" });
    this.name.on("submit", (_e, cx) => this.save(cx));
    this.purpose = TextareaState.new({ placeholder: "What is its job?", value: bot?.purpose ?? "" });
    if (!checking()) { this.name.focus(); lookAgents(cx); }
  }

  /** Until one is picked for a new bot: the first that is installed. */
  get agent() { return this.took ?? present(AGENTS)[0]?.id ?? "claude"; }
  set agent(id) { this.took = id; }

  role(value = "") { return InputState.new({ placeholder: "What for (e.g. frontend, experiments, notes)", value }); }
  flip(s) { const r = this.roles.get(s.id); if (r) r.on = !r.on; else this.roles.set(s.id, { space: s, on: true, input: this.role() }); }
  chosen() { return [...this.roles.values()].filter((r) => r.on).map((r) => { const s = spaceNow(r.space); return { id: s.id, name: s.name, folder: s.folder, machine: s.machine, role: r.input.value() }; }); }

  use(m) {
    this.name.set_value(m.name);
    this.purpose.set_value(m.purpose);
    this.color = m.color;
    this.routine = m.routine ? { ...m.routine, on: true } : null;
    if (m.routine) this.when.set(planOf(m.routine.cron));
  }

  tick(t, on) { return div().size(16).flex().flex_none().items_center().justify_center().rounded(4).border_1().border_color(on ? t.accent : t.border).bg(on ? t.accent : CLEAR).when(on, (e) => e.child(glyph("check", 11, t.accent_foreground))); }

  spaces(t) {
    const gone = [...this.roles.values()].map((r) => spaceNow(r.space)).filter((s) => s.gone);
    return v_flex().gap(3).children([...spaces(), ...gone].map((s) => {
      const r = this.roles.get(s.id), on = r?.on === true;
      return h_flex().w_full().min_h(32).gap(9).items_center()
        .child(h_flex().id(`pick-${s.id}`).w(190).flex_none().h(30).gap(9).items_center().cursor_pointer().tooltip([s.machine, s.folder].filter(Boolean).join(" · ") || s.name).on_click((_e, cx) => { this.flip(s); cx.notify(); })
          .child(this.tick(t, on)).child(div().min_w(0).truncate().text_color(s.gone ? t.dim : t.foreground).child(s.name)).when(Boolean(s.machine), (e) => e.child(div().flex_none().max_w(70).truncate().text_size(11).text_color(t.dim).child(s.machine))))
        .child(on ? div().flex_1().min_w(0).child(Input.new(r.input).w_full().text_size(12.5).text_color(t.foreground)) : div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(s.gone ? "Closed Space" : baseName(s.folder)));
    }));
  }

  save(cx) {
    cx.spawn(async (cx) => {
      try {
        const schedules = this.routine?.on ? [{ name: this.routine.name, prompt: this.routine.prompt, when: this.when.value(), on: true }] : [];
        const { id } = await act("bot_save", { id: this.id, name: this.name.value(), purpose: this.purpose.value(), emoji: this.emoji, color: this.color, agent: this.agent, cwd: this.cwd, keepMode: this.keepMode, spaces: this.chosen(), schedules });
        closeOverlay(this.overlay);
        if (!this.id) openBot(id);
      } catch (e) { this.problem = e.message; cx.notify(); }
    });
  }

  render() {
    const t = theme(), pick = (fn) => (_e, cx) => { fn(); cx.notify(); }, r = this.routine;
    const label = (text) => div().text_size(12).text_color(t.dim).child(text);
    const moved = this.id && this.bot && (this.agent !== this.bot.agent || this.cwd !== (this.bot.own ? null : this.bot.cwd));
    return v_flex().size_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .child(v_flex().id("edit-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(24).gap(18)
        .child(h_flex().gap(16).items_center().child(face(t, { color: this.color }, 72, this.problem ? "fail" : this.name.value().trim() ? "done" : "idle"))
          .child(v_flex().flex_1().min_w(0).gap(10).child(Input.new(this.name).w_full().text_size(20).font_semibold().text_color(t.foreground))
            .child(h_flex().gap(8).children(COLORS.map((c, i) => div().id(`color-${i}`).size(16).rounded(8).cursor_pointer().bg(c).border_2().border_color(this.color === c ? t.foreground : c).on_click(pick(() => { this.color = c; })))))))
        .child(div().w_full().h(96).p(12).rounded(10).bg(t.background).child(Textarea.new(this.purpose).size_full().text_color(t.foreground)))
        .when(!this.id, (e) => e.child(h_flex().flex_wrap().gap(2).items_center().child(label("Try")).child(div().w(4)).children(TEMPLATES.map((m, i) => word(t, `tpl-${i}`, false, m.name, () => this.use(m))))))
        .when(Boolean(r), (e) => e.child(v_flex().gap(8).child(h_flex().gap(10).items_center().child(div().flex_1().min_w(0).truncate().child(r.name)).child(toggle(t, "first-on", r.on, r.on ? "Leave it out" : "Turn on", (cx) => { r.on = !r.on; cx.notify(); })))
          .when(r.on, (x) => x.child(this.when.render(t)))))
        .child(h_flex().gap(2).items_center().children(present(AGENTS, null, this.bot?.agent).map((a) => h_flex().id(`edit-agent-${a.id}`).h(30).px(10).gap(7).items_center().rounded(8).cursor_pointer().bg(this.agent === a.id ? t.selected : CLEAR).text_color(this.agent === a.id ? t.foreground : t.dim).on_click(pick(() => { this.agent = a.id; })).child(mark(t, a, 14)).child(a.short)))
          .child(div().flex_1()).child(word(t, "edit-more", false, this.more ? "Less" : "More", () => { this.more = !this.more; })))
        .when(this.more, (e) => e
          .child(v_flex().gap(6).child(label("Working folder")).child(h_flex().gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(this.cwd ? t.foreground : t.muted).child(this.cwd ?? "The bot's own folder"))
            .when(Boolean(this.cwd), (x) => x.child(iconButton(t, "folder-none", "close", "Use the bot's own folder", (cx) => { this.cwd = null; cx.notify(); })))
            .child(button(t, "folder", "Choose", (cx) => cx.spawn(async (cx) => { const d = await pickFolder({ prompt: "Work here" }).catch(() => null); if (d) this.cwd = d; cx.notify(); })))))
          .when(spaces().length > 0 || this.roles.size > 0, (x) => x.child(v_flex().gap(6).child(label("Spaces, and what each is for")).child(this.spaces(t))))
          .child(h_flex().id("keep-mode").gap(10).items_start().cursor_pointer().on_click(pick(() => { this.keepMode = !this.keepMode; })).child(div().mt(2).child(this.tick(t, this.keepMode)))
            .child(v_flex().flex_1().min_w(0).child("Use the permission mode everywhere").child(div().text_size(11.5).text_color(t.dim).whitespace_normal().child("All chats and routines follow the mode last picked in one of the bot's chats. Off: each starts in the agent's default mode.")))))
        .when(Boolean(moved), (e) => e.child(div().text_size(12).text_color(t.muted).whitespace_normal().child("A new agent or folder starts a new home chat. The old one stays in the list.")))
        .when(Boolean(this.problem), (e) => e.child(div().text_size(12.5).text_color(t.blocked).whitespace_normal().child(this.problem))))
      .child(h_flex().flex_none().px(24).py(14).gap(8).items_center()
        .when(Boolean(this.id), (e) => e.child(button(t, "bot-delete", this.sure ? "Really delete" : "Delete", (cx) => { if (!this.sure) { this.sure = true; return cx.notify(); } cx.spawn(async (cx) => { try { await act("bot_delete", { id: this.id }); closeOverlay(this.overlay); } catch (e) { this.problem = e.message; cx.notify(); } }); }, { danger: true })))
        .child(div().flex_1()).child(button(t, "edit-cancel", "Cancel", () => closeOverlay(this.overlay))).child(button(t, "edit-save", this.id ? "Save" : "Create", (cx) => this.save(cx), { primary: true })));
  }
}
