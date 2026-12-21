import React, { useState, useEffect, useRef } from 'react';
import {
    ArrowRightLeft,
    ArrowUpDown,
    Building2,
    Calendar,
    Check,
    ChevronDown,
    LayoutGrid,
    MapPin,
    Plus,
    Search,
    SlidersHorizontal,
    Table,
    User,
    X,
} from 'lucide-react';
import { MONTH_OPTIONS_TIME_FILTER } from '@/constants/leanDashboard';

function ExtraFilterSections({
    counts,
    isDark,
    isEn,
    isIssuesLoaded,
    selectedLocationFilter,
    setSelectedLocationFilter,
    setShowMyReports,
    setShowTransferredOut,
    showMyReports,
    showTransferredOut,
}) {
    return (
        <>
            {/* Section: Location */}
            <div>
                <div
                    className={`px-0.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                >
                    <MapPin className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>{isEn ? 'Location' : 'Lokasi'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                    {[
                        { key: 'all', label: isEn ? 'All' : 'Semua' },
                        { key: 'TBR', label: 'TBR' },
                        { key: 'TPI', label: 'TPI' },
                        { key: 'Kantor', label: isEn ? 'Office' : 'Kantor' },
                    ].map((locOpt) => {
                        const isLocActive = selectedLocationFilter === locOpt.key;
                        const locCount = counts.locationCounts?.[locOpt.key] ?? 0;
                        return (
                            <button
                                key={locOpt.key}
                                type="button"
                                onClick={() => {
                                    if (locOpt.key === 'all') {
                                        setSelectedLocationFilter('all');
                                    } else {
                                        setSelectedLocationFilter((prev) => (prev === locOpt.key ? 'all' : locOpt.key));
                                    }
                                }}
                                aria-pressed={isLocActive}
                                className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-1 min-w-0 transition-colors cursor-pointer ${
                                    isLocActive
                                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                        : isDark
                                        ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                }`}
                            >
                                <span className="truncate">{locOpt.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                                        isLocActive
                                            ? 'bg-black/25 text-white keep-white'
                                            : isDark
                                            ? 'bg-slate-950/70 text-slate-400'
                                            : 'bg-slate-200/80 text-slate-600'
                                    }`}
                                >
                                    {isIssuesLoaded ? locCount : '-'}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

            {/* Section: Special Filter */}
            <div className="flex flex-col gap-1.5">
                <div
                    className={`px-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                >
                    {isEn ? 'Special Filter' : 'Filter Khusus'}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        setShowMyReports((prev) => {
                            const next = !prev;
                            if (next) setShowTransferredOut(false);
                            return next;
                        });
                    }}
                    aria-pressed={showMyReports}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        showMyReports
                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                            : isDark
                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                        <User className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{isEn ? 'My Reports' : 'Laporan Saya'}</span>
                    </span>
                    <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                            showMyReports
                                ? 'bg-black/25 text-white keep-white'
                                : isDark
                                ? 'bg-emerald-950 text-emerald-300'
                                : 'bg-emerald-100 text-emerald-800'
                        }`}
                    >
                        {counts.myReports}
                    </span>
                </button>

                {(counts.transferredOut > 0 || showTransferredOut) && (
                    <button
                        type="button"
                        onClick={() => {
                            setShowTransferredOut((prev) => {
                                const next = !prev;
                                if (next) setShowMyReports(false);
                                return next;
                            });
                        }}
                        aria-pressed={showTransferredOut}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            showTransferredOut
                                ? 'bg-indigo-600 border-indigo-500 text-white keep-white'
                                : isDark
                                ? 'bg-white/5 border-white/10 hover:bg-white/10 text-indigo-300'
                                : 'bg-indigo-50/70 border-indigo-200 hover:bg-indigo-100/80 text-indigo-700'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{isEn ? 'Transferred' : 'Dialihkan'}</span>
                        </span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                                showTransferredOut
                                    ? 'bg-black/25 text-white keep-white'
                                    : isDark
                                    ? 'bg-indigo-950 text-indigo-300'
                                    : 'bg-indigo-100 text-indigo-800'
                            }`}
                        >
                            {counts.transferredOut}
                        </span>
                    </button>
                )}
            </div>
        </>
    );
}

