// Agents on another computer: Herdr knows how to reach it (`hc machine ls`), and the same ACP adapter
// runs there, over ssh or the machine's own command. So its files, commands and past conversations are
// that computer's. What is missing there (the agent, its adapter, Node) is installed when the person asks.
import { execFile } from "node:child_process";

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

/** The same for Windows, where cmd leaves $(…) as it is: Git's sh unpacks the script and runs it itself. */
const windowsLine = (script) => `sh -c "IFS=; set -f; eval $(echo ${Buffer.from("unset IFS; set +f\n" + script).toString("base64")} | base64 -d)"`;

const systems = new Map();
/** Whether a computer runs Windows: only there does Herdr's core find cmd. Asked once. */
async function isWindows(m, hc) {
  if (!systems.has(m.id)) {
    const found = await new Promise((ok) => execFile(hc, ["exec", "--on", m.name, "cmd", "/c", "ver"], RUN, (e, out, err) => ok(!e ? /Windows/i.test(out) : /program not found/.test(err) ? false : null)));
    if (found === null) return false; // it couldn't be asked: the next start asks again
    systems.set(m.id, found);
  }
  return systems.get(m.id);
}

/** The program and arguments that run `script` there. */
export function reach(m, script, { ssh = "ssh", windows = process.platform === "win32" } = {}) {
  const line = m.windows ? windowsLine(script) : shellLine(script);
  if (m.via) {
    if (!windows) return { command: "sh", args: ["-c", `${m.target} '${line}'`], env: {} };
    const [command, ...args] = words(m.target);
    return { command, args: [...args, line], env: {} };
  }
  const port = /^(.+):(\d+)$/.exec(m.target);
  return { command: ssh, args: ["-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4", ...(port ? ["-p", port[2]] : []), port ? port[1] : m.target, line], env: {} };
}

// ssh gives a bare PATH: Node 20 or later is looked for where people have it, and the agents beside it.
const FIND = `D="$HOME/.local/share/herdr-tern"
A="$D/agents"
N=""
for n in "$(command -v node)" $(ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -rV) "$HOME/.volta/bin/node" "$HOME/.local/bin/node" /usr/local/bin/node /opt/homebrew/bin/node "$D/node/bin/node"; do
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

// Windows keeps saved sign-ins (Credential Manager) from an ssh logon, so Antigravity seems signed out there.
// Herdr's core on that computer runs in the person's own logon: it starts the agent, and a named pipe with a
// random name joins it to this connection. The agent ends when the connection does.
const inline = (js) => `eval(Buffer.from('${Buffer.from(js).toString("base64")}','base64').toString())`;
const HOST = `const net=require("net"),{spawn}=require("child_process"),[pipe,cli]=process.argv.slice(1);
const late=setTimeout(()=>process.exit(1),30000);
const server=net.createServer((s)=>{clearTimeout(late);server.close();
const p=spawn(cli,["acp"],{stdio:["pipe","pipe","inherit"],windowsHide:true});
p.stdin.on("error",()=>{});s.on("error",()=>{});s.pipe(p.stdin);p.stdout.pipe(s);
s.on("close",()=>{p.kill();setTimeout(()=>process.exit(0),500)});
p.on("error",()=>s.destroy());p.on("exit",()=>s.end())});
server.on("error",()=>process.exit(1));server.listen(pipe);`;
const JOIN = `const net=require("net"),{execFile}=require("child_process"),cli=process.argv[1],id=require("crypto").randomBytes(16).toString("hex"),pipe="\\\\.\\pipe\\herdr-tern-"+id;
const fail=(m)=>{console.error(m);process.exit(1)};
execFile("hc",["run","--bg","--name","tern-"+cli+"-"+id.slice(0,6),"--",process.execPath,"-e",${JSON.stringify(inline(HOST))},pipe,cli],{windowsHide:true,timeout:20000},(e,out,err)=>{
if(e)return fail("Herdr's core there couldn't start "+cli+": "+(String(err).trim()||e.message));
const until=Date.now()+15000;
(function join(){const s=net.connect(pipe);let on=false;
s.on("connect",()=>{on=true;process.stdin.pipe(s);s.pipe(process.stdout)});
s.on("error",(x)=>{if(on)return;if(Date.now()>until)fail("Couldn't join "+cli+": "+x.message);setTimeout(join,150)});
s.on("close",()=>{if(on)process.exit(0)})})()});`.replaceAll("\\", "\\\\");

/** Starts the agent there. Its first line says where home is. */
export function startScript(agent, pack, windows = false) {
  // Git's sh on Windows says /c/Users/x; the agents there want C:/Users/x.
  const hello = `printf '{"tern":{"home":"%s"}}\\n' "$(cygpath -m "$HOME" 2>/dev/null || printf %s "$HOME")"\ncd "$HOME"\n`;
  if (!agent.adapter) return `${FIND}command -v ${agent.cli} >/dev/null || exit 93\n${hello}${windows ? `if [ -n "$N" ] && command -v hc >/dev/null; then exec "$N" -e "${inline(JOIN)}" ${agent.cli}; fi\n` : ""}exec ${agent.cli} acp\n`;
  const [name, version] = pack, dir = `$A/node_modules/${name}`;
  const own = { claude: "CLAUDE_CODE_EXECUTABLE", codex: "CODEX_PATH" }[agent.cli];
  return `${FIND}command -v ${agent.cli} >/dev/null || exit 93
