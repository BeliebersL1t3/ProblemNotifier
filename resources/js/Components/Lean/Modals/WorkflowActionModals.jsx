import React from 'react';
import {
    Loader2,
    MessageSquare,
    PauseCircle,
    Play,
    Users,
    X,
} from 'lucide-react';

export default function WorkflowActionModals({
    isDark,
    isEn,
    actionBuffer,
    renderModalBufferOverlay,
    isSubmitting,
    getWorkersPoolForIssue,
    toggleListWorker,
    addCustomListWorker,
    renderWorkerChipsPicker,
    renderAddCollaboratorInput,
    showClaimModal,
    setShowClaimModal,
    claimWorkers,
    setClaimWorkers,
    claimCustomWorker,
    setClaimCustomWorker,
    claimNote,
    setClaimNote,
    claimNotifyReporter,
    setClaimNotifyReporter,
    handleClaimSubmit,
    showProgressModal,
    setShowProgressModal,
    progressWorkers,
    setProgressWorkers,
    progressCustomWorker,
    setProgressCustomWorker,
    progressComment,
    setProgressComment,
    progressNotifyReporter,
    setProgressNotifyReporter,
    handleProgressSubmit,
    showPendingModal,
    setShowPendingModal,
    pendingReason,
    setPendingReason,
    handlePendingSubmit,
}) {
    return (
        <>
            {/* MODAL 2B: CLAIM / MULAI KERJAKAN */}
            {showClaimModal && (() => {
                const pool = getWorkersPoolForIssue(showClaimModal);
                const chipMap = new Map();
                [...pool, ...claimWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());
                const isResuming = showClaimModal.status === 'pending';

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'claim' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('claim')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <Play className={`w-4 h-4 ${isResuming ? 'text-sky-400' : 'text-amber-400'}`} />
                                        {isResuming
                                            ? (isEn ? 'Resume to In Progress' : 'Lanjutkan ke Progress')
                                            : (isEn ? 'Start Working (Claim)' : 'Mulai Kerjakan Isu (Claim)')}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showClaimModal.issue_code || showClaimModal.id} &bull; {showClaimModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowClaimModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleClaimSubmit} className="space-y-3.5">
                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center gap-1.5">
                                        <Users className={`w-3.5 h-3.5 ${isResuming ? 'text-sky-400' : 'text-amber-400'}`} />
                                        {isEn ? 'Select Assigned Worker(s) * (Multiple allowed)' : 'Pilih Pekerja yang Mengerjakan * (Bisa lebih dari 1)'}
                                    </label>
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: claimWorkers,
                                        onToggle: (workerName) => toggleListWorker(setClaimWorkers, workerName),
                                        primaryDepts: showClaimModal?.target_departments || [],
                                        activeClass: isResuming
                                            ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                                            : 'bg-amber-600 text-white border-amber-500 shadow-xs',
                                        focusBorderClass: isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: claimCustomWorker,
                                        setValue: setClaimCustomWorker,
                                        selectedList: claimWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setClaimCustomWorker, claimWorkers, setClaimWorkers),
                                        focusBorderClass: isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                    {claimWorkers.length > 0 && (
                                        <p className={`text-[11px] ${isResuming ? 'text-sky-300' : 'text-amber-300'}`}>
                                            {isEn ? 'Selected' : 'Terpilih'} ({claimWorkers.length}): <strong className="text-white">{claimWorkers.join(', ')}</strong>
                                        </p>
                                    )}
                                </div>

                                <div>
                                    {isResuming && showClaimModal.pending_reason && (
                                        <div className="mb-2 p-2.5 rounded-lg bg-orange-950/40 border border-orange-500/40 text-[11px] text-orange-200">
                                            <span className="font-bold block text-orange-300">
                                                {isEn ? 'Active Pending Reason:' : 'Alasan Pending Saat Ini:'}
                                            </span>
                                            <span>{showClaimModal.pending_reason}</span>
                                        </div>
                                    )}
                                    <label className="block text-xs font-bold text-slate-300 mb-1">
                                        {isResuming
                                            ? (isEn ? 'Reason Pending Closed (Close Pending) *' : 'Alasan Pending Selesai (Close Pending) *')
                                            : (isEn ? 'Initial Work Note (Optional)' : 'Catatan Awal Pengerjaan (Opsional)')}
                                    </label>
                                    <textarea
                                        value={claimNote}
                                        onChange={(e) => setClaimNote(e.target.value)}
                                        required={isResuming}
                                        placeholder={isResuming
                                            ? (isEn ? 'Example: Spare parts arrived from Batam, ready to install' : 'Contoh: Sparepart sudah tiba dari Batam, siap dipasang di lokasi')
                                            : (isEn ? 'Example: Team bringing tools to the location now' : 'Contoh: Tim membawa peralatan menuju lokasi sekarang')}
                                        rows={2}
                                        className={`w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none ${isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500'}`}
                                    />
                                </div>

                                {isResuming && (
                                    <label className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 flex items-start gap-2.5 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={claimNotifyReporter}
                                            onChange={(e) => setClaimNotifyReporter(e.target.checked)}
                                            className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-700 border-slate-600 focus:ring-emerald-500 cursor-pointer"
                                        />
                                        <div>
                                            <span className="text-xs font-bold text-emerald-300 block">
                                                {isEn ? 'Send this progress update to reporter WhatsApp' : 'Kirim info progress ini ke WhatsApp pelapor'}
                                            </span>
                                            <span className="text-[10px] text-slate-400">
                                                {showClaimModal.reporter_phone
                                                    ? (isEn
                                                        ? `Auto-sent to ${showClaimModal.reporter_name} (${showClaimModal.reporter_phone}).`
                                                        : `Dikirim otomatis ke ${showClaimModal.reporter_name} (${showClaimModal.reporter_phone}).`)
                                                    : (isEn
                                                        ? 'Enabled by default (reporter WA number not recorded on this ticket yet).'
                                                        : 'Aktif secara default (No. WA pelapor belum tercatat di tiket ini).')}
                                            </span>
                                        </div>
                                    </label>
                                )}

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowClaimModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || claimWorkers.length === 0 || (isResuming && !claimNote.trim())}
                                        className={`flex-1 py-2 rounded-lg ${
                                            isResuming
                                                ? 'bg-sky-600 hover:bg-sky-500'
                                                : 'bg-amber-600 hover:bg-amber-500'
                                        } disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5`}
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isResuming
                                                    ? (isEn ? 'Resume Progress' : 'Lanjutkan Progress')
                                                    : (isEn ? 'Start Working' : 'Mulai Kerjakan'))}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2C: UPDATE PROGRESS & TIM */}
            {showProgressModal && (() => {
                const pool = getWorkersPoolForIssue(showProgressModal);
                const chipMap = new Map();
                [...pool, ...progressWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'progress' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('progress')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <MessageSquare className="w-4 h-4 text-sky-400" />
                                        {isEn ? 'Update Progress & Assigned Team' : 'Update Progress & Tim Pelaksana'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showProgressModal.issue_code || showProgressModal.id} &bull; {showProgressModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowProgressModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleProgressSubmit} className="space-y-3.5">
                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Work Progress Comment' : 'Komentar Perkembangan Pekerjaan'}
                                    </label>
                                    <textarea
                                        value={progressComment}
                                        onChange={(e) => setProgressComment(e.target.value)}
                                        placeholder={isEn
                                            ? 'Example: Pipe line disassembled, waiting for adhesive to cure and elbow replacement...'
                                            : 'Contoh: Jalur pipa sudah dibongkar, menunggu pengeringan lem dan penggantian elbow...'}
                                        rows={3}
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                                    />
                                </div>

                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center justify-between">
                                        <span className="flex items-center gap-1.5">
                                            <Users className="w-3.5 h-3.5 text-sky-400" />
                                            {isEn ? 'Active Workers Now (Add / Remove)' : 'Pekerja Aktif Sekarang (Tambah / Kurangi)'}
                                        </span>
                                        <span className="text-[10px] font-normal text-slate-400">
                                            {isEn ? 'Min. 1 worker' : 'Min. 1 pekerja'}
                                        </span>
                                    </label>
                                    <p className="text-[10px] text-slate-400 leading-snug">
                                        {isEn
                                            ? 'Click a name to add or remove from the active team. Removed workers remain recorded in contributor evaluation data.'
                                            : 'Klik nama untuk menambah atau mengeluarkan dari tim aktif. Pekerja yang dikurangi tetap tersimpan dalam data kontributor evaluasi.'}
                                    </p>
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: progressWorkers,
                                        onToggle: (workerName) => toggleListWorker(setProgressWorkers, workerName),
                                        primaryDepts: showProgressModal?.target_departments || [],
                                        activeClass: 'bg-sky-600 text-white border-sky-500 shadow-xs',
                                        focusBorderClass: 'focus:border-sky-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: progressCustomWorker,
                                        setValue: setProgressCustomWorker,
                                        selectedList: progressWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setProgressCustomWorker, progressWorkers, setProgressWorkers),
                                        focusBorderClass: 'focus:border-sky-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                </div>

                                {/* WA Notify Toggle (Checked by default) */}
                                <label className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 flex items-start gap-2.5 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={progressNotifyReporter}
                                        onChange={(e) => setProgressNotifyReporter(e.target.checked)}
                                        className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-700 border-slate-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                    <div>
                                        <span className="text-xs font-bold text-emerald-300 block">
                                            {isEn ? 'Send this progress update to reporter WhatsApp' : 'Kirim info progress ini ke WhatsApp pelapor'}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                            {showProgressModal.reporter_phone
                                                ? (isEn
                                                    ? `Auto-sent to ${showProgressModal.reporter_name} (${showProgressModal.reporter_phone}).`
                                                    : `Dikirim otomatis ke ${showProgressModal.reporter_name} (${showProgressModal.reporter_phone}).`)
                                                : (isEn
                                                    ? 'Enabled by default (reporter WA number not recorded on this ticket yet).'
                                                    : 'Aktif secara default (No. WA pelapor belum tercatat di tiket ini).')}
                                        </span>
                                    </div>
                                </label>

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowProgressModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || progressWorkers.length === 0}
                                        className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isEn ? 'Save Update' : 'Simpan Update')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2D: PENDING / TUNDA */}
            {showPendingModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                        actionBuffer?.target === 'pending' ? 'overflow-hidden' : 'overflow-y-auto'
                    } liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('pending')}
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                    <PauseCircle className="w-4 h-4 text-orange-400" />
                                    {showPendingModal.status === 'pending'
                                        ? (isEn ? 'Update Pending Reason' : 'Update Alasan Pending')
                                        : (isEn ? 'Mark Issue as Pending' : 'Pending Isu')}
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    #{showPendingModal.issue_code || showPendingModal.id} &bull; {showPendingModal.title}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPendingModal(null)}
                                className="text-slate-400 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handlePendingSubmit} className="space-y-3.5">
                            <div className="p-2.5 rounded-lg bg-orange-950/30 border border-orange-500/30 text-[11px] text-orange-200 leading-relaxed">
                                {isEn ? (
                                    <>Ticket status will be set to <strong>Pending</strong> and the reporter will automatically receive an update with the hold reason via WhatsApp.</>
                                ) : (
                                    <>Status tiket akan diubah ke <strong>Pending</strong> dan pelapor akan otomatis mendapatkan pemberitahuan beserta alasan penundaan melalui WhatsApp.</>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-200 mb-1">
                                    {isEn ? 'Pending / Blocker Reason ' : 'Alasan Pending / Kendala '}
                                    <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                </label>
                                <textarea
                                    value={pendingReason}
                                    onChange={(e) => setPendingReason(e.target.value)}
                                    placeholder={isEn
                                        ? 'Example: Waiting for valve spare part from Batam tomorrow morning / Waiting for guest room check-out at 12:00'
                                        : 'Contoh: Menunggu sparepart valve tiba dari Batam besok pagi / Menunggu kamar tamu check-out jam 12:00'}
                                    rows={3}
                                    required
                                    className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
                                />
                            </div>

                            <div className="pt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowPendingModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="flex-1 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>
                                        {isSubmitting
                                            ? (isEn ? 'Saving...' : 'Menyimpan...')
                                            : (isEn ? 'Save Pending Status' : 'Simpan Status Pending')}
                                    </span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
