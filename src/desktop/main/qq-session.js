const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');

const delay = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(done, ms);
  function done() {
    signal?.removeEventListener('abort', abort);
    resolve();
  }
  function abort() {
    clearTimeout(timer);
    reject(Object.assign(new Error('已取消更新聊天记录。'), { code: 'SOURCE_UPDATE_CANCELLED' }));
  }
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
});

function run(file, args, options = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: options.timeout || 15000 }, (error, stdout = '', stderr = '') => {
      resolve({ ok: !error, stdout: String(stdout), stderr: String(stderr), error });
    });
  });
}

async function isQQRunning() {
  const result = await run('tasklist.exe', ['/FI', 'IMAGENAME eq QQ.exe', '/FO', 'CSV', '/NH']);
  if (!result.ok) throw Object.assign(new Error('无法检查 QQ 进程状态，请稍后重试。'), { code: 'QQ_PROCESS_CHECK_FAILED' });
  return /"QQ\.exe"/i.test(result.stdout);
}

async function findRunningQQPath() {
  if (!process.env.SystemRoot || !path.isAbsolute(process.env.SystemRoot)) return '';
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = await run(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-Process -Name QQ -ErrorAction SilentlyContinue | Where-Object Path | Select-Object -First 1 -ExpandProperty Path"], { timeout: 10000 });
  const candidate = result.stdout.trim().split(/\r?\n/)[0];
  return candidate && fs.existsSync(candidate) ? candidate : '';
}

function resolveQQWrapperNode(qqExePath) {
  if (!qqExePath || !fs.existsSync(qqExePath)) return '';
  const installDir = path.dirname(path.resolve(qqExePath));
  const direct = path.join(installDir, 'resources', 'app', 'wrapper.node');
  if (fs.existsSync(direct)) return direct;
  const versionsDir = path.join(installDir, 'versions');
  if (!fs.existsSync(versionsDir)) return '';
  for (const configPath of [path.join(versionsDir, 'config.json'), path.join(installDir, 'config.json')]) {
    if (!fs.existsSync(configPath)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const curVersion = typeof config?.curVersion === 'string' ? config.curVersion.trim() : '';
      if (curVersion && curVersion === path.basename(curVersion) && curVersion !== '.' && curVersion !== '..') {
        const configured = path.join(versionsDir, curVersion, 'resources', 'app', 'wrapper.node');
        if (fs.existsSync(configured)) return configured;
      }
    } catch {
      // Ignore malformed config and fall back to scanning versions.
    }
  }
  try {
    const entries = fs.readdirSync(versionsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(versionsDir, entry.name, 'resources', 'app', 'wrapper.node'))
      .filter((candidate) => fs.existsSync(candidate));
    if (entries.length === 1) return entries[0];
    if (entries.length > 1) {
      entries.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
      return entries[0];
    }
  } catch {
    // Ignore unreadable versions directory.
  }
  return '';
}

function collectLocalProgramQQCandidates(programsDir, maxDepth = 3) {
  const results = [];
  if (!programsDir || !fs.existsSync(programsDir)) return results;
  function walk(dir, depth) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === 'qq.exe') {
        results.push(fullPath);
      } else if (entry.isDirectory() && depth < maxDepth) {
        if (depth === 0 && !/qq|tencent/i.test(entry.name)) continue;
        walk(fullPath, depth + 1);
      }
    }
  }
  walk(programsDir, 0);
  return results;
}

