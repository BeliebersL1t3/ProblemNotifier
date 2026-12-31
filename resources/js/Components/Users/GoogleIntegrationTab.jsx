import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import {
    KeyRound,
    Copy,
    Check,
    RefreshCw,
    Upload,
    AlertTriangle,
    CheckCircle2,
    XCircle,
    Eye,
    ExternalLink,
    RotateCcw,
    FileSpreadsheet,
    Loader2,
    ShieldCheck,
    HelpCircle,
    ChevronDown,
    ChevronUp,
    Edit3,
    Save,
} from 'lucide-react';
import { SystemHealthBar } from './SystemHealthBar';
import { WhatsAppRoutingSection } from './WhatsAppRoutingSection';

function formatWibDateTime(iso, isEn) {
    if (!iso) return isEn ? 'Never' : 'Belum pernah';
    try {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso);
        return (
            d.toLocaleString(isEn ? 'en-US' : 'id-ID', {
                timeZone: 'Asia/Jakarta',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            }) + ' WIB'
        );
    } catch (err) {
        console.warn('[GoogleIntegrationTab] Date format error:', err);
        return String(iso);
    }
}

export function GoogleIntegrationTab({ isDark, lang, showToast, onIssuesCountChange }) {
    const isEn = lang !== 'id';
    const fileInputRef = useRef(null);

    const [loading, setLoading] = useState(true);
    const [checking, setChecking] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [credentials, setCredentials] = useState(null);
    const [report, setReport] = useState(null);
    const [overview, setOverview] = useState(null);

    // Inline Audit Sheet URL Switcher (#2)
    const [editingAuditSheet, setEditingAuditSheet] = useState(false);
    const [auditSheetInput, setAuditSheetInput] = useState('');
    const [savingAuditSheet, setSavingAuditSheet] = useState(false);

    const [copied, setCopied] = useState(false);
    const [showReplacePanel, setShowReplacePanel] = useState(false);
    const [inputMode, setInputMode] = useState('file'); // 'file' | 'paste'
    const [selectedFile, setSelectedFile] = useState(null);
    const [rawFileText, setRawFileText] = useState('');
    const [pastedJson, setPastedJson] = useState('');
    const [saving, setSaving] = useState(false);
    const [rollingBack, setRollingBack] = useState(false);
    const [formError, setFormError] = useState('');

    // Keep latest callbacks/locale in refs so mount effects and handlers never re-fire on parent re-renders
    const showToastRef = useRef(showToast);
    const onIssuesCountChangeRef = useRef(onIssuesCountChange);
    const isEnRef = useRef(isEn);
    showToastRef.current = showToast;
    onIssuesCountChangeRef.current = onIssuesCountChange;
    isEnRef.current = isEn;

    const syncCountToParent = useCallback((nextReport, nextOverview = null) => {
        const cb = onIssuesCountChangeRef.current;
        if (!cb) return;
        const ov = nextOverview;
        if (ov && Number.isFinite(Number(ov.attention_count))) {
            cb(Number(ov.attention_count));
            return;
        }
        const count = Number(nextReport?.summary?.needs_attention ?? 0);
        cb(Number.isFinite(count) ? count : 0);
    }, []);

    const runPermissionCheck = useCallback(
        async (silent = false) => {
            const en = isEnRef.current;
            setChecking(true);
            setLoadError('');
            try {
                const res = await axios.post('/api/google-integration/check-sheets');
                if (res.data?.success) {
                    setCredentials(res.data.credentials || null);
                    setReport(res.data.access_report || null);
                    syncCountToParent(res.data.access_report);
                    if (!silent) {
                        const att = Number(res.data.access_report?.summary?.needs_attention ?? 0);
                        if (att > 0) {
                            showToastRef.current?.(
                                en
                                    ? `${att} spreadsheet(s) still need Editor permission.`
                                    : `${att} spreadsheet masih belum memiliki izin Editor.`,
                                true
                            );
                        } else {
                            showToastRef.current?.(
                                en
                                    ? 'All connected spreadsheets have Editor access!'
                                    : 'Semua spreadsheet terhubung sudah memiliki izin Editor!'
                            );
                        }
                    }
                } else {
                    setLoadError(res.data?.message || (en ? 'Failed checking sheets.' : 'Gagal memeriksa izin sheet.'));
                }
            } catch (err) {
                console.error('[GoogleIntegrationTab] Check sheets failed:', err);
                const msg =
                    err.response?.data?.message ||
                    (en ? 'Failed checking spreadsheet permissions.' : 'Gagal memeriksa izin akses spreadsheet.');
                setLoadError(msg);
                if (!silent) showToastRef.current?.(msg, true);
            } finally {
                setChecking(false);
                setLoading(false);
            }
        },
        [syncCountToParent]
    );

    useEffect(() => {
        let active = true;
        const loadInitial = async () => {
            const en = isEnRef.current;
            setLoading(true);
            setLoadError('');
            try {
                const res = await axios.get('/api/system-integration/overview');
                if (!active) return;
                if (res.data?.success) {
                    setOverview(res.data);
                    setCredentials(res.data.google_sheets?.credentials || null);
                    const cachedReport = res.data.google_sheets?.access_report || null;
                    if (cachedReport) {
                        setReport(cachedReport);
                        syncCountToParent(cachedReport, res.data);
                        setLoading(false);
                    } else {
                        // First visit with empty cache — automatically run live permission check
                        await runPermissionCheck(true);
                    }
                } else {
                    setLoadError(res.data?.message || (en ? 'Failed loading status.' : 'Gagal memuat status.'));
                    setLoading(false);
                }
            } catch (err) {
                if (!active) return;
                console.error('[GoogleIntegrationTab] Initial load failed:', err);
                setLoadError(
                    err.response?.data?.message ||
                        (en ? 'Failed loading system integration status.' : 'Gagal memuat status integrasi sistem.')
                );
                setLoading(false);
            }
        };
        loadInitial();
        return () => {
            active = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleSaveAuditSheet = async (e) => {
        e.preventDefault();
        const trimmed = auditSheetInput.trim();
        if (!trimmed) {
            showToastRef.current?.(isEnRef.current ? 'Enter a valid Google Sheet URL or ID.' : 'Masukkan URL atau ID Google Sheet yang valid.', true);
            return;
        }
        setSavingAuditSheet(true);
        try {
            const res = await axios.post('/api/system-integration/audit-sheet', { url: trimmed });
            if (res.data?.success) {
                setCredentials(res.data.credentials || null);
                setReport(res.data.access_report || null);
                syncCountToParent(res.data.access_report);
                setOverview((prev) =>
                    prev
                        ? {
                              ...prev,
                              google_sheets: {
                                  ...prev.google_sheets,
                                  credentials: res.data.credentials || prev.google_sheets?.credentials,
                                  access_report: res.data.access_report || prev.google_sheets?.access_report,
                                  audit_source: res.data.audit_source || 'admin_panel',
                              },
                          }
                        : prev
                );
                setEditingAuditSheet(false);
                setAuditSheetInput('');
                showToastRef.current?.(res.data.message);
            }
        } catch (err) {
            console.error('[GoogleIntegrationTab] Save audit sheet failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed updating Audit Sheet link.' : 'Gagal memperbarui link Audit Sheet.'),
                true
            );
        } finally {
            setSavingAuditSheet(false);
        }
    };

    const handleCopyEmail = async () => {
        const email = credentials?.client_email;
        if (!email) return;
        try {
            await navigator.clipboard.writeText(email);
            setCopied(true);
            showToast?.(isEn ? 'Service Account email copied!' : 'Email Service Account berhasil disalin!');
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('[GoogleIntegrationTab] Clipboard copy failed:', err);
            showToast?.(isEn ? 'Failed to copy email.' : 'Gagal menyalin email.', true);
        }
    };

    const handleFilePicked = (e) => {
        const file = e.target.files?.[0] || null;
        setFormError('');
        setSelectedFile(file);
        setRawFileText('');
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            setRawFileText(typeof reader.result === 'string' ? reader.result : '');
        };
        reader.onerror = () => {
            setFormError(isEn ? 'Failed reading selected JSON file.' : 'Gagal membaca file JSON yang dipilih.');
        };
        reader.readAsText(file);
    };

    // Safe client-side JSON preview (never prints private_key)
    const candidatePreview = useMemo(() => {
        const source = inputMode === 'file' ? rawFileText : pastedJson;
        if (!source || !source.trim()) return null;
        try {
            const parsed = JSON.parse(source);
            if (!parsed || typeof parsed !== 'object') {
                return { valid: false, message: isEn ? 'JSON must be an object.' : 'Format JSON harus berupa objek.' };
            }
            if (parsed.type !== 'service_account') {
                return {
                    valid: false,
                    message: isEn
                        ? 'Key "type" must be "service_account".'
                        : 'Kolom "type" harus bernilai "service_account".',
                };
            }
            if (!parsed.client_email || !String(parsed.client_email).includes('@')) {
                return {
                    valid: false,
                    message: isEn ? 'Missing valid "client_email".' : 'Kolom "client_email" tidak valid atau kosong.',
                };
            }
            if (!parsed.project_id) {
                return {
                    valid: false,
                    message: isEn ? 'Missing "project_id".' : 'Kolom "project_id" tidak ditemukan.',
                };
            }
            if (
                !parsed.private_key ||
                !String(parsed.private_key).includes('BEGIN PRIVATE KEY') ||
                !String(parsed.private_key).includes('END PRIVATE KEY')
            ) {
                return {
                    valid: false,
                    message: isEn
                        ? 'Missing or incomplete "private_key".'
                        : 'Kolom "private_key" kosong atau tidak lengkap.',
                };
            }
            return {
                valid: true,
                client_email: String(parsed.client_email),
                project_id: String(parsed.project_id),
            };
        } catch {
            return {
                valid: false,
                message: isEn ? 'Invalid JSON syntax.' : 'Sintaks JSON tidak valid.',
            };
        }
    }, [inputMode, rawFileText, pastedJson, isEn]);

    const handleSaveCredentials = async (e) => {
        e.preventDefault();
        setFormError('');

        if (inputMode === 'file' && !selectedFile) {
            setFormError(isEn ? 'Select a Service Account .json file first.' : 'Pilih file .json Service Account terlebih dahulu.');
            return;
        }
        if (inputMode === 'paste' && !pastedJson.trim()) {
            setFormError(isEn ? 'Paste the Service Account JSON content first.' : 'Tempel isi JSON Service Account terlebih dahulu.');
            return;
        }
        if (candidatePreview && !candidatePreview.valid) {
            setFormError(candidatePreview.message);
            return;
        }

        setSaving(true);
        try {
            let res;
            if (inputMode === 'file' && selectedFile) {
                const formData = new FormData();
                formData.append('credentials_file', selectedFile);
                res = await axios.post('/api/google-integration/credentials', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
            } else {
                res = await axios.post('/api/google-integration/credentials', {
                    credentials_json: pastedJson,
                });
            }

            if (res.data?.success) {
                setCredentials(res.data.credentials || null);
                setReport(res.data.access_report || null);
                syncCountToParent(res.data.access_report);
                setShowReplacePanel(false);
                setSelectedFile(null);
                setRawFileText('');
                setPastedJson('');
                if (fileInputRef.current) fileInputRef.current.value = '';
                showToast?.(res.data.message, Number(res.data.access_report?.summary?.needs_attention ?? 0) > 0);
            } else {
                setFormError(res.data?.message || (isEn ? 'Failed updating credentials.' : 'Gagal memperbarui kredensial.'));
            }
        } catch (err) {
            console.error('[GoogleIntegrationTab] Save credentials failed:', err);
            setFormError(
                err.response?.data?.message ||
                    (isEn ? 'Failed updating Google credentials.' : 'Gagal memperbarui kredensial Google.')
            );
        } finally {
            setSaving(false);
        }
    };

    const handleRollback = async () => {
        if (!credentials?.has_backup) return;
        const ok = window.confirm(
            isEn
                ? `Restore previous Service Account (${credentials.backup_email}) and re-check all spreadsheets?`
                : `Kembalikan Service Account sebelumnya (${credentials.backup_email}) dan cek ulang semua spreadsheet?`
        );
        if (!ok) return;

        setRollingBack(true);
        try {
            const res = await axios.post('/api/google-integration/credentials/rollback');
            if (res.data?.success) {
                setCredentials(res.data.credentials || null);
                setReport(res.data.access_report || null);
                syncCountToParent(res.data.access_report);
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Rollback failed.' : 'Gagal mengembalikan kredensial.'), true);
            }
        } catch (err) {
            console.error('[GoogleIntegrationTab] Rollback failed:', err);
            showToast?.(
                err.response?.data?.message || (isEn ? 'Rollback failed.' : 'Gagal mengembalikan kredensial.'),
                true
            );
        } finally {
            setRollingBack(false);
        }
    };

    const summary = report?.summary || {
        total: 0,
        editable: 0,
        read_only: 0,
        denied: 0,
        not_found: 0,
        unconfigured: 0,
        error: 0,
        needs_attention: 0,
    };
    const sheetsList = Array.isArray(report?.sheets) ? report.sheets : [];

    const renderStatusBadge = (status) => {
        switch (status) {
            case 'editable':
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDark
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                    >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Editable (Editor)' : 'Bisa Edit (Editor)'}</span>
                    </span>
                );
            case 'read_only':
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDark
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                    >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Read-Only (Viewer)' : 'Hanya Baca (Viewer)'}</span>
                    </span>
                );
            case 'denied':
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDark
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                    >
                        <XCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Not Allowed (403)' : 'Belum Diizinkan (403)'}</span>
                    </span>
                );
            case 'not_found':
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDark
                                ? 'bg-slate-700/60 text-slate-200 border-slate-600'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                    >
                        <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Not Found (404)' : 'Tidak Ditemukan (404)'}</span>
                    </span>
                );
            case 'unconfigured':
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                            isDark
                                ? 'bg-slate-800/80 text-slate-400 border-slate-700'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                    >
                        <span>{isEn ? 'Not Configured' : 'Belum Diatur'}</span>
                    </span>
                );
            default:
                return (
                    <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            isDark
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                    >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Check Failed' : 'Gagal Cek'}</span>
                    </span>
                );
        }
    };

    if (loading) {
        return (
            <div className="rounded-2xl border p-12 flex flex-col items-center justify-center gap-3 liquid-glass-card">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isEn
                        ? 'Checking Google Service Account & spreadsheet permissions...'
                        : 'Memeriksa akun Service Account & izin edit semua spreadsheet...'}
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* #4: System Health & Scheduler Heartbeat Bar */}
            <SystemHealthBar overview={overview} googleReport={report} isDark={isDark} isEn={isEn} />

            {/* Active Service Account Card */}
            <div className="rounded-2xl border p-4 sm:p-5 space-y-4 liquid-glass-card">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <KeyRound className="h-4 w-4 text-emerald-500 shrink-0" />
                            <h2 className={`text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Google Sheets Service Account' : 'Akun Bot Google Sheets (Service Account)'}
                            </h2>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    credentials?.sync_enabled
                                        ? isDark
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : isDark
                                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                            >
                                {credentials?.sync_enabled
                                    ? isEn
                                        ? 'Sync Enabled'
                                        : 'Sync Aktif'
                                    : isEn
                                        ? 'Sync Disabled (.env)'
                                        : 'Sync Nonaktif (.env)'}
                            </span>
                        </div>
                        <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Every connected Google Sheet must be shared as Editor with the email below. Replace it anytime by uploading a new Service Account JSON key from Google Cloud.'
                                : 'Setiap Google Sheet yang terhubung wajib di-Share sebagai Editor ke email di bawah ini. Anda dapat menggantinya kapan saja dengan mengunggah file kunci JSON Service Account baru dari Google Cloud.'}
                        </p>

                        {/* Email Box + Copy */}
                        <div
                            className={`flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl border ${
                                isDark ? 'bg-slate-950/70 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                            }`}
                        >
                            <div className="min-w-0 flex-1">
                                <div className={`text-[10px] font-semibold uppercase tracking-wider mb-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn ? 'Active Editor Email' : 'Email Pengedit Aktif'}
                                </div>
                                <div className={`text-xs sm:text-sm font-mono font-semibold break-all ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                                    {credentials?.valid
                                        ? credentials.client_email
                                        : isEn
                                            ? 'No valid Service Account JSON configured'
                                            : 'Belum ada file JSON Service Account yang valid'}
                                </div>
                            </div>
                            {credentials?.client_email && (
                                <button
                                    type="button"
                                    onClick={handleCopyEmail}
                                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer shrink-0"
                                >
                                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                    <span>{copied ? (isEn ? 'Copied!' : 'Disalin!') : isEn ? 'Copy Email' : 'Salin Email'}</span>
                                </button>
                            )}
                        </div>

                        {/* Safe Metadata Chips */}
                        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {credentials?.project_id && (
                                <span>
                                    Project: <strong className="font-mono">{credentials.project_id}</strong>
                                </span>
                            )}
                            {credentials?.credentials_path && (
                                <span>
                                    File: <strong className="font-mono">{credentials.credentials_path}</strong>
                                </span>
                            )}
                            <span>
                                {isEn ? 'Updated:' : 'Diperbarui:'}{' '}
                                <strong>{formatWibDateTime(credentials?.updated_at, isEn)}</strong>
                            </span>
                        </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => runPermissionCheck(false)}
                            disabled={checking}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                                isDark
                                    ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300'
                                    : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-800'
                            }`}
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                            <span>{checking ? (isEn ? 'Checking...' : 'Memeriksa...') : isEn ? 'Recheck All Sheets' : 'Cek Izin Semua Sheet'}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setFormError('');
                                setShowReplacePanel((prev) => !prev);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                                showReplacePanel
                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                    : isDark
                                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                                        : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                            }`}
                        >
                            <Upload className="h-3.5 w-3.5" />
                            <span>{isEn ? 'Change JSON Key' : 'Ganti Kunci JSON'}</span>
                            {showReplacePanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>

                        {credentials?.has_backup && (
                            <button
                                type="button"
                                onClick={handleRollback}
                                disabled={rollingBack}
                                title={
                                    isEn
                                        ? `Restore ${credentials.backup_email}`
                                        : `Kembalikan ke ${credentials.backup_email}`
                                }
                                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                                    isDark
                                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                }`}
                            >
                                {rollingBack ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                <span>{isEn ? 'Restore Backup' : 'Kembalikan Backup'}</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Expandable Replace Service Account JSON Panel (Option 1) */}
                {showReplacePanel && (
                    <form
                        onSubmit={handleSaveCredentials}
                        className={`pt-4 border-t space-y-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h3 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                    {isEn ? 'Replace Service Account JSON Key' : 'Ganti File Kunci JSON Service Account'}
                                </h3>
                                <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? 'Validated with Google OAuth before saving. Your current key is automatically backed up and private keys are never stored in audit logs.'
                                        : 'Otomatis diverifikasi ke Google OAuth sebelum disimpan. Kunci lama otomatis di-backup dan private key tidak pernah dicatat di Audit Log.'}
                                </p>
                            </div>

                            <div className={`inline-flex rounded-xl border p-0.5 self-start ${isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-200'}`}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInputMode('file');
                                        setFormError('');
                                    }}
                                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                        inputMode === 'file' ? 'bg-emerald-600 text-white keep-white' : isDark ? 'text-slate-300' : 'text-slate-600'
                                    }`}
                                >
                                    {isEn ? 'Upload .json' : 'Upload .json'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setInputMode('paste');
                                        setFormError('');
                                    }}
                                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                        inputMode === 'paste' ? 'bg-emerald-600 text-white keep-white' : isDark ? 'text-slate-300' : 'text-slate-600'
                                    }`}
                                >
                                    {isEn ? 'Paste JSON' : 'Tempel JSON'}
                                </button>
                            </div>
                        </div>

                        {inputMode === 'file' ? (
                            <div
                                className={`rounded-xl border-2 border-dashed p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                    isDark ? 'border-slate-700 bg-slate-950/50' : 'border-slate-300 bg-slate-50/70'
                                }`}
                            >
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept=".json,application/json"
                                    onChange={handleFilePicked}
                                    className="text-xs file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer"
                                />
                                {selectedFile && (
                                    <span className={`text-[11px] font-mono ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                        {selectedFile.name} ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                                    </span>
                                )}
                            </div>
                        ) : (
                            <textarea
                                rows={6}
                                value={pastedJson}
                                onChange={(e) => {
                                    setFormError('');
                                    setPastedJson(e.target.value);
                                }}
                                placeholder={'{\n  "type": "service_account",\n  "project_id": "...",\n  "client_email": "...@....iam.gserviceaccount.com",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n..."\n}'}
                                className={`w-full rounded-xl border p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                    isDark ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-600' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                }`}
                            />
                        )}

                        {candidatePreview && (
                            <div
                                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                    candidatePreview.valid
                                        ? isDark
                                            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                        : isDark
                                            ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                                            : 'bg-rose-50 border-rose-200 text-rose-700'
                                }`}
                            >
                                {candidatePreview.valid ? (
                                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                                ) : (
                                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                )}
                                {candidatePreview.valid ? (
                                    <div className="min-w-0">
                                        <p className="font-semibold">
                                            {isEn ? 'Valid Service Account JSON detected:' : 'Format JSON Service Account valid:'}
                                        </p>
                                        <p className="font-mono text-[11px] break-all mt-0.5">
                                            {candidatePreview.client_email} <span className="opacity-70">({candidatePreview.project_id})</span>
                                        </p>
                                    </div>
                                ) : (
                                    <span>{candidatePreview.message}</span>
                                )}
                            </div>
                        )}

                        {formError && (
                            <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs flex items-start gap-2">
                                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                <span>{formError}</span>
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowReplacePanel(false);
                                    setFormError('');
                                }}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                                    isDark ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                            <button
                                type="submit"
                                disabled={saving || (candidatePreview && !candidatePreview.valid)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-50"
                            >
                                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                <span>
                                    {saving
                                        ? isEn
                                            ? 'Verifying & Checking Sheets...'
                                            : 'Memverifikasi & Cek Sheet...'
                                        : isEn
                                            ? 'Verify, Save & Check Sheets'
                                            : 'Verifikasi, Simpan & Cek Sheet'}
                                </span>
                            </button>
                        </div>
                    </form>
                )}
            </div>

            {loadError && (
                <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{loadError}</span>
                </div>
            )}

            {/* Dynamic Permission Alert Banner */}
            {report && summary.needs_attention > 0 && (
                <div
                    className={`rounded-2xl border p-4 sm:p-5 space-y-2.5 ${
                        isDark
                            ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                            : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                        <div className="space-y-1 min-w-0">
                            <h3 className="text-sm font-bold">
                                {isEn
                                    ? `${summary.needs_attention} spreadsheet(s) still do NOT grant Editor access`
                                    : `${summary.needs_attention} spreadsheet belum memberikan izin Editor`}
                            </h3>
                            <p className="text-xs leading-relaxed opacity-90">
                                {isEn
                                    ? 'Follow these quick steps for every flagged sheet below:'
                                    : 'Ikuti 4 langkah singkat ini pada setiap sheet yang bertanda merah / kuning di bawah:'}
                            </p>
                            <ol className="text-xs list-decimal list-inside space-y-0.5 pt-1 opacity-95">
                                <li>{isEn ? 'Click "Copy Email" above.' : 'Klik "Salin Email" di atas.'}</li>
                                <li>{isEn ? 'Click "Open Sheet" on the flagged row.' : 'Klik "Buka Sheet" pada baris yang bermasalah.'}</li>
                                <li>{isEn ? 'Click Share → add the email as Editor (keep General access Restricted).' : 'Klik Bagikan (Share) → tambahkan email sebagai Editor (biarkan akses umum Dibatasi/Restricted).'}</li>
                                <li>{isEn ? 'Return here and click "Recheck All Sheets".' : 'Kembali ke sini lalu klik "Cek Izin Semua Sheet".'}</li>
                            </ol>
                        </div>
                    </div>
                </div>
            )}

            {report && summary.total > 0 && summary.needs_attention === 0 && (
                <div
                    className={`rounded-2xl border p-4 flex items-center gap-3 ${
                        isDark
                            ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-200'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    }`}
                >
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
                    <div className="text-xs sm:text-sm font-medium">
                        {isEn
                            ? `All ${summary.editable} connected spreadsheet(s) have active Editor access for this Service Account.`
                            : `Seluruh ${summary.editable} spreadsheet yang terhubung sudah memiliki izin Editor aktif.`}
                    </div>
                </div>
            )}

            {/* Connected Spreadsheets Permission Matrix */}
            <div className="rounded-2xl border overflow-hidden liquid-glass-card">
                <div className={`px-4 sm:px-5 py-3.5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div className="flex items-center gap-2">
                        <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
                        <h3 className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {isEn ? 'Connected Spreadsheets Permission Check' : 'Pengecekan Izin Semua Spreadsheet'}
                        </h3>
                        <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-nums ${
                                isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
                            }`}
                        >
                            {summary.editable}/{summary.total} {isEn ? 'Editor' : 'Siap'}
                        </span>
                    </div>
                    {report?.checked_at && (
                        <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn ? 'Last checked:' : 'Terakhir dicek:'} {formatWibDateTime(report.checked_at, isEn)}
                        </span>
                    )}
                </div>

                {sheetsList.length === 0 ? (
                    <div className={`p-8 text-center text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isEn ? 'No spreadsheet check data yet.' : 'Belum ada data hasil pengecekan spreadsheet.'}
                    </div>
                ) : (
                    <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-200/80'}`}>
                        {sheetsList.map((sheet) => {
                            const isIssueRow = sheet.status !== 'editable' && sheet.status !== 'unconfigured';
                            return (
                                <div
                                    key={sheet.key}
                                    className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                                        isIssueRow
                                            ? isDark
                                                ? 'bg-rose-950/15'
                                                : 'bg-rose-50/40'
                                            : ''
                                    }`}
                                >
                                    <div className="space-y-1 min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                {isEn ? sheet.label_en : sheet.label}
                                            </span>
                                            {sheet.is_default && (
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'}`}>
                                                    {isEn ? 'Primary' : 'Utama'}
                                                </span>
                                            )}
                                            {renderStatusBadge(sheet.status)}
                                        </div>

                                        <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {sheet.live_title && (
                                                <span>
                                                    {isEn ? 'Sheet Title:' : 'Judul File:'} <strong>{sheet.live_title}</strong>
                                                </span>
                                            )}
                                            {sheet.spreadsheet_id ? (
                                                <span className="font-mono break-all opacity-80">ID: {sheet.spreadsheet_id}</span>
                                            ) : (
                                                <span className="italic">{isEn ? 'No Spreadsheet ID set' : 'ID Spreadsheet belum diisi'}</span>
                                            )}
                                        </div>

                                        <p
                                            className={`text-xs ${
                                                sheet.status === 'editable'
                                                    ? isDark
                                                        ? 'text-emerald-400/90'
                                                        : 'text-emerald-700'
                                                    : sheet.status === 'read_only'
                                                        ? isDark
                                                            ? 'text-amber-300'
                                                            : 'text-amber-800'
                                                        : sheet.status === 'unconfigured'
                                                            ? isDark
                                                                ? 'text-slate-500'
                                                                : 'text-slate-400'
                                                            : isDark
                                                                ? 'text-rose-300'
                                                                : 'text-rose-700'
                                            }`}
                                        >
                                            {sheet.message}
                                        </p>
                                    </div>

                                        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                                            {sheet.key === 'audit_trail' && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setAuditSheetInput(sheet.url || sheet.spreadsheet_id || '');
                                                        setEditingAuditSheet((prev) => !prev);
                                                    }}
                                                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                                                        isDark
                                                            ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-200'
                                                            : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                                    }`}
                                                >
                                                    <Edit3 className="h-3.5 w-3.5" />
                                                    <span>{isEn ? 'Change Link' : 'Ubah Link'}</span>
                                                </button>
                                            )}

                                            {sheet.url && (
                                                <a
                                                    href={sheet.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border ${
                                                        isIssueRow
                                                            ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white keep-white'
                                                            : isDark
                                                                ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-200'
                                                                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                                    }`}
                                                >
                                                    <ExternalLink className="h-3.5 w-3.5" />
                                                    <span>{isEn ? 'Open Sheet' : 'Buka Sheet'}</span>
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {/* Inline Audit Sheet URL Switcher Form (#2) */}
                    {editingAuditSheet && (
                        <form
                            onSubmit={handleSaveAuditSheet}
                            className={`p-4 sm:px-5 border-t space-y-2.5 ${isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50/80'}`}
                        >
                            <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Update Audit Trail Google Sheet URL / ID' : 'Ubah URL / ID Google Sheet Audit Trail'}
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                    type="text"
                                    value={auditSheetInput}
                                    onChange={(e) => setAuditSheetInput(e.target.value)}
                                    placeholder="https://docs.google.com/spreadsheets/d/1.../edit"
                                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                        isDark ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-600' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                    }`}
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setEditingAuditSheet(false)}
                                        className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                                            isDark ? 'bg-slate-900 border-slate-700 text-slate-300' : 'bg-white border-slate-300 text-slate-700'
                                        }`}
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={savingAuditSheet}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-50"
                                    >
                                        {savingAuditSheet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                        <span>{isEn ? 'Save & Check' : 'Simpan & Cek'}</span>
                                    </button>
                                </div>
                            </div>
                        </form>
                    )}
                </div>

                {/* #1 & #3: WhatsApp Group Mapping + 3-Hour SLA Escalation Numbers */}
                <WhatsAppRoutingSection
                    initialWaGroups={overview?.wa_groups}
                    initialEscalation={overview?.escalation}
                    isDark={isDark}
                    isEn={isEn}
                    showToast={showToast}
                    onStateChanged={(patch) => {
                        setOverview((prev) => {
                            if (!prev) return prev;
                            const nextWa = patch.wa_groups || prev.wa_groups;
                            const nextEsc = patch.escalation || prev.escalation;
                            const nextAttention =
                                Number(report?.summary?.needs_attention ?? 0) +
                                Number(nextWa?.unmapped_count ?? 0) +
                                (Number(prev.wa_outbox?.failed ?? 0) > 0 ? 1 : 0);
                            const nextOv = { ...prev, wa_groups: nextWa, escalation: nextEsc, attention_count: nextAttention };
                            syncCountToParent(report, nextOv);
                            return nextOv;
                        });
                    }}
                />
            </div>
        );
    }

export default GoogleIntegrationTab;
