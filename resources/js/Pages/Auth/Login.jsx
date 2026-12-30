import axios from 'axios';
import Checkbox from '@/Components/Checkbox';
import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import PrimaryButton from '@/Components/PrimaryButton';
import TextInput from '@/Components/TextInput';
import GuestLayout from '@/Layouts/GuestLayout';
import { useLanguage } from '@/context/LanguageContext';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    Bug,
    Check,
    CheckCircle2,
    Copy,
    KeyRound,
    Loader2,
    LogIn,
    Power,
    QrCode,
    Search,
    Shield,
    Smartphone,
    Users,
} from 'lucide-react';

const MAX_BOT_POLL_ATTEMPTS = 12;
const BOT_POLL_INTERVAL_MS = 2000;
const BOT_PAIRING_POLL_INTERVAL_MS = 3000;

export default function Login({
    status,
    canResetPassword,
    canRegister = false,
    canRecoverBot = false,
    botRecoveryState = null,
    botRecoveryRawStatus = null,
    botRecoveryMessage = null,
    botRecoveryExpiresAt = 0,
    botRecoveryQr = null,
    botRecoveryPairingCode = null,
    serverNow = 0,
    devDebugAuthEnabled = false,
    devDebugAccounts = [],
    isAdminPortal = false,
    loginPostUrl = null,
}) {
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    const isEnRef = useRef(isEn);
    isEnRef.current = isEn;

    const { data, setData, post, processing, errors, reset, transform } = useForm({
        email: '',
        password: '',
        remember: false,
    });

    const [botStarting, setBotStarting] = useState(false);
    const [botPolling, setBotPolling] = useState(false);
    const [cooldownSeconds, setCooldownSeconds] = useState(0);
    const [currentRawStatus, setCurrentRawStatus] = useState(() => botRecoveryRawStatus || null);
    const [recoveryPhase, setRecoveryPhase] = useState(() =>
        canRecoverBot && botRecoveryState === 'needs_pairing' ? 'needs_pairing' : 'idle'
    );
    const [recoveryMessage, setRecoveryMessage] = useState(null);
    const [recoveryQr, setRecoveryQr] = useState(() => botRecoveryQr || null);
    const [recoveryPairingCode, setRecoveryPairingCode] = useState(() => botRecoveryPairingCode || null);
    const [recoveryPairingPhone, setRecoveryPairingPhone] = useState(null);
    const [pairingTab, setPairingTab] = useState('qr'); // 'qr' | 'code'
    const [pairingPhoneInput, setPairingPhoneInput] = useState('');
    const [pairingSubmitting, setPairingSubmitting] = useState(false);
    const [pairingError, setPairingError] = useState('');
    const [copiedPairCode, setCopiedPairCode] = useState(false);
    const [clockAnchor, setClockAnchor] = useState(() => ({
        clientTs: Math.floor(Date.now() / 1000),
        serverTs: Number(serverNow) || Math.floor(Date.now() / 1000),
    }));
    const [nowTick, setNowTick] = useState(() => Math.floor(Date.now() / 1000));

    const pollTimeoutRef = useRef(null);
    const isMountedRef = useRef(true);

    const stopPolling = useCallback(() => {
        if (pollTimeoutRef.current) {
            clearTimeout(pollTimeoutRef.current);
            pollTimeoutRef.current = null;
        }
        if (isMountedRef.current) {
            setBotPolling(false);
        }
    }, []);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (pollTimeoutRef.current) {
                clearTimeout(pollTimeoutRef.current);
                pollTimeoutRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        if (cooldownSeconds <= 0) return;
        const timer = setInterval(() => {
            setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [cooldownSeconds]);

    useEffect(() => {
        const syncedServerTs = Number(serverNow) || Math.floor(Date.now() / 1000);
        const clientTs = Math.floor(Date.now() / 1000);
        setClockAnchor({ clientTs, serverTs: syncedServerTs });
        setNowTick(clientTs);

        if (!canRecoverBot) {
            stopPolling();
            setRecoveryPhase('idle');
            setCurrentRawStatus(null);
            setRecoveryMessage(null);
            setRecoveryQr(null);
            setRecoveryPairingCode(null);
            setRecoveryPairingPhone(null);
        } else if (botRecoveryState === 'needs_pairing') {
            setRecoveryPhase('needs_pairing');
            setCurrentRawStatus(botRecoveryRawStatus || 'needs_pairing');
            setRecoveryQr(botRecoveryQr || null);
            setRecoveryPairingCode(botRecoveryPairingCode || null);
            setRecoveryMessage(
                botRecoveryMessage ||
                (isEn
                    ? 'The bot is running, but its WhatsApp session is not linked yet. Scan the QR code or use a pairing code below.'
                    : 'Bot menyala namun sesi WhatsApp belum tertaut. Scan QR Code atau gunakan kode pairing di bawah.')
            );
        }
    }, [canRecoverBot, botRecoveryState, botRecoveryRawStatus, botRecoveryMessage, botRecoveryExpiresAt, botRecoveryQr, botRecoveryPairingCode, serverNow, stopPolling, isEn]);

    useEffect(() => {
        if (!canRecoverBot || !botRecoveryExpiresAt) {
            return;
        }
        const timer = setInterval(() => {
            setNowTick(Math.floor(Date.now() / 1000));
        }, 1000);
        return () => clearInterval(timer);
    }, [canRecoverBot, botRecoveryExpiresAt]);

    const estimatedServerNow = clockAnchor.serverTs + Math.max(0, nowTick - clockAnchor.clientTs);
    const recoverySecondsLeft = canRecoverBot && botRecoveryExpiresAt
        ? Math.max(0, Number(botRecoveryExpiresAt) - estimatedServerNow)
        : 0;
    const isRecoveryActive = Boolean(
        canRecoverBot && recoverySecondsLeft > 0 && recoveryPhase !== 'expired'
    );

    const pollBotReadiness = useCallback(async (attempt = 1) => {
        if (!isMountedRef.current) return;
        const enNow = isEnRef.current;

        try {
            const res = await axios.get(route('login.bot.status'));
            if (!isMountedRef.current) return;

            const payload = res.data || {};
            if (payload.status === 'otp_sent' && payload.redirect) {
                stopPolling();
                setRecoveryPhase('otp_sent');
                setCurrentRawStatus('connected');
                setRecoveryMessage(
                    payload.message ||
                        (enNow
                            ? 'Bot is active and OTP has been sent. Redirecting...'
                            : 'Bot aktif dan OTP terkirim. Mengalihkan...')
                );
                router.visit(payload.redirect);
                return;
            }

            if (payload.status === 'needs_pairing') {
                stopPolling();
                setRecoveryPhase('needs_pairing');
                setCurrentRawStatus(payload.raw_status || 'needs_pairing');
                setRecoveryQr(typeof payload.qr === 'string' ? payload.qr : null);
                setRecoveryPairingCode(typeof payload.pairing_code === 'string' ? payload.pairing_code : null);
                setRecoveryPairingPhone(typeof payload.pairing_phone === 'string' ? payload.pairing_phone : null);
                setRecoveryMessage(payload.message);
                return;
            }

            setRecoveryPhase('booting');
            setCurrentRawStatus(payload.raw_status || 'booting');
            setRecoveryMessage(
                payload.message ||
                    (enNow
                        ? 'Waiting for WhatsApp Bot to connect...'
                        : 'Menunggu Bot WhatsApp terhubung...')
            );

            if (attempt >= MAX_BOT_POLL_ATTEMPTS) {
                stopPolling();
                setRecoveryPhase('error');
                setRecoveryMessage(
                    enNow
                        ? 'The bot is still connecting to WhatsApp. Click "Activate Bot" again to recheck and dispatch the OTP.'
                        : 'Bot masih menghubungkan sesi WhatsApp. Klik tombol "Aktifkan Bot" lagi untuk mengecek ulang dan mengirim OTP.'
                );
                return;
            }

            pollTimeoutRef.current = setTimeout(() => {
                pollBotReadiness(attempt + 1);
            }, BOT_POLL_INTERVAL_MS);
        } catch (err) {
            console.error('[LoginBotRecovery] Polling status gagal:', err);
            if (!isMountedRef.current) return;

            const httpStatus = err.response?.status;
            const errMsg = err.response?.data?.message;

            if (httpStatus === 403 || httpStatus === 419) {
                stopPolling();
                setRecoveryPhase('expired');
                setRecoveryMessage(
                    errMsg ||
                        (enNow
                            ? 'Admin bot recovery session has expired. Please re-enter your Admin email & password.'
                            : 'Sesi pemulihan bot telah berakhir. Silakan masukkan ulang email & password Admin.')
                );
                return;
            }

            if (httpStatus === 503 && attempt < MAX_BOT_POLL_ATTEMPTS) {
                setRecoveryPhase('booting');
                setRecoveryMessage(
                    errMsg ||
                        (enNow
                            ? 'Bot connected, retrying OTP delivery...'
                            : 'Bot terhubung, mencoba ulang pengiriman OTP...')
                );
                pollTimeoutRef.current = setTimeout(() => {
                    pollBotReadiness(attempt + 1);
                }, BOT_POLL_INTERVAL_MS);
                return;
            }

            stopPolling();
            setRecoveryPhase('error');
            setRecoveryMessage(
                errMsg ||
                    (enNow
                        ? 'Failed checking WhatsApp Bot status on the server.'
                        : 'Gagal memeriksa status Bot WhatsApp di server.')
            );
        }
    }, [stopPolling]);

    const handleActivateBot = async () => {
        if (botStarting || botPolling || cooldownSeconds > 0 || !isRecoveryActive) {
            return;
        }

        stopPolling();
        setBotStarting(true);
        setCooldownSeconds(15);
        setRecoveryPhase('booting');
        setCurrentRawStatus('booting');
        setRecoveryMessage(
            isEn
                ? 'Sending command to start the WhatsApp Bot...'
                : 'Mengirim perintah menyalakan Bot WhatsApp...'
        );

        try {
            const res = await axios.post(route('login.bot.start'));
            if (!isMountedRef.current) return;

            const payload = res.data || {};
            if (payload.status === 'otp_sent' && payload.redirect) {
                setRecoveryPhase('otp_sent');
                setCurrentRawStatus('connected');
                setRecoveryMessage(
                    payload.message ||
                        (isEn
                            ? 'Bot is active and OTP code sent! Redirecting...'
                            : 'Bot aktif dan kode OTP terkirim! Mengalihkan...')
                );
                router.visit(payload.redirect);
                return;
            }

            if (payload.status === 'needs_pairing') {
                setRecoveryPhase('needs_pairing');
                setCurrentRawStatus(payload.raw_status || 'needs_pairing');
                setRecoveryQr(typeof payload.qr === 'string' ? payload.qr : null);
                setRecoveryPairingCode(typeof payload.pairing_code === 'string' ? payload.pairing_code : null);
                setRecoveryPairingPhone(typeof payload.pairing_phone === 'string' ? payload.pairing_phone : null);
                setRecoveryMessage(payload.message);
                return;
            }

            setBotPolling(true);
            setRecoveryPhase('booting');
            setCurrentRawStatus(payload.raw_status || 'booting');
            setRecoveryMessage(
                payload.message ||
                    (isEn
                        ? 'Bot is starting, waiting for WhatsApp connection...'
                        : 'Bot sedang dinyalakan, menunggu koneksi WhatsApp...')
            );
            pollTimeoutRef.current = setTimeout(() => {
                pollBotReadiness(1);
            }, BOT_POLL_INTERVAL_MS);
        } catch (err) {
            console.error('[LoginBotRecovery] Gagal mengaktifkan bot:', err);
            if (!isMountedRef.current) return;

            const httpStatus = err.response?.status;
            const errMsg = err.response?.data?.message;

            if (httpStatus === 429) {
                setCooldownSeconds(60);
                setRecoveryPhase('error');
                setCurrentRawStatus('rate_limited');
                setRecoveryMessage(
                    isEn
                        ? 'Too many activation attempts. The button is locked for 60 seconds to avoid server overload.'
                        : 'Terlalu banyak permintaan menyalakan bot. Tombol dikunci sementara selama 60 detik agar server tidak terbebani.'
                );
                return;
            }

            if (httpStatus === 403 || httpStatus === 419) {
                setRecoveryPhase('expired');
                setRecoveryMessage(
                    errMsg ||
                        (isEn
                            ? 'Admin bot recovery session has expired. Please re-enter your Admin email & password.'
                            : 'Sesi pemulihan bot telah berakhir. Silakan masukkan ulang email & password Admin.')
                );
                return;
            }

            setRecoveryPhase('error');
            setRecoveryMessage(
                errMsg ||
                    (isEn
                        ? 'An error occurred while trying to start the WhatsApp Bot.'
                        : 'Terjadi kendala saat mencoba menyalakan Bot WhatsApp.')
            );
        } finally {
            if (isMountedRef.current) {
                setBotStarting(false);
            }
        }
    };

    // Keep polling QR/pairing state and automatically send OTP once WhatsApp connects
    useEffect(() => {
        if (!isAdminPortal || !isRecoveryActive || recoveryPhase !== 'needs_pairing') {
            return undefined;
        }

        let cancelled = false;
        let timer = null;

        const pollPairing = async () => {
            if (cancelled || !isMountedRef.current) return;
            try {
                const res = await axios.get(route('login.bot.status'));
                if (cancelled || !isMountedRef.current) return;
                const payload = res.data || {};

                if (payload.status === 'otp_sent' && payload.redirect) {
                    setRecoveryPhase('otp_sent');
                    setCurrentRawStatus('connected');
                    setRecoveryQr(null);
                    setRecoveryMessage(
                        payload.message ||
                            (isEnRef.current
                                ? 'Bot connected and OTP sent! Redirecting...'
                                : 'Bot terhubung dan OTP terkirim! Mengalihkan...')
                    );
                    router.visit(payload.redirect);
                    return;
                }

                if (payload.status === 'needs_pairing') {
                    setCurrentRawStatus(payload.raw_status || 'needs_pairing');
                    if (payload.qr !== undefined) {
                        setRecoveryQr(typeof payload.qr === 'string' ? payload.qr : null);
                    }
                    if (payload.pairing_code !== undefined) {
                        setRecoveryPairingCode(typeof payload.pairing_code === 'string' ? payload.pairing_code : null);
                    }
                    if (payload.pairing_phone !== undefined) {
                        setRecoveryPairingPhone(typeof payload.pairing_phone === 'string' ? payload.pairing_phone : null);
                    }
                }
            } catch (err) {
                const httpStatus = err.response?.status;
                if (httpStatus === 403 || httpStatus === 419) {
                    setRecoveryPhase('expired');
                    setRecoveryMessage(
                        err.response?.data?.message ||
                            (isEnRef.current
                                ? 'Admin bot recovery session has expired. Please re-enter your Admin email & password.'
                                : 'Sesi pemulihan bot telah berakhir. Silakan masukkan ulang email & password Admin.')
                    );
                    return;
                }
                console.warn('[LoginBotRecovery] Pairing QR refresh failed:', err);
            }

            if (!cancelled && isMountedRef.current) {
                timer = setTimeout(pollPairing, BOT_PAIRING_POLL_INTERVAL_MS);
            }
        };

        timer = setTimeout(pollPairing, BOT_PAIRING_POLL_INTERVAL_MS);
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [isAdminPortal, isRecoveryActive, recoveryPhase]);

    const handleRequestRecoveryPairing = async () => {
        const cleanPhone = pairingPhoneInput.trim();
        if (!cleanPhone || cleanPhone.length < 8) {
            setPairingError(
                isEn
                    ? 'Enter a valid bot WhatsApp number (e.g. 081234567890).'
                    : 'Masukkan nomor WhatsApp bot yang valid (contoh: 081234567890).'
            );
            return;
        }

        setPairingSubmitting(true);
        setPairingError('');
        try {
            const res = await axios.post(route('login.bot.pair'), { phone: cleanPhone });
            const payload = res.data || {};
            if (payload.status === 'otp_sent' && payload.redirect) {
                setRecoveryPhase('otp_sent');
                router.visit(payload.redirect);
                return;
            }
            if (payload.success && payload.pairing_code) {
                setRecoveryPairingCode(payload.pairing_code);
                setRecoveryPairingPhone(payload.phone || cleanPhone);
            } else {
                setPairingError(
                    payload.message ||
                        (isEn ? 'Failed requesting pairing code.' : 'Gagal meminta kode pairing.')
                );
            }
        } catch (err) {
            const httpStatus = err.response?.status;
            if (httpStatus === 403 || httpStatus === 419) {
                setRecoveryPhase('expired');
                setRecoveryMessage(
                    err.response?.data?.message ||
                        (isEn
                            ? 'Admin bot recovery session has expired. Please re-enter your Admin email & password.'
                            : 'Sesi pemulihan bot telah berakhir. Silakan masukkan ulang email & password Admin.')
                );
                return;
            }
            console.error('[LoginBotRecovery] Request pairing code failed:', err);
            setPairingError(
                err.response?.data?.message ||
                    (isEn ? 'Failed requesting pairing code.' : 'Gagal meminta kode pairing dari server.')
            );
        } finally {
            if (isMountedRef.current) {
                setPairingSubmitting(false);
            }
        }
    };

    const handleCopyPairCode = () => {
        if (!recoveryPairingCode) return;
        navigator.clipboard?.writeText(recoveryPairingCode.replace(/[^a-zA-Z0-9]/g, ''));
        setCopiedPairCode(true);
        setTimeout(() => setCopiedPairCode(false), 2000);
    };

    const submit = (e) => {
        e.preventDefault();
        stopPolling();
        setRecoveryPhase('idle');
        setRecoveryMessage(null);

        const formEl = e.currentTarget;
        const emailVal = formEl.elements?.namedItem('email')?.value ?? data.email;
        const passwordVal = formEl.elements?.namedItem('password')?.value ?? data.password;

        transform((currentData) => ({
            ...currentData,
            email: (emailVal || '').trim(),
            password: passwordVal || '',
        }));

        post(loginPostUrl || route('login'), {
            onFinish: () => reset('password'),
        });
    };

    const emailErrLower = String(errors.email || '').toLowerCase();
    const isPendingOrRejected = Boolean(
        errors.email && (
            emailErrLower.includes('ditolak') ||
            emailErrLower.includes('belum aktif') ||
            emailErrLower.includes('dinonaktifkan') ||
            emailErrLower.includes('rejected') ||
            emailErrLower.includes('not active yet') ||
            emailErrLower.includes('deactivated')
        )
    );

    const botBusy = botStarting || botPolling || cooldownSeconds > 0;
    const leftRecoveryButton = (isAdminPortal && isRecoveryActive) ? (
        <button
            type="button"
            onClick={handleActivateBot}
            disabled={botBusy || recoveryPhase === 'otp_sent'}
            title={
                isEn
                    ? 'Admin-only recovery: start the WhatsApp Bot so it can deliver OTP codes'
                    : 'Pemulihan khusus Admin: nyalakan Bot WhatsApp agar dapat mengirim kode OTP'
            }
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold backdrop-blur-md shadow-sm transition cursor-pointer ${
                botBusy
                    ? 'border-amber-300/45 bg-amber-500/20 text-amber-100 cursor-wait'
                    : recoveryPhase === 'needs_pairing'
                    ? 'border-rose-300/45 bg-rose-500/25 text-rose-100 hover:bg-rose-500/35'
                    : 'border-white/30 bg-white/15 text-white hover:bg-white/25 hover:border-white/50'
            } disabled:opacity-75`}
        >
            {botBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
            ) : (
                <Power className="h-3.5 w-3.5" />
            )}
            <span>
                {cooldownSeconds > 0
                    ? (isEn ? `Wait ${cooldownSeconds}s...` : `Tunggu ${cooldownSeconds}d...`)
                    : botStarting
                    ? (isEn ? 'Starting Bot...' : 'Menyalakan Bot...')
                    : botPolling
                    ? (isEn ? 'Connecting WA...' : 'Menghubungkan WA...')
                    : recoveryPhase === 'needs_pairing'
                    ? (isEn ? 'Recheck Bot' : 'Cek Ulang Bot')
                    : (isEn ? 'Activate Bot' : 'Aktifkan Bot')}
            </span>
        </button>
    ) : null;

    // Local-only Debug Account Panel state & handlers
    const [debugSearch, setDebugSearch] = useState('');
    const [debugRoleFilter, setDebugRoleFilter] = useState('all'); // 'all' | 'admin' | 'staff'
    const [quickLoginUserId, setQuickLoginUserId] = useState(null);

    const filteredDebugAccounts = useMemo(() => {
        if (!devDebugAuthEnabled || !Array.isArray(devDebugAccounts)) return [];
        const q = debugSearch.trim().toLowerCase();
        return devDebugAccounts.filter((acc) => {
            if (debugRoleFilter === 'admin' && acc.role !== 'admin') return false;
            if (debugRoleFilter === 'staff' && acc.role === 'admin') return false;
            if (!q) return true;
            return (
                String(acc.name || '').toLowerCase().includes(q) ||
                String(acc.email || '').toLowerCase().includes(q) ||
                String(acc.department || '').toLowerCase().includes(q) ||
                String(acc.subdivision || '').toLowerCase().includes(q) ||
                String(acc.role || '').toLowerCase().includes(q)
            );
        });
    }, [devDebugAuthEnabled, devDebugAccounts, debugSearch, debugRoleFilter]);

    const handleFillDebugAccount = (acc) => {
        setData({
            ...data,
            email: acc.email || '',
            password: acc.dev_password || '',
        });
    };

    const handleDevQuickLogin = (acc) => {
        if (quickLoginUserId !== null || !acc?.id) return;
        setQuickLoginUserId(acc.id);
        router.post(
            route('dev.quick-login'),
            { user_id: acc.id },
            {
                preserveScroll: true,
                onError: (err) => {
                    console.error('[Login] Dev quick login failed:', err);
                    setQuickLoginUserId(null);
                },
                onFinish: () => {
                    setQuickLoginUserId(null);
                },
            }
        );
    };

    const devDebugPanel =
        devDebugAuthEnabled && Array.isArray(devDebugAccounts) && devDebugAccounts.length > 0 ? (
            <div className="auth-clear-glass-card flex w-full flex-col overflow-hidden rounded-3xl text-white max-h-[540px]">
                {/* Header */}
                <div className="relative z-10 border-b border-white/20 bg-amber-400/15 px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-amber-400/20 text-amber-200 border border-amber-300/35">
                                <Bug className="h-4 w-4" />
                            </span>
                            <div>
                                <h4 className="text-xs font-extrabold text-white tracking-tight">
                                    {isEn ? 'Debug Account Switcher' : 'Panel Debug Akun'}
                                </h4>
                                <p className="text-[10px] font-semibold text-amber-200/90">
                                    LOCAL + APP_DEBUG ONLY
                                </p>
                            </div>
                        </div>
                        <span className="rounded-full bg-amber-400/20 border border-amber-300/35 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                            {filteredDebugAccounts.length}/{devDebugAccounts.length}
                        </span>
                    </div>

                    {/* Search & Role Filter */}
                    <div className="mt-2.5 flex items-center gap-1.5">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                            <input
                                type="text"
                                value={debugSearch}
                                onChange={(e) => setDebugSearch(e.target.value)}
                                placeholder={isEn ? 'Search name, email, dept...' : 'Cari nama, email, dept...'}
                                className="w-full rounded-xl border border-white/25 bg-white/15 py-1.5 pl-8 pr-2.5 text-[11px] text-white placeholder-white/55 focus:border-white/70 focus:outline-none focus:ring-1 focus:ring-white/30"
                            />
                        </div>
                        <div className="inline-flex rounded-xl border border-white/25 bg-white/10 p-0.5 text-[10px] font-bold backdrop-blur-sm">
                            {[
                                { id: 'all', label: isEn ? 'All' : 'Semua' },
                                { id: 'admin', label: 'Admin' },
                                { id: 'staff', label: 'Staff' },
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setDebugRoleFilter(tab.id)}
                                    className={`rounded-lg px-2 py-1 transition-all cursor-pointer ${
                                        debugRoleFilter === tab.id
                                            ? 'bg-white/90 text-slate-900 shadow-2xs'
                                            : 'text-white/75 hover:text-white'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Scrollable Account List */}
                <div className="relative z-10 flex-1 overflow-y-auto p-2 space-y-1.5">
                    {filteredDebugAccounts.length === 0 ? (
                        <div className="py-10 text-center text-xs text-white/60">
                            {isEn ? 'No matching accounts found.' : 'Tidak ada akun yang cocok.'}
                        </div>
                    ) : (
                        filteredDebugAccounts.map((acc) => {
                            const isAdmin = acc.role === 'admin';
                            const isLoggingIn = quickLoginUserId === acc.id;
                            const isSelectedInForm = data.email === acc.email;

                            return (
                                <div
                                    key={acc.id}
                                    className={`rounded-2xl border p-2.5 transition-all backdrop-blur-sm ${
                                        isSelectedInForm
                                            ? 'border-indigo-300/80 bg-indigo-500/25 shadow-2xs'
                                            : 'border-white/20 bg-white/10 hover:border-white/40 hover:bg-white/[0.18]'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="truncate text-xs font-bold text-white">
                                                    {acc.name}
                                                </span>
                                                {isAdmin ? (
                                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/25 border border-rose-300/40 px-1.5 py-0.2 text-[9px] font-bold text-rose-100">
                                                        <Shield className="h-2.5 w-2.5" />
                                                        Admin
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-400/20 border border-sky-300/35 px-1.5 py-0.2 text-[9px] font-bold text-sky-100">
                                                        <Users className="h-2.5 w-2.5" />
                                                        {acc.department || acc.role || 'Staff'}
                                                        {acc.subdivision && acc.subdivision !== acc.department
                                                            ? ` • ${acc.subdivision}`
                                                            : ''}
                                                    </span>
                                                )}
                                                {acc.is_hod && (
                                                    <span className="rounded-full bg-amber-400/25 border border-amber-300/40 px-1.5 py-0.2 text-[9px] font-bold text-amber-100">
                                                        HOD
                                                    </span>
                                                )}
                                                {!acc.is_active && (
                                                    <span className="rounded-full bg-white/15 border border-white/25 px-1.5 py-0.2 text-[9px] font-bold text-white/75">
                                                        Nonaktif
                                                    </span>
                                                )}
                                            </div>

                                            <p className="mt-0.5 truncate font-mono text-[10.5px] text-white/75 select-all">
                                                {acc.email}
                                            </p>

                                            <div className="mt-1 flex items-center gap-1.5">
                                                <KeyRound className="h-3 w-3 shrink-0 text-white/55" />
                                                {acc.dev_password ? (
                                                    <span className="rounded-md bg-emerald-400/20 border border-emerald-300/35 px-1.5 py-0.2 font-mono text-[10px] font-bold text-emerald-100 select-all">
                                                        {acc.dev_password}
                                                    </span>
                                                ) : (
                                                    <span className="text-[10px] italic text-white/55">
                                                        {isEn ? 'Custom Password (Hashed)' : 'Password Pribadi (Hash)'}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-col gap-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => handleFillDebugAccount(acc)}
                                                className="rounded-lg border border-white/30 bg-white/15 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/25 transition-colors cursor-pointer"
                                                title={isEn ? 'Fill email & default password into form' : 'Isi email & password ke form login'}
                                            >
                                                {isEn ? 'Fill' : 'Isi'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDevQuickLogin(acc)}
                                                disabled={!acc.is_active || quickLoginUserId !== null}
                                                className="inline-flex items-center justify-center gap-1 rounded-lg border border-indigo-300/40 bg-indigo-500/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors cursor-pointer"
                                                title={isEn ? '1-click local dev login (bypasses OTP)' : 'Login dev 1-klik (lewati OTP WA)'}
                                            >
                                                {isLoggingIn ? (
                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                ) : (
                                                    <LogIn className="h-3 w-3" />
                                                )}
                                                <span>{isEn ? 'Login' : 'Masuk'}</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Footer Hint */}
                <div className="relative z-10 border-t border-white/15 bg-black/20 px-3 py-2 text-[10px] text-white/70 leading-snug">
                    {isEn
                        ? 'Auto-hidden in production (APP_ENV !== local or APP_DEBUG=false). "Login" bypasses WA OTP for local testing.'
                        : 'Otomatis hilang di production. Tombol "Masuk" langsung login tanpa OTP WA khusus untuk testing lokal.'}
                </div>
            </div>
        ) : null;

    return (
        <GuestLayout leftBottomAction={leftRecoveryButton} rightSidePanel={devDebugPanel}>
            <Head
                title={
                    isAdminPortal
                        ? (isEn ? 'Admin Portal — Telunas Issue Tracker' : 'Portal Admin — Telunas Issue Tracker')
                        : (isEn ? 'Sign In — Telunas Issue Tracker' : 'Masuk — Telunas Issue Tracker')
                }
            />

            <div className="mb-6">
                {isAdminPortal && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 text-amber-400 text-[11px] font-bold tracking-wide uppercase mb-3 shadow-xs border border-slate-700">
                        <Shield className="w-3.5 h-3.5 text-amber-400" />
                        <span>{isEn ? 'Admin & Server Recovery Portal' : 'Portal Admin & Pemulihan Server'}</span>
                    </div>
                )}
                <h3 className="text-xl font-bold text-gray-900 tracking-tight">
                    {isAdminPortal
                        ? (isEn ? 'Admin Portal Sign In' : 'Masuk Portal Administrator')
                        : (isEn ? 'Sign In to Account' : 'Masuk ke Akun')}
                </h3>
                <p className="text-xs text-gray-500 mt-1">
                    {isAdminPortal
                        ? (isEn ? 'Special access for system administrators & bot recovery.' : 'Akses khusus administrator sistem & pemulihan server bot.')
                        : (isEn ? 'Enter your resort account email and password.' : 'Silakan masukkan email dan password akun resort Anda.')}
                </p>
            </div>

            {status === 'registration-pending' && (
                <div className="mb-5 rounded-xl bg-emerald-500/20 border border-emerald-300/40 p-3.5 text-xs text-emerald-100 backdrop-blur-sm">
                    <div className="flex items-start gap-2">
                        <span className="text-base">⏳</span>
                        <div>
                            <p className="font-semibold text-white">
                                {isEn ? 'Registration Submitted!' : 'Pendaftaran Berhasil Dikirim!'}
                            </p>
                            <p className="mt-0.5 text-emerald-100/90">
                                {isEn ? (
                                    <>Your account request is awaiting review by your <strong>Department HOD</strong> and <strong>Admin</strong>. You will receive a WhatsApp notification once activated.</>
                                ) : (
                                    <>Permohonan akun Anda saat ini sedang menunggu tinjauan dari <strong>HOD Departemen</strong> dan <strong>Admin</strong>. Anda akan menerima pemberitahuan via WhatsApp dan dapat login setelah akun diaktifkan.</>
                                )}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {status && status !== 'registration-pending' && (
                <div className="mb-4 text-xs font-medium text-emerald-100 bg-emerald-500/20 p-2.5 rounded-xl border border-emerald-300/40 backdrop-blur-sm">
                    {status}
                </div>
            )}

            {isPendingOrRejected && (
                <div className="mb-5 rounded-xl bg-rose-500/20 border border-rose-300/40 p-3.5 text-xs text-rose-100 backdrop-blur-sm">
                    <div className="flex items-start gap-2">
                        <span className="text-base">⚠️</span>
                        <div>
                            <p className="font-semibold text-white">
                                {isEn ? 'Account Status Notice' : 'Perhatian Status Akun'}
                            </p>
                            <p className="mt-0.5 text-rose-100/90">{errors.email}</p>
                        </div>
                    </div>
                </div>
            )}

            {isAdminPortal && recoveryMessage && recoveryPhase !== 'idle' && (
                <div
                    className={`mb-4 rounded-2xl border p-3.5 text-xs flex items-start gap-2.5 shadow-sm backdrop-blur-sm transition-all ${
                        recoveryPhase === 'otp_sent'
                            ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100'
                            : recoveryPhase === 'booting'
                            ? 'bg-indigo-500/20 border-indigo-300/40 text-indigo-100'
                            : currentRawStatus === 'logged_out'
                            ? 'bg-rose-500/20 border-rose-300/40 text-rose-100'
                            : 'bg-amber-500/20 border-amber-300/40 text-amber-100'
                    }`}
                >
                    {recoveryPhase === 'otp_sent' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300 mt-0.5" />
                    ) : recoveryPhase === 'booting' ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-300 mt-0.5" />
                    ) : (
                        <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${currentRawStatus === 'logged_out' ? 'text-rose-300' : 'text-amber-300'}`} />
                    )}
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                            <span className="font-semibold text-[13px] text-white">
                                {recoveryPhase === 'booting'
                                    ? (isEn ? 'Admin Bot Recovery' : 'Pemulihan Bot Admin')
                                    : recoveryPhase === 'otp_sent'
                                    ? (isEn ? 'Bot Active' : 'Bot Aktif')
                                    : (isEn ? 'WhatsApp Bot Status' : 'Status Bot WhatsApp')}
                            </span>
                            {currentRawStatus === 'logged_out' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/35 text-rose-100 border border-rose-300/40">
                                    {isEn ? 'Session Logged Out (401)' : 'Sesi Terputus / Logged Out (401)'}
                                </span>
                            )}
                            {currentRawStatus === 'qr_ready' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/35 text-amber-100 border border-amber-300/40">
                                    {isEn ? 'Scan QR Required' : 'Menunggu Scan QR Code'}
                                </span>
                            )}
                            {currentRawStatus === 'pairing_ready' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/35 text-blue-100 border border-blue-300/40">
                                    {isEn ? 'Pairing Code Waiting' : 'Menunggu Kode Pairing'}
                                </span>
                            )}
                            {currentRawStatus === 'offline' && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-white/15 text-white/90 border border-white/25">
                                    {isEn ? 'Bot Offline' : 'Bot Offline'}
                                </span>
                            )}
                            {cooldownSeconds > 0 && (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-500/35 text-amber-100 border border-amber-300/40">
                                    {isEn ? `Cooldown: ${cooldownSeconds}s` : `Jeda: ${cooldownSeconds}d`}
                                </span>
                            )}
                        </div>
                        <p className="mt-0.5 leading-relaxed">{recoveryMessage}</p>

                        {(recoveryPhase === 'needs_pairing' || currentRawStatus === 'logged_out' || currentRawStatus === 'qr_ready' || currentRawStatus === 'pairing_ready' || currentRawStatus === 'unlinked') && isRecoveryActive && (
                            <div className="mt-3 pt-3 border-t border-white/20 space-y-3">
                                <div className="grid grid-cols-2 gap-1.5 bg-black/20 p-1 rounded-xl">
                                    <button
                                        type="button"
                                        onClick={() => setPairingTab('qr')}
                                        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                            pairingTab === 'qr'
                                                ? 'bg-white text-slate-900 shadow-xs'
                                                : 'text-white/80 hover:text-white hover:bg-white/10'
                                        }`}
                                    >
                                        <QrCode className="w-3.5 h-3.5 shrink-0" />
                                        <span>{isEn ? 'Scan QR Code' : 'Scan QR Code'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPairingTab('code')}
                                        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                            pairingTab === 'code'
                                                ? 'bg-white text-slate-900 shadow-xs'
                                                : 'text-white/80 hover:text-white hover:bg-white/10'
                                        }`}
                                    >
                                        <Smartphone className="w-3.5 h-3.5 shrink-0" />
                                        <span>{isEn ? 'Pairing Code' : 'Kode Pairing'}</span>
                                    </button>
                                </div>

                                {pairingTab === 'qr' ? (
                                    <div className="flex flex-col items-center gap-2 text-center">
                                        {typeof recoveryQr === 'string' && recoveryQr.startsWith('data:image/') ? (
                                            <div className="bg-white p-2.5 rounded-2xl shadow-lg border border-white/60">
                                                <img
                                                    src={recoveryQr}
                                                    alt="WhatsApp Bot QR Code"
                                                    className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
                                                />
                                            </div>
                                        ) : (
                                            <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-2xl bg-black/25 border border-white/20 flex flex-col items-center justify-center gap-2 px-3 text-white/85">
                                                <Loader2 className="w-6 h-6 animate-spin text-amber-300" />
                                                <span className="text-[11px] leading-snug">
                                                    {isEn
                                                        ? 'Waiting for QR Code from WhatsApp Bot...'
                                                        : 'Menunggu QR Code dari Bot WhatsApp...'}
                                                </span>
                                            </div>
                                        )}
                                        <p className="text-[11px] leading-relaxed text-white/90">
                                            {isEn
                                                ? 'Open WhatsApp on the bot phone → Linked Devices → Link a Device → scan this QR. OTP will be sent automatically once connected.'
                                                : 'Buka WhatsApp HP Bot → Perangkat Tertaut → Tautkan Perangkat → Scan QR ini. OTP akan dikirim otomatis setelah terhubung.'}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        <div className="flex gap-1.5">
                                            <input
                                                type="text"
                                                value={pairingPhoneInput}
                                                onChange={(e) => setPairingPhoneInput(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        e.preventDefault();
                                                        handleRequestRecoveryPairing();
                                                    }
                                                }}
                                                placeholder={isEn ? 'Bot WA number (08xx...)' : 'Nomor WA bot (08xx...)'}
                                                className="flex-1 min-w-0 rounded-xl border border-white/25 bg-black/25 px-3 py-2 text-xs text-white placeholder-white/55 focus:border-emerald-300 focus:outline-none"
                                            />
                                            <button
                                                type="button"
                                                onClick={handleRequestRecoveryPairing}
                                                disabled={pairingSubmitting}
                                                className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 px-3 py-2 text-[11px] font-bold text-white transition cursor-pointer disabled:opacity-60"
                                            >
                                                {pairingSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                                                <span>{isEn ? 'Get Code' : 'Buat Kode'}</span>
                                            </button>
                                        </div>
                                        {pairingError && (
                                            <p className="text-[11px] text-rose-200 font-medium">{pairingError}</p>
                                        )}
                                        {recoveryPairingCode && (
                                            <div className="rounded-xl bg-black/30 border border-white/20 p-2.5 text-center space-y-1.5">
                                                <div className="text-[10px] uppercase tracking-wider text-white/75">
                                                    {recoveryPairingPhone
                                                        ? `${isEn ? 'Pairing code for' : 'Kode pairing untuk'} ${recoveryPairingPhone}`
                                                        : (isEn ? '8-Digit Pairing Code' : 'Kode Pairing 8-Digit')}
                                                </div>
                                                <div className="flex items-center justify-center gap-2">
                                                    <span className="font-mono text-xl font-bold tracking-widest text-emerald-300 select-all">
                                                        {recoveryPairingCode}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={handleCopyPairCode}
                                                        className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                                                        title={isEn ? 'Copy code' : 'Salin kode'}
                                                    >
                                                        {copiedPairCode ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div className="pt-2 border-t border-white/15 text-[10px] space-y-0.5 text-white/80">
                                    {devDebugAuthEnabled && (
                                        <p>{isEn ? 'Dev bypass: click [➔ Login] on the right debug panel.' : 'Bypass dev: klik tombol [➔ Masuk] di panel debug kanan.'}</p>
                                    )}
                                    <p>{isEn ? 'Emergency fallback: set ' : 'Darurat: atur '}<code>LOGIN_OTP_ENABLED=false</code> {isEn ? 'in .env file.' : 'di file .env.'}</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <InputLabel htmlFor="email" value="Email" />

                    <TextInput
                        id="email"
                        type="email"
                        name="email"
                        value={data.email}
                        className="mt-1 block w-full text-sm"
                        autoComplete="username"
                        isFocused={true}
                        placeholder={isEn ? 'name@telunasresorts.com' : 'nama@telunasresorts.com'}
                        onChange={(e) => setData('email', e.target.value)}
                        required
                    />

                    {!isPendingOrRejected && recoveryPhase === 'idle' && <InputError message={errors.email} className="mt-1.5" />}
                </div>

                <div>
                    <InputLabel htmlFor="password" value={isEn ? 'Password' : 'Password'} />

                    <TextInput
                        id="password"
                        type="password"
                        name="password"
                        value={data.password}
                        className="mt-1 block w-full text-sm"
                        autoComplete="current-password"
                        onChange={(e) => setData('password', e.target.value)}
                        required
                    />

                    <InputError message={errors.password} className="mt-1.5" />
                </div>

                <div className="flex items-center justify-between text-xs">
                    <label className="flex items-center cursor-pointer">
                        <Checkbox
                            name="remember"
                            checked={data.remember}
                            onChange={(e) =>
                                setData('remember', e.target.checked)
                            }
                        />
                        <span className="ms-2 text-gray-600">
                            {isEn ? 'Remember me' : 'Ingat saya'}
                        </span>
                    </label>

                    {canResetPassword && (
                        <Link
                            href={route('password.request')}
                            className="text-gray-500 hover:text-indigo-600 underline"
                        >
                            {isEn ? 'Forgot password?' : 'Lupa password?'}
                        </Link>
                    )}
                </div>

                <div className="pt-2">
                    <PrimaryButton className="w-full justify-center rounded-xl py-2.5 bg-indigo-500/85 hover:bg-indigo-500 border border-white/30 text-white shadow-[0_10px_28px_rgba(79,70,229,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md" disabled={processing}>
                        {processing
                            ? (isEn ? 'Verifying...' : 'Memverifikasi...')
                            : (isEn ? 'Sign In to Dashboard' : 'Masuk ke Dashboard')}
                    </PrimaryButton>
                </div>

                {canRegister && (
                    <div className="mt-6 pt-4 border-t border-gray-100 text-center">
                        <p className="text-xs text-gray-500">
                            {isEn ? "Don't have a staff account?" : 'Belum memiliki akun staf?'}{' '}
                            <Link
                                href={route('register')}
                                className="font-semibold text-indigo-600 hover:text-indigo-800 underline ml-1"
                            >
                                {isEn ? 'Register here' : 'Daftar di sini'}
                            </Link>
                        </p>
                    </div>
                )}
            </form>
        </GuestLayout>
    );
}
