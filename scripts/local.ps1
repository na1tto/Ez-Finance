#requires -Version 7.2
# Shared local-only primitives. Dot-source; never reads .env files.
$script:RepoRoot = Split-Path $PSScriptRoot -Parent
$script:LocalProject = 'ez-finance-go'
$script:LocalAuthPort = '55321'
$script:LocalAuthUrl = "http://127.0.0.1:$script:LocalAuthPort"
$script:LocalDbPort = '55322'
$script:LocalDbHost = "127.0.0.1:$script:LocalDbPort"
$script:LocalStudioPort = '55323'
$script:LocalApiAddr = '127.0.0.1:8080'

function Invoke-Checked([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}

function Assert-LocalConfig([string]$Config) {
    $project = [regex]::Escape($script:LocalProject)
    $projectPattern = '(?m)^project_id\s*=\s*"' + $project + '"\s*(?:#.*)?$'
    if ($Config -cnotmatch $projectPattern) { throw "Expected clone-local project_id $script:LocalProject." }
    $ports = @{ api = $script:LocalAuthPort; db = $script:LocalDbPort; studio = $script:LocalStudioPort }
    foreach ($entry in $ports.GetEnumerator()) {
        $pattern = '(?ms)^\[' + $entry.Key + '\]\s*\r?\n(?:(?!^\[).)*?^port\s*=\s*' + $entry.Value + '\s*(?:#[^\r\n]*)?$'
        if ($Config -cnotmatch $pattern) { throw "Unexpected local port for $($entry.Key)." }
    }
}

function Invoke-LocalSupabase([string[]]$Arguments) {
    $cli = Join-Path $script:RepoRoot 'node_modules/supabase/dist/supabase.js'
    if (!(Test-Path -LiteralPath $cli)) { throw 'Local CLI missing. Run make setup first.' }
    $package = Get-Content -Raw -LiteralPath (Join-Path $script:RepoRoot 'node_modules/supabase/package.json') | ConvertFrom-Json
    if ($package.version -cne '2.120.0') { throw 'Expected the pinned Supabase CLI 2.120.0. Run make setup.' }
    $previousHost = $env:DOCKER_HOST
    if ($Arguments[0] -ne '--version') {
        Assert-LocalConfig (Get-Content -Raw -LiteralPath (Join-Path $script:RepoRoot 'supabase/config.toml'))
        $env:DOCKER_HOST = Get-LocalDockerEndpoint
    }
    Push-Location -LiteralPath $script:RepoRoot
    try { Invoke-Checked node (@($cli, '--workdir', $script:RepoRoot) + $Arguments) } finally { $env:DOCKER_HOST = $previousHost; Pop-Location }
}

function Get-LocalDockerEndpoint {
    if ($env:DOCKER_HOST -or $env:DOCKER_TLS_VERIFY -or $env:DOCKER_CERT_PATH) { throw 'Unset Docker endpoint overrides; use the local Docker daemon.' }
    $context = Invoke-Checked docker @('context', 'show')
    if (!$context) { throw 'Cannot verify local Docker context.' }
    $endpoint = Invoke-Checked docker @('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}', $context)
    Assert-LocalDockerEndpoint $endpoint $IsWindows
    return $endpoint
}

function Assert-LocalDockerEndpoint([string]$Endpoint, [bool]$WindowsHost) {
    if ($WindowsHost) {
        if ($Endpoint -cnotin 'npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine') { throw 'Expected local Docker Desktop named pipe.' }
    } else {
        if ($Endpoint -cne 'unix:///var/run/docker.sock') { throw 'Expected the local Docker socket /var/run/docker.sock.' }
        Invoke-Checked test @('-S', '/var/run/docker.sock')
    }
}

function Get-LocalScratchDirectory([string]$WindowsFolder, [bool]$WindowsHost = $IsWindows) {
    if ($env:TMPDIR) { return $env:TMPDIR }
    if ($WindowsHost) { return (Join-Path $env:LOCALAPPDATA $WindowsFolder) }
    return [IO.Path]::GetTempPath()
}

function Get-LocalExecutableName([string]$Name, [bool]$WindowsHost = $IsWindows) {
    if ($WindowsHost) { return "$Name.exe" }
    return $Name
}

# PATH can list the same command more than once (e.g. the Linux runner has Go from the
# tool cache and from the system). Use the first match, as the shell would.
function Get-LocalCommandPath([string]$Name) {
    $command = Get-Command $Name -CommandType Application -ErrorAction Stop | Select-Object -First 1
    return $command.Source
}

function Get-LocalContainer([string]$Endpoint, [string]$Service, [string]$ContainerPort, [string]$HostPort) {
    $name = "supabase_${Service}_$script:LocalProject"
    $items = @(Invoke-Checked docker @('--host', $Endpoint, 'inspect', '--type', 'container', $name) | ConvertFrom-Json)
    if ($items.Count -ne 1) { throw "Expected exactly one container: $name." }
    $info = $items[0]
    if ($info.Name -cne "/$name" -or !$info.State.Running -or $info.Id -cnotmatch '^[0-9a-f]{64}$') { throw "Local container unavailable: $name." }
    $bindings = @($info.NetworkSettings.Ports.$ContainerPort | Where-Object { $_.HostPort -ceq $HostPort -and $_.HostIp -cin '0.0.0.0','127.0.0.1' })
    if (!$bindings.Count) { throw "Expected $name on local port $HostPort." }
    return $info.Id
}

function Get-LocalStack([switch]$Gateway) {
    $endpoint = Get-LocalDockerEndpoint
    $db = Get-LocalContainer $endpoint db '5432/tcp' $script:LocalDbPort
    if ($Gateway) { $null = Get-LocalContainer $endpoint kong '8000/tcp' $script:LocalAuthPort }
    return @{ Endpoint = $endpoint; Database = $db }
}

function Get-LocalKeys {
    $keys = @{}
    Invoke-LocalSupabase @('status', '-o', 'env') | ForEach-Object {
        $entry = [regex]::Match($_, '^(API_URL|PUBLISHABLE_KEY|ANON_KEY|SERVICE_ROLE_KEY)="([^"\r\n]+)"$')
        if ($entry.Success) { $keys[$entry.Groups[1].Value] = $entry.Groups[2].Value }
    }
    if ($keys.API_URL -cnotin $script:LocalAuthUrl,"http://localhost:$script:LocalAuthPort") { throw "Expected clone-local Supabase Auth on port $script:LocalAuthPort." }
    $public = if ($keys.PUBLISHABLE_KEY) { $keys.PUBLISHABLE_KEY } else { $keys.ANON_KEY }
    if (!$public) { throw 'Missing local Supabase public key.' }
    return @{ Public = $public; Admin = $keys.SERVICE_ROLE_KEY }
}

function Invoke-LocalSql([string]$Endpoint, [string]$Container, [string]$Sql) {
    $Sql | & docker --host $Endpoint exec -i $Container psql -X -qAt -w -v ON_ERROR_STOP=1 -h /var/run/postgresql -U supabase_admin -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'Local SQL failed; inspect the fixture marker before manual cleanup.' }
}

