// node --test tests/activity.test.mjs   (schedules, goals, mods and the swarm board; no agent)
import test from "node:test"; import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const brain = process.env.HERDR_TERN_BRAIN = mkdtempSync(join(tmpdir(), "tern-brain-"));
const { Activity, agySchedules, cronNext, cronText, wordsTime } = await import(new URL("../mods/tern/bridge/activity.mjs", import.meta.url));
const chat = (agent, sessionId = "x") => ({ agent, sessionId, rev: 1, waiters: new Set([1]), touch() { this.rev++; } });
test.after(() => rmSync(brain, { recursive: true, force: true }));

test("cron: the next time and the words", () => {
  const at = (s) => new Date(s).getTime(), from = at("2026-12-26T01:30:00");
  for (const [c, want] of [["17 3 * * *", "2026-12-26T03:17:00"], ["*/5 * * * *", "2026-12-26T01:35:00"], ["0 9 * * 1-5", "2026-12-28T09:00:00"], ["30 1 * * *", "2026-12-27T01:30:00"], ["0 0 13 * 5", "2027-01-01T00:00:00"], ["0 9 * * 7", "2026-12-27T09:00:00"], ["0 0 29 2 *", null], ["*/0 * * * *", null], ["bad", null]]) assert.equal(cronNext(c, from), want && at(want), c);
  for (const [c, want] of [["17 3 * * *", "Daily 03:17"], ["*/5 * * * *", "Every 5 min"], ["0 9 * * 1,3", "Mon, Wed 09:00"], ["1,2 3 * * *", "1,2 3 * * *"]]) assert.equal(cronText(c), want);
});

test("Claude's schedules come and go with its tools' answers", () => {
  const a = new Activity(chat("claude")), say = (toolName, toolResponse, rawInput) => a.tool({ toolCallId: "t", rawInput, _meta: { claudeCode: { toolName, toolResponse } } });
  say("CronCreate", undefined, { cron: "17 3 * * *", prompt: "hi" }); say("CronCreate", { id: "a", recurring: true, nextFireAt: Date.now() + 9e6 });
  assert.deepEqual(a.snapshot().schedules.map((s) => [s.id, s.prompt, s.when, s.once]), [["a", "hi", "Daily 03:17", false]]); assert.ok(a.keeps());
  say("CronDelete", { id: "a" }); assert.equal(a.snapshot().schedules.length, 0); assert.ok(!a.keeps());
});

