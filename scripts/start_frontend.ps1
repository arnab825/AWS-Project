$FrontendDir = Join-Path $PSScriptRoot "..\frontend" | Resolve-Path
Write-Host ""
Write-Host "  ExamPulse Frontend Preview" -ForegroundColor Cyan
Write-Host "  Local URL: http://localhost:8080" -ForegroundColor Green
Write-Host "  Directory: $FrontendDir"
Write-Host ""
python -m http.server 8080 -b 127.0.0.1 -d $FrontendDir
