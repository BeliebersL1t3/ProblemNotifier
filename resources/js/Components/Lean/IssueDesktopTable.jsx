import React from 'react';
import {
    ArrowRightLeft,
    CalendarClock,
    CheckCircle2,
    Clock,
    EyeOff,
    Lock,
    RotateCcw,
    Trash2,
} from 'lucide-react';
import { getEtaBadgeInfo } from '@/Components/CampusFix/EtaPickerField';

export default function IssueDesktopTable({
    currentUser,
    filteredIssues,
    formatDeptDisplay,
    formatRelativeTime,
    getCollaboratorDeptsForIssue,
    getEtaChipClasses,
    isDark,
    isDetailModalClosing,
    isEn,
    isTransferredOutForCurrentView,
    nowMs,
    openDeleteModal,
    openDetailIssue,
    renderLocationBadge,
    selectedDetailIssue,
    setLightboxImage,
    setShowColumnModal,
    visibleColumns,
}) {
    return (
        <div className="hidden md:block overflow-x-auto">
            {['id', 'photo', 'title', 'location', 'dept', 'reporter', 'desc', 'status', 'eta', 'time', 'actions'].some((k) => Boolean(visibleColumns[k])) ? (
            <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                    <tr className={`font-medium border-b text-xs ${
                        isDark ? 'bg-[#151619] text-slate-400 border-white/10' : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}>
                        {visibleColumns.id && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Issue ID' : 'ID Isu'}</th>}
                        {visibleColumns.photo && <th className="py-2.5 px-1 text-center whitespace-nowrap">{isEn ? 'Photo' : 'Foto'}</th>}
                        {visibleColumns.title && <th className="py-2.5 px-2 min-w-[110px] max-w-[160px]">{isEn ? 'Issue Title' : 'Judul Masalah'}</th>}
                        {visibleColumns.location && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Location' : 'Lokasi'}</th>}
                        {visibleColumns.dept && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Department' : 'Departemen'}</th>}
                        {visibleColumns.reporter && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Reporter' : 'Pelapor'}</th>}
                        {visibleColumns.desc && <th className="py-2.5 px-2 min-w-[130px] max-w-[180px]">{isEn ? 'Description' : 'Deskripsi'}</th>}
                        {visibleColumns.status && <th className="py-2.5 px-2 whitespace-nowrap">Status</th>}
                        {visibleColumns.eta && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Est. Completion' : 'Target Selesai'}</th>}
                        {visibleColumns.time && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Time' : 'Waktu'}</th>}
                        {visibleColumns.actions && <th className="py-2.5 px-1.5 text-center whitespace-nowrap">{isEn ? 'Action' : 'Aksi'}</th>}
                    </tr>
                </thead>
                <tbody className={`divide-y font-medium ${
                    isDark ? 'divide-slate-700/60' : 'divide-slate-200'
                }`}>
                    {filteredIssues.map((issue) => {
                        const hasReopenBadge = Number(issue.reopen_count || 0) > 0;
                        const latestReopen = Array.isArray(issue.reopen_history) && issue.reopen_history.length > 0
                            ? issue.reopen_history[issue.reopen_history.length - 1]
                            : null;
                        const reopenTooltip = hasReopenBadge
                            ? isEn
                                ? `Same issue reopened (${issue.reopen_count}x)${latestReopen?.reopened_by ? ` by ${latestReopen.reopened_by}` : ''}${latestReopen?.reason ? ` — Reason: "${latestReopen.reason}"` : ''}`
                                : `Isu yang sama dibuka lagi (${issue.reopen_count}x)${latestReopen?.reopened_by ? ` oleh ${latestReopen.reopened_by}` : ''}${latestReopen?.reason ? ` — Alasan: "${latestReopen.reason}"` : ''}`
                            : '';

                        return (
                            <tr
                                key={issue.id}
                                onClick={(e) => openDetailIssue(issue, e)}
                                className={`cursor-pointer transition-all duration-200 group ${
                                    selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                        ? 'opacity-45'
                                        : isDark ? 'hover:bg-slate-700/50' : 'hover:bg-slate-50'
                                }`}
                                title={isEn ? 'Click row to view full issue details' : 'Klik baris untuk melihat rincian lengkap isu'}
                            >
                                {/* ID ISU */}
                                {visibleColumns.id && (
                                    <td className={`py-2 px-2 font-mono font-bold whitespace-nowrap text-[11px] ${
                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                    }`}>
                                        <div>#{issue.issue_code || ('LEAN-' + issue.id)}</div>
                                        {hasReopenBadge && (
                                            <div className="mt-0.5 font-sans">
                                                <span
                                                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold inline-flex items-center gap-1 border tabular-nums ${
                                                        isDark
                                                            ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                                            : 'bg-purple-100 text-purple-800 border-purple-300'
                                                    }`}
                                                    title={reopenTooltip}
                                                >
                                                    <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                                    <span>{isEn ? `Reopened ${issue.reopen_count}x` : `Dibuka Lagi ${issue.reopen_count}x`}</span>
                                                </span>
                                            </div>
                                        )}
                                    </td>
                                )}

                                {/* FOTO BUKTI (Sebelum / Sesudah) */}
                                {visibleColumns.photo && (() => {
                                    const beforeUrl = issue.image_url || null;
                                    const afterUrl = issue.resolution_image_url || null;
                                    return (
                                        <td className="py-2 px-1 text-center whitespace-nowrap">
                                            {beforeUrl || afterUrl ? (
                                                <div className="inline-flex items-center justify-center gap-1">
                                                    {beforeUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setLightboxImage({ beforeUrl, afterUrl, active: 'before' });
                                                            }}
                                                            className={`w-8 h-8 rounded-md overflow-hidden border inline-block transition-colors cursor-pointer ${
                                                                isDark ? 'border-slate-700 hover:border-emerald-500' : 'border-slate-300 hover:border-emerald-500'
                                                            }`}
                                                            title={isEn ? 'Before photo (click to view)' : 'Foto Sebelum (klik untuk lihat)'}
                                                        >
                                                            <img src={beforeUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                        </button>
                                                    )}
                                                    {afterUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setLightboxImage({ beforeUrl, afterUrl, active: 'after' });
                                                            }}
                                                            className="w-8 h-8 rounded-md overflow-hidden border border-emerald-500 ring-1 ring-emerald-500/30 inline-block transition-colors cursor-pointer"
                                                            title={isEn ? 'After resolution photo (click to view)' : 'Foto Sesudah Selesai (klik untuk lihat)'}
                                                        >
                                                            <img src={afterUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-slate-400 text-[10px] italic">-</span>
                                            )}
                                        </td>
                                    );
                                })()}

                                {/* JUDUL MASALAH */}
                                {visibleColumns.title && (
                                    <td className={`py-2 px-2 font-semibold leading-snug max-w-[160px] truncate ${
                                        isDark ? 'text-white' : 'text-slate-900'
                                    }`} title={issue.title}>
                                        {issue.title}
                                    </td>
                                )}

                                {/* LOKASI */}
                                {visibleColumns.location && (
                                    <td className="py-2 px-2 whitespace-nowrap">
                                        {renderLocationBadge(issue, 'table')}
                                    </td>
                                )}

                                {/* DEPARTEMEN TUJUAN */}
                                {visibleColumns.dept && (() => {
                                    const collabDepts = getCollaboratorDeptsForIssue ? getCollaboratorDeptsForIssue(issue) : [];
                                    return (
                                        <td className="py-2 px-2 whitespace-nowrap">
                                            <div className="flex flex-wrap gap-1">
                                                {(issue.target_departments || []).map((dept) => (
                                                    <span
                                                        key={dept}
                                                        className={`px-2 py-0.5 rounded text-[9.5px] font-semibold border ${
                                                            isDark
                                                                ? 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                                                                : 'bg-slate-100 border-slate-300 text-slate-800'
                                                        }`}
                                                    >
                                                        {formatDeptDisplay(dept)}
                                                    </span>
                                                ))}
                                                {collabDepts.map((dept) => (
                                                    <span
                                                        key={`collab-${dept}`}
                                                        title={isEn ? 'Collaborator department (read-only)' : 'Departemen kolaborator pendukung'}
                                                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold border ${
                                                            isDark
                                                                ? 'bg-sky-950/50 border-sky-600/50 text-sky-300'
                                                                : 'bg-sky-50 border-sky-300 text-sky-800'
                                                        }`}
                                                    >
                                                        + {formatDeptDisplay(dept)}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                    );
                                })()}

                                {/* NAMA PELAPOR */}
                                {visibleColumns.reporter && (
                                    <td className="py-2 px-2 whitespace-nowrap">
                                        <div className={`font-semibold leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {issue.reporter_name}
                                        </div>
                                        <div className={`text-[9px] leading-tight ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {issue.reporter_dept ? formatDeptDisplay(issue.reporter_dept) : (isEn ? 'Staff' : 'Staf')}
                                        </div>
                                    </td>
                                )}

                                {/* DESKRIPSI */}
                                {visibleColumns.desc && (
                                    <td className={`py-2 px-2 text-[11px] max-w-[180px] truncate ${
                                        isDark ? 'text-slate-300' : 'text-slate-600'
                                    }`} title={issue.description}>
                                        {issue.description || <span className="text-slate-400 italic">{isEn ? 'No description' : 'Tidak ada keterangan'}</span>}
                                    </td>
                                )}

                                {/* STATUS BADGE */}
                                {visibleColumns.status && (
                                    <td className="py-2 px-2 whitespace-nowrap">
                                        {issue.status === 'open' && (
                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                Open
                                            </span>
                                        )}
                                        {issue.status === 'in_progress' && (
                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                {isEn ? 'In Progress' : 'Progress'}
                                            </span>
                                        )}
                                        {issue.status === 'pending' && (
                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                            }`}>
                                                <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                                Pending
                                            </span>
                                        )}
                                        {issue.status === 'resolved' && (
                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                            }`}>
                                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                                {isEn ? 'Resolved' : 'Selesai'}
                                            </span>
                                        )}
                                        {!visibleColumns.id && hasReopenBadge && (
                                            <div className="mt-1">
                                                <span
                                                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold inline-flex items-center gap-1 border tabular-nums ${
                                                        isDark
                                                            ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                                                            : 'bg-purple-100 text-purple-800 border-purple-300'
                                                    }`}
                                                    title={reopenTooltip}
                                                >
                                                    <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                                                    <span>{isEn ? `Reopened ${issue.reopen_count}x` : `Dibuka Lagi ${issue.reopen_count}x`}</span>
                                                </span>
                                            </div>
                                        )}
                                        {visibleColumns.accNotif && (
                                            issue.pending_transfer?.to_department ? (
                                                <div className="mt-1">
                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold inline-flex items-center gap-1 border ${
                                                        isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-50 text-amber-800 border-amber-300'
                                                    }`}>
                                                        <Clock className="w-2.5 h-2.5 shrink-0" />
                                                        {isEn ? 'Pending ACC' : 'Menunggu ACC'} ➔ {formatDeptDisplay(issue.pending_transfer.to_department)}
                                                    </span>
                                                </div>
                                            ) : isTransferredOutForCurrentView(issue) ? (
                                                <div className="mt-1">
                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold inline-flex items-center gap-1 border ${
                                                        isDark ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                                    }`}>
                                                        <ArrowRightLeft className="w-2.5 h-2.5 shrink-0" />
                                                        {isEn ? 'Sent' : 'Dialihkan'} ➔ {(issue.target_departments || []).map(formatDeptDisplay).join(', ')}
                                                    </span>
                                                </div>
                                            ) : null
                                        )}
                                    </td>
                                )}

                                {/* PERKIRAAN WAKTU SELESAI (ETA) */}
                                {visibleColumns.eta && (() => {
                                    const etaBadge = getEtaBadgeInfo(issue, nowMs, isEn);
                                    return (
                                        <td className="py-2 px-2 whitespace-nowrap">
                                            {etaBadge ? (
                                                <div
                                                    className={`inline-flex flex-col gap-0.5 px-1.5 py-0.5 rounded border text-[9.5px] leading-tight ${getEtaChipClasses(etaBadge)}`}
                                                    title={etaBadge.formattedFullTarget}
                                                >
                                                    <span className="font-bold flex items-center gap-1">
                                                        <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                                        <span>{etaBadge.formattedTarget}</span>
                                                    </span>
                                                    <span className="text-[9px] font-semibold opacity-90">
                                                        {etaBadge.statusLabel}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-slate-400 text-[10px] italic">—</span>
                                            )}
                                        </td>
                                    );
                                })()}

                                {/* WAKTU PELAPORAN */}
                                {visibleColumns.time && (
                                    <td className={`py-2 px-2 whitespace-nowrap text-[10px] ${
                                        isDark ? 'text-slate-400' : 'text-slate-500'
                                    }`}>
                                        {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                    </td>
                                )}

                                {/* AKSI HAPUS */}
                                {visibleColumns.actions && (
                                    <td className="py-2 px-1.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                        {currentUser?.is_admin ? (
                                            <button
                                                type="button"
                                                onClick={() => openDeleteModal(issue)}
                                                className={`p-1 rounded-md border transition ${
                                                    isDark
                                                        ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30 hover:border-rose-500/60'
                                                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                                }`}
                                                title={isEn ? 'Delete / Hide Ticket' : 'Hapus / Sembunyikan Tiket'}
                                            >
                                                <Trash2 className="w-3 h-3" />
                                            </button>
                                        ) : (
                                            <span
                                                className={`inline-flex items-center justify-center p-1 rounded-md cursor-help ${
                                                    isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'
                                                }`}
                                                title={
                                                    isEn
                                                        ? 'Only Admin can delete tickets'
                                                        : 'Hanya Admin yang dapat menghapus tiket'
                                                }
                                                aria-label={isEn ? 'Delete restricted to Admin' : 'Hapus dibatasi khusus Admin'}
                                            >
                                                <Lock className="w-3 h-3 opacity-65" />
                                            </span>
                                        )}
                                    </td>
                                )}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            ) : (
                <div className={`p-8 text-center space-y-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    <EyeOff className="w-6 h-6 mx-auto opacity-60" />
                    <p className="text-xs font-semibold">
                        {isEn ? 'All table columns are hidden.' : 'Semua kolom tabel disembunyikan.'}
                    </p>
                    <button
                        type="button"
                        onClick={() => setShowColumnModal(true)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold transition-colors cursor-pointer"
                    >
                        {isEn ? 'Customize Displayed Fields' : 'Atur Tampilan Data'}
                    </button>
                </div>
            )}
        </div>
    );
}
