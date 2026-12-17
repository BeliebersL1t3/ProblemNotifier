import React from 'react';
import {
    ArrowRightLeft,
    Loader2,
    X,
    XCircle,
} from 'lucide-react';
import { normalizeDepartment } from '@/constants/staff';

export default function TransferModals({
    isDark,
    isEn,
    departments,
    renderModalBufferOverlay,
    isSubmitting,
    formatDeptDisplay,
    showTransferModal,
    setShowTransferModal,
    transferTargetDept,
    setTransferTargetDept,
    transferReason,
    setTransferReason,
    handleTransferSubmit,
    showRejectTransferModal,
    setShowRejectTransferModal,
    rejectTransferReason,
    setRejectTransferReason,
    handleRejectTransferSubmit,
}) {
    return (
        <>
            {/* MODAL 2E: ALIHKAN KE DEPARTEMEN LAIN */}
            {showTransferModal && (() => {
                const currentTargets = (showTransferModal.target_departments || []).map((d) =>
                    normalizeDepartment(d).toLowerCase()
                );
                const availableDepts = (departments || []).filter((d) =>
                    currentTargets.length !== 1 || normalizeDepartment(d).toLowerCase() !== currentTargets[0]
                );

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 overflow-hidden liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('transfer')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <ArrowRightLeft className="w-4 h-4 text-indigo-400" />
                                        {isEn ? 'Transfer to Another Department' : 'Alihkan ke Departemen Lain'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showTransferModal.issue_code || showTransferModal.id} &bull; {isEn ? 'From' : 'Dari'} {(showTransferModal.target_departments || []).map(formatDeptDisplay).join(', ')}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowTransferModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleTransferSubmit} className="space-y-3.5">
                                <div className="p-2.5 rounded-lg bg-indigo-950/30 border border-indigo-500/30 text-[11px] text-indigo-200 leading-relaxed">
                                    {isEn ? (
                                        <>The issue will return to <strong>Open</strong> status for the new target department, current active team and ETA target will be cleared while contributor history remains preserved, and the reporter will be notified via WA.</>
                                    ) : (
                                        <>Isu akan dikembalikan ke status <strong>Open</strong> untuk departemen tujuan baru, tim aktif &amp; target waktu selesai saat ini dikosongkan, riwayat kontributor tetap aman, dan pelapor dikabari via WA.</>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'New Target Department ' : 'Departemen Tujuan Baru '}<span className="text-rose-400">*</span>
                                    </label>
                                    <select
                                        value={transferTargetDept}
                                        onChange={(e) => setTransferTargetDept(e.target.value)}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                    >
                                        {availableDepts.map((dept) => (
                                            <option key={dept} value={dept}>{formatDeptDisplay(dept)}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Transfer Reason ' : 'Alasan Pengalihan '}
                                        <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                    </label>
                                    <textarea
                                        value={transferReason}
                                        onChange={(e) => setTransferReason(e.target.value)}
                                        placeholder={isEn
                                            ? 'Example: After on-site inspection, the issue is on the Wi-Fi Access Point network managed by the IT team.'
                                            : 'Contoh: Setelah dicek di lokasi, kendala berada pada jaringan Wi-Fi Access Point yang menjadi wewenang tim IT.'}
                                        rows={3}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                                    />
                                </div>

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowTransferModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting}
                                        className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Submitting...' : 'Mengajukan...')
                                                : (isEn ? 'Request Transfer (ACC)' : 'Ajukan Pengalihan (ACC)')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL: TOLAK PENGALIHAN DEPARTEMEN */}
            {showRejectTransferModal && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
                    <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 shadow-2xl overflow-hidden animate-in zoom-in-95">
                        {renderModalBufferOverlay('acc')}
                        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
                            <div>
                                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                                    <XCircle className="w-4 h-4 text-rose-400" />
                                    {isEn ? 'Reject Department Transfer' : 'Tolak Pengalihan Departemen'}
                                </h3>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                    #{showRejectTransferModal.issue_code || showRejectTransferModal.id} &bull;{' '}
                                    {formatDeptDisplay(showRejectTransferModal.pending_transfer?.from_department)} ➔{' '}
                                    {formatDeptDisplay(showRejectTransferModal.pending_transfer?.to_department)}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRejectTransferModal(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRejectTransferSubmit} className="p-4 space-y-3">
                            <p className="text-[11px] text-slate-300 leading-relaxed">
                                {isEn
                                    ? 'Please explain why your department is rejecting this transfer. The ticket will stay active with the source department and be logged as [DITOLAK] in Google Sheets.'
                                    : 'Berikan alasan mengapa departemen Anda menolak pengalihan ini. Tiket akan tetap aktif di departemen asal dan dicatat dengan label [DITOLAK] merah di Google Sheets.'}
                            </p>
                            <div>
                                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                    {isEn ? 'Rejection Reason' : 'Alasan Penolakan'} <span className="text-rose-400">*</span>
                                </label>
                                <textarea
                                    value={rejectTransferReason}
                                    onChange={(e) => setRejectTransferReason(e.target.value)}
                                    placeholder={isEn
                                        ? 'Example: This leak originates from the main plumbing line (Engineer responsibility), not Housekeeping.'
                                        : 'Contoh: Kerusakan berasal dari jalur pipa utama yang menjadi wewenang tim Engineer, bukan departemen kami.'}
                                    rows={3}
                                    required
                                    minLength={3}
                                    className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                                />
                            </div>
                            <div className="pt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowRejectTransferModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || rejectTransferReason.trim().length < 3}
                                    className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{isEn ? 'Confirm Rejection' : 'Konfirmasi Tolak'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
