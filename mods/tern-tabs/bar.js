// The folded Todo shelf in the tab row, while its column is hidden: the same bar as the shelf's own (tern/shelfview.js), a ring for how much
// of today is done, what comes first, and how many are left. What it says the shelf has shared (tern/shelf.js, `told`).
import { PathBuilder, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { roomFor, says } from "./column.js";

const SIZE = 18, WIDTH = 2.5;
const arcs = new Map();
function arc(share) {
  const id = share.toFixed(3); if (arcs.has(id)) return arcs.get(id);
  const p = PathBuilder.stroke(WIDTH), r = (SIZE - WIDTH) / 2, n = Math.max(2, Math.ceil(share * 48));
  for (let i = 0; i <= n; i++) { const a = share * 2 * Math.PI * (i / n) - Math.PI / 2, x = SIZE / 2 + r * Math.cos(a), y = SIZE / 2 + r * Math.sin(a); if (i) p.line_to(x, y); else p.move_to(x, y); }
  if (arcs.size > 100) arcs.clear();
  arcs.set(id, p.build());
  return arcs.get(id);
}
function ring(t, share) {
  const full = share >= 1;
  return div().relative().size(SIZE).flex_none()
    .child(div().absolute().inset_0().rounded(SIZE / 2).border(WIDTH).border_color(`${t.foreground.slice(0, 7)}1c`))
    .when(full, (e) => e.child(div().absolute().inset_0().rounded(SIZE / 2).bg(t.done).flex().items_center().justify_center().child(svg("mods/tern/icons/check.svg").size(11).text_color(t.background))))
    .when(share > 0 && !full, (e) => e.child(globalThis.window.paint_path(arc(share), t.done).absolute().inset_0().size_full()));
}

/** `form`: how much of it there is room for (column.js). `open()`: unfolds the shelf. */
export function shelfBar(t, shelf, today, form, open) {
  const s = says(shelf, today);
  return h_flex().id("panel-todo").w(roomFor(form) - 8).h(28).mr(8).px(8).gap(7).flex_none().items_center().rounded(9).cursor_pointer().overflow_hidden()
    .bg(t.background).border_1().border_color(t.border).hover((e) => e.bg(t.hover))
    .accessibility_label("Todo").tooltip(["Show your to-dos", s.left && `${s.left} left`, s.first].filter(Boolean).join("\n"))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(open)
    .when(form !== "small", (e) => e.child(svg("mods/tern/icons/right.svg").size(9).flex_none().text_color(t.dim)))
    .child(ring(t, s.share))
    .when(form !== "small", (e) => e.child(div().flex_none().text_size(12.5).font_semibold().text_color(t.foreground).child("Todo")))
    .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(s.late ? t.blocked : t.muted).child(form === "wide" ? s.first : ""))
    .when(Boolean(s.count), (e) => e.child(div().flex_none().text_size(11).text_color(s.late ? t.blocked : t.muted).child(form === "small" ? String(s.left || "") : s.count)));
}
