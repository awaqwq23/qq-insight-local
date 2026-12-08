const workspaceUI={conversation:'',attachments:[],request:0,listRequest:0,scope:'',session:'',head:'',chats:[],turns:[],offset:0,edit:'',runs:new Map(),detached:[],switchingBranches:new Set()};
const workspaceSessionRuns=(session=workspaceUI.session)=>[...workspaceUI.runs.values(),...workspaceUI.detached].filter(run=>run.scope===workspaceUI.scope&&run.session===session);
const workspaceSessionBusy=(session=workspaceUI.session)=>workspaceSessionRuns(session).length>0;
Object.defineProperty(workspaceUI,'busy',{get:()=>workspaceSessionBusy()});
const workspaceScope=()=>{const s=activeScope();return s.platform+'/'+s.account_id+'/'+workspaceUI.conversation;};
const workspacePendingTurn=run=>({id:'pending:'+run.clientId,question:run.question,answer:run.message||'正在思考中…',status:'thinking',created_at:new Date().toISOString(),source_messages:0,steps:[],attachments:run.attachments,artifacts:[]});

const workspaceDraftKey=(scope=workspaceUI.scope,session=workspaceUI.session)=>'qq-insight:composer:'+JSON.stringify([scope,session]);
const unsavedDrafts=new Map();
function readWorkspaceDraft(key){
 if(unsavedDrafts.has(key))return unsavedDrafts.get(key);
 try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
}
function writeWorkspaceDraft(key,draft){
 const value=draft&&(draft.text||draft.edit||draft.attachments?.length)?draft:null;
 try{
  if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);
  unsavedDrafts.delete(key);
 }catch{
  if(!unsavedDrafts.has(key))toast('本机草稿保存失败，当前窗口仍保留输入。','error');
  unsavedDrafts.set(key,value);
 }
}
function saveWorkspaceDraft(){
 if(workspaceUI.scope)writeWorkspaceDraft(workspaceDraftKey(),{text:$('#workspace-agent-question').value,edit:workspaceUI.edit,attachments:workspaceUI.attachments.map(({id,filename})=>({id,filename}))});
}
function showWorkspaceDraft(draft){
 $('#workspace-agent-question').value=draft?.text||'';
 workspaceUI.edit=draft?.edit||'';workspaceUI.attachments=draft?.attachments||[];
}

function resetWorkspaceChats(conversation=''){
 saveWorkspaceDraft();
 if($('#chat-memory-dialog')?.open)closeChatMemory();
 workspaceUI.conversation=conversation;workspaceUI.detached=[];workspaceUI.head='';
 workspaceUI.request++;workspaceUI.listRequest++;workspaceUI.scope=workspaceScope();workspaceUI.session='';workspaceUI.chats=[];workspaceUI.turns=[];workspaceUI.edit='';
 $('#workspace-chat-list').replaceChildren();$('#workspace-agent-history').replaceChildren();showWorkspaceDraft(readWorkspaceDraft(workspaceDraftKey()));$('#workspace-agent-status').textContent='';
 $('#workspace-chat-title').textContent='新对话';$('#workspace-chat-rename').disabled=true;
 for(const id of ['workspace-chat-rename-form','workspace-chat-edit-note','workspace-chat-branch-field','workspace-turn-more','workspace-chat-more'])$('#'+id).hidden=true;
}

