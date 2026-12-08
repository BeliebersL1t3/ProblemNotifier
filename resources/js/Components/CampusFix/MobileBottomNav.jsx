import React from 'react';
import { Link, router } from '@inertiajs/react';
import { LayoutGrid, MapPin, Plus, BarChart3, User } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useLeanTheme } from '@/hooks/useLeanTheme';

export function MobileBottomNav({
    currentTab = 'cards',
    onReport,
    onSelectCards = null,
    onSelectTable = null,
    onSelectDashboard = null,
    onSelectMap = null,
    onSelectAnalytics = null,
}) {
    const { t, lang } = useLanguage();
    const { isDark } = useLeanTheme();
    const isEn = lang === 'en';

    const handleNav = (e, item) => {
        if (item.id === 'dashboard') {
            if (typeof onSelectDashboard === 'function') {
                e.preventDefault();
                onSelectDashboard();
                return;
            }
            if (typeof onSelectCards === 'function') {
                e.preventDefault();
                onSelectCards();
                return;
            }
        }
        if (item.id === 'map' && typeof onSelectMap === 'function') {
            e.preventDefault();
            onSelectMap();
            return;
        }
        if (item.id === 'analytics' && typeof onSelectAnalytics === 'function') {
            e.preventDefault();
            onSelectAnalytics();
        }
    };

    const handleReportClick = (e) => {
        e.preventDefault();
        if (onReport) {
            onReport();
        } else {
            router.visit('/?report=1');
        }
    };

    // Unified 5-button symmetrical bottom navigation across all roles:
    // [ Dashboard ] [ Peta ] [ (+) Lapor ] [ Analisis ] [ Profil ]
    const navItems = [
        {
            id: 'dashboard',
            label: 'Dashboard',
            href: '/lapangan',
            icon: LayoutGrid,
        },
        {
            id: 'map',
            label: isEn ? 'Map' : 'Peta',
            href: '/lapangan/peta',
            icon: MapPin,
        },
        {
            id: 'report',
            isAction: true,
            label: isEn ? 'Report' : 'Lapor',
            onClick: handleReportClick,
            icon: Plus,
        },
        {
            id: 'analytics',
            label: t('analytics') || (isEn ? 'Analytics' : 'Analisis'),
            href: '/lapangan/analisis',
            icon: BarChart3,
        },
        {
            id: 'profile',
            label: t('profile') || (isEn ? 'Profile' : 'Profil'),
            href: '/profile',
            icon: User,
        },
    ];

    return (
        <>
            <div
                aria-hidden="true"
                className={`fixed inset-x-0 bottom-0 z-30 md:hidden pointer-events-none select-none liquid-glass-bottom-scrim ${
                    isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                }`}
                style={{ height: 'calc(env(safe-area-inset-bottom, 0px) + 5.75rem)' }}
            />
            <nav
                aria-label="Mobile Bottom Navigation"
                className={`fixed inset-x-3 z-40 md:hidden rounded-[26px] border transition-all duration-200 liquid-glass-dock ${
                    isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                }`}
                style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.65rem)' }}
            >
                <div className="grid grid-cols-5 items-end gap-0.5 max-w-md mx-auto w-full px-1.5 py-1.5 relative">
                    {navItems.map((item) => {
                        if (item.isAction) {
                            return (
                                <button
                                    key="action-report"
                                    type="button"
                                    onClick={item.onClick}
                                    className="flex flex-col items-center justify-center w-full pb-1 pt-0 rounded-[20px] select-none group cursor-pointer"
                                    title={item.label}
                                    aria-label={item.label}
                                >
                                    <div className="w-11 h-11 -mt-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white keep-white flex items-center justify-center ring-2 ring-white/60 shadow-[0_6px_20px_rgba(16,185,129,0.48),inset_0_1px_0_rgba(255,255,255,0.5)] group-active:scale-90 group-hover:scale-105 transition-all">
                                        <Plus className="w-5 h-5 text-white keep-white stroke-[2.8] group-hover:rotate-90 transition-transform duration-300" />
                                    </div>
                                    <span
                                        className={`text-[10px] font-extrabold mt-0.5 leading-tight tracking-tight text-center truncate max-w-full px-0.5 ${
                                            isDark ? 'text-emerald-300' : 'text-emerald-700'
                                        }`}
                                    >
                                        {item.label}
                                    </span>
                                </button>
                            );
                        }

                        const Icon = item.icon;
                        const isActive =
                            currentTab === item.id ||
                            (item.id === 'dashboard' && (currentTab === 'dashboard' || currentTab === 'cards' || currentTab === 'table'));

                        return (
                            <Link
                                key={item.id}
                                href={item.href}
                                prefetch
                                cacheFor="30s"
                                onClick={(e) => handleNav(e, item)}
                                className={`flex flex-col items-center justify-center w-full py-1.5 px-1 rounded-[20px] transition-all duration-200 select-none group ${
                                    isActive
                                        ? `liquid-glass-active-pill ${
                                              isDark
                                                  ? 'liquid-glass-dark text-emerald-300'
                                                  : 'liquid-glass-light text-emerald-700'
                                          }`
                                        : isDark
                                        ? 'text-slate-200 hover:text-white hover:bg-white/10'
                                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/55'
                                }`}
                            >
                                <div className="relative flex items-center justify-center h-6 w-full">
                                    <Icon
                                        className={`w-[19px] h-[19px] transition-transform duration-200 ${
                                            isActive ? 'stroke-[2.4] scale-105' : 'stroke-[2.0] group-active:scale-90'
                                        }`}
                                    />
                                </div>
                                <span
                                    className={`text-[10px] mt-0.5 leading-tight tracking-tight text-center truncate max-w-full px-0.5 ${
                                        isActive
                                            ? isDark
                                                ? 'font-extrabold text-emerald-300'
                                                : 'font-extrabold text-emerald-700'
                                            : isDark
                                            ? 'font-semibold text-slate-200'
                                            : 'font-semibold text-slate-700'
                                    }`}
                                >
                                    {item.label}
                                </span>
                            </Link>
                        );
                    })}
                </div>
            </nav>
        </>
    );
}
