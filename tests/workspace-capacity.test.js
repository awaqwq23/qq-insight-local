const assert=require('node:assert/strict'),cp=require('node:child_process');
const {createWorkspaceAgent,filterNoisePage,isNoiseMessageText}=require('../src/desktop/main/workspace-agent');
const tools=JSON.parse(cp.execFileSync('py',['-3.14','-c','import json;from local_assistant.workspace_agent import TOOLS;print(json.dumps(TOOLS,ensure_ascii=False))'],{encoding:'utf8',env:{...process.env,PYTHONPATH:'src/core',PYTHONUTF8:'1'},windowsHide:true}));
const profile={id:'synthetic-capacity',model:'synthetic',provider:'openai-compatible',baseUrl:'https://example.test/v1',limits:{context_tokens:32768,output_tokens:8192}};
const store={data:{activeAccountId:'synthetic',activeModelProfileId:profile.id,modelProfiles:[profile]},getModelApiKey:()=> 'synthetic'};
// Simulated provider tokenizer counts two UTF-8 bytes per token.
const promptTokens=request=>Math.ceil(Buffer.byteLength(request.system+request.user)/2);
async function run(responses,{padding=0,budget=8192,readResult,finishError,focused,upstreamError}={}){
 let calls=0;const rejected=[],requests=[],finished=[];
 const agent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {focused_read:focused,run_id:'synthetic-run',session_id:'synthetic-chat',tools,allowed_kinds:['c2c'],previous_turns:[],memory_context:{},context_notice:{},task:{request:'今天我有哪些私聊没回复，有什么重要的事？'}};
  if(method==='ai.budget.get')return {output_tokens:budget};
  if(method==='ai.call.reserve')return {attempt:'synthetic-attempt'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.output.rejected'){rejected.push(p);return {};}
  if(method==='workspace.tool'&&readResult)return readResult;
  if(method==='workspace.tool')return {items:[{id:'synthetic',description:'合成材料'.repeat(padding)}],has_more:false};
  if(method==='workspace.finish'){finished.push(p);if(!p.error&&finishError)throw finishError;return {status:p.error?'failed':'completed'};}
  throw new Error('Unexpected synthetic RPC: '+method);
 },generateImpl:async input=>{requests.push(input.request);if(upstreamError)throw upstreamError;const result=responses[Math.min(calls++,responses.length-1)];return {result:typeof result==='string'?result:JSON.stringify(result),usage:{input_tokens:promptTokens(input.request),output_tokens:10}};}});
 try{return {result:await agent.run({account_id:'synthetic',question:'今天我有哪些私聊没回复，有什么重要的事？'}),calls,rejected,requests,finished};}
 catch(error){return {error,calls,rejected,requests,finished};}
}
(async()=>{
 const finish={action:'finish',answer:'合成回复'},tool={action:'tool',name:'conversations',arguments:{kind:'c2c'}};
 const first=await run([finish],{budget:16384});assert.ifError(first.error);assert.equal(first.calls,1);
 const multi=await run([tool,finish],{padding:900});assert.ifError(multi.error);assert.equal(multi.calls,2);
 for(const request of [...first.requests,...multi.requests])assert.ok(promptTokens(request)+request.max_tokens+1024<=32768,'full request fits actual context');
 const partial=await run([],{focused:{conversation_id:'only',title:'合成会话',start:1,end:2,count:2},readResult:{selected_messages:2,next_offset:2,has_more:false,days:{d0:'2026-12-01'},messages:[['r0','d0','09:00','p0','合成问候',{self:true}],['r1','d0','09:01','p1','合成回复',{}]]},upstreamError:Object.assign(Error('接口未完成'),{code:'MODEL_INCOMPLETE'})});
 assert.ifError(partial.error);assert.equal(partial.result.status,'failed');assert.match(partial.finished.at(-1).result.answer,/2 条记录.*1 条标为你发出/);assert.match(partial.finished.at(-1).result.answer,/尚未完成/);
 const wrapped=await run(['下面是本次操作：\n'+JSON.stringify(tool)+'\n继续查询。',finish]);assert.ifError(wrapped.error);assert.equal(wrapped.calls,2);
 const quoted=await run(['回复如下：'+JSON.stringify({action:'finish',answer:'包含 {字面量} 和 \"引号\" 的合成回答。'})+' 完成。']);assert.ifError(quoted.error);
 const ambiguous=await run([JSON.stringify(tool)+'\n'+JSON.stringify(finish)]);assert.ok(ambiguous.error);assert.equal(ambiguous.calls,2);assert.equal(ambiguous.finished.filter(p=>p.result).length,0,'multiple operations are never guessed');
 const emptyStatus=await run([{action:'tool',name:'private_reply_status',arguments:{start:1,end:2}}],{readResult:{coverage:{messages:0},items:[],has_more:false}});assert.ifError(emptyStatus.error);assert.equal(emptyStatus.calls,1,'verified empty private range finishes locally');assert.match(emptyStatus.finished.at(-1).result.answer,/本地记录.*没有私聊消息/);
 const readTool={action:'tool',name:'search_messages',arguments:{kind:'c2c'}};
 const plain=await run([readTool,'本次查询没有私聊消息。'],{readResult:{selected_messages:0,messages:[],has_more:false}});assert.ifError(plain.error);assert.equal(plain.calls,2);assert.equal(plain.rejected.length,0);assert.equal(plain.finished.at(-1).result.answer,'本次查询没有私聊消息。');
 const sourceChanged=await run([readTool,'合成分析。'],{readResult:{selected_messages:1,messages:[['r0']],has_more:false},finishError:Object.assign(new Error('合成来源已变更'),{code:'AI_SOURCE_CHANGED'})});assert.equal(sourceChanged.error.code,'AI_SOURCE_CHANGED','plain-text fallback never bypasses finish validation');
 const malformed=await run([readTool,'{"action":'],{readResult:{selected_messages:0,messages:[],has_more:false}});assert.ok(malformed.error,'malformed JSON is repaired rather than shown as an answer');
 const unread=await run(['我已经读完了全部消息。']);assert.equal(unread.calls,2);assert.ok(unread.error,'plain claims without verified reads must not complete');
 const paged=await run([readTool,'已分析全部。'],{readResult:{selected_messages:1,messages:[['r0']],has_more:true}});assert.ifError(paged.error);assert.match(paged.finished.at(-1).result.answer,/仅覆盖本轮已读取材料.*部分结果/,'unfinished pages are explicitly partial');
 const repair=await run([{answer:'遗漏action'},finish]);assert.ifError(repair.error);assert.equal(repair.calls,2);assert.equal(repair.rejected.length,1);
 const invalid=await run([{action:'unknown'}]);assert.equal(invalid.calls,2);assert.match(invalid.error.message,/协议|操作格式/);assert.equal(invalid.rejected.length,2);
 const tooLarge=await run([tool,finish],{padding:10000});assert.equal(tooLarge.calls,1);assert.equal(tooLarge.error.code,'MODEL_CONTEXT_LIMIT');assert.match(tooLarge.error.message,/输入|容量/);assert.doesNotMatch(tooLarge.error.message,/已生成文件|增加模型容量|提高模型上下文/);
 assert.equal(profile.limits.output_tokens,8192);assert.equal(profile.limits.context_tokens,32768);

 // 1. Multi-batch context splitting in compressContext on a 32K model.
 const {compressContext}=require('../src/desktop/main/context-memory');
 let compressCalls=0;const committedBatches=[];
 const hugeMessages=Array.from({length:80},(_,i)=>[`r${i}`,'d0','10:00','p0','长聊天记录'.repeat(40),{}]);
 const splitRes=await compressContext({
  rpc:async method=>method==='ai.budget.get'?{output_tokens:16384}:method==='ai.call.reserve'?{attempt:'a'}:{},
  scope:{run_id:'split-run'},
  material:{groups:{g0:'测试群'},messages:hugeMessages},
  profile,apiKey:'synthetic',
  commit:async(value,refs)=>{committedBatches.push(refs.length);return {context:value,uncompressed_references:[]};},
  generateImpl:async input=>{
   compressCalls++;
   assert.ok(Buffer.byteLength(input.request.system+input.request.user)+input.request.max_tokens<32768,'each split batch fits 32K');
   return {result:JSON.stringify({summaries:[{conversation_id:'g0',summary:`第${compressCalls}段摘要`}]}),usage:{input_tokens:5000,output_tokens:100}};
  },
 });
 assert.ok(compressCalls>=2,'oversized compression automatically splits into multiple POST requests');
 assert.equal(committedBatches.reduce((a,b)=>a+b,0),80,'all 80 messages covered across split batches');
 assert.equal(splitRes.context.summaries.length,compressCalls);

 // 2. Automatic outputLimit adaptation when an unknown provider rejects max_tokens.
 let adaptiveAttempts=0;
 const adaptiveAgent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {run_id:'adapt-run',session_id:'adapt-chat',tools,allowed_kinds:['group'],previous_turns:[],memory_context:{},context_notice:{},task:{request:'简单总结'}};
  if(method==='ai.budget.get')return {output_tokens:16384};
  if(method==='ai.call.reserve')return {attempt:'a'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.finish')return {status:p.error?'failed':'completed',answer:p.result?.answer};
  throw new Error('Unexpected RPC: '+method);
 },generateImpl:async input=>{
  adaptiveAttempts++;
  if(adaptiveAttempts===1&&input.request.max_tokens>4096)throw Object.assign(new Error('max_tokens must be between 1 and 4096'),{code:'MODEL_OUTPUT_LIMIT',outputLimit:4096,knownNotSent:true});
  assert.ok(input.request.max_tokens<=4096,'retried request respects provider outputLimit');
  return {result:JSON.stringify(finish),usage:{input_tokens:100,output_tokens:20}};
 }});
 const adapted=await adaptiveAgent.run({account_id:'synthetic',question:'简单总结'});
 assert.equal(adapted.status,'completed');assert.equal(adaptiveAttempts,2);

 // 3. Multi-step tape compaction avoids MODEL_CONTEXT_LIMIT across multiple tool calls.
 const compactRequests=[];let compactStep=0;
 const compactAgent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {run_id:'compact-run',session_id:'compact-chat',tools,allowed_kinds:['group'],previous_turns:[],memory_context:{},context_notice:{},task:{request:'汇总多群'}};
  if(method==='ai.budget.get')return {output_tokens:8192};
  if(method==='ai.call.reserve')return {attempt:'a'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.tool')return {items:[{id:'g'+compactStep,description:'多群消息'.repeat(1200)}],has_more:false};
  if(method==='workspace.finish')return {status:p.error?'failed':'completed',answer:p.result?.answer};
  throw new Error('Unexpected RPC: '+method);
 },generateImpl:async input=>{
  compactRequests.push(input.request);
  if(input.request.system.includes('压缩为简短工作笔记'))return {result:'前序步骤精简笔记',usage:{input_tokens:2000,output_tokens:50}};
  compactStep++;
  if(compactStep<=3)return {result:JSON.stringify(tool),usage:{input_tokens:promptTokens(input.request),output_tokens:20}};
  return {result:JSON.stringify(finish),usage:{input_tokens:promptTokens(input.request),output_tokens:20}};
 }});
 const compactedRun=await compactAgent.run({account_id:'synthetic',question:'汇总多群'});
 assert.equal(compactedRun.status,'completed');
 assert.ok(compactRequests.some(r=>r.system.includes('压缩为简短工作笔记')),'earlier tape steps were automatically compacted instead of failing');

 // 4. High-volume 999+ group noise filtering drops stickers/+1/echoes while preserving substantive messages.
 assert.equal(isNoiseMessageText('[动画表情]'),true);
 assert.equal(isNoiseMessageText('哈哈哈哈哈哈'),true);
 assert.equal(isNoiseMessageText('收到'),true);
 assert.equal(isNoiseMessageText('大家记得周五前交报告'),false);
 const noisyPage={messages:[
  ...Array.from({length:20},(_,i)=>[`n${i}`,'d0','10:00','p0',i%3===0?'[表情]':i%3===1?'+1':'哈哈哈哈',{}]),
  ['k0','d0','10:05','p1','今天下午三点在教学楼201开组会',{}],
  ['k1','d0','10:06','p2','收到',{reply:true}],
 ]};
 const cleaned=filterNoisePage(noisyPage);
 assert.equal(cleaned.messages.length,2,'keeps substantive message and reply while filtering 20 noise messages');
 assert.equal(cleaned.filtered_noise_messages,20);

 // 5. Bulky step-0 memory_context + previous_turns (>32K) silently trims instead of throwing MODEL_CONTEXT_LIMIT.
 const bulkyAgent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {
   run_id:'bulky-run',session_id:'bulky-chat',tools,allowed_kinds:['group'],
   previous_turns:[{question:'旧问题1',answer:'很长的旧回答'.repeat(1200)},{question:'旧问题2',answer:'很长的旧回答'.repeat(1200)}],
   memory_context:{self:{name:'我',qq:'100'},conversation:'很长的群记忆'.repeat(1800)},
   context_notice:{},task:{request:'今天这个群聊了什么'},
  };
  if(method==='ai.budget.get')return {output_tokens:8192};
  if(method==='ai.call.reserve')return {attempt:'a'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.finish')return {status:p.error?'failed':'completed',answer:p.result?.answer};
  throw new Error('Unexpected RPC: '+method);
 },generateImpl:async input=>{
  assert.ok(Buffer.byteLength(input.request.system+input.request.user)+1024<=31232,'bulky metadata was silently trimmed to fit 32K');
  return {result:JSON.stringify(finish),usage:{input_tokens:8000,output_tokens:20}};
 }});
 const bulkyRes=await bulkyAgent.run({account_id:'synthetic',question:'今天这个群聊了什么'});
 assert.equal(bulkyRes.status,'completed');

 console.log('Workspace capacity passed: first request, multi-step 32K context, auto-splitting, outputLimit adaptation, tape compaction, noise filtering, silent metadata trimming, bounded protocol repair and honest local refusal; synthetic only.');
})().catch(error=>{console.error(error);process.exitCode=1;});