async function discoverSystemQQCandidates() {
  if (process.platform !== 'win32') return [];
  if (!process.env.SystemRoot || !path.isAbsolute(process.env.SystemRoot)) return [];
  const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    '$ErrorActionPreference="SilentlyContinue";',
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);',
    '$found = New-Object System.Collections.Generic.List[string];',
    'function Add-Cand([string]$p) { if ($p) { $c = $p.Trim().Trim(\'"\'); if ($c -match "QQ\\.exe$" -and (Test-Path -LiteralPath $c -PathType Leaf)) { $found.Add($c) } } }',
    'function Add-Dir([string]$d) { if ($d) { $c = Join-Path ($d.Trim().Trim(\'"\')) "QQ.exe"; Add-Cand $c } }',
    'foreach ($rp in @("HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\QQ","HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NTQQ","HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*","HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*","HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*")) {',
    '  Get-ItemProperty $rp | Where-Object { $_.DisplayName -match "^QQ\\b|QQNT|腾讯QQ" -or $_.PSChildName -in @("QQ","NTQQ") } | ForEach-Object {',
    '    Add-Dir $_.InstallLocation;',
    '    if ($_.DisplayIcon) { Add-Cand (($_.DisplayIcon -split ",")[0]) }',
    '    if ($_.UninstallString) { $u = $_.UninstallString.Trim(); if ($u.StartsWith(\'"\')) { $u = $u.Substring(1).Split(\'"\')[0] } elseif ($u.ToLower().IndexOf(".exe") -gt 0) { $u = $u.Substring(0, $u.ToLower().IndexOf(".exe") + 4) }; if ($u) { Add-Dir (Split-Path -Parent $u) } }',
    '  }',
    '}',
    'foreach ($ap in @("HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\QQ.exe","HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\QQ.exe")) {',
    '  $v = (Get-ItemProperty $ap)."(default)"; Add-Cand $v',
    '}',
    'foreach ($tp in @("HKLM:\\SOFTWARE\\Tencent\\QQ*","HKLM:\\SOFTWARE\\WOW6432Node\\Tencent\\QQ*","HKCU:\\SOFTWARE\\Tencent\\QQ*")) {',
    '  Get-ItemProperty $tp | ForEach-Object { Add-Dir $_.Install; Add-Dir $_.InstallPath }',
    '}',
    '$sh = New-Object -ComObject WScript.Shell;',
    '$lnkRoots = @([Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("CommonDesktopDirectory"), [Environment]::GetFolderPath("Programs"), [Environment]::GetFolderPath("CommonPrograms")) | Where-Object { $_ -and (Test-Path $_) };',
    'foreach ($root in $lnkRoots) {',
    '  Get-ChildItem -LiteralPath $root -Filter "*QQ*.lnk" -File | ForEach-Object { try { Add-Cand ($sh.CreateShortcut($_.FullName).TargetPath) } catch {} };',
    '  Get-ChildItem -LiteralPath $root -Directory | Where-Object { $_.Name -match "QQ|Tencent|腾讯" } | ForEach-Object {',
    '    Get-ChildItem -LiteralPath $_.FullName -Filter "*QQ*.lnk" -File | ForEach-Object { try { Add-Cand ($sh.CreateShortcut($_.FullName).TargetPath) } catch {} }',
    '  }',
    '}',
    '$found | Select-Object -Unique | ForEach-Object { [Console]::WriteLine($_) }',
  ].join(' ');
  const result = await run(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], { timeout: 10000 });
  if (!result.ok) return [];
  return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && fs.existsSync(line));
}

function rankQQCandidates(candidates) {
  const seen = new Set();
  const unique = [];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = path.resolve(candidate);
    const key = resolved.toLowerCase();
    if (seen.has(key) || !fs.existsSync(resolved)) continue;
    seen.add(key);
    unique.push(resolved);
  }
  const scored = unique.map((candidate, index) => {
    const hasWrapper = Boolean(resolveQQWrapperNode(candidate));
    const looksPluginBuild = /with-plugins|liteloader|plugin/i.test(candidate);
    return { candidate, index, hasWrapper, looksPluginBuild };
  });
  scored.sort((a, b) => (
    Number(b.hasWrapper) - Number(a.hasWrapper)
    || Number(a.looksPluginBuild) - Number(b.looksPluginBuild)
    || a.index - b.index
  ));
  return scored.map((entry) => entry.candidate);
}

