# Loaded by rls.ps1 for HTTP probes after it verifies the local Docker endpoint and DB.
$gatewayName = 'supabase_kong_ez-finance'
$gateway = & docker --host $endpoint inspect --type container $gatewayName | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $gateway.Name -cne "/$gatewayName" -or !$gateway.State.Running) {
    throw 'Local project Auth gateway is not running.'
}
$authBindings = @($gateway.NetworkSettings.Ports.'8000/tcp' | Where-Object {
    $_.HostPort -eq '54321' -and $_.HostIp -in '0.0.0.0','127.0.0.1'
})
if (!$authBindings.Count) { throw 'Expected the local Auth gateway on port 54321.' }
$authBase = 'http://127.0.0.1:54321'
$keys = @{}
Push-Location -LiteralPath $SupabaseRoot
try {
    & npx --yes supabase@2.120.0 status -o env 2>$null | ForEach-Object {
        $entry = [regex]::Match($_, '^(API_URL|PUBLISHABLE_KEY|ANON_KEY|SERVICE_ROLE_KEY)="([^"\r\n]+)"$')
        if ($entry.Success) {
            $keys[$entry.Groups[1].Value] = $entry.Groups[2].Value
        }
        $entry = $null
    }
    if ($LASTEXITCODE -ne 0 -or $keys.API_URL -cnotin $authBase,'http://localhost:54321') {
        throw 'Could not verify Supabase CLI status for the local Auth gateway.'
    }
} finally { Pop-Location }
$publicKey = if ($keys.PUBLISHABLE_KEY) { $keys.PUBLISHABLE_KEY } else { $keys.ANON_KEY }
$adminKey = $keys.SERVICE_ROLE_KEY
$keys.Clear()
if (!$publicKey -or !$adminKey) { throw 'Missing local Supabase public or fixture admin key.' }
$expenseEmails = @("ez-expense-a-$run@example.com", "ez-expense-b-$run@example.com")
# The UUIDs are stable for this run so cleanup can still target them after interruption.
$fixtureCount = if ($Monthly) { 8 } else { 4 }
$expenseIds = @(1..$fixtureCount | ForEach-Object { $run.Substring(0, 35) + $_ })
$expenseIdList = ($expenseIds | ForEach-Object { "'$_'::uuid" }) -join ','
$expenseEmailList = ($expenseEmails | ForEach-Object { "'$_'" }) -join ','
$fixtureUuid = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'

function Invoke-ExpenseAuth([string]$method, [string]$path, [switch]$Admin, [hashtable]$Body) {
    $headers = @{ apikey = $publicKey }
    if ($Admin) { $headers = @{ apikey = $adminKey; Authorization = "Bearer $adminKey" } }
    $request = @{
        Uri = "$authBase$path"; Method = $method; Headers = $headers; NoProxy = $true
        SkipHttpErrorCheck = $true; MaximumRedirection = 0; TimeoutSec = 8
    }
    if ($Body) {
        $request.ContentType = 'application/json'
        $request.Body = ConvertTo-Json -InputObject $Body -Depth 4 -Compress
    }
    try { Invoke-WebRequest @request } catch { throw "Local Auth transport failed: $method $path" }
}

function Set-ExpenseTestEnvironment($environment, [string]$dbPassword) {
    $environment['EZ_EXPENSE_IDS'] = $expenseIds -join ' '
    $environment['EZ_EXPENSE_DB_PASSWORD'] = $dbPassword
    $environment['EZ_EXPENSE_PUBLIC_KEY'] = $publicKey
    foreach ($index in 0..1) {
        $email = $expenseEmails[$index]
        $suffix = @('A','B')[$index]
        $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)) + '!Aa1'
        $create = Invoke-ExpenseAuth POST '/auth/v1/admin/users' -Admin -Body @{
            email = $email; password = $password; email_confirm = $true; app_metadata = @{ expense_fixture = $marker }
        }
        if ($create.StatusCode -notin 200,201) { throw "Auth fixture creation returned HTTP $($create.StatusCode)." }
        try { $user = $create.Content | ConvertFrom-Json } catch { throw 'Malformed Auth fixture response.' }
        if ($user.id -cnotmatch $fixtureUuid -or $user.email -cne $email -or $user.app_metadata.expense_fixture -cne $marker) {
            throw 'Auth fixture did not return the expected account and run marker.'
        }
        $login = Invoke-ExpenseAuth POST '/auth/v1/token?grant_type=password' -Body @{
            email = $email; password = $password
        }
        if ($login.StatusCode -ne 200) { throw "Auth fixture sign-in returned HTTP $($login.StatusCode)." }
        try { $session = $login.Content | ConvertFrom-Json } catch { throw 'Malformed Auth sign-in response.' }
        if (!$session.access_token -or $session.user.id -cne $user.id) { throw 'Auth sign-in returned the wrong identity.' }
        $environment["EZ_EXPENSE_USER_$suffix"] = $user.id
        $environment["EZ_EXPENSE_TOKEN_$suffix"] = $session.access_token
    }
}

