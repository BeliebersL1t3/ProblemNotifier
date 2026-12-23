import React, { useEffect } from 'react';
import { CheckCircle2, Eye, X, ZoomIn, ZoomOut } from 'lucide-react';

export default function LightboxModal({
    lightboxImage,
    setLightboxImage,
    lightboxZoomed,
    setLightboxZoomed,
    isEn,
}) {
    const isObj = typeof lightboxImage === 'object' && lightboxImage !== null;
    const beforeUrl = isObj ? lightboxImage.beforeUrl || null : lightboxImage;
    const afterUrl = isObj ? lightboxImage.afterUrl || null : null;
    const activeKey = isObj
        ? (lightboxImage.active === 'after' && afterUrl ? 'after' : (beforeUrl ? 'before' : 'after'))
        : 'before';
    const currentSrc = activeKey === 'after' ? afterUrl : beforeUrl;
    const hasPair = Boolean(beforeUrl && afterUrl);

    useEffect(() => {
        if (!hasPair || typeof window === 'undefined') return undefined;

        const handleKeyDown = (e) => {
            if (e.key === 'ArrowLeft') {
                setLightboxZoomed(false);
                setLightboxImage({ beforeUrl, afterUrl, active: 'before' });
            } else if (e.key === 'ArrowRight') {
                setLightboxZoomed(false);
                setLightboxImage({ beforeUrl, afterUrl, active: 'after' });
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [hasPair, beforeUrl, afterUrl, setLightboxImage, setLightboxZoomed]);

    if (!lightboxImage || !currentSrc) return null;

    const switchPhoto = (nextKey) => {
        if (nextKey === activeKey) return;
        setLightboxZoomed(false);
        setLightboxImage({ beforeUrl, afterUrl, active: nextKey });
    };

    return (
        <div
            onClick={() => setLightboxImage(null)}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Enlarged proof photo' : 'Tampilan foto bukti diperbesar'}
            className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-xs flex items-center justify-center animate-in fade-in"
        >
            {/* Top-Left Photo Label Badge (when opened with Before/After metadata) */}
            {isObj && (
                <div
                    onClick={(e) => e.stopPropagation()}
                    className="fixed top-4 left-4 z-[75]"
                >
                    <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md ${
                            activeKey === 'after'
                                ? 'bg-emerald-600/85 border-emerald-400/50 text-white keep-white'
                                : 'bg-white/15 border-white/20 text-white'
                        }`}
                    >
                        {activeKey === 'after' ? (
                            <>
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'After (Resolved)' : 'Sesudah (Selesai)'}</span>
                            </>
                        ) : (
                            <>
                                <Eye className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'Before (Report)' : 'Sebelum (Laporan)'}</span>
                            </>
                        )}
                    </span>
                </div>
            )}

            {/* Fixed Top-Right Controls (always visible inside viewport) */}
            <div
                onClick={(e) => e.stopPropagation()}
                className="fixed top-4 right-4 z-[75] flex items-center gap-2"
            >
                <button
                    type="button"
                    onClick={() => setLightboxZoomed((prev) => !prev)}
                    className="flex items-center gap-1.5 text-white text-xs font-semibold bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer"
                >
                    {lightboxZoomed ? (
                        <>
                            <ZoomOut className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Reset (1x)' : 'Normal (1x)'}</span>
                        </>
                    ) : (
                        <>
                            <ZoomIn className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Zoom' : 'Perbesar'}</span>
                        </>
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    className="flex items-center gap-1 text-white text-xs font-semibold bg-white/20 hover:bg-white/30 border border-white/20 px-3 py-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer"
                >
                    <X className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Close' : 'Tutup'}</span>
                </button>
            </div>

            {/* Scrollable Image Stage */}
            <div
                className={`w-full h-full flex p-4 sm:p-6 ${
                    lightboxZoomed
                        ? 'overflow-auto pt-16 pb-24'
                        : 'overflow-hidden items-center justify-center'
                }`}
            >
                <img
                    src={currentSrc}
                    alt={
                        activeKey === 'after'
                            ? (isEn ? 'After resolution proof' : 'Bukti Sesudah Selesai')
                            : (isEn ? 'Before issue proof' : 'Bukti Sebelum')
                    }
                    onClick={(e) => {
                        e.stopPropagation();
                        setLightboxZoomed((prev) => !prev);
                    }}
                    className={
                        lightboxZoomed
                            ? 'm-auto max-w-none max-h-none h-[150vh] w-auto object-contain rounded-lg shadow-2xl cursor-zoom-out select-none shrink-0'
                            : `max-w-[92vw] ${hasPair ? 'max-h-[78vh]' : 'max-h-[86vh]'} w-auto h-auto object-contain rounded-xl shadow-2xl cursor-zoom-in select-none`
                    }
                />
            </div>

            {/* Before / After Segmented Switcher */}
            {hasPair && (
                <div
                    onClick={(e) => e.stopPropagation()}
                    className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[75]"
                >
                    <div
                        role="group"
                        aria-label={isEn ? 'Switch between before and after photos' : 'Ganti foto sebelum atau sesudah'}
                        className="inline-flex items-center p-1 rounded-full bg-black/75 border border-white/20 backdrop-blur-md shadow-2xl gap-1"
                    >
                        <button
                            type="button"
                            onClick={() => switchPhoto('before')}
                            aria-pressed={activeKey === 'before'}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                activeKey === 'before'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-white/80 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'Before' : 'Sebelum'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => switchPhoto('after')}
                            aria-pressed={activeKey === 'after'}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                activeKey === 'after'
                                    ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                    : 'text-white/80 hover:text-white hover:bg-white/10'
                            }`}
                        >
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'After' : 'Sesudah'}</span>
                        </button>
                    </div>
                </div>
            )}

            {/* Bottom Hint */}
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] pointer-events-none">
                <span className="text-[11px] text-white/75 bg-black/60 border border-white/15 px-3 py-1 rounded-full backdrop-blur-md whitespace-nowrap">
                    {lightboxZoomed
                        ? (isEn ? 'Click photo to reset • Press Esc to close' : 'Klik foto untuk normal • Tekan Esc untuk tutup')
                        : hasPair
                        ? (isEn ? 'Use ← / → or toggle above • Esc to close' : 'Tekan ← / → atau pilih di atas • Esc untuk tutup')
                        : (isEn ? 'Click photo to zoom • Click outside or Esc to close' : 'Klik foto untuk perbesar • Klik luar / Esc untuk tutup')}
                </span>
            </div>
        </div>
    );
}