test("a conversation read again: schedules from the answers' words", () => {
  const near = (s, now) => wordsTime(s, new Date(now).getTime());
  assert.equal(near("Jan 2 3:47am", "2026-12-26T00:00:00"), new Date("2027-01-02T03:47:00").getTime()); assert.equal(near("Dec 30 12:05pm", "2027-01-02T00:00:00"), new Date("2026-12-30T12:05:00").getTime()); assert.equal(near("soon", "2026-12-26"), null);
  const a = new Activity(chat("claude")), say = (id, toolName, rawInput, rawOutput) => { a.tool({ toolCallId: id, rawInput, _meta: { claudeCode: { toolName } } }); a.tool({ toolCallId: id, status: "completed", rawOutput, _meta: { claudeCode: { toolName } } }); };
  const word = (ms) => { const d = new Date(ms), h = d.getHours(); return `${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()} ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };
  say("1", "CronCreate", { cron: "17 3 * * *", prompt: "p" }, `Scheduled recurring job aa11 (Every day at 3:17 AM). Next run: ${word(Date.now() + 36e5)}. Auto-expires after 30 days.`);
  say("2", "CronCreate", { cron: "1 1 1 1 *", prompt: "gone", recurring: false }, `Scheduled one-shot task bb22 (1 1 1 1 *). Next run: ${word(Date.now() - 2 * 864e5)}. It will fire once.`);
  say("3", "CronCreate", { cron: "1 1 1 1 *", prompt: "old" }, `Scheduled recurring job cc33 (x). Next run: ${word(Date.now() - 60 * 864e5)}. Auto-expires after 30 days.`);
  assert.deepEqual(a.snapshot().schedules.map((s) => s.id), ["aa11"]); say("4", "CronDelete", { id: "aa11" }, "Cancelled job aa11."); assert.equal(a.snapshot().schedules.length, 0);
});

test("Antigravity's timers: set, killed, run out, or from an earlier process", () => {
  const set = Date.parse("2026-12-26T00:00:00Z"), line = (o) => JSON.stringify(o);
  const lines = [line({ step_index: 1, type: "PLANNER_RESPONSE", tool_calls: [{ name: "schedule", args: { DurationSeconds: "2400", Prompt: "\"ping\"" } }] }), line({ step_index: 2, type: "GENERIC", status: "DONE", created_at: "2026-12-26T00:00:00Z" })];
  assert.deepEqual(agySchedules(lines, 0, set + 1000).map((s) => [s.id, s.prompt, s.next]), [["task-2", "ping", set + 2400_000]]);
  assert.equal(agySchedules(lines, 0, set + 2500_000).length, 0); assert.equal(agySchedules(lines, set + 1, set + 1000).length, 0);
  const kill = [line({ step_index: 3, type: "PLANNER_RESPONSE", tool_calls: [{ name: "manage_task", args: { Action: "\"kill\"", TaskId: "\"c/task-2\"" } }] }), line({ step_index: 4, type: "GENERIC", status: "DONE" })];
  assert.equal(agySchedules([...lines, ...kill], 0, set + 1000).length, 0);
});

test("a goal lasts until its turn ends and the talk goes on; mods say and take back", () => {
  const a = new Activity(chat("claude"));
  a.sent("/goal X y"); assert.equal(a.goal.status, "active"); a.ended(); assert.equal(a.goal.status, "ended"); a.sent("hi"); assert.equal(a.goal, null);
  a.heard({ type: "system", subtype: "ui_status", plugin: "p", text: "S" }); assert.deepEqual(a.snapshot().mods.status, [{ plugin: "p", text: "S" }]);
  a.heard({ type: "system", subtype: "ui_status", plugin: "p" }); assert.equal(a.snapshot().mods.status.length, 0);
});

test("the swarm's files become members and posts", async () => {
  const id = "00000000-0000-4000-8000-000000000001", bob = "00000000-0000-4000-8000-000000000002";
  const dir = join(brain, id, ".system_generated", "swarm"), logs = join(brain, bob, ".system_generated", "logs"); mkdirSync(dir, { recursive: true }); mkdirSync(logs, { recursive: true });
  writeFileSync(join(dir, "members.json"), JSON.stringify({ title: "T", members: { bob: { conversation_id: bob, last_read_seq: 1 }, old: { killed: true } } }));
  writeFileSync(join(dir, "board.jsonl"), '{"seq":1,"agent":"bob","text":"a","time":"2026-12-26 01:00:00"}\n{"seq":2,"agent":"bob","text":"b"}\n{"seq":3,"agent":"bo');
  const step = (o) => JSON.stringify({ step_index: 0, status: "DONE", ...o }) + "\n", plan = (name, args) => step({ type: "PLANNER_RESPONSE", tool_calls: [{ name, args }] });
  writeFileSync(join(logs, "transcript.jsonl"), plan("edit_file", { TargetFile: "\"C:/x/a.ts\"" }));
  const a = new Activity(chat("agy", id)); await a.look();
  assert.deepEqual(a.swarm.members.map((m) => [m.name, m.state, m.activity, m.unread, m.posts]), [["bob", "working", "Editing a.ts", 1, 2], ["old", "killed", "", 2, 0]]); assert.equal(a.swarm.total, 2);
  writeFileSync(join(logs, "transcript.jsonl"), plan("swarm_wait", {}) + step({ type: "GENERIC" })); await a.look(); assert.equal(a.swarm.members[0].state, "waiting");
});
