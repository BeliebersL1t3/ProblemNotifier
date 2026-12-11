import React, { useState, useEffect, useRef } from 'react';
import { Compass, MapPin, RotateCcw, Trash2, ZoomIn, ZoomOut, LocateFixed } from 'lucide-react';

const RESORT_MAP_ASSETS = {
    TPI: {
        src: '/images/maps/tpi_masterplan_v3.png?v=1',
        title: 'Peta Telunas Private Island (TPI)',
        enTitle: 'Telunas Private Island (TPI) Map',
    },
    TBR: {
        src: '/images/maps/tbr_masterplan.png',
        title: 'Denah Telunas Beach Resort (TBR)',
        enTitle: 'Telunas Beach Resort (TBR) Layout',
    },
};

const ZOOM_STEPS = [1, 1.5, 1.85, 2.3, 2.8];

export default function ResortMiniMapPicker({
    resort = 'TPI',
    pinX = null,
    pinY = null,
    pinLabel = '',
    pinSource = null,
    canResetToAutoPin = false,
    onPickCoordinate,
    onResetToAutoPin,
    onClearPin,
    isDark = true,
    isEn = false,
    variant = 'side', // 'side' | 'inline'
}) {
    const activeResort = resort === 'TBR' ? 'TBR' : 'TPI';
    const asset = RESORT_MAP_ASSETS[activeResort];
    const hasPin = typeof pinX === 'number' && Number.isFinite(pinX) && typeof pinY === 'number' && Number.isFinite(pinY);

    const [zoom, setZoom] = useState(1);
    const imgRef = useRef(null);
    const prevPinStateRef = useRef({ resort: activeResort, hasPin: false, pinX: null, pinY: null });

    useEffect(() => {
        const prev = prevPinStateRef.current;
        if (!hasPin) {
            setZoom(1);
        } else if (
            pinSource === 'auto' ||
            !prev.hasPin ||
            prev.resort !== activeResort
        ) {
            setZoom(1.85);
        }
        prevPinStateRef.current = { resort: activeResort, hasPin, pinX, pinY };
    }, [activeResort, hasPin, pinX, pinY, pinSource]);

    const handleZoomIn = () => {
        setZoom((curr) => {
            const next = ZOOM_STEPS.find((step) => step > curr + 0.05);
            return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
        });
    };

    const handleZoomOut = () => {
        setZoom((curr) => {
            const reversed = [...ZOOM_STEPS].reverse();
            const prev = reversed.find((step) => step < curr - 0.05);
            return prev ?? ZOOM_STEPS[0];
        });
    };

    const handleResetZoom = () => {
        setZoom(1);
    };

    const handleMapClick = (e) => {
        if (!imgRef.current || typeof onPickCoordinate !== 'function') return;
        const rect = imgRef.current.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const rawX = ((e.clientX - rect.left) / rect.width) * 100;
        const rawY = ((e.clientY - rect.top) / rect.height) * 100;
        const clampedX = Math.max(0, Math.min(100, Math.round(rawX * 10) / 10));
        const clampedY = Math.max(0, Math.min(100, Math.round(rawY * 10) / 10));

        if (zoom < 1.5) {
            setZoom(1.85);
        }

        onPickCoordinate({
            resort: activeResort,
            x: clampedX,
            y: clampedY,
        });
    };

    const isInline = variant === 'inline';
    const originStr = hasPin ? `${pinX}% ${pinY}%` : 'center center';
    const markerCounterScale = zoom > 1 ? 1 / Math.sqrt(zoom) : 1;

    const statusBadge = hasPin ? (
        pinSource === 'auto' ? (
            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                isDark
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-300'
            }`}>
                Auto-Pin
            </span>
        ) : (
            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                isDark
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-amber-100 text-amber-800 border-amber-300'
            }`}>
                {isEn ? 'Manual Pin' : 'Pin Manual'}
            </span>
        )
    ) : (
        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold border ${
            isDark
                ? 'bg-slate-800 text-slate-300 border-slate-700'
                : 'bg-slate-100 text-slate-600 border-slate-300'
        }`}>
            {isEn ? 'Click Map' : 'Klik Peta'}
        </span>
    );

    return (
        <div
            className={
                isInline
                    ? `rounded-xl border overflow-hidden flex flex-col ${
                          isDark ? 'bg-slate-900/75 border-slate-700/80' : 'bg-slate-50 border-slate-200 shadow-2xs'
                      }`
                    : `h-full flex flex-col ${isDark ? 'bg-slate-950/55' : 'bg-slate-50/90'}`
            }
        >
            {/* Header + Zoom Controls */}
            <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${
                isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-white/80'
            }`}>
                <div className="flex items-center gap-1.5 min-w-0">
                    <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className={`text-[11px] font-bold truncate ${isDark ? 'text-white' : 'text-slate-800'}`}>
                        {isEn ? asset.enTitle : asset.title}
                    </span>
                    {statusBadge}
                </div>

                <div className={`inline-flex items-center rounded-lg border p-0.5 shrink-0 ${
                    isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-100 border-slate-300'
                }`}>
                    <button
                        type="button"
                        onClick={handleZoomOut}
                        disabled={zoom <= ZOOM_STEPS[0]}
                        className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-35 ${
                            isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                        }`}
                        title={isEn ? 'Zoom Out' : 'Perkecil Peta'}
                        aria-label={isEn ? 'Zoom Out' : 'Perkecil Peta'}
                    >
                        <ZoomOut className="w-3 h-3" />
                    </button>
                    <button
                        type="button"
                        onClick={handleResetZoom}
                        className={`px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums rounded transition-colors cursor-pointer ${
                            isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-800 hover:bg-white'
                        }`}
                        title={isEn ? 'Reset to full map (100%)' : 'Reset ke peta penuh (100%)'}
                    >
                        {Math.round(zoom * 100)}%
                    </button>
                    <button
                        type="button"
                        onClick={handleZoomIn}
                        disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                        className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-35 ${
                            isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                        }`}
                        title={isEn ? 'Zoom In' : 'Perbesar Peta'}
                        aria-label={isEn ? 'Zoom In' : 'Perbesar Peta'}
                    >
                        <ZoomIn className="w-3 h-3" />
                    </button>
                </div>
            </div>

            {/* Interactive Map Viewport */}
            <div
                className={`relative overflow-hidden flex items-center justify-center select-none ${
                    isInline
                        ? 'h-52 sm:h-60 p-2'
                        : 'flex-1 min-h-[320px] p-2'
                } ${isDark ? 'bg-slate-950/90' : 'bg-slate-200/60'}`}
            >
                <div
                    onClick={handleMapClick}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                        }
                    }}
                    title={isEn ? 'Click anywhere on map to place or adjust pin' : 'Klik di mana saja pada peta untuk meletakkan atau menggeser titik pin'}
                    style={{
                        transform: `scale(${zoom})`,
                        transformOrigin: originStr,
                    }}
                    className="relative inline-block cursor-crosshair transition-transform duration-300 ease-out rounded-lg overflow-hidden shadow-lg"
                >
                    <img
                        ref={imgRef}
                        src={asset.src}
                        alt={isEn ? asset.enTitle : asset.title}
                        draggable={false}
                        className={`block w-auto h-auto max-w-full object-contain pointer-events-none select-none ${
                            isInline ? 'max-h-48 sm:max-h-56' : 'max-h-[68vh]'
                        }`}
                    />

                    {/* Active Pin Marker */}
                    {hasPin && (
                        <div
                            style={{
                                left: `${pinX}%`,
                                top: `${pinY}%`,
                                transform: `translate(-50%, -100%) scale(${markerCounterScale})`,
                                transformOrigin: '50% 100%',
                            }}
                            className="absolute z-10 pointer-events-none flex flex-col items-center"
                        >
                            {pinLabel && (
                                <div
                                    className={`mb-1 px-2 py-0.5 rounded-full border shadow-md text-[10px] font-bold whitespace-nowrap max-w-[180px] truncate ${
                                        isDark
                                            ? 'bg-slate-900/95 text-white border-white/25'
                                            : 'bg-white/95 text-slate-900 border-slate-300'
                                    }`}
                                >
                                    {pinLabel}
                                </div>
                            )}
                            <div className="relative flex items-center justify-center">
                                <span
                                    className={`absolute w-7 h-7 rounded-full animate-ping opacity-55 ${
                                        pinSource === 'auto' ? 'bg-emerald-400' : 'bg-amber-400'
                                    }`}
                                />
                                <span
                                    className={`relative w-6 h-6 rounded-full border-2 border-white shadow-lg flex items-center justify-center ${
                                        pinSource === 'auto' ? 'bg-emerald-600' : 'bg-amber-500'
                                    }`}
                                >
                                    <MapPin className="w-3.5 h-3.5 text-white keep-white" />
                                </span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Non-blocking instruction pill when no pin has been set yet */}
                {!hasPin && (
                    <div
                        className={`pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full border text-[10.5px] font-medium whitespace-nowrap shadow-md flex items-center gap-1.5 backdrop-blur-xs ${
                            isDark
                                ? 'bg-slate-900/90 border-white/15 text-white'
                                : 'bg-white/95 border-slate-300 text-slate-800'
                        }`}
                    >
                        <LocateFixed className={`w-3 h-3 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                        <span>
                            {isEn ? 'Select an Area or click directly on map' : 'Pilih Area atau klik langsung di peta'}
                        </span>
                    </div>
                )}
            </div>

            {/* Footer Metadata & Quick Actions */}
            <div className={`px-3 py-2 border-t flex items-center justify-between gap-2 flex-wrap text-[10.5px] ${
                isDark ? 'border-slate-800 bg-slate-900/75 text-slate-300' : 'border-slate-200 bg-white/90 text-slate-700'
            }`}>
                <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin className={`w-3.5 h-3.5 shrink-0 ${
                        hasPin ? (pinSource === 'auto' ? 'text-emerald-400' : 'text-amber-400') : 'text-slate-400'
                    }`} />
                    {hasPin ? (
                        <span className="truncate font-medium tabular-nums">
                            <strong>{activeResort}</strong> ({pinX.toFixed(1)}%, {pinY.toFixed(1)}%)
                            {pinLabel ? ` • ${pinLabel}` : ''}
                        </span>
                    ) : (
                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                            {isEn ? 'No map pin attached yet' : 'Belum ada titik pin peta'}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    {pinSource === 'manual' && canResetToAutoPin && typeof onResetToAutoPin === 'function' && (
                        <button
                            type="button"
                            onClick={onResetToAutoPin}
                            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold underline cursor-pointer ${
                                isDark ? 'text-emerald-300 hover:text-emerald-200' : 'text-emerald-700 hover:text-emerald-800'
                            }`}
                        >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset Auto-Pin</span>
                        </button>
                    )}
                    {hasPin && typeof onClearPin === 'function' && (
                        <button
                            type="button"
                            onClick={onClearPin}
                            className={`inline-flex items-center gap-1 text-[10.5px] font-semibold underline cursor-pointer ${
                                isDark ? 'text-rose-400 hover:text-rose-300' : 'text-rose-600 hover:text-rose-700'
                            }`}
                        >
                            <Trash2 className="w-3 h-3" />
                            <span>{isEn ? 'Clear Pin' : 'Hapus Pin'}</span>
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
