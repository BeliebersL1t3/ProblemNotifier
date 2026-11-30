import React from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { LayoutGrid, MapPin, Plus, BarChart3, User } from 'lucide-react';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';

export default function LeanBottomNav({ activePage = 'dashboard', onReport = null }) {
    const { isDark } = useLeanTheme();
    const { lang } = useLanguage();
    const { props: pageProps } = usePage();
    const isEn = lang === 'en';

    const authUser = pageProps?.auth?.user || null;
    const displayName = authUser?.staff_name || authUser?.name || '';
    const avatarSrc =
        authUser?.avatar_url ||
        (authUser?.avatar
            ? authUser.avatar.startsWith('http')
                ? authUser.avatar
                : `/uploads/avatars/${authUser.avatar}`
            : null);

    const handleReportClick = () => {
        if (typeof onReport === 'function') {
            onReport();
        } else {
            router.visit('/lapangan?report=1');
        }
    };

    const navItems = [
        {
            id: 'dashboard',
            href: '/lapangan',
            label: 'Dashboard',
            icon: LayoutGrid,
            active: activePage === 'dashboard',
            title: isEn ? 'Dashboard (Issues Overview)' : 'Dashboard (Daftar Isu)',
        },
        {
            id: 'map',
            href: '/lapangan/peta',
            label: isEn ? 'Map' : 'Peta',
            icon: MapPin,
            active: activePage === 'map',
            title: isEn ? 'Resort Island Map' : 'Peta Denah Resort',
        },
        {
            id: 'report',
            isAction: true,
            label: isEn ? 'Report' : 'Lapor',
            icon: Plus,
            onClick: handleReportClick,
            title: isEn ? 'Create / Upload New Issue Report' : 'Buat / Upload Laporan Isu Baru',
        },
        {
            id: 'analytics',
            href: '/lapangan/analisis',
            label: isEn ? 'Analytics' : 'Analisis',
            icon: BarChart3,
            active: activePage === 'analytics',
            title: isEn ? 'SLA & Operations Analytics' : 'Analisis SLA & Operasional',
        },
        {
            id: 'profile',
            href: '/profile',
            label: isEn ? 'Profile' : 'Profil',
            icon: User,
            active: activePage === 'profile',
            title: isEn ? 'Account Profile & Settings' : 'Profil Akun & Pengaturan',
        },
    ];

    return (
        <nav
            aria-label="Mobile Bottom Navigation"
            className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-xl transition-colors duration-200 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 px-2 ${
                isDark
                    ? 'bg-slate-900/95 border-slate-800 text-slate-300 shadow-[0_-4px_20px_rgba(0,0,0,0.4)]'
                    : 'bg-white/95 border-slate-200 text-slate-600 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]'
            }`}
        >
            <div className="max-w-md mx-auto grid grid-cols-5 items-end gap-1">
                {navItems.map((item) => {
                    if (item.isAction) {
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={item.onClick}
                                title={item.title}
                                aria-label={item.title}
                                className="flex flex-col items-center justify-center pb-1 pt-0 rounded-xl select-none group cursor-pointer min-h-[48px]"
                            >
                                <div className="w-11 h-11 -mt-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white keep-white flex items-center justify-center ring-2 ring-white/70 dark:ring-slate-900 shadow-[0_6px_18px_rgba(16,185,129,0.48)] group-active:scale-90 group-hover:scale-105 transition-all">
                                    <Plus className="w-5 h-5 text-white keep-white stroke-[2.8] group-hover:rotate-90 transition-transform duration-300" />
                                </div>
                                <span
                                    className={`text-[10px] font-extrabold tracking-tight mt-0.5 leading-none ${
                                        isDark ? 'text-emerald-400' : 'text-emerald-700'
                                    }`}
                                >
                                    {item.label}
                                </span>
                            </button>
                        );
                    }

                    const Icon = item.icon;
                    const isProfileItem = item.id === 'profile';
                    return (
                        <Link
                            key={item.id}
                            href={item.href}
                            prefetch
                            cacheFor="30s"
                            title={item.title}
                            className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all select-none min-h-[48px] ${
                                item.active
                                    ? isDark
                                        ? 'bg-emerald-500/20 text-emerald-400 font-bold ring-1 ring-emerald-500/30'
                                        : 'bg-emerald-50 text-emerald-700 font-bold ring-1 ring-emerald-600/20 shadow-xs'
                                    : isDark
                                    ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5 active:scale-95'
                                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/70 active:scale-95'
                            }`}
                        >
                            {isProfileItem && authUser ? (
                                avatarSrc ? (
                                    <img
                                        src={avatarSrc}
                                        alt={displayName || 'Profil'}
                                        className={`w-5 h-5 rounded-full object-cover border transition-transform ${
                                            item.active
                                                ? 'scale-110 border-emerald-400 ring-1 ring-emerald-400/50'
                                                : isDark
                                                ? 'border-emerald-500/50'
                                                : 'border-emerald-600/40'
                                        }`}
                                    />
                                ) : (
                                    <span
                                        className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center transition-transform bg-emerald-600 text-white keep-white ${
                                            item.active ? 'scale-110 ring-2 ring-emerald-400/60' : ''
                                        }`}
                                    >
                                        {(displayName || 'S').charAt(0).toUpperCase()}
                                    </span>
                                )
                            ) : (
                                <Icon
                                    className={`w-5 h-5 transition-transform ${
                                        item.active ? 'scale-110 text-emerald-600 dark:text-emerald-400' : ''
                                    }`}
                                />
                            )}
                            <span className="text-[10px] tracking-tight mt-0.5 leading-none truncate max-w-full">
                                {item.label}
                            </span>
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}
