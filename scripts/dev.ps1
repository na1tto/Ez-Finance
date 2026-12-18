#requires -Version 7.2
[CmdletBinding()]
param([Parameter(Position=0)][ValidateSet('help','format','install-browser','doctor','db-start','db-stop','db-status','migration','test-sql','tools','test-helpers','api','web','supabase-start','supabase-stop','supabase-status','migrate-up','integration','test-rls','test-expenses','test-monthly','test-transactions','test-signup','test-web','test-web-stage2','test-web-stage2-pilot','smoke')][string]$Task = 'help', [string]$Name)

function Invoke-DevScript([string]$Path, [hashtable]$Parameters = @{}) {
    & $Path @Parameters
}
function In-Directory([string]$Directory, [scriptblock]$Action) {
    Push-Location -LiteralPath (Join-Path $script:RepoRoot $Directory)
    try { & $Action } finally { Pop-Location }
}
function Get-CurrentPowerShell {
    # Re-run children with the shell that is running this script, not whatever pwsh is first on PATH.
    $path = (Get-Process -Id $PID).Path
    if (!$path) { throw 'Não foi possível localizar o executável do PowerShell atual.' }
    return $path
}
function Remove-DevSecrets([string]$text) {
    # Same redaction as integration/signup.ps1: JWTs, key/password/token assignments, KEY="..." lines, URL credentials.
    $clean = $text -replace 'eyJ[\w-]*\.[\w-]*\.[\w-]*', '[redacted-jwt]'
    $clean = $clean -replace '(?i)\b(password|apikey|api_key|key|token|token_hash|secret)=[^&\s"'']+', '$1=[redacted]'
    $clean = $clean -replace '(?i)\b(\w*(?:KEY|SECRET|TOKEN|PASSWORD))="[^"\r\n]*"', '$1="[redacted]"'
    return ($clean -replace '://[^/\s:@]+:[^/\s@]+@', '://[redacted]@')
}
function Test-Probe([string]$Mode) {
    $arguments = @('-NoLogo', '-NoProfile', '-File', (Join-Path $PSScriptRoot 'integration/run.ps1'))
    if ($Mode) { $arguments += "-$Mode" }
    Invoke-Checked (Get-CurrentPowerShell) $arguments
}

