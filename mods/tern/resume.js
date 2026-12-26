// Going back to a past conversation: `/resume`, the clock button, and the first lines of an empty chat.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { panes, run } from "herdr";
import { api, baseName, openChat, openChats } from "./api.js";
import { button, glyph, iconButton, spinner, tint } from "./ui.js";

const PAGE = 30;
export const RESUME_COMMANDS = [
  { name: "resume", description: "Resume a past chat. Add words to search" },
  { name: "new", description: "Start a new chat" },
];

/** Runs `/resume [words]`, `/new` and `/clear`, which the agents only know in a terminal. True when it was one. */
export function resumeCommand(view, cx, text) {
  const m = /^\s*\/(resume|new|clear)(?:\s+([\s\S]*))?$/i.exec(text);
  if (!m) return false;
  view.input.set_value("");
  if (m[1].toLowerCase() === "resume") openPicker(view, cx, (m[2] ?? "").trim());
  else startNew(view, cx);
  cx.notify();
  return true;
}

export function startNew(view, cx) {
  view.menu = null;
  if (view.head?.state === "working") return openChat(view.agent.id, "tab", view);
  view.recent = undefined;
  view.ask(cx, "switch", { session: null });
}

export function ago(at) {
  const m = Math.floor((Date.now() - new Date(at)) / 60_000);
  if (!at || Number.isNaN(m)) return "";
  return m < 1 ? "now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 43_200 ? `${Math.floor(m / 1440)}d ago` : new Date(at).toLocaleDateString();
}

export function openPicker(view, cx, words = "") {
  if (!view.find) {
    view.find = InputState.new({ placeholder: "Search by title or folder" });
    view.find.on("change", (_e, cx) => { view.past.at = 0; view.past.shown = PAGE; cx.notify(); });
    view.find.on("submit", (_e, cx) => { const s = found(view)[view.past.at]; if (s) pick(view, cx, s); });
  }
  view.menu = "history";
  view.find.set_value(words);
  view.past = { all: view.past?.all ?? false, list: null, next: null, at: 0, shown: PAGE };
  load(view, cx);
  // After the click or the Enter that opened it has given the keyboard to the composer.
  cx.timer.after(90, (cx) => { if (view.menu === "history") { view.find.focus(); cx.notify(); } });
}

function load(view, cx, cursor = null) {
  const past = view.past;
  past.busy = true;
  cx.notify();
  cx.spawn(async (cx) => {
    try {
      const r = await api("sessions", { key: view.key, all: past.all, ...(cursor ? { cursor } : {}) });
      const seen = new Set((past.list ?? []).map((s) => s.id));
      past.list = [...(past.list ?? []), ...r.sessions.filter((s) => !seen.has(s.id))];
      past.next = r.next;
      past.error = null;
    } catch (e) { past.error = e.message; past.list ??= []; }
    past.busy = false;
    cx.notify();
  });
}

function found(view) {
  const words = view.find.value().toLowerCase().split(/\s+/).filter(Boolean);
  return (view.past.list ?? []).filter((s) => { const text = `${s.title} ${baseName(s.cwd)}`.toLowerCase(); return words.every((w) => text.includes(w)); });
}

/** Opens a conversation: where it's open already, here, or (this chat being at work) in a tab of its own. */
function pick(view, cx, s, apart = false) {
  view.menu = null;
  cx.notify();
  if (s.id === view.head?.sessionId) return view.input.focus();
  const there = s.chat && openChats().find((c) => c.key === s.chat);
  if (there && panes().some((p) => p.pane === there.pane)) return run("pane.focus", { pane: there.pane });
  if (apart || view.head?.state === "working") return openChat(view.agent.id, "tab", { cwd: s.cwd ?? view.cwd, machine: view.machine }, { session: s.id, title: s.title });
  view.resumed();
  view.ask(cx, "switch", { session: s.id, cwd: s.cwd, title: s.title });
  view.input.focus();
}

/** Deletes a conversation from the agent's history, after a second click. */
function drop(view, cx, s) {
  if (view.dropping !== s.id) {
    view.dropping = s.id;
    cx.notify();
    cx.timer.after(3000, (cx) => { if (view.dropping === s.id) { view.dropping = null; cx.notify(); } });
    return;
  }
  view.dropping = null;
  cx.spawn(async (cx) => {
    try {
      await api("forget", { key: view.key, session: s.id });
      const rest = (list) => list?.filter((x) => x.id !== s.id);
      if (view.past) view.past.list = rest(view.past.list) ?? null;
      if (view.recent) view.recent = rest(view.recent);
      view.problem = null;
    } catch (e) { view.problem = e.message; }
    cx.notify();
  });
}

