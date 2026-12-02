import { useState, useEffect, useCallback } from 'react';

export const TEXT_SIZE_STORAGE_KEY = 'telunas_text_size';
const TEXT_SIZE_EVENT = 'telunas-text-size-changed';
export const TEXT_SIZE_ORDER = ['normal', 'large', 'xlarge'];

export function normalizeTextSize(value) {
    return value === 'large' || value === 'xlarge' ? value : 'normal';
}

export function readStoredTextSize() {
    if (typeof window === 'undefined') return 'normal';
    try {
        return normalizeTextSize(localStorage.getItem(TEXT_SIZE_STORAGE_KEY));
    } catch (err) {
        console.warn('[useTextSize] Unable to read text size from localStorage:', err);
        return 'normal';
    }
}

export function applyTextSizeToDocument(size) {
    if (typeof document === 'undefined') return;
    const normalized = normalizeTextSize(size);
    if (normalized === 'normal') {
        document.documentElement.removeAttribute('data-text-size');
    } else {
        document.documentElement.setAttribute('data-text-size', normalized);
    }
}

export function initTextSize() {
    const stored = readStoredTextSize();
    applyTextSizeToDocument(stored);
    return stored;
}

export function useTextSize() {
    const [textSize, setTextSizeState] = useState(readStoredTextSize);

    useEffect(() => {
        applyTextSizeToDocument(textSize);
    }, [textSize]);

    useEffect(() => {
        const handleCustomEvent = (e) => {
            const nextSize = e?.detail?.textSize;
            if (nextSize === 'normal' || nextSize === 'large' || nextSize === 'xlarge') {
                setTextSizeState(nextSize);
            } else {
                setTextSizeState(readStoredTextSize());
            }
        };

        const handleStorageEvent = (e) => {
            if (!e.key || e.key === TEXT_SIZE_STORAGE_KEY) {
                setTextSizeState(readStoredTextSize());
            }
        };

        window.addEventListener(TEXT_SIZE_EVENT, handleCustomEvent);
        window.addEventListener('storage', handleStorageEvent);
        return () => {
            window.removeEventListener(TEXT_SIZE_EVENT, handleCustomEvent);
            window.removeEventListener('storage', handleStorageEvent);
        };
    }, []);

    const setTextSize = useCallback((nextOrUpdater) => {
        setTextSizeState((prev) => {
            const resolved = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
            const normalized = normalizeTextSize(resolved);
            try {
                localStorage.setItem(TEXT_SIZE_STORAGE_KEY, normalized);
            } catch (err) {
                console.warn('[useTextSize] Unable to persist text size to localStorage:', err);
            }
            applyTextSizeToDocument(normalized);
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent(TEXT_SIZE_EVENT, { detail: { textSize: normalized } }));
            }
            return normalized;
        });
    }, []);

    const cycleTextSize = useCallback(() => {
        setTextSize((prev) => {
            const idx = TEXT_SIZE_ORDER.indexOf(normalizeTextSize(prev));
            const nextIdx = (idx + 1) % TEXT_SIZE_ORDER.length;
            return TEXT_SIZE_ORDER[nextIdx];
        });
    }, [setTextSize]);

    return {
        textSize,
        setTextSize,
        cycleTextSize,
        isLarge: textSize !== 'normal',
    };
}

export default useTextSize;
