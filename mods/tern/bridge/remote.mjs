// Agents on another computer: Herdr knows how to reach it (`hc machine ls`), and the same ACP adapter
// runs there, over ssh or the machine's own command. So its files, commands and past conversations are
// that computer's. The adapter goes to ~/.local/share/herdr-tern/agents there, when the person asks.
import { execFile, spawn } from "node:child_process";

const RUN = { windowsHide: true, timeout: 20_000, maxBuffer: 4 * 1024 * 1024 };
let known = null, at = 0;

/** The computers Herdr has, by name. */
async function machines(hc) {
  if (known && Date.now() - at < 30_000) return known;
  const out = await new Promise((ok, no) => execFile(hc, ["machine", "ls", "--json"], RUN, (e, out) => (e ? no(new Error(`Herdr's computers can't be listed: ${e.message.split("\n")[0]}`)) : ok(out))));
  known = new Map(JSON.parse(out).machines.map((m) => [m.name, m]));
  at = Date.now();
  return known;
}

/** Splits a program and its arguments as Herdr does for `--via`: spaces, and double quotes around them. */
export const words = (line) => [...String(line).matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);

/** A script as one shell line that needs no quoting on the way and leaves stdin alone. */
export const shellLine = (script) => `sh -c "$(echo ${Buffer.from(script).toString("base64")} | base64 -d)"`;

/** The program and arguments that run `script` there. */
export function reach(m, script, { ssh = "ssh", windows = process.platform === "win32" } = {}) {
  const line = shellLine(script);
  if (m.via) {
    if (!windows) return { command: "sh", args: ["-c", `${m.target} '${line}'`], env: {} };
    const [command, ...args] = words(m.target);
    return { command, args: [...args, line], env: {} };
  }
  const port = /^(.+):(\d+)$/.exec(m.target);
  return { command: ssh, args: ["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4", ...(port ? ["-p", port[2]] : []), port ? port[1] : m.target, line], env: {} };
}

// ssh gives a bare PATH: Node 20 or later is looked for where people have it, and the agents beside it.
const FIND = `A="$HOME/.local/share/herdr-tern/agents"
N=""
for n in "$(command -v node)" $(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -rV) "$HOME/.volta/bin/node" "$HOME/.local/bin/node" /usr/local/bin/node /opt/homebrew/bin/node; do
  [ -x "$n" ] || continue
  v=$("$n" -p 'process.versions.node.split(".")[0]' 2>/dev/null)
  [ "\${v:-0}" -ge 20 ] && N="$n" && break
done
[ -n "$N" ] && PATH="$(dirname "$N"):$PATH"
PATH="$PATH:$HOME/.local/bin:$HOME/.npm-global/bin:/usr/local/bin:/opt/homebrew/bin"
export PATH
unset CLAUDECODE CLAUDE_CODE_ENTRYPOINT
`;
export const EXITS = { 91: "node", 92: "adapter", 93: "cli" };

/** Starts the agent there. Its first line says where home is. */
export function startScript(agent, pack) {
  const hello = `printf '{"tern":{"home":"%s"}}\\n' "$HOME"\ncd "$HOME"\n`;
  if (!agent.adapter) return `${FIND}command -v ${agent.cli} >/dev/null || exit 93\n${hello}exec ${agent.cli} acp\n`;
  const [name, version] = pack, dir = `$A/node_modules/${name}`;
  const own = { claude: "CLAUDE_CODE_EXECUTABLE", codex: "CODEX_PATH" }[agent.cli];
  return `${FIND}[ -n "$N" ] || exit 91
grep -q '"version": *"${version}"' "${dir}/package.json" 2>/dev/null || exit 92
C=$(command -v ${agent.cli}) && export ${own}="$C"
${hello}exec "$N" "${dir}/dist/index.js"
`;
}

export function installScript([name, version]) {
  return `${FIND}[ -n "$N" ] || exit 91
mkdir -p "$A" && cd "$A" || exit 1
[ -f package.json ] || echo '{"private":true}' > package.json
npm install --no-fund --no-audit --save-exact ${name}@${version} 2>&1 </dev/null | tail -n 15
grep -q '"version": *"${version}"' "node_modules/${name}/package.json"
`;
}

export async function machineOf(name, hc) {
  if (!hc) throw new Error("hc (Herdr's core) is not on PATH");
  const m = (await machines(hc)).get(name);
  if (!m) { known = null; throw new Error(`Herdr has no computer named ${name}`); }
  return m;
}

/** What an exit of the start script means, for the person. */
export function why(code, { name, cli }, machine) {
  const what = EXITS[code];
  if (what === "node") return { message: `${machine} has no Node.js 20 or later, which ${name} needs there` };
  if (what === "adapter") return { message: `${name} isn't set up for chats on ${machine} yet`, need: "agent" };
  if (code === 255) return { message: `Couldn't reach ${machine}`, more: true }; // ssh's own exit
  if (what === "cli") return { message: `${cli} isn't installed on ${machine}` };
  return null;
}

const running = new Map();
/** Installs one agent's adapter there. */
export function installOn(machine, m, pack, ssh) {
  const id = `${machine} ${pack[0]}`;
  if (!running.has(id)) running.set(id, new Promise((ok, no) => {
    const { command, args } = reach(m, installScript(pack), { ssh });
    const p = spawn(command, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { out = (out + d).slice(-1500); });
    p.on("error", (e) => no(e));
    p.on("exit", (code) => (code === 0 ? ok() : no(new Error(code === 91 ? `${machine} has no Node.js 20 or later` : `npm install failed on ${machine}\n${out.trim()}`))));
  }).finally(() => running.delete(id)));
  return running.get(id);
}

/** A file from there, read by Herdr's core. */
export const fetchFile = (machine, path, hc) => new Promise((ok, no) => execFile(hc, ["exec", "--on", machine, "cat", path], { ...RUN, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, encoding: "buffer" },
  (e, out, err) => (e ? no(new Error(String(err).trim().split("\n").pop() || e.message)) : ok(out))));
