// Explicit live check: synthetic messages and isolated ledger; saved credentials stay in memory.
const {app,safeStorage}=require('electron');
if(!process.argv.includes('--run')){console.log('EXPLICIT_RUN_REQUIRED');app.exit(1);}
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),readline=require('node:readline');
const root=path.resolve(__dirname,'..'),actual=path.join(process.env.APPDATA,'qq-insight-local'),dir=path.join(root,'build/live/opencode-diagnostic-'+Date.now());fs.mkdirSync(dir,{recursive:true});
fs.copyFileSync(path.join(actual,'Local State'),path.join(dir,'Local State'));app.setPath('userData',dir);
app.whenReady().then(async()=>{
 let core;
 try{
  const saved=JSON.parse(fs.readFileSync(path.join(actual,'settings.json'),'utf8')),profile=saved.modelProfiles.find(p=>p.id===saved.activeModelProfileId);
  if(new URL(profile.baseUrl).hostname!=='opencode.ai'||profile.model!=='deepseek-v4.1-flash')throw Error('EXPECTED_OPENCODE_DEEPSEEK');
  profile.limits={...profile.limits,context_tokens:9999999,output_tokens:999999,output_limit_tokens:1000000};
  const key=safeStorage.decryptString(Buffer.from(profile.apiKeyEncrypted,'base64'));
  const seed=cp.spawnSync('py',['-3.14','tests/ai-fixture.py',dir],{cwd:root,encoding:'utf8',windowsHide:true});if(seed.status)throw Error('FIXTURE_FAILED');
  core=cp.spawn('py',['-3.14','src/core/assistant_core.py','--data-dir',dir],{cwd:root,windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,PYTHONUTF8:'1'}});
  let next=0,calls=0,inputTokens=0,outputTokens=0;const pending=new Map();readline.createInterface({input:core.stdout}).on('line',line=>{const r=JSON.parse(line),p=pending.get(r.id);if(!p)return;pending.delete(r.id);r.error?p.reject(Object.assign(Error(r.error.message),{code:r.error.code})):p.resolve(r.result);});
  const rpc=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});core.stdin.write(JSON.stringify({id,jsonrpc:'2.0',method,params})+'\n');});
  await rpc('ai.budget.save',{settings:{output_tokens:999999,per_run_tokens:10000000,daily_tokens:20000000,monthly_tokens:30000000,monthly_cost:0}});
  const store={data:{activeAccountId:'synthetic',activeModelProfileId:profile.id,modelProfiles:[profile]},getModelApiKey:()=>key};
  const {generate}=require('../src/desktop/main/model-gateway');
  const agent=require('../src/desktop/main/workspace-agent').createWorkspaceAgent({rpc,settings:()=>store,generateImpl:async input=>{
   if(++calls>8)throw Object.assign(Error('CALL_LIMIT'),{knownNotSent:true});
   assert.equal(input.request.max_tokens,16384);
   return generate({...input,timeoutMs:90000}).then(r=>{
    if(input.request.json_mode)assert.doesNotThrow(()=>JSON.parse(r.result));
    inputTokens+=r.usage.input_tokens||0;outputTokens+=r.usage.output_tokens||0;
    return r;
   });
  }});
  const r=await agent.run({account_id:'synthetic',conversation_id:'synthetic-group',question:'帮我提取合成成员（QQ 100005）的说话语气和性格倾向，做成bot的prompt人设。只据其实际发言，样本不足注明。'});
  assert.equal(r.status,'completed');
  const history=await rpc('workspace.history',{account_id:'synthetic'});
  assert.ok(history.items.find(item=>item.id===r.run_id)?.source_messages>0);
  // The member analysis has its own job and ledger entries in this isolated fixture.
  const usage=await rpc('ai.usage.list',{account_id:'synthetic',limit:100});
  assert.equal(usage.items.length,calls);
  assert.ok(usage.items.every(row=>row.status==='settled'));
  const receipt={at:new Date().toISOString(),ok:true,model:profile.model,source:'synthetic',calls,input_tokens:inputTokens,output_tokens:outputTokens,effective_output_limit:16384,ledger_entries:usage.items.length};
  fs.mkdirSync(path.join(root,'build/qa'),{recursive:true});fs.writeFileSync(path.join(root,'build/qa/opencode-compatible.json'),JSON.stringify(receipt,null,2));
  console.log(JSON.stringify(receipt));
 }catch(e){console.log(JSON.stringify({ok:false,code:e.code||'DIAGNOSTIC_FAILED'}));process.exitCode=1;}finally{core?.kill();app.exit(process.exitCode||0);}
});
