# Start the PRISM backend as containers on Windows (PowerShell 5.1 or 7). macOS/Linux/WSL users: scripts/stack.sh.
#
#   scripts\stack.ps1 up            the backend: API, worker, Postgres, Qdrant, decision model (writes .env on the first run)
#   scripts\stack.ps1 up -Full      the same plus the admin app and the frontend (builds their images too)
#   scripts\stack.ps1 intake on     start building the data from the live World Bank APIs   (off: pause it; status: show)
#   scripts\stack.ps1 status        containers, API health and the intake switch
#   scripts\stack.ps1 logs [name]   follow the logs (api, worker, laya, admin, frontend, ...)
#   scripts\stack.ps1 password      show the admin login again
#   scripts\stack.ps1 down          stop (the data stays in the volumes)
# The commands after `up` work on whichever stack is running (backend only, or full).
# If PowerShell refuses to run it: powershell -ExecutionPolicy Bypass -File scripts\stack.ps1 up
param([string]$Command = "up", [string]$Arg = "", [switch]$Full)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\backend")   # the stack's files (.env, compose.yaml) are in backend\; the whole-stack compose.yaml is one folder up
$Root = (Resolve-Path "..").Path
$Port = 8100
$UseFull = $Full -or ($Arg -eq "--full")
if ($Arg -eq "--full") { $Arg = "" }

function Test-FullRunning {   # is the full stack (repo-root compose.yaml) up?
    if (-not ((Test-Path (Join-Path $Root "compose.yaml")) -and (Test-Path .env))) { return $false }
    Push-Location $Root
    try { $ids = docker compose --env-file backend/.env ps -q api 2>$null } finally { Pop-Location }
    return [bool]$ids
}

function Invoke-Dc {   # docker compose against the stack in use
    if ($UseFull -or (Test-FullRunning)) {
        Push-Location $Root
        try { docker compose --env-file backend/.env @args } finally { Pop-Location }
    } else {
        docker compose @args
    }
}

function Need-Docker {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Host "Docker is not installed. Install Docker Desktop (WSL 2 backend), then run this again."; exit 1 }
    docker info *> $null
    if ($LASTEXITCODE -ne 0) { Write-Host "Docker is installed but not running. Start Docker Desktop and run this again."; exit 1 }
    docker compose version *> $null
    if ($LASTEXITCODE -ne 0) { Write-Host "The 'docker compose' plugin is missing. Update Docker Desktop."; exit 1 }
}

function New-Secret {   # 24 random letters and digits
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
    ([Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
}

function Get-Value([string]$Key) {
    $line = Get-Content .env | Where-Object { $_ -match "^$Key=" } | Select-Object -First 1
    if ($line) { return ($line -replace "^$Key=", "").Trim() } else { return "" }
}

function Set-IfEmpty([string]$Key, [string]$Value) {
    if (Get-Value $Key) { return }
    $text = [IO.File]::ReadAllText((Resolve-Path .env))
    $text = [regex]::Replace($text, "(?m)^$Key=.*$", { param($m) "$Key=$Value" })
    [IO.File]::WriteAllText((Join-Path (Get-Location) ".env"), $text, (New-Object Text.UTF8Encoding $false))   # no BOM: docker compose would read it as part of the first key
}

function Show-Login {   # the admin sign-in, printed where the user will see it and can copy it
    if (-not (Test-Path .env)) { Write-Host "Not set up yet: run up first."; exit 1 }
    Write-Host ""
    Write-Host "=============================================================="
    Write-Host " YOUR LOGIN FOR THE ADMIN PAGE. Please copy it now:"
    if ($UseFull -or (Test-FullRunning)) { $a = $env:PRISM_ADMIN_PORT; if (-not $a) { $a = "3100" }; Write-Host "   Address:   http://localhost:$a" } else { Write-Host "   (the admin page starts with -Full; the API is http://127.0.0.1:$Port)" }
    Write-Host "   Username:  $(Get-Value 'PROCINTEL_ADMIN_USER')"
    Write-Host "   Password:  $(Get-Value 'PROCINTEL_ADMIN_PASSWORD')"
    Write-Host " It is also saved in $((Get-Location).Path)\.env (the PROCINTEL_ADMIN_PASSWORD line)."
    Write-Host " Keep it private. To see it again:  scripts\stack.ps1 password"
    Write-Host "=============================================================="
}

switch ($Command) {
    "up" {
        Need-Docker
        if (-not (Test-Path .env)) { Copy-Item .env.stack.example .env }
        Set-IfEmpty "PROCINTEL_ADMIN_PASSWORD" (New-Secret)
        Set-IfEmpty "PROCINTEL_API_TOKEN" ((New-Secret) + (New-Secret))
        Write-Host "Starting the stack (the first run builds the images and downloads the decision model; several minutes)..."
        Invoke-Dc up -d --build
        if ($LASTEXITCODE -ne 0) { Write-Host "docker compose failed; see the messages above."; exit 1 }
        Write-Host -NoNewline "Waiting for the API"
        $ok = $false
        for ($i = 0; $i -lt 90 -and -not $ok; $i++) {
            try { Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3 | Out-Null; $ok = $true }
            catch { Write-Host -NoNewline "."; Start-Sleep -Seconds 2 }
        }
        Write-Host ""
        if (-not $ok) { Write-Host "The API did not answer in 3 minutes. See: scripts\stack.ps1 logs api"; exit 1 }
        Write-Host "API is up:  http://127.0.0.1:$Port   (docs: /docs)"
        if ($UseFull) { Write-Host "Admin app:  http://localhost:3100   Frontend: http://localhost:3000" }
        Write-Host "Models: set the answer model, the judge and the embedding model in the admin app (Settings page, Models); they apply without a restart."
        Write-Host "Set the embedding model BEFORE switching intake on: once passages are embedded it cannot change without embedding them again."
        Write-Host "Data intake starts OFF, so nothing is fetched yet. Turn it on in the admin app (Data page), or run:"
        Write-Host "  scripts\stack.ps1 intake on"
        Show-Login
    }
    "password" { Show-Login }
    "intake" { Need-Docker; if (-not $Arg) { $Arg = "status" }; Invoke-Dc exec -T api python -m procintel.core.intake $Arg }
    "status" {
        Need-Docker
        Invoke-Dc ps
        try { Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 5 | ConvertTo-Json -Compress } catch { Write-Host "API not answering" }
        Invoke-Dc exec -T api python -m procintel.core.intake status
    }
    "logs" { Need-Docker; if (-not $Arg) { $Arg = "api" }; Invoke-Dc logs -f --tail 100 $Arg }
    "down" { Need-Docker; Invoke-Dc down }
    default { Write-Host "usage: scripts\stack.ps1 up [-Full] | intake on|off|status | status | logs [service] | password | down"; exit 1 }
}
