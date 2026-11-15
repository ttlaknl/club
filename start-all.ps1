Write-Host "正在启动澜庭私密会所管理系统全栈服务..." -ForegroundColor Yellow

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\server'; npm run dev"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\admin-web'; npm run dev"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\client-uniapp'; npm run dev"

Write-Host ""
Write-Host "==========================================" -ForegroundColor Green
Write-Host "后端 API 服务: http://localhost:3001/api/health"
Write-Host "管家 PC 后台:  http://localhost:5173"
Write-Host "会员端 H5/小程序预览: http://localhost:5174"
Write-Host "==========================================" -ForegroundColor Green
