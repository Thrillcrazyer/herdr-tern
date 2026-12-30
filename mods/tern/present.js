// Which agents are installed, so that only those are offered. Herdr says it for each computer (`knownAgents`); what it said is
// kept as a shared value, {computer: {agent: installed}}, so that a menu is right from its first frame. The same file is in tern and tern-pane.
import { checking, knownAgents, setShared, shared } from "herdr";

const KEY = "tern.installed", AGAIN = 20_000; // a check that failed is tried again after this long
const asked = new Map(); // computer -> when
const said = (machine) => { const all = shared(KEY); return (all && typeof all === "object" ? all[machine ?? ""] : null) ?? {}; };

/** False only when Herdr said that it isn't there: one nobody has looked for yet is offered. */
export const isThere = (id, machine = null) => said(machine)[id] !== false;
/** Those of `list` that are installed, and `keep`, one that was picked before, even if it is gone. */
export const present = (list, machine = null, keep = null) => list.filter((a) => a.id === keep || isThere(a.id, machine));
/** `id`, or the first of `list` that is installed when it isn't. */
export const usual = (list, id, machine = null) => (isThere(id, machine) ? id : present(list, machine)[0]?.id ?? id);

/** What Herdr's answer says of `list`: {id: installed}, without those it doesn't know. */
export function read(all, list) {
  const out = {};
  for (const { id } of list) {
    const a = all.find((x) => x.key === (id === "agy" ? "antigravity" : id) || x.run?.[0] === id);
    if (a) out[id] = Boolean(a.installed);
  }
  return out;
}

/** Looks when that is due. True when something changed. */
export async function look(list, machine = null) {
  const key = machine ?? "";
  if (checking() || Date.now() - (asked.get(key) ?? 0) < AGAIN) return false;
  asked.set(key, Date.now());
  try {
    const now = read(await knownAgents({ on: machine }), list);
    if (list.every(({ id }) => said(machine)[id] === now[id])) return false;
    setShared(KEY, { ...(shared(KEY) ?? {}), [key]: now });
    return true;
  } catch { return false; } // what was known stays
}
export const lookNow = (cx, list, machine = null) => cx.spawn(async (cx) => { if (await look(list, machine)) cx.notify(); });
