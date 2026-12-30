// How each agent is: working, blocked, done or idle. Herdr and the chats say only what they do now; whether a turn ended, how, and
// whether the person saw it, is judged here, for the Agents list and the Spaces list alike.
//   done    a turn ended by itself, and nobody has looked since. `failed`: it ended with an error instead
//   idle    looked at, stopped by the person, or nothing was asked yet
export const HOLD = 1500; // ms: between two steps an agent may say for a moment that it rests
const KEEP = 864e5, FAILED = new Set(["error", "stopped", "max_tokens", "refusal"]);
const rests = (s) => s === "idle" || s === "done";

export class States {
  /** `kept`: what `all` was when the window closed. */
  constructor(kept = {}) { this.all = kept; this.settling = false; }

  /** Writes status, at, took, failed and unseen on each of `items`: {id, status, since, starting, ended, failed, focused, helpers}.
   *  `here`: the window has the person's eyes; a focused pane in one that hasn't is not looked at. Says whether there is more to keep. */
  judge(items, here, now = Date.now()) {
    const before = JSON.stringify(this.all);
    this.settling = false;
    for (const x of items) this.one(x, here && x.focused, now);
    const ids = new Set(items.map((x) => x.id));
    for (const id of Object.keys(this.all)) if (!ids.has(id) && !(now - this.all[id].at <= KEEP)) delete this.all[id];
    return JSON.stringify(this.all) !== before;
  }

  one(x, looks, now) {
    const said = x.status, me = (this.all[x.id] ??= { s: null, at: x.since ?? now });
    // What it gave to others is its work too: it isn't done before they are.
    let s = rests(said) && (x.helpers ?? []).some((k) => k.status === "working") ? "working" : said;
    // Connecting is no turn, and what broke down doesn't end one when it is back.
    if (x.starting || x.failed) me.from = me.rest = null;
    else if (!rests(s)) { me.from ??= me.s === null ? x.since ?? now : now; me.rest = null; me.saw = false; }
    else if (rests(s) && me.from != null) {
      me.rest ??= now;
      // Before the person's eyes, or seen on another client: Herdr had it as done and took that back.
      if (looks || (me.said === "done" && said === "idle")) me.saw = true;
      if (now - me.rest < HOLD) { s = "working"; this.settling = true; }
      else {
        const seen = me.saw || x.ended === "cancelled";
        Object.assign(me, { done: seen ? null : FAILED.has(x.ended) ? "failed" : "done", looked: seen, took: me.rest - me.from, at: me.rest, s: "idle", from: null, rest: null });
      }
    } else if (rests(s) && me.said === "done" && said === "idle") me.done = null;
    if (!rests(s)) {
      if (me.s !== s) me.at = me.s === null ? x.since ?? now : s === "working" ? me.from ?? now : now;
      Object.assign(me, { s, done: null, looked: false, took: null });
    } else {
      if (looks) Object.assign(me, { done: null, looked: true });
      s = me.done === "failed" ? "blocked" : me.done || (said === "done" && !me.looked) ? "done" : "idle";
      if (me.done === "failed") x.failed = true;
      me.s = "idle";
    }
    me.said = said;
    Object.assign(x, { status: s, at: me.at, took: me.took ?? null, unseen: s === "done" && !looks });
  }
}
