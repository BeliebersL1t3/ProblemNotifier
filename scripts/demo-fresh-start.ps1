param(
    [string]$Database = "telunas_issue_tracker_fresh",
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 8001,
    [switch]$ResetFirst,
    [string]$AdminWhatsapp = ""
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot ".env"

if (-not (Test-Path $envPath)) {
    throw "File .env tidak ditemukan di: $envPath"
}

function Read-DotEnvMap {
    param([string]$Path)
    $map = @{}
    foreach ($line in (Get-Content -Path $Path -Encoding UTF8)) {
        $trimmed = $line.Trim()
        if ($trimmed -eq "" -or $trimmed.StartsWith("#")) { continue }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) { continue }
        $key = $trimmed.Substring(0, $idx).Trim()
        $val = $trimmed.Substring($idx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            if ($val.Length -ge 2) {
                $val = $val.Substring(1, $val.Length - 2)
            }
        }
        $map[$key] = $val
    }
    return $map
}

function Ensure-NoConfigCache {
    param([string]$Root)
    & php artisan config:clear
    if ($LASTEXITCODE -ne 0) {
        throw "php artisan config:clear gagal dengan exit code $LASTEXITCODE"
    }
    $cachedConfigPath = Join-Path $Root "bootstrap\cache\config.php"
    if (Test-Path $cachedConfigPath) {
        Remove-Item -Path $cachedConfigPath -Force
    }
    if (Test-Path $cachedConfigPath) {
        throw "DIBATALKAN DEMI KEAMANAN: File cache '$cachedConfigPath' tidak berhasil dihapus sehingga override database dapat terabaikan."
    }
}

function Assert-LaravelTargetDatabase {
    param(
        [string]$ExpectedConnection,
        [string]$ExpectedDatabase,
        [string]$PrimaryDatabase
    )
    $probeCode = "require 'vendor/autoload.php'; `$app = require 'bootstrap/app.php'; `$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap(); echo config('database.default') . '|' . Illuminate\Support\Facades\DB::connection('$ExpectedConnection')->getDatabaseName() . '|' . Illuminate\Support\Facades\DB::connection()->getDatabaseName();"
    $probeRaw = & php -r $probeCode
    if ($LASTEXITCODE -ne 0) {
        throw "Pre-flight DB assertion gagal dijalankan (exit $LASTEXITCODE): $probeRaw"
    }
    $parts = ($probeRaw | Out-String).Trim().Split("|")
    if ($parts.Length -lt 3) {
        throw "Pre-flight DB assertion menghasilkan format tak terduga: '$probeRaw'"
    }
    $resolvedDefaultConn = $parts[0].Trim()
    $resolvedNamedDb     = $parts[1].Trim()
    $resolvedDefaultDb   = $parts[2].Trim()

    if ($resolvedDefaultConn -ne $ExpectedConnection) {
        throw "DIBATALKAN DEMI KEAMANAN: Default connection Laravel adalah '$resolvedDefaultConn', seharusnya '$ExpectedConnection'."
    }
    if (($resolvedNamedDb -ne $ExpectedDatabase) -or ($resolvedDefaultDb -ne $ExpectedDatabase)) {
        throw "DIBATALKAN DEMI KEAMANAN: Target database resolve ke named='$resolvedNamedDb', default='$resolvedDefaultDb', seharusnya '$ExpectedDatabase'."
    }
    if (($resolvedNamedDb -ieq $PrimaryDatabase) -or ($resolvedNamedDb -ieq "telunas_issue_tracker") -or ($resolvedDefaultDb -ieq $PrimaryDatabase) -or ($resolvedDefaultDb -ieq "telunas_issue_tracker")) {
        throw "DIBATALKAN DEMI KEAMANAN: Laravel masih mengarah ke database utama '$PrimaryDatabase'!"
    }
}

$envMap = Read-DotEnvMap -Path $envPath
$primaryDb = if ($envMap.ContainsKey("DB_DATABASE") -and $envMap["DB_DATABASE"] -ne "") { $envMap["DB_DATABASE"] } else { "telunas_issue_tracker" }
$adminSlug = if ($envMap.ContainsKey("ADMIN_LOGIN_SLUG") -and $envMap["ADMIN_LOGIN_SLUG"] -ne "") { $envMap["ADMIN_LOGIN_SLUG"].Trim("/") } else { "telunas123454321" }
$botPort = if ($envMap.ContainsKey("BOT_PORT") -and $envMap["BOT_PORT"] -match '^\d+$') { [int]$envMap["BOT_PORT"] } else { 3000 }

if ($Database -notmatch '^[A-Za-z0-9_]+$') {
    throw "Nama database tidak valid: '$Database'. Hanya huruf, angka, dan underscore yang diperbolehkan."
}

if (($Database -ieq $primaryDb) -or ($Database -ieq "telunas_issue_tracker")) {
    throw "DITOLAK DEMI KEAMANAN: Target database '$Database' adalah database utama produksi. Gunakan database terpisah (default: telunas_issue_tracker_fresh)."
}

