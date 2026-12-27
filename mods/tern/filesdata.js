// What the file tree, the search and the back button work with, without Herdr: runs under `node` too.
export const MOST = 2000, PER_FOLDER = 500;

export const statusArgs = ["status", "--porcelain=v1", "-z", "--no-renames", "--ignored", "--untracked-files=normal", "--", "."];
/** `prefix`: the way from the repository's top to the folder shown. A changed file marks the folders it is in, by "•". */
export function parseMarks(text, prefix = "") {
  const marks = new Map();
  for (const e of text.split("\0")) {
    if (e.length < 4) continue;
    const xy = e.slice(0, 2), whole = e.slice(3).replace(/\/$/, "");
    if (!whole.startsWith(prefix)) continue;
    const path = whole.slice(prefix.length), mark = xy === "!!" ? "ignored" : xy === "??" ? "U" : /U|AA|DD/.test(xy) ? "!" : xy.includes("D") ? "D" : xy.includes("A") ? "A" : "M";
    if (!path) continue;
    marks.set(path, mark);
    if (mark === "ignored") continue;
    for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) { const dir = path.slice(0, at); if (!marks.has(dir)) marks.set(dir, "•"); }
  }
  return marks;
}
/** Git names a folder that is ignored or new as a whole, not what is in it. */
export function markOf(marks, path) {
  if (marks.has(path)) return marks.get(path);
  for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) { const m = marks.get(path.slice(0, at)); if (m === "ignored" || m === "U") return m; }
  return null;
}

export const sorted = (list) => [...list].sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, undefined, { numeric: true }));

/** Why a new name can't be used, or null. */
export const badName = (name) => (!name.trim() || name === "." || name === ".." ? "It needs a name" : /[\\/\0]/.test(name) ? "A name can't have a slash" : null);

// ---- searching: git's own grep, which every computer with git has; outside a repository too

export function grepArgs(words, { repo, exact = false, pattern = false }) {
  return ["grep", "-n", "-I", "-z", "--no-color", pattern ? "-E" : "-F", ...(exact ? [] : ["-i"]), ...(repo ? ["--untracked"] : ["--no-index", "--exclude-standard"]), "-e", words, "--", "."];
}
/** [{path, hits: [{line, text}]}] and how many lines there were; no more than MOST are kept. */
export function parseHits(text) {
  const files = new Map();
  let count = 0;
  for (const l of text.split("\n")) {
    const m = /^([^\0]+)\0(\d+)[\0:](.*)$/s.exec(l);
    if (!m || ++count > MOST) continue;
    if (!files.has(m[1])) files.set(m[1], []);
    files.get(m[1]).push({ line: Number(m[2]), text: m[3].replace(/\r$/, "").slice(0, 2000) });
  }
  return { files: [...files].map(([path, hits]) => ({ path, hits })), count };
}
/** A line around its first match: [before, hit, after], short enough for a row. */
export function around(text, words, { exact = false, pattern = false } = {}) {
  let at = -1, size = 0;
  try {
    const m = new RegExp(pattern ? words : words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), exact ? "" : "i").exec(text);
    if (m) { at = m.index; size = m[0].length; }
  } catch {} // git's patterns and these differ a little: then nothing is lit
  if (at < 0) return [text.trim().slice(0, 200), "", ""];
  const from = Math.max(0, at - 24), before = text.slice(from, at);
  return [from ? `…${before}` : before.trimStart(), text.slice(at, at + size), text.slice(at + size, at + size + 200)];
}

/** Where a line starts in a text, for the cursor. */
export function lineStart(text, line) {
  let at = 0;
  for (let n = 1; n < line; n++) { const next = text.indexOf("\n", at); if (next < 0) break; at = next + 1; }
  return at;
}

// ---- back and forward: the tabs looked at, each with the pane that was in use there

export const newTrail = () => ({ list: [], at: -1, going: null });
export function visit(trail, spot, now = Date.now()) {
  if (!spot?.tab) return;
  // Herdr takes a moment to show the tab that was asked for: until then the old one isn't a new step.
  if (trail.going) { if (spot.tab !== trail.going.tab && now < trail.going.until) return; trail.going = null; }
  const last = trail.list[trail.at];
  if (last?.tab === spot.tab) { last.pane = spot.pane ?? last.pane; return; }
  trail.list = [...trail.list.slice(0, trail.at + 1), { ...spot }].slice(-60);
  trail.at = trail.list.length - 1;
}
/** The next step that way (-1 back, 1 forward) whose tab is still open: its place in the list, or -1. */
export function ahead(trail, way, open) {
  const here = trail.list[trail.at]?.tab;
  for (let i = trail.at + way; i >= 0 && i < trail.list.length; i += way) if (open.has(trail.list[i].tab) && trail.list[i].tab !== here) return i;
  return -1;
}
export function step(trail, way, open, now = Date.now()) {
  const i = ahead(trail, way, open);
  if (i < 0) return null;
  trail.at = i;
  trail.going = { tab: trail.list[i].tab, until: now + 1500 };
  return trail.list[i];
}
