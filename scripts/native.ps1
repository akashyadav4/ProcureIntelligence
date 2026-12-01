# PRISM without Docker on Windows (PowerShell 5.1 or 7). The Docker way is scripts\stack.ps1; macOS/Linux/WSL: scripts/native.sh.
#
#   scripts\native.ps1 setup [-Full]     install what is needed: Python packages, the decision model; with -Full also the
#                                                admin app and the frontend (npm install and build)
#   scripts\native.ps1 up [-Full]        start everything as plain processes and wait until the API answers
#   scripts\native.ps1 intake on|off|status   start / pause / show the data build from the live World Bank APIs
#   scripts\native.ps1 status | logs [api|laya|admin|frontend] | password | down
#
# Needs Python 3.13 (python.org, "Install for me only" needs no administrator rights) and, for -Full, Node.js 20.9 or later
# (the zip from nodejs.org needs no installer). Downloads go to .native\ (git-ignored): the decision model runtime (llama.cpp,
# 25 MB) and the decision model (Laya, 0.45 GB). Storage is DuckDB files in backend\data: no Postgres, no Qdrant, no Docker.
# If PowerShell refuses to run it: powershell -ExecutionPolicy Bypass -File scripts\native.ps1 up
param([string]$Command = "up", [string]$Arg = "", [switch]$Full)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"   # Invoke-WebRequest is very slow with its progress bar

# Windows PowerShell 5.1 turns any text a program writes to stderr into a stop error (python3.exe, pip and npm all do).
# Run external programs through this so a warning is just text and the exit code decides.
function Invoke-Native([scriptblock]$Block) {
    $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    try { & $Block } finally { $ErrorActionPreference = $old }
}
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Backend = Join-Path $Root "backend"
$Native = Join-Path $Root ".native"
$Run = Join-Path $Native "run"; $Logs = Join-Path $Native "logs"; $Bin = Join-Path $Native "bin"; $Models = Join-Path $Native "models"
foreach ($d in $Run, $Logs, $Bin, $Models, (Join-Path $Native "cache")) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
# Isolation: everything this script installs or caches stays inside the PRISM folder (.native\, backend\.venv, node_modules),
# nothing goes to the system or your user profile. Deleting the folder removes it all.
$env:PIP_CACHE_DIR = Join-Path $Native "cache\pip"; $env:npm_config_cache = Join-Path $Native "cache\npm"
$env:UV_CACHE_DIR = Join-Path $Native "cache\uv"; $env:PIP_DISABLE_PIP_VERSION_CHECK = "1"; $env:NEXT_TELEMETRY_DISABLED = "1"
$OnWindows = ($env:OS -eq "Windows_NT")
function Port($name, $default) { $v = [Environment]::GetEnvironmentVariable($name); if ($v) { return $v } else { return $default } }
$ApiPort = Port "PRISM_API_PORT" "8100"; $AdminPort = Port "PRISM_ADMIN_PORT" "3100"
$FrontendPort = Port "PRISM_FRONTEND_PORT" "3000"; $LayaPort = Port "PRISM_LAYA_PORT" "8092"
$UseFull = $Full -or ($Arg -eq "--full")
if ($Arg -eq "--full") { $Arg = "" }
$EnvFile = Join-Path $Backend ".env"

function Stop-Here($msg) { Write-Host $msg; exit 1 }

function Get-VenvPython {
    foreach ($p in (Join-Path $Backend ".venv\Scripts\python.exe"), (Join-Path $Backend ".venv/bin/python")) { if (Test-Path $p) { return $p } }
    return $null
}

# the private Node.js that install.ps1 may have installed (.native\tools\node)
$PrivateNode = Join-Path $Native "tools\node"
if (Test-Path (Join-Path $PrivateNode "node.exe")) { $env:PATH = "$PrivateNode$([IO.Path]::PathSeparator)$env:PATH" }

