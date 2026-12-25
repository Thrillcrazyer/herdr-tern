// The to-do list above Spaces. Kept in shared state, so every layout with the block shows the same one.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, run, shared, setShared, settings } from "herdr";
import { newKey } from "./api.js";
import { glyph, iconButton } from "./ui.js";

const KEY = "tern.todos", BLOCK = "tern-todo";
const FOLDED = 32, ROW = 27, MOST = 6; // rows shown before the list scrolls
const read = () => { const v = shared(KEY); return { folded: v?.folded === true, items: Array.isArray(v?.items) ? v.items : [] }; };
const save = (v) => setShared(KEY, { ...read(), ...v });
const heightOf = ({ folded, items }) => (folded ? FOLDED : FOLDED + 34 + Math.max(1, Math.min(MOST, items.length)) * ROW + 6);

/** Gives the block just the room its list needs, so Spaces keeps the rest. */
function fit() { run("layout.resize", { id: BLOCK, px: heightOf(read()) }); }

export class TodoView {
  constructor() {
    this.width = 260;
    this.input = InputState.new({ placeholder: "Add a task…" });
    this.input.on("submit", (_e, cx) => this.add(cx));
    this.edit = null; // {id, input}
  }

  add(cx) {
    const text = this.input.value().trim();
    if (!text) return;
    this.input.set_value("");
    const { items } = read(), at = items.findIndex((i) => i.done);
    save({ items: items.toSpliced(at < 0 ? items.length : at, 0, { id: newKey(), text: text.slice(0, 500), done: false }) });
    fit();
    cx.notify();
  }

  // Finished ones go below the open ones; one that is opened again goes last among those.
  toggle(id) {
    const { items } = read(), it = items.find((i) => i.id === id), rest = items.filter((i) => i.id !== id), at = rest.findIndex((i) => i.done);
    if (it) save({ items: rest.toSpliced(at < 0 ? rest.length : at, 0, { ...it, done: !it.done }) });
  }

  remove(ids) { save({ items: read().items.filter((i) => !ids.includes(i.id)) }); fit(); }

  rename(item, cx) {
    const input = InputState.new({ value: item.text });
    const done = (cx) => {
      if (this.edit?.id !== item.id) return;
      const text = input.value().trim();
      this.edit = null;
      if (text) save({ items: read().items.map((i) => (i.id === item.id ? { ...i, text } : i)) }); else this.remove([item.id]);
      cx.notify();
    };
    input.on("submit", (_e, cx) => done(cx));
    input.on("blur", (_e, cx) => done(cx));
    this.edit = { id: item.id, input };
    cx.notify();
    input.focus();
  }

  render() {
    const t = theme(), { items, folded } = read(), done = items.filter((i) => i.done), open = items.length - done.length;
    const root = v_flex().id("tern-todo").size_full().px(8).text_size(12.5).text_color(t.foreground).overflow_hidden()
      .on_size_change((s, cx) => { this.width = s.width / (settings()?.zoom ?? 1); cx.notify(); });
    if (this.width < 130) return root.px(0).items_center().pt(6).child(div().id("todo-rail").tooltip(`To do: ${open}`).child(glyph("list", 15, open ? t.accent : t.dim)));
    return root
      .child(h_flex().id("todo-head").h(FOLDED - 2).flex_none().pl(8).gap(6).items_center().cursor_pointer().text_size(11.5).font_medium().text_color(t.dim)
        .on_click((_e, cx) => { save({ folded: !folded }); fit(); cx.notify(); })
        .child(glyph(folded ? "right" : "down", 9, t.dim)).child("TODO").child(div().opacity(0.8).child(items.length ? `${done.length}/${items.length}` : "")).child(div().flex_1())
        .when(done.length > 0 && !folded, (e) => e.child(iconButton(t, "todo-clear", "trash", `Clear ${done.length} done`, () => this.remove(done.map((i) => i.id))))))
      .when(!folded, (e) => e
        .child(h_flex().h(28).mb(6).flex_none().px(8).gap(7).items_center().rounded(8).bg(t.background).border_1().border_color(t.border)
          .child(glyph("plus", 11, t.dim)).child(Input.new(this.input).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)))
        .child(v_flex().id("todo-list").flex_1().min_h(0).overflow_y_scrollbar()
          .when(!items.length, (l) => l.child(div().px(8).py(4).text_size(11.5).text_color(t.dim).child("Enter adds · click to edit")))
          .children(items.map((i) => h_flex().id(`todo-${i.id}`).h(ROW).flex_none().pl(8).gap(8).items_center().rounded(7).hover((s) => s.bg(t.hover))
            .child(div().id(`check-${i.id}`).size(15).flex_none().flex().items_center().justify_center().rounded(5).border_1().cursor_pointer().border_color(i.done ? t.accent : t.dim).bg(i.done ? t.accent : "#00000000")
              .on_click(() => this.toggle(i.id)).when(i.done, (c) => c.child(glyph("check", 10, t.accent_foreground))))
            .child(this.edit?.id === i.id ? Input.new(this.edit.input).flex_1().min_w(0).text_size(12.5).text_color(t.foreground)
              : div().id(`text-${i.id}`).flex_1().min_w(0).truncate().cursor_pointer().tooltip(i.text).text_color(i.done ? t.dim : t.foreground).when(i.done, (x) => x.line_through()).on_click((_e, cx) => this.rename(i, cx)).child(i.text))
            .child(iconButton(t, `del-${i.id}`, "close", "Delete", () => this.remove([i.id]), { color: t.dim }))))));
  }
}
