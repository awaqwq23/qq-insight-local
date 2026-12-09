// Keep the optional helper outside portable EXEs; include source and its own license in complete ZIPs.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const source=path.join(root,'tools/qq-win-db-key-master');
const output=path.join(root,'build/key-helper/qq-win-db-key-master');
const script='scripts/windows/ntqq/windows_ntqq_get_key.ps1';
const originals={
  LICENSE:'c73d0d97f0c8056b9cdda669ba73c40dd54f8e6ce9f9a15b1ebd05ad3b2f47f7',
  'README.md':'4e9aedf6716c303fa98b0e614f94f947a432a066ecee91d45d2e5d66a072b83c',
  [script]:'99306030f51a2264c0effda6d395a969ec1b00cfe1bf262286769fec0a78474a',
};
const override=String.raw`
    # QQ Insight modification, 2026-11-09: prefer the QQ.exe observed before closing QQ.
    if ($env:QQ_INSIGHT_QQ_EXE) {
        $qqExe = [IO.Path]::GetFullPath($env:QQ_INSIGHT_QQ_EXE)
        if ([IO.Path]::GetFileName($qqExe) -ine 'QQ.exe' -or -not (Test-Path -LiteralPath $qqExe -PathType Leaf)) {
            throw 'QQ.exe not found at observed path'
        }
        $installDir = Split-Path -Parent $qqExe
        $wrapperNode = Join-Path $installDir 'resources\app\wrapper.node'
        if (-not (Test-Path -LiteralPath $wrapperNode -PathType Leaf)) {
            $versionsDir = Join-Path $installDir 'versions'
            $version = $null
            foreach ($configPath in @((Join-Path $versionsDir 'config.json'), (Join-Path $installDir 'config.json'))) {
                if (Test-Path -LiteralPath $configPath -PathType Leaf) {
                    $config = [IO.File]::ReadAllText($configPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
                    if ($config.PSObject.Properties['curVersion'] -and [string]$config.curVersion) {
                        $version = [string]$config.curVersion
                        break
                    }
                }
            }
            if ($version) {
                if ($version -ne [IO.Path]::GetFileName($version) -or $version -in @('.', '..')) {
                    throw 'Multiple version directories: invalid active version'
                }
                $wrapperNode = Join-Path (Join-Path $versionsDir $version) 'resources\app\wrapper.node'
            } elseif (Test-Path -LiteralPath $versionsDir -PathType Container) {
                $available = @(Get-ChildItem -LiteralPath $versionsDir -Directory | Where-Object {
                    Test-Path -LiteralPath (Join-Path $_.FullName 'resources\app\wrapper.node') -PathType Leaf
                })
                if ($available.Count -gt 1) { throw 'Multiple version directories: no active version' }
                if ($available.Count -eq 1) { $wrapperNode = Join-Path $available[0].FullName 'resources\app\wrapper.node' }
            }
        }
        if (-not (Test-Path -LiteralPath $wrapperNode -PathType Leaf)) { throw 'wrapper.node not found for observed QQ.exe' }
        return @{ InstallDir=$installDir; Version='observed'; QQExePath=$qqExe; WrapperNodePath=$wrapperNode }
    }
`;
for(const [name,expected] of Object.entries(originals)){
  const data=fs.readFileSync(path.join(source,name));
  assert.equal(crypto.createHash('sha256').update(data).digest('hex'),expected,`Unexpected upstream ${name}`);
  const target=path.join(output,name);fs.mkdirSync(path.dirname(target),{recursive:true});
  if(name===script){
    const text=data.toString('utf8').replaceAll('\r\n','\n')
      .replace(/<#[\s\S]*?#>/g, help => help.replace(/"[A-Za-z]:\\QQ\\/g, '".\\QQ\\'));
    const marker='    param()\n\n    $reg = $null';
    assert.equal(text.split(marker).length,2,'Review the patch when upstream changes');
    fs.writeFileSync(target,text.replace(marker,'    param()\n'+override+'\n    $reg = $null'),'utf8');
  }else fs.writeFileSync(target,data);
}
fs.writeFileSync(path.join(output,'MODIFICATIONS.txt'),
  'QQ Insight modification, 2026-11-09. Original authors: LY / Young-Lord and QQBackup contributors.\n'+
  'Source: https://github.com/QQBackup/qq-win-db-key\n'+
  'Only Get-InstalledQQInfo is extended to accept the QQ.exe path observed by QQ Insight before QQ is closed.\n'+
  '2026-12-09: The help example uses a relative path.\n'+
  'The script source is included in full. The original noncommercial LICENSE remains applicable.\n'+
  'Original script SHA256: '+originals[script]+'\n','utf8');
console.log('Prepared optional helper source with observed QQ installation support; original license preserved.');
