const assert=require('node:assert/strict'),cp=require('node:child_process');
const {createWorkspaceAgent}=require('../src/desktop/main/workspace-agent');
const tools=JSON.parse(cp.execFileSync('py',['-3.14','-c','import json;from local_assistant.workspace_agent import TOOLS;print(json.dumps(TOOLS,ensure_ascii=False))'],{encoding:'utf8',env:{...process.env,PYTHONPATH:'src/core',PYTHONUTF8:'1'},windowsHide:true}));
const profile={id:'synthetic-capacity',model:'synthetic',provider:'openai-compatible',baseUrl:'https://example.test/v1',limits:{context_tokens:32768,output_tokens:8192}};
const store={data:{activeAccountId:'synthetic',activeModelProfileId:profile.id,modelProfiles:[profile]},getModelApiKey:()=> 'synthetic'};
// Simulated provider tokenizer counts two UTF-8 bytes per token.
const promptTokens=request=>Math.ceil(Buffer.byteLength(request.system+request.user)/2);
async function run(responses,{padding=0,budget=8192,readResult,finishError,focused,upstreamError,lookup,pick_followup,previousTurns=[],memoryContext={}}={}){
 let calls=0;const rejected=[],requests=[],finished=[];
 const agent=createWorkspaceAgent({settings:()=>store,rpc:async(method,p)=>{
  if(method==='workspace.begin')return {lookup,pick_followup,focused_read:focused,run_id:'synthetic-run',session_id:'synthetic-chat',tools,allowed_kinds:['c2c'],previous_turns:previousTurns,memory_context:memoryContext,context_notice:{},task:{request:'今天我有哪些私聊没回复，有什么重要的事？'}};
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
 const probe={index:2,representative:'r2',reason:'约球时间',opener:true,records:[['r1','2026-01-01 10:00','甲','去球场吗？'],['r2','2026-01-01 10:02','乙','我也来']]};
 const initiator=await run([{opening:'r1'}],{pick_followup:probe});
 assert.ifError(initiator.error);assert.equal(initiator.calls,1);assert.deepEqual(initiator.finished.at(-1).result.evidence_ids,['r1']);assert.match(initiator.finished.at(-1).result.answer,/10:00 · 甲/);
 assert.match(initiator.requests[0].system,/JSON/);assert.ok(initiator.requests[0].max_tokens>512);
 const rejectedOpener=await run([],{pick_followup:probe,upstreamError:Object.assign(Error('模型接口 HTTP 400'),{code:'MODEL_HTTP_ERROR'})});
 assert.ifError(rejectedOpener.error);const fallback=rejectedOpener.finished.at(-1).result;assert.equal(fallback.partial_analysis,true);assert.deepEqual(fallback.evidence_ids,['r2']);assert.match(fallback.answer,/发起人未确认/);
 const unknownStart=await run([{opening:'r99'}],{pick_followup:probe});
 assert.ifError(unknownStart.error);assert.match(unknownStart.finished.at(-1).result.answer,/无法确定谁最先/);
 const courseRows=['A 实验周二 17:00 上交','B 报告周三 18:00 交','A 调整到 23:30','A 取消，B 截止照旧','B 可以补交到周四'].map((v,i)=>['r'+i,'d'+(i%2),'12:00','p0',v,{}]);
 const homework=await run([({records})=>{assert.equal(records.length,5);return {answer:'A 曾改至 23:30，随后取消。B 原定周三 18:00，允许周四补交。',references:['r0','r2','r3','r1','r4']};}],{lookup:{...lookup,mode:'course',request:'整理所有要完成或上交的任务，区分改期、取消和补交。'},readResult:({name})=>name==='statistics'?{totals:{messages:5}}:{days:{d0:'2026-01-01',d1:'2026-01-02'},people:{p0:{name:'合成人'}},messages:courseRows,has_more:false}});
 assert.ifError(homework.error);assert.equal(homework.calls,1);assert.match(homework.finished.at(-1).result.answer,/已核对全部 5 条/);assert.deepEqual(homework.finished.at(-1).result.evidence_ids,['r0','r2','r3','r1','r4']);
 const sportsRows=['刚买了球拍','啊','打不打？','去上次的场地吧'].map((t,i)=>['r'+i,'d0','18:19','p0',t,{}]);
 const invite=await run([{answer:'有人发起邀请并讨论场地，未说明人数。',references:['r2','r3']}],{lookup:{...lookup,request:'找球搭子，约起来了没有，缺不缺人？',interests:['球拍','约球'],semantic:true},readResult:({name,arguments:args})=>{
  if(name==='statistics')return {totals:{messages:args.queries?1:4}};
  assert.equal(args.queries,undefined);return {days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:sportsRows,has_more:false};
 }});
 assert.ifError(invite.error);assert.match(invite.finished.at(-1).result.answer,/已核对该范围全部 4 条/);assert.match(invite.finished.at(-1).result.answer,/打不打/);
 const saleLookup={...lookup,request:'我需要在宿舍做面包，帮我挑一条真实出售的聊天。',semantic:true};
 const sale=await run([{terms:['烤箱','面包机']},{recommendations:[{reason:'有群友正在出售。',brief:'可看这条出售信息。',references:['r1']}]}],{lookup:saleLookup,readResult:({name,arguments:args})=>{
  if(name==='statistics')return {totals:{messages:args.queries?1:500}};
  assert.deepEqual(args.queries,['烤箱','面包机']);assert.equal(args.neighbors,2);
  return {days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:[['r0','d0','10:00','p0','能发张照片吗？',{}],['r1','d0','10:01','p0','出一台烤箱。',{}]],has_more:false};
 }});
 assert.ifError(sale.error);assert.equal(sale.calls,2);assert.match(sale.finished.at(-1).result.answer,/群消息 500 条.*相邻发言共核对 2 条/);assert.match(sale.finished.at(-1).result.answer,/出一台烤箱/);
 const limitedRows=Array.from({length:40},(_,i)=>['r'+i,'d0','10:00','p0','合成讨论'+i,{}]);
 const capped=await run([picks],{lookup:picksLookup,readResult:({name,arguments:args})=>{
  if(name==='statistics')return {totals:{messages:2000}};
  assert.equal(args.offset,0);return {days:{d0:'2026-01-01'},people:{p0:{name:'合成人'}},messages:limitedRows,has_more:true,next_offset:40};
 }});
 assert.ifError(capped.error);assert.equal(capped.calls,1);assert.match(capped.finished.at(-1).result.answer,/先核对其中 40 条，余下材料未评估/);
 const noRecommendation=await run([{answer:'没有找到相关讨论。',references:['r570']}],{lookup:{...lookup,interests:['管风琴']},readResult:readGroup});
 assert.ifError(noRecommendation.error);assert.doesNotMatch(noRecommendation.finished.at(-1).result.answer,/合成游戏模组/);
 const offsets=[];
 const overview=await run(['群里主要讨论合成课程。'],{memoryContext:{coverage:{irrelevant:'合成人物'.repeat(20000)},learned_agent:{prompt:'合成无关'.repeat(20000)},settings:{prompt:'保留人工约束'},memory:[{locked:true,subject:'合成',correction:'保留用户更正'}]},previousTurns:[{question:'合成历史',answer:'历史'.repeat(30000)}],focused:{conversation_id:'g',title:'合成群',start:1,end:99999,count:1000,representative_sample:true},readResult:({arguments:a})=>{
  offsets.push(a.offset);assert.deepEqual(a.conversation_ids,['g']);assert.equal(a.start,1);assert.equal(a.end,99999);assert.equal(a._overview,true);assert.equal(a.prefer_cache,undefined);
  return {selected_messages:20,next_offset:a.offset+20,has_more:true,days:{d0:'2026-01-01'},people:{p0:{name:'合成成员'}},messages:Array.from({length:20},(_,i)=>['r'+(a.offset+i),'d0','12:00','p0','合成课程讨论',{}])};
 }});
 assert.ifError(overview.error);assert.equal(overview.calls,1);
 const overviewMaterial=JSON.parse(overview.requests[0].user);assert.equal(overviewMaterial.memory.settings.prompt,'保留人工约束');assert.equal(overviewMaterial.memory.corrections[0].correction,'保留用户更正');assert.equal(overviewMaterial.memory.coverage,undefined);assert.deepEqual(offsets,[0,245,490,735,980]);
 assert.match(overview.finished.at(-1).result.answer,/1000 条.*100 条.*未逐条评估/s);
 assert.ok(Buffer.byteLength(overview.requests[0].system+overview.requests[0].user)+1024<=31232);
 const hugeOverview=await run([],{focused:{conversation_id:'g',title:'合成群',start:1,end:9,count:1000,representative_sample:true},readResult:()=>{throw Object.assign(Error('合成超长记录'),{code:'TOOL_RESULT_TOO_LARGE'});}});
 assert.ifError(hugeOverview.error);assert.equal(hugeOverview.calls,0);assert.equal(hugeOverview.finished.at(-1).result.partial_analysis,true);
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
