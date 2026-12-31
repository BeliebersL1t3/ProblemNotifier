# Telunas Resort Issue Tracker & WhatsApp Notification Bot

<p align="center">
  <img src="public/logo.png" width="150" alt="Telunas Resorts Logo">
</p>

<p align="center">
  <b>A production-ready, real-time facility maintenance, incident tracking, and operational dispatch platform built for Telunas Resorts.</b><br>
  Powered by Laravel 13, React 18, Inertia.js v2, Vite 8, a 3-Spreadsheet Google Sheets API v4 ecosystem, an Interactive Resort Map, an Offline Outbox with Late-Send detection, a 5-tab Admin Panel & Configuration Hub, and a pure-dispatch WhatsApp Bot V2 (Baileys v7).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Laravel-13.x-FF2D20?style=for-the-badge&logo=laravel&logoColor=white" alt="Laravel 13">
  <img src="https://img.shields.io/badge/PHP-8.3%2B-777BB4?style=for-the-badge&logo=php&logoColor=white" alt="PHP 8.3+">
  <img src="https://img.shields.io/badge/React-18.x-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 18">
  <img src="https://img.shields.io/badge/Inertia.js-v2-9553E9?style=for-the-badge&logo=inertia&logoColor=white" alt="Inertia.js v2">
  <img src="https://img.shields.io/badge/Tailwind_CSS-v3-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS v3">
  <img src="https://img.shields.io/badge/Vite-8.x-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8">
  <img src="https://img.shields.io/badge/WhatsApp_Bot-V2_(Baileys_v7)-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="WhatsApp Bot V2">
  <img src="https://img.shields.io/badge/Google_Sheets-API_v4-34A853?style=for-the-badge&logo=google-sheets&logoColor=white" alt="Google Sheets API v4">
  <img src="https://img.shields.io/badge/Database-MySQL_%2F_MariaDB-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL / MariaDB">
</p>

---

## Table of Contents

