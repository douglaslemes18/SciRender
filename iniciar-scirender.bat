@echo off
chcp 65001 >nul
title SciRender — Servidor Local
cd /d "%~dp0"

echo ============================================
echo   SciRender — Estudio de Ilustracao Local
echo ============================================
echo.

if not exist "apps\editor-web\dist\index.html" (
  echo [1/2] Compilando interface de producao pela primeira vez...
  call npm.cmd run build
  if errorlevel 1 (
    echo Erro ao compilar o projeto.
    pause
    exit /b 1
  )
)

echo [2/2] Verificando servidor local na porta 4321...
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:4321/api/catalog/health | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo Servidor ja esta em execucao! Abrindo o SciRender...
  start "" "http://127.0.0.1:4321/editor"
  exit /b 0
)

echo Iniciando SciRender em http://127.0.0.1:4321/editor ...
start "" /b powershell -NoProfile -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:4321/editor'"
node --use-system-ca --import tsx apps/catalog-api/src/server.ts
