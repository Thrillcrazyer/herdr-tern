// What an agent keeps going beside the conversation: a swarm, schedules, a goal, Claude's mods. One
// row of quiet chips over the composer, there only while there's something to say; a chip opens its
// card in the same place and shape as the BTW card. The bridge gathers it (bridge/activity.mjs).
import { div } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { button, compact, duration, glyph, iconButton, mono, spinner, tint } from "./ui.js";

const COLORS = ["accent", "ansi2", "ansi3", "ansi5", "ansi1", "ansi4"];
const MEMBER = { working: "Working", waiting: "Waiting", failed: "Error", killed: "Ended" };
const GOAL = { active: "Active", paused: "Paused", blocked: "Blocked", usage_limited: "Hit the usage limit", budget_limited: "Out of budget", complete: "Achieved", ended: "Turn ended" };
const STREAM = { queued: "Queued", active: "Active", blocked: "Blocked", review: "Review", done: "Done", failed: "Failed" };
const NOTE = { decision: "Needs a decision", failure: "Failed", review: "Review", stuck: "Stuck", quota: "Limit", error: "Error", fyi: "Note" };
const ROLE = { coordinator: "Coordinator", narrator: "Narrator", monitor: "Monitor" };

const clock = (at) => { const d = new Date(at); return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":"); };
const now = (view) => Date.now() - (view.skew ?? 0);
function until(ms) {
  const m = Math.round(ms / 60_000);
  return ms < 60_000 ? "soon" : m < 60 ? `in ${m}m` : m < 1440 ? `in ${Math.round(m / 60)}h` : `in ${Math.floor(m / 1440)}d`;
}
const day = (at) => { const d = new Date(at), today = new Date(); return d.toDateString() === today.toDateString() ? clock(at) : `${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[d.getMonth()]} ${d.getDate()}, ${clock(at)}`; };
const colorOf = (t, swarm, name) => { const i = swarm.members.findIndex((m) => m.name === name); return t[COLORS[(i < 0 ? 0 : i) % COLORS.length]] ?? t.accent; };
const stateColor = (t, s) => ({ working: t.working, failed: t.blocked, waiting: t.dim, killed: t.dim })[s];

/** Whether something here changes by itself, so the panel draws again: every second, or now and then. */
export function activityMoves(view, tick) {
  const a = view.activity;
  if (!a) return false;
  return a.mods.toasts.some((n) => now(view) - n.at < n.ms + 1500) || (tick % 20 === 0 && a.schedules.length > 0);
}

function kinds(t, a) {
  const out = [];
  if (a.swarm) {
    const alive = a.swarm.members.filter((m) => m.state !== "killed"), busy = alive.filter((m) => m.state === "working").length, bad = alive.filter((m) => m.state === "failed").length;
    const decide = a.swarm.view?.attention.some((x) => x.kind === "decision");
    out.push({ id: "swarm", icon: "swarm", name: "Swarm", note: bad ? `${bad} failed` : decide ? "Needs a decision" : !alive.length ? "Finished" : busy ? `${busy} / ${alive.length} working` : `${alive.length} waiting`, busy: busy > 0, tone: bad ? t.blocked : decide ? t.ansi3 : null });
  }
  if (a.goal) out.push({ id: "goal", icon: "goal", name: "Goal", note: GOAL[a.goal.status] ?? a.goal.status, tone: /blocked|limited/.test(a.goal.status) ? t.blocked : a.goal.status === "complete" ? t.ansi2 : null });
  if (a.schedules.length) out.push({ id: "schedule", icon: "clock", name: `Scheduled ${a.schedules.length}`, note: a.schedules[0].next ? day(a.schedules[0].next) : a.schedules[0].when });
  // Installed mods alone are no news: a chip only for one that says or shows something.
  if (a.mods.status.length || a.mods.panes.length) out.push({ id: "mods", icon: "mod", name: "Mod", note: a.mods.status.map((s) => s.text.replace(/\s+/g, " ")).join(" · ") || a.mods.panes.map((p) => p.title).join(" · ") });
  return out;
}

export function closeActivity(view, cx) {
  if (!view.activityOpen) return false;
  view.activityOpen = null;
  cx.notify();
  return true;
}

/** The rows over the composer: what a mod just said, the open card, the chips. */
export function activityRows(view, t) {
  const a = view.activity;
  if (!a) return [];
  const all = kinds(t, a), open = all.find((k) => k.id === view.activityOpen), rows = [];
  if (open) rows.push(card(view, t, a, open));
  for (const n of a.mods.toasts.filter((x) => now(view) - x.at < x.ms).slice(-2)) {
    rows.push(h_flex().w_full().px(14).py(8).gap(9).items_start().rounded(12).bg(t.popover).border_1().border_color(t.border).shadow_md().text_size(12.5)
      .child(div().h(19).flex().flex_none().items_center().child(glyph("mod", 13, t.accent)))
      .child(div().flex_none().text_color(t.dim).child(n.plugin)).child(div().flex_1().min_w(0).whitespace_normal().child(n.text)));
  }
  if (all.length) rows.push(h_flex().w_full().px(6).gap(6).flex_wrap().children(all.map((k) => pill(view, t, k))));
  return rows;
}

