import React from 'react';
import {
    Eye,
    EyeOff,
    RotateCcw,
    SlidersHorizontal,
    Sparkles,
    X,
} from 'lucide-react';
import { DEPARTMENT_CARD_PALETTE } from '@/constants/leanDashboard';

export default function ColumnCustomizerModal({
    isDark,
    isEn,
    columnDefs,
    visibleColumns,
    activeColumnCount,
    toggleColumn,
    setAllColumns,
    allColumnsSelected,
    resetColumns,
    setShowColumnModal,
    cardColorMode,
    setCardColorMode,
    photoDisplayMode,
    setPhotoDisplayMode,
    formatDeptDisplay,
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
            <div className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
            }`}>
                {/* Header */}
                <div className={`p-4 border-b flex items-center justify-between liquid-glass-subtle ${
                    isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                }`}>
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                            <SlidersHorizontal className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{isEn ? 'Customize Data View' : 'Kustomisasi Tampilan Data'}</h3>
                            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? `Select fields to display (${activeColumnCount} of ${columnDefs.length} active)` : `Pilih data yang ingin dimunculkan (${activeColumnCount} dari ${columnDefs.length} aktif)`}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setShowColumnModal(false)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                            isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Column Toggles & Card Color Mode */}
                <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto">
                    {/* Card Accent Color Mode Selector */}
                    <div
                        className={`p-2.5 rounded-xl border space-y-2 mb-1 ${
                            isDark
                                ? 'bg-slate-800/75 border-slate-700/80'
                                : 'bg-slate-50/90 border-slate-200'
                        }`}
                    >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span className={`text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {isEn ? 'Card Accent Color' : 'Warna Kartu Isu'}
                                </span>
                            </div>
                            <div
                                role="group"
                                aria-label={isEn ? 'Card accent color' : 'Warna kartu isu'}
                                className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-bold ${
                                    isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={() => setCardColorMode('status')}
                                    aria-pressed={cardColorMode === 'status'}
                                    className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                        cardColorMode === 'status'
                                            ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                            : isDark
                                            ? 'text-slate-400 hover:text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {isEn ? 'Issue Status' : 'Status Isu'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setCardColorMode('department')}
                                    aria-pressed={cardColorMode === 'department'}
                                    className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                        cardColorMode === 'department'
                                            ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                            : isDark
                                            ? 'text-slate-400 hover:text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {isEn ? 'Department' : 'Departemen'}
                                </button>
                            </div>
                        </div>

                        {cardColorMode === 'department' && (
                            <div
                                className={`pt-2 border-t flex flex-wrap gap-1.5 ${
                                    isDark ? 'border-slate-700/70' : 'border-slate-200/80'
                                }`}
                            >
                                {DEPARTMENT_CARD_PALETTE.map((item) => (
                                    <span
                                        key={item.dept}
                                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                            isDark
                                                ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
                                                : 'bg-white border-slate-200 text-slate-700'
                                        }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full shrink-0 ${item.swatch}`} />
                                        <span>{formatDeptDisplay(item.dept)}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>

                    {columnDefs.map((col) => {
                        const isVisible = !!visibleColumns[col.id];
                        return (
                            <div key={col.id} className="space-y-1.5">
                                <button
                                    type="button"
                                    onClick={() => toggleColumn(col.id)}
                                    className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                                        isVisible
                                            ? isDark
                                                ? 'bg-slate-800/90 border-emerald-500/50 text-white'
                                                : 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                                            : isDark
                                            ? 'bg-slate-900/60 border-slate-800 text-slate-500 hover:border-slate-700'
                                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5">
                                        {(() => {
                                            const ColIcon = col.icon;
                                            return <ColIcon className={`w-4 h-4 shrink-0 ${isVisible ? 'text-emerald-400' : 'text-slate-400'}`} />;
                                        })()}
                                        <span className={isVisible ? (isDark ? 'text-white font-semibold' : 'text-slate-900 font-semibold') : (isDark ? 'text-slate-400' : 'text-slate-500')}>{col.label}</span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        {isVisible ? (
                                            <span className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                                                isDark ? 'text-emerald-400 bg-emerald-950/80 border-emerald-800/60' : 'text-emerald-800 bg-emerald-100 border-emerald-300'
                                            }`}>
                                                <Eye className="w-3 h-3" />
                                                {isEn ? 'Shown' : 'Tampil'}
                                            </span>
                                        ) : (
                                            <span className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                                                isDark ? 'text-slate-500 bg-slate-800/60 border-slate-800' : 'text-slate-500 bg-slate-200 border-slate-300'
                                            }`}>
                                                <EyeOff className="w-3 h-3" />
                                                {isEn ? 'Hidden' : 'Disembunyikan'}
                                            </span>
                                        )}
                                    </div>
                                </button>

                                {col.id === 'photo' && isVisible && (
                                    <div
                                        className={`ml-3 pl-3 border-l-2 flex items-center justify-between gap-2 py-1 ${
                                            isDark ? 'border-emerald-500/40' : 'border-emerald-300'
                                        }`}
                                    >
                                        <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                            {isEn ? 'Card Photo Size' : 'Ukuran Foto di Kartu'}
                                        </span>
                                        <div
                                            role="group"
                                            aria-label={isEn ? 'Card photo size' : 'Ukuran foto di kartu'}
                                            className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-bold ${
                                                isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => setPhotoDisplayMode('compact')}
                                                aria-pressed={photoDisplayMode === 'compact'}
                                                className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                    photoDisplayMode === 'compact'
                                                        ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                        : isDark
                                                        ? 'text-slate-400 hover:text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                {isEn ? 'Compact' : 'Ringkas'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPhotoDisplayMode('original')}
                                                aria-pressed={photoDisplayMode === 'original'}
                                                className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                    photoDisplayMode === 'original'
                                                        ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                        : isDark
                                                        ? 'text-slate-400 hover:text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                {isEn ? 'Original' : 'Ukuran Asli'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Actions Footer */}
                <div className={`p-3 border-t flex items-center justify-between gap-2 ${
                    isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                }`}>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setAllColumns(!allColumnsSelected)}
                            className={`px-2.5 py-1.5 text-[11px] rounded-lg transition-colors cursor-pointer ${
                                isDark ? 'text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700' : 'text-slate-700 hover:text-slate-900 bg-slate-200 hover:bg-slate-300'
                            }`}
                        >
                            {allColumnsSelected
                                ? (isEn ? 'Hide All' : 'Sembunyikan Semua')
                                : (isEn ? 'Select All' : 'Pilih Semua')}
                        </button>
                        <button
                            type="button"
                            onClick={resetColumns}
                            title={isEn ? 'Reset fields, photo size & card colors to default' : 'Kembalikan kolom, ukuran foto & warna kartu ke bawaan'}
                            className={`px-2.5 py-1.5 text-[11px] rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                                isDark ? 'text-slate-400 hover:text-slate-200 bg-slate-800/60 hover:bg-slate-800' : 'text-slate-600 hover:text-slate-800 bg-slate-200 hover:bg-slate-300'
                            }`}
                        >
                            <RotateCcw className="w-3 h-3" />
                            Reset
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowColumnModal(false)}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition-all"
                    >
                        {isEn ? 'Done' : 'Selesai'}
                    </button>
                </div>
            </div>
        </div>
    );
}
