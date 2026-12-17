import React from 'react';
import {
    CalendarClock,
    CheckCircle2,
    CloudUpload,
    MapPin,
    RefreshCw,
    Trash2,
    X,
} from 'lucide-react';
import { formatEtaDisplayWib } from '@/Components/CampusFix/EtaPickerField';

export default function OfflineOutboxModal({
    isDark,
    isEn,
    outboxTickets,
    isOnline,
    isSyncingOutbox,
    setShowOutboxModal,
    renderModalBufferOverlay,
    formatDeptDisplay,
    handleDeleteOutboxItem,
    handleManualSync,
}) {
    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
            <div className={`relative w-full max-w-lg border rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col liquid-glass-modal ${
                isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
            }`}>
                {renderModalBufferOverlay('outbox')}
                {/* Header */}
                <div className={`p-4 border-b flex items-center justify-between liquid-glass-subtle ${
                    isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                }`}>
                    <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center">
                            <CloudUpload className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Device Offline Queue (Outbox)' : 'Antrean Offline HP (Outbox)'}
                            </h3>
                            <p className="text-[11px] text-slate-400">
                                {outboxTickets.length} {isEn ? 'ticket(s) saved in device memory' : 'tiket tersimpan di memori perangkat'}
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={() => setShowOutboxModal(false)}
                        className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Outbox Content List */}
                <div className="p-4 overflow-y-auto space-y-3 flex-1">
                    {outboxTickets.length === 0 ? (
                        <div className="text-center py-8 text-slate-400">
                            <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 mb-2 opacity-80" />
                            <p className="font-bold text-xs">{isEn ? 'Queue Clean / Empty' : 'Antrean Bersih / Kosong'}</p>
                            <p className="text-[11px] mt-0.5 max-w-xs mx-auto">
                                {isEn
                                    ? 'All reports from this device have been sent to the Cloud server and synced to Google Sheets.'
                                    : 'Semua laporan dari HP ini telah berhasil dikirim ke server Cloud dan disinkronkan ke Google Sheets.'}
                            </p>
                        </div>
                    ) : (
                        outboxTickets.map((item) => (
                            <div
                                key={item.id}
                                className={`p-3 rounded-xl border flex gap-3 items-start justify-between transition-all ${
                                    isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200 shadow-xs'
                                }`}
                            >
                                {/* Photo thumbnail */}
                                <div className="w-14 h-14 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                                    {item.imagePreview ? (
                                        <img src={item.imagePreview} alt={isEn ? 'Photo' : 'Foto'} className="w-full h-full object-cover" />
                                    ) : (
                                        <img
                                            src="/logo.png"
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className="w-8 h-8 object-contain brightness-0 invert opacity-45 pointer-events-none"
                                        />
                                    )}
                                </div>

                                {/* Ticket Details */}
                                <div className="min-w-0 flex-1">
                                    <h4 className={`font-bold text-xs truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {item.title}
                                    </h4>
                                    <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 mt-0.5">
                                        <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                                        <span className="truncate">{item.location}</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                        {item.target_departments?.map((d) => (
                                            <span key={d} className="text-[9.5px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">
                                                {formatDeptDisplay(d)}
                                            </span>
                                        ))}
                                        <span className="text-[9.5px] text-slate-500 ml-auto">
                                            {new Date(item.createdAt).toLocaleTimeString(isEn ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                    </div>
                                    {item.estimated_completion_at && (
                                        <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                            <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                            <span>
                                                {isEn ? 'Target:' : 'Target:'}{' '}
                                                {formatEtaDisplayWib(item.estimated_completion_at, isEn, true)}
                                            </span>
                                        </div>
                                    )}
                                    {item.errorMessage && (
                                        <p className="text-[10px] text-rose-400 mt-1 bg-rose-950/40 px-2 py-0.5 rounded border border-rose-800/40 truncate">
                                            {isEn ? 'Failed:' : 'Gagal:'} {item.errorMessage}
                                        </p>
                                    )}
                                </div>

                                {/* Delete Action */}
                                <button
                                    type="button"
                                    onClick={() => handleDeleteOutboxItem(item.id)}
                                    className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
                                    title={isEn ? 'Cancel and delete this draft' : 'Batalkan dan hapus draf ini'}
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                            </div>
                        ))
                    )}
                </div>

                {/* Footer */}
                <div className={`p-3.5 border-t flex items-center justify-between gap-3 ${
                    isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                }`}>
                    <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                        <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                            {isOnline ? (isEn ? 'Online (Ready to Send)' : 'Online (Siap Kirim)') : (isEn ? 'Offline (Waiting for Signal)' : 'Offline (Menunggu Sinyal)')}
                        </span>
                    </div>
                    {outboxTickets.length > 0 && (
                        <button
                            type="button"
                            onClick={handleManualSync}
                            disabled={!isOnline || isSyncingOutbox}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                        >
                            {isSyncingOutbox ? (
                                <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>{isEn ? 'Sending...' : 'Mengirim...'}</span>
                                </>
                            ) : (
                                <>
                                    <CloudUpload className="w-3.5 h-3.5" />
                                    <span>{isEn ? `Send All (${outboxTickets.length})` : `Kirim Semua (${outboxTickets.length})`}</span>
                                </>
                            )}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
