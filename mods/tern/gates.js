// The XOR, OR and AND blocks as the person makes them and draws lines to them. They are kept on the idea of their process
// (todos.js), or, between blocks without an idea, on one of those: {id, kind, after, picked, question, options}. What stands behind one has `in=<id>:<option>`. An AND has one
// option that is always taken, so what stands behind it only waits for all that leads to it. An option without a name of its
// own goes by its to-dos.
import { ASKS, JOIN, add, begun, bodyOf, twin, block, canFollow, cardsOf, compose, connect, disconnect, dropOption, fates, find, gates, ideaOf, contestOf, kindOf, laneOf, link, meta, partsOf, newId, setGates, setLink, setNotes, tidyOption, heads } from "./todos.js";

export const KINDS = { best: "Several try the same side by side, the best is taken", xor: "One of several ways goes on", or: "One or more ways go on", while: "Its blocks are done, then it is asked: with a yes they are done again", and: "All before it have to be done" };
export const NAMES = { best: "Best of", xor: "If", or: "Or", while: "While", and: "And" };
/** What stands behind it hangs on no answer. */
const plain = (g) => g.kind === "and" || g.kind === "best";

/** {idea, g} of a gate, or null. */
export function gateAt(board, id) {
  for (const idea of cardsOf(board)) { const g = gates(idea).find((x) => x.id === id); if (g) return { idea, g }; }
  return null;
}
const change = (board, id, how) => { const at = gateAt(board, id); return at ? setGates(at.idea, gates(at.idea).map((g) => (g.id === id ? { ...g, ...how(g) } : g))) : null; };

export function make(board, idea, kind) {
  if (!link(idea).id) setLink(idea, {});
  const g = { id: newId(), kind, after: [], picked: kind === "and" || kind === "while" ? [0] : [], question: ASKS[kind], options: { and: ["All"], best: ["Best"], while: ["Yes", "No"] }[kind] ?? [], ...(kind === "while" || kind === "best" ? { ai: true } : {}) };
  setGates(idea, [...gates(idea), g]);
  return g;
}
/** Puts one into the flow, an XOR or OR with two options and a block behind each, a loop after the block it does again, the best of with three tries, into the flow of `beside`: an idea, a block, or null for the
 *  blocks without an idea. It comes after that block, or after the process's last one if there is only one. Returns {card, g}. */
