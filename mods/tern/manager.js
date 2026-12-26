// The manager of a Space's board, on the chat's side: what it proposes shows under its answer, and the person says which of
// it is done. The board (todo.js) does it, and says what came of it.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared, shared } from "herdr";
import { actionsIn, idOf, inWords } from "./bridge/manage.mjs";
import { button, glyph, spinner, tint } from "./ui.js";

const DID = "tern.board.did", DO = "tern.board.do", NAMES = "tern.board.names";
const ICON = { idea: "plus", plan: "think", start: "play", tell: "send", after: "branch", edit: "edit", done: "check", delete: "trash", choose: "branch" };

/** What came of each proposal: id -> {state: waiting | done | no, said: [{ok, text}]}. */
export const outcome = (id) => shared(DID)?.[id] ?? null;
export function settle(id, how) { const all = Object.entries({ ...(shared(DID) ?? {}), [id]: how }); setShared(DID, Object.fromEntries(all.slice(-60))); }
/** What the person agreed to: {id, key, actions}, once. */
export function agreed(key) { const o = shared(DO); if (!o || !key || o.key !== key) return null; setShared(DO, null); return o; }
export function nameCards(names) { if (JSON.stringify(shared(NAMES)) !== JSON.stringify(names)) setShared(NAMES, names); }

const parsed = new Map(); // an answer -> what it proposes: it is drawn many times
export function proposal(view, t, e) {
  if (!e.text?.includes("tern-board")) return null;
  if (!parsed.has(e.text)) { if (parsed.size > 60) parsed.clear(); parsed.set(e.text, actionsIn(e.text)); }
  const list = parsed.get(e.text);
  if (!list) return null;
  const id = idOf(view.key, e.text), was = outcome(id), names = shared(NAMES) ?? {}, off = ((view.off ??= new Map()).get(id) ?? view.off.set(id, new Set()).get(id)), n = list.length - off.size, open = !was;
  const rows = list.map((a, i) => {
    const w = inWords(a, names), out = off.has(i), result = was?.said?.[i], ink = a.do === "delete" ? t.blocked : t.accent;
    return h_flex().id(`do-${e.id}-${i}`).w_full().px(10).py(7).gap(9).items_start().rounded(9).border_1().border_color(t.border).bg(t.surface).opacity(out || was?.state === "no" ? 0.45 : 1)
      .when(open, (x) => x.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(out ? "Click: do it too" : "Click: leave it out").on_click((_e, cx) => { if (out) off.delete(i); else off.add(i); cx.notify(); }))
      .child(div().pt(3).child(result ? glyph(result.ok ? "check" : "close", 12, result.ok ? t.ansi2 : t.blocked) : glyph(ICON[a.do], 12, ink)))
      .child(v_flex().flex_1().min_w(0).gap(2).child(h_flex().w_full().gap(7).items_start().child(div().flex_none().text_color(ink).font_medium().child(w.verb)).child(div().flex_1().min_w(0).whitespace_normal().child(w.what)))
        .when(Boolean(w.more), (x) => x.child(div().whitespace_normal().text_size(11.5).text_color(t.muted).child(w.more.length > 400 ? `${w.more.slice(0, 400)}…` : w.more)))
        .when(Boolean(result && !result.ok), (x) => x.child(div().whitespace_normal().text_size(11.5).text_color(t.blocked).child(result.text))))
      .when(open, (x) => x.child(div().size(15).mt(2).flex().flex_none().items_center().justify_center().rounded(4).border_1().border_color(out ? t.dim : t.accent).bg(out ? "#00000000" : t.accent).when(!out, (y) => y.child(glyph("check", 10, t.accent_foreground)))));
  });
  const say = (how, cx) => {
    if (how === "no") settle(id, { state: "no" });
    else { settle(id, { state: "waiting" }); setShared(DO, { id, key: view.key, actions: list.map((a, i) => (off.has(i) ? null : a)) }); }
    cx.notify();
  };
  return v_flex().w_full().mt(8).p(10).gap(6).rounded(12).bg(t.raised).border_1().border_color(open ? tint(t.accent, "80") : t.border).text_size(12.5)
    .child(div().pb(2).font_medium().child(open ? "Change the board?" : { waiting: "Changing the board…", no: "Left as it was", done: "Done" }[was.state])).children(rows)
    .when(open, (x) => x.child(h_flex().pt(4).gap(8).items_center().child(button(t, `do-yes-${e.id}`, n === list.length ? "Do it" : `Do ${n}`, (cx) => { if (n) say("yes", cx); }, { primary: true }).opacity(n ? 1 : 0.45)).child(button(t, `do-no-${e.id}`, "No", (cx) => say("no", cx)))))
    .when(was?.state === "waiting", (x) => x.child(h_flex().pt(2).gap(7).items_center().text_color(t.dim).child(spinner(t.accent)).child("The board of this Space does it")));
}
