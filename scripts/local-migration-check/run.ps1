<#
.SYNOPSIS
    Executes every real migration in supabase/migrations against a local
    PostgreSQL container (with pgvector) and runs the behavioural checks.

.DESCRIPTION
    Why this exists: the Supabase CLI and psql are not installed on this
    machine, the remote Supabase project has no credentials available in this
    workspace, and the migration files had never been executed anywhere. This
    script is the alternative route: it validates the real migration SQL
    (syntax, dependency order, RLS policies, triggers, RPCs, seeds) against a
    real Postgres 16 + pgvector database inside Docker.

    It is read-only with respect to the application and to any remote
    database. It only creates a throwaway local container.

.NOTES
    - No supabase CLI, no psql, no network credentials required.
    - Re-runnable: the container and schemas are reset each run.
    - Exit code 0 = all migrations applied and all checks passed.
#>
[CmdletBinding()]
param(
    [string]$ContainerName = 'exammind-migration-check',
    [string]$Image = 'pgvector/pgvector:pg16',
    [int]$Port = 55432,
    [string]$PostgresPassword = 'local-migration-check',
    [switch]$KeepContainer
)

# Native docker/psql commands write progress to stderr; that is normal output
# for them, not a PowerShell error, so exit codes are checked explicitly.
$ErrorActionPreference = 'Continue'
$PSDefaultParameterValues['Out-File:Encoding'] = 'utf8'

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$migrationsDir = Join-Path $repoRoot 'supabase\migrations'
$staging = Join-Path $repoRoot 'scripts\local-migration-check'
$workDir = '/tmp/exammind-check'
$env:PGPASSWORD = $PostgresPassword

function Write-Step($message) {
    Write-Host ""
    Write-Host "==> $message" -ForegroundColor Cyan
}

function Invoke-Native {
    param(
        [string]$Executable,
        [string[]]$Arguments,
        [switch]$ShowOutput
    )
    $output = & $Executable @Arguments 2>&1
    $code = $LASTEXITCODE
    if ($ShowOutput -and $output) { $output | ForEach-Object { Write-Host "    $_" } }
    if ($code -ne 0) {
        throw "Command failed (exit $code): $Executable $($Arguments -join ' ')`n$($output -join "`n")"
    }
    return @{ ExitCode = $code; Output = ($output -join "`n") }
}

# ---------------------------------------------------------------------------
Write-Step 'Preparing a local Postgres (pgvector) container'
# ---------------------------------------------------------------------------
$existing = Invoke-Native -Executable 'docker' -Arguments @(
    'ps', '-a', '--filter', "name=$ContainerName", '--format', '{{.Names}}'
)
if ($existing.Output -split "`n" -contains $ContainerName) {
    Write-Host '    removing previous container'
    Invoke-Native -Executable 'docker' -Arguments @('rm', '-f', $ContainerName) | Out-Null
}

Invoke-Native -Executable 'docker' -Arguments @(
    'run', '-d',
    '--name', $ContainerName,
    '-e', "POSTGRES_PASSWORD=$PostgresPassword",
    '-e', 'POSTGRES_DB=postgres',
    '-p', "${Port}:5432",
    $Image
) | Out-Null
Write-Host "    container started from $Image"

# Wait for readiness (the entrypoint creates the default DB asynchronously).
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
    & docker exec -e "PGPASSWORD=$PostgresPassword" $ContainerName pg_isready -U postgres -d postgres 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $ready) { throw 'Postgres container did not become ready in time.' }
Write-Host '    container is ready'

# ---------------------------------------------------------------------------
Write-Step 'Staging migration files inside the container'
# ---------------------------------------------------------------------------
Invoke-Native -Executable 'docker' -Arguments @(
    'exec', $ContainerName, 'sh', '-c', "rm -rf $workDir && mkdir -p $workDir/migrations $workDir/harness"
) | Out-Null

# Copy files one by one. Copying the whole folder would nest it
# (migrations/migrations) because `docker cp` uses the source folder name.
Get-ChildItem -Path $migrationsDir -Filter '*.sql' | ForEach-Object {
    Invoke-Native -Executable 'docker' -Arguments @(
        'cp', $_.FullName, "${ContainerName}:$workDir/migrations/$($_.Name)"
    ) | Out-Null
}
foreach ($harnessFile in @('supabase-shim.sql', 'behavior-checks.sql')) {
    $source = Join-Path $staging $harnessFile
    if (Test-Path $source) {
        Invoke-Native -Executable 'docker' -Arguments @(
            'cp', $source, "${ContainerName}:$workDir/harness/$harnessFile"
        ) | Out-Null
    }
}
Write-Host '    staged into the container'

