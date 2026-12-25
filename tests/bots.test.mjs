// node --test tests/   (bots: schedules, memory, sessions, spaces; a stand-in speaks ACP)
import test from "node:test"; import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const tmp = mkdtempSync(join(tmpdir(), "tern-bots-")), logFile = join(tmp, "fake.log"), repo = join(tmp, "repo").replaceAll("\\", "/");
process.env.HERDR_TERN_HOME = join(tmp, "data"); process.env.FAKE_LOG = logFile; writeFileSync(logFile, ""); mkdirSync(repo);
const { Bots, nextRun, toCron } = await import("../mods/tern/bridge/bots.mjs"); const { Agent } = await import("../mods/tern/bridge/acp.mjs");
const spec=()=>({command:process.execPath,args:[fileURLToPath(new URL("fake-bot-agent.mjs",import.meta.url))],env:{}}); const sleep=(m)=>new Promise(r=>setTimeout(r,m));
const log=()=>readFileSync(logFile,"utf8").trim().split("\n").filter(Boolean).map(x=>JSON.parse(x)); const until=async(f,w)=>{for(let i=0;i<200;i++){if(await f())return;await sleep(25);}throw new Error("timeout "+w);};
test.after(()=>Agent.stopAll());
test("when a schedule runs", () => {
const at=(s)=>new Date(s).getTime();
assert.equal(nextRun(toCron("weekdays 09:00"),at("2026-12-26T01:00")),at("2026-12-28T09:00"));
assert.equal(nextRun(toCron("daily 09:00"),at("2026-12-31T09:00")),at("2027-01-01T09:00"));
assert.equal(nextRun(toCron("weekly mon 08:05"),at("2026-12-26T01:00")),at("2026-12-28T08:05"));
assert.equal(nextRun("0 0 29 2 *",at("2026-12-26T01:00")),at("2028-02-29T00:00"));
assert.equal(nextRun("0 0 31 2 *"),null); assert.equal(nextRun(toCron("every 30m"),at("2026-12-26T01:10")),at("2026-12-26T01:30"));
assert.equal(nextRun("0 0 1 * 1",at("2026-12-26T01:00")),at("2026-12-28T00:00"));
for (const bad of ["daily 25:00","nope","* * * *","61 * * * *"]) assert.throws(()=>toCron(bad),undefined,bad);
});
test("a bot: memory, sessions, approvals, schedules, spaces, removal", async () => {
const chats=new Map(); let b=new Bots(chats,spec);
const id=b.edit({name:"Scout",emoji:"🦉",agent:"claude",purpose:"Watch papers"}); const bot=()=>b.list().find(x=>x.id===id);
assert.throws(()=>b.edit({name:"",agent:"claude"})); assert.throws(()=>b.edit({name:"x",agent:"zzz"})); assert.throws(()=>b.schedule({id,when:"*/5 * * * *",prompt:"x"}));
const home=bot().chats[0].key; let c=b.open(home); c.prompt("TAGS go"); await until(()=>c.entries.some(e=>e.kind==="end"),"tags");
assert.equal(c.entries.find(e=>e.kind==="user").text,"TAGS go"); const said=c.entries.find(e=>e.kind==="assistant").text; assert(!said.includes("likes tea")&&said.includes("`<remember>shown</remember>`"),said);
assert(/likes tea/.test(bot().memory)&&!/shown/.test(bot().memory)); assert.equal(bot().automations[0].name,"brief"); assert(bot().automations[0].proposed&&!bot().automations[0].enabled); assert.equal(b.waiting(),false);
c.prompt("again"); await until(()=>c.entries.filter(e=>e.kind==="end").length===2,"2nd"); let pr=log().filter(m=>m.method==="session/prompt").map(m=>m.params.prompt[0].text); assert(pr[0].includes("Watch papers")&&pr[0].endsWith("TAGS go")); assert.equal(pr[1],"again");
// settings carry over, mode only when asked
await c.configure("model","m1"); await c.configure("mode","full");
const [k1,k2]=b.begin(id,"ASKME do",2); assert.equal(bot().chats.length,3); await until(()=>bot().chats.filter(x=>x.state==="blocked").length===2,"asks").catch(e=>{console.log(bot().chats);throw e});
assert.equal(chats.get(k1).config[0].value,"m1"); assert.equal(chats.get(k1).config[1].value,"ask"); assert(pr.length&&log().filter(m=>m.method==="session/prompt").at(-1).params.prompt[0].text.includes("likes tea"));
const setAt=log().findLastIndex(m=>m.method==="session/set_config_option"&&m.params.sessionId===chats.get(k2).sessionId), promptAt=log().findIndex(m=>m.method==="session/prompt"&&m.params.sessionId===chats.get(k2).sessionId); assert(setAt<promptAt);
for (const k of [k1,k2]) chats.get(k).answer(chats.get(k).permissions[0].id,"y"); await until(()=>bot().chats.every(x=>x.state==="ready"),"answered"); assert(bot().chats.find(x=>x.key===k1).unread); b.open(k1); assert(!bot().chats.find(x=>x.key===k1).unread);
// schedules
b.schedule({id,name:"slow",when:"daily 09:00",prompt:"SLOW work"}); const a=bot().automations[1]; assert(a.nextAt>Date.now()&&b.waiting()); b.tick(a.nextAt+1000); assert.equal(bot().automations[1].runs[0].state,"running"); b.ops.bot_run({id,automation:a.id}); assert.equal(bot().automations[1].runs[0].state,"skipped");
await until(()=>bot().automations[1].runs[1].state==="done","run"); const first=chats.get(a.chat).sessionId; assert.equal(bot().chats.filter(x=>x.automation).length,1);
b.ops.bot_run({id,automation:a.id}); await until(()=>bot().automations[1].runs[0].state==="done","run2"); assert.notEqual(chats.get(a.chat).sessionId,first); assert.equal(bot().chats.filter(x=>x.automation).length,1);
bot().automations[1].nextAt=1; b.all.get(id).automations[1].nextAt=1; b.tick(); assert.equal(bot().automations[1].runs[0].state,"done"); assert(bot().automations[1].nextAt>Date.now());
// a new life: history comes back without the note or a second memory
for (const x of chats.values()) x.close(); chats.clear(); b=new Bots(chats,spec); c=b.open(home); await until(()=>c.state==="ready","load"); assert.equal(c.entries.find(e=>e.kind==="user").text,"hello"); assert.equal(c.entries.find(e=>e.kind==="assistant").text,"old"); assert(!/ghost/.test(bot().memory));
c.prompt("later"); await until(()=>c.entries.some(e=>e.kind==="end"),"later"); assert.equal(log().filter(m=>m.method==="session/prompt").at(-1).params.prompt[0].text,"later");
// spaces: told again once, conversations land in them
b.edit({id,name:"Scout",agent:"claude",purpose:"Watch papers",spaces:[{id:"spA",name:"web",folder:repo,role:"frontend"},{id:"vps/spB",name:"api",folder:"/srv",machine:"vps",role:"backend"},{id:"spA"}]}); assert.equal(bot().spaces.length,2);
const last=()=>log().filter(m=>m.method==="session/prompt").at(-1).params.prompt[0].text, ends=()=>c.entries.filter(e=>e.kind==="end").length; let n0=ends(); c.prompt("where"); await until(()=>ends()>n0,"where"); assert(last().includes("Use: backend")&&last().includes("machine vps")); n0=ends(); c.prompt("plain"); await until(()=>ends()>n0,"plain"); assert.equal(last(),"plain");
const ks=b.begin(id,"go",2,null,["spA","vps/spB","zzz"]); assert.equal(ks.length,4); assert(chats.get(ks[0]).cwd.endsWith("repo")&&!chats.get(ks[2]).cwd.startsWith("/srv")); await until(()=>ks.every(k=>chats.get(k).entries.some(e=>e.kind==="end")),"spaces"); assert(log().filter(m=>m.method==="session/prompt").some(m=>m.params.prompt[0].text.includes('This conversation is for "api"'))); assert.throws(()=>b.begin(id,"go",6,null,["spA","vps/spB","x"].concat()) && b.begin(id,"go",7,null,[]) && (()=>{throw 1})());
// another agent: the old home stays as a side chat
b.edit({id,name:"Scout",agent:"codex",purpose:"p"}); assert.equal(bot().chats.filter(x=>x.home).length,1); assert(bot().chats.find(x=>x.key===home)&&!bot().chats.find(x=>x.key===home).home);
b.chat(k1,null,true); assert(!b.has(k1)); assert.throws(()=>b.chat(bot().chats.find(x=>x.home).key,null,true)); b.remove(id); assert.equal(b.list().length,0); assert.equal(new Bots(new Map(),spec).list().length,0);
});
