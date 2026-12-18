#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')
$requiredVersion = [version]'1.24.0'
$available = @(Get-Module -ListAvailable PSScriptAnalyzer | Where-Object { $_.Version -eq $requiredVersion })
if (-not $available.Count) {
    throw "PSScriptAnalyzer $requiredVersion is not installed. Run: Install-Module PSScriptAnalyzer -RequiredVersion 1.24.0 -Scope CurrentUser"
}
Import-Module PSScriptAnalyzer -RequiredVersion 1.24.0

$paths = @(Invoke-Checked git @('-C', $script:RepoRoot, '-c', 'core.quotepath=false', 'ls-files', '--', '*.ps1'))
$findings = @(foreach ($path in $paths) {
    Invoke-ScriptAnalyzer -Path (Join-Path $script:RepoRoot $path) -Severity Error
})
if ($findings.Count) {
    $findings | Format-Table ScriptName, Line, RuleName, Message -Wrap
    throw 'PSScriptAnalyzer reported errors.'
}