function pill(view, t, k) {
  const on = view.activityOpen === k.id, color = k.tone ?? (on ? t.foreground : t.muted);
  return h_flex().id(`activity-${k.id}`).h(26).max_w(280).px(9).gap(6).items_center().rounded(8).cursor_pointer().text_size(12)
    .bg(on ? t.selected : t.surface).border_1().border_color(k.tone ? tint(k.tone, "55") : t.border).hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => { view.activityOpen = on ? null : k.id; if (!on) { view.asideFolded = true; view.menu = null; view.feedStick = true; } cx.notify(); })
    .child(k.busy ? spinner(t.working) : glyph(k.icon, 13, color)).child(div().flex_none().text_color(on ? t.foreground : t.muted).child(k.name))
    .child(div().min_w(0).truncate().text_color(k.tone ?? t.dim).child(k.note ?? ""));
}

function card(view, t, a, k) {
  const room = Math.max(120, Math.min(480, (view.height ?? 700) * 0.48));
  const body = k.id === "swarm" ? swarm(view, t, a.swarm, room) : k.id === "goal" ? goal(view, t, a.goal, room) : k.id === "schedule" ? schedules(view, t, a.schedules, room) : mods(view, t, a.mods, room);
  const title = k.id === "swarm" ? a.swarm.title || "Swarm" : k.id === "schedule" ? "Scheduled" : k.name;
  const tabs = k.id === "swarm" ? [["now", "Overview"], ["board", `Board ${a.swarm.total}`]] : [];
  return v_flex().id("activity-card").w_full().rounded(16).bg(t.popover).border_1().border_color(t.border).shadow_lg().overflow_hidden()
    .child(h_flex().h(42).flex_none().pl(16).pr(8).gap(8).items_center().border_b_1().border_color(t.border)
      .child(glyph(k.icon, 14, t.muted)).child(div().min_w(0).truncate().text_size(13).font_semibold().child(title))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(k.tone ?? t.dim).child(k.id === "mods" || k.id === "schedule" ? "" : k.note))
      .when(tabs.length > 0, (e) => e.child(h_flex().flex_none().p(2).gap(2).rounded(8).bg(t.background).children(tabs.map(([id, label]) => {
        const on = (view.swarmTab ?? "now") === id;
        return div().id(`swarm-tab-${id}`).px(9).py(3).rounded(6).cursor_pointer().text_size(11.5).text_color(on ? t.foreground : t.muted).bg(on ? t.selected : "#00000000")
          .on_click((_e, cx) => { view.swarmTab = id; view.feedStick = true; cx.notify(); }).child(label);
      }))))
      .child(iconButton(t, "activity-close", "close", "Close", (cx) => closeActivity(view, cx))))
    .child(body);
}

const scroller = (id, room) => v_flex().id(id).w_full().max_h(room).overflow_y_scrollbar().px(16).py(14).gap(12);
const label = (t, text) => div().flex_none().text_size(11.5).text_color(t.dim).child(text);
const badge = (t, text, color) => div().flex_none().px(6).py(1).rounded(5).bg(tint(color, "22")).text_color(color).text_size(10.5).font_medium().child(text);

// ---- the swarm

