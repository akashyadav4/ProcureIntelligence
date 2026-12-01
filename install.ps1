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
    # Windows PowerShell 5.1 turns any text a program writes to stderr into a stop error (python3.exe, pip and npm all do).
    # Run external programs through this so a warning is just text and the exit code decides.
    function Invoke-Native([scriptblock]$Block) {
        $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"
        try { & $Block } finally { $ErrorActionPreference = $old }
    }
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
            Invoke-Native { docker info *> $null }
            if ($LASTEXITCODE -eq 0) { Invoke-Native { docker compose version *> $null }; if ($LASTEXITCODE -eq 0) { $mode = "docker" } }
        }
    }
    if ($mode -notin @("docker", "native")) { throw "PRISM_MODE must be native, docker or auto." }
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

    # 2. what you need (native only): a line for each, and an offer to install what is missing, into the PRISM folder only
    $flag = if ($full) { "-Full" } else { "" }
    $tools = Join-Path $dir ".native\tools"
    $env:UV_CACHE_DIR = Join-Path $dir ".native\cache\uv"; $env:UV_PYTHON_INSTALL_DIR = Join-Path $tools "python"; $env:UV_NO_CONFIG = "1"
    $arch = if ("$env:PROCESSOR_ARCHITECTURE" -eq "ARM64") { "arm64" } else { "x64" }

    function Ask([string]$q) {   # y/N on the keyboard; PRISM_YES=1 says yes
        if ($env:PRISM_YES -eq "1") { Write-Host "$q [y/N] y (PRISM_YES=1)"; return $true }
        try { $a = Read-Host "$q [y/N]" } catch { Write-Host "$q [y/N] n (there is no keyboard to ask on; set `$env:PRISM_YES = '1' to say yes)"; return $false }
        return ($a -match '^(y|yes)$')
    }
    function Get-PythonPath {
        $pp = Join-Path $tools "python-path"
        $cands = @(@("py", "-3.13"), @("python3.13"), @("python3"), @("python"))
        if (Test-Path $pp) { $p = (Get-Content $pp -Raw).Trim(); if ($p) { $cands += ,@($p) } }
        foreach ($t in $cands) {
            if (-not (Get-Command $t[0] -ErrorAction SilentlyContinue)) { continue }
            $extra = @(); if ($t.Count -gt 1) { $extra = $t[1..($t.Count - 1)] }
            $out = Invoke-Native { & $t[0] @extra -c "import sys; print(sys.executable if sys.version_info[:2] == (3, 13) else '')" 2>$null }
            if ($LASTEXITCODE -eq 0 -and "$out".Trim()) { return "$out".Trim() }
        }
        return $null
    }
    function Get-NodePath {
        foreach ($c in @("node", (Join-Path $tools "node\node.exe"))) {
            $cmd = Get-Command $c -ErrorAction SilentlyContinue
            if (-not $cmd) { continue }
            try { if ([version]((& $cmd.Source -v).TrimStart("v")) -ge [version]"20.9") { return $cmd.Source } } catch { }
        }
        return $null
    }
    function Get-Text([string]$url) {   # Windows PowerShell 5.1 hands back raw bytes for some content types: always return text
        $c = (Invoke-WebRequest $url -UseBasicParsing).Content
        if ($c -is [byte[]]) { return [Text.Encoding]::UTF8.GetString($c) }
        return "$c"
    }
    function Get-Checked([string]$url, [string]$expectedHash, [string]$out) {
        Invoke-WebRequest $url -OutFile $out -UseBasicParsing
        if (-not $expectedHash) { Remove-Item $out -Force; throw "No checksum to check the download against: not installing it." }
        if ((Get-FileHash $out -Algorithm SHA256).Hash -ne $expectedHash.ToUpper()) { Remove-Item $out -Force; throw "The download did not match its checksum: not installing it." }
    }
    function Install-Node {
        $base = "https://nodejs.org/dist/latest-v24.x"
        $sums = Get-Text "$base/SHASUMS256.txt"
        $file = [regex]::Match($sums, "node-v[0-9.]+-win-$arch\.zip").Value
        if (-not $file) { throw "No Node.js download found for Windows $arch." }
        $hash = [regex]::Match($sums, "([0-9a-fA-F]{64})\s+$([regex]::Escape($file))").Groups[1].Value
        Write-Host "    downloading $file ..."
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ("prism-node-" + [Guid]::NewGuid().ToString("N")); New-Item -ItemType Directory -Force -Path $tmp | Out-Null
        try {
            Get-Checked "$base/$file" $hash (Join-Path $tmp "node.zip")
            Expand-Archive -Path (Join-Path $tmp "node.zip") -DestinationPath $tmp -Force
            $inner = Get-ChildItem $tmp -Directory | Select-Object -First 1
            if (Test-Path (Join-Path $tools "node")) { Remove-Item (Join-Path $tools "node") -Recurse -Force }
            New-Item -ItemType Directory -Force -Path $tools | Out-Null
            Move-Item $inner.FullName (Join-Path $tools "node")
        } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    }
    function Install-Python {
        $triple = if ($arch -eq "arm64") { "aarch64-pc-windows-msvc" } else { "x86_64-pc-windows-msvc" }
        # A pinned uv release with its checksums written here: GitHub's "latest" .sha256 files are served as an error page now and then.
        $uvVersion = "0.13.10"
        $hash = @{ arm64 = "f223bcd3fa010174ffeeb885cc1d5334bb81388640c65baa5b8b42b47017337e"; x64 = "297b3881fe1adfb922becc2c1613202abb41dc83ea5ff43d472aa087ca1f8683" }[$arch]
        $url = "https://github.com/astral-sh/uv/releases/download/$uvVersion/uv-$triple.zip"
        Write-Host "    downloading the Python installer (uv $uvVersion) ..."
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ("prism-uv-" + [Guid]::NewGuid().ToString("N")); New-Item -ItemType Directory -Force -Path $tmp | Out-Null
        try {
            Get-Checked $url $hash (Join-Path $tmp "uv.zip")
            if (Test-Path (Join-Path $tools "uv")) { Remove-Item (Join-Path $tools "uv") -Recurse -Force }
            New-Item -ItemType Directory -Force -Path (Join-Path $tools "uv") | Out-Null
            Expand-Archive -Path (Join-Path $tmp "uv.zip") -DestinationPath (Join-Path $tools "uv") -Force
        } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
        $uv = Join-Path $tools "uv\uv.exe"
        Write-Host "    installing Python 3.13 ..."
        Invoke-Native { & $uv python install 3.13 *> $null }
        if ($LASTEXITCODE -ne 0) { throw "Installing Python failed." }
        $found = (Invoke-Native { & $uv python find 3.13 2>$null } | Select-Object -First 1)
        if (-not $found) { throw "Could not find the installed Python." }
        Set-Content -Path (Join-Path $tools "python-path") -Value $found
    }
    function Show-Ok([string]$msg) { Write-Host "  [OK]      " -ForegroundColor Green -NoNewline; Write-Host $msg }
    function Show-Missing([string]$msg) { Write-Host "  [MISSING] " -ForegroundColor Red -NoNewline; Write-Host $msg }

    if ($mode -eq "native") {
        Write-Host ""; Write-Host "Checking what you need:"
        $left = @()
        $p = Get-PythonPath; if ($p) { Show-Ok "Python 3.13    found ($p)" } else { Show-Missing "Python 3.13    not found"; $left += "python" }
        if ($full) { $n = Get-NodePath; if ($n) { Show-Ok "Node.js 20.9+  found ($n)" } else { Show-Missing "Node.js 20.9+  not found"; $left += "node" } }
        foreach ($item in $left) {
            if ($item -eq "python") {
                $q = "  Install Python 3.13 into $tools (a download of about 30 MB, about 100 MB on disk; no administrator rights; nothing else on your computer changes)?"
                $done = $false
                if (Ask $q) { try { Install-Python; $p = Get-PythonPath; if ($p) { Show-Ok "Python 3.13    installed ($p)"; $done = $true } } catch { Write-Host "    $($_.Exception.Message)" } }
                if (-not $done) { Show-Missing "Python 3.13 is needed to continue. Install it yourself from https://www.python.org/downloads/ ('Install for me only', tick 'Add python.exe to PATH'), open a NEW PowerShell window, and run the same command again."; return }
            } else {
                $q = "  Install Node.js into $tools (a download of about 35 MB, about 200 MB on disk; no administrator rights; nothing else on your computer changes)?"
                $done = $false
                if (Ask $q) { try { Install-Node; $n = Get-NodePath; if ($n) { Show-Ok "Node.js        installed ($n)"; $done = $true } } catch { Write-Host "    $($_.Exception.Message)" } }
                if (-not $done) { Show-Missing "Node.js is needed to continue. Install it yourself from https://nodejs.org (the Windows zip needs no installer), open a NEW PowerShell window, and run the same command again."; return }
            }
        }
        Write-Host ""
    }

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
