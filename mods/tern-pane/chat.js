// A Tern chat beside a terminal: with the agent that runs in it (else Claude), in the same folder.
import { svg } from "gpui-kit";
import { home, openOverlay, panes, run, spaces, terminals } from "herdr";
import { herd, herdy } from "./herd.js";

export const AGENTS = [
  { id: "claude", name: "Claude", icon: "icons/claude.svg", is: /claude/i },
  { id: "codex", name: "Codex", icon: "icons/codex.svg", is: /codex/i },
  { id: "agy", name: "AGY", icon: "icons/antigravity.svg", is: /antigravity|agy/i },
];
export const agentIcon = (a, size) => herd(herdy(a.icon), size);
export const chatIcon = (size) => svg("mods/tern-pane/chat.svg").size(size).flex_none();

/** The agent a terminal runs, else Claude. */
export function agentIn(pane) {
  const p = panes().find((x) => x.pane === pane), what = `${p?.app ?? ""} ${p?.program?.key ?? ""}`;
  return AGENTS.find((a) => a.is.test(what)) ?? AGENTS[0];
}

/** Opens it in a pane of its own: to the right, or below a terminal too narrow to halve. */
export function chatBeside(pane, agent = agentIn(pane)) {
  const p = panes().find((x) => x.pane === pane), x = terminals().find((k) => k.address === p?.terminal);
  // It works on the terminal's computer.
  const machine = spaces().find((s) => s.tabs.some((t) => t.id === p?.tab))?.machine ?? null, cwd = p?.cwd || (machine ? null : home());
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  run("pane.split", { pane, direction: x?.cols < 76 && x.rows > 28 ? "down" : "right", mod: "tern", props: { view: "chat", agent: agent.id, cwd, ...(machine ? { machine } : {}), key } });
}

export const pickAgent = (pane) => openOverlay({ mod: "tern-pane", kind: "popup", width: 190, height: 110, props: { pick: pane } });
