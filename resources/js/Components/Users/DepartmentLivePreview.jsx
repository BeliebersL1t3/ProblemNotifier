import React, { useMemo } from 'react';
import {
    Eye,
    Ticket,
    Users,
    ListOrdered,
    FileSpreadsheet,
    MapPin,
    Clock,
    Tag,
    EyeOff,
} from 'lucide-react';

export function DepartmentLivePreview({
    name = '',
    displayLabel = '',
    shortCode = '',
    colorBg = '#10B981',
    colorText = '#FFFFFF',
    subdivisions = [],
    aliases = '',
    sortOrder = 120,
    isActive = true,
    existingDepartments = [],
    editingDeptId = null,
    focusedField = null,
    isDark = false,
    isEn = false,
}) {
    const previewName = String(name || '').trim() || (isEn ? 'Laundry' : 'Laundry');
    const previewLabel = String(displayLabel || '').trim() || previewName;
    const previewCode =
        String(shortCode || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '') || 'LAU';
    const safeColorBg = colorBg || '#10B981';
    const safeColorText = colorText || '#FFFFFF';
    const previewOrder = Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 120;

    const previewSubs = useMemo(() => {
        const list = Array.isArray(subdivisions)
            ? subdivisions.map((s) => String(s || '').trim()).filter(Boolean)
            : [];
        return list.length > 0 ? list : [previewName];
    }, [subdivisions, previewName]);

    const parsedAliases = useMemo(() => {
        return String(aliases || '')
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean);
    }, [aliases]);

    const dropdownWindow = useMemo(() => {
        const others = (Array.isArray(existingDepartments) ? existingDepartments : [])
            .filter((d) => !editingDeptId || d.id !== editingDeptId)
            .map((d) => ({
                id: `dept-${d.id}`,
                label: d.display_label || d.name,
                order: Number(d.sort_order ?? 100),
                is_active: Boolean(d.is_active),
                color_bg: d.color_bg || '#64748B',
                isDraft: false,
            }));

        const draftEntry = {
            id: '__draft__',
            label: previewLabel,
            order: previewOrder,
            is_active: Boolean(isActive),
            color_bg: safeColorBg,
            isDraft: true,
        };

        const merged = [...others, draftEntry].sort(
            (a, b) => a.order - b.order || String(a.label).localeCompare(String(b.label))
        );
        const draftIdx = merged.findIndex((item) => item.isDraft);
        const start = Math.max(0, draftIdx - 2);
        const end = Math.min(merged.length, start + 5);
        const adjustedStart = Math.max(0, end - 5);
        return {
            items: merged.slice(adjustedStart, end),
            startIndex: adjustedStart,
            draftRank: draftIdx + 1,
            totalCount: merged.length,
        };
    }, [existingDepartments, editingDeptId, previewLabel, previewOrder, isActive, safeColorBg]);

    const cardHighlight = (fields) =>
        focusedField && fields.includes(focusedField)
            ? isDark
                ? 'ring-2 ring-emerald-400/80 border-emerald-500/60 shadow-emerald-950/30 shadow-md'
                : 'ring-2 ring-emerald-500/75 border-emerald-400 shadow-emerald-100 shadow-md'
            : isDark
                ? 'border-slate-800 bg-slate-950/60'
                : 'border-slate-200 bg-white';

    const pillCls = (active) =>
        active
            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40'
            : isDark
                ? 'bg-slate-800 text-slate-400 border-slate-700'
                : 'bg-slate-100 text-slate-500 border-slate-200';

    const isIssueHighlighted = ['code', 'label', 'color'].includes(focusedField);
    const isStaffHighlighted = ['subdivisions', 'label', 'color'].includes(focusedField);
    const isOrderHighlighted = ['order', 'active', 'label'].includes(focusedField);
    const isSheetHighlighted = ['name', 'aliases'].includes(focusedField);

    return (
        <div
            className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 ${
                isDark
                    ? 'bg-slate-900/80 border-slate-700/80'
                    : 'bg-slate-50/90 border-slate-200'
            }`}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                            isDark ? 'text-slate-200' : 'text-slate-800'
                        }`}
                    >
                        {isEn ? 'Live Dashboard Preview' : 'Pratinjau Nyata di Dashboard'}
                    </span>
                </div>
                <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                        focusedField
                            ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/35'
                            : isDark
                                ? 'bg-slate-800 text-slate-400 border-slate-700'
                                : 'bg-white text-slate-500 border-slate-200'
                    }`}
                >
                    {focusedField
                        ? isEn
                            ? 'Highlighting field'
                            : 'Menyorot kolom'
                        : isEn
                            ? 'Click any input'
                            : 'Klik kolom di kiri'}
                </span>
            </div>

            {/* 1. Dashboard Issue Card Preview */}
            <div className={`rounded-xl border p-3 transition-all duration-150 ${cardHighlight(['code', 'label', 'color'])}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <Ticket className="h-3 w-3 shrink-0" />
                        <span>{isEn ? '1. Issue Card (Dashboard)' : '1. Kartu Isu (Dashboard)'}</span>
                    </span>
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${pillCls(isIssueHighlighted)}`}>
                        {isEn ? 'Prefix • Label • Color' : 'Prefix • Label • Warna'}
                    </span>
                </div>

                <div
                    className={`rounded-xl border overflow-hidden ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50/70 border-slate-200'
                    }`}
                >
                    <div className="h-1 w-full" style={{ backgroundColor: safeColorBg }} />
                    <div className="p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-[10px] font-bold shadow-xs transition-transform ${
                                    focusedField === 'code' || focusedField === 'color' ? 'scale-105' : ''
                                }`}
                                style={{ backgroundColor: safeColorBg, color: safeColorText }}
                            >
                                #{previewCode}-261231-401
                            </span>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/25">
                                <Clock className="h-2.5 w-2.5" />
                                Open
                            </span>
                        </div>
                        <div>
                            <p className={`text-xs font-semibold leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Dryer machine not heating' : 'Mesin pengering tidak panas'}
                            </p>
                            <p className={`text-[10px] flex items-center gap-1 mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                <MapPin className="h-2.5 w-2.5 shrink-0" />
                                <span>{isEn ? 'TPI - Operations Area' : 'TPI - Area Operasional'}</span>
                            </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-500/15">
                            <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? 'Assigned Dept:' : 'Dept Dituju:'}
                            </span>
                            <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    focusedField === 'label' || focusedField === 'color' ? 'ring-2 ring-emerald-500/50' : ''
                                }`}
                                style={{ backgroundColor: safeColorBg, color: safeColorText }}
                            >
                                {previewLabel}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* 2. Staff Account & Subdivision Preview */}
            <div className={`rounded-xl border p-3 transition-all duration-150 ${cardHighlight(['subdivisions', 'label', 'color'])}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <Users className="h-3 w-3 shrink-0" />
                        <span>{isEn ? '2. Staff Row (Users Directory)' : '2. Akun Staf (Daftar Pengguna)'}</span>
                    </span>
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${pillCls(isStaffHighlighted)}`}>
                        {isEn ? 'Subdivisions' : 'Subdivisi'}
                    </span>
                </div>

                <div
                    className={`rounded-xl border p-2.5 flex items-center justify-between gap-2.5 ${
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50/70 border-slate-200'
                    }`}
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 shadow-xs"
                            style={{ backgroundColor: safeColorBg, color: safeColorText }}
                        >
                            {previewLabel.charAt(0).toUpperCase() || 'D'}
                        </div>
                        <div className="min-w-0">
                            <p className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                Sari Dewi
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                <span
                                    className="px-1.5 py-0.5 rounded text-[9px] font-bold"
                                    style={{ backgroundColor: safeColorBg, color: safeColorText }}
                                >
                                    {previewLabel}
                                </span>
                                <span
                                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-medium border ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-700 text-slate-200'
                                            : 'bg-white border-slate-300 text-slate-700'
                                    }`}
                                >
                                    <Tag className="h-2.5 w-2.5 opacity-60 shrink-0" />
                                    {previewSubs[0]}
                                </span>
                                {previewSubs.length > 1 && (
                                    <span className={`text-[9px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        +{previewSubs.length - 1} {isEn ? 'more' : 'lainnya'}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. Dropdown & Sort Order Preview */}
            <div className={`rounded-xl border p-3 transition-all duration-150 ${cardHighlight(['order', 'active', 'label'])}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <ListOrdered className="h-3 w-3 shrink-0" />
                        <span>{isEn ? '3. Dropdown Order' : '3. Urutan Dropdown'}</span>
                    </span>
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${pillCls(isOrderHighlighted)}`}>
                        #{dropdownWindow.draftRank}/{dropdownWindow.totalCount}
                    </span>
                </div>

                <div
                    className={`rounded-xl border divide-y overflow-hidden ${
                        isDark ? 'bg-slate-900 border-slate-800 divide-slate-800' : 'bg-white border-slate-200 divide-slate-100'
                    }`}
                >
                    {dropdownWindow.items.map((item, idx) => {
                        const rank = dropdownWindow.startIndex + idx + 1;
                        return (
                            <div
                                key={item.id}
                                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] ${
                                    item.isDraft
                                        ? isActive
                                            ? isDark
                                                ? 'bg-emerald-500/15 text-emerald-200 font-bold'
                                                : 'bg-emerald-50 text-emerald-900 font-bold'
                                            : isDark
                                                ? 'bg-rose-950/30 text-rose-300 line-through opacity-80'
                                                : 'bg-rose-50 text-rose-700 line-through opacity-80'
                                        : isDark
                                            ? 'text-slate-300'
                                            : 'text-slate-600'
                                }`}
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-[10px] opacity-60 w-4 shrink-0">
                                        {rank}.
                                    </span>
                                    <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                                        style={{ backgroundColor: item.color_bg }}
                                    />
                                    <span className="truncate">{item.label}</span>
                                    {item.isDraft && !isActive && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-500/15 text-rose-500 no-underline shrink-0">
                                            <EyeOff className="h-2.5 w-2.5" />
                                            {isEn ? 'Hidden' : 'Sembunyi'}
                                        </span>
                                    )}
                                </div>
                                <span className="font-mono text-[10px] opacity-60 shrink-0 tabular-nums">
                                    {item.order}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* 4. Database / Google Sheet Key & Aliases Preview */}
            <div className={`rounded-xl border p-3 transition-all duration-150 ${cardHighlight(['name', 'aliases'])}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <FileSpreadsheet className="h-3 w-3 shrink-0" />
                        <span>{isEn ? '4. Google Sheet & Sync Matching' : '4. Google Sheet & Pencocokan Sync'}</span>
                    </span>
                    <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${pillCls(isSheetHighlighted)}`}>
                        {isEn ? 'Key • Aliases' : 'Key • Alias'}
                    </span>
                </div>

                <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                            {isEn ? 'Saved in DB & Sheet:' : 'Tersimpan di DB & Sheet:'}
                        </span>
                        <span
                            className={`font-mono font-bold px-2 py-0.5 rounded border text-[10px] ${
                                isDark
                                    ? 'bg-slate-900 border-slate-700 text-emerald-300'
                                    : 'bg-slate-100 border-slate-300 text-emerald-800'
                            }`}
                        >
                            {previewName}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className={`text-[10px] mr-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn ? 'Auto-matches:' : 'Otomatis cocok:'}
                        </span>
                        {parsedAliases.length > 0 ? (
                            parsedAliases.map((alias, idx) => (
                                <span
                                    key={`${alias}-${idx}`}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                        isDark
                                            ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                                            : 'bg-sky-50 border-sky-200 text-sky-800'
                                    }`}
                                >
                                    {alias}
                                </span>
                            ))
                        ) : (
                            <span className={`text-[10px] italic ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                {isEn ? 'None (only exact key name)' : 'Kosong (hanya nama key persis)'}
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default DepartmentLivePreview;
