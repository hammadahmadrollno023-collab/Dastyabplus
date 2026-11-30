@echo off
setlocal
cd /d "%~dp0"
title DastyabPlus.pk - local server

rem Local development mode (debug errors, dev reset links, password-reset mails written to a log file).
rem These settings override api\config.local.php, so your Supabase settings in that file are never touched.
set "DP_ENV=local"
if not defined DP_MAIL_DRIVER set "DP_MAIL_DRIVER=log"
rem Local testing uses the built-in SQLite database (no database server needed).
rem To use Supabase / PostgreSQL instead, run  set DP_DB_DRIVER=pgsql  in this window before starting this file.
if not defined DP_DB_DRIVER set "DP_DB_DRIVER=sqlite"

rem --- find PHP (XAMPP first, then PATH) ---
set "PHPEXE="
if exist "C:\xampp\php\php.exe" set "PHPEXE=C:\xampp\php\php.exe"
if not defined PHPEXE if exist "D:\xampp\php\php.exe" set "PHPEXE=D:\xampp\php\php.exe"
if not defined PHPEXE where php >nul 2>nul && set "PHPEXE=php"
if not defined PHPEXE goto nophp

echo Using PHP: %PHPEXE%
echo Preparing the database (%DP_DB_DRIVER%)...
"%PHPEXE%" api\install.php
if errorlevel 1 goto failed

echo.
echo ============================================================
echo  DastyabPlus.pk is running at  http://localhost:8080/
echo  Keep this window open. Close it to stop the site.
echo ============================================================
start "" "http://localhost:8080/"
"%PHPEXE%" -S localhost:8080 -t . scripts\dev-router.php
goto end

:nophp
echo PHP was not found.
echo Install XAMPP from https://www.apachefriends.org and run this file again.
pause
goto end

:failed
echo.
echo Setup failed. Read the message above.
echo (If you chose DP_DB_DRIVER=pgsql, check the db block in api\config.local.php and your internet connection.)
pause

:end
endlocal
