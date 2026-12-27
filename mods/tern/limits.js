// What an agent's usage windows come to in one line.

/** The window that runs out first: the fullest. One that has started over since it was read is empty again. */
export function nearest(windows, now = Date.now()) {
  const live = (windows ?? []).map((w) => (w.resetsAt && w.resetsAt <= now ? { ...w, used: 0, resetsAt: null } : w));
  return live.reduce((a, b) => (!a || b.used > a.used || (b.used === a.used && !a.resetsAt && b.resetsAt) ? b : a), null);
}

/** `3d 4h`, `2h 05m`, `12m`. */
export function left(ms) {
  const m = Math.max(1, Math.ceil(ms / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24);
  return d ? `${d}d ${h % 24}h` : h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}
