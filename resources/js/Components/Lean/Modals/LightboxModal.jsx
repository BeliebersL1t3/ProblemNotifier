import React from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

export default function LightboxModal({
    lightboxImage,
    setLightboxImage,
    lightboxZoomed,
    setLightboxZoomed,
    isEn,
}) {
    if (!lightboxImage) return null;

    return (
        <div
            onClick={() => setLightboxImage(null)}
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Enlarged proof photo' : 'Tampilan foto bukti diperbesar'}
            className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-xs flex items-center justify-center animate-in fade-in"
        >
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
                        ? 'overflow-auto pt-16 pb-14'
                        : 'overflow-hidden items-center justify-center'
                }`}
            >
                <img
                    src={lightboxImage}
                    alt={isEn ? 'Enlarged proof' : 'Bukti Besar'}
                    onClick={(e) => {
                        e.stopPropagation();
                        setLightboxZoomed((prev) => !prev);
                    }}
                    className={
                        lightboxZoomed
                            ? 'm-auto max-w-none max-h-none h-[150vh] w-auto object-contain rounded-lg shadow-2xl cursor-zoom-out select-none shrink-0'
                            : 'max-w-[92vw] max-h-[86vh] w-auto h-auto object-contain rounded-xl shadow-2xl cursor-zoom-in select-none'
                    }
                />
            </div>

            {/* Bottom Hint */}
            <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] pointer-events-none">
                <span className="text-[11px] text-white/75 bg-black/60 border border-white/15 px-3 py-1 rounded-full backdrop-blur-md whitespace-nowrap">
                    {lightboxZoomed
                        ? (isEn ? 'Click photo to reset • Press Esc to close' : 'Klik foto untuk normal • Tekan Esc untuk tutup')
                        : (isEn ? 'Click photo to zoom • Click outside or Esc to close' : 'Klik foto untuk perbesar • Klik luar / Esc untuk tutup')}
                </span>
            </div>
        </div>
    );
}
