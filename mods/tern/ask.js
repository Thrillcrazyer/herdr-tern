// A question of the agent with choices: a card over the composer, one question at a time. The bridge
// (bridge/form.mjs) reads it from the agent and turns what was chosen here into the answer.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { api } from "./api.js";
import { button, glyph, mono, tint } from "./ui.js";

const SEEN = 350; // how long a choice shows before the next question
const asked = (view) => { const p = view.head?.permissions[0]; return p?.form && view.asking?.id === p.id ? p : null; };
const fieldOf = (view) => asked(view)?.form.fields[view.asking.at] ?? null;
const answered = (g) => g.picks.length > 0 || g.text.trim() !== "";

/** The one text field, made with the view; it holds the text of the question that shows. */
export function askInput(view) {
  const input = InputState.new({ placeholder: "Type your own answer" });
  input.on("change", (_e, cx) => { const f = fieldOf(view); if (f) { view.asking.given[f.id].text = input.value(); cx.notify(); } });
  input.on("submit", (_e, cx) => forward(view, cx));
  return input;
}

/** After news from the bridge: a new question starts with its defaults. */
export function syncAsk(view) {
  const p = view.head?.permissions[0];
  if (!p?.form) { view.asking = null; return; }
  if (view.asking?.id === p.id) return;
  view.asking = { id: p.id, at: 0, sending: false, given: Object.fromEntries(p.form.fields.map((f) => [f.id, { picks: [...f.picks], text: f.typed }])) };
  show(view, 0);
}

/** What stands in the field belongs to the question that shows. */
function keepText(view) { const f = fieldOf(view); if (f) view.asking.given[f.id].text = view.other.value(); }

function show(view, at) {
  view.asking.at = at;
  const f = fieldOf(view);
  view.other.set_masked(f.secret);
  view.other.set_value(view.asking.given[f.id].text);
}

function choose(view, cx, i) {
  keepText(view);
  const f = fieldOf(view), g = view.asking.given[f.id], on = g.picks.includes(i);
  g.picks = on ? g.picks.filter((x) => x !== i) : f.kind === "many" ? [...g.picks, i] : [i];
  cx.notify();
  // One of several questions is done with its choice, unless there is something to look at first. The choice
  // shows for a moment before the next question takes its place, or it looks as if nothing was chosen.
  const a = view.asking, { at } = a;
  if (on || f.kind !== "one" || at >= asked(view).form.fields.length - 1 || f.options.some((o) => o.preview)) return;
  cx.timer.after(SEEN, (cx) => { if (asked(view) && view.asking === a && a.at === at && !a.sending && g.picks[0] === i) { keepText(view); show(view, at + 1); cx.notify(); } });
}

/** The next question, or after the last one the answer; what still has to be answered shows first. */
function forward(view, cx) {
  const p = asked(view), a = view.asking;
  if (!p || a.sending) return;
  keepText(view);
  const { fields } = p.form;
  if (a.at < fields.length - 1) { show(view, a.at + 1); return cx.notify(); }
  const none = !fields.some((f) => answered(a.given[f.id])), missing = fields.findIndex((f) => !answered(a.given[f.id]) && (f.required || none));
  if (missing >= 0) { show(view, missing); return cx.notify(); }
  send(view, cx, { given: a.given });
}

function send(view, cx, body) {
  const a = view.asking;
  if (a.sending) return;
  a.sending = true;
  cx.notify();
  cx.spawn(async (cx) => {
    try { await api("reply", { key: view.key, id: a.id, ...body }); view.problem = null; } catch (e) { view.problem = e.message; a.sending = false; }
    cx.notify();
  });
}

