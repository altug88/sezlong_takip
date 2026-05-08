$ErrorActionPreference = "Stop"

$AppDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 8000
$BindAddress = "0.0.0.0"
$LogFile = Join-Path $AppDir "server.log"
$Requirements = Join-Path $AppDir "requirements.txt"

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
        "[$(Get-Date -Format s)] Preparing Django app with py launcher" | Add-Content -Path $LogFile
        & $PyLauncher.Source -3 -m pip install -r $Requirements *> $LogFile
        & $PyLauncher.Source -3 manage.py migrate --noinput *> $LogFile
        & $PyLauncher.Source -3 manage.py ensure_default_auth *> $LogFile
        if (Test-Path (Join-Path $AppDir "data.json")) {
          & $PyLauncher.Source -3 manage.py import_data_json --replace *> $LogFile
        }
        "[$(Get-Date -Format s)] Starting Django server with py launcher on $BindAddress`:$Port" | Add-Content -Path $LogFile
        Start-Process -FilePath $PyLauncher.Source `
          -ArgumentList @("-3", "manage.py", "runserver", "$BindAddress`:$Port") `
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

"[$(Get-Date -Format s)] Preparing Django app with $Python" | Add-Content -Path $LogFile
& $Python -m pip install -r $Requirements *> $LogFile
& $Python manage.py migrate --noinput *> $LogFile
& $Python manage.py ensure_default_auth *> $LogFile
if (Test-Path (Join-Path $AppDir "data.json")) {
  & $Python manage.py import_data_json --replace *> $LogFile
}

"[$(Get-Date -Format s)] Starting Django server with $Python on $BindAddress`:$Port" | Add-Content -Path $LogFile
Start-Process -FilePath $Python `
  -ArgumentList @("manage.py", "runserver", "$BindAddress`:$Port") `
  -WorkingDirectory $AppDir `
  -WindowStyle Hidden
