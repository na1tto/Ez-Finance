#requires -Version 7.2
param([string]$SupabaseRoot = 'C:\expo\ezfinance\ez-finance')
$ErrorActionPreference = 'Stop'
$keys = @{}
Push-Location -LiteralPath $SupabaseRoot
try {
    npx --yes supabase@2.120.0 status -o env | ForEach-Object {
        if ($_ -match '^(API_URL|PUBLISHABLE_KEY|ANON_KEY|SERVICE_ROLE_KEY)="([^"\r\n]+)"$') {
            $keys[$Matches[1]] = $Matches[2]
        }
    }
    if ($LASTEXITCODE -ne 0 -or $keys.API_URL -notin 'http://127.0.0.1:54321','http://localhost:54321') {
        throw 'Esperado Supabase local na porta 54321.'
    }
} finally { Pop-Location }
$public = if ($keys.PUBLISHABLE_KEY) { $keys.PUBLISHABLE_KEY } else { $keys.ANON_KEY }
if (!$public -or !$keys.SERVICE_ROLE_KEY) { throw 'Chaves locais de fixture ausentes.' }
$node = Get-Command node -CommandType Application | Select-Object -First 1
$runner = [Diagnostics.ProcessStartInfo]::new($node.Source)
$runner.UseShellExecute = $false
$runner.ArgumentList.Add((Join-Path $PSScriptRoot 'stage1-local.mjs'))
$runner.WorkingDirectory = (Split-Path $PSScriptRoot -Parent)
$runner.Environment['EZ_WEB_TEST_PUBLIC'] = $public
$runner.Environment['EZ_WEB_TEST_ADMIN'] = $keys.SERVICE_ROLE_KEY
$runner.Environment['EZ_WEB_TEST_TMP'] = if ($env:EZ_WEB_TEST_TMP) { $env:EZ_WEB_TEST_TMP } else { (Join-Path $env:LOCALAPPDATA 'EzFinance/stage1-tests') }
$keys.Clear()
$process = [Diagnostics.Process]::Start($runner)
try {
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Validação do navegador falhou (status $($process.ExitCode))." }
} finally { $process.Dispose() }
