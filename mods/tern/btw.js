// BTW: a side question asked with `/btw …` while the agent works. The bridge answers it in a fork of
// the conversation; it's read here, in a card over the composer, and never enters the transcript.
import { div } from "gpui-kit";
import { h_flex, v_flex, TextView } from "gpui-base";
import { api } from "./api.js";
import { button, duration, iconButton, spinner, tint } from "./ui.js";

export const BTW_COMMAND = { name: "btw", description: "작업을 멈추지 않고 곁질문하기. 본 대화에는 남지 않습니다" };
/** The question in `/btw question` ("" when there's none yet), or null for any other text. */
export const btwOf = (text) => { const m = /^\s*\/btw(?:\s+([\s\S]*))?$/i.exec(text); return m ? (m[1] ?? "").trim() : null; };
/** BTW's own color, so it's never taken for the main conversation. */
export const btwColor = (t) => t.ansi5 ?? t.accent;

export const currentAside = (view) => view.asides.find((a) => a.id === view.asideId) ?? view.asides.at(-1) ?? null;

export function askAside(view, cx, question) {
  const draft = view.input.value();
  view.input.set_value("");
  view.menu = null;
  cx.spawn(async (cx) => {
    try {
      view.asideId = (await api("btw", { key: view.key, text: question })).id;
      view.asideFolded = false;
      view.problem = null;
    } catch (e) { view.problem = e.message; if (!view.input.value()) view.input.set_value(draft); }
    cx.notify();
  });
}

export function dismissAside(view, cx) {
  const a = currentAside(view);
  if (!a) return false;
  const i = view.asides.indexOf(a);
  view.asides = view.asides.filter((x) => x !== a);
  view.asideId = (view.asides[i] ?? view.asides[i - 1])?.id ?? null;
  view.ask(cx, "dismiss", { id: a.id });
  cx.notify();
  return true;
}

export function asideCard(view, t) {
  const a = currentAside(view);
  if (!a) return null;
  const color = btwColor(t), i = view.asides.indexOf(a), many = view.asides.length > 1, folded = view.asideFolded;
  const busy = a.state === "working", failed = a.state === "failed";
  const go = (n) => (cx) => { view.asideId = view.asides[i + n]?.id ?? a.id; cx.notify(); };
  const took = busy ? Date.now() - (view.skew ?? 0) - a.at : a.took;
  const room = Math.max(120, Math.min(460, (view.height ?? 700) * 0.45));
  return v_flex().id("btw").w_full().rounded(16).bg(t.popover).border_1().border_color(tint(color, "70")).shadow_lg().overflow_hidden()
    .child(h_flex().h(40).flex_none().pl(14).pr(8).gap(8).items_center()
      .child(h_flex().h(20).px(8).flex_none().items_center().rounded(6).bg(tint(color, "26")).text_color(color).text_size(11).font_semibold().child("BTW"))
      .when(busy, (e) => e.child(spinner(color)))
      .child(div().flex_none().text_size(11.5).text_color(failed ? t.blocked : t.dim).child(`${busy ? "답하는 중 " : failed ? "실패 " : ""}${duration(took ?? 0)}`))
      .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(folded ? a.question.replace(/\s+/g, " ") : ""))
      .when(many, (e) => e.child(iconButton(t, "btw-prev", "back", "이전 질문", go(-1), { disabled: i === 0 }))
        .child(div().flex_none().text_size(11.5).text_color(t.muted).child(`${i + 1} / ${view.asides.length}`))
        .child(iconButton(t, "btw-next", "right", "다음 질문", go(1), { disabled: i === view.asides.length - 1 })))
      .child(iconButton(t, "btw-fold", folded ? "right" : "down", folded ? "펼치기" : "접기", (cx) => { view.asideFolded = !folded; cx.notify(); }))
      .child(iconButton(t, "btw-close", "close", busy ? "멈추고 닫기" : "닫기", (cx) => dismissAside(view, cx))))
    .when(!folded, (e) => e
      .child(div().id(`btw-q-${a.id}`).flex_none().max_h(78).overflow_y_scrollbar().px(18).pb(12)
        .child(div().w_full().whitespace_normal().text_size(15).line_height(1.5).font_semibold().text_color(t.foreground).child(a.question)))
      .child(div().h(1).mx(18).flex_none().bg(t.border))
      .child(v_flex().id(`btw-a-${a.id}`).w_full().max_h(room).overflow_y_scrollbar().px(18).py(14)
        .when(Boolean(a.text), (b) => b.child(TextView.markdown(`btw-md-${a.id}`, a.text).raw_html(false).selectable(true).text_size(14).line_height(1.75).on_link_click((u, cx) => view.link(u, cx))))
        .when(!a.text && busy, (b) => b.child(div().text_size(13).text_color(t.dim).child("본 대화를 바탕으로 답을 준비하고 있습니다…")))
        .when(failed, (b) => b.child(div().whitespace_normal().text_size(13).text_color(t.blocked).child(a.error ?? "답하지 못했습니다"))))
      .child(h_flex().flex_none().pl(18).pr(12).py(10).border_t_1().border_color(t.border).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child("본 대화에는 남지 않습니다"))
        .when(failed, (b) => b.child(button(t, "btw-retry", "다시 묻기", (cx) => { dismissAside(view, cx); askAgain(view, cx, a.question); }, { iconName: "reload" })))
        .when(a.state === "done", (b) => b
          .child(button(t, "btw-copy", "복사", (cx) => cx.write_to_clipboard(a.text), { iconName: "copy" }))
          .child(button(t, "btw-use", "입력창에 넣기", (cx) => {
            const quoted = `${a.question}\n\n${a.text}`.split("\n").map((s) => `> ${s}`).join("\n");
            view.input.set_value([view.input.value(), quoted].filter((s) => s.trim()).join("\n\n") + "\n\n");
            view.input.focus();
            cx.notify();
          }, { iconName: "edit" })))));
}

// Asking again must not take what's being written in the composer.
function askAgain(view, cx, question) {
  cx.spawn(async (cx) => {
    try { view.asideId = (await api("btw", { key: view.key, text: question })).id; } catch (e) { view.problem = e.message; }
    cx.notify();
  });
}
