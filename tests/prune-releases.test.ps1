$ErrorActionPreference='Stop'
$taskRoot=Split-Path $PSScriptRoot -Parent
$taskFolder=Join-Path $taskRoot ('build\test-temp\release-retention-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $taskFolder | Out-Null
$taskNames=@(
    'QQ-Insight-0.18.5-rel-complete-win-x64.zip.sha256',
    'QQ-Insight-0.18.6-rel-complete-win-x64.zip',
    'QQ-Insight-0.18.6-rel-portable.exe',
    'QQ-Insight-0.18.7-rel-complete-win-x64.zip',
    'QQ-Insight-0.18.7-rel-portable.exe',
    'QQ-Insight-0.18.8-rel-complete-win-x64.zip',
    'QQ-Insight-0.18.8-rel-complete-win-x64-final.zip',
    'QQ-Insight-0.18.8-rel-portable.exe',
    'QQ-Insight-0.18.9-rel-complete-win-x64.zip.sha256',
    'my-backup.zip','builder-debug.yml'
)
foreach($taskName in $taskNames){[IO.File]::WriteAllText((Join-Path $taskFolder $taskName),'synthetic '+$taskName)}
New-Item -ItemType Directory -Path (Join-Path $taskFolder 'user-data') | Out-Null
[IO.File]::WriteAllText((Join-Path $taskFolder 'user-data\keep.txt'),'untouched')
& (Join-Path $taskRoot 'scripts\prune_releases.ps1') -ReleaseDirectory $taskFolder
$taskExpected=@('QQ-Insight-0.18.8-rel-complete-win-x64-final.zip','QQ-Insight-0.18.8-rel-portable.exe')
$taskActual=@(Get-ChildItem -LiteralPath $taskFolder -File | Where-Object {$_.Name -match '^QQ-Insight-.*\.(zip|exe)$'} | Select-Object -ExpandProperty Name | Sort-Object)
if(@(Compare-Object ($taskExpected|Sort-Object) $taskActual).Count){throw 'Retention must keep exactly one version and prefer final ZIP.'}
foreach($taskName in $taskExpected){
    $taskPath=Join-Path $taskFolder $taskName
    $taskHash=(Get-FileHash -LiteralPath $taskPath -Algorithm SHA256).Hash.ToLowerInvariant()
    $taskLine=$taskHash+'  '+$taskName
    if([IO.File]::ReadAllText($taskPath+'.sha256').Trim() -ne $taskLine){throw 'Individual checksum mismatch.'}
    if(-not [IO.File]::ReadAllText((Join-Path $taskFolder 'SHA256.txt')).Contains($taskLine)){throw 'Aggregate checksum mismatch.'}
}
if(Test-Path -LiteralPath (Join-Path $taskFolder 'QQ-Insight-0.18.5-rel-complete-win-x64.zip.sha256')){throw 'Old orphan checksum remains.'}
if(Test-Path -LiteralPath (Join-Path $taskFolder 'QQ-Insight-0.18.9-rel-complete-win-x64.zip.sha256')){throw 'Orphan checksum must not count as a published version.'}
if([IO.File]::ReadAllText((Join-Path $taskFolder 'user-data\keep.txt')) -ne 'untouched'){throw 'User data changed.'}
if(-not (Test-Path -LiteralPath (Join-Path $taskFolder 'my-backup.zip')) -or -not (Test-Path -LiteralPath (Join-Path $taskFolder 'builder-debug.yml'))){throw 'Unrelated release files changed.'}
[IO.File]::WriteAllText((Join-Path $taskFolder 'QQ-Insight-0.18.9-rel-complete-win-x64.zip'),'synthetic new ZIP only')
& (Join-Path $taskRoot 'scripts\prune_releases.ps1') -ReleaseDirectory $taskFolder
if(@(Get-ChildItem -LiteralPath $taskFolder -File | Where-Object {$_.Name -like 'QQ-Insight-0.18.8-*'}).Count){throw 'Version retention must be shared across ZIP and EXE formats.'}
if(-not (Test-Path -LiteralPath (Join-Path $taskFolder 'QQ-Insight-0.18.9-rel-complete-win-x64.zip.sha256'))){throw 'New ZIP checksum missing.'}
Write-Output 'Release retention passed: one version across formats, final ZIP preference, orphan cleanup, SHA256 and unrelated-file protection.'
