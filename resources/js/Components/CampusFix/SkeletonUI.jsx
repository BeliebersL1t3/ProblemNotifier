import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';

const MAX_LOADED_IMAGE_CACHE = 500;
const loadedImageSrcs = new Set();

function markImageLoaded(url) {
    if (!url || loadedImageSrcs.has(url)) return;
    if (loadedImageSrcs.size >= MAX_LOADED_IMAGE_CACHE) {
        const oldest = loadedImageSrcs.values().next().value;
        if (oldest !== undefined) {
            loadedImageSrcs.delete(oldest);
        }
    }
    loadedImageSrcs.add(url);
}

/**
 * Shows fallback only while deferred props are missing on initial load,
 * preventing background partial reloads (e.g. polling) from flickering back to skeletons.
 */
export function InitialDeferred({ data, fallback = null, children }) {
    const { props: pageProps } = usePage();
    const keys = useMemo(() => (Array.isArray(data) ? data : [data]), [data]);
    const isReady = keys.every((key) => pageProps?.[key] !== undefined);

    if (!isReady) {
        return typeof fallback === 'function' ? fallback() : fallback;
    }

    return typeof children === 'function' ? children() : children;
}

export function SkeletonBlock({ className = '', isDark = true }) {
    return (
        <div
            aria-hidden="true"
            className={`animate-pulse rounded-lg ${
                isDark ? 'bg-slate-800/80' : 'bg-slate-200/90'
            } ${className}`}
        />
    );
}

export function ImageWithSkeleton({
    src,
    alt = '',
    className = '',
    containerClassName = '',
    isDark = true,
    loading = 'lazy',
    onLoad,
    onError,
    ...restImgProps
}) {
    const imgRef = useRef(null);
    const [loaded, setLoaded] = useState(() => Boolean(src && loadedImageSrcs.has(src)));

    useEffect(() => {
        if (!src) {
            setLoaded(true);
            return;
        }
        if (loadedImageSrcs.has(src)) {
            setLoaded(true);
            return;
        }
        const el = imgRef.current;
        if (el && el.complete && el.naturalWidth > 0) {
            markImageLoaded(src);
            setLoaded(true);
            return;
        }
        setLoaded(false);
    }, [src]);

    return (
        <div className={`relative ${containerClassName}`}>
            {!loaded && (
                <div
                    aria-hidden="true"
                    className={`absolute inset-0 animate-pulse ${
                        isDark ? 'bg-slate-800/85' : 'bg-slate-200/90'
                    }`}
                />
            )}
            <img
                ref={imgRef}
                src={src}
                alt={alt}
                loading={loading}
                {...restImgProps}
                onLoad={(e) => {
                    markImageLoaded(src);
                    setLoaded(true);
                    onLoad?.(e);
                }}
                onError={(e) => {
                    setLoaded(true);
                    onError?.(e);
                }}
                className={`transition-opacity duration-300 ${
                    loaded ? 'opacity-100' : 'opacity-0'
                } ${className}`}
            />
        </div>
    );
}