export function askCard(view, t, p, count) {
  const f = fieldOf(view);
  if (!f) return null;
  const a = view.asking, { fields } = p.form, g = a.given[f.id], last = a.at === fields.length - 1, many = f.kind === "many";
  const preview = f.options[g.picks.at(-1)]?.preview, ready = !last || fields.some((x) => answered(a.given[x.id]));
  const room = Math.max(140, Math.min(420, (view.height ?? 700) * 0.45));
  const line = (text, color) => view.lines(t, text, color);
  return view.card(t, t.accent,
    h_flex().gap(8).items_center().child(div().flex_none().font_medium().child(fields.length > 1 ? `Question ${a.at + 1} / ${fields.length}` : "Question"))
      .when(Boolean(p.by), (e) => e.child(h_flex().min_w(0).gap(5).items_center().text_color(t.muted).child(glyph("agents", 12, t.muted)).child(div().min_w(0).truncate().child(p.by))))
      .when(count > 1, (e) => e.child(div().text_color(t.dim).child(`+${count - 1} more`))),
    fields.length > 1 ? h_flex().flex_wrap().gap(5).children(fields.map((x, i) => h_flex().id(`ask-tab-${i}`).h(22).px(8).gap(5).items_center().rounded(7).cursor_pointer().text_size(11.5)
      .bg(i === a.at ? t.selected : t.surface).text_color(i === a.at ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).on_click((_e, cx) => { keepText(view); show(view, i); cx.notify(); })
      .when(answered(a.given[x.id]), (e) => e.child(glyph("check", 11, t.accent))).child(div().max_w(160).truncate().child(x.head || `${i + 1}`)))) : null,
    v_flex().id(`ask-${a.id}-${a.at}`).max_h(room).gap(4).overflow_y_scrollbar()
      .when(Boolean(f.text && p.title && !/^(Please answer the following|Codex needs your input|The agent has a question)/.test(p.title)), (e) => e.child(div().pb(4).child(line(p.title, t.muted))))
      .child(div().pb(4).text_size(13.5).child(line(f.text || p.title, t.foreground)))
      .children(f.options.map((o, i) => {
        const on = g.picks.includes(i);
        return h_flex().id(`ask-${a.at}-${i}`).w_full().flex_none().px(10).py(7).gap(10).items_start().rounded(9).cursor_pointer().border_1().border_color(on ? tint(t.accent, "99") : t.border).bg(on ? tint(t.accent, "1c") : t.surface)
          .hover((s) => s.bg(on ? tint(t.accent, "2a") : t.hover)).on_click((_e, cx) => choose(view, cx, i))
          .child(div().size(15).mt(2).flex().flex_none().items_center().justify_center().rounded(many ? 4 : 8).border_1().border_color(on ? t.accent : t.dim).bg(on ? t.accent : "#00000000").when(on, (e) => e.child(glyph("check", 10, t.accent_foreground))))
          .child(v_flex().flex_1().min_w(0).gap(1).child(div().whitespace_normal().font_medium().child(o.label)).when(Boolean(o.note), (e) => e.child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(o.note))));
      }))
      .when(Boolean(preview), (e) => e.child(v_flex().w_full().flex_none().px(10).py(8).rounded(8).bg(t.background).font_family(mono()).text_size(11.5).line_height(1.5).child(line(preview, t.muted)))),
    f.other || !f.options.length ? h_flex().h(32).px(10).items_center().rounded(8).bg(t.background).border_1().border_color(g.text.trim() ? tint(t.accent, "99") : t.border)
      .child(Input.new(view.other).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)) : null,
    h_flex().gap(8).items_center()
      .child(button(t, "ask-go", a.sending ? "Sending…" : last ? "Answer" : "Next", (cx) => forward(view, cx), { primary: true }).opacity(ready && !a.sending ? 1 : 0.45))
      .when(a.at > 0, (e) => e.child(button(t, "ask-back", "Back", (cx) => { keepText(view); show(view, a.at - 1); cx.notify(); })))
      .child(button(t, "ask-skip", "Skip", (cx) => send(view, cx, { skip: true })))
      .when(many, (e) => e.child(div().text_size(11.5).text_color(t.dim).child("Choose any number"))));
}
