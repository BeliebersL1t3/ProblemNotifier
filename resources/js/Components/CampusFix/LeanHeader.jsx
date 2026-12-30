import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Table,
    LayoutGrid,
    MapPin,
    BarChart3,
    CloudUpload,
    Wifi,
    WifiOff,
    Sun,
    Moon,
    Ticket,
    ShieldCheck,
    LogIn,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useTextSize } from '@/hooks/useTextSize';
import { formatDepartmentDisplay } from '@/constants/staff';
const MandatoryRealEmailModal = lazy(() =>
    import('@/Components/CampusFix/MandatoryRealEmailModal').then((m) => ({
        default: m.MandatoryRealEmailModal,
    }))
);
const NotificationDropdown = lazy(() => import('@/Components/CampusFix/NotificationDropdown'));
const NotificationToast = lazy(() => import('@/Components/CampusFix/NotificationToast'));
import {
    getCachedBotStatus,
    fetchBotStatusShared,
    subscribeBotStatus,
} from '@/services/botStatusCache';

const BotControlModal = lazy(() =>
    import('@/Components/CampusFix/BotControlModal').then((m) => ({ default: m.BotControlModal }))
);
const SheetDriftBanner = lazy(() =>
    import('@/Components/CampusFix/SheetDriftBanner').then((m) => ({ default: m.SheetDriftBanner }))
);

