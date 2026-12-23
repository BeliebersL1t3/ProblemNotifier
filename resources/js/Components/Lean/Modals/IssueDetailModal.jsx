import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowRightLeft,
    Award,
    Bell,
    BellRing,
    Building2,
    Camera,
    Check,
    CheckCircle2,
    Clock,
    ExternalLink,
    Eye,
    FileText,
    Lock,
    MapPin,
    MessageSquare,
    PauseCircle,
    Pencil,
    Play,
    RotateCcw,
    Send,
    SlidersHorizontal,
    Trash2,
    User,
    Users,
    Wrench,
    X,
    XCircle,
} from 'lucide-react';
import { TravelingIssueModal } from '@/Components/CampusFix/TravelingIssueModal';
import IssueActivityTimeline from '@/Components/CampusFix/IssueActivityTimeline';
import { ImageWithSkeleton } from '@/Components/CampusFix/SkeletonUI';
import { getEtaBadgeInfo, formatEtaDisplayWib } from '@/Components/CampusFix/EtaPickerField';
import { resolveIssueResortAndZone } from '@/constants/locations';
import { normalizeDepartment } from '@/constants/staff';

export default function IssueDetailModal({
    activeDetailIssue,
    detailOriginRect,
    isDetailModalClosing,
    closeDetailIssue,
    disableEscape,
    isDark,
    isEn,
    currentUser,
    myName,
    myDept,
    canManageIssue,
    canManageIssuePin,
    isTransferredOutForCurrentView,
    getEditEligibility,
    formatEditCountdown,
    visibleColumns,
    columnDefs,
    activeColumnCount,
    nowMs,
    workerRawDeptByName,
    workerDeptByName,
    isSubmitting,
    renderModalBufferOverlay,
    formatHeldMinutes,
    formatDeptDisplay,
    formatDateTimeId,
    formatRelativeTime,
    getEtaChipClasses,
    renderReporterWaBadge,
    handleNavigateToMap,
    handleStartPinningFromModal,
    handleAcceptTransfer,
    setRejectTransferReason,
    setShowRejectTransferModal,
    handleCancelTransfer,
    openClaimModal,
    openProgressModal,
    openPendingModal,
    openResolveModal,
    openTransferModal,
    openDeleteModal,
    setShowRejectDeleteModal,
    openEditModal,
    openReopenModal,
    setLightboxImage,
    setShowColumnModal,
    setShowRequestDeleteModal,
}) {
    const [selectedCycleIndex, setSelectedCycleIndex] = useState(0);
    const [showAllCycleLogs, setShowAllCycleLogs] = useState(false);

    useEffect(() => {
        setSelectedCycleIndex(0);
        setShowAllCycleLogs(false);
    }, [activeDetailIssue?.id]);

    const cycleView = useMemo(() => {
        if (!activeDetailIssue) return null;

        const reopenHistory = Array.isArray(activeDetailIssue.reopen_history) ? activeDetailIssue.reopen_history : [];
        const reopenCount = Math.max(Number(activeDetailIssue.reopen_count || 0), reopenHistory.length);
        const hasCycleSwitcher = reopenHistory.length > 0;
        const latestCycleIndex = reopenHistory.length;
        const safeCycleIndex = hasCycleSwitcher ? Math.min(selectedCycleIndex, latestCycleIndex) : 0;
        const isInitialCycle = safeCycleIndex === 0;
        const isLatestCycle = !hasCycleSwitcher || safeCycleIndex === latestCycleIndex;
        const isHistoricalCycle = hasCycleSwitcher && !isLatestCycle;
        const currentReopenEntry = safeCycleIndex > 0 ? reopenHistory[safeCycleIndex - 1] : null;
        const archivedResolutionEntry = isHistoricalCycle ? reopenHistory[safeCycleIndex] : null;

        const rawLogs = Array.isArray(activeDetailIssue.progress_logs) ? activeDetailIssue.progress_logs : [];
        const rawTransfers = Array.isArray(activeDetailIssue.transfer_history) ? activeDetailIssue.transfer_history : [];

        let cycleLogs = rawLogs;
        let cycleTransfers = rawTransfers;

        if (hasCycleSwitcher && !showAllCycleLogs) {
            const reopenLogIndices = [];
            rawLogs.forEach((log, i) => {
                if (log?.type === 'reopen') {
                    reopenLogIndices.push(i);
                }
            });

            const startMsRaw = safeCycleIndex === 0 ? -Infinity : Date.parse(reopenHistory[safeCycleIndex - 1]?.reopened_at || '');
            const endMsRaw = safeCycleIndex < reopenHistory.length ? Date.parse(reopenHistory[safeCycleIndex]?.reopened_at || '') : Infinity;
            const cycleStartMs = Number.isFinite(startMsRaw) ? startMsRaw : -Infinity;
            const cycleEndMs = Number.isFinite(endMsRaw) ? endMsRaw : Infinity;

            if (reopenLogIndices.length === reopenHistory.length) {
                cycleLogs = safeCycleIndex === 0
                    ? rawLogs.slice(0, reopenLogIndices[0])
                    : rawLogs.slice(
                        reopenLogIndices[safeCycleIndex - 1],
                        safeCycleIndex < reopenLogIndices.length ? reopenLogIndices[safeCycleIndex] : undefined
                    );
            } else {
                cycleLogs = rawLogs.filter((log) => {
                    const ts = Date.parse(log?.created_at || '');
                    if (!Number.isFinite(ts)) return isInitialCycle;
                    return ts >= cycleStartMs && ts < cycleEndMs;
                });
            }

            cycleTransfers = rawTransfers.filter((tr) => {
                const ts = Date.parse(tr?.decided_at || tr?.transferred_at || '');
                if (!Number.isFinite(ts)) return isInitialCycle;
                return ts >= cycleStartMs && ts < cycleEndMs;
            });
        }

        const timelineIssue = (!hasCycleSwitcher || showAllCycleLogs)
            ? activeDetailIssue
            : {
                ...activeDetailIssue,
                progress_logs: cycleLogs,
                transfer_history: cycleTransfers,
            };

        return {
            reopenHistory,
            reopenCount,
            hasCycleSwitcher,
            latestCycleIndex,
            safeCycleIndex,
            isInitialCycle,
            isLatestCycle,
            isHistoricalCycle,
            currentReopenEntry,
            archivedResolutionEntry,
            cycleTitle: isInitialCycle
                ? (isEn ? 'Initial Report' : 'Laporan Awal')
                : (isEn ? `Reopen #${safeCycleIndex}` : `Pengulangan #${safeCycleIndex}`),
            reporterLabel: isInitialCycle
                ? (isEn ? 'Reporter' : 'Pelapor')
                : (isEn ? `Reporter (Reopen #${safeCycleIndex})` : `Pelapor (Pengulangan #${safeCycleIndex})`),
            reporterName: isInitialCycle
                ? activeDetailIssue.reporter_name
                : (currentReopenEntry?.reopened_by || activeDetailIssue.reporter_name),
            reporterDept: isInitialCycle
                ? activeDetailIssue.reporter_dept
                : (currentReopenEntry?.reopened_by_dept || null),
            timeLabel: isInitialCycle
                ? (isEn ? 'Reported Time' : 'Waktu Pelaporan')
                : (isEn ? `Reopened Time (#${safeCycleIndex})` : `Waktu Dibuka Lagi (#${safeCycleIndex})`),
            reportedAt: isInitialCycle
                ? activeDetailIssue.created_at
                : (currentReopenEntry?.reopened_at || activeDetailIssue.created_at),
            reportedAtHuman: isInitialCycle ? activeDetailIssue.created_at_human : null,
            descLabel: isInitialCycle
                ? (isEn ? 'Issue Description' : 'Deskripsi Masalah')
                : (isEn ? `Reopen Reason (#${safeCycleIndex})` : `Alasan Dibuka Lagi (#${safeCycleIndex})`),
            description: isInitialCycle
                ? (activeDetailIssue.description || '')
                : (currentReopenEntry?.reason || ''),
            originalDescReference: !isInitialCycle && activeDetailIssue.description ? activeDetailIssue.description : null,
            timelineIssue,
        };
    }, [activeDetailIssue, selectedCycleIndex, showAllCycleLogs, isEn]);

    return (
        <TravelingIssueModal
            isOpen={Boolean(activeDetailIssue)}
            originRect={detailOriginRect}
            isClosing={isDetailModalClosing}
            onRequestClose={closeDetailIssue}
            disableEscape={disableEscape}
            panelClassName={`relative w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col liquid-glass-modal ${
                isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
            }`}
        >
            {({ contentStyle }) =>
                activeDetailIssue ? (
                    <>
                    {renderModalBufferOverlay('acc')}
                    {/* Header Modal */}
                    <div className={`p-4 border-b flex items-start justify-between gap-3 liquid-glass-subtle ${
                        isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                    }`}>
                        <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                {visibleColumns.id && (
                                    <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border ${
                                        isDark ? 'text-amber-300 bg-slate-800 border-slate-700' : 'text-amber-800 bg-amber-50 border-amber-300'
                                    }`}>
                                        #{activeDetailIssue.issue_code || ('LEAN-' + activeDetailIssue.id)}
                                    </span>
                                )}
                                {visibleColumns.status && (
                                    <span className="text-[11px] font-bold">
                                        {activeDetailIssue.status === 'open' && (
                                            <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Open
                                            </span>
                                        )}
                                        {activeDetailIssue.status === 'in_progress' && (
                                            <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> {isEn ? 'In Progress' : 'Progress'}
                                            </span>
                                        )}
                                        {activeDetailIssue.status === 'pending' && (
                                            <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-orange-500" /> Pending
                                            </span>
                                        )}
                                        {activeDetailIssue.status === 'resolved' && (
                                            <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                            }`}>
                                                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> {isEn ? 'Resolved' : 'Selesai'}
                                            </span>
                                        )}
                                    </span>
                                )}
                                {Number(activeDetailIssue.total_pending_minutes || 0) > 0 && (
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                        isDark ? 'bg-orange-500/15 text-orange-300 border-orange-500/40' : 'bg-orange-50 text-orange-800 border-orange-300'
                                    }`} title={isEn ? 'Total accumulated Pending pause duration' : 'Total akumulasi waktu jeda Pending'}>
                                        <PauseCircle className="w-3 h-3 text-orange-500" />
                                        {isEn ? 'Paused' : 'Jeda'} {formatHeldMinutes(activeDetailIssue.total_pending_minutes)}
                                    </span>
                                )}
                                {Number(activeDetailIssue.reopen_count || 0) > 0 && (
                                    <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 tabular-nums ${
                                            isDark ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' : 'bg-purple-100 text-purple-800 border-purple-300'
                                        }`}
                                        title={
                                            isEn
                                                ? `Same ticket reopened ${activeDetailIssue.reopen_count} time(s)`
                                                : `Tiket yang sama dibuka lagi sebanyak ${activeDetailIssue.reopen_count}x`
                                        }
                                    >
                                        <RotateCcw className="w-3 h-3 text-purple-500" />
                                        {isEn ? `Reopened ${activeDetailIssue.reopen_count}x` : `Dibuka Lagi ${activeDetailIssue.reopen_count}x`}
                                    </span>
                                )}
                            </div>
                            {visibleColumns.title ? (
                                <h3 className={`font-bold text-base leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {activeDetailIssue.title}
                                </h3>
                            ) : (
                                <h3 className={`font-bold text-sm italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn ? 'Field Issue Details' : 'Detail Isu Lapangan'}
                                </h3>
                            )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            {activeDetailIssue.map_x != null && activeDetailIssue.map_y != null ? (
                                <button
                                    type="button"
                                    onClick={() => handleNavigateToMap(activeDetailIssue)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                        isDark
                                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/40 ring-1 ring-emerald-400/30'
                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200'
                                    }`}
                                    title={isEn ? 'Show and focus on the Island Map' : 'Tampilkan dan fokuskan di Peta Lapangan'}
                                >
                                    <MapPin className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Show on Map' : 'Tampilkan di Map'}</span>
                                </button>
                            ) : (
                                canManageIssuePin(activeDetailIssue) && !resolveIssueResortAndZone(activeDetailIssue).isOffice && (
                                    <button
                                        type="button"
                                        onClick={() => handleStartPinningFromModal(activeDetailIssue)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                            isDark
                                                ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-950/40 ring-1 ring-amber-400/30'
                                                : 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-200'
                                        }`}
                                        title={isEn ? 'Drop a pin for this issue on the Island Map' : 'Tentukan dan letakkan titik pin isu ini di peta'}
                                    >
                                        <MapPin className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Place on Map' : 'Letakkan di Map'}</span>
                                    </button>
                                )
                            )}
                            <button
                                type="button"
                                onClick={closeDetailIssue}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                }`}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* Body Modal (Scrollable) */}
                    <div className="p-4 overflow-y-auto space-y-4 flex-1" style={contentStyle}>
                        {/* BANNER PENGAJUAN PENGALIHAN MENUNGGU ACC */}
                        {activeDetailIssue.status !== 'resolved' && activeDetailIssue.pending_transfer && (() => {
                            const pt = activeDetailIssue.pending_transfer;
                            return (
                                <div className={`p-3 rounded-xl border space-y-2.5 ${
                                    isDark ? 'bg-amber-950/35 border-amber-500/45 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-950'
                                }`}>
                                    <div className="flex items-start justify-between gap-2 flex-wrap">
                                        <div className="flex items-start gap-2 min-w-0">
                                            <ArrowRightLeft className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                            <div className="text-xs leading-snug space-y-0.5">
                                                <p className="font-bold flex items-center gap-1.5 flex-wrap">
                                                    <span>{isEn ? 'Department Transfer Pending ACC' : 'Pengajuan Pengalihan Menunggu ACC'}</span>
                                                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${
                                                        isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                    }`}>
                                                        {formatDeptDisplay(pt.from_department)} ➔ {formatDeptDisplay(pt.to_department)}
                                                    </span>
                                                </p>
                                                <p className={`text-[11px] ${isDark ? 'text-amber-200/90' : 'text-amber-900/90'}`}>
                                                    {isEn ? 'Requested by' : 'Diajukan oleh'} <strong>{pt.requested_by}</strong>: "{pt.reason}"
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {(activeDetailIssue.can_decide_transfer || activeDetailIssue.can_cancel_transfer) && (
                                        <div className="flex items-center gap-2 flex-wrap pt-0.5">
                                            {activeDetailIssue.can_decide_transfer && (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => handleAcceptTransfer(activeDetailIssue)}
                                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                                                    >
                                                        <Check className="w-3.5 h-3.5" />
                                                        <span>{isEn ? 'ACC Accept Transfer' : 'ACC Terima Pengalihan'}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => {
                                                            setRejectTransferReason('');
                                                            setShowRejectTransferModal(activeDetailIssue);
                                                        }}
                                                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white keep-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                                                    >
                                                        <XCircle className="w-3.5 h-3.5" />
                                                        <span>{isEn ? 'Reject Transfer' : 'Tolak Pengalihan'}</span>
                                                    </button>
                                                </>
                                            )}
                                            {activeDetailIssue.can_cancel_transfer && (
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => handleCancelTransfer(activeDetailIssue)}
                                                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                                        isDark
                                                            ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                                                            : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                                    }`}
                                                >
                                                    <RotateCcw className="w-3 h-3" />
                                                    <span>{isEn ? 'Cancel Request' : 'Batalkan Pengalihan'}</span>
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* PANEL AKSI STATUS & HAK AKSES DEPARTEMEN */}
                        {activeDetailIssue.status !== 'resolved' && (
                            canManageIssue(activeDetailIssue) ? (
                                <div className={`p-3 rounded-xl border space-y-2 ${
                                    isDark ? 'bg-slate-800/70 border-emerald-500/30' : 'bg-emerald-50/60 border-emerald-200'
                                }`}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className={`text-[11px] font-bold flex items-center gap-1.5 ${
                                            isDark ? 'text-emerald-300' : 'text-emerald-800'
                                        }`}>
                                            <Wrench className="w-3.5 h-3.5" />
                                            {isEn ? 'Manage Issue Status & Progress' : 'Kelola Status & Progress Isu'}
                                        </span>
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                                            isDark ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300' : 'bg-white border-emerald-300 text-emerald-700'
                                        }`}>
                                            {currentUser?.is_admin ? (isEn ? 'Admin Access' : 'Akses Admin') : `Dept: ${formatDeptDisplay(myDept)}`}
                                        </span>
                                    </div>
                                    {cycleView?.hasCycleSwitcher && (
                                        <div className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 flex-wrap text-[10.5px] ${
                                            isDark
                                                ? 'bg-purple-950/35 border-purple-500/35 text-purple-200'
                                                : 'bg-purple-50 border-purple-200 text-purple-800'
                                        }`}>
                                            <span className="inline-flex items-center gap-1 font-semibold">
                                                <RotateCcw className="w-3 h-3 text-purple-500 shrink-0" />
                                                {cycleView.isHistoricalCycle
                                                    ? (isEn
                                                        ? `Actions apply to active Reopen #${cycleView.latestCycleIndex}`
                                                        : `Aksi berlaku untuk Pengulangan #${cycleView.latestCycleIndex} (Aktif)`)
                                                    : (isEn
                                                        ? `Active Cycle: Reopen #${cycleView.latestCycleIndex}`
                                                        : `Siklus Aktif: Pengulangan #${cycleView.latestCycleIndex}`)}
                                            </span>
                                            {cycleView.isHistoricalCycle && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedCycleIndex(cycleView.latestCycleIndex)}
                                                    className={`font-bold underline cursor-pointer ${
                                                        isDark ? 'text-purple-300 hover:text-purple-100' : 'text-purple-700 hover:text-purple-900'
                                                    }`}
                                                >
                                                    {isEn
                                                        ? `View Reopen #${cycleView.latestCycleIndex} →`
                                                        : `Lihat Pengulangan #${cycleView.latestCycleIndex} →`}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    <div className={`grid gap-2 ${
                                        activeDetailIssue.status === 'open'
                                            ? 'grid-cols-2'
                                            : activeDetailIssue.status === 'pending'
                                            ? 'grid-cols-3'
                                            : 'grid-cols-4'
                                    }`}>
                                        {(activeDetailIssue.status === 'open' || activeDetailIssue.status === 'pending') && (() => {
                                            const isPend = activeDetailIssue.status === 'pending';
                                            const fullTitle = isPend
                                                ? (isEn ? 'Resume Progress' : 'Lanjutkan Progress')
                                                : (isEn ? 'Start Working' : 'Mulai Kerjakan');
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => openClaimModal(activeDetailIssue)}
                                                    title={fullTitle}
                                                    aria-label={fullTitle}
                                                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                        isPend
                                                            ? (isDark
                                                                ? 'bg-sky-600/15 hover:bg-sky-600/25 border-sky-500/40 text-sky-300'
                                                                : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700')
                                                            : (isDark
                                                                ? 'bg-amber-600/15 hover:bg-amber-600/25 border-amber-500/40 text-amber-300'
                                                                : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-700')
                                                    }`}
                                                >
                                                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 ${
                                                        isPend ? 'bg-sky-600 text-white' : 'bg-amber-600 text-white'
                                                    }`}>
                                                        <Play className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                    </span>
                                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                        {isPend ? (isEn ? 'Resume' : 'Lanjut') : (isEn ? 'Start' : 'Kerjakan')}
                                                    </span>
                                                </button>
                                            );
                                        })()}

                                        {activeDetailIssue.status === 'in_progress' && (() => {
                                            const fullTitle = isEn ? 'Update Progress & Team' : 'Update Progress & Tim';
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => openProgressModal(activeDetailIssue)}
                                                    title={fullTitle}
                                                    aria-label={fullTitle}
                                                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                        isDark
                                                            ? 'bg-sky-600/15 hover:bg-sky-600/25 border-sky-500/40 text-sky-300'
                                                            : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                                                    }`}
                                                >
                                                    <span className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                        <MessageSquare className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                    </span>
                                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                        Progress
                                                    </span>
                                                </button>
                                            );
                                        })()}

                                        {(activeDetailIssue.status === 'in_progress' || activeDetailIssue.status === 'pending') && (() => {
                                            const pendingTitle = activeDetailIssue.status === 'pending'
                                                ? (isEn ? 'Update Pending Reason' : 'Update Alasan Pending')
                                                : 'Pending';
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => openPendingModal(activeDetailIssue)}
                                                    title={pendingTitle}
                                                    aria-label={pendingTitle}
                                                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                        isDark
                                                            ? 'bg-orange-600/15 hover:bg-orange-600/25 border-orange-500/40 text-orange-300'
                                                            : 'bg-orange-50 hover:bg-orange-100 border-orange-200 text-orange-700'
                                                    }`}
                                                >
                                                    <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                        <PauseCircle className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                    </span>
                                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                        Pending
                                                    </span>
                                                </button>
                                            );
                                        })()}

                                        {activeDetailIssue.status === 'in_progress' && (() => {
                                            const resolveTitle = isEn ? 'Mark Resolved' : 'Tandai Selesai';
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => openResolveModal(activeDetailIssue)}
                                                    title={resolveTitle}
                                                    aria-label={resolveTitle}
                                                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                        isDark
                                                            ? 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/40 text-emerald-300'
                                                            : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                                                    }`}
                                                >
                                                    <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                        <CheckCircle2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                    </span>
                                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                        {isEn ? 'Resolve' : 'Selesai'}
                                                    </span>
                                                </button>
                                            );
                                        })()}

                                        {(() => {
                                            const transferBlocked = Boolean(activeDetailIssue.pending_transfer);
                                            const transferTitle = transferBlocked
                                                ? (isEn ? 'Transfer request is already awaiting ACC' : 'Menunggu keputusan ACC pengalihan aktif')
                                                : (isEn ? 'Transfer to Another Dept' : 'Alihkan ke Dept Lain');
                                            return (
                                                <button
                                                    type="button"
                                                    disabled={transferBlocked}
                                                    onClick={() => openTransferModal(activeDetailIssue)}
                                                    title={transferTitle}
                                                    aria-label={transferTitle}
                                                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group disabled:opacity-45 disabled:cursor-not-allowed ${
                                                        isDark
                                                            ? 'bg-indigo-600/15 hover:bg-indigo-600/25 border-indigo-500/40 text-indigo-300'
                                                            : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                                                    }`}
                                                >
                                                    <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                        <ArrowRightLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                    </span>
                                                    <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                        {isEn ? 'Transfer' : 'Alihkan'}
                                                    </span>
                                                </button>
                                            );
                                        })()}
                                    </div>
                                </div>
                            ) : (
                                <div className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                                    isTransferredOutForCurrentView(activeDetailIssue)
                                        ? (isDark ? 'bg-indigo-950/40 border-indigo-500/40 text-indigo-200' : 'bg-indigo-50 border-indigo-300 text-indigo-900')
                                        : (isDark ? 'bg-slate-800/50 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-700')
                                }`}>
                                    {isTransferredOutForCurrentView(activeDetailIssue)
                                        ? <ArrowRightLeft className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                                        : <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                                    <div>
                                        <p className="font-bold">
                                            {isTransferredOutForCurrentView(activeDetailIssue)
                                                ? (isEn
                                                    ? `Transferred Out to ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')} (Read-Only)`
                                                    : `Dialihkan ke ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')} (Lihat Saja)`)
                                                : (isEn ? 'View-Only Mode' : 'Mode Lihat Saja')}
                                        </p>
                                        <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                            {isTransferredOutForCurrentView(activeDetailIssue)
                                                ? (isEn
                                                    ? `Confirmation trail: current live status is "${activeDetailIssue.status}". Ownership now belongs to ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}.`
                                                    : `Jejak konfirmasi: status aktif saat ini "${activeDetailIssue.status}". Kendali tiket kini berada di ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}.`)
                                                : (!currentUser
                                                    ? (isEn
                                                        ? 'Please log in with the handling department account to update this issue status.'
                                                        : 'Silakan login terlebih dahulu menggunakan akun departemen penangan untuk mengubah status isu.')
                                                    : (isEn
                                                        ? `You are logged in as ${myName} (${formatDeptDisplay(myDept)}). Only owners of the assigned department (${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}) or Admin can update this issue status.`
                                                        : `Anda masuk sebagai ${myName} (${myDept}). Hanya pemilik departemen penangan (${(activeDetailIssue.target_departments || []).join(', ')}) atau Admin yang dapat mengubah status isu ini.`))}
                                        </p>
                                    </div>
                                </div>
                            )
                        )}

                        {/* BANNER PERMINTAAN HAPUS KE ADMIN (PENDING ATAU DITOLAK) */}
                        {(() => {
                            const logs = Array.isArray(activeDetailIssue.progress_logs) ? activeDetailIssue.progress_logs : [];
                            const deleteEvents = logs.filter((l) => l && (l.type === 'delete_requested' || l.type === 'delete_rejected'));
                            if (deleteEvents.length === 0) return null;
                            const latestEvent = deleteEvents[deleteEvents.length - 1];
                            const reqCount = deleteEvents.filter((l) => l.type === 'delete_requested').length;

                            if (latestEvent.type === 'delete_rejected') {
                                const rejReason = latestEvent.rejection_reason || latestEvent.message || '';
                                return (
                                    <div className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                                        isDark ? 'bg-amber-950/30 border-amber-500/35 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-950'
                                    }`}>
                                        <XCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                        <div className="text-[11px] leading-snug space-y-0.5">
                                            <p className="font-bold">
                                                {isEn ? 'Deletion Request Rejected by Admin' : 'Pengajuan Hapus Ditolak Admin'}
                                            </p>
                                            <p className={isDark ? 'text-amber-200/90' : 'text-amber-900/90'}>
                                                <strong>{latestEvent.actor}</strong> (Admin): "{rejReason}"
                                                {latestEvent.rejected_requester ? ` • ${isEn ? 'Requested by:' : 'Pemohon:'} ${latestEvent.rejected_requester}` : ''}
                                            </p>
                                            {latestEvent.created_at && (
                                                <p className={`text-[10px] ${isDark ? 'text-amber-300/70' : 'text-amber-800/75'}`}>
                                                    {formatDateTimeId(latestEvent.created_at)}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                );
                            }

                            const reqReasonText = latestEvent.reason || '';
                            return (
                                <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                    isDark ? 'bg-rose-950/35 border-rose-500/40 text-rose-100' : 'bg-rose-50 border-rose-300 text-rose-950'
                                }`}>
                                    <div className="flex items-start gap-2 min-w-0">
                                        <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                        <div className="text-[11px] leading-snug space-y-0.5">
                                            <p className="font-bold">
                                                {isEn ? 'Deletion Requested to Admin' : 'Pengajuan Hapus Dikirim ke Admin'}
                                                {reqCount > 1 ? ` (${reqCount}x)` : ''}
                                            </p>
                                            <p className={isDark ? 'text-rose-200/90' : 'text-rose-900/90'}>
                                                <strong>{latestEvent.actor}</strong>
                                                {latestEvent.actor_dept ? ` (${formatDeptDisplay(latestEvent.actor_dept)})` : ''}: "{reqReasonText || latestEvent.message}"
                                            </p>
                                            {latestEvent.created_at && (
                                                <p className={`text-[10px] ${isDark ? 'text-rose-300/70' : 'text-rose-700/75'}`}>
                                                    {formatDateTimeId(latestEvent.created_at)}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    {currentUser?.is_admin && (
                                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => openDeleteModal(
                                                    activeDetailIssue,
                                                    `[Permintaan ${latestEvent.actor}] ${reqReasonText}`.trim()
                                                )}
                                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                                <span>{isEn ? 'Delete Ticket Now' : 'Hapus Tiket Sekarang'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setShowRejectDeleteModal(activeDetailIssue)}
                                                className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                                                    isDark
                                                        ? 'bg-slate-800 hover:bg-slate-700 border-amber-500/40 text-amber-300'
                                                        : 'bg-white hover:bg-amber-50 border-amber-300 text-amber-800'
                                                }`}
                                            >
                                                <XCircle className="w-3.5 h-3.5 text-amber-500" />
                                                <span>{isEn ? 'Reject Request' : 'Tolak Permintaan'}</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* PANEL EDIT LAPORAN KHUSUS PELAPOR (OPEN, <= 30 MENIT, MAKS 2X) */}
                        {(() => {
                            const editMeta = getEditEligibility(activeDetailIssue);
                            if (!editMeta.allowed) return null;
                            const countdownPillClass = editMeta.isCritical
                                ? (isDark ? 'bg-rose-500/25 text-rose-200 border-rose-500/50 animate-pulse' : 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse')
                                : editMeta.isUrgent
                                ? (isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/45' : 'bg-amber-100 text-amber-800 border-amber-300')
                                : (isDark ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/45' : 'bg-indigo-100 text-indigo-800 border-indigo-300');
                            return (
                                <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                    isDark ? 'bg-indigo-950/35 border-indigo-500/35 text-indigo-200' : 'bg-indigo-50 border-indigo-300 text-indigo-900'
                                }`}>
                                    <div className="flex items-start gap-2 min-w-0">
                                        <Pencil className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                                        <div className="text-[11px] leading-snug space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="font-bold">
                                                    {isEn
                                                        ? `Edit Report (${editMeta.remainingEdits}/2 edits left)`
                                                        : `Edit Laporan (Sisa ${editMeta.remainingEdits}/2 edit)`}
                                                </p>
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums border ${countdownPillClass}`}>
                                                    <Clock className="w-3 h-3" />
                                                    <span>{formatEditCountdown(editMeta.remainingSeconds)} {isEn ? 'left' : 'tersisa'}</span>
                                                </span>
                                            </div>
                                            <p className={`text-[10.5px] ${isDark ? 'text-indigo-300/80' : 'text-indigo-800/80'}`}>
                                                {isEn
                                                    ? 'You can refine description, location, or photo while status is still Open (Title stays locked).'
                                                    : 'Anda dapat memperbaiki deskripsi, lokasi, atau foto selama status masih Open (Judul tetap terkunci).'}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openEditModal(activeDetailIssue)}
                                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                    >
                                        <Pencil className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Edit Report' : 'Edit Laporan'}</span>
                                    </button>
                                </div>
                            );
                        })()}

                        {/* PANEL REOPEN TIKET SELESAI (HANYA ADMIN / HOD DEPARTEMEN) */}
                        {activeDetailIssue.status === 'resolved' && activeDetailIssue.can_reopen && (
                            <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                isDark ? 'bg-amber-950/30 border-amber-500/35 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
                            }`}>
                                <div className="flex items-start gap-2 min-w-0">
                                    <RotateCcw className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                    <div className="text-[11px] leading-snug">
                                        <p className="font-bold">
                                            {isEn ? 'Issue recurred or closed prematurely?' : 'Masalah muncul lagi atau ditutup terlalu cepat?'}
                                        </p>
                                        <p className={`text-[10.5px] ${isDark ? 'text-amber-300/80' : 'text-amber-800/80'}`}>
                                            {isEn
                                                ? 'Supervisor/HOD & Admin can reopen this ticket cleanly with an audited reason.'
                                                : 'Supervisor/HOD & Admin dapat membuka kembali tiket ini dengan alasan yang tercatat di Audit Trail.'}
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => openReopenModal(activeDetailIssue)}
                                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Reopen Ticket' : 'Buka Kembali'}</span>
                                </button>
                            </div>
                        )}

                        {/* Callout Alasan Pending Aktif */}
                        {(!cycleView || cycleView.isLatestCycle) && activeDetailIssue.status === 'pending' && activeDetailIssue.pending_reason && (
                            <div className={`p-3 rounded-xl border space-y-1 text-xs ${
                                isDark ? 'bg-orange-950/40 border-orange-500/40 text-orange-200' : 'bg-orange-50 border-orange-300 text-orange-900'
                            }`}>
                                <div className="flex items-center justify-between gap-2 font-bold">
                                    <span className="flex items-center gap-1.5">
                                        <PauseCircle className="w-4 h-4 text-orange-500" />
                                        {isEn ? 'Pending Status' : 'Status Pending'}
                                    </span>
                                    {activeDetailIssue.pending_since && (
                                        <span className="text-[10px] font-medium opacity-80">
                                            {isEn ? 'Since:' : 'Sejak:'} {formatDateTimeId(activeDetailIssue.pending_since)}
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs leading-relaxed">
                                    {isEn ? 'Reason:' : 'Alasan:'} <strong>{activeDetailIssue.pending_reason}</strong>
                                </p>
                            </div>
                        )}

                        {/* Riwayat Pending Lengkap (Tetap Tampil Meski Status Sudah Selesai) */}
                        {Array.isArray(activeDetailIssue.pending_history) && activeDetailIssue.pending_history.length > 0 && (
                            <div className={`p-3 rounded-xl border space-y-2 text-xs ${
                                isDark ? 'bg-orange-950/25 border-orange-500/30 text-orange-100' : 'bg-orange-50/70 border-orange-200 text-orange-950'
                            }`}>
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <span className="font-bold flex items-center gap-1.5 text-[11px]">
                                        <PauseCircle className="w-3.5 h-3.5 text-orange-500" />
                                        {isEn
                                            ? `Pending History (${activeDetailIssue.pending_history.length})`
                                            : `Riwayat Pending (${activeDetailIssue.pending_history.length})`}
                                    </span>
                                    {Number(activeDetailIssue.total_pending_minutes || 0) > 0 && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                            isDark ? 'bg-orange-500/20 border-orange-500/40 text-orange-200' : 'bg-white border-orange-300 text-orange-800'
                                        }`}>
                                            {isEn ? 'Total:' : 'Total:'} {formatHeldMinutes(activeDetailIssue.total_pending_minutes)}
                                        </span>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    {activeDetailIssue.pending_history.map((entry, idx) => (
                                        <div
                                            key={`${entry.started_at || idx}-${idx}`}
                                            className={`p-2 rounded-lg border text-[11px] space-y-1 ${
                                                isDark ? 'bg-slate-900/60 border-orange-500/20' : 'bg-white/90 border-orange-200/80'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between gap-2 font-bold">
                                                <span className={isDark ? 'text-orange-300' : 'text-orange-800'}>
                                                    Pending {idx + 1}
                                                </span>
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                                    isDark ? 'bg-orange-500/15 text-orange-200' : 'bg-orange-100 text-orange-800'
                                                }`}>
                                                    {formatHeldMinutes(entry.duration_minutes ?? 0) || '0m'}
                                                </span>
                                            </div>
                                            <p className="leading-snug">
                                                <span className="font-semibold opacity-80">Open ({formatDateTimeId(entry.started_at)}):</span>{' '}
                                                {entry.reason || '-'}
                                            </p>
                                            <p className="leading-snug">
                                                <span className="font-semibold opacity-80">Close ({formatDateTimeId(entry.ended_at)}):</span>{' '}
                                                {entry.close_reason || (entry.ended_by ? (isEn ? `Closed by ${entry.ended_by}` : `Ditutup oleh ${entry.ended_by}`) : '-')}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Riwayat Dibuka Lagi (Interactive Cycle Switcher) — Default: Laporan Awal */}
                        {cycleView && cycleView.reopenCount > 0 && (() => {
                            const { reopenHistory, reopenCount, hasCycleSwitcher, latestCycleIndex, safeCycleIndex } = cycleView;
                            const ticketCode = activeDetailIssue.issue_code || `LEAN-${activeDetailIssue.id}`;

                            return (
                                <div className={`p-3 rounded-xl border space-y-2 text-xs ${
                                    isDark ? 'bg-purple-950/25 border-purple-500/35 text-purple-100' : 'bg-purple-50/80 border-purple-200 text-purple-950'
                                }`}>
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="space-y-0.5">
                                            <span className="font-bold flex items-center gap-1.5 text-[11px]">
                                                <RotateCcw className="w-3.5 h-3.5 text-purple-500" />
                                                {isEn
                                                    ? `Reopen History (${reopenCount}x)`
                                                    : `Riwayat Dibuka Lagi (${reopenCount}x)`}
                                            </span>
                                            {hasCycleSwitcher && (
                                                <p className={`text-[10px] ${isDark ? 'text-purple-300/75' : 'text-purple-700/80'}`}>
                                                    {isEn
                                                        ? 'Click a cycle to view its reporter & details'
                                                        : 'Klik siklus untuk melihat pelapor & detailnya'}
                                                </p>
                                            )}
                                        </div>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border tabular-nums ${
                                            isDark ? 'bg-purple-500/20 border-purple-500/40 text-purple-200' : 'bg-white border-purple-300 text-purple-800'
                                        }`}>
                                            {isEn ? `Same Ticket ID: #${ticketCode}` : `ID Tiket Sama: #${ticketCode}`}
                                        </span>
                                    </div>
                                    {hasCycleSwitcher ? (
                                        <div className="space-y-1.5">
                                            {/* Cycle 0: Laporan Awal (Default) */}
                                            {(() => {
                                                const isSelected = safeCycleIndex === 0;
                                                return (
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedCycleIndex(0)}
                                                        aria-pressed={isSelected}
                                                        className={`w-full text-left p-2.5 rounded-lg border text-[11px] space-y-1 transition-all cursor-pointer ${
                                                            isSelected
                                                                ? isDark
                                                                    ? 'ring-2 ring-purple-500/60 border-purple-500 bg-purple-500/15'
                                                                    : 'ring-2 ring-purple-400/70 border-purple-500 bg-white shadow-xs'
                                                                : isDark
                                                                    ? 'bg-slate-900/50 border-purple-500/20 hover:border-purple-400/50 hover:bg-slate-900/75'
                                                                    : 'bg-white/70 border-purple-200/70 hover:border-purple-400 hover:bg-white'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className={`font-bold ${isDark ? 'text-purple-200' : 'text-purple-900'}`}>
                                                                    {isEn ? 'Initial Report' : 'Laporan Awal'}
                                                                </span>
                                                                <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                                    isDark
                                                                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                                                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                                                }`}>
                                                                    {isEn ? 'Archived' : 'Arsip Selesai'}
                                                                </span>
                                                                {isSelected && (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                                        isDark
                                                                            ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                                                                            : 'bg-purple-100 border-purple-300 text-purple-800'
                                                                    }`}>
                                                                        {isEn ? 'Viewing' : 'Sedang Dilihat'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {activeDetailIssue.created_at && (
                                                                <span className={`text-[10px] font-medium ${isDark ? 'text-purple-200/80' : 'text-purple-700/80'}`}>
                                                                    {formatDateTimeId(activeDetailIssue.created_at)}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="leading-snug truncate opacity-90">
                                                            <span className="font-semibold">
                                                                {activeDetailIssue.reporter_name}
                                                                {activeDetailIssue.reporter_dept ? ` (${formatDeptDisplay(activeDetailIssue.reporter_dept)})` : ''}
                                                            </span>
                                                            {activeDetailIssue.description ? `: "${activeDetailIssue.description}"` : ''}
                                                        </p>
                                                    </button>
                                                );
                                            })()}

                                            {/* Cycles 1..N: Pengulangan #idx+1 */}
                                            {reopenHistory.map((entry, idx) => {
                                                const cycleIdx = idx + 1;
                                                const isSelected = safeCycleIndex === cycleIdx;
                                                const isCycleActive = cycleIdx === latestCycleIndex && activeDetailIssue.status !== 'resolved';
                                                return (
                                                    <button
                                                        type="button"
                                                        key={`${entry.reopened_at || idx}-${idx}`}
                                                        onClick={() => setSelectedCycleIndex(cycleIdx)}
                                                        aria-pressed={isSelected}
                                                        className={`w-full text-left p-2.5 rounded-lg border text-[11px] space-y-1 transition-all cursor-pointer ${
                                                            isSelected
                                                                ? isDark
                                                                    ? 'ring-2 ring-purple-500/60 border-purple-500 bg-purple-500/15'
                                                                    : 'ring-2 ring-purple-400/70 border-purple-500 bg-white shadow-xs'
                                                                : isDark
                                                                    ? 'bg-slate-900/50 border-purple-500/20 hover:border-purple-400/50 hover:bg-slate-900/75'
                                                                    : 'bg-white/70 border-purple-200/70 hover:border-purple-400 hover:bg-white'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className={`font-bold ${isDark ? 'text-purple-300' : 'text-purple-800'}`}>
                                                                    {isEn ? `Reopen #${cycleIdx}` : `Pengulangan #${cycleIdx}`}
                                                                </span>
                                                                <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                                    isCycleActive
                                                                        ? (isDark ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-amber-100 border-amber-300 text-amber-800')
                                                                        : (isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700')
                                                                }`}>
                                                                    {isCycleActive
                                                                        ? (isEn ? 'Active' : 'Aktif')
                                                                        : (isEn ? 'Resolved' : 'Selesai')}
                                                                </span>
                                                                {isSelected && (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                                                                        isDark
                                                                            ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                                                                            : 'bg-purple-100 border-purple-300 text-purple-800'
                                                                    }`}>
                                                                        {isEn ? 'Viewing' : 'Sedang Dilihat'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {entry.reopened_at && (
                                                                <span className={`text-[10px] font-medium ${isDark ? 'text-purple-200/80' : 'text-purple-700/80'}`}>
                                                                    {formatDateTimeId(entry.reopened_at)}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="leading-snug truncate opacity-90">
                                                            <span className="font-semibold">
                                                                {entry.reopened_by || (isEn ? 'Staff' : 'Staf')}
                                                                {entry.reopened_by_dept ? ` (${formatDeptDisplay(entry.reopened_by_dept)})` : ''}
                                                            </span>
                                                            {entry.reason ? `: "${entry.reason}"` : ''}
                                                        </p>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <p className={`text-[11px] opacity-85 ${isDark ? 'text-purple-200' : 'text-purple-900'}`}>
                                            {isEn
                                                ? `This same ticket has been reopened ${reopenCount} time(s).`
                                                : `Tiket yang sama ini telah dibuka kembali sebanyak ${reopenCount}x.`}
                                        </p>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Grid Informasi Utama */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {visibleColumns.location && (() => {
                                const locInfo = resolveIssueResortAndZone(activeDetailIssue);
                                const hasMapPin = activeDetailIssue.map_x != null && activeDetailIssue.map_y != null;
                                const canPlacePin = !hasMapPin && canManageIssuePin(activeDetailIssue) && !locInfo.isOffice;
                                const canNavigate = hasMapPin || canPlacePin;
                                const mapResortName = (activeDetailIssue.map_resort || locInfo.resort || 'Map').toUpperCase();

                                return (
                                    <div
                                        onClick={
                                            hasMapPin
                                                ? () => handleNavigateToMap(activeDetailIssue)
                                                : canPlacePin
                                                ? () => handleStartPinningFromModal(activeDetailIssue)
                                                : undefined
                                        }
                                        className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 transition-all ${
                                            canNavigate
                                                ? isDark
                                                    ? hasMapPin
                                                        ? 'bg-slate-800/90 border-slate-700/80 hover:bg-slate-750 hover:border-emerald-500/60 cursor-pointer group shadow-sm'
                                                        : 'bg-slate-800/90 border-slate-700/80 hover:bg-slate-750 hover:border-amber-500/60 cursor-pointer group shadow-sm'
                                                    : hasMapPin
                                                        ? 'bg-slate-50 border-slate-200 hover:bg-emerald-50/50 hover:border-emerald-300 cursor-pointer group shadow-2xs'
                                                        : 'bg-slate-50 border-slate-200 hover:bg-amber-50/50 hover:border-amber-300 cursor-pointer group shadow-2xs'
                                                : isDark
                                                ? 'bg-slate-800/80 border-slate-700/80'
                                                : 'bg-slate-50 border-slate-200'
                                        }`}
                                        title={
                                            hasMapPin
                                                ? (isEn ? `Click to view and focus location pin on ${mapResortName} Map` : `Klik untuk melihat dan fokuskan titik lokasi pada Denah ${mapResortName}`)
                                                : canPlacePin
                                                ? (isEn ? `Click to place location pin on ${mapResortName} Map` : `Klik untuk meletakkan titik pin pada Denah ${mapResortName}`)
                                                : (isEn ? 'Office Location (Island map not available)' : 'Lokasi Kantor / Office (Denah pulau tidak tersedia)')
                                        }
                                    >
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                            hasMapPin
                                                ? (isDark ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700')
                                                : canPlacePin
                                                ? (isDark ? 'bg-amber-500/15 border-amber-500/30 text-amber-400' : 'bg-amber-100 border-amber-200 text-amber-700')
                                                : (isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-100 border-sky-200 text-sky-700')
                                        }`}>
                                            <MapPin className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform group-hover:scale-110" />
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {isEn ? 'Issue Location' : 'Lokasi Masalah'}
                                                </span>
                                                {hasMapPin ? (
                                                    <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 transition-colors shrink-0 ${
                                                        isDark
                                                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 group-hover:bg-emerald-500 group-hover:text-slate-950'
                                                            : 'bg-emerald-100 text-emerald-800 border-emerald-200 group-hover:bg-emerald-600 group-hover:text-white'
                                                    }`}>
                                                        <span>{isEn ? `${mapResortName} Map` : `Peta ${mapResortName}`}</span>
                                                        <ExternalLink className="w-2.5 h-2.5" />
                                                    </span>
                                                ) : canPlacePin ? (
                                                    <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 transition-colors shrink-0 ${
                                                        isDark
                                                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30 group-hover:bg-amber-500 group-hover:text-slate-950'
                                                            : 'bg-amber-100 text-amber-800 border-amber-200 group-hover:bg-amber-600 group-hover:text-white'
                                                    }`}>
                                                        <span>{isEn ? '+ Place Pin' : '+ Letakkan di Map'}</span>
                                                        <MapPin className="w-2.5 h-2.5" />
                                                    </span>
                                                ) : (
                                                    <span className={`text-[9.5px] px-1.5 py-0.5 rounded border font-semibold shrink-0 ${
                                                        isDark ? 'bg-slate-900/60 border-slate-700 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
                                                    }`}>
                                                        {isEn ? 'Office' : 'Kantor'}
                                                    </span>
                                                )}
                                            </div>
                                            <span className={`text-xs font-bold block mt-0.5 break-words ${
                                                hasMapPin
                                                    ? isDark ? 'text-emerald-300 group-hover:text-emerald-200' : 'text-emerald-700 group-hover:text-emerald-800'
                                                    : canPlacePin
                                                    ? isDark ? 'text-amber-300 group-hover:text-amber-200' : 'text-amber-700 group-hover:text-amber-800'
                                                    : isDark ? 'text-slate-100' : 'text-slate-800'
                                            }`}>
                                                {activeDetailIssue.location}
                                            </span>
                                            {(() => {
                                                const gmapMatch = activeDetailIssue.location?.match(/https:\/\/maps\.google\.com\S+/);
                                                if (!gmapMatch) return null;
                                                return (
                                                    <a
                                                        href={gmapMatch[0]}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={(e) => e.stopPropagation()}
                                                        className={`inline-flex items-center gap-1 text-[10px] font-bold mt-1 underline ${
                                                            isDark ? 'text-sky-400 hover:text-sky-300' : 'text-sky-600 hover:text-sky-700'
                                                        }`}
                                                        title={isEn ? 'Open coordinates in Google Maps' : 'Buka titik koordinat di Google Maps'}
                                                    >
                                                        <span>{isEn ? 'Open Google Maps Pin' : 'Buka Pin Google Maps'}</span>
                                                        <ExternalLink className="w-2.5 h-2.5" />
                                                    </a>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                );
                            })()}

                            {visibleColumns.time && cycleView && (
                                <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                    isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                }`}>
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                        cycleView.isInitialCycle
                                            ? (isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-100 border-sky-200 text-sky-700')
                                            : (isDark ? 'bg-purple-500/15 border-purple-500/35 text-purple-400' : 'bg-purple-100 border-purple-200 text-purple-700')
                                    }`}>
                                        <Clock className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {cycleView.timeLabel}
                                        </span>
                                        <span className={`text-xs font-bold block mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {formatRelativeTime(cycleView.reportedAt, cycleView.reportedAtHuman) || cycleView.reportedAt}
                                        </span>
                                        {cycleView.reportedAt && (
                                            <span className={`text-[10.5px] block mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {formatDateTimeId(cycleView.reportedAt, true)} WIB
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            {visibleColumns.reporter && cycleView && (
                                <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                    isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                }`}>
                                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs border ${
                                        cycleView.isInitialCycle
                                            ? (isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-300 text-emerald-700')
                                            : (isDark ? 'bg-purple-500/15 border-purple-500/35 text-purple-400' : 'bg-purple-100 border-purple-300 text-purple-700')
                                    }`}>
                                        <User className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {cycleView.reporterLabel}
                                        </span>
                                        <span className={`text-xs font-bold block mt-0.5 truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {cycleView.reporterName}
                                        </span>
                                        {cycleView.reporterDept && (
                                            <span className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                                                isDark ? 'bg-slate-900/70 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-600'
                                            }`}>
                                                <Building2 className="w-2.5 h-2.5 opacity-80 shrink-0" />
                                                <span>{formatDeptDisplay(cycleView.reporterDept)}</span>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            )}

                            {visibleColumns.eta && cycleView && (() => {
                                if (cycleView.isHistoricalCycle) {
                                    const nextCycleIdx = cycleView.safeCycleIndex + 1;
                                    return (
                                        <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                            isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                        }`}>
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700'
                                            }`}>
                                                <CheckCircle2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    Notify Timer
                                                </span>
                                                <span className={`text-xs font-bold block mt-0.5 leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                    {isEn
                                                        ? (cycleView.isInitialCycle ? 'Initial Cycle Resolved' : `Cycle #${cycleView.safeCycleIndex} Resolved`)
                                                        : (cycleView.isInitialCycle ? 'Siklus Awal Selesai' : `Siklus #${cycleView.safeCycleIndex} Selesai`)}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedCycleIndex(nextCycleIdx)}
                                                    className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
                                                        isDark
                                                            ? 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-500/40 text-purple-200'
                                                            : 'bg-purple-100 hover:bg-purple-200 border-purple-300 text-purple-800'
                                                    }`}
                                                >
                                                    {isEn
                                                        ? `Continued in Reopen #${nextCycleIdx} →`
                                                        : `Dilanjutkan ke Pengulangan #${nextCycleIdx} →`}
                                                </button>
                                            </div>
                                        </div>
                                    );
                                }

                                const etaBadge = getEtaBadgeInfo(activeDetailIssue, nowMs, isEn);
                                const badgeState = etaBadge?.state;
                                const isEscalatedOrWarn = badgeState === 'group_escalated'
                                    || badgeState === 'warning_soon'
                                    || badgeState === 'resolved_owner_escalated'
                                    || badgeState === 'resolved_group_escalated';

                                let iconBoxClass = isDark
                                    ? 'bg-slate-700/40 border-slate-600/50 text-slate-400'
                                    : 'bg-slate-100 border-slate-200 text-slate-500';
                                let TimerIcon = Bell;

                                if (etaBadge) {
                                    if (badgeState === 'owner_escalated') {
                                        iconBoxClass = isDark
                                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                                            : 'bg-rose-100 border-rose-200 text-rose-600';
                                        TimerIcon = BellRing;
                                    } else if (isEscalatedOrWarn) {
                                        iconBoxClass = isDark
                                            ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                                            : 'bg-amber-100 border-amber-200 text-amber-700';
                                        TimerIcon = BellRing;
                                    } else if (badgeState === 'resolved_clean') {
                                        iconBoxClass = isDark
                                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                                            : 'bg-emerald-100 border-emerald-200 text-emerald-700';
                                        TimerIcon = CheckCircle2;
                                    } else if (badgeState === 'paused') {
                                        iconBoxClass = isDark
                                            ? 'bg-orange-500/15 border-orange-500/35 text-orange-400'
                                            : 'bg-orange-100 border-orange-200 text-orange-700';
                                        TimerIcon = PauseCircle;
                                    } else {
                                        iconBoxClass = isDark
                                            ? 'bg-sky-500/15 border-sky-500/35 text-sky-400'
                                            : 'bg-sky-100 border-sky-200 text-sky-700';
                                        TimerIcon = Bell;
                                    }
                                }

                                const mainTimerText = etaBadge ? (etaBadge.primaryLabel || etaBadge.formattedFullTarget) : '';
                                const showSubBadge = Boolean(
                                    etaBadge?.statusLabel && etaBadge.statusLabel.trim() !== String(mainTimerText || '').trim()
                                );

                                return (
                                    <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                        isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                    }`}>
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${iconBoxClass}`}>
                                            <TimerIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                Notify Timer
                                            </span>
                                            {etaBadge ? (
                                                <div className="mt-0.5 space-y-1">
                                                    <span className={`text-xs font-bold block leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                        {mainTimerText}
                                                    </span>
                                                    {showSubBadge && (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${getEtaChipClasses(etaBadge)}`}>
                                                            {etaBadge.statusLabel}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className={`text-xs italic block mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                    {isEn ? 'Not active' : 'Tidak aktif'}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Departemen Penangan & Deskripsi Masalah (Adaptive Logofied Layout) */}
                        {(visibleColumns.dept || visibleColumns.desc) && cycleView && (() => {
                            const descText = String(cycleView.description || '').trim();
                            const isShortDesc = !descText || (descText.length < 80 && !descText.includes('\n'));
                            const useTwoColPair = Boolean(visibleColumns.dept && visibleColumns.desc && isShortDesc && !cycleView.originalDescReference);
                            const rawWorkers = Array.isArray(activeDetailIssue.active_workers) && activeDetailIssue.active_workers.length > 0
                                ? activeDetailIssue.active_workers
                                : (activeDetailIssue.claimed_by_name ? activeDetailIssue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean) : []);
                            const activeCount = rawWorkers.length;
                            const isResolvedStatus = activeDetailIssue.status === 'resolved';
                            const deptStatusBadgeClass = isResolvedStatus
                                ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                                : activeCount > 0
                                ? (isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200')
                                : (isDark ? 'bg-slate-900/70 text-slate-400 border-slate-700' : 'bg-white text-slate-500 border-slate-200');
                            const deptStatusLabel = isResolvedStatus
                                ? (isEn ? 'Resolved' : 'Selesai')
                                : activeCount > 0
                                ? `${isEn ? 'Working' : 'Aktif'} · ${activeCount}`
                                : (isEn ? 'Open' : 'Menunggu');

                            return (
                                <div className={useTwoColPair ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-3'}>
                                    {visibleColumns.dept && (
                                        <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                            isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                        }`}>
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                isDark ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-400' : 'bg-indigo-100 border-indigo-200 text-indigo-700'
                                            }`}>
                                                <Building2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-1.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn ? 'Assigned Dept' : 'Departemen'}
                                                    </span>
                                                    <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${deptStatusBadgeClass}`}>
                                                        {deptStatusLabel}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap gap-1.5 items-center">
                                                    {(activeDetailIssue.target_departments || []).map((dept) => (
                                                        <span
                                                            key={dept}
                                                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                                isDark
                                                                    ? 'bg-indigo-950/60 border-indigo-500/30 text-indigo-200'
                                                                    : 'bg-white border-indigo-200 text-indigo-800 shadow-2xs'
                                                            }`}
                                                        >
                                                            {formatDeptDisplay(dept)}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {visibleColumns.desc && (
                                        <div className={`p-2.5 sm:p-3 rounded-xl border border-l-4 flex items-start gap-3 ${
                                            cycleView.isInitialCycle
                                                ? isDark
                                                    ? 'bg-slate-800/80 border-slate-700/80 border-l-sky-500'
                                                    : 'bg-white border-slate-200 border-l-sky-500 shadow-2xs'
                                                : isDark
                                                    ? 'bg-purple-950/20 border-purple-500/30 border-l-purple-500'
                                                    : 'bg-purple-50/40 border-purple-200 border-l-purple-500 shadow-2xs'
                                        }`}>
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                cycleView.isInitialCycle
                                                    ? (isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-50 border-sky-200 text-sky-700')
                                                    : (isDark ? 'bg-purple-500/15 border-purple-500/35 text-purple-400' : 'bg-purple-100 border-purple-200 text-purple-700')
                                            }`}>
                                                <FileText className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`text-[10px] font-medium block truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {cycleView.descLabel}
                                                    </span>
                                                    <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                                                        isDark ? 'bg-slate-900/60 border-slate-700 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                                                    }`}>
                                                        {!cycleView.isInitialCycle
                                                            ? (isEn ? `Reopen #${cycleView.safeCycleIndex}` : `Pengulangan #${cycleView.safeCycleIndex}`)
                                                            : descText
                                                            ? (isShortDesc ? (isEn ? 'Field Note' : 'Catatan') : (isEn ? 'Detailed' : 'Detail'))
                                                            : (isEn ? 'Empty' : 'Kosong')}
                                                    </span>
                                                </div>
                                                {descText ? (
                                                    isShortDesc ? (
                                                        <p className={`text-[13px] font-semibold leading-snug break-words mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {descText}
                                                        </p>
                                                    ) : (
                                                        <p className={`text-xs leading-relaxed whitespace-pre-line break-words mt-1 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                            {descText}
                                                        </p>
                                                    )
                                                ) : (
                                                    <p className={`text-xs italic mt-1 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                        {isEn ? 'No additional description attached.' : 'Tidak ada deskripsi tambahan yang dilampirkan.'}
                                                    </p>
                                                )}
                                                {cycleView.originalDescReference && (
                                                    <p className={`text-[10.5px] mt-1.5 pt-1.5 border-t leading-snug break-words ${
                                                        isDark ? 'border-purple-500/20 text-slate-400' : 'border-purple-200/70 text-slate-600'
                                                    }`}>
                                                        <span className="font-semibold">{isEn ? 'Initial report:' : 'Laporan awal:'}</span>{' '}
                                                        "{cycleView.originalDescReference}"
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Foto Bukti (Sebelum & Sesudah Side-by-Side) */}
                        {visibleColumns.photo && (() => {
                            const beforeUrl = activeDetailIssue.image_url || null;
                            const afterUrl = cycleView?.isHistoricalCycle
                                ? (cycleView.archivedResolutionEntry?.previous_resolution_image_url || null)
                                : (activeDetailIssue.resolution_image_url || null);
                            if (!beforeUrl && !afterUrl) return null;

                            const hasBoth = Boolean(beforeUrl && afterUrl);
                            const headingText = hasBoth
                                ? (isEn ? 'Before & After Photos:' : 'Foto Sebelum & Sesudah:')
                                : afterUrl
                                ? (isEn ? 'Resolution Proof Photo:' : 'Foto Bukti Penyelesaian:')
                                : (isEn ? 'Attached Issue Photo:' : 'Lampiran Foto Masalah:');

                            return (
                                <div className="space-y-1.5">
                                    <span className={`text-xs font-bold flex items-center gap-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                        <Camera className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                        {headingText}
                                    </span>
                                    {hasBoth ? (
                                        <div className="grid grid-cols-2 gap-2">
                                            <div
                                                onClick={() => setLightboxImage({ beforeUrl, afterUrl, active: 'before' })}
                                                className={`relative rounded-xl overflow-hidden border cursor-pointer group h-40 sm:h-48 flex items-center justify-center ${
                                                    isDark ? 'border-slate-700 bg-black/40' : 'border-slate-300 bg-slate-100'
                                                }`}
                                                title={isEn ? 'Click to enlarge Before photo' : 'Klik untuk perbesar foto Sebelum'}
                                            >
                                                <ImageWithSkeleton
                                                    src={beforeUrl}
                                                    alt={isEn ? 'Before photo' : 'Foto Sebelum'}
                                                    isDark={isDark}
                                                    containerClassName="w-full h-full"
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                                />
                                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent p-2 pointer-events-none">
                                                    <span className="text-[10.5px] font-bold text-white keep-white bg-black/60 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                                        <Eye className="w-3 h-3 shrink-0" />
                                                        <span>{isEn ? 'Before' : 'Sebelum'}</span>
                                                    </span>
                                                </div>
                                            </div>
                                            <div
                                                onClick={() => setLightboxImage({ beforeUrl, afterUrl, active: 'after' })}
                                                className={`relative rounded-xl overflow-hidden border border-emerald-500/55 cursor-pointer group h-40 sm:h-48 flex items-center justify-center ${
                                                    isDark ? 'bg-black/40' : 'bg-emerald-50/40'
                                                }`}
                                                title={isEn ? 'Click to enlarge After photo' : 'Klik untuk perbesar foto Sesudah'}
                                            >
                                                <ImageWithSkeleton
                                                    src={afterUrl}
                                                    alt={isEn ? 'After resolution photo' : 'Foto Sesudah'}
                                                    isDark={isDark}
                                                    containerClassName="w-full h-full"
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                                />
                                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent p-2 pointer-events-none">
                                                    <span className="text-[10.5px] font-bold text-white keep-white bg-emerald-600/90 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                        <span>{isEn ? 'After' : 'Sesudah'}</span>
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            onClick={() => setLightboxImage({ beforeUrl, afterUrl, active: afterUrl ? 'after' : 'before' })}
                                            className={`relative rounded-xl overflow-hidden border cursor-pointer group max-h-56 flex items-center justify-center ${
                                                afterUrl
                                                    ? 'border-emerald-500/55'
                                                    : isDark ? 'border-slate-700 bg-black/40' : 'border-slate-300 bg-slate-100'
                                            }`}
                                            title={isEn ? 'Click to enlarge photo' : 'Klik untuk perbesar foto'}
                                        >
                                            <ImageWithSkeleton
                                                src={beforeUrl || afterUrl}
                                                alt={afterUrl ? (isEn ? 'Resolution proof' : 'Bukti Penyelesaian') : (isEn ? 'Photo proof' : 'Bukti')}
                                                isDark={isDark}
                                                containerClassName="w-full"
                                                className="max-h-56 w-full object-cover group-hover:scale-105 transition-transform"
                                            />
                                            {afterUrl && (
                                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent p-2 pointer-events-none">
                                                    <span className="text-[10.5px] font-bold text-white keep-white bg-emerald-600/90 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                                                        <span>{isEn ? 'After' : 'Sesudah'}</span>
                                                    </span>
                                                </div>
                                            )}
                                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                                <span className="text-xs font-bold text-white bg-black/70 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                                                    <Eye className="w-4 h-4" /> {isEn ? 'Click to Enlarge' : 'Klik untuk Perbesar'}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {/* Arsip Penyelesaian Siklus Sebelumnya (saat melihat Laporan Awal atau Pengulangan lama) */}
                        {visibleColumns.status && cycleView?.isHistoricalCycle && cycleView.archivedResolutionEntry && (() => {
                            const arch = cycleView.archivedResolutionEntry;
                            const prevWorkers = Array.isArray(arch.previous_workers) ? arch.previous_workers.filter(Boolean) : [];
                            const hasAnyArchive = Boolean(
                                arch.previous_resolved_by_name ||
                                arch.previous_resolved_at ||
                                arch.previous_resolution_note ||
                                prevWorkers.length > 0
                            );
                            if (!hasAnyArchive) return null;

                            return (
                                <div className={`p-3 rounded-xl border text-xs flex items-start gap-3 ${
                                    isDark ? 'bg-emerald-950/25 border-emerald-500/35 text-emerald-100' : 'bg-emerald-50/75 border-emerald-200 text-emerald-950'
                                }`}>
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                        isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700'
                                    }`}>
                                        <Award className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="font-bold text-xs">
                                                {isEn ? `Archived Resolution (${cycleView.cycleTitle})` : `Arsip Penyelesaian (${cycleView.cycleTitle})`}
                                            </span>
                                            {arch.previous_resolved_at && (
                                                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                                    isDark ? 'bg-emerald-900/50 border-emerald-700/60 text-emerald-300' : 'bg-white border-emerald-200 text-emerald-700'
                                                }`}>
                                                    {formatDateTimeId(arch.previous_resolved_at)}
                                                </span>
                                            )}
                                        </div>

                                        {prevWorkers.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className={`text-[10.5px] font-semibold ${isDark ? 'text-emerald-300/80' : 'text-emerald-800/80'}`}>
                                                    {isEn ? 'Team:' : 'Tim:'}
                                                </span>
                                                {prevWorkers.map((w) => (
                                                    <span
                                                        key={w}
                                                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border inline-flex items-center gap-1 ${
                                                            isDark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200' : 'bg-white border-emerald-300 text-emerald-900'
                                                        }`}
                                                    >
                                                        <User className="w-2.5 h-2.5 shrink-0 opacity-80" />
                                                        <span>{w}</span>
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {(arch.previous_resolved_by_name || arch.previous_resolution_note) && (
                                            <div className="space-y-1 text-[11px]">
                                                {arch.previous_resolved_by_name && (
                                                    <p>
                                                        {isEn ? 'Resolved by:' : 'Diselesaikan oleh:'}{' '}
                                                        <strong>{arch.previous_resolved_by_name}</strong>
                                                        {arch.previous_resolved_by_dept ? ` (${formatDeptDisplay(arch.previous_resolved_by_dept)})` : ''}
                                                    </p>
                                                )}
                                                {arch.previous_resolution_note && (
                                                    <p className="italic opacity-90">"{arch.previous_resolution_note}"</p>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Status Penugasan, Kontributor & Penyelesaian (Live Cycle) */}
                        {visibleColumns.status && (!cycleView || cycleView.isLatestCycle) && (
                            activeDetailIssue.claimed_by_name ||
                            activeDetailIssue.resolved_by_name ||
                            (activeDetailIssue.active_workers && activeDetailIssue.active_workers.length > 0) ||
                            (activeDetailIssue.contributors && activeDetailIssue.contributors.length > 0)
                        ) && (() => {
                            const sameNameSet = (a = [], b = []) => {
                                const sa = [...new Set(a.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].sort();
                                const sb = [...new Set(b.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].sort();
                                return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
                            };

                            const isResolved = activeDetailIssue.status === 'resolved';
                            const activeList = !isResolved
                                ? (Array.isArray(activeDetailIssue.active_workers) && activeDetailIssue.active_workers.length > 0
                                    ? activeDetailIssue.active_workers
                                    : (activeDetailIssue.claimed_by_name
                                        ? activeDetailIssue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean)
                                        : []))
                                : [];
                            const initialList = Array.isArray(activeDetailIssue.initial_workers)
                                ? activeDetailIssue.initial_workers.filter(Boolean)
                                : [];
                            const contribList = Array.isArray(activeDetailIssue.contributors)
                                ? activeDetailIssue.contributors.filter(Boolean)
                                : [];

                            const showInitialRow = initialList.length > 0
                                && (activeList.length === 0 ? !sameNameSet(initialList, contribList) : !sameNameSet(initialList, activeList));
                            const showContributorsRow = contribList.length > 0
                                && (isResolved || activeList.length === 0 || !sameNameSet(contribList, activeList));

                            const targetDeptsNormSet = new Set(
                                (activeDetailIssue.target_departments || []).map((d) => normalizeDepartment(d).toLowerCase()).filter(Boolean)
                            );
                            const getCrossDeptTag = (workerName) => {
                                const keyLower = String(workerName || '').toLowerCase().trim();
                                const rawDept = workerRawDeptByName.get(keyLower);
                                if (rawDept && targetDeptsNormSet.size > 0 && !targetDeptsNormSet.has(rawDept)) {
                                    return workerDeptByName.get(keyLower) || null;
                                }
                                return null;
                            };
                            const staffCount = contribList.length || activeList.length;

                            return (
                                <div className={`p-3 rounded-xl border text-xs flex items-start gap-3 ${
                                    isDark ? 'bg-slate-800/70 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                }`}>
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                        isResolved
                                            ? (isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700')
                                            : (isDark ? 'bg-amber-500/15 border-amber-500/35 text-amber-400' : 'bg-amber-100 border-amber-200 text-amber-700')
                                    }`}>
                                        <Award className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                    </div>

                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className={`font-bold text-xs ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                {isEn ? 'Assigned Team' : 'Tim Pelaksana'}
                                            </span>
                                            {staffCount > 0 && (
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                                    isResolved
                                                        ? (isDark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700')
                                                        : (isDark ? 'bg-amber-950/60 border-amber-700/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700')
                                                }`}>
                                                    {staffCount} {isEn ? 'staff' : 'staf'}
                                                </span>
                                            )}
                                        </div>

                                        {activeList.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {activeList.map((w) => {
                                                    const crossDept = getCrossDeptTag(w);
                                                    return (
                                                        <span key={w} className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                            isDark ? 'bg-amber-950/70 border-amber-500/40 text-amber-200' : 'bg-amber-100 border-amber-300 text-amber-900'
                                                        }`}>
                                                            <User className="w-3 h-3 shrink-0 opacity-80" />
                                                            <span>{w}</span>
                                                            {crossDept && (
                                                                <span className={`text-[9.5px] font-semibold ${isDark ? 'text-amber-300/80' : 'text-amber-700'}`}>
                                                                    · {crossDept}
                                                                </span>
                                                            )}
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {showInitialRow && (
                                            <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Initial Assigned:' : 'Pekerja Awal:'} <strong>{initialList.join(', ')}</strong>
                                            </p>
                                        )}

                                        {activeDetailIssue.resolved_by_name && (
                                            <div className={`p-2.5 rounded-lg border space-y-2 ${
                                                isDark ? 'bg-emerald-950/30 border-emerald-700/40 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                            }`}>
                                                <p>
                                                    {isEn ? 'Resolved by:' : 'Diselesaikan oleh:'} <strong>{activeDetailIssue.resolved_by_name}</strong> ({formatDeptDisplay(activeDetailIssue.resolved_by_dept)})
                                                </p>
                                                {activeDetailIssue.resolution_note && (
                                                    <p className="text-[11px] italic">"{activeDetailIssue.resolution_note}"</p>
                                                )}
                                            </div>
                                        )}

                                        {showContributorsRow && (
                                            <div className={`pt-1.5 border-t flex flex-wrap items-center gap-1.5 ${
                                                isDark ? 'border-slate-700/60' : 'border-slate-200'
                                            }`}>
                                                <span className={`text-[11px] font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                                                    {isEn ? `All Contributors (${contribList.length}):` : `Seluruh Kontributor (${contribList.length}):`}
                                                </span>
                                                {contribList.map((c) => {
                                                    const crossDept = getCrossDeptTag(c);
                                                    return (
                                                        <span key={c} className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                                            isDark ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                                        }`}>
                                                            <span>{c}</span>
                                                            {crossDept && (
                                                                <span className="opacity-75 font-medium">· {crossDept}</span>
                                                            )}
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Timeline Komentar Progress & Aktivitas (Difilter per Siklus bila ada Reopen) */}
                        {cycleView?.hasCycleSwitcher && (
                            <div className={`px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 flex-wrap text-[11px] ${
                                isDark ? 'bg-purple-950/25 border-purple-500/30 text-purple-200' : 'bg-purple-50/70 border-purple-200 text-purple-900'
                            }`}>
                                <span className="font-semibold">
                                    {showAllCycleLogs
                                        ? (isEn ? 'Timeline filter: All Cycles' : 'Filter timeline: Semua Siklus')
                                        : (isEn ? `Timeline filter: ${cycleView.cycleTitle}` : `Filter timeline: ${cycleView.cycleTitle}`)}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowAllCycleLogs((prev) => !prev)}
                                    className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold cursor-pointer transition-colors ${
                                        isDark
                                            ? 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/40 text-purple-200'
                                            : 'bg-white hover:bg-purple-100 border-purple-300 text-purple-800'
                                    }`}
                                >
                                    {showAllCycleLogs
                                        ? (isEn ? 'Focus This Cycle' : 'Fokus Siklus Ini')
                                        : (isEn ? 'Show All Cycles' : 'Tampilkan Semua Siklus')}
                                </button>
                            </div>
                        )}
                        <IssueActivityTimeline
                            issue={cycleView ? cycleView.timelineIssue : activeDetailIssue}
                            isDark={isDark}
                            isEn={isEn}
                            formatDateTimeId={formatDateTimeId}
                            formatDeptDisplay={formatDeptDisplay}
                            formatEtaDisplayWib={formatEtaDisplayWib}
                            renderReporterWaBadge={renderReporterWaBadge}
                        />

                        {/* Riwayat Pengalihan Departemen (Transfer History) */}
                        {activeDetailIssue.transfer_history && activeDetailIssue.transfer_history.length > 0 && (
                            <div className={`p-3 rounded-xl border space-y-2 text-xs ${
                                isDark ? 'bg-slate-900/90 border-amber-900/50' : 'bg-amber-50/70 border-amber-300'
                            }`}>
                                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-amber-400' : 'text-amber-800'}`}>
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>{isEn ? `Department Transfer History (${activeDetailIssue.transfer_history.length}x)` : `Riwayat Pengalihan Departemen (${activeDetailIssue.transfer_history.length}x)`}</span>
                                </div>
                                <div className="space-y-1.5 pl-2 border-l-2 border-amber-500/40">
                                    {activeDetailIssue.transfer_history.map((hist, idx) => {
                                        const heldLabel = formatHeldMinutes(hist.held_minutes);
                                        const prevWorkers = Array.isArray(hist.previous_workers) ? hist.previous_workers : [];
                                        const hasSnapshot = Boolean(heldLabel || hist.previous_status || prevWorkers.length > 0 || hist.previous_pending_reason);
                                        const trStatus = hist.status || 'accepted';
                                        const statusPill = trStatus === 'rejected'
                                            ? { label: isEn ? 'REJECTED' : 'DITOLAK', cls: isDark ? 'bg-rose-500/25 text-rose-300 border-rose-500/45' : 'bg-rose-100 text-rose-800 border-rose-300' }
                                            : trStatus === 'pending_acc'
                                            ? { label: isEn ? 'PENDING ACC' : 'MENUNGGU ACC', cls: isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300' }
                                            : trStatus === 'cancelled'
                                            ? { label: isEn ? 'CANCELLED' : 'DIBATALKAN', cls: isDark ? 'bg-slate-700 text-slate-300 border-slate-600' : 'bg-slate-200 text-slate-700 border-slate-300' }
                                            : { label: isEn ? 'ACCEPTED' : 'DITERIMA', cls: isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300' };
                                        return (
                                            <div key={idx} className={`p-2 rounded-lg border space-y-1 ${
                                                isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-white border-amber-200 shadow-2xs'
                                            }`}>
                                                <div className={`flex items-center justify-between gap-2 text-[11px] font-semibold flex-wrap ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                                                        <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-extrabold border ${statusPill.cls}`}>
                                                            {statusPill.label}
                                                        </span>
                                                        <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{formatDeptDisplay(hist.from_department)}</span>
                                                        <span className="text-amber-500 mx-0.5">➔</span>
                                                        <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>{formatDeptDisplay(hist.to_department)}</span>
                                                    </span>
                                                    <span className={`text-[10px] font-normal ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                        {hist.transferred_at ? formatDateTimeId(hist.transferred_at, true) : ''}
                                                    </span>
                                                </div>
                                                <p className={`text-[11px] italic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                    "{hist.reason}"
                                                </p>
                                                {trStatus === 'rejected' && hist.rejection_reason && (
                                                    <div className={`p-1.5 rounded-md border text-[10.5px] ${
                                                        isDark ? 'bg-rose-950/40 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'
                                                    }`}>
                                                        <strong>{isEn ? 'Rejected by' : 'Ditolak oleh'} {hist.decided_by || formatDeptDisplay(hist.to_department)}:</strong> "{hist.rejection_reason}"
                                                    </div>
                                                )}
                                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                                    <p className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                        {isEn ? 'By:' : 'Oleh:'} <strong className={isDark ? 'text-slate-400' : 'text-slate-600'}>{hist.transferred_by}</strong>
                                                        {hist.decided_by && trStatus !== 'rejected' && (
                                                            <span className="ml-2">({trStatus === 'cancelled' ? (isEn ? 'Cancelled:' : 'Batal:') : 'ACC:'} <strong>{hist.decided_by}</strong>)</span>
                                                        )}
                                                    </p>
                                                    {renderReporterWaBadge(hist, activeDetailIssue)}
                                                </div>
                                                {hasSnapshot && (
                                                    <div className={`pt-1 mt-1 border-t flex flex-wrap gap-1 text-[9.5px] ${
                                                        isDark ? 'border-slate-800/80' : 'border-amber-100'
                                                    }`}>
                                                        {heldLabel && (
                                                            <span className={`px-1.5 py-0.5 rounded font-medium tabular-nums inline-flex items-center gap-1 ${
                                                                isDark ? 'bg-slate-800 text-amber-300' : 'bg-amber-50 text-amber-800 border border-amber-200'
                                                            }`}>
                                                                <Clock className="w-3 h-3 shrink-0" />
                                                                <span>{isEn ? `Held ${heldLabel}` : `Ditahan ${heldLabel}`}</span>
                                                            </span>
                                                        )}
                                                        {hist.previous_status && (
                                                            <span className={`px-1.5 py-0.5 rounded font-medium ${
                                                                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'
                                                            }`}>
                                                                {isEn ? 'Prior status:' : 'Status sblm:'} {hist.previous_status}
                                                            </span>
                                                        )}
                                                        {prevWorkers.length > 0 && (
                                                            <span className={`px-1.5 py-0.5 rounded font-medium inline-flex items-center gap-1 ${
                                                                isDark ? 'bg-sky-950/60 text-sky-300 border border-sky-800/50' : 'bg-sky-50 text-sky-800 border border-sky-200'
                                                            }`}>
                                                                <Users className="w-3 h-3 shrink-0" />
                                                                <span>{isEn ? 'Prior team:' : 'Tim sblm:'} {prevWorkers.join(', ')}</span>
                                                            </span>
                                                        )}
                                                        {hist.previous_pending_reason && (
                                                            <span className={`px-1.5 py-0.5 rounded font-medium ${
                                                                isDark ? 'bg-orange-950/50 text-orange-300' : 'bg-orange-50 text-orange-800'
                                                            }`}>
                                                                {isEn ? 'Prior hold:' : 'Pending sblm:'} "{hist.previous_pending_reason}"
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer Modal */}
                    <div className={`p-3 border-t flex items-center justify-between gap-2 flex-wrap ${
                        isDark ? 'border-slate-800 bg-slate-950/80' : 'border-slate-200 bg-slate-50'
                    }`}>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setShowColumnModal(true)}
                                className={`text-[11px] flex items-center gap-1.5 transition-colors ${
                                    isDark ? 'text-slate-400 hover:text-emerald-400' : 'text-slate-600 hover:text-emerald-700'
                                }`}
                                title={isEn ? 'Customize columns shown in modal & table' : 'Ubah kolom yang ditampilkan di modal & tabel'}
                            >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>{isEn ? `Customize View (${activeColumnCount}/${columnDefs.length})` : `Sesuaikan Tampilan Data (${activeColumnCount}/${columnDefs.length})`}</span>
                            </button>
                            {currentUser?.is_admin && (
                                <button
                                    type="button"
                                    onClick={() => openDeleteModal(activeDetailIssue)}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                        isDark
                                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                    }`}
                                >
                                    <Trash2 className="w-3 h-3 text-rose-500" />
                                    <span>{isEn ? 'Delete Ticket' : 'Hapus Tiket'}</span>
                                </button>
                            )}
                            {!currentUser?.is_admin && activeDetailIssue.can_request_delete && (
                                <button
                                    type="button"
                                    onClick={() => setShowRequestDeleteModal(activeDetailIssue)}
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                        isDark
                                            ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                    }`}
                                >
                                    <Send className="w-3 h-3 text-rose-400" />
                                    <span>{isEn ? 'Request Admin Delete' : 'Ajukan Hapus ke Admin'}</span>
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={closeDetailIssue}
                            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                            }`}
                        >
                            {isEn ? 'Close' : 'Tutup'}
                        </button>
                    </div>
                    </>
                ) : null
            }
        </TravelingIssueModal>
    );
}
