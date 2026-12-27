// The flow of the board on its way from one layout to another (todos.js: flow): blocks and lines go together.
import { keyOf } from "./gates.js";

/** What a node is called, the same in every layout. */
const nameOf = (n) => keyOf(n) ?? `${n.type} ${n.group.idea?.id ?? "loose"} ${n.card?.id ?? ""}`;
const lineOf = (l) => `${nameOf(l.a)}>${nameOf(l.b)}${l.back ? "<" : ""}`, groupOf = (g) => g.idea?.id ?? "loose";
const by = (list, name) => new Map(list.map((x) => [name(x), x]));

/** Is something that stands in both at another place? */
export function changed(a, b) {
  const old = by(a.nodes, nameOf);
  return b.nodes.some((n) => { const o = old.get(nameOf(n)); return o && ["x", "y", "w", "h"].some((k) => o[k] !== n[k]); });
}

/** The same line with more corners: they lie in the middle of its last part, so that it stays level and upright by turns. */
function bent(points, n) {
  const out = [...points];
  while (out.length < n) { const [[a, y], [b]] = out.slice(-2), m = [(a + b) / 2, y]; out.splice(-1, 0, m, m); }
  return out;
}

/** The layout `at` (0 to 1) of the way from `a` to `b`. What `a` doesn't have stands where it belongs. */
export function between(a, b, at) {
  const mix = (x, y) => x + (y - x) * at, part = (o, n, keys) => (o ? { ...n, ...Object.fromEntries(keys.map((k) => [k, mix(o[k], n[k])])) } : n);
  // What gets wider does so late, what gets narrower early: so blocks don't cover each other on the way.
  const sized = (x, y) => x + (y - x) * (y > x ? at ** 3 : 1 - (1 - at) ** 3);
  const nodes = by(a.nodes, nameOf), lines = by(a.lines, lineOf), groups = by(a.groups, groupOf);
  return {
    width: mix(a.width, b.width), height: mix(a.height, b.height),
    groups: b.groups.map((g) => part(groups.get(groupOf(g)), g, ["x", "y", "h"])),
    nodes: b.nodes.map((n) => part(nodes.get(nameOf(n)), n, ["x", "y", "h"])).map((n) => { const o = nodes.get(nameOf(n)); return o ? { ...n, w: sized(o.w, n.w) } : n; }),
    lines: b.lines.map((l) => {
      const o = lines.get(lineOf(l)); if (!o) return l;
      const n = Math.max(o.points.length, l.points.length), from = bent(o.points, n), to = bent(l.points, n);
      const points = to.map(([x, y], i) => [mix(from[i][0], x), mix(from[i][1], y)]), u = nodes.get(nameOf(l.a));
      if (u) for (const i of l.back ? [0, 1] : [0]) points[i] = [points[i][0] + (sized(u.w, l.a.w) - mix(u.w, l.a.w)) * (l.back ? 0.5 : 1), points[i][1]]; // it begins where its block ends
      return { ...l, points };
    }),
  };
}