if ($ResetFirst) {
    $resetScript = Join-Path $PSScriptRoot "demo-fresh-reset.ps1"
    $resetArgs = @{ Database = $Database }
    if ($AdminWhatsapp.Trim() -ne "") {
        $resetArgs["AdminWhatsapp"] = $AdminWhatsapp.Trim()
    }
    & $resetScript @resetArgs
    if ($LASTEXITCODE -ne 0) {
        throw "demo-fresh-reset.ps1 gagal dengan exit code $LASTEXITCODE"
    }
}

# Probe shared WhatsApp Bot status
$botStatusLabel = "Offline"
$botStatusColor = "Yellow"
try {
    $botRes = Invoke-RestMethod -Uri "http://127.0.0.1:${botPort}/status" -TimeoutSec 2 -Method Get
    if ($botRes.connected -eq $true) {
        $botStatusLabel = "Connected (http://127.0.0.1:${botPort})"
        $botStatusColor = "Green"
    } else {
        $rawSt = if ($botRes.status) { [string]$botRes.status } else { "booting" }
        $botStatusLabel = "Needs pairing / $rawSt (http://127.0.0.1:${botPort})"
        $botStatusColor = "Yellow"
    }
} catch {
    $botStatusLabel = "Offline / Tidak merespons di port $botPort ($($_.Exception.Message))"
    $botStatusColor = "Red"
}

$freshUrl = "http://${BindHost}:${Port}"

$savedEnv = @{
    DB_CONNECTION                      = $env:DB_CONNECTION
    DB_FRESH_DATABASE                  = $env:DB_FRESH_DATABASE
    DB_DATABASE                        = $env:DB_DATABASE
    APP_URL                            = $env:APP_URL
    TAILSCALE_URL                      = $env:TAILSCALE_URL
    GOOGLE_SHEETS_SYNC_ENABLED         = $env:GOOGLE_SHEETS_SYNC_ENABLED
    GOOGLE_SHEET_ISSUES_WEBHOOK_URL    = $env:GOOGLE_SHEET_ISSUES_WEBHOOK_URL
    GOOGLE_SHEET_LOCATIONS_WEBHOOK_URL = $env:GOOGLE_SHEET_LOCATIONS_WEBHOOK_URL
    LOGIN_OTP_ENABLED                  = $env:LOGIN_OTP_ENABLED
    SESSION_COOKIE                     = $env:SESSION_COOKIE
    CACHE_PREFIX                       = $env:CACHE_PREFIX
}

Push-Location $repoRoot
try {
    Ensure-NoConfigCache -Root $repoRoot

    $env:DB_CONNECTION                      = "mysql_fresh"
    $env:DB_FRESH_DATABASE                  = $Database
    $env:DB_DATABASE                        = $Database
    $env:APP_URL                            = $freshUrl
    $env:TAILSCALE_URL                      = $freshUrl
    $env:GOOGLE_SHEETS_SYNC_ENABLED         = "false"
    $env:GOOGLE_SHEET_ISSUES_WEBHOOK_URL    = ""
    $env:GOOGLE_SHEET_LOCATIONS_WEBHOOK_URL = ""
    $env:LOGIN_OTP_ENABLED                  = "true"
    $env:SESSION_COOKIE                     = "telunas_fresh_session"
    $env:CACHE_PREFIX                       = "telunas_fresh_cache_"

    Assert-LaravelTargetDatabase -ExpectedConnection "mysql_fresh" -ExpectedDatabase $Database -PrimaryDatabase $primaryDb

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "  TELUNAS PRESENTATION - FRESH INSTANCE (0 ISSUES)" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host "Database Fresh      : $Database (connection: mysql_fresh | Sheets sync: NONAKTIF)"
    Write-Host "Database Live       : $primaryDb (tidak disentuh)"
    Write-Host "Status WA Bot (Port $botPort): " -NoNewline
    Write-Host $botStatusLabel -ForegroundColor $botStatusColor
    Write-Host ""
    Write-Host "URL Versi Kosong (Fresh):" -ForegroundColor Green
    Write-Host "  - Staff Login : $freshUrl/login"
    Write-Host "  - Admin Login : $freshUrl/$adminSlug/login"
    Write-Host ""
    Write-Host "TIPS PRESENTASI:" -ForegroundColor Yellow
    Write-Host "  1. Buka Versi Data Sekarang di window browser normal (http://localhost:8000)."
    Write-Host "  2. Buka Versi Kosong di window Incognito / profil browser ke-2 ($freshUrl) agar cookie & sesi login tidak bentrok."
    Write-Host "  3. Pastikan whatsapp-bot/config.json mengarah ke grup testing/demo jika WA Bot sedang terhubung agar notifikasi demo tidak masuk ke grup produksi."
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host ""

    & php artisan serve --host=$BindHost --port=$Port
} finally {
    Pop-Location
    foreach ($k in $savedEnv.Keys) {
        if ($null -eq $savedEnv[$k]) {
            Remove-Item -Path "Env:$k" -ErrorAction SilentlyContinue
        } else {
            Set-Item -Path "Env:$k" -Value $savedEnv[$k]
        }
    }
}