function Find-Python {   # a Python 3.13: the launcher, then python3.13, python3, python; or the private one that install.ps1 may have installed
    $tries = @(@("py", "-3.13"), @("python3.13"), @("python3"), @("python"))
    $pp = Join-Path $Native "tools\python-path"
    if (Test-Path $pp) { $priv = (Get-Content $pp -Raw).Trim(); if ($priv) { $tries += ,@($priv) } }
    foreach ($t in $tries) {
        if (-not (Get-Command $t[0] -ErrorAction SilentlyContinue)) { continue }
        $extra = @(); if ($t.Count -gt 1) { $extra = $t[1..($t.Count - 1)] }
        $out = Invoke-Native { & $t[0] @extra -c "import sys; print(sys.executable if sys.version_info[:2] == (3, 13) else '')" 2>$null }
        if ($LASTEXITCODE -eq 0 -and $out) { return "$out".Trim() }
    }
    return $null
}

function Test-Node {
    if (-not ((Get-Command node -ErrorAction SilentlyContinue) -and (Get-Command npm -ErrorAction SilentlyContinue))) {
        Stop-Here "Node.js 20.9 or later is needed for -Full (https://nodejs.org: the Windows zip needs no installer or administrator rights; unzip it and add its folder to PATH)."
    }
    $v = [version]((Invoke-Native { node -v 2>$null }).TrimStart("v"))
    if ($v -lt [version]"20.9") { Stop-Here "Node.js is too old (v$v); 20.9 or later is needed." }
}

function Find-LlamaServer {
    $c = Get-Command llama-server -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    $f = Get-ChildItem -Path $Bin -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -in @("llama-server.exe", "llama-server") } | Select-Object -First 1
    if ($f) { return $f.FullName }
    return $null
}

function Get-Llama {
    if (Find-LlamaServer) { return }
    $arch = if ("$env:PROCESSOR_ARCHITECTURE" -eq "ARM64") { "arm64" } else { "x64" }
    Write-Host "Downloading the llama.cpp runtime (win-cpu-$arch)..."
    $url = $null
    try {
        $rels = Invoke-RestMethod "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=3" -UseBasicParsing
        foreach ($r in $rels) { foreach ($a in $r.assets) { if (-not $url -and $a.name -like "llama-b*-bin-win-cpu-$arch.zip") { $url = $a.browser_download_url } } }
    } catch { }
    if (-not $url) { Stop-Here "Could not find the llama.cpp download (is github.com reachable?). Download llama-b...-bin-win-cpu-x64.zip from https://github.com/ggml-org/llama.cpp/releases, unzip it into $Bin, and run again." }
    $zip = Join-Path $Bin "llama.zip"
    Invoke-WebRequest $url -OutFile $zip -UseBasicParsing
    Expand-Archive -Path $zip -DestinationPath $Bin -Force
    Remove-Item $zip
    if (-not (Find-LlamaServer)) { Stop-Here "llama-server was not in the download; see $Bin." }
}

function Get-Model {
    $m = Join-Path $Models "Laya-Q8_0.gguf"
    if ((Test-Path $m) -and ((Get-Item $m).Length -gt 1MB)) { return }
    Write-Host "Downloading the decision model Laya (0.45 GB)..."
    try { Invoke-WebRequest "https://huggingface.co/ggml-org/Laya-GGUF/resolve/main/Laya-Q8_0.gguf" -OutFile $m -UseBasicParsing }
    catch { Stop-Here "Could not download the decision model (is huggingface.co reachable?). Save Laya-Q8_0.gguf from https://huggingface.co/ggml-org/Laya-GGUF into $Models and run again." }
}

