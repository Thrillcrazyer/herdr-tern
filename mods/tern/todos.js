// The to-do board's rules, without anything drawn: the Markdown file of each Space, a card's tags and due date, how days
// are said, and the flow: which card follows which, from an idea to Done.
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

export const LANES = [["idea", "Idea"], ["todo", "Todo"], ["doing", "Doing"], ["review", "Review / Fix"], ["done", "Done"]];
export const NEW = `# TODO\n\n${LANES.map(([, l]) => `## ${l}`).join("\n\n")}\n`;
/** Each Space has its own file; one on another computer has that computer in its id. */
export const spaceFile = (appHome, space) => { const key = String(space?.id ?? "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80); return `${appHome}/data/tern/${key ? `todo-${key}` : "TODO"}.md`; };
const CARD = /^( {0,3}(?:[-*+]|\d{1,9}[.)]) +)(?:\[(.)\](?: |$))?(.*)$/, SUB = /^(\s+(?:[-*+]|\d{1,9}[.)]) +\[)(.)(\](?: |$))(.*)$/;
const isDone = (mark) => /^[xX-]$/.test(mark ?? "");

export function parse(text) {
  const crlf = (text.match(/\r\n/g)?.length ?? 0) * 2 > (text.match(/\n/g)?.length ?? 0), end = text === "" || text.endsWith("\n");
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  if (end) lines.pop();
  const board = { crlf, end, pre: [], lanes: [] }, seen = new Map();
  let lane = null, card = null, fence = null, front = lines[0]?.trimEnd() === "---";
  lines.forEach((l, i) => {
    const put = () => (card ? card.body : lane ? lane.tail ?? lane.intro : board.pre).push(l);
    if (front) { put(); if (i && /^(---|\.\.\.)\s*$/.test(l)) front = false; return; }
    const f = /^\s*(`{3,}|~{3,})/.exec(l);
    if (fence) { put(); if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (f) { fence = f[1]; return put(); }
    if (lane && /^# \S/.test(l)) { card = null; lane.tail = [l]; return; } // another project's title: `whole` joins its lanes with the first one's
    const h = /^ {0,3}##(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(l);
    if (h && !(card && /^ */.exec(l)[0].length >= card.prefix.length)) { // under a card it is a heading in its notes
      lane = { title: (h[1] ?? "").trim(), heading: l, intro: [], cards: [] }; card = null; board.lanes.push(lane); return; }
    const c = lane && !lane.tail && !/^ {0,3}([-*_])( *\1){2,} *$/.test(l) ? CARD.exec(l) : null;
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
    out.push(...l.after, ...(l.tail ?? []));
  }
  return out.join(board.crlf ? "\r\n" : "\n") + (board.end && out.length ? (board.crlf ? "\r\n" : "\n") : "");
}

const KINDS = [["idea", /^(ideas?|inbox|backlog|아이디어)$/i], ["todo", /^(todo|to-do|to do|next|할\s*일)$/i], ["doing", /^(doing|in progress|진행\s*중?)$/i], ["review", /^(review(\s*\/\s*fix)?|fix|검토|재검토|수정)$/i], ["done", /^(done|complete|completed|finished|closed|shipped|완료)$/i]];
/** Which stage a lane is, by its name; null: one of the person's own. */
export const kindOf = (lane) => KINDS.find(([, re]) => re.test(lane?.title.trim() ?? ""))?.[0] ?? null;
export const laneOf = (board, kind) => board.lanes.findIndex((l) => kindOf(l) === kind);
/** The lane finished cards belong in: the first with such a name. */
export const doneLane = (board) => laneOf(board, "done");
/** One board with all five stages: adds those that are missing, and brings those that are there twice (a file with
 *  several `# Project`s) together. Cards stay as they are. */
export function whole(board) {
  for (const [kind] of LANES) {
    const [first, ...more] = board.lanes.filter((l) => kindOf(l) === kind);
    for (const l of more) { const text = [...l.intro, ...(l.tail ?? [])]; first.cards.push(...l.cards); if (text.some((x) => x.trim())) (first.tail ??= []).push(...text); board.lanes.splice(board.lanes.indexOf(l), 1); }
  }
  LANES.forEach(([kind, title], i) => {
    if (laneOf(board, kind) >= 0) return;
    const next = LANES.slice(i + 1).map(([k]) => laneOf(board, k)).find((n) => n >= 0) ?? board.lanes.length;
    const prev = board.lanes[next - 1];
    if (prev && !prev.after.length && (prev.cards.length || prev.intro.at(-1) !== "")) prev.after.push("");
    board.lanes.splice(next, 0, { title, heading: `## ${title}`, intro: [], cards: [], after: next < board.lanes.length ? [""] : [] });
  });
  return board;
}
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
/** The choices between blocks without an idea are kept on one of those; when it goes, on another. */
export function keepGates(board, gone) {
  const list = gates(gone); if (!list.length) return;
  const own = link(gone).id, all = cardsOf(board).filter((c) => c !== gone && kindOf(board.lanes.find((l) => l.cards.includes(c))) !== "idea");
  for (const g of list) { const to = all.find((c) => link(c).in?.startsWith(`${g.id}:`)) ?? all.find((c) => g.after.includes(link(c).id) && link(c).id !== own) ?? all.find((c) => !link(c).from); if (to) setGates(to, [...gates(to), g]); }
}
/** What waited for the card waits for what the card waited for. */
export function remove(board, id) {
  const f = find(board, id), own = f && link(f.card);
  if (!f) return null;
  board.lanes[f.lane].cards.splice(f.at, 1);
  if (kindOf(board.lanes[f.lane]) !== "idea") keepGates(board, f.card);
  tidyOption(board, own.in);
  // A choice that came after it comes after what was before it.
  if (own.id) for (const c of cardsOf(board)) { const had = gates(c); if (had.some((g) => g.after.includes(own.id))) setGates(c, had.map((g) => ({ ...g, after: [...new Set(g.after.flatMap((x) => (x === own.id ? own.after : [x])))] }))); }
  if (own.id) for (const c of cardsOf(board)) { const l = link(c); if (l.after.includes(own.id)) setLink(c, { after: [...new Set(l.after.flatMap((x) => (x === own.id ? own.after : [x])))] }); }
  return null;
}

/** A card's lines below its first: tasks among them are subtasks, the rest its notes. */
export const subs = (card) => card.body.map((l, i) => { const m = SUB.exec(l); return m ? { at: i, done: isDone(m[2]), text: m[4] } : null; }).filter(Boolean);
const STACK = /^\s*<!-- stack:([a-z0-9]+) -->\s*$/; // the card's stack (stack.js), out of a reader's sight
const LINK = /^\s*<!-- flow((?: [a-z]+=[^\s>]*)*) -->\s*$/, GATE = /^\s*<!-- gate id=(\S+) kind=(xor|or|and) after=(\S*) picked=(\S*) \| (.*) -->\s*$/, ASKED = /^\s*<!-- asked at=(\d*) turn=(\d*) run=([^\s>]*) \| (.*) -->\s*$/, RESULT = /^\s*<!-- result \| (.*) -->\s*$/, REVIEW = /^\s*<!-- review \| (.*) -->\s*$/, own = (l) => STACK.test(l) || REVIEW.test(l) || RESULT.test(l) || LINK.test(l) || ASKED.test(l) || GATE.test(l);
export const stackOf = (card) => card.body.map((l) => STACK.exec(l)?.[1]).find(Boolean) ?? null;
export function setStack(card, id) { card.body = card.body.filter((l) => !STACK.test(l)); if (id) card.body.push(`  <!-- stack:${id} -->`); return card; }
export const notes = (card) => card.body.filter((l) => !SUB.test(l) && !own(l)).map((l) => l.replace(/^(\t| {1,4})/, "")).join("\n").trim();
/** A card as a prompt, or to paste: its text, what is left of its subtasks, its notes. Category and date are the board's own. */
export function said(card) {
  const left = subs(card).filter((s) => !s.done).map((s) => `- ${s.text}`).join("\n");
  return [meta(card.text).plain, left, notes(card)].filter(Boolean).join("\n\n");
}
/** Code that isn't closed in a text would take the cards after it along: what closes it, or nothing. */
function closing(lines) {
  let fence = null;
  for (const l of lines) { const f = /^\s*(`{3,}|~{3,})/.exec(l)?.[1]; if (f && !fence) fence = f; else if (f && f[0] === fence[0] && f.length >= fence.length) fence = null; }
  return fence ? [fence] : [];
}
export function setNotes(card, text) { const said = text.trim().split(/\r?\n/); card.body = [...card.body.filter((l) => SUB.test(l) || own(l)), ...(text.trim() ? [...said, ...closing(said)].map((l) => (l.trim() ? `  ${l}` : "")) : [])]; return card; }
export function addSub(card, text) { const at = card.body.findLastIndex((l) => SUB.test(l)); card.body.splice(at + 1, 0, `  - [ ] ${text.trim()}`); return card; }
export function checkSub(card, at) { card.body[at] = card.body[at].replace(SUB, (_m, a, mark, b, t) => a + (isDone(mark) ? " " : "x") + b + t); return card; }
export function dropSub(card, at) { card.body.splice(at, 1); return card; }

export function addNote(card, text) { const had = notes(card), more = String(text ?? "").trim(); return more ? setNotes(card, had ? `${had}\n\n${more}` : more) : card; }

// ---- the flow. A card keeps, in a comment under it: its own id, the cards it comes after, the idea it came from and
// its place among that one's (n), the chat that shapes an idea or asks about a to-do, the tab its agent runs in, since when and in which folder
// (dir). `me`: the person does it, not an agent.
// `look` and `ai`, "1" or "0", on an idea or on one card against it: the person checks, another agent reviews. How that review
// stands: `rs` (on, ok, held: the person has to look), `rev` its terminal, `rat` since when, `tries` how often it was sent back.
// `who`: the agent that is or was at the card, `ran` what it ran on; `pick`: who the person wants for it, `<agent>:<model>#<effort>`.
// `part`: the card it came up in (`by`) gave it away as a part of its own work.
// `stale`: what its agent said it did is from before the last fix.

export const newId = () => Math.random().toString(36).slice(2, 8).padEnd(6, "0");
export const cardsOf = (board) => board.lanes.flatMap((l) => l.cards);
// Text and records in a link are written as one word.
const open = (x) => { try { return x ? JSON.parse(decodeURIComponent(x)) : null; } catch { return null; } }, shut = (x) => (x == null ? "" : encodeURIComponent(JSON.stringify(x)).replaceAll("--", "-%2D"));
export function link(card) {
  const m = card.body.map((l) => LINK.exec(l)?.[1]).find((x) => x != null) ?? "", v = Object.fromEntries(m.trim().split(" ").filter(Boolean).map((x) => { const at = x.indexOf("="); return [x.slice(0, at), x.slice(at + 1)]; }));
  return { id: v.id || null, after: v.after ? v.after.split(",") : [], near: v.near ? v.near.split(",") : [], in: v.in || null, into: v.into || null, from: v.from || null, n: Number(v.n) || 0, chat: v.chat || null, run: v.run || null, did: v.did || null, at: Number(v.at) || 0, on: Number(v.on) || 0, keep: v.keep || null,
    by: v.by || null, found: v.found ? v.found.split(",") : [], skip: open(v.skip), copy: open(v.copy), turn: Number(v.turn) || 0, fresh: Boolean(v.fresh), me: Boolean(v.me), part: Boolean(v.part), who: v.who || null, ran: open(v.ran), pick: open(v.pick), dir: open(v.dir),
    look: v.look || null, ai: v.ai || null, rs: v.rs || null, rev: v.rev || null, rat: Number(v.rat) || 0, tries: Number(v.tries) || 0, stale: Boolean(v.stale) };
}
export function setLink(card, change) {
  const v = { ...link(card), ...change };
  v.id ??= newId();
  card.body = card.body.filter((l) => !LINK.test(l));
  card.body.push(`  <!-- flow${["id", "after", "near", "from", "in", "into", "n", "chat", "run", "did", "at", "on", "keep", "by", "found", "skip", "copy", "turn", "fresh", "me", "part", "who", "ran", "pick", "dir", "look", "ai", "rs", "rev", "rat", "tries", "stale"].map((k) => { const x = Array.isArray(v[k]) ? v[k].join(",") : ["fresh", "me", "part", "stale"].includes(k) ? (v[k] ? 1 : "") : ["dir", "skip", "copy", "ran", "pick"].includes(k) ? shut(v[k]) : v[k]; return x ? ` ${k}=${x}` : ""; }).join("")} -->`);
  return card;
}
/** What its agent said it did, for the to-dos after it, or "". Commands stay as they are: only what would end the comment changes. */
export const resultOf = (card) => card.body.map((l) => RESULT.exec(l)?.[1]).find(Boolean) ?? "";
const setLine = (card, is, name, text, n) => {
  const s = String(text ?? "").replace(/\s+/g, " ").replace(/--(!?)>/g, "--$1›").trim().slice(0, n);
  card.body = [...card.body.filter((l) => !is.test(l)), ...(s ? [`  <!-- ${name} | ${s} -->`] : [])];
  return card;
};
export const setResult = (card, text) => setLine(card, RESULT, "result", text, 1500);
/** What the agent that reviewed it said, or "". */
export const reviewOf = (card) => card.body.map((l) => REVIEW.exec(l)?.[1]).find(Boolean) ?? "";
export const setReview = (card, text) => setLine(card, REVIEW, "review", text, 3000);
/** What a card's agent was asked after its first task: [{at, turn, run, text}]. `turn`: which of the agent's turns in that tab
 *  it was, 0 until the agent took it up. */
export const asked = (card) => card.body.map((l) => ASKED.exec(l)).filter(Boolean).map((m) => ({ at: Number(m[1]) || 0, turn: Number(m[2]) || 0, run: m[3], text: m[4] }));
export function setAsked(card, list) {
  card.body = [...card.body.filter((l) => !ASKED.test(l)), ...list.map((x) => `  <!-- asked at=${x.at} turn=${x.turn} run=${x.run ?? ""} | ${x.text.replace(/\s+/g, " ").replace(/--+/g, "—").replace(/>/g, "›").trim().slice(0, 600)} -->`)];
  return card;
}
/** The card's agent is known by another name from now on. */
export const moved = (card, run) => { const was = link(card).run; setAsked(card, asked(card).map((x) => (x.run === was ? { ...x, run } : x))); return setLink(card, { run }); };
/** Which turn of the agent in the card's tab was last accounted for: the first is the task itself, or the one it had it at
 *  when the agent was at the to-do before already (`turn`). */
export const turnOf = (card) => Math.max(1, link(card).turn, ...asked(card).filter((x) => x.run === link(card).run).map((x) => x.turn));
/** The agent is at its turn `turn`: what was sent from the board gets its number, the rest is what was typed there (`typed`,
 *  the latest last). */
export function count(card, turn, typed, now) {
  const { run } = link(card), list = asked(card);
  let n = turnOf(card);
  for (const x of list) if (!x.turn && x.run === run && n < turn) x.turn = ++n;
  const left = turn - n;
  for (let i = left; i > 0; i--) list.push({ at: now, turn: ++n, run, text: typed[typed.length - i] ?? "" });
  return setAsked(card, list);
}
/** What a person asked, read off an agent's screen (Claude Code, Codex and Antigravity mark it alike), the latest last. The
 *  last mark is the field they write in. */
export function promptsIn(screen) {
  const out = [];
  let on = false;
  for (const raw of String(screen ?? "").split(/\r?\n/)) {
    const l = raw.replace(/\x1b?\[\?[\d;]*\$?[a-z]/gi, ""), m = /^ ?[❯›>](?: (.*))?$/.exec(l.trimEnd());
    if (m) { out.push((m[1] ?? "").trim()); on = true; } else if (on && /^ {2,}\S/.test(l) && !/^\s*[●•⎿✻─]/.test(l)) out[out.length - 1] += ` ${l.trim()}`; else on = false;
  }
  return out.slice(0, -1).filter(Boolean);
}

const byLink = (board) => new Map(cardsOf(board).map((c) => [link(c).id, c]).filter(([id]) => id));
const over = (board) => { const l = board.lanes[doneLane(board)]?.cards ?? []; return (c) => done(c) || l.includes(c); };
/** The choices of a process, kept on its idea: {id, kind, after, picked, question, options}. The to-dos of option n have
 *  `in=<id>:<n>`. xor: one option is taken; or: one or more. What isn't taken is left out. */
export const gates = (idea) => idea.body.map((l) => GATE.exec(l)).filter(Boolean).map((m) => { const [question, ...options] = m[5].split(" || "); return { id: m[1], kind: m[2], after: m[3] ? m[3].split(",") : [], picked: m[4] ? m[4].split(",").map(Number) : [], question, options }; });
export function setGates(idea, list) {
  const safe = (x) => x.replace(/\s+/g, " ").replace(/--+/g, "—").replace(/>/g, "›").replace(/\|\|+/g, "|").trim();
  idea.body = [...idea.body.filter((l) => !GATE.test(l)), ...list.map((g) => `  <!-- gate id=${g.id} kind=${g.kind} after=${g.after.join(",")} picked=${g.picked.join(",")} | ${[g.question, ...g.options].map(safe).join(" || ")} -->`)];
  return idea;
}
/** An option's name: its own, or that of the to-dos behind it. */
export const labelOf = (board, g, n) => g.options[n] || cardsOf(board).filter((c) => link(c).in === `${g.id}:${n}`).map((c) => meta(c.text).plain).join(", ") || "Nothing";
/** Takes an option away; its to-dos stay, and no longer hang on the choice. */
export function dropOption(board, id, n) {
  const idea = cardsOf(board).find((c) => gates(c).some((g) => g.id === id)), down = (x) => (x > n ? x - 1 : x);
  if (!idea) return null;
  for (const c of cardsOf(board)) { const [g, x] = (link(c).in ?? "").split(":"); if (g === id) setLink(c, { in: Number(x) === n ? null : `${id}:${down(Number(x))}` }); }
  return setGates(idea, gates(idea).map((g) => (g.id === id ? { ...g, options: g.options.filter((_, i) => i !== n), picked: g.picked.filter((x) => x !== n).map(down) } : g)));
}
/** An option that had no name but its to-dos goes with the last of them. */
export function tidyOption(board, at) {
  const [id, x] = (at ?? "").split(":"), n = Number(x), g = id && cardsOf(board).flatMap((c) => gates(c)).find((y) => y.id === id);
  if (g && g.options[n] === "" && !cardsOf(board).some((c) => link(c).in === at)) dropOption(board, id, n);
}
/** What the choices make of the board: which to-dos are left out, and which choice one still hangs on. */
export function fates(board) {
  const all = byLink(board), end = over(board), kinds = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, kindOf(l)]))), gate = new Map(cardsOf(board).flatMap((c) => gates(c)).map((g) => [g.id, g])), known = new Map();
  let cut = false;
  const of = (c) => { const [id, n] = (link(c).in ?? "").split(":"); return gate.has(id) ? { g: gate.get(id), n: Number(n) } : null; };
  const none = (ids, path) => { const list = ids.map((x) => all.get(x)).filter(Boolean); return list.length > 0 && list.every((x) => left(x, path)); };
  const left = (c, path = new Set()) => {
    if (known.has(c)) return known.get(c);
    if (path.has(c)) { cut = true; return false; }
    path.add(c);
    const o = of(c), v = !end(c) && !["doing", "review"].includes(kinds.get(c)) && Boolean((o && ((o.g.picked.length && !o.g.picked.includes(o.n)) || none(o.g.after, path))) || none(link(c).after, path));
    path.delete(c);
    if (!path.size || !cut) known.set(c, v); // what was said inside a circle may be only half of it
    if (!path.size) cut = false;
    return v;
  };
  return { all, end, left: (c) => left(c), gone: (g) => none(g.after, new Set()), of, open: (c) => { const o = of(c); return o && !o.g.picked.length ? o.g : null; } };
}
/** Takes an option of a choice, or gives it back. A string: why it can't. */
export function choose(board, id, n) {
  const idea = cardsOf(board).find((c) => gates(c).some((g) => g.id === id)), list = idea ? gates(idea) : [], g = list.find((x) => x.id === id);
  if (!g || g.kind === "and" || g.options[n] == null) return "The choice is gone";
  const now = g.picked.includes(n) ? g.picked.filter((x) => x !== n) : g.kind === "xor" ? [n] : [...g.picked, n].sort((a, b) => a - b), dropped = g.picked.filter((x) => !now.includes(x));
  for (const l of board.lanes) if (kindOf(l) !== "todo") for (const c of l.cards) if (dropped.some((x) => link(c).in === `${id}:${x}`)) return `"${meta(c.text).plain}" was begun already`;
  g.picked = now;
  setGates(idea, list);
  return idea;
}
/** Takes exactly the options with these labels. A string: why it can't. */
export function take(board, id, labels) {
  const g = cardsOf(board).flatMap((c) => gates(c)).find((x) => x.id === id), want = g ? [...new Set(labels.map((x) => g.options.findIndex((_o, i) => labelOf(board, g, i).toLowerCase() === x.toLowerCase())))] : [];
  if (!g || g.kind === "and") return "The choice is gone";
  if (want.includes(-1)) return "It has no such option";
  if (g.kind === "xor" && want.length > 1) return "Only one of them can be taken";
  let now = null;
  // For one of several, taking the new one gives the old one back.
  for (const n of g.kind === "xor" ? want.filter((x) => !g.picked.includes(x)) : g.options.map((_, i) => i).filter((i) => g.picked.includes(i) !== want.includes(i))) { now = choose(board, id, n); if (typeof now === "string") return now; }
  return now ?? cardsOf(board).find((c) => gates(c).some((x) => x.id === id));
}
/** One of several, or one or more. */
export function setKind(board, id, kind) {
  const idea = cardsOf(board).find((c) => gates(c).some((g) => g.id === id));
  return idea ? setGates(idea, gates(idea).map((g) => (g.id === id && g.kind !== "and" ? { ...g, kind, picked: kind === "xor" ? g.picked.slice(0, 1) : g.picked } : g))) : null;
}
/** Takes a choice away: what stood in its options then counts for all. */
export function ungate(board, id) {
  const idea = cardsOf(board).find((c) => gates(c).some((g) => g.id === id)); if (!idea) return null;
  const g = gates(idea).find((x) => x.id === id);
  for (const c of cardsOf(board)) if (link(c).in?.startsWith(`${id}:`)) setLink(c, { in: null, after: [...new Set([...link(c).after, ...g.after])] });
  return setGates(idea, gates(idea).filter((x) => x !== g && x.id !== id));
}

/** The cards that have to be done before this one can begin. */
export function waits(board, card, f = fates(board)) { const { all, end } = f, ids = [...link(card).after, ...(f.of(card)?.g.after ?? [])]; return [...new Set(ids)].map((id) => all.get(id)).filter((c) => c && !end(c) && !f.left(c)); }
/** What a card comes after, as the lines say it: also through an XOR, OR or AND. */
const idsBefore = (board, card, list = null) => { const [id] = (link(card).in ?? "").split(":"), g = id && (list ?? cardsOf(board).flatMap((c) => gates(c))).find((x) => x.id === id); return [...new Set([...link(card).after, ...(g ? g.after : [])])]; };
export const before = (board, card) => { const all = byLink(board); return idsBefore(board, card).map((id) => all.get(id)).filter(Boolean); };
/** Whether `card` could come after `other` without the flow running in a circle. */
export function canFollow(board, card, other) {
  const all = byLink(board), list = cardsOf(board).flatMap((c) => gates(c)), me = link(card).id, seen = new Set(), look = (c) => { const l = link(c); if (l.id && l.id === me) return true; if (seen.has(l.id)) return false; seen.add(l.id); return idsBefore(board, c, list).some((x) => all.get(x) && look(all.get(x))); };
  return card !== other && !(me && look(other));
}
/** The to-dos that came from an idea, in their order. */
export const partsOf = (board, idea) => { const { id } = link(idea); return id ? cardsOf(board).filter((c) => link(c).from === id).sort((a, b) => link(a).n - link(b).n) : []; };
export const ideaOf = (board, card) => { const { from } = link(card); return from ? byLink(board).get(from) ?? null : null; };

/** The cards that touch this one without either having to wait. */
export function related(board, card) { const all = byLink(board), me = link(card), out = new Set(me.near.map((id) => all.get(id)).filter(Boolean)); if (me.id) for (const c of cardsOf(board)) if (link(c).near.includes(me.id)) out.add(c); out.delete(card); return [...out]; }
/** The board as the interview is told it: every card but the idea, the finished ones only the latest. `own`: it is part of
 *  the process the idea is, or is to be added to. */
export function told(board, idea) {
  const home = link(idea).into ?? link(idea).id, short = (x) => x.replace(/\s+/g, " ").trim().slice(0, 300), f = fates(board);
  return board.lanes.flatMap((l) => { const own = (c) => Boolean(home) && link(c).from === home, list = l.cards.filter((c) => c !== idea && link(c).id), last = kindOf(l) === "done" ? 12 : 40; return list.filter((c, i) => own(c) || i < last).map((c) => {
    const from = ideaOf(board, c), o = f.of(c);
    return { id: link(c).id, title: meta(c.text).plain, stage: f.left(c) ? "Left out" : l.title, idea: from ? meta(from.text).plain : "", after: link(c).after, notes: short(notes(c)), ...(link(c).me ? { me: true } : {}), own: own(c) || link(c).id === link(idea).into, ...(o && o.g.kind !== "and" ? { choice: `${o.g.question}: ${labelOf(board, o.g, o.n)}` } : {}) };
  }); });
}

/** A shaped idea: what it comes to is noted on it, and its to-dos stand in Todo, each knowing what it comes after. One that
 *  belongs into a process that is there (`into`) adds its to-dos to that one, and is itself no longer needed. */
export function applyPlan(board, asked_, plan) {
  let home = null;
  if (!plan.tasks.length) {
    // All of it goes into cards in Todo. One that was started meanwhile won't hear of it: that part becomes a to-do after it.
    const cards = byLink(board), todos = board.lanes[laneOf(board, "todo")].cards, adds = (plan.changes ?? []).filter((x) => x.note), at = (x) => cards.get(x.card.slice(1)), late = adds.filter((x) => !todos.includes(at(x)));
    if (late.length) plan = { ...plan, tasks: [{ id: "late", title: meta(asked_.text).plain, after: late.filter(at).map((x) => x.card), tags: [], subtasks: [], notes: late.map((x) => x.note).join("\n\n") }] };
    if (!partsOf(board, asked_).length) home = adds.map(at).filter(Boolean).map((c) => link(c).from).find(Boolean) ?? null;
  }
  const want = (plan.into?.replace(/^@/, "") || link(asked_).into || home) ?? null, target = want ? cardsOf(board).find((c) => c !== asked_ && link(c).id === want && board.lanes[laneOf(board, "idea")].cards.includes(c)) : null, idea = target ?? asked_;
  if (!link(idea).id) setLink(idea, {});
  const had = partsOf(board, idea), todo = laneOf(board, "todo"), made = new Map();
  if (target) addNote(idea, `Added: ${meta(asked_.text).plain}`);
  if (plan.summary) addNote(idea, plan.summary);
  setLink(asked_, { chat: null, at: 0 });
  plan.tasks.forEach((x, i) => {
    const card = add(board, todo, compose({ plain: x.title, tags: [...new Set([...meta(idea.text).tags, ...x.tags.map(tagOf).filter(Boolean)])], due: null }));
    for (const s of x.subtasks) addSub(card, s);
    if (x.notes) setNotes(card, x.notes);
    setLink(card, { from: link(idea).id, n: had.length + i + 1, fresh: x.fresh, me: x.me });
    made.set(x.id, card);
  });
  // What it has to do with the rest of the board: a new to-do can wait for a card there, and one in Todo for a new one.
  const all = byLink(board), find_ = (id) => made.get(id) ?? (id.startsWith("@") ? all.get(id.slice(1)) : null) ?? null, lanes = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, kindOf(l)]))), name = (c) => meta(c.text).plain;
  const follow = (card, ids) => { for (const o of ids.map(find_)) if (o && lanes.get(o) !== "idea" && !link(card).after.includes(link(o).id) && canFollow(board, card, o)) setLink(card, { after: [...link(card).after, link(o).id] }); };
  for (const x of plan.tasks) follow(made.get(x.id), x.after);
  const choices = (plan.choices ?? []).map((g) => {
    const id = newId(), options = g.options.map((o, n) => { for (const x of o.tasks) { const c = made.get(x); if (c && !link(c).in) setLink(c, { in: `${id}:${n}` }); } return o.label; });
    return { id, kind: g.kind, after: g.after.map(find_).filter((c) => c && lanes.get(c) !== "idea").map((c) => link(c).id), picked: [], question: g.question, options };
  });
  if (choices.length) setGates(idea, [...gates(idea), ...choices]);
  for (const x of plan.changes ?? []) { const c = find_(x.card); if (!c || lanes.get(c) !== "todo") continue; follow(c, x.after); if (x.note) addNote(c, x.note); }
  for (const x of plan.related ?? []) {
    const a = find_(x.a), b = find_(x.b);
    if (!a || !b || a === b || link(a).near.includes(link(b).id)) continue;
    setLink(a, { near: [...link(a).near, link(b).id] });
    const mine = [...made.values()].includes(a) ? a : b;
    if (x.why) addNote(mine, `Related to "${name(mine === a ? b : a)}": ${x.why}`);
  }
  if (target) for (const l of board.lanes) l.cards = l.cards.filter((c) => c !== asked_);
  return [...made.values()];
}

