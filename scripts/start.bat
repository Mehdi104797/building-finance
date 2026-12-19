@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
echo در حال راه‌اندازی سامانه مدیریت مالی ساختمان...
echo پس از اجرا، مرورگر را روی آدرس زیر باز کنید:
echo http://127.0.0.1:3000
echo.
if exist ".output\server\index.mjs" (
  node .output/server/index.mjs
) else (
  npm run dev
)
pause
