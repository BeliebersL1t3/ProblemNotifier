import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Check, ChevronDown, MapPin, Search, X, AlertCircle } from 'lucide-react';
import {
    composeLocationString,
    filterAreaOptions,
    findMatchingAreaOption,
} from '@/constants/locations';

const MAIN_LOCATIONS = ['TBR', 'TPI', 'Kantor'];

export default function LocationPickerFields({
    mainLoc = 'TBR',
    onChangeMainLoc,
    selectedArea = '',
    onChangeSelectedArea,
    specificLoc = '',
    onChangeSpecificLoc,
    isDark = true,
    isEn = false,
    accent = 'emerald',
    formatMainLocDisplay = (loc) => (isEn && loc === 'Kantor' ? 'Office' : loc),
    areaInputRef = null,
    errorMessage = '',
    onClearError = null,
    labelText = null,
    mapProximityInfo = null,
    specificInputRef = null,
    allowedMainLocations = MAIN_LOCATIONS,
    isManualArea = false,
    onChangeIsManualArea = null,
    allowManualArea = true,
}) {
    const [areaQuery, setAreaQuery] = useState(selectedArea || '');
    const [showAreaDropdown, setShowAreaDropdown] = useState(false);
    const [internalManual, setInternalManual] = useState(false);
    const dropdownContainerRef = useRef(null);
    const internalInputRef = useRef(null);
    const inputRef = areaInputRef || internalInputRef;

    const effectiveManual = Boolean(isManualArea || internalManual);
    const setManualMode = (next) => {
        if (typeof onChangeIsManualArea === 'function') {
            onChangeIsManualArea(next);
        } else {
            setInternalManual(next);
        }
    };

    useEffect(() => {
        setAreaQuery(selectedArea || '');
    }, [selectedArea]);

    useEffect(() => {
        if (isManualArea && internalManual) {
            setInternalManual(false);
        }
    }, [isManualArea, internalManual]);

    useEffect(() => {
        if (!showAreaDropdown) return;
        const handleOutsidePointer = (e) => {
            if (dropdownContainerRef.current && !dropdownContainerRef.current.contains(e.target)) {
                setShowAreaDropdown(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setShowAreaDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleOutsidePointer);
        document.addEventListener('touchstart', handleOutsidePointer);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsidePointer);
            document.removeEventListener('touchstart', handleOutsidePointer);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showAreaDropdown]);

    const filteredAreas = useMemo(
        () => filterAreaOptions(mainLoc, areaQuery),
        [mainLoc, areaQuery]
    );

    const matchedOfficialArea = useMemo(
        () => findMatchingAreaOption(mainLoc, selectedArea),
        [mainLoc, selectedArea]
    );
    const isAreaSelected = effectiveManual
        ? Boolean(selectedArea && selectedArea.trim())
        : Boolean(matchedOfficialArea);

    const handleSelectMainLoc = (loc) => {
        if (loc !== mainLoc) {
            setManualMode(false);
            onChangeMainLoc?.(loc);
            onChangeSelectedArea?.('');
            setAreaQuery('');
            setShowAreaDropdown(false);
            onClearError?.();
        }
    };

    const handleSelectArea = (areaName) => {
        setManualMode(false);
        onChangeSelectedArea?.(areaName);
        setAreaQuery(areaName);
        setShowAreaDropdown(false);
        onClearError?.();
    };

    const handleEnableManualArea = (prefill = '') => {
        const cleanPrefill = String(prefill || '').trim();
        setManualMode(true);
        setShowAreaDropdown(false);
        onChangeSelectedArea?.(cleanPrefill);
        setAreaQuery(cleanPrefill);
        onClearError?.();
        setTimeout(() => inputRef.current?.focus(), 0);
    };

    const handleSwitchToListMode = () => {
        setManualMode(false);
        setAreaQuery('');
        onChangeSelectedArea?.('');
        setShowAreaDropdown(true);
        onClearError?.();
        setTimeout(() => inputRef.current?.focus(), 0);
    };

    const handleAreaInputChange = (e) => {
        const val = e.target.value;
        setAreaQuery(val);
        setShowAreaDropdown(true);
        onClearError?.();
        if (selectedArea && val.trim().toLowerCase() !== selectedArea.trim().toLowerCase()) {
            onChangeSelectedArea?.('');
        }
    };

    const handleAreaInputKeyDown = (e) => {
        if (e.key === 'Escape') {
            setShowAreaDropdown(false);
            return;
        }
        if (e.key === 'Enter' && showAreaDropdown) {
            e.preventDefault();
            const exact = findMatchingAreaOption(mainLoc, areaQuery);
            if (exact) {
                handleSelectArea(exact);
            } else if (filteredAreas.length > 0) {
                handleSelectArea(filteredAreas[0].name);
            }
        }
    };

    const handleClearArea = () => {
        setAreaQuery('');
        onChangeSelectedArea?.('');
        setShowAreaDropdown(true);
        onClearError?.();
        inputRef.current?.focus();
    };

    const composedPreview = composeLocationString(mainLoc, selectedArea, specificLoc);
    const hasUnmatchedTypedText = !effectiveManual && !showAreaDropdown && areaQuery.trim() !== '' && !isAreaSelected;

    const focusBorderClass = accent === 'indigo' ? 'focus:border-indigo-500' : 'focus:border-emerald-500';
    const activeMainBtnClass = accent === 'indigo'
        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
        : 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-500/30';

    const inputBaseClass = isDark
        ? `w-full text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none ${focusBorderClass}`
        : `w-full text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none ${focusBorderClass}`;

    const mainLocationsToRender =
        Array.isArray(allowedMainLocations) && allowedMainLocations.length > 0
            ? allowedMainLocations
            : MAIN_LOCATIONS;

    return (
        <div>
            <label className={`block text-xs font-bold mb-1.5 flex items-center gap-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span>{labelText || (isEn ? 'Issue Location *' : 'Lokasi Masalah *')}</span>
            </label>

            {/* Row 1: Primary Location Selector (TBR | TPI | Kantor) */}
            <div className={`grid ${mainLocationsToRender.length === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-2 mb-2.5`}>
                {mainLocationsToRender.map((loc) => (
                    <button
                        type="button"
                        key={loc}
                        onClick={() => handleSelectMainLoc(loc)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold border text-center transition-all cursor-pointer ${
                            mainLoc === loc
                                ? activeMainBtnClass
                                : isDark
                                    ? 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-600'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                    >
                        {formatMainLocDisplay(loc)}
                    </button>
                ))}
            </div>

            {/* Row 2: Side-by-Side Area (Strict Searchable Picker or Manual Input) | Spesifik (Free Detail) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Left Column: Area * */}
                <div ref={dropdownContainerRef} className="relative">
                    <div className="flex items-center justify-between gap-1 mb-1">
                        <span className={`text-[10.5px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            {effectiveManual
                                ? (isEn ? 'Manual Area *' : 'Area Manual *')
                                : (isEn ? 'Area *' : 'Area *')}
                        </span>
                        {effectiveManual ? (
                            <button
                                type="button"
                                onClick={handleSwitchToListMode}
                                className="text-[10px] font-semibold text-emerald-400 hover:underline cursor-pointer"
                            >
                                {isEn ? 'Pick from list' : 'Pilih dari daftar'}
                            </button>
                        ) : (
                            <span className={`text-[10px] ${
                                isAreaSelected
                                    ? 'text-emerald-400 font-semibold'
                                    : (isDark ? 'text-slate-400' : 'text-slate-500')
                            }`}>
                                {isAreaSelected
                                    ? (isEn ? 'Selected' : 'Terpilih')
                                    : (isEn ? 'Type to filter & click' : 'Ketik & pilih dari daftar')}
                            </span>
                        )}
                    </div>

                    {effectiveManual ? (
                        <div className="relative">
                            <MapPin className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                                isAreaSelected ? 'text-emerald-400' : (isDark ? 'text-amber-400' : 'text-amber-600')
                            }`} />
                            <input
                                ref={inputRef}
                                type="text"
                                value={selectedArea}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setAreaQuery(val);
                                    onChangeSelectedArea?.(val);
                                    onClearError?.();
                                }}
                                placeholder={isEn ? 'e.g., New Jetty / Behind Generator' : 'Contoh: Dermaga Baru / Belakang Genset'}
                                aria-label={isEn ? 'Manual area outside list' : 'Input area manual di luar daftar'}
                                autoComplete="off"
                                className={`${inputBaseClass} pl-8 ${selectedArea ? 'pr-8' : 'pr-3'} py-2 ${
                                    errorMessage
                                        ? 'border-rose-500 focus:border-rose-500'
                                        : isAreaSelected
                                            ? (isDark ? 'border-emerald-500/50' : 'border-emerald-500')
                                            : (isDark ? 'border-amber-500/40' : 'border-amber-400')
                                }`}
                            />
                            {selectedArea && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setAreaQuery('');
                                        onChangeSelectedArea?.('');
                                        onClearError?.();
                                        inputRef.current?.focus();
                                    }}
                                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded transition-colors cursor-pointer ${
                                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    title={isEn ? 'Clear manual area' : 'Hapus area manual'}
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    ) : (
                        <>
                    <div className="relative">
                        <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                            isAreaSelected ? 'text-emerald-400' : (isDark ? 'text-slate-400' : 'text-slate-500')
                        }`} />
                        <input
                            ref={inputRef}
                            type="text"
                            value={areaQuery}
                            onChange={handleAreaInputChange}
                            onFocus={() => setShowAreaDropdown(true)}
                            onKeyDown={handleAreaInputKeyDown}
                            placeholder={isEn ? `Search ${formatMainLocDisplay(mainLoc)} area...` : `Ketik area ${formatMainLocDisplay(mainLoc)}...`}
                            aria-label={isEn ? 'Search and select area' : 'Cari dan pilih area'}
                            aria-expanded={showAreaDropdown}
                            autoComplete="off"
                            className={`${inputBaseClass} pl-8 ${areaQuery ? 'pr-12' : 'pr-7'} py-2 ${
                                errorMessage
                                    ? 'border-rose-500 focus:border-rose-500'
                                    : isAreaSelected
                                        ? (isDark ? 'border-emerald-500/50' : 'border-emerald-500')
                                        : ''
                            }`}
                        />
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                            {isAreaSelected && (
                                <Check className="w-3.5 h-3.5 text-emerald-400 pointer-events-none" />
                            )}
                            {areaQuery ? (
                                <button
                                    type="button"
                                    onClick={handleClearArea}
                                    className={`p-0.5 rounded transition-colors cursor-pointer ${
                                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                    title={isEn ? 'Clear area' : 'Hapus pilihan area'}
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            ) : (
                                <ChevronDown className={`w-3.5 h-3.5 pointer-events-none transition-transform ${
                                    showAreaDropdown ? 'rotate-180' : ''
                                } ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                            )}
                        </div>
                    </div>

                    {showAreaDropdown && (
                        <div className={`absolute left-0 right-0 top-full mt-1 border rounded-xl shadow-2xl z-30 max-h-52 overflow-y-auto divide-y ${
                            isDark
                                ? 'bg-slate-800 border-slate-700 divide-slate-700/60'
                                : 'bg-white border-slate-200 divide-slate-100'
                        }`}>
                            {filteredAreas.length > 0 ? (
                                <>
                                {filteredAreas.map((opt) => {
                                    const active = selectedArea && opt.name.toLowerCase() === selectedArea.toLowerCase();
                                    return (
                                        <button
                                            type="button"
                                            key={opt.name}
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => handleSelectArea(opt.name)}
                                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                                active
                                                    ? (isDark ? 'bg-emerald-600/20 text-emerald-300' : 'bg-emerald-50 text-emerald-800')
                                                    : (isDark ? 'hover:bg-slate-700/80 text-white' : 'hover:bg-slate-100 text-slate-800')
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="font-semibold truncate">{opt.name}</div>
                                                {opt.enName && opt.enName !== opt.name && (
                                                    <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {opt.enName}
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                {opt.mapPin && (
                                                    <MapPin
                                                        className="w-3 h-3 text-emerald-400/75"
                                                        title={isEn ? 'Auto-pins on island map' : 'Otomatis pin di peta pulau'}
                                                    />
                                                )}
                                                {active && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                                            </div>
                                        </button>
                                    );
                                })}
                                {allowManualArea && (
                                    <button
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => handleEnableManualArea(areaQuery)}
                                        className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 font-semibold transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-amber-950/30 hover:bg-amber-900/40 text-amber-300'
                                                : 'bg-amber-50 hover:bg-amber-100 text-amber-800'
                                        }`}
                                    >
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        <span>{isEn ? 'Outside Listed Areas (Manual Input)' : 'Di Luar Area (Input Manual)'}</span>
                                    </button>
                                )}
                                </>
                            ) : (
                                <div className="p-3 text-center space-y-2">
                                    <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                        {isEn
                                            ? `No matching area for "${areaQuery.trim()}" in ${formatMainLocDisplay(mainLoc)}.`
                                            : `Area "${areaQuery.trim()}" tidak ditemukan di daftar ${formatMainLocDisplay(mainLoc)}.`}
                                    </p>
                                    <div className="flex items-center justify-center gap-2 flex-wrap">
                                        {allowManualArea && (
                                            <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => handleEnableManualArea(areaQuery)}
                                                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-[11px] font-bold cursor-pointer"
                                            >
                                                {isEn
                                                    ? `Use "${areaQuery.trim()}" (Manual)`
                                                    : `Input Manual: "${areaQuery.trim()}"`}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => {
                                                setAreaQuery('');
                                                onChangeSelectedArea?.('');
                                                setShowAreaDropdown(true);
                                            }}
                                            className="text-[11px] font-semibold text-emerald-400 hover:underline cursor-pointer"
                                        >
                                            {isEn ? 'Show all areas' : 'Tampilkan semua area'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                        </>
                    )}

                    {errorMessage ? (
                        <p className="mt-1 text-[10.5px] text-rose-400 font-semibold flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>{errorMessage}</span>
                        </p>
                    ) : hasUnmatchedTypedText ? (
                        <p className="mt-1 text-[10.5px] text-amber-400 font-medium flex items-center justify-between gap-1 flex-wrap">
                            <span>{isEn ? 'Select an Area or use Manual Input' : 'Pilih Area atau gunakan Input Manual'}</span>
                            {allowManualArea && (
                                <button
                                    type="button"
                                    onClick={() => handleEnableManualArea(areaQuery)}
                                    className="font-bold underline cursor-pointer"
                                >
                                    {isEn ? 'Manual' : 'Input Manual'}
                                </button>
                            )}
                        </p>
                    ) : null}
                </div>

                {/* Right Column: Spesifik (Optional Detail) */}
                <div>
                    <div className="flex items-center justify-between mb-1">
                        <span className={`text-[10.5px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            {isEn ? 'Specific Spot' : 'Spesifik'}
                        </span>
                        <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                            {isEn ? 'Optional' : 'Opsional'}
                        </span>
                    </div>
                    <input
                        ref={specificInputRef}
                        type="text"
                        value={specificLoc}
                        onChange={(e) => onChangeSpecificLoc?.(e.target.value)}
                        placeholder={
                            effectiveManual
                                ? (isEn ? 'e.g., Landmark / Block / Room detail' : 'Contoh: Patokan / Blok / Detail Ruangan')
                                : mapProximityInfo?.tier === 'nearby' && selectedArea
                                    ? (isEn ? `Add specific detail near ${selectedArea}...` : `Tambahkan detail spesifik di dekat ${selectedArea}...`)
                                    : (isEn ? 'e.g., Bathroom / 2nd Floor / Left Door' : 'Contoh: Kamar Mandi / Lantai 2 / Pintu Kiri')
                        }
                        aria-label={isEn ? 'Specific location detail' : 'Detail lokasi spesifik'}
                        className={`${inputBaseClass} px-3 py-2`}
                    />
                </div>
            </div>

            {/* Contextual Map Pin Proximity Feedback */}
            {mapProximityInfo && (
                <div className="mt-2 space-y-1.5">
                    {mapProximityInfo.suggestedSwitchArea && (
                        <div className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 flex-wrap ${
                            isDark
                                ? 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                                : 'bg-amber-50 border-amber-300 text-amber-900'
                        }`}>
                            <span className="flex items-center gap-1.5 min-w-0">
                                <MapPin className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                                <span className="truncate">
                                    {isEn
                                        ? `Pin is closer to ${mapProximityInfo.suggestedSwitchArea}`
                                        : `Titik pin lebih dekat ke ${mapProximityInfo.suggestedSwitchArea}`}
                                </span>
                            </span>
                            {typeof mapProximityInfo.onAcceptSuggestedArea === 'function' && (
                                <button
                                    type="button"
                                    onClick={mapProximityInfo.onAcceptSuggestedArea}
                                    className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-[10.5px] font-bold transition-colors shrink-0 cursor-pointer"
                                >
                                    {isEn
                                        ? `Switch Area to ${mapProximityInfo.suggestedSwitchArea}`
                                        : `Ganti Area ke ${mapProximityInfo.suggestedSwitchArea}`}
                                </button>
                            )}
                        </div>
                    )}

                    {Array.isArray(mapProximityInfo.coLocatedAreas) && mapProximityInfo.coLocatedAreas.length > 1 && (
                        <div className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] ${
                            isDark
                                ? 'bg-slate-900/60 border-slate-700/80 text-slate-300'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}>
                            <div className={`text-[10px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? 'Facilities at this point:' : 'Fasilitas di titik ini:'}
                            </div>
                            <div className="flex flex-wrap gap-1">
                                {mapProximityInfo.coLocatedAreas.map((areaOpt) => {
                                    const isCoActive = selectedArea === areaOpt;
                                    return (
                                        <button
                                            key={areaOpt}
                                            type="button"
                                            onClick={() => mapProximityInfo.onSelectCoLocatedArea?.(areaOpt)}
                                            className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                                isCoActive
                                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                    : isDark
                                                    ? 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-slate-200'
                                                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-700'
                                            }`}
                                        >
                                            {areaOpt}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {mapProximityInfo.tier === 'far' && (
                        <div className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] flex items-center gap-1.5 ${
                            isDark
                                ? 'bg-amber-950/30 border-amber-500/35 text-amber-300'
                                : 'bg-amber-50 border-amber-300 text-amber-800'
                        }`}>
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                                {isEn
                                    ? 'Pin is far from mapped facilities — please select the nearest Area above.'
                                    : 'Titik pin jauh dari fasilitas di peta — silakan pilih Area terdekat pada daftar di atas.'}
                            </span>
                        </div>
                    )}
                </div>
            )}

            {/* Row 3: Live Composed Location Preview */}
            <div className={`mt-2 px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                isDark
                    ? 'bg-slate-900/70 border-slate-700/80 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}>
                <span className={`text-[10px] shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isEn ? 'Final location:' : 'Hasil lokasi:'}
                </span>
                <span className={`font-semibold truncate ${
                    isAreaSelected
                        ? (isDark ? 'text-emerald-300' : 'text-emerald-700')
                        : (isDark ? 'text-amber-300' : 'text-amber-700')
                }`}>
                    {composedPreview}
                    {!isAreaSelected ? (isEn ? ' (select Area)' : ' (pilih Area)') : ''}
                </span>
            </div>
        </div>
    );
}