function commonDriveQQCandidates() {
  const installed = (base, ...parts) => base && path.isAbsolute(base) ? path.join(base, ...parts) : null;
  const candidates = [
    process.env.QQ_INSIGHT_QQ_EXE,
    installed(process.env.ProgramFiles, 'Tencent', 'QQNT', 'QQ.exe'),
    installed(process.env['ProgramFiles(x86)'], 'Tencent', 'QQNT', 'QQ.exe'),
    installed(process.env['ProgramFiles(x86)'], 'talk', 'QQ.exe'),
    installed(process.env.LOCALAPPDATA, 'Programs', 'QQ', 'QQ.exe'),
    installed(process.env.LOCALAPPDATA, 'Programs', 'Tencent', 'QQNT', 'QQ.exe'),
  ].filter(Boolean);
  if (process.platform === 'win32') {
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const root = `${letter}:\\`;
      if (!fs.existsSync(root)) continue;
      for (const rel of [
        ['Program Files', 'Tencent', 'QQNT', 'QQ.exe'],
        ['Program Files (x86)', 'Tencent', 'QQNT', 'QQ.exe'],
        ['Tencent', 'QQNT', 'QQ.exe'],
        ['QQNT', 'QQ.exe'],
        ['QQ', 'QQ.exe'],
      ]) {
        const full = path.join(root, ...rel);
        if (fs.existsSync(full)) candidates.push(full);
      }
    }
  }
  return candidates;
}

async function findQQExecutable(options = {}) {
  const running = options.skipRunning ? '' : await findRunningQQPath();
  if (running) return running;
  const envExplicit = process.env.QQ_INSIGHT_QQ_EXE;
  if (envExplicit && fs.existsSync(envExplicit)) return path.resolve(envExplicit);

  const localPrograms = options.localProgramsDir || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs') : '');
  const systemCandidates = options.skipSystemDiscovery ? [] : await discoverSystemQQCandidates();
  const candidates = [
    ...systemCandidates,
    ...commonDriveQQCandidates(),
    ...collectLocalProgramQQCandidates(localPrograms),
  ];
  const ranked = rankQQCandidates(candidates);
  return ranked[0] || '';
}

async function waitUntilStopped(timeoutMs = 15000, signal) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!await isQQRunning()) return true;
    await delay(500, signal);
  }
  return !await isQQRunning();
}

async function stopQQ({ onProgress = () => {}, signal } = {}) {
  await delay(0, signal);
  if (!await isQQRunning()) return;
  onProgress('正在关闭 QQ，等待聊天数据库安全落盘…');
  await run('taskkill.exe', ['/IM', 'QQ.exe', '/T'], { timeout: 12000 });
  if (await waitUntilStopped(8000, signal)) return;
  onProgress('QQ 未正常退出，正在结束残留进程…');
  await run('taskkill.exe', ['/IM', 'QQ.exe', '/T', '/F'], { timeout: 12000 });
  if (!await waitUntilStopped(8000, signal)) {
    throw Object.assign(new Error('无法关闭 QQ。请手动完全退出 QQ 后重试。'), { code: 'QQ_STOP_FAILED' });
  }
}

