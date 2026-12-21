@echo off
chcp 65001 >nul
title PBWZ-ONLINE-FLASHTOOL-STOPPER
setlocal EnableDelayedExpansion

:: ============================================================================
::  PINBALL WIZARD - STOP LOKALEN ENTWICKLUNGS-WEBSERVER (PORT 8086)
:: ============================================================================

set "PORT=8086"
set "SERVER_TITLE=PBWZ_AMIGA_FLASHTOOL_SERVER_%PORT%"
set "STOPPED=0"

cls
echo ===============================================================================
echo   PINBALL WIZARD - LOKALEN WEBSERVER BEENDEN (PORT %PORT%)
echo ===============================================================================
echo.

:: 1. Beende gezielt ueber den eindeutigen Fenstertitel
taskkill /FI "WINDOWTITLE eq %SERVER_TITLE%*" /T /F >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [OK] Server-Fenster "%SERVER_TITLE%" wurde sauber beendet.
    set "STOPPED=1"
)

:: 2. Sicherheits-Check: Falls ein Prozess noch direkt auf Port 8086 lauscht, gezielt per PID beenden
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%PORT% .*ABHÖREN" /C:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        echo [INFO] Beende aktiven Server-Prozess auf Port %PORT% ^(PID %%P^)...
        taskkill /PID %%P /T /F >nul 2>&1
        set "STOPPED=1"
    )
)

if "!STOPPED!"=="1" (
    echo.
    echo [ERFOLG] Der lokale PBWZ FlashTool Webserver auf Port %PORT% ist jetzt gestoppt.
) else (
    echo [INFO] Es lief aktuell kein Server auf Port %PORT%.
)

echo.
timeout /t 3 >nul
exit /b 0
