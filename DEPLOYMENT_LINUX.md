# Panduan Deployment VPS Linux & Serah Terima Vendor (Ubuntu / Debian)

Dokumen ini berisi panduan resmi deployment **Telunas Issue Tracker** (Laravel 13 + React/Vite + WhatsApp Bot V2) di server **VPS Linux** untuk domain **`telunasissuetracker.web.id`** (~100 pengguna internal).

> **Keputusan Arsitektur (Opsi A — Kontrol Bot dari Dashboard Web):**
> WhatsApp Bot V2 (`whatsapp-bot/bot-v2.js`) dijalankan di bawah user **`www-data`** (sama dengan PHP-FPM), sehingga tombol **Start / Stop / Restart Bot WA** di dashboard Admin berfungsi normal tanpa konflik kepemilikan proses. Bot mengikat HTTP server strictly ke **`127.0.0.1:3000`** (tidak diekspos ke internet).

---

## 1. Prasyarat Sistem (System Packages)

Pastikan VPS Ubuntu/Debian sudah terinstal:
- **PHP `>= 8.3`** (wajib sesuai `composer.json` / Laravel 13.8)
- **Node.js `22.13+` LTS atau `24 LTS`** — **WAJIB**, karena `whatsapp-bot/sqliteAuthState.js` memakai modul bawaan **`node:sqlite`** (`DatabaseSync`) tanpa flag tambahan (mulai Node 22.13+ / Node 24 LTS) dan frontend memakai Vite 8.
- **MySQL 8.0+ / MariaDB 10.6+**
- **Nginx**, **Composer**, **Git**, **`psmisc`** (menyediakan `fuser`), dan **Certbot** (HTTPS/SSL).

```bash
# Update repository
sudo apt update && sudo apt upgrade -y

# Instal PHP 8.3 & ekstensi yang dibutuhkan Laravel + Google API + SQLite PDO
sudo apt install -y php8.3-fpm php8.3-cli php8.3-mysql php8.3-sqlite3 \
    php8.3-curl php8.3-mbstring php8.3-xml php8.3-zip php8.3-gd \
    php8.3-intl php8.3-bcmath composer nginx git psmisc curl \
    certbot python3-certbot-nginx

# Instal Node.js 22 LTS (minimal 22.13+ untuk node:sqlite tanpa flag; atau gunakan setup_24.x)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# Verifikasi versi
php -v
node -v
```

> **Firewall (UFW):** Hanya buka port **22 (SSH)**, **80 (HTTP)**, dan **443 (HTTPS)**. **JANGAN buka port `3000`** ke publik.

---

## 2. Clone Repositori & Instalasi Dependensi

```bash
cd /var/www
sudo git clone <REPO_URL> TelunasIssueTracker
cd /var/www/TelunasIssueTracker

# Dependensi PHP (produksi)
composer install --no-dev --optimize-autoloader

# Build frontend Vite (wajib dijalankan di server karena public/build di-ignore Git)
# Flag --legacy-peer-deps dipakai untuk menghindari konflik peer dependency Vite 8 vs @vitejs/plugin-react 4.7
npm ci --legacy-peer-deps
npm run build

# Dependensi WhatsApp Bot V2
cd /var/www/TelunasIssueTracker/whatsapp-bot
npm ci --omit=dev
cd /var/www/TelunasIssueTracker
```

---

## 3. Izin Direktori (File Permissions — Opsi A)

Web server (`www-data`) membutuhkan izin tulis pada `storage/`, `bootstrap/cache/`, `public/uploads/`, dan **`whatsapp-bot/`** (agar dashboard bisa start/stop bot, menulis log runtime, SQLite sesi Baileys, dan `config.json`):

```bash
cd /var/www/TelunasIssueTracker

sudo chown -R www-data:www-data storage bootstrap/cache public/uploads whatsapp-bot
sudo chmod -R 775 storage bootstrap/cache public/uploads whatsapp-bot
```

> Jika vendor menjalankan `composer`/`npm` memakai user deploy selain `www-data`, pastikan `storage`, `bootstrap/cache`, `public/uploads`, dan `whatsapp-bot` dikembalikan ke `www-data:www-data` setelah setiap update.

---

## 4. Konfigurasi Environment (`.env`)

Salin `.env.example` menjadi `.env` dan generate `APP_KEY` baru:

```bash
cp .env.example .env
php artisan key:generate
```

