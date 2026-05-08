@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'python*' -and (($_.CommandLine -match 'manage.py' -and $_.CommandLine -match 'runserver') -or $_.CommandLine -match 'server.py') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Write-Host 'Sezlong Takip sunucusu kapatildi.'"
pause