function swarm(view, t, s, room) {
  if ((view.swarmTab ?? "now") === "board") return board(view, t, s, room);
  const v = s.view, workers = s.members.filter((m) => m.state !== "killed"), gone = s.members.length - workers.length;
  const two = view.width > 560;
  const pairs = [];
  for (let i = 0; i < workers.length; i += two ? 2 : 1) pairs.push(workers.slice(i, i + (two ? 2 : 1)));
  return scroller("swarm-now", room)
    .when(Boolean(v?.headline || v?.phase), (e) => e.child(v_flex().w_full().gap(8)
      .when(Boolean(v.headline), (b) => b.child(div().w_full().whitespace_normal().text_size(14).line_height(1.6).child(v.headline)))
      .when(Boolean(v.phase?.total), (b) => b.child(h_flex().w_full().gap(10).items_center()
        .child(div().flex_1().h(4).rounded(2).bg(t.border).child(div().h(4).rounded(2).bg(t.accent).w(`${Math.max(0, Math.min(100, (v.phase.index / v.phase.total) * 100)).toFixed(0)}%`)))
        .child(label(t, `${v.phase.label} ${v.phase.index}/${v.phase.total}`))))))
    .children((v?.attention ?? []).map((x) => { const c = x.kind === "fyi" ? t.accent : x.kind === "review" || x.kind === "decision" ? t.ansi3 : t.blocked;
      return h_flex().w_full().px(12).py(9).gap(9).items_start().rounded(10).bg(tint(c, "14")).text_size(12.5)
        .child(badge(t, NOTE[x.kind], c)).child(v_flex().flex_1().min_w(0).gap(2).child(div().whitespace_normal().child(x.title)).when(Boolean(x.why), (e) => e.child(div().whitespace_normal().text_color(t.muted).child(x.why)))); }))
    .child(v_flex().w_full().gap(8).children(pairs.map((p) => h_flex().w_full().gap(8).items_stretch().children(p.map((m) => member(t, s, m))).when(two && p.length === 1, (e) => e.child(div().flex_1())))))
    .when(Boolean(v?.streams.length), (e) => e.child(v_flex().w_full().gap(7).child(label(t, "Workstreams")).children(v.streams.map((w) => { const c = { active: t.working, blocked: t.blocked, failed: t.blocked, review: t.ansi3, done: t.ansi2 }[w.state] ?? t.dim;
      return h_flex().w_full().gap(9).items_center().text_size(12.5).child(badge(t, STREAM[w.state], c)).child(div().flex_1().min_w(0).truncate().text_color(w.state === "done" ? t.muted : t.foreground).child(w.title)).child(label(t, w.owners.join(", "))); }))))
    .when(gone > 0, (e) => e.child(label(t, `Members that left (${gone}): ${s.members.filter((m) => m.state === "killed").map((m) => m.name).join(", ")}`)));
}

function member(t, s, m) {
  const c = colorOf(t, s, m.name);
  return h_flex().flex_1().min_w(0).px(11).py(9).gap(10).items_start().rounded(11).bg(t.surface).border_1().border_color(m.state === "failed" ? tint(t.blocked, "66") : t.border)
    .child(face(m.name, c, 26))
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(h_flex().w_full().gap(6).items_center().child(div().min_w(0).truncate().text_size(12.5).font_medium().child(m.name))
        .when(Boolean(ROLE[m.role]), (e) => e.child(badge(t, ROLE[m.role], c))).child(div().flex_1())
        .child(m.state === "working" ? spinner(t.working, 11) : div().size(6).flex_none().rounded(3).bg(stateColor(t, m.state))).child(div().flex_none().text_size(11).text_color(m.state === "failed" ? t.blocked : t.dim).child(MEMBER[m.state])))
      .child(div().w_full().truncate().text_size(12).text_color(m.activity ? t.muted : t.dim).child(m.activity || [m.posts ? `Posts ${m.posts}` : "", m.unread ? `Unread ${m.unread}` : "", m.steps ? `Steps ${m.steps}` : ""].filter(Boolean).join(" · ") || "No activity yet")));
}

const face = (name, color, size) => div().size(size).flex().flex_none().items_center().justify_center().rounded(size / 2).bg(tint(color, "26")).text_color(color).text_size(size * 0.44).font_semibold().child([...name][0]?.toUpperCase() ?? "?");

// The board as a conversation: one writer's posts in a row share a head, mentions are marked.
function board(view, t, s, room) {
  const atEnd = view.feed.offset().y + view.feed.viewport_size().height >= view.feed.content_size().height - 40;
  const last = s.posts.at(-1)?.seq ?? 0, rows = [];
  if (!s.posts.length) return scroller("swarm-board", room).child(label(t, "No posts yet"));
  if (s.total > s.posts.length) rows.push(div().self_center().text_size(11.5).text_color(t.dim).child(`Older posts left out: ${s.total - s.posts.length}`));
  const names = ["all", ...s.members.map((m) => m.name)].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const mention = new RegExp(`(^|[^\\w@])@(${names.join("|")})(?![\\w-])`, "gi");
  s.posts.forEach((p, i) => {
    const before = s.posts[i - 1], same = before?.agent === p.agent && (p.at ?? 0) - (before.at ?? 0) < 600_000, c = colorOf(t, s, p.agent);
    let text = TextView.markdown(`post-${p.seq}`, p.text).raw_html(false).selectable(true).text_size(13).line_height(1.6).on_link_click((u, cx) => view.link(u, cx));
    for (const m of p.text.matchAll(mention)) text = text.highlight_range(m.index + m[1].length, m.index + m[0].length, tint(m[2].toLowerCase() === "all" ? t.accent : colorOf(t, s, s.members.find((x) => x.name.toLowerCase() === m[2].toLowerCase())?.name), "33"));
    rows.push(h_flex().w_full().flex_none().gap(10).items_start().mt(same || !i ? 0 : 8)
      .child(same ? div().w(26).flex_none() : face(p.agent, c, 26))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .when(!same, (e) => e.child(h_flex().gap(8).items_center().child(div().text_size(12.5).font_medium().text_color(c).child(p.agent)).when(Boolean(p.at), (b) => b.child(label(t, clock(p.at))))))
        .child(text)));
  });
  if (view.feedStick || (view.feedSeq !== last && atEnd)) view.feed.scroll_to_item(rows.length - 1);
  view.feedStick = false;
  view.feedSeq = last;
  return v_flex().id("swarm-board").w_full().h(room).overflow_y_scrollbar().track_scroll(view.feed).px(16).py(14).gap(6).children(rows);
}

