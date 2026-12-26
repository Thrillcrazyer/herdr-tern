// The to-do board's rules, without anything drawn: the Markdown file, a card's tags and due date, how days are said.
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");

/** A day as text, in local time: 2026-12-31. */
export const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const dateOf = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
export const plus = (day, n) => { const d = dateOf(day); d.setDate(d.getDate() + n); return dayOf(d); };
const real = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? dayOf(x) : null; };
/** Days from one to the other; through UTC, so a clock change doesn't cost a day. */
export const between = (from, to) => { const u = (s) => Date.UTC(...s.split("-").map((n, i) => (i === 1 ? n - 1 : Number(n)))); return Math.round((u(to) - u(from)) / 86_400_000); };

/** The day a word means: today, tomorrow, fri, +3, 12/31, 2026-12-31. Null: it isn't one. */
export function dayFrom(word, today) {
  const w = word.toLowerCase();
  if (["today", "tod", "오늘"].includes(w)) return today;
  if (["tomorrow", "tom", "내일"].includes(w)) return plus(today, 1);
  if (w === "모레") return plus(today, 2);
  let m = /^\+(\d{1,3})d?$/.exec(w);
  if (m) return plus(today, Number(m[1]));
  const at = w.length >= 3 ? DAYS.findIndex((d) => w === d || (w.startsWith(d) && w.endsWith("day"))) : -1;
  if (at >= 0) return plus(today, (at - dateOf(today).getDay() + 7) % 7);
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(w);
  if (m) return real(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.](\d{1,2})$/.exec(w);
  if (!m) return null;
  const y = dateOf(today).getFullYear(), day = real(y, +m[1], +m[2]);
  return day && between(today, day) < -60 ? real(y + 1, +m[1], +m[2]) : day; // "1/5" in December is next year's
}

/** What a card's text holds, as Tern reads it: `#tags`, a due date (`due:2026-12-31`, `📅 …` or `@{…}`), the rest. */
export function meta(text) {
  const tags = []; let due = null;
  const plain = text.replace(/(^|\s)(?:#([\p{L}\p{N}_/-]+)|(?:due:|📅 *|@\{)(\d{4}-\d\d-\d\d)\}?)(?=\s|$)/giu, (all, sp, tag, day) => {
    if (tag) { if (/^\d+$/.test(tag)) return all; if (!tags.includes(tag)) tags.push(tag); return sp; }
    const [y, m, d] = day.split("-").map(Number);
    if (!real(y, m, d)) return all;
    due ??= day;
    return sp;
  }).replace(/\s+/g, " ").trim();
  return { plain, tags, due };
}
export const compose = ({ plain, tags, due }) => [plain, ...tags.map((t) => `#${t}`), ...(due ? [`due:${due}`] : [])].filter(Boolean).join(" ");
export const tagOf = (text) => text.trim().replace(/^#+/, "").replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_/-]/gu, "").slice(0, 40);
/** Every category on the board, in the order it shows. */
export const tagsOf = (board) => [...new Set(board.lanes.flatMap((l) => l.cards.flatMap((c) => meta(c.text).tags)))];
/** Which of `n` colors each category has. One keeps its color for good, also while no card has it; a new one takes the color the
 *  board uses least. The same map comes back when nothing is new. */
export function colorsFor(had, tags, n) {
  const keys = [...new Set(tags.map((x) => x.toLowerCase()))], used = Array(n).fill(0), fresh = keys.filter((k) => !Object.hasOwn(had, k));
  if (!fresh.length) return had;
  for (const k of keys) if (Object.hasOwn(had, k)) used[had[k] % n]++;
  const out = { ...had };
  for (const k of fresh) { const at = used.indexOf(Math.min(...used)); out[k] = at; used[at]++; }
  return out;
}
/** A typed line: "@fri" becomes the day it means. */
export const typed = (line, today) => line.replace(/\s+/g, " ").trim().split(" ").map((w) => { const d = w.length > 1 && w[0] === "@" ? dayFrom(w.slice(1), today) : null; return d ? `due:${d}` : w; }).join(" ").slice(0, 1000);

/** How a day is said, and how near it is: late, today, soon or none. */
export function dueLabel(due, today) {
  const n = between(today, due), d = dateOf(due), year = d.getFullYear() === dateOf(today).getFullYear() ? "" : `, ${d.getFullYear()}`;
  return { text: n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : `${MONTHS[d.getMonth()]} ${d.getDate()}${year}`, near: n < 0 ? "late" : n === 0 ? "today" : n <= 2 ? "soon" : "none" };
}

// ---- the file: `## Lane` headings with `- [ ] cards` under them, the format of Tern's board blocks.
// Whatever isn't a lane or a card stays where it was, so the file can be edited by hand or by an agent.

export const NEW = "# TODO\n\n## Todo\n\n## Doing\n\n## Done\n";
const CARD = /^( {0,3}(?:[-*+]|\d{1,9}[.)]) +)(?:\[(.)\](?: |$))?(.*)$/, SUB = /^(\s+(?:[-*+]|\d{1,9}[.)]) +\[)(.)(\](?: |$))(.*)$/;
const isDone = (mark) => /^[xX-]$/.test(mark ?? "");

