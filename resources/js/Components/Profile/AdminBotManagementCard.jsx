import React from 'react';
import { Link } from '@inertiajs/react';
import { MessageSquare, Phone, ExternalLink, KeyRound, SlidersHorizontal } from 'lucide-react';
import { AdminBotCardSkeleton } from '@/Components/CampusFix/SkeletonUI';

export function AdminBotManagementCard({
    isDark,
    lang,
    adminBotStatus,
    onOpenPairModal,
    onOpenControlModal,
}) {
    if (adminBotStatus === null) {
        return <AdminBotCardSkeleton isDark={isDark} />;
    }

    return (
        <div
            className="rounded-2xl border p-6 sm:p-8 shadow-sm space-y-5 relative overflow-hidden liquid-glass-card liquid-glass-tint-emerald"
        >
            <div className={`flex items-center justify-between gap-4 pb-4 border-b flex-wrap relative z-10 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="flex items-center gap-3">
                    <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border shadow-xs shrink-0 ${
                            isDark
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                    >
                        <MessageSquare className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h2 className={`text-base sm:text-lg font-semibold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {lang === 'id' ? 'Pengelolaan Nomor WhatsApp Bot Resmi' : 'Official WhatsApp Bot Number & System'}
                            </h2>
                            <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    isDark
                                        ? 'bg-amber-950/50 text-amber-300 border-amber-500/30'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                            >
                                {lang === 'id' ? 'Khusus Admin' : 'Admin Only'}
                            </span>
                        </div>
                        <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {lang === 'id'
                                ? 'Kendali penuh untuk mengganti nomor bot, reset sesi yang bermasalah, atau scan QR langsung dari profil Anda.'
                                : 'Full control to change the bot number, re-link problematic sessions, or scan QR directly from your profile.'}
                        </p>
                    </div>
                </div>

                <div
                    className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1.5 shadow-xs ${
                        adminBotStatus?.connected
                            ? (isDark
                                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-700')
                            : (isDark
                                ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                                : 'bg-rose-50 border-rose-300 text-rose-700')
                    }`}
                >
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${adminBotStatus?.connected ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    <span className="tabular-nums">{adminBotStatus?.connected ? `Online (+${adminBotStatus.phone || 'Active'})` : 'Bot Terputus / Perlu Ditautkan'}</span>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative z-10">
                <div className="p-3.5 rounded-xl border space-y-1 liquid-glass-subtle">
                    <span className={`text-[11px] font-semibold flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <Phone className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                        <span>{lang === 'id' ? 'Nomor Bot Saat Ini' : 'Current Bot Number'}</span>
                    </span>
                    <span className={`text-base font-mono font-semibold tabular-nums tracking-tight block ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {adminBotStatus?.phone ? `+${adminBotStatus.phone}` : (lang === 'id' ? 'Belum Ada / Nonaktif' : 'None / Inactive')}
                    </span>
                    <span className={`text-[10px] block pt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {lang === 'id' ? 'Nomor ini yang mengirim laporan tiket & broadcast ke grup WhatsApp staf.' : 'Used to send ticket alerts & broadcast to staff WhatsApp groups.'}
                    </span>
                </div>

                <div className="p-3.5 rounded-xl border flex flex-col justify-center space-y-2 liquid-glass-subtle">
                    <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {lang === 'id' ? 'Aksi Pengelolaan Admin' : 'Admin Actions'}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                        {adminBotStatus?.connected && adminBotStatus?.phone && (
                            <a
                                href={`https://wa.me/${String(adminBotStatus.phone).replace(/[^0-9]/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors duration-150 shadow-xs ${
                                    isDark
                                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/40'
                                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300'
                                }`}
                            >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{lang === 'id' ? 'Tes Chat Bot' : 'Test Chat'}</span>
                            </a>
                        )}
                        <button
                            type="button"
                            onClick={onOpenPairModal}
                            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors duration-150 shadow-sm cursor-pointer"
                        >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Ganti Nomor Bot' : 'Change Number'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={onOpenControlModal}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                            title="Buka Menu Kontrol Lengkap"
                        >
                            <span>{lang === 'id' ? 'Kontrol Layanan' : 'Control Panel'}</span>
                        </button>
                        <Link
                            href="/users?tab=wa-templates"
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer ${
                                isDark
                                    ? 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/40'
                                    : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-300'
                            }`}
                            title={lang === 'id' ? 'Kustomisasi seluruh format pesan WhatsApp' : 'Customize all WhatsApp message formats'}
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Kustomisasi Pesan WA' : 'Customize WA Messages'}</span>
                        </Link>
                    </div>
                </div>
            </div>

            <p className={`text-[11px] leading-relaxed border-t pt-3 relative z-10 flex items-start gap-2 ${isDark ? 'text-slate-400 border-slate-800' : 'text-slate-500 border-slate-200'}`}>
                <MessageSquare className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-70" />
                <span>
                    <strong>{lang === 'id' ? 'Pemberitahuan Otomatis ke Grup:' : 'Automatic Group Broadcast:'}</strong>{' '}
                    {lang === 'id'
                        ? 'Setiap kali nomor bot berhasil diganti, bot akan langsung mengirimkan pesan siaran resmi nomor baru ke seluruh grup WhatsApp departemen dan channel.'
                        : 'Whenever the bot number is changed, it automatically broadcasts an official announcement with the new number to all staff department groups and channel.'}
                </span>
            </p>
        </div>
    );
}