export function DashboardIssuesSkeleton({ viewMode = 'card', isDark = true, isCompactCard = false }) {
    if (viewMode === 'table') {
        const rows = Array.from({ length: 6 });
        return (
            <div
                aria-busy="true"
                aria-label="Loading issues"
                className="rounded-2xl overflow-hidden border shadow-xl liquid-glass-card"
            >
                {/* Mobile skeleton rows */}
                <div className={`md:hidden divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-200/80'}`}>
                    {rows.map((_, idx) => (
                        <div key={idx} className="p-3 flex items-center justify-between gap-3">
                            <div className="space-y-1.5 flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                    <SkeletonBlock isDark={isDark} className="h-4 w-24 rounded-md" />
                                    <SkeletonBlock isDark={isDark} className="h-4 w-16 rounded-full" />
                                </div>
                                <SkeletonBlock isDark={isDark} className="h-3.5 w-3/4" />
                                <SkeletonBlock isDark={isDark} className="h-3 w-1/2" />
                            </div>
                            <SkeletonBlock isDark={isDark} className="h-6 w-6 rounded-lg shrink-0" />
                        </div>
                    ))}
                </div>

                {/* Desktop table skeleton */}
                <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className={`border-b ${isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50/90'}`}>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-16" /></th>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-28" /></th>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-20" /></th>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-16" /></th>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-20" /></th>
                                <th className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3 w-16" /></th>
                            </tr>
                        </thead>
                        <tbody className={`divide-y ${isDark ? 'divide-slate-800/70' : 'divide-slate-200/80'}`}>
                            {rows.map((_, idx) => (
                                <tr key={idx}>
                                    <td className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-5 w-24 rounded-md" /></td>
                                    <td className="py-3 px-3">
                                        <div className="space-y-1.5">
                                            <SkeletonBlock isDark={isDark} className="h-3.5 w-48" />
                                            <SkeletonBlock isDark={isDark} className="h-3 w-32" />
                                        </div>
                                    </td>
                                    <td className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-5 w-24 rounded-md" /></td>
                                    <td className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-5 w-16 rounded-md" /></td>
                                    <td className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-5 w-20 rounded-full" /></td>
                                    <td className="py-3 px-3"><SkeletonBlock isDark={isDark} className="h-3.5 w-20" /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    const cards = Array.from({ length: 8 });
    return (
        <div
            aria-busy="true"
            aria-label="Loading issues"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
        >
            {cards.map((_, idx) => (
                <div
                    key={idx}
                    className={`rounded-2xl border overflow-hidden flex flex-col liquid-glass-card ${
                        isCompactCard ? 'p-3 gap-2.5' : 'p-3.5 sm:p-4 gap-3'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            <SkeletonBlock isDark={isDark} className="h-5 w-24 rounded-md" />
                            <SkeletonBlock isDark={isDark} className="h-5 w-14 rounded-full" />
                        </div>
                        <SkeletonBlock isDark={isDark} className="h-3.5 w-16" />
                    </div>

                    <div className="space-y-1.5">
                        <SkeletonBlock isDark={isDark} className="h-4 w-5/6" />
                        <SkeletonBlock isDark={isDark} className="h-4 w-2/3" />
                    </div>

                    <SkeletonBlock isDark={isDark} className="h-5 w-32 rounded-md" />

                    <SkeletonBlock
                        isDark={isDark}
                        className={`${isCompactCard ? 'h-24' : 'h-32'} w-full rounded-xl`}
                    />

                    <div className={`pt-2 border-t flex items-center gap-2 ${
                        isDark ? 'border-slate-700/60' : 'border-slate-200'
                    }`}>
                        <SkeletonBlock isDark={isDark} className="h-3 w-20" />
                        <SkeletonBlock isDark={isDark} className="h-4 w-16 rounded-md" />
                    </div>

                    <div className={`pt-2 border-t flex items-center justify-between gap-2 ${
                        isDark ? 'border-slate-700/70' : 'border-slate-200/90'
                    }`}>
                        <div className="flex items-center gap-2">
                            <SkeletonBlock isDark={isDark} className="h-5 w-5 rounded-full shrink-0" />
                            <SkeletonBlock isDark={isDark} className="h-3.5 w-24" />
                        </div>
                        <SkeletonBlock isDark={isDark} className="h-5 w-20 rounded-md" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function MapCanvasSkeleton({ isDark = true }) {
    return (
        <div aria-busy="true" aria-label="Loading map" className="space-y-3">
            {/* Filter / Resort bar skeleton */}
            <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 liquid-glass-card ${
                isDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
                <div className="flex items-center gap-2 flex-wrap">
                    <SkeletonBlock isDark={isDark} className="h-8 w-24 rounded-xl" />
                    <SkeletonBlock isDark={isDark} className="h-8 w-24 rounded-xl" />
                    <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                </div>
                <div className="flex items-center gap-2">
                    <SkeletonBlock isDark={isDark} className="h-8 w-20 rounded-xl" />
                    <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                </div>
            </div>

            {/* Map viewport placeholder */}
            <div className={`relative w-full h-[520px] sm:h-[620px] rounded-2xl border overflow-hidden liquid-glass-card ${
                isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-100/80'
            }`}>
                <div className="absolute inset-0 animate-pulse opacity-40">
                    <div className={`w-full h-full ${isDark ? 'bg-slate-900' : 'bg-slate-200'}`} />
                </div>

                {/* Subtle pin placeholders */}
                <SkeletonBlock isDark={isDark} className="absolute top-[28%] left-[32%] h-6 w-6 rounded-full" />
                <SkeletonBlock isDark={isDark} className="absolute top-[48%] left-[55%] h-6 w-6 rounded-full" />
                <SkeletonBlock isDark={isDark} className="absolute top-[64%] left-[40%] h-6 w-6 rounded-full" />

                {/* Floating legend box skeleton */}
                <div className={`absolute bottom-4 left-4 p-3 rounded-xl border space-y-2 w-44 ${
                    isDark ? 'bg-slate-950/85 border-slate-800' : 'bg-white/90 border-slate-200'
                }`}>
                    <SkeletonBlock isDark={isDark} className="h-3 w-24" />
                    <SkeletonBlock isDark={isDark} className="h-2.5 w-32" />
                    <SkeletonBlock isDark={isDark} className="h-2.5 w-28" />
                </div>
            </div>
        </div>
    );
}

export function AnalyticsSkeleton({ isDark = true }) {
    return (
        <div aria-busy="true" aria-label="Loading analytics" className="space-y-4">
            {/* Tabs & filter toolbar */}
            <div className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 liquid-glass-card ${
                isDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
                <div className="flex items-center gap-2">
                    <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                    <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                    <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                </div>
                <SkeletonBlock isDark={isDark} className="h-8 w-36 rounded-xl" />
            </div>

            {/* 4 KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                        key={idx}
                        className={`p-4 rounded-2xl border space-y-2.5 liquid-glass-card ${
                            isDark ? 'border-slate-800' : 'border-slate-200'
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <SkeletonBlock isDark={isDark} className="h-3 w-24" />
                            <SkeletonBlock isDark={isDark} className="h-7 w-7 rounded-lg" />
                        </div>
                        <SkeletonBlock isDark={isDark} className="h-7 w-16" />
                        <SkeletonBlock isDark={isDark} className="h-2.5 w-28" />
                    </div>
                ))}
            </div>

            {/* 2 Chart cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {Array.from({ length: 2 }).map((_, idx) => (
                    <div
                        key={idx}
                        className={`p-4 rounded-2xl border space-y-3 liquid-glass-card ${
                            isDark ? 'border-slate-800' : 'border-slate-200'
                        }`}
                    >
                        <SkeletonBlock isDark={isDark} className="h-4 w-44" />
                        <SkeletonBlock isDark={isDark} className="h-64 w-full rounded-xl" />
                    </div>
                ))}
            </div>

            {/* Breakdown table skeleton */}
            <div className={`p-4 rounded-2xl border space-y-3 liquid-glass-card ${
                isDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
                <SkeletonBlock isDark={isDark} className="h-4 w-48" />
                <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, idx) => (
                        <SkeletonBlock key={idx} isDark={isDark} className="h-9 w-full rounded-xl" />
                    ))}
                </div>
            </div>
        </div>
    );
}

export function UsersListSkeleton({ isDark = true, variant = 'mobile' }) {
    if (variant === 'table') {
        return (
            <>
                {Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={idx}>
                        <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                                <SkeletonBlock isDark={isDark} className="h-9 w-9 rounded-full shrink-0" />
                                <div className="space-y-1.5">
                                    <SkeletonBlock isDark={isDark} className="h-3.5 w-32" />
                                    <SkeletonBlock isDark={isDark} className="h-2.5 w-40" />
                                </div>
                            </div>
                        </td>
                        <td className="py-3.5 px-4"><SkeletonBlock isDark={isDark} className="h-5 w-20 rounded-md" /></td>
                        <td className="py-3.5 px-4"><SkeletonBlock isDark={isDark} className="h-5 w-24 rounded-full" /></td>
                        <td className="py-3.5 px-4"><SkeletonBlock isDark={isDark} className="h-4 w-28" /></td>
                        <td className="py-3.5 px-4"><SkeletonBlock isDark={isDark} className="h-5 w-16 rounded-full" /></td>
                        <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                                <SkeletonBlock isDark={isDark} className="h-7 w-7 rounded-lg" />
                                <SkeletonBlock isDark={isDark} className="h-7 w-7 rounded-lg" />
                            </div>
                        </td>
                    </tr>
                ))}
            </>
        );
    }

    return (
        <div aria-busy="true" aria-label="Loading users" className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, idx) => (
                <div
                    key={idx}
                    className={`rounded-2xl border p-3.5 space-y-3 liquid-glass-card ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                >
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <SkeletonBlock isDark={isDark} className="h-10 w-10 rounded-full shrink-0" />
                            <div className="space-y-1.5 min-w-0">
                                <SkeletonBlock isDark={isDark} className="h-4 w-36" />
                                <SkeletonBlock isDark={isDark} className="h-3 w-44" />
                            </div>
                        </div>
                        <SkeletonBlock isDark={isDark} className="h-5 w-16 rounded-full shrink-0" />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-700/30">
                        <SkeletonBlock isDark={isDark} className="h-5 w-24 rounded-md" />
                        <div className="flex items-center gap-1.5">
                            <SkeletonBlock isDark={isDark} className="h-7 w-16 rounded-lg" />
                            <SkeletonBlock isDark={isDark} className="h-7 w-7 rounded-lg" />
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}

export function AuditTrailSkeleton({ isDark = true }) {
    return (
        <div
            aria-busy="true"
            aria-label="Loading audit trail"
            className={`rounded-2xl border p-4 space-y-3 ${
                isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white/90'
            }`}
        >
            {Array.from({ length: 6 }).map((_, idx) => (
                <div
                    key={idx}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        isDark ? 'border-slate-800/80 bg-slate-950/50' : 'border-slate-200/80 bg-slate-50/70'
                    }`}
                >
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <SkeletonBlock isDark={isDark} className="h-3.5 w-24" />
                        <SkeletonBlock isDark={isDark} className="h-5 w-28 rounded-md" />
                        <SkeletonBlock isDark={isDark} className="h-5 w-20 rounded-full" />
                    </div>
                    <div className="flex items-center gap-2 flex-1 sm:justify-end">
                        <SkeletonBlock isDark={isDark} className="h-3.5 w-48 sm:w-64" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function BotLogsSkeleton() {
    const widths = ['w-4/5', 'w-11/12', 'w-3/4', 'w-5/6', 'w-2/3', 'w-10/12'];
    return (
        <div aria-busy="true" aria-label="Loading bot logs" className="space-y-1.5 py-1">
            {widths.map((w, idx) => (
                <div
                    key={idx}
                    aria-hidden="true"
                    className={`h-3 rounded bg-slate-800/90 animate-pulse ${w}`}
                />
            ))}
        </div>
    );
}

export function AdminBotCardSkeleton({ isDark = true }) {
    return (
        <div
            aria-busy="true"
            aria-label="Loading bot status card"
            className="rounded-2xl border-2 p-6 sm:p-8 shadow-lg space-y-5 relative overflow-hidden liquid-glass-card liquid-glass-tint-emerald"
        >
            <div className={`flex items-center justify-between gap-4 pb-4 border-b flex-wrap ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="flex items-center gap-3 flex-1 min-w-0">
                    <SkeletonBlock isDark={isDark} className="w-10 h-10 rounded-xl shrink-0" />
                    <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                            <SkeletonBlock isDark={isDark} className="h-5 w-56 max-w-full" />
                            <SkeletonBlock isDark={isDark} className="h-4 w-20 rounded-full" />
                        </div>
                        <SkeletonBlock isDark={isDark} className="h-3 w-72 max-w-full" />
                    </div>
                </div>
                <SkeletonBlock isDark={isDark} className="h-6 w-36 rounded-full shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border space-y-2 liquid-glass-subtle">
                    <SkeletonBlock isDark={isDark} className="h-3 w-28" />
                    <SkeletonBlock isDark={isDark} className="h-6 w-40" />
                    <SkeletonBlock isDark={isDark} className="h-2.5 w-full" />
                </div>
                <div className="p-3.5 rounded-xl border flex flex-col justify-center space-y-2 liquid-glass-subtle">
                    <SkeletonBlock isDark={isDark} className="h-3 w-28" />
                    <div className="flex items-center gap-2">
                        <SkeletonBlock isDark={isDark} className="h-8 flex-1 rounded-xl" />
                        <SkeletonBlock isDark={isDark} className="h-8 w-28 rounded-xl" />
                    </div>
                </div>
            </div>

            <div className={`border-t pt-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <SkeletonBlock isDark={isDark} className="h-3 w-5/6" />
            </div>
        </div>
    );
}
