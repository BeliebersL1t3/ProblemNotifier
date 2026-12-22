import React from 'react';
import {
    AlertTriangle,
    Building2,
    Camera,
    HardDrive,
    MessageSquare,
    RefreshCw,
    Send,
    User,
    WifiOff,
    X,
} from 'lucide-react';
import LocationPickerFields from '@/Components/CampusFix/LocationPickerFields';
import ResortMiniMapPicker from '@/Components/CampusFix/ResortMiniMapPicker';
import { getAreaMapPin } from '@/constants/locations';
import { normalizeDepartment } from '@/constants/staff';

export default function ReportIssueModal({
    isDark,
    isEn,
    isOnline,
    isSubmitting,
    renderModalBufferOverlay,
    setShowReportModal,
    resetReportForm,
    handleReportSubmit,
    myName,
    myDept,
    hasOperationalDept,
    formatDeptDisplay,
    formatMainLocDisplay,
    departments,
    formTargetDept,
    setFormTargetDept,
    formMainLoc,
    handleReportMainLocChange,
    formArea,
    handleReportAreaChange,
    formIsManualArea,
    setFormIsManualArea,
    formSpecificLoc,
    setFormSpecificLoc,
    formAreaInputRef,
    formSpecificInputRef,
    formAreaError,
    setFormAreaError,
    formPinProximity,
    handleAcceptReportSuggestedArea,
    handleSelectReportCoLocatedArea,
    formMapResort,
    formMapX,
    formMapY,
    formMapLabel,
    formPinSource,
    handleReportMapClick,
    handleReportResetToAutoPin,
    handleReportClearPin,
    formTitle,
    setFormTitle,
    formDescription,
    setFormDescription,
    formImagePreview,
    setFormImage,
    setFormPreviewSafely,
    handleImageChange,
}) {
    const showReportMap = formMainLoc === 'TBR' || formMainLoc === 'TPI';
    const hasReportAutoPin = Boolean(getAreaMapPin(formMainLoc, formArea));

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
            <div className={`relative w-full transition-[max-width] duration-300 ${
                showReportMap ? 'max-w-lg lg:max-w-6xl xl:max-w-7xl' : 'max-w-lg'
            } border rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col liquid-glass-modal ${
                isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
            }`}>
                {renderModalBufferOverlay('report')}
                {/* Header */}
                <div className={`p-4 border-b flex items-center justify-between liquid-glass-subtle shrink-0 ${
                    isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                }`}>
                    <div>
                        <h3 className={`font-bold text-base flex items-center gap-1.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            <MessageSquare className="w-4 h-4 text-emerald-400" />
                            {isEn ? 'Report New Issue' : 'Buat Laporan Masalah Baru'}
                        </h3>
                        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Select assigned department, area & issue details'
                                : 'Pilih departemen ditugaskan, area & detail masalah'}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setShowReportModal(false);
                            resetReportForm();
                        }}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                            isDark
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                        }`}
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Split Body: Left Form (+ Inline Map on Mobile) | Right Interactive Map on Desktop */}
                <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                    {/* Form Body */}
                    <form
                        onSubmit={handleReportSubmit}
                        className={`p-4 overflow-y-auto space-y-4 ${
                            showReportMap ? 'flex-1 lg:flex-none lg:w-[390px] xl:w-[410px] lg:shrink-0' : 'flex-1 w-full'
                        }`}
                    >
                        {/* IDENTITAS PELAPOR (OTOMATIS DARI AKUN LOGIN) */}
                        <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 flex-wrap ${
                            isDark
                                ? 'bg-slate-800/80 border-emerald-500/30'
                                : 'bg-emerald-50/70 border-emerald-200'
                        }`}>
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                    isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
                                }`}>
                                    <User className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className={`text-[10px] uppercase font-bold tracking-wider ${
                                        isDark ? 'text-emerald-400' : 'text-emerald-700'
                                    }`}>
                                        {isEn ? 'Reporter (Auto-filled from Account)' : 'Pelapor (Otomatis dari Akun)'}
                                    </div>
                                    <div className={`text-xs font-bold flex items-center gap-1.5 ${
                                        isDark ? 'text-white' : 'text-slate-900'
                                    }`}>
                                        <span className="truncate">{myName}</span>
                                        <span className="text-slate-400">&bull;</span>
                                        <span className={`font-normal truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                            {hasOperationalDept ? formatDeptDisplay(myDept) : 'Admin'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${
                                isDark
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                    : 'bg-white text-emerald-700 border-emerald-300'
                            }`}>
                                {isEn ? 'Starts Open' : 'Status Awal: Open'}
                            </span>
                        </div>

                        {/* 1. DEPARTEMEN DITUGASKAN */}
                        <div>
                            <label className={`block text-xs font-bold mb-1.5 flex items-center justify-between ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}>
                                <span className="flex items-center gap-1">
                                    <Building2 className="w-3.5 h-3.5 text-indigo-400" />
                                    {isEn ? '1. Assigned Department *' : '1. Departemen Ditugaskan *'}
                                </span>
                                <span className={`text-[10px] font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn ? 'Department assigned to handle this' : 'Departemen yang ditugaskan'}
                                </span>
                            </label>
                            <select
                                value={formTargetDept}
                                onChange={(e) => setFormTargetDept(e.target.value)}
                                required
                                className={`w-full text-xs font-semibold border rounded-lg px-3 py-2.5 focus:outline-none focus:border-emerald-500 cursor-pointer ${
                                    isDark
                                        ? 'bg-slate-800 border-slate-700 text-white'
                                        : 'bg-white border-slate-300 text-slate-900'
                                }`}
                                aria-label={isEn ? 'Select assigned department' : 'Pilih departemen ditugaskan'}
                            >
                                <option value="">
                                    {isEn ? '-- Select Assigned Department --' : '-- Pilih Departemen Ditugaskan --'}
                                </option>
                                {(departments || []).map((dept) => (
                                    <option key={dept} value={dept}>
                                        {formatDeptDisplay(dept)}
                                    </option>
                                ))}
                            </select>
                            {formTargetDept && hasOperationalDept && normalizeDepartment(formTargetDept).toLowerCase() === normalizeDepartment(myDept).toLowerCase() && (
                                <p className={`text-[10px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? 'Reporting to your own department: enters as Open so your Supervisor can claim and assign a technician (notified via group WA without duplicate DM).'
                                        : 'Lapor ke departemen sendiri: masuk berstatus Open agar Supervisor bisa claim & tunjuk pekerja (notifikasi dikirim lewat grup WA tanpa DM ganda).'}
                                </p>
                            )}
                        </div>

                        {/* 2. LOKASI (TBR, TPI, Kantor + Area | Spesifik) */}
                        <LocationPickerFields
                            mainLoc={formMainLoc}
                            onChangeMainLoc={handleReportMainLocChange}
                            selectedArea={formArea}
                            onChangeSelectedArea={handleReportAreaChange}
                            isManualArea={formIsManualArea}
                            onChangeIsManualArea={setFormIsManualArea}
                            specificLoc={formSpecificLoc}
                            onChangeSpecificLoc={setFormSpecificLoc}
                            isDark={isDark}
                            isEn={isEn}
                            accent="emerald"
                            formatMainLocDisplay={formatMainLocDisplay}
                            areaInputRef={formAreaInputRef}
                            specificInputRef={formSpecificInputRef}
                            errorMessage={formAreaError}
                            onClearError={() => setFormAreaError('')}
                            labelText={isEn ? '2. Issue Location *' : '2. Lokasi Masalah *'}
                            mapProximityInfo={
                                formPinProximity
                                    ? {
                                          ...formPinProximity,
                                          onAcceptSuggestedArea: handleAcceptReportSuggestedArea,
                                          onSelectCoLocatedArea: handleSelectReportCoLocatedArea,
                                      }
                                    : null
                            }
                        />

                        {/* INLINE MINI MAP ON MOBILE / SMALL SCREENS */}
                        {showReportMap && (
                            <div className="lg:hidden">
                                <ResortMiniMapPicker
                                    resort={formMainLoc}
                                    pinX={formMapResort === formMainLoc ? formMapX : null}
                                    pinY={formMapResort === formMainLoc ? formMapY : null}
                                    pinLabel={formMapLabel || formArea}
                                    pinSource={formPinSource}
                                    canResetToAutoPin={hasReportAutoPin}
                                    onPickCoordinate={handleReportMapClick}
                                    onResetToAutoPin={handleReportResetToAutoPin}
                                    onClearPin={handleReportClearPin}
                                    isDark={isDark}
                                    isEn={isEn}
                                    variant="inline"
                                />
                            </div>
                        )}

                        {/* 3. ISU / JUDUL */}
                        <div>
                            <label className={`block text-xs font-bold mb-1 flex items-center justify-between gap-2 ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}>
                                <span className="flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                                    {isEn ? '3. Issue / Title *' : '3. Isu / Masalah *'}
                                </span>
                                <span className={`text-[10px] font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn ? 'Permanent after submit' : 'Judul tidak bisa diedit'}
                                </span>
                            </label>
                            <input
                                type="text"
                                value={formTitle}
                                onChange={(e) => setFormTitle(e.target.value)}
                                placeholder={isEn ? 'Example: Leaking sink pipe / AC not cooling' : 'Contoh: Pipa wastafel bocor / AC tidak dingin'}
                                className={`w-full text-xs border rounded-lg px-3 py-2 focus:outline-none focus:border-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
                                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                }`}
                                required
                            />
                        </div>

                        {/* 4. DESKRIPSI ISU */}
                        <div>
                            <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? '4. Issue Description' : '4. Deskripsi Isu'}
                            </label>
                            <textarea
                                value={formDescription}
                                onChange={(e) => setFormDescription(e.target.value)}
                                placeholder={isEn ? 'Explain the problem clearly (e.g., Water dripping heavily under the sink cabinet)' : 'Jelaskan detail masalah (contoh: Air menetes deras ke lantai kolong wastafel)'}
                                rows={2}
                                className={`w-full text-xs border rounded-lg px-3 py-2 focus:outline-none focus:border-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500'
                                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                }`}
                            />
                        </div>

                        {/* 5. FOTO BUKTI */}
                        <div>
                            <label className={`block text-xs font-bold mb-1.5 flex items-center gap-1 ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}>
                                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                                {isEn ? '5. Photo Proof (Phone Camera / Gallery)' : '5. Foto Bukti (Kamera HP / Galeri)'}
                            </label>
                            {formImagePreview ? (
                                <div className={`relative rounded-lg overflow-hidden border max-h-48 flex items-center justify-center ${
                                    isDark ? 'border-slate-700 bg-black/40' : 'border-slate-300 bg-slate-100'
                                }`}>
                                    <img src={formImagePreview} alt="Preview" className="max-h-48 object-contain" />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFormImage(null);
                                            setFormPreviewSafely(null);
                                        }}
                                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <label className={`flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-xl cursor-pointer transition-colors ${
                                    isDark
                                        ? 'border-slate-700 hover:border-slate-600 bg-slate-800/40 hover:bg-slate-800/70'
                                        : 'border-slate-300 hover:border-emerald-400 bg-slate-50 hover:bg-slate-100'
                                }`}>
                                    <Camera className="w-6 h-6 text-slate-400 mb-1" />
                                    <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                        {isEn ? 'Take Photo / Choose File' : 'Ambil Foto / Pilih File'}
                                    </span>
                                    <span className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                        {isEn ? 'Supports phone camera directly' : 'Bisa langsung pakai kamera HP'}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleImageChange}
                                        className="hidden"
                                    />
                                </label>
                            )}
                        </div>

                        {/* Offline Notice if connection dropped */}
                        {!isOnline && (
                            <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-2">
                                <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                                <span className="text-[11px] leading-tight">
                                    {isEn
                                        ? 'Device is offline (0 bars). Report & photo will be stored locally and auto-uploaded when signal returns.'
                                        : 'Perangkat sedang offline (0 bar). Laporan & foto akan disimpan di memori HP dan otomatis di-upload saat mendapatkan sinyal.'}
                                </span>
                            </div>
                        )}

                        {/* Submit Button */}
                        <div className="pt-2">
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className={`w-full py-3 rounded-xl font-bold text-sm shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer keep-white ${
                                    !isOnline
                                        ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-900/40'
                                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/40'
                                }`}
                            >
                                {isSubmitting ? (
                                    <>
                                        <RefreshCw className="w-4 h-4 animate-spin" />
                                        <span>{isEn ? 'Submitting Report...' : 'Mengirim Laporan...'}</span>
                                    </>
                                ) : !isOnline ? (
                                    <>
                                        <HardDrive className="w-4 h-4" />
                                        <span>{isEn ? 'Save to Device Queue (Offline)' : 'Simpan di Antrean HP (Offline)'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Send className="w-4 h-4" />
                                        <span>{isEn ? 'Submit Report (Open)' : 'Kirim Laporan (Status Open)'}</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>

                    {/* RIGHT DESKTOP INTERACTIVE MAP PANEL */}
                    {showReportMap && (
                        <div className={`hidden lg:flex lg:flex-1 lg:min-w-0 border-l ${
                            isDark ? 'border-white/10' : 'border-slate-200/80'
                        }`}>
                            <div className="w-full h-full">
                                <ResortMiniMapPicker
                                    resort={formMainLoc}
                                    pinX={formMapResort === formMainLoc ? formMapX : null}
                                    pinY={formMapResort === formMainLoc ? formMapY : null}
                                    pinLabel={formMapLabel || formArea}
                                    pinSource={formPinSource}
                                    canResetToAutoPin={hasReportAutoPin}
                                    onPickCoordinate={handleReportMapClick}
                                    onResetToAutoPin={handleReportResetToAutoPin}
                                    onClearPin={handleReportClearPin}
                                    isDark={isDark}
                                    isEn={isEn}
                                    variant="side"
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