export function fork(board, kind_, beside) {
  const block_ = beside && kind(board, beside) !== "idea" ? beside : null, home = block_ ? ideaOf(board, block_) : beside, fate = fates(board);
  const parts = (home ? partsOf(board, home) : cardsOf(board).filter((c) => kind(board, c) !== "idea" && !ideaOf(board, c) && !link(c).auto)).filter((c) => !fate.left(c)), all = cardsOf(board).flatMap((c) => gates(c));
  const last = parts.filter((c) => !link(c).id || (!parts.some((x) => link(x).after.includes(link(c).id)) && !all.some((g) => g.after.includes(link(c).id)))), after = block_ ?? (last.length === 1 ? last[0] : null);
  if (after && !link(after).id) setLink(after, {});
  if (kind_ === "best") {
    // The open block is what is tried, if it wasn't begun; what came after it comes after the best.
    const own = block_ && kind(board, block_) === "todo" && !link(block_).run && !link(block_).me && !contestOf(board, block_), first = own ? block_ : block(board, { idea: home, after }), next = own ? cardsOf(board).filter((c) => link(c).after.includes(link(first).id)) : [];
    if (own && next.some((c) => kind(board, c) !== "todo")) return "What comes after it was begun already";
    const id = link(first).id, doors = own ? all.filter((g) => g.after.includes(id)) : [], holder = home ?? first, g = make(board, holder, "best"), tries = [first, twin(board, first), twin(board, first)];
    change(board, g.id, () => ({ after: tries.map((c) => link(c).id) }));
    for (const c of next) { const l = link(c), rest = l.after.filter((x) => x !== id); setLink(c, l.in ? { after: [...rest, ...tries.map((x) => link(x).id)] } : { after: rest, in: `${g.id}:0` }); }
    // Two of them need a block between.
    for (const d of doors) { const c = block(board, { idea: home }); c.text = c.text.replace("New block", JOIN.best); setLink(c, { in: `${g.id}:0`, pass: true }); change(board, d.id, (x) => ({ after: x.after.map((y) => (y === id ? link(c).id : y)) })); }
    return { card: holder, g };
  }
  if (kind_ === "while") {
    // The open block is what is done again and again, and what came after it comes after the loop. The first block of another loop stays that: a new one after it goes round.
    const own = block_ && canHead(board, link(block_)) && !contestOf(board, block_), c = own ? block_ : block(board, { idea: home, after }); if (!link(c).id) setLink(c, {});
    const id = link(c).id, next = own ? cardsOf(board).filter((x) => link(x).after.includes(id)) : [], doors = own ? all.filter((g) => g.after.includes(id)) : [];
    if ([...next, ...doors.flatMap((g) => behind(board, g))].some((x) => kind(board, x) !== "todo")) return "What comes after it was begun already";
    const holder = home ?? c, g = make(board, holder, "while"); head(board, c, g.id);
    for (const x of next) { const l = link(x); if (!l.in) setLink(x, { after: l.after.filter((y) => y !== id), in: `${g.id}:1` }); }
    // What hangs on another question already, and another question, need a block between.
    if (doors.length || next.some((x) => link(x).after.includes(id))) {
      const mid = block(board, { idea: home }); mid.text = mid.text.replace("New block", JOIN.while); setLink(mid, { in: `${g.id}:1`, pass: true }); const swap = (list) => list.map((y) => (y === id ? link(mid).id : y));
      for (const x of next) if (link(x).after.includes(id)) setLink(x, { after: swap(link(x).after) });
      for (const d of doors) change(board, d.id, (x) => ({ after: swap(x.after) }));
    }
    return { card: holder, g };
  }
  const [a, b] = [block(board, { idea: home }), block(board, { idea: home })], holder = home ?? a, g = make(board, holder, kind_);
  change(board, g.id, () => ({ after: after ? [link(after).id] : [], options: ["A", "B"] }));
  setLink(a, { in: `${g.id}:0` }); setLink(b, { in: `${g.id}:1` });
  return { card: holder, g };
}
export const ask = (board, id, question) => change(board, id, () => ({ question }));
/** Who decides, and by what: {ai, say, max, pick}. */
export const judge = (board, id, how) => change(board, id, (g) => { const now = { ...g, ...how }, ai = how.ai ?? (how.say ? true : Boolean(g.ai)); return { ai, say: now.say, max: now.max, pick: now.pick, ...(ai !== Boolean(g.ai) ? { rs: null, rev: null, rat: 0, ...(g.kind === "and" && !behind(board, g).some((c) => begun(board, c)) ? { picked: ai ? [] : [0] } : {}) } : {}) }; });
/** How it stands with the agent that decides. */
export const set = (board, id, how) => change(board, id, () => how);
/** The tries of a "best of", in their order. */
export const tries = (board, g) => { const all = new Map(cardsOf(board).map((c) => [link(c).id, c])); return g.after.map((x) => all.get(x)).filter(Boolean); };
const fresh = (board, c) => kind(board, c) === "todo" && !link(c).run && !link(c).lost;
/** So many of them: more like the first, or fewer of those not begun. */
export function many(board, id, n) {
  const at = gateAt(board, id); if (!at || at.g.picked.length) return null;
  let list = tries(board, at.g); const first = list[0]; if (!first) return null;
  while (list.length < Math.min(8, n)) { const c = twin(board, first); list = [...list, c]; }
  const ids = list.map((c) => link(c).id); change(board, id, () => ({ after: ids }));
  while (list.length > Math.max(2, n)) { const i = list.findLastIndex((c) => c !== at.idea && fresh(board, c)); if (i < 0) break; const [gone] = list.splice(i, 1); change(board, id, (g) => ({ after: g.after.filter((x) => x !== link(gone).id) })); for (const l of board.lanes) l.cards = l.cards.filter((x) => x !== gone); }
  return gateAt(board, id)?.idea ?? null;
}
/** What all of them do: its first line is the title, the rest the notes. */
export function task(board, id, text) {
  const at = gateAt(board, id), [title, ...rest] = text.trim().split(/\r?\n/); if (!at || !title.trim()) return null;
  for (const c of tries(board, at.g)) if (fresh(board, c)) { c.text = compose({ ...meta(c.text), plain: meta(title).plain || title.trim() }); setNotes(c, rest.join("\n")); }
  return at.idea;
}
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
const kind = (board, c) => kindOf(board.lanes.find((l) => l.cards.includes(c)) ?? board.lanes[0]), name = (c) => `"${meta(c.text).plain}"`;
const behind = (board, g, n = null) => cardsOf(board).filter((c) => (link(c).in?.startsWith(`${g.id}:`) && (n == null || link(c).in === `${g.id}:${n}`)) || (!n && heads(link(c), g)));
/** What hangs on another question can be one of a loop's first blocks besides, when it isn't that of another loop already. */
const canHead = (board, l) => { const g = l.in && gateAt(board, l.in.split(":")[0])?.g; return !l.loop && !(g && heads(l, g)); }, head = (board, c, id) => setLink(c, link(c).in && gateAt(board, link(c).in.split(":")[0]) ? { loop: id } : { in: `${id}:0` });

