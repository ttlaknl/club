param(
  [int]$KeepCount = 14,
  [string]$BackupDir = (Join-Path $PSScriptRoot "..\backups"),
  [string]$DbName = $(if ($env:MYSQL_DATABASE) { $env:MYSQL_DATABASE } else { "club_harmony" }),
  [string]$RootPassword = $(if ($env:MYSQL_ROOT_PASSWORD) { $env:MYSQL_ROOT_PASSWORD } else { "ClubHarmony_MySQL_2026!" })
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null

$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$OutFile = Join-Path $BackupDir "${DbName}_${Timestamp}.sql"

Push-Location $ProjectRoot
try {
  Write-Host "[ClubHarmony Backup] Exporting MySQL database '$DbName' -> $OutFile ..."
  docker compose exec -T mysql mysqldump `
    -uroot "-p$RootPassword" `
    --single-transaction `
    --routines `
    --triggers `
    --default-character-set=utf8mb4 `
    "$DbName" | Out-File -FilePath $OutFile -Encoding utf8

  if ((Get-Item $OutFile).Length -lt 512) {
    throw "Backup file size is unexpectedly small: $OutFile"
  }

  $Files = Get-ChildItem -Path $BackupDir -Filter "${DbName}_*.sql" | Sort-Object LastWriteTime -Descending
  if ($Files.Count -gt $KeepCount) {
    $Files | Select-Object -Skip $KeepCount | ForEach-Object {
      Remove-Item $_.FullName -Force
      Write-Host "[ClubHarmony Backup] Removed expired backup: $($_.Name)"
    }
  }

  Write-Host "[ClubHarmony Backup] Done! Retained backups: $((Get-ChildItem -Path $BackupDir -Filter "${DbName}_*.sql").Count)"
} finally {
  Pop-Location
}
