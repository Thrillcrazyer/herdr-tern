import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { away, bring, inside, make, repo } from "../mods/tern/copies.js";

const git = (args) => new Promise((done) => execFile("git", args, { encoding: "utf8" }, (e, stdout, stderr) => done({ code: e ? e.code ?? 1 : 0, stdout, stderr })));
async function place(t, crlf) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "tern copies "))), root = join(dir, "my repo"); mkdirSync(join(root, "sub"), { recursive: true }); t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const put = (at, f, s) => writeFileSync(join(at, f), crlf ? s.replaceAll("\n", "\r\n") : s), get = (at, f) => readFileSync(join(at, f), "utf8").replaceAll("\r\n", "\n");
  await git(["init", "-q", root]); await git(["-C", root, "config", "core.autocrlf", String(Boolean(crlf))]);
  assert.equal(await repo(git, root), null); // no commit yet
  put(root, "a.txt", "1\n2\n3\n4\n5\n6\n7\n8\n9\n"); put(root, "sub/b.txt", "b\n"); put(root, ".gitignore", "secret\n");
  await git(["-C", root, "add", "-A"]); await git(["-C", root, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "one"]);
  return { dir, root, put, get };
}
for (const crlf of [false, true]) test(`side by side: each in a copy, joined in the folder (${crlf ? "CRLF" : "LF"})`, async (t) => {
  const { dir, root, put, get } = await place(t, crlf), head = (await git(["-C", root, "rev-parse", "HEAD"])).stdout;
  put(root, "a.txt", "1 mine\n2\n3\n4\n5\n6\n7\n8\n9\n"); put(root, "new 한글.txt", "not committed\n"); put(root, "secret", "s\n"); await git(["-C", root, "add", "a.txt"]);
  const was = (await git(["-C", root, "status", "--porcelain"])).stdout, r = await repo(git, join(root, "sub")); assert.equal(r.sub, "sub");
  let one = await make(git, r, join(dir, "one"), "todo/one"), two = await make(git, r, join(dir, "two"), "todo/two");
  assert.equal((await git(["-C", root, "status", "--porcelain"])).stdout, was); assert.equal(get(one.at, "a.txt")[2], "m"); assert.equal(get(one.at, "new 한글.txt"), "not committed\n"); assert.ok(!existsSync(join(one.at, "secret"))); assert.equal(inside(one), `${one.at}/sub`);
  put(one.at, "a.txt", get(one.at, "a.txt").replace("5", "5 one")); put(one.at, "one.txt", "1\n"); writeFileSync(join(one.at, "bin"), Buffer.from([0, 1, 2, 255, 13, 10]));
  put(two.at, "a.txt", get(two.at, "a.txt").replace("9", "9 two")); rmSync(join(two.at, "sub/b.txt"));
  let x = await bring(git, one, "One"); assert.deepEqual(x.files.sort(), ["a.txt", "bin", "one.txt"]); one = { ...one, base: x.base };
  x = await bring(git, two, "Two"); assert.deepEqual(x.files.sort(), ["a.txt", "sub/b.txt"]);
  assert.equal(get(root, "a.txt"), "1 mine\n2\n3\n4\n5 one\n6\n7\n8\n9 two\n"); assert.ok(!existsSync(join(root, "sub/b.txt"))); assert.deepEqual([...readFileSync(join(root, "bin"))], [0, 1, 2, 255, 13, 10]); assert.equal((await git(["-C", root, "rev-parse", "HEAD"])).stdout, head);
  if (crlf) assert.ok(readFileSync(join(root, "a.txt"), "utf8").includes("5 one\r\n"));
  // Another round on the same place, and one with nothing new.
  put(one.at, "a.txt", get(one.at, "a.txt").replace("5 one", "5 uno")); x = await bring(git, one, "One"); assert.deepEqual(x.files, ["a.txt"]); one = { ...one, base: x.base }; assert.match(get(root, "a.txt"), /5 uno\n[^]*9 two/); assert.deepEqual((await bring(git, one, "One")).files, []);
});
test("both changed the same place: its agent settles it, and nothing is lost", async (t) => {
  const { dir, root, put, get } = await place(t), r = await repo(git, root), c = await make(git, r, join(dir, "c"), "todo/c");
  put(c.at, "a.txt", get(c.at, "a.txt").replace("5", "5 copy")); put(root, "a.txt", get(root, "a.txt").replace("5", "5 folder"));
  let x = await bring(git, c, "C"); assert.deepEqual(x.conflicts, ["a.txt"]); assert.match(get(root, "a.txt"), /5 folder/); assert.equal(await away(git, { ...c, base: x.base }), false);
  x = await bring(git, { ...c, base: x.base }, "C"); assert.deepEqual(x.conflicts, ["a.txt"]); // not settled yet
  put(c.at, "a.txt", "1\n2\n3\n4\n5 both\n6\n7\n8\n9\n"); put(root, "later.txt", "x\n");
  x = await bring(git, { ...c, base: x.base }, "C"); assert.deepEqual(x.files, ["a.txt"]); assert.match(get(root, "a.txt"), /5 both/); assert.equal(get(root, "later.txt"), "x\n");
  put(c.at, "more.txt", "m\n"); assert.equal(await away(git, { ...c, base: x.base }), false); rmSync(join(c.at, "more.txt"));
  assert.equal(await away(git, { ...c, base: x.base }), true); assert.ok(!existsSync(c.at)); assert.equal((await git(["-C", root, "branch", "--list", "todo/*"])).stdout, "");
});
test("a finished copy goes, also where git writes other line ends than the folder has", async (t) => {
  const { dir, root, put } = await place(t); await git(["-C", root, "config", "core.autocrlf", "true"]); put(root, "a.txt", "1\n2\n");
  const c = await make(git, await repo(git, root), join(dir, "c"), "todo/c"); put(c.at, "one.txt", "1\n"); const x = await bring(git, c, "C"), done = { ...c, base: x.base };
  put(c.at, "late.txt", "l\n"); assert.equal(await away(git, done), false); rmSync(join(c.at, "late.txt")); assert.equal(await away(git, done), true); assert.ok(!existsSync(c.at));
});
