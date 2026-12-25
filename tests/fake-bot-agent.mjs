import { createInterface } from "node:readline"; import { appendFileSync } from "node:fs";
const out=(m)=>process.stdout.write(JSON.stringify({jsonrpc:"2.0",...m})+"\n"); let n=0; const cfg={};
const opts=(s)=>[{type:"select",id:"model",name:"Model",category:"model",currentValue:cfg[s]?.model??"m0",options:["m0","m1"].map(v=>({value:v,name:v}))},{type:"select",id:"mode",name:"Mode",category:"mode",currentValue:cfg[s]?.mode??"ask",options:["ask","full"].map(v=>({value:v,name:v}))}];
const wait={};
createInterface({input:process.stdin}).on("line",async(l)=>{const m=JSON.parse(l);const p=m.params??{};const r=(result)=>out({id:m.id,result});const say=(t)=>out({method:"session/update",params:{sessionId:p.sessionId,update:{sessionUpdate:"agent_message_chunk",messageId:"1",content:{type:"text",text:t}}}});
if(m.method==null){wait[m.id]?.(m.result);return;}
appendFileSync(process.env.FAKE_LOG,JSON.stringify(m)+"\n");
if(m.method==="initialize")r({agentCapabilities:{loadSession:true,sessionCapabilities:{list:{},close:{}},promptCapabilities:{}}});
else if(m.method==="session/new"){const s="s"+process.pid+"-"+ ++n;r({sessionId:s,configOptions:opts(s)});}
else if(m.method==="session/load"){out({method:"session/update",params:{sessionId:p.sessionId,update:{sessionUpdate:"user_message_chunk",content:{type:"text",text:"<tern-bot>\nsecret\n</tern-bot>\n\nhello"}}}});say("old <remember>ghost</remember>");r({configOptions:opts(p.sessionId)});}
else if(m.method==="session/set_config_option"){(cfg[p.sessionId]??={})[p.configId]=p.value;r({configOptions:opts(p.sessionId)});}
else if(m.method==="session/prompt"){const t=p.prompt[0].text;
 if(t.includes("ASKME")){const q=900+m.id;await new Promise(ok=>{wait[q]=ok;out({id:q,method:"session/request_permission",params:{sessionId:p.sessionId,toolCall:{toolCallId:"t1",title:"rm x",kind:"execute"},options:[{optionId:"y",name:"Allow",kind:"allow_once"}]}})});}
 if(t.includes("TAGS")){say("Done. <remember>likes ");say("tea</remember> `<remember>shown</remember>` <schedule name=\"brief\" when=\"weekdays 09:00\">Summarise</schedule>");}else say("hi");
 await new Promise(r=>setTimeout(r,t.includes("SLOW")?600:20));r({stopReason:"end_turn"});}
else if(m.id!=null)r({});});
