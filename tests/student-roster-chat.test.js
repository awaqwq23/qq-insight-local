// Hidden real renderer -> preload -> main -> Python roster query; synthetic data only.
const {app,BrowserWindow}=require('electron');
const Module=require('node:module'),load=Module._load,electron=require('electron');
const HiddenBrowserWindow=new Proxy(BrowserWindow,{construct(Target,args){
 const win=new Target({...args[0],show:false,webPreferences:{...args[0]?.webPreferences,backgroundThrottling:false}});
 win.show=()=>{};win.showInactive=()=>{};
 return win;
}});
Module._load=function(id,...args){return id==='electron'?{...electron,BrowserWindow:HiddenBrowserWindow}:load.call(this,id,...args);};
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),folder=fs.mkdtempSync(path.join(os.tmpdir(),'qq-student-roster-'));
app.setPath('userData',folder);app.getAppPath=()=>root;
const seeded=spawnSync('py',['-3.14',path.join(__dirname,'ai-fixture.py'),path.join(folder,'data'),'--student-roster'],{windowsHide:true,encoding:'utf8'});
assert.equal(seeded.status,0,'Synthetic setup: '+seeded.stderr);
const deadline=setTimeout(()=>{console.error('Student roster chat timed out');app.exit(1);},30000);
let started=false;
app.on('browser-window-created',(_,win)=>{
 assert.equal(win.isVisible(),false,'Every test window starts hidden');
 win.webContents.once('did-finish-load',async()=>{
  if(started)return;started=true;
  const js=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  try{
   await js(`for(let i=0;i<100&&!state.settings;i++)await new Promise(r=>setTimeout(r,30));
    state.settings=await window.qqInsight.saveSettings({activeAccountId:'synthetic',activePlatform:'qq'});
    showView('workspace-agent');await loadWorkspaceHistory();
    $('#workspace-agent-question').value='请列出群900001所有成员的姓名和学号';$('#workspace-agent-form').requestSubmit();`);
   let result;
   for(let i=0;i<200;i++){
    result=await js(`return {busy:workspaceUI.busy,turn:workspaceUI.turns.at(-1),body:$('#workspace-agent-history').textContent,toast:$('#toast').textContent};`);
    if(!result.busy&&result.turn?.status==='completed')break;
    if(!result.busy&&result.turn?.status==='failed')assert.fail(JSON.stringify(result));
    await new Promise(r=>setTimeout(r,50));
   }
   assert.equal(result.turn?.status,'completed',JSON.stringify(result));
   assert.match(result.body,/王明 · 00010000/,'First member survives rendering');
   assert.match(result.body,/王明 · 00010204/,'Last member survives rendering');
   assert.match(result.body,/姓名待核对 · 学号待核对（空名片）/);
   assert.match(result.body,/共读取 205 人，识别出姓名和学号 204 人，待核对 1 人/);
   assert.match(result.body,/核对 205 位成员/);
   const step=result.turn.steps.find(step=>step.name==='student_cards');
   assert.equal(step?.member_count,205);assert.equal(step?.batches,3);
   const saved=await js(`const result=await rpc('workspace.chat.get',{account_id:'synthetic',session_id:workspaceUI.session,limit:50});return result.items.at(-1);`);
   assert.equal(saved.status,'completed');assert.equal(saved.answer,result.turn.answer);
   assert.equal(saved.steps.find(step=>step.name==='student_cards')?.batches,3);
   assert.equal(win.isVisible(),false);
   console.log('Student roster chat passed: hidden renderer/preload/main/Python RPC, ordinary form, no model configured, 205 members in 3 batches, first/last IDs, empty card, counts and persisted reply; synthetic only.');
  }catch(error){console.error(error);process.exitCode=1;}
  finally{clearTimeout(deadline);app.quit();if(process.exitCode)app.exit(process.exitCode);}
 });
});
if(process.env.QQ_TEST_RESOURCES){
 Object.defineProperty(app,'isPackaged',{value:true});Object.defineProperty(process,'resourcesPath',{value:path.resolve(process.env.QQ_TEST_RESOURCES)});
 require(path.join(process.resourcesPath,'app.asar/src/desktop/main/main.js'));
}else require('../src/desktop/main/main');
