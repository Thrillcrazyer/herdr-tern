// The agents an agent started: a card in the transcript with a line for each, and what's running
// over the composer. A line opens to what it was asked, what it did and what it answered.
import { div } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { api } from "./api.js";
import { duration, glyph, iconButton, spinner, tint } from "./ui.js";

const DONE = { done: "Done", failed: "Failed", cancelled: "Stopped" };
const keyOf = (e) => `agent-${e.agent}`;
export const agentsOf = (view) => [...view.entries.values()].filter((e) => e.kind === "agent");
export const runningAgents = (view) => agentsOf(view).filter((e) => e.state === "running").length;

/** Puts agents that follow each other in one card: [entry | {kind: "agents", list}]. */
export function grouped(entries) {
  const out = [];
  for (const e of entries) {
    if (e.kind !== "agent") out.push(e);
    else if (out.at(-1)?.kind === "agents") out.at(-1).list.push(e);
    else out.push({ kind: "agents", id: `agents-${e.id}`, list: [e] });
  }
  return out;
}

/** Reads again the open agents that moved on. Called after every change of the chat. */
export function syncAgents(view, cx) {
  for (const e of agentsOf(view)) {
    if (!view.open.get(keyOf(e))) continue;
    const had = view.agentLogs.get(e.agent);
    if (had?.busy || (had?.version === e.version && had.epoch === view.epoch)) continue;
    const epoch = view.epoch, mark = { ...had, busy: true };
    view.agentLogs.set(e.agent, mark);
    cx.spawn(async (cx) => {
      let got;
      try { got = await api("agent", { key: view.key, id: e.agent }); } catch (x) { got = { ...had, error: x.message, version: e.version }; }
      if (view.gone) return;
      view.agentLogs.set(e.agent, { ...got, epoch });
      cx.notify();
      await cx.sleep(300); // a busy agent changes many times a second
      if (!view.gone) syncAgents(view, cx);
    });
  }
}

const sum = (list) => {
  const n = (s) => list.filter((e) => e.state === s).length;
  return [[n("running"), "running"], [n("done"), "done"], [n("failed"), "failed"], [n("cancelled"), "stopped"]].filter(([c]) => c).map(([c, s]) => `${c} ${s}`).join(" · ");
};

export function agentsCard(view, t, list, id) {
  const busy = list.some((e) => e.state === "running"), done = list.filter((e) => e.state !== "running").length;
  return v_flex().id(id).w_full().rounded(12).bg(t.surface).border_1().border_color(busy ? tint(t.working, "70") : t.border).overflow_hidden()
    .child(h_flex().h(34).flex_none().px(12).gap(8).items_center().text_size(12.5)
      .child(glyph("agents", 14, busy ? t.working : t.muted))
      .child(div().flex_none().font_medium().child(`${list.length} agent${list.length === 1 ? "" : "s"}`))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(sum(list))))
    // How many have ended, as a hairline.
    .child(div().h(1).w_full().flex_none().bg(t.border).when(busy && done > 0, (e) => e.child(div().h(1).w(`${((done / list.length) * 100).toFixed(1)}%`).bg(t.working))))
    .children(list.map((e) => row(view, t, e)));
}

