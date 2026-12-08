import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

function extractRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    const rect = el.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
    };
}

export function captureOriginRect(eventOrEl) {
    if (typeof window === 'undefined') {
        return { rect: null, el: null };
    }
    const rawEl =
        eventOrEl?.currentTarget ||
        (typeof Element !== 'undefined' && eventOrEl instanceof Element ? eventOrEl : null);
    if (!rawEl) {
        return { rect: null, el: null };
    }
    const target = typeof rawEl.closest === 'function'
        ? rawEl.closest('[data-issue-card], tr') || rawEl
        : rawEl;

    return {
        rect: extractRect(target),
        el: target,
    };
}

export function useTravelingModal(setSelectedIssue) {
    const [originRect, setOriginRect] = useState(null);
    const [isClosing, setIsClosing] = useState(false);
    const originElRef = useRef(null);
    const closeTimerRef = useRef(null);
    const isClosingRef = useRef(false);

    useEffect(() => {
        return () => {
            if (closeTimerRef.current) {
                clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
            }
        };
    }, []);

    const openIssue = useCallback(
        (issue, eventOrEl = null) => {
            if (closeTimerRef.current) {
                clearTimeout(closeTimerRef.current);
                closeTimerRef.current = null;
            }
            isClosingRef.current = false;
            setIsClosing(false);

            const { rect, el } = captureOriginRect(eventOrEl);
            originElRef.current = el;
            setOriginRect(rect);
            setSelectedIssue(issue);
        },
        [setSelectedIssue]
    );

    const closeIssue = useCallback(() => {
        if (isClosingRef.current) return;

        const reducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

        if (reducedMotion) {
            isClosingRef.current = false;
            originElRef.current = null;
            setIsClosing(false);
            setOriginRect(null);
            setSelectedIssue(null);
            return;
        }

        const el = originElRef.current;
        if (el && el.isConnected) {
            const liveRect = extractRect(el);
            if (
                liveRect &&
                typeof window !== 'undefined' &&
                liveRect.top < window.innerHeight + 120 &&
                liveRect.top + liveRect.height > -120
            ) {
                setOriginRect(liveRect);
            }
        }

        isClosingRef.current = true;
        setIsClosing(true);

        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
        }
        closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            isClosingRef.current = false;
            originElRef.current = null;
            setIsClosing(false);
            setOriginRect(null);
            setSelectedIssue(null);
        }, 250);
    }, [setSelectedIssue]);

    return {
        openIssue,
        closeIssue,
        originRect,
        isClosing,
    };
}

