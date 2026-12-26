// Stage 0 of a card's stack: on which machine, in which folder, by which agent, and what exactly.
// The person writes the details here; they are the card's notes. The board (todo.js) starts it.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { checking, closeOverlay, knownAgents, machines, openOverlay, pickFolder, setShared, shared, theme } from "herdr";
import { MOD, agentOf } from "./api.js";
import { AGENTS_FOR, STAGES, folders, probe } from "./stack.js";
import { button, glyph, mark, spinner, tint } from "./ui.js";

const CLEAR = "#00000000", ORDER = "tern.stack.order";
export const setup = (props) => openOverlay({ mod: MOD, kind: "dialog", width: 600, height: 660, props: { view: "stack", ...props } });
/** What the dialog left for the board, once: {card, notes, start, machine, folder, agent}. */
export function order() { const o = shared(ORDER); if (o) setShared(ORDER, null); return o ?? null; }

export class SetupView {
  constructor(p, cx) {
    this.p = p;
    this.overlay = p.overlay;
    this.machine = p.machine ?? null;
    this.agent = p.agent ?? "claude";
    this.found = null; // what is in the folder: {good, warn, text}; null: being looked at
    this.has = null; // the agents installed there; null: not known
    this.asked = 0;
    this.folder = InputState.new({ placeholder: "/path/to/the/code, or ~/code", value: p.folder ?? "" });
    this.notes = TextareaState.new({ placeholder: "What should it do, and why?\nWhat must stay as it is?\nWhich files or examples matter?\nHow do you tell that it's done?\n\nWhat you leave open, the design stage asks you.", value: p.notes ?? "" });
    this.folder.on("change", (_e, cx) => this.look(cx, 500));
    if (checking()) return;
    this.notes.focus();
    this.look(cx, 0);
    this.installed(cx);
  }

  look(cx, wait) {
    const n = ++this.asked, on = this.machine;
    this.found = null;
    cx.notify();
    cx.spawn(async (cx) => {
      if (wait) await cx.sleep(wait);
      if (n !== this.asked) return;
      const found = await probe(on, this.folder.value()).catch((e) => ({ good: false, text: e.message }));
      if (n === this.asked) { this.found = found; cx.notify(); }
    });
  }
  installed(cx) {
    const on = this.machine;
    this.has = null;
    cx.spawn(async (cx) => {
      const all = await knownAgents({ on }).catch(() => null);
      if (on !== this.machine || !all) return;
      this.has = new Set(all.filter((a) => a.installed).map((a) => (a.key === "antigravity" ? "agy" : a.key)));
      cx.notify();
    });
  }
  go(cx, name) {
    if (name === this.machine) return;
    this.machine = name;
    this.folder.set_value(folders(this.p.records ?? [], name)[0]?.folder ?? "");
    this.look(cx, 0);
    this.installed(cx);
  }
  leave(start) {
    setShared(ORDER, { card: this.p.card, notes: this.notes.value(), start, machine: this.machine, folder: this.folder.value().trim(), agent: this.agent });
    closeOverlay(this.overlay);
  }

