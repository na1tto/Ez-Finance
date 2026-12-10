#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')
Import-Module PSScriptAnalyzer -RequiredVersion 1.24.0

$paths = @(Invoke-Checked git @('-C', $script:RepoRoot, '-c', 'core.quotepath=false', 'ls-files', '--', '*.ps1'))
$findings = @(foreach ($path in $paths) {
    Invoke-ScriptAnalyzer -Path (Join-Path $script:RepoRoot $path) -Severity Error
})
if ($findings.Count) {
    $findings | Format-Table ScriptName, Line, RuleName, Message -Wrap
    throw 'PSScriptAnalyzer reported errors.'
}
