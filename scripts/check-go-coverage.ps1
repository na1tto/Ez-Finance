#requires -Version 7.2
param([switch]$Race)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')

$coverageProfile = [IO.Path]::GetTempFileName()
try {
    $arguments = @('-C', (Join-Path $script:RepoRoot 'api'))
    if ($env:GO_TEST_JUNIT) {
        $arguments += @('tool', '-modfile=tools.mod', 'gotestsum', '--junitfile', $env:GO_TEST_JUNIT, '--format', 'pkgname', '--')
    } else {
        $arguments += 'test'
    }
    $arguments += "-coverprofile=$coverageProfile"
    if ($Race) { $arguments += '-race' }
    Invoke-Checked go ($arguments + './...')

    $packages = @{}
    $profileLines = @(Get-Content -LiteralPath $coverageProfile)
    if ($profileLines.Count -lt 2 -or $profileLines[0] -cnotmatch '^mode: (set|count|atomic)$') {
        throw 'Invalid or empty Go coverage profile.'
    }
    foreach ($line in ($profileLines | Select-Object -Skip 1)) {
        if ($line -cnotmatch '^(?<package>.+)/[^/]+\.go:\d+\.\d+,\d+\.\d+ (?<statements>\d+) (?<count>\d+)$') {
            throw "Invalid Go coverage entry: $line"
        }
        $package = $Matches.package
        if (!$packages.ContainsKey($package)) { $packages[$package] = @{ Total = 0L; Covered = 0L } }
        $statements = [long]$Matches.statements
        $packages[$package].Total += $statements
        if ([long]$Matches.count -gt 0) { $packages[$package].Covered += $statements }
    }

    $highThreshold = @('ez-finance/api/internal/finance', 'ez-finance/api/internal/receipts', 'ez-finance/api/internal/httpapi')
    $excluded = 'ez-finance/api/internal/db'
    foreach ($package in $highThreshold) {
        if (!$packages.ContainsKey($package) -or !$packages[$package].Total) { throw "Missing Go coverage for $package." }
    }
    $failed = @()
    foreach ($package in ($packages.Keys | Sort-Object)) {
        $counts = $packages[$package]
        if ($package -in $excluded -or !$counts.Total) { continue }
        $minimum = if ($package -in $highThreshold) { 90 } else { 70 }
        $percentage = 100 * $counts.Covered / $counts.Total
        Write-Host ('{0}: {1:F2}% (mínimo {2}%)' -f $package, $percentage, $minimum)
        if ($percentage -lt $minimum) { $failed += $package }
    }
    if ($failed.Count) {
        $coverLines = @(Invoke-Checked go @('-C', (Join-Path $script:RepoRoot 'api'), 'tool', 'cover', "-func=$coverageProfile"))
        $uncovered = @($coverLines | Where-Object {
            $_ -cmatch '^(?<pkg>.+)/[^/]+\.go:\d+:.*\s+(?<pct>\d+(?:\.\d+)?)%$' -and
            $Matches.pkg -in $failed -and
            [double]::Parse($Matches.pct, [Globalization.CultureInfo]::InvariantCulture) -lt 100.0
        })
        if ($uncovered.Count) {
            Write-Host 'Funções abaixo de 100.0% nos pacotes que falharam:'
            $uncovered | ForEach-Object { Write-Host "  $_" }
        }
        throw "Go coverage below minimum: $($failed -join ', ')"
    }
} finally {
    Remove-Item -LiteralPath $coverageProfile
}
