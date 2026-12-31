import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
    MessageSquare,
    RefreshCw,
    Save,
    Send,
    AlertTriangle,
    CheckCircle2,
    Plus,
    Trash2,
    Phone,
    Loader2,
} from 'lucide-react';

export function WhatsAppRoutingSection({
    initialWaGroups,
    initialEscalation,
    isDark,
    isEn,
    showToast,
    onStateChanged,
}) {
    const showToastRef = useRef(showToast);
    const isEnRef = useRef(isEn);
    const onStateChangedRef = useRef(onStateChanged);
    showToastRef.current = showToast;
    isEnRef.current = isEn;
    onStateChangedRef.current = onStateChanged;

    const [waGroups, setWaGroups] = useState(initialWaGroups || null);
    const [generalDraft, setGeneralDraft] = useState(initialWaGroups?.general_group_id || '');
    const [deptDrafts, setDeptDrafts] = useState(() => {
        const map = {};
        (initialWaGroups?.departments || []).forEach((d) => {
            map[d.key] = d.mapped_group_id || '';
        });
        return map;
    });
    const [refreshingGroups, setRefreshingGroups] = useState(false);
    const [savingGroups, setSavingGroups] = useState(false);
    const [testingKey, setTestingKey] = useState(null);

    const [phones, setPhones] = useState(Array.isArray(initialEscalation?.phones) ? initialEscalation.phones : []);
    const [phoneInput, setPhoneInput] = useState('');
    const [escalationSource, setEscalationSource] = useState(initialEscalation?.source || 'none');
    const [savingPhones, setSavingPhones] = useState(false);
    const [testingPhones, setTestingPhones] = useState(false);

    useEffect(() => {
        if (initialWaGroups) {
            setWaGroups(initialWaGroups);
            setGeneralDraft(initialWaGroups.general_group_id || '');
            const map = {};
            (initialWaGroups.departments || []).forEach((d) => {
                map[d.key] = d.mapped_group_id || '';
            });
            setDeptDrafts(map);
        }
    }, [initialWaGroups]);

    useEffect(() => {
        if (initialEscalation) {
            setPhones(Array.isArray(initialEscalation.phones) ? initialEscalation.phones : []);
            setEscalationSource(initialEscalation.source || 'none');
        }
    }, [initialEscalation]);

    const handleRefreshGroups = async () => {
        setRefreshingGroups(true);
        try {
            const res = await axios.get('/api/system-integration/wa-groups');
            if (res.data?.success && res.data?.wa_groups) {
                const next = res.data.wa_groups;
                setWaGroups(next);
                setGeneralDraft(next.general_group_id || '');
                const map = {};
                (next.departments || []).forEach((d) => {
                    map[d.key] = d.mapped_group_id || '';
                });
                setDeptDrafts(map);
                onStateChangedRef.current?.({ wa_groups: next });
                showToastRef.current?.(
                    isEnRef.current
                        ? `Refreshed ${next.available_groups?.length || 0} WhatsApp group(s).`
                        : `Berhasil memuat ${next.available_groups?.length || 0} grup WhatsApp.`
                );
            }
        } catch (err) {
            console.error('[WhatsAppRoutingSection] Refresh groups failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed loading groups.' : 'Gagal memuat daftar grup.'),
                true
            );
        } finally {
            setRefreshingGroups(false);
        }
    };

    const handleSaveGroups = async () => {
        setSavingGroups(true);
        try {
            const res = await axios.post('/api/system-integration/wa-groups', {
                general_group_id: generalDraft.trim() || null,
                department_groups: deptDrafts,
            });
            if (res.data?.success) {
                const next = res.data.wa_groups;
                if (next) {
                    setWaGroups(next);
                    onStateChangedRef.current?.({ wa_groups: next });
                }
                showToastRef.current?.(res.data.message);
            }
        } catch (err) {
            console.error('[WhatsAppRoutingSection] Save groups failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed saving group mapping.' : 'Gagal menyimpan pemetaan grup.'),
                true
            );
        } finally {
            setSavingGroups(false);
        }
    };

    const handleTestPing = async (key, groupId, label) => {
        if (!groupId) return;
        setTestingKey(key);
        try {
            const res = await axios.post('/api/system-integration/wa-groups/test', {
                group_id: groupId,
                label,
            });
            showToastRef.current?.(res.data?.message || 'OK');
        } catch (err) {
            console.error('[WhatsAppRoutingSection] Test ping failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed sending test ping.' : 'Gagal mengirim tes ke grup.'),
                true
            );
        } finally {
            setTestingKey(null);
        }
    };

    const handleAddPhone = () => {
        const clean = phoneInput.replace(/\D+/g, '');
        if (!clean || clean.length < 8) {
            showToastRef.current?.(
                isEn ? 'Enter a valid WhatsApp number (min 8 digits).' : 'Masukkan nomor WA yang valid (minimal 8 digit).',
                true
            );
            return;
        }
        const normalized = clean.startsWith('0') ? `62${clean.slice(1)}` : clean.startsWith('8') ? `62${clean}` : clean;
        if (!phones.includes(normalized)) {
            setPhones((prev) => [...prev, normalized]);
        }
        setPhoneInput('');
    };

    const handleSavePhones = async () => {
        const pendingClean = phoneInput.replace(/\D+/g, '');
        let finalPhones = [...phones];
        if (pendingClean.length >= 8) {
            const normalized = pendingClean.startsWith('0')
                ? `62${pendingClean.slice(1)}`
                : pendingClean.startsWith('8')
                    ? `62${pendingClean}`
                    : pendingClean;
            if (!finalPhones.includes(normalized)) {
                finalPhones.push(normalized);
            }
            setPhoneInput('');
        }

        setSavingPhones(true);
        try {
            const res = await axios.post('/api/system-integration/escalation-phones', {
                phones: finalPhones,
            });
            if (res.data?.success) {
                const nextEsc = res.data.escalation;
                setPhones(nextEsc?.phones || []);
                setEscalationSource(nextEsc?.source || 'admin_panel');
                onStateChangedRef.current?.({ escalation: nextEsc });
                showToastRef.current?.(res.data.message);
            }
        } catch (err) {
            console.error('[WhatsAppRoutingSection] Save escalation phones failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed saving numbers.' : 'Gagal menyimpan nomor eskalasi.'),
                true
            );
        } finally {
            setSavingPhones(false);
        }
    };

    const handleTestPhones = async () => {
        setTestingPhones(true);
        try {
            const res = await axios.post('/api/system-integration/escalation-phones/test');
            showToastRef.current?.(res.data?.message || 'OK', !res.data?.success);
        } catch (err) {
            console.error('[WhatsAppRoutingSection] Test escalation phones failed:', err);
            showToastRef.current?.(
                err.response?.data?.message || (isEnRef.current ? 'Failed testing escalation numbers.' : 'Gagal tes kirim ke nomor eskalasi.'),
                true
            );
        } finally {
            setTestingPhones(false);
        }
    };

    const availableGroups = Array.isArray(waGroups?.available_groups) ? waGroups.available_groups : [];
    const departments = Array.isArray(waGroups?.departments) ? waGroups.departments : [];
    const hasDropdownOptions = Boolean(waGroups?.bot_connected) && availableGroups.length > 0;

    return (
        <div className="space-y-4">
            {/* #1: WhatsApp Group Mapping */}
            <div className="rounded-2xl border overflow-hidden liquid-glass-card">
                <div className={`px-4 sm:px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <MessageSquare className="h-4 w-4 text-emerald-500 shrink-0" />
                            <h3 className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'WhatsApp Group Mapping (Bot V2)' : 'Pemetaan Grup WhatsApp (Bot V2)'}
                            </h3>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums ${
                                    Number(waGroups?.unmapped_count || 0) > 0
                                        ? isDark
                                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                            : 'bg-amber-50 text-amber-800 border-amber-200'
                                        : isDark
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                            >
                                {waGroups?.mapped_count || 0}/{waGroups?.total_departments || 0} {isEn ? 'mapped' : 'terhubung'}
                            </span>
                        </div>
                        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {hasDropdownOptions
                                ? isEn
                                    ? 'Select the exact Telunas WhatsApp group for each department. Replaces manual SSH edits to whatsapp-bot/config.json.'
                                    : 'Pilih grup WhatsApp Telunas yang sesuai untuk setiap departemen. Menggantikan edit manual whatsapp-bot/config.json di VPS.'
                                : isEn
                                    ? 'Bot is offline or not paired yet — you can paste @g.us IDs manually or start/pair the bot to load group dropdowns.'
                                    : 'Bot sedang offline / belum di-scan — Anda bisa isi ID @g.us manual atau nyalakan & scan bot untuk memuat dropdown nama grup otomatis.'}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={handleRefreshGroups}
                            disabled={refreshingGroups}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                                isDark ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                            }`}
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${refreshingGroups ? 'animate-spin' : ''}`} />
                            <span>{isEn ? 'Refresh Groups' : 'Muat Ulang Grup'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveGroups}
                            disabled={savingGroups}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-50"
                        >
                            {savingGroups ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                            <span>{isEn ? 'Save Mapping' : 'Simpan Pemetaan'}</span>
                        </button>
                    </div>
                </div>

                <div className="p-4 sm:p-5 space-y-3">
                    {/* General Group Row */}
                    <div className={`p-3 rounded-xl border flex flex-col md:flex-row md:items-center gap-2.5 ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="md:w-56 shrink-0">
                            <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'General Announcement Group' : 'Grup Pengumuman Umum'}
                            </div>
                            <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? 'Cross-dept broadcasts & alerts' : 'Siaran umum & alert lintas dept'}
                            </div>
                        </div>

                        <div className="flex-1 min-w-0">
                            {hasDropdownOptions ? (
                                <select
                                    value={generalDraft}
                                    onChange={(e) => setGeneralDraft(e.target.value)}
                                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                        isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                    }`}
                                >
                                    <option value="">{isEn ? '— Not Mapped —' : '— Belum Dipilih —'}</option>
                                    {availableGroups.map((g) => (
                                        <option key={g.id} value={g.id}>
                                            {g.subject} ({g.size} anggota)
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <input
                                    type="text"
                                    value={generalDraft}
                                    onChange={(e) => setGeneralDraft(e.target.value)}
                                    placeholder="120363xxxxxxxx@g.us"
                                    className={`w-full rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                        isDark ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-600' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                    }`}
                                />
                            )}
                        </div>

                        <button
                            type="button"
                            disabled={!generalDraft || !waGroups?.bot_connected || testingKey === '__general__'}
                            onClick={() => handleTestPing('__general__', generalDraft, isEn ? 'General' : 'Umum')}
                            className={`inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
                                isDark ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35 text-sky-300' : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                            }`}
                        >
                            {testingKey === '__general__' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                            <span>Tes</span>
                        </button>
                    </div>

                    {/* Department Group Rows */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {departments.map((dept) => {
                            const draftVal = deptDrafts[dept.key] ?? '';
                            const isMapped = Boolean(draftVal);
                            return (
                                <div
                                    key={dept.key}
                                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2 ${
                                        isMapped
                                            ? isDark
                                                ? 'bg-slate-950/40 border-slate-800'
                                                : 'bg-white border-slate-200'
                                            : isDark
                                                ? 'bg-amber-950/15 border-amber-500/30'
                                                : 'bg-amber-50/50 border-amber-200'
                                    }`}
                                >
                                    <div className="sm:w-40 shrink-0 flex items-center gap-2 min-w-0">
                                        <span
                                            className="px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0"
                                            style={{ backgroundColor: dept.color_bg, color: dept.color_text }}
                                        >
                                            {dept.short_code}
                                        </span>
                                        <div className="min-w-0">
                                            <div className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                {dept.display_label}
                                            </div>
                                            {!isMapped && (
                                                <div className="text-[10px] text-amber-500 flex items-center gap-0.5">
                                                    <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                                    <span>{isEn ? 'Unmapped' : 'Belum terhubung'}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex-1 min-w-0">
                                        {hasDropdownOptions ? (
                                            <select
                                                value={draftVal}
                                                onChange={(e) =>
                                                    setDeptDrafts((prev) => ({ ...prev, [dept.key]: e.target.value }))
                                                }
                                                className={`w-full rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            >
                                                <option value="">{isEn ? '— Not Mapped —' : '— Belum Dipilih —'}</option>
                                                {availableGroups.map((g) => (
                                                    <option key={g.id} value={g.id}>
                                                        {g.subject} ({g.size})
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
                                            <input
                                                type="text"
                                                value={draftVal}
                                                onChange={(e) =>
                                                    setDeptDrafts((prev) => ({ ...prev, [dept.key]: e.target.value }))
                                                }
                                                placeholder="120363xxxxxxxx@g.us"
                                                className={`w-full rounded-xl border px-2.5 py-1.5 text-[11px] font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                    isDark ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-600' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                                }`}
                                            />
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        disabled={!draftVal || !waGroups?.bot_connected || testingKey === dept.key}
                                        onClick={() => handleTestPing(dept.key, draftVal, dept.display_label)}
                                        className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
                                            isDark ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35 text-sky-300' : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                                        }`}
                                        title={isEn ? 'Send test ping to group' : 'Kirim pesan tes ke grup'}
                                    >
                                        {testingKey === dept.key ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                                        <span>Tes</span>
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* #3: 3-Hour SLA Escalation WhatsApp Recipients */}
            <div className="rounded-2xl border p-4 sm:p-5 space-y-3.5 liquid-glass-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <Phone className="h-4 w-4 text-amber-500 shrink-0" />
                            <h3 className={`text-sm font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? '3-Hour SLA Escalation WhatsApp Numbers' : 'Nomor WA Penerima Eskalasi SLA 3 Jam'}
                            </h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-600'}`}>
                                {escalationSource === 'admin_panel'
                                    ? isEn ? 'Admin Panel' : 'Panel Admin'
                                    : escalationSource === 'env'
                                        ? '.env'
                                        : isEn ? 'Unset' : 'Kosong'}
                            </span>
                        </div>
                        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Unclaimed or unresolved tickets older than 3 hours escalate via WhatsApp DM to these numbers (no hardcoded fallback).'
                                : 'Tiket yang belum ditangani lebih dari 3 jam akan mengirim peringatan DM WhatsApp ke nomor-nomor ini (tanpa nomor hardcoded).'}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={handleTestPhones}
                            disabled={testingPhones || phones.length === 0 || !waGroups?.bot_connected}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isDark ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35 text-sky-300' : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                            }`}
                        >
                            {testingPhones ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                            <span>{isEn ? 'Test Send' : 'Tes Kirim'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleSavePhones}
                            disabled={savingPhones}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-50"
                        >
                            {savingPhones ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                            <span>{isEn ? 'Save Numbers' : 'Simpan Nomor'}</span>
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2 max-w-md">
                    <input
                        type="text"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddPhone();
                            }
                        }}
                        placeholder={isEn ? 'e.g. 0812xxxxxxxx' : 'cth. 0812xxxxxxxx'}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                            isDark ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-600' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                        }`}
                    />
                    <button
                        type="button"
                        onClick={handleAddPhone}
                        className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                            isDark ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                        }`}
                    >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Add' : 'Tambah'}</span>
                    </button>
                </div>

                {phones.length === 0 ? (
                    <p className={`text-xs italic ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                        {isEn
                            ? 'No escalation numbers configured yet. 3-hour owner escalations will be skipped.'
                            : 'Belum ada nomor eskalasi. Peringatan eskalasi 3 jam ke owner akan dilewati.'}
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {phones.map((p) => (
                            <span
                                key={p}
                                className={`inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl border text-xs font-mono font-semibold ${
                                    isDark ? 'bg-slate-900 border-slate-700 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                }`}
                            >
                                <CheckCircle2 className="h-3 w-3 shrink-0" />
                                <span>+{p}</span>
                                <button
                                    type="button"
                                    onClick={() => setPhones((prev) => prev.filter((x) => x !== p))}
                                    className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-500 cursor-pointer"
                                    title={isEn ? 'Remove number' : 'Hapus nomor'}
                                >
                                    <Trash2 className="h-3 w-3" />
                                </button>
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default WhatsAppRoutingSection;
