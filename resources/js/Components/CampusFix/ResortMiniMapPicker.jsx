import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Compass, MapPin, RotateCcw, Trash2, ZoomIn, ZoomOut, LocateFixed } from 'lucide-react';

const RESORT_MAP_ASSETS = {
    TPI: {
        src: '/images/maps/tpi_masterplan_v3.webp?v=1',
        title: 'Peta Telunas Private Island (TPI)',
        enTitle: 'Telunas Private Island (TPI) Map',
    },
    TBR: {
        src: '/images/maps/tbr_masterplan.webp',
        title: 'Denah Telunas Beach Resort (TBR)',
        enTitle: 'Telunas Beach Resort (TBR) Layout',
    },
};

const ZOOM_STEPS = [1, 1.5, 1.85, 2.3, 2.8, 3.2];
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.2;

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
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);

    const viewportRef = useRef(null);
    const imgRef = useRef(null);
    const zoomRef = useRef(zoom);
    const panRef = useRef(pan);
    zoomRef.current = zoom;
    panRef.current = pan;

    const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0, hasMoved: false });
    const prevPinStateRef = useRef({ resort: activeResort, hasPin: false, pinX: null, pinY: null });

    const clampPan = useCallback((rawX, rawY, targetZoom) => {
        if (targetZoom <= MIN_ZOOM) {
            return { x: 0, y: 0 };
        }
        const container = viewportRef.current;
        const img = imgRef.current;
        if (!container || !img || !img.offsetWidth || !img.offsetHeight) {
            return { x: Math.round(rawX), y: Math.round(rawY) };
        }
        const containerW = container.clientWidth || 500;
        const containerH = container.clientHeight || 360;
        const scaledImgW = img.offsetWidth * targetZoom;
        const scaledImgH = img.offsetHeight * targetZoom;

        const maxPanX = Math.max(containerW * 0.25, scaledImgW / 2 + containerW * 0.1);
        const maxPanY = Math.max(containerH * 0.25, scaledImgH / 2 + containerH * 0.1);

        return {
            x: Math.round(Math.max(-maxPanX, Math.min(maxPanX, rawX))),
            y: Math.round(Math.max(-maxPanY, Math.min(maxPanY, rawY))),
        };
    }, []);

    const focusPin = useCallback((targetX, targetY, targetZoom) => {
        const img = imgRef.current;
        if (!img || !img.offsetWidth || !img.offsetHeight) {
            return { x: 0, y: 0 };
        }
        const imgW = img.offsetWidth;
        const imgH = img.offsetHeight;
        const rawPanX = (imgW / 2 - (targetX / 100) * imgW) * targetZoom;
        const rawPanY = (imgH / 2 - (targetY / 100) * imgH) * targetZoom;
        return clampPan(rawPanX, rawPanY, targetZoom);
    }, [clampPan]);

    useEffect(() => {
        const prev = prevPinStateRef.current;
        let rafId = null;

        if (!hasPin) {
            zoomRef.current = MIN_ZOOM;
            panRef.current = { x: 0, y: 0 };
            setZoom(MIN_ZOOM);
            setPan({ x: 0, y: 0 });
        } else if (
            pinSource === 'auto' ||
            !prev.hasPin ||
            prev.resort !== activeResort
        ) {
            const targetZoom = 1.85;
            const applyFocus = () => {
                const nextPan = focusPin(pinX, pinY, targetZoom);
                zoomRef.current = targetZoom;
                panRef.current = nextPan;
                setZoom(targetZoom);
                setPan(nextPan);
            };

            if (imgRef.current && imgRef.current.offsetWidth > 0) {
                applyFocus();
            } else if (typeof requestAnimationFrame === 'function') {
                rafId = requestAnimationFrame(applyFocus);
            }
        }
        prevPinStateRef.current = { resort: activeResort, hasPin, pinX, pinY };

        return () => {
            if (rafId !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafId);
            }
        };
    }, [activeResort, hasPin, pinX, pinY, pinSource, focusPin]);

    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return undefined;

        const handleWheel = (e) => {
            e.preventDefault();
            const prevZoom = zoomRef.current;
            const prevPan = panRef.current;
            const normalizedDelta = Math.max(-120, Math.min(120, e.deltaY));
            const factor = Math.exp(-normalizedDelta * 0.0022);
            const nextZoom = Math.min(
                MAX_ZOOM,
                Math.max(MIN_ZOOM, Math.round(prevZoom * factor * 100) / 100)
            );
            if (nextZoom === prevZoom) return;

            const rect = viewport.getBoundingClientRect();
            const cursorX = e.clientX - (rect.left + rect.width / 2);
            const cursorY = e.clientY - (rect.top + rect.height / 2);
            const ratio = nextZoom / prevZoom;

            const rawPanX = cursorX - (cursorX - prevPan.x) * ratio;
            const rawPanY = cursorY - (cursorY - prevPan.y) * ratio;
            const nextPan = clampPan(rawPanX, rawPanY, nextZoom);

            zoomRef.current = nextZoom;
            panRef.current = nextPan;
            setZoom(nextZoom);
            setPan(nextPan);
        };

        viewport.addEventListener('wheel', handleWheel, { passive: false });
        return () => viewport.removeEventListener('wheel', handleWheel);
    }, [clampPan]);

    const handleZoomIn = () => {
        const prevZoom = zoomRef.current;
        const nextZoom = ZOOM_STEPS.find((step) => step > prevZoom + 0.05) ?? MAX_ZOOM;
        const ratio = nextZoom / prevZoom;
        const nextPan = clampPan(panRef.current.x * ratio, panRef.current.y * ratio, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
    };

    const handleZoomOut = () => {
        const prevZoom = zoomRef.current;
        const reversed = [...ZOOM_STEPS].reverse();
        const nextZoom = reversed.find((step) => step < prevZoom - 0.05) ?? MIN_ZOOM;
        const ratio = nextZoom / prevZoom;
        const nextPan = clampPan(panRef.current.x * ratio, panRef.current.y * ratio, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
    };

    const handleResetZoom = () => {
        zoomRef.current = MIN_ZOOM;
        panRef.current = { x: 0, y: 0 };
        setZoom(MIN_ZOOM);
        setPan({ x: 0, y: 0 });
    };

    const handleMouseDown = (e) => {
        dragStartRef.current.hasMoved = false;
        if (e.button !== 0 || zoomRef.current <= MIN_ZOOM) {
            return;
        }
        setIsDragging(true);
        dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: panRef.current.x,
            panY: panRef.current.y,
            hasMoved: false,
        };
    };

    const handleMouseMove = (e) => {
        if (!isDragging) return;
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;
        if (Math.hypot(dx, dy) > 4) {
            dragStartRef.current.hasMoved = true;
        }
        const nextPan = clampPan(
            dragStartRef.current.panX + dx,
            dragStartRef.current.panY + dy,
            zoomRef.current
        );
        panRef.current = nextPan;
        setPan(nextPan);
    };

    const handleMouseUp = () => {
        if (isDragging) {
            setIsDragging(false);
        }
    };

    const handleTouchStart = (e) => {
        dragStartRef.current.hasMoved = false;
        if (e.touches.length !== 1 || zoomRef.current <= MIN_ZOOM) {
            return;
        }
        const touch = e.touches[0];
        setIsDragging(true);
        dragStartRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            panX: panRef.current.x,
            panY: panRef.current.y,
            hasMoved: false,
        };
    };

    const handleTouchMove = (e) => {
        if (!isDragging || e.touches.length !== 1 || zoomRef.current <= MIN_ZOOM) return;
        const touch = e.touches[0];
        const dx = touch.clientX - dragStartRef.current.x;
        const dy = touch.clientY - dragStartRef.current.y;
        if (Math.hypot(dx, dy) > 6) {
            dragStartRef.current.hasMoved = true;
        }
        if (!dragStartRef.current.hasMoved) return;
        const nextPan = clampPan(
            dragStartRef.current.panX + dx,
            dragStartRef.current.panY + dy,
            zoomRef.current
        );
        panRef.current = nextPan;
        setPan(nextPan);
    };

    const handleTouchEnd = () => {
        if (isDragging) {
            setIsDragging(false);
        }
    };

    const handleMapClick = (e) => {
        if (dragStartRef.current.hasMoved) {
            dragStartRef.current.hasMoved = false;
            return;
        }
        if (!imgRef.current || typeof onPickCoordinate !== 'function') return;
        const rect = imgRef.current.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const rawX = ((e.clientX - rect.left) / rect.width) * 100;
        const rawY = ((e.clientY - rect.top) / rect.height) * 100;
        const clampedX = Math.max(0, Math.min(100, Math.round(rawX * 10) / 10));
        const clampedY = Math.max(0, Math.min(100, Math.round(rawY * 10) / 10));

        if (zoomRef.current < 1.5) {
            const targetZoom = 1.85;
            const nextPan = focusPin(clampedX, clampedY, targetZoom);
            zoomRef.current = targetZoom;
            panRef.current = nextPan;
            setZoom(targetZoom);
            setPan(nextPan);
        }

        onPickCoordinate({
            resort: activeResort,
            x: clampedX,
            y: clampedY,
        });
    };

    const isInline = variant === 'inline';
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
                        disabled={zoom <= MIN_ZOOM}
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
                        disabled={zoom >= MAX_ZOOM}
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
                ref={viewportRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchEnd}
                style={{ backgroundColor: '#ffffff', touchAction: zoom > MIN_ZOOM ? 'none' : 'pan-y' }}
                className={`relative overflow-hidden flex items-center justify-center select-none bg-white ${
                    isInline
                        ? 'h-52 sm:h-60 p-2'
                        : 'flex-1 min-h-[320px] p-2'
                }`}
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
                    title={isEn ? 'Scroll to zoom, drag to pan when zoomed, or click to place pin' : 'Scroll di peta untuk zoom, seret saat zoom untuk geser, atau klik untuk menaruh pin'}
                    style={{
                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                        transformOrigin: 'center center',
                    }}
                    className={`relative inline-block ${
                        isDragging ? 'cursor-grabbing transition-none' : 'cursor-crosshair transition-transform duration-100 ease-out'
                    }`}
                >
                    <img
                        ref={imgRef}
                        src={asset.src}
                        alt={isEn ? asset.enTitle : asset.title}
                        draggable={false}
                        className={`block w-auto h-auto max-w-full object-contain pointer-events-none select-none bg-white ${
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
