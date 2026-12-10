import React, { useState, useMemo } from 'react';
import {
    History,
    CalendarClock,
    RotateCcw,
    ArrowRightLeft,
    ChevronDown,
    ChevronRight,
    Clock,
} from 'lucide-react';
import {
    buildDepartmentTimelinePhases,
    formatPhaseDuration,
} from '@/utils/issueTimelinePhases';

const DARK_BADGE_STYLES = {
    created: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    edited: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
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
    delete_requested: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    delete_rejected: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    deleted: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
};

const LIGHT_BADGE_STYLES = {
    created: 'bg-amber-100 text-amber-800 border-amber-300',
    edited: 'bg-indigo-100 text-indigo-800 border-indigo-300',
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
    delete_requested: 'bg-rose-100 text-rose-800 border-rose-300',
    delete_rejected: 'bg-amber-100 text-amber-800 border-amber-300',
    deleted: 'bg-rose-100 text-rose-800 border-rose-300',
};

export default function IssueActivityTimeline({
    issue,
    isDark,
    isEn,
    formatDateTimeId,
    formatDeptDisplay: customFormatDeptDisplay = null,
    formatEtaDisplayWib = null,
    renderReporterWaBadge = null,
    showWorkers = true,
    showActorDept = true,
    title = null,
}) {
    const [toggledPhases, setToggledPhases] = useState({});

    const timeline = useMemo(() => buildDepartmentTimelinePhases(issue), [issue]);

    if (!timeline.hasTransfers && timeline.activityLogs.length === 0) {
        return null;
    }

    const resolveDeptLabel = (dept) => {
        if (typeof customFormatDeptDisplay === 'function') {
            return customFormatDeptDisplay(dept);
        }
        if (!dept) return dept;
        if (isEn && (dept === 'Umum' || dept === 'Lainnya')) return 'General';
        return dept;
    };

    const renderDefaultWaBadge = (entry) => {
        const waStatus = entry?.wa_status || (entry?.notified_wa ? 'sent' : null);
        if (!waStatus) return null;
        const sentTimeLabel = entry?.wa_sent_at ? formatDateTimeId(entry.wa_sent_at) : '';
        if (waStatus === 'sent') {
            return (
                <span className="text-[9.5px] text-emerald-400 font-semibold ml-auto">
                    {isEn ? 'Reporter WA Sent ✓' : 'WA Pelapor Terkirim ✓'}
                    {entry?.wa_was_delayed && sentTimeLabel ? ` (${sentTimeLabel})` : ''}
                </span>
            );
        }
        if (waStatus === 'pending') {
            return (
                <span className={`ml-auto text-[9.5px] font-semibold px-1.5 py-0.2 rounded border ${
                    isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/35' : 'bg-amber-50 text-amber-700 border-amber-300'
                }`}>
                    {isEn ? 'Reporter WA Pending ⏳' : 'WA Pelapor Pending ⏳'}
                </span>
            );
        }
        if (waStatus === 'failed') {
            return (
                <span
                    className={`ml-auto text-[9.5px] font-semibold px-1.5 py-0.2 rounded border ${
                        isDark ? 'bg-rose-500/15 text-rose-300 border-rose-500/35' : 'bg-rose-50 text-rose-700 border-rose-300'
                    }`}
                    title={entry?.wa_error || ''}
                >
                    {isEn ? 'Reporter WA Failed' : 'WA Pelapor Gagal'}
                </span>
            );
        }
        return null;
    };

    const renderWaStatus = (entry) => {
        if (typeof renderReporterWaBadge === 'function') {
            return renderReporterWaBadge(entry, issue);
        }
        return renderDefaultWaBadge(entry);
    };

    const renderLogCard = (log, idx, list) => {
        const prevLog = idx > 0 ? list[idx - 1] : null;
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

        const badgeStyles = isDark
            ? (DARK_BADGE_STYLES[effectiveLogType] || 'bg-slate-500/20 text-slate-300 border-slate-500/30')
            : (LIGHT_BADGE_STYLES[effectiveLogType] || 'bg-slate-100 text-slate-700 border-slate-300');

        const typeText = {
            created: isEn ? 'Created By' : 'Isu Dibuat Oleh',
            edited: isEn ? 'Reporter Edit' : 'Diedit Pelapor',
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
            delete_requested: isEn ? 'Delete Requested' : 'Ajukan Hapus',
            delete_rejected: isEn ? 'Delete Rejected' : 'Hapus Ditolak',
            deleted: isEn ? 'Deleted' : 'Dihapus',
        }[effectiveLogType] || effectiveLogType;

        const hasWorkersRow = showWorkers && Array.isArray(log.workers) && log.workers.length > 0;
        const waElement = renderWaStatus(log);

        return (
            <div
                key={log.id || idx}
                className={`p-2 rounded-lg border space-y-1 ${
                    isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-white border-sky-200 shadow-2xs'
                }`}
            >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${badgeStyles}`}>
                            {typeText}
                        </span>
                        <span className={`font-bold text-[11px] ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                            {log.actor}
                        </span>
                        {showActorDept && log.actor_dept && (
                            <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                ({resolveDeptLabel(log.actor_dept)})
                            </span>
                        )}
                    </div>
                    <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                        {formatDateTimeId(log.created_at)}
                    </span>
                </div>

                {log.message && (
                    <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {log.message}
                    </p>
                )}

                {((formatEtaDisplayWib && log.estimated_completion_at) || log.eta_cleared || log.cleared_eta || log.sla_status) && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {formatEtaDisplayWib && log.estimated_completion_at && (
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                isDark ? 'bg-sky-950/70 text-sky-300 border-sky-700/60' : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}>
                                <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                <span>
                                    Target: {formatEtaDisplayWib(log.estimated_completion_at, isEn, false)}
                                </span>
                            </span>
                        )}
                        {(log.eta_cleared || log.cleared_eta) && (
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                isDark ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-300'
                            }`}>
                                <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                <span>{isEn ? 'ETA target cleared' : 'Target selesai dikosongkan'}</span>
                            </span>
                        )}
                        {log.sla_status && (
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                log.sla_status === 'on_time'
                                    ? (isDark ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60' : 'bg-emerald-50 text-emerald-800 border-emerald-200')
                                    : (isDark ? 'bg-amber-950/70 text-amber-300 border-amber-700/60' : 'bg-amber-50 text-amber-800 border-amber-200')
                            }`}>
                                <span>
                                    {log.sla_status === 'on_time'
                                        ? (isEn ? 'SLA: On Time' : 'SLA: Tepat Waktu')
                                        : (isEn ? 'SLA: Overdue' : 'SLA: Melewati Target')}
                                </span>
                            </span>
                        )}
                    </div>
                )}

                {(hasWorkersRow || waElement) && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        {hasWorkersRow && (
                            <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? 'Team:' : 'Tim:'}{' '}
                                <strong className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                                    {log.workers.join(', ')}
                                </strong>
                            </span>
                        )}
                        {waElement}
                    </div>
                )}
            </div>
        );
    };

    const headerTitle = title || (isEn ? 'Comments & Activity Timeline' : 'Timeline Komentar & Aktivitas');

    if (!timeline.hasTransfers) {
        return (
            <div className={`p-3 rounded-xl border space-y-2 text-xs ${
                isDark ? 'bg-slate-900/90 border-sky-900/50' : 'bg-sky-50/60 border-sky-200'
            }`}>
                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-sky-400' : 'text-sky-800'}`}>
                    <History className="w-3.5 h-3.5" />
                    <span>{`${headerTitle} (${timeline.activityLogs.length})`}</span>
                </div>
                <div className="space-y-1.5 pl-2.5 border-l-2 border-sky-500/40">
                    {timeline.activityLogs.map((log, idx) => renderLogCard(log, idx, timeline.activityLogs))}
                </div>
            </div>
        );
    }

    const issueKey = issue?.id ?? 'issue';
    const togglePhase = (phase) => {
        const key = `${issueKey}:${phase.index}`;
        const defaultOpen = phase.isCurrent || phase.logs.length <= 8;
        setToggledPhases((prev) => ({
            ...prev,
            [key]: !(prev[key] !== undefined ? prev[key] : defaultOpen),
        }));
    };

    return (
        <div className={`p-3 rounded-xl border space-y-2.5 text-xs ${
            isDark ? 'bg-slate-900/90 border-sky-900/50' : 'bg-sky-50/60 border-sky-200'
        }`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-sky-400' : 'text-sky-800'}`}>
                    <History className="w-3.5 h-3.5" />
                    <span>{`${headerTitle} (${timeline.displayedLogs})`}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/35' : 'bg-white text-sky-700 border-sky-300'
                }`}>
                    {timeline.phases.length} {isEn ? 'Dept Phases' : 'Fase Dept'}
                </span>
            </div>

            <div className="space-y-2">
                {timeline.phases.map((phase) => {
                    const key = `${issueKey}:${phase.index}`;
                    const defaultOpen = phase.isCurrent || phase.logs.length <= 8;
                    const isOpen = toggledPhases[key] !== undefined ? toggledPhases[key] : defaultOpen;
                    const durationLabel = formatPhaseDuration(phase.heldMinutes, isEn);
                    const startText = phase.startAt ? formatDateTimeId(phase.startAt) : '-';
                    const endText = phase.endAt
                        ? formatDateTimeId(phase.endAt)
                        : (isEn ? 'Now' : 'Sekarang');
                    const hist = phase.outgoingTransfer;
                    const handoverAt = hist ? (hist.decided_at || hist.transferred_at || null) : null;
                    const handoverWaEntry = phase.outgoingTransferLog || hist;
                    const handoverWa = handoverWaEntry ? renderWaStatus(handoverWaEntry) : null;

                    return (
                        <div key={phase.index} className="space-y-1.5">
                            <div className={`rounded-lg border overflow-hidden ${
                                phase.isCurrent
                                    ? (isDark ? 'border-emerald-500/40 bg-slate-950/75' : 'border-emerald-300 bg-white shadow-2xs')
                                    : (isDark ? 'border-slate-800 bg-slate-950/55' : 'border-sky-200 bg-white/90 shadow-2xs')
                            }`}>
                                <button
                                    type="button"
                                    onClick={() => togglePhase(phase)}
                                    className={`w-full text-left px-2.5 py-2 flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                                        phase.isCurrent
                                            ? (isDark ? 'hover:bg-emerald-950/30 bg-emerald-950/20' : 'hover:bg-emerald-50/70 bg-emerald-50/40')
                                            : (isDark ? 'hover:bg-slate-900/80 bg-slate-900/50' : 'hover:bg-sky-50/80 bg-sky-50/50')
                                    }`}
                                >
                                    <div className="flex items-start gap-1.5 min-w-0">
                                        {isOpen
                                            ? <ChevronDown className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                            : <ChevronRight className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                        }
                                        <div className="space-y-0.5 min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className={`font-bold text-[11px] ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                    {isEn ? `Phase ${phase.phaseNumber}` : `Fase ${phase.phaseNumber}`} · {resolveDeptLabel(phase.dept)}
                                                </span>
                                                {phase.isCurrent && !phase.isResolvedEnd && (
                                                    <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                        isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                    }`}>
                                                        {isEn ? 'Active' : 'Aktif'}
                                                    </span>
                                                )}
                                                {phase.isResolvedEnd && (
                                                    <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                        isDark ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-sky-100 text-sky-800 border-sky-300'
                                                    }`}>
                                                        {isEn ? 'Resolved' : 'Selesai'}
                                                    </span>
                                                )}
                                            </div>
                                            <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {startText} — {endText}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                                        {durationLabel && (
                                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${
                                                isDark ? 'bg-slate-800 text-amber-300 border-slate-700' : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}>
                                                <Clock className="w-2.5 h-2.5 shrink-0" />
                                                <span>{durationLabel}</span>
                                            </span>
                                        )}
                                        <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${
                                            isDark ? 'bg-slate-800/90 text-slate-300 border-slate-700' : 'bg-slate-100 text-slate-700 border-slate-200'
                                        }`}>
                                            {phase.logs.length} {isEn ? (phase.logs.length === 1 ? 'log' : 'logs') : 'aktivitas'}
                                        </span>
                                    </div>
                                </button>

                                {isOpen && (
                                    <div className="p-2 pt-1.5">
                                        <div className={`space-y-1.5 pl-2.5 border-l-2 ${
                                            phase.isCurrent ? 'border-emerald-500/40' : 'border-sky-500/40'
                                        }`}>
                                            {phase.logs.length === 0 ? (
                                                <div className={`p-2 rounded-lg border border-dashed text-[11px] italic ${
                                                    isDark ? 'border-slate-800 text-slate-400 bg-slate-900/40' : 'border-slate-300 text-slate-500 bg-slate-50/70'
                                                }`}>
                                                    {isEn
                                                        ? 'No activity or updates in this department yet.'
                                                        : 'Belum ada aktivitas / update di departemen ini.'}
                                                </div>
                                            ) : (
                                                phase.logs.map((log, idx) => renderLogCard(log, idx, phase.logs))
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {hist && (
                                <div className={`mx-1 px-2.5 py-2 rounded-lg border space-y-1 ${
                                    isDark
                                        ? 'bg-amber-950/30 border-amber-500/35 text-amber-200'
                                        : 'bg-amber-50/90 border-amber-300 text-amber-950'
                                }`}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="inline-flex items-center gap-1.5 font-bold text-[11px] flex-wrap">
                                            <ArrowRightLeft className={`w-3 h-3 shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                                            <span>{isEn ? 'Transferred:' : 'Dialihkan:'}</span>
                                            <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                                                {resolveDeptLabel(hist.from_department)}
                                            </span>
                                            <span className="text-amber-500">➔</span>
                                            <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                                                {resolveDeptLabel(hist.to_department)}
                                            </span>
                                        </span>
                                        {handoverAt && (
                                            <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {formatDateTimeId(handoverAt)}
                                            </span>
                                        )}
                                    </div>
                                    {hist.reason && (
                                        <p className={`text-[10.5px] italic leading-snug ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                            "{hist.reason}"
                                        </p>
                                    )}
                                    {(hist.transferred_by || hist.decided_by || handoverWa) && (
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            {(hist.transferred_by || hist.decided_by) && (
                                                <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                                    {hist.transferred_by && (
                                                        <>
                                                            {isEn ? 'By:' : 'Oleh:'} <strong>{hist.transferred_by}</strong>
                                                        </>
                                                    )}
                                                    {hist.decided_by && (
                                                        <span className={hist.transferred_by ? 'ml-2' : ''}>
                                                            (ACC: <strong>{hist.decided_by}</strong>)
                                                        </span>
                                                    )}
                                                </span>
                                            )}
                                            {handoverWa}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