[ -n "$N" ] || exit 91
grep -q '"version": *"${version}"' "${dir}/package.json" 2>/dev/null || exit 92
export ${own}="$(command -v ${agent.cli})"
${hello}exec "$N" "${dir}/dist/index.js"
`;
}

// The makers' own installers: no questions, into the person's home, with checksums.
const CLIS = { claude: ["https://claude.ai/install.sh", "bash"], codex: ["https://chatgpt.com/codex/install.sh", "sh"], agy: ["https://antigravity.google/cli/install.sh", "bash"] };
const NODE = "v26.15.1";

/** Installs what the start script would miss, and only that. */
export function installScript(agent, pack) {
  const [url, shell] = CLIS[agent.cli];
  return `${FIND}no() { echo "$*" >&2; exit 1; }
get() { if command -v curl >/dev/null; then curl -fsSL "$1"; else wget -qO- "$1"; fi; }
mkdir -p "$A" || no "Can't write to $D"
if ! command -v ${agent.cli} >/dev/null; then
  get ${url} > "$D/install-cli" && [ -s "$D/install-cli" ] || no "Couldn't download ${agent.name}'s installer"
  CODEX_NON_INTERACTIVE=1 ${shell} "$D/install-cli" </dev/null 2>&1 | tail -n 12
  rm -f "$D/install-cli"
  command -v ${agent.cli} >/dev/null || no "${agent.name}'s installer didn't finish"
fi
` + (pack ? `if [ -z "$N" ]; then
  case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) no "Node.js can't be installed on $(uname -s)" ;; esac
  case "$(uname -m)" in x86_64|amd64) f="node-${NODE}-$os-x64.tar.gz" ;; aarch64|arm64) f="node-${NODE}-$os-arm64.tar.gz" ;; *) no "Node.js can't be installed on $(uname -m)" ;; esac
  get "https://nodejs.org/dist/${NODE}/$f" > "$D/node.tgz" || no "Couldn't download Node.js"
  want=$(get "https://nodejs.org/dist/${NODE}/SHASUMS256.txt" | grep " $f\$" | cut -d" " -f1)
  have=$( (sha256sum "$D/node.tgz" 2>/dev/null || shasum -a 256 "$D/node.tgz") | cut -d" " -f1)
  [ -n "$want" ] && [ "$want" = "$have" ] || no "Node.js didn't arrive whole"
  mkdir -p "$D/node" && tar -xzf "$D/node.tgz" -C "$D/node" --strip-components=1 || no "Node.js couldn't be unpacked"
  rm -f "$D/node.tgz"
  PATH="$D/node/bin:$PATH"
  node --version >/dev/null || no "Node.js doesn't run there"