function renderWorkspaceControls(){
 const scopeBox=$('#workspace-query-scope'),latest=workspaceUI.turns.at(-1),target=latest?.query_scope;
 scopeBox.hidden=!target||!!workspaceUI.edit||workspaceUI.busy;
 if(scopeBox.hidden)scopeBox.open=false;
 if(target){
  const kind=target.kind==='group'?'群聊':'私聊';
  $('#workspace-query-label').textContent=kind+' · '+target.title+(target.sender?' · '+(target.sender_label||target.sender):'')+' · '+(target.date||'已导入范围')+(latest.source_messages?' · 已核对 '+latest.source_messages+' 条':latest.steps?.some(s=>s.name==='statistics')?' · 本地统计':'')+'　修改范围';
  if(scopeBox.dataset.turn!==latest.id||!scopeBox.open){
   scopeBox.dataset.turn=latest.id;$('#workspace-query-name').value=target.title;$('#workspace-query-name').readOnly=!!workspaceUI.conversation;
   $('#workspace-query-day').value=target.date;$('#workspace-query-member').value=target.sender_label||target.sender||'';$('#workspace-query-member-field').hidden=!target.sender;
  }
 }

 const runs=workspaceSessionRuns(),own=!!runs.length,current=runs.at(-1);
 const switching=workspaceUI.switchingBranches.has(workspaceDraftKey());
 $('#workspace-agent-run').disabled=switching||(own&&!workspaceUI.session);
 $('#workspace-agent-attach').disabled=own&&!workspaceUI.session;
 $('#workspace-agent-cancel').hidden=!own;$('#workspace-agent-cancel').disabled=!own||runs.every(run=>run.stopping);
 $('#workspace-agent-run').textContent=own?'发送并排队':workspaceUI.edit?'修改并重新生成':'发送';$('#workspace-chat-edit-note').hidden=!workspaceUI.edit;
 if(current)$('#workspace-agent-status').textContent=current.message||'正在思考中…';
 renderChatAttachments();
 $('#workspace-chat-branch').disabled=own||switching;$('#workspace-chat-rename').disabled=!workspaceUI.session;
}

async function loadWorkspaceHistory(append=false){
 if(workspaceUI.scope!==workspaceScope())resetWorkspaceChats(workspaceUI.conversation);
 const scope=activeScope(),token=++workspaceUI.listRequest,key=workspaceScope();
 if(!scope.account_id||scope.platform!=='qq'){$('#workspace-agent-history').textContent='请先选择已导入记录的QQ账号。';return;}
 try{
  const result=await rpc('workspace.chat.list',{account_id:scope.account_id,conversation_id:workspaceUI.conversation,offset:append?workspaceUI.chats.length:0,limit:50});
  if(token!==workspaceUI.listRequest||key!==workspaceScope())return;
  workspaceUI.chats=append?[...workspaceUI.chats,...result.items]:result.items;renderWorkspaceChatList();$('#workspace-chat-more').hidden=!result.has_more;
  if(!workspaceUI.session&&workspaceUI.busy)renderWorkspaceTurns();
  else if(!workspaceUI.session&&workspaceUI.chats.length&&!readWorkspaceDraft(workspaceDraftKey()))await selectWorkspaceChat(workspaceUI.chats[0].id);
  else if(workspaceUI.session)await loadWorkspaceSession();
  else{$('#workspace-agent-history').innerHTML='<div class="agent-chat-empty"><h3>开始一个新对话</h3><p>可以连续追问、调整要求，或修改旧问题重新生成。每个对话独立保存。</p></div>';$('#workspace-agent-suggestions').hidden=!!workspaceUI.conversation;}
 }catch(error){if(token===workspaceUI.listRequest&&key===workspaceScope())$('#workspace-agent-status').textContent=errorMessage(error);}
 renderWorkspaceControls();
}

function renderWorkspaceChatList(){
 $('#workspace-chat-list').innerHTML=workspaceUI.chats.map(chat=>{const runs=workspaceSessionRuns(chat.id),state=runs.length?` · ${runs.some(run=>run.queued)?'排队中':'思考中'}`:chat.status==='running'?' · 思考中':'';return `<button class="agent-chat-item ${chat.id===workspaceUI.session?'active':''}" type="button" data-workspace-chat="${escapeHtml(chat.id)}" ${chat.id===workspaceUI.session?'aria-current="page"':''}><strong>${escapeHtml(chat.title)}</strong><small>${escapeHtml(new Date(chat.updated_at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))}${state}</small></button>`;}).join('');
 $('#workspace-chat-list').querySelectorAll('[data-workspace-chat]').forEach(button=>button.addEventListener('click',()=>{$('#workspace-chat-menu').open=false;selectWorkspaceChat(button.dataset.workspaceChat);}));
}

