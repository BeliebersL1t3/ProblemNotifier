import React from 'react';
import {
    Activity,
    MessageSquare,
    Inbox,
    FileSpreadsheet,
    CheckCircle2,
    AlertTriangle,
    XCircle,
} from 'lucide-react';

function formatRelativeSeconds(seconds, isEn) {
    if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
        return isEn ? 'Never run' : 'Belum pernah berjalan';
    }
    const s = Math.max(0, Math.round(Number(seconds)));
    if (s < 60) return isEn ? `${s}s ago` : `${s} detik lalu`;
    const m = Math.floor(s / 60);
    if (m < 60) return isEn ? `${m}m ago` : `${m} menit lalu`;
    const h = Math.floor(m / 60);
    return isEn ? `${h}h ago` : `${h} jam lalu`;
}

export function SystemHealthBar({ overview, googleReport, isDark, isEn }) {
    const scheduler = overview?.scheduler || { status: 'never_seen', seconds_ago: null };
    const outbox = overview?.wa_outbox || { pending: 0, failed: 0 };
    const wa = overview?.wa_groups || {
        bot_reachable: false,
        bot_connected: false,
        bot_phone: null,
        mapped_count: 0,
        total_departments: 0,
        unmapped_count: 0,
    };
    const gsSummary = googleReport?.summary || {
        editable: 0,
        total: 0,
        needs_attention: 0,
    };

    const schedHealthy = scheduler.status === 'healthy';
    const schedStale = scheduler.status === 'stale';
    const waReady = wa.bot_connected && wa.unmapped_count === 0;
    const outboxClean = Number(outbox.failed || 0) === 0;
    const sheetsReady = Boolean(googleReport) && Number(gsSummary.needs_attention || 0) === 0 && Number(gsSummary.total || 0) > 0;

    const cardTone = (state) => {
        if (state === 'ok') {
            return isDark ? 'border-emerald-500/35 bg-emerald-950/20' : 'border-emerald-200 bg-emerald-50/60';
        }
        if (state === 'warn') {
            return isDark ? 'border-amber-500/35 bg-amber-950/20' : 'border-amber-200 bg-amber-50/70';
        }
        return isDark ? 'border-rose-500/35 bg-rose-950/20' : 'border-rose-200 bg-rose-50/70';
    };

    const StatusIcon = ({ state }) => {
        if (state === 'ok') return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />;
        if (state === 'warn') return <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />;
        return <XCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />;
    };

    const schedState = schedHealthy ? 'ok' : schedStale ? 'warn' : 'warn';
    const waState = waReady ? 'ok' : wa.bot_connected ? 'warn' : 'bad';
    const outboxState = outboxClean ? (Number(outbox.pending || 0) > 0 ? 'warn' : 'ok') : 'bad';
    const sheetsState = !googleReport ? 'warn' : sheetsReady ? 'ok' : 'bad';

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Scheduler / Cron Heartbeat */}
            <div className={`rounded-2xl border p-3.5 space-y-1.5 liquid-glass-card ${cardTone(schedState)}`}>
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        <Activity className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Scheduler / Cron' : 'Cron / Scheduler'}</span>
                    </span>
                    <StatusIcon state={schedState} />
                </div>
                <div className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {schedHealthy
                        ? isEn ? 'Running' : 'Aktif'
                        : schedStale
                            ? isEn ? 'Delayed / Stale' : 'Terlambat'
                            : isEn ? 'No Heartbeat Yet' : 'Belum Terdeteksi'}
                </div>
                <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {scheduler.status === 'never_seen'
                        ? isEn
                            ? 'Ensure Linux cron / schedule:work is active.'
                            : 'Pastikan cron VPS / schedule:work berjalan.'
                        : `${isEn ? 'Last beat:' : 'Detak terakhir:'} ${formatRelativeSeconds(scheduler.seconds_ago, isEn)}`}
                </p>
            </div>

            {/* 2. WhatsApp Bot V2 & Group Mapping */}
            <div className={`rounded-2xl border p-3.5 space-y-1.5 liquid-glass-card ${cardTone(waState)}`}>
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                        <span>WhatsApp Bot V2</span>
                    </span>
                    <StatusIcon state={waState} />
                </div>
                <div className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {wa.bot_connected
                        ? isEn ? 'Connected' : 'Terhubung'
                        : wa.bot_reachable
                            ? isEn ? 'Waiting Scan' : 'Menunggu Scan'
                            : isEn ? 'Offline' : 'Offline'}
                </div>
                <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {wa.mapped_count}/{wa.total_departments}{' '}
                    {isEn ? 'dept groups mapped' : 'grup dept terpetakan'}
                    {wa.bot_phone ? ` • +${String(wa.bot_phone).replace(/\D/g, '')}` : ''}
                </p>
            </div>

            {/* 3. Pending WA Outbox */}
            <div className={`rounded-2xl border p-3.5 space-y-1.5 liquid-glass-card ${cardTone(outboxState)}`}>
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        <Inbox className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'WA Outbox Queue' : 'Antrean Kirim WA'}</span>
                    </span>
                    <StatusIcon state={outboxState} />
                </div>
                <div className={`text-sm font-bold tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {Number(outbox.pending || 0)} {isEn ? 'pending' : 'menunggu'}
                    {Number(outbox.failed || 0) > 0 && (
                        <span className="text-rose-500"> • {outbox.failed} {isEn ? 'failed' : 'gagal'}</span>
                    )}
                </div>
                <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {outboxClean
                        ? isEn
                            ? 'No permanently failed deliveries.'
                            : 'Tidak ada pesan WA gagal.'
                        : isEn
                            ? 'Some queued WA alerts failed.'
                            : 'Ada pesan antrean WA gagal dikirim.'}
                </p>
            </div>

            {/* 4. Google Sheets Editor Access */}
            <div className={`rounded-2xl border p-3.5 space-y-1.5 liquid-glass-card ${cardTone(sheetsState)}`}>
                <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                        <span>{isEn ? 'Google Sheets' : 'Google Sheets'}</span>
                    </span>
                    <StatusIcon state={sheetsState} />
                </div>
                <div className={`text-sm font-bold tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {googleReport
                        ? `${gsSummary.editable}/${gsSummary.total} ${isEn ? 'Editor' : 'Izin Editor'}`
                        : isEn ? 'Checking...' : 'Memeriksa...'}
                </div>
                <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {!googleReport
                        ? isEn ? 'Run permission check below.' : 'Jalankan cek izin di bawah.'
                        : Number(gsSummary.needs_attention || 0) > 0
                            ? isEn
                                ? `${gsSummary.needs_attention} sheet(s) need attention.`
                                : `${gsSummary.needs_attention} sheet perlu izin Editor.`
                            : isEn
                                ? 'All sheets ready for sync.'
                                : 'Semua sheet siap sync.'}
                </p>
            </div>
        </div>
    );
}

export default SystemHealthBar;
