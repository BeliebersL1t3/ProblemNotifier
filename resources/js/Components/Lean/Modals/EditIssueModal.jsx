import React from 'react';
import {
    AlertTriangle,
    Camera,
    Clock,
    Loader2,
    Lock,
    Pencil,
    X,
} from 'lucide-react';
import LocationPickerFields from '@/Components/CampusFix/LocationPickerFields';
import ResortMiniMapPicker from '@/Components/CampusFix/ResortMiniMapPicker';
import { getAreaMapPin } from '@/constants/locations';

export default function EditIssueModal({
    isDark,
    isEn,
    isSubmitting,
    showEditModal,
    setShowEditModal,
    getEditEligibility,
    formatEditCountdown,
    formatMainLocDisplay,
    handleEditSubmit,
    editMainLoc,
    handleEditMainLocChange,
    editArea,
    handleEditAreaChange,
    editIsManualArea,
    setEditIsManualArea,
    editSpecificLoc,
    setEditSpecificLoc,
    editAreaInputRef,
    editSpecificInputRef,
    editAreaError,
    setEditAreaError,
    editPinProximity,
    handleAcceptEditSuggestedArea,
    handleSelectEditCoLocatedArea,
    editMapResort,
    editMapX,
    editMapY,
    editMapLabel,
    editPinSource,
    handleEditMapClick,
    handleEditResetToAutoPin,
    handleEditClearPin,
    editDescription,
    setEditDescription,
    editImagePreview,
    setEditImage,
    setEditImagePreview,
    setEditRemoveImage,
}) {
    if (!showEditModal) return null;

    const editMeta = getEditEligibility(showEditModal);
    const showEditMap = editMainLoc === 'TBR' || editMainLoc === 'TPI';
    const hasEditAutoPin = Boolean(getAreaMapPin(editMainLoc, editArea));

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className={`relative w-full transition-[max-width] duration-300 ${
                showEditMap ? 'max-w-md lg:max-w-6xl xl:max-w-7xl' : 'max-w-md'
            } border rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden liquid-glass-modal ${
                isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
            }`}>
                {/* Fixed Header */}
                <div className={`p-4 sm:p-5 border-b flex items-start justify-between gap-3 shrink-0 liquid-glass-subtle ${
                    isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                }`}>
                    <div>
                        <h3 className={`text-sm font-bold flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            <Pencil className="w-4 h-4 text-indigo-400" />
                            <span>{isEn ? 'Edit Report (Reporter Only)' : 'Edit Laporan (Khusus Pelapor)'}</span>
                        </h3>
                        <p className={`text-xs mt-0.5 flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            <span>#{showEditModal.issue_code || showEditModal.id} &bull; {isEn ? `${editMeta.remainingEdits}/2 edits left` : `Sisa ${editMeta.remainingEdits}/2 edit`}</span>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums border ${
                                editMeta.expired || editMeta.isCritical
                                    ? (isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/45' : 'bg-rose-100 text-rose-800 border-rose-300')
                                    : editMeta.isUrgent
                                    ? (isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/45' : 'bg-amber-100 text-amber-800 border-amber-300')
                                    : (isDark ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-indigo-100 text-indigo-800 border-indigo-300')
                            } ${editMeta.isCritical ? 'animate-pulse' : ''}`}>
                                <Clock className="w-3 h-3" />
                                <span>
                                    {editMeta.expired
                                        ? (isEn ? '00:00 (Expired)' : '00:00 (Berakhir)')
                                        : `${formatEditCountdown(editMeta.remainingSeconds)} ${isEn ? 'left' : 'tersisa'}`}
                                </span>
                            </span>
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowEditModal(null)}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                            isDark ? 'text-slate-400 hover:text-white bg-slate-800/70 hover:bg-slate-700' : 'text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200'
                        }`}
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {editMeta.expired && (
                    <div className={`mx-4 sm:mx-5 mt-3 p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 ${
                        isDark ? 'bg-rose-950/60 border-rose-500/50 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'
                    }`}>
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span>
                            {isEn
                                ? 'The 30-minute edit window has expired. Changes can no longer be saved.'
                                : 'Batas waktu edit 30 menit telah berakhir. Perubahan tidak dapat disimpan lagi.'}
                        </span>
                    </div>
                )}

                {/* Split Body: Left Form (+ Inline Map on Mobile) | Right Interactive Map on Desktop */}
                <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                    <form
                        onSubmit={handleEditSubmit}
                        className={`p-4 sm:p-5 overflow-y-auto space-y-3.5 ${
                            showEditMap ? 'flex-1 lg:flex-none lg:w-[390px] xl:w-[410px] lg:shrink-0' : 'flex-1 w-full'
                        }`}
                    >
                        {/* Read-only Title */}
                        <div>
                            <label className={`block text-xs font-bold mb-1 flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                <span>{isEn ? 'Issue Title (Locked)' : 'Judul Masalah (Terkunci)'}</span>
                                <Lock className="w-3 h-3 text-slate-400" />
                            </label>
                            <input
                                type="text"
                                value={showEditModal.title || ''}
                                disabled
                                className={`w-full text-xs rounded-lg px-3 py-2 border opacity-75 cursor-not-allowed ${
                                    isDark ? 'bg-slate-900/70 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-600'
                                }`}
                            />
                        </div>

                        {/* Editable Location */}
                        <div>
                            <LocationPickerFields
                                mainLoc={editMainLoc}
                                onChangeMainLoc={handleEditMainLocChange}
                                selectedArea={editArea}
                                onChangeSelectedArea={handleEditAreaChange}
                                isManualArea={editIsManualArea}
                                onChangeIsManualArea={setEditIsManualArea}
                                specificLoc={editSpecificLoc}
                                onChangeSpecificLoc={setEditSpecificLoc}
                                isDark={isDark}
                                isEn={isEn}
                                accent="indigo"
                                formatMainLocDisplay={formatMainLocDisplay}
                                areaInputRef={editAreaInputRef}
                                specificInputRef={editSpecificInputRef}
                                errorMessage={editAreaError}
                                onClearError={() => setEditAreaError('')}
                                labelText={isEn ? 'Location *' : 'Lokasi Masalah *'}
                                mapProximityInfo={
                                    editPinProximity
                                        ? {
                                              ...editPinProximity,
                                              onAcceptSuggestedArea: handleAcceptEditSuggestedArea,
                                              onSelectCoLocatedArea: handleSelectEditCoLocatedArea,
                                          }
                                        : null
                                }
                            />
                            {showEditMap && (
                                <div className="lg:hidden mt-2.5">
                                    <ResortMiniMapPicker
                                        resort={editMainLoc}
                                        pinX={editMapResort === editMainLoc ? editMapX : null}
                                        pinY={editMapResort === editMainLoc ? editMapY : null}
                                        pinLabel={editMapLabel || editArea}
                                        pinSource={editPinSource}
                                        canResetToAutoPin={hasEditAutoPin}
                                        onPickCoordinate={handleEditMapClick}
                                        onResetToAutoPin={handleEditResetToAutoPin}
                                        onClearPin={handleEditClearPin}
                                        isDark={isDark}
                                        isEn={isEn}
                                        variant="inline"
                                    />
                                </div>
                            )}
                        </div>

                        {/* Editable Description */}
                        <div>
                            <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Description' : 'Deskripsi Isu'}
                            </label>
                            <textarea
                                rows={3}
                                value={editDescription}
                                onChange={(e) => setEditDescription(e.target.value)}
                                placeholder={isEn ? 'Update issue details...' : 'Perbarui detail masalah...'}
                                className={`w-full text-xs rounded-lg px-3 py-2 border focus:outline-none focus:border-indigo-500 ${
                                    isDark ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900'
                                }`}
                            />
                        </div>

                        {/* Editable Photo */}
                        <div>
                            <label className={`block text-xs font-bold mb-1.5 flex items-center gap-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                                <span>{isEn ? 'Photo Proof' : 'Foto Bukti'}</span>
                            </label>
                            {editImagePreview ? (
                                <div className="relative rounded-lg overflow-hidden border border-slate-700 max-h-44 bg-black/40 flex items-center justify-center">
                                    <img src={editImagePreview} alt="Edit Preview" className="max-h-44 object-contain" />
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditImage(null);
                                            setEditImagePreview(null);
                                            setEditRemoveImage(true);
                                        }}
                                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
                                        title={isEn ? 'Remove photo' : 'Hapus foto'}
                                    >
                                        <X className="w-4 h-4" />
                                    </button>
                                </div>
                            ) : (
                                <label className={`flex flex-col items-center justify-center p-3 border-2 border-dashed rounded-xl cursor-pointer ${
                                    isDark ? 'border-slate-700 bg-slate-800/40 hover:bg-slate-800/70' : 'border-slate-300 bg-slate-50 hover:bg-slate-100'
                                }`}>
                                    <Camera className="w-5 h-5 text-slate-400 mb-1" />
                                    <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                        {isEn ? 'Upload New Photo' : 'Unggah Foto Baru'}
                                    </span>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) {
                                                setEditImage(f);
                                                setEditImagePreview(URL.createObjectURL(f));
                                                setEditRemoveImage(false);
                                            }
                                        }}
                                        className="hidden"
                                    />
                                </label>
                            )}
                        </div>

                        <div className={`p-2 rounded-lg border text-[10.5px] ${
                            isDark
                                ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300'
                                : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                        }`}>
                            {isEn
                                ? 'Updates are recorded in the timeline and sent to the General, Reporter, and Target Department WA groups.'
                                : 'Perubahan dicatat di timeline & dikirim ke grup WA Besar, Pelapor, dan Departemen Penerima.'}
                        </div>

                        <div className="pt-1 flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setShowEditModal(null)}
                                className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300' : 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                                }`}
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                            <button
                                type="submit"
                                disabled={isSubmitting || !editMeta.allowed}
                                className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                            >
                                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>{isSubmitting ? (isEn ? 'Saving...' : 'Menyimpan...') : (isEn ? 'Save Changes' : 'Simpan Perubahan')}</span>
                            </button>
                        </div>
                    </form>

                    {/* RIGHT DESKTOP INTERACTIVE MAP PANEL */}
                    {showEditMap && (
                        <div className={`hidden lg:flex lg:flex-1 lg:min-w-0 border-l ${
                            isDark ? 'border-white/10' : 'border-slate-200/80'
                        }`}>
                            <div className="w-full h-full">
                                <ResortMiniMapPicker
                                    resort={editMainLoc}
                                    pinX={editMapResort === editMainLoc ? editMapX : null}
                                    pinY={editMapResort === editMainLoc ? editMapY : null}
                                    pinLabel={editMapLabel || editArea}
                                    pinSource={editPinSource}
                                    canResetToAutoPin={hasEditAutoPin}
                                    onPickCoordinate={handleEditMapClick}
                                    onResetToAutoPin={handleEditResetToAutoPin}
                                    onClearPin={handleEditClearPin}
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
