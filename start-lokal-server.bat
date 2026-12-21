@echo off
chcp 65001 >nul
title PBWZ-ONLINE-FLASHTOOL-LAUNCHER
setlocal EnableDelayedExpansion

:: ============================================================================
::  PINBALL WIZARD (PBWZ-25 / PBWZ-26) - ONLINE FLASH & DIAGNOSTIC TOOL
::  Lokaler Entwicklungs-Webserver (Statisches HTML/JS/CSS fuer Netlify-Preview)
:: ============================================================================

set "PORT=8086"
set "SERVER_TITLE=PBWZ_AMIGA_FLASHTOOL_SERVER_%PORT%"
set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

:: Ermittle lokale LAN IPv4-Adresse fuer Info-Ausgabe
set "LAN_IP=nicht ermittelt"
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /R /C:"IPv4.*: 192\." /C:"IPv4.*: 10\." /C:"IPv4.*: 172\."') do (
    if "!LAN_IP!"=="nicht ermittelt" (
        set "TMP_IP=%%A"
        set "LAN_IP=!TMP_IP: =!"
    )
)

cls
echo ===============================================================================
echo   PINBALL WIZARD - ONLINE FLASH ^& DIAGNOSTIK TOOL (AMIGA WORKBENCH EDITION)
echo ===============================================================================
echo.
echo   Projekt-Ordner : %ROOT_DIR%
echo   Server-Port    : %PORT%
echo.
echo   [PRIMÄRE URL - WICHTIG FÜR WEBSERIAL / ESP32 FLASHING]
echo     ^> http://127.0.0.1:%PORT%
echo     ^> http://localhost:%PORT%
echo.
echo   [LOKALE NETZWERK-IP (nur Optik-Test, WebSerial braucht HTTPS oder localhost)]
echo     ^> http://%LAN_IP%:%PORT%
echo.
echo   HINWEISE FUER SPAETER (ERINNERUNGSSTÜTZE):
echo   - Zum Flashen ^& fuer UART-Diagnose Chrome oder Microsoft Edge verwenden!
echo     (Firefox/Safari unterstuetzen die WebSerial-API nicht nativ.)
echo   - Online-Hosting laeuft spaeter statisch per HTTPS ueber Netlify.
echo   - Zum Beenden des Hintergrund-Servers einfach "stop-lokal-server.bat" starten
echo     oder das minimierte Server-Fenster ("%SERVER_TITLE%") schliessen.
echo ===============================================================================
echo.

:: Pruefe ob Port bereits belegt ist
netstat -ano | findstr /R /C:":%PORT% .*ABHÖREN" /C:":%PORT% .*LISTENING" >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo [INFO] Auf Port %PORT% laeuft bereits ein Server!
    echo        Oeffne direkt http://127.0.0.1:%PORT% im Standard-Browser...
    start "" "http://127.0.0.1:%PORT%"
    timeout /t 4 >nul
    exit /b 0
)

:: Starte lokalen PBWZ Python-Server (inkl. Admin-Panel API fuer data/projects.json & Bild-Upload)
where python >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    if exist "%ROOT_DIR%\local-server.py" (
        echo [START] Starte PBWZ Python Dev-Server inkl. Admin-API auf Port %PORT%...
        start "%SERVER_TITLE%" /MIN cmd /c "title %SERVER_TITLE% && cd /d "%ROOT_DIR%" && python -B local-server.py %PORT%"
    ) else (
        echo [START] Starte lokalen Python HTTP-Server auf Port %PORT%...
        start "%SERVER_TITLE%" /MIN cmd /c "title %SERVER_TITLE% && cd /d "%ROOT_DIR%" && echo PBWZ Amiga FlashTool Server aktiv auf http://127.0.0.1:%PORT% && python -m http.server %PORT%"
    )
) else (
    where npx >nul 2>&1
    if %ERRORLEVEL% EQU 0 (
        echo [START] Python nicht gefunden - starte Node.js http-server auf Port %PORT%...
        start "%SERVER_TITLE%" /MIN cmd /c "title %SERVER_TITLE% && cd /d "%ROOT_DIR%" && npx --yes http-server -p %PORT% -c-1"
    ) else (
        echo [FEHLER] Weder Python noch Node.js ^(npx^) wurden im PATH gefunden!
        pause
        exit /b 1
    )
)

timeout /t 1 /nobreak >nul
echo [OK] Server laeuft im Hintergrund ^(Fenstertitel: %SERVER_TITLE%^).
echo [OK] Oeffne http://127.0.0.1:%PORT% im Browser...
start "" "http://127.0.0.1:%PORT%"
echo.
echo Dieses Info-Fenster schliesst sich in 5 Sekunden automatisch ^(Server laeuft weiter^).
timeout /t 5 >nul
exit /b 0
