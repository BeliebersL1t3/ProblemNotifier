import React from 'react';
import {
    ArrowRightLeft,
    CalendarClock,
    CheckCircle2,
    Clock,
    Eye,
    PauseCircle,
    RotateCcw,
    Trash2,
    Users,
} from 'lucide-react';
import { ImageWithSkeleton } from '@/Components/CampusFix/SkeletonUI';
import { getEtaBadgeInfo } from '@/Components/CampusFix/EtaPickerField';

const CARD_GRID_CLASSES = {
    1: 'grid-cols-1 gap-4',
    2: 'grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5',
    3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5',
    4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-3.5',
};

export default function IssueCardGrid({
    cardGridCols,
    currentUser,
    filteredIssues,
    formatDeptDisplay,
    formatRelativeTime,
    getCollaboratorDeptsForIssue,
    getEtaChipClasses,
    isCompactCard,
    isDark,
    isDetailModalClosing,
    isEn,
    isOriginalPhotoMode,
    isTransferredOutForCurrentView,
    nowMs,
    openDeleteModal,
    openDetailIssue,
    renderLocationBadge,
    selectedDetailIssue,
    setLightboxImage,
    visibleColumns,
}) {
    return (
        <div className={`grid ${CARD_GRID_CLASSES[cardGridCols] || CARD_GRID_CLASSES[3]}`}>
            {filteredIssues.map((issue) => {
                const statusMeta = {
                    open: {
                        borderLeft: 'border-l-rose-500 hover:border-l-rose-600',
                        topBar: 'bg-rose-500',
                        headerBg: isDark ? 'bg-rose-950/20' : 'bg-rose-50/60',
                        pill: 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30',
                        dot: 'bg-rose-500',
                        label: 'Open',
                    },
                    in_progress: {
                        borderLeft: 'border-l-sky-500 hover:border-l-sky-600',
                        topBar: 'bg-sky-500',
                        headerBg: isDark ? 'bg-sky-950/20' : 'bg-sky-50/60',
                        pill: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
                        dot: 'bg-sky-500',
                        label: isEn ? 'In Progress' : 'Progress',
                    },
                    pending: {
                        borderLeft: 'border-l-amber-500 hover:border-l-amber-600',
                        topBar: 'bg-amber-500',
                        headerBg: isDark ? 'bg-amber-950/20' : 'bg-amber-50/60',
                        pill: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
                        dot: 'bg-amber-500',
                        label: 'Pending',
                    },
                    resolved: {
                        borderLeft: 'border-l-emerald-500 hover:border-l-emerald-600',
                        topBar: 'bg-emerald-500',
                        headerBg: isDark ? 'bg-emerald-950/20' : 'bg-emerald-50/60',
                        pill: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
                        dot: 'bg-emerald-500',
                        label: isEn ? 'Resolved' : 'Selesai',
                    },
                }[issue.status] || {
                    borderLeft: 'border-l-slate-400 hover:border-l-slate-500',
                    topBar: 'bg-slate-400',
                    headerBg: isDark ? 'bg-slate-900/30' : 'bg-slate-50/60',
                    pill: 'bg-slate-500/15 text-slate-500 dark:text-slate-300 border-slate-500/30',
                    dot: 'bg-slate-400',
                    label: issue.status || 'Unknown',
                };

                const isResolved = issue.status === 'resolved';
                const hasAccOrTransferBadge = Boolean(
                    isTransferredOutForCurrentView(issue) ||
                        (issue.transfer_history && issue.transfer_history.length > 0) ||
                        issue.pending_transfer?.to_department
                );
                const hasReopenBadge = Number(issue.reopen_count || 0) > 0;
                const latestReopen = Array.isArray(issue.reopen_history) && issue.reopen_history.length > 0
                    ? issue.reopen_history[issue.reopen_history.length - 1]
                    : null;
                const reopenTooltip = hasReopenBadge
                    ? isEn
                        ? `Same issue reopened (${issue.reopen_count}x)${latestReopen?.reopened_by ? ` by ${latestReopen.reopened_by}` : ''}${latestReopen?.reason ? ` — Reason: "${latestReopen.reason}"` : ''}`
                        : `Isu yang sama dibuka lagi (${issue.reopen_count}x)${latestReopen?.reopened_by ? ` oleh ${latestReopen.reopened_by}` : ''}${latestReopen?.reason ? ` — Alasan: "${latestReopen.reason}"` : ''}`
                    : '';
                const showCardHeader = Boolean(
                    visibleColumns.id ||
                        visibleColumns.status ||
                        visibleColumns.time ||
                        hasReopenBadge ||
                        (visibleColumns.actions && currentUser?.is_admin) ||
                        (visibleColumns.accNotif && hasAccOrTransferBadge)
                );
                const hasWorkersChip = Boolean(
                    visibleColumns.workers &&
                        ((Array.isArray(issue.active_workers) && issue.active_workers.length > 0) ||
                            issue.claimed_by_name)
                );
                const hasResolvedChip = Boolean(visibleColumns.resolvedBadge && isResolved);
                const showCardFooter = Boolean(
                    visibleColumns.reporter || hasWorkersChip || hasResolvedChip
                );

                return (
                    <div
                        key={issue.id}
                        data-issue-card={issue.id}
                        onClick={(e) => openDetailIssue(issue, e)}
                        className={`relative border-2 transition-[border-color,background-color,opacity,transform] duration-150 cursor-pointer flex flex-col overflow-hidden group liquid-glass-card liquid-glass-interactive ${
                            isCompactCard ? 'rounded-xl border-l-[5px]' : 'rounded-2xl border-l-[6px]'
                        } ${statusMeta.borderLeft} ${
                            selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                ? 'opacity-35 scale-[0.98] pointer-events-none'
                                : ''
                        }`}
                        title={isEn ? 'Click card to view full issue details' : 'Klik kartu untuk melihat rincian lengkap isu'}
                    >
                        {/* Top Status Accent Bar */}
                        <div className={`${isCompactCard ? 'h-1' : 'h-1.5'} w-full shrink-0 ${statusMeta.topBar}`} />

                        <div className="flex-1 flex flex-col">
                            {/* Signature Card Header Plate: Monospace Ticket ID + Tinted Status Pill */}
                            {showCardHeader && (
                            <div className={`${isCompactCard ? 'px-3 py-2.5' : 'px-4 py-3'} border-b transition-colors ${statusMeta.headerBg} ${
                                isDark ? 'border-white/10' : 'border-slate-200/80'
                            }`}>
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        {/* ID Isu */}
                                        {visibleColumns.id && (
                                            <span className={`font-mono font-medium tabular-nums text-xs ${
                                                isDark ? 'text-slate-300' : 'text-slate-700'
                                            }`}>
                                                #{issue.issue_code || ('LEAN-' + issue.id)}
                                            </span>
                                        )}

                                        {/* Reopened Indicator (Persists even after resolved) */}
                                        {hasReopenBadge && (
                                            <span
                                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 tabular-nums ${
                                                    isDark
                                                        ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                                        : 'bg-purple-100 text-purple-800 border-purple-300'
                                                }`}
                                                title={reopenTooltip}
                                            >
                                                <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                                <span>{isEn ? `Reopened ${issue.reopen_count}x` : `Dibuka Lagi ${issue.reopen_count}x`}</span>
                                            </span>
                                        )}

                                        {/* Status Badge */}
                                        {visibleColumns.status && (
                                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold inline-flex items-center gap-1 ${statusMeta.pill}`}>
                                                {issue.status === 'resolved' ? (
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                                                ) : (
                                                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                                )}
                                                <span>{statusMeta.label}</span>
                                            </span>
                                        )}

                                        {/* Transfer / Receipt Badges */}
                                        {visibleColumns.accNotif && (
                                            isTransferredOutForCurrentView(issue) ? (
                                                <span
                                                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1 ${
                                                        isDark
                                                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                                    }`}
                                                    title={isEn ? 'Transferred out to another department (Read-Only)' : 'Dialihkan ke departemen lain (Mode Lihat Saja)'}
                                                >
                                                    <ArrowRightLeft className="w-3 h-3 text-indigo-400 shrink-0" />
                                                    <span>
                                                        {isEn ? 'Sent to' : 'Ke'} {(issue.target_departments || []).map(formatDeptDisplay).join(', ')}
                                                    </span>
                                                </span>
                                            ) : (
                                                <>
                                                    {issue.transfer_history && issue.transfer_history.length > 0 && (
                                                        <span
                                                            className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/25 flex items-center gap-1 tabular-nums"
                                                            title={isEn
                                                                ? `Transferred ${issue.transfer_history.length} time(s)`
                                                                : `Dialihkan ${issue.transfer_history.length} kali`}
                                                        >
                                                            <RotateCcw className="w-3 h-3 shrink-0" />
                                                            <span>{issue.transfer_history.length}x</span>
                                                        </span>
                                                    )}
                                                    {issue.pending_transfer?.to_department && (
                                                        <span
                                                            className={`px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1 ${
                                                                isDark
                                                                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                                            }`}
                                                            title={isEn ? 'Transfer request awaiting destination ACC' : 'Pengajuan pengalihan menunggu ACC departemen tujuan'}
                                                        >
                                                            <Clock className="w-3 h-3 shrink-0" />
                                                            <span>{isEn ? 'Pending ACC' : 'Menunggu ACC'} · {formatDeptDisplay(issue.pending_transfer.to_department)}</span>
                                                        </span>
                                                    )}
                                                </>
                                            )
                                        )}
                                    </div>

                                    {/* Time & Delete Action */}
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {visibleColumns.time && (
                                            <span className={`text-[11px] font-mono tabular-nums flex items-center gap-1 ${
                                                isDark ? 'text-slate-400' : 'text-slate-500'
                                            }`}>
                                                {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                            </span>
                                        )}
                                        {visibleColumns.actions && currentUser?.is_admin && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openDeleteModal(issue);
                                                }}
                                                className={`opacity-0 group-hover:opacity-100 p-1 rounded-md transition-opacity ${
                                                    isDark
                                                        ? 'hover:bg-rose-950/80 text-slate-500 hover:text-rose-400 border border-transparent hover:border-rose-800'
                                                        : 'hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-transparent hover:border-rose-200'
                                                }`}
                                                title={isEn ? 'Delete / Hide Ticket' : 'Hapus / Sembunyikan Tiket'}
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                            )}

                            {/* Card Body Content */}
                            <div className={`${isCompactCard ? 'p-3 gap-2' : 'p-4 gap-3'} flex-1 flex flex-col`}>
                                {/* Title & Location Meta */}
                                <div className={isCompactCard ? 'space-y-1' : 'space-y-1.5'}>
                                    {visibleColumns.title && (
                                        <h4 className={`font-bold leading-snug line-clamp-2 group-hover:text-emerald-500 transition-colors ${
                                            isCompactCard ? 'text-[13px]' : 'text-sm'
                                        } ${
                                            isDark ? 'text-white' : 'text-slate-900'
                                        }`}>
                                            {issue.title}
                                        </h4>
                                    )}

                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        {/* Lokasi + Status Pin Peta */}
                                        {visibleColumns.location && renderLocationBadge(issue, 'card')}

                                        {/* Perkiraan Waktu Selesai (ETA) Badge */}
                                        {visibleColumns.eta && (() => {
                                            const etaBadge = getEtaBadgeInfo(issue, nowMs, isEn);
                                            if (!etaBadge) return null;
                                            return (
                                                <span
                                                    className={`px-2 py-0.5 rounded-md font-bold text-[10px] flex items-center gap-1 border shadow-2xs max-w-full ${getEtaChipClasses(etaBadge)}`}
                                                    title={`${isEn ? 'Est. Completion' : 'Target Selesai'}: ${etaBadge.formattedFullTarget}`}
                                                >
                                                    <CalendarClock className="w-3 h-3 shrink-0" />
                                                    <span className="truncate">{etaBadge.formattedTarget}</span>
                                                    <span className="opacity-75">&bull;</span>
                                                    <span className="truncate">{etaBadge.statusLabel}</span>
                                                </span>
                                            );
                                        })()}
                                    </div>
                                </div>

                                {/* Description Snippet */}
                                {visibleColumns.desc && issue.description && (
                                    <p className={`leading-relaxed line-clamp-2 rounded-lg border text-ellipsis ${
                                        isCompactCard ? 'text-[11px] p-2' : 'text-xs p-2.5'
                                    } ${
                                        isDark
                                            ? 'bg-slate-900/60 text-slate-300 border-slate-700/60'
                                            : 'bg-slate-50/80 text-slate-600 border-slate-200'
                                    }`}>
                                        {issue.description}
                                    </p>
                                )}

                                {/* Pending Reason Callout */}
                                {issue.status === 'pending' && issue.pending_reason && (
                                    <div
                                        className={`rounded-lg border border-l-[3px] ${
                                            isCompactCard ? 'px-2 py-1.5' : 'px-2.5 py-2'
                                        } ${
                                            isDark
                                                ? 'bg-amber-950/45 border-amber-500/30 border-l-amber-400 text-amber-100'
                                                : 'bg-amber-50/95 border-amber-200/90 border-l-amber-500 text-amber-950'
                                        }`}
                                        title={`${isEn ? 'Pending Reason' : 'Alasan Pending'}: ${issue.pending_reason}`}
                                    >
                                        <div className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide mb-0.5 ${
                                            isDark ? 'text-amber-300' : 'text-amber-700'
                                        }`}>
                                            <PauseCircle className="w-3 h-3 shrink-0" />
                                            <span>{isEn ? 'Pending Reason' : 'Alasan Pending'}</span>
                                        </div>
                                        <p className={`${isCompactCard ? 'text-[11px]' : 'text-xs'} leading-snug line-clamp-2 break-words font-medium ${
                                            isDark ? 'text-amber-100/95' : 'text-amber-950/90'
                                        }`}>
                                            {issue.pending_reason}
                                        </p>
                                    </div>
                                )}

                                {/* Photo Thumbnail Preview (Before / After Side-by-Side or Single Photo / Empty Placeholder) */}
                                {visibleColumns.photo && (() => {
                                    const beforeUrl = issue.image_url || null;
                                    const afterUrl = issue.resolution_image_url || null;
                                    const openPhotoLightbox = (e, active) => {
                                        e.stopPropagation();
                                        setLightboxImage({ beforeUrl, afterUrl, active });
                                    };

                                    if (beforeUrl && afterUrl) {
                                        return (
                                            <div className={`pt-0.5 flex-1 grid gap-1.5 ${
                                                isOriginalPhotoMode ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'
                                            }`}>
                                                {/* Before Photo */}
                                                <div
                                                    onClick={(e) => openPhotoLightbox(e, 'before')}
                                                    className={
                                                        isOriginalPhotoMode
                                                            ? `group/img relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700/60 w-full flex items-center justify-center shadow-xs ${
                                                                  isDark ? 'bg-slate-950/75' : 'bg-slate-100/90'
                                                              }`
                                                            : `group/img relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700/60 w-full bg-slate-950/50 block shadow-xs ${
                                                                  isCompactCard ? 'min-h-[6rem]' : 'min-h-[8rem]'
                                                              }`
                                                    }
                                                >
                                                    {isOriginalPhotoMode ? (
                                                        <ImageWithSkeleton
                                                            src={beforeUrl}
                                                            alt={isEn ? 'Before Issue Photo' : 'Foto Sebelum'}
                                                            isDark={isDark}
                                                            containerClassName="w-full flex items-center justify-center"
                                                            className="w-full h-auto max-h-[340px] object-contain"
                                                        />
                                                    ) : (
                                                        <div className="absolute inset-0">
                                                            <ImageWithSkeleton
                                                                src={beforeUrl}
                                                                alt={isEn ? 'Before Issue Photo' : 'Foto Sebelum'}
                                                                isDark={isDark}
                                                                containerClassName="w-full h-full"
                                                                className="w-full h-full object-cover"
                                                            />
                                                        </div>
                                                    )}
                                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex items-end p-1.5 pointer-events-none">
                                                        <span className="text-[10px] text-white keep-white font-semibold bg-black/60 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                            <Eye className="w-2.5 h-2.5 shrink-0" />
                                                            <span>{isEn ? 'Before' : 'Sebelum'}</span>
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* After Resolution Photo */}
                                                <div
                                                    onClick={(e) => openPhotoLightbox(e, 'after')}
                                                    className={
                                                        isOriginalPhotoMode
                                                            ? `group/img relative rounded-lg overflow-hidden border border-emerald-500/50 dark:border-emerald-500/45 w-full flex items-center justify-center shadow-xs ${
                                                                  isDark ? 'bg-slate-950/75' : 'bg-emerald-50/40'
                                                              }`
                                                            : `group/img relative rounded-lg overflow-hidden border border-emerald-500/50 dark:border-emerald-500/45 w-full bg-slate-950/50 block shadow-xs ${
                                                                  isCompactCard ? 'min-h-[6rem]' : 'min-h-[8rem]'
                                                              }`
                                                    }
                                                >
                                                    {isOriginalPhotoMode ? (
                                                        <ImageWithSkeleton
                                                            src={afterUrl}
                                                            alt={isEn ? 'After Resolution Photo' : 'Foto Sesudah'}
                                                            isDark={isDark}
                                                            containerClassName="w-full flex items-center justify-center"
                                                            className="w-full h-auto max-h-[340px] object-contain"
                                                        />
                                                    ) : (
                                                        <div className="absolute inset-0">
                                                            <ImageWithSkeleton
                                                                src={afterUrl}
                                                                alt={isEn ? 'After Resolution Photo' : 'Foto Sesudah'}
                                                                isDark={isDark}
                                                                containerClassName="w-full h-full"
                                                                className="w-full h-full object-cover"
                                                            />
                                                        </div>
                                                    )}
                                                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex items-end p-1.5 pointer-events-none">
                                                        <span className="text-[10px] text-white keep-white font-semibold bg-emerald-600/90 px-1.5 py-0.5 rounded flex items-center gap-1">
                                                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                                            <span>{isEn ? 'After' : 'Sesudah'}</span>
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    }

                                    const singleUrl = beforeUrl || afterUrl;
                                    const isAfterOnly = Boolean(!beforeUrl && afterUrl);

                                    return (
                                        <div className="pt-0.5 flex-1 flex flex-col">
                                            {singleUrl ? (
                                                <div
                                                    onClick={(e) => openPhotoLightbox(e, isAfterOnly ? 'after' : 'before')}
                                                    className={
                                                        isOriginalPhotoMode
                                                            ? `group/img relative flex-1 rounded-lg overflow-hidden border w-full flex items-center justify-center shadow-xs ${
                                                                  isAfterOnly ? 'border-emerald-500/50 dark:border-emerald-500/45' : 'border-slate-300 dark:border-slate-700/60'
                                                              } ${isDark ? 'bg-slate-950/75' : 'bg-slate-100/90'}`
                                                            : `group/img relative flex-1 rounded-lg overflow-hidden border w-full bg-slate-950/50 block shadow-xs ${
                                                                  isAfterOnly ? 'border-emerald-500/50 dark:border-emerald-500/45' : 'border-slate-300 dark:border-slate-700/60'
                                                              } ${isCompactCard ? 'min-h-[6rem]' : 'min-h-[8rem]'}`
                                                    }
                                                >
                                                    {isOriginalPhotoMode ? (
                                                        <ImageWithSkeleton
                                                            src={singleUrl}
                                                            alt={isAfterOnly ? (isEn ? 'After Resolution Photo' : 'Foto Sesudah') : (isEn ? 'Issue Evidence' : 'Bukti Masalah')}
                                                            isDark={isDark}
                                                            containerClassName="w-full flex items-center justify-center"
                                                            className="w-full h-auto max-h-[420px] object-contain"
                                                        />
                                                    ) : (
                                                        <div className="absolute inset-0">
                                                            <ImageWithSkeleton
                                                                src={singleUrl}
                                                                alt={isAfterOnly ? (isEn ? 'After Resolution Photo' : 'Foto Sesudah') : (isEn ? 'Issue Evidence' : 'Bukti Masalah')}
                                                                isDark={isDark}
                                                                containerClassName="w-full h-full"
                                                                className="w-full h-full object-cover"
                                                            />
                                                        </div>
                                                    )}
                                                    <div
                                                        className={
                                                            isOriginalPhotoMode
                                                                ? 'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent flex items-end justify-between p-2 pointer-events-none'
                                                                : 'absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end justify-between p-2 pointer-events-none'
                                                        }
                                                    >
                                                        {isAfterOnly ? (
                                                            <span className="text-[11px] text-white keep-white font-semibold bg-emerald-600/90 px-2 py-0.5 rounded-md flex items-center gap-1">
                                                                <CheckCircle2 className="w-3 h-3" /> {isEn ? 'After' : 'Sesudah'}
                                                            </span>
                                                        ) : (
                                                            <span className="text-[11px] text-white keep-white font-medium bg-black/55 px-2 py-0.5 rounded-md flex items-center gap-1">
                                                                <Eye className="w-3 h-3" /> {isEn ? 'Evidence' : 'Bukti'}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div
                                                    aria-hidden="true"
                                                    className={`rounded-lg border border-dashed w-full flex-1 flex flex-col items-center justify-center gap-1.5 select-none ${
                                                        isOriginalPhotoMode
                                                            ? 'min-h-[160px]'
                                                            : isCompactCard
                                                            ? 'min-h-[6rem]'
                                                            : 'min-h-[8rem]'
                                                    } ${
                                                        isDark
                                                            ? 'bg-slate-900/35 border-slate-700/60 text-slate-500'
                                                            : 'bg-slate-100/60 border-slate-300/80 text-slate-400'
                                                    }`}
                                                >
                                                    <img
                                                        src="/logo.png"
                                                        alt=""
                                                        loading="lazy"
                                                        decoding="async"
                                                        className={`${isCompactCard ? 'h-9' : 'h-11'} w-auto max-w-[110px] object-contain pointer-events-none ${
                                                            isDark ? 'brightness-0 invert opacity-35' : 'opacity-30'
                                                        }`}
                                                    />
                                                    <span className="text-[10.5px] font-medium tracking-wide">
                                                        {isEn ? 'No Evidence Photo' : 'Tanpa Foto Bukti'}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* Assigned Dept, Collaborator Dept(s) & Creator Dept */}
                                {visibleColumns.dept && (() => {
                                    const collabDepts = getCollaboratorDeptsForIssue ? getCollaboratorDeptsForIssue(issue) : [];
                                    return (
                                        <div className={`mt-auto pt-2 border-t flex flex-wrap items-center gap-1.5 ${
                                            isDark ? 'border-slate-700/60' : 'border-slate-200'
                                        }`}>
                                            {(issue.target_departments || []).map((dept) => (
                                                <div
                                                    key={`target-${dept}`}
                                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors shadow-2xs ${
                                                        isDark
                                                            ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                                                            : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                                    }`}
                                                    title={isEn ? 'Assigned Department (owns workflow actions)' : 'Departemen Ditugaskan (pemegang hak aksi)'}
                                                >
                                                    <span>{formatDeptDisplay(dept)}</span>
                                                </div>
                                            ))}
                                            {collabDepts.map((dept) => (
                                                <div
                                                    key={`collab-${dept}`}
                                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors shadow-2xs ${
                                                        isDark
                                                            ? 'bg-sky-950/50 border-sky-600/50 text-sky-300'
                                                            : 'bg-sky-50 border-sky-300 text-sky-800'
                                                    }`}
                                                    title={isEn ? 'Supporting collaborator department (read-only on workflow)' : 'Departemen kolaborator pendukung (tidak mengubah hak aksi utama)'}
                                                >
                                                    <span>+ {formatDeptDisplay(dept)}</span>
                                                </div>
                                            ))}
                                            {issue.reporter_dept && (
                                                <span
                                                    className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
                                                    title={isEn ? 'Creator Department' : 'Departemen Pembuat'}
                                                >
                                                    {isEn ? 'by' : 'dari'} {formatDeptDisplay(issue.reporter_dept)}
                                                </span>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Card Footer: Pelapor & Assignee Info with Subtle Tint */}
                        {showCardFooter && (
                        <div className={`${isCompactCard ? 'p-2.5 pt-2 text-[11px]' : 'p-3.5 sm:p-4 pt-2.5 text-xs'} border-t flex items-center justify-between gap-2 shrink-0 transition-colors ${
                            isDark ? 'bg-slate-900/40 border-slate-700/70' : 'bg-slate-50/70 border-slate-200/90'
                        }`}>
                            {/* Pelapor */}
                            {visibleColumns.reporter ? (
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 ${
                                        isDark ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/60' : 'bg-emerald-100 text-emerald-800'
                                    }`}>
                                        {(issue.reporter_name || 'U').substring(0, 1).toUpperCase()}
                                    </div>
                                    <span className={`text-[11px] truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                        <strong className={isDark ? 'text-white' : 'text-slate-900'}>{issue.reporter_name}</strong>
                                    </span>
                                </div>
                            ) : <div />}

                            {/* Status / Worker Badge */}
                            {(hasWorkersChip || hasResolvedChip) && (
                                <div className="shrink-0 flex items-center gap-1 flex-wrap justify-end">
                                    {hasWorkersChip && (
                                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 truncate ${
                                            isCompactCard ? 'max-w-[110px]' : 'max-w-[180px]'
                                        } ${
                                            isDark ? 'bg-amber-950/60 text-amber-300 border-amber-800/40' : 'bg-amber-50 text-amber-800 border-amber-200'
                                        }`} title={`${isEn ? 'Team' : 'Tim'}: ${(issue.active_workers?.length ? issue.active_workers.join(', ') : issue.claimed_by_name)}`}>
                                            <Users className="w-2.5 h-2.5 shrink-0" />
                                            <span className="truncate">{issue.active_workers?.length ? issue.active_workers.join(', ') : issue.claimed_by_name}</span>
                                        </span>
                                    )}
                                    {hasResolvedChip && (
                                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 ${
                                            isDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        }`}>
                                            <CheckCircle2 className="w-2.5 h-2.5" />
                                            {Array.isArray(issue.contributors) && issue.contributors.length > 0
                                                ? (isEn ? `Resolved (${issue.contributors.length} Team)` : `Selesai (${issue.contributors.length} Tim)`)
                                                : (isEn ? 'Resolved' : 'Selesai')}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