function sourceSignature(sourcePath) {
  // SHM is lock coordination, not message content; it can keep changing forever.
  return ['', '-wal'].map((suffix) => {
    try {
      const stat = fs.statSync(`${sourcePath}${suffix}`);
      return `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
    } catch {
      return 'missing';
    }
  }).join('|');
}

async function waitForDatabaseSettled(sourcePath, { signal, timeoutMs = 10000, quietMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let unchangedSince = Date.now();
  let last = sourceSignature(sourcePath);
  while (Date.now() < deadline) {
    await delay(750, signal);
    const next = sourceSignature(sourcePath);
    if (next !== last) {
      last = next;
      unchangedSince = Date.now();
    }
    const journal = `${sourcePath}-journal`;
    if (!fs.existsSync(journal) && Date.now() - unchangedSince >= quietMs) return;
  }
  throw Object.assign(new Error('QQ 已退出，但聊天数据库仍在变化。请稍等片刻后重试。'), { code: 'SOURCE_STILL_BUSY' });
}

async function syncQQBeforeImport({ sourcePath, qqExecutable = '', signal, onProgress = () => {}, syncTimeoutMs = 180000 } = {}) {
  const executable = (qqExecutable && fs.existsSync(qqExecutable) ? qqExecutable : '') || await findQQExecutable();
  if (!executable) throw Object.assign(new Error('未找到 QQ.exe，请先安装或启动一次 QQ。'), { code: 'QQ_NOT_FOUND' });
  await stopQQ({ onProgress, signal });
  if (signal?.aborted) throw Object.assign(new Error('已取消更新聊天记录。'), { code: 'SOURCE_UPDATE_CANCELLED' });
  onProgress('正在启动 QQ 并同步聊天记录；如出现登录窗口，请登录当前账号…');
  const baseline = sourceSignature(sourcePath);
  const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: false });
  let launchError;
  child.once('error', () => { launchError = true; });
  child.unref();
  const startedAt = Date.now();
  let last = baseline;
  let changedAt = 0;
  let lastChangeAt = startedAt;
  try {
    while (Date.now() - startedAt < syncTimeoutMs) {
      await delay(1000, signal);
      if (launchError) throw Object.assign(new Error('QQ 启动失败，请检查安装后重试。'), { code: 'QQ_START_FAILED' });
      if (!await isQQRunning()) {
        throw Object.assign(new Error('QQ 在同步完成前退出。请重新尝试并完成登录。'), { code: 'QQ_EXITED_DURING_SYNC' });
      }
      const next = sourceSignature(sourcePath);
      if (next !== last) {
        last = next;
        changedAt ||= Date.now();
        lastChangeAt = Date.now();
        onProgress('检测到聊天数据库更新，正在等待 QQ 完成同步…');
      }
      const elapsed = Date.now() - startedAt;
      onProgress(`正在等待 QQ 同步（${Math.floor(elapsed / 1000)} 秒）；请确认已登录目标账号…`);
      if (changedAt && elapsed >= 12000 && Date.now() - lastChangeAt >= 6000) break;
      if (!changedAt && elapsed >= 15000) {
        onProgress('未检测到本地数据库更新，将读取已有记录；无法确认在线历史是否完整。');
        break;
      }
    }
    if (Date.now() - startedAt >= syncTimeoutMs) {
      throw Object.assign(new Error('等待 QQ 登录或同步超时。请确认网络与账号状态后重试。'), { code: 'QQ_SYNC_TIMEOUT' });
    }
  } finally {
    await stopQQ({ onProgress });
  }
  onProgress('QQ 已退出，正在等待聊天数据库完成落盘…');
  await waitForDatabaseSettled(sourcePath, { signal });
  onProgress('聊天数据库已就绪，正在解密并更新本地索引…');
}

async function prepareQQDatabase({ sourcePath, qqExecutable = '', signal, onProgress = () => {}, syncOnline = false } = {}, dependencies = {}) {
  const stop = dependencies.stopQQ || stopQQ;
  const settle = dependencies.waitForDatabaseSettled || waitForDatabaseSettled;
  const sync = dependencies.syncQQBeforeImport || syncQQBeforeImport;
  if (syncOnline) return sync({ sourcePath, qqExecutable, signal, onProgress });
  onProgress('正在准备读取本机已有聊天记录…');
  await stop({ signal, onProgress });
  await settle(sourcePath, { signal });
  onProgress('本地数据库已就绪，正在解密并更新索引…');
}

module.exports = {
  collectLocalProgramQQCandidates,
  delay,
  prepareQQDatabase,
  findQQExecutable,
  isQQRunning,
  rankQQCandidates,
  resolveQQWrapperNode,
  sourceSignature,
  stopQQ,
  syncQQBeforeImport,
  waitForDatabaseSettled,
};
