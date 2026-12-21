import React from 'react';
import {
    Building2,
    ShieldAlert,
    Loader2,
    ArrowRightLeft,
    User,
    ShieldCheck,
    Check,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/Components/UI/Dialog';
import { ALL_DEPARTMENTS, DEPARTMENT_SUBDIVISIONS, formatDepartmentDisplay } from '@/constants/departments';

export function ProfileTicketModals({
    isDark,
    lang,
    department,
    subdivision,
    user,
    isTransferModalOpen,
    setIsTransferModalOpen,
    transferData,
    setTransferData,
    transferErrors,
    transferProcessing,
    handleTransferSubmit,
    resetTransfer,
    isNameModalOpen,
    setIsNameModalOpen,
    nameData,
    setNameData,
    nameErrors,
    nameProcessing,
    handleNameSubmit,
    resetName,
}) {
    return (
        <>
            {/* Modal: Ajukan Pindah Departemen */}
            <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
                <DialogContent
                    className={`max-w-md p-6 rounded-2xl shadow-2xl border liquid-glass-modal ${
                        isDark
                            ? 'liquid-glass-dark text-slate-100'
                            : 'liquid-glass-light text-slate-900'
                    }`}
                >
                    <DialogHeader>
                        <div className="flex items-center gap-3">
                            <div
                                className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
                                    isDark
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                            >
                                <Building2 className="w-5 h-5" />
                            </div>
                            <div>
                                <DialogTitle className={`text-base sm:text-lg font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {lang === 'id' ? 'Ajukan Pindah Departemen' : 'Request Department Transfer'}
                                </DialogTitle>
                                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    Departemen saat ini: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{department}</strong> {subdivision ? `(${subdivision})` : ''}
                                </p>
                            </div>
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleTransferSubmit} className="space-y-4 pt-2 text-xs">
                        {/* Target Department Select */}
                        <div className="space-y-1.5">
                            <label className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Departemen Tujuan <span className="text-rose-500">*</span>
                            </label>
                            <select
                                value={transferData.target_department}
                                onChange={(e) => {
                                    setTransferData(prev => ({
                                        ...prev,
                                        target_department: e.target.value,
                                        target_subdivision: '',
                                    }));
                                }}
                                required
                                className={`w-full rounded-xl border px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 ${
                                    isDark
                                        ? 'bg-slate-950 border-slate-800 text-slate-100 focus:border-emerald-500 focus:ring-emerald-500'
                                        : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-emerald-500'
                                }`}
                            >
                                <option value="">-- Pilih Departemen Tujuan --</option>
                                {ALL_DEPARTMENTS.filter(d => d.toLowerCase() !== (department || '').toLowerCase()).map(d => (
                                    <option key={d} value={d}>{formatDepartmentDisplay(d)}</option>
                                ))}
                            </select>
                            {transferErrors.target_department && (
                                <p className={`text-[11px] ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>{transferErrors.target_department}</p>
                            )}
                        </div>

                        {/* Optional Subdivision Select */}
                        {transferData.target_department && (DEPARTMENT_SUBDIVISIONS[transferData.target_department] || []).length > 1 && (
                            <div className="space-y-1.5">
                                <label className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    Subdivisi / Sub-Unit (Opsional)
                                </label>
                                <select
                                    value={transferData.target_subdivision}
                                    onChange={(e) => setTransferData('target_subdivision', e.target.value)}
                                    className={`w-full rounded-xl border px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 ${
                                        isDark
                                            ? 'bg-slate-950 border-slate-800 text-slate-100 focus:border-emerald-500 focus:ring-emerald-500'
                                            : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-emerald-500'
                                    }`}
                                >
                                    <option value="">-- Tanpa Subdivisi Khusus --</option>
                                    {DEPARTMENT_SUBDIVISIONS[transferData.target_department].map(sub => (
                                        <option key={sub} value={sub}>{sub}</option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {/* Reason Textarea */}
                        <div className="space-y-1.5">
                            <label className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Alasan Pemindahan / Rotasi <span className="text-rose-500">*</span>
                            </label>
                            <textarea
                                rows={3}
                                value={transferData.reason}
                                onChange={(e) => setTransferData('reason', e.target.value)}
                                placeholder="Jelaskan alasan pengajuan mutasi tugas atau rotasi divisi ini..."
                                required
                                className={`w-full rounded-xl border p-3 text-xs leading-relaxed focus:outline-none focus:ring-1 ${
                                    isDark
                                        ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:ring-emerald-500'
                                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:ring-emerald-500'
                                }`}
                            />
                            {transferErrors.reason && (
                                <p className={`text-[11px] ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>{transferErrors.reason}</p>
                            )}
                        </div>

                        {/* Workflow info */}
                        <div
                            className={`p-3 rounded-xl border text-[11px] space-y-1 leading-relaxed ${
                                isDark
                                    ? 'bg-slate-950/80 border-slate-800 text-slate-400'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                        >
                            <p className={`font-bold flex items-center gap-1.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                <ShieldAlert className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                Alur Persetujuan Mutasi:
                            </p>
                            <p>1. Permohonan mutasi akan langsung ditinjau & diverifikasi oleh <strong>Admin Resort</strong> untuk persetujuan final.</p>
                            <p>2. Riwayat isu yang pernah Anda tangani sebelumnya tetap dapat dilihat (Read-Only).</p>
                        </div>

                        {/* Footer Buttons */}
                        <div className="pt-2 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsTransferModalOpen(false);
                                    resetTransfer();
                                }}
                                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                    isDark
                                        ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                            >
                                Batal
                            </button>

                            <button
                                type="submit"
                                disabled={transferProcessing || !transferData.target_department || !transferData.reason.trim()}
                                className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white keep-white active:scale-95 transition-all shadow-lg cursor-pointer disabled:opacity-50"
                            >
                                {transferProcessing ? (
                                    <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        <span>Mengajukan...</span>
                                    </>
                                ) : (
                                    <>
                                        <ArrowRightLeft className="h-3.5 w-3.5" />
                                        <span>Kirim Permohonan ke Admin</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Name Change Request Modal */}
            <Dialog open={isNameModalOpen} onOpenChange={setIsNameModalOpen}>
                <DialogContent
                    className={`sm:max-w-md p-6 shadow-2xl rounded-2xl border liquid-glass-modal ${
                        isDark
                            ? 'liquid-glass-dark text-slate-100'
                            : 'liquid-glass-light text-slate-900'
                    }`}
                >
                    <DialogHeader>
                        <div className="flex items-center gap-3">
                            <div
                                className={`p-2.5 rounded-xl border ${
                                    isDark
                                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                            >
                                <User className={`w-5 h-5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                            </div>
                            <div>
                                <DialogTitle className={`text-base sm:text-lg font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {lang === 'id' ? 'Permohonan Perubahan Nama Akun' : 'Name Change Request'}
                                </DialogTitle>
                                <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {lang === 'id' ? 'Ajukan pembaruan nama resmi untuk identitas tugas & profil.' : 'Submit official name update for work identity.'}
                                </p>
                            </div>
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleNameSubmit} className="space-y-4 pt-2 text-xs">
                        {/* Current Name Summary */}
                        <div
                            className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                                isDark
                                    ? 'bg-slate-950 border-slate-800'
                                    : 'bg-slate-50 border-slate-200'
                            }`}
                        >
                            <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Nama Saat Ini:</span>
                            <span className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{user?.name}</span>
                        </div>

                        {/* New Name Input */}
                        <div className="space-y-1.5">
                            <label className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Nama Baru Resmi <span className="text-rose-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={nameData.new_name}
                                onChange={(e) => setNameData('new_name', e.target.value)}
                                placeholder="Masukkan nama lengkap / resmi baru..."
                                required
                                minLength={2}
                                maxLength={100}
                                className={`w-full rounded-xl border px-3.5 py-2.5 text-xs focus:outline-none focus:ring-1 ${
                                    isDark
                                        ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:ring-emerald-500'
                                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:ring-emerald-500'
                                }`}
                            />
                            {nameErrors.new_name && (
                                <p className={`text-[11px] ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>{nameErrors.new_name}</p>
                            )}
                        </div>

                        {/* Reason Textarea */}
                        <div className="space-y-1.5">
                            <label className={`text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Alasan Perubahan Nama <span className="text-rose-500">*</span>
                            </label>
                            <textarea
                                rows={3}
                                value={nameData.reason}
                                onChange={(e) => setNameData('reason', e.target.value)}
                                placeholder="Jelaskan alasan pengajuan nama baru (misal: koreksi ejaan resmi HR, penyesuaian nama panggilan dinas, dll)..."
                                required
                                minLength={3}
                                maxLength={500}
                                className={`w-full rounded-xl border p-3 text-xs leading-relaxed focus:outline-none focus:ring-1 ${
                                    isDark
                                        ? 'bg-slate-950 border-slate-800 text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:ring-emerald-500'
                                        : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:ring-emerald-500'
                                }`}
                            />
                            {nameErrors.reason && (
                                <p className={`text-[11px] ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>{nameErrors.reason}</p>
                            )}
                        </div>

                        {/* Workflow info */}
                        <div
                            className={`p-3 rounded-xl border text-[11px] space-y-1 leading-relaxed ${
                                isDark
                                    ? 'bg-slate-950/80 border-slate-800 text-slate-400'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                        >
                            <p className={`font-bold flex items-center gap-1.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                <ShieldCheck className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                {lang === 'id' ? 'Alur Verifikasi & Sinkronisasi Data:' : 'Verification & Synchronization:'}
                            </p>
                            <p>1. Permohonan nama baru akan diverifikasi langsung oleh <strong>Admin Resort</strong>.</p>
                            <p>2. Begitu disetujui, nama akun dan daftar staf untuk klaim <strong>WhatsApp Bot</strong> otomatis diperbarui.</p>
                        </div>

                        {/* Footer Buttons */}
                        <div className="pt-2 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsNameModalOpen(false);
                                    resetName();
                                }}
                                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                                    isDark
                                        ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                            >
                                Batal
                            </button>

                            <button
                                type="submit"
                                disabled={nameProcessing || !nameData.new_name.trim() || !nameData.reason.trim()}
                                className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white keep-white active:scale-95 transition-all shadow-lg cursor-pointer disabled:opacity-50"
                            >
                                {nameProcessing ? (
                                    <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        <span>Mengajukan...</span>
                                    </>
                                ) : (
                                    <>
                                        <Check className="h-3.5 w-3.5" />
                                        <span>Kirim Permohonan</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
