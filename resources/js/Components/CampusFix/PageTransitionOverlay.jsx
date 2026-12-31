import React, { useEffect, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import { LayoutGrid, MapPin, BarChart3, User, ShieldCheck } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const DESTINATIONS = {
    dashboard: {
        icon: LayoutGrid,
        labelId: 'Dashboard',
        labelEn: 'Dashboard',
        subId: 'Daftar & Monitor Isu',
        subEn: 'Issues Overview',
    },
    map: {
        icon: MapPin,
        labelId: 'Peta Resort',
        labelEn: 'Resort Map',
        subId: 'Denah & Pin Lokasi',
        subEn: 'Interactive Pin Map',
    },
    analytics: {
        icon: BarChart3,
        labelId: 'Analisis',
        labelEn: 'Analytics',
        subId: 'Statistik & Performa SLA',
        subEn: 'Operations & SLA Stats',
    },
    profile: {
        icon: User,
        labelId: 'Profil',
        labelEn: 'Profile',
        subId: 'Akun & Pengaturan',
        subEn: 'Account & Settings',
    },
    users: {
        icon: ShieldCheck,
        labelId: 'Panel Admin',
        labelEn: 'Admin Panel',
        subId: 'Akun, Audit, WA & Departemen',
        subEn: 'Users, Audit, WA & Departments',
    },
};

const MIN_DWELL_MS = 420;
const EXIT_DURATION_MS = 250;
const WATCHDOG_TIMEOUT_MS = 7000;

export function normalizePathname(pathname) {
    if (!pathname || typeof pathname !== 'string') return null;
    return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

export function extractPathname(urlLike) {
    if (!urlLike) return null;
    try {
        const parsed =
            urlLike instanceof URL
                ? urlLike
                : new URL(String(urlLike), window.location.origin);
        return normalizePathname(parsed.pathname);
    } catch (err) {
        console.warn('[PageTransitionOverlay] Failed to extract pathname:', err);
        return null;
    }
}

function isPartialVisit(visit) {
    return Boolean(
        (Array.isArray(visit?.only) && visit.only.length > 0) ||
            (Array.isArray(visit?.except) && visit.except.length > 0) ||
            (Array.isArray(visit?.reset) && visit.reset.length > 0)
    );
}

export function resolveDestinationKey(pathname) {
    const normalized = normalizePathname(pathname);
    if (!normalized) return null;

    if (normalized === '/' || normalized === '/lapangan') return 'dashboard';
    if (normalized === '/lapangan/peta') return 'map';
    if (normalized === '/lapangan/analisis') return 'analytics';
    if (normalized === '/profile') return 'profile';
    if (normalized === '/users') return 'users';
    return null;
}

export function PageTransitionOverlay() {
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const [phase, setPhase] = useState('idle'); // 'idle' | 'active' | 'leaving'
    const [destKey, setDestKey] = useState(null);

    const startedAtRef = useRef(0);
    // null | { id: number, fromPath: string, targetPath: string, targetKey: string, navigated: boolean }
    const activeTransitionRef = useRef(null);
    const dwellTimerRef = useRef(null);
    const exitTimerRef = useRef(null);
    const watchdogTimerRef = useRef(null);
    const interruptTimerRef = useRef(null);
    const raf1Ref = useRef(null);
    const raf2Ref = useRef(null);

    const clearTimers = () => {
        if (dwellTimerRef.current) {
            clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = null;
        }
        if (exitTimerRef.current) {
            clearTimeout(exitTimerRef.current);
            exitTimerRef.current = null;
        }
        if (watchdogTimerRef.current) {
            clearTimeout(watchdogTimerRef.current);
            watchdogTimerRef.current = null;
        }
        if (interruptTimerRef.current) {
            clearTimeout(interruptTimerRef.current);
            interruptTimerRef.current = null;
        }
        if (raf1Ref.current && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(raf1Ref.current);
            raf1Ref.current = null;
        }
        if (raf2Ref.current && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(raf2Ref.current);
            raf2Ref.current = null;
        }
    };

    const finishTransition = (immediate = false) => {
        clearTimers();

        if (immediate) {
            activeTransitionRef.current = null;
            if (typeof window !== 'undefined') {
                window.__telunasPendingNavUrl = null;
            }
            setPhase('idle');
            setDestKey(null);
            return;
        }

        const elapsed = Date.now() - startedAtRef.current;
        const remaining = Math.max(0, MIN_DWELL_MS - elapsed);

        dwellTimerRef.current = setTimeout(() => {
            dwellTimerRef.current = null;

            const startExit = () => {
                setPhase('leaving');
                exitTimerRef.current = setTimeout(() => {
                    exitTimerRef.current = null;
                    activeTransitionRef.current = null;
                    if (typeof window !== 'undefined') {
                        window.__telunasPendingNavUrl = null;
                    }
                    setPhase('idle');
                    setDestKey(null);
                }, EXIT_DURATION_MS);
            };

            if (typeof requestAnimationFrame === 'function') {
                raf1Ref.current = requestAnimationFrame(() => {
                    raf1Ref.current = null;
                    raf2Ref.current = requestAnimationFrame(() => {
                        raf2Ref.current = null;
                        startExit();
                    });
                });
            } else {
                startExit();
            }
        }, remaining);
    };

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const offBefore = router.on('before', (event) => {
            if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
                return;
            }

            const visit = event?.detail?.visit;
            if (!visit) return;
            if (visit.method && visit.method.toLowerCase() !== 'get') return;
            if (visit.prefetch || visit.async || isPartialVisit(visit)) return;

            try {
                const fromPath = normalizePathname(window.location.pathname);
                const targetPath = extractPathname(visit.url);

                const fromKey = resolveDestinationKey(fromPath);
                const toKey = resolveDestinationKey(targetPath);

                if (!toKey || fromKey === toKey) {
                    return;
                }

                clearTimers();
                const transitionId = Date.now() + Math.random();
                activeTransitionRef.current = {
                    id: transitionId,
                    fromPath,
                    targetPath,
                    targetKey: toKey,
                    navigated: false,
                };
                window.__telunasPendingNavUrl = visit.url ? String(visit.url) : targetPath;
                watchdogTimerRef.current = setTimeout(() => {
                    watchdogTimerRef.current = null;
                    if (
                        activeTransitionRef.current?.id === transitionId &&
                        !activeTransitionRef.current.navigated
                    ) {
                        console.warn(
                            '[PageTransitionOverlay] Transition watchdog dismissed stuck overlay for:',
                            targetPath
                        );
                        finishTransition(true);
                    }
                }, WATCHDOG_TIMEOUT_MS);
                startedAtRef.current = Date.now();
                setDestKey(toKey);
                setPhase('active');
            } catch (err) {
                console.warn('[PageTransitionOverlay] Failed to inspect navigation target:', err);
            }
        });

        const offNavigate = router.on('navigate', () => {
            if (!activeTransitionRef.current || activeTransitionRef.current.navigated) return;
            activeTransitionRef.current.navigated = true;
            finishTransition(false);
        });

        const offSuccess = router.on('success', (event) => {
            if (!activeTransitionRef.current || activeTransitionRef.current.navigated) return;
            const pagePath = extractPathname(event?.detail?.page?.url || window.location.pathname);
            if (pagePath && pagePath !== activeTransitionRef.current.fromPath) {
                activeTransitionRef.current.navigated = true;
                finishTransition(false);
            }
        });

        const offFinish = router.on('finish', (event) => {
            const visit = event?.detail?.visit;
            if (!activeTransitionRef.current || activeTransitionRef.current.navigated || !visit) return;
            if (visit.prefetch || visit.async || isPartialVisit(visit)) return;

            const visitPath = extractPathname(visit.url);
            const visitKey = resolveDestinationKey(visitPath);
            const matchesTarget =
                (visitPath && visitPath === activeTransitionRef.current.targetPath) ||
                (visitKey && visitKey === activeTransitionRef.current.targetKey);

            if (!matchesTarget) return;

            if (visit.interrupted) {
                const interruptedId = activeTransitionRef.current.id;
                interruptTimerRef.current = setTimeout(() => {
                    interruptTimerRef.current = null;
                    if (
                        activeTransitionRef.current?.id === interruptedId &&
                        !activeTransitionRef.current.navigated
                    ) {
                        finishTransition(true);
                    }
                }, 120);
                return;
            }

            if (visit.cancelled) {
                finishTransition(true);
            } else {
                activeTransitionRef.current.navigated = true;
                finishTransition(false);
            }
        });

        const offError = router.on('error', () => {
            if (activeTransitionRef.current && !activeTransitionRef.current.navigated) {
                finishTransition(true);
            }
        });

        const offInvalid = router.on('invalid', () => {
            if (activeTransitionRef.current && !activeTransitionRef.current.navigated) {
                finishTransition(true);
            }
        });

        const offException = router.on('exception', (event) => {
            if (!activeTransitionRef.current || activeTransitionRef.current.navigated) return;

            const err = event?.detail?.exception;
            const headers = err?.config?.headers || {};
            if (headers['X-Inertia-Partial-Data'] || headers['x-inertia-partial-data']) {
                return;
            }

            if (err?.config?.url) {
                const errPath = extractPathname(err.config.url);
                const errKey = resolveDestinationKey(errPath);
                const matchesTarget =
                    (errPath && errPath === activeTransitionRef.current.targetPath) ||
                    (errKey && errKey === activeTransitionRef.current.targetKey);
                if (errPath && !matchesTarget) {
                    return;
                }
            }

            finishTransition(true);
        });

        const handleChunkRejection = (event) => {
            if (!activeTransitionRef.current || activeTransitionRef.current.navigated) return;
            const msg = String(event?.reason?.message || event?.reason || '');
            if (/Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg)) {
                console.warn('[PageTransitionOverlay] Dynamic chunk rejection dismissed overlay:', msg);
                finishTransition(true);
            }
        };
        window.addEventListener('unhandledrejection', handleChunkRejection);

        return () => {
            offBefore();
            offNavigate();
            offSuccess();
            offFinish();
            offError();
            offInvalid();
            offException();
            window.removeEventListener('unhandledrejection', handleChunkRejection);
            clearTimers();
        };
    }, []);

    const meta = destKey ? DESTINATIONS[destKey] : null;
    if (phase === 'idle' || !meta) {
        return null;
    }

    const Icon = meta.icon;
    const title = isEn ? meta.labelEn : meta.labelId;
    const subtitle = isEn ? meta.subEn : meta.subId;

    return (
        <div
            role="status"
            aria-live="polite"
            aria-label={title}
            className={`lean-slash-overlay fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden select-none bg-[#14130B]/95 backdrop-blur-sm ${
                phase === 'leaving'
                    ? 'opacity-0 pointer-events-none scale-[1.03] transition-all duration-[250ms] ease-out'
                    : 'lean-veil-in opacity-100 pointer-events-auto scale-100'
            }`}
            style={{ transform: 'translateZ(0)', willChange: 'opacity, transform' }}
        >
            {/* Subtle centered warm-gold ambient glow behind focal block */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute w-80 h-80 rounded-full opacity-60"
                style={{
                    background:
                        'radial-gradient(circle, rgba(201,170,113,0.18) 0%, rgba(245,158,11,0.08) 45%, transparent 72%)',
                }}
            />

            {/* Entrance Katana Slash Laser Beam */}
            <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                <div className="w-[200vw] h-[6px] bg-gradient-to-r from-transparent via-amber-200 to-transparent shadow-[0_0_40px_#f59e0b,0_0_80px_#ffffff] -rotate-[22deg] animate-slash-line z-10" />
            </div>

            {/* Exit Katana Seam Flash Glow */}
            {phase === 'leaving' && (
                <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden z-30">
                    <div className="w-[200vw] h-[5px] bg-gradient-to-r from-transparent via-amber-300 to-transparent shadow-[0_0_40px_#f59e0b] -rotate-[22deg] animate-seam-flash" />
                </div>
            )}

            {/* Center Destination Content */}
            <div className="relative z-20 flex flex-col items-center text-center px-6">
                <div className="lean-slash-tag-in text-[10px] sm:text-xs font-black tracking-[0.28em] uppercase text-amber-300/80 mb-2">
                    ✦ TELUNAS RESORTS ✦
                </div>

                <div className="lean-slash-tag-in w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-amber-300 flex items-center justify-center mb-2.5 shadow-[0_0_24px_rgba(245,158,11,0.2)]">
                    <Icon className="w-5 h-5" />
                </div>

                <h2
                    className="lean-slash-title-in text-3xl sm:text-5xl md:text-6xl font-extrabold uppercase tracking-wider bg-gradient-to-b from-white via-amber-100 to-[#C9AA71] bg-clip-text text-transparent drop-shadow-[0_0_24px_rgba(201,170,113,0.45)]"
                    style={{ fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                >
                    {title}
                </h2>

                <div className="lean-slash-line-in h-[2px] w-32 sm:w-48 bg-gradient-to-r from-transparent via-[#C9AA71] to-transparent shadow-[0_0_15px_#f59e0b] my-3 origin-center" />

                <div className="lean-slash-sub-in inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-500/10 px-3.5 py-1 text-[11px] font-semibold text-amber-200/90 shadow-[0_0_12px_rgba(245,158,11,0.15)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    <span>{subtitle}</span>
                </div>
            </div>
        </div>
    );
}

export default PageTransitionOverlay;