fi
cd "$A" || exit 1
[ -f package.json ] || echo '{"private":true}' > package.json
grep -q '"version": *"${pack[1]}"' "node_modules/${pack[0]}/package.json" 2>/dev/null || npm install --no-fund --no-audit --save-exact ${pack[0]}@${pack[1]} </dev/null 2>&1 | tail -n 12
grep -q '"version": *"${pack[1]}"' "node_modules/${pack[0]}/package.json" 2>/dev/null || no "The adapter couldn't be installed with npm"
` : "");
}

/** Signing in there, in a terminal: a browser on this computer can't answer Codex there, so it gives a code. */
export const loginThere = ({ cli, login }) => ["sh", "-c", `${FIND}exec ${(cli === "codex" ? [...login, "--device-auth"] : login).join(" ")}`];

export async function machineOf(name, hc) {
  if (!hc) throw new Error("hc (Herdr's core) is not on PATH");
  const m = (await machines(hc)).get(name);
  if (!m) { known = null; throw new Error(`Herdr has no computer named ${name}`); }
  return { ...m, windows: await isWindows(m, hc) };
}

/** What an exit of the start script means, for the person. */
export function why(code, { name }, machine) {
  if (code === 255) return { message: `Couldn't reach ${machine}`, more: true }; // ssh's own exit
  if (!EXITS[code]) return null;
  return { message: EXITS[code] === "cli" ? `${name} isn't on ${machine} yet. Install puts it in your home there, with its maker's installer.` : `${name} is on ${machine}, but a part that connects chats to it is missing.`, need: "agent" };
}

const running = new Map();
/** Installs an agent there, over the connection Herdr has: each new ssh one counts for a firewall. */
export function installOn(machine, agent, pack, hc) {
  const id = `${machine} ${agent.cli}`;
  if (!running.has(id)) running.set(id, new Promise((ok, no) => execFile(hc, ["exec", "--timeout", "600", "--on", machine, "sh", "-c", installScript(agent, pack)], { ...RUN, timeout: 620_000 },
    (e, out, err) => (e ? no(new Error(`${agent.name} couldn't be installed on ${machine}\n${`${out}\n${err}`.trim().split("\n").slice(-6).join("\n") || e.message.split("\n")[0]}`)) : ok()))).finally(() => running.delete(id)));
  return running.get(id);
}

/** An absolute path on either kind of computer: /x, C:\x, C:/x or \\server\x. */
export const isAbsoluteThere = (path) => /^(\/|\\\\|[A-Za-z]:[\\/])/.test(path);

// Windows has no cat. The script goes encoded, so any path (Korean, quotes, spaces) arrives as it is.
const readOnWindows = (path) => ["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(
  "$ProgressPreference='SilentlyContinue'; try { $b=[IO.File]::ReadAllBytes('" + path.replace(/['‘’‚‛]/g, "$&$&") + "'); $o=[Console]::OpenStandardOutput(); $o.Write($b,0,$b.Length); $o.Flush() } catch { [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Error.WriteLine($_.Exception.GetBaseException().Message); exit 1 }", "utf16le").toString("base64")];

/** A file from there, read by Herdr's core. */
export async function fetchFile(machine, path, hc) {
  const read = (argv) => new Promise((ok, no) => execFile(hc, ["exec", "--on", machine, ...argv], { ...RUN, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, encoding: "buffer" },
    (e, out, err) => (e ? no(new Error(String(err).trim().split("\n").pop() || e.message)) : ok(out))));
  try { return await read(["cat", path]); }
  catch (e) {
    if (!e.message.includes("cannot start cat: program not found")) throw e;
    return read(readOnWindows(path));
  }
}
