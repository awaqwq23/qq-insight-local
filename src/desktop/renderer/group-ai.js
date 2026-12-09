const groupAI = { scope: null, conversation: null, catalog: [], request: 0, tab: 'analysis', busy: false, settings: null, historyRequest: 0, jobPage: 1, itemPage: 1, selectedJob: '' };

function attachConversationActions(id = '') {
  const conversation = state.conversations.find(item => item.id === id) || state.overview?.recent_conversations.find(item => item.id === id);
  const isConversation = ['group','c2c'].includes(conversation?.kind) && $('#message-scope').value === 'conversation';
  const isGroup = isConversation && conversation.kind === 'group';
  $('#message-header .conversation-actions')?.remove();
  $('#message-header').insertAdjacentHTML('beforeend', `<div class="conversation-actions">
    ${isConversation ? '<button type="button" class="primary-button" data-open-ai="analysis">AI聊天</button>' : ''}
    <details id="conversation-tools" class="conversation-tools">
      <summary class="outline-button">其他功能 <span aria-hidden="true">⌄</span></summary>
      <div class="conversation-tools-panel" aria-label="其他功能">
        ${isConversation ? `<p class="tools-section-label">会话</p>
        <button type="button" data-open-ai="settings">记忆与设置</button>
        <button type="button" data-open-ai="history">对话记录</button>` : ''}
        ${isGroup ? `<p class="tools-section-label">本群名单</p>
        <button type="button" data-export="members" title="QQ原昵称与群名片双列导出；仅包含已导入聊天中的发言成员，不是完整群成员名单">导出发言成员<small>本地聊天中发过言的人 · 双名称</small></button>
        <button type="button" data-export="cached_members" title="读取QQ独立成员缓存，包含未发言者；导出前核对人数，缓存可能缺失或过期">导出成员缓存<small>无需管理员 · 可含未发言者</small></button>
        <button type="button" data-export="full_members" title="在QQ群官网扫码登录，读取包含未发言者的名单，核对全部分页后导出；关闭窗口可取消">导出全体成员（官网）<small>需官网访问权限 · 登录后读取</small></button>` : ''}
        <p class="tools-section-label">当前账号</p>
        <button type="button" id="export-groups" data-export="groups" title="导出当前账号本地已导入群，包含群原名称与备注两列">导出群列表<small>群原名／群备注 · 双列导出</small></button>
      </div>
    </details>
  </div>`);
  const menu = $('#conversation-tools');
  const scope = activeScope();
  $('#message-header').querySelectorAll('[data-open-ai], [data-export]').forEach(button => button.addEventListener('click', () => {
    menu.open = false;
    if (menu.contains(button)) menu.querySelector('summary').focus();
    if (scope.account_id !== activeScope().account_id || scope.platform !== activeScope().platform || (isConversation && id !== state.activeConversation)) {
      toast('账号或会话已切换，请重新打开其他功能。'); return;
    }
    if (button.dataset.export) exportRoster(button.dataset.export, button.dataset.export === 'groups' ? '' : id, button);
    else openConversationAgent(id, button.dataset.openAi);
  }));
}
function groupParams() { return { ...groupAI.scope, conversation_id: groupAI.conversation.id }; }
function sameGroup(request) { return request === groupAI.request && groupAI.scope?.account_id === activeScope().account_id && groupAI.scope?.platform === activeScope().platform; }

