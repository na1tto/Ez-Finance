#requires -Version 7.2
# Start the local API with a dedicated PostgreSQL login for this process only.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'local.ps1')
$stack = Get-LocalStack -Gateway
$keys = Get-LocalKeys
$endpoint = $stack.Endpoint
$container = $stack.Database
function Invoke-ApiSql([string]$sql) { Invoke-LocalSql $endpoint $container $sql }

$previous = @{ API_ADDR = $env:API_ADDR; DATABASE_URL = $env:DATABASE_URL; SUPABASE_URL = $env:SUPABASE_URL; SUPABASE_PUBLIC_KEY = $env:SUPABASE_PUBLIC_KEY }
$created = $false
$id = [Guid]::NewGuid().ToString('N')
$role = "ez_api_local_$id"
$marker = "ez-finance-dev-api:$id"
Push-Location -LiteralPath (Join-Path $script:RepoRoot 'api')
try {
    $env:API_ADDR = $script:LocalApiAddr
    $env:SUPABASE_URL = $script:LocalAuthUrl
    $env:SUPABASE_PUBLIC_KEY = $keys.Public
    $keys.Clear()
    if (!$env:SUPABASE_PUBLIC_KEY) { throw 'A chave pública local é obrigatória.' }

    # Store a SCRAM verifier via stdin, never send the generated password as SQL or an argument.
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
    $verifier = New-LocalScram $password
    Invoke-ApiSql @"
BEGIN;
SET LOCAL statement_timeout = '5s';
CREATE ROLE $role LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '$verifier';
GRANT authenticated TO $role;
COMMENT ON ROLE $role IS '$marker';
COMMIT;
"@
    $created = $true
    $env:DATABASE_URL = "postgres://${role}:${password}@$script:LocalDbHost/postgres?sslmode=disable&connect_timeout=2"
    Write-Host "Login dedicado desta execução: $role"
    # Run the built executable directly: go run can leave its child alive on Windows.
    $scratch = Get-LocalScratchDirectory 'EzFinance/api'
    $buildDirectory = Join-Path $scratch "ez-api-$id"
    $null = New-Item -ItemType Directory -Path $buildDirectory -Force
    $executable = Join-Path $buildDirectory (Get-LocalExecutableName 'api')
    try {
        Invoke-Checked go @('build', '-o', $executable, './cmd/api')
        & $executable
        if ($LASTEXITCODE -ne 0) { throw "A API encerrou com código $LASTEXITCODE." }
    } finally {
        # Defender or indexing can briefly lock the fresh binary: retry a few times, then warn.
        # A warning keeps the API's real exit status visible instead of turning it into a cleanup error.
        $removed = $false
        for ($attempt = 1; $attempt -le 3 -and !$removed; $attempt++) {
            try {
                if (Test-Path -LiteralPath $buildDirectory) { Remove-Item -LiteralPath $buildDirectory -Recurse -Force }
                $removed = $true
            } catch {
                if ($attempt -lt 3) { Start-Sleep -Milliseconds 500 }
            }
        }
        if (!$removed) { Write-Warning "Diretório temporário da API não removido após 3 tentativas: $buildDirectory" }
    }
} finally {
    Pop-Location
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    if ($created) {
        Invoke-ApiSql @"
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
