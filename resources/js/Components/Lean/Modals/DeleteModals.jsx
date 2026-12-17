import React from 'react';
import {
    AlertTriangle,
    Loader2,
    Send,
    Trash2,
    X,
    XCircle,
} from 'lucide-react';

export default function DeleteModals({
    isDark,
    isEn,
    issueToDelete,
    closeDeleteModal,
    isDeleting,
    deleteReason,
    setDeleteReason,
    handleDeleteConfirm,
    renderModalBufferOverlay,
    currentUser,
    myName,
    myDept,
    formatDeptDisplay,
    showRequestDeleteModal,
    setShowRequestDeleteModal,
    isRequestingDelete,
    requestDeleteReason,
    setRequestDeleteReason,
    handleRequestDeleteSubmit,
    showRejectDeleteModal,
    setShowRejectDeleteModal,
    isRejectingDelete,
    rejectDeleteReason,
    setRejectDeleteReason,
    handleRejectDeleteSubmit,
}) {
    return (
        <>
            {/* MODAL: DELETE / SOFT DELETE ISSUE */}
            {issueToDelete && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('delete')}
                        <div className="p-4 border-b border-slate-800 bg-rose-950/30 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold">
                                    <Trash2 className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-sm text-white">{isEn ? 'Delete Ticket' : 'Hapus Tiket'} #{issueToDelete.issue_code || ('LEAN-' + issueToDelete.id)}</h3>
                                    <p className="text-[11px] text-slate-400">{isEn ? 'Soft Delete & Spreadsheet Sync' : 'Soft Delete & Sinkronisasi Spreadsheet'}</p>
                                </div>
                            </div>
                            <button
                                onClick={closeDeleteModal}
                                disabled={isDeleting}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="p-3 bg-slate-800/80 border border-slate-700 rounded-xl space-y-1">
                                <div className="text-xs font-bold text-white line-clamp-2">{issueToDelete.title}</div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className="text-slate-300">{issueToDelete.location}</strong></span>
                                    <span>•</span>
                                    <span>{isEn ? 'Reporter:' : 'Pelapor:'} <strong className="text-slate-300">{issueToDelete.reporter_name}</strong></span>
                                </div>
                            </div>

                            <div className="p-3 bg-amber-950/30 border border-amber-500/30 rounded-xl text-xs space-y-1 text-amber-200/90 leading-relaxed">
                                <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    {isEn ? 'Data Integrity Policy:' : 'Kebijakan Integritas Data:'}
                                </p>
                                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-200/80">
                                    {isEn ? (
                                        <li>Your name, deletion reason &amp; timestamp will be logged in the Audit Trail.</li>
                                    ) : (
                                        <li>Nama Anda, alasan penghapusan &amp; waktu akan dicatat di Audit Trail.</li>
                                    )}
                                </ul>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-delete-reason" className="block text-xs font-semibold text-slate-200">
                                        {isEn ? 'Deletion Reason (Required):' : 'Alasan Penghapusan (Wajib Diisi):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold ${
                                        deleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {deleteReason.trim().length}/5 {isEn ? 'min' : 'min.'}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Duplicate report', 'Wrong / test entry', 'Resolved outside system']
                                        : ['Laporan duplikat', 'Salah input / uji coba', 'Selesai di luar sistem']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setDeleteReason(preset)}
                                            disabled={isDeleting}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                deleteReason.trim() === preset
                                                    ? 'bg-rose-600/30 border-rose-400/60 text-rose-200'
                                                    : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-delete-reason"
                                    rows={2}
                                    value={deleteReason}
                                    onChange={(e) => setDeleteReason(e.target.value)}
                                    disabled={isDeleting}
                                    placeholder={isEn
                                        ? 'Explain why this ticket should be archived (min 5 chars)...'
                                        : 'Jelaskan alasan tiket ini dihapus (minimal 5 karakter)...'}
                                    className="w-full rounded-xl bg-slate-900/80 border border-slate-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500 px-3 py-2 text-xs text-white placeholder-slate-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                                    {isEn ? 'Deleted By Authenticated Account:' : 'Dihapus Oleh Akun Terautentikasi:'}
                                </label>
                                <div className="w-full bg-slate-800/70 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 text-xs font-semibold flex items-center justify-between gap-2">
                                    <span className="truncate">{currentUser?.staff_name || myName}</span>
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 shrink-0">
                                        {currentUser?.is_admin ? 'Admin' : formatDeptDisplay(myDept)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={closeDeleteModal}
                                disabled={isDeleting}
                                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={isDeleting || deleteReason.trim().length < 5}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            >
                                <Trash2 className={`w-3.5 h-3.5 ${isDeleting ? 'animate-spin' : ''}`} />
                                <span>{isDeleting ? (isEn ? 'Deleting...' : 'Menghapus...') : (isEn ? 'Delete Ticket' : 'Hapus Tiket')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: REQUEST DELETE TO ADMIN */}
            {showRequestDeleteModal && (
                <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        <div className="p-4 border-b border-slate-800 bg-amber-950/30 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold">
                                    <Send className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? 'Request Admin Delete' : 'Ajukan Hapus ke Admin'} #{showRequestDeleteModal.issue_code || ('LEAN-' + showRequestDeleteModal.id)}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Sends direct WhatsApp alert & dashboard notification to Admin' : 'Kirim notifikasi WhatsApp langsung & dashboard ke Admin'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRequestDeleteModal(null)}
                                disabled={isRequestingDelete}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRequestDeleteSubmit} className="p-5 space-y-4">
                            <div className={`p-3 border rounded-xl space-y-1 ${
                                isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'
                            }`}>
                                <div className={`text-xs font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showRequestDeleteModal.title}
                                </div>
                                <div className={`text-[11px] flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{showRequestDeleteModal.location}</strong></span>
                                    <span>&bull;</span>
                                    <span>{isEn ? 'Status:' : 'Status:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{String(showRequestDeleteModal.status || 'open').toUpperCase()}</strong></span>
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-request-delete-reason" className={`block text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                        {isEn ? 'Deletion Request Reason (Required):' : 'Alasan Pengajuan Hapus (Wajib):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold tabular-nums ${
                                        requestDeleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {requestDeleteReason.trim().length}/500 ({isEn ? 'min 5' : 'min. 5'})
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Duplicate report', 'Wrong title / department', 'Wrong entry / test', 'No longer needed']
                                        : ['Laporan duplikat', 'Salah judul / departemen', 'Salah input / uji coba', 'Tidak jadi dilaporkan']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setRequestDeleteReason(preset)}
                                            disabled={isRequestingDelete}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                requestDeleteReason.trim() === preset
                                                    ? 'bg-rose-600/30 border-rose-400/60 text-rose-200'
                                                    : isDark
                                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-request-delete-reason"
                                    rows={3}
                                    maxLength={500}
                                    value={requestDeleteReason}
                                    onChange={(e) => setRequestDeleteReason(e.target.value)}
                                    disabled={isRequestingDelete}
                                    placeholder={isEn
                                        ? 'Explain why Admin should delete this ticket (min 5 chars)...'
                                        : 'Jelaskan mengapa Admin perlu menghapus tiket ini (minimal 5 karakter)...'}
                                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:border-rose-500 ${
                                        isDark
                                            ? 'bg-slate-900/80 border-slate-700 text-white placeholder-slate-500'
                                            : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                            </div>

                            <div className="pt-1 flex items-center justify-end gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setShowRequestDeleteModal(null)}
                                    disabled={isRequestingDelete}
                                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isRequestingDelete || requestDeleteReason.trim().length < 5}
                                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                                >
                                    {isRequestingDelete ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isRequestingDelete ? (isEn ? 'Sending...' : 'Mengirim...') : (isEn ? 'Send Request' : 'Kirim Pengajuan')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: REJECT DELETE REQUEST (ADMIN ONLY) */}
            {showRejectDeleteModal && (
                <div className="fixed inset-0 z-[66] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        <div className="p-4 border-b border-slate-800 bg-amber-950/35 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
                                    <XCircle className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? 'Reject Deletion Request' : 'Tolak Permintaan Hapus'} #{showRejectDeleteModal.issue_code || ('LEAN-' + showRejectDeleteModal.id)}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Notifies requester via WhatsApp, Web Push & Dashboard' : 'Memberi tahu pemohon lewat WhatsApp, Web Push & Dashboard'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRejectDeleteModal(null)}
                                disabled={isRejectingDelete}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRejectDeleteSubmit} className="p-5 space-y-4">
                            <div className={`p-3 border rounded-xl space-y-1 ${
                                isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'
                            }`}>
                                <div className={`text-xs font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showRejectDeleteModal.title}
                                </div>
                                <div className={`text-[11px] flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{showRejectDeleteModal.location}</strong></span>
                                    <span>&bull;</span>
                                    <span>{isEn ? 'Status:' : 'Status:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{String(showRejectDeleteModal.status || 'open').toUpperCase()}</strong></span>
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-reject-delete-reason" className={`block text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                        {isEn ? 'Rejection Reason (Required):' : 'Alasan Penolakan (Wajib):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold tabular-nums ${
                                        rejectDeleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {rejectDeleteReason.trim().length}/500 ({isEn ? 'min 5' : 'min. 5'})
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Valid ticket / needs work', 'Not a duplicate report', 'Reason unclear — please clarify', 'Already being handled']
                                        : ['Tiket masih valid / perlu dikerjakan', 'Bukan laporan duplikat', 'Alasan kurang jelas — mohon lengkapi', 'Sudah dalam proses penanganan']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setRejectDeleteReason(preset)}
                                            disabled={isRejectingDelete}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                rejectDeleteReason.trim() === preset
                                                    ? 'bg-amber-600/30 border-amber-400/60 text-amber-200'
                                                    : isDark
                                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-reject-delete-reason"
                                    rows={3}
                                    maxLength={500}
                                    value={rejectDeleteReason}
                                    onChange={(e) => setRejectDeleteReason(e.target.value)}
                                    disabled={isRejectingDelete}
                                    placeholder={isEn
                                        ? 'Explain why this deletion request is rejected (min 5 chars)...'
                                        : 'Jelaskan alasan penolakan permintaan hapus ini (minimal 5 karakter)...'}
                                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:border-amber-500 ${
                                        isDark
                                            ? 'bg-slate-900/80 border-slate-700 text-white placeholder-slate-500'
                                            : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                            </div>

                            <div className="pt-1 flex items-center justify-end gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setShowRejectDeleteModal(null)}
                                    disabled={isRejectingDelete}
                                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isRejectingDelete || rejectDeleteReason.trim().length < 5}
                                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-md shadow-amber-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                                >
                                    {isRejectingDelete ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isRejectingDelete ? (isEn ? 'Rejecting...' : 'Menolak...') : (isEn ? 'Reject Request' : 'Tolak Permintaan')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