export function parse(text) {
  const crlf = (text.match(/\r\n/g)?.length ?? 0) * 2 > (text.match(/\n/g)?.length ?? 0), end = text === "" || text.endsWith("\n");
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  if (end) lines.pop();
  const board = { crlf, end, pre: [], lanes: [] }, seen = new Map();
  let lane = null, card = null, fence = null, front = lines[0]?.trimEnd() === "---";
  lines.forEach((l, i) => {
    const put = () => (card ? card.body : lane ? lane.intro : board.pre).push(l);
    if (front) { put(); if (i && /^(---|\.\.\.)\s*$/.test(l)) front = false; return; }
    const f = /^\s*(`{3,}|~{3,})/.exec(l);
    if (fence) { put(); if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (f) { fence = f[1]; return put(); }
    const h = /^ {0,3}##(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(l);
    if (h) { lane = { title: (h[1] ?? "").trim(), heading: l, intro: [], cards: [] }; card = null; board.lanes.push(lane); return; }
    const c = lane && !/^ {0,3}([-*_])( *\1){2,} *$/.test(l) ? CARD.exec(l) : null;
    if (!c || (card && /^ */.exec(l)[0].length >= card.prefix.length)) return put(); // under the card: a subtask or a note
    const n = seen.get(c[3]) ?? 0;
    seen.set(c[3], n + 1);
    card = { id: `${c[3]}\n${n}`, prefix: c[1], mark: c[2] ?? null, text: c[3], body: [] };
    lane.cards.push(card);
  });
  // Blank lines after a card belong to where it stands, not to it: they stay when it moves.
  for (const l of board.lanes) { l.after = []; const last = l.cards.at(-1); if (last) while (last.body.at(-1)?.trim() === "") l.after.unshift(last.body.pop()); else while (l.intro.length > 1 && l.intro.at(-1).trim() === "") l.after.unshift(l.intro.pop()); }
  return board;
}

export function write(board) {
  const out = [...board.pre];
  for (const l of board.lanes) {
    out.push(l.heading, ...l.intro);
    for (const c of l.cards) out.push(`${c.prefix}${c.mark == null ? "" : `[${c.mark}]${c.text ? " " : ""}`}${c.text}`, ...c.body);
    out.push(...l.after);
  }
  return out.join(board.crlf ? "\r\n" : "\n") + (board.end && out.length ? (board.crlf ? "\r\n" : "\n") : "");
}

/** The lane finished cards belong in: the first with such a name. */
export const doneLane = (board) => board.lanes.findIndex((l) => /^(done|complete|completed|finished|closed|shipped|완료)$/i.test(l.title.trim()));
export const done = (card) => isDone(card.mark);
export const find = (board, id) => { for (let i = 0; i < board.lanes.length; i++) { const at = board.lanes[i].cards.findIndex((c) => c.id === id); if (at >= 0) return { lane: i, at, card: board.lanes[i].cards[at] }; } return null; };

function gap(board, at) { const l = board.lanes[at]; if (!l.cards.length && !l.intro.length) l.intro.push(""); if (!l.after.length && at < board.lanes.length - 1) l.after.push(""); }
export function add(board, lane, text, top = false) {
  const l = board.lanes[lane], card = { id: null, prefix: "- ", mark: doneLane(board) === lane ? "x" : " ", text, body: [] };
  gap(board, lane); if (top) l.cards.unshift(card); else l.cards.push(card);
  return card;
}
/** Moves a card before the lane's card number `slot`; into the Done lane it is done, out of it open again. */
export function move(board, id, to, slot = Infinity) {
  const f = find(board, id), l = board.lanes[to], last = doneLane(board);
  if (!f || !l) return null;
  board.lanes[f.lane].cards.splice(f.at, 1);
  gap(board, to); l.cards.splice(Math.max(0, f.lane === to && slot > f.at ? slot - 1 : slot), 0, f.card);
  if (to === last) { if (!done(f.card)) f.card.mark = "x"; } else if (f.lane === last && done(f.card)) f.card.mark = " ";
  return f.card;
}
export function check(board, id, on) {
  const f = find(board, id), last = doneLane(board);
  if (!f) return null;
  if (on && last >= 0 && f.lane !== last) return move(board, id, last, 0);
  if (!on && f.lane === last) { move(board, id, board.lanes.findIndex((_, i) => i !== last)); }
  f.card.mark = on ? "x" : " ";
  return f.card;
}
export const remove = (board, id) => { const f = find(board, id); if (f) board.lanes[f.lane].cards.splice(f.at, 1); return null; };

/** A card's lines below its first: tasks among them are subtasks, the rest its notes. */
export const subs = (card) => card.body.map((l, i) => { const m = SUB.exec(l); return m ? { at: i, done: isDone(m[2]), text: m[4] } : null; }).filter(Boolean);
const STACK = /^\s*<!-- stack:([a-z0-9]+) -->\s*$/; // the card's stack (stack.js), out of a reader's sight
export const stackOf = (card) => card.body.map((l) => STACK.exec(l)?.[1]).find(Boolean) ?? null;
export function setStack(card, id) { card.body = card.body.filter((l) => !STACK.test(l)); if (id) card.body.push(`  <!-- stack:${id} -->`); return card; }
export const notes = (card) => card.body.filter((l) => !SUB.test(l) && !STACK.test(l)).map((l) => l.replace(/^(\t| {1,4})/, "")).join("\n").trim();
/** A card as a prompt, or to paste: its text, what is left of its subtasks, its notes. Category and date are the board's own. */
export function said(card) {
  const left = subs(card).filter((s) => !s.done).map((s) => `- ${s.text}`).join("\n");
  return [meta(card.text).plain, left, notes(card)].filter(Boolean).join("\n\n");
}
export function setNotes(card, text) { card.body = [...card.body.filter((l) => SUB.test(l) || STACK.test(l)), ...(text.trim() ? text.trim().split(/\r?\n/).map((l) => (l.trim() ? `  ${l}` : "")) : [])]; return card; }
export function addSub(card, text) { const at = card.body.findLastIndex((l) => SUB.test(l)); card.body.splice(at + 1, 0, `  - [ ] ${text.trim()}`); return card; }
export function checkSub(card, at) { card.body[at] = card.body[at].replace(SUB, (_m, a, mark, b, t) => a + (isDone(mark) ? " " : "x") + b + t); return card; }
export function dropSub(card, at) { card.body.splice(at, 1); return card; }

/** The list kept before the board: its tasks as a board. */
export function fromList(items) {
  const board = parse(NEW);
  for (const i of items) if (typeof i?.text === "string" && i.text.trim()) add(board, i.done ? 2 : 0, i.text.replace(/\s+/g, " ").trim());
  return write(board);
}

/** The weeks a month shows, from Sunday. */
export function weeks(year, month) {
  const first = new Date(year, month, 1), from = plus(dayOf(first), -first.getDay()), n = Math.ceil((first.getDay() + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, d) => plus(from, w * 7 + d)));
}
export const monthName = (year, month) => `${MONTHS[month]} ${year}`;