function Invoke-Psql {
    param([string]$File, [string]$Label)
    $result = Invoke-Native -Executable 'docker' -Arguments @(
        'exec', '-e', "PGPASSWORD=$PostgresPassword", $ContainerName,
        'psql', '-U', 'postgres', '-d', 'postgres',
        '-v', 'ON_ERROR_STOP=1', '-q',
        '-f', "$workDir/$File"
    )
    $text = $result.Output
    if ($LASTEXITCODE -ne 0) {
        throw "FAILED: $Label`n$text"
    }
    if ($text -match '(?m)^\s*(ERROR|FATAL)') {
        throw "FAILED (error reported by psql): $Label`n$text"
    }
    Write-Host "    ok: $Label" -ForegroundColor Green
    return $text
}

# ---------------------------------------------------------------------------
Write-Step 'Resetting the target schemas'
# ---------------------------------------------------------------------------
Invoke-Native -Executable 'docker' -Arguments @(
    'exec', '-e', "PGPASSWORD=$PostgresPassword", $ContainerName,
    'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1',
    '-c', 'DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS auth CASCADE; DROP SCHEMA IF EXISTS extensions CASCADE;',
    '-c', 'CREATE SCHEMA public;',
    '-c', "COMMENT ON SCHEMA public IS 'standard public schema';"
) | Out-Null
Write-Host '    public, auth, extensions reset'

# ---------------------------------------------------------------------------
Write-Step 'Applying the Supabase compatibility shim'
# ---------------------------------------------------------------------------
Invoke-Psql -File 'harness/supabase-shim.sql' -Label 'supabase-shim.sql'

# ---------------------------------------------------------------------------
Write-Step 'Applying every migration in filename order'
# ---------------------------------------------------------------------------
$migrations = Get-ChildItem -Path $migrationsDir -Filter '*.sql' | Sort-Object Name
if ($migrations.Count -eq 0) { throw 'No migration files found.' }

$applied = 0
foreach ($migration in $migrations) {
    Invoke-Psql -File "migrations/$($migration.Name)" -Label $migration.Name
    $applied++
}
Write-Host "    $applied migrations applied in order"

# ---------------------------------------------------------------------------
Write-Step 'Running behavioural checks (RLS, points, rate limits, reviews)'
# ---------------------------------------------------------------------------
$checkOutput = Invoke-Psql -File 'harness/behavior-checks.sql' -Label 'behavior-checks.sql'
$checkOutput -split "`n" |
    Where-Object { $_ -match 'CHECK' } |
    ForEach-Object { Write-Host "    $_" -ForegroundColor Gray }

# ---------------------------------------------------------------------------
Write-Step 'Summary of created objects'
# ---------------------------------------------------------------------------
$summary = Invoke-Native -Executable 'docker' -Arguments @(
    'exec', '-e', "PGPASSWORD=$PostgresPassword", $ContainerName,
    'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-t', '-A', '-F', ' | ',
    '-c', "SELECT 'tables', count(*) FROM information_schema.tables WHERE table_schema = 'public'
UNION ALL SELECT 'rls_tables', count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
UNION ALL SELECT 'policies', count(*) FROM pg_policies WHERE schemaname = 'public'
UNION ALL SELECT 'functions', count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
UNION ALL SELECT 'triggers', count(*) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal
ORDER BY 1;"
)
$summary.Output -split "`n" | Where-Object { $_.Trim() } | ForEach-Object { Write-Host "    $_" }

if (-not $KeepContainer) {
    Write-Step 'Removing the validation container'
    Invoke-Native -Executable 'docker' -Arguments @('rm', '-f', $ContainerName) | Out-Null
}

Write-Host ""
Write-Host 'MIGRATION VALIDATION PASSED' -ForegroundColor Green
Write-Host ('Apply order used: shim -> ' + (($migrations | ForEach-Object { $_.Name }) -join ' -> '))