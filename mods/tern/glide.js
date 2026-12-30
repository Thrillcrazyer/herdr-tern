// The blocks of the board's flow on their way from one layout to another (todos.js: flow): each is the same element in both, so GPUI moves it.
import { keyOf } from "./gates.js";

/** What a node is called, the same in every layout. */
export const nameOf = (n) => keyOf(n) ?? `${n.type} ${n.group.idea?.id ?? "loose"} ${n.card?.id ?? ""}`;

/** Is something new, gone, or at another place? The lines are drawn anew then. */
export function changed(a, b) {
  const old = new Map(a.nodes.map((n) => [nameOf(n), n]));
  return a.nodes.length !== b.nodes.length || a.lines.length !== b.lines.length || b.nodes.some((n) => { const o = old.get(nameOf(n)); return !o || ["x", "y", "w", "h"].some((k) => o[k] !== n[k]); });
}