export function picker(view, t) {
  const past = view.past, list = found(view), shown = list.slice(0, past.shown), here = view.head?.sessionId;
  const scope = (all, label) => div().id(`scope-${all}`).px(9).py(3).rounded(6).cursor_pointer().text_size(11.5).bg(past.all === all ? t.selected : "#00000000").text_color(past.all === all ? t.foreground : t.muted)
    .on_click((_e, cx) => { if (past.all === all) return; view.past = { all, list: null, next: null, at: 0, shown: PAGE }; load(view, cx); }).child(label);
  return v_flex().id("resume").w_full().max_h(Math.max(220, Math.min(440, (view.height ?? 700) * 0.6))).rounded(14).bg(t.popover).border_1().border_color(t.border).shadow_lg().overflow_hidden()
    .on_key_down((e, cx) => {
      const n = Math.min(list.length, past.shown);
      if (e.keystroke === "down") past.at = Math.min(n - 1, past.at + 1);
      else if (e.keystroke === "up") past.at = Math.max(0, past.at - 1);
      else if (e.keystroke === "escape") { view.menu = null; view.input.focus(); }
      else return;
      cx.stop_propagation();
      cx.notify();
    })
    .child(h_flex().h(44).flex_none().px(12).gap(8).items_center().border_b_1().border_color(t.border)
      .child(glyph("search", 13, t.dim)).child(Input.new(view.find).flex_1().min_w(0).text_size(12.5).text_color(t.foreground))
      .child(h_flex().flex_none().p(2).gap(2).rounded(8).bg(t.background).child(scope(false, "This folder")).child(scope(true, "All folders")))
      .child(iconButton(t, "resume-close", "close", "Close", (cx) => { view.menu = null; cx.notify(); })))
    .child(v_flex().id("resume-list").flex_1().min_h(0).p(5).gap(1).overflow_y_scrollbar()
      .children(shown.map((s, i) => line(view, t, s, `past-${s.id}`, { on: i === past.at, check: s.id === here, folder: past.all })))
      .when(past.busy, (e) => e.child(h_flex().px(10).py(8).gap(8).items_center().text_size(12).text_color(t.dim).child(spinner(t.accent)).child("Loading…")))
      .when(Boolean(past.error), (e) => e.child(div().px(10).py(8).whitespace_normal().text_size(12).text_color(t.blocked).child(past.error)))
      .when(!past.busy && !past.error && !list.length, (e) => e.child(div().px(10).py(8).text_size(12).text_color(t.dim).child(view.find.value() ? "No chat matches" : past.all ? "No past chats" : "No past chats in this folder. Try All folders")))
      .when(!past.busy && (list.length > shown.length || Boolean(past.next)), (e) => e.child(h_flex().py(6).flex_none().justify_center().child(button(t, "resume-more", "Show more", (cx) => {
        if (list.length > shown.length) past.shown += PAGE * 2; else { past.shown += PAGE * 2; load(view, cx, past.next); }
        cx.notify();
      })))));
}

function line(view, t, s, id, { on = false, check = false, folder = false } = {}) {
  return h_flex().id(id).h(32).flex_none().px(9).gap(10).items_center().rounded(8).cursor_pointer().bg(on ? t.selected : "#00000000").hover((e) => e.bg(t.hover)).tooltip(s.cwd ?? s.title)
    .on_click((_e, cx) => pick(view, cx, s))
    .child(div().flex_1().min_w(0).truncate().text_size(12.5).child(s.title.replace(/\s+/g, " ")))
    .when(Boolean(s.chat), (e) => e.child(div().flex_none().px(6).rounded(5).bg(tint(t.accent, "1c")).text_size(10.5).text_color(t.accent).child("Open")))
    .when(Boolean(folder && s.cwd), (e) => e.child(div().flex_none().max_w(140).truncate().text_size(11).text_color(t.muted).child(baseName(s.cwd))))
    .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(s.at)))
    .when(Boolean(view.head?.canDelete && !check && !s.chat), (e) => e.child(iconButton(t, `${id}-drop`, "trash", view.dropping === s.id ? "Delete for good: click again" : "Delete", (cx) => drop(view, cx, s), view.dropping === s.id ? { color: t.blocked, on: true } : {})))
    .child(check ? glyph("check", 12, t.accent) : iconButton(t, `${id}-tab`, "external", "Open in a new tab", (cx) => pick(view, cx, s, true)));
}

/** An empty chat asks once for the latest conversations of its folder. */
export function recentOnce(view, cx) {
  if (view.recent !== undefined || view.entries.size || view.head?.bot || view.head?.state !== "ready" || !view.head.canList) return;
  view.recent = null;
  cx.spawn(async (cx) => {
    try { view.recent = (await api("sessions", { key: view.key })).sessions.filter((s) => s.id !== view.head?.sessionId).slice(0, 5); } catch { view.recent = []; }
    cx.notify();
  });
}

export function recentList(view, t) {
  return v_flex().w_full().gap(2).pt(14).border_t_1().border_color(t.border)
    .child(h_flex().items_center().pb(4).child(div().flex_1().text_size(12).text_color(t.muted).child("Resume a past chat"))
      .child(div().id("recent-all").px(8).py(3).rounded(6).cursor_pointer().text_size(11.5).text_color(t.accent).hover((s) => s.bg(t.hover)).on_click((_e, cx) => openPicker(view, cx)).child("Show all")))
    .children(view.recent.map((s) => line(view, t, s, `recent-${s.id}`)));
}