async function selectWorkspaceChat(id){
 saveWorkspaceDraft();
 workspaceUI.session=id;workspaceUI.head='';workspaceUI.offset=0;workspaceUI.turns=[];workspaceUI.detached=[];workspaceUI.request++;
 showWorkspaceDraft(readWorkspaceDraft(workspaceDraftKey()));
 $('#workspace-chat-rename-form').hidden=true;$('#workspace-agent-status').textContent='';$('#workspace-agent-history').replaceChildren();
 renderWorkspaceChatList();renderWorkspaceControls();await loadWorkspaceSession();
}

async function loadWorkspaceSession(older=false){
 const session=workspaceUI.session,scope=activeScope(),key=workspaceScope(),token=++workspaceUI.request;if(!session)return;
 const container=$('#workspace-agent-history');container.setAttribute('aria-busy','true');
 try{
  const [result,status]=await Promise.all([
   rpc('workspace.chat.get',{account_id:scope.account_id,session_id:session,offset:older?workspaceUI.offset:0,limit:50}),
   window.qqInsight.workspaceAgentStatus?.()
  ]);
  if(token!==workspaceUI.request||key!==workspaceScope()||session!==workspaceUI.session)return;
  workspaceUI.detached=(status?.runs||[]).filter(run=>run.account_id===scope.account_id&&run.session_id===session&&!workspaceUI.runs.has(run.client_id)).map(run=>({scope:key,session,clientId:run.client_id,message:run.message,queued:run.queued}));
  const scroll=container.scrollTop,oldHeight=container.scrollHeight;
  const atBottom=oldHeight-scroll-container.clientHeight<48;
  const newHistory=!workspaceUI.turns.length;
  const activeBefore=workspaceUI.turns.some(turn=>['thinking','running'].includes(turn.status));
  const items=result.items.map(run=>run.status==='running'?{...run,answer:status?.runs?.find(task=>task.run_id===run.id)?.message||'正在处理这次提问…'}:run);
  if(older)workspaceUI.turns=[...items,...workspaceUI.turns];
  else{
   const local=workspaceSessionRuns().filter(run=>run.turn&&!items.some(turn=>run.runId&&turn.id===run.runId)).map(run=>run.turn);
   workspaceUI.turns=[...items,...local];
  }
  workspaceUI.offset=result.next_offset;
  $('#workspace-chat-title').textContent=result.session.title;if($('#workspace-chat-rename-form').hidden)$('#workspace-chat-name').value=result.session.title;$('#workspace-turn-more').hidden=!result.has_more;
  $('#workspace-chat-branch-field').hidden=result.branches.length<=1;
  $('#workspace-chat-branch').innerHTML=result.branches.map(branch=>`<option value="${escapeHtml(branch.id)}">${escapeHtml(new Date(branch.created_at).toLocaleString('zh-CN'))} · ${escapeHtml(branch.question.slice(0,36))}</option>`).join('');
  workspaceUI.head=result.session.head_id;$('#workspace-chat-branch').value=workspaceUI.head;
  renderWorkspaceTurns();refreshChatCoverage();$('#workspace-agent-suggestions').hidden=workspaceUI.turns.length>0||!!workspaceUI.conversation;renderWorkspaceControls();if(older)container.scrollTop=scroll+container.scrollHeight-oldHeight;
  else if(newHistory||activeBefore&&atBottom){
   const turn=container.querySelector('.agent-chat-turn:last-child');
   const anchor=turn&&turn.offsetHeight>container.clientHeight?turn.querySelector('.agent-assistant-message'):turn;
   if(anchor)container.scrollTop+=anchor.getBoundingClientRect().top-container.getBoundingClientRect().top-12;
  }else container.scrollTop=scroll;
 }catch(error){if(token===workspaceUI.request&&key===workspaceScope())$('#workspace-agent-status').textContent=errorMessage(error);}
 finally{if(token===workspaceUI.request)container.setAttribute('aria-busy','false');}
}