export function LeanHeader({
    activePage = 'dashboard', // 'dashboard' | 'tickets' | 'users' | 'profile'
    viewMode = 'cards',
    onViewModeChange = null,
    currentUser = null,
    outboxProps = null, // { outboxCount, isOnline, onOpenOutbox }
    onBotStatusChange = null,
}) {
    const { props: pageProps } = usePage();
    const authUser = pageProps?.auth?.user || null;
    const effectiveUser = currentUser || authUser;
    const webNotificationsEnabled = Boolean(pageProps?.features?.web_notifications);
    const approvalTicketsEnabled = Boolean(pageProps?.features?.approval_tickets);

    const { lang, setLang } = useLanguage();
    const isEn = lang === 'en';
    const { isDark, toggleTheme } = useLeanTheme();
    const { textSize, cycleTextSize } = useTextSize();

    const isAdmin = Boolean(effectiveUser?.is_admin || effectiveUser?.role === 'admin');
    const displayName = effectiveUser?.staff_name || effectiveUser?.name || 'Supervisor';
    const displayDept = effectiveUser?.department || 'Supervisor';
    const avatarSrc =
        effectiveUser?.avatar_url ||
        (effectiveUser?.avatar
            ? effectiveUser.avatar.startsWith('http')
                ? effectiveUser.avatar
                : `/uploads/avatars/${effectiveUser.avatar}`
            : null);

    const formatDeptDisplay = (dept) => formatDepartmentDisplay(dept, isEn);

    // --- WhatsApp Bot V2 Status Polling & Control Modal ---
    const [botControlModalOpen, setBotControlModalOpen] = useState(false);
    const [botControlInitialTab, setBotControlInitialTab] = useState('status');
    const [botStatus, setBotStatus] = useState(() => getCachedBotStatus());

    const fetchBotStatus = useCallback(async (force = false) => {
        if (!force && typeof document !== 'undefined' && document.hidden) return;
        const data = await fetchBotStatusShared({ force });
        if (data) {
            setBotStatus(data);
            onBotStatusChange?.(data);
        }
    }, [onBotStatusChange]);

    useEffect(() => {
        const cached = getCachedBotStatus();
        if (cached) {
            setBotStatus(cached);
            onBotStatusChange?.(cached);
        }
        const unsubscribe = subscribeBotStatus((data) => {
            setBotStatus(data);
            onBotStatusChange?.(data);
        });
        fetchBotStatus(false);
        const timer = setInterval(() => fetchBotStatus(false), 10000);
        const handleFocus = () => {
            if (typeof document !== 'undefined' && !document.hidden) {
                fetchBotStatus(false);
            }
        };
        window.addEventListener('focus', handleFocus);
        return () => {
            unsubscribe();
            clearInterval(timer);
            window.removeEventListener('focus', handleFocus);
        };
    }, [fetchBotStatus, onBotStatusChange]);

    useEffect(() => {
        if (!isAdmin) return undefined;
        const handleOpenBotControl = (event) => {
            const tab = event?.detail?.tab || 'status';
            setBotControlInitialTab(tab);
            setBotControlModalOpen(true);
        };
        window.addEventListener('telunas:open-bot-control', handleOpenBotControl);
        return () => {
            window.removeEventListener('telunas:open-bot-control', handleOpenBotControl);
        };
    }, [isAdmin]);

    const isDashboard = activePage === 'dashboard';
    const isMap = activePage === 'map';
    const isAnalytics = activePage === 'analytics';
    const isTickets = activePage === 'tickets';
    const isUsers = activePage === 'users';
    const isProfile = activePage === 'profile';

    const navChipBase =
        'h-7 sm:h-8 flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors duration-150 shrink-0';

    const inactiveNavClass = isDark
        ? 'liquid-glass-subtle liquid-glass-dark hover:bg-white/10 text-slate-200 border-white/10'
        : 'liquid-glass-subtle liquid-glass-light hover:bg-slate-100 text-slate-700 border-slate-200';

    const activeEmeraldNavClass =
        'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 keep-white';

    const [browserOnline, setBrowserOnline] = useState(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true
    );

    useEffect(() => {
        if (outboxProps || typeof window === 'undefined') return undefined;
        const syncNetworkState = () => {
            setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
        };
        window.addEventListener('online', syncNetworkState);
        window.addEventListener('offline', syncNetworkState);
        return () => {
            window.removeEventListener('online', syncNetworkState);
            window.removeEventListener('offline', syncNetworkState);
        };
    }, [outboxProps]);

    const outboxCount = outboxProps?.outboxCount ?? 0;
    const isOnline = outboxProps ? Boolean(outboxProps.isOnline) : browserOnline;

    return (
        <>
            <Suspense fallback={null}>
                {webNotificationsEnabled && <NotificationToast />}
                {Boolean((authUser || effectiveUser)?.is_dummy_email) && (
                    <MandatoryRealEmailModal user={authUser || effectiveUser} />
                )}
            </Suspense>

            {/* TOP HEADER */}
            <header
                className={`sticky top-0 z-40 border-b px-2 sm:px-6 lg:px-8 py-2 sm:py-2.5 transition-colors duration-150 w-full max-w-full liquid-glass-header ${
                    isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                }`}
            >
                <div className="w-full flex items-center justify-between gap-1 sm:gap-3">
                    {/* Brand (Left) */}
                    <Link href="/" prefetch cacheFor="30s" className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink group">
                        <div
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg overflow-hidden flex items-center justify-center border shrink-0 ${
                                isDark ? 'bg-[#18191c] border-white/10' : 'bg-white border-slate-200'
                            }`}
                        >
                            <img
                                src="/logo.png"
                                alt="Telunas Resorts"
                                className={`w-full h-full object-contain p-0.5 transition-[filter] duration-150 ${
                                    isDark ? 'brightness-0 invert' : ''
                                }`}
                            />
                        </div>
                        <div className="min-w-0">
                            <h1
                                className={`text-xs sm:text-sm font-semibold tracking-tight truncate ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                }`}
                            >
                                <span className="sm:hidden">Telunas</span>
                                <span className="hidden sm:inline">Telunas Issue Tracker</span>
                            </h1>
                            <p
                                className={`text-[10px] sm:text-[11px] truncate hidden md:block ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                            >
                                Telunas Resorts Dispatch
                            </p>
                        </div>
                    </Link>

                    {/* View Mode Switcher (Dashboard / Peta / Analisis) */}
                    <div
                        className={`hidden md:flex items-center p-1 rounded-xl border shrink-0 liquid-glass-subtle ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}
                    >
                        <Link
                            href="/lapangan"
                            prefetch
                            cacheFor="30s"
                            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer ${
                                isDashboard
                                    ? 'bg-emerald-600 text-white keep-white'
                                    : isDark
                                    ? 'text-slate-300 hover:text-white hover:bg-white/10'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                            title={isEn ? 'Dashboard (Issues Overview)' : 'Dashboard (Daftar Isu)'}
                        >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            <span>Dashboard</span>
                        </Link>
                        <Link
                            href="/lapangan/peta"
                            prefetch
                            cacheFor="30s"
                            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer ${
                                isMap
                                    ? 'bg-emerald-600 text-white keep-white'
                                    : isDark
                                    ? 'text-slate-300 hover:text-white hover:bg-white/10'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                            title={isEn ? 'Interactive Resort Pin Map' : 'Peta Denah Resort & Pin Isu'}
                        >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Map' : 'Peta'}</span>
                        </Link>
                        <Link
                            href="/lapangan/analisis"
                            prefetch
                            cacheFor="30s"
                            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer ${
                                isAnalytics
                                    ? 'bg-emerald-600 text-white keep-white'
                                    : isDark
                                    ? 'text-slate-300 hover:text-white hover:bg-white/10'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                            }`}
                            title={isEn ? 'Operational Statistics & SLA Analytics' : 'Analisa Statistik Operasional & SLA'}
                        >
                            <BarChart3 className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Analytics' : 'Analisis'}</span>
                        </Link>
                    </div>

                    {/* Right Action Bar */}
                    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 ml-auto">
                        {/* Offline / Outbox Status Pill (Interactive on Dashboard with Outbox, Live Status Pill on other pages) */}
                        {outboxProps ? (
                            <button
                                type="button"
                                onClick={outboxProps.onOpenOutbox}
                                className={`h-7 sm:h-8 flex items-center gap-1.5 px-2 sm:px-2.5 rounded-lg border text-xs font-medium transition-colors duration-150 cursor-pointer shrink-0 tabular-nums ${
                                    outboxCount > 0
                                        ? isDark
                                            ? 'bg-amber-950/70 hover:bg-amber-900/80 text-amber-300 border-amber-500/50'
                                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                        : isOnline
                                        ? isDark
                                            ? 'liquid-glass-subtle liquid-glass-dark text-emerald-400'
                                            : 'liquid-glass-subtle liquid-glass-light text-emerald-700'
                                        : isDark
                                        ? 'bg-rose-950/70 text-rose-300 border-rose-600/50'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                                title={
                                    outboxCount > 0
                                        ? isEn
                                            ? `${outboxCount} ticket(s) saved on device. Click to view / sync.`
                                            : `${outboxCount} tiket tersimpan di HP. Klik untuk melihat / sinkronkan.`
                                        : isOnline
                                        ? isEn
                                            ? 'Online (Connected to Internet)'
                                            : 'Online (Terhubung ke Internet)'
                                        : isEn
                                        ? 'Offline (0 Bars / No Signal)'
                                        : 'Offline (0 Bar / Tanpa Sinyal)'
                                }
                            >
                                {outboxCount > 0 ? (
                                    <>
                                        <CloudUpload className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                                        <span className={`text-[10px] sm:text-xs font-extrabold ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                                            {isEn ? `${outboxCount} queued` : `${outboxCount} di HP`}
                                        </span>
                                    </>
                                ) : isOnline ? (
                                    <>
                                        <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                        <span className="text-[10px] sm:text-xs hidden sm:inline">Online</span>
                                    </>
                                ) : (
                                    <>
                                        <WifiOff className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
                                        <span className="text-[10px] sm:text-xs">Offline</span>
                                    </>
                                )}
                            </button>
                        ) : (
                            <div
                                role="status"
                                aria-live="polite"
                                aria-label={isOnline ? 'Online' : 'Offline'}
                                className={`h-7 sm:h-8 flex items-center gap-1.5 px-2 sm:px-2.5 rounded-lg border text-xs font-medium transition-colors duration-150 shrink-0 ${
                                    isOnline
                                        ? isDark
                                            ? 'liquid-glass-subtle liquid-glass-dark text-emerald-400'
                                            : 'liquid-glass-subtle liquid-glass-light text-emerald-700'
                                        : isDark
                                        ? 'bg-rose-950/70 text-rose-300 border-rose-600/50'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                }`}
                                title={
                                    isOnline
                                        ? isEn
                                            ? 'Online (Connected to Internet)'
                                            : 'Online (Terhubung ke Internet)'
                                        : isEn
                                        ? 'Offline (0 Bars / No Signal)'
                                        : 'Offline (0 Bar / Tanpa Sinyal)'
                                }
                            >
                                {isOnline ? (
                                    <>
                                        <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                        <span className="text-[10px] sm:text-xs hidden sm:inline">Online</span>
                                    </>
                                ) : (
                                    <>
                                        <WifiOff className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
                                        <span className="text-[10px] sm:text-xs">Offline</span>
                                    </>
                                )}
                            </div>
                        )}

                        {/* ID | EN Language Switcher */}
                        <div
                            className={`h-7 sm:h-8 flex items-center rounded-lg border p-0.5 text-[10px] sm:text-xs font-medium shrink-0 liquid-glass-subtle ${
                                isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                            }`}
                            role="group"
                            aria-label={isEn ? 'Language switcher' : 'Pemilih bahasa'}
                        >
                            <button
                                type="button"
                                onClick={() => setLang('id')}
                                className={`h-full px-1.5 sm:px-2 rounded-md transition-colors duration-150 cursor-pointer ${
                                    lang === 'id'
                                        ? 'bg-emerald-600 text-white keep-white'
                                        : isDark
                                        ? 'text-slate-300 hover:text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                ID
                            </button>
                            <button
                                type="button"
                                onClick={() => setLang('en')}
                                className={`h-full px-1.5 sm:px-2 rounded-md transition-colors duration-150 cursor-pointer ${
                                    lang === 'en'
                                        ? 'bg-emerald-600 text-white keep-white'
                                        : isDark
                                        ? 'text-slate-300 hover:text-white'
                                        : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                EN
                            </button>
                        </div>

                        {/* Quick Theme Toggle */}
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className={`h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center rounded-lg border transition-colors duration-150 cursor-pointer shrink-0 liquid-glass-subtle ${
                                isDark
                                    ? 'liquid-glass-dark hover:bg-white/10 text-slate-300'
                                    : 'liquid-glass-light hover:bg-slate-100 text-slate-600'
                            }`}
                            title={
                                isDark
                                    ? isEn
                                        ? 'Switch to Light Mode'
                                        : 'Beralih ke Mode Terang'
                                    : isEn
                                    ? 'Switch to Dark Mode'
                                    : 'Beralih ke Mode Gelap'
                            }
                            aria-label={isEn ? 'Toggle Theme' : 'Toggle Tema'}
                        >
                            {isDark ? (
                                <Sun className="w-4 h-4 text-slate-300" />
                            ) : (
                                <Moon className="w-4 h-4 text-slate-600" />
                            )}
                        </button>

                        {/* Global Text Size Accessibility Toggle (Normal / Besar / Ekstra Besar) */}
                        {(() => {
                            const textSizeLabel =
                                textSize === 'xlarge' ? 'A++' : textSize === 'large' ? 'A+' : 'Aa';
                            const textSizeTitle =
                                textSize === 'xlarge'
                                    ? isEn
                                        ? 'Text Size: Extra Large (click to reset to Normal)'
                                        : 'Ukuran Teks: Ekstra Besar (klik untuk kembali Normal)'
                                    : textSize === 'large'
                                    ? isEn
                                        ? 'Text Size: Large (click for Extra Large)'
                                        : 'Ukuran Teks: Besar (klik untuk Ekstra Besar)'
                                    : isEn
                                    ? 'Text Size: Normal (click for Large Text)'
                                    : 'Ukuran Teks: Normal (klik untuk Teks Besar)';
                            const textSizeClass =
                                textSize !== 'normal'
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 keep-white'
                                    : isDark
                                    ? 'liquid-glass-subtle liquid-glass-dark hover:bg-white/10 text-slate-200'
                                    : 'liquid-glass-subtle liquid-glass-light hover:bg-slate-100 text-slate-700';

                            return (
                                <button
                                    type="button"
                                    onClick={cycleTextSize}
                                    className={`h-7 sm:h-8 min-w-[2.1rem] sm:min-w-[2.35rem] px-1.5 flex items-center justify-center rounded-lg border text-[11px] sm:text-xs font-semibold tracking-tight transition-colors duration-150 cursor-pointer shrink-0 ${textSizeClass}`}
                                    title={textSizeTitle}
                                    aria-label={textSizeTitle}
                                    aria-pressed={textSize !== 'normal'}
                                >
                                    {textSizeLabel}
                                </button>
                            );
                        })()}

                        {/* WhatsApp Bot V2 Status */}
                        {(() => {
                            const botRawStatus = String(botStatus?.status || 'offline').toLowerCase();
                            const botIsConnected = Boolean(botStatus?.connected);
                            const botNeedsPairing =
                                botStatus !== null &&
                                !botIsConnected &&
                                ['qr_ready', 'pairing_ready', 'unlinked', 'logged_out'].includes(botRawStatus);
                            const botIsBooting =
                                botStatus !== null &&
                                !botIsConnected &&
                                !botNeedsPairing &&
                                botRawStatus !== '' &&
                                botRawStatus !== 'offline';

                            const botLabel =
                                botStatus === null
                                    ? '...'
                                    : botIsConnected
                                    ? 'Online'
                                    : botNeedsPairing
                                    ? botRawStatus === 'pairing_ready'
                                        ? 'Pairing'
                                        : 'Scan QR'
                                    : botIsBooting
                                    ? 'Booting'
                                    : 'Offline';

                            const botDotClass =
                                botStatus === null
                                    ? 'bg-slate-400 animate-pulse'
                                    : botIsConnected
                                    ? 'bg-emerald-500'
                                    : botNeedsPairing
                                    ? 'bg-amber-400 animate-pulse'
                                    : botIsBooting
                                    ? 'bg-sky-400 animate-pulse'
                                    : 'bg-rose-500';

                            const adminToneClass =
                                botStatus === null
                                    ? isDark
                                        ? 'bg-slate-800/80 border-white/10 text-slate-300'
                                        : 'bg-slate-100 border-slate-200 text-slate-600'
                                    : botIsConnected
                                    ? isDark
                                        ? 'bg-[#18191c] hover:bg-white/10 border-white/10 text-slate-200'
                                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                                    : botNeedsPairing
                                    ? isDark
                                        ? 'bg-amber-950/60 hover:bg-amber-900/70 border-amber-500/40 text-amber-300'
                                        : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800'
                                    : botIsBooting
                                    ? isDark
                                        ? 'bg-sky-950/60 hover:bg-sky-900/70 border-sky-500/40 text-sky-300'
                                        : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-800'
                                    : isDark
                                    ? 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-500/35 text-rose-300'
                                    : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800';

                            const readOnlyToneClass =
                                botStatus === null
                                    ? isDark
                                        ? 'bg-slate-800/80 border-white/10 text-slate-300'
                                        : 'bg-slate-100 border-slate-200 text-slate-600'
                                    : botIsConnected
                                    ? isDark
                                        ? 'bg-[#18191c] border-white/10 text-slate-200'
                                        : 'bg-white border-slate-200 text-slate-700'
                                    : botNeedsPairing
                                    ? isDark
                                        ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                                        : 'bg-amber-50 border-amber-300 text-amber-800'
                                    : botIsBooting
                                    ? isDark
                                        ? 'bg-sky-950/60 border-sky-500/40 text-sky-300'
                                        : 'bg-sky-50 border-sky-300 text-sky-800'
                                    : isDark
                                    ? 'bg-rose-950/60 border-rose-500/35 text-rose-300'
                                    : 'bg-rose-50 border-rose-200 text-rose-800';

                            const adminTitle = botNeedsPairing
                                ? isEn
                                    ? 'WA Bot is running — click to scan QR / pair WhatsApp'
                                    : 'Bot WA sudah menyala — klik untuk Scan QR / hubungkan WhatsApp'
                                : botIsBooting
                                ? isEn
                                    ? 'WA Bot is starting up — click to view status'
                                    : 'Bot WA sedang booting — klik untuk lihat status'
                                : isEn
                                ? 'Click to Control WA Bot (View Status / Stop / Start)'
                                : 'Klik untuk Kontrol Bot WA (Lihat Status / Matikan / Nyalakan)';

                            const readOnlyTitle = botNeedsPairing
                                ? isEn
                                    ? 'WA Bot is running and awaiting Admin QR pairing'
                                    : 'Bot WA sudah menyala dan menunggu Admin scan QR'
                                : isEn
                                ? 'WhatsApp Bot Connection Status (Bot control is Admin only)'
                                : 'Status Koneksi WhatsApp Bot (Kontrol bot hanya untuk Administrator)';

                            return isAdmin ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setBotControlInitialTab('status');
                                        setBotControlModalOpen(true);
                                    }}
                                    className={`h-8 hidden sm:flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors duration-150 cursor-pointer shrink-0 ${adminToneClass}`}
                                    title={adminTitle}
                                >
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${botDotClass}`} />
                                    <span className="hidden lg:inline">Bot WA</span>
                                    <span className="text-[11px] font-mono">{botLabel}</span>
                                </button>
                            ) : (
                                <div
                                    className={`h-8 hidden sm:flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium shrink-0 ${readOnlyToneClass}`}
                                    title={readOnlyTitle}
                                >
                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${botDotClass}`} />
                                    <span className="hidden lg:inline">Bot WA</span>
                                    <span className="text-[11px] font-mono">{botLabel}</span>
                                </div>
                            );
                        })()}

                        {effectiveUser ? (
                            <>
                                {/* Approval Tickets Link (Controlled by APPROVAL_TICKETS_ENABLED feature flag) */}
                                {approvalTicketsEnabled && (
                                    <Link
                                        href="/tickets"
                                        className={`${navChipBase} ${
                                            isTickets
                                                ? `w-7 sm:w-auto px-0 sm:px-2.5 ${activeEmeraldNavClass}`
                                                : `w-7 sm:w-auto sm:px-2.5 ${inactiveNavClass}`
                                        }`}
                                        title={isEn ? 'Approval Tickets' : 'Tiket Persetujuan'}
                                        aria-label={isEn ? 'Approval Tickets' : 'Tiket Persetujuan'}
                                        aria-current={isTickets ? 'page' : undefined}
                                    >
                                        <Ticket
                                            className={`w-4 h-4 shrink-0 ${
                                                isTickets ? 'text-white' : 'text-current opacity-80'
                                            }`}
                                        />
                                        <span className={isTickets ? 'hidden sm:inline' : 'hidden xl:inline'}>
                                            {isEn ? 'Tickets' : 'Tiket'}
                                        </span>
                                    </Link>
                                )}

                                {/* User Management & Audit Trail Link (Admin Only) */}
                                {isAdmin && (
                                    <Link
                                        href="/users"
                                        prefetch
                                        cacheFor="30s"
                                        className={`${navChipBase} ${
                                            isUsers
                                                ? `w-7 sm:w-auto px-0 sm:px-2.5 ${activeEmeraldNavClass}`
                                                : `w-7 sm:w-auto sm:px-2.5 ${inactiveNavClass}`
                                        }`}
                                        title={isEn ? 'Admin Panel (Users, Audit, WA & Departments)' : 'Panel Admin (Pengguna, Audit, WA & Departemen)'}
                                        aria-label={isEn ? 'Admin Panel' : 'Panel Admin'}
                                        aria-current={isUsers ? 'page' : undefined}
                                    >
                                        <ShieldCheck
                                            className={`w-4 h-4 shrink-0 ${
                                                isUsers ? 'text-white' : 'text-current opacity-80'
                                            }`}
                                        />
                                        <span className={isUsers ? 'hidden sm:inline' : 'hidden xl:inline'}>
                                            {isEn ? 'Admin Panel' : 'Panel Admin'}
                                        </span>
                                    </Link>
                                )}

                                {/* Notification Bell Dropdown (Controlled by WEB_NOTIFICATIONS_ENABLED feature flag) */}
                                {webNotificationsEnabled && (
                                    <Suspense fallback={null}>
                                        <NotificationDropdown themeVariant="lean" isDark={isDark} />
                                    </Suspense>
                                )}

                                {/* Account Profile Link (Desktop only — on mobile, profile logo lives in the bottom nav bar) */}
                                <Link
                                    href="/profile"
                                    prefetch
                                    cacheFor="30s"
                                    className={`hidden md:flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors duration-150 shrink-0 px-2 ${
                                        isProfile
                                            ? activeEmeraldNavClass
                                            : inactiveNavClass
                                    }`}
                                    title={
                                        isEn
                                            ? `Profile Settings (${displayName})`
                                            : `Pengaturan Profil (${displayName})`
                                    }
                                    aria-label={isEn ? 'Account Profile' : 'Profil Akun'}
                                    aria-current={isProfile ? 'page' : undefined}
                                >
                                    {avatarSrc ? (
                                        <img
                                            src={avatarSrc}
                                            alt={displayName}
                                            className={`w-5 h-5 rounded-full object-cover shrink-0 border ${
                                                isProfile ? 'border-white/60' : 'border-emerald-500/40'
                                            }`}
                                        />
                                    ) : (
                                        <span
                                            className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                                isProfile
                                                    ? 'bg-white/20 text-white border border-white/30 keep-white'
                                                    : 'bg-emerald-600 text-white keep-white'
                                            }`}
                                        >
                                            {(displayName || 'S').charAt(0).toUpperCase()}
                                        </span>
                                    )}
                                    <span className="font-bold truncate hidden sm:inline sm:max-w-[100px] text-xs">
                                        {displayName}
                                    </span>
                                    <span
                                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded border hidden xl:inline ${
                                            isProfile
                                                ? 'bg-white/20 border-white/30 text-white keep-white'
                                                : isAdmin
                                                ? isDark
                                                    ? 'text-amber-300 bg-amber-950/80 border-amber-700/60'
                                                    : 'text-amber-800 bg-amber-100 border-amber-300'
                                                : isDark
                                                ? 'text-emerald-400 bg-emerald-950/80 border-emerald-800/60'
                                                : 'text-emerald-800 bg-emerald-100 border-emerald-200'
                                        }`}
                                    >
                                        {isAdmin
                                            ? 'Admin'
                                            : effectiveUser?.subdivision
                                            ? effectiveUser.subdivision.toLowerCase() !== (displayDept || '').toLowerCase()
                                                ? `${effectiveUser.subdivision} (${formatDeptDisplay(displayDept)})`
                                                : effectiveUser.subdivision
                                            : formatDeptDisplay(displayDept)}
                                    </span>
                                </Link>
                            </>
                        ) : (
                            <Link
                                href={route('login')}
                                className={`h-7 sm:h-8 flex items-center gap-1 px-2 rounded-lg border text-xs font-bold transition-all shadow-xs shrink-0 ${
                                    isDark
                                        ? 'bg-amber-950/60 hover:bg-amber-900/80 border-amber-500/50 text-amber-300'
                                        : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                                }`}
                                title={isEn ? 'Sign in to Your Account' : 'Masuk ke Akun Anda'}
                            >
                                <LogIn className="w-3 h-3 text-amber-600" />
                                <span className="text-[10px] sm:text-xs">{isEn ? 'Sign In' : 'Masuk'}</span>
                            </Link>
                        )}
                    </div>
                </div>
            </header>

            {/* ADMIN-ONLY GOOGLE SHEET DRIFT ALERT BANNER */}
            {isAdmin && (
                <Suspense fallback={null}>
                    <SheetDriftBanner isDark={isDark} lang={lang} />
                </Suspense>
            )}

            {/* BOT CONTROL MODAL (CONFIGURED FOR BOT V2 - ADMIN ONLY) */}
            {isAdmin && botControlModalOpen && (
                <Suspense fallback={null}>
                    <BotControlModal
                        open={botControlModalOpen}
                        onOpenChange={setBotControlModalOpen}
                        botStatus={botStatus}
                        onRefreshStatus={() => fetchBotStatusShared({ force: true })}
                        initialTab={botControlInitialTab}
                        botVersion="v2"
                    />
                </Suspense>
            )}
        </>
    );
}

export default LeanHeader;
