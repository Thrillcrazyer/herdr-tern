// What an agent's usage windows come to in one line.

/** The window that runs out first: the fullest. One that has started over since it was read is empty again. */
export function nearest(windows, now = Date.now()) {
  const live = (windows ?? []).map((w) => (w.resetsAt && w.resetsAt <= now ? { ...w, used: 0, resetsAt: null } : w));
  return live.reduce((a, b) => (!a || b.used > a.used || (b.used === a.used && !a.resetsAt && b.resetsAt) ? b : a), null);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** When a window starts over, in this computer's time: `Today 20:00`, `Jan 3 09:00`. */
export function resets(at, now = Date.now()) {
  const d = new Date(at), two = (n) => String(n).padStart(2, "0");
  return `${d.toDateString() === new Date(now).toDateString() ? "Today" : `${MONTHS[d.getMonth()]} ${d.getDate()}`} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Which window it is, in a word: `5h`, `Week`, `30d`. */
export const brief = (label) => { const m = /(\d+) (hour|day)/.exec(label); return m ? m[1] + m[2][0] : /week/i.test(label) ? "Week" : label; };
/** The same with what it is for: `Week Fable`, `Gemini 5h`. */
export function named(label) {
  const [a, b] = label.split(", ");
  return !b ? brief(a) : /^(week|\d+ )/i.test(a) ? `${brief(a)} ${b}` : `${a.replace(/ models$/i, "").replace(" and ", "/")} ${brief(b)}`;
}

/** The windows worth a line: one that is untouched and has no end says nothing. */
export const worth = (windows) => { const l = (windows ?? []).filter((w) => w.used > 0 || w.resetsAt); return l.length ? l : (windows ?? []).slice(0, 1); };
