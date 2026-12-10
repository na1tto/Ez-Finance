#requires -Version 7.2
[CmdletBinding()]
param([Parameter(Mandatory)][ValidateSet('integration', 'e2e')][string]$Suite)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')
. (Join-Path $PSScriptRoot 'dev.ps1')

$endpoint = Get-LocalDockerEndpoint
Assert-LocalConfig (Get-Content -Raw -LiteralPath (Join-Path $script:RepoRoot 'supabase/config.toml'))
$filter = "label=com.supabase.cli.project=$script:LocalProject"
foreach ($resource in 'container', 'volume', 'network') {
    $arguments = @('--host', $endpoint, $resource, 'ls', '--filter', $filter, '--format', '{{.Name}}')
    if ($resource -eq 'container') {
        $arguments[-1] = '{{.Names}}'
        $arguments += '--all'
    }
    $existing = @(Invoke-Checked docker $arguments)
    if ($existing.Count) { throw "CI requires a fresh Docker project; existing $resource found for $script:LocalProject." }
}

$priorCoverage = $env:EZ_DB_COVERAGE
$suiteFailure = $null
try {
    Invoke-DevTask 'supabase-start'
    if ($Suite -eq 'integration') {
        Invoke-DevTask 'test-sql'
        $env:EZ_DB_COVERAGE = '1'
        Invoke-DevTask 'integration'
        Invoke-DevTask 'smoke'
    } else {
        # The required pilot also runs the core and Stage 2 journeys.
        Invoke-DevTask 'test-web-stage2-pilot'
        Invoke-DevTask 'test-signup'
    }
} catch {
    $suiteFailure = $_
    throw
} finally {
    $env:EZ_DB_COVERAGE = $priorCoverage
    try {
        if ((Get-LocalDockerEndpoint) -cne $endpoint) { throw 'Docker context changed during CI; refusing to stop another daemon.' }
        # On a partial start, the DB may already have exited. Stop by local project ID.
        Invoke-LocalSupabase @('stop', '--project-id', $script:LocalProject)
    } catch {
        if (!$suiteFailure) { throw }
        Write-Warning "Supabase cleanup also failed: $($_.Exception.Message)"
    }
}
