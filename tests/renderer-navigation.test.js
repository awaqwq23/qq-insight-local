const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const homeHtml = fs.readFileSync(path.join(__dirname, '../src/desktop/renderer/index.html'), 'utf8');
assert.match(homeHtml, /id="hero-ask"[^>]*data-go="workspace-agent"/);
assert.match(homeHtml, /data-view="workspace-agent"><span>[^<]*<\/span> 问 AI<\/button>/);
assert.equal((homeHtml.match(/>获取聊天记录<\/button>/g) || []).length, 1);
assert.doesNotMatch(homeHtml, /class="platform-rail"|data-platform="wechat"|id="hero-sync"/);
const nodes = new Map();
function node(id) {
 if (!nodes.has(id)) nodes.set(id, {value:'', innerHTML:'', textContent:'', disabled:false, scrollTop:0, scrollIntoView(){}, listeners:{}, addEventListener(type, fn){this.listeners[type]=fn}, querySelectorAll(){return []}, classList:{contains(){return false},add(){}}});
 return nodes.get(id);
}
const context = vm.createContext({console, setTimeout, clearTimeout, document:{querySelector:node,addEventListener(){},querySelectorAll(){return []}}, window:{}, Intl});
for (const file of ['renderer.js','workspace.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/desktop/renderer',file),'utf8'), context);
(async()=>{
await vm.runInContext(`(async()=>{
 const calls=[]; let view='', tab='';
 showView=name=>{view=name};showSettingsPage=name=>{tab=name};toast=()=>{};renderConversations=()=>{};renderMessages=()=>{};attachConversationActions=()=>{};
 state.settings={activeAccountId:'synthetic',activePlatform:'qq',messagePageSize:40};
 state.sources=[]; discoverSources=async()=>{};
 await syncCurrent();
 if(view!=='settings'||tab!=='data')throw Error('no-source acquisition must open data settings');
 window.qqInsight={pickDatabase:async format=>{calls.push(format);return {token:'synthetic',name:'demo.db'}}};
 await openDemoImport();
 if($('#manual-format').value!=='app_db'||calls[0]!=='app_db'||!state.manualFile)throw Error('demo import must use existing backup picker');
 const original={id:'original',title:'原会话',kind:'group'},target={id:'target',title:'目标会话',kind:'group'};
 state.conversations=[original,target];state.activeConversation=original.id;
 $('#message-scope').value='account';$('#message-query').value='报告';$('#message-sender').value='成员';$('#message-direction').value='incoming';$('#message-mode').value='all';$('#message-order').value='asc';
 state.messagePage=2;state.messageCursors=[null,{id:'p1'},{id:'p2'}];
 rpc=async(method,params)=>{calls.push({method,params});return method==='message.context'?{conversation:target,items:[],target_id:'m'}:{items:[],has_more:false}};
 await openMessageContext('m'); await openMessageContext('m');
 await $('#leave-context').listeners.click();
 const last=calls.at(-1);
 if(last.method!=='message.search'||last.params.query!=='报告'||last.params.sender!=='成员'||last.params.direction!=='incoming'||last.params.order!=='asc'||last.params.cursor.id!=='p2'||state.messagePage!==2||state.activeConversation!=='original')throw Error('context return must restore original filters, scope and page');
 await openMessageContext('m'); await openConversation('target');
 if(state.messageContextReturn)throw Error('explicit conversation switch must discard return state');
 await openMessageContext('m');state.settings.activeAccountId='other'; const before=calls.length;
 await $('#leave-context').listeners.click();
 if(calls.length!==before)throw Error('stale context return must not query another account');
})()`,context);
console.log('navigation regression: no-source route, demo backup picker, nested context return, filters/page and scope isolation passed');
})().catch(error=>{console.error(error);process.exitCode=1});
