// Real renderer -> preload -> main -> core -> local model fixture, without QQ or paid APIs.
const {app,BrowserWindow}=require('electron');
const Module=require('node:module'),load=Module._load;
const electron=require('electron');
const HiddenBrowserWindow=new Proxy(BrowserWindow,{construct(Target,args){
 const win=new Target({...args[0],show:false,webPreferences:{...args[0]?.webPreferences,backgroundThrottling:false}});
 win.show=()=>{};win.showInactive=()=>{};
 return win;
}});
Module._load=function(id,...args){return id==='electron'?{...electron,BrowserWindow:HiddenBrowserWindow}:load.call(this,id,...args);};
const {spawnSync}=require('node:child_process');
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),folder=fs.mkdtempSync(path.join(os.tmpdir(),'qq-global-send-'));
app.setPath('userData',folder);app.getAppPath=()=>root;
const seeded=spawnSync('py',['-3.14',path.join(__dirname,'ai-fixture.py'),path.join(folder,'data')],{windowsHide:true,encoding:'utf8'});
assert.equal(seeded.status,0,'Synthetic setup');
let calls=0,fail=true,hold=false,held=false,disconnected=false;
const server=http.createServer(async(req,res)=>{
 let body='';for await(const chunk of req)body+=chunk;
 const request=JSON.parse(body);calls++;
 assert.ok(request.max_tokens>0&&request.max_tokens<=16384);
 if(hold){held=true;res.on('close',()=>{disconnected=!res.writableEnded;});return;}
 if(fail){res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({error:{type:'server_error'}}));return;}
 res.writeHead(200,{'content-type':'application/json'});
 res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({action:'finish',answer:'你好，合成回复已保存。'})},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30}}));
});
const deadline=setTimeout(()=>{console.error('Global send timed out');app.exit(1);},30000);
app.on('browser-window-created',(_,win)=>{
 assert.equal(win.isVisible(),false,'Every test window starts hidden');win.webContents.once('did-finish-load',async()=>{
  const js=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  try{
   const port=server.address().port;
   await js(`for(let i=0;i<100&&!state.settings;i++)await new Promise(r=>setTimeout(r,30));
    state.settings=await window.qqInsight.saveSettings({activeAccountId:'synthetic',activePlatform:'qq',modelProfile:{id:'local-fixture',name:'本地合成模型',provider:'openai-compatible',baseUrl:'http://127.0.0.1:${port}/v1',model:'synthetic',apiKey:'synthetic-key',limits:{context_tokens:262144,output_tokens:16384}}});
    showView('workspace-agent');await loadWorkspaceHistory();$('#workspace-agent-question').value='你好';$('#workspace-agent-run').click();`);
   const settled=async(status,question='你好')=>{
    let result;
    for(let i=0;i<150;i++){
     result=await js(`return {busy:workspaceUI.busy,status:$('#workspace-agent-status').textContent,toast:$('#toast').textContent,body:$('#workspace-agent-history').textContent,question:$('#workspace-agent-question').value,turnStatus:workspaceUI.turns.at(-1)?.status,turnQuestion:workspaceUI.turns.at(-1)?.question};`);
     if(!result.busy&&result.turnStatus===status&&result.turnQuestion===question)return result;await new Promise(r=>setTimeout(r,50));
    }
    assert.fail(JSON.stringify(result));
   };
   const failed=await settled('failed');assert.equal(calls,1);assert.equal(failed.question,'你好');assert.match(failed.toast,/503/);
   fail=false;await js(`$('#workspace-agent-run').click();`);
   const result=await settled('completed');assert.equal(calls,2);assert.match(result.body,/你好，合成回复已保存/);assert.equal(result.question,'');
   await js(`$('#workspace-agent-question').value='再问一轮';$('#workspace-agent-question').focus();`);
   win.webContents.sendInputEvent({type:'keyDown',keyCode:'Enter'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Enter'});
   await settled('completed','再问一轮');assert.equal(calls,3);
   hold=true;
   await js(`$('#workspace-agent-question').value='持续处理的合成问题';$('#workspace-agent-run').click();`);
   for(let i=0;i<150&&!held;i++)await new Promise(r=>setTimeout(r,30));
   assert.ok(held,'Local model request remains pending');assert.equal(calls,4);
   const pending=await js(`const input=$('#workspace-agent-question'),stop=$('#workspace-agent-cancel'),rect=stop.getBoundingClientRect();return {body:$('#workspace-agent-history').textContent,input:input.value,enabled:!input.disabled,busy:workspaceUI.busy,stopVisible:!stop.hidden&&!stop.disabled&&rect.width>0&&rect.bottom<=innerHeight&&rect.right<=innerWidth,send:$('#workspace-agent-run').textContent};`);
   assert.ok(pending.busy);assert.match(pending.body,/持续处理的合成问题/);assert.equal(pending.input,'');assert.ok(pending.enabled);assert.ok(pending.stopVisible);assert.match(pending.send,/排队/);
   const draft='下一条草稿完整保留\n第二行与标点。';
   await js(`$('#workspace-agent-question').value=${JSON.stringify(draft)};$('#workspace-agent-question').dispatchEvent(new Event('input',{bubbles:true}));$('#workspace-agent-cancel').click();`);
   const cancelled=await settled('cancelled','持续处理的合成问题');assert.equal(cancelled.question,draft);
   for(let i=0;i<100&&!disconnected;i++)await new Promise(r=>setTimeout(r,30));
   assert.ok(disconnected,'Stop aborts the pending HTTP connection');
   const saved=await js(`const result=await rpc('workspace.chat.get',{account_id:'synthetic',session_id:workspaceUI.session,limit:50});return result.items.find(turn=>turn.question==='持续处理的合成问题');`);
   assert.equal(saved?.status,'cancelled','Actual core persists cancelled status');
   held=false;disconnected=false;
   await js(`$('#workspace-agent-question').value='刷新窗口后停止';$('#workspace-agent-run').click();`);
   for(let i=0;i<150&&!held;i++)await new Promise(r=>setTimeout(r,30));
   assert.ok(held);
   await js(`$('#workspace-agent-question').value=${JSON.stringify(draft)};$('#workspace-agent-question').dispatchEvent(new Event('input'));`);
   const reloaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));win.webContents.reload();await reloaded;
   await js(`for(let i=0;i<100&&!state.settings;i++)await new Promise(r=>setTimeout(r,30));showView('workspace-agent',false);await loadWorkspaceHistory();`);
   assert.equal(await js(`return $('#workspace-agent-question').value;`),draft);
   assert.equal(await js(`return !$('#workspace-agent-cancel').hidden&&!$('#workspace-agent-cancel').disabled;`),true);
   await js(`$('#workspace-agent-cancel').click();`);
   assert.equal((await settled('cancelled','刷新窗口后停止')).question,draft);
   const query='只看「合成课程项目群」2026-09-23，列出所有含“复盘四步法”的原话和时间。';
   const totalCalls=calls;
   await js("await createWorkspaceChat();$('#workspace-agent-question').value="+JSON.stringify(query)+";$('#workspace-agent-run').click();");
   await settled('completed',query);
   const source=await js(`const b=$('[data-source-ref]');if(!b)return null;
    $('#workspace-agent-question').value='继续这个群';saveWorkspaceDraft();const info=[b.dataset.sourceRef,workspaceUI.session];b.click();return info;`);
   assert.ok(source,'a local literal match produces a clickable source');
   for(let i=0;i<100&&!await js(`return !!$('.context-target');`);i++)await new Promise(r=>setTimeout(r,30));
   assert.match(await js(`return $('.context-target')?.textContent||'';`),/复盘四步法/);
   assert.equal(await js(`return $('#leave-context').textContent;`),'返回问答');
   await js(`$('#leave-context').click();`);
   assert.deepEqual(await js(`return [workspaceUI.session,$('#workspace-agent-question').value,document.activeElement.dataset.sourceRef];`),[source[1],'继续这个群',source[0]]);
   assert.equal(calls,totalCalls);
   console.log('Global send passed: 503 draft recovery, click retry, native Enter, immediate pending turn/input clearing, editable next draft, visible stop, aborted HTTP and persisted core cancellation; synthetic only.');
  }catch(error){console.error(error);process.exitCode=1;}
  finally{clearTimeout(deadline);server.closeAllConnections();server.close();app.quit();if(process.exitCode)app.exit(process.exitCode);}
 });
});
server.listen(0,'127.0.0.1',()=>{
 if(process.env.QQ_TEST_PACKAGED==='1'){
  Object.defineProperty(app,'isPackaged',{value:true});Object.defineProperty(process,'resourcesPath',{value:process.env.QQ_TEST_RESOURCES});
  require(path.join(process.resourcesPath,'app.asar/src/desktop/main/main.js'));
 }else require('../src/desktop/main/main');
});