function New-LocalScram([string]$Password) {
    $salt = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
    $key = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($Password, $salt, 4096, [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
    $client = [Security.Cryptography.HMACSHA256]::HashData($key, [Text.Encoding]::ASCII.GetBytes('Client Key'))
    $stored = [Security.Cryptography.SHA256]::HashData($client)
    $server = [Security.Cryptography.HMACSHA256]::HashData($key, [Text.Encoding]::ASCII.GetBytes('Server Key'))
    return 'SCRAM-SHA-256$4096:{0}${1}:{2}' -f [Convert]::ToBase64String($salt), [Convert]::ToBase64String($stored), [Convert]::ToBase64String($server)
}

# Checks supabase/SHA256SUMS against migrations/ and tests/, in both directions.
function Assert-SqlInventory([string]$Root) {
    $manifest = @(Get-Content -LiteralPath (Join-Path $Root 'SHA256SUMS') | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if (!$manifest.Count) { throw 'Empty Supabase checksum manifest.' }
    foreach ($line in $manifest) {
        if ($line -cnotmatch '^([0-9a-f]{64})  ((?:migrations|tests)/[\w.-]+\.sql)$') {
            throw "Invalid Supabase checksum entry: $line"
        }
        $expected, $path = $Matches[1], $Matches[2]
        $fullPath = Join-Path $Root $path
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

    # Every .sql the CLI could apply must be listed; a listed file that is missing fails above.
    $listed = @($manifest | ForEach-Object { ($_ -split '  ', 2)[1] })
    $files = Get-ChildItem -Recurse -File -Force -LiteralPath (Join-Path $Root 'migrations'), (Join-Path $Root 'tests') |
        Where-Object Extension -eq '.sql'
    foreach ($file in $files) {
        $path = [IO.Path]::GetRelativePath($Root, $file.FullName).Replace('\', '/')
        if ($listed -cnotcontains $path) { throw "Supabase SQL file missing from SHA256SUMS: $path" }
    }
}
