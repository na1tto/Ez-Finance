#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')

$supabase = Join-Path $script:RepoRoot 'supabase'
$manifest = Get-Content -LiteralPath (Join-Path $supabase 'SHA256SUMS')
if (!$manifest.Count) { throw 'Empty Supabase checksum manifest.' }
foreach ($line in $manifest) {
    if ($line -cnotmatch '^([0-9a-f]{64})  ((?:migrations|tests)/[\w.-]+\.sql)$') {
        throw "Invalid Supabase checksum entry: $line"
    }
    $expected, $path = $Matches[1], $Matches[2]
    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $supabase $path)
    if ($hash.Hash -ine $expected) { throw "Supabase checksum mismatch: $path" }
    Write-Host "${path}: OK"
}

foreach ($directory in 'web/tests/e2e', 'web/tests/runners') {
    Get-ChildItem -LiteralPath (Join-Path $script:RepoRoot $directory) -File -Filter '*.mjs' | ForEach-Object {
        Invoke-Checked node @('--check', $_.FullName)
    }
}