/** A block that leads to a loop's question is in the loop. */
function loopIn(board, c, g) {
  if (kind(board, c) === "idea") return "Only blocks can be connected";
  if (bodyOf(board, g).includes(c)) return "It is in the loop already";
  if (g.picked.includes(1)) return "The loop is over";
  const mine = link(c), all = new Map(cardsOf(board).map((x) => [link(x).id, x]));
  if (behind(board, g, 1).some((x) => x === c || !canFollow(board, x, c))) return `${name(c)} comes after the loop`;
  if (!canHead(board, mine)) return `${name(c)} begins another loop: take that line away first`;
  if (g.after.some((x) => all.get(x) && all.get(x) !== c && !canFollow(board, c, all.get(x)))) return `That would run in a circle: it comes after ${name(c)}`;
  if (g.after.includes(mine.id)) change(board, g.id, (x) => ({ after: x.after.filter((y) => y !== mine.id) }));
  return head(board, c, g.id);
}

/** The person draws a line from `a` to `b`. Returns the card that changed, or why it can't be. */
export function join(board, a, b) {
  const from = endOf(board, a), to = endOf(board, b);
  if (!from || !to) return "The card is gone";
  if (from.card && to.card) return connect(board, from.card, to.card);
  if (from.g && to.g) return "Put a block between the two";
  if (from.card) {
    if (to.g.kind === "while") return loopIn(board, from.card, to.g);
    const c = from.card, { g } = to, own = behind(board, g), late = own.find((x) => kind(board, x) !== "todo");
    if (kind(board, c) === "idea") return "Only blocks can be connected";
    if (!link(c).id) setLink(c, {});
    if (g.after.includes(link(c).id)) return "They are connected already";
    if (g.kind === "best" && g.picked.length) return "The best was taken already";
    if (late) return `${name(late)} behind it was begun already`;
    if (own.some((x) => x === c || !canFollow(board, x, c))) return `That would run in a circle: ${name(c)} comes after it`;
    return change(board, g.id, (x) => ({ after: [...x.after, link(c).id] }));
  }
  const c = to.card, { g, idea } = from, mine = link(c), all = new Map(cardsOf(board).map((x) => [link(x).id, x]));
  if (kind(board, c) === "idea") return "Only blocks can be connected";
  if (kind(board, c) !== "todo") return `${name(c)} was begun already: only what is still to do can be put after something`;
  const had = mine.in ? gateAt(board, mine.in.split(":")[0])?.g : null, ring = had && had.id !== g.id && heads(mine, had) && !mine.loop ? had.id : null; // the first block of a loop stays that
  if (had && !ring) return mine.in.startsWith(`${g.id}:`) ? "They are connected already" : `${name(c)} hangs on another XOR, OR or AND: take that line away first`;
  const home = kind(board, idea) === "idea" ? link(idea).id : link(idea).from ?? null; // null: it stands between blocks without an idea
  if (mine.from && mine.from !== home && all.has(mine.from)) return `${name(c)} is part of another process`;
  if (g.after.some((x) => all.get(x) && (all.get(x) === c || !canFollow(board, c, all.get(x))))) return `That would run in a circle: it comes after ${name(c)}`;
  let n = plain(g) ? 0 : from.n;
  if (g.kind === "while") { n = 1; if (behind(board, g, 0).includes(c)) return `${name(c)} is in the loop`; if (behind(board, g, 0).some((x) => !canFollow(board, c, x))) return `That would run in a circle: the loop comes after ${name(c)}`; }
  if (n == null) { n = g.options.length; addOption(board, g.id, ""); }
  return setLink(c, { in: `${g.id}:${n}`, from: home, ...(ring ? { loop: ring } : {}) });
}