/** The person draws a line: `next` comes after `first`. Returns `next`, or why not. */
export function connect(board, first, next) {
  const name = (c) => `"${meta(c.text).plain}"`, kind = (c) => kindOf(board.lanes[find(board, c.id)?.lane ?? 0]);
  if (first === next) return "A block can't come after itself";
  if ([first, next].some((c) => kind(c) === "idea")) return "Only blocks can be connected";
  if (kind(next) !== "todo") return `${name(next)} was begun already: only what is still to do can be put after something`;
  for (const c of [first, next]) if (!link(c).id) setLink(c, {});
  if (link(next).after.includes(link(first).id)) return "They are connected already";
  if (!canFollow(board, next, first)) return `That would run in a circle: ${name(first)} comes after ${name(next)}`;
  if (!canFollow(board, first, next)) return `${name(next)} comes after ${name(first)} already, with others in between`;
  return setLink(next, { after: [...link(next).after, link(first).id] });
}
/** Takes that line away. Null: there was none. */
export function disconnect(first, next) {
  const { id } = link(first), had = link(next).after;
  return id && had.includes(id) ? setLink(next, { after: had.filter((x) => x !== id) }) : null;
}
/** Which block, choice or option of a drawn flow is at a point, or a little beside it. */
export const blockAt = (f, x, y, near = 6) => f.nodes.find((n) => ["task", "gate", "option"].includes(n.type) && x >= n.x - near && x <= n.x + n.w + near && y >= n.y - near && y <= n.y + n.h + near) ?? null;

