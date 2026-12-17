import React from 'react';
import {
    AlertTriangle,
    Camera,
    CheckCircle2,
    Loader2,
    RotateCcw,
    Users,
    X,
} from 'lucide-react';

export default function ResolveReopenModals({
    isDark,
    isEn,
    actionBuffer,
    renderModalBufferOverlay,
    isSubmitting,
    formatDeptDisplay,
    getWorkersPoolForIssue,
    toggleListWorker,
    addCustomListWorker,
    renderWorkerChipsPicker,
    renderAddCollaboratorInput,
    getUnconfirmedSiblingDepts,
    showResolveModal,
    setShowResolveModal,
    resolveNote,
    setResolveNote,
    resolveImagePreview,
    setResolveImage,
    setResolvePreviewSafely,
    handleResolveImageChange,
    resolveWorkers,
    setResolveWorkers,
    resolveCustomWorker,
    setResolveCustomWorker,
    resolveConfirmMultiDept,
    setResolveConfirmMultiDept,
    handleResolveSubmit,
    showReopenModal,
    setShowReopenModal,
    reopenReason,
    setReopenReason,
    handleReopenSubmit,
}) {
    return (
        <>
            {/* MODAL 2: RESOLVE / TANDAI SELESAI */}
            {showResolveModal && (() => {
                const pool = getWorkersPoolForIssue(showResolveModal);
                const chipMap = new Map();
                [...pool, ...resolveWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'resolve' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('resolve')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                        {isEn ? 'Mark Issue Resolved' : 'Tandai Masalah Selesai'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showResolveModal.issue_code || showResolveModal.id} &bull; {showResolveModal.location} — {showResolveModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowResolveModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleResolveSubmit} className="space-y-3.5">
                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Resolution Description / Notes ' : 'Deskripsi / Catatan Penyelesaian '}
                                        <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                    </label>
                                    <textarea
                                        value={resolveNote}
                                        onChange={(e) => setResolveNote(e.target.value)}
                                        placeholder={isEn
                                            ? 'Explain the repair completed (e.g., Pipe seal replaced, tested with no leaks)'
                                            : 'Jelaskan tindakan perbaikan yang dilakukan (Contoh: Pipa telah diganti seal baru, sudah dites tidak bocor)'}
                                        rows={3}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1 flex items-center gap-1">
                                        <Camera className="w-3.5 h-3.5 text-emerald-400" />
                                        {isEn ? 'Resolution Proof Photo ' : 'Foto Bukti Selesai '}
                                        <span className="text-[10px] font-normal text-slate-400">
                                            {isEn ? '(Optional — please attach whenever possible per SOP)' : '(Opsional — sebisa mungkin dilampirkan sesuai SOP)'}
                                        </span>
                                    </label>
                                    {resolveImagePreview ? (
                                        <div className="relative rounded-lg overflow-hidden border border-slate-700 max-h-36 bg-black/40 flex items-center justify-center">
                                            <img src={resolveImagePreview} alt="Preview" className="max-h-36 object-contain" />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setResolveImage(null);
                                                    setResolvePreviewSafely(null);
                                                }}
                                                className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ) : (
                                        <label className="flex items-center justify-center gap-2 p-3 border border-dashed border-slate-700 hover:border-slate-600 rounded-lg cursor-pointer bg-slate-800/40 text-xs text-slate-300">
                                            <Camera className="w-4 h-4 text-slate-400" />
                                            <span>{isEn ? 'Take Repair Proof Photo (Optional)' : 'Ambil Foto Hasil Perbaikan (Opsional)'}</span>
                                            <input
                                                type="file"
                                                accept="image/*"
                                                onChange={handleResolveImageChange}
                                                className="hidden"
                                            />
                                        </label>
                                    )}
                                </div>

                                {/* Tim Penyelesai / Kontributor Final */}
                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center gap-1.5">
                                        <Users className="w-3.5 h-3.5 text-emerald-400" />
                                        {isEn ? 'Resolved By / Final Contributors *' : 'Tim yang Menyelesaikan / Berkontribusi Akhir *'}
                                    </label>
                                    {Array.isArray(showResolveModal.contributors) && showResolveModal.contributors.length > 0 && (
                                        <p className="text-[10px] text-emerald-300/80">
                                            {isEn ? 'Previously recorded contributors:' : 'Kontributor tercatat sebelumnya:'}{' '}
                                            <span className="font-semibold">{showResolveModal.contributors.join(', ')}</span>{' '}
                                            {isEn ? '(retained cumulatively for evaluation).' : '(akan tetap terakumulasi untuk evaluasi).'}
                                        </p>
                                    )}
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: resolveWorkers,
                                        onToggle: (workerName) => toggleListWorker(setResolveWorkers, workerName),
                                        primaryDepts: showResolveModal?.target_departments || [],
                                        activeClass: 'bg-emerald-600 text-white border-emerald-500 shadow-xs',
                                        focusBorderClass: 'focus:border-emerald-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: resolveCustomWorker,
                                        setValue: setResolveCustomWorker,
                                        selectedList: resolveWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setResolveCustomWorker, resolveWorkers, setResolveWorkers),
                                        focusBorderClass: 'focus:border-emerald-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                </div>

                                {(() => {
                                    const siblings = getUnconfirmedSiblingDepts(showResolveModal);
                                    if (siblings.length === 0) return null;
                                    return (
                                        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-2 text-[11px] text-amber-200">
                                            <div className="flex items-start gap-2">
                                                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                                <p className="leading-snug">
                                                    {isEn
                                                        ? <>Shared ticket: <strong>{siblings.map(formatDeptDisplay).join(', ')}</strong> still shows unconfirmed ACC. Closing marks this ticket Resolved for all assigned departments.</>
                                                        : <>Tiket lintas departemen: <strong>{siblings.map(formatDeptDisplay).join(', ')}</strong> belum ACC. Menutup tiket akan menandainya Selesai untuk semua departemen.</>}
                                                </p>
                                            </div>
                                            <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-amber-100">
                                                <input
                                                    type="checkbox"
                                                    checked={resolveConfirmMultiDept}
                                                    onChange={(e) => setResolveConfirmMultiDept(e.target.checked)}
                                                    className="w-4 h-4 rounded bg-slate-800 border-amber-500/60 text-amber-500 focus:ring-amber-500 cursor-pointer"
                                                />
                                                <span>
                                                    {isEn
                                                        ? 'I confirm all assigned departments have finished their work'
                                                        : 'Saya konfirmasi seluruh departemen terkait sudah menyelesaikan tugasnya'}
                                                </span>
                                            </label>
                                        </div>
                                    );
                                })()}

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowResolveModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || (getUnconfirmedSiblingDepts(showResolveModal).length > 0 && !resolveConfirmMultiDept)}
                                        className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isEn ? 'Confirm Resolved' : 'Konfirmasi Selesai')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2F: REOPEN RESOLVED TICKET (ADMIN / HOD ONLY) */}
            {showReopenModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                        actionBuffer?.target === 'reopen' ? 'overflow-hidden' : 'overflow-y-auto'
                    } liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('reopen')}
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                    <RotateCcw className="w-4 h-4 text-amber-400" />
                                    {isEn ? 'Reopen Resolved Ticket' : 'Buka Kembali Tiket Selesai'}
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    #{showReopenModal.issue_code || showReopenModal.id} &bull; {showReopenModal.title}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowReopenModal(null)}
                                className="text-slate-400 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleReopenSubmit} className="space-y-3.5">
                            <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                                {isEn ? (
                                    <>Prior completion info will be archived in <strong>reopen_history</strong>, logged to the Audit Trail, and the ticket returns to <strong>Open</strong>.</>
                                ) : (
                                    <>Riwayat penyelesaian sebelumnya akan diarsipkan, dicatat ke <strong>Audit Trail</strong>, dan tiket dikembalikan ke antrean <strong>Open</strong>.</>
                                )}
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <label className="block text-xs font-bold text-slate-200">
                                        {isEn ? 'Reason for Reopening ' : 'Alasan Membuka Kembali '}
                                        <span className="text-rose-400">{isEn ? '* (Min 5 chars)' : '* (Min 5 karakter)'}</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold ${reopenReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'}`}>
                                        {reopenReason.trim().length}/5
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Issue recurred', 'Closed prematurely', 'Incomplete repair']
                                        : ['Masalah kambuh lagi', 'Ditutup terlalu cepat', 'Perbaikan belum tuntas']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setReopenReason(preset)}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                reopenReason.trim() === preset
                                                    ? 'bg-amber-600/30 border-amber-400/60 text-amber-200'
                                                    : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    rows={3}
                                    value={reopenReason}
                                    onChange={(e) => setReopenReason(e.target.value)}
                                    placeholder={isEn ? 'Explain why this ticket needs to be reopened...' : 'Jelaskan mengapa tiket ini harus dibuka kembali...'}
                                    className="w-full rounded-xl bg-slate-900/80 border border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 px-3 py-2 text-xs text-white placeholder-slate-500"
                                    required
                                />
                            </div>

                            <div className="pt-1 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowReopenModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || reopenReason.trim().length < 5}
                                    className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{isSubmitting ? (isEn ? 'Reopening...' : 'Memproses...') : (isEn ? 'Confirm Reopen' : 'Konfirmasi Reopen')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