function New-Secret {
    $bytes = New-Object byte[] 48
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
    ([Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', '').Substring(0, 24)
}

function Get-Value([string]$Key) {
    $line = Get-Content $EnvFile | Where-Object { $_ -match "^$Key=" } | Select-Object -First 1
    if ($line) { return ($line -replace "^$Key=", "").Trim() } else { return "" }
}

function Set-IfEmpty([string]$Key, [string]$Value) {
    if (Get-Value $Key) { return }
    $text = [IO.File]::ReadAllText($EnvFile)
    $text = [regex]::Replace($text, "(?m)^$Key=.*$", { param($m) "$Key=$Value" })
    [IO.File]::WriteAllText($EnvFile, $text, (New-Object Text.UTF8Encoding $false))   # no BOM
}

function Initialize-Env {
    if (-not (Test-Path $EnvFile)) { Copy-Item (Join-Path $Backend ".env.stack.example") $EnvFile }
    Set-IfEmpty "PROCINTEL_ADMIN_PASSWORD" (New-Secret)
    Set-IfEmpty "PROCINTEL_API_TOKEN" ((New-Secret) + (New-Secret))
}

function Import-Env {   # the settings of backend\.env into this process (children inherit them), plus what a native run needs
    foreach ($line in Get-Content $EnvFile) {
        if ($line -match '^\s*#' -or $line -notmatch '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') { continue }
        $v = $Matches[2].Trim()
        if ($v.Length -ge 2 -and (($v.StartsWith("'") -and $v.EndsWith("'")) -or ($v.StartsWith('"') -and $v.EndsWith('"')))) { $v = $v.Substring(1, $v.Length - 2) }
        [Environment]::SetEnvironmentVariable($Matches[1], $v)
    }
    if (-not $env:PROCINTEL_INTAKE_DEFAULT) { $env:PROCINTEL_INTAKE_DEFAULT = "off" }
    $env:PROCINTEL_DECIDE_API_BASE = "http://127.0.0.1:$LayaPort"
    $env:PROCINTEL_JOBS = "1"
    if (-not $env:PROCINTEL_COOKIE_SECURE) { $env:PROCINTEL_COOKIE_SECURE = "0" }   # plain http on this machine
    $env:PYTHONPATH = Join-Path $Backend "src"
}

function Show-Login {   # the "ready" box: both addresses, the admin login, and what to do next, in plain words
    if (-not (Test-Path $EnvFile)) { Stop-Here "Not set up yet: run up first." }
    $isFull = ($UseFull -or (Get-PidOf "admin")); $ff = if ($isFull) { " -Full" } else { "" }
    $user = Get-Value "PROCINTEL_ADMIN_USER"; $pw = Get-Value "PROCINTEL_ADMIN_PASSWORD"
    Write-Host ""
    Write-Host "=============================================================="
    Write-Host " PRISM IS READY.  Please copy this now:"
    Write-Host ""
    if ($isFull) {
        Write-Host "   Admin page   http://127.0.0.1:$AdminPort"
        Write-Host "      Username  $user"
        Write-Host "      Password  $pw"
        Write-Host ""
        Write-Host "   The app      http://127.0.0.1:$FrontendPort"
    } else {
        Write-Host "   Only the backend is running (the admin page and the app start with -Full)."
        Write-Host "   Backend      http://127.0.0.1:$ApiPort"
        Write-Host "      Username  $user"
        Write-Host "      Password  $pw"
    }
    Write-Host ""
    Write-Host " WHAT TO DO NEXT (the first time only)"
    Write-Host "   1. Open the admin page and sign in with the username and password above."
    Write-Host "   2. Go to Settings, then Models. Enter your three AI models (answer, search, check)."
    Write-Host "      Do the search model first: it cannot be changed once data is loaded."
    Write-Host "   3. Go to the Data page and switch data intake on. PRISM then loads the World Bank data."
    Write-Host "      This takes a while. You can watch it on the Jobs page."
    Write-Host "      (For a quick first try, set 'Reports to load first' to 20 in Settings before this.)"
    Write-Host "   4. Open the app and start using it."
    Write-Host ""
    Write-Host " LATER   (in PowerShell, in the folder $Root)"
    Write-Host "   Stop:              scripts\native.ps1 down"
    Write-Host "   Start again:       scripts\native.ps1 up$ff"
    Write-Host "   Show this again:   scripts\native.ps1 password$ff"
    Write-Host " The password is also saved in $EnvFile (the PROCINTEL_ADMIN_PASSWORD line). Keep it private."
    Write-Host "=============================================================="
}

function Get-PidOf($name) {
    $f = Join-Path $Run "$name.pid"
    if (-not (Test-Path $f)) { return $null }
    $id = [int](Get-Content $f)
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) { return $id } else { return $null }
}

function Start-Named($name, $exe, $arguments, $workDir) {   # detached; pid in .native\run, output in .native\logs
    $existing = Get-PidOf $name
    if ($existing) { Write-Host "  $name already running (pid $existing)"; return }
    # Start-Process joins the arguments with spaces and no quotes, so quote any that contain a space (a Windows user name often has one)
    $argList = @($arguments | ForEach-Object { if ("$_" -match '\s') { '"' + $_ + '"' } else { "$_" } })
    $sp = @{
        FilePath = $exe; ArgumentList = $argList; WorkingDirectory = $workDir; PassThru = $true
        RedirectStandardOutput = (Join-Path $Logs "$name.log"); RedirectStandardError = (Join-Path $Logs "$name.err.log")
    }
    if ($OnWindows) { $sp.WindowStyle = "Hidden" }
    $p = Start-Process @sp
    Set-Content -Path (Join-Path $Run "$name.pid") -Value $p.Id
    Write-Host "  started $name (pid $($p.Id), log .native\logs\$name.log and $name.err.log)"
}

function Stop-Named($name) {
    $id = Get-PidOf $name
    if ($id) {
        if ($OnWindows) { Invoke-Native { & taskkill /PID $id /T /F *> $null } } else { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
        Write-Host "  stopped $name"
    }
    Remove-Item (Join-Path $Run "$name.pid") -ErrorAction SilentlyContinue
}

function Build-Web([string]$dir) {   # npm ci, build as a standalone server, copy the static files next to it
    $d = Join-Path $Root $dir
    Push-Location $d
    try {
        Invoke-Native { npm ci --no-audit --no-fund 2>&1 | ForEach-Object { "$_" } }; if ($LASTEXITCODE -ne 0) { Stop-Here "npm ci failed in $dir" }
        $env:NEXT_OUTPUT = "standalone"; $env:NEXT_TELEMETRY_DISABLED = "1"
        Invoke-Native { npm run build 2>&1 | ForEach-Object { "$_" } }
        if ($LASTEXITCODE -ne 0) { Write-Host "Build stopped; trying once more (a Next.js security reminder stops the first build once)..."; Invoke-Native { npm run build 2>&1 | ForEach-Object { "$_" } } }
        if ($LASTEXITCODE -ne 0) { Stop-Here "the $dir build failed" }
    } finally { Pop-Location; Remove-Item Env:NEXT_OUTPUT -ErrorAction SilentlyContinue }
    $sa = Join-Path $d ".next\standalone"
    New-Item -ItemType Directory -Force -Path (Join-Path $sa ".next") | Out-Null
    foreach ($x in (Join-Path $sa ".next\static"), (Join-Path $sa "public")) { if (Test-Path $x) { Remove-Item $x -Recurse -Force } }
    Copy-Item (Join-Path $d ".next\static") (Join-Path $sa ".next\static") -Recurse
    if (Test-Path (Join-Path $d "public")) { Copy-Item (Join-Path $d "public") (Join-Path $sa "public") -Recurse }
}

switch ($Command) {
    "setup" {
        $py = Find-Python
        if (-not $py) { Stop-Here "Python 3.13 is needed (https://www.python.org/downloads/: choose 'Install for me only', no administrator rights; tick 'Add python.exe to PATH')." }
        Write-Host "Python: $py"
        if (-not (Get-VenvPython)) { Invoke-Native { & $py -m venv (Join-Path $Backend ".venv") 2>&1 | ForEach-Object { "$_" } }; if ($LASTEXITCODE -ne 0) { Stop-Here "Could not create the virtual environment." } }
        $vpy = Get-VenvPython
        Write-Host "Installing the backend's Python packages (a few minutes the first time)..."
        Invoke-Native { & $vpy -m pip install --quiet --upgrade pip 2>&1 | ForEach-Object { "$_" } }
        Invoke-Native { & $vpy -m pip install --quiet -r (Join-Path $Backend "requirements.lock") 2>&1 | ForEach-Object { "$_" } }
        if ($LASTEXITCODE -ne 0) { Stop-Here "pip install failed: see the messages above (a proxy? set HTTPS_PROXY; a missing wheel? note the package name and tell the team)." }
        Get-Llama; Get-Model
        if ($UseFull) { Test-Node; Write-Host "Building the admin app and the frontend (several minutes)..."; Build-Web "admin"; Build-Web "frontend" }
        Write-Host "Setup done. Next: scripts\native.ps1 up$(if ($UseFull) { ' -Full' })"
    }
    "up" {
        $vpy = Get-VenvPython
        if (-not $vpy) { Stop-Here "Run setup first: scripts\native.ps1 setup$(if ($UseFull) { ' -Full' })" }
        $ls = Find-LlamaServer
        if (-not $ls -or -not (Test-Path (Join-Path $Models "Laya-Q8_0.gguf"))) { Stop-Here "The decision model is missing: run setup first." }
        Initialize-Env; Import-Env
        Write-Host "Starting:"
        Start-Named "laya" $ls @("-m", (Join-Path $Models "Laya-Q8_0.gguf"), "--alias", "laya", "--host", "127.0.0.1", "--port", $LayaPort, "-c", "8192", "-np", "1") $Native
        Start-Named "api" $vpy @("-m", "uvicorn", "procintel.api.app:app", "--host", "127.0.0.1", "--port", $ApiPort) $Backend
        if ($UseFull) {
            foreach ($d in "admin", "frontend") { if (-not (Test-Path (Join-Path $Root "$d\.next\standalone\server.js"))) { Stop-Here "The $d app is not built: run setup -Full first." } }
            $env:HOSTNAME = "127.0.0.1"
            $env:API_URL = "http://127.0.0.1:$ApiPort"; $env:PORT = $AdminPort
            Start-Named "admin" "node" @("server.js") (Join-Path $Root "admin\.next\standalone")
            Remove-Item Env:API_URL
            $env:PROCINTEL_API_URL = "http://127.0.0.1:$ApiPort"; $env:PROCINTEL_MONITORING_TOKEN = $env:PROCINTEL_API_TOKEN; $env:PORT = $FrontendPort
            Start-Named "frontend" "node" @("server.js") (Join-Path $Root "frontend\.next\standalone")
        }
        Write-Host -NoNewline "Waiting for the API"
        $ok = $false
        for ($i = 0; $i -lt 90 -and -not $ok; $i++) {
            try { Invoke-RestMethod "http://127.0.0.1:$ApiPort/health" -TimeoutSec 3 | Out-Null; $ok = $true } catch { Write-Host -NoNewline "."; Start-Sleep -Seconds 2 }
        }
        Write-Host ""
        if (-not $ok) { Stop-Here "The API did not answer in 3 minutes. See .native\logs\api.err.log" }
        Write-Host "API is up:  http://127.0.0.1:$ApiPort   (docs: /docs)"
        if ($UseFull) { Write-Host "Admin app:  http://127.0.0.1:$AdminPort   Frontend: http://127.0.0.1:$FrontendPort" }
        Show-Login
    }
    "password" { Show-Login }
    "intake" {
        if (-not (Test-Path $EnvFile)) { Stop-Here "Not set up yet." }
        if (-not $Arg) { $Arg = "status" }
        $base = "http://127.0.0.1:$ApiPort/v1"
        $login = @{ username = (Get-Value "PROCINTEL_ADMIN_USER"); password = (Get-Value "PROCINTEL_ADMIN_PASSWORD") } | ConvertTo-Json
        try { Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType "application/json" -Body $login -SessionVariable web | Out-Null }
        catch { Stop-Here "Could not sign in to the API as the admin from backend\.env: is it running (native.ps1 up)?" }
        switch ($Arg) {
            "on" { Invoke-RestMethod -Method Post -Uri "$base/data/intake" -WebSession $web -ContentType "application/json" -Body '{"on": true}' | ConvertTo-Json -Depth 5 }
            "off" { Invoke-RestMethod -Method Post -Uri "$base/data/intake" -WebSession $web -ContentType "application/json" -Body '{"on": false}' | ConvertTo-Json -Depth 5 }
            "status" { Invoke-RestMethod -Uri "$base/data/intake" -WebSession $web | ConvertTo-Json -Depth 5 }
            default { Stop-Here "usage: native.ps1 intake on|off|status" }
        }
    }
    "status" {
        foreach ($n in "laya", "api", "admin", "frontend") { $id = Get-PidOf $n; if ($id) { Write-Host "${n}: running (pid $id)" } else { Write-Host "${n}: not running" } }
        try { Invoke-RestMethod "http://127.0.0.1:$ApiPort/health" -TimeoutSec 5 | ConvertTo-Json -Compress } catch { Write-Host "API not answering" }
    }
    "logs" {
        if (-not $Arg) { $Arg = "api" }
        foreach ($f in "$Arg.log", "$Arg.err.log") { $p = Join-Path $Logs $f; if (Test-Path $p) { Write-Host "== $f"; Get-Content $p -Tail 60 } }
    }
    "down" { foreach ($n in "frontend", "admin", "api", "laya") { Stop-Named $n } }
    default { Write-Host "usage: native.ps1 setup [-Full] | up [-Full] | intake on|off|status | status | logs [name] | password | down"; exit 1 }
}
