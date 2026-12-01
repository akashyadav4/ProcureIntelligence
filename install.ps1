# PRISM one-line install for Windows PowerShell (5.1 or 7):
#
#   irm https://raw.githubusercontent.com/akashyadav4/ProcureIntelligence/main/install.ps1 | iex
#
# Downloads the project (no Git needed) into %USERPROFILE%\prism, then starts everything fully local, no containers (needs
# Python 3.13 and Node.js 20.9+). Settings, all optional, set before the command:
#   $env:PRISM_DIR = "C:\prism"     where to put it             $env:PRISM_REF = "dev"   branch or tag to download (default main)
#   $env:PRISM_MODE = "docker"      native (default) | docker | auto (Docker if installed and running, else native)
#   $env:PRISM_FULL = "0"           the backend only
#   $env:PRISM_START = "0"          only download, and print the command to run
# Prefer to read it first?  irm <the link above> -OutFile install.ps1 ; notepad install.ps1 ; .\install.ps1
function Install-Prism {
    $ErrorActionPreference = "Stop"
    $ProgressPreference = "SilentlyContinue"
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
    $repo = "akashyadav4/ProcureIntelligence"
    $dir = if ($env:PRISM_DIR) { $env:PRISM_DIR } else { Join-Path $HOME "prism" }
    $ref = if ($env:PRISM_REF) { $env:PRISM_REF } else { "main" }
    $mode = if ($env:PRISM_MODE) { $env:PRISM_MODE } else { "native" }
    $full = ($env:PRISM_FULL -ne "0")
    $start = ($env:PRISM_START -ne "0")

    # 2. Docker or not
    if ($mode -eq "auto") {
        $mode = "native"
        if (Get-Command docker -ErrorAction SilentlyContinue) {
            docker info *> $null
            if ($LASTEXITCODE -eq 0) { docker compose version *> $null; if ($LASTEXITCODE -eq 0) { $mode = "docker" } }
        }
    }
    if ($mode -notin @("docker", "native")) { throw "PRISM_MODE must be native, docker or auto." }
    # 0. what must be installed first (checked before anything is downloaded)
    if ($mode -ne "docker") {
        $havePy = $false
        foreach ($t in @(@("py", "-3.13"), @("python3.13"), @("python3"), @("python"))) {
            if (-not (Get-Command $t[0] -ErrorAction SilentlyContinue)) { continue }
            $extra = @(); if ($t.Count -gt 1) { $extra = $t[1..($t.Count - 1)] }
            $out = & $t[0] @extra -c "import sys; print('yes' if sys.version_info[:2] == (3, 13) else '')" 2>$null
            if ($LASTEXITCODE -eq 0 -and "$out".Trim() -eq "yes") { $havePy = $true; break }
        }
        $haveNode = $true
        if ($full) {
            $haveNode = $false
            if (Get-Command node -ErrorAction SilentlyContinue) { try { if ([version]((node -v).TrimStart("v")) -ge [version]"20.9") { $haveNode = $true } } catch { } }
        }
        if (-not $havePy -or -not $haveNode) {
            Write-Host "Before this can work you need to install two free programs:"
            if (-not $havePy) { Write-Host "  - Python 3.13   https://www.python.org/downloads/   (choose 'Install for me only' and tick 'Add python.exe to PATH')" }
            if (-not $haveNode) { Write-Host "  - Node.js (the LTS version)   https://nodejs.org" }
            Write-Host "Install them, open a NEW PowerShell window, and run the same command again."
            return
        }
    }

    # 1. the files
    if (Test-Path (Join-Path $dir ".git")) {
        Write-Host "Using the Git checkout in $dir (not overwriting it)."
    } else {
        Write-Host "Downloading PRISM ($ref) into $dir ..."
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ("prism-" + [Guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Force -Path $tmp | Out-Null
        try {
            $zip = Join-Path $tmp "prism.zip"
            try { Invoke-WebRequest "https://github.com/$repo/archive/$ref.zip" -OutFile $zip -UseBasicParsing }
            catch { throw "Could not download https://github.com/$repo/archive/$ref.zip (is github.com reachable, and is '$ref' a branch or tag?)." }
            Expand-Archive -Path $zip -DestinationPath $tmp -Force
            $inner = Get-ChildItem $tmp -Directory | Select-Object -First 1
            New-Item -ItemType Directory -Force -Path $dir | Out-Null
            Copy-Item -Path (Join-Path $inner.FullName "*") -Destination $dir -Recurse -Force
        } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    }
    if (-not (Test-Path (Join-Path $dir "scripts\stack.ps1"))) { throw "$ref has no scripts folder yet: try `$env:PRISM_REF = 'main' or 'dev'." }

    $flag = if ($full) { "-Full" } else { "" }
    Write-Host "Mode: $mode$(if ($full) { ' (whole stack)' } else { ' (backend only)' })."

    $stack = Join-Path $dir "scripts\stack.ps1"; $native = Join-Path $dir "scripts\native.ps1"
    if (-not $start) {
        $cmd = if ($mode -eq "docker") { "scripts\stack.ps1 up $flag" } else { "scripts\native.ps1 setup $flag ; scripts\native.ps1 up $flag" }
        Write-Host "Downloaded. To start it:  cd $dir ; $cmd"
        return
    }

    # 3. start (each script in its own PowerShell, so an execution policy that blocks scripts does not matter and a failure does not close this window)
    Push-Location $dir
    try {
        $ps = "powershell"; if (-not (Get-Command powershell -ErrorAction SilentlyContinue)) { $ps = "pwsh" }
        if ($mode -eq "docker") {
            & $ps -NoProfile -ExecutionPolicy Bypass -File $stack up $flag
            if ($LASTEXITCODE -ne 0) { throw "stack.ps1 did not finish; see the messages above." }
        } else {
            & $ps -NoProfile -ExecutionPolicy Bypass -File $native setup $flag
            if ($LASTEXITCODE -ne 0) { throw "native.ps1 setup did not finish; see the messages above." }
            & $ps -NoProfile -ExecutionPolicy Bypass -File $native up $flag
            if ($LASTEXITCODE -ne 0) { throw "native.ps1 up did not finish; see the messages above." }
        }
    } finally { Pop-Location }
    Write-Host ""
    Write-Host "Installed in $dir. Later:  cd $dir ; scripts\$(if ($mode -eq 'docker') { 'stack' } else { 'native' }).ps1 status | logs | down"
    Write-Host "Step by step, and what to do next (sign in, set the models, switch data intake on): $dir\scripts\README.md"
    # last, so it is the first thing the user sees and copies
    $ps = "powershell"; if (-not (Get-Command powershell -ErrorAction SilentlyContinue)) { $ps = "pwsh" }
    $script = if ($mode -eq "docker") { $stack } else { $native }
    Push-Location $dir
    try { & $ps -NoProfile -ExecutionPolicy Bypass -File $script password $flag } finally { Pop-Location }
}
Install-Prism