Nilai wajib untuk produksi:
```ini
APP_NAME="Telunas Issue Tracker"
APP_ENV=production
APP_DEBUG=false
APP_URL=https://telunasissuetracker.web.id
# Opsional; otomatis fallback ke APP_URL bila kosong
APP_PUBLIC_URL=https://telunasissuetracker.web.id
# Kosongkan TAILSCALE_URL di server produksi
TAILSCALE_URL=

LOG_STACK=daily
LOG_DAILY_DAYS=14
LOG_LEVEL=info

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=telunas_db
DB_USERNAME=telunas_user
DB_PASSWORD=<password-kuat>

SESSION_DRIVER=database
SESSION_SECURE_COOKIE=true
# Opsi 1 (Direkomendasikan — Nginx VPS langsung + Let's Encrypt): biarkan kosong.
# Opsi 2 (Cloudflare Proxy awan oranye): isi '*' atau daftar CIDR Cloudflare.
TRUSTED_PROXIES=

# Generate string acak baru (mis. openssl rand -hex 32)
BOT_API_KEY=<string-acak-panjang>
BOT_PORT=3000
# Biarkan false agar saat pairing awal / ganti nomor tidak otomatis broadcast ke seluruh grup Telunas
BOT_ANNOUNCE_NUMBER_CHANGE=false
# Biarkan false agar bot hanya mengirim ke ID grup resmi yang tertulis di whatsapp-bot/config.json
BOT_AUTO_DISCOVER_GROUPS=false
# Opsional bila bot perlu memanggil Laravel lewat HTTP lokal
# BASE_URL=http://127.0.0.1

# Ganti slug login Admin dari nilai default
ADMIN_LOGIN_SLUG=<slug-rahasia-baru>

# Dari Telunas (dikirim terpisah di luar Git)
OWNER_WHATSAPP_NUMBER=<nomor-owner-telunas>
GOOGLE_LEAN_SPREADSHEET_ID=<id-sheet-isu>
GOOGLE_AUDIT_SPREADSHEET_ID=<id-sheet-audit>
GOOGLE_EMPLOYEE_SPREADSHEET_ID=<id-sheet-karyawan>
GOOGLE_SHEET_ISSUES_WEBHOOK_URL=<url-apps-script-opsional>
GOOGLE_SHEET_LOCATIONS_WEBHOOK_URL=<url-apps-script-opsional>
```

Jalankan migrasi & cache produksi:
```bash
sudo -u www-data php artisan migrate --force
sudo -u www-data php artisan optimize
```

> [!WARNING]
> **JANGAN jalankan `php artisan db:seed` di produksi!**
> `DatabaseSeeder` berisi seeder akun dan tiket **dummy** (`DepartmentUsersSeeder`, `ApprovalTicketSeeder`).
>
> Jika memulai dari database kosong (bukan migrasi dump MySQL lama), buat **1 akun Admin pertama** lewat `php artisan tinker` (gunakan `HOME=/tmp XDG_CONFIG_HOME=/tmp` agar PsySH tidak gagal menulis ke `/var/www/.config`):
> ```bash
> sudo -u www-data env HOME=/tmp XDG_CONFIG_HOME=/tmp php artisan tinker
> ```
> Lalu jalankan:
> ```php
> \App\Models\User::create([
>     'name' => 'Admin Telunas',
>     'staff_name' => 'Admin Telunas',
>     'email' => 'admin@telunasresorts.com',
>     'password' => \Illuminate\Support\Facades\Hash::make('GantiPasswordKuat123!'),
>     'role' => 'admin',
>     'department' => 'Admin',
>     'whatsapp_number' => '08xxxxxxxxxx',
>     'is_active' => true,
>     'approval_status' => 'approved',
>     'permissions' => \App\Http\Controllers\UserController::getDefaultPermissions('admin'),
> ]);
> ```

> Catatan: jika `APP_DEBUG`, `APP_URL`, atau variabel `.env` diubah kemudian, jalankan ulang `sudo -u www-data php artisan optimize:clear && sudo -u www-data php artisan optimize`.

---

## 5. Konfigurasi Jaringan & Nginx (Virtual Host + Keamanan)

### Pilihan Proxy / SSL (~100 Pengguna Internal)
- **Opsi 1 (Direkomendasikan): Nginx VPS Langsung + Let's Encrypt**
  - Jika memakai Cloudflare untuk DNS, set status **DNS Only (awan abu-abu)**.
  - Biarkan `TRUSTED_PROXIES=` kosong di `.env`.
  - Paling cepat, stabil, dan bebas risiko *redirect loop* atau cache HTML/CSRF dari proxy pihak ketiga.
