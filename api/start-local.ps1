#requires -Version 7.2
# Start the local API with a dedicated PostgreSQL login for this process only.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$context = & docker context show
if ($LASTEXITCODE -ne 0 -or !$context -or $env:DOCKER_HOST) { throw 'Não foi possível confirmar o Docker local.' }
$endpoint = & docker context inspect --format '{{.Endpoints.docker.Host}}' $context
if ($LASTEXITCODE -ne 0 -or $endpoint -notin 'npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine') {
    throw 'Use o contexto local do Docker Desktop.'
}
$name = 'supabase_db_ez-finance'
$info = & docker --host $endpoint inspect --type container $name | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $info.Name -cne "/$name" -or !$info.State.Running) { throw 'Inicie o Supabase local do Ez-Finance.' }
$bindings = @($info.NetworkSettings.Ports.'5432/tcp' | Where-Object { $_.HostPort -eq '54322' -and $_.HostIp -in '0.0.0.0','127.0.0.1' })
if (!$bindings.Count) { throw 'Esperada a porta PostgreSQL local 54322.' }
$container = $info.Id

function Invoke-LocalSql([string]$sql) {
    $sql | & docker --host $endpoint exec -i $container psql -X -qAt -w -v ON_ERROR_STOP=1 -h /var/run/postgresql -U supabase_admin -d postgres
    if ($LASTEXITCODE -ne 0) { throw 'Operação PostgreSQL local falhou.' }
}

$previous = @{ DATABASE_URL = $env:DATABASE_URL; SUPABASE_URL = $env:SUPABASE_URL; SUPABASE_PUBLIC_KEY = $env:SUPABASE_PUBLIC_KEY }
$created = $false
$id = [Guid]::NewGuid().ToString('N')
$role = "ez_api_local_$id"
$marker = "ez-finance-dev-api:$id"
Push-Location $PSScriptRoot
try {
    $env:SUPABASE_URL = 'http://127.0.0.1:54321'
    if (!$env:SUPABASE_PUBLIC_KEY) { $env:SUPABASE_PUBLIC_KEY = Read-Host 'Chave pública do Supabase local (publishable ou anon)' -MaskInput }
    if (!$env:SUPABASE_PUBLIC_KEY) { throw 'A chave pública local é obrigatória.' }

    # Store a SCRAM verifier via stdin, never send the generated password as SQL or an argument.
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    $salt = [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
    $key = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($password, $salt, 4096, [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
    $client = [Security.Cryptography.HMACSHA256]::HashData($key, [Text.Encoding]::ASCII.GetBytes('Client Key'))
    $stored = [Security.Cryptography.SHA256]::HashData($client)
    $server = [Security.Cryptography.HMACSHA256]::HashData($key, [Text.Encoding]::ASCII.GetBytes('Server Key'))
    $verifier = 'SCRAM-SHA-256$4096:{0}${1}:{2}' -f [Convert]::ToBase64String($salt), [Convert]::ToBase64String($stored), [Convert]::ToBase64String($server)
    Invoke-LocalSql @"
BEGIN;
SET LOCAL statement_timeout = '5s';
CREATE ROLE $role LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '$verifier';
GRANT authenticated TO $role;
COMMENT ON ROLE $role IS '$marker';
COMMIT;
"@
    $created = $true
    $env:DATABASE_URL = "postgres://${role}:${password}@127.0.0.1:54322/postgres?sslmode=disable&connect_timeout=2"
    Write-Host "Login dedicado desta execução: $role"
    & go run ./cmd/api
    if ($LASTEXITCODE -ne 0) { throw "A API encerrou com código $LASTEXITCODE." }
} finally {
    Pop-Location
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    if ($created) {
        Invoke-LocalSql @"
BEGIN;
SET LOCAL statement_timeout = '5s';
DO `$guard`$
BEGIN
    IF shobj_description(to_regrole('$role'), 'pg_authid') IS DISTINCT FROM '$marker' THEN
        RAISE EXCEPTION 'login marker missing or changed';
    END IF;
END `$guard`$;
DROP ROLE $role;
COMMIT;
"@
    }
}
