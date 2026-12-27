// Back and forward through the tabs looked at, in every Space.
import { focused, panes, run, spaces } from "herdr";
import { ahead, newTrail, step, visit } from "./filesdata.js";

const trail = newTrail();
const open = () => new Set(spaces().flatMap((s) => s.tabs.map((x) => x.id)));

/** Called at every change by the Agents list, which is always there. */
export function follow() { const f = focused(); if (f?.tab) visit(trail, { tab: f.tab, pane: f.pane }); }

export function canGo() { const all = open(); return { back: ahead(trail, -1, all) >= 0, forward: ahead(trail, 1, all) >= 0 }; }

export function go(way) {
  const spot = step(trail, way, open());
  if (!spot) return;
  if (panes().some((p) => p.pane === spot.pane && p.tab === spot.tab)) run("pane.focus", { pane: spot.pane });
  else run("tab.select", { id: spot.tab });
}
