// What the bridge needs from npm, in ~/.local/share/herdr-tern: nothing global, nothing in the mod's
// folder. Installed only when the person asks (the launcher's button), at these exact versions.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./acp.mjs";

export const PARTS = {
  agents: { label: "Claude Code · Codex ACP", packages: { "@agentclientprotocol/claude-agent-acp": "0.119.2", "@agentclientprotocol/codex-acp": "2.18.0" } },
  web: { label: "HTML · PDF", packages: {"@mozilla/readability": "0.6.0", "linkedom": "0.18.15", "turndown": "7.2.5", "turndown-plugin-gfm": "1.0.2", "pdfjs-dist": "6.5.438", "@napi-rs/canvas": "1.2.1"} },
  math: { label: "LaTeX math", packages: { "mathjax-full": "3.2.2" } },
};

const version = (part, name) => { try { return JSON.parse(readFileSync(join(DATA, part, "node_modules", name, "package.json"), "utf8")).version; } catch { return null; } };
export const installed = (part) => Object.entries(PARTS[part].packages).every(([name, want]) => version(part, name) === want);
export const needed = () => Object.keys(PARTS).filter((part) => !installed(part)).map((id) => ({ id, label: PARTS[id].label }));

export function need(part) {
  if (!installed(part)) throw Object.assign(new Error(`Install the ${PARTS[part].label} component first`), { need: part });
}

const running = new Map();
export function install(part) {
  if (!Object.hasOwn(PARTS, part)) throw new Error("Unknown part");
  if (!running.has(part)) running.set(part, new Promise((ok, no) => {
    const dir = join(DATA, part), win = process.platform === "win32";
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, "package.json"))) writeFileSync(join(dir, "package.json"), '{"private":true}\n');
    const args = ["install", "--no-fund", "--no-audit", "--save-exact", ...Object.entries(PARTS[part].packages).map(([n, v]) => `${n}@${v}`)];
    // npm is a .cmd on Windows, which needs the shell; every argument is one of the constants above.
    const p = win ? spawn(["npm", ...args].join(" "), { cwd: dir, shell: true, windowsHide: true }) : spawn("npm", args, { cwd: dir });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { out = (out + d).slice(-1500); });
    p.on("error", (e) => no(new Error(`npm: ${e.message}`)));
    p.on("exit", (code) => (code === 0 ? ok() : no(new Error(`npm install failed\n${out.trim()}`))));
  }).finally(() => running.delete(part)));
  return running.get(part);
}
