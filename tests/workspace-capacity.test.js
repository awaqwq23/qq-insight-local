const assert=require('node:assert/strict'),cp=require('node:child_process');
const {createWorkspaceAgent}=require('../src/desktop/main/workspace-agent');
const tools=JSON.parse(cp.execFileSync('py',['-3.14','-c','import json;from local_assistant.workspace_agent import TOOLS;print(json.dumps(TOOLS,ensure_ascii=False))'],{encoding:'utf8',env:{...process.env,PYTHONPATH:'src/core',PYTHONUTF8:'1'},windowsHide:true}));
const profile={id:'synthetic-capacity',model:'synthetic',provider:'openai-compatible',baseUrl:'https://example.test/v1',limits:{context_tokens:32768,output_tokens:8192}};
const store={data:{activeAccountId:'synthetic',activeModelProfileId:profile.id,modelProfiles:[profile]},getModelApiKey:()=> 'synthetic'};
// Simulated provider tokenizer counts two UTF-8 bytes per token.
const promptTokens=request=>Math.ceil(Buffer.byteLength(request.system+request.user)/2);
async function run(responses,{padding=0,budget=8192,readResult,finishError,focused,upstreamError,lookup}={}){
 let calls=0;const rejected=[],requests=[],finished=[];
 const agent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {lookup,focused_read:focused,run_id:'synthetic-run',session_id:'synthetic-chat',tools,allowed_kinds:['c2c'],previous_turns:[],memory_context:{},context_notice:{},task:{request:'今天我有哪些私聊没回复，有什么重要的事？'}};
  if(method==='ai.budget.get')return {output_tokens:budget};
  if(method==='ai.call.reserve')return {attempt:'synthetic-attempt'};
  if(method==='ai.call.settle')return {};
  if(method==='workspace.output.rejected'){rejected.push(p);return {};}
  if(method==='workspace.tool'&&readResult)return typeof readResult==='function'?readResult(p):readResult;
  if(method==='workspace.tool')return {items:[{id:'synthetic',description:'合成材料'.repeat(padding)}],has_more:false};
  if(method==='workspace.finish'){finished.push(p);if(!p.error&&finishError)throw finishError;return {status:p.error?'failed':'completed'};}
  throw new Error('Unexpected synthetic RPC: '+method);
 },generateImpl:async input=>{requests.push(input.request);if(upstreamError)throw upstreamError;const response=responses[Math.min(calls++,responses.length-1)];const result=typeof response==='function'?response(JSON.parse(input.request.user)):response;return {result:typeof result==='string'?result:JSON.stringify(result),usage:{input_tokens:promptTokens(input.request),output_tokens:10}};}});
 try{return {result:await agent.run({account_id:'synthetic',question:'今天我有哪些私聊没回复，有什么重要的事？'}),calls,rejected,requests,finished};}
 catch(error){return {error,calls,rejected,requests,finished};}
}
(async()=>{
 const finish={action:'finish',answer:'合成回复'},tool={action:'tool',name:'conversations',arguments:{kind:'c2c'}};
 const {dayRows,renderRelationship}=require('../src/desktop/main/workspace-relationship');
 const rows=dayRows({days:{d0:'2026-01-01'},messages:[['r0','d0','09:00','p0','合成邀请',{self:true}],['r1','d0','09:01','p1','合成回复',{}]]});
 const analysis={facts:'双方交流',interpretation:'可能关心',uncertainty:'无法确定',references:['r1','r0']};
 const bound=renderRelationship(JSON.stringify(analysis),rows);
 assert.match(bound.answer,/09:01 对方：“合成回复”/);assert.match(bound.answer,/09:00 本人：“合成邀请”/);
 assert.throws(()=>renderRelationship(JSON.stringify({...analysis,references:['r9']}),rows));
 const onlyFacts=renderRelationship(JSON.stringify({...analysis,interpretation:'对方说“未出现的引语”。',uncertainty:''}),rows);
 assert.equal(onlyFacts.partial_analysis,true);
 assert.match(onlyFacts.answer,/缺少可采用的态度分析/);
 assert.match(onlyFacts.answer,/无法确定对方未表达的感受/);
 const mixed=renderRelationship(JSON.stringify({...analysis,facts:'双方有交流。对方说“合成邀请”。对方说“合成回复”。对方说“臆造的引语”。',references:['r99','r1','r0','r1','r0','r1']}),rows);
 assert.match(mixed.answer,/双方有交流。对方说“合成回复”/);
 assert.doesNotMatch(mixed.answer,/对方说“合成邀请”|臆造/);
 assert.deepEqual(mixed.evidence_ids,['r1','r0']);
 const dated={conversation_id:'p',title:'合成',start:1,end:2,count:2,relationship_day:true};
 const evidence={selected_messages:2,next_offset:2,has_more:false,days:{d0:'2026-01-01'},messages:[['r0','d0','09:00','p0','合成邀请',{self:true}],['r1','d0','09:01','p1','合成回复',{}]]};
 const repaired=await run(['无结构字段',analysis],{focused:dated,readResult:evidence});
 assert.ifError(repaired.error);assert.equal(repaired.calls,2);assert.equal(repaired.rejected.length,1);
 const refused=await run([],{focused:dated,readResult:evidence,upstreamError:Object.assign(Error('提供方未完整返回'),{code:'MODEL_INCOMPLETE'})});
 assert.equal(refused.error.code,'MODEL_INCOMPLETE');assert.equal(refused.rejected.length,0);
 const lookup={id:'g',kind:'group',title:'合成作业群',mode:'discussion',day:{date:'2026-01-01',start:1,end:86401},request:'全天有哪些值得回看的讨论？'};
 const groupRows=Array.from({length:571},(_,i)=>['r'+i,'d0','12:00','p0',i===570?'合成游戏模组':'哦',{}]);
 const readGroup=({name,arguments:args})=>{
  assert.deepEqual(args.conversation_ids,['g']);
  if(name==='statistics')return {totals:{messages:args.queries?0:groupRows.length}};
  assert.equal(name,'read_context');
  const rows=args.queries?[]:groupRows;
  const end=Math.min(rows.length,args.offset+args.limit);
  return {days:{d0:'2026-01-01'},people:{p0:{name:'合成人',qq:'synthetic-id'}},messages:rows.slice(args.offset,end),has_more:end<rows.length,next_offset:end};
 };
 const recommendation={answer:'最后的讨论提到了扩展游戏玩法。',references:['r570']};
 const group=await run([recommendation],{lookup:{...lookup,interests:['给原版游戏加新内容']},readResult:readGroup});
 assert.ifError(group.error);assert.equal(group.calls,1);
 assert.match(group.finished.at(-1).result.answer,/群消息 571 条/);
 assert.match(group.finished.at(-1).result.answer,/12:00 · 合成人\s+合成游戏模组/);
 assert.equal(JSON.parse(group.requests[0].user).records[0][4].repeat,570);
 const neighborhood=groupRows.slice(0,5).map((row,i)=>[...row.slice(0,4),i===2?'星图合成讨论':'合成邻条'+i,{}]);
 const targeted=await run([{answer:'这段讨论了星图（r2）。',references:['r2']}],{lookup:{...lookup,interests:['星图']},readResult:({name,arguments:args})=>{
  if(name==='statistics')return {totals:{messages:args.queries?1:571}};
  assert.equal(args.neighbors,2);return {days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:neighborhood,has_more:false};
 }});
 assert.ifError(targeted.error);assert.equal(targeted.calls,1);
 assert.deepEqual(JSON.parse(targeted.requests[0].user).direct_refs,['r2']);
 assert.match(targeted.finished.at(-1).result.answer,/群消息 571 条，直接提及“星图”的有 1 条，连同相邻发言共核对 5 条/);
 assert.doesNotMatch(targeted.finished.at(-1).result.answer,/（r2）/);
 const picksLookup={...lookup,request:'我没有指定兴趣，挑两段值得回看的讨论，说说理由。'};
 const readPicks=({name})=>name==='statistics'?{totals:{messages:5}}:{days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:neighborhood,has_more:false};
 const picks={recommendations:[
  {reason:'第一段讨论地图。',references:['r99','r0','r1','r2']},
  {reason:'第二段讨论观测。',references:['r0','r3','r4']},
  {reason:'额外推荐。',references:['r1']}, {reason:'又一段推荐。',references:['r4']}
 ]};
 const split=await run([picks],{lookup:picksLookup,readResult:readPicks});
 assert.ifError(split.error);assert.equal(split.calls,1);
 const picked=split.finished.at(-1).result;
 assert.match(picked.answer,/第一段讨论地图。\n\n2026-01-01 12:00 · 合成人\n合成邻条0[\s\S]*第二段讨论观测。\n\n2026-01-01 12:00 · 合成人\n合成邻条3/);
 assert.deepEqual(picked.evidence_ids,['r0','r3']);
 assert.doesNotMatch(picked.answer,/额外推荐|又一段推荐|缺少可独立核对/);
 const longRows=Array.from({length:60},(_,i)=>['r'+i,'d0','12:00','p0','合成讨论'+i+'x'.repeat(750),{}]);
 const combinePicks=await run([({stage,records})=>{
  if(!stage.startsWith('合并'))return {answer:'时段材料。',references:records.slice(0,2).map(r=>r[0])};
  return {recommendations:records.flatMap(note=>note[1]).map(([ref])=>({reason:'合成看点。',references:[ref]}))};
 }],{lookup:{...picksLookup,request:'按我的兴趣挑一两段值得回看的讨论。'},readResult:({name})=>name==='statistics'?{totals:{messages:longRows.length}}:{days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:longRows,has_more:false}});
 assert.ifError(combinePicks.error);assert.ok(combinePicks.calls>=3);assert.equal(combinePicks.finished.at(-1).result.evidence_ids.length,2);
 assert.doesNotMatch(combinePicks.finished.at(-1).result.answer,/3\. 合成看点|缺少可独立核对/);
 const repairedPicks=await run([{answer:'两段都值得一看。',references:['r0','r1','r3']},picks],{lookup:picksLookup,readResult:readPicks});
 assert.ifError(repairedPicks.error);assert.equal(repairedPicks.calls,2);assert.deepEqual(repairedPicks.finished.at(-1).result.evidence_ids,['r0','r3']);
 const noRecommendation=await run([{answer:'没有找到相关讨论。',references:['r570']}],{lookup:{...lookup,interests:['管风琴']},readResult:readGroup});
 assert.ifError(noRecommendation.error);assert.doesNotMatch(noRecommendation.finished.at(-1).result.answer,/合成游戏模组/);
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
 console.log('Workspace capacity passed: first request, multi-step 32K context, bounded protocol repair and honest local refusal; synthetic only.');
})().catch(error=>{console.error(error);process.exitCode=1;});
