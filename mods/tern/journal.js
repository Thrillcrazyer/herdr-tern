// What the person asked the agents and chats of a Space, as one record: every request of every session by its time, the latest
// first, each session with a line of its own at the left, as commits have in a graph of branches. todo.js reads the sessions,
// keeps the record in data/tern/todo-<space>-live.json and draws it. Nothing here is drawn or read from disk.
// A session is {turns: [{at, old, ask, got, text, state, sum}]}, the latest turn last. `old`: from before anybody looked, so when
// it was isn't known. `text`: the answer for the model that sums it up, until it did. `sum`: {ask, got}, what that one wrote.

export const KEEP = 60, SHOWN = 40, FEW = 5, ONCE = 12; // turns kept of a session, shown at first, shown over other processes, summed up by one question
export const READS = 4, ASKS = 3; // how many sessions are read, and how many summed up, side by side
export const LIMIT = 700_000; // Herdr reads files up to 1 MiB
export const ROW = 42, DAY = 22, LANE = 12;
export const journalFile = (boardPath) => boardPath.replace(/\.md$/, "-live.json");

const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim(), cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s), bare = (s) => String(s ?? "").replace(/\s+/g, "");
/** An answer's first line that says something, without the marks of Markdown. */
const first = (s) => cut(flat((String(s ?? "").split("\n").find((l) => /[\p{L}\p{N}]/u.test(l) && !/^\s*(?:[●⏺⎿▸✻│┃|]|```)/.test(l)) ?? "").replace(/\*\*|`+/g, "").replace(/^\s*(?:#+|[-*•]|\d+\.) +/, "")), 160);
/** Its beginning and its end: the end says what came of it. */
const ends = (s) => { const x = flat(s); return x.length > 900 ? `${x.slice(0, 300)} … ${x.slice(-600)}` : x; };
const turn = (at, ask, answer, state) => ({ at, ask: cut(flat(ask), 400), got: state === "working" ? "" : first(answer), ...(state !== "working" && flat(answer) ? { text: ends(answer) } : {}), state });

/** What was done for it, counted: "Read 5 · Edit 2". */
const counted = (groups) => (groups ?? []).filter((g) => g.kind !== "plan").map((g) => (g.count > 1 || !/\d$/.test(g.label) ? `${g.label.replace(/ \d+$/, "")} ${g.count}` : g.label)).join(" · ");
/** The turns of a chat or a session's log (execflow.js). */
export const fromTurns = (turns) => turns.map((t) => ({ ...(counted(t.groups) ? { did: counted(t.groups) } : {}), ...turn(t.at || 0, t.fullPrompt || t.prompt, t.error || t.fullResult || t.result, t.status === "working" ? "working" : t.status === "error" ? "error" : "done") }));

/** What stands on an agent's screen: [{ask, answer}], the latest last. The last mark is the field the person writes in. */
export function talkIn(screen) {
  const out = [];
  let asks = false;
  for (const raw of String(screen ?? "").split(/\r?\n/)) {
    const l = raw.replace(/\x1b?\[\?[\d;]*\$?[a-z]/gi, "").trimEnd(), m = /^ ?[❯›>](?: (.*))?$/.exec(l), last = out.at(-1);
    if (m) { out.push({ ask: (m[1] ?? "").trim(), answer: "" }); asks = true; continue; }
    if (!last) continue;
    if (asks && /^ {2,}\S/.test(l) && !/^\s*[●•⎿✻─]/.test(l)) { last.ask += ` ${l.trim()}`; continue; }
    asks = false;
    if (!/^\s*[─━═_]{3,}\s*$/.test(l)) last.answer += `${l}\n`;
  }
  return out.slice(0, -1).filter((x) => x.ask);
}

/** A session's turns after its log was read again: what the log no longer shows stays, and so does what was summed up. */
export function renew(had, now) {
  if (!now.length) return had;
  const by = new Map(had.map((t) => [`${t.at} ${t.ask}`, t]));
  return [...had.filter((t) => t.at < now[0].at), ...now.map((t) => { const { sum } = by.get(`${t.at} ${t.ask}`) ?? {}, { text, ...rest } = t; return sum && t.state !== "working" ? { ...rest, sum } : t; })].slice(-KEEP);
}

/** The same for a screen, which says no times: what is new on it is from `now`. `began`: since when the session is known. */
export function seen(had, talk, { working = false, now, began = now }) {
  if (!talk.length) return had;
  // Where what is known ends on this screen: there as much as possible of what stands before is the same too.
  let at = -1, best = 0;
  for (let i = 0; i < talk.length; i++) { let n = 0; while (n <= i && n < had.length && bare(cut(flat(talk[i - n].ask), 400)) === bare(had[had.length - 1 - n].ask)) n++; if (n > best && (n > i || n === had.length)) { best = n; at = i; } }
  const out = [...had], state = (i) => (i === talk.length - 1 && working ? "working" : "done");
  if (at >= 0) { const was = had.at(-1), is = turn(was.at, was.ask, talk[at].answer, state(at)); if (is.state !== was.state || (!was.sum && is.got !== was.got)) out[out.length - 1] = { ...is, ...(was.old ? { old: true } : {}) }; }
  // Nothing of it is known: only the last one can be from now, but at the first look all are taken.
  else if (had.length) at = talk.length - 2;
  for (let i = at + 1; i < talk.length; i++) { const last = i === talk.length - 1, old = !had.length && !last; out.push({ ...turn(old ? began : Math.max(now, out.at(-1)?.at ?? 0), talk[i].ask, talk[i].answer, state(i)), ...(old ? { old: true } : {}) }); }
  return out.slice(-KEEP);
}

/** What is worth a line of the model's: a list of [{id, turn}] for each session, that with the latest turn first, so that they can be
 *  asked side by side. What is short says itself. `busy`: the sessions that are being summed up. */
export function pending(sessions, busy = new Set()) {
  const by = new Map();
  for (const e of entries(sessions).slice(0, SHOWN)) { const t = e.turn; if (!busy.has(e.id) && t.state !== "working" && !t.sum && t.text && (t.ask.length > 40 || t.text.length > 70)) (by.get(e.id) ?? by.set(e.id, []).get(e.id)).push(e); }
  return [...by.values()].map((list) => list.slice(0, ONCE));
}
/** Does `work` for each of the list, at most `n` at a time. */
export async function abreast(list, n, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => { while (left.length) await work(left.shift()); }));
}
/** Writes down what the model said of them. One it left out isn't asked again. */
export function told(sessions, asked, lines) {
  for (const [n, { id, turn: t }] of asked.entries()) {
    const now = sessions[id]?.turns.find((x) => x.at === t.at && x.ask === t.ask); if (!now || now.state === "working") continue;
    const said = lines.find((x) => x.id === n + 1);
    now.sum = { ask: said?.ask ?? "", got: said?.got ?? "" }; delete now.text;
  }
  return sessions;
}
/** What a row says: in the model's words with `ai`, else by rule, the first line of each and what was done counted. */
export const askOf = (t, ai) => (ai && t.sum?.ask) || t.ask, gotOf = (t, ai) => (ai && t.sum?.got) || [t.did, t.got].filter(Boolean).join("  ");

/** Every turn, the latest first: [{id, turn}]. Turns of one session stay in their order also where their times are the same. */
export function entries(sessions) {
  return Object.entries(sessions).flatMap(([id, s]) => s.turns.map((turn, n) => ({ id, turn, n }))).sort((a, b) => b.turn.at - a.turn.at || (a.id === b.id ? b.n - a.n : a.id < b.id ? -1 : 1)).map(({ id, turn }) => ({ id, turn }));
}

/** The record as rows from the top: {rows: [{id, turn, head, y, h} or {day, y, h}], lines: [{id, lane, hue, from, to}], lanes, height, more}.
 *  `head`: the latest of its session. A line goes from its session's latest row to its earliest; two that don't meet share a lane. */
export function layout(sessions, dayOf, { most = SHOWN, shows = () => true } = {}) {
  const all = entries(sessions).filter(shows), rows = [], at = new Map();
  let y = 0, day = null;
  for (const { id, turn } of all.slice(0, most)) {
    const now = turn.old ? "" : dayOf(turn.at);
    if (now !== day) { day = now; rows.push({ day, y, h: DAY }); y += DAY; }
    rows.push({ id, turn, head: !at.has(id), y, h: ROW });
    const mid = y + ROW / 2, l = at.get(id); if (l) l.to = mid; else at.set(id, { id, from: mid, to: mid });
    y += ROW;
  }
  const lines = [...at.values()], free = [];
  lines.forEach((l, n) => { let lane = free.findIndex((end) => end < l.from); if (lane < 0) lane = free.length; free[lane] = l.to; l.lane = lane; l.hue = n; });
  return { rows, lines, lanes: free.length, height: y, more: Math.max(0, all.length - most) };
}

export function parse(text) {
  try { const v = JSON.parse(text ?? ""), out = {}; for (const [id, s] of Object.entries(v.sessions ?? {})) if (Array.isArray(s?.turns)) out[id] = { turns: s.turns.filter((t) => t && Number.isFinite(t.at) && typeof t.ask === "string") }; return out; } catch { return {}; }
}
/** As the file holds it: of the cards that are there, and when that is too long, without the oldest turns. */
export function write(sessions, ids) {
  const own = Object.fromEntries(Object.entries(sessions).filter(([id, s]) => ids.has(id) && s.turns.length));
  for (let keep = KEEP; ; keep = Math.floor(keep / 2)) { const text = `${JSON.stringify({ sessions: Object.fromEntries(Object.entries(own).map(([id, s]) => [id, { turns: s.turns.slice(-keep) }])) })}\n`; if (text.length < LIMIT || keep <= 1) return text; }
}
