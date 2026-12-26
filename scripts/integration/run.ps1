#requires -Version 7.2
<#
From the repo root, with the local Supabase stack running:
  pwsh -NoProfile -File scripts/integration/run.ps1
If interrupted, stop the original test/runner first, then use its printed run ID:
  pwsh -NoProfile -File scripts/integration/run.ps1 -CleanupRun <run-id>
For the HTTP expense proof, using the clone-local Supabase project:
  pwsh -NoProfile -File scripts/integration/run.ps1 -Expenses
  pwsh -NoProfile -File scripts/integration/run.ps1 -Expenses -CleanupRun <run-id>
For the monthly or CRUD HTTP proof, use -Monthly or -Transactions instead of -Expenses (also for cleanup).
HTTP modes use a separate disposable login and two real Auth accounts.
Cleanup requires matching run markers on the role and any test users it finds.
If it refuses, inspect manually; do not reset the DB or delete by UUID/name alone.
Requires a local Docker daemon, PostgreSQL and Go. Setup/cleanup
use the container's Unix socket. The test uses only the disposable login, over
loopback; do not forward this port or run against an untrusted local stack.
#>
[CmdletBinding()]
param(
    [Guid]$CleanupRun,
    [switch]$Expenses,
    [switch]$Monthly,
    [switch]$Transactions
)
$ErrorActionPreference = 'Stop'
if (@($Expenses, $Monthly, $Transactions).Where({ $_ }).Count -gt 1) {
    throw 'Choose only one of -Expenses, -Monthly or -Transactions.'
}
$httpProbe = $Expenses -or $Monthly -or $Transactions
. (Join-Path $PSScriptRoot '../local.ps1')
$stack = Get-LocalStack -Gateway:$httpProbe
$endpoint = $stack.Endpoint
$container = $stack.Database
function Invoke-FixtureSql([string]$sql) { Invoke-LocalSql $endpoint $container $sql }
$manual = $PSBoundParameters.ContainsKey('CleanupRun')
$run = if ($manual) { $CleanupRun.ToString('D') } else { [Guid]::NewGuid().ToString('D') }
$marker = if ($Transactions) { "ez-finance-transactions:$run" } elseif ($Monthly) { "ez-finance-monthly:$run" } elseif ($Expenses) { "ez-finance-expenses:$run" } else { "ez-finance-rls:$run" }
$role = if ($httpProbe) { 'ez_expenses_probe' } else { 'ez_rls_probe' }
$a = '94151700-0000-4000-8000-000000000001'
$b = '94151700-0000-4000-8000-000000000002'
$rows = "('$a'::uuid,'rls-a-$run@example.invalid'),('$b'::uuid,'rls-b-$run@example.invalid')"
$begin = "BEGIN; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';"
if ($httpProbe) { . (Join-Path $PSScriptRoot 'http-fixtures.ps1') }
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
  DELETE FROM public.budget_limits WHERE user_id IN ('$a','$b');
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
$lockPath = Join-Path ([IO.Path]::GetTempPath()) "ez-finance-integration-$script:LocalProject.lock"
$lock = $null
try {
    $lock = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
} catch [IO.IOException] {
    throw "Já existe uma execução de integração em andamento (lock em $lockPath). Aguarde a conclusão antes de iniciar outra."
}
try {
if ($manual) {
    if ($httpProbe) { Remove-ExpenseFixture } else { Remove-Fixture }
    return
}
$fixture = if ($Transactions) { 'Transaction' } elseif ($Monthly) { 'Monthly' } elseif ($Expenses) { 'Expense' } else { 'RLS' }
Write-Host "$fixture fixture run ID (save for interrupted cleanup): $run"
$go = Get-LocalCommandPath go
# Build a SCRAM verifier locally: plaintext never enters SQL, server logs or argv.
$rng = [Security.Cryptography.RandomNumberGenerator]
$password = [Convert]::ToHexString($rng::GetBytes(32))
$verifier = New-LocalScram $password
$created = $false
try {
    $seed = if (!$httpProbe) {
        "INSERT INTO auth.users(id,email,raw_app_meta_data) SELECT id,email,jsonb_build_object('rls_fixture','$marker') FROM (VALUES $rows) AS f(id,email);" +
        " INSERT INTO public.budget_limits(user_id,category_id,effective_month,amount_cents) VALUES ('$a','expense-food','2000-01-01',50000),('$a','expense-food','2000-03-01',60000);"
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
    $start.WorkingDirectory = Join-Path $script:RepoRoot 'api'
    $start.UseShellExecute = $false
    foreach ($arg in 'test','-tags=integration','-count=1','-v') { $start.ArgumentList.Add($arg) }
    if ($env:EZ_DB_COVERAGE -eq '1') { $start.ArgumentList.Add('-coverpkg=./internal/db') }
    foreach ($name in @($start.Environment.Keys)) {
        if ($name -match '^(PG.*|DATABASE_URL|GOFLAGS|EZ_AUTH_TEST_SERVICE_ROLE_KEY|SUPABASE_SERVICE_ROLE_KEY)$') {
            [void]$start.Environment.Remove($name)
        }
    }
    $start.Environment['EZ_TEST_DB_HOST'] = $script:LocalDbHost
    $start.Environment['EZ_TEST_AUTH_URL'] = $script:LocalAuthUrl
    if ($httpProbe) {
        $start.ArgumentList.Add('-run')
        $test = if ($Transactions) { '^TestLocalSupabaseTransactions$' } elseif ($Monthly) { '^TestLocalSupabaseMonthly$' } else { '^TestLocalSupabaseExpenses$' }
        $start.ArgumentList.Add($test)
        $start.ArgumentList.Add('./internal/integration')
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
} finally {
    if ($lock) { $lock.Dispose() }
}