/** A block made by hand: a to-do in the process of `idea`, or of the card it comes after or before, or of none. */
export function block(board, { idea = null, after = null, before: next = null } = {}) {
  const beside = after ?? next, home = idea ?? (beside && ideaOf(board, beside)), parts = home ? partsOf(board, home) : [];
  for (const c of [home, beside]) if (c && !link(c).id) setLink(c, {});
  const card = add(board, laneOf(board, "todo"), compose({ plain: "New block", tags: home ? meta(home.text).tags : [], due: null }));
  setLink(card, { from: home ? link(home).id : null, n: Math.max(0, ...parts.map((c) => link(c).n)) + 1, after: after ? [link(after).id] : [], in: !after && next ? link(next).in : null });
  if (next) setLink(next, { after: [...link(next).after, link(card).id] });
  return card;
}
/** The to-dos of agents a card comes after, also those with one of the person's own in between. */
function agentsBefore(board, card, seen = new Set()) {
  return before(board, card).flatMap((c) => (seen.has(c) ? [] : (seen.add(c), link(c).me ? agentsBefore(board, c, seen) : [c])));
}
/** The folder a process is worked on in: where the last of its agents was started, or null. */
export function folderOf(board, card) {
  const idea = ideaOf(board, card), last = (list) => list.filter((c) => link(c).dir).sort((a, b) => link(b).at - link(a).at)[0], c = last(agentsBefore(board, card)) ?? (idea && last(partsOf(board, idea)));
  return (c ? link(c).dir : null) ?? (link(card).by ? link(byLink(board).get(link(card).by) ?? card).dir : null);
}