function computeFlipTransform(originRect, modalRect) {
    if (!originRect || !modalRect || modalRect.width <= 0) {
        return 'translate3d(0px, 28px, 0px) scale(0.92)';
    }
    const dx = originRect.cx - (modalRect.left + modalRect.width / 2);
    const dy = originRect.cy - (modalRect.top + modalRect.height / 2);
    const scale = Math.min(0.92, Math.max(0.48, originRect.width / modalRect.width));
    return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px) scale(${scale.toFixed(3)})`;
}

export function TravelingIssueModal({
    isOpen,
    originRect = null,
    isClosing = false,
    onRequestClose,
    disableEscape = false,
    panelClassName = '',
    backdropClassName = '',
    children,
}) {
    const panelRef = useRef(null);
    const [backdropOpacity, setBackdropOpacity] = useState(0);
    const [contentVisible, setContentVisible] = useState(false);
    const [panelStyle, setPanelStyle] = useState({
        opacity: 0,
        transform: 'translate3d(0px, 24px, 0px) scale(0.94)',
        transition: 'none',
    });

    const raf1Ref = useRef(null);
    const raf2Ref = useRef(null);
    const settleTimerRef = useRef(null);

    const clearAnimHandles = useCallback(() => {
        if (raf1Ref.current && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(raf1Ref.current);
            raf1Ref.current = null;
        }
        if (raf2Ref.current && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(raf2Ref.current);
            raf2Ref.current = null;
        }
        if (settleTimerRef.current) {
            clearTimeout(settleTimerRef.current);
            settleTimerRef.current = null;
        }
    }, []);

    useLayoutEffect(() => {
        if (!isOpen) {
            clearAnimHandles();
            setBackdropOpacity(0);
            setContentVisible(false);
            return undefined;
        }

        clearAnimHandles();

        const reducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

        if (reducedMotion) {
            setBackdropOpacity(1);
            setContentVisible(true);
            setPanelStyle({ opacity: 1, transform: 'none', transition: 'none' });
            return undefined;
        }

        const modalRect = panelRef.current?.getBoundingClientRect() || null;
        const startTransform = computeFlipTransform(originRect, modalRect);

        setBackdropOpacity(0);
        setContentVisible(false);
        setPanelStyle({
            transform: startTransform,
            opacity: 0.25,
            transition: 'none',
            willChange: 'transform, opacity',
            transformOrigin: 'center center',
        });

        const startEnterTransition = () => {
            setBackdropOpacity(1);
            setContentVisible(true);
            setPanelStyle({
                transform: 'translate3d(0px, 0px, 0px) scale(1)',
                opacity: 1,
                transition:
                    'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease-out',
                willChange: 'transform, opacity',
                transformOrigin: 'center center',
            });

            settleTimerRef.current = setTimeout(() => {
                settleTimerRef.current = null;
                setPanelStyle({
                    transform: 'none',
                    opacity: 1,
                    transition: 'none',
                });
            }, 380);
        };

        if (typeof requestAnimationFrame === 'function') {
            raf1Ref.current = requestAnimationFrame(() => {
                raf1Ref.current = null;
                raf2Ref.current = requestAnimationFrame(() => {
                    raf2Ref.current = null;
                    startEnterTransition();
                });
            });
        } else {
            startEnterTransition();
        }

        return () => clearAnimHandles();
    }, [isOpen, clearAnimHandles]);

    useEffect(() => {
        if (!isOpen || !isClosing) return undefined;

        clearAnimHandles();

        const reducedMotion =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

        if (reducedMotion) {
            setBackdropOpacity(0);
            setContentVisible(false);
            setPanelStyle({ opacity: 0, transform: 'none', transition: 'none' });
            return undefined;
        }

        const modalRect = panelRef.current?.getBoundingClientRect() || null;
        const endTransform = computeFlipTransform(originRect, modalRect);

        setBackdropOpacity(0);
        setContentVisible(false);
        setPanelStyle({
            transform: endTransform,
            opacity: 0,
            transition:
                'transform 240ms cubic-bezier(0.4, 0, 0.2, 1), opacity 200ms ease-in',
            willChange: 'transform, opacity',
            transformOrigin: 'center center',
        });

        return undefined;
    }, [isOpen, isClosing, originRect, clearAnimHandles]);

    useEffect(() => {
        if (!isOpen || isClosing || disableEscape || typeof document === 'undefined') {
            return undefined;
        }
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onRequestClose?.();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isClosing, disableEscape, onRequestClose]);

    if (!isOpen) return null;

    const contentStyle = {
        opacity: contentVisible ? 1 : 0,
        transform: contentVisible ? 'translate3d(0px, 0px, 0px)' : 'translate3d(0px, 10px, 0px)',
        transition: contentVisible
            ? 'opacity 240ms cubic-bezier(0.22, 1, 0.36, 1) 85ms, transform 240ms cubic-bezier(0.22, 1, 0.36, 1) 85ms'
            : 'opacity 140ms ease-in, transform 140ms ease-in',
    };

    return (
        <div
            onClick={(e) => {
                if (e.target === e.currentTarget && !isClosing) {
                    onRequestClose?.();
                }
            }}
            style={{
                opacity: backdropOpacity,
                transition: isClosing
                    ? 'opacity 220ms ease-in'
                    : 'opacity 280ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm ${backdropClassName}`}
        >
            <div ref={panelRef} className={panelClassName} style={panelStyle}>
                {typeof children === 'function'
                    ? children({ contentStyle, contentVisible })
                    : children}
            </div>
        </div>
    );
}
