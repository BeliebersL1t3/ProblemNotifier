import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

export default function ScrollToTopButton({
    isDark = false,
    isEn = false,
    stackAboveMobileFilter = false,
    threshold = 280,
}) {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        const updateVisibility = () => {
            setVisible(window.scrollY > threshold);
        };

        updateVisibility();
        window.addEventListener('scroll', updateVisibility, { passive: true });
        return () => window.removeEventListener('scroll', updateVisibility);
    }, [threshold]);

    const handleScrollToTop = () => {
        if (typeof window === 'undefined') return;
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const positionClass = stackAboveMobileFilter
        ? 'bottom-[128px] right-3 sm:bottom-[76px] sm:right-4 md:bottom-6 md:right-6'
        : 'bottom-[76px] right-3 sm:right-4 md:bottom-6 md:right-6';

    const label = isEn ? 'Back to top' : 'Kembali ke atas';

    return (
        <button
            type="button"
            onClick={handleScrollToTop}
            aria-label={label}
            title={label}
            aria-hidden={!visible}
            tabIndex={visible ? 0 : -1}
            className={`fixed z-[25] ${positionClass} w-10 h-10 md:w-auto md:h-10 md:px-3.5 rounded-full border inline-flex items-center justify-center gap-1.5 text-xs font-bold backdrop-blur-md transition-all duration-200 cursor-pointer active:scale-95 ${
                isDark
                    ? 'bg-slate-900/90 hover:bg-emerald-600 text-emerald-300 hover:text-white border-emerald-500/40 shadow-[0_8px_24px_rgba(0,0,0,0.45)]'
                    : 'bg-white/95 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-500/35 shadow-[0_8px_24px_rgba(15,23,42,0.18)]'
            } ${
                visible
                    ? 'opacity-100 translate-y-0 pointer-events-auto'
                    : 'opacity-0 translate-y-3 pointer-events-none'
            }`}
        >
            <ArrowUp className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline whitespace-nowrap">
                {isEn ? 'Top' : 'Ke Atas'}
            </span>
        </button>
    );
}