/** A folder, or where it was copied from when it is in the copy of the code of one of the cards: a pane there may have the keyboard. */
export function outOfCopy(board, folder) {
  const flat = (p) => p.replaceAll("\\", "/").replace(/\/+$/, ""), low = (p) => (/^[a-z]:/i.test(p) ? p.toLowerCase() : p), at = folder && flat(folder);
  for (const c of at ? cardsOf(board) : []) { const { copy } = link(c), top = copy && flat(copy.at); if (top && (low(at) === low(top) || low(at).startsWith(`${low(top)}/`))) return copy.root + at.slice(top.length); }
  return folder;
}

/** The finished to-do whose agent can go on with this one, in the same session: the latest it comes after. Not one that worked
 *  in a copy of the code: what others brought over since isn't there. */
export function heirOf(board, card) {
  const l = link(card), end = over(board);
  if (l.fresh || l.run || l.copy || l.me) return null;
  return agentsBefore(board, card).filter((c) => end(c) && link(c).run && !link(c).copy).sort((a, b) => link(b).at - link(a).at)[0] ?? null;
}

/** What a card's agent is told: the work, what it is part of, what came before and what is not its own. `on`: the to-do it
 *  has just done itself, when it goes on in the same session. */
export function order(board, card, fix = null, on = null) {
  const idea = ideaOf(board, card), name = (c) => `- ${meta(c.text).plain}`, since = asked(card).filter((x) => x.text).map((x) => `- ${x.text}`), prior = before(board, card), fate = fates(board), taken = fate.of(card), { copy } = link(card), rest = idea ? partsOf(board, idea).filter((c) => c !== card && c !== on && !prior.includes(c) && !fate.left(c)) : [];
  // The flow as it stands: who does each of the others, how far it is, and what came of it.
  const end = over(board), kinds = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, kindOf(l)]))), stands = (c) => [link(c).me && "the person does it", end(c) ? "done" : { doing: "under way", review: "being looked at" }[kinds.get(c)], end(c) && resultOf(c).slice(0, 300)].filter(Boolean).map((x) => `: ${x}`).join("");
  return [
    on && `Your last step, "${meta(on.text).plain}", was looked at and is good. Go on with the next one:`,
    fix ? `This was looked at and needs a fix:\n\n${fix.trim()}\n\nThe task it is about:\n\n${said(card)}` : said(card),
    fix && resultOf(card) && `What was done so far: ${resultOf(card)}`,
    since.length && `Asked for since then:\n${since.join("\n")}`,
    idea && `It is one step of this idea: ${meta(idea.text).plain}${notes(idea) ? `\n${notes(idea)}` : ""}`,
    taken && taken.g.kind !== "and" && `Decided: ${taken.g.question} ${labelOf(board, taken.g, taken.n)}`,
    prior.length && `Done before it:\n${prior.filter((c) => !fate.left(c)).map((c) => `${name(c)}${c !== on && resultOf(c) ? `\n  What ${link(c).me ? "the person who did it" : "its agent"} said: ${resultOf(c)}` : ""}`).join("\n")}`,
    copy && `You are in a copy of the code of your own, \`${copy.at}\`: others work at other steps in theirs at the same time. Stay in it, and leave \`${copy.root}\` and the branches alone: what you change here is brought over there, joined with theirs, when the person says it is good. What git ignores isn't here (packages, .env): install or copy what you need.`,
    rest.length && `Other steps, which are not yours${copy ? "" : " (some may be under way in the same folder now: touch only what your step needs)"}:\n${rest.map((c) => `${name(c)}${link(c).id ? ` (@${link(c).id})` : ""}${stands(c)}`).join("\n")}`,
    `Read from this where the whole stands and build on it. Do only this step. When you are done, say in a few lines what you changed and how to check it: it is looked at next. When you can't finish or have to ask, say that and leave out the line below. End with one line of this form, also after each later request, then with all that this step came to; the agents of the steps after it read it:
[[did: <what changed and in which files, what was decided and why, what the next one has to know>]]`,
    `Look at your step before you begin, and again as you learn more: does the process need another block? You can add one at any time. Write it in a message as soon as you see it, while you go on working, on a line of its own that begins with \`[[\`, each only once. It is on the board a moment later, and Herdr can start another agent on it beside you, in a copy of the code as it is then. That agent sees only what you write here, so say all it needs: what, why, which files, how to check it.
[[todo part: <title> | <what and why>]] is a part of your own step that you give away, to be done at the same time as the rest: the steps after yours wait for it too. Do this where a part stands on its own: other files than those you change, nothing it needs from you, and work enough for an agent of its own, not a matter of minutes. Then leave that part alone and don't wait for it
[[todo beside: <title> | <what and why>]] is other work that hangs on nothing and can be done at the same time
[[todo first: <title> | <what and why>]] has to be done before the steps after this one can go on
[[todo next: <title> | <what and why>]] can only be done after this step and the parts you gave away, for example to join them
If only the person can do it (ask someone, get access), write \`me\` before the colon: [[todo first me: <title> | <what and why>]]
${rest.length ? "[[note <@id>: <what its agent has to know now>]] and [[skip <@id>: <why it is no longer needed>]] for the other steps\n" : ""}Only what the work really needs. A small step needs none, and what is quick to do yourself you do yourself.`,
  ].filter(Boolean).join("\n\n");
}