// ---- goal, schedules, mods

function goal(view, t, g, room) {
  const took = g.seconds != null ? g.seconds * 1000 : g.status === "active" && g.at ? now(view) - g.at : null;
  const facts = [took != null && duration(took), g.rounds > 0 && `Checks ${g.rounds}`, g.tokens > 0 && `${compact(g.tokens)}${g.budget ? ` / ${compact(g.budget)}` : ""} tokens`].filter(Boolean).join(" · ");
  return v_flex().w_full()
    .child(scroller("goal-body", room).child(div().w_full().whitespace_normal().text_size(14).line_height(1.65).child(g.objective))
      .when(g.budget > 0, (e) => e.child(div().w_full().h(4).rounded(2).bg(t.border).child(div().h(4).rounded(2).bg(t.accent).w(`${Math.min(100, (g.tokens / g.budget) * 100).toFixed(0)}%`))))
      .when(Boolean(g.reason), (e) => e.child(v_flex().w_full().gap(3).child(label(t, "Why it isn't done yet")).child(div().w_full().whitespace_normal().text_size(12.5).line_height(1.6).text_color(t.muted).child(g.reason)))))
    .child(h_flex().w_full().pl(16).pr(12).py(9).gap(8).items_center().border_t_1().border_color(t.border).child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(facts))
      .child(button(t, "goal-clear", view.agent.id !== "agy" && g.status === "active" ? "Clear goal" : "Dismiss", (cx) => { view.activityOpen = null; view.ask(cx, "goalclear"); }, { iconName: "close" })));
}

function schedules(view, t, all, room) {
  return scroller("schedule-body", room).gap(8).children(all.map((s, i) => h_flex().w_full().px(12).py(10).gap(12).items_center().rounded(11).bg(t.surface).border_1().border_color(t.border)
    .child(v_flex().w(150).flex_none().gap(1).child(div().text_size(13).font_semibold().child(s.when ?? (s.next ? day(s.next) : "Once"))).child(label(t, s.next ? `${s.when ? `next ${day(s.next)} · ` : ""}${until(s.next - now(view))}` : "")))
    .child(div().flex_1().min_w(0).max_h(60).overflow_hidden().whitespace_normal().text_size(12.5).line_height(1.55).text_color(t.muted).child(s.prompt || "No text"))
    .child(badge(t, s.once ? "Once" : "Repeats", s.once ? t.muted : t.accent))
    // Only the agent can end one: the request is written for the person to send.
    .child(iconButton(t, `schedule-x-${i}`, "close", "Write a cancel request in the composer", (cx) => {
      view.input.set_value(s.id === "wakeup" ? "Stop the next scheduled loop" : `Cancel schedule ${s.id}`);
      view.activityOpen = null;
      view.input.focus();
      cx.notify();
    }))));
}

function mods(view, t, m, room) {
  const names = [...new Set([...m.list.map((x) => x.name), ...m.status.map((x) => x.plugin), ...m.panes.map((x) => x.plugin)])];
  return scroller("mods-body", room).gap(8).children(names.map((name) => {
    const about = m.list.find((x) => x.name === name)?.about, says = m.status.find((x) => x.plugin === name)?.text, panes = m.panes.filter((x) => x.plugin === name), last = m.toasts.filter((x) => x.plugin === name).at(-1);
    return v_flex().w_full().px(12).py(10).gap(5).rounded(11).bg(t.surface).border_1().border_color(t.border)
      .child(h_flex().w_full().gap(8).items_center().child(glyph("mod", 13, t.accent)).child(div().flex_none().text_size(12.5).font_medium().child(name)).child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(about ?? "")))
      .when(Boolean(says), (e) => e.child(div().w_full().whitespace_normal().font_family(mono()).text_size(12).line_height(1.55).child(says)))
      .when(Boolean(last), (e) => e.child(div().w_full().whitespace_normal().text_size(12).text_color(t.muted).child(`${clock(last.at)}  ${last.text}`)))
      .when(panes.length > 0, (e) => e.child(h_flex().w_full().flex_wrap().gap(6).items_center().children(panes.map((p) => badge(t, p.title, t.muted))).child(label(t, "The panel itself only shows in Claude Code in a terminal"))));
  }));
}
