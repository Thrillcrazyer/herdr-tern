// What happened on a board, kept for good: one line of JSON for each time a card came into another phase. The board's file
// only knows how things are; this says how they went, so that a process (an idea and its to-dos) can be watched and looked back on.
// Nothing here is drawn or read from disk. The files are data/tern/todo-<space>-log.jsonl, beside the board's.
import { cardsOf, done, kindOf, link, meta, waits } from "./todos.js";

/** The phases, and how each is said. `needs` and `stopped` are told by the agent, the rest by where the card is. */
export const PHASES = { idea: "Idea", planning: "Planning", waits: "Waits for others", todo: "Can start", doing: "Working", needs: "Needs you", stopped: "Stopped", checking: "Agent reviews", review: "Waits for your check", done: "Done", other: "Elsewhere", gone: "Off the board" };
const RUNNING = ["doing", "needs", "stopped"], YOU = ["needs", "review"];
export const LIMIT = 700_000; // Herdr reads files up to 1 MiB
export const logFile = (boardPath) => boardPath.replace(/\.md$/, "-log.jsonl");

/** The lines that can be read, in the order they were written: {time, case, card, phase, was, title}, `time` in ms. */
export function parse(text) {
  return (text ?? "").split("\n").flatMap((l) => {
    try { const e = JSON.parse(l), time = Date.parse(e.time); return e.card && Object.hasOwn(PHASES, e.phase) && time ? [{ ...e, time }] : []; } catch { return []; }
  });
}
export const write = (events) => events.map((e) => `${JSON.stringify({ ...e, time: new Date(e.time).toISOString() })}\n`).join("");
/** Each card's last event. */
export const lastOf = (events) => new Map(events.map((e) => [e.card, e]));

/** Where a card is. `live`: what its agent is at (todo.js), undefined while that isn't known; then it stays what it was. */
export function phaseOf(board, lane, card, live, was) {
  const kind = kindOf(lane);
  if (kind === "done" || done(card)) return "done";
  if (kind === "idea") return link(card).chat ? "planning" : "idea";
  if (kind === "todo") return waits(board, card).length ? "waits" : link(card).me ? "needs" : "todo";
  if (kind === "doing") return live === "needs" || live === "quiet" ? "needs" : live === "gone" ? "stopped" : live === undefined && RUNNING.includes(was) ? was : "doing";
  if (kind === "review" && link(card).rs === "on") return "checking";
  return kind ?? "other";
}

/** What has changed since the log was last written. `since(card)`: when its agent came to what it is at, or null; the board
 *  looks only now and then, and not while the window is hidden. */
export function changes(board, live, last, now, since = () => null) {
  const out = [], there = new Set();
  for (const lane of board.lanes) for (const card of lane.cards) {
    const { id, from } = link(card);
    if (!id || there.has(id)) continue;
    there.add(id);
    const was = last.get(id), phase = phaseOf(board, lane, card, live.get(id), was?.phase);
    if (was?.phase === phase) continue;
    const told = [...RUNNING, "review"], at = was && told.includes(phase) && told.includes(was.phase) ? since(card) : null;
    out.push({ time: at > was?.time && at < now ? at : now, case: from ?? id, card: id, phase, was: was?.phase ?? null, title: meta(card.text).plain });
  }
  for (const [id, e] of last) if (!there.has(id) && e.phase !== "gone") out.push({ time: now, case: e.case, card: id, phase: "gone", was: e.phase, title: e.title });
  return out;
}

/** A log that has grown too long: what stays in it. The processes still on the board keep all their lines. */
export function recent(events, board) {
  const ids = new Set(cardsOf(board).map((c) => link(c).id)), cases = new Set(events.filter((e) => ids.has(e.card)).map((e) => e.case));
  return events.filter((e) => cases.has(e.case));
}

/** A card's way: {phase, from, to}, `to` null for where it is now. Time off the board isn't in it. */
export function spans(events, card) {
  const out = [];
  let away = false;
  for (const e of events) {
    if (e.card !== card) continue;
    const prev = out.at(-1);
    // Put away when done and brought back: it was done all the while.
    if (away && prev?.phase === "done" && e.phase === "done") { prev.to = null; away = false; continue; }
    if (prev && prev.to == null) prev.to = Math.max(prev.from, e.time);
    away = e.phase === "gone";
    if (!away) out.push({ phase: e.phase, from: e.time, to: null });
  }
  return out;
}

/** How a process went: its to-dos with their spans, from when to when, and what the time went into. Null: nothing is known.
 *  `agents` adds up what ran side by side; `you` is the time a to-do waited for the person. */
export function process(events, idea, now) {
  const own = events.filter((e) => e.case === idea), last = lastOf(own), away = last.get(idea)?.phase === "gone";
  // One that is gone while its idea is still there was deleted.
  const parts = [...last.values()].filter((e) => e.card !== idea && (away || e.phase !== "gone")).map((e) => ({ id: e.card, title: e.title, spans: spans(own, e.card) })).filter((p) => p.spans.length);
  if (!parts.length) return null;
  const planned = spans(own, idea).find((s) => s.phase === "planning"), all = parts.flatMap((p) => p.spans);
  const from = Math.min(planned?.from ?? Infinity, ...all.map((s) => s.from));
  const ends = parts.map((p) => { const s = p.spans.at(-1); return s.phase === "done" ? s.from : s.to; }), open = ends.includes(null);
  const sum = (phases) => all.filter((s) => phases.includes(s.phase)).reduce((n, s) => n + (s.to ?? now) - s.from, 0);
  const fixes = parts.reduce((n, p) => n + p.spans.filter((s, i) => i && RUNNING.includes(s.phase) && ["review", "checking"].includes(p.spans[i - 1].phase)).length, 0);
  return { parts, planned: planned ?? null, from, to: open ? now : Math.max(...ends), open, agents: sum(["doing", "checking"]), you: sum(YOU), fixes };
}

/** A length of time in a word or two. */
export function lasted(ms) {
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24), two = (a, x, b, y) => (b ? `${a}${x} ${b}${y}` : `${a}${x}`);
  return m < 1 ? "<1m" : h < 1 ? `${m}m` : d < 1 ? two(h, "h", m % 60, "m") : two(d, "d", h % 24, "h");
}
