param([string]$ReleaseDirectory = (Join-Path (Split-Path $PSScriptRoot -Parent) 'release'))
$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$taskDirectory = [IO.Path]::GetFullPath($ReleaseDirectory)
$taskExpected = Join-Path $taskRoot 'release'
$taskTestRoot = (Join-Path $taskRoot 'build\test-temp') + [IO.Path]::DirectorySeparatorChar
if ($taskDirectory -ne $taskExpected -and -not $taskDirectory.StartsWith($taskTestRoot,[StringComparison]::OrdinalIgnoreCase)) { throw 'Release cleanup target is outside the release or test directory.' }
if (-not (Test-Path -LiteralPath $taskDirectory -PathType Container)) { throw 'Release directory does not exist.' }
$taskResolved = (Resolve-Path -LiteralPath $taskDirectory).Path
if ($taskResolved -ne $taskDirectory -or ((Get-Item -LiteralPath $taskDirectory).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Release directory cannot be a redirected path.' }
$taskPattern='^QQ-Insight-(?<version>\d+\.\d+\.\d+)-rel-(?<kind>portable\.exe|complete-win-x64(?:-final)?\.zip)(?<checksum>\.sha256)?$'
$taskFiles = @(Get-ChildItem -LiteralPath $taskDirectory -File | ForEach-Object {
    $taskMatch=[regex]::Match($_.Name,$taskPattern)
    if($taskMatch.Success){[pscustomobject]@{File=$_;Version=[version]$taskMatch.Groups['version'].Value;Kind=if($taskMatch.Groups['kind'].Value -like 'portable*'){'portable'}else{'complete'};Final=$taskMatch.Groups['kind'].Value.EndsWith('-final.zip');Checksum=$taskMatch.Groups['checksum'].Success}}
})
$taskArtifacts=@($taskFiles | Where-Object {-not $_.Checksum})
$taskVersions=@($taskArtifacts | Select-Object -ExpandProperty Version | Sort-Object -Descending -Unique | Select-Object -First 1)
$taskKept=@(foreach($taskVersion in $taskVersions){
    foreach($taskKind in @('portable','complete')){
        $taskArtifacts | Where-Object {$_.Version -eq $taskVersion -and $_.Kind -eq $taskKind} | Sort-Object @{Expression='Final';Descending=$true},@{Expression={$_.File.Name}} | Select-Object -First 1
    }
})
$taskKeptPaths=@($taskKept | ForEach-Object {$_.File.FullName})
$taskPrefix = $taskDirectory + [IO.Path]::DirectorySeparatorChar
foreach($taskEntry in $taskFiles){
    $taskAbsolute=[IO.Path]::GetFullPath($taskEntry.File.FullName)
    if(-not $taskAbsolute.StartsWith($taskPrefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Release file escaped the verified directory.'}
    if($taskEntry.File.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Release file cannot be a link.'}
}
foreach($taskEntry in $taskFiles){
    $taskPackagePath=if($taskEntry.Checksum){$taskEntry.File.FullName.Substring(0,$taskEntry.File.FullName.Length-7)}else{$taskEntry.File.FullName}
    if($taskKeptPaths -notcontains $taskPackagePath){
        Remove-Item -LiteralPath $taskEntry.File.FullName -Force
        Write-Output ('Removed '+$taskEntry.File.Name)
    }
}
$taskLines = @()
foreach ($taskPackage in $taskKept) {
    $taskStream = [IO.File]::OpenRead($taskPackage.File.FullName)
    $taskHasher = [Security.Cryptography.SHA256]::Create()
    try { $taskHash = [BitConverter]::ToString($taskHasher.ComputeHash($taskStream)).Replace('-','').ToLowerInvariant() }
    finally { $taskStream.Dispose(); $taskHasher.Dispose() }
    $taskLine = $taskHash+'  '+$taskPackage.File.Name
    [IO.File]::WriteAllText(($taskPackage.File.FullName+'.sha256'),$taskLine+"`n",[Text.UTF8Encoding]::new($false))
    $taskLines += $taskLine
    Write-Output ('Kept '+$taskPackage.File.Name)
}
[IO.File]::WriteAllText((Join-Path $taskDirectory 'SHA256.txt'),(($taskLines -join "`n")+"`n"),[Text.UTF8Encoding]::new($false))