/** Can it be? Tried on a copy. */
export const fits = (copy, a, b) => typeof join(copy, a, b) !== "string";

/** Why a drawn line can't be taken away, or null: what was begun already was made from what came before it. */
export function fixed(board, a, b) {
  const from = endOf(board, a), to = endOf(board, b), done = from && to && (to.card ? [to.card] : behind(board, to.g, from.card ? null : to.n)).find((c) => begun(board, c));
  return done ? `${name(done)} was begun already: the line stays, it shows what that was made from` : null;
}
/** Takes a drawn line away. A string: why it can't. */
export function cut(board, a, b) {
  const from = endOf(board, a), to = endOf(board, b);
  if (!from || !to) return null;
  const why = fixed(board, a, b); if (why) return why;
  if (from.card && to.card) return disconnect(from.card, to.card);
  if (from.card && to.g.kind === "while") return heads(link(from.card), to.g) ? setLink(from.card, link(from.card).loop === to.g.id ? { loop: null } : { in: null }) : "It is in the loop because of the block before it: take that line away";
  if (from.card) return change(board, to.g.id, (x) => ({ after: x.after.filter((y) => y !== link(from.card).id) }));
  if (to.g?.kind === "while") return "A loop has a yes and a no";
  if (to.g) return dropOption(board, to.g.id, to.n);
  const { in: was, loop } = link(to.card);
  setLink(to.card, { in: loop ? `${loop}:0` : null, loop: null });
  tidyOption(board, was);
  return to.card;
}

/** A new block at the end of a line that was let go on free ground. */
export function grown(board, key, next) {
  const end = endOf(board, key);
  if (!end?.g) return null;
  if (end.g.kind === "best" && !next && end.g.after.length) { if (end.g.picked.length) return "The best was taken already"; many(board, end.g.id, tries(board, end.g).length + 1); return tries(board, gateAt(board, end.g.id).g).at(-1); }
  const c = block(board, { idea: kind(board, end.idea) === "idea" ? end.idea : ideaOf(board, end.idea) });
  // It has no id of its own place yet, so it is joined by hand.
  if (next) { let n = plain(end.g) ? 0 : end.n; if (end.g.kind === "while") n = 1; if (n == null) { n = end.g.options.length; addOption(board, end.g.id, ""); } return setLink(c, { in: `${end.g.id}:${n}` }); }
  if (end.g.kind === "while") {
    const body = bodyOf(board, end.g), ends = body.map((x) => link(x).id).filter((x) => x && !body.some((y) => link(y).after.includes(x)));
    if (end.g.picked.includes(1)) { for (const l of board.lanes) l.cards = l.cards.filter((x) => x !== c); return "The loop is over"; }
    return setLink(c, ends.length ? { after: ends } : { in: `${end.g.id}:0` });
  }
  if (behind(board, end.g).some((x) => kind(board, x) !== "todo")) { for (const l of board.lanes) l.cards = l.cards.filter((x) => x !== c); return "What stands behind it was begun already"; }
  change(board, end.g.id, (x) => ({ after: [...x.after, link(c).id] }));
  return c;
}
