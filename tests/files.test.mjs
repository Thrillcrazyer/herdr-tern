// node --test tests/   (files for a message, going back, names; a stand-in speaks ACP)
import test from "node:test"; import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const home = process.env.HERDR_TERN_HOME = mkdtempSync(join(tmpdir(), "tern-files-")), mod = new URL("../mods/tern/", import.meta.url);
const { Chat, Agent } = await import(new URL("bridge/acp.mjs", mod)), { rank, find, picture, keep, sizeOf, showIn } = await import(new URL("bridge/files.mjs", mod));
// The panel's files import Herdr: only those lines are left out here.
const panel = async (name) => { const to = join(home, name.replace(".js", ".mjs")); writeFileSync(to, readFileSync(new URL(name, mod), "utf8").replace(/^import .*$/gm, "")); return import("file:///" + to.replaceAll("\\", "/")); };
const { mentionAt } = await panel("files.js"), { search, wholeChat } = await panel("find.js");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEklEQVR4nGP4z8DAAMIM/xkYAB3wA/2Z8wVwAAAAAElFTkSuQmCC";
const AGENT = join(home, "agent.mjs");
writeFileSync(AGENT, `import { createInterface } from "node:readline"; let n = 0; const sessionId = "s", out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...m }) + "\\n"), up = (update) => out({ method: "session/update", params: { sessionId, update } });
createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l), r = (result) => out({ id: m.id, result });
  if (m.method === "initialize") r({ agentCapabilities: { promptCapabilities: { image: true }, sessionCapabilities: { title: {}, delete: {} } } });
  else if (m.method === "session/new") r({ sessionId });
  else if (m.method === "session/prompt") { n++; if (n > 1) up({ sessionUpdate: "cursor_update", cursorId: "before:" + n, capabilities: { fork: {}, rewind: {} }, anchor: { type: "agent_message", messageId: "m" + (n - 1), position: "after" } });
    up({ sessionUpdate: "tool_call", toolCallId: "t" + n, title: "Read a.png", status: "completed", content: [{ type: "content", content: { type: "image", mimeType: "image/png", data: "${PNG}" } }] });
    up({ sessionUpdate: "notice", severity: "warning", title: "Careful", description: "Slow" });
    up({ sessionUpdate: "agent_message_chunk", messageId: "m" + n, content: { type: "text", text: m.params.prompt.map((b) => b.type).join() } }); r({ stopReason: "end_turn" }); }
  else if (m.method === "session/rewind" && m.params.cursorId === "before:3") out({ id: m.id, error: { code: -32603, message: "busy" } });
  else r({}); });`);
const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 8000) throw new Error("timeout"); await new Promise((ok) => setTimeout(ok, 15)); } };
const open = []; test.afterEach(() => { for (const c of open.splice(0)) c.close(); Agent.stopAll(); });
const say = async (c, text) => { c.prompt(text); await until(() => c.state === "ready" && c.entries.at(-1).kind === "end" && c.entries.findLast((e) => e.kind === "user").text === text); };

test("@ finds a file by its name, then by its path, then by its letters", async () => {
  assert.deepEqual(rank(["src/chat.js", "chat.md", "docs/chat/old.txt", "src/c-h-a-t.js", "x"], "chat"), ["chat.md", "src/chat.js", "docs/chat/old.txt", "src/c-h-a-t.js"]);
  const dir = join(home, "work"); mkdirSync(join(dir, "node_modules/a"), { recursive: true }); mkdirSync(join(dir, "sub")); writeFileSync(join(dir, "sub/one.txt"), ""); writeFileSync(join(dir, "node_modules/a/one.js"), "");
  assert.deepEqual(await find({ cwd: dir, machine: null }, "one", null), ["sub/one.txt"]);
  assert.deepEqual(mentionAt("see @src/ch", 11), { from: 4, to: 11, words: "src/ch" }); assert.equal(mentionAt("me@home", 7), null); assert.equal(mentionAt("@a b", 4), null);
});
test("pictures: only pictures, kept in Herdr's folder with their size", () => {
  const p = join(home, "a.PNG"); writeFileSync(p, Buffer.from(PNG, "base64")); writeFileSync(join(home, "a.txt"), "");
  assert.equal(picture(join(home, "a.txt")), null); assert.equal(picture(p).mime, "image/png"); assert.deepEqual(sizeOf(Buffer.from(PNG, "base64")), { w: 2, h: 3 });
  assert.equal(keep({ data: PNG, mimeType: "image/png" }), null);
  showIn(home); const k = keep({ data: PNG, mimeType: "image/png" }); assert.ok(existsSync(join(home, k.path))); assert.equal(keep({ data: PNG, mimeType: "text/html" }), null);
});
test("a picture goes out, one comes back, and the chat goes back", async () => {
  showIn(home);
  const c = new Chat({ key: "k", agent: "claude", cwd: home }, () => {}, () => ({ command: process.execPath, args: [AGENT], env: {} })); open.push(c); c.start(); await until(() => c.state === "ready");
  c.attachPicture({ name: "a", uri: "/a.png", mime: "image/png", image: PNG }); assert.equal(c.head().attachments[0].shot.w, 2); assert.equal("image" in c.head().attachments[0], false);
  await say(c, "one"); assert.equal(c.entries.find((e) => e.kind === "assistant").text, "text,image"); assert.equal(c.entries.find((e) => e.kind === "tool").images.length, 1);
  assert.equal(c.entries.find((e) => e.kind === "note").text, "Careful\nSlow");
  await say(c, "two"); await say(c, "three"); const users = c.entries.filter((e) => e.kind === "user"); assert.deepEqual(users.map((e) => e.cursor), [undefined, "before:2", "before:3"]);
  await assert.rejects(c.rewind(users[0].id), /can't go back/); await assert.rejects(c.rewind(users[2].id), /busy/); assert.equal(c.state, "ready"); assert.equal(c.entries.includes(users[2]), true);
  const { rev, epoch } = c; assert.deepEqual(await c.rewind(users[1].id), { text: "two" }); assert.deepEqual(c.entries.filter((e) => e.kind === "user").map((e) => e.text), ["one"]); assert.equal(c.since(rev, epoch).full, true);
  await c.rename("  New   name "); assert.equal(c.title, "New name"); await assert.rejects(c.forget("s"), /is open/); await c.forget("other");
});
test("finding words, and the whole chat as text", () => {
  const all = [{ id: 1, kind: "user", text: "Find the Needle" }, { id: 2, kind: "tool", title: "needle" }, { id: 3, kind: "assistant", text: "a needle\nhere" }];
  assert.deepEqual(search(all, "needle").map((h) => [h.id, h.hit, h.after]), [[3, "needle", " here"], [1, "Needle", ""]]); assert.deepEqual(search(all, " "), []);
  assert.equal(wholeChat(all, "Claude"), "## Me\n\nFind the Needle\n\n## Claude\n\na needle\nhere\n");
});
