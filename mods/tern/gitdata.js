// What git is asked and what its answers mean, and where each commit of the graph is drawn. Runs under `node` too.
// A read takes no lock and starts no monitor, so it never gets in the way of a `git` in a terminal.
export const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "--literal-pathspecs"];
export const WORK = "work";

export const statusArgs = ["status", "--porcelain=v2", "--branch", "-z", "--no-renames", "--untracked-files=all"];
export const refsArgs = ["for-each-ref", "--sort=-committerdate", "--format=%(refname)%1f%(objectname)%1f%(*objectname)%1f%(upstream:short)%1f%(upstream:track)", "refs/heads", "refs/remotes", "refs/tags"];
export const logArgs = (count, head) => ["log", "--branches", "--tags", "--remotes", ...(head ? ["HEAD"] : []), "--date-order", `-n${count}`, "--format=%H%x1f%P%x1f%an%x1f%at%x1f%s%x1e"];
/** A commit's own words, then its files. The first parent is what a merge is compared with. */
export const messageArgs = (sha) => ["show", "-s", "--format=%an%x1f%ae%x1f%at%x1f%cn%x1f%P%x1f%B", sha];
const against = (c) => (c.parents[0] ? ["diff-tree", "-r", "--no-renames", c.parents[0], c.sha] : ["diff-tree", "-r", "--root", "--no-commit-id", "--no-renames", c.sha]);
const kind = (args, ...flags) => [args[0], ...flags, ...args.slice(1)];
export const filesArgs = (c) => [kind(against(c), "--name-status", "-z"), kind(against(c), "--numstat", "-z")];
export const diffArgs = (c, file, how = []) => [...kind(against(c), "-p", "--no-color", "--no-ext-diff", ...how), "--", file];

export function parseStatus(text) {
  const out = { branch: null, oid: null, upstream: null, ahead: 0, behind: 0, staged: [], unstaged: [] };
  for (const e of text.split("\0")) {
    if (e.startsWith("# branch.oid ")) out.oid = e.slice(13) === "(initial)" ? null : e.slice(13);
    else if (e.startsWith("# branch.head ")) out.branch = e.slice(14) === "(detached)" ? null : e.slice(14);
    else if (e.startsWith("# branch.upstream ")) out.upstream = e.slice(18);
    else if (e.startsWith("# branch.ab ")) { const m = /\+(\d+) -(\d+)/.exec(e); out.ahead = Number(m?.[1] ?? 0); out.behind = Number(m?.[2] ?? 0); }
    else if (e.startsWith("? ")) out.unstaged.push({ path: e.slice(2), mark: "U" });
    else if (e.startsWith("u ")) out.unstaged.push({ path: e.split(" ").slice(10).join(" "), mark: "!" });
    else if (e.startsWith("1 ")) {
      const path = e.split(" ").slice(8).join(" ");
      if (e[2] !== ".") out.staged.push({ path, mark: e[2] === "T" ? "M" : e[2] });
      if (e[3] !== ".") out.unstaged.push({ path, mark: e[3] === "T" ? "M" : e[3] });
    }
  }
  return out;
}

export function parseRefs(text) {
  const heads = [], remotes = [], tags = [];
  for (const l of text.split("\n")) {
    const [ref, sha, peeled, upstream, track] = l.split("\x1f");
    if (!sha) continue;
    if (ref.startsWith("refs/heads/")) heads.push({ name: ref.slice(11), sha, upstream: upstream || null, ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0), behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0) });
    else if (ref.startsWith("refs/remotes/")) { if (!ref.endsWith("/HEAD")) remotes.push({ name: ref.slice(13), sha }); }
    else tags.push({ name: ref.slice(10), sha: peeled || sha });
  }
  return { heads, remotes, tags };
}

export const parseLog = (text) => text.split("\x1e").map((r) => r.replace(/^\n/, "").split("\x1f")).filter((f) => f.length >= 5)
  .map((f) => ({ sha: f[0], parents: f[1] ? f[1].split(" ") : [], author: f[2], time: Number(f[3]) || 0, subject: f[4] }));

export function parseNumstat(text) {
  const out = new Map();
  for (const e of text.split("\0")) { const [a, d, ...p] = e.split("\t"); if (p.length) out.set(p.join("\t"), { added: Number(a) || 0, removed: Number(d) || 0, binary: a === "-" }); }
  return out;
}

