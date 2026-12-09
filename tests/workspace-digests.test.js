const assert=require('node:assert/strict');
const {summarizeDigest}=require('../src/desktop/main/workspace-digests');

async function run(failure){
 const groups=Array.from({length:8},(_,i)=>({id:'g'+i,title:'合成课程'+i}));
 let calls=0,finished=0;const settled=[],requests=[];
 const rpc=async(method,p)=>{
  if(method==='ai.budget.get')return {output_tokens:4096};
  if(method==='ai.call.reserve')return {attempt:'call'+calls};
  if(method==='ai.call.settle'){settled.push(p.state);return {};}
  if(method==='workspace.finish'){finished++;return p.result;}
  if(method==='workspace.tool'){
   if(p.name==='conversations')return {items:groups,has_more:false};
   const id=p.arguments.conversation_ids[0],i=Number(id.slice(1));
   const text=i===6?'实验室周末聚餐，分享旅游报告':i===5?'更正：本次课程实验报告截止12月9日20:00，提交PDF。'+'合成长行'.repeat(20000):'通知：课程作业'+i+'，12月10日前提交。';
   return {selected_messages:1,conversations:[{id}],messages:[['r'+i,0,'18:30',0,text,{group:'x'}]],days:['2026-12-07'],people:[{name:'合成助教'}],has_more:false};
  }
  throw Error(method);
 };
 const generateImpl=async({request})=>{
  requests.push(JSON.parse(request.user));calls++;
  if(calls===2)throw Object.assign(Error('拒绝或未正常完成，未完成文字不得采用'),{code:failure});
  return {result:'第一批已核对的答案：合成课程0作业。',usage:{input_tokens:30,output_tokens:20}};
 };
 const args={rpc,scope:{run_id:'synthetic',account_id:'synthetic'},begun:{now:'2026-12-07'},input:{question:'所有课程群有哪些作业'},profile:{id:'synthetic',provider:'openai-compatible',model:'synthetic',limits:{}},model:{limits:{input_tokens:100000,context_tokens:100000,output_tokens:4096}},apiKey:'synthetic',signal:new AbortController().signal,generateImpl,emit:()=>{}};
 if(failure!=='MODEL_INCOMPLETE'){
  await assert.rejects(summarizeDigest(args),error=>error.code===failure);
  assert.equal(finished,0,'configuration/budget/cancellation errors must propagate');
  return;
 }
 const result=await summarizeDigest(args);
 assert.equal(calls,2,'incomplete/refusal is never retried');
 assert.deepEqual(settled,['completed','failed']);
 assert.equal(finished,1);
 assert.match(result.answer,/第一批已核对的答案/);
 for(const group of groups)assert.ok(result.answer.includes(group.title),'every candidate remains covered: '+group.title);
 assert.match(result.answer,/合成课程5：[\s\S]*2026-12-07 18:30[\s\S]*截止12月9日20:00/);
 assert.match(result.answer,/合成课程6：未知/);
 assert.doesNotMatch(result.answer,/实验室周末聚餐|未完成文字不得采用/);
 assert.match(result.answer,/仅为可核对的原文线索/);
 assert.match(result.answer,/属于部分分析/);
 assert.match(result.answer,/每群读取近期最多 15 条[\s\S]*最多 5 条给模型[\s\S]*最多 500 字/);
 assert.ok(requests.every(batch=>batch.groups.length<=4));
 assert.ok(requests.every(batch=>Buffer.byteLength(JSON.stringify(batch))<18000),'giant lines cannot overflow model context');
}

(async()=>{
 await run('MODEL_INCOMPLETE');
 for(const code of ['AI_BUDGET_EXCEEDED','AI_CANCELLED','MODEL_AUTH','MODEL_HTTP_ERROR'])await run(code);
 console.log('workspace digest partial completion and error propagation passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
