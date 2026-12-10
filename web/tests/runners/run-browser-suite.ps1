#requires -Version 7.2
param([switch]$Smoke)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../../../scripts/local.ps1')
$stack = Get-LocalStack -Gateway
$keys = Get-LocalKeys
if (!$keys.Admin) { throw 'Chave administrativa local de fixture ausente.' }
$node = Get-Command node -CommandType Application | Select-Object -First 1
$runner = [Diagnostics.ProcessStartInfo]::new($node.Source)
$runner.UseShellExecute = $false
$runner.ArgumentList.Add((Join-Path $PSScriptRoot 'run-browser-suite.mjs'))
$runner.WorkingDirectory = (Join-Path $script:RepoRoot 'web')
foreach ($name in @($runner.Environment.Keys)) {
    if ($name -match '^(PG.*|DATABASE_URL|GOFLAGS|SUPABASE_SERVICE_ROLE_KEY|EZ_AUTH_TEST_SERVICE_ROLE_KEY)$') { [void]$runner.Environment.Remove($name) }
}
$runner.Environment['EZ_WEB_TEST_PUBLIC'] = $keys.Public
$runner.Environment['EZ_WEB_TEST_ADMIN'] = $keys.Admin
$runner.Environment['EZ_LOCAL_DOCKER_ENDPOINT'] = $stack.Endpoint
$runner.Environment['EZ_LOCAL_DB_CONTAINER'] = $stack.Database
$runner.Environment['EZ_LOCAL_AUTH_URL'] = $script:LocalAuthUrl
$runner.Environment['EZ_LOCAL_DB_HOST'] = "127.0.0.1:$script:LocalDbPort"
$runner.Environment['EZ_WEB_TEST_SMOKE'] = if ($Smoke) { '1' } else { '0' }
$runner.Environment['EZ_WEB_TEST_TMP'] = if ($env:EZ_WEB_TEST_TMP) { $env:EZ_WEB_TEST_TMP } elseif ($env:TMPDIR) { $env:TMPDIR } else { (Join-Path $env:LOCALAPPDATA 'EzFinance/tests') }
$keys.Clear()
$process = [Diagnostics.Process]::Start($runner)
try {
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Validação do navegador falhou (status $($process.ExitCode))." }
} finally { $process.Dispose() }
