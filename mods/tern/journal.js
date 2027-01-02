// What the person asked the agents and chats of a Space, as one record: every request of every session by its time, the latest
// on top, each session along a line of its own. todo.js reads the sessions and keeps the record in data/tern/todo-<space>-live.json,
// live.js draws it. Nothing here is drawn or read from disk.
// A session is {turns: [{at, till, old, ask, got, text, state, sum}]}, the latest turn last. `till`: when it ended, if that is known. `old`: from before anybody looked, so when
// it was isn't known. `text`: the answer for the model that sums it up, until it did. `sum`: {ask, got}, what that one wrote.

export const KEEP = 60, SHOWN = 40, ONCE = 12, BRIEF = 14; // turns kept of a session, shown at first, summed up by one question; a request this short is its own title
export const READS = 4, ASKS = 3; // how many sessions are read, and how many summed up, side by side
export const LIMIT = 700_000; // Herdr reads files up to 1 MiB
export const DAY = 24, ROW = 62, LANE = 13, DOT = 18; // heights of a day and a turn, how far the lines are apart, and how far under its top a turn's dot is
export const journalFile = (boardPath) => boardPath.replace(/\.md$/, "-live.json");

const flat = (s) => String(s ?? "").replace(/\s+/g, " ").trim(), cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s), bare = (s) => String(s ?? "").replace(/\s+/g, "");
/** What an agent's screen shows while it works, and no part of its answer: "⣾ Loading...", and the tip under it. */
const SPINS = /^\s*(?:[\u2801-\u28ff]\s|└ Tip:)/;
/** An answer's first line that says something, without the marks of Markdown. */
const first = (s) => cut(flat((String(s ?? "").split("\n").find((l) => /[\p{L}\p{N}]/u.test(l) && !/^\s*(?:[●○⏺⎿▸✻│┃|…└\u2801-\u28ff]|```)/.test(l)) ?? "").replace(/\*\*|`+/g, "").replace(/^\s*(?:#+|[-*•]|\d+\.) +/, "")), 160);
/** Its beginning and its end: the end says what came of it. */
const ends = (s) => { const x = flat(s); return x.length > 900 ? `${x.slice(0, 300)} … ${x.slice(-600)}` : x; };
const turn = (at, ask, answer, state) => ({ at, ask: cut(flat(ask), 400), got: state === "working" ? "" : first(answer), ...(state !== "working" && flat(answer) ? { text: ends(answer) } : {}), state });

/** What was done for it, counted: "Read 5 · Edit 2". */
const counted = (groups) => (groups ?? []).filter((g) => g.kind !== "plan").map((g) => (g.count > 1 || !/\d$/.test(g.label) ? `${g.label.replace(/ \d+$/, "")} ${g.count}` : g.label)).join(" · ");
const didOf = (t) => [t.subagents?.length ? `Agents ${t.subagents.length}` : "", counted(t.groups)].filter(Boolean).join(" · ");
/** The turns of a chat or a session's log (execflow.js). */
export const fromTurns = (turns) => turns.map((t) => ({ ...(didOf(t) ? { did: didOf(t) } : {}), ...(t.till > t.at && t.status !== "working" ? { till: t.till } : {}), ...turn(t.at || 0, t.fullPrompt || t.prompt, t.error || t.fullResult || t.result, t.status === "working" ? "working" : t.status === "error" ? "error" : "done") }));

/** What stands on an agent's screen: [{ask, answer}], the latest last. The last mark is the field the person writes in.
 *  What was picked where the agent asked something ("? Which one", then "> This one") is no request. */
export function talkIn(screen) {
  const out = [];
  let asks = false, picks = false;
  for (const raw of String(screen ?? "").split(/\r?\n/)) {
    const l = raw.replace(/\x1b?\[\?[\d;]*\$?[a-z]/gi, "").trimEnd(), m = /^ ?[❯›>](?: (.*))?$/.exec(l), last = out.at(-1);
    if (/^\? \S/.test(l)) picks = true; else if (!l.trim() || /^\s*[─━═_]{3,}\s*$/.test(l)) picks = false;
    if (m && !picks) { out.push({ ask: (m[1] ?? "").trim(), answer: "" }); asks = true; continue; }
    if (!last || picks) continue;
    if (asks && /^ {2,}\S/.test(l) && !/^\s*[●•⎿✻─]/.test(l)) { last.ask += ` ${l.trim()}`; continue; }
    asks = false;
    if (!/^\s*[─━═_]{3,}\s*$/.test(l) && !SPINS.test(l)) last.answer += `${l}\n`;
  }
  return out.slice(0, -1).filter((x) => x.ask);
}

/** A chat that is opened again tells its turns anew, with the time of now: those that are known already keep the times they had. */
function replayed(had, now) {
  if (now.some((t) => had.some((h) => h.at === t.at))) return now;
  const same = (h, t) => h.ask === t.ask && (h.state === "working" || h.got === t.got);
  for (let k = Math.max(0, had.length - now.length); k < had.length; k++) {
    const known = had.slice(k); if (!known.every((h, i) => same(h, now[i]))) continue;
    return now.map((t, i) => { const h = known[i]; if (!h) return t; const { till, ...rest } = t; return { ...rest, at: h.at, ...(h.till ? { till: h.till } : {}) }; });
  }
  return now;
}

/** A session's turns after its log was read again: what the log no longer shows stays, and so does what was summed up. */
export function renew(had, now) {
  if (!now.length) return had;
  now = replayed(had, now);
  const by = new Map(had.map((t) => [`${t.at} ${t.ask}`, t]));
  return [...had.filter((t) => t.at < now[0].at), ...now.map((t) => { const { sum } = by.get(`${t.at} ${t.ask}`) ?? {}, { text, ...rest } = t; return sum && t.state !== "working" ? { ...rest, sum } : t; })].slice(-KEEP);
}

/** Another request came after the latest of `turns`: that one is at work no more. */
const ended = (turns) => { const t = turns.at(-1); if (t.state === "working") turns[turns.length - 1] = { ...t, state: "done" }; };
/** The same for a screen, which says no times: what is new on it is from `now`. `began`: since when the session is known. */
export function seen(had, talk, { working = false, now, began = now }) {
  if (!talk.length) return had;
  // Where what is known ends on this screen: there as much as possible of what stands before is the same too. Best when that goes up to the top of
  // the screen or of the record; but one that differs further up (a request taken back, a screen drawn anew) doesn't make all of it new.
  const is = (i, k) => bare(cut(flat(talk[i].ask), 400)) === bare(had[k].ask);
  const find = (end, least) => { let at = -1, best = least - 1, whole = false; for (let i = 0; i < talk.length; i++) { let n = 0; while (n <= i && n < end && is(i - n, end - 1 - n)) n++; const all = n > i || n === end; if (n > best || (n === best && at >= 0 && !whole)) { best = n; at = i; whole = all; } } return at; };
  let at = find(had.length, 1), gone = 0;
  // The latest known may be no longer on it: two in a row before it show the place as well.
  while (at < 0 && ++gone <= 8 && had.length - gone >= 2) at = find(had.length - gone, 2);
  const out = [...had], state = (i) => (i === talk.length - 1 && working ? "working" : "done");
  if (at >= 0 && gone) { if (at < talk.length - 1) ended(out); }
  else if (at >= 0) { const was = had.at(-1), is = turn(was.at, was.ask, talk[at].answer, state(at)); if (is.state !== was.state || ((!was.sum || !was.got) && is.got !== was.got)) out[out.length - 1] = { ...is, ...(was.old ? { old: true } : {}), ...(is.state === "working" ? {} : was.state === "working" && now > was.at ? { till: now } : was.till ? { till: was.till } : {}) }; }
  // Nothing of it is known: only the last one can be from now, but at the first look all are taken.
  else if (had.length) { at = talk.length - 2; ended(out); }
  for (let i = at + 1; i < talk.length; i++) { const last = i === talk.length - 1, old = !had.length && !last; out.push({ ...turn(old ? began : Math.max(now, out.at(-1)?.at ?? 0), talk[i].ask, talk[i].answer, state(i)), ...(old ? { old: true } : {}) }); }
  return out.slice(-KEEP);
}

/** What is worth a line of the model's: a list of [{id, turn}] for each session, that with the latest turn first, so that they can be
 *  asked side by side. What is short says itself. `busy`: the sessions that are being summed up. */
export function pending(sessions, busy = new Set()) {
  const by = new Map();
  for (const e of entries(sessions).slice(0, SHOWN)) { const t = e.turn; if (!busy.has(e.id) && t.state !== "working" && !t.sum && (t.ask.length > BRIEF || t.text?.length > 70)) (by.get(e.id) ?? by.set(e.id, []).get(e.id)).push(e); }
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
/** How the lines of `text` are written out, one after the other: {lines: [{text, delay}], take, end} in ms. `take`: for a line as wide as the
 *  room, `cells` letters; a shorter one is there sooner. A long text is written faster, so that none takes long. */
export function writing(text, cells) {
  const all = text.split("\n"), wide = all.map(cellsOf), sum = wide.reduce((a, b) => a + b, 0), each = Math.min(20, 1600 / Math.max(1, sum)), take = Math.round(Math.max(cells, ...wide) * each);
  let at = 0;
  const lines = all.map((x, i) => { const delay = Math.round(at * each); at += wide[i]; return { text: x, delay }; });
  return { lines, take, end: lines.at(-1).delay + take };
}
/** What a row says: in the model's words with `ai`, else by rule, the first line of each and what was done counted. */
export const askOf = (t, ai) => (ai && t.sum?.ask) || t.ask, gotOf = (t, ai) => (ai && t.sum?.got) || [t.did, t.got].filter(Boolean).join("  ");

/** Every turn, the latest first: [{id, turn}]. Turns of one session stay in their order also where their times are the same. */
export function entries(sessions) {
  return Object.entries(sessions).flatMap(([id, s]) => s.turns.map((turn, n) => ({ id, turn, n }))).sort((a, b) => b.turn.at - a.turn.at || (a.id === b.id ? b.n - a.n : a.id < b.id ? -1 : 1)).map(({ id, turn }) => ({ id, turn }));
}

const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u;
const cellsOf = (s) => [...s].reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0);
/** `text` in lines of `cells` letters: {n, text}, at most `most` lines, with "…" where the rest is left out. A Korean, Chinese or Japanese
 *  letter is two cells wide. A line ends between words; only a word longer than a line is broken. */
export function folded(text, cells, most) {
  const wide = cellsOf, lines = [""];
  const add = (p, gap) => { const now = lines.at(-1), next = now ? `${now}${gap}${p}` : p; if (wide(next) <= cells) lines[lines.length - 1] = next; else lines.push(p); };
  for (const word of flat(text).split(" ")) if (wide(word) <= cells) add(word, " "); else [...word].forEach((c, n) => add(c, n ? "" : " "));
  if (lines.length <= most) return { n: lines.length, text: lines.join("\n") };
  let end = lines[most - 1]; while (wide(end) + 1 > cells) end = [...end].slice(0, -1).join("");
  return { n: most, text: [...lines.slice(0, most - 1), `${end.trimEnd()}…`].join("\n") };
}

/** When a turn ended: one at work hasn't, and of one whose end nobody knows only its beginning counts. */
const endOf = (t) => (t.old ? t.at : t.state === "working" ? Infinity : t.till ?? t.at);

/** The record from the top down, as time goes, the latest turn last: {rows: [{day, y, h} or {id, turn, lead, last, hue, lane, y, h, down}],
 *  lines: [{id, hue, lane, from, to}], lanes, height, more}. A turn's dot is DOT under its top. `down`: how far down it was at work, beside the turns
 *  that came meanwhile. `lead`: another session's stands over it.
 *  A session's line joins its dots; two that don't meet share a lane. `more`: how many earlier ones are left out. */
export function layout(sessions, dayOf, { most = SHOWN, shows = () => true, high = () => ROW } = {}) {
  const all = entries(sessions).filter(shows).reverse(), rows = [], own = new Map(), free = [], hues = new Map();
  for (const { id } of all) if (!hues.has(id)) hues.set(id, hues.size); // of all, so that a session keeps its color when the first ones are left out
  const turns = all.slice(Math.max(0, all.length - most)).map(({ id, turn }) => ({ id, turn, hue: hues.get(id), till: endOf(turn) }));
  let y = 0, day = null;
  for (const r of turns) {
    const now = r.turn.old ? "" : dayOf(r.turn.at);
    if (now !== day) { day = now; rows.push({ day, y, h: DAY }); y += DAY; }
    r.lead = rows.at(-1)?.id !== r.id; r.y = y; r.h = high(r); rows.push(r); y += r.h;
  }
  turns.forEach((r, i) => {
    let k = i; while (k + 1 < turns.length && turns[k + 1].id !== r.id && turns[k + 1].turn.at < r.till) k++;
    r.down = r.till > r.turn.at ? turns[k].y + turns[k].h - 8 : r.y + DOT;
    const l = own.get(r.id); if (l) { l.end.last = false; l.to = r.down; l.end = r; } else own.set(r.id, { id: r.id, hue: r.hue, from: r.y + DOT, to: r.down, end: r });
    r.last = true;
  });
  for (const l of own.values()) { let lane = free.findIndex((end) => end < l.from); if (lane < 0) lane = free.length; free[lane] = l.to; l.lane = lane; }
  for (const r of turns) r.lane = own.get(r.id).lane;
  return { rows, lines: [...own.values()].map(({ id, hue, lane, from, end }) => ({ id, hue, lane, from, to: end.y + DOT })), lanes: free.length, height: y, more: all.length - turns.length };
}

/** The latest turn of the pane that has the keyboard, of `rows` from the top down. `links`: [{id, run, chat}] of the sessions; `at`: {terminal, tab, chat}, that pane. */
export function chosen(rows, links, at) {
  if (!at) return null;
  const of = (is) => { const ids = new Set(links.filter(is).map((l) => l.id)); return ids.size ? rows.findLast((r) => r.turn && ids.has(r.id)) ?? null : null; };
  return at.chat ? of((l) => l.chat === at.chat) : at.terminal ? of((l) => l.run === at.terminal) ?? of((l) => l.run && l.run === at.tab) : null;
}

const NOISE = /^\s*[○▸└\u2801-\u28ff]\s/;
/** Without what an earlier version wrote down again at each look at a screen: the same request, from the same time, with the same answer, or after itself still at work. */
function once(turns) {
  let had = ""; // the answer of the one before, as it was written down: "⣾ Loading..." when it was taken for done too early
  const out = [];
  for (const x of turns) {
    const t = NOISE.test(x.got ?? "") ? { ...x, got: "" } : x, was = out.at(-1), before = had; had = x.got ?? "";
    if (!was || bare(was.ask) !== bare(t.ask) || !(was.at === t.at || was.state === "working" || SPINS.test(before) || (had && before === had))) { out.push(t); continue; }
    const sum = t.sum ?? was.sum; out[out.length - 1] = { ...t, at: was.at, ...(was.old ? { old: true } : {}), ...(sum && t.state !== "working" ? { sum } : {}) };
  }
  return out.map((t, i) => (t.state === "working" && i < out.length - 1 ? { ...t, state: "done" } : t));
}
export function parse(text) {
  try { const v = JSON.parse(text ?? ""), out = {}; for (const [id, s] of Object.entries(v.sessions ?? {})) if (Array.isArray(s?.turns)) out[id] = { turns: once(s.turns.filter((t) => t && Number.isFinite(t.at) && typeof t.ask === "string")) }; return out; } catch { return {}; }
}
/** As the file holds it: of the cards that are there, and when that is too long, without the oldest turns. */
export function write(sessions, ids) {
  const own = Object.fromEntries(Object.entries(sessions).filter(([id, s]) => ids.has(id) && s.turns.length));
  for (let keep = KEEP; ; keep = Math.floor(keep / 2)) { const text = `${JSON.stringify({ sessions: Object.fromEntries(Object.entries(own).map(([id, s]) => [id, { turns: s.turns.slice(-keep) }])) })}\n`; if (text.length < LIMIT || keep <= 1) return text; }
}
