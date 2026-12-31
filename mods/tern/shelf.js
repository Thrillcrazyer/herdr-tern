// The person's own to-dos, without anything drawn: one Markdown list for all Spaces, data/tern/my-todos.md in Herdr's folder. A line is
// `- [ ] text #tag due:2026-12-31`, and `done:2026-12-31` once it is checked. Agents and people may edit it too: what isn't such a line stays.
import { between, compose, meta, plus } from "./todos.js";

export const NEW = "# Todo\n\n";
export const fileOf = (appHome) => `${appHome}/data/tern/my-todos.md`;
const LINE = /^[-*+] \[( |x|X)\](?: (.*))?$/, DONE = /(?:^|\s)done:(\d{4}-\d\d-\d\d)(?=\s|$)/;
const split = (text) => (text ?? NEW).split("\n").map((l) => l.replace(/\r$/, ""));

/** Every to-do, from the top: {key, at, done, day, text, plain, tags, due}. `key` stays when it is checked. */
export function list(text) {
  const seen = new Map(), out = [];
  split(text).forEach((l, at) => {
    const m = LINE.exec(l); if (!m) return;
    const said = m[2] ?? "", day = DONE.exec(said)?.[1] ?? null, own = said.replace(DONE, "").trim(), n = seen.get(own) ?? 0;
    if (!own) return;
    seen.set(own, n + 1);
    out.push({ key: `${own}|${n}`, at, done: m[1] !== " ", day, text: own, ...meta(own) });
  });
  return out;
}

const join = (lines) => { const s = lines.join("\n"); return s.endsWith("\n") ? s : `${s}\n`; };
/** The file with a new to-do over the others, right under the field it was written in. */
export function add(text, said) {
  const lines = split(text), own = said.replace(/\s+/g, " ").trim(); if (!own) return text ?? NEW;
  const first = lines.findIndex((l) => LINE.test(l));
  if (first >= 0) lines.splice(first, 0, `- [ ] ${own}`);
  else { while (lines.length && !lines.at(-1).trim()) lines.pop(); lines.push(...(lines.length ? [""] : []), `- [ ] ${own}`); }
  return join(lines);
}
/** Its line made anew by `how(item)`: a text, or null to take it out with what is indented under it. */
export function edit(text, key, how) {
  const item = list(text).find((x) => x.key === key); if (!item) return text ?? NEW;
  const lines = split(text), line = how(item);
  let n = 1;
  if (line === null) while (/^\s+\S/.test(lines[item.at + n] ?? "")) n++;
  lines.splice(item.at, n, ...(line === null ? [] : [line]));
  return join(lines);
}
export const check = (text, key, on, today) => edit(text, key, (x) => `- [${on ? "x" : " "}] ${x.text}${on ? ` done:${today}` : ""}`);
export const reword = (text, key, said) => edit(text, key, (x) => (said.trim() ? `- [${x.done ? "x" : " "}] ${said.trim()}${x.day ? ` done:${x.day}` : ""}` : null));
export const remove = (text, key) => edit(text, key, () => null);
export const clear = (text) => list(text).filter((x) => x.done).reverse().reduce((all, x) => remove(all, x.key), text);

/** The next day a click gives it: none, today, tomorrow, in a week, none. */
export const nextDue = (due, today) => { const n = due ? between(today, due) : null; return n === null || n < 0 ? today : n === 0 ? plus(today, 1) : n === 1 ? plus(today, 7) : null; };
export const redue = (text, key, due) => { const x = list(text).find((i) => i.key === key); return x ? reword(text, key, compose({ ...x, due })) : text; };
/** As it is typed again: the day as "@2026-12-31". */
export const asTyped = (x) => compose({ ...x, due: null }) + (x.due ? ` @${x.due}` : "");

/** The groups that have something, in order. `stays`: keys just checked, which stand where they were for a moment. */
export function groups(items, today, stays = new Set()) {
  const of = { late: [], today: [], next: [], any: [], done: [] };
  for (const x of items) {
    const n = x.due ? between(today, x.due) : null;
    of[x.done && !stays.has(x.key) ? "done" : n === null ? "any" : n < 0 ? "late" : n === 0 ? "today" : "next"].push(x);
  }
  const by = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.at - b.at);
  of.late.sort(by); of.next.sort(by);
  of.done.sort((a, b) => (b.day ?? "").localeCompare(a.day ?? "") || a.at - b.at);
  return [["late", "Overdue"], ["today", "Today"], ["next", "Upcoming"], ["any", "Anytime"], ["done", "Done"]].map(([id, name]) => ({ id, name, items: of[id] })).filter((g) => g.items.length);
}
/** What the bar in the tab row says of them (tern-tabs/bar.js), which reads no file. */
export function told(items, today) {
  const open = items.filter((x) => !x.done);
  return { open: open.length, dues: open.map((x) => x.due).filter(Boolean), first: (groups(open, today)[0]?.items[0].plain ?? "").slice(0, 120), done: { day: today, n: progress(items, today).done } };
}
/** Of what is on the plate now (late, today, or without a day), how much was done today. */
export function progress(items, today) {
  const done = items.filter((x) => x.done && x.day === today).length, left = items.filter((x) => !x.done && (!x.due || x.due <= today)).length;
  return { done, all: done + left };
}