/** What an agent said it did, the latest on its screen, or null. */
export function didIn(screen) {
  const flat = String(screen ?? "").split(/\r?\n/).map((l) => l.trim()).join(" ");
  return [...flat.matchAll(/\[\[\s*did\s*:\s*((?:(?!\[\[|\]\]).)+?)\s*\]\]/gi)].map((m) => m[1].replace(/\s+/g, " ")).filter((x) => !x.startsWith("<")).at(-1) ?? null;
}
/** Keeps it on the card. Null: nothing new, or it is what the to-do before said in the same session. */
export function tell(board, card, text) {
  if (!text) return null;
  const had = resultOf(card), now = resultOf(setResult({ body: [] }, text));
  if (now === had || agentsBefore(board, card).some((c) => resultOf(c) === now)) return null;
  return setLink(setResult(card, text), { stale: false });
}
/** What an agent said that came up, read off its screen: [{do: first | next | beside | note | skip, title, text, card}]. */
export function foundIn(screen) {
  const flat = String(screen ?? "").split(/\r?\n/).map((l) => l.trim()).join("\n"), out = [];
  // Only at the start of a line, or after another one: elsewhere it is something it reads or quotes.
  for (const m of flat.matchAll(/(?<=(?:^|\n|\]\])[\s●⏺•✦*+-]*)\[\[\s*(?:todo\s+(first|next|beside|part)(\s+me)?\s*:|(note|skip)\s+@?([\w-]+)\s*:)\s*((?:(?!\[\[|\]\])[^])+?)\s*\]\]/gi)) {
    const [title, ...more] = m[5].split("|").map((x) => x.replace(/\s+/g, " ").trim());
    if (!/[\p{L}\p{N}]/u.test(title) || /<[^>]*>/.test(title)) continue; // what it was told, or "..." where it only talks about it
    out.push(m[1] ? { do: m[1].toLowerCase(), title: title.slice(0, 240), text: more.join(" ").slice(0, 2000), ...(m[2] ? { me: true } : {}) } : { do: m[3].toLowerCase(), card: m[4], text: [title, ...more].join(" ").slice(0, 2000) });
  }
  return out;
}
const hash = (x) => { let h = 5381; for (const c of x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
/** What a to-do came to when it was talked through is written on it: its title, open subtasks and notes are new, what was ticked
 *  stays. What else has to be done stands before, after or beside it. The new cards, or null when it isn't in Todo anymore. */
export function settle(board, card, is) {
  const todo = board.lanes[laneOf(board, "todo")]; if (!todo.cards.includes(card)) return null;
  const old = meta(card.text), did = subs(card).filter((s) => s.done).map((s) => s.text);
  if (is.title) card.text = compose({ ...old, plain: meta(is.title).plain || old.plain });
  card.body = card.body.filter((l) => { const m = SUB.exec(l); return !m || isDone(m[2]); });
  for (const s of is.subtasks) if (!did.includes(s)) addSub(card, s);
  if (is.notes) setNotes(card, is.notes);
  setLink(card, { chat: null, at: 0, skip: null });
  const me = link(card), idea = ideaOf(board, card);
  let n = idea ? Math.max(0, ...partsOf(board, idea).map((c) => link(c).n)) : 0;
  return is.more.map((x) => {
    const c = add(board, laneOf(board, "todo"), compose({ plain: meta(x.title).plain, tags: old.tags, due: null }));
    if (x.notes) setNotes(c, x.notes);
    setLink(c, { from: me.from, n: ++n, in: me.in, after: x.where === "after" ? [me.id] : x.where === "before" ? link(card).after : [] });
    if (x.where === "before") setLink(card, { after: [link(c).id] });
    return c;
  });
}
/** What the chat about a to-do is told of it. */
export function about(board, card) {
  const idea = ideaOf(board, card), f = fates(board), prior = before(board, card), name = (c) => meta(c.text).plain, stage = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, l.title])));
  return { task: name(card), notes: notes(card), subtasks: subs(card).filter((s) => !s.done).map((s) => s.text), idea: idea && { title: name(idea), notes: notes(idea) }, prior: prior.map((c) => ({ title: name(c), result: resultOf(c) })),
    others: idea ? partsOf(board, idea).filter((c) => c !== card && !prior.includes(c) && !f.left(c)).map((c) => ({ title: name(c), stage: stage.get(c) })) : [] };
}
/** What came up while `card` was done goes into its process, each thing once: {made: [cards], noted, skipped}, or null. */
export function grow(board, card, list) {
  if (!link(card).id) setLink(card, {});
  const me = link(card), seen = new Set(me.found), idea = ideaOf(board, card), todo = board.lanes[laneOf(board, "todo")], mine = idea ? partsOf(board, idea) : cardsOf(board).filter((c) => !link(c).from && kindOf(board.lanes[find(board, c.id)?.lane ?? 0]) !== "idea"), out = { made: [], noted: 0, skipped: 0 };
  let n = Math.max(0, ...mine.map((c) => link(c).n));
  const fresh = list.filter((x) => { const h = hash(`${x.card ? `${x.do}${x.card}` : ""}${x.title ?? x.text}`); if (seen.has(h)) return false; seen.add(h); return true; });
  if (!fresh.length) return null;
  const behind = mine.filter((c) => c !== card && todo.cards.includes(c) && link(c).after.includes(me.id));
  // The parts first: what comes next waits for them.
  const parts = mine.filter((c) => link(c).by === me.id && link(c).part).map((c) => link(c).id);
  for (const x of fresh.sort((a, b) => (b.do === "part") - (a.do === "part"))) {
    if (x.card) {
      const c = mine.find((y) => link(y).id === x.card && y !== card && todo.cards.includes(y)); if (!c) continue;
      if (x.do === "note") { addNote(c, `From "${meta(card.text).plain}": ${x.text}`); out.noted++; } else { setLink(c, { skip: x.text }); out.skipped++; }
      continue;
    }
    if (mine.some((c) => hash(meta(c.text).plain) === hash(x.title))) continue;
    const c = add(board, laneOf(board, "todo"), x.title), free = x.do === "beside" || x.do === "part";
    if (x.text) addNote(c, x.text);
    setLink(c, { from: me.from, n: ++n, by: me.id, me: x.me, part: x.do === "part", in: free ? me.in : null, after: free ? [] : x.do === "next" ? [me.id, ...parts] : [me.id], look: me.look, ai: me.ai, pick: me.pick });
    if (x.do === "part") parts.push(link(c).id);
    if (x.do === "first" || x.do === "part") for (const b of behind) setLink(b, { after: [...new Set([...link(b).after, link(c).id])] });
    out.made.push(c);
  }
  setLink(card, { found: [...seen].slice(-60) });
  return out;
}
/** Who looks at a card's work: {me: the person, ai: an agent that didn't do it}. The card's own word, or that of its idea. */
export function checks(board, card) {
  const mine = link(card), of = ideaOf(board, card) ?? card, all = link(of);
  return { me: (mine.look ?? all.look ?? "1") === "1", ai: (mine.ai ?? all.ai ?? "1") === "1" };
}
/** Turns one of the two (`look`: the person, `ai`) over: on an idea for its to-dos, on a to-do for itself. A to-do that is then
 *  like its process follows that again. */
