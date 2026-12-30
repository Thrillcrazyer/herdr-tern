// A Tern chat beside a terminal: with the agent that runs in it (else Claude), in the same folder.
import { svg } from "gpui-kit";
import { home, openOverlay, panes, run, spaces, terminals } from "herdr";
import { herd, herdy } from "./herd.js";
import { lookNow, present } from "./present.js";

export const AGENTS = [
  { id: "claude", name: "Claude", icon: "icons/claude.svg", is: /claude/i },
  { id: "codex", name: "Codex", icon: "icons/codex.svg", is: /codex/i },
  { id: "agy", name: "AGY", icon: "icons/antigravity.svg", is: /antigravity|agy/i },
];
export const agentIcon = (a, size) => herd(herdy(a.icon), size);
export const chatIcon = (size) => svg("mods/tern-pane/chat.svg").size(size).flex_none();

const machineOf = (pane) => { const tab = panes().find((x) => x.pane === pane)?.tab; return spaces().find((s) => s.tabs.some((t) => t.id === tab))?.machine ?? null; };
/** The agents to chat with beside a terminal: those installed here. On another computer all of them: a chat there offers to install what is missing. */
export const agentsFor = (pane) => (machineOf(pane) ? AGENTS : present(AGENTS));
export const lookAgents = (cx) => lookNow(cx, AGENTS);

/** The agent a terminal runs, else the first there is. */
export function agentIn(pane) {
  const p = panes().find((x) => x.pane === pane), what = `${p?.app ?? ""} ${p?.program?.key ?? ""}`;
  return AGENTS.find((a) => a.is.test(what)) ?? agentsFor(pane)[0] ?? AGENTS[0];
}

/** Opens it in a pane of its own: to the right, or below a terminal too narrow to halve. */
export function chatBeside(pane, agent = agentIn(pane)) {
  const p = panes().find((x) => x.pane === pane), x = terminals().find((k) => k.address === p?.terminal);
  // It works on the terminal's computer.
  const machine = machineOf(pane), cwd = p?.cwd || (machine ? null : home());
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  run("pane.split", { pane, direction: x?.cols < 76 && x.rows > 28 ? "down" : "right", mod: "tern", props: { view: "chat", agent: agent.id, cwd, ...(machine ? { machine } : {}), key } });
}

export function pickAgent(pane) {
  const n = agentsFor(pane).length;
  if (n) openOverlay({ mod: "tern-pane", kind: "popup", width: 190, height: 17 + 31 * n, props: { pick: pane } });
}
