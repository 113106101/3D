@echo off
chcp 65001 >nul
setlocal

REM === 切到專案根目錄（以本 bat 檔所在位置為準）===
cd /d "%~dp0"

REM === 啟動 Conda 環境（優先找 miniconda3，找不到再試 anaconda3）===
if exist "%USERPROFILE%\miniconda3\Scripts\activate.bat" (
  call "%USERPROFILE%\miniconda3\Scripts\activate.bat" pressure_env311
) else if exist "%USERPROFILE%\anaconda3\Scripts\activate.bat" (
  call "%USERPROFILE%\anaconda3\Scripts\activate.bat" pressure_env311
) else (
  echo [錯誤] 找不到 activate.bat，請先在終端機執行 conda activate pressure_env311
  pause
  exit /b 1
)

REM === 讓 Python 用 UTF-8、時區設成台灣 ===
set "PYTHONUTF8=1"
set "TZ=Asia/Taipei"

REM === captures 目錄 ===
set "CAPTURE_ROOT=%cd%\captures"

REM === 讓 gate/model 腳本用本機位址回呼 API ===
set "API_BASE_URL=http://127.0.0.1:8000"
set "API_KEY=dev-api-key"

REM === 要讓手機可連才改 0.0.0.0 ===
set "APP_HOST=127.0.0.1"
set "APP_PORT=8000"

python -m uvicorn api.main:app --host %APP_HOST% --port %APP_PORT% --reload

endlocal
pause