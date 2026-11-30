@echo off
setlocal
cd /d "%~dp0"
title DastyabPlus.pk - create admin

rem --- find PHP (XAMPP first, then PATH) ---
set "PHPEXE="
if exist "C:\xampp\php\php.exe" set "PHPEXE=C:\xampp\php\php.exe"
if not defined PHPEXE if exist "D:\xampp\php\php.exe" set "PHPEXE=D:\xampp\php\php.exe"
if not defined PHPEXE where php >nul 2>nul && set "PHPEXE=php"
if not defined PHPEXE goto nophp

rem --- use the same database START-LOCAL.bat uses (built-in SQLite file unless DP_DB_DRIVER=pgsql is set) ---
set "DP_ENV=local"
if not defined DP_DB_DRIVER set "DP_DB_DRIVER=sqlite"
"%PHPEXE%" api\install.php >nul 2>nul
if errorlevel 1 goto failed

echo.
echo ============================================================
echo  Create the ADMIN account
echo  - The admin logs in with an EMAIL and a PASSWORD (no username).
echo  - If the email has no account yet, it is created now.
echo  - You can use an existing account too: it becomes an admin.
echo ============================================================
echo.
set /p ADMINEMAIL=Type the admin email (example: admin@gmail.com) and press Enter: 
if "%ADMINEMAIL%"=="" goto end
echo.
"%PHPEXE%" api\tools\make-admin.php "%ADMINEMAIL%"
echo.
echo ------------------------------------------------------------
echo  Next: run START-LOCAL.bat
echo  Dedicated Admin Panel: http://localhost:8080/admin/
echo  Main Website:          http://localhost:8080/
echo  Sign in with your email and password.
echo ------------------------------------------------------------
pause
goto end

:nophp
echo PHP was not found. Install XAMPP from https://www.apachefriends.org and run this file again.
pause
goto end

:failed
echo.
echo The database could not be prepared. Run START-LOCAL.bat once first, then try again.
pause

:end
endlocal
