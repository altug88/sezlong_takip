$ErrorActionPreference = "Stop"

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 8000
$BindAddress = "0.0.0.0"
$LogFile = Join-Path $AppDir "server.log"

Set-Location $AppDir

$isRunning = Test-NetConnection -ComputerName 127.0.0.1 -Port $Port -InformationLevel Quiet
if ($isRunning) {
  "[$(Get-Date -Format s)] Server already running on port $Port" | Add-Content -Path $LogFile
  exit 0
}

function Test-Python {
  param([string]$Path)
  if (-not $Path) { return $false }
  if ($Path -like "*\WindowsApps\python.exe") { return $false }
  if (-not (Test-Path $Path)) { return $false }

  try {
    $version = & $Path --version 2>&1
    return ($LASTEXITCODE -eq 0 -and "$version" -match "Python 3")
  } catch {
    return $false
  }
}

$PythonCandidates = @(
  (Join-Path $AppDir "python\python.exe"),
  "C:\Users\MagicTurtle\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe",
  ((Get-Command python -ErrorAction SilentlyContinue).Source),
  ((Get-Command python3 -ErrorAction SilentlyContinue).Source)
)

$Python = $PythonCandidates | Where-Object { Test-Python $_ } | Select-Object -First 1

if (-not $Python) {
  $PyLauncher = Get-Command py -ErrorAction SilentlyContinue
  if ($PyLauncher) {
    try {
      $version = & $PyLauncher.Source -3 --version 2>&1
      if ($LASTEXITCODE -eq 0 -and "$version" -match "Python 3") {
        "[$(Get-Date -Format s)] Starting shared data server with py launcher on $BindAddress`:$Port" | Add-Content -Path $LogFile
        Start-Process -FilePath $PyLauncher.Source `
          -ArgumentList @("-3", "server.py") `
          -WorkingDirectory $AppDir `
          -WindowStyle Hidden
        exit 0
      }
    } catch {
      "[$(Get-Date -Format s)] py launcher failed: $($_.Exception.Message)" | Add-Content -Path $LogFile
    }
  }
}

if (-not $Python) {
  "[$(Get-Date -Format s)] Python 3 was not found. Install Python 3 from python.org." | Add-Content -Path $LogFile
  throw "Python 3 bulunamadi. Yeni bilgisayara Python 3 kurun."
}

"[$(Get-Date -Format s)] Starting shared data server with $Python on $BindAddress`:$Port" | Add-Content -Path $LogFile
Start-Process -FilePath $Python `
  -ArgumentList @("server.py") `
  -WorkingDirectory $AppDir `
  -WindowStyle Hidden
