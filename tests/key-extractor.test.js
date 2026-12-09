const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { extractNtqqDatabaseKey, findKeyHelper, parseExtractedKey, prepareHelperScriptSource, safeProgressMessage } = require('../src/desktop/main/key-extractor');

async function run() {
  assert.equal(parseExtractedKey('加密密钥: 0123456789abcdef\n'), '0123456789abcdef');
  const unpatched = "function Get-InstalledQQInfo {\n    param()\n\n    $reg = $null\n}\n";
  const injected = prepareHelperScriptSource(unpatched);
  assert.ok(injected.includes('QQ_INSIGHT_QQ_EXE'), 'unpatched upstream script gets runtime QQ_INSIGHT_QQ_EXE support');
  assert.equal(prepareHelperScriptSource(injected), injected, 'already patched script is not double-injected');
  const emitted = new Set();
  assert.equal(
    safeProgressMessage('QQ 进程已启动。PID: 1', emitted),
    '正在等待 QQ 初始化账号数据库，请不要关闭新启动的 QQ。',
  );

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-insight-key-test-'));
  const nested = path.join(folder, 'tools', 'qq-win-db-key-master', 'scripts', 'windows', 'ntqq', 'windows_ntqq_get_key.ps1');
  fs.mkdirSync(path.dirname(nested), { recursive: true });
  fs.writeFileSync(nested, '# synthetic helper', 'utf8');
  assert.equal(findKeyHelper({ appPath: folder }), nested);
  const helper = path.join(folder, 'fake-helper.ps1');
  fs.writeFileSync(helper, '[Console]::OutputEncoding=[Text.Encoding]::UTF8\nWrite-Host "正在自动检测已安装的QQ"\nStart-Sleep -Seconds 30\n', 'utf8');
  const previous = process.env.QQ_INSIGHT_KEY_HELPER;
  process.env.QQ_INSIGHT_KEY_HELPER = helper;
  const progress = [];
  try {
    // BOM-less UTF-8 must work even when Windows PowerShell defaults to ANSI.
    fs.writeFileSync(helper, "[Console]::WriteLine('加密密钥: 0123456789abcdef')\n", 'utf8');
    const key = await extractNtqqDatabaseKey({ timeoutMs: 5000 });
    assert.equal(key, '0123456789abcdef');

    fs.writeFileSync(helper, "if($env:QQ_INSIGHT_QQ_EXE -ne $env:QA_EXPECTED_QQ_EXE){throw 'EXECUTABLE_HINT_MISSING'}; [Console]::WriteLine('加密密钥: 0123456789abcdef')\n", 'utf8');
    process.env.QA_EXPECTED_QQ_EXE = path.join(folder, '中文 QQ', 'QQ.exe');
    try {
      assert.equal(await extractNtqqDatabaseKey({ timeoutMs: 5000, qqExecutable: process.env.QA_EXPECTED_QQ_EXE }), '0123456789abcdef');
    } finally { delete process.env.QA_EXPECTED_QQ_EXE; }

    for (const [failure, code] of [
      ['QQ installation not found in registry', 'KEY_HELPER_QQ_NOT_FOUND'],
      ['Multiple version directories found in C:\\synthetic-private. Please specify WrapperNodePath manually.', 'KEY_HELPER_QQ_VERSION'],
      ["Target pattern 'nt_sqlite3_key_v2: db=%p zDb=%s' not found in .rdata section", 'KEY_HELPER_QQ_UNSUPPORTED'],
      ['启动 QQ 进程并附加调试器失败。错误: 5', 'KEY_HELPER_ACCESS_DENIED'],
      ['Cannot create type. Only core types are supported in this language mode.', 'KEY_HELPER_BLOCKED'],
      ['ParserError UnexpectedToken', 'KEY_HELPER_SCRIPT_INVALID'],
    ]) {
      fs.writeFileSync(helper, `throw '${failure.replaceAll("'", "''")}; synthetic-private secret-0123456789abcdef'\n`, 'utf8');
      await assert.rejects(extractNtqqDatabaseKey({ timeoutMs: 5000 }), (error) => {
        assert.equal(error.code, code);
        assert.ok(!error.message.includes('synthetic-private'));
        assert.ok(!error.message.includes('secret-0123456789abcdef'));
        return true;
      });
    }

    fs.writeFileSync(helper, "[Console]::WriteLine('加密密钥: 0123456789abcdef'); exit 1\n", 'utf8');
    await assert.rejects(extractNtqqDatabaseKey({ timeoutMs: 5000 }), { code: 'KEY_EXTRACTION_FAILED' });

    fs.writeFileSync(helper, "Start-Sleep -Seconds 20\n", 'utf8');
    const alreadyCancelled = new AbortController();
    alreadyCancelled.abort();
    await assert.rejects(extractNtqqDatabaseKey({ signal: alreadyCancelled.signal }), { code: 'KEY_EXTRACTION_CANCELLED' });

    fs.writeFileSync(helper, '[Console]::OutputEncoding=[Text.Encoding]::UTF8\nWrite-Host "正在自动检测已安装的QQ"\nStart-Sleep -Seconds 30\n', 'utf8');
    const timeoutStarted = Date.now();
    await assert.rejects(
      extractNtqqDatabaseKey({ timeoutMs: 350, onProgress: (message) => progress.push(message) }),
      (error) => error.code === 'KEY_EXTRACTION_TIMEOUT',
    );
    assert.ok(Date.now() - timeoutStarted < 5000, 'timeout must return control promptly');
    assert.ok(progress.some((message) => message.includes('密钥助手')));

    const controller = new AbortController();
    const pending = extractNtqqDatabaseKey({ timeoutMs: 5000, signal: controller.signal });
    setTimeout(() => controller.abort(), 200);
    await assert.rejects(pending, (error) => error.code === 'KEY_EXTRACTION_CANCELLED');
  } finally {
    if (previous === undefined) delete process.env.QQ_INSIGHT_KEY_HELPER;
    else process.env.QQ_INSIGHT_KEY_HELPER = previous;
    fs.rmSync(folder, { recursive: true, force: true });
  }
  console.log('Key extractor passed: UTF-8 helper launch, six redacted failure types, nonzero exit, timeout and cancellation.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