- **Opsi 2 (Opsional): Cloudflare Proxy (Awan Oranye) + Nginx VPS**
  - Dipakai hanya bila butuh WAF / Geo-blocking (mis. batasi ke Indonesia & Singapura).
  - Wajib: SSL mode **Full (Strict)** (tetap pasang SSL di Nginx, jangan *Flexible*), isi `TRUSTED_PROXIES=*` (atau CIDR resmi Cloudflare), matikan *Rocket Loader*, dan jangan cache halaman HTML maupun `/api/*`.

### Virtual Host Nginx
Contoh `/etc/nginx/sites-available/telunas`:

```nginx
server {
    listen 80;
    server_name telunasissuetracker.web.id;
    root /var/www/TelunasIssueTracker/public;

    index index.php;
    charset utf-8;

    # Batas ukuran upload foto bukti isu & avatar
    client_max_body_size 25M;

    # Keamanan: blokir eksekusi script/HTML/SVG di folder upload (Nginx mengabaikan .htaccess)
    location ^~ /uploads/ {
        location ~* \.(php|php\d|phtml|pht|phar|pl|py|jsp|asp|aspx|sh|cgi|exe|html|htm|xhtml|shtml|svg|svgz|xml|js|mjs)$ {
            deny all;
        }
        add_header X-Content-Type-Options "nosniff" always;
        try_files $uri =404;
    }

    # Pastikan update Service Worker / PWA langsung diterima browser staf
    location = /sw.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        add_header Pragma "no-cache" always;
        add_header Expires "0" always;
        try_files $uri =404;
    }

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location = /favicon.ico { access_log off; log_not_found off; }
    location = /robots.txt  { access_log off; log_not_found off; }

    error_page 404 /index.php;

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        include fastcgi_params;
        fastcgi_read_timeout 60;
    }

    location ~ /\.(?!well-known).* {
        deny all;
    }
}
```

Aktifkan Nginx & pasang HTTPS (Certbot):
```bash
sudo ln -s /etc/nginx/sites-available/telunas /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Pasang SSL Let's Encrypt
sudo certbot --nginx -d telunasissuetracker.web.id
```

Pastikan `upload_max_filesize` dan `post_max_size` di `/etc/php/8.3/fpm/php.ini` minimal `25M`, lalu `sudo systemctl reload php8.3-fpm`.

---

## 6. Crontab (`www-data`) & Rotasi Log (Opsi A)

### A. Crontab `www-data`
Jalankan editor crontab milik **`www-data`**:
```bash
sudo crontab -e -u www-data
```

Tambahkan baris berikut:
```cron
# Wajib: menjalankan lean:reconcile-sheets, lean:check-sheet-drift (tiap jam), lean:check-escalations, lean:flush-wa-notifications, session:prune, queue:prune-batches
* * * * * cd /var/www/TelunasIssueTracker && php artisan schedule:run >> /dev/null 2>&1

# Opsional (Opsi A): otomatis menyalakan Bot WA V2 setelah VPS reboot di bawah user www-data
@reboot sleep 10 && cd /var/www/TelunasIssueTracker/whatsapp-bot && nohup /usr/bin/node bot-v2.js >> bot_v2_runtime.log 2>&1 < /dev/null &
```

> **Catatan Antrean (Queue):** Seluruh background dispatch pada `LeanController` menggunakan `->afterResponse()` yang langsung diproses PHP-FPM setelah respons dikirim ke browser, sehingga **tidak wajib** menjalankan daemon `queue:work` terpisah.
>
> **Penting (Opsi A):** Jangan menjalankan PM2 auto-respawn sebagai **`root`** jika Admin tetap ingin memakai tombol **Start / Stop / Restart** di dashboard web, karena proses milik `root` tidak bisa dihentikan oleh PHP-FPM (`www-data`) dan PM2 akan langsung menyalakannya lagi setelah tombol Stop ditekan.

### B. Rotasi Log (Cegah Disk VPS Penuh)
- **Laravel:** sudah otomatis memakai `LOG_STACK=daily` (retensi `LOG_DAILY_DAYS=14` hari).
- **Bot WA:** tambahkan `/etc/logrotate.d/telunas-bot`:
```text
/var/www/TelunasIssueTracker/whatsapp-bot/bot_v2_runtime.log {
    weekly
    rotate 4
    maxsize 20M
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
```