export function parseFiles(names, numbers) {
  const f = names.split("\0"), n = parseNumstat(numbers), out = [];
  for (let i = 0; i + 1 < f.length; i += 2) if (f[i]) out.push({ mark: f[i][0] === "T" ? "M" : f[i][0], path: f[i + 1], ...n.get(f[i + 1]) });
  return out;
}

/** A unified diff as rows: {t: "@" | " " | "+" | "-", s, a, b} with the line's number on each side. */
export function parseDiff(text, most = 3000) {
  const rows = [];
  let a = 0, b = 0, inside = false, binary = false, all = 0;
  for (const l of text.split("\n")) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)/.exec(l);
    if (h) { a = Number(h[1]); b = Number(h[2]); inside = true; rows.push({ t: "@", s: h[3] }); continue; }
    if (l.startsWith("diff --git ")) { inside = false; continue; }
    if (/^(Binary files|GIT binary patch)/.test(l)) binary = true;
    if (!inside || !" +-".includes(l[0] ?? "x")) continue;
    all++;
    if (rows.length < most) rows.push({ t: l[0], s: l.slice(1).replace(/\r$/, ""), a: l[0] === "+" ? null : a, b: l[0] === "-" ? null : b });
    if (l[0] !== "+") a++;
    if (l[0] !== "-") b++;
  }
  return { rows, binary, more: Math.max(0, all - rows.filter((r) => r.t !== "@").length) };
}

/**
 * Lanes: a column waits for the commit its line leads to, and stays where it is until then. Each row is
 * {lane, color, lines: [fromLane, half, toLane, color, dashed]}, half 0: top to the row's middle, 1: middle to
 * bottom, 2: straight through.
 */
export function lanes(commits) {
  const cols = [];
  let next = 0, width = 1;
  const slot = () => { const i = cols.indexOf(null); if (i >= 0) return i; cols.push(null); return cols.length - 1; };
  const rows = commits.map((c) => {
    const lines = [];
    let lane = cols.findIndex((x) => x?.sha === c.sha), color;
    if (lane < 0) { lane = slot(); color = next++; } else color = cols[lane].color;
    cols.forEach((x, i) => {
      if (!x) return;
      if (x.sha === c.sha) { lines.push([i, 0, lane, x.color, x.dashed]); cols[i] = null; } else lines.push([i, 2, i, x.color, x.dashed]);
    });
    c.parents.forEach((sha, n) => {
      let to = cols.findIndex((x) => x?.sha === sha);
      const dashed = c.sha === WORK;
      if (to < 0) { to = n === 0 && !cols[lane] ? lane : slot(); cols[to] = { sha, color: n === 0 ? color : next++, dashed }; }
      lines.push([lane, 1, to, n === 0 ? color : cols[to].color, dashed]);
    });
    while (cols.length && !cols.at(-1)) cols.pop();
    for (const l of lines) width = Math.max(width, l[0] + 1, l[2] + 1);
    return { lane, color, lines };
  });
  return { rows, width };
}

/** The loaded commits no remote branch leads to: not pushed yet. Without a remote there is nothing to say. */
export function unpushed(commits, remotes) {
  if (!remotes.length) return new Set();
  const there = new Set(remotes.map((r) => r.sha)), out = new Set();
  // Children come before their parents, so one pass is enough.
  for (const c of commits) if (there.has(c.sha)) for (const p of c.parents) there.add(p); else out.add(c.sha);
  return out;
}

export function ago(seconds) {
  const s = Math.max(0, Date.now() / 1000 - seconds);
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : s < 86400 * 30 ? `${Math.floor(s / 86400)}d` : s < 86400 * 365 ? `${Math.floor(s / 2592000)}mo` : `${Math.floor(s / 31536000)}y`;
}
export const initials = (name) => { const w = String(name ?? "").replace(/[[(<].*?[\])>]/g, " ").split(/[\s._-]+/).filter(Boolean); return !w.length ? "?" : ([...w[0]][0] + (w.length > 1 ? [...w.at(-1)][0] : [...w[0]][1] ?? "")).toUpperCase(); };
/** Why a branch can't have this name, or null. git has the last word. */
export const badName = (n) => (!n || /^[-/.]|[\s~^:?*[\\\x00-\x1f\x7f]|\.\.|\/\/|@\{|\.lock$|[/.]$/.test(n) ? "That can't be a branch name" : null);
