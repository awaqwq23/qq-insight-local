const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  collectLocalProgramQQCandidates,
  prepareQQDatabase,
  rankQQCandidates,
  resolveQQWrapperNode,
  sourceSignature,
  waitForDatabaseSettled,
  delay,
} = require('../src/desktop/main/qq-session');

(async () => {
  const calls = [];
  const dependencies = {
    stopQQ: async () => calls.push('stop'),
    waitForDatabaseSettled: async () => calls.push('settle'),
    syncQQBeforeImport: async () => calls.push('online'),
  };
  await prepareQQDatabase({ sourcePath: 'synthetic.db' }, dependencies);
  assert.deepEqual(calls, ['stop', 'settle']);
  calls.length = 0;
  await prepareQQDatabase({ sourcePath: 'synthetic.db', syncOnline: true }, dependencies);
  assert.deepEqual(calls, ['online']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-session-test-'));
  try {
    const source = path.join(dir, 'synthetic.db');
    fs.writeFileSync(source, 'synthetic only');
    const baseline = sourceSignature(source);
    fs.writeFileSync(`${source}-shm`, 'lock activity');
    assert.equal(sourceSignature(source), baseline);
    fs.writeFileSync(`${source}-wal`, 'new synthetic messages');
    assert.notEqual(sourceSignature(source), baseline);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(delay(1000, controller.signal), { code: 'SOURCE_UPDATE_CANCELLED' });
    await assert.rejects(waitForDatabaseSettled(source, { signal: controller.signal }), { code: 'SOURCE_UPDATE_CANCELLED' });
    await waitForDatabaseSettled(source, { quietMs: 0 });
    fs.writeFileSync(`${source}-journal`, 'busy');
    await assert.rejects(waitForDatabaseSettled(source, { timeoutMs: 1 }), { code: 'SOURCE_STILL_BUSY' });

    // Test universal NTQQ wrapper discovery and candidate ranking
    const programs = path.join(dir, 'Programs');
    const pluginExe = path.join(programs, 'QQ-With-Plugins-9.9.36', 'QQ.exe');
    const cleanExe = path.join(programs, 'QQ Manual Versions', '9.9.36', 'QQ.exe');
    const brokenExe = path.join(programs, 'QQ Broken', 'QQ.exe');
    for (const exe of [pluginExe, cleanExe, brokenExe]) {
      fs.mkdirSync(path.dirname(exe), { recursive: true });
      fs.writeFileSync(exe, 'synthetic');
    }
    const cleanWrapper = path.join(path.dirname(cleanExe), 'versions', '9.9.36', 'resources', 'app', 'wrapper.node');
    fs.mkdirSync(path.dirname(cleanWrapper), { recursive: true });
    fs.writeFileSync(cleanWrapper, 'synthetic');
    fs.writeFileSync(path.join(path.dirname(cleanExe), 'versions', 'config.json'), JSON.stringify({ curVersion: '9.9.36' }));
    const pluginWrapper = path.join(path.dirname(pluginExe), 'versions', '9.9.36', 'resources', 'app', 'wrapper.node');
    fs.mkdirSync(path.dirname(pluginWrapper), { recursive: true });
    fs.writeFileSync(pluginWrapper, 'synthetic');
    assert.equal(resolveQQWrapperNode(cleanExe), cleanWrapper);
    assert.equal(resolveQQWrapperNode(brokenExe), '');
    const found = collectLocalProgramQQCandidates(programs);
    assert.equal(found.length, 3);
    const ranked = rankQQCandidates([brokenExe, pluginExe, cleanExe]);
    assert.equal(ranked[0], cleanExe);
    assert.equal(ranked[1], pluginExe);
    assert.equal(ranked[2], brokenExe);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('QQ session tests passed: local/online, SHM/WAL, cancellation, busy database');
})().catch((error) => { console.error(error); process.exitCode = 1; });
