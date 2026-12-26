// Looking for words in the chat, copying all of it, and giving it another name.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { button, glyph, iconButton } from "./ui.js";

const MOST = 60;

/** What was said with these words in it, the newest first: [{id, kind, at, before, hit, after}]. */
export function search(entries, words) {
  const q = words.trim().toLowerCase(), out = [];
  if (!q) return out;
  for (const e of [...entries].reverse()) {
    if (e.kind !== "user" && e.kind !== "assistant") continue;
    const at = e.text.toLowerCase().indexOf(q);
    if (at < 0) continue;
    const flat = (s) => s.replace(/\s+/g, " ");
    out.push({ id: e.id, kind: e.kind, at, before: flat(e.text.slice(Math.max(0, at - 30), at)), hit: flat(e.text.slice(at, at + q.length)), after: flat(e.text.slice(at + q.length, at + q.length + 160)) });
    if (out.length >= MOST) break;
  }
  return out;
}

/** The talk as Markdown: what was said, without the tools. */
export const wholeChat = (entries, name) => [...entries].filter((e) => (e.kind === "user" || e.kind === "assistant") && e.text?.trim()).map((e) => `## ${e.kind === "user" ? "Me" : name}\n\n${e.text.trim()}`).join("\n\n") + "\n";

export function openFind(view, cx) {
  if (view.menu === "find") { view.menu = null; return cx.notify(); }
  if (!view.words) {
    view.words = InputState.new({ placeholder: "Find in this chat" });
    view.words.on("change", (_e, cx) => { view.hit = 0; cx.notify(); });
    view.words.on("submit", (e, cx) => {
      const hits = search(view.entries.values(), view.words.value());
      if (!hits.length) return;
      view.jump(cx, hits[view.hit % hits.length]);
      view.hit = (view.hit + (e?.shift ? hits.length - 1 : 1)) % hits.length;
    });
  }
  view.menu = "find";
  view.hit = 0;
  cx.notify();
  cx.timer.after(90, (cx) => { if (view.menu === "find") { view.words.focus(); cx.notify(); } });
}

export function findPanel(view, t) {
  const hits = search(view.entries.values(), view.words.value()), typed = view.words.value().trim();
  return v_flex().id("find").w_full().max_h(Math.max(180, Math.min(340, (view.height ?? 700) * 0.45))).rounded(14).bg(t.popover).border_1().border_color(t.border).shadow_lg().overflow_hidden()
    .child(h_flex().h(44).flex_none().px(12).gap(8).items_center().border_b_1().border_color(t.border)
      .child(glyph("search", 13, t.dim)).child(Input.new(view.words).flex_1().min_w(0).text_size(12.5).text_color(t.foreground))
      .when(Boolean(typed), (e) => e.child(div().flex_none().text_size(11.5).text_color(t.dim).child(hits.length ? `${hits.length}${hits.length === MOST ? "+" : ""} found` : "Nothing found")))
      .child(button(t, "copy-chat", view.copied === "chat" ? "Copied" : "Copy whole chat", (cx) => view.copy(cx, "chat", wholeChat(view.entries.values(), view.agent.name)), { iconName: "copy" }).h(24))
      .child(iconButton(t, "find-close", "close", "Close", (cx) => { view.menu = null; cx.notify(); })))
    .when(hits.length > 0, (e) => e.child(v_flex().id("find-list").flex_1().min_h(0).p(5).gap(1).overflow_y_scrollbar()
      .children(hits.map((x, i) => h_flex().id(`hit-${x.id}`).h(28).flex_none().px(9).gap(8).items_center().rounded(8).cursor_pointer().text_size(12).bg(i === view.hit ? t.selected : "#00000000").hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { view.hit = i; view.jump(cx, x); })
        .child(div().w(46).flex_none().truncate().text_size(11).text_color(t.dim).child(x.kind === "user" ? "Me" : view.agent.short))
        .child(h_flex().flex_1().min_w(0).overflow_hidden().text_color(t.muted).child(div().flex_none().child(x.before)).child(div().flex_none().font_semibold().text_color(t.accent).child(x.hit)).child(div().flex_1().min_w(0).truncate().child(x.after)))))));
}

/** The title becomes a field; Enter keeps the new name. */
export function startNaming(view, cx) {
  if (!view.name) {
    view.name = InputState.new({ placeholder: "Name of this chat" });
    view.name.on("submit", (_e, cx) => {
      const title = view.name.value().trim();
      view.naming = false;
      if (title && title !== view.head?.title) view.ask(cx, "rename", { title });
      view.input.focus();
      cx.notify();
    });
    view.name.on("blur", (_e, cx) => { view.naming = false; cx.notify(); });
  }
  view.name.set_value(view.head?.title ?? "");
  view.naming = true;
  cx.notify();
  cx.timer.after(90, (cx) => { if (view.naming) { view.name.focus(); cx.notify(); } });
}
