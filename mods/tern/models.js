// The models a to-do's agent can run on: what each agent's own command line offers on the computer of the Space, and the one
// it takes when none is named. A pick is kept on the card as
// `<agent>:<model>#<effort>`; what is left out is the agent's usual one.
import { exec } from "herdr";

// Claude's, only until its command line was asked, or when it can't say: a new model needs no change here. The strongest first.
const NAMES = { fable: "Fable", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };
const BASE = () => ({ claude: { now: "", eff: "", list: Object.entries(NAMES) }, codex: { now: "", eff: "", list: [] }, agy: { now: "", list: [] } });
export const FRESH = 10 * 60_000; // how long a list is good for
const known = new Map(); // computer -> {at, of}

// Runs in node there. Only single quotes: it goes through shells. Each list has the strongest first, as Codex and Antigravity
// give theirs. Claude Code says its models when a session is set up, before anything is asked: that costs nothing. It has those it
// recommends first, so they are put in order by the prices it keeps, and without one for each by the names known here.
export const SCRIPT = String.raw`
const f=require('fs'),p=require('path'),h=require('os').homedir(),c=require('child_process'),e=process.env;
const r=(...a)=>{try{return f.readFileSync(p.join(...a),'utf8')}catch{return ''}},j=s=>{try{return JSON.parse(s)||{}}catch{return {}}};
const x=e.CODEX_HOME||p.join(h,'.codex'),t=r(x,'config.toml').split(/^\s*\[/m)[0],m=/^\s*model\s*=\s*['"]([^'"]+)/m.exec(t),n=/^\s*model_reasoning_effort\s*=\s*['"]([^'"]+)/m.exec(t),s=j(r(e.CLAUDE_CONFIG_DIR||p.join(h,'.claude'),'settings.json'));
let l=[];try{const q=JSON.stringify({type:'control_request',request_id:'1',request:{subtype:'initialize'}});
const o=c.execSync('claude -p --input-format stream-json --output-format stream-json --verbose --safe-mode --no-session-persistence',{input:q+'\n',cwd:require('os').tmpdir(),timeout:12000,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','ignore']});
const w=o.split('\n').map(j).map(y=>((y.response||{}).response||{}).models).find(Array.isArray)||[],g=j(r(e.CLAUDE_CONFIG_DIR||h,'.claude.json')).additionalModelCostsCache||{};
const u=w.filter(y=>y.value&&y.value!=='default'&&!y.overflow),b=y=>(g[y.resolvedModel]||{}).outputTokens,k=['fable','opus','sonnet','haiku'],z=u.every(y=>b(y)>0);
l=u.sort((y,v)=>z?b(v)-b(y):k.indexOf(y.value)-k.indexOf(v.value)).map(y=>[y.value,y.displayName||y.value,y.supportedEffortLevels||[],''])}catch{}
let a='';try{a=c.execSync('agy models',{timeout:20000,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']})}catch{}
console.log(JSON.stringify({claude:{now:e.ANTHROPIC_MODEL||s.model||'',eff:e.CLAUDE_CODE_EFFORT_LEVEL||s.effortLevel||'',list:l},
codex:{now:m?m[1]:'',eff:n?n[1]:'',list:(j(r(x,'models_cache.json')).models||[]).filter(y=>y.visibility==='list').sort((y,v)=>(y.priority||0)-(v.priority||0)).map(y=>[y.slug,y.display_name||y.slug,(y.supported_reasoning_levels||[]).map(z=>z.effort||z),y.default_reasoning_level||''])},
agy:{now:j(r(h,'.gemini','antigravity-cli','settings.json')).model||'',list:a.split(/\r?\n/).map(y=>y.split('\t')).filter(y=>y.length>1).map(y=>[y[0].trim(),y[1].trim()])}}));`.trim();

export const modelsOn = (machine) => known.get(machine ?? "")?.of ?? BASE();

/** Is the first look at them still to come, or under way? Until then an empty list says nothing. */
export const unread = (machine) => !known.get(machine ?? "")?.read;