async function openGroupAI(id, tab = 'analysis', feature = '') {
  const conversation = state.conversations.find(item => item.id === id);
  if (!conversation || conversation.kind !== 'group') { toast('请先从消息浏览中选择一个群。'); showView('conversations'); return; }
  groupAI.scope = activeScope(); groupAI.conversation = conversation;
  $('#ai-memory-list').replaceChildren();$('#ai-person-id').value='';$('#ai-person-cross-group').checked=false;
  groupAI.jobPage=1;groupAI.itemPage=1;groupAI.selectedJob='';
  $('#ai-history-jobs').replaceChildren();$('#ai-history-items').replaceChildren();$('#ai-history-summary').textContent='';$('#ai-history-summary').hidden=true;$('#ai-history-detail').hidden=true;
  $('#ai-jobs-pagination').hidden=true;$('#ai-items-pagination').hidden=true;
  const request = ++groupAI.request;
  $('#ai-group-title').textContent = conversation.title;
  $('#ai-status').textContent = '正在读取本群设置…';
  showView('group-ai');
  try {
    const [catalog, settings] = await Promise.all([rpc('ai.catalog'), rpc('group.get', groupParams())]);
    if (!sameGroup(request)) return;
    groupAI.catalog = catalog.items; groupAI.settings = settings;
    const choices = catalog.items.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('');
    for (const id of ['ai-feature','ai-history-feature']) {
      const previous = $(`#${id}`).value; $(`#${id}`).innerHTML = choices;
      if (catalog.items.some(item => item.id === previous)) $(`#${id}`).value = previous;
    }
    const scheduleItems=catalog.items.filter(item=>item.schedulable!==false);
    const previousSchedule=$('#group-schedule-feature').value;
    $('#group-schedule-feature').innerHTML=scheduleItems.map(item=>`<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('');
    if(scheduleItems.some(item=>item.id===previousSchedule))$('#group-schedule-feature').value=previousSchedule;
    if (feature) { $('#ai-feature').value = feature; $('#ai-history-feature').value = feature; }
    renderGroupSettings(settings); renderPrompt();
    $('#ai-compression').value=settings.compression||'off';$('#ai-length').value=settings.output_chars||500;$('#ai-hierarchical').checked=!!settings.hierarchical;renderCompressionNotice();
    $('#ai-status').textContent = '';
    const model = state.settings?.modelProfiles?.find(item => item.id === state.settings.activeModelProfileId);
    if(model?.limits?.recommended_messages)$('#ai-limit').value=model.limits.recommended_messages;
    $('#ai-model-info').textContent = `当前模型：${model?.model || '尚未配置'}${model?.limits?' · 推荐每次最多 '+formatNumber(model.limits.recommended_messages)+' 条 · 上下文 '+formatNumber(model.limits.context_tokens)+' Token':''} · 本群角色：${settings.effective_role || '未设置'} · ${settings.images ? '已开启图像分析，每段最多2张' : '仅分析文字与引用，图片内容计入覆盖缺口'}`;
    await setAITab(tab);
  } catch { if (sameGroup(request)) $('#ai-status').textContent = '读取失败，请重新打开本群。'; }
}

async function setAITab(tab) {
  groupAI.tab = tab;
  for (const name of ['analysis','settings','history']) $(`#ai-${name}-panel`).hidden = name !== tab;
  document.querySelectorAll('[data-ai-tab]').forEach(button => button.classList.toggle('active',button.dataset.aiTab===tab));
  if (tab === 'history') await loadAIHistory();
}
function renderPrompt() {
  const personStyle=$('#ai-feature').value==='style';$('#ai-person-options').hidden=!personStyle;$('#ai-hierarchical').disabled=personStyle;if(personStyle)$('#ai-hierarchical').checked=true;
  const selected = groupAI.catalog.find(item => item.id === $('#ai-feature').value);
  $('#ai-prompt').textContent = (selected?.prompt || '')+`\n本次输出目标约 ${$('#ai-length').value} 字${$('#ai-hierarchical').checked?'（最终汇总）':'/段'}；消息压缩：${({off:'关闭',balanced:'适度',strong:'强力'})[$('#ai-compression').value]||'关闭'}。实际请求按本次字数覆盖默认长度规则。`;
}
function renderCompressionNotice(){$('#ai-compression-note').hidden=$('#ai-compression').value==='off';renderPrompt();}
function renderGroupSettings(settings) {
  const values = { 'group-category':'category','group-ai-role':'role','group-self-names':'self_names','group-interests':'interests','group-instructions':'instructions','group-favorite-limit':'favorite_daily_limit','group-favorite-storage':'favorite_storage_mb','group-schedule':'schedule_minutes' };
  for (const [id,key] of Object.entries(values)) $(`#${id}`).value = settings[key];
  const scheduleFeature=$('#group-schedule-feature');
  scheduleFeature.value=[...scheduleFeature.options].some(option=>option.value===settings.schedule_feature)?settings.schedule_feature:scheduleFeature.options[0]?.value||'';
  $('#group-compression').value=settings.compression||'off';$('#group-output-chars').value=settings.output_chars||500;
  $('#group-watch-people').value = settings.watch_people.join(', ');
  $('#group-watch-keywords').value = settings.watch_keywords.join(', ');
  for (const [id,key] of [['group-remember','remember'],['group-images','images'],['group-auto-favorite','auto_favorite'],['group-hierarchical','hierarchical']]) $(`#${id}`).checked = !!settings[key];
  const memory=settings.memory_stats || {items:0,people:0};
  $('#group-memory-status').textContent=`本群长期记忆 ${memory.items || 0} 条${memory.people?`，涉及 ${memory.people} 人`:''}`;
}
async function saveGroupSettings(event) {
  event.preventDefault();
  const settings = { category:$('#group-category').value,role:$('#group-ai-role').value,self_names:$('#group-self-names').value,
    watch_people:$('#group-watch-people').value.split(/[,，;；、\s]+/).map(value=>value.trim()).filter(Boolean),
    watch_keywords:$('#group-watch-keywords').value.split(/[,，\n]/).map(value=>value.trim()).filter(Boolean),
    interests:$('#group-interests').value,instructions:$('#group-instructions').value,remember:$('#group-remember').checked,
    images:$('#group-images').checked,auto_favorite:$('#group-auto-favorite').checked,
    favorite_daily_limit:Number($('#group-favorite-limit').value),favorite_storage_mb:Number($('#group-favorite-storage').value),
    schedule_minutes:Number($('#group-schedule').value),schedule_feature:$('#group-schedule-feature').value,
    compression:$('#group-compression').value,output_chars:Number($('#group-output-chars').value),hierarchical:$('#group-hierarchical').checked };
  const params = groupParams(); const request = groupAI.request;
  try { const result = await rpc('group.save',{...params,settings}); if (sameGroup(request)) { groupAI.settings=result; toast('本群设置已保存'); } } catch {}
}

async function startAI(event, jobId = '', featureOverride = '') {
  event?.preventDefault();
  if (groupAI.busy || !groupAI.conversation) return;
  const request = groupAI.request;
  const input = { ...groupParams(),feature:featureOverride || $('#ai-feature').value,options:{mode:$('#ai-mode').value,limit:Number($('#ai-limit').value),
    sender:$('#ai-sender').value.trim(),query:$('#ai-query').value.trim(),goal:$('#ai-goal').value,tone:$('#ai-tone').value,output_chars:Number($('#ai-length').value),compression:$('#ai-compression').value,hierarchical:$('#ai-hierarchical').checked,context_reuse:$('#ai-context-reuse').checked} };
  if(input.feature==='style'&&!jobId){input.options.person_id=$('#ai-person-id').value.trim();input.options.cross_group=$('#ai-person-cross-group').checked;if(!input.options.person_id||!input.options.cross_group){toast('请填写完整 QQ / UID 并选择当前账号跨群范围。','error');return;}}
  if(input.feature==='profile'&&input.options.sender){input.options.person_id=input.options.sender;delete input.options.sender;}
  if(!jobId&&(!Number.isInteger(input.options.output_chars)||input.options.output_chars<1||input.options.output_chars>20000)){toast('输出目标字数须为1–20000的整数。','error');return;}
  if (input.options.mode==='time') {
    input.options.start = Math.floor(new Date($('#ai-start').value).getTime()/1000);
    input.options.end = Math.floor(new Date($('#ai-end').value).getTime()/1000);
    if (!Number.isFinite(input.options.start) || !Number.isFinite(input.options.end) || input.options.end<=input.options.start) { toast('请选择有效的时间段。','error');return; }
  }
  if (jobId) input.job_id = jobId;
  const recommendation=state.settings?.modelProfiles?.find(item=>item.id===state.settings.activeModelProfileId)?.limits?.recommended_messages;
  if(!jobId&&recommendation&&input.options.limit>recommendation){if(!await confirmReadingLimit(input.options.limit,recommendation)||!sameGroup(request)||groupAI.busy)return;}
  groupAI.busy=true; $('#ai-run').disabled=true; $('#ai-cancel').disabled=false;
  $('#ai-status').textContent='正在准备本群分析…';
  try {
    const result=await window.qqInsight.runAI(input);
    if (!sameGroup(request)) return;
    $('#ai-status').textContent=result.message || (result.status==='completed'?'分析完成，已保存历史结果':`分析状态：${statusLabel(result.status)}`);
    $('#ai-history-feature').value=input.feature;
    groupAI.jobPage=1;groupAI.itemPage=1;groupAI.selectedJob=result.job_id || '';
    if(input.feature==='identity'){
      groupAI.settings=await rpc('group.get',groupParams());
      if(sameGroup(request)){renderGroupSettings(groupAI.settings);$('#ai-status').textContent=groupAI.settings.role?`已识别并填入本群角色：${groupAI.settings.role}`:'证据不足，未改动本群角色。';await setAITab('settings');}
    }else await setAITab('history');
  } catch(error) { if(sameGroup(request)){ $('#ai-status').textContent=errorMessage(error);toast(errorMessage(error),'error');await loadAIHistory(); } }
  finally {groupAI.busy=false;$('#ai-run').disabled=false;$('#ai-cancel').disabled=true;}
}
async function guessGroupRole(){
  if(groupAI.busy)return;
  $('#ai-mode').value='recent';
  $('#ai-limit').value=Math.max(500,Number($('#ai-limit').value)||500);
  await startAI(null,'','identity');
}
function statusLabel(status) { return ({queued:'等待分析',running:'分析中',completed:'已完成',failed:'未完成',cancelled:'已取消',interrupted:'可继续',cached:'复用历史',empty:'无新增消息'})[status] || status; }

async function loadAIMemories(){
  const request=groupAI.request;const scope=groupParams();const container=$('#ai-memory-list');container.textContent='正在读取…';
  try{
    const result=await rpc('ai.memory.list',scope);if(!sameGroup(request))return;
    container.innerHTML=result.items.map((item,index)=>`<article class="ai-result-card"><h3>${escapeHtml(item.subject==='group'?'群记忆':item.subject)} · ${escapeHtml(item.title||'记忆')}</h3><p>${escapeHtml(item.correction||item.body||'此条已忘记')}</p><small>${escapeHtml(item.uncertainty||'')}${item.locked?' · 已锁定':''}</small>${(item.drafts||[]).map(text=>`<pre>${escapeHtml(text)}</pre>`).join('')}<textarea aria-label="更正记忆" maxlength="6000" data-memory-text="${index}">${escapeHtml(item.correction||item.body||'')}</textarea><div class="ai-memory-actions"><button type="button" class="text-button" data-memory-action="correct" data-memory-index="${index}">更正并锁定</button><button type="button" class="text-button" data-memory-action="forget" data-memory-index="${index}">忘记并暂停此条</button><button type="button" class="text-button" data-memory-action="unlock" data-memory-index="${index}">解锁 / 解除暂停</button></div></article>`).join('')||'尚无记忆；成功分析且开启本群记忆后会积累有证据的成员画像。';
    container.querySelectorAll('[data-memory-action]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await rpc('ai.memory.update',{...scope,memory_key:result.items[Number(button.dataset.memoryIndex)].memory_key,action:button.dataset.memoryAction,correction:container.querySelector(`[data-memory-text="${button.dataset.memoryIndex}"]`).value});if(sameGroup(request))await loadAIMemories();}catch{button.disabled=false;}}));
  }catch{if(sameGroup(request))container.textContent='记忆读取失败，请刷新。';}
}

function resultCard(item) {
  const userStatus=({confirmed:'已确认',completed:'已完成',ignored:'已忽略',rejected:'已拒绝',saved:'已收藏'})[item.user_status] || '';
  const evidence=(item.evidence_ids||[]).map((id,index)=>`<button class="text-button" data-ai-evidence="${escapeHtml(id)}">原文 ${index+1}</button>`).join('');
  const action=(name,label)=>`<button class="text-button" data-item-action="${name}" data-item-id="${escapeHtml(item.id)}">${label}</button>`;
  const meta=[item.category,userStatus,item.locked?'已锁定':''].filter(Boolean).join(' · ');
  const actions=item.feature==='collection'?action('save_favorite','加入收藏')+action('rejected','不喜欢')+(item.automatic?action('undo_favorite','撤销自动收藏'):''):action('confirmed','确认')+(item.feature==='work'?action('completed','完成'):'')+action('ignored','忽略');
  return `<article class="ai-result-card" data-ai-item="${escapeHtml(item.id)}"><div class="section-title"><h3>${escapeHtml(item.title)}</h3>${meta?`<span class="tag">${escapeHtml(meta)}</span>`:''}</div><p>${escapeHtml(item.correction || item.body)}</p>${(item.drafts||[]).map(text=>`<div class="ai-draft"><p>${escapeHtml(text)}</p><button class="text-button" data-copy-draft>${item.feature==='style'?'复制风格 Prompt':'复制草稿'}</button></div>`).join('')}<details class="ai-result-more"><summary>来源与操作</summary>${item.owner?`<small>责任 / 关系：${escapeHtml(item.owner)}　截止：${escapeHtml(item.due_text || '未知')}${item.due_at?`（${escapeHtml(item.due_at)}）`:''}</small>`:''}${item.uncertainty?`<p class="field-hint">待核实：${escapeHtml(item.uncertainty)}</p>`:''}${evidence?`<div>${evidence}</div>`:''}<div class="ai-item-actions">${actions}${action(item.locked?'unlock':'lock',item.locked?'解锁':'锁定')}${item.feature==='profile'?action('forget','忘记此推断并暂停记忆'):''}</div><details><summary>更正内容</summary><textarea class="ai-correction" maxlength="4000">${escapeHtml(item.correction||item.body)}</textarea>${action('correct','保存更正并锁定')}</details></details></article>`;
}
function jobCard(job,jobId,feature){
  const coverage=job.coverage||{},selected=Number(coverage.selected||0),completed=Number(coverage.completed_messages??selected??0);
  const summary=job.error||(['failed','cancelled','interrupted'].includes(job.status)?`已完成 ${formatNumber(completed)} / ${formatNumber(selected)} 条消息`:`${formatNumber(selected)} 条消息`);
  const when=new Date(job.created_at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const actions=['failed','cancelled','interrupted'].includes(job.status)?`<button class="outline-button" data-resume-job="${escapeHtml(job.id)}">继续</button><button class="text-button" data-delete-job="${escapeHtml(job.id)}">删除</button>`:'';
  return `<article class="ai-job ${job.id===jobId?'selected':''}"><button class="ai-job-open" data-report-job="${escapeHtml(job.id)}"><span class="ai-job-copy"><span class="ai-job-title">${escapeHtml(job.feature_name||feature)}</span><small>${escapeHtml(when)} · ${escapeHtml(String(summary).slice(0,160))}</small></span><span class="tag">${escapeHtml(statusLabel(job.status))}</span></button>${actions?`<div class="ai-job-actions">${actions}</div>`:''}</article>`;
}
async function loadAIHistory(jobId = groupAI.selectedJob) {
  if (!groupAI.conversation) return;
  const previousJob=groupAI.selectedJob;
  groupAI.selectedJob=jobId || '';
  const request = groupAI.request; const historyRequest = ++groupAI.historyRequest; const feature = $('#ai-history-feature').value || 'work';
  // Keep the grid in place: removing it collapses the page and resets scroll while opening a report.
  if(!$('#ai-history-jobs').querySelector('.ai-job'))$('#ai-history-jobs').innerHTML='<p class="muted">正在读取本群分析记录…</p>';
  $('#ai-history-jobs').setAttribute('aria-busy','true');
  $('#ai-history-detail').hidden=!jobId;
  $('#ai-items-pagination').hidden=true;
  $('#ai-history-detail').setAttribute('aria-busy',jobId?'true':'false');
  if(jobId && previousJob!==jobId){$('#ai-history-summary').hidden=false;$('#ai-history-summary').textContent='正在读取本次分析详情…';$('#ai-history-items').innerHTML='<p class="muted">正在读取详细结果…</p>';}
  $('#ai-history-jobs').querySelectorAll('.ai-job').forEach(card=>card.classList.toggle('selected',card.querySelector('[data-report-job]')?.dataset.reportJob===jobId));
  try {
    const result=await rpc('ai.history',{...groupParams(),feature,job_id:jobId,job_page:groupAI.jobPage,job_page_size:12,item_page:groupAI.itemPage,item_page_size:10});
    if (!sameGroup(request) || historyRequest !== groupAI.historyRequest || $('#ai-history-feature').value !== feature) return;
    const items=(result.report?.items || result.items || []).filter(item=>!item.forgotten);
    const summary=String(result.report?.summary || '').trim();
    $('#ai-history-detail').hidden=!jobId;
    $('#ai-history-summary').hidden=!jobId||!summary;
    $('#ai-history-summary').textContent=jobId?summary:'';
    $('#ai-history-items').innerHTML=jobId?(items.map(resultCard).join('')||'<div class="empty">这次分析没有保存结果。</div>'):'';
    $('#ai-history-jobs').innerHTML=(result.jobs||[]).map(job=>jobCard(job,jobId,feature)).join('') || '<div class="empty">本功能还没有分析调用记录。</div>';
    const jobPaging=result.pagination?.jobs || {page:1,page_size:12,total:(result.jobs||[]).length,has_more:false};
    $('#ai-jobs-pagination').hidden=(jobPaging.total||0)<=(jobPaging.page_size||12);
    $('#ai-jobs-page-state').textContent=`第 ${jobPaging.page} 页 · 共 ${jobPaging.total} 次调用`;
    $('#ai-jobs-prev').disabled=jobPaging.page<=1;$('#ai-jobs-next').disabled=!jobPaging.has_more;
    const itemPaging=result.pagination?.items || {page:1,page_size:10,total:items.length,has_more:false};
    $('#ai-items-pagination').hidden=!jobId||(itemPaging.total||0)<=(itemPaging.page_size||10);
    $('#ai-items-page-state').textContent=`第 ${itemPaging.page} 页 · 共 ${itemPaging.total} 条详情`;
    $('#ai-items-prev').disabled=itemPaging.page<=1;$('#ai-items-next').disabled=!itemPaging.has_more;
    $('#ai-history-items').querySelectorAll('[data-ai-evidence]').forEach(button=>button.addEventListener('click',()=>openMessageContext(button.dataset.aiEvidence)));
    $('#ai-history-items').querySelectorAll('[data-copy-draft]').forEach(button=>button.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(button.previousElementSibling.textContent);toast('草稿已复制，请自行发送');}catch{toast('复制失败，可选中文字手动复制。','error');}}));
    $('#ai-history-items').querySelectorAll('[data-item-action]').forEach(button=>button.addEventListener('click',async()=>{
      button.disabled=true;
      try{await rpc('ai.item.update',{...groupParams(),item_id:button.dataset.itemId,action:button.dataset.itemAction,correction:button.closest('[data-ai-item]').querySelector('.ai-correction').value});if(sameGroup(request))await loadAIHistory();}catch{}finally{button.disabled=false;}
    }));
    $('#ai-history-jobs').querySelectorAll('[data-delete-job]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await rpc('ai.history.delete',{...groupParams(),job_id:button.dataset.deleteJob});if(sameGroup(request)){groupAI.selectedJob='';groupAI.jobPage=1;await loadAIHistory('');toast('失败历史已删除，已合入条目和用量账本保留。');}}catch{button.disabled=false;}}));
    $('#ai-history-jobs').querySelectorAll('[data-report-job]').forEach(button=>button.addEventListener('click',()=>{groupAI.itemPage=1;loadAIHistory(button.dataset.reportJob);$('#ai-history-detail').scrollIntoView({block:'start'});}));
    $('#ai-history-jobs').querySelectorAll('[data-resume-job]').forEach(button=>button.addEventListener('click',()=>{ $('#ai-feature').value=feature;startAI(null,button.dataset.resumeJob); }));
  } catch {
    if(sameGroup(request) && historyRequest===groupAI.historyRequest){
      if(jobId){$('#ai-history-detail').hidden=false;$('#ai-history-summary').hidden=false;$('#ai-history-summary').textContent='历史详情读取失败，已保留当前选择。请点击“刷新”重试。';$('#ai-items-pagination').hidden=true;}
      else if(!$('#ai-history-jobs').querySelector('.ai-job'))$('#ai-history-jobs').innerHTML='<div class="empty">历史结果读取失败，请点击“刷新”重试。</div>';
    }
  } finally {
    if(sameGroup(request) && historyRequest===groupAI.historyRequest){$('#ai-history-jobs').setAttribute('aria-busy','false');$('#ai-history-detail').setAttribute('aria-busy','false');}
  }
}

const budgetUI={loadVersion:0,editVersion:0,saving:false,probing:false,officialTextPrice:null};
const budgetFields=[['budget-per-run','per_run_tokens'],['budget-daily','daily_tokens'],['budget-monthly','monthly_tokens'],['budget-output','output_tokens'],['budget-input-price','input_price'],['budget-output-price','output_price'],['budget-cost','monthly_cost'],['budget-currency','currency'],['budget-price-model','price_model']];
function recommendedBudgetForModel(profile){
  const limits=profile?.limits||{};
  const testedContext=limits.test?.reported_context_tokens||0;
  const context=Math.max(2048,testedContext||limits.context_tokens||32768);
  const outputLimit=Math.min(16384,limits.output_limit_tokens||limits.output_tokens||Math.min(16384,Math.floor(context/4)),context-1024);
  const output=Math.max(512,Math.min(16384,outputLimit));
  const perRun=Math.min(10000000,Math.max(60000,Math.min(context*4,2000000)));
  const daily=Math.min(100000000,Math.max(perRun*5,300000));
  const monthly=Math.min(1000000000,Math.max(daily*15,3000000));
  return {context,output,per_run_tokens:perRun,daily_tokens:daily,monthly_tokens:monthly,tested:limits.test||null};
}
function estimateBudgetCost(totalTokens,price){
  if(!price||price.unit==='second'||price.input_price==null||price.output_price==null)return null;
  const tokens=Math.max(0,Number(totalTokens)||0);
  // Typical QQ chat analysis mix: ~85% input tokens + ~15% output tokens.
  const blendedPerMillion=price.input_price*0.85+price.output_price*0.15;
  const cost=(tokens/1000000)*blendedPerMillion;
  return {cost,currency:price.currency||'CNY'};
}
function formatCostEstimate(estimate){
  if(!estimate)return '暂无官方参考价';
  const amount=estimate.cost>=0.01?estimate.cost.toFixed(2):estimate.cost.toFixed(4);
  return `约 ${amount} ${estimate.currency}`;
}
function renderBudgetRecommendation(){
  const box=$('#budget-recommendation-box');if(!box)return;
  const profile=state.settings?.modelProfiles?.find(item=>item.id===state.settings.activeModelProfileId);
  const rec=recommendedBudgetForModel(profile);
  const price=budgetUI.officialTextPrice;
  const curPerRun=Number($('#budget-per-run')?.value)||0;
  const curDaily=Number($('#budget-daily')?.value)||0;
  const curMonthly=Number($('#budget-monthly')?.value)||0;
  const testedText=rec.tested
    ? `最近低消耗测试：成功验证 ${formatNumber(rec.tested.successful_messages)} 条合成消息（输入 ${formatNumber(rec.tested.successful_input_tokens)} Token${rec.tested.reported_context_tokens?'，接口上限 '+formatNumber(rec.tested.reported_context_tokens)+' Token':''}）。`
    : '点击「低消耗测试最大值」可仅消耗少量 Token（≤12,000 Token）实测当前接口可用容量。';
  const priceNote=price
    ? `按 ${escapeHtml(price.provider)} 官方参考价（输入 ${price.input_price} / 输出 ${price.output_price} ${escapeHtml(price.currency)}/百万 Token，按 85% 输入 + 15% 输出估算，仅供参考）`
    : '当前模型暂无官方参考价，仍可正常套用推荐 Token 上限。';
  box.innerHTML=`<div class="budget-rec-head"><strong>推荐最大值与用满预计花费</strong><span>${escapeHtml(profile?.model||'未选择模型')} · 上下文 ${formatNumber(rec.context)} Token</span></div>`
    +`<p class="field-hint">${escapeHtml(testedText)}</p>`
    +`<div class="budget-rec-grid">`
    +`<div><small>推荐单次上限</small><strong>${formatNumber(rec.per_run_tokens)} Token</strong><span>用满 ${escapeHtml(formatCostEstimate(estimateBudgetCost(rec.per_run_tokens,price)))}</span></div>`
    +`<div><small>推荐每日上限</small><strong>${formatNumber(rec.daily_tokens)} Token</strong><span>用满 ${escapeHtml(formatCostEstimate(estimateBudgetCost(rec.daily_tokens,price)))}</span></div>`
    +`<div><small>推荐每月上限</small><strong>${formatNumber(rec.monthly_tokens)} Token</strong><span>用满 ${escapeHtml(formatCostEstimate(estimateBudgetCost(rec.monthly_tokens,price)))}</span></div>`
    +`<div><small>推荐单条回复输出</small><strong>${formatNumber(rec.output)} Token</strong><span>每次独立，不共享</span></div>`
    +`</div>`
    +`<p class="field-hint">当前已填额度用满预计花费：单次 ${escapeHtml(formatCostEstimate(estimateBudgetCost(curPerRun,price)))} · 每日 ${escapeHtml(formatCostEstimate(estimateBudgetCost(curDaily,price)))} · 每月 ${escapeHtml(formatCostEstimate(estimateBudgetCost(curMonthly,price)))}。${priceNote}</p>`;
}
async function probeBudgetMax(){
  if(budgetUI.probing)return;
  const profile=state.settings?.modelProfiles?.find(item=>item.id===state.settings.activeModelProfileId);
  if(!profile?.model){$('#ai-budget-status').textContent='请先在「模型接口」保存可用的文字模型与 API Key。';return;}
  budgetUI.probing=true;
  const btn=$('#budget-probe-max');if(btn)btn.disabled=true;
  $('#ai-budget-status').textContent='正在低消耗探测当前模型可用容量（最多预占 12,000 Token）…';
  try{
    const result=await window.qqInsight.testCapacity({profileId:profile.id,maxMessages:256,maxTokens:12000});
    adoptSettings(result.settings);
    renderBudgetRecommendation();
    await loadUsage();
    $('#ai-budget-status').textContent=`低消耗测试完成：成功验证 ${formatNumber(result.successful_messages)} 条（输入 ${formatNumber(result.successful_input_tokens)} Token），已更新下方推荐最大值与预计花费。`;
  }catch(error){
    $('#ai-budget-status').textContent='低消耗测试未完成：'+errorMessage(error);
    await loadUsage();
  }finally{
    budgetUI.probing=false;
    if(btn)btn.disabled=false;
  }
}
function applyRecommendedBudget(){
  const profile=state.settings?.modelProfiles?.find(item=>item.id===state.settings.activeModelProfileId);
  const rec=recommendedBudgetForModel(profile);
  $('#budget-per-run').value=rec.per_run_tokens;
  $('#budget-daily').value=rec.daily_tokens;
  $('#budget-monthly').value=rec.monthly_tokens;
  $('#budget-output').value=Math.min(Number($('#budget-output').max)||16384,rec.output);
  budgetUI.editVersion++;
  renderBudgetRecommendation();
  $('#ai-budget-status').textContent='已填入当前模型的推荐最大值，点击「保存 AI 预算」即可生效。';
}
function renderAIBudget(budget,fill=true){
  const linked=budget.model_output,profile=state.settings?.modelProfiles?.find(item=>item.id===linked?.profile_id);
  if(profile&&profile.model===linked.model&&profile.baseUrl===linked.baseUrl){profile.limits=linked.limits;if(state.editingModelProfileId===profile.id&&!settingsUI.textDirty){++capacityUI.request;renderCapacity(profile.limits);}}
  for(const [id,key] of budgetFields){
    const node=$(`#${id}`);if(fill)node.value=budget[key]??'';
    const limit=budget.limits?.[key];if(limit){node.min=limit.min;node.max=limit.max;node.step='1';}
  }
  const model=state.settings?.modelProfiles?.find(item=>item.id===state.settings.activeModelProfileId),output=model?.limits?.output_tokens;
  $('#budget-output').max=Math.min(budget.limits?.output_tokens?.max||1000000,model?.limits?.output_limit_tokens||1000000,(model?.limits?.context_tokens||10001024)-1024);
  $('#budget-effective-output').textContent=output?`已保存每条回复额度：预算 ${formatNumber(budget.output_tokens)}，当前模型 ${formatNumber(output)}；每次独立上限 ${formatNumber(Math.min(16384,budget.output_tokens,output))} Token，中间总结不另锁3000；同一对话不共享。3000–10000只作篇幅建议，可更短或更长。`:'每条回复独立最多16384 Token；3000–10000只是建议，不设最低篇幅，中间总结也不单独锁在3000。';
  $('#ai-budget-usage').textContent=`今日已用/预占 ${formatNumber(budget.daily_used)} / ${formatNumber(budget.daily_tokens)} Token，剩余 ${formatNumber(Math.max(0,budget.daily_tokens-budget.daily_used))}；本月 ${formatNumber(budget.monthly_used)} / ${formatNumber(budget.monthly_tokens)} Token；费用 ${budget.monthly_cost_used==null?'未知':Number(budget.monthly_cost_used).toFixed(4)+' '+budget.currency}；待核对请求 ${budget.uncertain_requests||0}；各币种费用：${Object.entries(budget.cost_totals||{}).map(([currency,cost])=>Number(cost).toFixed(6)+' '+currency).join(' / ')||'尚无'}；未知定价 ${budget.unknown_price_calls||0} 次`;
  renderBudgetRecommendation();
}
async function loadAIBudget(){
  const request=++budgetUI.loadVersion;const edit=budgetUI.editVersion;
  try{
    const budget=await rpc('ai.budget.get');if(request!==budgetUI.loadVersion)return;
    renderAIBudget(budget,edit===budgetUI.editVersion);loadOfficialPrices();
  }catch(error){if(request===budgetUI.loadVersion)$('#ai-budget-status').textContent='预算读取失败：'+errorMessage(error);}
}
async function saveAIBudget(event,useMaximum=false){
  event?.preventDefault();if(budgetUI.saving)return false;
  const form=$('#ai-budget-form');const status=$('#ai-budget-status');
  if(useMaximum){for(const id of ['budget-per-run','budget-daily','budget-monthly'])$(`#${id}`).value=$(`#${id}`).max;budgetUI.editVersion++;}
  const invalid=[...form.elements].find(node=>node.willValidate&&!node.checkValidity());
  if(invalid){status.textContent='预算未保存：'+(invalid.closest('.field')?.querySelector('span')?.textContent||'输入值')+'，'+invalid.validationMessage;invalid.reportValidity();return false;}
  budgetUI.saving=true;++budgetUI.loadVersion;
  const edit=budgetUI.editVersion;form.querySelectorAll('button').forEach(button=>button.disabled=true);status.textContent='正在保存预算…';
  try{
    const budget=await rpc('ai.budget.save',{settings:{per_run_tokens:Number($('#budget-per-run').value),daily_tokens:Number($('#budget-daily').value),monthly_tokens:Number($('#budget-monthly').value),output_tokens:Number($('#budget-output').value),monthly_cost:Number($('#budget-cost').value),currency:$('#budget-currency').value}});
    ++budgetUI.loadVersion;renderAIBudget(budget,edit===budgetUI.editVersion);
    status.textContent=`已保存并生效：输出 ${formatNumber(budget.output_tokens)}；单次分析 ${formatNumber(budget.per_run_tokens)}、每日 ${formatNumber(budget.daily_tokens)}、每月 ${formatNumber(budget.monthly_tokens)} Token。`+(edit!==budgetUI.editVersion?' 新修改尚未保存。':budget.model_output?'输出已同步当前模型；已发出的请求不变，后续请求使用新值。':'输出已保存；实际仍需有效的文字模型配置。');
    toast('AI 预算已保存并生效');return true;
  }catch(error){status.textContent='预算未保存：'+errorMessage(error);return false;}
  finally{budgetUI.saving=false;form.querySelectorAll('button').forEach(button=>button.disabled=false);}
}

function prepareHistoryUI(){
  const memoryPanel=$('#ai-memory-list')?.closest('details');
  if(memoryPanel){
    memoryPanel.classList.add('ai-memory-panel');
    const summary=memoryPanel.querySelector('summary');if(summary)summary.textContent='长期记忆';
    const hint=memoryPanel.querySelector('.field-hint');if(hint)hint.textContent='记忆只用于本群。更正后会锁定；忘记会暂停更新。';
    $('#ai-settings-panel .ai-checks')?.after(memoryPanel);
  }
  $('#ai-history-memory')?.remove();
  document.querySelector('#group-ai-view .group-ai-top small.muted')?.remove();
  $('#ai-jobs-prev').parentElement.id='ai-jobs-pagination';
  $('#ai-items-prev').parentElement.id='ai-items-pagination';
  const detailTitle=$('#ai-history-detail h3');if(detailTitle)detailTitle.textContent='本次结果';
  $('#ai-close-detail').textContent='收起';
}

document.addEventListener('DOMContentLoaded',()=>{
  prepareHistoryUI();
  attachConversationActions();
  document.addEventListener('click', event => {
    const menu = $('#conversation-tools');
    if (menu?.open && !menu.contains(event.target)) menu.open = false;
  });
  document.addEventListener('keydown', event => {
    const menu = $('#conversation-tools');
    if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); }
  });
  $('#ai-back').addEventListener('click',()=>openConversation(groupAI.conversation.id));
  document.querySelectorAll('[data-ai-tab]').forEach(button=>button.addEventListener('click',()=>setAITab(button.dataset.aiTab)));
  $('#ai-feature').addEventListener('change',renderPrompt);
  $('#ai-compression').addEventListener('change',renderCompressionNotice);
  $('#ai-length').addEventListener('input',renderPrompt);
  $('#ai-hierarchical').addEventListener('change',renderPrompt);
  $('#group-settings-form').addEventListener('submit',saveGroupSettings);
  $('#group-guess-role').addEventListener('click',guessGroupRole);
  $('#ai-form').addEventListener('submit',startAI);
  $('#ai-cancel').addEventListener('click',async()=>{try{await window.qqInsight.cancelAI();$('#ai-status').textContent='正在取消分析…';}catch(error){toast(errorMessage(error),'error');}});
  $('#ai-history-feature').addEventListener('change',()=>{groupAI.jobPage=1;groupAI.itemPage=1;groupAI.selectedJob='';$('#ai-history-jobs').replaceChildren();loadAIHistory('');});
  $('#ai-memory-refresh').addEventListener('click',loadAIMemories);
  $('#ai-refresh-history').addEventListener('click',()=>loadAIHistory());
  $('#ai-close-detail').addEventListener('click',()=>{groupAI.selectedJob='';groupAI.itemPage=1;loadAIHistory('');});
  $('#ai-jobs-prev').addEventListener('click',()=>{if(groupAI.jobPage>1){groupAI.jobPage--;loadAIHistory();}});
  $('#ai-jobs-next').addEventListener('click',()=>{groupAI.jobPage++;loadAIHistory();});
  $('#ai-items-prev').addEventListener('click',()=>{if(groupAI.itemPage>1){groupAI.itemPage--;loadAIHistory();}});
  $('#ai-items-next').addEventListener('click',()=>{groupAI.itemPage++;loadAIHistory();});
  window.qqInsight?.onAIProgress?.(payload=>{if(payload.conversation_id===groupAI.conversation?.id&&payload.account_id===groupAI.scope?.account_id)$('#ai-status').textContent=payload.message;});
  $('#ai-budget-form').addEventListener('submit',event=>saveAIBudget(event));
  $('#ai-budget-form').addEventListener('input',()=>{budgetUI.editVersion++;$('#ai-budget-status').textContent='预算已修改，尚未保存。';renderBudgetRecommendation();});
  $('#budget-use-maximum').addEventListener('click',event=>saveAIBudget(event,true));
  $('#budget-probe-max')?.addEventListener('click',probeBudgetMax);
  $('#budget-apply-recommended')?.addEventListener('click',applyRecommendedBudget);
  window.qqInsight?.onCapacityProgress?.(payload=>{if(budgetUI.probing)$('#ai-budget-status').textContent=payload.message;});
});