- [Overview](#-overview)
- [System Architecture](#-system-architecture)
- [Core Features](#-core-features)
  - [1. Interactive Issue Tracker Dashboard (`/` & `/lapangan`)](#1-interactive-issue-tracker-dashboard---lapangan)
  - [2. Interactive Resort Map (`/lapangan/peta`)](#2-interactive-resort-map-lapanganpeta)
  - [3. Analytics & Reporting (`/lapangan/analisis`)](#3-analytics--reporting-lapangananalisis)
  - [4. Admin Panel & Configuration Hub (`/users`)](#4-admin-panel--configuration-hub-users)
  - [5. Three-Spreadsheet Google Cloud Ecosystem](#5-three-spreadsheet-google-cloud-ecosystem)
  - [6. WhatsApp Bot V2 (`whatsapp-bot/bot-v2.js`)](#6-whatsapp-bot-v2-whatsapp-botbot-v2js)
  - [7. Security, Authentication & Access Control](#7-security-authentication--access-control)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Key Routes & Scheduled Tasks](#-key-routes--scheduled-tasks)
- [Environment Configuration Reference](#-environment-configuration-reference)
- [Local Development Setup](#-local-development-setup)
- [Production Linux VPS Deployment](#-production-linux-vps-deployment)
- [Testing & Quality Checks](#-testing--quality-checks)
- [Security & Secret Handling](#-security--secret-handling)
- [License](#-license)

---

## 📌 Overview

**Telunas Resort Issue Tracker** centralizes facility maintenance, guest-facing issue reporting, cross-departmental escalations, staff administration, and audit governance across **Telunas Private Island (TPI)**, **Telunas Beach Resort (TBR)**, and the **Main Office (Kantor)**.

All operational actions happen through the responsive **Web Dashboard** (desktop & mobile friendly, bilingual **Bahasa Indonesia / English**, Light & Dark *Liquid Glass* themes), while **WhatsApp Bot V2** serves purely as an **outbound notification & OTP dispatch channel** (no incoming chat command parser) keeping teams notified in real time.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph Client["Web Client (Desktop & Mobile)"]
        UI["React 18 + Inertia.js v2\nTailwind CSS v3 + Recharts"]
        OUTBOX["Offline Outbox\n(Idempotency & Late-Send)"]
    end

    subgraph Server["Laravel 13 Backend (PHP 8.3+)"]
        APP["Controllers & Services\n(RBAC, Departments, Audits)"]
        SCHED["Task Scheduler\n(Reconcile, Drift, SLA, WA Flush)"]
        DB[("MySQL / MariaDB\nPrimary Source of Truth")]
        UPLOADS[("Local Storage\npublic/uploads")]
    end

    subgraph Google["Google Cloud APIs"]
        GS_ISSUES["Yearly Issues Sheets\n(Januari - Desember)"]
        GS_EMP["Master Employee Sheet\n(Data Karyawan, A:K)"]
        GS_AUDIT["Security & Ops Audit Sheet\n(Monthly Tabs, A:H)"]
    end

    subgraph Bot["WhatsApp Bot V2 (127.0.0.1:3000)"]
        BAILEYS["Node.js + Express 5\nBaileys v7 + SQLite Auth"]
        WA["WhatsApp DMs (OTP & Alerts)\n& Explicit Telunas Groups"]
    end

    UI <-->|"HTTPS / Inertia + Axios"| APP
    OUTBOX -.->|"Auto-Sync on Reconnect"| APP
    APP <--> DB
    APP <--> UPLOADS
    SCHED <--> APP
    APP <-->|"Service Account JSON"| GS_ISSUES
    APP <-->|"Two-Way Sync"| GS_EMP
    APP <-->|"Live Append & Reconcile"| GS_AUDIT
    APP <-->|"X-Bot-Key (Localhost)"| BAILEYS
    BAILEYS --> WA
```

---

## ✨ Core Features

### 1. Interactive Issue Tracker Dashboard (`/` & `/lapangan`)
- **Complete Ticket Lifecycle**: `Open` → `In Progress` → `Pending` → `Resolved`, plus controlled **Reopen** with reason logging and counter tracking.
- **Reporter-Driven Workflow & ETA Picker**: Reporters can edit details within allowed rules, set/update estimated completion times (`EtaPickerField`), and track progress step-by-step in a phase-based **Activity Timeline**.
- **Cross-Department Transfers**: Hand off tickets to another department with explicit `Accept`, `Reject`, or `Cancel` actions and automatic notifications.
- **Safe Delete Requests**: Non-privileged staff can submit deletion requests with mandatory reasons; authorized admins/reviewers approve or reject them with full audit logging.
- **Client-Side Image Compression & Zoom Lightbox**: Optimizes uploaded photos before transfer and renders high-resolution previews with zoom controls.
- **Offline Outbox & Late-Send Detection**:
  - Submissions made during Wi-Fi outages are safely persisted locally with idempotency keys and original incident timestamps.
  - Auto-syncs when connectivity returns, flagging delayed reports with **Late Send (`⏳ Telat Terkirim`)** badges showing input time vs. server sync time.
- **Auto-Escalation Engine**: Scheduled SLA monitor (`lean:check-escalations`) checks overdue tickets every minute and dispatches escalation notices.
- **Bilingual UI & Adaptive Themes**: Instant **ID / EN** language toggle and **Light / Dark Liquid Glass** styling, including responsive mobile bottom navigation.
- **Live Polling & Version Checks**: Lightweight `/lapangan/issues-version` polling keeps open boards fresh without unnecessary payloads.
- **Customizable Table Columns & PDF Ticket Export**: Toggle visible table columns and generate individual printable ticket PDFs.

### 2. Interactive Resort Map (`/lapangan/peta`)
- **Pin-Based Spatial Tracking**: Plot and inspect maintenance issues across **TPI**, **TBR**, and **Kantor** directly on interactive resort maps.
- **Mini-Map Pin Picker**: Attach or update exact coordinates right from the Report Issue and Edit Issue modals.
- **Combined Filters**: Filter pins by status, department, and consistent **calendar date-to-date range pickers**.

### 3. Analytics & Reporting (`/lapangan/analisis`)
- **Operational KPIs & Charts**: Powered by **Recharts** for status breakdowns, category distributions, department performance, and response/resolution timelines.
- **Multi-Dimensional Filtering**: Filter by department, status, category, and exact calendar date-to-date ranges.
- **Export Suite**: Client-side printable **PDF reports** (`jsPDF` + `jspdf-autotable`) and structured **Excel exports** (`ExcelJS`), guarded by the `can_export_reports` permission flag.

### 4. Admin Panel & Configuration Hub (`/users`)
Consolidated into **5 dedicated tabs** (accessible exclusively to Administrators, with matching **Admin Panel** navigation labels across Header, Profile, and Page Transitions):

1. **Users Directory (`Daftar Pengguna`)**
   - Scoped action toolbar containing **Sync Employee Sheet** and **+ New User** (shown exclusively inside this tab).
   - Clickable stat cards synced two-way with table filters (`Total Accounts`, `Admin`, `Department Staff`, `Archived`).
   - Full CRUD, HOD promotion/demotion, password resets, batch permission editor, and admin-protected batch archive/restore (soft delete preserves ticket history).
2. **Audit & Sheets (`Audit & Sheets`)**
   - Dedicated Security & Admin CRUD audit trail (user creation/updates, permissions, password resets, WA template changes, department updates).
   - Interactive **Before/After Audit Detail Modal** showing structured human-readable diffs instead of raw JSON.
   - Live auto-append to Google Audit Sheet, plus manual **Sinkronkan ke Sheet** and two-way deletion reconciliation with an **anti-wipe guard**.
3. **WhatsApp Templates (`Template WA`)**
   - Edit every WhatsApp notification message template directly from the Admin Panel (no hardcoded templates).
   - Enable/disable individual templates, reset one or all templates to system defaults, preview rendered output, and send a **Test Send** (automatically prompts the admin to start Bot V2 if it is offline).
4. **Departments & Subdivisions (`Departemen`)**
   - Ships with **11 default resort departments** (`HR`, `GR`, `OE`, `Kitchen`, `HK`, `IT`, `Procurement`, `Finance`, `Reservasi`, `Engineer`, `Fasilitas`) and supports unlimited custom departments.
   - Customize canonical key name, ticket code prefix, display label, color palette with auto-contrast text, aliases (for Employee Sheet matching), sort order, and active status.
   - **Active Toggle** controls visibility in all dropdowns (*Report Issue*, *Transfer*, *Add/Edit User*, filters, PDFs) and active catalog sync to Bot V2; unchecking soft-hides a department while keeping historical tickets intact.
   - **Inline Subdivision Manager**: Add, rename (auto-syncing all assigned staff accounts), or remove subdivisions directly on department cards.
   - **Side-by-Side Live Dashboard Preview**: Shows real-time previews of how the department looks in an **Issue Card**, **Staff Row**, **Dropdown Sort Order**, and **Google Sheet Key & Aliases** — highlighting the matching card as you focus each input.
   - **Duplicate Checker**: Real-time inline UI blocker (disabling submit) plus strict backend HTTP `422` validation rejecting case-insensitive/whitespace-normalized collisions across `name`, `display_label`, and `aliases` (including inactive departments with a reactivate hint), plus a non-blocking prefix-reuse warning.
5. **Issues Audit & Sheets (`Audit & Sheet Isu`)**
   - Dedicated issue-change audit log (dashboard edits, Google Sheet pulls, locked-column restores, delete requests/rejections, reopens).
   - **Yearly Issues Spreadsheet Manager**: Connect and manage per-year Google Spreadsheets (`2024`, `2025`, `2026`, etc.) with a year selector.
   - **Safe Manual Pull & Auto-Restore**: Dry-run preview (`preview_hash` 409 stale guard) pulling only **5 allowed text columns** from the sheet back into the dashboard while automatically detecting and **restoring unauthorized edits to locked columns**.
   - **Automated Sheet Drift Alerts**: Hourly scheduled scan (`lean:check-sheet-drift`) plus on-login checks notify Admins via dashboard banner/bell and WhatsApp if someone edits locked columns or leaves unpulled changes.

### 5. Three-Spreadsheet Google Cloud Ecosystem

All spreadsheets connect via a single Google Cloud Service Account JSON (`storage/app/google-credentials.json`) with **no hardcoded spreadsheet IDs or emails** in code:

| Spreadsheet | `.env` Variable | Tabs & Layout | Sync Direction |
| :--- | :--- | :--- | :--- |
| **Yearly Issues Sheet** | `GOOGLE_LEAN_SPREADSHEET_ID` *(plus per-year mappings in `storage/app/yearly_spreadsheets.json`)* | 12 monthly tabs (`Januari`–`Desember`) | Dashboard → Sheet automatic (reconciled every minute); Sheet → Dashboard **manual only** via *Tarik Edit Sheet* (5 safe text cols + locked-col restore) |
| **Master Employee Sheet** | `GOOGLE_EMPLOYEE_SPREADSHEET_ID` *(overrideable in `storage/app/employee_spreadsheet_config.json`)* | `Data Karyawan` (11 cols `A:K`: Nama, Dept, No WA, Email, Password, Role, Subdivisi, Status Akun, Status Sinkronisasi, Tanggal Dibuat, Dibuat Oleh) | Two-way sync via *Sync Spreadsheet Karyawan* + automatic single-row sync on Admin account edits |
| **Security & Ops Audit Sheet** | `GOOGLE_AUDIT_SPREADSHEET_ID` | Monthly tabs (`Jan 2026`, `Des 2026`, etc.) — **8 columns (`A:H`)**: `ID Log`, `Waktu Kejadian (WIB)`, `Kategori`, `Tipe Aksi`, `Admin Pelaksana`, `Target Akun / Objek`, `Keterangan & Rincian Perubahan`, `Alamat IP` | Live auto-append (Dashboard → Sheet); two-way soft-delete reconciliation with anti-wipe protection |

**Audit Sheet Design Highlights (`AuditSheetService`):**
- **Telunas Light Emerald theme**: `#065F46` header with crisp white bold text, frozen row 1 (`38px`), explicit data-row background reset, alternating zebra striping (`#FFFFFF` / `#F8FAFC`), subtle `#E2E8F0` grid borders, and active **Basic Filter bar** across `A1:H`.
- **Automatic Conditional Formatting badges** (applied once per tab, zero extra API calls on new rows):
  - `Kategori`: `Keamanan` (rose), `Pengguna` (emerald), `Isu & Sheet` (sky), `Departemen` (violet), `Template WA` (teal).
  - `Tipe Aksi`: red (archive/delete/password/rejected), green (created/restored/added), amber (permissions/restore/reopen/reset), blue (updated/pull/sync/export).
- **Multi-line bullet (`•`) details** in a wide `540px` column for instant readability.
- Re-syncing is **idempotent**: automatically expands columns to 8 and clears old banding/conditional rules before re-applying.

### 6. WhatsApp Bot V2 (`whatsapp-bot/bot-v2.js`)
- **Pure Outbound Dispatch & OTP Service**: Sends ticket notifications, SLA escalations, drift alerts, template test sends, and login OTP codes. **No incoming WhatsApp chat commands are parsed** — all issue operations happen inside the Web Dashboard.
- **Strict Localhost Security**: Authenticated via `X-Bot-Key` (`BOT_API_KEY`) shared between Laravel and `127.0.0.1:3000`.
- **Production Safety Defaults**:
  - `BOT_ANNOUNCE_NUMBER_CHANGE=false` — prevents automatic number-change broadcasts on fresh deploys or re-pairing.
  - `BOT_AUTO_DISCOVER_GROUPS=false` — ensures the bot only posts to explicit `...@g.us` group IDs listed in `whatsapp-bot/config.json` (plus strict word-boundary matching when discovery is ever manually used).
- **Dynamic Department Catalog Sync**: Receives `POST /sync-departments` whenever departments change in the Admin Panel and refreshes from `GET /api/bot/departments`.
- **Zero-SSH Bot Recovery (Admin Login & Profile)**:
  - Render a **live QR Code** or request an **8-digit Phone Pairing Code** directly inside the hidden Admin Login portal (`/<ADMIN_LOGIN_SLUG>/login`) when the bot is disconnected, as well as from **Profile → Bot Management** (`BotControlModal`).
- **Queued Outbox Retry**: Failed WA deliveries are retried automatically every minute by `lean:flush-wa-notifications`.
- **SQLite Session Storage**: Uses `sqliteAuthState.js` with `housekeeping.js` for reliable session persistence and cleanup.

### 7. Security, Authentication & Access Control
- **Role-Based Access Control (RBAC) + Granular Flags**: `admin`, `department`, `staff`, plus per-user capabilities (`can_view_all_departments`, `can_manage_issues`, `can_delete_issues`, `can_access_analytics`, `can_access_calendar`, `can_sync_google_calendar`, `can_export_reports`, `can_manage_categories`).
- **WhatsApp Login OTP**: Configurable TTL, max attempts, and resend cooldown (`LOGIN_OTP_*`).
- **Hidden Admin Login Portal**: Secret slug configured via `ADMIN_LOGIN_SLUG` with built-in bot recovery controls.
- **Isolated Named Rate Limiters**: Separate buckets for `bot-recovery-start`, `bot-recovery-status`, `bot-recovery-pair`, `otp-verify`, and `otp-resend` so QR status polling never triggers `429 Too Many Requests` during OTP verification.
- **Optional Resort Wi-Fi Restriction**: Controlled by `RESTRICT_TELUNAS_WIFI` (default `false` for cloud hosting) with leader passcode bypass (`/telunas-wifi-bypass`).
- **Proxy & Header Hardening**: Configurable `TRUSTED_PROXIES` (empty on direct VPS Nginx to prevent `X-Forwarded-For` spoofing; set to proxy IP/CIDR when behind Tailscale Funnel or Cloudflare), `SESSION_SECURE_COOKIE`, `SecurityHeaders` middleware, strict CSRF verification, and `BCRYPT_ROUNDS=12`.
- **Feature Flags**: Toggle `REGISTRATION_ENABLED`, `WEB_NOTIFICATIONS_ENABLED`, and `APPROVAL_TICKETS_ENABLED` cleanly via `.env`.

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Backend** | PHP `^8.3`, Laravel `^13.8`, Inertia.js Laravel `^2.0`, Ziggy `^2.0`, `minishlink/web-push ^11.0`, `google/apiclient` |
| **Frontend** | React `^18.2`, `@inertiajs/react ^2.0`, Vite `^8.0`, Tailwind CSS `^3.2`, Radix UI (`Dialog`, `Select`), Lucide Icons, Axios `^1.19` |
| **Charts & Exports** | Recharts `^3.10`, jsPDF `^4.2` + `jspdf-autotable ^5.0`, ExcelJS `^4.4` |
| **WhatsApp Bot V2** | Node.js (CommonJS), `@whiskeysockets/baileys ^7.0.0-rc14`, Express `^5.2`, Axios `^1.19`, Pino `^10.3`, `qrcode ^1.5` |
| **Database** | MySQL 8+ / MariaDB 10.11+ (SQLite supported for automated tests) |
| **Testing & Tooling** | PHPUnit `^12.5`, Laravel Pint `^1.27`, Node.js built-in test runner (`node --test`) |

---

## 📁 Project Structure

```text
TelunasIssueTracker/
├── app/
│   ├── Console/Commands/           # Sync, reconcile, drift, escalation, WA flush & helper commands
│   ├── Http/
│   │   ├── Controllers/            # Lean, User, Department, WhatsAppTemplate, BotControl, Auth/*
│   │   └── Middleware/             # EnsureUserIsActive, RestrictToTelunasNetwork, SecurityHeaders, VerifyBotApiKey
│   ├── Models/                     # LeanIssue, Department, User, UserAuditLog, WhatsAppTemplate, etc.
│   └── Services/                   # AuditSheet, EmployeeSheet, LeanSheetDirect, Department, TicketNotification, WhatsAppBotLauncher
├── config/                         # telunas.php, services.php, trustedproxy.php, etc.
├── database/                       # Migrations & seeders
├── resources/js/
│   ├── Components/
│   │   ├── CampusFix/              # Header, MobileBottomNav, PageTransitionOverlay, Map, Analytics, Modals
│   │   ├── Profile/                # AdminBotManagementCard, ProfileTicketModals
│   │   └── Users/                  # AuditTrailTab, DepartmentsTab, DepartmentLivePreview, WhatsAppTemplatesTab, UserModal
│   ├── Pages/
│   │   ├── Auth/                   # Login (with QR/Pairing bot recovery), VerifyOtp, Register, Reset
│   │   ├── Lean/                   # Index (Dashboard), Map, Analytics
│   │   ├── Profile/Edit.jsx        # Account settings, Bot Management & Admin Hub card
│   │   └── Users.jsx               # 5-tab Admin Panel & Configuration Hub
│   ├── constants/                  # Dynamic department colors & staff catalogs
│   ├── context/                    # Bilingual LanguageContext (ID/EN)
│   └── services/                   # Offline outbox, image compressor, Web Push
├── routes/
│   ├── web.php                     # App & internal API routes
│   ├── auth.php                    # Login, hidden admin portal, bot recovery & OTP routes
│   └── console.php                 # Scheduled background tasks
├── tests/                          # Feature, Unit & JS tests
├── whatsapp-bot/
│   ├── bot-v2.js                   # Express + Baileys V2 dispatch server
│   ├── sqliteAuthState.js          # SQLite Baileys session store
│   ├── housekeeping.js             # Auth/log cleanup utilities
│   ├── config.json.example         # Template for explicit WA group IDs
│   └── tests/                      # Bot unit tests
├── .env.example                    # Safe environment configuration template
└── DEPLOYMENT_LINUX.md             # Full Linux VPS production deployment guide
```

---

## 🔗 Key Routes & Scheduled Tasks

### Primary Web Routes
| Route | Description |
| :--- | :--- |
| `/` & `/lapangan` | Main Issue Tracker Dashboard (authenticated, active users) |
| `/lapangan/peta` | Interactive Resort Map (`/peta` redirects here) |
| `/lapangan/analisis` | Performance Analytics & PDF/Excel Exports (`/analisis` redirects here) |
| `/profile` | User profile, notification preferences, WA bot controls (Admin), Admin Hub link |
| `/users` | **Admin Panel & Configuration Hub** (5 tabs — Admin only) |
| `/login` | Staff login + WhatsApp OTP verification (`/login/otp`) |
| `/<ADMIN_LOGIN_SLUG>/login` | Hidden Admin Login portal with inline Bot V2 QR / Pairing recovery |
| `/up` | Application health check endpoint |

### Scheduled Background Tasks (`routes/console.php`)
| Command | Frequency | Purpose |
| :--- | :--- | :--- |
| `lean:reconcile-sheets` | Every minute | Sync & reconcile Yearly Issues Sheets with dashboard state |
| `lean:check-escalations` | Every minute | Check SLA thresholds and dispatch escalation notifications |
| `lean:flush-wa-notifications` | Every minute | Retry queued/failed outbound WhatsApp notifications |
| `lean:check-sheet-drift --force` | Hourly | Scan connected sheets for unauthorized/unpulled edits and alert Admins |
| `session:prune` | Daily | Prune expired sessions |
| `queue:prune-batches` | Daily | Clean up completed queue batches |

---

## ⚙️ Environment Configuration Reference

Copy [`.env.example`](./.env.example) to `.env` and fill in your environment-specific values. **Never commit `.env` or credential files.**

### Core & URL Settings
| Key | Default | Notes |
| :--- | :--- | :--- |
| `APP_ENV` / `APP_DEBUG` | `local` / `false` | Set `APP_ENV=production` and `APP_DEBUG=false` on VPS |
| `APP_URL` | `http://localhost` | Canonical domain URL (e.g. `https://your-domain.example`) |
| `APP_PUBLIC_URL` | *(empty)* | Optional public URL used inside WhatsApp message links |
| `APP_LOCALE` | `id` | Default language (`id` or `en`) |
| `BCRYPT_ROUNDS` | `12` | Password hashing cost factor |
| `TRUSTED_PROXIES` | *(empty)* | Leave empty on direct Nginx VPS; set proxy IP/CIDR behind Cloudflare/LB/Tailscale |
| `SESSION_SECURE_COOKIE` | *(empty)* | Set `true` on HTTPS production deployments |

### Google Sheets Integration
| Key | Notes |
| :--- | :--- |
| `GOOGLE_SHEETS_SYNC_ENABLED` | `true` to enable Google Sheets sync; `false` for isolated dry-run environments |
| `GOOGLE_CREDENTIALS_PATH` | Defaults to `app/google-credentials.json` (under `storage/`) |
| `GOOGLE_LEAN_SPREADSHEET_ID` | Default Yearly Issues Spreadsheet ID |
| `GOOGLE_AUDIT_SPREADSHEET_ID` | Security & Operations Audit Spreadsheet ID |
| `GOOGLE_EMPLOYEE_SPREADSHEET_ID` | Master Employee (`Data Karyawan`) Spreadsheet ID |

### WhatsApp Bot V2 & Security Controls
| Key | Default | Notes |
| :--- | :--- | :--- |
| `BOT_API_KEY` | *(generate random)* | Shared secret sent in `X-Bot-Key` between Laravel and `bot-v2.js` |
| `BOT_PORT` | `3000` | Localhost port for Bot V2 |
| `BOT_ANNOUNCE_NUMBER_CHANGE` | `false` | Set `true` only when intentionally rotating bot numbers and broadcasting to groups |
| `BOT_AUTO_DISCOVER_GROUPS` | `false` | Keep `false` in production so bot only posts to explicit IDs in `config.json` |
| `OWNER_WHATSAPP_NUMBER` | *(empty)* | Recipient for 3-hour SLA escalation alerts |
| `ADMIN_LOGIN_SLUG` | *(set secret slug)* | Secret URL prefix for the Admin Login portal |
| `LOGIN_OTP_ENABLED` | `true` | Enable WhatsApp OTP verification on login |
| `REGISTRATION_ENABLED` | `false` | Toggle public self-registration |
| `WEB_NOTIFICATIONS_ENABLED` | `false` | Toggle Web Push notifications (requires `VAPID_*` keys) |
| `APPROVAL_TICKETS_ENABLED` | `false` | Toggle legacy approval tickets module |
| `RESTRICT_TELUNAS_WIFI` | `false` | Optional IP restriction to Telunas Wi-Fi with bypass passcode |

---

## 🚀 Local Development Setup

### Prerequisites
- **PHP >= 8.3** with `pdo_mysql`, `mbstring`, `openssl`, `curl`, `gd`, `fileinfo`, `sqlite3`, `xml`, `zip`
- **Composer >= 2.x**
- **Node.js >= 20.x** & **npm**
- **MySQL 8+ / MariaDB 10.11+**

### 1. Install & Configure Laravel + Frontend
```bash
git clone https://github.com/BeliebersL1t3/ProblemNotifier.git
cd ProblemNotifier

composer install
npm ci --legacy-peer-deps

cp .env.example .env
php artisan key:generate
```
Configure `DB_*` in `.env`, place your Google Service Account file at `storage/app/google-credentials.json` (if testing Sheets sync), then run:
```bash
php artisan migrate --seed
npm run build
```

### 2. Configure WhatsApp Bot V2
```bash
cd whatsapp-bot
npm ci
cp config.json.example config.json
```
Fill in your explicit Telunas group IDs (`...@g.us`) inside `whatsapp-bot/config.json`, ensuring `lastKnownBotPhone` starts as `null` on a fresh install.

### 3. Run Services Locally
```bash
# Terminal 1 — Laravel web server
php artisan serve

# Terminal 2 — Task scheduler (reconcile, drift, escalations, WA retry)
php artisan schedule:work

# Terminal 3 — Vite dev server (optional, for hot reload)
npm run dev

# Terminal 4 — WhatsApp Bot V2
npm --prefix whatsapp-bot start
```
*(On Windows, you can also use the included [`start-services.bat`](./start-services.bat).)*

Once Bot V2 is running, open **`/<ADMIN_LOGIN_SLUG>/login`** or **Profile → Bot Management** to link WhatsApp using the **QR Code** or **8-digit Pairing Code**.

---

## 🖥️ Production Linux VPS Deployment

A complete step-by-step guide (Ubuntu 24.04, Nginx, PHP-FPM 8.3, MariaDB, Supervisor/systemd, cron scheduler, log rotation, SSL/HTTPS, and permissions) is maintained in **[`DEPLOYMENT_LINUX.md`](./DEPLOYMENT_LINUX.md)**.

### Files Supplied Out-of-Band (Not in Git)
When handing over or deploying to a vendor VPS, only these sensitive/runtime files need to be placed privately on the server:
1. `.env` (production credentials, `APP_KEY`, `BOT_API_KEY`, `ADMIN_LOGIN_SLUG`, Sheet IDs)
2. `storage/app/google-credentials.json` (Google Cloud Service Account JSON)
3. `whatsapp-bot/config.json` (explicit Telunas WhatsApp group IDs)
4. Existing `public/uploads/` images (if migrating historical issue photos)

---

## 🧪 Testing & Quality Checks

```bash
# Run Laravel PHPUnit test suite
php artisan test

# Run targeted feature tests
php artisan test tests/Feature/DepartmentManagementTest.php
php artisan test tests/Feature/PullIssueSheetEditsTest.php
php artisan test tests/Feature/EmployeeSheetSyncTest.php
php artisan test tests/Feature/Auth/AuthenticationTest.php

# Run WhatsApp Bot V2 unit tests
npm --prefix whatsapp-bot test

# Build production frontend bundle
npm run build

# Check PHP code style (if using Pint)
./vendor/bin/pint --test
```

---

## 🔒 Security & Secret Handling

The following files are strictly excluded via `.gitignore` and must never be committed:
- `.env` and environment backups
- `storage/app/google-credentials.json`
- `storage/app/yearly_spreadsheets.json` and `storage/app/employee_spreadsheet_config.json`
- `whatsapp-bot/config.json`, auth session databases, and runtime logs
- `public/uploads/` user-uploaded photos

If deploying publicly, always set `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`, rotate `BOT_API_KEY` and `ADMIN_LOGIN_SLUG`, and keep `BOT_AUTO_DISCOVER_GROUPS=false`.

---

## 📄 License

This project is proprietary software developed for **Telunas Resorts**. All rights reserved.
