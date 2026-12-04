@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies ^(first run only^)...
  call npm install
)
echo.
echo FibreFlow will be available at:  http://localhost:3000
echo Sign in:  admin@fibreflow.demo  /  fibreflow-demo
echo.
start "" cmd /c "timeout /t 8 >nul & start http://localhost:3000"
call npm run dev
