// Run only in a disposable Windows guest: node tests/windows-portable-smoke.cjs <portable.exe> <sha256> [results-dir]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {spawn, spawnSync} = require('node:child_process');
const net = require('node:net');
const delay = ms => new Promise(r => setTimeout(r, ms));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const [exe, expected, output = 'smoke-results'] = process.argv.slice(2);
assert.equal(process.platform, 'win32');
assert.match(expected || '', /^[a-f0-9]{64}$/i);
assert.equal(hash(exe), expected.toLowerCase(), 'portable SHA256');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-portable-smoke-'));
fs.mkdirSync(output, {recursive: true});
const fixture = spawnSync('python', [path.join(__dirname, 'windows-portable-smoke.py'), root], {encoding: 'utf8'});
assert.equal(fixture.status, 0, 'synthetic fixture generation');
const source = n => path.join(root, `source-${n}`, '99887766', 'nt_qq', 'nt_db', 'nt_msg.db');
const original = [hash(source(1)), hash(source(2))];
const env = {...process.env};
for (const key of ['APPDATA', 'LOCALAPPDATA', 'PUBLIC', 'USERPROFILE']) {
  env[key] = path.join(root, key); fs.mkdirSync(env[key], {recursive: true});
}
for (const key of ['QQ_INSIGHT_PYTHON', 'QQ_INSIGHT_SCAN_ROOT', 'QQ_INSIGHT_KEY_HELPER', 'ELECTRON_RUN_AS_NODE']) delete env[key];
// The packaged program must start without the runner's Python or Node installations.
for (const key of Object.keys(env)) if (key.toLowerCase() === 'path') delete env[key];
env.Path = path.join(process.env.SystemRoot, 'System32');
env.QQ_INSIGHT_SCAN_ROOT = path.join(root, 'source-1');
const ini = path.join(env.PUBLIC, 'Documents', 'Tencent', 'QQ', 'UserDataInfo.ini');
fs.mkdirSync(path.dirname(ini), {recursive: true});
const configure = n => fs.writeFileSync(ini, `[UserDataSet]\nUserDataSavePathType=2\nUserDataSavePath=${path.join(root, `source-${n}`)}\n`);
configure(1);
const server = net.createServer();
let child, ws;
async function until(fn, label, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const value = await fn(); if (value) return value; } catch {} await delay(200); }
  throw Error(`Timed out: ${label}`);
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  await new Promise(r => server.close(r));
  child = spawn(path.resolve(exe), [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${path.join(root, 'user-data')}`], {env, windowsHide: true, stdio: 'ignore'});
  const target = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'), 'packaged GUI CDP');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {ws.onopen = resolve; ws.onerror = reject;});
  let seq = 0;
  const pending = new Map();
  ws.onmessage = event => {const value = JSON.parse(event.data); const waiter = pending.get(value.id); if (waiter) {pending.delete(value.id); waiter(value);}};
  const evaluate = async expression => {
    const id = ++seq;
    const result = await new Promise(resolve => {pending.set(id, resolve); ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression, awaitPromise: true, returnByValue: true}}));});
    if (result.error || result.result.exceptionDetails) throw Error('Renderer evaluation failed');
    return result.result.result.value;
  };
  await until(() => evaluate(`document.querySelector('#core-state')?.classList.contains('ready')`), 'packaged core ready');
  await evaluate(`if (document.querySelector('#onboarding-dialog').open) document.querySelector('#onboarding-skip').click(); true`);
  await until(() => evaluate(`!document.querySelector('#onboarding-dialog').open && state.settings.activeAccountId && state.sources.length === 1`), 'initial discovery');
  assert.equal(await evaluate(`state.sources[0].requires_decryption`), false);
  for (const generation of [1, 2]) {
    if (generation === 2) configure(2);
    // No manual rescan between imports; use the same visible toolbar command for both.
    await evaluate(`document.querySelector('#sync-button').click()`);
    await until(() => evaluate(`!document.querySelector('#sync-button').disabled && state.overview?.message_count === ${generation}`), 'ordinary source import');
    assert.equal(await evaluate(`preferredSource(state.settings.activeAccountId).path.includes('source-${generation}')`), true, 'configured source preferred');
    if (generation === 2) {
      assert.equal(await evaluate(`state.sources.some(s => s.path.includes('source-1'))`), true, 'historical candidate retained');
      assert.equal(await evaluate(`preferredSource(state.settings.activeAccountId).configured_directory`), true);
    }
  }
  await evaluate(`document.querySelector('[data-view="conversations"]').click(); document.querySelector('#message-scope').value='account'; document.querySelector('#message-scope').dispatchEvent(new Event('change'));`);
  await until(() => evaluate(`document.querySelector('#message-list').textContent.includes('PORTABLE_SYNTHETIC_GENERATION_1') && document.querySelector('#message-list').textContent.includes('PORTABLE_SYNTHETIC_GENERATION_2')`), 'old and new content in ordinary message UI');
  assert.deepEqual([hash(source(1)), hash(source(2))], original, 'source files unchanged');
  await evaluate('setTimeout(() => window.close(), 100); true');
  ws.close();
  const logDir = path.join(env.LOCALAPPDATA, 'QQ Insight', 'logs');
  let events;
  await until(() => {
    events = fs.readdirSync(logDir).filter(n => n.endsWith('.log')).flatMap(n => fs.readFileSync(path.join(logDir, n), 'utf8').trim().split('\n').map(JSON.parse));
    return events.some(e => e.event === 'main.quit' && e.code === 0);
  }, 'clean window shutdown');
  assert.ok(events.some(e => e.event === 'core.ready'));
  assert.ok(!events.some(e => /failed|error|exception|rejection/.test(e.event)), 'no diagnostic failures');
  const result = {passed:true, portableSha256:expected.toLowerCase(), guest:os.release(), architecture:os.arch(), syntheticMessages:2, sourceHashesUnchanged:true, runtimeFolderSwitch:true, cleanQuit:true, events:events.map(e=>e.event)};
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
})().catch(error => {
  const result = {passed:false, failure:error.message, portableSha256:expected.toLowerCase()};
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(result, null, 2));
  console.error(error.message); process.exitCode = 1;
}).finally(() => {if(ws)ws.close(); if(child && !child.killed)child.kill();});
setTimeout(() => {console.error('Portable smoke total timeout'); if(child)child.kill(); process.exit(1);}, 180000).unref();