/** Reads them when that is due. True when something new came. */
export async function readModels(machine) {
  const key = machine ?? "", was = known.get(key);
  if (was && Date.now() - was.at < FRESH) return false;
  known.set(key, { at: Date.now(), of: was?.of ?? BASE(), read: was?.read });
  // On another computer node may only be there for a shell that has read its profile.
  for (const [c, a] of machine ? [["bash", ["-lic", 'exec node -e "$1"', "sh", SCRIPT]], ["node", ["-e", SCRIPT]]] : [["node", ["-e", SCRIPT]]]) {
    try {
      const got = found((await exec(c, a, { ...(machine ? { on: machine } : {}), timeout: 40_000 })).stdout);
      if (got) { known.set(key, { at: Date.now(), of: got, read: true }); return true; }
    } catch {}
  }
  known.get(key).read = true;
  return !was?.read;
}
/** What the script said, whatever a shell printed around it. */
export function found(text) {
  const line = String(text ?? "").split("\n").findLast((l) => l.startsWith('{"claude"'));
  if (!line) return null;
  try { const got = JSON.parse(line), base = BASE(); return { claude: { ...base.claude, now: got.claude.now, eff: got.claude.eff, list: got.claude.list?.length ? got.claude.list : base.claude.list }, codex: got.codex, agy: got.agy }; } catch { return null; }
}

const ID = /^[\w.:/@[\]-]{1,80}$/;
export const isModel = (id) => ID.test(id ?? "");

