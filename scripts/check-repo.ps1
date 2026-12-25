#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')

Assert-SqlInventory (Join-Path $script:RepoRoot 'supabase')

Invoke-Checked node @((Join-Path $PSScriptRoot 'check-structure.mjs'))

foreach ($directory in 'web/tests/e2e', 'web/tests/runners', 'scripts', '.claude/hooks') {
    Get-ChildItem -LiteralPath (Join-Path $script:RepoRoot $directory) -File -Filter '*.mjs' | ForEach-Object {
        Invoke-Checked node @('--check', $_.FullName)
    }
}
