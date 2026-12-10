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
# Parse every owned PowerShell entrypoint without executing any runner or Docker command.
$files = @((Get-ChildItem $PSScriptRoot -Filter '*.ps1').FullName) + @(
    (Join-Path $PSScriptRoot 'integration/run.ps1'),
    (Join-Path $PSScriptRoot 'integration/http-fixtures.ps1'),
    (Join-Path $PSScriptRoot 'integration/signup.ps1'),
    (Join-Path $script:RepoRoot 'web/tests/stage1-local.ps1')
)
foreach ($file in $files) {
    $tokens = $null; $errors = $null
    $null = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errors)
    Assert-True (!$errors.Count) "Parse errors in ${file}: $errors"
}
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
$script:mockEndpoint = 'npipe:////./pipe/docker_engine'
$script:mockInfo = @{
    Id = ('a' * 64); Name = "/supabase_db_$script:LocalProject"; State = @{ Running = $true }
    NetworkSettings = @{ Ports = @{ '5432/tcp' = @(@{ HostIp = '127.0.0.1'; HostPort = $script:LocalDbPort }) } }
}
$script:mockStatus = @(('API_URL="{0}"' -f $script:LocalAuthUrl), 'ANON_KEY="fixture-public"', 'SERVICE_ROLE_KEY="fixture-admin"')
function Invoke-Checked([string]$Command, [string[]]$Arguments) {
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
    Assert-True ((Get-LocalDockerEndpoint) -ceq $script:mockEndpoint) 'Must accept local Desktop pipe.'
    foreach ($name in 'DOCKER_HOST','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH') {
        [Environment]::SetEnvironmentVariable($name, 'unit-test-override', 'Process')
        Assert-Throws { Get-LocalDockerEndpoint } "Must reject $name override."
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    $script:mockEndpoint = 'ssh://remote'
    Assert-Throws { Get-LocalDockerEndpoint } 'Must reject remote Docker.'
    $script:mockEndpoint = 'npipe:////./pipe/docker_engine'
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
Write-Host "OK: $script:passed PowerShell helper assertions (offline; no stack changes)."
& node --test (Join-Path $PSScriptRoot 'smoke-http.test.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Node helper tests failed.' }
& node --check (Join-Path $script:RepoRoot 'web/tests/stage1-local.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Browser runner syntax check failed.' }
