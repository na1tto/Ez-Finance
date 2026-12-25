#requires -Version 7.2
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')
$script:passed = 0
function Assert-True([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
    $script:passed++
}
function Assert-Throws([scriptblock]$Action, [string]$Message) {
    $failed = $false
    try { $null = & $Action } catch { $failed = $true }
    Assert-True $failed $Message
}
# Parse every tracked PowerShell script without executing a runner or Docker command.
$files = @(Invoke-Checked git @('-C', $script:RepoRoot, '-c', 'core.quotepath=false', 'ls-files', '--', '*.ps1'))
foreach ($path in $files) {
    $file = Join-Path $script:RepoRoot $path
    $tokens = $null; $errors = $null
    $null = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errors)
    Assert-True (!$errors.Count) "Parse errors in ${file}: $errors"
}
Write-Host "OK: parsed $($files.Count) tracked PowerShell scripts."
$config = Get-Content -Raw -LiteralPath (Join-Path $script:RepoRoot 'supabase/config.toml')
Assert-LocalConfig $config
Assert-Throws { Assert-LocalConfig ($config.Replace($script:LocalProject, 'ez-finance')) } 'Must refuse another project.'
foreach ($port in $script:LocalAuthPort,$script:LocalDbPort,$script:LocalStudioPort) {
    Assert-Throws { Assert-LocalConfig ($config.Replace($port, '54322')) } "Must refuse unexpected port $port."
}
$verifier = New-LocalScram 'fixture-only-password'
Assert-True ($verifier -cmatch '^SCRAM-SHA-256\$4096:[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=:[A-Za-z0-9+/]{43}=$') 'Invalid SCRAM verifier shape.'
Assert-True ($verifier -cne (New-LocalScram 'fixture-only-password')) 'SCRAM salts must be fresh.'
# Fixture responses below are explicit unit-test doubles, never live stack evidence.
$script:mockLocalEndpoint = if ($IsWindows) { 'npipe:////./pipe/docker_engine' } else { 'unix:///var/run/docker.sock' }
$script:mockEndpoint = $script:mockLocalEndpoint
$script:mockSocketAvailable = $true
$script:mockInfo = @{
    Id = ('a' * 64); Name = "/supabase_db_$script:LocalProject"; State = @{ Running = $true }
    NetworkSettings = @{ Ports = @{ '5432/tcp' = @(@{ HostIp = '127.0.0.1'; HostPort = $script:LocalDbPort }) } }
}
$script:mockStatus = @(('API_URL="{0}"' -f $script:LocalAuthUrl), 'ANON_KEY="fixture-public"', 'SERVICE_ROLE_KEY="fixture-admin"')
function Invoke-Checked([string]$Command, [string[]]$Arguments) {
    if ($Command -eq 'test' -and ($Arguments -join '|') -ceq '-S|/var/run/docker.sock') {
        if (!$script:mockSocketAvailable) { throw 'Fixture Docker socket is unavailable.' }
        return
    }
    if ($Command -ne 'docker') { throw 'Unexpected mocked command.' }
    if ($Arguments[0] -eq 'context' -and $Arguments[1] -eq 'show') { return 'desktop-linux' }
    if ($Arguments[0] -eq 'context' -and $Arguments[1] -eq 'inspect') { return $script:mockEndpoint }
    if ($Arguments[2] -eq 'inspect') { return (ConvertTo-Json -InputObject @($script:mockInfo) -Depth 8 -Compress) }
    throw 'Unexpected mocked Docker arguments.'
}
function Invoke-LocalSupabase([string[]]$Arguments) { return $script:mockStatus }
$previous = @{}
foreach ($name in 'DOCKER_HOST','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH') {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
    [Environment]::SetEnvironmentVariable($name, $null, 'Process')
}
try {
    Assert-True ((Get-LocalDockerEndpoint) -ceq $script:mockEndpoint) 'Must accept the native local Docker endpoint.'
    Assert-LocalDockerEndpoint 'npipe:////./pipe/docker_engine' $true
    Assert-LocalDockerEndpoint 'npipe:////./pipe/dockerDesktopLinuxEngine' $true
    Assert-LocalDockerEndpoint 'unix:///var/run/docker.sock' $false
    Assert-Throws { Assert-LocalDockerEndpoint 'unix:///var/run/docker.sock' $true } 'Windows must still require a named pipe.'
    Assert-Throws { Assert-LocalDockerEndpoint 'npipe:////./pipe/docker_engine' $false } 'Linux must require a Unix socket.'
    Assert-Throws { Assert-LocalDockerEndpoint 'unix:///tmp/other.sock' $false } 'Reject alternate Unix socket paths.'
    Assert-Throws { Assert-LocalDockerEndpoint 'tcp://127.0.0.1:2375' $false } 'Reject TCP Docker, including loopback.'
    Assert-Throws { Assert-LocalDockerEndpoint 'npipe:////server/pipe/docker_engine' $true } 'Reject nonlocal named pipes.'
    $script:mockSocketAvailable = $false
    Assert-Throws { Assert-LocalDockerEndpoint 'unix:///var/run/docker.sock' $false } 'Reject missing or non-socket Docker paths.'
    $script:mockSocketAvailable = $true
    foreach ($name in 'DOCKER_HOST','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH') {
        [Environment]::SetEnvironmentVariable($name, 'unit-test-override', 'Process')
        Assert-Throws { Get-LocalDockerEndpoint } "Must reject $name override."
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $script:mockEndpoint = 'ssh://remote'
    Assert-Throws { Get-LocalDockerEndpoint } 'Must reject remote Docker.'
    $script:mockEndpoint = $script:mockLocalEndpoint
    Assert-True ((Get-LocalContainer $script:mockEndpoint db '5432/tcp' $script:LocalDbPort) -ceq ('a' * 64)) 'Must pin immutable ID.'
    $script:mockInfo.Name = '/supabase_db_other'
    Assert-Throws { Get-LocalStack } 'Must reject another stack.'
    $script:mockInfo.Name = "/supabase_db_$script:LocalProject"
    $script:mockInfo.State.Running = $false
    Assert-Throws { Get-LocalStack } 'Must reject stopped database.'
    $script:mockInfo.State.Running = $true
    Assert-Throws { Get-LocalContainer $script:mockEndpoint db '5432/tcp' '54322' } 'Must reject wrong binding.'
    $script:mockInfo.NetworkSettings.Ports.'5432/tcp'[0].HostIp = '192.0.2.1'
    Assert-Throws { Get-LocalStack } 'Must reject nonlocal binding.'
    $keys = Get-LocalKeys
    Assert-True ($keys.Public -ceq 'fixture-public' -and $keys.Admin -ceq 'fixture-admin') 'Must parse local CLI status.'
    $script:mockStatus[0] = 'API_URL="https://remote.example"'
    Assert-Throws { Get-LocalKeys } 'Must reject remote Auth status.'
    $script:mockStatus = @(('API_URL="{0}"' -f $script:LocalAuthUrl))
    Assert-Throws { Get-LocalKeys } 'Must reject missing public key.'
} finally { foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') } }
$priorTmp = $env:TMPDIR
$priorLocalAppData = $env:LOCALAPPDATA
try {
    $env:TMPDIR = $null
    $env:LOCALAPPDATA = [IO.Path]::GetTempPath()
    Assert-True ((Get-LocalScratchDirectory 'EzFinance/api' $true) -ceq (Join-Path $env:LOCALAPPDATA 'EzFinance/api')) 'Retain Windows scratch fallback.'
    Assert-True ((Get-LocalScratchDirectory 'EzFinance/api' $false) -ceq [IO.Path]::GetTempPath()) 'Use the platform temporary directory on Linux.'
    $env:TMPDIR = Join-Path ([IO.Path]::GetTempPath()) 'ez-ci-tmp-fixture'
    Assert-True ((Get-LocalScratchDirectory 'EzFinance/api' $false) -ceq $env:TMPDIR) 'Honor TMPDIR on Linux.'
} finally { $env:TMPDIR = $priorTmp; $env:LOCALAPPDATA = $priorLocalAppData }
Assert-True ((Get-LocalExecutableName 'api' $true) -ceq 'api.exe') 'Windows binary name must retain .exe.'
Assert-True ((Get-LocalExecutableName 'api' $false) -ceq 'api') 'Linux binary name must omit .exe.'
& {
    # The GitHub Linux runner lists Go three times on PATH; a joined array is not a valid file name.
    function Get-Command {
        [pscustomobject]@{ Source = '/opt/hostedtoolcache/go/bin/go' }
        [pscustomobject]@{ Source = '/usr/bin/go' }
    }
    Assert-True ((Get-LocalCommandPath 'go') -ceq '/opt/hostedtoolcache/go/bin/go') 'Must use the first command found on PATH.'
}
& {
    . (Join-Path $PSScriptRoot 'dev.ps1')
    $calls = [Collections.Generic.List[string]]::new()
    function Invoke-Checked([string]$Command, [string[]]$Arguments) {
        $calls.Add(($Command, ($Arguments -join '|') -join '|'))
        if ($Command -eq (Get-Process -Id $PID).Path -and $Arguments[-1] -eq 'test-web-stage2') {
            'OK E2 PILOT: PASS'
        }
    }
    function Invoke-LocalSupabase([string[]]$Arguments) { $calls.Add((('supabase') + '|' + ($Arguments -join '|'))) }
    function Invoke-DevScript([string]$Path, [hashtable]$Parameters = @{}) {
        $call = "script|$Path"
        if ($Parameters.Smoke) { $call += '|Smoke' }
        if ($env:EZ_WEB_TEST_STAGE2 -eq '1') { $call += '|Stage2' }
        $calls.Add($call)
    }
    function Get-LocalDockerEndpoint { return 'fixture-endpoint' }
    function Get-LocalStack([switch]$Gateway) { }
    function Get-LocalKeys { return @{ Public = 'fixture-public' } }
    function Get-Command { return $true }
    function Test-Path { return $true }

    $currentShell = (Get-Process -Id $PID).Path
    $probe = $currentShell + '|-NoLogo|-NoProfile|-File|' + (Join-Path $PSScriptRoot 'integration/run.ps1')
    $browser = 'script|' + (Join-Path $script:RepoRoot 'web/tests/runners/run-browser-suite.ps1')
    $tools = @(
        'pwsh|-NoProfile|-Command|$PSVersionTable.PSVersion.ToString()'
        'go|version', 'node|--version', 'npm|--version', 'docker|--version', 'make|--version', 'supabase|--version'
    )
    $cases = [ordered]@{
        help = @()
        format = @('gofmt|-l|.')
        'install-browser' = @('node|node_modules/playwright/cli.js|install|chromium')
        tools = $tools
        doctor = $tools
        'supabase-start' = @('supabase|start')
        'db-start' = @('supabase|start')
        'supabase-stop' = @("supabase|stop|--project-id|$script:LocalProject")
        'db-stop' = @("supabase|stop|--project-id|$script:LocalProject")
        'supabase-status' = @()
        'db-status' = @()
        'migrate-up' = @('supabase|migration|up|--local')
        migration = @('supabase|migration|new|fixture_change')
        'test-sql' = @('supabase|test|db|--local')
        integration = @($probe, "$probe|-Expenses", "$probe|-Monthly", "$probe|-Transactions")
        'test-rls' = @($probe)
        'test-expenses' = @("$probe|-Expenses")
        'test-monthly' = @("$probe|-Monthly")
        'test-transactions' = @("$probe|-Transactions")
        'test-helpers' = @('script|' + (Join-Path $PSScriptRoot 'test-helpers.ps1'))
        'test-signup' = @('script|' + (Join-Path $PSScriptRoot 'integration/signup.ps1'))
        api = @('script|' + (Join-Path $PSScriptRoot 'api-local.ps1'))
        web = @('npm|run|dev|--|--host|127.0.0.1|--strictPort')
        'test-web' = @($browser)
        'test-web-stage2' = @("$browser|Stage2")
        'test-web-stage2-pilot' = @($currentShell + '|-NoLogo|-NoProfile|-File|' + (Join-Path $PSScriptRoot 'dev.ps1') + '|test-web-stage2')
        smoke = @("$browser|Smoke")
    }
    $priorStage = $env:EZ_WEB_TEST_STAGE2
    try {
        $env:EZ_WEB_TEST_STAGE2 = $null
        foreach ($entry in $cases.GetEnumerator()) {
            $calls.Clear()
            $null = Invoke-DevTask $entry.Key 'fixture_change' 6>$null
            $actual = $calls -join "`n"
            $expected = $entry.Value -join "`n"
            Assert-True ($actual -ceq $expected) "dev.ps1 $($entry.Key): expected [$expected], got [$actual]"
        }
        Assert-Throws { Invoke-DevTask migration 'invalid name' } 'Migration must reject an invalid name before calling the CLI.'
    } finally { $env:EZ_WEB_TEST_STAGE2 = $priorStage }
}
# SQL inventory: every .sql must be listed, and every listed file must exist.
$fixture = Join-Path ([IO.Path]::GetTempPath()) "ez-sums-$([guid]::NewGuid().ToString('n'))"
try {
    foreach ($directory in 'migrations', 'tests') { $null = New-Item -ItemType Directory -Force -Path (Join-Path $fixture $directory) }
    function Set-Fixture([string]$Path, [string]$Text) { [IO.File]::WriteAllText((Join-Path $fixture $Path), $Text) }
    function Get-SumLine([string]$Path) { '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 (Join-Path $fixture $Path)).Hash.ToLowerInvariant(), $Path }
    Set-Fixture 'migrations/1.sql' "select 1;`n"
    Set-Fixture 'tests/1.sql' "select 2;`n"
    $manifest = (Get-SumLine 'migrations/1.sql'), (Get-SumLine 'tests/1.sql') -join "`n"
    Set-Fixture 'SHA256SUMS' $manifest
    $null = Assert-SqlInventory $fixture 6>$null
    $script:passed++
    foreach ($extra in 'migrations/2.sql', 'tests/x.SQL') {
        Set-Fixture $extra 'drop table x;'
        Assert-Throws { Assert-SqlInventory $fixture 6>$null } "Must refuse unlisted $extra."
        Remove-Item -LiteralPath (Join-Path $fixture $extra)
    }
    Set-Fixture 'SHA256SUMS' "$manifest`n$('0' * 64)  migrations/missing.sql"
    Assert-Throws { Assert-SqlInventory $fixture 6>$null } 'Must refuse a listed file that does not exist.'
    Set-Fixture 'SHA256SUMS' $manifest
    Set-Fixture 'migrations/1.sql' "select 3;`n"
    Assert-Throws { Assert-SqlInventory $fixture 6>$null } 'Must refuse changed content.'
} finally { if (Test-Path -LiteralPath $fixture) { Remove-Item -Recurse -Force -LiteralPath $fixture } }
Write-Host "OK: $script:passed PowerShell helper assertions (offline; no stack changes)."
& node --test (Join-Path $PSScriptRoot 'smoke-http.test.mjs') (Join-Path $PSScriptRoot 'browser-local.test.mjs') (Join-Path $PSScriptRoot 'smoke-container.test.mjs') (Join-Path $PSScriptRoot 'ci-changes.test.mjs') (Join-Path $PSScriptRoot 'require-ci-ok.test.mjs') (Join-Path $PSScriptRoot 'repo-guards.test.mjs') (Join-Path $PSScriptRoot 'scan-image.test.mjs') (Join-Path $PSScriptRoot 'push-migrations.test.mjs') (Join-Path $script:RepoRoot '.claude/hooks/hooks.test.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Node helper tests failed.' }
