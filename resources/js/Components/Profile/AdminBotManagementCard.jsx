import React from 'react';
import { MessageSquare, Phone, ExternalLink, KeyRound } from 'lucide-react';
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
            className="rounded-2xl border-2 p-6 sm:p-8 shadow-lg space-y-5 relative overflow-hidden liquid-glass-card liquid-glass-tint-emerald"
        >
            <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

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
                            <h2 className={`text-base sm:text-lg font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {lang === 'id' ? 'Pengelolaan Nomor WhatsApp Bot Resmi' : 'Official WhatsApp Bot Number & System'}
                            </h2>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    isDark
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                        : 'bg-amber-100 text-amber-800 border-amber-300'
                                }`}
                            >
                                ADMIN ONLY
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
                    className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 shadow-xs ${
                        adminBotStatus?.connected
                            ? (isDark
                                ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-700')
                            : (isDark
                                ? 'bg-rose-950/60 border-rose-500/50 text-rose-300 animate-pulse'
                                : 'bg-rose-50 border-rose-300 text-rose-700 animate-pulse')
                    }`}
                >
                    <span className={`w-2 h-2 rounded-full ${adminBotStatus?.connected ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                    <span>{adminBotStatus?.connected ? `Online (+${adminBotStatus.phone || 'Active'})` : 'Bot Terputus / Perlu Ditautkan'}</span>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative z-10">
                <div className="p-3.5 rounded-xl border space-y-1 liquid-glass-subtle">
                    <span className={`text-[11px] font-semibold flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <Phone className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                        <span>{lang === 'id' ? 'Nomor Bot Saat Ini' : 'Current Bot Number'}</span>
                    </span>
                    <span className={`text-base font-mono font-extrabold block ${isDark ? 'text-white' : 'text-slate-900'}`}>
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
                                className={`flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all shadow-xs ${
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
                            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-all shadow-md cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
                        >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Ganti Nomor Bot' : 'Change Number'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={onOpenControlModal}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                            }`}
                            title="Buka Menu Kontrol Lengkap"
                        >
                            <span>{lang === 'id' ? 'Kontrol Layanan' : 'Control Panel'}</span>
                        </button>
                    </div>
                </div>
            </div>

            <p className={`text-[11px] leading-relaxed border-t pt-3 relative z-10 ${isDark ? 'text-slate-400 border-slate-800' : 'text-slate-500 border-slate-200'}`}>
                📢 <strong>{lang === 'id' ? 'Pemberitahuan Otomatis ke Grup:' : 'Automatic Group Broadcast:'}</strong>{' '}
                {lang === 'id'
                    ? 'Setiap kali nomor bot berhasil diganti, bot akan langsung mengirimkan pesan siaran resmi nomor baru ke seluruh grup WhatsApp departemen dan channel.'
                    : 'Whenever the bot number is changed, it automatically broadcasts an official announcement with the new number to all staff department groups and channel.'}
            </p>
        </div>
    );
}
