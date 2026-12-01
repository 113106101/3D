@echo off
setlocal

REM === 切到專案根目錄（以本 bat 檔所在位置為準）===
cd /d "%~dp0"

REM === 啟動 Conda（請把環境名改成你的）===
call "%USERPROFILE%\anaconda3\Scripts\activate.bat" 你的環境名

REM === 讓 Python 用 UTF-8、時區設成台灣 ===
set PYTHONUTF8=1
set TZ=Asia/Taipei

REM === captures 目錄（建議用相對路徑）===
set "CAPTURE_ROOT=%cd%\captures"

REM ===讓 gate/model 腳本用本機位址回呼 API（子行程會繼承））===
set API_BASE_URL=http://127.0.0.1:8000
set API_KEY=可自行設定一組 API Key

REM === 要讓手機可連才打開 0.0.0.0 ===
set APP_HOST=127.0.0.1
set APP_PORT=8000

python -m uvicorn api.main:app --host %APP_HOST% --port %APP_PORT% --reload

endlocal