export function turnCheck(board, card, k) {
  const now = checks(board, card)[k === "look" ? "me" : "ai"] ? "0" : "1", idea = ideaOf(board, card);
  return setLink(card, { [k]: idea && (link(idea)[k] ?? "1") === now ? null : now });
}
/** A process's to-dos for agents that aren't done: how many the person checks, how many not, and how many differ from the
 *  process in `look` or `ai`. */
export function checked(board, idea) {
  const end = over(board), fate = fates(board), own = partsOf(board, idea).filter((c) => !link(c).me && !end(c) && !fate.left(c)), all = checks(board, idea), is = own.map((c) => checks(board, c));
  return { me: is.filter((x) => x.me).length, alone: is.filter((x) => !x.me).length, look: is.filter((x) => x.me !== all.me).length, ai: is.filter((x) => x.ai !== all.ai).length };
}
/** What is next for a card in Review whose agent has stopped: review | hear | cancel | finish, or null: it is the person's. */
export function nextCheck(board, card) {
  const { me, ai } = checks(board, card), { rs, stale } = link(card);
  if (rs === "on") return ai ? "hear" : "cancel";
  // Without its word that it is done, it may have stopped to ask.
  if (rs === "held" || !resultOf(card) || stale) return null;
  return ai && rs !== "ok" ? "review" : me ? null : "finish";
}
/** What a finished card makes possible: to-dos after it that wait for nothing else, {agents, mine, asks}. `mine`: the person
 *  does them; `asks`: agents came up with them, and too many or too far from what was planned to start by themselves. The others
 *  that agents came up with are in `thoughtUp`: those can start before the card is finished. */
export function opened(board, id, f = fates(board)) {
    const list = board.lanes[laneOf(board, "todo")].cards.filter((c) => (link(c).after.includes(id) || f.of(c)?.g.after.includes(id)) && !f.left(c) && !f.open(c) && !waits(board, c, f).length && link(c).skip == null && !link(c).chat).sort((a, b) => link(a).n - link(b).n);
  const free = list.filter((c) => !link(c).me);
  return { mine: list.filter((c) => link(c).me), agents: free.filter((c) => !link(c).by), asks: free.filter((c) => link(c).by && !trusted(board, c)) };
}
/** How far what agents think up starts without the person: `deep`, blocks that came up in such blocks; `open`, how many of one
 *  process can stand there unfinished; `once`, at how many blocks agents are at work while more are started. */
export const LIMITS = { deep: 2, open: 10, once: 4 };
function trusted(board, card) {
  const all = byLink(board), end = over(board); let deep = 0;
  for (let c = card; c && link(c).by && deep <= LIMITS.deep; c = all.get(link(c).by)) deep++;
  return deep <= LIMITS.deep && cardsOf(board).filter((c) => link(c).by && link(c).from === link(card).from && !end(c)).sort((a, b) => link(a).n - link(b).n).indexOf(card) < LIMITS.open;
}
/** What agents came up with that can start now by itself. */
export const thoughtUp = (board, f = fates(board)) => ready(board, null, f).filter((c) => link(c).by && trusted(board, c));
/** What waits for the person in Review: `good` only for their look, `stuck` for something they have to settle. */
export function waiting(board, busy = () => false) {
  const list = board.lanes[laneOf(board, "review")].cards.filter((c) => link(c).run && !busy(c) && !nextCheck(board, c)), fine = (c) => Boolean(resultOf(c)) && !link(c).stale && link(c).rs !== "held";
  return { good: list.filter(fine), stuck: list.filter((c) => !fine(c)) };
}
/** Is there nothing left that could go on: no agent at work or looking, no step of the person, no choice to make, no questions about a to-do? */
export function still(board, f = fates(board)) {
  const lane = (k) => board.lanes[laneOf(board, k)].cards;
  return !lane("doing").length && !lane("review").some((c) => nextCheck(board, c)) && !lane("todo").some((c) => !f.left(c) && !waits(board, c, f).length && (link(c).me || link(c).chat || f.open(c)));
}
/** A block made by hand that says nothing yet. */
export const blank = (c) => meta(c.text).plain === "New block" && !notes(c) && !subs(c).length;
/** What agents can start on now: to-dos that wait for nothing and hang on no open choice. */
export function ready(board, idea = null, f = fates(board)) {
  const list = board.lanes[laneOf(board, "todo")].cards;
  return list.filter((c) => (!idea || link(c).from === link(idea).id) && !f.left(c) && !f.open(c) && !waits(board, c, f).length && link(c).skip == null && !link(c).me && !link(c).chat).sort((a, b) => link(a).n - link(b).n);
}

export const NODE = { w: 316, h: 54, gapY: 10, gutter: 36, pad: 12, head: 26 };
export const LEAST = 104; // the narrowest a step gets
const TIGHT = 28; // and the gap before it
// Where steps would get narrower than `from`, they become thin, `h` high, and the process goes on in a second line, `turn` below.
export const THIN = { from: 150, least: 116, most: 210, h: 30, turn: 14 };
const SIZE = { start: [12, 12], option: [120, 26], ref: [150, 26], end: [66, 26] };
/** The processes, each from its start to its end: {groups: [{idea, parts, over, x, y}], nodes, lines, width, height}.
 *  Steps go to the right; what can go side by side stands under each other. A node is {type, x, y, w, h, …}: `task` {card, kind,
 *  left}, `gate` and `option` {gate, n} for a choice, `ref` {card} for a card of another process it comes after, `start`, `end`
 *  {done, count}. Lines are {points, state: done | active | waiting | out}, level and upright by turns: they go between the
 *  columns and through the gaps between the rows, never over a node.
 *  In a `room` too narrow for it the steps get narrower, and before they can't be read well they become thin and go on in a
 *  second line, from the left again, or in as many as it takes; the lines join the same steps. */
