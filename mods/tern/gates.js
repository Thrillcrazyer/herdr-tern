// The XOR, OR and AND blocks as the person makes them and draws lines to them. They are kept on the idea of their process
// (todos.js): {id, kind, after, picked, question, options}. What stands behind one has `in=<id>:<option>`. An AND has one
// option that is always taken, so what stands behind it only waits for all that leads to it. An option without a name of its
// own goes by its to-dos.
import { block, canFollow, cardsOf, connect, disconnect, dropOption, find, gates, kindOf, link, meta, newId, setGates, setLink, tidyOption } from "./todos.js";

export const KINDS = { xor: "One of several goes on", or: "One or more go on", and: "All before it have to be done" };
const ASKS = { xor: "Which one?", or: "Which of them?", and: "All of it" };

/** {idea, g} of a gate, or null. */
export function gateAt(board, id) {
  for (const idea of cardsOf(board)) { const g = gates(idea).find((x) => x.id === id); if (g) return { idea, g }; }
  return null;
}
const change = (board, id, how) => { const at = gateAt(board, id); return at ? setGates(at.idea, gates(at.idea).map((g) => (g.id === id ? { ...g, ...how(g) } : g))) : null; };

export function make(board, idea, kind) {
  if (!link(idea).id) setLink(idea, {});
  const g = { id: newId(), kind, after: [], picked: kind === "and" ? [0] : [], question: ASKS[kind], options: kind === "and" ? ["All"] : [] };
  setGates(idea, [...gates(idea), g]);
  return g;
}
export const ask = (board, id, question) => change(board, id, () => ({ question }));
export const addOption = (board, id, name) => change(board, id, (g) => ({ options: [...g.options, name] }));
export const nameOption = (board, id, n, name) => change(board, id, (g) => ({ options: g.options.map((o, i) => (i === n ? name : o)) }));

// What a line can begin and end at, by its name: a card's id, `gate <id>`, or `gate <id> <option>`.
export const keyOf = (n) => (n.type === "task" ? n.card.id : n.type === "gate" ? `gate ${n.gate.id}` : n.type === "option" ? `gate ${n.gate.id} ${n.n}` : null);
function endOf(board, key) {
  const m = /^gate (\S+)(?: (\d+))?$/.exec(key ?? "");
  if (!m) { const card = find(board, key)?.card; return card ? { card } : null; }
  const at = gateAt(board, m[1]);
  return at && (m[2] == null || at.g.options[m[2]] != null) ? { ...at, n: m[2] == null ? null : Number(m[2]) } : null;
}
const kind = (board, c) => kindOf(board.lanes[find(board, c.id)?.lane ?? 0]), name = (c) => `"${meta(c.text).plain}"`;
const behind = (board, g, n = null) => cardsOf(board).filter((c) => link(c).in?.startsWith(`${g.id}:`) && (n == null || link(c).in === `${g.id}:${n}`));

/** The person draws a line from `a` to `b`. Returns the card that changed, or why it can't be. */
export function join(board, a, b) {
  const from = endOf(board, a), to = endOf(board, b);
  if (!from || !to) return "The card is gone";
  if (from.card && to.card) return connect(board, from.card, to.card);
  if (from.g && to.g) return "Put a block between the two";
  if (from.card) {
    const c = from.card, { g } = to, own = behind(board, g), late = own.find((x) => kind(board, x) !== "todo");
    if (kind(board, c) === "idea") return "Only blocks can be connected";
    if (!link(c).id) setLink(c, {});
    if (g.after.includes(link(c).id)) return "They are connected already";
    if (late) return `${name(late)} behind it was begun already`;
    if (own.some((x) => x === c || !canFollow(board, x, c))) return `That would run in a circle: ${name(c)} comes after it`;
    return change(board, g.id, (x) => ({ after: [...x.after, link(c).id] }));
  }
  const c = to.card, { g, idea } = from, mine = link(c), all = new Map(cardsOf(board).map((x) => [link(x).id, x]));
  if (kind(board, c) === "idea") return "Only blocks can be connected";
  if (kind(board, c) !== "todo") return `${name(c)} was begun already: only what is still to do can be put after something`;
  if (mine.in && gateAt(board, mine.in.split(":")[0])) return mine.in.startsWith(`${g.id}:`) ? "They are connected already" : `${name(c)} hangs on another XOR, OR or AND: take that line away first`;
  if (mine.from && mine.from !== link(idea).id && all.has(mine.from)) return `${name(c)} is part of another process`;
  if (g.after.some((x) => all.get(x) && (all.get(x) === c || !canFollow(board, c, all.get(x))))) return `That would run in a circle: it comes after ${name(c)}`;
  let n = g.kind === "and" ? 0 : from.n;
  if (n == null) { n = g.options.length; addOption(board, g.id, ""); }
  return setLink(c, { in: `${g.id}:${n}`, from: link(idea).id });
}

/** Can it be? Tried on a copy. */
export const fits = (copy, a, b) => typeof join(copy, a, b) !== "string";

/** Takes a drawn line away. */
export function cut(board, a, b) {
  const from = endOf(board, a), to = endOf(board, b);
  if (!from || !to) return null;
  if (from.card && to.card) return disconnect(from.card, to.card);
  if (from.card) return change(board, to.g.id, (x) => ({ after: x.after.filter((y) => y !== link(from.card).id) }));
  if (to.g) return dropOption(board, to.g.id, to.n);
  const was = link(to.card).in;
  setLink(to.card, { in: null });
  tidyOption(board, was);
  return to.card;
}

/** A new block at the end of a line that was let go on free ground. */
export function grown(board, key, next) {
  const end = endOf(board, key);
  if (!end?.g) return null;
  const c = block(board, { idea: end.idea });
  // It has no id of its own place yet, so it is joined by hand.
  if (next) { let n = end.g.kind === "and" ? 0 : end.n; if (n == null) { n = end.g.options.length; addOption(board, end.g.id, ""); } return setLink(c, { in: `${end.g.id}:${n}` }); }
  if (behind(board, end.g).some((x) => kind(board, x) !== "todo")) { for (const l of board.lanes) l.cards = l.cards.filter((x) => x !== c); return "What stands behind it was begun already"; }
  change(board, end.g.id, (x) => ({ after: [...x.after, link(c).id] }));
  return c;
}
