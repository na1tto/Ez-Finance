#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')

$supabase = Join-Path $script:RepoRoot 'supabase'
$manifest = @(Get-Content -LiteralPath (Join-Path $supabase 'SHA256SUMS') | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
if (!$manifest.Count) { throw 'Empty Supabase checksum manifest.' }
foreach ($line in $manifest) {
    if ($line -cnotmatch '^([0-9a-f]{64})  ((?:migrations|tests)/[\w.-]+\.sql)$') {
        throw "Invalid Supabase checksum entry: $line"
    }
    $expected, $path = $Matches[1], $Matches[2]
    $fullPath = Join-Path $supabase $path
    $hash = Get-FileHash -Algorithm SHA256 -LiteralPath $fullPath
    if ($hash.Hash -ine $expected) {
        $message = "Supabase checksum mismatch: $path (expected: $expected, actual: $($hash.Hash.ToLowerInvariant()))"
        $raw = [IO.File]::ReadAllText($fullPath)
        if ($raw.Contains("`r`n")) {
            $message += "`nHint: File contains CRLF line endings. Ensure .gitattributes normalizes *.sql with 'text eol=lf' and check git config core.autocrlf (renormalize checkout with LF)."
        }
        throw $message
    }
    Write-Host "${path}: OK"
}

Invoke-Checked node @((Join-Path $PSScriptRoot 'check-structure.mjs'))

foreach ($directory in 'web/tests/e2e', 'web/tests/runners', 'scripts', '.claude/hooks') {
    Get-ChildItem -LiteralPath (Join-Path $script:RepoRoot $directory) -File -Filter '*.mjs' | ForEach-Object {
        Invoke-Checked node @('--check', $_.FullName)
    }
}
