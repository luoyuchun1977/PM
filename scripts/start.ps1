$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
docker compose up --build -d
Write-Host "Project Management MVP: http://localhost:8000"