---

## 7. Checklist Serah Terima ke Vendor

### A. File & Kunci WAJIB dari Telunas (kirim terpisah di luar Git)
- [ ] `storage/app/google-credentials.json` (Service Account Google Cloud untuk Sheets)
- [ ] `whatsapp-bot/config.json` (berisi `generalGroupId` & `departmentGroups` `...@g.us`; **pastikan `"lastKnownBotPhone": null`** sebelum diserahkan agar tidak dianggap migrasi nomor lama)
- [ ] `GOOGLE_LEAN_SPREADSHEET_ID`, `GOOGLE_AUDIT_SPREADSHEET_ID`, `GOOGLE_EMPLOYEE_SPREADSHEET_ID`
- [ ] `GOOGLE_SHEET_ISSUES_WEBHOOK_URL` & `GOOGLE_SHEET_LOCATIONS_WEBHOOK_URL` (jika masih memakai Apps Script webhook)
- [ ] `OWNER_WHATSAPP_NUMBER` (nomor eskalasi SLA 3 jam)
- [ ] Kredensial SMTP (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS`) jika email aktif
- [ ] *(Opsional jika migrasi data lama)* Dump MySQL, folder `public/uploads/`, `storage/app/yearly_spreadsheets.json`, dan `storage/app/employee_spreadsheet_config.json`

### B. Dibuat Baru oleh Vendor di VPS
- [ ] `APP_KEY` (`php artisan key:generate`)
- [ ] `BOT_API_KEY` (string acak baru min. 32–64 karakter; otomatis dibaca bersama oleh Laravel & `bot-v2.js`)
- [ ] `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
- [ ] `ADMIN_LOGIN_SLUG` baru (disepakati bersama Telunas)
- [ ] *(Opsional)* `VAPID_PUBLIC_KEY` & `VAPID_PRIVATE_KEY` jika `WEB_NOTIFICATIONS_ENABLED=true`

### C. JANGAN Diserahkan / JANGAN Di-commit
- [ ] **JANGAN** salin folder sesi `whatsapp-bot/auth_info_baileys/` dari laptop lokal — lakukan pairing baru langsung dari web setelah VPS live.
- [ ] **JANGAN** menyerahkan file `.env` lokal atau key lama yang tidak terpakai (`IMGBB_API_KEY`, `GOOGLE_CLIENT_ID`/`SECRET`, `GOOGLE_CALENDAR_ID`, `GOOGLE_OPS_SPREADSHEET_ID`, `GOOGLE_DRIVE_FOLDER_ID`, `GEMINI_API_KEY`, `TAILSCALE_URL`).

---

## 8. Verifikasi Pasca-Deploy

1. Akses `https://telunasissuetracker.web.id/up` → harus mengembalikan HTTP `200`.
2. Pastikan `http://IP_VPS:3000/status` **tidak bisa diakses dari luar** (timeout/refused), sementara dari dalam VPS `curl http://127.0.0.1:3000/status` mengembalikan JSON.
3. Login sebagai Admin lewat `/<ADMIN_LOGIN_SLUG>` → pastikan cookie session aman (`Secure`, `HttpOnly`).
4. Uji **Bot WA** → buka `/<ADMIN_LOGIN_SLUG>`, login dengan email & password Admin pertama → klik **Aktifkan Bot** → langsung **scan QR Code** (atau pakai tab **Kode Pairing**) yang muncul di halaman login menggunakan HP nomor bot → begitu terhubung, OTP otomatis terkirim ke WA Admin (tidak perlu SSH).
5. Uji upload foto pada 1 isu test → pastikan file muncul di `/uploads/...` dan file `.php` palsu di `/uploads/` mengembalikan `403 Forbidden`.
6. Pastikan `/sw.js` mengembalikan header `Cache-Control: no-cache, no-store, must-revalidate`.
7. Cek crontab aktif: `sudo crontab -l -u www-data`.
8. Cek log Laravel (`storage/logs/laravel-*.log`) & log Bot (`whatsapp-bot/bot_v2_runtime.log`) bebas error.
9. Uji deteksi integritas Google Sheet: `sudo -u www-data php artisan lean:check-sheet-drift --force` dan pastikan **Panel Admin → Audit & Sheet Isu** menampilkan daftar Sheet tahunan serta email Service Account dari `storage/app/google-credentials.json`.
