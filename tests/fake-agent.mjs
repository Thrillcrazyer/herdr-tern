import { createInterface } from "node:readline"; import { appendFileSync } from "node:fs";
const out=(m)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",...m})+"\n"); let n=0; const run=new Map();
const LOG=process.env.FAKE_LOG; const note=(x)=>LOG&&appendFileSync(LOG,JSON.stringify(x)+"\n");
const text=(s,t,kind="agent_message_chunk")=>out({method:"session/update",params:{sessionId:s,update:{sessionUpdate:kind,messageId:"m"+(++n),content:{type:"text",text:t}}}});
createInterface({input:process.stdin}).on("line",async(l)=>{const m=JSON.parse(l),r=(result)=>out({id:m.id,result}),s=m.params?.sessionId;
if(m.method?.startsWith("session/")||m.method?.startsWith("_"))note([m.method,m.params?.prompt?.map(b=>b.text).join("")??m.params?.sessionId]);
if(m.method==="initialize")r({agentCapabilities:{loadSession:true,sessionCapabilities:{list:{},close:{},fork:{},delete:{}},promptCapabilities:{embeddedContext:true}}});
else if(m.method==="session/new"){const id="s"+process.pid+"-"+ ++n;out({method:"session/update",params:{sessionId:id,update:{sessionUpdate:"available_commands_update",availableCommands:["clear","compact","cost","review"].map(name=>({name,description:"Command "+name}))}}});r({sessionId:id,configOptions:[]});}
else if(m.method==="session/load"&&s==="held")out({id:m.id,error:{code:-32600,message:"thread held already has an active writer"}});
else if(m.method==="session/fork")r({sessionId:"copy-"+s});
else if(m.method==="session/load"){text(s,"old one","user_message_chunk");text(s,"reply");text(s,"old two\nsecond line","user_message_chunk");text(s,"reply 2");r({configOptions:[]});}
else if(m.method==="session/list"){const at=new Date().toISOString(),p=Number(m.params.cursor??0);note(["cwd",m.params.cwd??null]);r({sessions:p<3?Array.from({length:50},(_,i)=>({sessionId:"u"+p+"-"+i,title:"/usage",updatedAt:at})):[{sessionId:"past",title:"Past talk",updatedAt:at},{sessionId:"cmd",title:"/review the last change",updatedAt:at}],...(p<3?{nextCursor:String(p+1)}:{})});}
else if(m.method==="session/prompt"){const ask=m.params.prompt[0].text;const secs=Number(/wait ([\d.]+)/.exec(ask)?.[1]??1);const c={};run.set(s,c);const tool=/tool/.test(ask);const up=(u)=>out({method:"session/update",params:{sessionId:s,update:u}});if(tool)up({sessionUpdate:'tool_call',toolCallId:'t'+(++n),title:'npm test',kind:'execute',status:'in_progress'});const tid='t'+n;let e=0;while(e<secs*10&&!c.stop){await new Promise(r=>setTimeout(r,100));e++;if(tool&&e===Math.ceil(secs*5))up({sessionUpdate:'tool_call_update',toolCallId:tid,status:'completed',rawOutput:'ok'});}
 text(s,"Done: "+ask+(c.extra?" + "+c.extra.join(" + "):""));run.delete(s);r({stopReason:c.stop?"cancelled":"end_turn"});}
else if(m.method==="session/cancel"){const c=run.get(s);if(c)c.stop=true;}
else if(m.method==="_session/steering"){const c=run.get(s);if(!c)return r({outcome:"promptRequired"});(c.extra??=[]).push(m.params.prompt[0].text);r({outcome:"injected"});}
else if(m.id!=null)r({});});
