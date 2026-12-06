const assert=require('node:assert/strict');
const {compressContext,CONTEXT_SYSTEM}=require('../src/desktop/main/context-memory');
const {limitsFor}=require('../src/desktop/main/model-limits');
const {generate}=require('../src/desktop/main/model-gateway');
const {SYSTEM}=require('../src/desktop/main/workspace-agent');

(async()=>{
 const profile={id:'synthetic-concise',model:'synthetic',provider:'openai-compatible',baseUrl:'https://example.test/v1',limits:{context_tokens:1000000,output_tokens:65536}};
 assert.equal(limitsFor(profile).output_tokens,16384);
 assert.equal(limitsFor({...profile,limits:{context_tokens:1000000}}).output_tokens,16384);
 assert.ok(!CONTEXT_SYSTEM.includes('people_memory')&&!CONTEXT_SYSTEM.includes('evidence_ids'),'intermediate summary does not request observation or evidence arrays');
 assert.match(SYSTEM,/只返回用户要求/);
 const result=await compressContext({rpc:async(method)=>method==='ai.budget.get'?{output_tokens:65536}:{},scope:{run_id:'synthetic'},material:{groups:{g0:'synthetic-group'},messages:[['r0','d0','12:00','p0','合成安排', {group:'g0'}]]},profile,apiKey:'synthetic',generateImpl:async input=>{
  assert.equal(input.request.max_tokens,16384,'summary gets its own full request allowance, not a fixed 3000-token ceiling');
  return {result:JSON.stringify({summaries:[{conversation_id:'g0',summary:'合成安排已确认。'}]}),usage:{input_tokens:10,output_tokens:10}};
 },commit:async value=>value});
 assert.equal(result.summaries[0].summary,'合成安排已确认。');
 for(const protocol of ['chat','responses','anthropic']){
  await generate({profile:{...profile,protocol,provider:protocol==='anthropic'?'anthropic':profile.provider},apiKey:'synthetic',request:{system:'只输出所需结果',user:'合成问题',max_tokens:65536},fetchImpl:async(url,input)=>{
   const body=JSON.parse(input.body);assert.equal(body.max_tokens??body.max_output_tokens,16384);
   if(protocol==='responses')return new Response('data: '+JSON.stringify({type:'response.completed',response:{status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'合成回答'}]}]}})+'\n\n',{headers:{'content-type':'text/event-stream'}});
   return new Response(JSON.stringify(protocol==='anthropic'?{stop_reason:'end_turn',content:[{type:'text',text:'合成回答'}]}:{choices:[{finish_reason:'stop',message:{content:'合成回答'}}]}));
  }});
 }
 await assert.rejects(generate({profile,apiKey:'synthetic',request:{system:'合成',user:'合成',max_tokens:16384},fetchImpl:async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'不应接收的超限结果'}}],usage:{prompt_tokens:2,completion_tokens:16385}}))}),error=>error.code==='MODEL_OUTPUT_LIMIT'&&error.usage.output_tokens===16385);
 console.log('Concise output passed: summary-only output, independent 16384 allowance and soft length guidance across protocols.');
})().catch(error=>{console.error(error);process.exitCode=1;});
