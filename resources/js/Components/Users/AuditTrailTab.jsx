import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import axios from 'axios';
import { 
    Shield, Clock, User, AlertCircle, RefreshCw, ChevronRight, Eye, 
    Activity, FileSpreadsheet, ExternalLink, CheckCircle2, Search, Filter, 
    Calendar, KeyRound, ShieldAlert, Sliders, ArrowUpRight, ArrowDownRight,
    Database, Layers, MessageSquare, Building2, Tag, RotateCcw, Settings,
    DownloadCloud
} from 'lucide-react';
import { extractDifferences } from './AuditDiffViewer';
import { AuditDetailModal } from './AuditDetailModal';
import { useLanguage } from '@/context/LanguageContext';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { AuditTrailSkeleton } from '@/Components/CampusFix/SkeletonUI';

const YearlySpreadsheetManagerModal = lazy(() =>
    import('@/Components/CampusFix/YearlySpreadsheetManagerModal').then((m) => ({
        default: m.YearlySpreadsheetManagerModal,
    }))
);
const PullIssueSheetEditsModal = lazy(() =>
    import('@/Components/CampusFix/PullIssueSheetEditsModal').then((m) => ({
        default: m.PullIssueSheetEditsModal,
    }))
);

const ISSUE_ACTIONS = [
    'ISSUE_UPDATED',
    'ISSUE_REOPENED',
    'ISSUE_DELETED',
    'ISSUE_DELETE_REQUESTED',
    'ISSUE_DELETE_REQUEST_REJECTED',
];

const ISSUE_SCOPE_ACTIONS = [
    ...ISSUE_ACTIONS,
    'SPREADSHEET_CONNECTED',
    'SHEETS_FULL_SYNC',
];

