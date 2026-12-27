// Antigravity asks for each new folder whether it is trusted, and goes by the exact folder: a copy of the code (copies.js) would
// stop there every time. When the person trusts the folder a copy was made from, the copy is put on Antigravity's own list
// beside it, and is taken off with the copy. Nothing else is trusted, and a list that can't be read stays as it is.
// Claude Code and Codex go by the repository, so they need nothing.
import { exec } from "herdr";

// Runs in node on the computer of the code: <add | drop> <the folder> <its copy>. Only single quotes: it goes through shells.
export const SCRIPT = String.raw`
const f=require('fs'),p=require('path'),[how,from,to]=process.argv.slice(-3).map((x,i)=>i?p.resolve(x):x),file=p.join(require('os').homedir(),'.gemini','antigravity-cli','settings.json');
const low=x=>process.platform==='win32'?p.resolve(x).toLowerCase():p.resolve(x),same=(a,b)=>low(a)===low(b);
let s=null,raw='';try{raw=f.readFileSync(file,'utf8');s=JSON.parse(raw)}catch{}
const list=s&&Array.isArray(s.trustedWorkspaces)&&s.trustedWorkspaces.every(x=>typeof x==='string')?s.trustedWorkspaces:null;
const next=!list||same(from,to)?null:how==='drop'?list.filter(x=>!same(x,to)):list.some(x=>same(x,from))&&!list.some(x=>same(x,to))?[...list,to]:list;
if(next&&next.length!==list.length){const t=file+'.tern-'+process.pid;try{f.writeFileSync(t,JSON.stringify({...s,trustedWorkspaces:next},null,2)+(/\n$/.test(raw)?'\n':''),{mode:f.statSync(file).mode});f.renameSync(t,file)}catch(e){try{f.unlinkSync(t)}catch{}throw e}}
console.log(next&&next.some(x=>same(x,to))?'trusted':'not trusted');`.trim();

const inside = (at, sub) => (sub ? `${at}/${sub}` : at);
async function tell(how, copy, machine) {
  const args = [how, inside(copy.root, copy.sub), inside(copy.at, copy.sub)];
  // On another computer node may only be there for a shell that has read its profile.
  for (const [c, a] of machine ? [["bash", ["-lic", 'exec node -e "$@"', "sh", SCRIPT, ...args]], ["node", ["-e", SCRIPT, ...args]]] : [["node", ["-e", SCRIPT, ...args]]]) {
    try { const r = await exec(c, a, { ...(machine ? { on: machine } : {}), timeout: 20_000 }); if (r.code === 0) return /^trusted$/m.test(r.stdout); } catch {}
  }
  return false; // it asks, then
}
/** Before `agent` starts in a copy: true when it won't ask. */
export const vouch = async (agent, copy, machine = null) => (agent === "agy" && copy ? tell("add", copy, machine) : false);
/** The copy is gone. */
export const forget = (copy, machine = null) => tell("drop", copy, machine);
