import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import axios from 'axios';
import {
    AlertOctagon,
    ShieldAlert,
    FileSpreadsheet,
    RefreshCw,
    X,
    ExternalLink,
} from 'lucide-react';

const PullIssueSheetEditsModal = lazy(() =>
    import('@/Components/CampusFix/PullIssueSheetEditsModal').then((m) => ({
        default: m.PullIssueSheetEditsModal,
    }))
);

const DISMISS_STORAGE_KEY = 'telunas_dismissed_sheet_drift_fp';
const MEMORY_CACHE_TTL_MS = 60 * 1000;

let sharedDriftCache = {
    data: null,
    fetchedAt: 0,
};
let inFlightDriftPromise = null;

async function fetchDriftStatusShared(forceRefresh = false) {
    const now = Date.now();
    if (!forceRefresh && sharedDriftCache.data && now - sharedDriftCache.fetchedAt < MEMORY_CACHE_TTL_MS) {
        return sharedDriftCache.data;
    }
    if (!forceRefresh && inFlightDriftPromise) {
        return inFlightDriftPromise;
    }

    const req = axios
        .get('/lapangan/spreadsheets/drift-status', {
            params: forceRefresh ? { refresh: 1 } : {},
        })
        .then((res) => {
            if (res.data?.success) {
                sharedDriftCache = { data: res.data, fetchedAt: Date.now() };
                return res.data;
            }
            return null;
        })
        .catch((err) => {
            console.error('[SheetDriftBanner] Failed checking sheet drift status:', err);
            return null;
        })
        .finally(() => {
            inFlightDriftPromise = null;
        });

    if (!forceRefresh) {
        inFlightDriftPromise = req;
    }
    return req;
}