export function flow(board, shows = () => true, room = Infinity) {
  const { w, h, gapY, gutter, pad, head } = NODE, end_ = over(board), fate = fates(board), kinds = new Map(board.lanes.flatMap((l) => l.cards.map((c) => [c, kindOf(l)]))), all = byLink(board);
  const ideas = board.lanes[laneOf(board, "idea")]?.cards ?? [], used = new Set(ideas), groups = [], nodes = [], lines = [];
  for (const idea of ideas) { const parts = partsOf(board, idea).filter((c) => kinds.get(c) !== "idea"); for (const c of parts) used.add(c); if (parts.length) groups.push({ idea, parts }); }
  const loose = cardsOf(board).filter((c) => !used.has(c)); if (loose.length) groups.push({ idea: null, parts: loose }); // their idea is gone
  for (const g of groups) g.over = g.parts.every((c) => end_(c) || fate.left(c));
  let top = 4, right = 0;
  const out = groups.filter(shows).sort((a, b) => a.over - b.over);
  for (const g of out) {
    const task = new Map(g.parts.map((c) => [link(c).id ?? c, { type: "task", card: c, kind: kinds.get(c), left: fate.left(c), w, h }])), own = [...task.values()], at = (id) => task.get(id), edges = [];
    const state = (x) => (x.type === "task" || x.type === "ref" ? (fate.left(x.card) ? "out" : end_(x.card) ? "done" : ["doing", "review"].includes(kinds.get(x.card)) ? "active" : "waiting") : x.type === "start" ? "done" : x.type === "option" ? (x.gate.picked.includes(x.n) ? "done" : x.gate.picked.length || fate.gone(x.gate) ? "out" : "waiting") : fate.gone(x.gate) ? "out" : x.gate.kind === "and" ? (x.gate.after.every((id) => !all.has(id) || end_(all.get(id)) || fate.left(all.get(id))) ? "done" : "waiting") : x.gate.picked.length ? "done" : "waiting");
    const start = { type: "start" }, last = { type: "end" }, choice = [], refs = new Map();
    const prior = (id) => at(id) ?? (all.has(id) && !end_(all.get(id)) && kinds.get(all.get(id)) !== "idea" ? refs.get(id) ?? refs.set(id, { type: "ref", card: all.get(id), kind: kinds.get(all.get(id)) }).get(id) : null);
    const from = (x, ids) => { for (const y of new Set(ids.map(prior))) if (y && y !== x) edges.push([y, x]); };
    for (const gate of [...(g.idea ? [g.idea] : []), ...g.parts].flatMap(gates)) {
      const node = { type: "gate", gate, left: fate.gone(gate), ...(gate.kind === "and" ? { w: 58, h: 28 } : { w, h }) }, options = (gate.kind === "and" ? [] : gate.options).map((_, n) => ({ type: "option", gate, n }));
      choice.push(node, ...options); from(node, gate.after);
      if (gate.kind === "and") { const mine = own.filter((x) => link(x.card).in === `${gate.id}:0`), ids = mine.map((x) => link(x.card).id); for (const x of mine) if (!link(x.card).after.some((y) => ids.includes(y))) edges.push([node, x]); }
      for (const o of options) { edges.push([node, o]); const mine = own.filter((x) => link(x.card).in === `${gate.id}:${o.n}`), ids = mine.map((x) => link(x.card).id); for (const x of mine) if (!link(x.card).after.some((y) => ids.includes(y))) edges.push([o, x]); }
    }
    for (const x of own) from(x, link(x.card).after);
    const list = [...choice, ...own], into = (x) => edges.filter((e) => e[1] === x).map((e) => e[0]);
    // How far along: one more than the furthest of what comes before it. A circle, written by hand, is cut where it closes.
    const deep = new Map(), cut = new Set(), far = (x, path = new Set()) => { if (deep.has(x)) return deep.get(x); path.add(x); let d = 1; for (const y of into(x)) { if (path.has(y)) { cut.add(edges.find((e) => e[0] === y && e[1] === x)); continue; } if (y.type !== "ref") d = Math.max(d, far(y, path) + 1); else d = Math.max(d, 2); } path.delete(x); deep.set(x, d); return d; };
    list.forEach((x) => far(x));
    for (const x of refs.values()) deep.set(x, Math.max(1, Math.min(...edges.filter((e) => e[0] === x).map((e) => deep.get(e[1]))) - 1));
    let live = edges.filter((e) => !cut.has(e) && deep.get(e[0]) < deep.get(e[1]));
    // A step before a step before is already said by the lines between.
    const from_ = new Map(), before_ = new Map();
    for (const [a, b] of live) (from_.get(b) ?? from_.set(b, new Set()).get(b)).add(a);
    for (const x of [...deep.keys()].sort((a, b) => deep.get(a) - deep.get(b))) { const all_ = new Set(); for (const y of from_.get(x) ?? []) { all_.add(y); for (const z of before_.get(y) ?? []) all_.add(z); } before_.set(x, all_); }
    live = live.filter(([a, b]) => ![...from_.get(b)].some((x) => x !== a && before_.get(x)?.has(a)));
    for (const x of list) if (!live.some((e) => e[1] === x)) live.push([start, x]);
    const fin = Math.max(...deep.values()) + 1; deep.set(start, 0); deep.set(last, fin);
    for (const x of list) if (!live.some((e) => e[0] === x)) live.push([x, last]);
    const everything = [start, ...refs.values(), ...list, last], cols = Array.from({ length: fin + 1 }, (_, d) => everything.filter((x) => deep.get(x) === d)), busy = new Set();
    for (const x of everything) if (!x.w) [x.w, x.h] = SIZE[x.type];
    // Beside what it comes after, or the next free place under that.
    cols.forEach((col, d) => {
      const n = (x) => (x.card ? link(x.card).n : x.type === "option" ? x.n : 0), froms = (x) => live.filter((e) => e[1] === x).map((e) => e[0].row ?? 0), want = new Map(col.map((x) => [x, Math.min(...froms(x), Infinity)])), mean = new Map(col.map((x) => { const l = froms(x); return [x, l.length ? l.reduce((a, y) => a + y, 0) / l.length : Infinity]; }));
      for (const x of [...col].sort((a, b) => (want.get(a) === Infinity) - (want.get(b) === Infinity) || mean.get(a) - mean.get(b) || n(a) - n(b))) { let row = want.get(x) === Infinity ? 0 : want.get(x); while (busy.has(`${d},${row}`)) row++; busy.add(`${d},${row}`); x.row = row; x.col = d; }
    });
    // Too wide: the steps and the gaps between them give way together.
    const over_ = cols.reduce((a, col, d) => a + Math.max(0, ...col.map((x) => x.w)) + (d === 0 ? 26 : gutter), 2 * pad - gutter) - room, full = cols.filter((col) => col.some((x) => x.w === w)).length;
    const give = Math.max(0, Math.min(1, over_ / (full * (w - LEAST) + (cols.length - 2) * (gutter - TIGHT)))) || 0, less = Math.floor(w - give * (w - LEAST)), thin = full > 0 && less < THIN.from, tall = thin ? THIN.h : h, gut = thin ? TIGHT : gutter - give * (gutter - TIGHT), sway = Math.min(1, (gut / 2 - 7.2) / 10);
    // Which columns stand in one line when a step is `q` wide: [[column, …], …].
    const lay = (q) => {
      const all_ = [[]]; let at_ = pad;
      cols.forEach((col, d) => {
        const own_ = Math.max(0, ...col.map((x) => (x.w === w ? q : Math.min(x.w, q))));
        if (thin && d > 1 && at_ + own_ + (d === fin ? pad : gut) > room) { all_.push([]); at_ = pad + 26; } // on below: the line comes in at the left
        all_.at(-1).push(d); at_ += own_ + (d === 0 ? 26 : gut);
      });
      return all_;
    };
    // As few lines as can be read, and in those the widest steps.
    let q = less;
    if (thin) search: for (let n = 2; n <= cols.length; n++) for (q = THIN.most; q >= THIN.least; q -= 2) if (lay(q).length <= n) break search;
    if (thin) q = Math.max(q, THIN.least);
    const lay_ = lay(q), band = [], xs = [], sizes = [], low = [], tops = []; let far_ = 0, under = top + head;
    for (const x of everything) { if (x.w === w) { x.w = q; if (thin && x.h === h) x.h = tall; } else if (thin) x.w = Math.min(x.w, q); x.thin = thin; x.group = g; }
    lay_.forEach((ds, n) => {
      let x_ = n ? pad + 26 : pad; const at_ = ds.flatMap((d) => cols[d].map((x) => x.row));
      for (const d of ds) { band[d] = n; xs[d] = x_; sizes[d] = Math.max(0, ...cols[d].map((x) => x.w)); x_ += sizes[d] + (d === 0 ? 26 : gut); far_ = Math.max(far_, d === fin ? x_ - gut : lay_.length > 1 ? x_ - pad : 0); }
      low[n] = Math.min(...at_); tops[n] = under; under += (Math.max(...at_) - low[n] + 1) * (tall + gapY) + THIN.turn;
    });
    under -= THIN.turn;
    const line = (d, row) => tops[band[d]] + (row - low[band[d]]) * (tall + gapY);
    for (const x of everything) { x.x = xs[x.col]; x.y = line(x.col, x.row) + (tall - x.h) / 2; }
    const mid = (x) => x.y + x.h / 2, turn = new Map(), place = (x) => { if (!turn.has(x)) turn.set(x, turn.size); return [0, 5, -5, 10, -10][turn.get(x) % 5]; };
    for (const [a, b] of live) {
      // The upright part stands in the gap before a column, each start's a little apart; what goes to a step in a later line goes there as one.
      const gap = (d) => (d === 1 ? 14 : gut / 2), off = place(band[a.col] === band[b.col] ? a : b) * sway, sa = xs[a.col] + sizes[a.col] + (a.col ? gut : 26) - gap(a.col + 1) + (a.col ? off : 0), sb = xs[b.col] - gap(b.col) + (b.col > 1 ? off : 0), ya = mid(a), beside = everything.find((x) => x.col === b.col - 1 && x.row === b.row), mixed = a.row !== b.row && beside && beside !== a && live.some((e) => e[0] === beside) && !live.some((e) => e[0] === beside && e[1] === b), yb = mid(b) + (mixed ? (a.row < b.row ? -8 : 8) : 0); // not on the line of a node that doesn't lead here
      const open = (row) => { for (let d = a.col + 1; d < b.col; d++) if (busy.has(`${d},${row}`)) return false; return true; };
      const via = b.col === a.col + 1 || open(a.row) ? ya : open(b.row) && !mixed ? yb : line(a.col, a.row) + tall + gapY / 2;
      const between_ = (n) => tops[n] - THIN.turn / 2 + off * 0.5, [ba, bb] = [band[a.col], band[b.col]]; // the way from one line of steps to a later one
      const raw = ba !== bb ? [[a.x + a.w, ya], [sa, ya], [sa, between_(ba + 1)], ...(bb > ba + 1 ? [[8, between_(ba + 1)], [8, between_(bb)]] : []), [sb, between_(bb)], [sb, yb], [b.x, yb]] : b.col === a.col + 1 ? [[a.x + a.w, ya], [sa, ya], [sa, yb], [b.x, yb]] : [[a.x + a.w, ya], [sa, ya], [sa, via], [sb, via], [sb, yb], [b.x, yb]], once = raw.filter((p, i) => !i || p[0] !== raw[i - 1][0] || p[1] !== raw[i - 1][1]);
      const s = b.type === "option" ? state(b) : b.type === "end" || a.type === "start" ? (state(a) === "done" && b.type !== "end" ? (b.left ? "out" : state(b) === "waiting" ? "waiting" : state(b)) : state(a)) : b.left ? "out" : state(a);
      lines.push({ state: s, a, b, ...(a.card && b.card ? { first: a.card, next: b.card } : {}), points: once.filter((p, i) => !i || i === once.length - 1 || !((once[i - 1][0] === p[0] && p[0] === once[i + 1][0]) || (once[i - 1][1] === p[1] && p[1] === once[i + 1][1]))) });
    }
    const counted = g.parts.filter((c) => !fate.left(c)); last.done = g.over; last.count = `${counted.filter(end_).length}/${counted.length}`;
    nodes.push(...everything);
    g.x = pad; g.y = top; g.h = under - top; right = Math.max(right, far_);
    top = under + 10;
  }
  return { groups: out, nodes, lines, width: right + pad, height: top };
}

