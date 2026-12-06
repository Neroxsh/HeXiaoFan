@echo off
pushd "%~dp0"
powershell -NoProfile -Command "$url = 'http://127.0.0.1:4317/'; try { Invoke-WebRequest ($url + 'revision') -TimeoutSec 1 -ErrorAction Stop | Out-Null } catch { Start-Process node -ArgumentList 'preview/server.cjs' -WindowStyle Hidden; for ($i = 0; $i -lt 30; $i++) { try { Invoke-WebRequest ($url + 'revision') -TimeoutSec 1 -ErrorAction Stop | Out-Null; break } catch { Start-Sleep -Milliseconds 200 } } }; try { Invoke-WebRequest ($url + 'revision') -TimeoutSec 1 -ErrorAction Stop | Out-Null; Start-Process $url } catch { exit 1 }"
if errorlevel 1 (
  echo Unable to start preview. Run npm run preview to see details.
  pause
)
popd
