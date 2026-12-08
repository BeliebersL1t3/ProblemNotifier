param(
    [string]$Database = "telunas_issue_tracker_fresh",
    [string]$AdminEmail = "admin.demo@telunasresorts.com",
    [string]$AdminWhatsapp = "",
    [string]$DefaultPassword = "telunas123",
    [string]$StaffWhatsapp = ""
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

function Resolve-MysqlExe {
    $cmd = Get-Command "mysql" -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) {
        return $cmd.Source
    }
    $laragonMatches = Get-ChildItem -Path "C:\laragon\bin\mysql\*\bin\mysql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    if ($laragonMatches -and $laragonMatches.Count -gt 0) {
        return $laragonMatches[0].FullName
    }
    throw "mysql.exe tidak ditemukan di PATH maupun di C:\laragon\bin\mysql."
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
$dbHost = if ($envMap.ContainsKey("DB_HOST") -and $envMap["DB_HOST"] -ne "") { $envMap["DB_HOST"] } else { "127.0.0.1" }
$dbPort = if ($envMap.ContainsKey("DB_PORT") -and $envMap["DB_PORT"] -ne "") { $envMap["DB_PORT"] } else { "3306" }
$dbUser = if ($envMap.ContainsKey("DB_USERNAME") -and $envMap["DB_USERNAME"] -ne "") { $envMap["DB_USERNAME"] } else { "root" }
$dbPass = if ($envMap.ContainsKey("DB_PASSWORD")) { $envMap["DB_PASSWORD"] } else { "" }
$primaryDb = if ($envMap.ContainsKey("DB_DATABASE") -and $envMap["DB_DATABASE"] -ne "") { $envMap["DB_DATABASE"] } else { "telunas_issue_tracker" }
$adminSlug = if ($envMap.ContainsKey("ADMIN_LOGIN_SLUG") -and $envMap["ADMIN_LOGIN_SLUG"] -ne "") { $envMap["ADMIN_LOGIN_SLUG"].Trim("/") } else { "telunas123454321" }
$ownerWa = if ($envMap.ContainsKey("OWNER_WHATSAPP_NUMBER") -and $envMap["OWNER_WHATSAPP_NUMBER"] -ne "") { $envMap["OWNER_WHATSAPP_NUMBER"] } else { "08113861133" }

if ($Database -notmatch '^[A-Za-z0-9_]+$') {
    throw "Nama database tidak valid: '$Database'. Hanya huruf, angka, dan underscore yang diperbolehkan."
}

if (($Database -ieq $primaryDb) -or ($Database -ieq "telunas_issue_tracker")) {
    throw "DITOLAK DEMI KEAMANAN: Target database '$Database' adalah database utama produksi. Gunakan database terpisah (default: telunas_issue_tracker_fresh)."
}

$mysqlExe = Resolve-MysqlExe

function Invoke-MysqlQuery {
    param(
        [string]$Query,
        [string]$TargetDb = ""
    )
    $args = @("-h", $dbHost, "-P", $dbPort, "-u", $dbUser)
    if ($dbPass -ne "") {
        $args += "--password=$dbPass"
    }
    if ($TargetDb -ne "") {
        $args += $TargetDb
    }
    $args += @("-N", "-B", "-e", $Query)

    $output = & $mysqlExe @args 2>&1
    if ($LASTEXITCODE -ne 0) {
        $errText = ($output | Out-String).Trim()
        throw "Perintah MySQL gagal (exit $LASTEXITCODE): $errText"
    }
    return ($output | Out-String).Trim()
}

# Resolve Admin WhatsApp for OTP demo (read-only lookup from primary DB if available, otherwise fallback)
$resolvedAdminWa = $AdminWhatsapp.Trim()
if ($resolvedAdminWa -eq "") {
    try {
        $waQuery = "SELECT whatsapp_number FROM users WHERE role = 'admin' AND is_active = 1 AND deleted_at IS NULL AND whatsapp_number IS NOT NULL AND TRIM(whatsapp_number) <> '' ORDER BY id ASC LIMIT 1;"
        $foundWa = Invoke-MysqlQuery -Query $waQuery -TargetDb $primaryDb
        if ($foundWa -ne "") {
            $resolvedAdminWa = $foundWa.Split("`n")[0].Trim()
        }
    } catch {
        Write-Host "[Info] Lookup WhatsApp admin dari DB '$primaryDb' dilewati: $($_.Exception.Message)" -ForegroundColor DarkYellow
    }
}
if ($resolvedAdminWa -eq "") {
    $resolvedAdminWa = $ownerWa
}

Write-Host ""
Write-Host "=== Telunas Demo Fresh Reset ===" -ForegroundColor Cyan
Write-Host "Primary DB (tidak disentuh) : $primaryDb"
Write-Host "Target Fresh DB             : $Database (via connection: mysql_fresh)"
Write-Host ""

# 1. Ensure fresh database exists
Invoke-MysqlQuery -Query "CREATE DATABASE IF NOT EXISTS ``$Database`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" | Out-Null

