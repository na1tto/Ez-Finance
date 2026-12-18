#requires -Version 7.2
# A separate Supabase project, DB, Auth and Mailpit. Never stop shared stacks.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../local.ps1')
$endpoint = Get-LocalDockerEndpoint
$repo = $script:RepoRoot
$cli = Join-Path $repo 'node_modules/supabase/dist/supabase.js'
$package = Get-Content -Raw -LiteralPath (Join-Path $repo 'node_modules/supabase/package.json') | ConvertFrom-Json
if (!(Test-Path -LiteralPath $cli) -or $package.version -cne '2.120.0') { throw 'Run npm ci to install pinned Supabase CLI.' }
$project = 'ez-signup-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$ports = @{55320=57320;55321=57321;55322=57322;55323=57323;55324=57324;55325=57325;55326=57326;55327=57327;55329=57329;5173=58385;8080=58384;8183=58383}
$listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
foreach ($port in $ports.Values) { if ($port -in $listeners.Port) { throw "Port $port is in use; no services changed." } }
$work = Join-Path ([IO.Path]::GetTempPath()) $project
$config = Get-Content -Raw -LiteralPath (Join-Path $repo 'supabase/config.toml')
if ($config -notmatch '(?m)^minimum_password_length = 8\s*$' -or $config -notmatch '(?m)^password_requirements = "lower_upper_letters_digits_symbols"\s*$' -or $config -notmatch '(?m)^enable_confirmations = true\s*$' -or $config -notmatch '(?m)^enable_anonymous_sign_ins = false\s*$' -or $config -notmatch '(?m)^otp_expiry = 3600\s*$') { throw 'Signup proof requires confirmation, 8-char mixed-class password, 3600-second base OTP expiry and no anonymous sign-in.' }
if ($config -notmatch '(?m)^\[auth\.email\.template\.confirmation\]\s*\r?\nsubject = "Confirme seu cadastro no Ez Finance"\s*\r?\ncontent_path = "\./supabase/templates/confirmation\.html"') { throw 'Signup confirmation template missing or changed.' }
$config = $config -replace '(?m)^project_id = "ez-finance-go"', "project_id = `"$project`""
foreach ($old in $ports.Keys) { $config = $config -replace "\b$old\b", $ports[$old] }
$config = $config -replace '(?m)^otp_expiry = 3600\s*$', 'otp_expiry = 30'

function Remove-SupabaseSecrets([string]$text) {
    # Redact JWTs, key/password/token assignments, KEY="..." env lines and URL credentials.
    $clean = $text -replace 'eyJ[\w-]*\.[\w-]*\.[\w-]*', '[redacted-jwt]'
    $clean = $clean -replace '(?i)\b(password|apikey|api_key|key|token|token_hash|secret)=[^&\s"'']+', '$1=[redacted]'
    $clean = $clean -replace '(?i)\b(\w*(?:KEY|SECRET|TOKEN|PASSWORD))="[^"\r\n]*"', '$1="[redacted]"'
    return ($clean -replace '://[^/\s:@]+:[^/\s@]+@', '://[redacted]@')
}

function Get-SanitizedTail([string[]]$lines, [int]$count) {
    # Redact before truncating so a cut never leaves a partial secret behind.
    $kept = @($lines | Where-Object { $_.Trim() } | Select-Object -Last $count)
    foreach ($line in $kept) {
        $clean = Remove-SupabaseSecrets $line
        if ($clean.Length -gt 240) { $clean = $clean.Substring(0, 240) + '...' }
        $clean
    }
}

function Invoke-SignupSupabase([string]$step, [string[]]$arguments) {
    $start = [Diagnostics.ProcessStartInfo]::new('node')
    $start.UseShellExecute = $false; $start.WorkingDirectory = $work
    $start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
    $start.Environment['DOCKER_HOST'] = $endpoint; $start.Environment['SUPABASE_TELEMETRY_DISABLED'] = 'true'
    foreach ($arg in (@($cli, '--workdir', $work) + $arguments)) { $start.ArgumentList.Add($arg) }
    $process = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync(); $stderr = $process.StandardError.ReadToEndAsync(); $process.WaitForExit()
        $outText = $stdout.GetAwaiter().GetResult()
        $errText = $stderr.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0) {
            # CLI JSON carries config/error codes; never print its raw streams.
            $code = 'unclassified'
            foreach ($line in @($outText -split '\r?\n') + @($errText -split '\r?\n')) {
                try {
                    $record = $line | ConvertFrom-Json -ErrorAction Stop
                    if ($record.error.code -match '^[A-Za-z][A-Za-z0-9]{0,63}$') { $code = $record.error.code; break }
                } catch { }
            }
            Write-Host "Sanitized Supabase diagnostic: step=$step code=$code exit=$($process.ExitCode)."
            if ($code -eq 'unclassified') {
                # No structured error code: show a bounded, redacted tail so the failure can be diagnosed.
                $tail = @(Get-SanitizedTail (@($outText -split '\r?\n') + @($errText -split '\r?\n')) 12)
                if ($tail.Count) {
                    Write-Host "Sanitized Supabase output tail (step=$step, last $($tail.Count) lines):"
                    $tail | ForEach-Object { Write-Host "  $_" }
                }
            }
            throw "Isolated Supabase $step failed; raw output suppressed."
        }
        return $outText
    } finally { $process.Dispose() }
}

$startAttempted = $false
$apiProcess = $null
$apiStdout = $null; $apiStderr = $null
Write-Host "Disposable signup fixture: $project."
try {
    New-Item -ItemType Directory -Path (Join-Path $work 'supabase/templates') -Force | Out-Null
    Copy-Item (Join-Path $repo 'supabase/migrations') (Join-Path $work 'supabase') -Recurse
    Copy-Item (Join-Path $repo 'supabase/templates/confirmation.html') (Join-Path $work 'supabase/templates/confirmation.html')
    Set-Content -LiteralPath (Join-Path $work 'supabase/config.toml') -Value $config -Encoding utf8NoBOM
    $startAttempted = $true
    $null = Invoke-SignupSupabase start @('start','-x','studio,pg-meta,storage-api,imgproxy,realtime,edge-runtime,analytics,vector,supavisor,postgrest')
    $keys = @{}
    (Invoke-SignupSupabase status @('status','-o','env')) -split '\r?\n' | ForEach-Object { if ($_ -cmatch '^(API_URL|PUBLISHABLE_KEY|ANON_KEY|SERVICE_ROLE_KEY)="([^"\r\n]+)"$') { $keys[$Matches[1]] = $Matches[2] } }
    $auth = "http://127.0.0.1:$($ports[55321])"
    $mail = "http://127.0.0.1:$($ports[55324])"
    $callback = "http://127.0.0.1:$($ports[5173])/auth/callback"
    $public = if ($keys.PUBLISHABLE_KEY) { $keys.PUBLISHABLE_KEY } else { $keys.ANON_KEY }
    if ($keys.API_URL -cnotin $auth,"http://localhost:$($ports[55321])" -or !$public -or !$keys.SERVICE_ROLE_KEY) { throw 'Unexpected isolated Auth origin or missing local keys.' }
    $script:LocalProject = $project
    $db = Get-LocalContainer $endpoint db '5432/tcp' ([string]$ports[55322])
    $null = Get-LocalContainer $endpoint kong '8000/tcp' ([string]$ports[55321])
    $null = Get-LocalContainer $endpoint inbucket '8025/tcp' ([string]$ports[55324])
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    Invoke-LocalSql $endpoint $db @"
CREATE ROLE ez_signup_probe LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '$(New-LocalScram $password)';
GRANT authenticated TO ez_signup_probe;
"@
    $test = [Diagnostics.ProcessStartInfo]::new((Get-LocalCommandPath go))
    $test.WorkingDirectory = Join-Path $repo 'api'; $test.UseShellExecute = $false
    foreach ($arg in @('test','-tags=integration','-count=1','-v','-run','^TestLocalSignupConfirmation$','./internal/integration')) { $test.ArgumentList.Add($arg) }
    $test.Environment['EZ_SIGNUP_AUTH_URL'] = $auth; $test.Environment['EZ_SIGNUP_MAIL_URL'] = $mail
    $test.Environment['EZ_SIGNUP_CALLBACK_URL'] = $callback
    $apiDatabaseUrl = "postgres://ez_signup_probe:${password}@127.0.0.1:$($ports[55322])/postgres?sslmode=disable&connect_timeout=3"
    $test.Environment['EZ_SIGNUP_DATABASE_URL'] = $apiDatabaseUrl
    $test.Environment['EZ_SIGNUP_PUBLIC_KEY'] = $public; $test.Environment['EZ_SIGNUP_ADMIN_KEY'] = $keys.SERVICE_ROLE_KEY
    $apiPublicKey = $public
    $apiAdminKey = $keys.SERVICE_ROLE_KEY
    $keys.Clear()
    $proc = [Diagnostics.Process]::Start($test)
    try { $proc.WaitForExit(); if ($proc.ExitCode -ne 0) { throw "Go signup integration failed (exit $($proc.ExitCode))." } } finally { $proc.Dispose() }

    $apiBinary = Join-Path $work (Get-LocalExecutableName 'api-fixture')
    Invoke-Checked go @('-C',(Join-Path $repo 'api'),'build','-o',$apiBinary,'./cmd/api')
    $apiInfo = [Diagnostics.ProcessStartInfo]::new($apiBinary)
    $apiInfo.WorkingDirectory = Join-Path $repo 'api'; $apiInfo.UseShellExecute = $false
    $apiInfo.RedirectStandardOutput = $true; $apiInfo.RedirectStandardError = $true
    $apiInfo.Environment['API_ADDR'] = "127.0.0.1:$($ports[8080])"
    $apiInfo.Environment['DATABASE_URL'] = $apiDatabaseUrl
    $apiInfo.Environment['SUPABASE_URL'] = $auth
    $apiInfo.Environment['SUPABASE_PUBLIC_KEY'] = $apiPublicKey
    $apiProcess = [Diagnostics.Process]::Start($apiInfo)
    $apiStdout = $apiProcess.StandardOutput.ReadToEndAsync()
    $apiStderr = $apiProcess.StandardError.ReadToEndAsync()
    $ready = $false
    $http = [Net.Http.HttpClient]::new()
    try {
        for ($attempt = 0; $attempt -lt 60; $attempt++) {
            if ($apiProcess.HasExited) { throw 'Disposable Go API exited before health became available.' }
            try {
                $response = $http.GetAsync("http://127.0.0.1:$($ports[8080])/v1/health").GetAwaiter().GetResult()
                if ($response.IsSuccessStatusCode) { $ready = $true; break }
            } catch { }
            Start-Sleep -Milliseconds 250
        }
    } finally { $http.Dispose() }
    if (!$ready) { throw 'Disposable Go API did not become healthy on its reserved loopback port.' }

    $nodeInfo = [Diagnostics.ProcessStartInfo]::new('node')
    $nodeInfo.WorkingDirectory = Join-Path $repo 'web'; $nodeInfo.UseShellExecute = $false
    $nodeInfo.RedirectStandardOutput = $true; $nodeInfo.RedirectStandardError = $true
    $nodeInfo.ArgumentList.Add('tests/e2e/signup-real-browser.mjs')
    $nodeInfo.Environment['EZ_SIGNUP_AUTH_URL'] = $auth
    $nodeInfo.Environment['EZ_SIGNUP_MAIL_URL'] = $mail
    $nodeInfo.Environment['EZ_SIGNUP_PUBLIC_KEY'] = $public
    $nodeInfo.Environment['EZ_SIGNUP_ADMIN_KEY'] = $apiAdminKey
    $nodeInfo.Environment['EZ_SIGNUP_API_URL'] = "http://127.0.0.1:$($ports[8080])"
    $nodeInfo.Environment['EZ_SIGNUP_WEB_PORT'] = [string]$ports[5173]
    $browserProcess = [Diagnostics.Process]::Start($nodeInfo)
    try {
        $browserStdout = $browserProcess.StandardOutput.ReadToEndAsync()
        $browserStderr = $browserProcess.StandardError.ReadToEndAsync()
        if (!$browserProcess.WaitForExit(900000)) { $browserProcess.Kill($true); throw 'Real signup browser timed out; disposable stack will be removed.' }
        $safeOut = $browserStdout.GetAwaiter().GetResult()
        $safeErr = $browserStderr.GetAwaiter().GetResult()
        if ($browserProcess.ExitCode -ne 0) {
            $safeErr = $safeErr -replace '(?i)token_hash=[^&\s]+','token_hash=[redacted]' -replace '(?i)(authorization:\s*bearer\s+)\S+','$1[redacted]'
            if ($safeErr) { Write-Host ($safeErr -replace '(?i)signup-[^@\s]+@[^\s]+','[redacted-email]') }
            throw "Real signup browser journey failed (exit $($browserProcess.ExitCode)); Auth token data suppressed."
        }
        Write-Host $safeOut
    } finally { $browserProcess.Dispose() }
    $apiAdminKey = $null; $apiPublicKey = $null; $apiDatabaseUrl = $null; $password = $null
} finally {
    if ($apiProcess) {
        if (!$apiProcess.HasExited) { $apiProcess.Kill($true); $apiProcess.WaitForExit() }
        # Drain the reads started at launch; a second ReadToEndAsync on the same stream throws.
        foreach ($pending in @($apiStdout, $apiStderr)) {
            if ($pending) { try { $null = $pending.Wait(10000) } catch { } }
        }
        $apiProcess.Dispose()
    }
    if ($startAttempted) {
        try { $null = Invoke-SignupSupabase stop @('stop','--project-id',$project,'--no-backup') }
        catch { Write-Host 'Scoped stop returned nonzero; verifying generated-project resources directly.' }
        foreach ($resource in 'container','volume','network') {
            $remaining = @(Invoke-Checked docker @('--host',$endpoint,$resource,'ls','--filter',"label=com.supabase.cli.project=$project",'--format','{{.ID}}') | Where-Object { $_ })
            if ($remaining.Count) { throw "Isolated cleanup unconfirmed: $resource remains for $project." }
        }
    }
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    if ($startAttempted) { Write-Host "Verified no isolated resources remain for $project." }
}
