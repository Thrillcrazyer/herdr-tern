// node --test tests/subagents.test.mjs   (the agents an agent starts, and conversations that come back; no agent)
import test from "node:test"; import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
const tmp = mkdtempSync(join(tmpdir(), "tern-agents-")), brain = process.env.HERDR_TERN_AGY_BRAIN = join(tmp, "brain"); process.env.HERDR_TERN_HOME = join(tmp, "data");
mkdirSync(process.env.HERDR_TERN_HOME, { recursive: true });
const { Agent, Chat } = await import("../mods/tern/bridge/acp.mjs");
const spec = (file) => () => ({ command: process.execPath, args: [file], env: {} }), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 200; i++) { if (await f()) return; await sleep(25); } throw new Error(`waited for ${what}`); };
test.after(async () => { Agent.stopAll(); await sleep(300); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); });
const fake = (name, body) => {
  const f = join(tmp, name);
  writeFileSync(f, `import { createInterface } from "node:readline";
const out=(m)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",...m})+"\\n"), up=(sessionId,update)=>out({method:"session/update",params:{sessionId,update}}); let turn;
createInterface({input:process.stdin}).on("line",(l)=>{const m=JSON.parse(l),r=(result)=>out({id:m.id,result}),p=m.params??{};
${body}
if(m.id!=null&&m.method)r({});});`);
  return f;
};

test("an agent's agents: work, permission, answer; the main transcript stays clean", async () => {
  const file = fake("sub.mjs", `if(m.method==="initialize"){if(!p.clientCapabilities.subagents)process.exit(3);return r({agentCapabilities:{loadSession:true}});}
if(m.method==="session/new")return r({sessionId:"main"});
if(m.method==="session/prompt"){turn=m.id;
up("main",{sessionUpdate:"subagent_update",sessionId:"kid",title:"Reader",description:"research",capabilities:{cancel:{}},state:{state:"running"}});
up("main",{sessionUpdate:"session_message",senderSessionId:"main",recipientSessionId:"kid",content:[{type:"text",text:"Read it"}]});
up("kid",{sessionUpdate:"tool_call",toolCallId:"t1",title:"Read a.txt",kind:"read",status:"pending"});
return out({id:900,method:"session/request_permission",params:{sessionId:"kid",toolCall:{toolCallId:"t1"},options:[{optionId:"y",name:"Yes",kind:"allow_once"}]}});}
if(m.id===900){up("kid",{sessionUpdate:"tool_call_update",toolCallId:"t1",status:"completed"});
up("main",{sessionUpdate:"session_message",senderSessionId:"kid",recipientSessionId:"main",content:[{type:"text",text:"hello"}]});
up("main",{sessionUpdate:"subagent_update",sessionId:"kid",state:{state:"idle",stopReason:"end_turn"}});return out({id:turn,result:{stopReason:"end_turn"}});}`);
  const c = new Chat({ key: "a", agent: "claude", cwd: tmp }, () => {}, spec(file));
  await c.start(); assert.equal(c.state, "ready", c.error);
  c.prompt("go"); await until(() => c.permissions.length, "the question");
  assert.equal(c.head().permissions[0].by, "Reader"); assert.equal(c.head().agentsRunning, 1); assert.ok(c.agents.all.get("kid").entry.canStop);
  c.answer(c.permissions[0].id, "y"); await until(() => c.state === "ready", "the end");
  assert.deepEqual(c.entries.map((e) => e.kind), ["user", "agent", "end"]);
  const e = c.entries[1]; assert.deepEqual([e.name, e.type, e.state, e.tools], ["Reader", "research", "done", 1]);
  const d = c.agents.detail("kid"); assert.deepEqual([d.task, d.result, d.entries.length], ["Read it", "hello", 1]);
  c.close();
});

test("a conversation that doesn't open keeps its id; a new one only when asked", async () => {
  const file = fake("lost.mjs", `if(m.method==="initialize")return r({agentCapabilities:{loadSession:true,sessionCapabilities:{list:{}}}});
if(m.method==="session/load")return out({id:m.id,error:{code:-32603,message:"busy"}});
if(m.method==="session/new")return r({sessionId:"fresh"});
if(m.method==="session/list")return r({sessions:[{sessionId:p.cwd?"here":"far",title:"",cwd:"/x"}]});`);
  const saved = [], c = new Chat({ key: "b", agent: "codex", cwd: tmp, sessionId: "old" }, (s) => saved.push(s), spec(file));
  await c.start(); assert.deepEqual([c.state, c.sessionId, c.head().unopened, saved.length], ["failed", "old", true, 0]);
  c.restart(); await until(() => c.state === "failed", "the second try"); assert.equal(c.sessionId, "old");
  await c.switchTo(null); assert.deepEqual([c.state, c.sessionId, c.head().unopened], ["ready", "fresh", false], c.error);
  assert.equal((await c.sessions()).sessions[0].id, "here");
  assert.deepEqual((await c.sessions(null, true)).sessions[0], { id: "far", title: "Untitled", at: null, cwd: "/x" });
  c.close();
});

test("Antigravity's agents are read from its records", () => {
  const main = "00000000-0000-4000-8000-0000000000aa", kid = "00000000-0000-4000-8000-0000000000bb";
  const kids = join(brain, main, ".system_generated", "subagents"), logs = join(brain, kid, ".system_generated", "logs"), log = join(logs, "transcript_full.jsonl");
  mkdirSync(kids, { recursive: true }); mkdirSync(logs, { recursive: true }); writeFileSync(join(kids, `${kid}.json`), "{}");
  const step = (o) => JSON.stringify({ source: "MODEL", ...o }) + "\n";
  writeFileSync(log, step({ step_index: 0, source: "SYSTEM", type: "SYSTEM_MESSAGE", content: "x Do it y" }) + step({ step_index: 1, type: "PLANNER_RESPONSE", tool_calls: [{ name: "run_command", args: { CommandLine: "ls -a" } }] }));
  const c = new Chat({ key: "c", agent: "agy", cwd: tmp, sessionId: main });
  c.update({ sessionUpdate: "tool_call", toolCallId: "i1", name: "invoke_subagent", status: "completed", rawInput: { Prompt: "Do it", Role: "Lister", TypeName: "self" } });
  // Its question comes in the main session's name, after the tool did.
  c.update({ sessionUpdate: "tool_call", toolCallId: "q", title: "ls -a", status: "pending" });
  c.ask({ id: 5, params: { sessionId: main, toolCall: { toolCallId: "q", title: "ls -a" }, options: [] } });
  assert.equal(c.permissions[0].by, "Lister"); assert.deepEqual(c.entries.map((e) => e.kind), ["agent"]);
  appendFileSync(log, step({ step_index: 2, type: "GENERIC", content: "a.txt" }) + step({ step_index: 3, type: "PLANNER_RESPONSE", content: "Done." }));
  c.agents.look(); assert.deepEqual([c.entries[0].state, c.entries[0].tools], ["done", 1]); assert.equal(c.agents.detail("i1").entries[0].output, "a.txt");
  c.agents.reset();
});
