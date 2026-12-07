import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Head, router } from '@inertiajs/react';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';
import LeanHeader from '@/Components/CampusFix/LeanHeader';
import LeanBottomNav from '@/Components/CampusFix/LeanBottomNav';
import LeanInteractiveMapView from '@/Components/CampusFix/LeanInteractiveMapView';
import {
    getOutboxCount,
    getOutboxTickets,
    registerOutboxAutoSync,
} from '@/services/offlineOutbox';
import {
    X,
    MapPin,
    Calendar,
    User,
    Users,
    CheckCircle2,
    Clock,
    AlertTriangle,
    History,
    MessageSquare,
    ExternalLink,
    Lock,
    PauseCircle,
    Play,
    ArrowRightLeft,
    Wrench,
} from 'lucide-react';
import axios from 'axios';

export default function LeanMap({
    issues = [],
    departments = [],
    locations = [],
    currentUser = null,
    staffDirectory = [],
    spreadsheetUrl = null,
    monthGids = [],
    needsAutoReconcile = false,
    unconnectedYearAlerts = [],
}) {
    const { theme, isDark } = useLeanTheme();
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const [focusedMapIssueId, setFocusedMapIssueId] = useState(null);
    const [pendingPinIssue, setPendingPinIssue] = useState(null);
    const [selectedDetailIssue, setSelectedDetailIssue] = useState(null);

    // Mobile & Offline Outbox State for LeanHeader
    const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const [outboxCount, setOutboxCount] = useState(0);

    const refreshOutbox = async () => {
        try {
            const count = await getOutboxCount();
            setOutboxCount(count);
        } catch (err) {
            console.warn('[LeanMap] Error fetching outbox count:', err);
        }
    };

    useEffect(() => {
        refreshOutbox();
        const cleanupAutoSync = registerOutboxAutoSync(({ isOnline: online, outboxCount: count }) => {
            setIsOnline(online);
            setOutboxCount(count);
        });
        return () => cleanupAutoSync();
    }, []);

    // Read URL params: ?focus_map=ID or ?pin_issue=ID
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const url = new URL(window.location.href);
        const params = url.searchParams;
        let shouldClean = false;

        const focusParam = params.get('focus_map') || params.get('map_issue');
        if (focusParam) {
            setFocusedMapIssueId(focusParam);
            params.delete('focus_map');
            params.delete('map_issue');
            shouldClean = true;
        }

        const pinParam = params.get('pin_issue');
        if (pinParam) {
            const target = issues.find(i => String(i.id) === String(pinParam) || (i.issue_code && i.issue_code.toLowerCase() === pinParam.toLowerCase()));
            if (target) {
                setPendingPinIssue(target);
            }
            params.delete('pin_issue');
            shouldClean = true;
        }

        if (shouldClean) {
            const nextSearch = params.toString();
            const cleanPath = url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash;
            window.history.replaceState(window.history.state, '', cleanPath);
        }
    }, [issues]);

    // Formatters
    const formatDeptDisplay = (dept) => {
        if (!dept) return dept;
        if (isEn && (dept === 'Umum' || dept === 'Lainnya')) return 'General';
        return dept;
    };

    const formatDateTimeId = (isoStr) => {
        if (!isoStr) return '';
        try {
            const localeCode = isEn ? 'en-US' : 'id-ID';
            return new Date(isoStr).toLocaleString(localeCode, {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch (err) {
            return isoStr;
        }
    };

    const activeDetailIssue = useMemo(() => {
        if (!selectedDetailIssue) return null;
        return issues.find((i) => i.id === selectedDetailIssue.id) || selectedDetailIssue;
    }, [issues, selectedDetailIssue]);

    // Handle Open Create Issue from Map -> navigate to dashboard with prefilled query
    const handleOpenCreateIssueFromMap = ({ resort, x, y, label }) => {
        const query = new URLSearchParams();
        query.set('report', '1');
        if (resort) query.set('map_resort', resort);
        if (x !== null && x !== undefined) query.set('map_x', String(x));
        if (y !== null && y !== undefined) query.set('map_y', String(y));
        if (label) query.set('map_label', label);
        router.visit(`/lapangan?${query.toString()}`);
    };

    return (
        <div className={`lean-root ${isDark ? 'lean-theme-dark text-[#F2F3EF]' : 'lean-theme-light text-slate-800'} flex flex-col font-sans pb-24 md:pb-6 transition-colors duration-300 w-full max-w-full overflow-x-clip min-h-screen`}>
            <Head title="Peta Denah — Telunas Issue Tracker" />
            <LeanHeader
                activePage="map"
                viewMode="map"
                currentUser={currentUser}
                outboxProps={{
                    outboxCount,
                    isOnline,
                    onOpenOutbox: () => router.visit('/lapangan'),
                }}
            />

            <main className="w-full px-2 sm:px-4 lg:px-8 pt-2 sm:pt-4 flex-1">
                <LeanInteractiveMapView
                    issues={issues}
                    currentUser={currentUser}
                    onSelectIssue={setSelectedDetailIssue}
                    onOpenCreateIssue={handleOpenCreateIssueFromMap}
                    focusedIssueId={focusedMapIssueId}
                    onClearFocusIssue={() => setFocusedMapIssueId(null)}
                    initialPendingPinIssue={pendingPinIssue}
                    onClearPendingPinIssue={() => setPendingPinIssue(null)}
                    isDark={isDark}
                    isEn={isEn}
                />
            </main>

            {/* DETAIL MODAL FROM MAP SELECTION */}
            {activeDetailIssue && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
                    <div className={`w-full max-w-lg border rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {/* Header */}
                        <div className={`p-4 border-b flex items-start justify-between gap-3 ${
                            isDark ? 'border-slate-800' : 'border-slate-200'
                        }`}>
                            <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className={`font-mono font-bold text-xs ${
                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                    }`}>
                                        #{activeDetailIssue.issue_code || ('LEAN-' + activeDetailIssue.id)}
                                    </span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                                        activeDetailIssue.status === 'open'
                                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                            : activeDetailIssue.status === 'in_progress'
                                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                            : activeDetailIssue.status === 'pending'
                                            ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    }`}>
                                        {activeDetailIssue.status}
                                    </span>
                                </div>
                                <h3 className={`font-bold text-base leading-snug truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {activeDetailIssue.title}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedDetailIssue(null)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                }`}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
                            {/* Location & Time */}
                            <div className="grid grid-cols-2 gap-2">
                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                                    <span className="text-[10px] text-slate-400 block">{isEn ? 'Location' : 'Lokasi'}</span>
                                    <span className={`font-bold flex items-center gap-1 mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                        <MapPin className="w-3.5 h-3.5" />
                                        {activeDetailIssue.location}
                                    </span>
                                </div>
                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                                    <span className="text-[10px] text-slate-400 block">{isEn ? 'Created At' : 'Dilaporkan'}</span>
                                    <span className="font-bold flex items-center gap-1 mt-0.5">
                                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                                        {formatDateTimeId(activeDetailIssue.created_at)}
                                    </span>
                                </div>
                            </div>

                            {/* Description */}
                            {activeDetailIssue.description && (
                                <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-800/50 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}>
                                    <p className="text-[11px] font-bold text-slate-400 mb-1">{isEn ? 'Description' : 'Deskripsi Masalah'}</p>
                                    <p className="leading-relaxed whitespace-pre-wrap">{activeDetailIssue.description}</p>
                                </div>
                            )}

                            {/* Photo Proof */}
                            {activeDetailIssue.image_url && (
                                <div className="space-y-1">
                                    <span className="text-[11px] font-bold text-slate-400">{isEn ? 'Photo Evidence' : 'Foto Bukti'}</span>
                                    <div className="rounded-xl overflow-hidden border border-slate-700 max-h-56 bg-black/40 flex items-center justify-center">
                                        <img src={activeDetailIssue.image_url} alt="Proof" className="w-full max-h-56 object-cover" />
                                    </div>
                                </div>
                            )}

                            {/* Timeline Aktivitas */}
                            {(() => {
                                const activityLogs = (activeDetailIssue.progress_logs || []).filter(log => log.type !== 'transfer');
                                if (activityLogs.length === 0) return null;

                                return (
                                    <div className={`p-3 rounded-xl border space-y-2 ${
                                        isDark ? 'bg-slate-900/90 border-sky-900/50' : 'bg-sky-50/60 border-sky-200'
                                    }`}>
                                        <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-sky-400' : 'text-sky-800'}`}>
                                            <History className="w-3.5 h-3.5" />
                                            <span>{isEn ? `Activity History (${activityLogs.length})` : `Riwayat Aktivitas (${activityLogs.length})`}</span>
                                        </div>
                                        <div className="space-y-1.5 pl-2.5 border-l-2 border-sky-500/40">
                                            {activityLogs.map((log, idx) => {
                                                const prevLog = idx > 0 ? activityLogs[idx - 1] : null;
                                                const isInitialCreatedLog = log.type === 'created' || (
                                                    log.type === 'claim' && (
                                                        Boolean(log.created_on_report) ||
                                                        String(log.message || '').toLowerCase().includes('saat laporan dicatat')
                                                    )
                                                );
                                                const isResumedFromPendingLog = log.type === 'claim' && !isInitialCreatedLog && (
                                                    prevLog?.type === 'pending' ||
                                                    String(log.message || '').toLowerCase().includes('dari status pending')
                                                );
                                                const effectiveLogType = isInitialCreatedLog
                                                    ? 'created'
                                                    : (isResumedFromPendingLog ? 'progress' : log.type);

                                                const badgeStyles = isDark ? ({
                                                    created: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                                                    assignment: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
                                                    claim: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
                                                    progress: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
                                                    pending: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
                                                    resolved: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
                                                    reopen: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
                                                    transfer_request: 'bg-amber-500/20 text-amber-300 border-amber-500/35',
                                                    transfer_accepted: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
                                                    transfer_rejected: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
                                                    transfer_cancelled: 'bg-slate-500/20 text-slate-300 border-slate-500/35',
                                                    escalation_group: 'bg-amber-500/25 text-amber-300 border-amber-500/40',
                                                    escalation_owner: 'bg-rose-500/25 text-rose-300 border-rose-500/40',
                                                    pin_placed: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
                                                    pin_moved: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
                                                    pin_removed: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
                                                    deleted: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
                                                }[effectiveLogType] || 'bg-slate-500/20 text-slate-300 border-slate-500/30') : ({
                                                    created: 'bg-amber-100 text-amber-800 border-amber-300',
                                                    assignment: 'bg-indigo-100 text-indigo-800 border-indigo-300',
                                                    claim: 'bg-amber-100 text-amber-800 border-amber-300',
                                                    progress: 'bg-sky-100 text-sky-800 border-sky-300',
                                                    pending: 'bg-orange-100 text-orange-800 border-orange-300',
                                                    resolved: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                                                    reopen: 'bg-purple-100 text-purple-800 border-purple-300',
                                                    transfer_request: 'bg-amber-100 text-amber-800 border-amber-300',
                                                    transfer_accepted: 'bg-emerald-100 text-emerald-800 border-emerald-300',
                                                    transfer_rejected: 'bg-rose-100 text-rose-800 border-rose-300',
                                                    transfer_cancelled: 'bg-slate-100 text-slate-700 border-slate-300',
                                                    escalation_group: 'bg-amber-100 text-amber-900 border-amber-400',
                                                    escalation_owner: 'bg-rose-100 text-rose-800 border-rose-400',
                                                    pin_placed: 'bg-teal-100 text-teal-800 border-teal-300',
                                                    pin_moved: 'bg-cyan-100 text-cyan-800 border-cyan-300',
                                                    pin_removed: 'bg-slate-100 text-slate-700 border-slate-300',
                                                    deleted: 'bg-rose-100 text-rose-800 border-rose-300',
                                                }[effectiveLogType] || 'bg-slate-100 text-slate-700 border-slate-300');

                                                const typeText = {
                                                    created: isEn ? 'Created By' : 'Isu Dibuat Oleh',
                                                    assignment: isEn ? 'Assignment' : 'Penugasan',
                                                    claim: isEn ? 'Claim / Start' : 'Claim / Kerja',
                                                    progress: 'Progress',
                                                    pending: 'Pending',
                                                    resolved: isEn ? 'Resolved' : 'Selesai',
                                                    reopen: isEn ? 'Reopened' : 'Dibuka Kembali',
                                                    transfer_request: isEn ? 'Transfer Requested' : 'Ajukan Alihkan',
                                                    transfer_accepted: isEn ? 'Transfer Accepted' : 'Alihkan Di-ACC',
                                                    transfer_rejected: isEn ? 'Transfer Rejected' : 'Alihkan Ditolak',
                                                    transfer_cancelled: isEn ? 'Transfer Cancelled' : 'Alihkan Dibatalkan',
                                                    escalation_group: isEn ? '1h Group Reminder' : 'Reminder Grup 1j',
                                                    escalation_owner: isEn ? '3h Owner Escalation' : 'Eskalasi Owner 3j',
                                                    pin_placed: isEn ? 'Pin Placed' : 'Pin Dipasang',
                                                    pin_moved: isEn ? 'Pin Moved' : 'Pin Dipindah',
                                                    pin_removed: isEn ? 'Pin Removed' : 'Pin Dilepas',
                                                    deleted: isEn ? 'Deleted' : 'Dihapus',
                                                }[effectiveLogType] || effectiveLogType;

                                                return (
                                                    <div key={log.id || idx} className={`p-2 rounded-lg border space-y-1 ${
                                                        isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-white border-sky-200 shadow-2xs'
                                                    }`}>
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${badgeStyles}`}>
                                                                    {typeText}
                                                                </span>
                                                                <span className={`font-bold text-[11px] ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                                    {log.actor}
                                                                </span>
                                                            </div>
                                                            <span className="text-[9.5px] text-slate-400">
                                                                {formatDateTimeId(log.created_at)}
                                                            </span>
                                                        </div>
                                                        {log.message && (
                                                            <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                                {log.message}
                                                            </p>
                                                        )}
                                                        {(() => {
                                                            const waStatus = log?.wa_status || (log?.notified_wa ? 'sent' : null);
                                                            if (!waStatus) return null;
                                                            const sentTimeLabel = log?.wa_sent_at ? formatDateTimeId(log.wa_sent_at) : '';
                                                            if (waStatus === 'sent') {
                                                                return (
                                                                    <div className="flex justify-end">
                                                                        <span className="text-[9.5px] text-emerald-400 font-semibold">
                                                                            {isEn ? 'Reporter WA Sent ✓' : 'WA Pelapor Terkirim ✓'}
                                                                            {log?.wa_was_delayed && sentTimeLabel ? ` (${sentTimeLabel})` : ''}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            }
                                                            if (waStatus === 'pending') {
                                                                return (
                                                                    <div className="flex justify-end">
                                                                        <span className={`text-[9.5px] font-semibold px-1.5 py-0.2 rounded border ${
                                                                            isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/35' : 'bg-amber-50 text-amber-700 border-amber-300'
                                                                        }`}>
                                                                            {isEn ? 'Reporter WA Pending ⏳' : 'WA Pelapor Pending ⏳'}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            }
                                                            if (waStatus === 'failed') {
                                                                return (
                                                                    <div className="flex justify-end">
                                                                        <span
                                                                            className={`text-[9.5px] font-semibold px-1.5 py-0.2 rounded border ${
                                                                                isDark ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' : 'bg-rose-50 text-rose-700 border-rose-300'
                                                                            }`}
                                                                            title={log?.wa_error || ''}
                                                                        >
                                                                            {isEn ? 'Reporter WA Failed' : 'WA Pelapor Gagal'}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* View Full in Dashboard Link */}
                            <div className="pt-2">
                                <button
                                    type="button"
                                    onClick={() => router.visit(`/lapangan?issue=${activeDetailIssue.id}`)}
                                    className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                                >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Open Full Issue Details in Dashboard' : 'Buka Detail Penuh di Dashboard'}</span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile Bottom Navigation Bar */}
            <LeanBottomNav activePage="map" />
        </div>
    );
}
