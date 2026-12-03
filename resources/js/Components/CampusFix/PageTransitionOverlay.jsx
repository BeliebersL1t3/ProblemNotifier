import React, { useEffect, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import { LayoutGrid, MapPin, BarChart3, User } from 'lucide-react';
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
};

const MIN_DWELL_MS = 230;
const EXIT_DURATION_MS = 220;
const FAILSAFE_MS = 2500;

export function resolveDestinationKey(pathname) {
    if (!pathname || typeof pathname !== 'string') return null;
    const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

    if (normalized === '/' || normalized === '/lapangan') return 'dashboard';
    if (normalized === '/lapangan/peta') return 'map';
    if (normalized === '/lapangan/analisis') return 'analytics';
    if (normalized === '/profile') return 'profile';
    return null;
}

export function PageTransitionOverlay() {
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const [phase, setPhase] = useState('idle'); // 'idle' | 'active' | 'leaving'
    const [destKey, setDestKey] = useState(null);

    const startedAtRef = useRef(0);
    const activeTransitionRef = useRef(false);
    const dwellTimerRef = useRef(null);
    const exitTimerRef = useRef(null);
    const failsafeTimerRef = useRef(null);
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
        if (failsafeTimerRef.current) {
            clearTimeout(failsafeTimerRef.current);
            failsafeTimerRef.current = null;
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
        if (dwellTimerRef.current) {
            clearTimeout(dwellTimerRef.current);
            dwellTimerRef.current = null;
        }
        if (failsafeTimerRef.current) {
            clearTimeout(failsafeTimerRef.current);
            failsafeTimerRef.current = null;
        }

        if (immediate) {
            clearTimers();
            activeTransitionRef.current = false;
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
                    activeTransitionRef.current = false;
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
            if (visit.prefetch) return;
            if (Array.isArray(visit.only) && visit.only.length > 0) return;

            try {
                const targetUrl =
                    visit.url instanceof URL
                        ? visit.url
                        : new URL(String(visit.url || ''), window.location.origin);

                const fromKey = resolveDestinationKey(window.location.pathname);
                const toKey = resolveDestinationKey(targetUrl.pathname);

                if (!toKey || fromKey === toKey) {
                    return;
                }

                clearTimers();
                activeTransitionRef.current = true;
                startedAtRef.current = Date.now();
                setDestKey(toKey);
                setPhase('active');

                failsafeTimerRef.current = setTimeout(() => {
                    failsafeTimerRef.current = null;
                    if (activeTransitionRef.current) {
                        finishTransition(false);
                    }
                }, FAILSAFE_MS);
            } catch (err) {
                console.warn('[PageTransitionOverlay] Failed to inspect navigation target:', err);
            }
        });

        const offFinish = router.on('finish', (event) => {
            if (!activeTransitionRef.current) return;
            if (event?.detail?.visit?.prefetch) return;
            finishTransition(false);
        });

        const handleAbort = () => {
            if (activeTransitionRef.current) {
                finishTransition(true);
            }
        };

        const offError = router.on('error', handleAbort);
        const offCancel = router.on('cancel', handleAbort);
        const offInvalid = router.on('invalid', handleAbort);
        const offException = router.on('exception', handleAbort);

        return () => {
            offBefore();
            offFinish();
            offError();
            offCancel();
            offInvalid();
            offException();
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
            className={`fixed inset-0 z-[9999] flex items-center justify-center select-none bg-[#0b0e14]/90 backdrop-blur-md ${
                phase === 'leaving'
                    ? 'opacity-0 pointer-events-none transition-opacity duration-[220ms] ease-out'
                    : 'lean-veil-in opacity-100 pointer-events-auto'
            }`}
        >
            {/* Subtle centered ambient glow behind destination focal block */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute w-72 h-72 rounded-full opacity-55"
                style={{
                    background:
                        'radial-gradient(circle, rgba(16,185,129,0.22) 0%, rgba(201,170,113,0.10) 42%, transparent 72%)',
                }}
            />

            <div className="lean-veil-content-in relative flex flex-col items-center text-center px-6">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(16,185,129,0.22)]">
                    <Icon className="w-5 h-5" />
                </div>

                <h2
                    className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                    style={{ fontFamily: '"Plus Jakarta Sans", sans-serif' }}
                >
                    {title}
                </h2>

                <div className="h-[2px] w-14 rounded-full bg-gradient-to-r from-emerald-400/80 via-[#C9AA71] to-emerald-400/80 my-2.5" />

                <p className="text-xs font-medium tracking-wide text-slate-300/85">
                    {subtitle}
                </p>
            </div>
        </div>
    );
}

export default PageTransitionOverlay;