function Remove-ExpenseFixture {
    # Normally the test deletes its rows under each owner. This guarded fallback
    # also makes interrupted runs recoverable. Unexpected expenses are never deleted.
    $userIds = @(Invoke-FixtureSql @"
$begin
DO `$guard`$
BEGIN
  IF shobj_description(to_regrole('$role'), 'pg_authid') IS DISTINCT FROM '$marker' THEN
    RAISE EXCEPTION 'expense role marker missing or changed';
  END IF;
  IF EXISTS (SELECT FROM auth.users WHERE COALESCE(email IN ($expenseEmailList), false) IS DISTINCT FROM
      (raw_app_meta_data->>'expense_fixture' IS NOT DISTINCT FROM '$marker')) THEN
    RAISE EXCEPTION 'expense user marker or email missing or changed';
  END IF;
  IF EXISTS (SELECT FROM pg_constraint WHERE confrelid='public.transactions'::regclass
      AND confdeltype IN ('c','n','d')) THEN
    RAISE EXCEPTION 'unexpected cascading transaction dependency; inspect manually';
  END IF;
  DELETE FROM public.transactions WHERE id IN ($expenseIdList) AND user_id IN
    (SELECT id FROM auth.users WHERE email IN ($expenseEmailList) AND raw_app_meta_data->>'expense_fixture'='$marker');
  IF EXISTS (SELECT FROM public.transactions WHERE user_id IN
    (SELECT id FROM auth.users WHERE email IN ($expenseEmailList) AND raw_app_meta_data->>'expense_fixture'='$marker')) THEN
    RAISE EXCEPTION 'unexpected remaining expense fixture rows; cleanup rolled back';
  END IF;
END `$guard`$;
SELECT id FROM auth.users WHERE email IN ($expenseEmailList) AND raw_app_meta_data->>'expense_fixture'='$marker';
COMMIT;
"@)
    foreach ($id in $userIds) {
        if ($id -cnotmatch $fixtureUuid) { throw 'Invalid UUID while reading back Auth fixtures.' }
        $path = "/auth/v1/admin/users/$id"
        $lookup = Invoke-ExpenseAuth GET $path -Admin
        if ($lookup.StatusCode -ne 200) { throw "Auth fixture lookup returned HTTP $($lookup.StatusCode)." }
        try { $user = $lookup.Content | ConvertFrom-Json } catch { throw 'Malformed Auth fixture lookup response.' }
        if ($user.id -cne $id -or $user.email -cnotin $expenseEmails -or $user.app_metadata.expense_fixture -cne $marker) {
            throw 'Auth fixture lookup did not match the run marker; refusing cleanup.'
        }
        $deleted = Invoke-ExpenseAuth DELETE $path -Admin
        if ($deleted.StatusCode -notin 200,204) { throw "Auth fixture deletion returned HTTP $($deleted.StatusCode)." }
        $after = Invoke-ExpenseAuth GET $path -Admin
        if ($after.StatusCode -ne 404) { throw "Auth fixture deletion not confirmed (HTTP $($after.StatusCode))." }
    }
    $remaining = @(Invoke-FixtureSql @"
$begin
DO `$guard`$
BEGIN
  IF shobj_description(to_regrole('$role'), 'pg_authid') IS DISTINCT FROM '$marker' THEN
    RAISE EXCEPTION 'expense role marker missing or changed';
  END IF;
  IF EXISTS (SELECT FROM auth.users WHERE email IN ($expenseEmailList) OR raw_app_meta_data->>'expense_fixture'='$marker') THEN
    RAISE EXCEPTION 'expense Auth users still exist';
  END IF;
END `$guard`$;
DROP ROLE $role;
COMMIT;
SELECT count(*) FROM pg_roles WHERE rolname='$role';
"@)
    if ($remaining.Count -ne 1 -or $remaining[0] -cne '0') { throw 'Probe role removal not confirmed.' }
    Write-Host "Removed expense fixtures for $run (Auth verified HTTP 404 for $($userIds.Count) account(s); role absent)."
}
