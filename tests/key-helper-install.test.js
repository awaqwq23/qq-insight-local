const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const script = path.resolve(process.argv[2] || 'build/key-helper/qq-win-db-key-master/scripts/windows/ntqq/windows_ntqq_get_key.ps1');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-install-中文 space-'));
const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
function check(directory, expectedWrapper, expectedFailure = '') {
  const executable = path.join(directory, 'QQ.exe');
  fs.mkdirSync(directory, {recursive:true});
  fs.writeFileSync(executable, 'synthetic executable; never run');
  const command = "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); $t=$null;$e=$null;$a=[Management.Automation.Language.Parser]::ParseInput([IO.File]::ReadAllText($env:QA_HELPER,[Text.Encoding]::UTF8),[ref]$t,[ref]$e);if($e.Count){throw 'PARSE_FAILED'};$f=$a.Find({param($n)$n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-InstalledQQInfo'},$true);. ([scriptblock]::Create($f.Extent.Text));try{$i=Get-InstalledQQInfo;@{matched=($i.QQExePath -eq $env:QQ_INSIGHT_QQ_EXE -and $i.WrapperNodePath -eq $env:QA_WRAPPER);failure=''}|ConvertTo-Json -Compress}catch{@{matched=$false;failure=if($_.Exception.Message -like '*Multiple version directories*'){'AMBIGUOUS'}elseif($_.Exception.Message -like '*wrapper.node not found*'){'NO_WRAPPER'}else{'OTHER'}}|ConvertTo-Json -Compress}";
  const probeCommand=command
    .replace('$i.QQExePath -eq $env:QQ_INSIGHT_QQ_EXE', '$i.QQExePath -eq [IO.Path]::GetFullPath($env:QQ_INSIGHT_QQ_EXE)')
    .replace('$i.WrapperNodePath -eq $env:QA_WRAPPER', '$i.WrapperNodePath -eq [IO.Path]::GetFullPath($env:QA_WRAPPER)');
  const result = spawnSync(powershell, ['-NoProfile','-NonInteractive','-Command',probeCommand], {
    windowsHide:true,encoding:'utf8',timeout:10000,
    env:{...process.env,QQ_INSIGHT_QQ_EXE:executable,QA_HELPER:script,QA_WRAPPER:expectedWrapper},
  });
  assert.equal(result.status,0,'Installation probe runs without launching any executable');
  const value=JSON.parse(result.stdout);
  assert.equal(value.failure,expectedFailure,'Installation probe failure category');
  if(!expectedFailure) assert.equal(value.matched,true,'Observed QQ.exe must identify its own synthetic installation, independently of registry: '+JSON.stringify(value));
}
function wrapper(directory, relative) {
  const file=path.join(directory,relative,'resources/app/wrapper.node');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,'synthetic PE placeholder; never loaded');
  return file;
}
try {
  const direct=path.join(folder,'direct');
  check(direct,wrapper(direct,''));
  const configured=path.join(folder,'configured');
  const selected=wrapper(configured,'versions/current');
  wrapper(configured,'versions/old');
  fs.writeFileSync(path.join(configured,'config.json'),JSON.stringify({curVersion:'current'}));
  check(configured,selected);
  const versionsConfigured=path.join(folder,'versions-configured');
  const versionsSelected=wrapper(versionsConfigured,'versions/9.9.36-53644');
  wrapper(versionsConfigured,'versions/9.9.35-00001');
  fs.writeFileSync(path.join(versionsConfigured,'versions','config.json'),JSON.stringify({curVersion:'9.9.36-53644'}));
  check(versionsConfigured,versionsSelected);
  const single=path.join(folder,'single');
  check(single,wrapper(single,'versions/only'));
  const ambiguous=path.join(folder,'ambiguous');
  wrapper(ambiguous,'versions/one');wrapper(ambiguous,'versions/two');
  check(ambiguous,'','AMBIGUOUS');
  fs.writeFileSync(path.join(ambiguous,'config.json'),JSON.stringify({curVersion:'..\\outside'}));
  check(ambiguous,'','AMBIGUOUS');
  fs.writeFileSync(path.join(ambiguous,'config.json'),JSON.stringify({curVersion:'missing-current'}));
  check(ambiguous,'','NO_WRAPPER');
  check(path.join(folder,'missing'),'','NO_WRAPPER');
  console.log('QQ install helper passed: observed executable, Chinese/spaced paths, active version, single version, ambiguity and missing component; no QQ process launched.');
} finally {
  fs.rmSync(folder,{recursive:true,force:true});
}