  render() {
    const t = theme(), ready = this.found?.good === true && this.has?.has(this.agent) !== false;
    const label = (s) => div().text_size(12).text_color(t.muted).child(s), part = (s, ...e) => v_flex().gap(6).child(label(s)).children(e);
    const pill = (id, on, act) => h_flex().id(id).h(28).px(10).gap(7).flex_none().items_center().rounded(8).cursor_pointer().text_size(12).border_1().border_color(on ? t.accent : t.border).bg(on ? tint(t.accent, "1f") : CLEAR).hover((s) => s.bg(on ? tint(t.accent, "2b") : t.hover)).on_click((_e, cx) => { act(cx); cx.notify(); });
    const all = [{ name: null, layout: "ready" }, ...machines().filter((m) => m.name != null)], near = folders(this.p.records ?? [], this.machine).slice(0, 6);
    return v_flex().size_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .child(v_flex().id("setup-scroll").flex_1().min_h(0).overflow_y_scrollbar().p(18).gap(14)
        .child(v_flex().gap(6).child(div().text_size(15).font_semibold().whitespace_normal().child(this.p.title || "Untitled"))
          .child(h_flex().flex_wrap().gap(6).items_center().text_size(11).text_color(t.dim).child(div().text_color(t.accent).child("0 Setup")).children(STAGES.map((s, n) => div().child(`→ ${n + 1} ${s.name}`)))))
        .child(part("Machine", h_flex().flex_wrap().gap(6).children(all.map((m) => { const on = m.name === this.machine, off = m.layout === "unavailable";
          return pill(`on-${m.name ?? "here"}`, on, (cx) => this.go(cx, m.name)).when(off, (e) => e.opacity(0.5).tooltip("Not connected")).child(glyph(m.name ? "server" : "terminal", 13, on ? t.accent : t.muted)).child(m.name ?? "This computer"); }))))
        .child(part("Folder",
          h_flex().gap(8).items_center().child(h_flex().flex_1().min_w(0).h(34).px(11).items_center().rounded(9).bg(t.background).border_1().border_color(this.found?.good === false ? t.blocked : t.border).child(Input.new(this.folder).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)))
            .when(this.machine == null, (e) => e.child(button(t, "setup-pick", "Choose", (cx) => cx.spawn(async (cx) => { const d = await pickFolder({ prompt: "Work here" }).catch(() => null); if (d) { this.folder.set_value(d); this.look(cx, 0); } })))),
          h_flex().flex_wrap().gap(5).children(near.map((x, n) => h_flex().id(`near-${n}`).h(22).px(8).gap(5).items_center().rounded(11).cursor_pointer().text_size(10.5).bg(tint(t.foreground, "14")).text_color(t.muted).hover((s) => s.bg(t.hover)).tooltip(x.folder).on_click((_e, cx) => { this.folder.set_value(x.folder); this.look(cx, 0); }).child(glyph(x.branch ? "branch" : "space", 10, t.dim)).child(div().max_w(170).truncate().child(x.name)))),
          h_flex().min_h(16).gap(6).items_center().text_size(11.5).text_color(!this.found ? t.dim : !this.found.good ? t.blocked : this.found.warn ? t.working : t.dim).when(!this.found, (e) => e.child(spinner(t.dim, 10))).child(div().flex_1().min_w(0).whitespace_normal().child(this.found?.text ?? "Looking…"))))
        .child(part("Agent", h_flex().gap(6).children(AGENTS_FOR.map((id) => { const no = this.has?.has(id) === false; return pill(`by-${id}`, id === this.agent, () => { this.agent = id; }).flex_1().justify_center().when(no, (e) => e.opacity(0.5).tooltip("Not installed there")).child(mark(t, agentOf(id), 14)).child(agentOf(id).name); })),
          ...(this.has?.has(this.agent) === false ? [div().text_size(11.5).text_color(t.blocked).child(`${agentOf(this.agent).name} isn't installed ${this.machine ? `on ${this.machine}` : "here"}.`)] : [])))
        .child(part("Details", div().w_full().h(170).px(11).py(8).rounded(9).bg(t.background).border_1().border_color(t.border).child(Textarea.new(this.notes).size_full().text_size(12.5).text_color(t.foreground)),
          ...(this.p.subs ? [div().text_size(11.5).text_color(t.dim).child(this.p.subs === 1 ? "The card's open subtask goes along." : `The card's ${this.p.subs} open subtasks go along.`)] : []))))
      .child(h_flex().flex_none().px(18).py(12).gap(8).items_center().border_t_1().border_color(t.border)
        .child(button(t, "setup-save", "Save details only", () => this.leave(false))).child(div().flex_1())
        .child(button(t, "setup-cancel", "Cancel", () => closeOverlay(this.overlay)))
        .child(div().when(!ready, (e) => e.opacity(0.45)).child(button(t, "setup-start", "Start design", () => { if (ready) this.leave(true); }, { primary: true, iconName: "stack" }))));
  }
}