/** The board as its manager reads it. `state(card)`: {address, agent, now} of its agent or chat. */
export function report(board, { space, machine, folder, auto = false }, state) {
  const out = [`# The board of ${space}`, "", `Folder: ${folder ?? "?"}${machine ? ` on ${machine}` : ""}`, `Auto start: ${auto ? "on, what comes after a finished step begins at once" : "off, the person starts each step"}`], ref = (c) => `@${link(c).id}`, fate = fates(board);
  for (const l of board.lanes) {
    out.push("", `## ${l.title} (${l.cards.length})`);
    for (const c of l.cards) {
      const x = state(c) ?? {}, from = ideaOf(board, c), prior = before(board, c), wait = waits(board, c, fate), near = related(board, c), all = subs(c), text = notes(c).replace(/\s+/g, " ").slice(0, 500);
      out.push("", `### ${meta(c.text).plain}`, `- id: ${ref(c)}`);
      if (from) out.push(`- of the idea: ${meta(from.text).plain} (${ref(from)})`);
      if (kindOf(l) === "idea") { const parts = partsOf(board, c); out.push(parts.length ? `- its to-dos: ${parts.map(ref).join(", ")}` : "- not planned yet"); for (const g of gates(c).filter((x) => x.kind !== "and")) out.push(`- choice @${g.id} (${g.kind === "xor" ? "one of" : "one or more of"}): ${g.question} ${g.options.map((_o, n) => `${labelOf(board, g, n)}${g.picked.includes(n) ? " [taken]" : ""}`).join(" / ")}${g.picked.length ? "" : "; open, the person decides"}`); }
      if (prior.length) out.push(`- after: ${prior.map((p) => `${meta(p.text).plain} (${ref(p)})`).join(", ")}${wait.length ? `; still waits for ${wait.map(ref).join(", ")}` : "; all of it is done"}`);
      const o = fate.of(c); if (o && o.g.kind !== "and") out.push(`- only if "${labelOf(board, o.g, o.n)}" is taken in the choice @${o.g.id}${fate.left(c) ? ": it wasn't, so this is left out" : ""}`);
      if (link(c).me) out.push("- the person does this one, no agent");
      if (link(c).skip != null) out.push(`- an agent said it is no longer needed: ${link(c).skip}`);
      if (link(c).copy) out.push(`- worked on in a copy of its own: ${link(c).copy.at}`);
      if (near.length) out.push(`- related: ${near.map(ref).join(", ")}`);
      if (x.now) out.push(`- ${kindOf(l) === "idea" ? "its questions" : "agent"}: ${x.agent ?? ""} ${x.now}${x.address ? `, address \`${x.address}\`` : ""}`.replace(/  +/g, " "));
      asked(c).forEach((q, i) => out.push(`- asked again (${i + 2}): ${q.text || "something, in its terminal"}`));
      if (resultOf(c)) out.push(`- ${link(c).me ? "the person" : "its agent"} said it did: ${resultOf(c)}`);
      if (kindOf(l) === "review") { const ch = checks(board, c), s = link(c).rs; out.push(`- review: ${s === "on" ? "an agent reviews it now" : s === "ok" ? "an agent found it good" : s === "held" ? "the person has to look" : "none yet"}${ch.me ? "; the person checks it" : "; done without the person when it is good"}`); }
      if (reviewOf(c)) out.push(`- the review said: ${reviewOf(c)}`);
      if (all.length) out.push(`- subtasks: ${all.map((q) => `${q.done ? "[x]" : "[ ]"} ${q.text}`).join("; ")}`);
      if (text) out.push(`- notes: ${text}`);
    }
  }
  return `${out.join("\n")}\n`;
}

// A process is an idea and the to-dos that came of it. One that is all done leaves the board after a while, and so does one
// nothing happened to for long; both go to the archive, a file of the same kind, from where they can come back.
export const FINISHED = 10 * 60_000, OLD = 14 * 86400_000;
const processes = (board) => (board.lanes[laneOf(board, "idea")]?.cards ?? []).map((idea) => ({ idea, parts: partsOf(board, idea).filter((c) => c !== idea) })).filter((p) => p.parts.length);
/** Notes on the cards of processes when something last happened to them: those not as they were in `was`, or without a note. */
export function stamp(board, was, now) {
  const said_ = (b) => { const end = over(b); return new Map(b.lanes.flatMap((l) => l.cards.map((c) => [link(c).id, JSON.stringify([kindOf(l), end(c), c.text, c.body.map((x) => x.replace(/ (?:on|keep)=[^\s>]*/g, ""))])]))); };
  const old = said_(was), new_ = said_(board);
  for (const { idea, parts } of processes(board)) for (const c of [idea, ...parts]) { const { id, on } = link(c); if (!on || old.get(id) !== new_.get(id)) setLink(c, { on: now }); }
}
export const unstamped = (board) => processes(board).some(({ idea, parts }) => [idea, ...parts].some((c) => !link(c).on));
/** The processes to put away: {idea, parts, why: finished | old}. `busy(card)`: its agent is at work, or the card is open. */
export function toArchive(board, now, busy = () => false) {
  const end_ = over(board), fate = fates(board), end = (c) => end_(c) || fate.left(c), all = cardsOf(board);
  return processes(board).flatMap(({ idea, parts }) => {
    const own = [idea, ...parts], ons = own.map((c) => link(c).on), age = now - Math.max(...ons), ids = parts.map((c) => link(c).id);
    if (link(idea).keep || link(idea).chat || ons.includes(0) || own.some(busy)) return [];
    if (parts.every(end) && parts.some(end_)) return age >= FINISHED ? [{ idea, parts, why: "finished" }] : [];
    // Not while something else still waits for one of its to-dos.
    return age >= OLD && !all.some((c) => !own.includes(c) && !end(c) && link(c).after.some((x) => ids.includes(x))) ? [{ idea, parts, why: "old" }] : [];
  });
}
/** Puts copies of a process into another board, each card in its lane; those that are there already stay as they are. */
export function carry(from, id, to, change = {}) {
  const idea = cardsOf(from).find((c) => link(c).id === id); if (!idea) return null;
  const there = new Set(cardsOf(to).map((c) => link(c).id));
  for (const l of from.lanes) for (const c of l.cards) if ((c === idea || link(c).from === id) && !there.has(link(c).id)) { const n = add(to, laneOf(to, kindOf(l)), c.text); n.mark = c.mark; n.body = [...c.body]; setLink(n, change); }
  return idea;
}
/** Takes a process off a board. */
export function drop(board, id) { for (const l of board.lanes) l.cards = l.cards.filter((c) => link(c).id !== id && link(c).from !== id); }

/** The weeks a month shows, from Sunday. */
export function weeks(year, month) {
  const first = new Date(year, month, 1), from = plus(dayOf(first), -first.getDay()), n = Math.ceil((first.getDay() + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, d) => plus(from, w * 7 + d)));
}
export const monthName = (year, month) => `${MONTHS[month]} ${year}`;
