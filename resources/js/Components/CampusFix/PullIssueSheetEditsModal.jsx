import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import { router } from '@inertiajs/react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/Components/UI/Dialog';
import {
    FileSpreadsheet,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    ArrowRight,
    Loader2,
    CheckSquare,
    Square,
    DownloadCloud,
    ShieldCheck,
    Calendar,
    RotateCcw,
    Lock,
} from 'lucide-react';

export function PullIssueSheetEditsModal({
    open,
    onOpenChange,
    year,
    availableYears = [],
    onYearChange,
    isDark = false,
    lang = 'id',
    onApplied,
}) {
    const isEn = lang === 'en';
    const [activeYear, setActiveYear] = useState(() => (year ? Number(year) : new Date().getFullYear()));
    const [loading, setLoading] = useState(false);
    const [applying, setApplying] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [items, setItems] = useState([]);
    const [warnings, setWarnings] = useState([]);
    const [headerErrors, setHeaderErrors] = useState([]);
    const [scannedRows, setScannedRows] = useState(0);
    const [matchedIssues, setMatchedIssues] = useState(0);
    const [selectedIds, setSelectedIds] = useState([]);
    const [previewHash, setPreviewHash] = useState('');
    const previewAbortRef = useRef(null);

    useEffect(() => {
        if (open && year) {
            setActiveYear(Number(year));
        }
    }, [open, year]);

    useEffect(() => {
        if (!open && previewAbortRef.current) {
            previewAbortRef.current.abort();
            previewAbortRef.current = null;
        }
        return () => {
            if (previewAbortRef.current) {
                previewAbortRef.current.abort();
                previewAbortRef.current = null;
            }
        };
    }, [open]);

    const yearOptions = useMemo(() => {
        const set = new Set();
        (availableYears || []).forEach((y) => {
            const n = Number(y);
            if (Number.isInteger(n) && n >= 2020 && n <= 2100) {
                set.add(n);
            }
        });
        if (activeYear) set.add(Number(activeYear));
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, activeYear]);

    const runPreviewScan = useCallback(async (targetYear = activeYear, options = {}) => {
        const { preserveError = false } = options;
        if (!targetYear) return;
        if (previewAbortRef.current) {
            previewAbortRef.current.abort();
        }
        const controller = new AbortController();
        previewAbortRef.current = controller;

        setLoading(true);
        if (!preserveError) setErrorMsg('');
        setSuccessMsg('');
        setItems([]);
        setWarnings([]);
        setHeaderErrors([]);
        setSelectedIds([]);
        setPreviewHash('');
        try {
            const res = await axios.post(
                '/lapangan/spreadsheets/pull-edits',
                {
                    year: Number(targetYear),
                    dry_run: true,
                },
                { signal: controller.signal }
            );
            if (controller.signal.aborted) return;
            if (res.data?.success) {
                const foundItems = Array.isArray(res.data.items) ? res.data.items : [];
                setItems(foundItems);
                setWarnings(Array.isArray(res.data.warnings) ? res.data.warnings : []);
                setHeaderErrors(Array.isArray(res.data.header_errors) ? res.data.header_errors : []);
                setScannedRows(Number(res.data.scanned_rows ?? 0));
                setMatchedIssues(Number(res.data.matched_issues ?? 0));
                setSelectedIds(foundItems.map((it) => it.issue_id));
                setPreviewHash(typeof res.data.preview_hash === 'string' ? res.data.preview_hash : '');
            } else {
                setErrorMsg(
                    res.data?.message ||
                        (isEn
                            ? 'Failed scanning Google Spreadsheet.'
                            : 'Gagal memindai perubahan di Google Spreadsheet.')
                );
            }
        } catch (err) {
            if (err?.code === 'ERR_CANCELED' || axios.isCancel?.(err)) {
                return;
            }
            console.error('[PullIssueSheetEditsModal] Dry-run preview failed:', err);
            setErrorMsg(
                err?.response?.data?.message ||
                    (isEn
                        ? 'Failed reading Google Spreadsheet.'
                        : 'Gagal membaca Google Spreadsheet.')
            );
        } finally {
            if (previewAbortRef.current === controller) {
                previewAbortRef.current = null;
                setLoading(false);
            }
        }
    }, [activeYear, isEn]);

    useEffect(() => {
        if (open && activeYear) {
            runPreviewScan(activeYear);
        }
    }, [open, activeYear, runPreviewScan]);

    const handleYearSelect = (e) => {
        const nextYear = Number(e.target.value);
        if (!Number.isInteger(nextYear) || nextYear === activeYear) return;
        setActiveYear(nextYear);
        onYearChange?.(nextYear);
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === items.length) {
            setSelectedIds([]);
        } else {
            setSelectedIds(items.map((it) => it.issue_id));
        }
    };

    const toggleItem = (issueId) => {
        setSelectedIds((prev) =>
            prev.includes(issueId) ? prev.filter((id) => id !== issueId) : [...prev, issueId]
        );
    };

    const handleApply = async () => {
        if (!activeYear || selectedIds.length === 0) return;
        setApplying(true);
        setErrorMsg('');
        setSuccessMsg('');
        try {
            const res = await axios.post('/lapangan/spreadsheets/pull-edits', {
                year: Number(activeYear),
                dry_run: false,
                issue_ids: selectedIds,
                expected_preview_hash: previewHash || undefined,
            });
            if (res.data?.success) {
                const msg =
                    res.data.message ||
                    (isEn
                        ? `Applied ${res.data.updated_count ?? 0} issue updates from Google Sheet.`
                        : `Berhasil menerapkan ${res.data.updated_count ?? 0} perubahan isu dari Google Sheet.`);
                setSuccessMsg(msg);
                setWarnings(Array.isArray(res.data.warnings) ? res.data.warnings : []);
                setHeaderErrors(Array.isArray(res.data.header_errors) ? res.data.header_errors : []);
                setItems([]);
                setSelectedIds([]);
                setPreviewHash('');
                onApplied?.(res.data);
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(
                        new CustomEvent('telunas:sheet-drift-updated', {
                            detail: { force: false, year: Number(activeYear) },
                        })
                    );
                }
                router.reload({ only: ['issues'], preserveScroll: true });
            } else {
                setErrorMsg(
                    res.data?.message ||
                        (isEn
                            ? 'Failed applying spreadsheet edits.'
                            : 'Gagal menerapkan perubahan dari Google Sheet.')
                );
            }
        } catch (err) {
            if (err?.response?.status === 409 && err?.response?.data?.stale_preview) {
                setErrorMsg(
                    isEn
                        ? 'The Google Sheet changed since your last preview. The preview is being refreshed — please review and apply again.'
                        : 'Data di Google Sheet telah berubah sejak pratinjau terakhir. Pratinjau sedang dipindai ulang — silakan tinjau kembali sebelum menerapkan.'
                );
                await runPreviewScan(activeYear, { preserveError: true });
                return;
            }
            console.error('[PullIssueSheetEditsModal] Apply edits failed:', err);
            setErrorMsg(
                err?.response?.data?.message ||
                    (isEn
                        ? 'Failed applying spreadsheet edits.'
                        : 'Gagal menerapkan perubahan dari Google Sheet.')
            );
        } finally {
            setApplying(false);
        }
    };

    const allSelected = items.length > 0 && selectedIds.length === items.length;
    const selectedItems = useMemo(
        () => items.filter((it) => selectedIds.includes(it.issue_id)),
        [items, selectedIds]
    );
    const selectedAllowedCount = useMemo(
        () => selectedItems.filter((it) => Object.keys(it.changes || {}).length > 0).length,
        [selectedItems]
    );
    const selectedLockedCount = useMemo(
        () => selectedItems.filter((it) => Object.keys(it.locked_changes || {}).length > 0).length,
        [selectedItems]
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={`max-w-3xl w-[95vw] max-h-[88vh] flex flex-col p-0 overflow-hidden rounded-2xl border shadow-2xl liquid-glass-modal ${
                    isDark
                        ? 'liquid-glass-dark bg-slate-900 border-slate-700 text-slate-100'
                        : 'liquid-glass-light bg-white border-slate-200 text-slate-900'
                }`}
            >
                {/* Header */}
                <DialogHeader
                    className={`px-5 pr-12 py-4 border-b shrink-0 ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}
                >
                    <div className="flex items-start gap-3">
                        <div
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                                isDark
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                        >
                            <DownloadCloud className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <DialogTitle
                                    className={`text-base sm:text-lg font-bold ${
                                        isDark ? 'text-white' : 'text-slate-900'
                                    }`}
                                >
                                    {isEn ? 'Pull Safe Edits from Issues Sheet' : 'Tarik Edit dari Sheet Isu'}
                                </DialogTitle>
                                <label
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold transition-colors ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-600 text-emerald-300'
                                            : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                    }`}
                                >
                                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                                    <select
                                        value={activeYear}
                                        onChange={handleYearSelect}
                                        disabled={loading || applying}
                                        aria-label={isEn ? 'Select Spreadsheet Year' : 'Pilih Tahun Spreadsheet'}
                                        className={`bg-transparent border-0 p-0 pr-5 text-xs font-bold font-mono focus:ring-0 focus:outline-none cursor-pointer disabled:opacity-60 ${
                                            isDark ? 'text-emerald-300' : 'text-emerald-800'
                                        }`}
                                    >
                                        {yearOptions.map((y) => (
                                            <option
                                                key={y}
                                                value={y}
                                                className={isDark ? 'bg-slate-900 text-slate-100' : 'bg-white text-slate-900'}
                                            >
                                                {y}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            <DialogDescription
                                className={`text-xs mt-0.5 ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                            >
                                {isEn
                                    ? 'Preview text changes from Google Sheet before applying them to the Dashboard and Audit Trail.'
                                    : 'Tinjau pratinjau perubahan teks dari Google Sheet sebelum diterapkan ke Dashboard & Audit Trail.'}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                {/* Policy Pill */}
                <div
                    className={`px-5 py-2.5 border-b flex items-start gap-2 text-[11px] shrink-0 ${
                        isDark
                            ? 'bg-sky-950/30 border-slate-800 text-sky-200'
                            : 'bg-sky-50 border-slate-200 text-sky-900'
                    }`}
                >
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-500" />
                    <p className="leading-relaxed">
                        {isEn ? (
                            <>
                                <strong>Option 1 (Whitelist + Auto-Restore):</strong> Only{' '}
                                <strong>Title, Description, Location, Pending Reason,</strong> and{' '}
                                <strong>Resolution Note</strong> will be pulled into the Dashboard.
                                Any edits to locked columns (<strong>Status, Department, Timestamps,
                                Workers, Active/Deleted,</strong> etc.) will be automatically{' '}
                                <strong>restored in Google Sheet</strong> to match the Dashboard.
                            </>
                        ) : (
                            <>
                                <strong>Opsi 1 (Whitelist + Auto-Restore):</strong> Kolom teks yang
                                diizinkan (<strong>Judul, Deskripsi, Lokasi, Alasan Pending,
                                Catatan Penyelesaian</strong>) akan masuk ke Dashboard, sedangkan
                                perubahan pada kolom terkunci (<strong>Status, Departemen, Waktu,
                                Pekerja, Aktif/Hapus,</strong> dll.) akan otomatis{' '}
                                <strong>dikembalikan di Google Sheet</strong> sesuai data Dashboard.
                            </>
                        )}
                    </p>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                    {errorMsg && (
                        <div
                            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                isDark
                                    ? 'bg-rose-950/30 border-rose-500/30 text-rose-200'
                                    : 'bg-rose-50 border-rose-200 text-rose-800'
                            }`}
                        >
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    {successMsg && (
                        <div
                            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                                isDark
                                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            }`}
                        >
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                            <div className="space-y-0.5">
                                <p className="font-semibold">{successMsg}</p>
                                <p className="text-[11px] opacity-85">
                                    {isEn
                                        ? 'All applied changes are logged under Admin Panel → Issues Audit & Sheets.'
                                        : 'Seluruh perubahan otomatis tercatat di Panel Admin → Audit & Sheet Isu.'}
                                </p>
                            </div>
                        </div>
                    )}

                    {headerErrors.length > 0 && (
                        <div
                            className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                                isDark
                                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-100'
                                    : 'bg-rose-50 border-rose-300 text-rose-950'
                            }`}
                        >
                            <div className="font-bold flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                                <span>
                                    {isEn
                                        ? `Critical: Shifted/Corrupted Column Headers Detected (${headerErrors.length} tab(s))`
                                        : `Darurat: Struktur Header Kolom (A1:U1) Bergeser/Berubah (${headerErrors.length} tab)`}
                                </span>
                            </div>
                            <p className="text-[11px] opacity-90 leading-relaxed">
                                {isEn
                                    ? 'Affected tabs are skipped automatically to prevent pulling or overwriting misaligned columns. Please fix the column order in Google Sheet or run Full Sync from the Analytics tab.'
                                    : 'Tab yang terdampak otomatis dilewati demi keamanan agar tidak salah baca/timpa kolom. Perbaiki urutan kolom di Google Sheet atau jalankan Full Sync dari tab Analisis.'}
                            </p>
                            <div className="space-y-1.5">
                                {headerErrors.map((he, idx) => (
                                    <div
                                        key={`${he.tab}-${idx}`}
                                        className={`p-2 rounded-lg border text-[11px] space-y-1 ${
                                            isDark
                                                ? 'bg-slate-950/70 border-rose-500/30'
                                                : 'bg-white border-rose-200'
                                        }`}
                                    >
                                        <div className="font-bold">
                                            Tab {he.tab} ({he.mismatch_count || (he.mismatches || []).length}{' '}
                                            {isEn ? 'mismatched column(s)' : 'kolom tidak cocok'})
                                        </div>
                                        <ul className="list-disc pl-5 space-y-0.5 text-[10px] opacity-90">
                                            {(he.mismatches || []).slice(0, 6).map((m, mi) => (
                                                <li key={mi}>
                                                    {isEn ? 'Col' : 'Kolom'}{' '}
                                                    <strong className="font-mono">{m.column}</strong>:{' '}
                                                    {isEn ? 'expected' : 'seharusnya'}{' '}
                                                    <strong>{m.expected}</strong>,{' '}
                                                    {isEn ? 'found' : 'ditemukan'}{' '}
                                                    <strong className="text-rose-500">{m.actual}</strong>
                                                </li>
                                            ))}
                                            {(he.mismatches || []).length > 6 && (
                                                <li>
                                                    {isEn
                                                        ? `...and ${he.mismatches.length - 6} more.`
                                                        : `...dan ${he.mismatches.length - 6} lainnya.`}
                                                </li>
                                            )}
                                        </ul>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {warnings.length > 0 && (
                        <div
                            className={`p-3 rounded-xl border text-[11px] space-y-1 ${
                                isDark
                                    ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                                    : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                        >
                            <div className="font-semibold flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                <span>
                                    {isEn
                                        ? `${warnings.length} row warning(s) skipped safely:`
                                        : `${warnings.length} peringatan baris dilewati dengan aman:`}
                                </span>
                            </div>
                            <ul className="list-disc pl-5 space-y-0.5 opacity-90">
                                {warnings.slice(0, 6).map((w, i) => (
                                    <li key={i}>{w}</li>
                                ))}
                                {warnings.length > 6 && (
                                    <li>
                                        {isEn
                                            ? `...and ${warnings.length - 6} more.`
                                            : `...dan ${warnings.length - 6} lainnya.`}
                                    </li>
                                )}
                            </ul>
                        </div>
                    )}

                    {loading ? (
                        <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                            <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                            <p className={`text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {isEn
                                    ? `Scanning monthly tabs in ${activeYear} Google Sheet...`
                                    : `Memindai tab bulanan di Google Sheet tahun ${activeYear}...`}
                            </p>
                        </div>
                    ) : !errorMsg && !successMsg && items.length === 0 && headerErrors.length === 0 ? (
                        <div
                            className={`py-10 px-4 rounded-2xl border text-center space-y-2 ${
                                isDark
                                    ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                        >
                            <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
                            <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'All Columns Are Already In Sync' : 'Seluruh Kolom Sudah Sinkron'}
                            </p>
                            <p className="text-xs opacity-80">
                                {isEn
                                    ? `Scanned ${scannedRows} rows (${matchedIssues} matched issues). No allowed text edits or locked column changes detected.`
                                    : `Memindai ${scannedRows} baris (${matchedIssues} isu aktif cocok). Tidak ada perbedaan teks maupun perubahan kolom terkunci.`}
                            </p>
                        </div>
                    ) : items.length > 0 ? (
                        <div className="space-y-3">
                            {/* Selection Toolbar */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={toggleSelectAll}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                            : 'bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100'
                                    }`}
                                >
                                    {allSelected ? (
                                        <CheckSquare className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                        <Square className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                        {allSelected
                                            ? isEn
                                                ? 'Deselect All'
                                                : 'Batal Pilih Semua'
                                            : isEn
                                            ? 'Select All'
                                            : 'Pilih Semua'}
                                    </span>
                                </button>
                                <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? `${selectedIds.length} of ${items.length} changed issues selected (${matchedIssues} matched)`
                                        : `${selectedIds.length} dari ${items.length} isu berubah dipilih (${matchedIssues} isu dipindai)`}
                                </span>
                            </div>

                            {/* Diff Cards */}
                            {items.map((item) => {
                                const isChecked = selectedIds.includes(item.issue_id);
                                const changeEntries = Object.entries(item.changes || {});
                                const lockedEntries = Object.entries(item.locked_changes || {});
                                return (
                                    <div
                                        key={item.issue_id}
                                        className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                                            isChecked
                                                ? isDark
                                                    ? lockedEntries.length > 0 && changeEntries.length === 0
                                                        ? 'bg-slate-950 border-amber-500/40'
                                                        : 'bg-slate-950 border-emerald-500/40'
                                                    : lockedEntries.length > 0 && changeEntries.length === 0
                                                    ? 'bg-white border-amber-300 shadow-xs'
                                                    : 'bg-white border-emerald-300 shadow-xs'
                                                : isDark
                                                ? 'bg-slate-950/60 border-slate-800 opacity-75'
                                                : 'bg-slate-50 border-slate-200 opacity-75'
                                        }`}
                                    >
                                        <div
                                            onClick={() => toggleItem(item.issue_id)}
                                            className="flex items-start justify-between gap-2 cursor-pointer select-none"
                                        >
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                {isChecked ? (
                                                    <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                                                ) : (
                                                    <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                                                )}
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-xs font-bold text-emerald-500">
                                                            #{item.issue_code}
                                                        </span>
                                                        <span
                                                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                                                isDark
                                                                    ? 'bg-slate-800 border-slate-700 text-slate-300'
                                                                    : 'bg-slate-100 border-slate-200 text-slate-600'
                                                            }`}
                                                        >
                                                            {item.sheet_tab} • {isEn ? 'Row' : 'Baris'} #{item.row_number}
                                                        </span>
                                                        {changeEntries.length > 0 && (
                                                            <span
                                                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                                                    isDark
                                                                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                                                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                                                }`}
                                                            >
                                                                {isEn
                                                                    ? `Update Dashboard (${changeEntries.length})`
                                                                    : `Update ke Dashboard (${changeEntries.length})`}
                                                            </span>
                                                        )}
                                                        {lockedEntries.length > 0 && (
                                                            <span
                                                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                                                    isDark
                                                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                                                        : 'bg-amber-50 border-amber-300 text-amber-900'
                                                                }`}
                                                            >
                                                                <Lock className="w-2.5 h-2.5 shrink-0" />
                                                                {isEn
                                                                    ? `Restore in Sheet (${lockedEntries.length} locked)`
                                                                    : `Restore di Sheet (${lockedEntries.length} kolom terkunci)`}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p
                                                        className={`text-xs font-semibold truncate mt-0.5 ${
                                                            isDark ? 'text-slate-100' : 'text-slate-900'
                                                        }`}
                                                    >
                                                        {item.title}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {changeEntries.length > 0 && (
                                            <div className="space-y-2 pt-1">
                                                {changeEntries.map(([field, diff]) => (
                                                    <div key={field} className="space-y-1">
                                                        <span
                                                            className={`text-[11px] font-semibold ${
                                                                isDark ? 'text-slate-300' : 'text-slate-700'
                                                            }`}
                                                        >
                                                            {field}
                                                        </span>
                                                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-start gap-2">
                                                            <div
                                                                className={`p-2 rounded-lg border space-y-0.5 ${
                                                                    isDark
                                                                        ? 'bg-rose-950/20 border-rose-500/20 text-rose-100'
                                                                        : 'bg-rose-50 border-rose-200 text-rose-900'
                                                                }`}
                                                            >
                                                                <span
                                                                    className={`block text-[9px] font-bold uppercase tracking-wider ${
                                                                        isDark ? 'text-rose-400/80' : 'text-rose-700'
                                                                    }`}
                                                                >
                                                                    {isEn ? 'Dashboard (Before)' : 'Dashboard (Sebelum)'}
                                                                </span>
                                                                <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed">
                                                                    {diff?.from || (isEn ? '(Empty)' : '(Kosong)')}
                                                                </p>
                                                            </div>
                                                            <div
                                                                className={`flex justify-center pt-2.5 ${
                                                                    isDark ? 'text-emerald-400' : 'text-emerald-600'
                                                                }`}
                                                            >
                                                                <ArrowRight className="w-4 h-4 rotate-90 sm:rotate-0" />
                                                            </div>
                                                            <div
                                                                className={`p-2 rounded-lg border space-y-0.5 ${
                                                                    isDark
                                                                        ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-100'
                                                                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                                                }`}
                                                            >
                                                                <span
                                                                    className={`block text-[9px] font-bold uppercase tracking-wider ${
                                                                        isDark ? 'text-emerald-400/80' : 'text-emerald-700'
                                                                    }`}
                                                                >
                                                                    {isEn ? 'Google Sheet (After)' : 'Google Sheet (Sesudah)'}
                                                                </span>
                                                                <p className="whitespace-pre-wrap break-words text-[11px] font-medium leading-relaxed">
                                                                    {diff?.to || (isEn ? '(Empty)' : '(Kosong)')}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {lockedEntries.length > 0 && (
                                            <div
                                                className={`rounded-lg border p-2.5 space-y-2 ${
                                                    changeEntries.length > 0 ? 'mt-2' : 'mt-1'
                                                } ${
                                                    isDark
                                                        ? 'bg-amber-950/20 border-amber-500/30'
                                                        : 'bg-amber-50/70 border-amber-200'
                                                }`}
                                            >
                                                <div
                                                    className={`flex items-center gap-1.5 text-[11px] font-bold ${
                                                        isDark ? 'text-amber-300' : 'text-amber-900'
                                                    }`}
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                                                    <span>
                                                        {isEn
                                                            ? 'Locked Columns — Will Be Restored in Google Sheet'
                                                            : 'Kolom Terkunci — Akan Dikembalikan di Google Sheet'}
                                                    </span>
                                                </div>
                                                <div className="space-y-2">
                                                    {lockedEntries.map(([colName, diff]) => (
                                                        <div key={colName} className="space-y-1">
                                                            <span
                                                                className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                                                                    isDark ? 'text-amber-200' : 'text-amber-900'
                                                                }`}
                                                            >
                                                                <Lock className="w-3 h-3 opacity-75 shrink-0" />
                                                                {colName}
                                                            </span>
                                                            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-start gap-2">
                                                                <div
                                                                    className={`p-2 rounded-lg border space-y-0.5 ${
                                                                        isDark
                                                                            ? 'bg-rose-950/25 border-rose-500/25 text-rose-100'
                                                                            : 'bg-rose-50 border-rose-200 text-rose-900'
                                                                    }`}
                                                                >
                                                                    <span
                                                                        className={`block text-[9px] font-bold uppercase tracking-wider ${
                                                                            isDark ? 'text-rose-400/90' : 'text-rose-700'
                                                                        }`}
                                                                    >
                                                                        {isEn
                                                                            ? 'Changed in Sheet (Not Allowed)'
                                                                            : 'Diubah di Sheet (Tidak Diizinkan)'}
                                                                    </span>
                                                                    <p className="whitespace-pre-wrap break-words text-[11px] line-through opacity-90 leading-relaxed">
                                                                        {diff?.sheet || (isEn ? '(Empty)' : '(Kosong)')}
                                                                    </p>
                                                                </div>
                                                                <div
                                                                    className={`flex justify-center pt-2.5 ${
                                                                        isDark ? 'text-amber-400' : 'text-amber-600'
                                                                    }`}
                                                                >
                                                                    <ArrowRight className="w-4 h-4 rotate-90 sm:rotate-0" />
                                                                </div>
                                                                <div
                                                                    className={`p-2 rounded-lg border space-y-0.5 ${
                                                                        isDark
                                                                            ? 'bg-sky-950/25 border-sky-500/30 text-sky-100'
                                                                            : 'bg-sky-50 border-sky-200 text-sky-900'
                                                                    }`}
                                                                >
                                                                    <span
                                                                        className={`block text-[9px] font-bold uppercase tracking-wider ${
                                                                            isDark ? 'text-sky-400/90' : 'text-sky-700'
                                                                        }`}
                                                                    >
                                                                        {isEn
                                                                            ? 'Restored (Dashboard Value)'
                                                                            : 'Dikembalikan (Data Dashboard)'}
                                                                    </span>
                                                                    <p className="whitespace-pre-wrap break-words text-[11px] font-medium leading-relaxed">
                                                                        {diff?.restore_to || (isEn ? '(Empty)' : '(Kosong)')}
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}
                </div>

                {/* Footer */}
                <DialogFooter
                    className={`px-5 py-3.5 border-t flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0 ${
                        isDark
                            ? 'border-slate-800 bg-slate-950/60'
                            : 'border-slate-200 bg-slate-50/90'
                    }`}
                >
                    <button
                        type="button"
                        onClick={() => runPreviewScan(activeYear)}
                        disabled={loading || applying}
                        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                            isDark
                                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                        }`}
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        <span>{isEn ? 'Rescan Sheet' : 'Pindai Ulang'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onOpenChange?.(false)}
                            disabled={applying}
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                    : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                            }`}
                        >
                            {isEn ? 'Close' : 'Tutup'}
                        </button>

                        {items.length > 0 && (
                            <button
                                type="button"
                                onClick={handleApply}
                                disabled={applying || loading || selectedIds.length === 0}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                            >
                                {applying ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                )}
                                <span>
                                    {applying
                                        ? isEn
                                            ? 'Processing...'
                                            : 'Memproses...'
                                        : selectedAllowedCount > 0 && selectedLockedCount > 0
                                        ? isEn
                                            ? `Apply & Restore (${selectedIds.length})`
                                            : `Terapkan & Restore (${selectedIds.length} Baris)`
                                        : selectedLockedCount > 0
                                        ? isEn
                                            ? `Restore ${selectedIds.length} Sheet Row(s)`
                                            : `Restore ${selectedIds.length} Baris di Sheet`
                                        : isEn
                                        ? `Apply ${selectedIds.length} Change(s)`
                                        : `Terapkan ${selectedIds.length} Perubahan`}
                                </span>
                            </button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default PullIssueSheetEditsModal;