function renderChatAnswer(text){
 const inline=value=>escapeHtml(value).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
 const lines=String(text).split('\n'),out=[];let paragraph=[],code=null,list='';
 const flush=()=>{if(paragraph.length){out.push('<p>'+inline(paragraph.join('\n'))+'</p>');paragraph=[];}if(list){out.push('</'+list+'>');list='';}};
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^\s*```/.test(line)){
   flush();if(code!==null){out.push('<pre><code>'+escapeHtml(code.join('\n'))+'</code></pre>');code=null;}else code=[];continue;
  }
  if(code!==null){code.push(line);continue;}
  const heading=line.match(/^(#{1,3})\s+(.+)$/),item=line.match(/^\s*(?:([-*])|\d+[.)])\s+(.+)$/);
  if(heading){flush();const level=heading[1].length+2;out.push('<h'+level+'>'+inline(heading[2])+'</h'+level+'>');}
  else if(item){if(paragraph.length)flush();const type=item[1]?'ul':'ol';if(type!==list){flush();out.push('<'+type+'>');list=type;}out.push('<li>'+inline(item[2])+'</li>');}
  else if(!line.trim())flush();
  else{if(list)flush();paragraph.push(line);}
 }
 flush();if(code!==null)out.push('<pre><code>'+escapeHtml(code.join('\n'))+'</code></pre>');
 return out.join('');
}

function renderCitedAnswer(run){
 const answer=run.answer||run.error||(run.status==='running'?'正在读取当前对话与聊天工作区…':'');
 const citations=(run.citations||[]).map(c=>({...c,at:answer.indexOf(c.quote)})).filter(c=>c.quote&&c.at>=0).sort((a,b)=>a.at-b.at);
 if(!citations.length)return renderChatAnswer(answer);
 const parts=[];let offset=0;
 for(const c of citations){
  if(c.at<offset)continue;
  parts.push(renderChatAnswer(answer.slice(offset,c.at)));
  parts.push('<div class="workspace-quotation">'+renderChatAnswer(c.quote)+'<button type="button" class="text-button" data-source-run="'+escapeHtml(run.id)+'" data-source-ref="'+escapeHtml(c.reference)+'">查看原消息</button></div>');
  offset=c.at+c.quote.length;
 }
 parts.push(renderChatAnswer(answer.slice(offset)));return parts.join('');
}

function renderWorkspaceTurns(){
 const container=$('#workspace-agent-history');
 container.innerHTML=workspaceUI.turns.map(run=>`<article class="agent-chat-turn"><div class="agent-user-message"><span>你</span><p>${escapeHtml(run.question)}</p><div class="chat-attachments">${(run.attachments||[]).map(file=>`<span>▧ ${escapeHtml(file.filename)}</span>`).join('')}</div><button class="text-button" type="button" data-edit-workspace="${escapeHtml(run.id)}" ${workspaceUI.busy?'disabled':''}>修改问题</button></div><div class="agent-assistant-message"><div class="agent-answer-heading"><strong>QQ Insight</strong><small>${escapeHtml(({thinking:'正在思考中',running:'正在处理…',completed:'',needs_input:'待补充',partial:'部分结果',failed:'失败',cancelled:'已取消',interrupted:'已中断'})[run.status]||'')}</small></div><div class="workspace-answer">${renderCitedAnswer(run)}</div>${run.steps.length?`<details><summary>${run.steps.some(step=>step.name==='student_cards')?'核对 '+formatNumber(run.steps.filter(step=>step.name==='student_cards').reduce((count,step)=>count+(step.member_count||0),0))+' 位成员':'读取 '+formatNumber(run.source_messages||0)+' 条来源消息'} · 查看过程</summary><ol>${run.steps.map(step=>`<li>${escapeHtml(({student_cards:'核对本地群名片名单',chat_history:'回读本对话',conversations:'检索会话',people:'查找人物',read_context:'读取记录与上下文',search_messages:'批量检索聊天',export_messages:'导出消息原文',statistics:'原记录统计',export_order:'导出发言顺序',write_markdown:'生成Markdown',images:'检索图片',inspect_image:'读取图片像素',analyze_members:'分批完善成员阶段画像',compress_context:'保存压缩上下文',memory_validation:'人物观察校验',save_image:'保存图片',memory:'读取记忆',update_memory:'更新记忆',update_agent:'保存会话设定',update_self:'保存我的设置',attachments:'查找附件',inspect_attachment:'阅读附件'})[step.name]||step.name)}${step.name==='student_cards'?'：'+formatNumber(step.member_count||0)+' 位成员，'+formatNumber(step.batches||0)+' 批':''}${step.selected_messages!==undefined?'：'+formatNumber(step.selected_messages)+' 条，复用 '+formatNumber(step.reused_messages||0)+' 条，'+(step.short_context||step.reading_mode==='original'?'原文读取 ':'待压缩 ')+formatNumber(step.raw_messages||0)+' 条':''}${step.compressed_messages!==undefined?'：'+formatNumber(step.compressed_messages)+' 条已保存':''}${step.missing_images?' · 跳过缺图 '+formatNumber(step.missing_images)+' 张':''}${step.notes?.length||step.validation_notes?.length?' · 跳过 '+formatNumber((step.notes||step.validation_notes).length)+' 条无效人物观察':''}${step.error?'：'+escapeHtml(step.error):''}</li>`).join('')}</ol></details>`:''}<div class="workspace-artifacts">${run.artifacts.map(file=>`<div><strong>${escapeHtml(file.filename)}</strong> <small>${formatNumber(file.bytes)} 字节</small><button class="text-button" data-workspace-artifact="${escapeHtml(file.artifact_id)}" data-action="open">打开</button><button class="text-button" data-workspace-artifact="${escapeHtml(file.artifact_id)}" data-action="save">另存为</button></div>`).join('')}</div><div class="agent-turn-actions"><button class="text-button" type="button" data-retry-workspace="${escapeHtml(run.id)}" ${workspaceUI.busy?'disabled':''}>重新生成</button>${['failed','cancelled','interrupted'].includes(run.status)?`<button class="text-button" type="button" data-delete-workspace="${escapeHtml(run.id)}">删除失败记录（保留账本）</button>`:''}</div></div></article>`).join('')||'<div class="agent-chat-empty"><h3>想聊些什么？</h3><p>本对话自动保存，可以随时回来继续。</p></div>';
 const scope=activeScope(),session=workspaceUI.session;
 container.querySelectorAll('[data-source-ref]').forEach(button=>button.addEventListener('click',()=>{
  saveWorkspaceDraft();
  openMessageContext(null,{session,run:button.dataset.sourceRun,reference:button.dataset.sourceRef,chatScope:workspaceScope(),
   scroll:container.scrollTop,buttonTop:button.getBoundingClientRect().top-container.getBoundingClientRect().top});
 }));
 container.querySelectorAll('[data-edit-workspace],[data-retry-workspace]').forEach(button=>button.addEventListener('click',()=>{
  const id=button.dataset.editWorkspace||button.dataset.retryWorkspace,run=workspaceUI.turns.find(row=>row.id===id);if(!run||workspaceUI.busy)return;
  workspaceUI.edit=id;workspaceUI.attachments=run.attachments||[];$('#workspace-agent-question').value=run.question;saveWorkspaceDraft();renderWorkspaceControls();$('#workspace-agent-question').focus();if(button.dataset.retryWorkspace)$('#workspace-agent-form').requestSubmit();
 }));
 container.querySelectorAll('[data-delete-workspace]').forEach(button=>button.addEventListener('click',async()=>{
  button.disabled=true;try{await rpc('workspace.history.delete',{account_id:scope.account_id,run_id:button.dataset.deleteWorkspace});if(session===workspaceUI.session&&scope.account_id===activeScope().account_id)await loadWorkspaceHistory();}catch(error){button.disabled=false;toast(errorMessage(error),'error');}
 }));
 container.querySelectorAll('[data-workspace-artifact]').forEach(button=>button.addEventListener('click',async()=>{
  button.disabled=true;try{await window.qqInsight.workspaceArtifact({account_id:scope.account_id,artifact_id:button.dataset.workspaceArtifact,action:button.dataset.action});}catch(error){toast(errorMessage(error),'error');}finally{button.disabled=false;}
 }));
}

function bindNewWorkspaceChat(id,scope=workspaceUI.scope){
 // The first server-side session takes over the unsent follow-up in the empty composer.
 const oldKey=workspaceDraftKey(scope,'');
 if(scope===workspaceUI.scope&&!workspaceUI.session){saveWorkspaceDraft();workspaceUI.session=id;}
 writeWorkspaceDraft(workspaceDraftKey(scope,id),readWorkspaceDraft(oldKey));writeWorkspaceDraft(oldKey,null);
}
const pendingNewChats=new Map();
function requestWorkspaceChat(){
 const key=workspaceScope(),params={account_id:activeScope().account_id,conversation_id:workspaceUI.conversation};
 if(workspaceUI.session)return rpc('workspace.chat.create',params);
 if(!pendingNewChats.has(key))pendingNewChats.set(key,rpc('workspace.chat.create',params).finally(()=>pendingNewChats.delete(key)));
 return pendingNewChats.get(key);
}
async function createWorkspaceChat(){
 const key=workspaceScope(),previous=workspaceUI.session,chat=await requestWorkspaceChat();
 if(key!==workspaceScope())return '';
 if(workspaceUI.session===chat.id||(!previous&&!workspaceUI.session&&workspaceUI.busy))return chat.id;
 if(workspaceUI.session!==previous)return '';
 if(!previous)bindNewWorkspaceChat(chat.id);
 await selectWorkspaceChat(chat.id);await loadWorkspaceHistory();return chat.id;
}

document.addEventListener('DOMContentLoaded',()=>{
 for(const id of ['workspace-chat-new','workspace-chat-create'])$('#'+id).addEventListener('click',()=>{$('#workspace-chat-menu').open=false;createWorkspaceChat().catch(error=>toast(errorMessage(error),'error'));});
 $('#workspace-chat-more').addEventListener('click',()=>loadWorkspaceHistory(true));$('#workspace-turn-more').addEventListener('click',()=>loadWorkspaceSession(true));
 $('#workspace-chat-rename').addEventListener('click',()=>{$('#workspace-chat-rename-form').hidden=false;$('#workspace-chat-name').focus();});
 $('#workspace-chat-rename-cancel').addEventListener('click',()=>$('#workspace-chat-rename-form').hidden=true);
 $('#workspace-chat-rename-form').addEventListener('submit',async event=>{
  event.preventDefault();const session=workspaceUI.session,scope=activeScope();
  try{await rpc('workspace.chat.rename',{session_id:session,account_id:scope.account_id,title:$('#workspace-chat-name').value});if(session===workspaceUI.session&&scope.account_id===activeScope().account_id){$('#workspace-chat-rename-form').hidden=true;await loadWorkspaceHistory();}}catch(error){toast(errorMessage(error),'error');}
 });
 $('#workspace-chat-branch').addEventListener('change',async()=>{
  const session=workspaceUI.session,key=workspaceScope(),oldHead=workspaceUI.head,head=$('#workspace-chat-branch').value;
  const draftKey=workspaceDraftKey(key,session),branchKey=id=>workspaceDraftKey(key,[session,id]);
  const visible=()=>key===workspaceScope()&&session===workspaceUI.session;
  if(workspaceUI.switchingBranches.has(draftKey))return;
  workspaceUI.switchingBranches.add(draftKey);renderWorkspaceControls();
  try{
   await rpc('workspace.chat.select',{session_id:session,account_id:activeScope().account_id,head_id:head});
   if(visible())saveWorkspaceDraft();
   writeWorkspaceDraft(branchKey(oldHead),readWorkspaceDraft(draftKey));
   const draft=readWorkspaceDraft(branchKey(head));writeWorkspaceDraft(draftKey,draft);writeWorkspaceDraft(branchKey(head),null);
   if(visible()){workspaceUI.head=head;showWorkspaceDraft(draft);renderWorkspaceControls();await loadWorkspaceSession();}
  }catch(error){if(visible()){$('#workspace-chat-branch').value=workspaceUI.head;toast(errorMessage(error),'error');}}
  finally{workspaceUI.switchingBranches.delete(draftKey);if(visible())renderWorkspaceControls();}
 });
 $('#workspace-chat-edit-cancel').addEventListener('click',()=>{workspaceUI.edit='';workspaceUI.attachments=[];$('#workspace-agent-question').value='';saveWorkspaceDraft();renderWorkspaceControls();});
 $('#workspace-query-apply').addEventListener('click',()=>{
  const target=workspaceUI.turns.at(-1)?.query_scope;
  if(!target||workspaceUI.busy)return;
  const name=$('#workspace-query-name').value.trim(),date=$('#workspace-query-day').value.trim(),member=$('#workspace-query-member').value.trim();
  if(!name||!date||target.sender&&!member){toast('请填写会话、日期及所选成员。','error');return;}
  const input=$('#workspace-agent-question'),body=input.value.replace(/^查询范围：[^\n]*。\n/,'').trim()||'沿用上一个问题。';
  const memberKey=name===target.title&&member===target.sender_label?target.sender:member;
  input.value='查询范围：'+(target.kind==='group'?'群聊':'私聊')+'「'+name+'」；日期：'+date+(target.sender?'；成员：'+memberKey:'')+'。\n'+body;
  $('#workspace-query-scope').open=false;saveWorkspaceDraft();input.focus();
 });
 $('#workspace-agent-question').addEventListener('input',saveWorkspaceDraft);
 $('#workspace-agent-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const scope=activeScope(),key=workspaceScope(),conversation=workspaceUI.conversation;
  const text=$('#workspace-agent-question').value,question=text.trim();
  if(!scope.account_id||scope.platform!=='qq'||!question){toast('请选择QQ账号并填写问题。','error');return;}
  if($('#workspace-agent-run').disabled)return;
  const clientId=crypto.randomUUID(),queued=workspaceUI.busy;
  const draft={text,attachments:workspaceUI.attachments.slice(),edit:workspaceUI.edit};
  const run={clientId,scope:key,account:scope.account_id,session:workspaceUI.session,question,attachments:draft.attachments,
   queued,message:queued?'排队中，前一条完成后继续…':'正在思考中…',runId:'',stopping:false};
  const visible=()=>workspaceScope()===key&&workspaceUI.session===run.session;
  run.turn=workspacePendingTurn(run);workspaceUI.runs.set(clientId,run);
  showWorkspaceDraft(null);saveWorkspaceDraft();
  workspaceUI.turns.push(run.turn);renderWorkspaceTurns();renderWorkspaceControls();
  $('#workspace-agent-suggestions').hidden=true;
  const history=$('#workspace-agent-history');history.scrollTop=history.scrollHeight;
  $('#workspace-agent-question').focus();
  try{
   if(!run.session){
    const chat=await requestWorkspaceChat();
    const wasVisible=visible();bindNewWorkspaceChat(chat.id,key);
    run.session=chat.id;
    if(wasVisible){workspaceUI.chats=[chat,...workspaceUI.chats.filter(item=>item.id!==chat.id)];renderWorkspaceChatList();}
    if(run.stopping)throw new Error('已停止生成。');
    renderWorkspaceControls();
   }
   run.submitted=true;
   const result=await window.qqInsight.runWorkspaceAgent({account_id:scope.account_id,session_id:run.session,conversation_id:conversation,question,edit_run_id:draft.edit,attachment_ids:draft.attachments.map(file=>file.id),client_id:clientId});
   if(visible())$('#workspace-agent-status').textContent=result.status==='completed'?'已保存，可以继续追问或修改。':({partial:'已保存核验到的部分结果。',needs_input:'请在下方补充，继续当前问题。',failed:'尚未完成，进度和文件已保存。',cancelled:'已停止生成。'})[result.status]||result.status;
  }catch(error){
   const draftKey=workspaceDraftKey(key,run.session);
   if(visible())saveWorkspaceDraft();
   if(!readWorkspaceDraft(draftKey)&&(!run.stopping||!run.submitted)){
    writeWorkspaceDraft(draftKey,draft);
    if(visible())showWorkspaceDraft(draft);
   }
   if(visible()){
    $('#workspace-agent-status').textContent=run.stopping?'已停止生成。':errorMessage(error);
    if(!run.stopping)toast(errorMessage(error),'error');
   }
  }finally{
   workspaceUI.runs.delete(clientId);
   if(visible()&&!run.submitted)workspaceUI.turns=workspaceUI.turns.filter(turn=>turn!==run.turn);
   if(key===workspaceScope()){
    renderWorkspaceControls();
    if(visible())await loadWorkspaceHistory();else renderWorkspaceChatList();
   }
  }
 });
 $('#workspace-agent-question').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();$('#workspace-agent-form').requestSubmit();}});
 $('#workspace-agent-cancel').addEventListener('click',async()=>{
  const runs=workspaceSessionRuns(),session=workspaceUI.session,key=workspaceScope();if(!runs.length)return;
  for(const run of runs){run.stopping=true;run.message='正在停止生成…';}
  renderWorkspaceControls();
  try{if(session)await window.qqInsight.cancelWorkspaceAgent({account_id:activeScope().account_id,session_id:session});}
  catch(error){
   for(const run of runs){run.stopping=false;run.message='停止失败，可再次尝试。';}
   if(key===workspaceScope()&&session===workspaceUI.session){toast(errorMessage(error),'error');renderWorkspaceControls();}
  }
 });
 $('#workspace-agent-refresh').addEventListener('click',()=>loadWorkspaceHistory());
 $('#workspace-agent-suggestions').querySelectorAll('[data-question]').forEach(button=>button.addEventListener('click',()=>{$('#workspace-agent-question').value=button.dataset.question;saveWorkspaceDraft();$('#workspace-agent-question').focus();}));
 window.qqInsight?.onWorkspaceProgress?.(payload=>{
  const run=workspaceUI.runs.get(payload.client_id);
  if(payload.finished){
   if(!run&&payload.account_id===activeScope().account_id&&payload.session_id===workspaceUI.session){
    $('#workspace-agent-status').textContent='';loadWorkspaceSession();
   }
   return;
  }
  if(run){
   if(payload.run_id)run.runId=payload.run_id;
   run.queued=payload.queued===true;run.message=run.stopping?'正在停止生成…':payload.message||'正在思考中…';run.turn.answer=run.message;
   if(run.account===activeScope().account_id&&run.session===workspaceUI.session){
    $('#workspace-agent-status').textContent=run.message;
    const turn=workspaceUI.turns.find(t=>t.id===run.runId&&t.status==='running');if(turn)turn.answer=run.message;
    if(!run.queued&&payload.run_id&&!run.historyLoaded){run.historyLoaded=true;loadWorkspaceSession();}
    renderWorkspaceTurns();
   }
  }
  renderWorkspaceChatList();
 });
});
