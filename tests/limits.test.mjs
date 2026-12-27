// What the agents say of their limits, and the one line made of it.
import test from "node:test";
import assert from "node:assert/strict";
import { moment, readAgy, readClaude, readCodex, whoClaude, whoCodex } from "../mods/tern/bridge/limits.mjs";
import { brief, named, nearest, resets, worth } from "../mods/tern/limits.js";

const now = new Date(2026, 11, 27, 16, 0).getTime(), at = (...a) => new Date(...a).getTime();

test("Claude's answer: session and weeks, with and without a reset", () => {
  const out = "You are using your subscription\n\nCurrent session: 19% used · 1h 6m of 5h · resets Dec 27, 8pm (Asia/Seoul)\nCurrent week (all models): 14% used · day 6 of 7 · resets Dec 28, 5:30pm (Asia/Seoul)\r\nCurrent week (Fable): 0% used\n\nLast 24h · 1035 requests\n  65%  Start fresh";
  assert.deepEqual(readClaude(out, now), [
    { label: "5 hours", used: 19, resetsAt: at(2026, 11, 27, 20) }, { label: "Week", used: 14, resetsAt: at(2026, 11, 28, 17, 30) }, { label: "Week, Fable", used: 0, resetsAt: null }]);
  assert.deepEqual(readClaude("I can't run /usage for you", now), []);
});
test("a reset next year, tomorrow, at midnight and at noon", () => {
  assert.equal(moment("Jan 2, 5am", now), at(2027, 0, 2, 5));
  assert.equal(moment("3pm", now), at(2026, 11, 28, 15));
  assert.equal(moment("Dec 28 at 12am", now), at(2026, 11, 28, 0));
  assert.equal(moment("Dec 28, 12pm", now), at(2026, 11, 28, 12));
  assert.equal(moment("soon", now), null);
});
test("Codex's and Antigravity's answers", () => {
  assert.deepEqual(readCodex({ rateLimits: { primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1798934404 }, secondary: { usedPercent: 1, windowDurationMins: 10080, resetsAt: null } } }),
    [{ label: "5 hours", used: 3, resetsAt: 1798934404000 }, { label: "Week", used: 1, resetsAt: null }]);
  assert.deepEqual(readCodex(undefined), []);
  const agy = readAgy(JSON.stringify({ command: { data: { groups: [{ name: "Gemini Models", buckets: [{ window: "weekly", remaining_fraction: 0.75, reset_time: "2027-01-02T22:32:52Z" }, { window: "5h" }] }] } } }));
  assert.deepEqual(agy, [{ label: "Gemini Models, week", used: 25, resetsAt: Date.parse("2027-01-02T22:32:52Z") }]);
});
test("the fullest window counts, and one that started over is empty", () => {
  const a = { used: 90, resetsAt: now - 1 }, b = { used: 14, resetsAt: now + 1 };
  assert.equal(nearest([a, b], now).used, 14);
  assert.deepEqual(nearest([a], now), { used: 0, resetsAt: null });
  assert.equal(nearest([], now), null);
  assert.deepEqual([resets(at(2026, 11, 27, 20), now), resets(at(2026, 11, 28, 0, 5), now), resets(at(2027, 0, 3, 9), now)], ["Today 20:00", "Dec 28 00:05", "Jan 3 09:00"]);
  assert.deepEqual(["5 hours", "Week", "Week, Fable", "Gemini Models, week", "Gemini Models, 5 hours", "30 days"].map(brief), ["5h", "Week", "Week", "Week", "5h", "30d"]);
});
test("whose plan it is, and the lines of the card", () => {
  assert.equal(whoClaude('{"loggedIn":true,"email":"a@example.com"}'), "a@example.com");
  assert.deepEqual([whoClaude('{"loggedIn":false}'), whoClaude("Not logged in"), whoCodex(undefined), whoCodex({ account: null })], [null, null, null, null]);
  assert.equal(whoCodex({ account: { type: "chatgpt", email: "b@example.com" } }), "b@example.com");
  assert.deepEqual(["5 hours", "Week", "Week, Fable", "Gemini Models, week", "Claude and GPT models, 5 hours"].map(named), ["5h", "Week", "Week Fable", "Gemini Week", "Claude/GPT 5h"]);
  const a = { used: 0, resetsAt: null }, b = { used: 0, resetsAt: 5 };
  assert.deepEqual([worth([a, b]), worth([a, a]).length, worth(null)], [[b], 1, []]);
});
