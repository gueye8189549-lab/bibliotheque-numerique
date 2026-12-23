@echo off
chcp 65001 >nul
title LE RENDEZ-VOUS DU SAVOIR - Bibliotheque scolaire numerique
cd /d "%~dp0"

set "PY=python"
where python >nul 2>nul
if errorlevel 1 (
  where py >nul 2>nul
  if errorlevel 1 goto :nopython
  set "PY=py -3"
)

echo.
echo   LE RENDEZ-VOUS DU SAVOIR - Bibliotheque scolaire numerique
echo   La reussite n'est rien d'autre que la volonte.
echo   ------------------------------------------------
echo   Serveur local : http://localhost:8000/index.html
echo.
echo   Laissez cette fenetre ouverte pendant la consultation.
echo   Fermez-la (ou Ctrl+C) pour arreter le serveur.
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1400; Start-Process 'http://localhost:8000/index.html'"
%PY% -m http.server 8000 --bind 127.0.0.1
goto :eof

:nopython
echo.
echo   Python n'a pas ete trouve sur cet ordinateur.
echo   Le site va s'ouvrir directement dans votre navigateur.
echo.
start "" "%~dp0index.html"
timeout /t 3 /nobreak >nul
goto :eof
