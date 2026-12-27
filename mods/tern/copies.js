// A to-do that is worked on beside others gets a copy of the code of its own: a git worktree that begins with the folder as it
// is, also what isn't committed. When the person says it is good, what changed there is brought over to the folder, joined with
// what the others changed since. Nothing is committed on the person's branch, and their index stays as it is.
// `git(args)` runs git on the computer of the code: {code, stdout, stderr}.

const ME = ["-c", "user.name=Herdr", "-c", "user.email=herdr@localhost", "-c", "commit.gpgsign=false", "-c", "core.safecrlf=false"];
const PLAIN = ["-c", "diff.noprefix=false", "-c", "diff.mnemonicPrefix=false", "-c", "core.quotePath=false"];

async function ok(git, args) {
  const r = await git(args);
  if (r.code !== 0) throw new Error((r.stderr.trim() || r.stdout.trim() || `git ${args.find((a) => !a.startsWith("-"))} failed`).split("\n").slice(-3).join("\n"));
  return r.stdout.trim();
}
/** The folder as it is, as a commit after `parent`. The copy's own index is used for it and is put back. */
async function snap(git, at, root, parent) {
  const dir = await ok(git, ["-C", at, "rev-parse", "--absolute-git-dir"]), there = ["-C", root, `--git-dir=${dir}`, `--work-tree=${root}`];
  try {
    await ok(git, [...ME, ...there, "add", "-A"]);
    return await ok(git, [...ME, ...there, "commit-tree", await ok(git, [...there, "write-tree"]), "-p", parent, "-m", "The folder as it was"]);
  } finally { await git(["-C", at, "reset", "-q", "--mixed"]); }
}

/** Whether a folder can be copied: {root, sub} of its repository, or null. */
export async function repo(git, folder) {
  try {
    if ((await git(["-C", folder, "rev-parse", "--verify", "-q", "HEAD"])).code !== 0) return null;
    return { root: await ok(git, ["-C", folder, "rev-parse", "--show-toplevel"]), sub: (await ok(git, ["-C", folder, "rev-parse", "--show-prefix"])).replace(/\/$/, "") };
  } catch { return null; }
}

/** Makes the copy: {at, root, sub, branch, base}. */
export async function make(git, { root, sub }, at, branch) {
  await ok(git, ["-C", root, "worktree", "add", "--no-checkout", "-b", branch, at, "HEAD"]);
  try {
    const base = await snap(git, at, root, "HEAD");
    await ok(git, ["-C", at, "reset", "-q", "--hard", base]);
    return { at, root, sub, branch, base };
  } catch (e) { await git(["-C", root, "worktree", "remove", "--force", at]); await git(["-C", root, "branch", "-D", branch]); throw e; }
}
export const inside = (copy) => (copy.sub ? `${copy.at}/${copy.sub}` : copy.at);

/** Brings what the folder has now into a copy whose work goes on: {base, conflicts}, those marked for its agent to settle. */
export async function renew(git, copy) {
  const { at, root } = copy, list = (s) => s.split("\n").filter(Boolean), both = async () => list(await ok(git, [...PLAIN, "-C", at, "diff", "--name-only", "--diff-filter=U"])), open = await both();
  if (open.length) return { base: copy.base, conflicts: open };
  await ok(git, [...ME, "-C", at, "add", "-A"]);
  await ok(git, [...ME, "-C", at, "commit", "-q", "--allow-empty", "--no-verify", "-m", "Before it went on"]);
  const now = await snap(git, at, root, copy.base), r = await git([...ME, "-C", at, "merge", "-q", "--no-edit", "--no-verify", now]);
  if (r.code === 0) return { base: now, conflicts: [] };
  const conflicts = await both(); if (conflicts.length) return { base: now, conflicts };
  await git(["-C", at, "merge", "--abort"]);
  throw new Error(r.stderr.trim() || r.stdout.trim() || "The copy couldn't be brought up to date");
}

/** Writes down on the copy's branch what is in it, so that it can be compared from the folder. Nothing is brought over. */
export async function keep(git, { at }) {
  if ((await git(["-C", at, "ls-files", "--unmerged"])).stdout.trim()) return;
  await ok(git, [...ME, "-C", at, "add", "-A"]);
  await ok(git, [...ME, "-C", at, "commit", "-q", "--allow-empty", "--no-verify", "-m", "As it was made"]);
}

/** Brings over what changed in the copy: {base, files} or, when both changed the same places, {base, conflicts}: they are
 *  marked in the copy then, for its agent to settle; after that it is brought over again. */
export async function bring(git, copy, title) {
  const { at, root } = copy, list = (s) => s.split("\n").filter(Boolean), open = list(await ok(git, [...PLAIN, "-C", at, "diff", "--name-only", "--diff-filter=U"]));
  if (open.length) {
    const marked = await git(["-C", at, "grep", "-l", "--no-index", "-E", "^(<{7}|>{7}) ", "--", ...open]);
    if (marked.code === 0 && marked.stdout.trim()) return { base: copy.base, conflicts: list(marked.stdout.trim()) };
  }
  await ok(git, [...ME, "-C", at, "add", "-A"]);
  await ok(git, [...ME, "-C", at, "commit", "-q", "--allow-empty", "--no-verify", "-m", title]);
  const now = await snap(git, at, root, copy.base), r = await git([...ME, "-C", at, "merge", "-q", "--no-edit", "--no-verify", now]);
  if (r.code !== 0) {
    const both = list(await ok(git, [...PLAIN, "-C", at, "diff", "--name-only", "--diff-filter=U"]));
    if (both.length) return { base: now, conflicts: both };
    await git(["-C", at, "merge", "--abort"]);
    throw new Error(r.stderr.trim() || r.stdout.trim() || "The changes couldn't be joined");
  }
  const files = list(await ok(git, [...PLAIN, "-C", at, "diff", "--name-only", now, "HEAD"]));
  if (files.length) {
    const patch = `${await ok(git, ["-C", at, "rev-parse", "--absolute-git-dir"])}/tern.patch`;
    await ok(git, [...PLAIN, "-C", at, "diff", "--binary", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames", `--output=${patch}`, now, "HEAD"]);
    await ok(git, ["-C", root, "apply", "--whitespace=nowarn", patch]); // all of it or nothing
  }
  return { base: await ok(git, ["-C", at, "rev-parse", "HEAD"]), files };
}

/** Takes a copy away whose work was brought over. One a program still stands in stays. */
export async function away(git, { at, root, branch, base }) {
  const head = await git(["-C", at, "rev-parse", "HEAD"]), open = await git(["-C", at, "ls-files", "--unmerged"]);
  if (head.code !== 0 || head.stdout.trim() !== base || open.code !== 0 || open.stdout.trim()) return false; // something in it wasn't
  // Files that differ only in how git writes their line ends count as changed until they are added again.
  await git([...ME, "-C", at, "add", "-A"]);
  const dirty = await git(["-C", at, "status", "--porcelain"]);
  if (dirty.code !== 0 || dirty.stdout.trim()) return false;
  if ((await git(["-C", root, "worktree", "remove", at])).code !== 0) return false;
  await git(["-C", root, "branch", "-D", branch]);
  return true;
}
