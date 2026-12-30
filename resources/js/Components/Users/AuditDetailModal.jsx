import React from 'react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/Components/UI/Dialog';
import {
    Clock,
    User,
    Globe,
    ChevronLeft,
    ChevronRight,
    Hash,
} from 'lucide-react';
import { AuditDiffViewer } from './AuditDiffViewer';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';

export function AuditDetailModal({
    open,
    onOpenChange,
    log,
    actionBadge,
    targetName,
    formattedDate,
    currentIndex = -1,
    totalCount = 0,
    onPrev,
    onNext,
}) {
    const { isDark } = useLeanTheme();
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const canGoPrev = currentIndex > 0;
    const canGoNext = currentIndex >= 0 && currentIndex < totalCount - 1;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={`max-w-3xl w-[95vw] max-h-[88vh] flex flex-col p-0 overflow-hidden rounded-2xl border shadow-2xl liquid-glass-modal ${
                    isDark
                        ? 'liquid-glass-dark bg-slate-900 border-slate-700 text-slate-100'
                        : 'liquid-glass-light bg-white border-slate-200 text-slate-900'
                }`}
            >
                {log && (
                    <>
                        {/* Header */}
                        <DialogHeader
                            className={`px-5 pr-12 py-4 border-b shrink-0 ${
                                isDark ? 'border-slate-800' : 'border-slate-200'
                            }`}
                        >
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                {actionBadge}
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-700 text-slate-300'
                                            : 'bg-slate-100 border-slate-200 text-slate-600'
                                    }`}
                                >
                                    <Hash className="h-2.5 w-2.5" />
                                    <span>{log.id}</span>
                                </span>
                            </div>
                            <DialogTitle
                                className={`text-base sm:text-lg font-bold leading-snug ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                }`}
                            >
                                {targetName || log.target_user_name || (isEn ? 'Admin Activity' : 'Perubahan Admin')}
                            </DialogTitle>
                            <DialogDescription
                                className={`text-xs ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                            >
                                {isEn ? 'Admin Activity Change Details' : 'Rincian Perubahan Aktivitas Admin'}
                            </DialogDescription>
                        </DialogHeader>

                        {/* Metadata Strip */}
                        <div
                            className={`px-5 py-3 border-b grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0 ${
                                isDark
                                    ? 'bg-slate-950/60 border-slate-800'
                                    : 'bg-slate-50/90 border-slate-200'
                            }`}
                        >
                            <div
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                                    isDark
                                        ? 'bg-slate-900 border-slate-800'
                                        : 'bg-white border-slate-200'
                                }`}
                            >
                                <div
                                    className={`p-1.5 rounded-lg shrink-0 ${
                                        isDark
                                            ? 'bg-emerald-500/15 text-emerald-400'
                                            : 'bg-emerald-50 text-emerald-700'
                                    }`}
                                >
                                    <User className="h-3.5 w-3.5" />
                                </div>
                                <div className="min-w-0">
                                    <span
                                        className={`block text-[10px] font-medium ${
                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                        }`}
                                    >
                                        {isEn ? 'Acting Admin' : 'Admin Pelaksana'}
                                    </span>
                                    <span
                                        className={`block text-xs font-semibold truncate ${
                                            isDark ? 'text-emerald-300' : 'text-emerald-800'
                                        }`}
                                    >
                                        {log.admin_name || '-'}
                                    </span>
                                </div>
                            </div>

                            <div
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                                    isDark
                                        ? 'bg-slate-900 border-slate-800'
                                        : 'bg-white border-slate-200'
                                }`}
                            >
                                <div
                                    className={`p-1.5 rounded-lg shrink-0 ${
                                        isDark
                                            ? 'bg-sky-500/15 text-sky-400'
                                            : 'bg-sky-50 text-sky-700'
                                    }`}
                                >
                                    <Clock className="h-3.5 w-3.5" />
                                </div>
                                <div className="min-w-0">
                                    <span
                                        className={`block text-[10px] font-medium ${
                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                        }`}
                                    >
                                        {isEn ? 'Timestamp (WIB)' : 'Waktu (WIB)'}
                                    </span>
                                    <span
                                        className={`block text-xs font-mono font-semibold truncate ${
                                            isDark ? 'text-slate-100' : 'text-slate-800'
                                        }`}
                                    >
                                        {formattedDate || '-'}
                                    </span>
                                </div>
                            </div>

                            <div
                                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border ${
                                    isDark
                                        ? 'bg-slate-900 border-slate-800'
                                        : 'bg-white border-slate-200'
                                }`}
                            >
                                <div
                                    className={`p-1.5 rounded-lg shrink-0 ${
                                        isDark
                                            ? 'bg-amber-500/15 text-amber-400'
                                            : 'bg-amber-50 text-amber-700'
                                    }`}
                                >
                                    <Globe className="h-3.5 w-3.5" />
                                </div>
                                <div className="min-w-0">
                                    <span
                                        className={`block text-[10px] font-medium ${
                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                        }`}
                                    >
                                        {isEn ? 'IP Address' : 'Alamat IP'}
                                    </span>
                                    <span
                                        className={`block text-xs font-mono font-semibold truncate ${
                                            isDark ? 'text-slate-100' : 'text-slate-800'
                                        }`}
                                    >
                                        {log.ip_address || '-'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Scrollable Diff Body */}
                        <div className="flex-1 overflow-y-auto px-5 py-4">
                            <AuditDiffViewer key={log.id} log={log} />
                        </div>

                        {/* Footer */}
                        <DialogFooter
                            className={`px-5 py-3.5 border-t flex flex-row items-center justify-between gap-2 shrink-0 ${
                                isDark
                                    ? 'border-slate-800 bg-slate-950/60'
                                    : 'border-slate-200 bg-slate-50/90'
                            }`}
                        >
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={onPrev}
                                    disabled={!canGoPrev}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                        isDark
                                            ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                            : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                    }`}
                                    title={isEn ? 'Previous Log' : 'Log Sebelumnya'}
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">{isEn ? 'Previous' : 'Sebelumnya'}</span>
                                </button>
                                <span
                                    className={`text-[11px] font-mono tabular-nums px-1.5 ${
                                        isDark ? 'text-slate-400' : 'text-slate-500'
                                    }`}
                                >
                                    {totalCount > 0 ? `${currentIndex + 1} / ${totalCount}` : '0 / 0'}
                                </span>
                                <button
                                    type="button"
                                    onClick={onNext}
                                    disabled={!canGoNext}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                        isDark
                                            ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                            : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                    }`}
                                    title={isEn ? 'Next Log' : 'Log Berikutnya'}
                                >
                                    <span className="hidden sm:inline">{isEn ? 'Next' : 'Berikutnya'}</span>
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                            </div>

                            <button
                                type="button"
                                onClick={() => onOpenChange?.(false)}
                                className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors shadow-sm cursor-pointer"
                            >
                                {isEn ? 'Close' : 'Tutup'}
                            </button>
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}

export default AuditDetailModal;
