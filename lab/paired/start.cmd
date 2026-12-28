@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $url='http://127.0.0.1:17900/'; function Test-ClassroomLab { try { $page=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2; return $page.Content.Contains('/livekit.js') -and $page.Content.Contains('/room.js') } catch { return $false } }; if (-not (Test-ClassroomLab)) { $p=Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'serve.mjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru; for ($i=0; $i -lt 20; $i++) { Start-Sleep -Milliseconds 300; if ((Test-ClassroomLab) -or $p.HasExited) { break } } }; if (-not (Test-ClassroomLab)) { throw 'LiveKit lab failed to start. Check Node.js and ports 17900, 17901, 17910, 17912 and 17913.' }; Start-Process -FilePath $url"
if errorlevel 1 pause
