import '../css/app.css';
import './bootstrap';

import { createInertiaApp, router } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

// Intercept non-Inertia or 403 responses and force a full hard redirect
// to prevent Inertia from displaying the restriction page inside a dismissable dialog
router.on('invalid', (event) => {
    const status = event.detail.response?.status;
    if (status === 403) {
        event.preventDefault();
        window.location.href = '/telunas-wifi-required';
    }
});

import { LanguageProvider } from '@/context/LanguageContext';
import { ErrorBoundary } from '@/Components/CampusFix/ErrorBoundary';
import { PageTransitionOverlay } from '@/Components/CampusFix/PageTransitionOverlay';
import { registerServiceWorker } from '@/services/webPushService';
import { initTextSize } from '@/hooks/useTextSize';

if (typeof window !== 'undefined') {
    initTextSize();

    window.addEventListener('vite:preloadError', (event) => {
        event.preventDefault();
        try {
            const key = 'telunas_vite_preload_reload_at';
            const lastAt = Number(sessionStorage.getItem(key) || '0');
            const now = Date.now();
            if (now - lastAt < 10000) {
                console.error('[App] Repeated Vite preload error detected; skipping auto-reload.', event.payload);
                return;
            }
            sessionStorage.setItem(key, String(now));
        } catch (storageErr) {
            console.warn('[App] sessionStorage unavailable during Vite preload recovery:', storageErr);
        }

        const targetUrl = window.__telunasPendingNavUrl || window.location.href;
        window.location.assign(targetUrl);
    });
}

// Automatically register service worker for PWA & Web Push
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        registerServiceWorker();
    });
}

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) =>
        resolvePageComponent(
            `./Pages/${name}.jsx`,
            import.meta.glob('./Pages/**/*.jsx'),
        ),
    setup({ el, App, props }) {
        const root = createRoot(el);

        root.render(
            <ErrorBoundary>
                <LanguageProvider>
                    <App {...props} />
                    <PageTransitionOverlay />
                </LanguageProvider>
            </ErrorBoundary>
        );
    },
    progress: {
        color: '#10B981',
    },
});
