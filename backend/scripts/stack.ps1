# Start the PRISM backend as containers on Windows (PowerShell 5.1 or 7). macOS/Linux/WSL users: scripts/stack.sh.
#
#   scripts\stack.ps1 up            write .env on the first run, build and start everything, wait until the API answers
#   scripts\stack.ps1 intake on     start building the data from the live World Bank APIs   (off: pause it; status: show)
#   scripts\stack.ps1 status        containers, API health and the intake switch
#   scripts\stack.ps1 logs [name]   follow the logs (api, worker, laya, ...)
#   scripts\stack.ps1 down          stop (the data stays in the volumes)
# If PowerShell refuses to run it: powershell -ExecutionPolicy Bypass -File scripts\stack.ps1 up
param([string]$Command = "up", [string]$Arg = "")
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$Port = 8100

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

switch ($Command) {
    "up" {
        Need-Docker
        if (-not (Test-Path .env)) { Copy-Item .env.stack.example .env }
        Set-IfEmpty "PROCINTEL_ADMIN_PASSWORD" (New-Secret)
        Set-IfEmpty "PROCINTEL_API_TOKEN" ((New-Secret) + (New-Secret))
        $missing = @("PROCINTEL_LLM_MODEL", "PROCINTEL_EMBED_MODEL") | Where-Object { -not (Get-Value $_) }
        if ($missing) {
            Write-Host "Fill in the models in $((Get-Location).Path)\.env first (empty: $($missing -join ', ')), then run this again."
            Write-Host "The comments in .env explain what goes where."
            exit 1
        }
        Write-Host "Starting the stack (the first run builds the image and downloads the decision model; a few minutes)..."
        docker compose up -d --build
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
        Write-Host "Sign in as: $(Get-Value 'PROCINTEL_ADMIN_USER'), password and API token are in $((Get-Location).Path)\.env"
        Write-Host "Data intake starts OFF, so nothing is fetched yet. Turn it on in the admin portal (Data > intake), or run:"
        Write-Host "  scripts\stack.ps1 intake on"
    }
    "intake" { Need-Docker; if (-not $Arg) { $Arg = "status" }; docker compose exec -T api python -m procintel.core.intake $Arg }
    "status" {
        Need-Docker
        docker compose ps
        try { Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 5 | ConvertTo-Json -Compress } catch { Write-Host "API not answering" }
        docker compose exec -T api python -m procintel.core.intake status
    }
    "logs" { Need-Docker; if (-not $Arg) { $Arg = "api" }; docker compose logs -f --tail 100 $Arg }
    "down" { Need-Docker; docker compose down }
    default { Write-Host "usage: scripts\stack.ps1 up | intake on|off|status | status | logs [service] | down"; exit 1 }
}