function Invoke-DevTask([string]$Task, [string]$Name) {
    $aliases = @{
        doctor = 'tools'
        'db-start' = 'supabase-start'
        'db-stop' = 'supabase-stop'
        'db-status' = 'supabase-status'
    }
    if ($aliases.ContainsKey($Task)) { $Task = $aliases[$Task] }

    Push-Location -LiteralPath $script:RepoRoot
    try {
        switch ($Task) {
            help {
                Write-Host @'
make setup                 Install pinned CLI, Go modules, web deps, Chromium (BROWSER=0 skips it)
make doctor / tools        Print prerequisite versions
make supabase-start        Start only this clone's local stack
make supabase-stop         Stop only this clone; keep its data
make supabase-status        Check local container identity and print URLs (no keys)
make migrate-up            Apply pending migrations to this running clone only (no reset)
make db-start/status/stop   Aliases for the clone-local Supabase lifecycle
make migration name=...    Create a versioned SQL migration (no application)
make test-sql              Run local SQL/RLS pgTAP tests
make api / web             Run API / web in foreground (separate terminals)
make check                 Offline format/helpers/Go/web tests and builds (RACE=-race optional)
make test / build          Unit tests+vet / production builds
make integration           RLS and HTTP expense/monthly/CRUD fixtures; stack must be running
make ci-integration        SQL, Go probes and HTTP smoke on a fresh Docker daemon
make ci-e2e                Core, Stage 2, Wallet pilot and signup on a fresh Docker daemon
make test-signup           Real signup confirmation in an isolated local stack
make test-web[-stage2]     Browser fixtures; stack must be running
make test-web-stage2-pilot Stage 2 browser fixtures; require the Wallet pilot to pass
make smoke                 HTTP login + expense + monthly summary; cleans fixtures
PowerShell alternative: pwsh -NoProfile -File scripts/dev.ps1 <task>
  help, tools, doctor, install-browser, format, test-helpers, api, web
  supabase-start, supabase-stop, supabase-status, db-start, db-stop, db-status
  migrate-up, migration -Name <name>, test-sql, integration
  test-rls, test-expenses, test-monthly, test-transactions, test-signup
  test-web, test-web-stage2, test-web-stage2-pilot, smoke
'@
            }
            install-browser {
                In-Directory web { Invoke-Checked node @('node_modules/playwright/cli.js', 'install', 'chromium') }
            }
            format {
                In-Directory api {
                    $unformatted = @(Invoke-Checked gofmt @('-l', '.'))
                    if ($unformatted.Count) { throw ('Run gofmt on: ' + ($unformatted -join ', ')) }
                }
            }
            tools {
                $missing = @('go','gofmt','node','npm','pwsh','docker','make' | Where-Object { !(Get-Command $_ -CommandType Application -ErrorAction SilentlyContinue) })
                if ($missing.Count) { throw ('Missing prerequisites: ' + ($missing -join ', ')) }
                Invoke-Checked pwsh @('-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()')
                Invoke-Checked go @('version')
                Invoke-Checked node @('--version')
                Invoke-Checked npm @('--version')
                Invoke-Checked docker @('--version')
                Invoke-Checked make @('--version')
                if (Test-Path -LiteralPath (Join-Path $script:RepoRoot 'node_modules/supabase/dist/supabase.js')) {
                    Invoke-LocalSupabase @('--version')
                } else { Write-Host 'Supabase CLI local ausente; instale com make setup.' }
                $cc = @('gcc','clang' | Where-Object { Get-Command $_ -CommandType Application -ErrorAction SilentlyContinue })
                if ($cc.Count) {
                    Write-Host ("CGO/-race: compilador C encontrado ({0}); use make check RACE=-race." -f ($cc -join ', '))
                } else {
                    Write-Host 'CGO/-race: gcc/clang ausente no PATH; make check RACE=-race requer um compilador C.'
                }
            }
            test-helpers { Invoke-DevScript (Join-Path $PSScriptRoot 'test-helpers.ps1') }
            api { Invoke-DevScript (Join-Path $PSScriptRoot 'api-local.ps1') }
            web {
                $null = Get-LocalStack -Gateway
                $keys = Get-LocalKeys
                $previous = @{ VITE_SUPABASE_URL = $env:VITE_SUPABASE_URL; VITE_SUPABASE_PUBLIC_KEY = $env:VITE_SUPABASE_PUBLIC_KEY; EZ_API_TARGET = $env:EZ_API_TARGET }
                try {
                    $env:VITE_SUPABASE_URL = $script:LocalAuthUrl
                    $env:VITE_SUPABASE_PUBLIC_KEY = $keys.Public
                    $keys.Clear()
                    $env:EZ_API_TARGET = "http://$script:LocalApiAddr"
                    In-Directory web { Invoke-Checked npm @('run', 'dev', '--', '--host', '127.0.0.1', '--strictPort') }
                } finally { foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') } }
            }
            supabase-start {
                $null = Get-LocalDockerEndpoint
                # Stream stdout through a bounded, redacted buffer: the CLI prints keys and
                # credential-bearing URLs there, so nothing is printed unless start fails.
                # Stderr stays attached for image downloads and startup progress.
                $tail = [Collections.Generic.Queue[string]]::new()
                try {
                    Invoke-LocalSupabase @('start') | ForEach-Object {
                        $tail.Enqueue((Remove-DevSecrets ([string]$_)))
                        if ($tail.Count -gt 20) { $null = $tail.Dequeue() }
                    }
                } catch {
                    Write-Host "supabase start falhou; últimas $($tail.Count) linhas de saída, sanitizadas:"
                    foreach ($line in $tail) { Write-Host "  $line" }
                    throw
                }
                $tail = $null
                $null = Get-LocalStack -Gateway
                Write-Host "Supabase $script:LocalProject iniciado. API local: $script:LocalAuthUrl"
            }
            supabase-stop {
                $null = Get-LocalStack
                Invoke-LocalSupabase @('stop', '--project-id', $script:LocalProject)
            }
            supabase-status {
                $null = Get-LocalStack -Gateway
                $keys = Get-LocalKeys
                $keys.Clear()
                Write-Host "Project: $script:LocalProject; Auth: $script:LocalAuthUrl; DB: $script:LocalDbHost; Studio: http://127.0.0.1:$script:LocalStudioPort"
            }
            migrate-up {
                $null = Get-LocalStack
                Invoke-LocalSupabase @('migration', 'up', '--local')
            }
            migration {
                if ($Name -cnotmatch '^[a-z][a-z0-9_]{0,79}$') { throw 'Usage: make migration name=describe_change (lowercase snake_case).' }
                Invoke-LocalSupabase @('migration', 'new', $Name)
            }
            test-sql {
                $null = Get-LocalStack
                Invoke-LocalSupabase @('test', 'db', '--local')
            }
            integration { foreach ($mode in '', 'Expenses', 'Monthly', 'Transactions') { Test-Probe $mode } }
            test-rls { Test-Probe '' }
            test-expenses { Test-Probe Expenses }
            test-monthly { Test-Probe Monthly }
            test-transactions { Test-Probe Transactions }
            test-signup { Invoke-DevScript (Join-Path $PSScriptRoot 'integration/signup.ps1') }
            test-web { Invoke-DevScript (Join-Path $script:RepoRoot 'web/tests/runners/run-browser-suite.ps1') }
            test-web-stage2 {
                $previous = $env:EZ_WEB_TEST_STAGE2
                try { $env:EZ_WEB_TEST_STAGE2 = '1'; Invoke-DevScript (Join-Path $script:RepoRoot 'web/tests/runners/run-browser-suite.ps1') } finally { $env:EZ_WEB_TEST_STAGE2 = $previous }
            }
            test-web-stage2-pilot {
                $previous = $env:EZ_WEB_TEST_PILOT
                try {
                    $env:EZ_WEB_TEST_PILOT = '1'
                    $pilotCompleted = $false
                    # The Node runner inherits stdout from the child PowerShell process.
                    Invoke-Checked (Get-CurrentPowerShell) @('-NoLogo', '-NoProfile', '-File', (Join-Path $PSScriptRoot 'dev.ps1'), 'test-web-stage2') | ForEach-Object {
                        if ($_ -ceq 'OK E2 PILOT: PASS') { $pilotCompleted = $true }
                        Write-Output $_
                    }
                    if (!$pilotCompleted) { throw 'Required Wallet pilot did not complete: missing OK E2 PILOT: PASS.' }
                } finally { $env:EZ_WEB_TEST_PILOT = $previous }
            }
            smoke { Invoke-DevScript (Join-Path $script:RepoRoot 'web/tests/runners/run-browser-suite.ps1') @{ Smoke = $true } }
        }
    } finally { Pop-Location }
}

if ($MyInvocation.InvocationName -ne '.') {
    $ErrorActionPreference = 'Stop'
    . (Join-Path $PSScriptRoot 'local.ps1')
    Invoke-DevTask $Task $Name
}