function row(view, t, e) {
  const id = keyOf(e), open = view.open.get(id) ?? false, busy = e.state === "running", bad = e.state === "failed";
  const took = busy ? (e.started ? Date.now() - (view.skew ?? 0) - e.started : null) : e.took;
  const wide = view.width > 520;
  return v_flex().w_full()
    .child(h_flex().id(id).min_h(44).px(12).py(6).gap(10).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { view.open.set(id, !open); syncAgents(view, cx); cx.notify(); })
      .child(busy ? spinner(t.working, 13) : glyph(bad ? "close" : e.state === "done" ? "check" : "minus", 13, bad ? t.blocked : e.state === "done" ? t.ansi2 : t.dim))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(7).items_center().min_w(0)
          .child(div().min_w(0).truncate().text_size(12.5).font_medium().child(e.name))
          .when(Boolean(e.type), (b) => b.child(div().flex_none().max_w(140).truncate().px(6).rounded(5).bg(t.raised).text_size(10.5).text_color(t.muted).child(e.type)))
          .when(Boolean(e.parent && wide), (b) => b.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(`under ${e.parent}`))))
        .child(div().w_full().truncate().text_size(11.5).text_color(t.dim).child(e.last || (busy ? "Starting" : ""))))
      .child(div().flex_none().text_size(11).text_color(bad ? t.blocked : t.dim).child([busy ? null : DONE[e.state], e.tools ? `Tools ${e.tools}` : null, took == null ? null : duration(took)].filter(Boolean).join(" · ")))
      .when(e.canStop && busy, (b) => b.child(iconButton(t, `${id}-stop`, "stop", "Stop only this agent", (cx) => view.ask(cx, "stopagent", { id: e.agent }), { color: t.blocked })))
      .child(glyph(open ? "down" : "right", 10, t.dim)))
    .when(open, (b) => b.child(detail(view, t, e, id)));
}

function detail(view, t, e, id) {
  const log = view.agentLogs.get(e.agent), box = v_flex().id(`${id}-log`).w_full().max_h(420).overflow_y_scrollbar().pl(35).pr(14).pt(2).pb(12).gap(8).text_size(12.5);
  if (log?.error) return box.child(div().text_color(t.blocked).child(log.error));
  if (!log?.entries) return box.child(h_flex().gap(7).items_center().text_color(t.dim).child(spinner(t.dim)).child("Loading…"));
  const head = (s) => div().flex_none().text_size(11).font_semibold().text_color(t.dim).child(s);
  const md = (name, text, color) => div().w_full().flex_none().text_color(color).child(TextView.markdown(`${id}-${name}`, text).raw_html(false).selectable(true).text_size(12.5).line_height(1.55).on_link_click((u, cx) => view.link(u, cx)));
  // The answer has a place of its own below: not twice.
  const work = log.entries.filter((x) => !(x.kind === "assistant" && log.result && x.text.trim() === log.result.trim()));
  return box
    .when(Boolean(log.task), (b) => b.child(head("Task")).child(md("task", log.task, t.muted)))
    .when(work.length > 0, (b) => b.child(head(log.total > log.entries.length ? `Work (last ${log.entries.length})` : "Work")).children(work.map((x) => step(view, t, x, id, md))))
    .when(Boolean(log.result), (b) => b.child(head("Result")).child(md("result", log.result, t.foreground)))
    .when(!log.task && !work.length && !log.result, (b) => b.child(div().text_color(t.dim).child("Nothing recorded yet")));
}

function step(view, t, x, id, md) {
  if (x.kind === "tool") return div().w_full().flex_none().child(view.toolRow(t, { ...x, id: `${id}-${x.id}` }));
  if (x.kind === "thought") return h_flex().w_full().flex_none().gap(7).items_center().text_color(t.dim).child(glyph("think", 12, t.dim)).child(div().flex_1().min_w(0).truncate().child(x.text.replace(/\s+/g, " ")));
  if (x.kind === "plan") return v_flex().w_full().flex_none().children(x.items.map((i) => h_flex().gap(7).items_center().text_color(i.status === "completed" ? t.dim : t.muted)
    .child(i.status === "completed" ? glyph("check", 11, t.ansi2) : glyph(i.status === "in_progress" ? "right" : "minus", 11, t.dim)).child(div().flex_1().min_w(0).truncate().child(i.text))));
  return md(`m${x.id}`, x.text ?? "", t.foreground);
}

/** Over the composer: every agent of this conversation, the running ones first. */
export function agentsPanel(view, t) {
  const list = agentsOf(view).sort((a, b) => (b.state === "running") - (a.state === "running") || b.id - a.id).slice(0, 30);
  return div().id("agents-panel").w_full().max_h(Math.max(160, (view.height ?? 700) * 0.5)).overflow_y_scrollbar().rounded(12).bg(t.popover).shadow_lg().child(agentsCard(view, t, list, "agents-all"));
}
