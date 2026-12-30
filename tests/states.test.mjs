// How an agent is: at work, waiting, done or idle.
import test from "node:test";
import assert from "node:assert/strict";
import { HOLD, States } from "../mods/tern/states.js";

/** One agent whose time goes on by 10 s with each look, so that what it says is believed. */
function agent(kept) {
  const states = new States(kept);
  let now = 1_000_000;
  const see = (status, more = {}, here = true, after = 10_000) => { now += after; const x = { id: "a", status, ...more }; states.judge([x], here, now); return x; };
  /** The same said twice: the second time it is believed. */
  const end = (status = "idle", more = {}, here = true) => { see(status, more, here); return see(status, more, here); };
  return { states, see, end, now: () => now };
}
const LOOK = { focused: true };

test("a turn that ended unseen is done until someone looks, then idle", () => {
  const a = agent();
  assert.equal(a.see("idle").status, "idle", "nothing was asked yet");
  assert.equal(a.see("working").status, "working");
  const x = a.end();
  assert.deepEqual([x.status, x.unseen, x.took], ["done", true, 10_000]);
  assert.equal(a.see("idle").status, "done", "still");
  assert.deepEqual([a.see("idle", LOOK).status, a.see("idle").status], ["idle", "idle"]);
});

test("a turn that ended before their eyes is idle, also when they leave at once", () => {
  const a = agent();
  a.see("working", LOOK); assert.equal(a.end("idle", LOOK).status, "idle");
  a.see("working", LOOK); a.see("idle", LOOK); assert.equal(a.see("idle").status, "idle");
});

test("the focused pane of a window without the person isn't looked at", () => {
  const a = agent();
  a.see("working", LOOK, false);
  assert.deepEqual([a.end("idle", LOOK, false)].map((x) => [x.status, x.unseen])[0], ["done", true]);
  assert.equal(a.see("idle", LOOK, true).status, "idle", "back at the window");
});

test("a rest between two steps is no end", () => {
  const a = agent();
  a.see("working");
  assert.equal(a.see("idle", {}, true, 100).status, "working"); assert.equal(a.states.settling, true);
  assert.equal(a.see("working", {}, true, HOLD - 200).status, "working");
  assert.equal(a.see("idle", {}, true, 100).status, "working", "counted anew");
  assert.equal(a.see("idle", {}, true, HOLD).status, "done"); assert.equal(a.states.settling, false);
});

test("connecting is no turn, and neither is coming back from a failure", () => {
  const a = agent();
  assert.equal(a.see("working", { starting: true }).status, "working");
  assert.equal(a.end().status, "idle");
  a.see("working"); a.see("blocked", { failed: true }); a.see("working", { starting: true });
  assert.equal(a.end().status, "idle");
});

test("what the person stopped is idle, and what an error ended says so until they look", () => {
  const a = agent();
  a.see("working"); assert.equal(a.end("idle", { ended: "cancelled" }).status, "idle");
  a.see("working"); const x = a.end("idle", { ended: "error" });
  assert.deepEqual([x.status, x.failed, x.unseen], ["blocked", true, false]);
  assert.equal(a.see("idle", { ended: "error", ...LOOK }).status, "idle");
  a.see("working"); assert.equal(a.end("idle", { ended: "end_turn" }).status, "done");
});

test("an agent is at work as long as one it started is", () => {
  const a = agent(), busy = { helpers: [{ status: "done" }, { status: "working" }] }, over = { helpers: [{ status: "done" }, { status: "idle" }] };
  a.see("working", busy);
  assert.equal(a.end("done", busy).status, "working");
  assert.equal(a.end("done", over).status, "done");
  assert.equal(a.see("working", over).status, "working", "one that is done doesn't say it for the others");
});

test("waiting for an answer belongs to the turn", () => {
  const a = agent();
  a.see("working"); assert.equal(a.see("blocked").status, "blocked");
  assert.equal(a.see("working").status, "working");
  assert.equal(a.end().status, "done");
  const b = agent();
  b.see("blocked"); assert.equal(b.end().status, "done");
});

test("Herdr's own done counts, and is over when it was seen on another client", () => {
  const a = agent();
  assert.deepEqual([a.see("done", { since: 5 })].map((x) => [x.status, x.at])[0], ["done", 5]);
  assert.equal(a.see("done", LOOK).status, "idle"); assert.equal(a.see("done").status, "idle", "a machine far away hears of it late");
  a.see("working"); assert.equal(a.end("done").status, "done"); assert.equal(a.see("idle").status, "idle");
  a.see("working"); a.see("done", {}, true, 100); a.see("idle", {}, true, 100); assert.equal(a.see("idle").status, "idle");
});

test("it is kept over a restart, also from the version before", () => {
  const a = agent(); a.see("working"); a.end();
  const b = agent(JSON.parse(JSON.stringify(a.states.all)));
  assert.equal(b.see("idle").status, "done");
  assert.equal(agent({ a: { s: "idle", at: 999_000, done: true } }).see("idle").status, "done");
  assert.equal(b.states.judge([], true, b.now() + 9e8), true); assert.deepEqual(b.states.all, {});
});