$savedEnv = @{
    DB_CONNECTION              = $env:DB_CONNECTION
    DB_FRESH_DATABASE          = $env:DB_FRESH_DATABASE
    DB_DATABASE                = $env:DB_DATABASE
    GOOGLE_SHEETS_SYNC_ENABLED = $env:GOOGLE_SHEETS_SYNC_ENABLED
    DEMO_ADMIN_EMAIL           = $env:DEMO_ADMIN_EMAIL
    DEMO_ADMIN_WHATSAPP        = $env:DEMO_ADMIN_WHATSAPP
    DEMO_DEFAULT_PASSWORD      = $env:DEMO_DEFAULT_PASSWORD
    DEMO_STAFF_WHATSAPP        = $env:DEMO_STAFF_WHATSAPP
}

Push-Location $repoRoot
try {
    Ensure-NoConfigCache -Root $repoRoot

    $env:DB_CONNECTION              = "mysql_fresh"
    $env:DB_FRESH_DATABASE          = $Database
    $env:DB_DATABASE                = $Database
    $env:GOOGLE_SHEETS_SYNC_ENABLED = "false"
    $env:DEMO_ADMIN_EMAIL           = $AdminEmail
    $env:DEMO_ADMIN_WHATSAPP        = $resolvedAdminWa
    $env:DEMO_DEFAULT_PASSWORD      = $DefaultPassword
    $env:DEMO_STAFF_WHATSAPP        = $StaffWhatsapp

    Assert-LaravelTargetDatabase -ExpectedConnection "mysql_fresh" -ExpectedDatabase $Database -PrimaryDatabase $primaryDb

    Write-Host "[1/2] Menjalankan migrate:fresh --database=mysql_fresh pada database '$Database'..." -ForegroundColor Yellow
    & php artisan migrate:fresh --database=mysql_fresh --force
    if ($LASTEXITCODE -ne 0) {
        throw "php artisan migrate:fresh gagal pada '$Database' dengan exit code $LASTEXITCODE"
    }

    Write-Host "[2/2] Menjalankan PresentationFreshSeeder --database=mysql_fresh pada database '$Database'..." -ForegroundColor Yellow
    & php artisan db:seed --database=mysql_fresh --class=PresentationFreshSeeder --force
    if ($LASTEXITCODE -ne 0) {
        throw "php artisan db:seed PresentationFreshSeeder gagal dengan exit code $LASTEXITCODE"
    }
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

$countsRaw = Invoke-MysqlQuery -TargetDb $Database -Query "SELECT (SELECT COUNT(*) FROM users), (SELECT COUNT(*) FROM lean_issues), (SELECT COUNT(*) FROM user_audit_logs);"
$countParts = $countsRaw -split "\s+"
$usersCount = if ($countParts.Length -ge 1) { $countParts[0] } else { "?" }
$issuesCount = if ($countParts.Length -ge 2) { $countParts[1] } else { "?" }
$auditCount = if ($countParts.Length -ge 3) { $countParts[2] } else { "?" }

Write-Host ""
Write-Host "=== Fresh Database Siap Digunakan ===" -ForegroundColor Green
Write-Host "Verifikasi '$Database': users = $usersCount | lean_issues = $issuesCount | user_audit_logs = $auditCount"
Write-Host ""
Write-Host "Admin Login URL : http://127.0.0.1:8001/$adminSlug/login" -ForegroundColor White
Write-Host "Admin Email     : $AdminEmail"
Write-Host "Admin WA (OTP)  : $resolvedAdminWa"
Write-Host "Password Semua  : $DefaultPassword"
Write-Host ""
Write-Host "Staff Login URL : http://127.0.0.1:8001/login" -ForegroundColor White

$staffDisplayWa = if ($StaffWhatsapp.Trim() -ne "") { $StaffWhatsapp.Trim() } else { "(default 081234567101..111)" }
$roster = @(
    [PSCustomObject]@{ Dept = "Engineer";    Email = "budi.engineer@telunasresorts.com";    WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567101" } },
    [PSCustomObject]@{ Dept = "HK";          Email = "siti.hk@telunasresorts.com";          WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567102" } },
    [PSCustomObject]@{ Dept = "Fasilitas";   Email = "joko.fasilitas@telunasresorts.com";   WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567103" } },
    [PSCustomObject]@{ Dept = "Kitchen";     Email = "ricky.kitchen@telunasresorts.com";    WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567104" } },
    [PSCustomObject]@{ Dept = "IT";          Email = "rian.it@telunasresorts.com";          WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567105" } },
    [PSCustomObject]@{ Dept = "GR";          Email = "wayan.gr@telunasresorts.com";         WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567106" } },
    [PSCustomObject]@{ Dept = "HR";          Email = "hendro.hr@telunasresorts.com";        WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567107" } },
    [PSCustomObject]@{ Dept = "Finance";     Email = "dewi.finance@telunasresorts.com";     WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567108" } },
    [PSCustomObject]@{ Dept = "Procurement"; Email = "doni.procurement@telunasresorts.com"; WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567109" } },
    [PSCustomObject]@{ Dept = "Reservasi";   Email = "maya.reservasi@telunasresorts.com";   WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567110" } },
    [PSCustomObject]@{ Dept = "OE";          Email = "hendra.oe@telunasresorts.com";        WA = if ($StaffWhatsapp.Trim() -ne "") { $staffDisplayWa } else { "081234567111" } }
)
$roster | Format-Table -AutoSize
Write-Host "Langkah berikutnya untuk menyalakan server versi kosong:" -ForegroundColor Cyan
Write-Host "  .\scripts\demo-fresh-start.ps1"
Write-Host ""
