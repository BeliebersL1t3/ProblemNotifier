import { useState, useEffect } from 'react';
import { router } from '@inertiajs/react';

const PAGE_ORDER = {
    dashboard: 0,
    map: 1,
    analytics: 2,
    profile: 3,
};

let initialized = false;
let lastCommittedPageKey = null;
let pendingTransitionClass = '';

export function resolvePageKeyFromPath(pathname) {
    if (!pathname || typeof pathname !== 'string') return 'other';
    const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

    if (normalized === '/' || normalized === '/lapangan') return 'dashboard';
    if (normalized === '/lapangan/peta') return 'map';
    if (normalized === '/lapangan/analisis') return 'analytics';
    if (normalized === '/profile') return 'profile';
    return 'other';
}

export function computeTransitionClass(fromKey, toKey) {
    if (!fromKey || fromKey === toKey) return '';

    const fromOrder = PAGE_ORDER[fromKey];
    const toOrder = PAGE_ORDER[toKey];

    if (typeof fromOrder === 'number' && typeof toOrder === 'number') {
        return toOrder > fromOrder ? 'lean-page-enter-right' : 'lean-page-enter-left';
    }

    return 'lean-page-enter-fade';
}

export function initPageTransitions() {
    if (initialized || typeof window === 'undefined') return;
    initialized = true;

    lastCommittedPageKey = resolvePageKeyFromPath(window.location.pathname);

    router.on('before', (event) => {
        const visit = event?.detail?.visit;
        if (!visit) return;

        if (visit.method && visit.method.toLowerCase() !== 'get') return;
        if (visit.prefetch) return;
        if (Array.isArray(visit.only) && visit.only.length > 0) return;

        try {
            const targetUrl =
                visit.url instanceof URL
                    ? visit.url
                    : new URL(String(visit.url || ''), window.location.origin);
            const fromKey = resolvePageKeyFromPath(window.location.pathname);
            const toKey = resolvePageKeyFromPath(targetUrl.pathname);

            if (fromKey === toKey) {
                pendingTransitionClass = '';
                return;
            }

            pendingTransitionClass = computeTransitionClass(fromKey, toKey);
        } catch (err) {
            console.warn('[usePageTransition] Unable to resolve target route for transition:', err);
            pendingTransitionClass = '';
        }
    });

    router.on('navigate', () => {
        const currentKey = resolvePageKeyFromPath(window.location.pathname);
        if (currentKey === 'other') {
            lastCommittedPageKey = 'other';
            pendingTransitionClass = '';
        }
    });
}

export function usePageTransition(pageKey) {
    const [transitionClass] = useState(() => {
        if (pendingTransitionClass) {
            return pendingTransitionClass;
        }
        if (lastCommittedPageKey && lastCommittedPageKey !== pageKey) {
            return computeTransitionClass(lastCommittedPageKey, pageKey);
        }
        return '';
    });

    useEffect(() => {
        lastCommittedPageKey = pageKey;
        pendingTransitionClass = '';
    }, [pageKey]);

    return transitionClass;
}

export default usePageTransition;