export function SheetDriftBanner({ isDark = false, lang = 'id' }) {
    const isEn = lang === 'en';
    const [drift, setDrift] = useState(() => sharedDriftCache.data);
    const [refreshing, setRefreshing] = useState(false);
    const [dismissedFp, setDismissedFp] = useState(() => {
        try {
            return typeof window !== 'undefined'
                ? window.sessionStorage.getItem(DISMISS_STORAGE_KEY) || ''
                : '';
        } catch (err) {
            console.warn('[SheetDriftBanner] Unable to read sessionStorage:', err);
            return '';
        }
    });

    const [pullModalOpen, setPullModalOpen] = useState(false);
    const [pullModalYear, setPullModalYear] = useState(new Date().getFullYear());

    const loadDrift = useCallback(async (force = false) => {
        if (force) setRefreshing(true);
        try {
            const data = await fetchDriftStatusShared(force);
            if (data) {
                setDrift(data);
            }
        } finally {
            if (force) setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadDrift(false);

        const handleDriftUpdated = (event) => {
            sharedDriftCache = { data: null, fetchedAt: 0 };
            loadDrift(Boolean(event?.detail?.force));
        };
        window.addEventListener('telunas:sheet-drift-updated', handleDriftUpdated);
        return () => window.removeEventListener('telunas:sheet-drift-updated', handleDriftUpdated);
    }, [loadDrift]);

    // Auto-open PullIssueSheetEditsModal when arriving from a WA or Bell link (?open_sheet_pull=1&sheet_year=YYYY)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('open_sheet_pull') !== '1') return;

        const yearParam = Number(params.get('sheet_year'));
        if (Number.isInteger(yearParam) && yearParam >= 2020 && yearParam <= 2100) {
            setPullModalYear(yearParam);
        }
        setPullModalOpen(true);

        params.delete('open_sheet_pull');
        params.delete('sheet_year');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash || ''}`;
        window.history.replaceState({}, '', nextUrl);
    }, []);

    const handleDismiss = () => {
        const fp = drift?.fingerprint || '';
        setDismissedFp(fp);
        try {
            if (typeof window !== 'undefined' && fp) {
                window.sessionStorage.setItem(DISMISS_STORAGE_KEY, fp);
            }
        } catch (err) {
            console.warn('[SheetDriftBanner] Unable to persist dismiss fingerprint:', err);
        }
    };

    const handleOpenReview = (targetYear) => {
        const fallbackYear =
            Array.isArray(drift?.affected_years) && drift.affected_years.length > 0
                ? Number(drift.affected_years[0])
                : new Date().getFullYear();
        setPullModalYear(Number(targetYear) || fallbackYear);
        setPullModalOpen(true);
    };

    const hasDrift = Boolean(drift?.has_drift);
    const isDismissed = Boolean(drift?.fingerprint && dismissedFp === drift.fingerprint);
    const severity = drift?.severity || 'info';
    const affectedYearsData = Array.isArray(drift?.years)
        ? drift.years.filter((y) => y?.has_drift)
        : [];
    const availableYears = Array.isArray(drift?.connected_years) ? drift.connected_years : [];

    const palette =
        severity === 'critical'
            ? isDark
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : 'bg-rose-50 border-rose-300 text-rose-950'
            : severity === 'warning'
            ? isDark
                ? 'bg-amber-950/90 border-amber-500/50 text-amber-100'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            : isDark
            ? 'bg-sky-950/90 border-sky-500/40 text-sky-100'
            : 'bg-sky-50 border-sky-300 text-sky-950';

    const IconComponent =
        severity === 'critical'
            ? AlertOctagon
            : severity === 'warning'
            ? ShieldAlert
            : FileSpreadsheet;

    const iconColor =
        severity === 'critical'
            ? 'text-rose-500'
            : severity === 'warning'
            ? 'text-amber-500'
            : 'text-sky-500';

    const titleText =
        severity === 'critical'
            ? isEn
                ? 'Critical: Google Sheet column headers shifted!'
                : 'Darurat: Struktur header kolom Google Sheet bergeser!'
            : severity === 'warning'
            ? isEn
                ? 'Warning: Locked columns were edited in Google Sheet'
                : 'Peringatan: Kolom terkunci diubah di Google Sheet'
            : isEn
            ? 'Info: Unpulled safe text edits waiting in Google Sheet'
            : 'Info: Ada edit teks di Google Sheet yang belum ditarik';

    return (
        <>
            {hasDrift && !isDismissed && (
                <div className="w-full px-3 sm:px-4 pt-2 print:hidden">
                    <div
                        className={`max-w-[1600px] mx-auto rounded-xl border px-3.5 py-2.5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-2.5 ${palette}`}
                    >
                        <div className="flex items-start gap-2.5 min-w-0">
                            <IconComponent className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
                            <div className="min-w-0 space-y-1">
                                <p className="text-xs font-bold leading-snug">{titleText}</p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    {affectedYearsData.map((yr) => {
                                        const parts = [];
                                        if (yr.header_error_count > 0) {
                                            parts.push(
                                                isEn
                                                    ? `${yr.header_error_count} shifted header tab(s)`
                                                    : `${yr.header_error_count} tab header bergeser`
                                            );
                                        }
                                        if (yr.locked_restore_count > 0) {
                                            parts.push(
                                                isEn
                                                    ? `${yr.locked_restore_count} locked row(s)`
                                                    : `${yr.locked_restore_count} kolom terkunci`
                                            );
                                        }
                                        if (yr.allowed_changed_count > 0) {
                                            parts.push(
                                                isEn
                                                    ? `${yr.allowed_changed_count} text edit(s)`
                                                    : `${yr.allowed_changed_count} edit teks`
                                            );
                                        }
                                        return (
                                            <button
                                                key={yr.year}
                                                type="button"
                                                onClick={() => handleOpenReview(yr.year)}
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold transition-colors cursor-pointer ${
                                                    isDark
                                                        ? 'bg-slate-900/70 border-white/20 hover:bg-slate-800 text-white'
                                                        : 'bg-white/90 border-slate-300 hover:bg-white text-slate-900'
                                                }`}
                                            >
                                                <span className="font-mono font-bold">{yr.year}</span>
                                                <span className="opacity-80">• {parts.join(', ')}</span>
                                            </button>
                                        );
                                    })}
                                    {severity === 'critical' && (
                                        <span className="text-[10px] opacity-85">
                                            {isEn
                                                ? 'Shifted tabs are skipped safely — inspect the Sheet or run Full Sync.'
                                                : 'Tab bergeser dilewati demi keamanan — periksa Sheet atau jalankan Full Sync.'}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => handleOpenReview(affectedYearsData[0]?.year)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-xs transition-colors cursor-pointer ${
                                    severity === 'critical'
                                        ? 'bg-rose-600 hover:bg-rose-500 text-white keep-white'
                                        : severity === 'warning'
                                        ? 'bg-amber-600 hover:bg-amber-500 text-white keep-white'
                                        : 'bg-emerald-600 hover:bg-emerald-500 text-white keep-white'
                                }`}
                            >
                                <ExternalLink className="w-3 h-3" />
                                <span>
                                    {isEn ? 'Review & Pull/Restore' : 'Tinjau & Tarik/Restore'}
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() => loadDrift(true)}
                                disabled={refreshing}
                                title={isEn ? 'Rescan all connected Sheets' : 'Pindai ulang semua Sheet'}
                                className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                                    isDark
                                        ? 'bg-slate-900/60 border-white/15 hover:bg-slate-800 text-slate-200'
                                        : 'bg-white/80 border-slate-300 hover:bg-white text-slate-700'
                                }`}
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                            </button>
                            <button
                                type="button"
                                onClick={handleDismiss}
                                title={isEn ? 'Dismiss for this session' : 'Tutup sementara sesi ini'}
                                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    isDark
                                        ? 'bg-slate-900/60 border-white/15 hover:bg-slate-800 text-slate-200'
                                        : 'bg-white/80 border-slate-300 hover:bg-white text-slate-700'
                                }`}
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {pullModalOpen && (
                <Suspense fallback={null}>
                    <PullIssueSheetEditsModal
                        open={pullModalOpen}
                        onOpenChange={setPullModalOpen}
                        year={pullModalYear}
                        availableYears={availableYears}
                        onYearChange={(y) => setPullModalYear(y)}
                        isDark={isDark}
                        lang={lang}
                    />
                </Suspense>
            )}
        </>
    );
}

export default SheetDriftBanner;
