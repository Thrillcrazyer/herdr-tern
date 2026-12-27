// When a routine runs: as the picker has it ({kind: "now" | "days" | "hourly" | "cron"}), as cron, in
// words, and as said in a sentence ("매일 아침 9시에 …", "… every weekday at 6pm"). No imports: tests run it.
export const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n) => String(n).padStart(2, "0");
export const clock = (p) => `${two(p.h)}:${two(p.m)}`;
export const daily = (h = 9, m = 0, days = [0, 1, 2, 3, 4, 5, 6]) => ({ kind: "days", days, h, m });
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const WORKDAYS = [1, 2, 3, 4, 5];
export const isDaily = (p) => p.kind === "days" && p.days.length === 7;
export const isWeekdays = (p) => p.kind === "days" && same(p.days, WORKDAYS);

export function cronOf(p) {
  if (p.kind === "hourly") return "0 * * * *";
  if (p.kind === "cron") return p.cron.trim();
  if (p.kind !== "days") return null;
  if (!p.days.length) throw new Error("Pick a day");
  return `${p.m} ${p.h} * * ${isDaily(p) ? "*" : isWeekdays(p) ? "1-5" : p.days.join(",")}`;
}

export function planOf(cron) {
  const [m, h, d, mo, w] = String(cron).trim().split(/\s+/), other = { kind: "cron", cron };
  if (d !== "*" || mo !== "*") return other;
  if (m === "0" && h === "*" && w === "*") return { kind: "hourly" };
  if (!/^\d+$/.test(m) || !/^\d+$/.test(h)) return other;
  const days = w === "*" ? [0, 1, 2, 3, 4, 5, 6] : w === "1-5" ? WORKDAYS : /^[0-7](,[0-7])*$/.test(w) ? [...new Set(w.split(",").map((x) => x % 7))].sort() : null;
  return days ? daily(Number(h), Number(m), days) : other;
}

export function spoken(cron) {
  const p = planOf(cron);
  if (p.kind === "hourly") return "Hourly";
  if (p.kind === "cron") { const m = /^\*\/(\d+) \* \* \* \*$/.exec(cron); return m ? `Every ${m[1]} min` : cron; }
  return `${isDaily(p) ? "Daily" : isWeekdays(p) ? "Weekdays" : p.days.map((d) => WEEK[d]).join(", ")} ${clock(p)}`;
}

// ---- from words

const PART = { 새벽: 6, 아침: 9, 오전: 9, 점심: 12, 낮: 12, 오후: 15, 저녁: 18, 밤: 22, morning: 9, noon: 12, afternoon: 15, evening: 18, night: 22 };
const LATE = /^(오후|저녁|밤|낮|점심|pm|evening|night|afternoon)$/;
function hour(part, h, m) {
  h = Number(h); m = Number(m ?? 0);
  if (h > 23 || m > 59) return null;
  if (h === 12 && /^(오전|새벽|밤|am|night)$/.test(part ?? "")) h = 0;
  else if (h < 12 && LATE.test(part ?? "") && !(part === "밤" && h < 5) && !(/^(점심|낮)$/.test(part) && h > 6)) h += 12;
  return { h, m };
}

/** "9", "09:30", "3pm", "오후 3시 반"; null when it isn't a time. */
export function timeOf(text) {
  const s = String(text ?? "").trim().toLowerCase();
  let m;
  if ((m = /^(오전|오후|아침|점심|저녁|밤|새벽|낮)?\s*(\d{1,2})시(?:\s*(?:(\d{1,2})분|(반)))?$/.exec(s))) return hour(m[1], m[2], m[4] ? 30 : m[3]);
  if ((m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(s))) return hour(m[3], m[1], m[2]);
  return Object.hasOwn(PART, s) ? { h: PART[s], m: 0 } : null;
}

const KO_DAY = "일월화수목금토", EN_DAY = "sun|mon|tue|wed|thu|fri|sat";
const KO = new RegExp(`(?:^|\\s)(매일|날마다|평일|주말|매주\\s*([${KO_DAY}])(?:요일)?)(?:마다|에)?\\s*((?:새벽|아침|오전|점심|낮|오후|저녁|밤)?\\s*\\d{1,2}(?:시(?:\\s*(?:\\d{1,2}분|반))?|:\\d{2})|새벽|아침|오전|점심|오후|저녁|밤)(?:마다|에)?(?=\\s|,|$)`);
const EN = new RegExp(`(?:^|\\s)(?:(every\\s*day|daily|(?:every\\s+)?weekdays?|every\\s+(${EN_DAY})[a-z]*)\\s+(?:at\\s+)?(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?|morning|noon|evening|night)|every\\s+(morning|afternoon|evening|night)(?:\\s+at\\s+(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?))?)(?=\\s|,|\\.|$)`, "i");

/** The time a sentence names and what is left of it; null when it names none. Days alone don't count ("매일 쓰는 …"). */
export function heard(text) {
  const s = String(text ?? "");
  let m = /(?:^|\s)(매시간|매\s?시\s?정각에?|hourly|every hour)(?=\s|,|\.|$)/i.exec(s), plan = m && { kind: "hourly" };
  if (!plan && (m = KO.exec(s))) {
    const t = timeOf(m[3].replace(/^(\S*?)\s+(?=\d)/, "$1 ")) ?? timeOf(m[3].replace(/^\D+/, "")), days = m[2] ? [KO_DAY.indexOf(m[2])] : m[1] === "평일" ? WORKDAYS : m[1] === "주말" ? [0, 6] : undefined;
    plan = t && daily(t.h, t.m, days);
  }
  if (!plan && (m = EN.exec(s))) {
    const part = m[4]?.toLowerCase(), t = part ? (m[5] ? timeOf(/[ap]m/i.test(m[5]) || !LATE.test(part) ? m[5] : `${m[5].trim()}pm`) : timeOf(part)) : timeOf(m[3]);
    const days = m[2] ? [EN_DAY.split("|").indexOf(m[2].toLowerCase())] : /week/i.test(m[1] ?? "") ? WORKDAYS : undefined;
    plan = t && daily(t.h, t.m, days);
  }
  if (!plan) return null;
  return { plan, rest: `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length).replace(/^\s*[,.]/, "")}`.replace(/[ \t]+/g, " ").trim() };
}
