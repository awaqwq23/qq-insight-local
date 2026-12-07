const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
app.setPath('userData',fs.mkdtempSync(path.join(require('node:os').tmpdir(),'qq-composer-')));
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1540,height:1120,webPreferences:{offscreen:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
 const tick=()=>new Promise(r=>setTimeout(r,90));
 try{
  await win.loadFile(path.join(__dirname,'../src/desktop/renderer/index.html'));
  await js(`
   state.settings={activeAccountId:'synthetic',activePlatform:'qq'};
   const stamp='2026-10-25T02:00:00Z';
   const turn=(id,question,answer,status='completed')=>({id,question,answer,status,error:status==='failed'?'合成接口故障':'',created_at:stamp,source_messages:5,steps:[{name:'read_context'}],artifacts:[]});
   const first=turn('done','整理工作群最近一周的任务','已生成合成工作清单。<script>不能执行</script>');first.artifacts=[{artifact_id:'synthetic-md',filename:'工作清单.md',bytes:321}];
   window.qa={calls:[],slow:false,slowChat:false,fail:false,holdSession:'',releases:{},sessions:{a:{id:'a',title:'项目工作计划',head_id:'bad',updated_at:stamp},b:{id:'b',title:'人物表达研究',head_id:'style',updated_at:stamp}},items:{a:[first,turn('bad','继续完善','', 'failed')],b:[turn('style','比较表达方式','另一个对话独有的风格结果')]},branches:{},serial:0};
   window.qqInsight={rpc:async(method,params)=>{
    qa.calls.push({method,params});
    if(method==='workspace.chat.list'){if(qa.slow&&params.account_id==='synthetic')await new Promise(r=>setTimeout(r,110));return {items:params.account_id==='synthetic'?Object.values(qa.sessions):[],has_more:false};}
    if(method==='workspace.chat.create'){const id='c'+(++qa.serial),s={id,title:'新对话',head_id:'',updated_at:stamp};qa.sessions[id]=s;qa.items[id]=[];return s;}
    if(method==='workspace.chat.get'){
     if(qa.slowChat&&params.session_id==='a')await new Promise(r=>setTimeout(r,110));
     const s=qa.sessions[params.session_id];return {session:s,items:qa.items[s.id],has_more:false,next_offset:50,branches:qa.branches[s.id]||qa.items[s.id].slice(-1).map(t=>({id:t.id,question:t.question,created_at:stamp}))};
    }
    if(method==='workspace.chat.rename'){qa.sessions[params.session_id].title=params.title;return {renamed:true};}
    if(method==='workspace.chat.select'){qa.sessions[params.session_id].head_id=params.head_id;return {selected:true};}
    if(method==='workspace.history.delete'){for(const id in qa.items)qa.items[id]=qa.items[id].filter(t=>t.id!==params.run_id);return {deleted:true};}
    return {};
   },runWorkspaceAgent:async input=>{
    qa.calls.push({method:'run',params:input});if(qa.fail)throw new Error('合成配置未完成');if(qa.holdSession===input.session_id)await new Promise(resolve=>qa.releases[input.session_id]=resolve);const s=qa.sessions[input.session_id];
    const old=qa.items[s.id].at(-1);if(input.edit_run_id){const i=qa.items[s.id].findIndex(t=>t.id===input.edit_run_id);qa.items[s.id]=qa.items[s.id].slice(0,i);}
    const t=turn('reply'+(++qa.serial),input.question,'按本对话要求修改后的合成结果。');qa.items[s.id].push(t);s.head_id=t.id;
    if(input.edit_run_id&&old)qa.branches[s.id]=[{id:old.id,question:old.question,created_at:stamp},{id:t.id,question:t.question,created_at:stamp}];
    return {status:'completed',run_id:t.id,session_id:s.id};
   },cancelWorkspaceAgent:async()=>({cancelled:true}),workspaceArtifact:async input=>{qa.calls.push({method:'artifact',params:input});return {saved:true};}};
   showView('workspace-agent');await loadWorkspaceHistory();
  `);
  assert.equal(await js(`return workspaceUI.session;`),'a');
  assert.equal(await js(`return $('#workspace-agent-history').querySelector('script')===null;`),true);
  assert.equal(await js(`return document.querySelectorAll('[data-source-ref]').length;`),0);
  await js(`
   const quote='2026-10-25 14:08 · 合成同学\\n一起去打球';
   const answer='先看结论。\\n\\n'+'有依据的合成分析。\\n\\n'.repeat(80)+quote;
   qa.sessions.source={id:'source',title:'合成群聊摘要',head_id:'cited'};
   qa.items.source=[{id:'cited',question:'总结当天讨论',answer,status:'completed',artifacts:[],steps:[],citations:[{reference:'r2',quote}]}];
   const existing=window.qqInsight.rpc;
   window.qqInsight.rpc=async(method,args)=>{
    if(method!=='workspace.chat.source')return existing(method,args);
    qa.calls.push({method,params:args});
    const item={id:'msg-synthetic',sender_name:'合成同学',text:'一起去打球',direction:'incoming',sent_at:1792850880};
    const items=Array.from({length:99},(_,i)=>({...item,id:'other'+i,text:'合成上下文 '+i}));items.splice(50,0,item);
    return {items,target_id:item.id,conversation:{id:'synthetic-group',kind:'group',title:'合成球群'}};
   };
   await selectWorkspaceChat('source');
  `);
  assert.ok(await js(`const box=$('#workspace-agent-history').getBoundingClientRect();const p=$('.workspace-answer p').getBoundingClientRect();return p.top>=box.top&&p.bottom<=box.bottom;`),'long answer opens at its conclusion');
  win.setSize(1200,680);await tick();
  await js(`const button=$('[data-source-ref]');button.scrollIntoView({block:'center'});button.focus({preventScroll:true});
   window.qaScroll=$('#workspace-agent-history').scrollTop;
   $('#workspace-agent-question').value='保留这句追问';saveWorkspaceDraft();`);
  assert.equal(await js(`return document.activeElement.dataset.sourceRef;`),'r2');
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'Enter'});
  win.webContents.sendInputEvent({type:'char',keyCode:'\r'});
  win.webContents.sendInputEvent({type:'keyUp',keyCode:'Enter'});await tick();
  assert.equal(await js(`return $('#leave-context')?.textContent;`),'返回问答');
  assert.equal(await js(`return $('.context-target')?.dataset.messageId;`),'msg-synthetic');
  assert.ok(await js(`const b=$('#leave-context').getBoundingClientRect(),t=$('.context-target').getBoundingClientRect();return b.top>=0&&b.bottom<=innerHeight&&t.top>=b.bottom&&t.bottom<=innerHeight;`),'target and return button stay visible together');
  assert.ok(await js(`return qa.calls.some(c=>c.method==='workspace.chat.source'&&c.params.session_id==='source'&&c.params.run_id==='cited'&&c.params.reference==='r2');`));
  await js(`$('#leave-context').click();`);await tick();
  assert.deepEqual(await js(`return [workspaceUI.session,$('#workspace-agent-question').value,document.activeElement.dataset.sourceRef,Math.abs($('#workspace-agent-history').scrollTop-qaScroll)<3];`),['source','保留这句追问','r2',true]);
  win.setSize(1540,1120);await tick();
  await js(`await selectWorkspaceChat('a');`);
  await js(`document.querySelector('[data-workspace-artifact][data-action="save"]').click();`);await tick();
  assert.equal(await js(`return qa.calls.some(c=>c.method==='artifact'&&c.params.action==='save');`),true);
  await js(`document.querySelector('[data-delete-workspace]').click();`);await tick();
  assert.equal(await js(`return document.querySelector('[data-delete-workspace]')===null;`),true);
  await js(`$('#workspace-agent-question').value='未发送草稿甲';await selectWorkspaceChat('b');$('#workspace-agent-question').value='未发送草稿乙';await selectWorkspaceChat('a');`);
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'未发送草稿甲');
  const sendPoint=await js(`$('#workspace-agent-question').value='把清单改成三点';const r=$('#workspace-agent-run').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id};`);
  assert.equal(sendPoint.hit,'workspace-agent-run');
  win.webContents.sendInputEvent({type:'mouseDown',x:sendPoint.x,y:sendPoint.y,button:'left',clickCount:1});
  win.webContents.sendInputEvent({type:'mouseUp',x:sendPoint.x,y:sendPoint.y,button:'left',clickCount:1});await tick();
  assert.equal(await js(`return qa.calls.filter(c=>c.method==='run').at(-1).params.session_id;`),'a');
  await js(`document.querySelector('[data-edit-workspace="done"]').click();$('#workspace-agent-question').value='修改首问：只列今天的任务';$('#workspace-agent-form').requestSubmit();`);await tick();
  assert.equal(await js(`return qa.calls.filter(c=>c.method==='run').at(-1).params.edit_run_id;`),'done');
  assert.equal(await js(`return $('#workspace-chat-branch-field').hidden;`),false);
  const branch=await js(`return $('#workspace-chat-branch').value;`);
  await js(`$('#workspace-agent-question').value='修改后分支的草稿';$('#workspace-agent-question').dispatchEvent(new Event('input'));$('#workspace-chat-branch').selectedIndex=0;$('#workspace-chat-branch').dispatchEvent(new Event('change'));`);await tick();
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'');
  await js(`$('#workspace-chat-branch').value=${JSON.stringify(branch)};$('#workspace-chat-branch').dispatchEvent(new Event('change'));`);await tick();
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'修改后分支的草稿');
  await js(`$('#workspace-chat-rename').click();$('#workspace-chat-name').value='周报与任务整理';$('#workspace-chat-rename-form').requestSubmit();`);await tick();
  assert.equal(await js(`return $('#workspace-chat-title').textContent;`),'周报与任务整理');
  await js(`await createWorkspaceChat();`);
  assert.equal(await js(`return $('#workspace-agent-history').textContent.includes('另一个对话独有');`),false);
  await js(`qa.fail=true;$('#workspace-agent-question').value='配置好以后再发';$('#workspace-agent-form').requestSubmit();`);await tick();
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'配置好以后再发');
  assert.equal(await js(`return $('#workspace-agent-run').disabled;`),false);
  await js(`resetWorkspaceChats();qa.savedSessions=qa.sessions;qa.savedItems=qa.items;qa.sessions={};qa.items={};await loadWorkspaceHistory();$('#workspace-agent-question').value='新对话首次失败后保留';$('#workspace-agent-run').click();`);await tick();
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'新对话首次失败后保留');
  assert.match(await js(`return $('#workspace-agent-status').textContent;`),/合成配置未完成/);
  await js(`qa.fail=false;$('#workspace-agent-question').value='新对话首次发送';$('#workspace-agent-run').click();`);await tick();
  assert.equal(await js(`return qa.calls.filter(c=>c.method==='run').at(-1).params.question;`),'新对话首次发送');
  await js(`resetWorkspaceChats();qa.sessions=qa.savedSessions;qa.items=qa.savedItems;await loadWorkspaceHistory();`);
  await js(`qa.holdSession='a';await selectWorkspaceChat('a');$('#workspace-agent-question').value='合成长任务';$('#workspace-agent-run').click();`);await tick();
  assert.match(await js(`return $('#workspace-agent-status').textContent;`),/正在思考中/);
  assert.match(await js(`return $('#workspace-agent-history').textContent;`),/合成长任务/);
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'');
  await js(`$('#workspace-agent-question').value='合成长任务';$('#workspace-agent-question').dispatchEvent(new Event('input'));`);
  await js(`await selectWorkspaceChat('b');`);
  assert.doesNotMatch(await js(`return $('#workspace-agent-status').textContent;`),/等待|正在处理/);
  assert.equal(await js(`return $('#workspace-agent-run').disabled;`),false);
  await js(`qa.holdSession='';$('#workspace-agent-question').value='另一个对话并行发送';$('#workspace-agent-run').click();`);await tick();
  assert.equal(await js(`return qa.calls.filter(c=>c.method==='run').at(-1).params.session_id;`),'b');
  await js(`await selectWorkspaceChat('a');`);
  assert.match(await js(`return $('#workspace-agent-run').textContent;`),/发送并排队/);
  assert.match(await js(`return $('#workspace-agent-status').textContent;`),/正在思考中/);
  await js(`qa.releases.a();`);await tick();
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'合成长任务','两条相同的文字也属于不同草稿');
  assert.equal(await js(`return $('#workspace-agent-run').disabled;`),false);
  const stayed=await js(`qa.fail=false;qa.slowChat=true;const pending=selectWorkspaceChat('a');await selectWorkspaceChat('b');await pending;return {title:$('#workspace-chat-title').textContent,body:$('#workspace-agent-history').textContent};`);
  assert.equal(stayed.title,'人物表达研究');assert.match(stayed.body,/另一个对话独有/);assert.doesNotMatch(stayed.body,/修改首问/);
  const leaked=await js(`qa.slow=true;const pending=loadWorkspaceHistory();state.settings.activeAccountId='other';await loadWorkspaceHistory();await pending;return $('#workspace-agent-history').textContent;`);
  assert.doesNotMatch(leaked,/另一个对话独有|工作清单/);
  await js(`state.settings.activeAccountId='synthetic';qa.slow=false;qa.slowChat=false;resetWorkspaceChats();await loadWorkspaceHistory();await selectWorkspaceChat('a');$('#workspace-agent-question').value='再加一列截止日期，保留上一轮的任务顺序';document.getAnimations().forEach(a=>a.finish());$('#toast').className='toast';$('#toast').textContent='';$('#core-state').textContent='合成测试核心';$('#sidebar-account-list').textContent='合成测试账号';`);
  for(const width of [1200,1540]){win.setSize(width,1120);await tick();assert.equal(await js(`return document.documentElement.scrollWidth<=innerWidth;`),true);}
  await new Promise(r=>setTimeout(r,300));fs.mkdirSync(path.join(__dirname,'../build/qa'),{recursive:true});fs.writeFileSync(path.join(__dirname,'../build/qa/workspace-agent-chats.png'),(await win.webContents.capturePage()).toPNG());
  await js(`$('#workspace-agent-question').value='保留换行\\n和末尾空格 ';$('#workspace-agent-question').dispatchEvent(new Event('input'));`);
  await win.loadFile(path.join(__dirname,'../src/desktop/renderer/index.html'));
  await js(`window.qqInsight={rpc:async()=>({session:{title:'测试',head_id:''},items:[],branches:[]})};state.settings={activeAccountId:'other',activePlatform:'qq'};resetWorkspaceChats();await selectWorkspaceChat('a');`);
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'');
  await js(`state.settings.activeAccountId='synthetic';resetWorkspaceChats();await selectWorkspaceChat('a');`);
  assert.equal(await js(`return $('#workspace-agent-question').value;`),'保留换行\n和末尾空格 ');
  await js(`resetWorkspaceChats('synthetic-group');window.qqInsight.rpc=async method=>{
   if(method==='workspace.chat.create')return new Promise(resolve=>window.finishCreate=()=>resolve({id:'first',title:'新对话'}));
   if(method==='workspace.chat.list')return {items:[]};
   return {session:{head_id:'',title:'新对话'},items:[],branches:[]};
  };window.runCalls=0;window.qqInsight.runWorkspaceAgent=async()=>{runCalls++;return {status:'completed'};};
  $('#workspace-agent-question').value='首问';$('#workspace-agent-form').requestSubmit();`);
  assert.deepEqual(await js(`return [$('#workspace-agent-question').value,$('#workspace-agent-history').textContent.includes('首问'),$('#workspace-agent-cancel').hidden];`),['',true,false]);
  await js(`$('#workspace-agent-question').value='下一条草稿';$('#workspace-agent-question').dispatchEvent(new Event('input'));$('#workspace-agent-cancel').click();finishCreate();`);await tick();
  assert.deepEqual(await js(`return [runCalls,$('#workspace-agent-question').value,$('#workspace-agent-cancel').hidden];`),[0,'下一条草稿',true]);
  assert.deepEqual(await js("workspaceUI.turns=[{id:'scope-test',source_messages:8,query_scope:{kind:'group',title:'合成一组',date:'2026-01-01'}}];workspaceUI.edit='';renderWorkspaceControls();const panel=$('#workspace-query-scope');panel.open=true;$('#workspace-query-name').value='合成二组';$('#workspace-query-day').value='2026-01-02';$('#workspace-agent-question').value='当天有多少条消息？';$('#workspace-query-apply').click();return [panel.hidden,$('#workspace-agent-question').value];"),[false,'查询范围：群聊「合成二组」；日期：2026-01-02。\n当天有多少条消息？']);
  assert.deepEqual(await js("workspaceUI.turns.at(-1).query_scope={kind:'group',title:'合成二组',date:'2026-01-02',sender:'200002',sender_label:'本群名片'};renderWorkspaceControls();return [$('#workspace-query-label').textContent,$('#workspace-query-member').value];"),['群聊 · 合成二组 · 本群名片 · 2026-01-02 · 已核对 8 条　修改范围','本群名片']);
  console.log('Agent chat UI passed: separate saved chats, followup/session binding, edit/regenerate branch, rename, draft preservation, failed-send preservation, files, failure deletion, account/chat races and 1200/1540 layout; synthetic only.');
 }catch(error){console.error(error);process.exitCode=1;}finally{win.destroy();app.exit(process.exitCode||0);}
});