export default function IssueFilterBar({
    activeColumnCount,
    activeExtraFilterCount,
    activeStatusPresetKey,
    cardGridCols,
    columnDefs,
    counts,
    customEndDate,
    customStartDate,
    departments,
    desktopFilterMenuRef,
    desktopTimeMenuRef,
    formatDeptDisplay,
    handleCustomDateChange,
    handleViewModeChange,
    isDark,
    isEn,
    isIssuesLoaded,
    mobileTimeMenuRef,
    resetExtraFilters,
    resetTimeFilter,
    searchQuery,
    selectedDeptFilter,
    selectedLocationFilter,
    selectedMonthFilter,
    selectedStatuses,
    setCardGridCols,
    setCustomEndDate,
    setCustomStartDate,
    setSearchQuery,
    setSelectedDeptFilter,
    setSelectedLocationFilter,
    setSelectedMonthFilter,
    setShowColumnModal,
    setShowDesktopFilterMenu,
    setShowMyReports,
    setShowReportModal,
    setShowTimeFilterMenu,
    setShowTransferredOut,
    setSortBy,
    setStatusPreset,
    showDesktopFilterMenu,
    showMyReports,
    showTimeFilterMenu,
    showTransferredOut,
    sortBy,
    timeFilterDisplayLabel,
    toggleStatus,
    viewMode,
}) {
    const [showDeptMenu, setShowDeptMenu] = useState(false);
    const [showSortMenu, setShowSortMenu] = useState(false);
    const mobileDeptMenuRef = useRef(null);
    const desktopDeptMenuRef = useRef(null);
    const mobileSortMenuRef = useRef(null);
    const desktopSortMenuRef = useRef(null);

    useEffect(() => {
        if (!showDeptMenu && !showSortMenu) return undefined;

        const handleMouseDown = (event) => {
            const clickedInsideDept =
                mobileDeptMenuRef.current?.contains(event.target) ||
                desktopDeptMenuRef.current?.contains(event.target);
            const clickedInsideSort =
                mobileSortMenuRef.current?.contains(event.target) ||
                desktopSortMenuRef.current?.contains(event.target);

            if (showDeptMenu && !clickedInsideDept) {
                setShowDeptMenu(false);
            }
            if (showSortMenu && !clickedInsideSort) {
                setShowSortMenu(false);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setShowDeptMenu(false);
                setShowSortMenu(false);
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showDeptMenu, showSortMenu]);

    const toggleTimeMenu = () => {
        setShowDeptMenu(false);
        setShowSortMenu(false);
        setShowDesktopFilterMenu(false);
        setShowTimeFilterMenu((prev) => !prev);
    };

    const toggleDeptMenu = () => {
        setShowTimeFilterMenu(false);
        setShowSortMenu(false);
        setShowDesktopFilterMenu(false);
        setShowDeptMenu((prev) => !prev);
    };

    const toggleSortMenu = () => {
        setShowTimeFilterMenu(false);
        setShowDeptMenu(false);
        setShowDesktopFilterMenu(false);
        setShowSortMenu((prev) => !prev);
    };

    const sortOptions = [
        {
            key: 'newest',
            label: isEn ? 'Newest' : 'Terbaru',
            mobileLabel: isEn ? 'Newest' : 'Terbaru',
        },
        {
            key: 'oldest',
            label: isEn ? 'Oldest' : 'Terlama',
            mobileLabel: isEn ? 'Oldest' : 'Terlama',
        },
        {
            key: 'status',
            label: isEn ? 'Progress Status' : 'Status Progres',
            mobileLabel: isEn ? 'Status' : 'Status',
        },
        {
            key: 'eta_urgent',
            label: isEn ? 'Longest Without Update' : 'Paling Lama Tanpa Update',
            mobileLabel: isEn ? 'Overdue' : 'Tanpa Update',
        },
        {
            key: 'open_first',
            label: isEn ? 'Open (Unclaimed)' : 'Belum Ditangani (Open)',
            mobileLabel: isEn ? 'Open First' : 'Open Dulu',
        },
    ];

    const desktopDeptLabel =
        selectedDeptFilter === 'all'
            ? isEn
                ? 'All Departments'
                : 'Semua Departemen'
            : formatDeptDisplay(selectedDeptFilter);
    const mobileDeptLabel =
        selectedDeptFilter === 'all'
            ? isEn
                ? 'All Dept'
                : 'Semua Dept'
            : formatDeptDisplay(selectedDeptFilter);
    const activeSortOption = sortOptions.find((o) => o.key === sortBy) || sortOptions[0];

    const renderDeptFilterPopover = (positionClass) => (
        <div
            role="dialog"
            aria-label={isEn ? 'Department Filter' : 'Filter Departemen'}
            className={`absolute top-full mt-2 z-50 rounded-2xl border p-3 max-h-[75vh] overflow-y-auto backdrop-blur-xl ${positionClass} ${
                isDark
                    ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                    : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
            }`}
        >
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isEn ? 'Department' : 'Filter Departemen'}</span>
                </span>
                {selectedDeptFilter !== 'all' && (
                    <button
                        type="button"
                        onClick={() => {
                            setSelectedDeptFilter('all');
                            setShowDeptMenu(false);
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                            isDark
                                ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                    >
                        Reset
                    </button>
                )}
            </div>

            <button
                type="button"
                onClick={() => {
                    setSelectedDeptFilter('all');
                    setShowDeptMenu(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                    selectedDeptFilter === 'all'
                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                        : isDark
                        ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                }`}
            >
                <span className="truncate">{isEn ? 'All Departments' : 'Semua Departemen'}</span>
                {selectedDeptFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
            </button>

            <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

            <div className="grid grid-cols-2 gap-1.5">
                {departments.map((dept) => {
                    const isActive = selectedDeptFilter === dept;
                    return (
                        <button
                            key={dept}
                            type="button"
                            onClick={() => {
                                setSelectedDeptFilter(dept);
                                setShowDeptMenu(false);
                            }}
                            title={formatDeptDisplay(dept)}
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold text-left flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                                isActive
                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                    : isDark
                                    ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                            }`}
                        >
                            <span className="leading-snug break-words">{formatDeptDisplay(dept)}</span>
                            {isActive && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                    );
                })}
            </div>
        </div>
    );

    const renderSortFilterPopover = (positionClass) => (
        <div
            role="dialog"
            aria-label={isEn ? 'Sort By' : 'Urutkan'}
            className={`absolute top-full mt-2 z-50 rounded-2xl border p-3 max-h-[75vh] overflow-y-auto backdrop-blur-xl ${positionClass} ${
                isDark
                    ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                    : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
            }`}
        >
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <ArrowUpDown className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{isEn ? 'Sort By' : 'Urutkan'}</span>
                </span>
                {sortBy !== 'newest' && (
                    <button
                        type="button"
                        onClick={() => {
                            setSortBy('newest');
                            setShowSortMenu(false);
                        }}
                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                            isDark
                                ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                    >
                        Reset
                    </button>
                )}
            </div>

            <div className="space-y-1.5">
                {sortOptions.map((opt) => {
                    const isActive = sortBy === opt.key;
                    return (
                        <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                                setSortBy(opt.key);
                                setShowSortMenu(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold text-left transition-colors cursor-pointer ${
                                isActive
                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                    : isDark
                                    ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                            }`}
                        >
                            <span className="truncate">{opt.label}</span>
                            {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                    );
                })}
            </div>
        </div>
    );

    const renderTimeFilterPopover = (widthClass) => {
        const quickOptions = [
            { key: 'all', label: isEn ? 'All Time' : 'Semua' },
            { key: 'today', label: isEn ? 'Today' : 'Hari Ini' },
            { key: '1w', label: isEn ? '1 Week' : '1 Minggu' },
            { key: '2w', label: isEn ? '2 Weeks' : '2 Minggu' },
            { key: '3w', label: isEn ? '3 Weeks' : '3 Minggu' },
            { key: '4w', label: isEn ? '4 Weeks' : '4 Minggu' },
        ];

        return (
            <div
                role="dialog"
                aria-label={isEn ? 'Time Filter' : 'Filter Waktu'}
                className={`absolute top-full left-0 mt-2 z-50 rounded-2xl border p-3 max-h-[75vh] overflow-y-auto backdrop-blur-xl ${widthClass} ${
                    isDark
                        ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                        : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
                }`}
            >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{isEn ? 'Time Filter' : 'Filter Waktu'}</span>
                    </span>
                    {selectedMonthFilter !== 'all' && (
                        <button
                            type="button"
                            onClick={resetTimeFilter}
                            className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                isDark
                                    ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                        >
                            Reset
                        </button>
                    )}
                </div>

                {/* Section 1: Quick Rolling Presets */}
                <div className="mb-2.5">
                    <div
                        className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                    >
                        {isEn ? 'Quick Range' : 'Cepat'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                        {quickOptions.map((opt) => {
                            const isActive = selectedMonthFilter === opt.key;
                            return (
                                <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => {
                                        setSelectedMonthFilter(opt.key);
                                        setShowTimeFilterMenu(false);
                                    }}
                                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                        isActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                            : isDark
                                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* Section 2: Specific Date or Optional Range */}
                <div className="mb-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                                isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}
                        >
                            {isEn ? 'Specific Date / Range' : 'Tanggal Spesifik / Rentang'}
                        </span>
                    </div>
                    <p className={`text-[10px] mb-2 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isEn
                            ? 'Pick 1 date or a From–To range (WIB).'
                            : 'Isi 1 tanggal atau rentang Dari–Sampai (WIB).'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex flex-col gap-1 min-w-0">
                            <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {isEn ? 'Date / From' : 'Tanggal / Dari'}
                            </span>
                            <input
                                type="date"
                                value={customStartDate}
                                onChange={(e) => handleCustomDateChange('start', e.target.value)}
                                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                className={`w-full rounded-lg border px-2 py-1 text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-950/70 border-white/15 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                            />
                        </label>
                        <label className="flex flex-col gap-1 min-w-0">
                            <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {isEn ? 'To (Optional)' : 'Sampai (Opsional)'}
                            </span>
                            <input
                                type="date"
                                value={customEndDate}
                                onChange={(e) => handleCustomDateChange('end', e.target.value)}
                                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                className={`w-full rounded-lg border px-2 py-1 text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-950/70 border-white/15 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                            />
                        </label>
                    </div>
                    {(customStartDate || customEndDate) && (
                        <div className="mt-2 flex items-center justify-end gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setCustomStartDate('');
                                    setCustomEndDate('');
                                    if (selectedMonthFilter === 'custom_date') {
                                        setSelectedMonthFilter('all');
                                    }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                    isDark
                                        ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                            >
                                {isEn ? 'Clear Dates' : 'Hapus Tanggal'}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedMonthFilter('custom_date');
                                    setShowTimeFilterMenu(false);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                            >
                                {isEn ? 'Apply' : 'Terapkan'}
                            </button>
                        </div>
                    )}
                </div>

                <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* Section 3: Per Calendar Month */}
                <div>
                    <div
                        className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                    >
                        {isEn ? 'By Month' : 'Per Bulan'}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                        {MONTH_OPTIONS_TIME_FILTER.map((mOpt) => {
                            const isActive = selectedMonthFilter === mOpt.value;
                            return (
                                <button
                                    key={mOpt.value}
                                    type="button"
                                    onClick={() => {
                                        setSelectedMonthFilter(mOpt.value);
                                        setShowTimeFilterMenu(false);
                                    }}
                                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                        isActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                            : isDark
                                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {isEn ? mOpt.labelEn : mOpt.labelId}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        );
    };

    const renderExtraFilterSections = () => (
        <ExtraFilterSections
            counts={counts}
            isDark={isDark}
            isEn={isEn}
            isIssuesLoaded={isIssuesLoaded}
            selectedLocationFilter={selectedLocationFilter}
            setSelectedLocationFilter={setSelectedLocationFilter}
            setShowMyReports={setShowMyReports}
            setShowTransferredOut={setShowTransferredOut}
            showMyReports={showMyReports}
            showTransferredOut={showTransferredOut}
        />
    );

    return (
        <>
        <div className="space-y-2 mb-3 relative z-30">
                    {/* MOBILE ROW 1: MASTER SEARCH + ICON-ONLY VIEW SWITCHER & COLUMN CUSTOMIZER (ICON-FIRST) */}
                    <div className="flex sm:hidden items-center gap-1.5">
                        <div className="relative flex-1 min-w-0">
                            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={isEn ? 'Search tickets' : 'Cari tiket'}
                                className={`w-full text-xs rounded-xl pl-8 pr-7 py-2 focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors border liquid-glass-control ${
                                    isDark
                                        ? 'text-slate-200 placeholder-slate-500'
                                        : 'text-slate-900 placeholder-slate-400'
                                }`}
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                                    title={isEn ? 'Clear search' : 'Hapus pencarian'}
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        {/* Mobile Quick Icon: Switch Cards / Table */}
                        <button
                            type="button"
                            onClick={() => handleViewModeChange(viewMode === 'cards' ? 'table' : 'cards')}
                            className={`w-9 h-9 flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer liquid-glass-subtle ${
                                viewMode === 'cards'
                                    ? 'bg-emerald-600 text-white keep-white'
                                    : isDark
                                    ? 'text-slate-300'
                                    : 'text-slate-700'
                            }`}
                            title={viewMode === 'cards' ? (isEn ? 'Switch to Table' : 'Beralih ke Tabel') : (isEn ? 'Switch to Cards' : 'Beralih ke Kartu')}
                            aria-label="Toggle Mode Tampilan"
                        >
                            {viewMode === 'cards' ? <LayoutGrid className="w-4 h-4" /> : <Table className="w-4 h-4" />}
                        </button>

                        {/* Mobile Quick Icon: Columns Customizer with Badge */}
                        <button
                            type="button"
                            onClick={() => setShowColumnModal(true)}
                            className={`w-9 h-9 flex items-center justify-center rounded-xl border transition-colors shrink-0 relative cursor-pointer liquid-glass-subtle ${
                                isDark ? 'text-slate-200' : 'text-slate-800'
                            }`}
                            title={isEn ? 'Choose columns' : 'Atur Tampilan Kolom'}
                            aria-label="Atur Kolom"
                        >
                            <SlidersHorizontal className="w-4 h-4 text-slate-400" />
                            <span className="absolute -top-1 -right-1 px-1 py-0.5 rounded-full bg-emerald-600 text-white font-mono font-medium tabular-nums text-[10px] leading-none">
                                {activeColumnCount}
                            </span>
                        </button>
                    </div>

                    {/* MOBILE ROW 2: 3-COLUMN COMPACT STRIP (WAKTU, DEPT, URUTKAN) */}
                    <div className="grid grid-cols-3 sm:hidden gap-1.5">
                        {/* 1. Time Filter Popover Trigger */}
                        <div ref={mobileTimeMenuRef} className="relative min-w-0">
                            <button
                                type="button"
                                onClick={toggleTimeMenu}
                                aria-expanded={showTimeFilterMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Filter by Time, Week, Date or Month' : 'Filter Waktu, Minggu, Tanggal atau Bulan'}
                                className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-5 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border flex items-center text-left relative liquid-glass-control ${
                                    selectedMonthFilter !== 'all' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <Calendar className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none shrink-0" />
                                <span className="truncate">{timeFilterDisplayLabel}</span>
                                <ChevronDown
                                    className={`w-3 h-3 opacity-65 absolute right-1.5 pointer-events-none shrink-0 transition-transform ${
                                        showTimeFilterMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showTimeFilterMenu && renderTimeFilterPopover('w-[min(320px,calc(100vw-24px))]')}
                        </div>

                        {/* 2. Department Filter Popover Trigger */}
                        <div ref={mobileDeptMenuRef} className="relative min-w-0">
                            <button
                                type="button"
                                onClick={toggleDeptMenu}
                                aria-expanded={showDeptMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Select Department' : 'Pilih Departemen'}
                                className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-5 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border flex items-center text-left relative liquid-glass-control ${
                                    selectedDeptFilter !== 'all' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <Building2 className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none shrink-0" />
                                <span className="truncate">{mobileDeptLabel}</span>
                                <ChevronDown
                                    className={`w-3 h-3 opacity-65 absolute right-1.5 pointer-events-none shrink-0 transition-transform ${
                                        showDeptMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showDeptMenu && renderDeptFilterPopover('left-1/2 -translate-x-1/2 w-[min(340px,calc(100vw-24px))]')}
                        </div>

                        {/* 3. Sort Filter Popover Trigger */}
                        <div ref={mobileSortMenuRef} className="relative min-w-0">
                            <button
                                type="button"
                                onClick={toggleSortMenu}
                                aria-expanded={showSortMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Sort by' : 'Urutkan'}
                                className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-5 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border flex items-center text-left relative liquid-glass-control ${
                                    sortBy !== 'newest' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <ArrowUpDown className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none shrink-0" />
                                <span className="truncate">{activeSortOption.mobileLabel}</span>
                                <ChevronDown
                                    className={`w-3 h-3 opacity-65 absolute right-1.5 pointer-events-none shrink-0 transition-transform ${
                                        showSortMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showSortMenu && renderSortFilterPopover('right-0 w-[min(250px,calc(100vw-24px))]')}
                        </div>
                    </div>

                    {/* DESKTOP ROW 1: SEARCH BAR FULL WIDTH (SM AND UP) */}
                    <div className="hidden sm:block relative w-full">
                        <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={isEn ? 'Search ID, title, reporter, location' : 'Cari ID, judul, pelapor, lokasi'}
                            className={`w-full text-xs rounded-xl pl-8 pr-7 py-2.5 focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors border liquid-glass-control ${
                                isDark
                                    ? 'text-slate-200 placeholder-slate-500'
                                    : 'text-slate-900 placeholder-slate-400'
                            }`}
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                                title={isEn ? 'Clear search' : 'Hapus pencarian'}
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* DESKTOP ROW 2: TIME FILTER, DEPT, CARDS/TABLE, COLUMNS, SORT & DESKTOP TOOLS (SM AND UP) */}
                    <div className="hidden sm:flex sm:flex-wrap items-center gap-2">
                        {/* 1. Time Filter Popover Trigger */}
                        <div ref={desktopTimeMenuRef} className="relative w-auto order-1">
                            <button
                                type="button"
                                onClick={toggleTimeMenu}
                                aria-expanded={showTimeFilterMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Filter by Time, Week, Date or Month' : 'Filter Waktu, Minggu, Tanggal atau Bulan'}
                                className={`w-auto h-9 text-xs font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border inline-flex items-center gap-1.5 relative liquid-glass-control ${
                                    selectedMonthFilter !== 'all' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <Calendar className="w-3.5 h-3.5 text-emerald-500 absolute left-2.5 pointer-events-none shrink-0" />
                                <span className="truncate max-w-[160px]">{timeFilterDisplayLabel}</span>
                                <ChevronDown
                                    className={`w-3.5 h-3.5 opacity-65 absolute right-2 pointer-events-none shrink-0 transition-transform ${
                                        showTimeFilterMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showTimeFilterMenu && renderTimeFilterPopover('w-[332px]')}
                        </div>

                        {/* 2. Department Filter Popover Trigger */}
                        <div ref={desktopDeptMenuRef} className="relative w-auto order-2">
                            <button
                                type="button"
                                onClick={toggleDeptMenu}
                                aria-expanded={showDeptMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Filter by Department' : 'Filter Departemen'}
                                className={`w-auto h-9 text-xs font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border inline-flex items-center gap-1.5 relative liquid-glass-control ${
                                    selectedDeptFilter !== 'all' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <Building2 className="w-3.5 h-3.5 text-emerald-500 absolute left-2.5 pointer-events-none shrink-0" />
                                <span className="truncate max-w-[160px]">{desktopDeptLabel}</span>
                                <ChevronDown
                                    className={`w-3.5 h-3.5 opacity-65 absolute right-2 pointer-events-none shrink-0 transition-transform ${
                                        showDeptMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showDeptMenu && renderDeptFilterPopover('left-0 w-[348px]')}
                        </div>

                        {/* 3. View Switcher between Cards and Table inside Dashboard */}
                        <div className="w-auto order-4 md:ml-auto">
                            <div
                                className={`w-auto h-9 flex items-center gap-0.5 p-1 rounded-xl border liquid-glass-subtle shrink-0 ${
                                    isDark ? 'text-slate-300' : 'text-slate-700'
                                }`}
                                role="group"
                                aria-label="Tampilan Kartu atau Tabel"
                            >
                                <button
                                    type="button"
                                    onClick={() => handleViewModeChange('cards')}
                                    className={`h-full px-2.5 py-1 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                                        viewMode === 'cards'
                                            ? 'bg-emerald-600 text-white keep-white'
                                            : isDark
                                            ? 'text-slate-400 hover:text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                    title={isEn ? 'Cards View' : 'Tampilan Kartu'}
                                >
                                    <LayoutGrid className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Cards' : 'Kartu'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleViewModeChange('table')}
                                    className={`h-full px-2.5 py-1 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                                        viewMode === 'table'
                                            ? 'bg-emerald-600 text-white keep-white'
                                            : isDark
                                            ? 'text-slate-400 hover:text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                    title={isEn ? 'ERP Spreadsheet Table View' : 'Tampilan Tabel ERP'}
                                >
                                    <Table className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Table' : 'Tabel'}</span>
                                </button>
                            </div>
                        </div>

                        {/* 4. Column Customizer Button */}
                        <div className="w-auto order-7">
                            <button
                                type="button"
                                onClick={() => setShowColumnModal(true)}
                                className={`w-auto h-9 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 border liquid-glass-subtle cursor-pointer ${
                                    isDark
                                        ? 'text-slate-200 hover:bg-white/5'
                                        : 'text-slate-800 hover:bg-slate-50'
                                }`}
                                title={isEn ? 'Choose which data/columns to display' : 'Pilih data/kolom apa saja yang ingin ditampilkan'}
                            >
                                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                                <span>{isEn ? 'Columns' : 'Tampilan'}</span>
                                <span className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                                    isDark
                                        ? 'bg-white/10 text-slate-300'
                                        : 'bg-slate-100 text-slate-700'
                                }`}>
                                    {activeColumnCount}/{columnDefs.length}
                                </span>
                            </button>
                        </div>

                        {/* 5. Sort Cepat Popover Trigger */}
                        <div ref={desktopSortMenuRef} className="w-auto relative order-3">
                            <button
                                type="button"
                                onClick={toggleSortMenu}
                                aria-expanded={showSortMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Quickly sort ticket list' : 'Urutkan daftar tiket secara cepat'}
                                className={`w-auto h-9 text-xs font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border inline-flex items-center gap-1.5 relative liquid-glass-control ${
                                    sortBy !== 'newest' ? 'border-emerald-500/60' : ''
                                } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                            >
                                <ArrowUpDown className="w-3.5 h-3.5 text-emerald-500 absolute left-2.5 pointer-events-none shrink-0" />
                                <span className="truncate max-w-[175px]">{activeSortOption.label}</span>
                                <ChevronDown
                                    className={`w-3.5 h-3.5 opacity-65 absolute right-2 pointer-events-none shrink-0 transition-transform ${
                                        showSortMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                            {showSortMenu && renderSortFilterPopover('left-0 w-[250px]')}
                        </div>

                        {/* 6. Desktop-Only Controls: Grid Density Switcher & Desktop New Report */}
                        <div className="hidden md:flex items-center gap-2 order-5">
                            {/* Card Grid Density Switcher (Desktop, Cards View Only) */}
                            {viewMode === 'cards' && (
                        <div
                            className={`inline-flex items-center gap-0.5 h-9 p-1 rounded-xl border liquid-glass-subtle shrink-0 ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}
                            role="group"
                            aria-label={isEn ? 'Cards per row' : 'Jumlah kartu per baris'}
                            title={isEn ? 'Number of cards per row' : 'Jumlah kartu per baris'}
                        >
                            <span className={`px-1.5 flex items-center gap-1 text-[11px] font-medium select-none ${
                                isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}>
                                <LayoutGrid className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="hidden lg:inline">Grid</span>
                            </span>
                            {[1, 2, 3, 4].map((cols) => {
                                const isActive = cardGridCols === cols;
                                return (
                                    <button
                                        key={cols}
                                        type="button"
                                        onClick={() => setCardGridCols(cols)}
                                        aria-pressed={isActive}
                                        title={isEn ? `${cols} card${cols > 1 ? 's' : ''} per row` : `${cols} kartu per baris`}
                                        className={`w-6 h-6 rounded-lg text-[11px] font-mono font-medium tabular-nums flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                                            isActive
                                                ? 'bg-emerald-600 text-white keep-white'
                                                : isDark
                                                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                                        }`}
                                    >
                                        {cols}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={() => setShowReportModal(true)}
                        className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-medium text-xs rounded-lg transition-colors duration-150 cursor-pointer shrink-0 sm:order-6"
                        title={isEn ? 'Report New Issue' : 'Laporkan Masalah Baru'}
                    >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isEn ? 'New Report' : 'Lapor Baru'}</span>
                    </button>
                </div>
            </div>
        </div>

        {/* Row 3: MULTI-SELECT STATUS CHECKLIST PILLS, LOCATION FILTER CHIPS & PRESETS */}
        <div className="flex flex-col gap-2 mb-3 p-2 rounded-xl border liquid-glass-subtle relative z-20">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {/* Status Checklist Pills: 4-Column Grid on Mobile (No dots, fits 100% width), Flex on Desktop */}
            <div className="grid grid-cols-4 gap-1 sm:flex sm:items-center sm:gap-1.5 w-full sm:w-auto">
                {/* Open Checkbox Pill */}
                <button
                    type="button"
                    onClick={() => toggleStatus('open')}
                    className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                        selectedStatuses.open
                            ? isDark
                                ? 'bg-rose-950/80 border-rose-500/60 text-rose-300 shadow-sm'
                                : 'bg-rose-50 border-rose-300 text-rose-800 shadow-xs'
                            : isDark
                            ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                            : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                        selectedStatuses.open ? 'bg-rose-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                    }`} />
                    <span className="truncate">Open</span>
                    <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                        selectedStatuses.open
                            ? (isDark ? 'text-rose-200' : 'text-rose-800')
                            : (isDark ? 'text-slate-500' : 'text-slate-400')
                    }`}>
                        {isIssuesLoaded ? counts.open : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                    </span>
                </button>

                {/* Progress Checkbox Pill */}
                <button
                    type="button"
                    onClick={() => toggleStatus('in_progress')}
                    className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                        selectedStatuses.in_progress
                            ? isDark
                                ? 'bg-sky-950/80 border-sky-500/60 text-sky-300 shadow-sm'
                                : 'bg-sky-50 border-sky-300 text-sky-800 shadow-xs'
                            : isDark
                            ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                            : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                        selectedStatuses.in_progress ? 'bg-sky-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                    }`} />
                    <span className="truncate hidden xs:inline">{isEn ? 'In Progress' : 'Progress'}</span>
                    <span className="truncate xs:hidden">Prog</span>
                    <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                        selectedStatuses.in_progress
                            ? (isDark ? 'text-sky-200' : 'text-sky-800')
                            : (isDark ? 'text-slate-500' : 'text-slate-400')
                    }`}>
                        {isIssuesLoaded ? counts.inProgress : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                    </span>
                </button>

                {/* Pending / Tertunda Checkbox Pill */}
                <button
                    type="button"
                    onClick={() => toggleStatus('pending')}
                    className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                        selectedStatuses.pending
                            ? isDark
                                ? 'bg-amber-950/80 border-amber-500/60 text-amber-300 shadow-sm'
                                : 'bg-amber-50 border-amber-300 text-amber-800 shadow-xs'
                            : isDark
                            ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                            : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                        selectedStatuses.pending ? 'bg-amber-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                    }`} />
                    <span className="truncate">Pending</span>
                    <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                        selectedStatuses.pending
                            ? (isDark ? 'text-amber-200' : 'text-amber-800')
                            : (isDark ? 'text-slate-500' : 'text-slate-400')
                    }`}>
                        {isIssuesLoaded ? counts.pending : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                    </span>
                </button>

                {/* Resolved / Selesai Checkbox Pill */}
                <button
                    type="button"
                    onClick={() => toggleStatus('resolved')}
                    className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                        selectedStatuses.resolved
                            ? isDark
                                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300 shadow-sm'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                            : isDark
                            ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                            : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                >
                    <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                        selectedStatuses.resolved ? 'bg-emerald-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                    }`} />
                    <span className="truncate">{isEn ? 'Resolved' : 'Selesai'}</span>
                    <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                        selectedStatuses.resolved
                            ? (isDark ? 'text-emerald-200' : 'text-emerald-800')
                            : (isDark ? 'text-slate-500' : 'text-slate-400')
                    }`}>
                        {isIssuesLoaded ? counts.resolved : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                    </span>
                </button>
            </div>

            {/* Quick Presets + Unified Filter Popup (Desktop inline only; consolidated into bottom-right FAB on mobile) */}
            <div className="hidden sm:flex items-center gap-1.5 w-auto">
                {[
                    { key: 'all', label: isEn ? 'All' : 'Semua' },
                    { key: 'active', label: isEn ? 'Active' : 'Isu Aktif' },
                    { key: 'resolved', label: isEn ? 'Resolved' : 'Selesai Saja' },
                ].map((presetOpt) => {
                    const isPresetActive = activeStatusPresetKey === presetOpt.key;
                    return (
                        <button
                            key={presetOpt.key}
                            type="button"
                            onClick={() => setStatusPreset(presetOpt.key)}
                            aria-pressed={isPresetActive}
                            className={`px-2.5 py-1 rounded-lg border text-center text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                                isPresetActive
                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-xs'
                                    : isDark
                                    ? 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border-white/10'
                                    : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border-slate-200'
                            }`}
                        >
                            {presetOpt.label}
                        </button>
                    );
                })}

                <div ref={desktopFilterMenuRef} className="relative">
                    <button
                        type="button"
                        onClick={() => {
                            setShowDeptMenu(false);
                            setShowSortMenu(false);
                            setShowTimeFilterMenu(false);
                            setShowDesktopFilterMenu((prev) => !prev);
                        }}
                        aria-expanded={showDesktopFilterMenu}
                        aria-haspopup="dialog"
                        title={isEn ? 'Filter Location, My Reports & Transferred' : 'Filter Lokasi, Laporan Saya & Dialihkan'}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                            activeExtraFilterCount > 0
                                ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white keep-white shadow-xs'
                                : isDark
                                ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                    >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>Filter</span>
                        {activeExtraFilterCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums bg-black/25 text-white keep-white">
                                {activeExtraFilterCount}
                            </span>
                        )}
                        <ChevronDown
                            className={`w-3 h-3 opacity-75 shrink-0 transition-transform ${
                                showDesktopFilterMenu ? 'rotate-180' : ''
                            }`}
                        />
                    </button>

                    {showDesktopFilterMenu && (
                        <div
                            role="dialog"
                            aria-label="Filter"
                            className={`absolute top-full right-0 mt-2 z-50 w-64 p-3 rounded-2xl border backdrop-blur-xl ${
                                isDark
                                    ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                                    : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
                                    <span>Filter</span>
                                </span>
                                {activeExtraFilterCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={resetExtraFilters}
                                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                        }`}
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>
                            {renderExtraFilterSections()}
                        </div>
                    )}
                </div>
            </div>
            </div>
        </div>
        </>
    );
}

export function MobileFilterPopup({
    activeExtraFilterCount,
    activeStatusPresetKey,
    counts,
    isDark,
    isEn,
    isIssuesLoaded,
    mobilePresetMenuRef,
    resetExtraFilters,
    selectedLocationFilter,
    setSelectedLocationFilter,
    setShowMobilePresetMenu,
    setShowMyReports,
    setShowTransferredOut,
    setStatusPreset,
    showMobilePresetMenu,
    showMyReports,
    showTransferredOut,
}) {
    const renderExtraFilterSections = () => (
        <ExtraFilterSections
            counts={counts}
            isDark={isDark}
            isEn={isEn}
            isIssuesLoaded={isIssuesLoaded}
            selectedLocationFilter={selectedLocationFilter}
            setSelectedLocationFilter={setSelectedLocationFilter}
            setShowMyReports={setShowMyReports}
            setShowTransferredOut={setShowTransferredOut}
            showMyReports={showMyReports}
            showTransferredOut={showTransferredOut}
        />
    );

    return (
        <div
            ref={mobilePresetMenuRef}
            className="fixed bottom-[76px] right-3 z-30 sm:hidden"
        >
            {showMobilePresetMenu && (
                <div
                    role="dialog"
                    aria-label="Filter"
                    className={`absolute bottom-full right-0 mb-2 w-64 p-3 rounded-2xl border max-h-[75vh] overflow-y-auto backdrop-blur-xl flex flex-col ${
                        isDark
                            ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                            : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.22)]'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Filter</span>
                        </span>
                        {activeExtraFilterCount > 0 && (
                            <button
                                type="button"
                                onClick={resetExtraFilters}
                                className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                    isDark
                                        ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                            >
                                Reset
                            </button>
                        )}
                    </div>

                    {/* Section 1: Preset Status */}
                    <div
                        className={`px-0.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                    >
                        {isEn ? 'Status Preset' : 'Preset Status'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                        {[
                            { key: 'all', label: isEn ? 'All' : 'Semua' },
                            { key: 'active', label: isEn ? 'Active' : 'Isu Aktif' },
                            { key: 'resolved', label: isEn ? 'Resolved' : 'Selesai' },
                        ].map((presetOpt) => {
                            const isPresetActive = activeStatusPresetKey === presetOpt.key;
                            return (
                                <button
                                    key={presetOpt.key}
                                    type="button"
                                    onClick={() => setStatusPreset(presetOpt.key)}
                                    aria-pressed={isPresetActive}
                                    className={`px-1.5 py-1.5 rounded-xl border text-[10.5px] font-semibold text-center truncate transition-colors cursor-pointer ${
                                        isPresetActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                            : isDark
                                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {presetOpt.label}
                                </button>
                            );
                        })}
                    </div>

                    <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                    {renderExtraFilterSections()}
                </div>
            )}

            <button
                type="button"
                onClick={() => setShowMobilePresetMenu((prev) => !prev)}
                aria-expanded={showMobilePresetMenu}
                aria-haspopup="dialog"
                className={`h-9 px-3.5 rounded-full border text-[11.5px] font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                    activeExtraFilterCount > 0
                        ? 'bg-emerald-600 border-emerald-400/80 text-white keep-white shadow-[0_10px_28px_rgba(4,120,87,0.45)]'
                        : isDark
                        ? 'bg-[#1c2333] border-white/20 text-white keep-white shadow-[0_10px_28px_rgba(0,0,0,0.55)]'
                        : 'bg-[#14171f] border-slate-700/80 text-white keep-white shadow-[0_10px_28px_rgba(15,23,42,0.4)]'
                }`}
            >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>Filter</span>
                {activeExtraFilterCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums bg-black/25 text-white keep-white">
                        {activeExtraFilterCount}
                    </span>
                )}
                <span className="text-[10px] leading-none opacity-85">
                    {showMobilePresetMenu ? '▾' : '▴'}
                </span>
            </button>
        </div>
    );
}