/** {agent, model, effort} of a card's pick, or of what it ran on; `usual` is the agent without a pick. */
export function split(pick, usual) {
  const at = (pick ?? "").indexOf(":");
  if (at < 0) return { agent: usual, model: "", effort: "", own: false };
  const [, model, effort = ""] = /^(.*?)(?:#([a-z]{1,16}))?$/.exec(pick.slice(at + 1)) ?? [null, ""];
  return { agent: pick.slice(0, at), model, effort, own: true };
}
const LEVELS = ["low", "medium", "high", "xhigh", "max"], IN = /^(.*\S) \((low|medium|high|xhigh|max)\)$/i; // agy has the effort in the model's name
export const effortName = (e) => (e === "xhigh" ? "XHigh" : e.charAt(0).toUpperCase() + e.slice(1));
export const pickOf = (agent, model = "", effort = "") => `${agent}:${model}${effort ? `#${effort}` : ""}`;

/** The effort it runs with when none is picked, "" when that isn't known. */
const usualEffort = (all, agent, model) => (agent === "agy" ? "" : all[agent]?.eff || all[agent]?.list.find(([x]) => x === (model || all[agent].now))?.[3] || "");

/** What stands on a block, {name, effort}: "Opus", "Sonnet 5.6", "GPT-6.3-Astra", "Helium" and "High"; "" for what isn't known. */
export function labelOf(all, agent, id, effort = "") {
  const said = all[agent]?.list.find(([x]) => x === id)?.[1] ?? id ?? "", at = agent === "agy" ? IN.exec(said) : null;
  const bare = (at ? at[1] : said).replace(/\[.*\]$/, "").replace(/^(gemini|claude|anthropic)[ -]/i, ""), eff = effort || at?.[2].toLowerCase() || "";
  if (agent !== "claude" || NAMES[said]) return { name: bare, effort: eff && effortName(eff) };
  const words = bare.replace(/-\d{8}$/, "").split("-"), n = words.filter((w) => /^\d+$/.test(w)).join(".");
  return { name: [...words.filter((w) => !/^\d+$/.test(w)).map((w) => w.charAt(0).toUpperCase() + w.slice(1)), n].filter(Boolean).join(" "), effort: eff && effortName(eff) };
}
export function nameOf(all, agent, id, effort) { const l = labelOf(all, agent, id, effort); return [l.name, l.effort].filter(Boolean).join(" · "); }

/** A pick with what is usual filled in: what it really runs on. */
export const whole = (all, { agent, model, effort }) => ({ agent, model: model || all[agent]?.now || "", effort: effort || usualEffort(all, agent, model) });

/** The models of `agent` for a short question, {pick, name, on}, all of them: one that comes in several efforts once, with the lowest.
 *  The lightest first: each agent lists its strongest first. Antigravity has several makers' models: each maker's stay together. `now` is the pick that holds; it is there too when the agent doesn't list it. */
export function forShort(all, agent, now) {
  const makers = new Map(), kinds = new Map();
  for (const x of all[agent]?.list ?? []) { const maker = agent === "agy" ? x[1].split(" ")[0] : ""; makers.set(maker, [x, ...(makers.get(maker) ?? [])]); }
  for (const [id, said] of [...makers.values()].flat()) {
    const at = agent === "agy" ? IN.exec(said) : null, base = at ? at[1] : id, rank = at ? LEVELS.indexOf(at[2].toLowerCase()) : 0, k = kinds.get(base) ?? { rank: Infinity, ids: [] };
    k.ids.push(id); if (rank < k.rank) { k.rank = rank; k.id = id; } kinds.set(base, k);
  }
  const is = split(now, null), out = [...kinds.values()].map((k) => ({ pick: pickOf(agent, k.id), name: labelOf(all, agent, k.id).name, on: is.agent === agent && k.ids.includes(is.model) }));
  return is.agent === agent && is.model && !out.some((x) => x.on) ? [{ pick: now, name: labelOf(all, agent, is.model).name, on: true }, ...out] : out;
}

/** Who sums up in AI mode when none was picked: the lightest of Claude's. */
export const lightest = (all) => pickOf("claude", all.claude.list.at(-1)[0]);

/** What can be picked for `now`, {agent, model, effort}: `models` and `efforts`, [{pick, name, on}]. The first is the usual one. */
export function choices(all, { agent, model, effort }) {
  const is = all[agent] ?? { now: "", list: [] }, usual = labelOf(all, agent, is.now).name;
  const first = { pick: pickOf(agent, "", agent === "agy" ? "" : effort), name: usual ? `Usual: ${usual}` : "Usual", on: !model };
  if (agent === "agy") {
    const kinds = is.list.map(([id, said]) => { const at = IN.exec(said); return { id, said, base: at ? at[1] : said, eff: at ? at[2].toLowerCase() : "" }; }), find = (x) => kinds.find((k) => k.id === x || k.said === x), cur = find(model || is.now);
    const kin = (base) => kinds.filter((k) => k.base === base).sort((a, b) => LEVELS.indexOf(a.eff) - LEVELS.indexOf(b.eff)), like = (base) => { const l = kin(base); return l.find((k) => k.eff === cur?.eff) ?? l.find((k) => k.eff === "medium") ?? l[0]; };
    const models = [...new Set(kinds.map((k) => k.base))].map((b) => ({ pick: pickOf(agent, like(b).id), name: labelOf(all, agent, b).name, on: Boolean(model) && cur?.base === b }));
    return { models: [first, ...(model && !cur ? [{ pick: pickOf(agent, model), name: nameOf(all, agent, model), on: true }] : []), ...models], efforts: cur?.eff ? kin(cur.base).filter((k) => k.eff).map((k) => ({ pick: pickOf(agent, k.id), name: effortName(k.eff), on: k === cur })) : [] };
  }
  const can = (id) => { const l = is.list.find(([x]) => x === (id || is.now))?.[2]; return l?.length ? l : agent === "codex" ? LEVELS.slice(0, 4) : LEVELS; }, own = usualEffort(all, agent, model);
  const list = [...(model && !is.list.some(([x]) => x === model) ? [[model]] : []), ...is.list];
  return {
    models: [{ ...first, pick: pickOf(agent, "", can("").includes(effort) ? effort : "") }, ...list.map(([id]) => ({ pick: pickOf(agent, id, can(id).includes(effort) ? effort : ""), name: labelOf(all, agent, id).name, on: id === model }))],
    efforts: [{ pick: pickOf(agent, model), name: own ? `Usual: ${effortName(own)}` : "Usual", on: !effort }, ...can(model).map((e) => ({ pick: pickOf(agent, model, e), name: effortName(e), on: e === effort }))],
  };
}

/** The command that starts `agent`; the task comes last. */
export const argvOf = (agent, model, effort = "") => {
  const m = model ? ["--model", model] : [];
  if (agent === "agy") return ["agy", ...m, "--prompt-interactive"];
  return [agent, ...m, ...(!effort ? [] : agent === "codex" ? ["-c", `model_reasoning_effort=${effort}`] : ["--effort", effort])];
};