export function AuditTrailTab({ mode = 'general' }) {
    const isIssuesMode = mode === 'issues';
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    const { isDark } = useLeanTheme();
    const [logs, setLogs] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [selectedLogId, setSelectedLogId] = useState(null);
    const [syncingSheet, setSyncingSheet] = useState(false);
    const [syncNotice, setSyncNotice] = useState(null);
    const [spreadsheetUrl, setSpreadsheetUrl] = useState('');

    // Filters
    const [searchQuery, setSearchQuery] = useState('');
    const [actionFilter, setActionFilter] = useState('all');
    const [timeFilter, setTimeFilter] = useState('all'); // 'today' | 'week' | 'month' | '6months' | 'year' | 'custom' | 'all'
    const [customDateFrom, setCustomDateFrom] = useState('');
    const [customDateTo, setCustomDateTo] = useState('');

    // Yearly Issues Spreadsheet Controls (moved here into Admin Panel)
    const [yearlySpreadsheets, setYearlySpreadsheets] = useState({});
    const [botEmail, setBotEmail] = useState('');
    const [selectedIssueYear, setSelectedIssueYear] = useState(() => String(new Date().getFullYear()));
    const [isManageSheetsOpen, setIsManageSheetsOpen] = useState(false);
    const [manageSheetsInitialYear, setManageSheetsInitialYear] = useState('2027');
    const [pullSheetYear, setPullSheetYear] = useState(null);
    const fetchAbortRef = useRef(null);

    const fetchIssueSpreadsheets = useCallback(async () => {
        try {
            const res = await axios.get('/lapangan/spreadsheets');
            if (res.data?.success) {
                const sheets = res.data.yearly_spreadsheets || res.data.data || {};
                setYearlySpreadsheets(sheets);
                if (res.data.bot_email) {
                    setBotEmail(res.data.bot_email);
                }
                const years = Object.keys(sheets).sort((a, b) => Number(b) - Number(a));
                if (years.length > 0 && !sheets[selectedIssueYear]) {
                    setSelectedIssueYear(years[0]);
                }
            }
        } catch (err) {
            console.error('[AuditTrailTab] Failed fetching yearly spreadsheets:', err);
        }
    }, [selectedIssueYear]);

    useEffect(() => {
        if (!isIssuesMode) return;
        fetchIssueSpreadsheets();
    }, [isIssuesMode]); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-open Kelola Sheet modal when arriving from deep link (?open_manage_sheets=1&sheet_year=YYYY)
    useEffect(() => {
        if (!isIssuesMode || typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('open_manage_sheets') !== '1') return;
        const yearParam = params.get('sheet_year');
        if (yearParam && /^\d{4}$/.test(yearParam)) {
            setManageSheetsInitialYear(yearParam);
        }
        setIsManageSheetsOpen(true);
        params.delete('open_manage_sheets');
        params.delete('sheet_year');
        const nextQuery = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash || ''}`);
    }, [isIssuesMode]);

    const connectedIssueYears = useMemo(
        () => Object.keys(yearlySpreadsheets || {}).sort((a, b) => Number(b) - Number(a)),
        [yearlySpreadsheets]
    );

    const selectedIssueSheetUrl = useMemo(() => {
        return (
            yearlySpreadsheets?.[selectedIssueYear]?.url ||
            yearlySpreadsheets?.['2026']?.url ||
            (connectedIssueYears.length > 0 ? yearlySpreadsheets?.[connectedIssueYears[0]]?.url : '') ||
            ''
        );
    }, [yearlySpreadsheets, selectedIssueYear, connectedIssueYears]);

    const fetchLogs = useCallback(async (period = timeFilter, dateFrom = customDateFrom, dateTo = customDateTo) => {
        if (fetchAbortRef.current) {
            fetchAbortRef.current.abort();
        }
        const controller = new AbortController();
        fetchAbortRef.current = controller;

        setLoading(true);
        try {
            const params = new URLSearchParams({
                limit: '300',
                period,
                scope: isIssuesMode ? 'issues' : 'general',
            });
            if (period === 'custom') {
                if (dateFrom) params.set('date_from', dateFrom);
                if (dateTo) params.set('date_to', dateTo);
            }
            const res = await axios.get(`/api/user-audit-logs?${params.toString()}`, {
                signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            const data = res.data;
            if (data.success) {
                setLogs(data.data || []);
                setTotalCount(data.total_count || (data.data || []).length);
                if (data.spreadsheet_url) {
                    setSpreadsheetUrl(data.spreadsheet_url);
                }
            }
        } catch (e) {
            if (e?.code === 'ERR_CANCELED' || axios.isCancel?.(e)) {
                return;
            }
            console.error('Failed to fetch audit logs:', e);
        } finally {
            if (fetchAbortRef.current === controller) {
                fetchAbortRef.current = null;
                setLoading(false);
            }
        }
    }, [timeFilter, customDateFrom, customDateTo, isIssuesMode]);

    useEffect(() => {
        if (timeFilter === 'custom' && !customDateFrom && !customDateTo) {
            return;
        }
        fetchLogs(timeFilter, customDateFrom, customDateTo);
    }, [timeFilter, customDateFrom, customDateTo, fetchLogs]);

    useEffect(() => {
        return () => {
            if (fetchAbortRef.current) {
                fetchAbortRef.current.abort();
                fetchAbortRef.current = null;
            }
        };
    }, []);

    const reconcileFromSheet = async (force = false) => {
        try {
            const res = await axios.post('/api/user-audit-logs/reconcile-sheet', { force });
            const data = res.data;
            if (data?.wipe_blocked) {
                setSyncNotice({
                    type: 'error',
                    text:
                        data.message ||
                        (isEn
                            ? 'Mass deletion from Spreadsheet was paused automatically for safety. Use Sync to Sheet to confirm.'
                            : 'Penghapusan massal dari Spreadsheet ditahan otomatis untuk keamanan. Gunakan tombol Sinkronkan ke Sheet untuk mengonfirmasi.'),
                });
                return;
            }
            if ((data?.deleted_count ?? 0) > 0) {
                await fetchLogs(timeFilter);
                setSyncNotice({
                    type: 'success',
                    text:
                        data.message ||
                        (isEn
                            ? `${data.deleted_count} log(s) deleted in Google Audit Spreadsheet were also removed from Web Audit.`
                            : `${data.deleted_count} log yang dihapus di Google Audit Spreadsheet ikut dihapus dari Web Audit.`),
                });
            }
        } catch (err) {
            console.warn('[AuditTrailTab] Background sheet reconciliation failed:', err);
        }
    };

    useEffect(() => {
        if (isIssuesMode) return;
        reconcileFromSheet(false);
    }, [isIssuesMode]);

    const handleSyncAuditSheet = async (allowWipeAll = false) => {
        setSyncingSheet(true);
        setSyncNotice(null);
        try {
            const res = await axios.post('/api/user-audit-logs/sync-sheet', {
                allow_wipe_all: Boolean(allowWipeAll),
            });
            const data = res.data;
            if (data?.success) {
                if (data.spreadsheet_url) {
                    setSpreadsheetUrl(data.spreadsheet_url);
                }
                await fetchLogs(timeFilter);
                setSyncNotice({
                    type: 'success',
                    text:
                        data.message ||
                        (isEn
                            ? `Successfully synced ${data.count ?? 0} audit log(s) to Google Spreadsheet.`
                            : `Berhasil menyinkronkan ${data.count ?? 0} log audit ke Google Spreadsheet.`),
                });
            } else {
                const errText =
                    data?.message ||
                    (isEn
                        ? 'Failed to sync audit logs to Google Spreadsheet.'
                        : 'Gagal menyinkronkan log audit ke Google Spreadsheet.');
                console.error('Failed to sync audit sheet:', errText);
                setSyncNotice({ type: 'error', text: errText });
            }
        } catch (err) {
            if (err.response?.status === 409 && err.response?.data?.wipe_blocked && !allowWipeAll) {
                const countWarn = err.response.data.candidate_count ?? (isEn ? 'all' : 'seluruh');
                const confirmed = window.confirm(
                    isEn
                        ? `SECURITY WARNING:\nThe Google Audit Spreadsheet appears empty, so ${countWarn} audit log(s) on the Web will also be soft-deleted.\n\nProceed to remove all ${countWarn} audit log(s) from the Web?`
                        : `PERINGATAN KEAMANAN:\nSeluruh Google Audit Spreadsheet terlihat kosong, sehingga ${countWarn} log audit di Web akan ikut terhapus (soft-delete).\n\nLanjutkan hapus seluruh ${countWarn} log audit ini dari Web?`
                );
                if (confirmed) {
                    await handleSyncAuditSheet(true);
                    return;
                }
                setSyncNotice({
                    type: 'error',
                    text:
                        err.response.data.message ||
                        (isEn ? 'Mass deletion cancelled.' : 'Penghapusan massal dibatalkan.'),
                });
                return;
            }
            const errText =
                err.response?.data?.message ||
                err.message ||
                (isEn
                    ? 'Failed to sync audit logs to Google Spreadsheet.'
                    : 'Gagal menyinkronkan log audit ke Google Spreadsheet.');
            console.error('Failed to sync audit sheet:', err);
            setSyncNotice({ type: 'error', text: errText });
        } finally {
            setSyncingSheet(false);
        }
    };

    const getIssueUpdateSheetMeta = (log) => {
        const c = log?.changes || {};
        const sourceStr = String(c.source || '');
        const changedFields =
            c.changes && typeof c.changes === 'object' && !Array.isArray(c.changes)
                ? Object.keys(c.changes)
                : [];
        const restoredFields =
            c.restored_locked_columns &&
            typeof c.restored_locked_columns === 'object' &&
            !Array.isArray(c.restored_locked_columns)
                ? Object.keys(c.restored_locked_columns)
                : [];
        const isFromSheet = sourceStr.toLowerCase().includes('google sheet') || restoredFields.length > 0;
        return { sourceStr, changedFields, restoredFields, isFromSheet };
    };

    // Scope logs cleanly between general Admin/User/Config audit and Issues/Sheet audit
    const scopedLogs = useMemo(() => {
        return logs.filter((log) =>
            isIssuesMode
                ? ISSUE_SCOPE_ACTIONS.includes(log.action)
                : !ISSUE_SCOPE_ACTIONS.includes(log.action)
        );
    }, [logs, isIssuesMode]);

    // Filtered logs
    const filteredLogs = useMemo(() => {
        const now = Date.now();
        const startOfToday = new Date().setHours(0, 0, 0, 0);

        return scopedLogs.filter(log => {
            // Time range filter (client-side fallback / local verification)
            if (timeFilter !== 'all' && log.created_at) {
                const logTime = new Date(log.created_at).getTime();
                if (timeFilter === 'today' && logTime < startOfToday) return false;
                if (timeFilter === 'week' && logTime < now - 7 * 24 * 60 * 60 * 1000) return false;
                if (timeFilter === 'month' && logTime < now - 30 * 24 * 60 * 60 * 1000) return false;
                if (timeFilter === '6months' && logTime < now - 182 * 24 * 60 * 60 * 1000) return false;
                if (timeFilter === 'year' && logTime < now - 365 * 24 * 60 * 60 * 1000) return false;
                if (timeFilter === 'custom' && (customDateFrom || customDateTo)) {
                    const ymd = new Intl.DateTimeFormat('en-CA', {
                        timeZone: 'Asia/Jakarta',
                        year: 'numeric',
                        month: '2-digit',
                        day: '2-digit',
                    }).format(new Date(log.created_at));
                    if (customDateFrom && customDateTo) {
                        const minD = customDateFrom <= customDateTo ? customDateFrom : customDateTo;
                        const maxD = customDateFrom <= customDateTo ? customDateTo : customDateFrom;
                        if (ymd < minD || ymd > maxD) return false;
                    } else {
                        const singleD = customDateFrom || customDateTo;
                        if (ymd !== singleD) return false;
                    }
                }
            }

            // Action filter
            if (actionFilter !== 'all') {
                if (isIssuesMode) {
                    const { isFromSheet } = getIssueUpdateSheetMeta(log);
                    if (actionFilter === 'sheet_pull_restore' && !(log.action === 'ISSUE_UPDATED' && isFromSheet)) return false;
                    if (actionFilter === 'issue_edit_dashboard' && !(log.action === 'ISSUE_UPDATED' && !isFromSheet)) return false;
                    if (actionFilter === 'reopen' && log.action !== 'ISSUE_REOPENED') return false;
                    if (actionFilter === 'deletion' && !['ISSUE_DELETED', 'ISSUE_DELETE_REQUESTED', 'ISSUE_DELETE_REQUEST_REJECTED'].includes(log.action)) return false;
                    if (actionFilter === 'sheet_sync' && !['SPREADSHEET_CONNECTED', 'SHEETS_FULL_SYNC'].includes(log.action)) return false;
                } else {
                    const isMixedPassAndProfile = log.action === 'PASSWORD_UPDATED_VIA_SHEET_SYNC'
                        && extractDifferences(log?.changes).some((d) => d.type !== 'password');
                    const isUserUpdatedWithPass = log.action === 'USER_UPDATED'
                        && Boolean(log?.changes?.after?.password_reset);

                    if (actionFilter === 'password' && !['PASSWORD_RESET', 'PASSWORD_SELF_RESET', 'PASSWORD_UPDATED_VIA_SHEET_SYNC'].includes(log.action) && !isUserUpdatedWithPass) return false;
                    if (actionFilter === 'profile_permission' && !['USER_UPDATED', 'USER_UPDATED_VIA_SHEET_SYNC', 'PERMISSIONS_UPDATED', 'BATCH_PERMISSIONS_UPDATED', 'USER_PERMISSIONS_BATCH_UPDATED'].includes(log.action) && !isMixedPassAndProfile) return false;
                    if (actionFilter === 'created' && !['USER_CREATED', 'USER_CREATED_VIA_SHEET_SYNC'].includes(log.action)) return false;
                    if (actionFilter === 'archive' && !['USER_ARCHIVED', 'BATCH_USERS_ARCHIVED'].includes(log.action)) return false;
                    if (actionFilter === 'restore' && !['USER_RESTORED', 'BATCH_USERS_RESTORED'].includes(log.action)) return false;
                    if (actionFilter === 'sheet_sync' && !['PASSWORD_UPDATED_VIA_SHEET_SYNC', 'USER_UPDATED_VIA_SHEET_SYNC', 'USER_CREATED_VIA_SHEET_SYNC', 'BATCH_USERS_SYNCED_FROM_SHEET', 'EMPLOYEES_EXPORTED_TO_SHEET'].includes(log.action)) return false;
                    if (actionFilter === 'config' && !['wa_template_updated', 'wa_template_toggled', 'wa_template_reset', 'wa_templates_reset_all', 'department_created', 'department_updated', 'department_deleted', 'subdivision_added', 'subdivision_renamed', 'subdivision_removed', 'google_credentials_updated', 'google_credentials_rolled_back', 'whatsapp_groups_updated', 'escalation_phones_updated', 'audit_spreadsheet_updated'].includes(log.action)) return false;
                }
            }

            // Search query
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const target = (log.target_user_name || '').toLowerCase();
                const admin = (log.admin_name || '').toLowerCase();
                const ip = (log.ip_address || '').toLowerCase();
                const action = (log.action || '').toLowerCase();
                const issueCode = (log.changes?.issue_code || '').toLowerCase();
                const issueTitle = (log.changes?.title || '').toLowerCase();
                const issueSource = String(log.changes?.source || '').toLowerCase();
                const hasRestoredLocked = Boolean(
                    log.changes?.restored_locked_columns &&
                    typeof log.changes.restored_locked_columns === 'object' &&
                    Object.keys(log.changes.restored_locked_columns).length > 0
                );
                const matchesSheetAlias =
                    (log.action === 'ISSUE_UPDATED' && (issueSource.includes('google sheet') || hasRestoredLocked)) &&
                    (q.includes('sheet') || q.includes('restore') || q.includes('tarik') || q.includes('pulih'));
                if (
                    !target.includes(q) &&
                    !admin.includes(q) &&
                    !ip.includes(q) &&
                    !action.includes(q) &&
                    !issueCode.includes(q) &&
                    !issueTitle.includes(q) &&
                    !issueSource.includes(q) &&
                    !matchesSheetAlias
                ) {
                    return false;
                }
            }

            return true;
        });
    }, [scopedLogs, isIssuesMode, actionFilter, searchQuery, timeFilter, customDateFrom, customDateTo]);

    // Statistics computation
    const stats = useMemo(() => {
        const now = new Date();
        const past24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

        let count24h = 0;
        let countPerms = 0;
        let countPass = 0;
        let countArchive = 0;
        let countSheetPullRestore = 0;
        let countDeletions = 0;
        const adminCounts = {};

        scopedLogs.forEach(log => {
            const createdAt = new Date(log.created_at);
            if (createdAt >= past24h) {
                count24h++;
            }

            if (isIssuesMode) {
                if (log.action === 'ISSUE_UPDATED' && getIssueUpdateSheetMeta(log).isFromSheet) {
                    countSheetPullRestore++;
                }
                if (['ISSUE_DELETED', 'ISSUE_DELETE_REQUESTED', 'ISSUE_DELETE_REQUEST_REJECTED'].includes(log.action)) {
                    countDeletions++;
                }
            } else {
                const isMixedPassProfile = log.action === 'PASSWORD_UPDATED_VIA_SHEET_SYNC'
                    && extractDifferences(log?.changes).some((d) => d.type !== 'password');
                const isWebPasswordReset = log.action === 'USER_UPDATED'
                    && Boolean(log?.changes?.after?.password_reset);

                if (['USER_UPDATED', 'USER_UPDATED_VIA_SHEET_SYNC', 'PERMISSIONS_UPDATED', 'BATCH_PERMISSIONS_UPDATED', 'USER_PERMISSIONS_BATCH_UPDATED'].includes(log.action) || isMixedPassProfile) {
                    countPerms++;
                }
                if (['PASSWORD_RESET', 'PASSWORD_SELF_RESET', 'PASSWORD_UPDATED_VIA_SHEET_SYNC'].includes(log.action) || isWebPasswordReset) {
                    countPass++;
                }
                if (['USER_ARCHIVED', 'BATCH_USERS_ARCHIVED'].includes(log.action)) {
                    countArchive++;
                }
            }

            if (log.admin_name) {
                adminCounts[log.admin_name] = (adminCounts[log.admin_name] || 0) + 1;
            }
        });

        // Find most active admin
        let topAdmin = '-';
        let maxAdminActs = 0;
        Object.entries(adminCounts).forEach(([name, count]) => {
            if (count > maxAdminActs) {
                maxAdminActs = count;
                topAdmin = name;
            }
        });

        return {
            total: scopedLogs.length,
            count24h,
            countPerms,
            countPass,
            countArchive,
            countSheetPullRestore,
            countDeletions,
            topAdmin,
        };
    }, [scopedLogs, isIssuesMode]);

    const getDisplayTargetName = (log) => {
        const raw = (log?.target_user_name || '').trim();
        if (raw && raw !== 'N/A' && raw !== '-') {
            return raw;
        }
        const c = log?.changes || {};
        if (log?.action === 'EMPLOYEES_EXPORTED_TO_SHEET') {
            return c.count !== undefined
                ? isEn
                    ? `All Employees (${c.count} accounts)`
                    : `Seluruh Karyawan (${c.count} akun)`
                : isEn
                    ? 'All Employees (Spreadsheet)'
                    : 'Seluruh Karyawan (Spreadsheet)';
        }
        if (log?.action === 'BATCH_USERS_SYNCED_FROM_SHEET') {
            return isEn ? 'All Employees (Spreadsheet)' : 'Seluruh Karyawan (Spreadsheet)';
        }
        if (c.account_count !== undefined) {
            return isEn ? `${c.account_count} Employee Accounts` : `${c.account_count} Akun Karyawan`;
        }
        return isEn ? 'System / Batch Operation' : 'Operasi Sistem / Massal';
    };

    const renderInlineDiffSummary = (log) => {
        if (!log?.changes) return null;

        // Compact summary pills for batch Sheet Sync / Export logs
        if (log.action === 'BATCH_USERS_SYNCED_FROM_SHEET') {
            const c = log.changes || {};
            const created = c.created_count ?? 0;
            const updated = c.updated_count ?? 0;
            const skipped = c.skipped_count ?? 0;
            const hasSeparatedPass = c.password_updated_count !== undefined || c.new_account_passwords !== undefined;
            const pwUpdated = c.password_updated_count ?? 0;
            const pwNew = c.new_account_passwords ?? 0;
            const hashed = c.hashed_passwords ?? 0;
            const errs = c.errors_count ?? 0;
            const appliedList = Array.isArray(c.applied_changes) ? c.applied_changes : [];
            const previewNames = appliedList.slice(0, 3).map((item) => item?.name).filter(Boolean);
            const extraApplied = Math.max(0, appliedList.length - previewNames.length);
            const hashTooltip = hasSeparatedPass
                ? isEn
                    ? `Total ${hashed} passwords hashed: ${pwUpdated} existing password reset(s) + ${pwNew} new account initial password(s)`
                    : `Total ${hashed} password di-hash: ${pwUpdated} ganti password akun lama + ${pwNew} password awal akun baru`
                : isEn
                    ? `Total ${hashed} passwords hashed`
                    : `Total ${hashed} password di-hash`;

            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {created > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                            {isEn ? 'New' : 'Baru'}: {created}{hasSeparatedPass && pwNew > 0 ? (isEn ? ` (${pwNew} init pass)` : ` (${pwNew} pass awal)`) : ''}
                        </span>
                    )}
                    {updated > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                            {isEn ? 'Updated' : 'Diubah'}: {updated}{hasSeparatedPass && pwUpdated > 0 ? (isEn ? ` (${pwUpdated} pass reset)` : ` (${pwUpdated} ganti pass)`) : ''}
                        </span>
                    )}
                    {hashed > 0 && (
                        <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}
                            title={hashTooltip}
                        >
                            {isEn ? 'Total Hashed' : 'Total Hash'}: {hashed}
                        </span>
                    )}
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {created === 0 && updated === 0 && hashed === 0
                            ? isEn
                                ? `${skipped} matched (no changes)`
                                : `${skipped} data sesuai (tanpa perubahan)`
                            : isEn
                                ? `Unchanged: ${skipped}`
                                : `Tetap: ${skipped}`}
                    </span>
                    {previewNames.length > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/70 text-slate-200 border-slate-700' : 'bg-white text-slate-700 border-slate-200'}`}>
                            {isEn ? 'Accounts' : 'Akun'}: {previewNames.join(', ')}{extraApplied > 0 ? (isEn ? `, +${extraApplied} more` : `, +${extraApplied} lainnya`) : ''}
                        </span>
                    )}
                    {errs > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-700 border-rose-300'}`}>
                            {isEn ? 'Errors' : 'Galat'}: {errs}
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'EMPLOYEES_EXPORTED_TO_SHEET') {
            const count = log.changes?.count;
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${isDark ? 'bg-teal-500/15 text-teal-300 border-teal-500/30' : 'bg-teal-50 text-teal-700 border-teal-200'}`}>
                        {count !== undefined
                            ? isEn
                                ? `${count} record(s) exported to Google Sheet`
                                : `${count} data dikirim ke Google Sheet`
                            : isEn
                                ? 'Data exported to Google Sheet'
                                : 'Data dikirim ke Google Sheet'}
                    </span>
                </div>
            );
        }

        if (log.action === 'ISSUE_UPDATED') {
            const c = log.changes || {};
            const { sourceStr, changedFields, restoredFields, isFromSheet } = getIssueUpdateSheetMeta(log);
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {isFromSheet && sourceStr && (
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
                            <FileSpreadsheet className="h-2.5 w-2.5 shrink-0" />
                            <span>{sourceStr}</span>
                        </span>
                    )}
                    {c.edit_number && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                            Edit #{c.edit_number}
                        </span>
                    )}
                    {changedFields.length > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`} title={changedFields.join(', ')}>
                            {isFromSheet
                                ? (isEn ? 'Pulled text' : 'Teks ditarik')
                                : (isEn ? 'Changed' : 'Diubah')}: {changedFields.join(', ')}
                        </span>
                    )}
                    {restoredFields.length > 0 && (
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border truncate max-w-xs ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-900 border-amber-300'}`} title={restoredFields.join(', ')}>
                            <RotateCcw className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">{isEn ? 'Restored in Sheet' : 'Dipulihkan di Sheet'}: {restoredFields.join(', ')}</span>
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'ISSUE_DELETE_REQUESTED') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.status && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                            Status: {c.status}
                        </span>
                    )}
                    {c.reason && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`} title={c.reason}>
                            {isEn ? 'Reason' : 'Alasan'}: {c.reason}
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'ISSUE_DELETE_REQUEST_REJECTED') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.rejected_requester && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-slate-700/80 text-slate-200 border-slate-600' : 'bg-slate-100 text-slate-700 border-slate-300'}`}>
                            {isEn ? 'Requester' : 'Pemohon'}: {c.rejected_requester}
                        </span>
                    )}
                    {c.rejection_reason && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`} title={c.rejection_reason}>
                            {isEn ? 'Reason' : 'Alasan'}: {c.rejection_reason}
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'ISSUE_DELETED') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.status_at_deletion && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                            Status: {c.status_at_deletion} ({c.age_minutes ?? 0}m)
                        </span>
                    )}
                    {c.deletion_reason && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`} title={c.deletion_reason}>
                            {isEn ? 'Reason' : 'Alasan'}: {c.deletion_reason}
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'ISSUE_REOPENED') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.reopen_count && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                            Reopen #{c.reopen_count}
                        </span>
                    )}
                    {c.reason && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-xs ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`} title={c.reason}>
                            {isEn ? 'Reason' : 'Alasan'}: {c.reason}
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'SPREADSHEET_CONNECTED') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' : 'bg-indigo-50 text-indigo-700 border-indigo-200'}`}>
                        {isEn ? 'Year' : 'Tahun'} {c.year || '-'} {c.spreadsheet_id ? `• ${String(c.spreadsheet_id).slice(0, 12)}...` : ''}
                    </span>
                </div>
            );
        }

        if (log.action === 'SHEETS_FULL_SYNC') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-teal-500/15 text-teal-300 border-teal-500/30' : 'bg-teal-50 text-teal-700 border-teal-200'}`}>
                        {c.total_issues !== undefined && c.total_issues !== null
                            ? `${c.total_issues} ${isEn ? 'tickets synced' : 'tiket disinkronkan'}`
                            : (isEn ? 'Full Sync' : 'Sinkronisasi Penuh')}
                    </span>
                </div>
            );
        }

        if (log.action === 'wa_template_toggled') {
            const t = log.changes?.is_enabled;
            if (t && typeof t === 'object') {
                return (
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                            {t.from} → {t.to}
                        </span>
                    </div>
                );
            }
        }

        if (log.action === 'wa_templates_reset_all') {
            const cnt = log.changes?.reset_count;
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                        {cnt !== undefined ? `${cnt} template direset` : 'Reset ke bawaan'}
                    </span>
                </div>
            );
        }

        if (log.action === 'google_credentials_updated' || log.action === 'google_credentials_rolled_back') {
            const c = log.changes || {};
            const beforeEmail = c.before?.client_email || '(Belum Ada)';
            const afterEmail = c.after?.client_email || '-';
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {beforeEmail} → {afterEmail}
                    </span>
                </div>
            );
        }

        if (log.action === 'department_created') {
            const c = log.changes || {};
            const subCount = Array.isArray(c.subdivisions) ? c.subdivisions.length : 0;
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.short_code && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border font-mono ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                            Kode: {c.short_code}
                        </span>
                    )}
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'}`}>
                        {subCount} subdivisi
                    </span>
                </div>
            );
        }

        if (log.action === 'department_updated') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {c.after?.display_label && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                            {c.after.display_label}
                        </span>
                    )}
                    {Number(c.synced_users || 0) > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                            {c.synced_users} staf disinkronkan
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'subdivision_added' || log.action === 'subdivision_removed') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-slate-800/80 text-slate-200 border-slate-700' : 'bg-slate-100 text-slate-800 border-slate-200'}`}>
                        {c.department || '-'} / {c.subdivision || '-'}
                    </span>
                    {log.action === 'subdivision_removed' && Number(c.affected_users || 0) > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
                            {c.affected_users} staf terdampak
                        </span>
                    )}
                </div>
            );
        }

        if (log.action === 'subdivision_renamed') {
            const c = log.changes || {};
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
                        {c.from || '-'} → {c.to || '-'}
                    </span>
                    {Number(c.synced_users || 0) > 0 && (
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                            {c.synced_users} staf disinkronkan
                        </span>
                    )}
                </div>
            );
        }

        // Highlight newly created Admin accounts immediately
        if (['USER_CREATED', 'USER_CREATED_VIA_SHEET_SYNC'].includes(log.action) && log.changes?.created_user) {
            const createdRole = log.changes.created_user.role;
            const createdDept = log.changes.created_user.department;
            const isAdminNew = createdRole === 'admin';
            return (
                <div className="flex flex-wrap items-center gap-1 mt-1">
                    {log.changes?.row && (
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                            Baris #{log.changes.row}
                        </span>
                    )}
                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                        isAdminNew
                            ? (isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-700 border-rose-300')
                            : (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                    }`}>
                        {isAdminNew && <ShieldAlert className="h-3 w-3 shrink-0" />}
                        <span>Role: {isAdminNew ? 'Administrator' : (createdRole === 'department' ? 'Departemen' : 'Staff')}</span>
                    </span>
                    {createdDept && (
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                            isDark ? 'bg-slate-800/80 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                            Dept: {createdDept}
                        </span>
                    )}
                </div>
            );
        }

        const diffs = extractDifferences(log.changes);
        if (!diffs || diffs.length === 0) return null;

        // Prioritize security-sensitive diffs (role, password, is_active) so they are always visible first
        const priority = (d) => {
            if (d.key === 'role' && d.afterText === 'Administrator') return 0;
            if (d.key === 'role') return 1;
            if (d.type === 'password') return 2;
            if (d.key === 'is_active') return 3;
            return 4;
        };
        const sortedDiffs = [...diffs].sort((a, b) => priority(a) - priority(b));
        const visible = sortedDiffs.slice(0, 3);
        const remaining = sortedDiffs.length - visible.length;

        return (
            <div className="flex flex-wrap items-center gap-1 mt-1">
                {visible.map((d, idx) => {
                    const isAdminPromotion = d.key === 'role' && d.afterText === 'Administrator';
                    const isRoleChange = d.key === 'role';
                    const isPass = d.type === 'password';
                    const isDeactivated = d.key === 'is_active' && d.afterText === 'Nonaktif';

                    let pillClass = isDark
                        ? 'bg-slate-800/80 text-slate-300 border-slate-700'
                        : 'bg-slate-100 text-slate-700 border-slate-200';
                    if (isAdminPromotion) {
                        pillClass = isDark
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-bold'
                            : 'bg-rose-100 text-rose-700 border-rose-300 font-bold';
                    } else if (isRoleChange || isPass || isDeactivated) {
                        pillClass = isDark
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                            : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold';
                    }

                    let text = '';
                    if (d.type === 'password') {
                        text = 'Password Diubah';
                    } else if (d.type === 'permission') {
                        text = `${d.label}: ${d.afterBool ? 'Aktif' : 'Nonaktif'}`;
                    } else {
                        text = `${d.label}: ${d.beforeText} → ${d.afterText}`;
                    }

                    return (
                        <span
                            key={`${d.key || idx}-${idx}`}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border max-w-full truncate ${pillClass}`}
                            title={text}
                        >
                            {isAdminPromotion && <ShieldAlert className="h-3 w-3 shrink-0" />}
                            {isPass && <KeyRound className="h-3 w-3 shrink-0" />}
                            <span className="truncate">{text}</span>
                        </span>
                    );
                })}
                {remaining > 0 && (
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                        isDark ? 'bg-slate-800 text-slate-400 border-slate-700' : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}>
                        +{remaining} lainnya
                    </span>
                )}
            </div>
        );
    };

    const getActionBadge = (log) => {
        const action = log?.action;
        switch (action) {
            case 'USER_CREATED':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>User Baru</span>;
            case 'PASSWORD_RESET':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>Reset Password</span>;
            case 'PASSWORD_SELF_RESET':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>Reset Password Mandiri</span>;
            case 'USER_ARCHIVED':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>Di-Archive (Soft Delete)</span>;
            case 'BATCH_USERS_ARCHIVED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>
                        <span>Hapus Massal (Archive)</span>
                        {log?.changes?.account_count && (
                            <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white keep-white font-semibold tabular-nums text-[9px]">
                                {log.changes.account_count}
                            </span>
                        )}
                    </span>
                );
            case 'USER_RESTORED':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' : 'bg-purple-100 text-purple-800 border-purple-200'}`}>Dipulihkan</span>;
            case 'BATCH_USERS_RESTORED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' : 'bg-purple-100 text-purple-800 border-purple-200'}`}>
                        <span>Pulihkan Massal</span>
                        {log?.changes?.account_count && (
                            <span className="px-1.5 py-0.2 rounded bg-purple-600 text-white keep-white font-semibold tabular-nums text-[9px]">
                                {log.changes.account_count}
                            </span>
                        )}
                    </span>
                );
            case 'BATCH_PERMISSIONS_UPDATED':
            case 'USER_PERMISSIONS_BATCH_UPDATED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <span>Izin Massal</span>
                        {log?.changes?.account_count && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white keep-white font-semibold tabular-nums text-[9px]">
                                {log.changes.account_count} Akun
                            </span>
                        )}
                    </span>
                );
            case 'PERMISSIONS_UPDATED':
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>Izin Diubah</span>;
            case 'USER_UPDATED': {
                const diffs = extractDifferences(log?.changes);
                const hasPerms = diffs.some(d => d.type === 'permission');
                const hasFields = diffs.some(d => d.type === 'field');
                const hasPass = diffs.some(d => d.type === 'password');

                if (hasPass && (hasFields || hasPerms)) {
                    return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>Data &amp; Password</span>;
                }
                if (hasPerms && !hasFields && !hasPass) {
                    return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>Izin Diubah</span>;
                }
                if (hasFields && !hasPerms && !hasPass) {
                    return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>Profil Diperbarui</span>;
                }
                if (hasPass && !hasFields && !hasPerms) {
                    return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>Reset Password</span>;
                }
                if (hasPerms && hasFields) {
                    return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' : 'bg-indigo-100 text-indigo-800 border-indigo-200'}`}>Profil & Izin Diubah</span>;
                }
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>Data Diperbarui</span>;
            }
            case 'PASSWORD_UPDATED_VIA_SHEET_SYNC': {
                const hasOtherFieldChanges = extractDifferences(log?.changes).some((d) => d.type !== 'password');
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-emerald-500" />
                        <span>{hasOtherFieldChanges ? 'Data & Password (Sheet)' : 'Password (Sync Sheet)'}</span>
                    </span>
                );
            }
            case 'USER_UPDATED_VIA_SHEET_SYNC':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-emerald-500" />
                        <span>Data Diperbarui (Sheet)</span>
                    </span>
                );
            case 'USER_CREATED_VIA_SHEET_SYNC':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-emerald-500" />
                        <span>User Baru (Sheet)</span>
                    </span>
                );
            case 'BATCH_USERS_SYNCED_FROM_SHEET': {
                const c = log?.changes || {};
                const hasSeparated = c.password_updated_count !== undefined || c.new_account_passwords !== undefined;
                const pwUpdated = c.password_updated_count ?? 0;
                const pwNew = c.new_account_passwords ?? 0;
                const hashed = c.hashed_passwords ?? 0;

                let passBadgeText = '';
                if (hasSeparated) {
                    if (pwUpdated > 0 && pwNew > 0) {
                        passBadgeText = `${pwUpdated} Ganti + ${pwNew} Baru`;
                    } else if (pwUpdated > 0) {
                        passBadgeText = `${pwUpdated} Ganti Pass`;
                    } else if (pwNew > 0) {
                        passBadgeText = `${pwNew} Pass Baru`;
                    }
                } else if (hashed > 0) {
                    passBadgeText = `${hashed} Hash`;
                }

                const badgeTooltip = hasSeparated
                    ? `Total ${hashed} password di-hash: ${pwUpdated} ganti password akun lama + ${pwNew} password awal akun baru`
                    : `Total ${hashed} password di-hash`;

                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-emerald-500" />
                        <span>Sync Massal Sheet</span>
                        {passBadgeText && (
                            <span
                                className="px-1.5 py-0.2 rounded bg-amber-600 text-white keep-white font-semibold tabular-nums text-[9px]"
                                title={badgeTooltip}
                            >
                                {passBadgeText}
                            </span>
                        )}
                    </span>
                );
            }
            case 'EMPLOYEES_EXPORTED_TO_SHEET':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-teal-500/20 text-teal-300 border-teal-500/40' : 'bg-teal-100 text-teal-800 border-teal-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-teal-500" />
                        <span>Ekspor ke Sheet</span>
                        {log?.changes?.count && (
                            <span className="px-1.5 py-0.2 rounded bg-teal-600 text-white keep-white font-semibold tabular-nums text-[9px]">
                                {log.changes.count}
                            </span>
                        )}
                    </span>
                );
            case 'ISSUE_UPDATED': {
                const { changedFields, restoredFields, isFromSheet } = getIssueUpdateSheetMeta(log);
                if (isFromSheet && changedFields.length > 0 && restoredFields.length > 0) {
                    return (
                        <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-200 border-amber-500/40' : 'bg-amber-100 text-amber-900 border-amber-300'}`}>
                            <FileSpreadsheet className="h-3 w-3 text-amber-500 shrink-0" />
                            <span>{isEn ? 'Pull & Restore Sheet' : 'Tarik & Restore Sheet'}</span>
                        </span>
                    );
                }
                if (isFromSheet && restoredFields.length > 0) {
                    return (
                        <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-900 border-amber-300'}`}>
                            <RotateCcw className="h-3 w-3 text-amber-500 shrink-0" />
                            <span>{isEn ? 'Issue Sheet Restore' : 'Restore Sheet Isu'}</span>
                        </span>
                    );
                }
                if (isFromSheet && changedFields.length > 0) {
                    return (
                        <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                            <FileSpreadsheet className="h-3 w-3 text-emerald-500 shrink-0" />
                            <span>{isEn ? 'Pull Sheet Edits' : 'Tarik Edit Sheet'}</span>
                        </span>
                    );
                }
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <Sliders className="h-3 w-3 text-sky-500 shrink-0" />
                        <span>{isEn ? 'Ticket Updated' : 'Tiket Diperbarui'}</span>
                    </span>
                );
            }
            case 'ISSUE_DELETE_REQUESTED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <AlertCircle className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'Delete Requested' : 'Pengajuan Hapus Tiket'}</span>
                    </span>
                );
            case 'ISSUE_DELETE_REQUEST_REJECTED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-200'}`}>
                        <Shield className="h-3 w-3 text-orange-500" />
                        <span>{isEn ? 'Delete Rejected' : 'Hapus Tiket Ditolak'}</span>
                    </span>
                );
            case 'ISSUE_DELETED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>
                        <ShieldAlert className="h-3 w-3 text-rose-500" />
                        <span>{isEn ? 'Ticket Deleted' : 'Tiket Dihapus'}</span>
                    </span>
                );
            case 'ISSUE_REOPENED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <RefreshCw className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'Ticket Reopened' : 'Tiket Dibuka Kembali'}</span>
                    </span>
                );
            case 'SPREADSHEET_CONNECTED':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-indigo-100 text-indigo-800 border-indigo-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-indigo-500" />
                        <span>{isEn ? 'Sheet Connected' : 'Sheet Dihubungkan'}</span>
                    </span>
                );
            case 'SHEETS_FULL_SYNC':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-teal-500/20 text-teal-300 border-teal-500/40' : 'bg-teal-100 text-teal-800 border-teal-200'}`}>
                        <Database className="h-3 w-3 text-teal-500" />
                        <span>{isEn ? 'Full Sheet Sync' : 'Sync Penuh Sheet'}</span>
                    </span>
                );
            case 'wa_template_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <MessageSquare className="h-3 w-3 text-emerald-500" />
                        <span>{isEn ? 'WA Template Updated' : 'Template WA Diubah'}</span>
                    </span>
                );
            case 'wa_template_toggled':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <MessageSquare className="h-3 w-3 text-sky-500" />
                        <span>{isEn ? 'WA Template Toggled' : 'Toggle Template WA'}</span>
                    </span>
                );
            case 'wa_template_reset':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <MessageSquare className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'WA Template Reset' : 'Template WA Direset'}</span>
                    </span>
                );
            case 'wa_templates_reset_all':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <RefreshCw className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'All WA Templates Reset' : 'Reset Semua Template WA'}</span>
                    </span>
                );
            case 'google_credentials_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <KeyRound className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'Google Key Updated' : 'Kredensial Google Diperbarui'}</span>
                    </span>
                );
            case 'google_credentials_rolled_back':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <RefreshCw className="h-3 w-3 text-sky-500" />
                        <span>{isEn ? 'Google Key Rolled Back' : 'Kredensial Google Dikembalikan'}</span>
                    </span>
                );
            case 'whatsapp_groups_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <MessageSquare className="h-3 w-3 text-emerald-500" />
                        <span>{isEn ? 'WA Groups Mapped' : 'Pemetaan Grup WA'}</span>
                    </span>
                );
            case 'escalation_phones_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-200'}`}>
                        <KeyRound className="h-3 w-3 text-amber-500" />
                        <span>{isEn ? 'Escalation Phones Updated' : 'No. WA Eskalasi Diubah'}</span>
                    </span>
                );
            case 'audit_spreadsheet_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <FileSpreadsheet className="h-3 w-3 text-sky-500" />
                        <span>{isEn ? 'Audit Sheet Changed' : 'Link Audit Sheet Diubah'}</span>
                    </span>
                );
            case 'department_created':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <Building2 className="h-3 w-3 text-emerald-500" />
                        <span>{isEn ? 'Department Created' : 'Departemen Dibuat'}</span>
                    </span>
                );
            case 'department_updated':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <Building2 className="h-3 w-3 text-sky-500" />
                        <span>{isEn ? 'Department Updated' : 'Departemen Diubah'}</span>
                    </span>
                );
            case 'department_deleted':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>
                        <Building2 className="h-3 w-3 text-rose-500" />
                        <span>{isEn ? 'Department Deleted' : 'Departemen Dihapus'}</span>
                    </span>
                );
            case 'subdivision_added':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-200'}`}>
                        <Tag className="h-3 w-3 text-emerald-500" />
                        <span>{isEn ? 'Subdivision Added' : 'Subdivisi Ditambah'}</span>
                    </span>
                );
            case 'subdivision_renamed':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-200'}`}>
                        <Tag className="h-3 w-3 text-sky-500" />
                        <span>{isEn ? 'Subdivision Renamed' : 'Subdivisi Diubah'}</span>
                    </span>
                );
            case 'subdivision_removed':
                return (
                    <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center gap-1.5 ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-200'}`}>
                        <Tag className="h-3 w-3 text-rose-500" />
                        <span>{isEn ? 'Subdivision Removed' : 'Subdivisi Dihapus'}</span>
                    </span>
                );
            default:
                return <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${isDark ? 'bg-slate-700/60 text-slate-300 border-slate-600' : 'bg-slate-100 text-slate-700 border-slate-300'}`}>{action}</span>;
        }
    };

    const getMonthLabel = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        return d.toLocaleDateString(isEn ? 'en-US' : 'id-ID', { month: 'long', year: 'numeric' });
    };

    const formatDate = (dateStr) => {
        if (!dateStr) return '-';
        const d = new Date(dateStr);
        return d.toLocaleString(isEn ? 'en-US' : 'id-ID', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    };

    return (
        <div className="space-y-5 animate-in fade-in duration-200">
            {/* 0. Google Spreadsheet Isu Tahunan Controls (Issues Audit Mode Only) */}
            {isIssuesMode && (
            <div className={`rounded-2xl border p-4 sm:p-5 shadow-md ${
                isDark
                    ? 'border-sky-500/35 bg-gradient-to-r from-sky-950/35 via-slate-900 to-slate-800/80'
                    : 'border-sky-200 bg-gradient-to-r from-sky-50/90 via-white to-slate-50'
            }`}>
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                        <div className={`p-3 rounded-2xl border shadow-inner shrink-0 ${
                            isDark
                                ? 'bg-sky-500/20 text-sky-400 border-sky-500/40'
                                : 'bg-sky-100 text-sky-700 border-sky-200'
                        }`}>
                            <Layers className="h-6 w-6" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h3 className={`text-base sm:text-lg font-semibold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {lang === 'en' ? 'Yearly Issues Google Spreadsheets' : 'Google Spreadsheet Isu Tahunan'}
                                </h3>
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                    isDark
                                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                        : 'bg-sky-100 text-sky-800 border-sky-300'
                                }`}>
                                    {connectedIssueYears.length} {lang === 'en' ? 'Years Connected' : 'Tahun Terhubung'}
                                </span>
                            </div>
                            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                {lang === 'en'
                                    ? 'Manage yearly Issues Sheets, jump to active sheet, pull allowed text edits, and auto-restore locked columns.'
                                    : 'Kelola file Google Sheet isu per tahun, buka sheet aktif, serta tarik edit teks aman & pulihkan kolom terkunci.'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap lg:flex-nowrap justify-end">
                        {connectedIssueYears.length > 0 && (
                            <select
                                value={selectedIssueYear}
                                onChange={(e) => setSelectedIssueYear(e.target.value)}
                                aria-label={lang === 'en' ? 'Select Issues Sheet Year' : 'Pilih Tahun Sheet Isu'}
                                className={`h-9 pl-3 pr-8 rounded-xl text-xs font-bold font-mono border shadow-sm cursor-pointer ${
                                    isDark
                                        ? 'bg-slate-900 border-slate-700 text-emerald-300'
                                        : 'bg-white border-slate-300 text-emerald-800'
                                }`}
                            >
                                {connectedIssueYears.map((yr) => (
                                    <option key={yr} value={yr}>{yr}</option>
                                ))}
                            </select>
                        )}
                        {selectedIssueSheetUrl && (
                            <a
                                href={selectedIssueSheetUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors duration-150 cursor-pointer shrink-0"
                                title={lang === 'en' ? `Open Issues Sheet (${selectedIssueYear})` : `Buka Google Sheet Isu (${selectedIssueYear})`}
                            >
                                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                                <span>{lang === 'en' ? `Open Sheet (${selectedIssueYear})` : `Ke Sheet (${selectedIssueYear})`}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-90" />
                            </a>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                setManageSheetsInitialYear(String(new Date().getFullYear() + 1));
                                setIsManageSheetsOpen(true);
                            }}
                            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors duration-150 cursor-pointer shrink-0 ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border-slate-700'
                                    : 'bg-white hover:bg-slate-50 text-emerald-700 border-slate-300'
                            }`}
                        >
                            <Settings className="w-4 h-4 shrink-0" />
                            <span>{lang === 'en' ? 'Manage Sheets' : 'Kelola Sheet'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setPullSheetYear(Number(selectedIssueYear) || new Date().getFullYear())}
                            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors duration-150 cursor-pointer shrink-0 ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                                    : 'bg-white hover:bg-sky-50 text-sky-700 border-sky-200'
                            }`}
                        >
                            <DownloadCloud className="w-4 h-4 shrink-0" />
                            <span>{lang === 'en' ? 'Pull Sheet Edits' : 'Tarik Edit Sheet'}</span>
                        </button>
                    </div>
                </div>
            </div>
            )}

            {/* 1. Google Spreadsheet Connection & Live Sync Card (General Audit Mode Only) */}
            {!isIssuesMode && (
            <div className={`rounded-2xl border p-4 sm:p-5 shadow-md ${
                isDark
                    ? 'border-emerald-500/40 bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-800/80'
                    : 'border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-white to-slate-50'
            }`}>
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                        <div className={`p-3 rounded-2xl border shadow-inner shrink-0 ${
                            isDark
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : 'bg-emerald-100 text-emerald-700 border-emerald-200'
                        }`}>
                            <FileSpreadsheet className="h-6 w-6" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h3 className={`text-base sm:text-lg font-semibold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    Google Spreadsheet Audit Trail
                                </h3>
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border flex items-center gap-1.5 ${
                                    isDark
                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                        : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                }`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    Live Auto-Append
                                </span>
                            </div>
                            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                {isEn
                                    ? 'All staff profile updates, password resets, and permission changes sync two-way with Google Cloud Spreadsheet (including row deletions from Sheet).'
                                    : 'Setiap perubahan profil staf, reset password, dan hak akses tersinkron dua arah dengan Google Cloud Spreadsheet (termasuk penghapusan baris dari Sheet).'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 w-full lg:w-auto justify-end flex-wrap">
                        <button
                            type="button"
                            onClick={() => handleSyncAuditSheet(false)}
                            disabled={syncingSheet}
                            className={`flex-1 lg:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border shadow-sm transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                                isDark
                                    ? 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border-emerald-500/40'
                                    : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-300'
                            }`}
                            title={isEn ? 'Two-way sync: pull deletions from Google Spreadsheet and rewrite active logs' : 'Sinkronkan dua arah: tarik penghapusan dari Google Spreadsheet dan tulis ulang log aktif'}
                        >
                            <RefreshCw className={`h-4 w-4 ${syncingSheet ? 'animate-spin' : ''}`} />
                            <span>
                                {syncingSheet
                                    ? (isEn ? 'Syncing...' : 'Menyinkronkan...')
                                    : (isEn ? 'Sync to Sheet' : 'Sinkronkan ke Sheet')}
                            </span>
                        </button>
                        {spreadsheetUrl && (
                            <a
                                href={spreadsheetUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 lg:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors duration-150 cursor-pointer"
                                title={isEn ? 'Open Spreadsheet in New Tab' : 'Buka Spreadsheet di Tab Baru'}
                            >
                                <ExternalLink className="h-4 w-4" />
                                <span>{isEn ? 'Open Google Sheet' : 'Buka Google Sheet'}</span>
                            </a>
                        )}
                    </div>
                </div>
                {syncNotice && (
                    <div className={`mt-3 px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        syncNotice.type === 'success'
                            ? (isDark ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200' : 'bg-emerald-50 border-emerald-300 text-emerald-900')
                            : (isDark ? 'bg-rose-950/60 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900')
                    }`}>
                        <div className="flex items-center gap-2">
                            {syncNotice.type === 'success'
                                ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                : <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />}
                            <span>{syncNotice.text}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSyncNotice(null)}
                            className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
                        >
                            {isEn ? 'Dismiss' : 'Tutup'}
                        </button>
                    </div>
                )}
            </div>
            )}

            {/* 2. Mini Audit Dashboard Metrik */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <span>{isIssuesMode ? (isEn ? 'Total Issue Logs' : 'Total Log Isu') : (isEn ? 'Total Logs' : 'Total Log')}</span>
                        <Database className={`h-3.5 w-3.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                    </div>
                    <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>{stats.total}</div>
                </div>

                <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                        <span>{isEn ? 'Last 24 Hours' : '24 Jam Terakhir'}</span>
                        <Clock className={`h-3.5 w-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                    </div>
                    <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>{stats.count24h}</div>
                </div>

                {isIssuesMode ? (
                    <>
                        <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                            <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                                <span>{isEn ? 'Sheet Pull / Restore' : 'Tarik / Restore Sheet'}</span>
                                <RotateCcw className={`h-3.5 w-3.5 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                            </div>
                            <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>{stats.countSheetPullRestore}</div>
                        </div>

                        <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                            <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-rose-400' : 'text-rose-700'}`}>
                                <span>{isEn ? 'Deletes / Requests' : 'Hapus / Pengajuan'}</span>
                                <ShieldAlert className={`h-3.5 w-3.5 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
                            </div>
                            <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-rose-400' : 'text-rose-700'}`}>{stats.countDeletions}</div>
                        </div>
                    </>
                ) : (
                    <>
                        <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                            <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-sky-400' : 'text-sky-700'}`}>
                                <span>{isEn ? 'Permission Changes' : 'Perubahan Izin'}</span>
                                <Sliders className={`h-3.5 w-3.5 ${isDark ? 'text-sky-400' : 'text-sky-600'}`} />
                            </div>
                            <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-sky-400' : 'text-sky-700'}`}>{stats.countPerms}</div>
                        </div>

                        <div className={`rounded-xl border p-3.5 space-y-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                            <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                                <span>{isEn ? 'Password Resets' : 'Reset Password'}</span>
                                <KeyRound className={`h-3.5 w-3.5 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                            </div>
                            <div className={`text-2xl font-semibold tracking-tight tabular-nums leading-none pt-0.5 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>{stats.countPass}</div>
                        </div>
                    </>
                )}

                <div className={`rounded-xl border p-3.5 space-y-1 col-span-2 sm:col-span-1 ${isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90 shadow-xs'}`}>
                    <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                        <span>{isEn ? 'Most Active Admin' : 'Admin Teraktif'}</span>
                        <User className={`h-3.5 w-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                    </div>
                    <div className={`text-sm font-semibold truncate pt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`} title={stats.topAdmin}>
                        {stats.topAdmin}
                    </div>
                </div>
            </div>

            {/* 3. Search & Filter Bar */}
            <div className={`rounded-2xl border p-3.5 sm:p-4 shadow-md space-y-3 ${
                isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-white/90'
            }`}>
                <div className="flex flex-col md:flex-row items-center gap-3">
                    {/* Search Input */}
                    <div className="relative w-full md:flex-1">
                        <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={
                                isIssuesMode
                                    ? (isEn ? 'Search issue code, title, sheet source, admin, IP...' : 'Cari kode isu, judul, sumber sheet, admin, IP...')
                                    : (isEn ? 'Search staff name, acting admin, WA template, IP...' : 'Cari nama akun staf, admin pelaksana, template WA, IP...')
                            }
                            className={`w-full pl-10 pr-4 py-2.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-colors duration-150 ${
                                isDark
                                    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500 focus:border-emerald-500'
                                    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-emerald-600'
                            }`}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className={`absolute right-3 top-1/2 -translate-y-1/2 text-xs cursor-pointer ${
                                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                                }`}
                            >
                                Clear
                            </button>
                        )}
                    </div>

                    {/* Time Range & Action Filters */}
                    <div className="flex flex-col sm:flex-row items-center gap-2 w-full md:w-auto">
                        {/* Time Period Filter */}
                        <select
                            value={timeFilter}
                            onChange={(e) => {
                                const next = e.target.value;
                                setTimeFilter(next);
                                if (next !== 'custom') {
                                    setCustomDateFrom('');
                                    setCustomDateTo('');
                                }
                            }}
                            aria-label={isEn ? 'Audit Time Range' : 'Rentang Waktu Audit'}
                            className={`w-full sm:w-52 px-3.5 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none cursor-pointer ${
                                isDark
                                    ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                                    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-600'
                            }`}
                        >
                            <option value="all">{isEn ? 'All Time' : 'Semua Waktu'}</option>
                            <option value="today">{isEn ? 'Today' : 'Hari Ini'}</option>
                            <option value="week">{isEn ? 'Last 1 Week' : '1 Minggu Terakhir'}</option>
                            <option value="month">{isEn ? 'Last 1 Month' : '1 Bulan Terakhir'}</option>
                            <option value="6months">{isEn ? 'Last 6 Months' : '6 Bulan Terakhir'}</option>
                            <option value="year">{isEn ? 'Last 1 Year' : '1 Tahun Terakhir'}</option>
                            <option value="custom">{isEn ? 'Specific Date / Range' : 'Tanggal Spesifik / Rentang'}</option>
                        </select>

                        {/* Action Filter */}
                        <select
                            value={actionFilter}
                            onChange={(e) => setActionFilter(e.target.value)}
                            aria-label={isEn ? 'Action Type Filter' : 'Filter Tipe Aksi'}
                            className={`w-full sm:w-52 px-3.5 py-2.5 rounded-xl border text-xs font-semibold focus:outline-none cursor-pointer ${
                                isDark
                                    ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                                    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-600'
                            }`}
                        >
                            {isIssuesMode ? (
                                <>
                                    <option value="all">{isEn ? 'All Issue & Sheet Activity' : 'Semua Aktivitas Isu & Sheet'}</option>
                                    <option value="sheet_pull_restore">{isEn ? 'Sheet Pull / Restore' : 'Tarik / Restore Sheet'}</option>
                                    <option value="issue_edit_dashboard">{isEn ? 'Dashboard Ticket Edit' : 'Edit Tiket di Dashboard'}</option>
                                    <option value="reopen">{isEn ? 'Ticket Reopened' : 'Tiket Dibuka Kembali (Reopen)'}</option>
                                    <option value="deletion">{isEn ? 'Delete / Delete Requests' : 'Hapus / Pengajuan Hapus'}</option>
                                    <option value="sheet_sync">{isEn ? 'Sheet Connection & Full Sync' : 'Koneksi & Sync Penuh Sheet'}</option>
                                </>
                            ) : (
                                <>
                                    <option value="all">{isEn ? 'All Action Types' : 'Semua Tipe Aksi'}</option>
                                    <option value="profile_permission">{isEn ? 'Permission / Profile Changes' : 'Perubahan Izin / Profil'}</option>
                                    <option value="password">{isEn ? 'Password Resets' : 'Reset Password'}</option>
                                    <option value="created">{isEn ? 'New Users Created' : 'User Baru Dibuat'}</option>
                                    <option value="archive">{isEn ? 'Archived (Soft Delete)' : 'Di-Archive (Soft Delete)'}</option>
                                    <option value="restore">{isEn ? 'Restored' : 'Dipulihkan'}</option>
                                    <option value="sheet_sync">{isEn ? 'Employee Sheet Sync' : 'Sync Spreadsheet Karyawan'}</option>
                                    <option value="config">{isEn ? 'Config (WA & Dept)' : 'Konfigurasi (WA & Dept)'}</option>
                                </>
                            )}
                        </select>

                        <button
                            type="button"
                            onClick={() => {
                                fetchLogs(timeFilter);
                                if (isIssuesMode) {
                                    fetchIssueSpreadsheets();
                                } else {
                                    reconcileFromSheet(true);
                                }
                            }}
                            disabled={loading}
                            title={isEn ? 'Refresh Audit Logs' : 'Segarkan Log Audit'}
                            className={`p-2.5 rounded-xl border transition-colors duration-150 cursor-pointer shrink-0 ${
                                isDark
                                    ? 'bg-slate-950 border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                                    : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                            }`}
                        >
                            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
                        </button>
                    </div>
                </div>

                {timeFilter === 'custom' && (
                    <div className={`pt-2.5 border-t flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}>
                        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 flex-wrap">
                            <label className="flex flex-col gap-1 min-w-[160px]">
                                <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}>
                                    <Calendar className="w-3 h-3 text-emerald-500" />
                                    {isEn ? 'Date / From (WIB)' : 'Tanggal / Dari (WIB)'}
                                </span>
                                <input
                                    type="date"
                                    value={customDateFrom}
                                    onChange={(e) => setCustomDateFrom(e.target.value)}
                                    style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                    className={`px-3 py-2 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
                                        isDark
                                            ? 'bg-slate-950 border-slate-700 text-slate-100'
                                            : 'bg-slate-50 border-slate-300 text-slate-900'
                                    }`}
                                />
                            </label>
                            <label className="flex flex-col gap-1 min-w-[160px]">
                                <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}>
                                    <Calendar className="w-3 h-3 text-emerald-500" />
                                    {isEn ? 'To (Optional)' : 'Sampai (Opsional)'}
                                </span>
                                <input
                                    type="date"
                                    value={customDateTo}
                                    onChange={(e) => setCustomDateTo(e.target.value)}
                                    style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                    className={`px-3 py-2 rounded-xl border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
                                        isDark
                                            ? 'bg-slate-950 border-slate-700 text-slate-100'
                                            : 'bg-slate-50 border-slate-300 text-slate-900'
                                    }`}
                                />
                            </label>
                        </div>
                        {(customDateFrom || customDateTo) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setCustomDateFrom('');
                                    setCustomDateTo('');
                                }}
                                className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer self-start sm:self-end ${
                                    isDark
                                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                }`}
                            >
                                {isEn ? 'Clear Dates' : 'Hapus Tanggal'}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* 4. Logs List: Desktop Table & Mobile Cards */}
            {loading && logs.length === 0 ? (
                <AuditTrailSkeleton isDark={isDark} />
            ) : filteredLogs.length === 0 ? (
                <div className={`rounded-2xl border p-12 text-center space-y-2 ${
                    isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-white/90'
                }`}>
                    <Shield className={`h-10 w-10 mx-auto ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                    <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {isEn ? 'No matching audit logs' : 'Tidak ada log audit yang cocok'}
                    </p>
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {searchQuery || actionFilter !== 'all'
                            ? (isEn ? 'Try adjusting your search query or resetting the action filter.' : 'Coba sesuaikan kata kunci pencarian atau reset filter aksi.')
                            : (isEn ? 'No activity logs have been recorded yet.' : 'Belum ada aktivitas keamanan yang tercatat di sistem.')}
                    </p>
                </div>
            ) : (
                <div className="space-y-3">
                    {/* Desktop Table */}
                    <div className={`hidden md:block rounded-2xl border shadow-md overflow-hidden ${
                        isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-200 bg-white/90'
                    }`}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className={`border-b text-[11px] font-semibold uppercase tracking-wider ${
                                    isDark
                                        ? 'border-slate-800 bg-slate-950/70 text-slate-400'
                                        : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}>
                                    <th className="py-3.5 px-4 w-48">{isEn ? 'Time (WIB)' : 'Waktu (WIB)'}</th>
                                    <th className="py-3.5 px-4 w-52">{isEn ? 'Action Type' : 'Tipe Aksi'}</th>
                                    <th className="py-3.5 px-4">{isIssuesMode ? (isEn ? 'Target Ticket / Sheet' : 'Target Tiket / Sheet') : (isEn ? 'Target User / Item' : 'Pengguna Target')}</th>
                                    <th className="py-3.5 px-4">{isEn ? 'Acting Admin' : 'Admin Pelaksana'}</th>
                                    <th className="py-3.5 px-4 w-32">{isEn ? 'IP Address' : 'Alamat IP'}</th>
                                    <th className="py-3.5 px-4 text-right w-44">{isEn ? 'Change Details' : 'Rincian Perubahan'}</th>
                                </tr>
                            </thead>
                            <tbody className={`divide-y text-xs ${isDark ? 'divide-slate-800/70' : 'divide-slate-200'}`}>
                                {(() => {
                                    let currentMonth = null;
                                    return filteredLogs.map(log => {
                                        const logMonth = getMonthLabel(log.created_at);
                                        const showDivider = logMonth && logMonth !== currentMonth;
                                        if (showDivider) {
                                            currentMonth = logMonth;
                                        }
                                        return (
                                            <React.Fragment key={log.id}>
                                                {showDivider && (
                                                    <tr className={`border-y ${isDark ? 'bg-slate-950 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'}`}>
                                                        <td colSpan={6} className="py-2.5 px-4">
                                                            <div className={`flex items-center gap-2 text-xs font-semibold tracking-wider uppercase ${
                                                                isDark ? 'text-emerald-400' : 'text-emerald-700'
                                                            }`}>
                                                                <Calendar className="h-3.5 w-3.5" />
                                                                <span>{isEn ? 'Period' : 'Periode'}: {logMonth}</span>
                                                                <div className={`flex-1 h-px ${isDark ? 'bg-slate-800' : 'bg-emerald-200'}`} />
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                                <tr
                                                    onClick={() => setSelectedLogId(log.id)}
                                                    className={`transition-colors cursor-pointer ${isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50'}`}
                                                >
                                                    <td className={`py-3.5 px-4 font-mono text-[11px] whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        <div className="flex items-center gap-1.5">
                                                            <Clock className={`h-3.5 w-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                                            <span>{formatDate(log.created_at)}</span>
                                                        </div>
                                                    </td>
                                                <td className="py-3.5 px-4">
                                                    {getActionBadge(log)}
                                                </td>
                                                <td className={`py-3.5 px-4 font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                    <div>{getDisplayTargetName(log)}</div>
                                                    {renderInlineDiffSummary(log)}
                                                </td>
                                                <td className={`py-3.5 px-4 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                                    <div className="flex items-center gap-1.5">
                                                        <User className={`h-3.5 w-3.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                                        <span className="font-semibold">{log.admin_name}</span>
                                                    </div>
                                                </td>
                                                <td className={`py-3.5 px-4 font-mono text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {log.ip_address || '-'}
                                                </td>
                                                <td className="py-3.5 px-4 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setSelectedLogId(log.id);
                                                        }}
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors duration-150 cursor-pointer ${
                                                            isDark
                                                                ? 'bg-slate-950 hover:bg-slate-800 text-emerald-300 border-slate-700'
                                                                : 'bg-slate-50 hover:bg-emerald-50 text-emerald-700 border-slate-300 hover:border-emerald-300'
                                                        }`}
                                                    >
                                                        <Eye className="h-3.5 w-3.5" />
                                                        <span>{isEn ? 'View Details' : 'Lihat Detail'}</span>
                                                        <ChevronRight className="h-3.5 w-3.5" />
                                                    </button>
                                                </td>
                                            </tr>
                                        </React.Fragment>
                                    );
                                });
                                })()}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile Cards List */}
                    <div className="block md:hidden space-y-3">
                        {(() => {
                            let mobileCurrentMonth = null;
                            return filteredLogs.map(log => {
                                const logMonth = getMonthLabel(log.created_at);
                                const showDivider = logMonth && logMonth !== mobileCurrentMonth;
                                if (showDivider) {
                                    mobileCurrentMonth = logMonth;
                                }

                                return (
                                    <React.Fragment key={log.id}>
                                        {showDivider && (
                                            <div className={`flex items-center gap-2 py-2 px-1 text-xs font-semibold tracking-wider uppercase ${
                                                isDark ? 'text-emerald-400' : 'text-emerald-700'
                                            }`}>
                                                <Calendar className="h-3.5 w-3.5" />
                                                <span>{isEn ? 'Period' : 'Periode'}: {logMonth}</span>
                                                <div className={`flex-1 h-px ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`} />
                                            </div>
                                        )}
                                        <div
                                            onClick={() => setSelectedLogId(log.id)}
                                            className={`rounded-2xl border p-4 space-y-2.5 shadow-sm cursor-pointer transition-colors ${
                                                isDark
                                                    ? 'border-slate-800 bg-slate-900/90 hover:bg-slate-800/70'
                                                    : 'border-slate-200 bg-white/95 hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="space-y-1">
                                                    {getActionBadge(log)}
                                                    <div className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                        {getDisplayTargetName(log)}
                                                    </div>
                                                    {renderInlineDiffSummary(log)}
                                                    <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                                        {isEn ? 'By' : 'Oleh'}: <strong className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>{log.admin_name}</strong>
                                                    </div>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <div className={`text-[11px] flex items-center justify-end gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        <Clock className={`h-3 w-3 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                                        <span>{formatDate(log.created_at)}</span>
                                                    </div>
                                                    {log.ip_address && (
                                                        <span className={`text-[10px] font-mono ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                            IP: {log.ip_address}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Detail popup trigger */}
                                            <div className={`pt-1.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setSelectedLogId(log.id);
                                                    }}
                                                    className={`w-full flex items-center justify-between text-xs font-semibold py-1 cursor-pointer ${
                                                        isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <Eye className="h-3.5 w-3.5" />
                                                        <span>{isEn ? 'View Change Details' : 'Lihat Detail Perubahan'}</span>
                                                    </span>
                                                    <ChevronRight className="h-4 w-4" />
                                                </button>
                                            </div>
                                        </div>
                                    </React.Fragment>
                                );
                            });
                        })()}
                    </div>
                </div>
            )}

            {(() => {
                const selectedLogIndex = selectedLogId
                    ? filteredLogs.findIndex((l) => l.id === selectedLogId)
                    : -1;
                const selectedLog = selectedLogIndex >= 0 ? filteredLogs[selectedLogIndex] : null;
                return (
                    <AuditDetailModal
                        open={Boolean(selectedLog)}
                        onOpenChange={(isOpen) => {
                            if (!isOpen) setSelectedLogId(null);
                        }}
                        log={selectedLog}
                        actionBadge={selectedLog ? getActionBadge(selectedLog) : null}
                        targetName={selectedLog ? getDisplayTargetName(selectedLog) : ''}
                        formattedDate={selectedLog ? formatDate(selectedLog.created_at) : ''}
                        currentIndex={selectedLogIndex}
                        totalCount={filteredLogs.length}
                        onPrev={() => {
                            if (selectedLogIndex > 0) {
                                setSelectedLogId(filteredLogs[selectedLogIndex - 1].id);
                            }
                        }}
                        onNext={() => {
                            if (selectedLogIndex >= 0 && selectedLogIndex < filteredLogs.length - 1) {
                                setSelectedLogId(filteredLogs[selectedLogIndex + 1].id);
                            }
                        }}
                    />
                );
            })()}

            {isIssuesMode && isManageSheetsOpen && (
                <Suspense fallback={null}>
                    <YearlySpreadsheetManagerModal
                        open={isManageSheetsOpen}
                        onOpenChange={setIsManageSheetsOpen}
                        initialYear={manageSheetsInitialYear}
                        yearlySpreadsheets={yearlySpreadsheets}
                        botEmail={botEmail}
                        isDark={isDark}
                        lang={lang}
                        onConnected={(updatedSheets) => {
                            if (updatedSheets) {
                                setYearlySpreadsheets(updatedSheets);
                            }
                            fetchIssueSpreadsheets();
                            fetchLogs(timeFilter);
                        }}
                        onOpenPullEdits={(yr) => setPullSheetYear(yr)}
                    />
                </Suspense>
            )}

            {isIssuesMode && pullSheetYear !== null && (
                <Suspense fallback={null}>
                    <PullIssueSheetEditsModal
                        open={pullSheetYear !== null}
                        onOpenChange={(isOpen) => {
                            if (!isOpen) setPullSheetYear(null);
                        }}
                        year={pullSheetYear}
                        availableYears={connectedIssueYears}
                        onYearChange={(nextYear) => setPullSheetYear(nextYear)}
                        isDark={isDark}
                        lang={lang}
                        onApplied={() => {
                            fetchLogs(timeFilter);
                        }}
                    />
                </Suspense>
            )}
        </div>
    );
}
export default AuditTrailTab;
