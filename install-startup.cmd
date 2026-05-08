@echo off
setlocal
set "APP_DIR=%~dp0"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "LINK=%STARTUP%\Sezlong Takip Sunucusu.lnk"
set "TARGET=%APP_DIR%start-sezlong-server.cmd"

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%LINK%'); $s.TargetPath='%TARGET%'; $s.WorkingDirectory='%APP_DIR%'; $s.WindowStyle=7; $s.Description='Sezlong Takip yerel web sunucusunu baslatir'; $s.Save()"

echo Windows baslangic kisayolu olusturuldu:
echo %LINK%
pause
