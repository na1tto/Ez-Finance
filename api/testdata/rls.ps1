#requires -Version 7.2
<#
From the repo root, with the local Supabase stack running:
  pwsh -NoProfile -File api/testdata/rls.ps1
If interrupted, stop the original test/runner first, then use its printed run ID:
  pwsh -NoProfile -File api/testdata/rls.ps1 -CleanupRun <run-id>
For the HTTP expense proof, using the same local Expo Supabase project:
  pwsh -NoProfile -File api/testdata/rls.ps1 -Expenses
  pwsh -NoProfile -File api/testdata/rls.ps1 -Expenses -CleanupRun <run-id>
For the monthly or CRUD HTTP proof, use -Monthly or -Transactions instead of -Expenses (also for cleanup).
Expense mode uses a separate disposable login and two real Auth accounts.
Cleanup requires matching run markers on the role and any test users it finds.
If it refuses, inspect manually; do not reset the DB or delete by UUID/name alone.
Requires Docker Desktop (local Windows pipe), PostgreSQL and Go. Setup/cleanup
use the container's Unix socket. The test uses only the disposable login, over
loopback; do not forward this port or run against an untrusted local stack.
#>
[CmdletBinding()]
param(
    [Guid]$CleanupRun,
    [switch]$Expenses,
    [switch]$Monthly,
    [switch]$Transactions,
    [string]$SupabaseRoot = 'C:\expo\ezfinance\ez-finance'
)
$ErrorActionPreference = 'Stop'
if (@($Expenses, $Monthly, $Transactions).Where({ $_ }).Count -gt 1) {
    throw 'Choose only one of -Expenses, -Monthly or -Transactions.'
}
$httpProbe = $Expenses -or $Monthly -or $Transactions
$context = (& docker context show)
if ($LASTEXITCODE -ne 0 -or !$context -or $env:DOCKER_HOST) { throw 'Cannot verify active local Docker context (unset DOCKER_HOST).' }
$endpoint = (& docker context inspect --format '{{.Endpoints.docker.Host}}' $context)
if ($LASTEXITCODE -ne 0 -or $endpoint -notin 'npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine') { throw 'Expected local Docker Desktop named pipe.' }
# Pin subsequent operations to the verified endpoint and immutable container ID.
$name = 'supabase_db_ez-finance'
$info = & docker --host $endpoint inspect --type container $name | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $info.Name -cne "/$name" -or !$info.State.Running) { throw 'Local project database is not running.' }
$bindings = @($info.NetworkSettings.Ports.'5432/tcp' | Where-Object { $_.HostPort -eq '54322' -and $_.HostIp -in '0.0.0.0','127.0.0.1' })
if (!$bindings.Count) { throw 'Expected container port 5432 published at 127.0.0.1:54322.' }
$container = $info.Id
function Invoke-FixtureSql([string]$sql) {
    $sql | & docker --host $endpoint exec -i $container psql -X -qAt -w -v ON_ERROR_STOP=1 -h /var/run/postgresql -U supabase_admin -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'Fixture SQL failed; no partial transaction is committed.' }
}
$manual = $PSBoundParameters.ContainsKey('CleanupRun')
$run = if ($manual) { $CleanupRun.ToString('D') } else { [Guid]::NewGuid().ToString('D') }
$marker = if ($Transactions) { "ez-finance-transactions:$run" } elseif ($Monthly) { "ez-finance-monthly:$run" } elseif ($Expenses) { "ez-finance-expenses:$run" } else { "ez-finance-rls:$run" }
$role = if ($httpProbe) { 'ez_expenses_probe' } else { 'ez_rls_probe' }
$a = '94151700-0000-4000-8000-000000000001'
$b = '94151700-0000-4000-8000-000000000002'
$rows = "('$a'::uuid,'rls-a-$run@example.invalid'),('$b'::uuid,'rls-b-$run@example.invalid')"
$begin = "BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';"
if ($httpProbe) { . (Join-Path $PSScriptRoot 'expenses.ps1') }
function Remove-Fixture {
    Invoke-FixtureSql @"
$begin
DO `$guard`$
DECLARE matches int; fk record; dependent boolean;
BEGIN
  IF shobj_description(to_regrole('$role'), 'pg_authid') IS DISTINCT FROM '$marker' THEN
    RAISE EXCEPTION 'role marker missing or changed';
  END IF;
  PERFORM u.id FROM auth.users u JOIN (VALUES $rows) AS f(id,email) USING (id,email)
    WHERE u.raw_app_meta_data->>'rls_fixture' = '$marker' FOR UPDATE OF u;
  GET DIAGNOSTICS matches = ROW_COUNT;
  IF matches <> 2 THEN RAISE EXCEPTION 'user fixtures missing or changed'; END IF;
  IF EXISTS (SELECT FROM pg_constraint WHERE confrelid='public.transactions'::regclass AND confdeltype IN ('c','n','d')) THEN
    RAISE EXCEPTION 'unexpected cascading transaction dependency; inspect manually';
  END IF;
  DELETE FROM public.transactions WHERE user_id IN ('$a','$b') AND description='ez-finance-rls-probe';
  -- Never cascade through other data attached to these users, including auth sessions.
  FOR fk IN SELECT c.conrelid::regclass AS child, c.confkey, s.attname AS col, t.attname AS target
    FROM pg_constraint c JOIN pg_attribute s ON (s.attrelid,s.attnum)=(c.conrelid,c.conkey[1])
    JOIN pg_attribute t ON (t.attrelid,t.attnum)=(c.confrelid,c.confkey[1])
    WHERE c.contype='f' AND c.confrelid='auth.users'::regclass LOOP
    IF cardinality(fk.confkey) <> 1 OR fk.target <> 'id' THEN RAISE EXCEPTION 'unrecognized auth.users reference'; END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE %I IN (%L::uuid,%L::uuid))',fk.child,fk.col,'$a','$b') INTO dependent;
    IF dependent THEN RAISE EXCEPTION 'unexpected fixture dependency in %; cleanup rolled back',fk.child; END IF;
  END LOOP;
