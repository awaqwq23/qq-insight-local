const assert=require('node:assert/strict');
const {createWorkspaceAgent}=require('../src/desktop/main/workspace-agent');
async function run(question){
 const profile={id:'s',model:'synthetic',provider:'openai-compatible',baseUrl:'https://example.test/v1',limits:{context_tokens:32768,output_tokens:2048}};
 const rows=Array.from({length:100},(_,i)=>['r'+i,'d0','09:00','p0','ordinary synthetic conversation '.repeat(30),{content_hash:'hash'+i}]);
 const material={short_context:true,selected_messages:rows.length,messages:rows,has_more:false,days:{d0:'2026-12-08'},people:{p0:{name:'Synthetic'}}};
 let calls=0,finished,second;
 const agent=createWorkspaceAgent({settings:()=>({data:{activeAccountId:'s',activeModelProfileId:'s',modelProfiles:[profile]},getModelApiKey:()=> 'synthetic'}),rpc:async(method,p)=>{
  if(method==='workspace.begin')return {run_id:'run',session_id:'session',conversation_id:'only',tools:[{name:'read_context',parameters:{properties:{},required:[]}}],allowed_kinds:['group'],task:{request:question},memory_context:{settings:{prompt:'Keep manual correction'}},previous_turns:[]};
  if(method==='ai.budget.get')return {output_tokens:2048};
  if(method==='ai.call.reserve')return {attempt:'synthetic'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.tool')return material;
  if(method==='workspace.finish'){finished=p;return p;}
  throw Error('Unexpected RPC '+method);
 },generateImpl:async input=>{
  calls++;const prompt=JSON.parse(input.request.user);
  if(calls===1)return {result:JSON.stringify({action:'tool',name:'read_context',arguments:{conversation_ids:['only']}}),usage:{input_tokens:100,output_tokens:10}};
  second=prompt;return {result:JSON.stringify({action:'finish',answer:'Synthetic answer',evidence_ids:[prompt.steps[0].result.messages[0][0]]}),usage:{input_tokens:100,output_tokens:10}};
 }});
 let error;try{await agent.run({account_id:'s',conversation_id:'only',question});}catch(e){error=e;}
 return {calls,finished,second,error,material};
}
(async()=>{
 const ordinary=await run('聊聊这个群的气氛');assert.ifError(ordinary.error);assert.equal(ordinary.calls,2);
 assert.ok(ordinary.second.steps[0].result.messages.length<100);assert.ok(ordinary.second.steps[0].result.prompt_excerpt);
 assert.equal(ordinary.second.memory_context.settings.prompt,'Keep manual correction');assert.equal(ordinary.material.messages.length,100);assert.equal(ordinary.material.messages[0][5].content_hash,'hash0');
 assert.equal(ordinary.finished.result.partial_analysis,true);assert.match(ordinary.finished.result.answer,/节选/);
 const exact=await run('给出全部原话及精确数量');assert.equal(exact.calls,1);assert.equal(exact.error.code,'MODEL_CONTEXT_LIMIT');assert.match(exact.error.message,/精简后的输入预估.*上限.*本轮已读材料/);assert.equal(exact.material.messages.length,100);
 console.log('workspace general capacity fallback passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