END `$guard`$;
DELETE FROM auth.users WHERE id IN ('$a','$b') AND raw_app_meta_data->>'rls_fixture'='$marker';
DROP ROLE $role;
COMMIT;
"@
    Write-Host "Removed fixtures for $run."
}
if ($manual) {
    if ($httpProbe) { Remove-ExpenseFixture } else { Remove-Fixture }
    return
}
$fixture = if ($Transactions) { 'Transaction' } elseif ($Monthly) { 'Monthly' } elseif ($Expenses) { 'Expense' } else { 'RLS' }
Write-Host "$fixture fixture run ID (save for interrupted cleanup): $run"
$go = (Get-Command go -CommandType Application).Source
# Build a SCRAM verifier locally: plaintext never enters SQL, server logs or argv.
$rng = [Security.Cryptography.RandomNumberGenerator]
$password = [Convert]::ToHexString($rng::GetBytes(32))
$salt = $rng::GetBytes(16)
$key = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($password,$salt,4096,'SHA256',32)
function Get-ScramKey([string]$label) { [Security.Cryptography.HMACSHA256]::HashData($key,[Text.Encoding]::ASCII.GetBytes($label)) }
$stored = [Convert]::ToBase64String([Security.Cryptography.SHA256]::HashData([byte[]](Get-ScramKey 'Client Key')))
$server = [Convert]::ToBase64String([byte[]](Get-ScramKey 'Server Key'))
$verifier = 'SCRAM-SHA-256$4096:{0}${1}:{2}' -f [Convert]::ToBase64String($salt),$stored,$server
$created = $false
try {
    $seed = if (!$httpProbe) {
        "INSERT INTO auth.users(id,email,raw_app_meta_data) SELECT id,email,jsonb_build_object('rls_fixture','$marker') FROM (VALUES $rows) AS f(id,email);"
    }
    Invoke-FixtureSql @"
$begin
SET LOCAL log_statement = 'none';
SET LOCAL log_min_error_statement = 'panic';
SET LOCAL log_min_duration_statement = -1;
CREATE ROLE $role LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '$verifier';
GRANT authenticated TO $role;
COMMENT ON ROLE $role IS '$marker';
$seed
COMMIT;
"@
    $created = $true
    $start = [Diagnostics.ProcessStartInfo]::new($go)
    $start.WorkingDirectory = (Split-Path -Parent $PSScriptRoot)
    $start.UseShellExecute = $false
    foreach ($arg in 'test','-tags=integration','-count=1','-v') { $start.ArgumentList.Add($arg) }
    foreach ($name in @($start.Environment.Keys)) {
        if ($name -match '^(PG.*|DATABASE_URL|GOFLAGS|EZ_AUTH_TEST_SERVICE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY)$') {
            [void]$start.Environment.Remove($name)
        }
    }
    if ($httpProbe) {
        $start.ArgumentList.Add('-run')
        $test = if ($Transactions) { '^TestLocalSupabaseTransactions$' } elseif ($Monthly) { '^TestLocalSupabaseMonthly$' } else { '^TestLocalSupabaseExpenses$' }
        $start.ArgumentList.Add($test)
        $start.ArgumentList.Add('./cmd/api')
        Set-ExpenseTestEnvironment $start.Environment $password
    } else {
        $start.ArgumentList.Add('./internal/db')
        $start.Environment['EZ_RLS_PASSWORD'] = $password
    }
    $start.RedirectStandardOutput = $start.RedirectStandardError = $true
    $proc = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $proc.StandardOutput.ReadToEndAsync(); $stderr = $proc.StandardError.ReadToEndAsync()
        $proc.WaitForExit()
        foreach ($stream in $stdout,$stderr) {
            $text = $stream.GetAwaiter().GetResult()
            if (!$text) { continue }
            foreach ($secret in $password,$start.Environment['EZ_EXPENSE_TOKEN_A'],$start.Environment['EZ_EXPENSE_TOKEN_B']) {
                if ($secret) { $text = $text.Replace($secret,'[redacted]') }
            }
            Write-Host -NoNewline $text
        }
        if ($proc.ExitCode -ne 0) { throw "Go integration tests failed (exit $($proc.ExitCode))." }
    } finally { $proc.Dispose() }
} finally {
    if ($start) {
        foreach ($name in @($start.Environment.Keys)) {
            if ($name -match '^(EZ_EXPENSE_.*|EZ_RLS_PASSWORD)$') { [void]$start.Environment.Remove($name) }
        }
    }
    $password = $null; $key = $null; $verifier = $null
    if ($created) {
        if ($httpProbe) { Remove-ExpenseFixture } else { Remove-Fixture }
    }
}
