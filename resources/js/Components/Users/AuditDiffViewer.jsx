import React, { useState } from 'react';
import { 
    ArrowRight, User, Mail, Phone, Shield, Building2, Sliders, 
    KeyRound, CheckCircle2, XCircle, Code, Info,
    RotateCcw, Trash2, Eye, EyeOff, FileSpreadsheet,
    MessageSquare, Plus, Tag, Lock
} from 'lucide-react';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';

const FIELD_CONFIG = {
    name: { label: 'Nama Akun', icon: User },
    staff_name: { label: 'Nama Staf', icon: User },
    email: { label: 'Alamat Email', icon: Mail },
    role: { 
        label: 'Peran (Role)', 
        icon: Shield,
        format: (val) => {
            if (val === 'admin') return 'Administrator';
            if (val === 'staff') return 'Staff';
            if (val === 'department') return 'Departemen';
            return val || '(Kosong)';
        }
    },
    department: { label: 'Departemen', icon: Building2 },
    subdivision: { label: 'Subdivisi', icon: Building2 },
    whatsapp_number: { label: 'Nomor WhatsApp', icon: Phone },
    is_hod: {
        label: 'Status HOD',
        icon: Shield,
        format: (val) => (val === true || val === 1 || val === 'true' ? 'Ya' : 'Tidak'),
    },
    hod_title: { label: 'Gelar HOD', icon: Shield },
    is_active: {
        label: 'Status Akun',
        icon: CheckCircle2,
        format: (val) => (val === false || val === 0 || val === 'false' ? 'Nonaktif' : 'Aktif'),
    },
};

const PERMISSION_CONFIG = {
    can_view_all_departments: 'Lihat Semua Departemen',
    can_manage_issues: 'Penanganan Isu (Klaim, Pending, Selesai)',
    can_delete_issues: 'Hapus Isu',
    can_access_analytics: 'Akses Analytics',
    can_access_calendar: 'Akses Kalender Operasional',
    can_sync_google_calendar: 'Sinkronisasi Google Calendar',
    can_export_reports: 'Export Laporan (PDF & Excel)',
    can_manage_categories: 'Kelola Kategori Isu',
};

/**
 * Extract what specifically changed between before and after states
 */
export function extractDifferences(changes) {
    if (!changes || typeof changes !== 'object') return [];
    
    let before = changes.before;
    let after = changes.after;

    if (typeof before === 'string') {
        try {
            before = JSON.parse(before);
        } catch (e) {
            console.warn('[AuditDiffViewer] Failed parsing before JSON:', e);
        }
    }
    if (typeof after === 'string') {
        try {
            after = JSON.parse(after);
        } catch (e) {
            console.warn('[AuditDiffViewer] Failed parsing after JSON:', e);
        }
    }

    if (!before || !after || typeof before !== 'object' || typeof after !== 'object') {
        return [];
    }

    const diffs = [];

    // 1. Profile / Top-level fields
    const nameChangedToSame =
        String(before.name ?? '').trim() !== String(after.name ?? '').trim() &&
        String(before.name ?? '').trim() === String(before.staff_name ?? '').trim() &&
        String(after.name ?? '').trim() === String(after.staff_name ?? '').trim();

    Object.keys(FIELD_CONFIG).forEach(key => {
        if (key === 'staff_name' && nameChangedToSame) {
            return;
        }
        const config = FIELD_CONFIG[key];
        const valBefore = before[key] ?? '';
        const valAfter = after[key] ?? '';

        if (String(valBefore).trim() !== String(valAfter).trim()) {
            // Ignore case-only difference in email addresses (e.g. AntoService@ vs antoservice@)
            if (key === 'email' && String(valBefore).trim().toLowerCase() === String(valAfter).trim().toLowerCase()) {
                return;
            }

            diffs.push({
                key,
                type: 'field',
                label: config.label,
                icon: config.icon,
                beforeText: config.format ? config.format(valBefore) : (valBefore || '(Kosong)'),
                afterText: config.format ? config.format(valAfter) : (valAfter || '(Kosong)'),
            });
        }
    });

    // 2. Permissions comparison
    const permBefore = before.permissions || {};
    const permAfter = after.permissions || {};

    // Get all permission keys from config + any extra in before/after
    const allPermKeys = Array.from(new Set([
        ...Object.keys(PERMISSION_CONFIG),
        ...Object.keys(permBefore),
        ...Object.keys(permAfter),
    ]));

    allPermKeys.forEach(permKey => {
        const pBefore = Boolean(permBefore[permKey]);
        const pAfter = Boolean(permAfter[permKey]);

        if (pBefore !== pAfter) {
            diffs.push({
                key: permKey,
                type: 'permission',
                label: PERMISSION_CONFIG[permKey] || `Izin: ${permKey.replace(/_/g, ' ')}`,
                icon: Sliders,
                beforeBool: pBefore,
                afterBool: pAfter,
            });
        }
    });

    // 3. Password changed flag
    if (after.password_reset === true) {
        diffs.push({
            key: 'password_reset',
            type: 'password',
            label: 'Password Akun',
            icon: KeyRound,
            beforeText: '(Password sebelumnya)',
            afterText: 'Password baru telah disimpan',
        });
    }

    // 4. Any other custom fields that changed
    const handledKeys = new Set([...Object.keys(FIELD_CONFIG), 'permissions', 'password_reset', 'updated_at', 'is_supervisor']);
    Object.keys(after).forEach(key => {
        if (!handledKeys.has(key)) {
            const rawBefore = JSON.stringify(before[key] ?? null);
            const rawAfter = JSON.stringify(after[key] ?? null);
            if (rawBefore !== rawAfter) {
                diffs.push({
                    key,
                    type: 'field',
                    label: key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
                    icon: Info,
                    beforeText: String(before[key] ?? '(Kosong)'),
                    afterText: String(after[key] ?? '(Kosong)'),
                });
            }
        }
    });

    return diffs;
}

export function AuditDiffViewer({ log }) {
    const { isDark } = useLeanTheme();
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    const [showRaw, setShowRaw] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const changes = log?.changes;
    if (!changes) {
        return (
            <div className={`p-3 text-xs italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Tidak ada data rincian untuk aktivitas ini.
            </div>
        );
    }

    // Special cases: Created, Reset Password, Archived, Restored
    if (changes.created_user) {
        const u = changes.created_user;
        const perms = u.permissions || {};
        const activePerms = Object.entries(perms)
            .filter(([_, enabled]) => Boolean(enabled))
            .map(([k]) => PERMISSION_CONFIG[k] || k);
        const roleDisplay = FIELD_CONFIG.role.format(u.role);
        const passwordModeLabel = u.password_mode === 'hash_plain'
            ? 'Password baru (di-hash Bcrypt)'
            : u.password_mode === 'generate_default'
            ? 'Password default otomatis (di-hash Bcrypt)'
            : u.password_mode === 'use_existing_hash'
            ? 'Hash Bcrypt existing dari Sheet'
            : null;

        return (
            <div className="space-y-3 pt-1">
                {changes.source && (
                    <div className={`px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 ${
                        isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}>
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        <span>Sumber: <strong>{changes.source}</strong> {changes.row ? `(Baris #${changes.row})` : ''}</span>
                    </div>
                )}
                <div className={`p-3 rounded-xl border text-xs space-y-2 ${
                    isDark ? 'bg-slate-900/90 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'
                }`}>
                    <div className={`flex items-center gap-1.5 font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Pengguna Baru Berhasil Didaftarkan</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Email:</span>
                            <span className={`font-mono font-medium break-all ${isDark ? 'text-white' : 'text-slate-900'}`}>{u.email}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Role & Departemen:</span>
                            <span className={`font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                {roleDisplay} — {u.department || 'Resort'}{u.subdivision ? ` (${u.subdivision})` : ''}
                            </span>
                        </div>
                        {(u.whatsapp_number || passwordModeLabel || u.is_active === false) && (
                            <>
                                {u.whatsapp_number && (
                                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Nomor WhatsApp:</span>
                                        <span className={`font-mono font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>{u.whatsapp_number}</span>
                                    </div>
                                )}
                                {passwordModeLabel && (
                                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Password Awal:</span>
                                        <span className={`font-semibold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>{passwordModeLabel}</span>
                                    </div>
                                )}
                                {u.is_active === false && (
                                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-rose-950/30 border-rose-500/30' : 'bg-rose-50 border-rose-200'}`}>
                                        <span className={`block text-[10px] ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>Status Akun:</span>
                                        <span className={`font-bold ${isDark ? 'text-rose-200' : 'text-rose-800'}`}>Nonaktif</span>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    {activePerms.length > 0 && (
                        <div className="pt-1">
                            <span className={`text-[10px] block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Hak Akses Aktif:</span>
                            <div className="flex flex-wrap gap-1">
                                {activePerms.map((permName, idx) => (
                                    <span key={idx} className={`px-2 py-0.5 rounded text-[10px] border ${
                                        isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                    }`}>
                                        ✓ {permName}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (changes.reset_to || log.action === 'PASSWORD_RESET') {
        const newPass = changes.reset_to;
        return (
            <div className="space-y-3 pt-1">
                <div className={`p-3 rounded-xl border text-xs space-y-2 ${
                    isDark ? 'bg-slate-900/90 border-amber-500/30' : 'bg-amber-50/70 border-amber-200'
                }`}>
                    <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>
                        <KeyRound className="h-4 w-4" />
                        <span>Reset Password Akun</span>
                    </div>
                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        Password akun berhasil direset oleh Administrator.
                    </p>
                    {newPass && (
                        <div className={`flex items-center justify-between p-2 rounded-lg border ${
                            isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                        }`}>
                            <div className="flex items-center gap-2">
                                <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Sandi Baru:</span>
                                <span className={`font-mono text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    {showPassword ? newPass : '••••••••••••'}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className={`p-1 rounded cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                                title={showPassword ? 'Sembunyikan' : 'Tampilkan'}
                            >
                                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (log.action === 'BATCH_USERS_SYNCED_FROM_SHEET') {
        const appliedList = Array.isArray(changes.applied_changes) ? changes.applied_changes : [];
        const createdCount = changes.created_count ?? 0;
        const updatedCount = changes.updated_count ?? 0;
        const skippedCount = changes.skipped_count;
        const totalHashed = changes.hashed_passwords ?? 0;
        const hasSeparatedPass = changes.password_updated_count !== undefined || changes.new_account_passwords !== undefined;
        const pwUpdatedCount = changes.password_updated_count ?? 0;
        const pwNewCount = changes.new_account_passwords ?? 0;
        const profileOnlyUpdatedCount = Math.max(0, updatedCount - pwUpdatedCount);

        const createdNames = [];
        const pwUpdatedNames = [];
        const profileOnlyNames = [];
        appliedList.forEach((item) => {
            if (!item?.name) return;
            const diffs = Array.isArray(item.diffs) ? item.diffs : [];
            const hasPassDiff = diffs.some((d) => d.field === 'password');
            if (item.action === 'created') {
                createdNames.push(item.name);
            } else if (hasPassDiff) {
                pwUpdatedNames.push(item.name);
            } else {
                profileOnlyNames.push(item.name);
            }
        });

        const pwEquationParts = [];
        if (pwUpdatedCount > 0) pwEquationParts.push(`${pwUpdatedCount} ganti password akun lama`);
        if (pwNewCount > 0) pwEquationParts.push(`${pwNewCount} password awal akun baru`);

        return (
            <div className={`p-3.5 rounded-xl border text-xs space-y-3 ${
                isDark ? 'bg-slate-900/90 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'
            }`}>
                <div className={`flex items-center justify-between gap-2 flex-wrap font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-800'}`}>
                    <div className="flex items-center gap-2 flex-wrap">
                        <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
                        <span>Sinkronisasi Massal dari Google Spreadsheet</span>
                        {changes.reconstructed_from_logs && (
                            <span className={`text-[9.5px] font-semibold px-2 py-0.5 rounded-full border ${
                                isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-300 text-slate-600'
                            }`}>
                                Direkonstruksi dari log individual
                            </span>
                        )}
                    </div>
                    {skippedCount !== undefined && (
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                            isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-600'
                        }`}>
                            Tetap / Sesuai: {skippedCount}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Akun Baru:</span>
                        <span className="font-bold text-emerald-500">{createdCount}</span>
                        {hasSeparatedPass && pwNewCount > 0 && (
                            <span className={`block text-[9.5px] mt-0.5 ${isDark ? 'text-emerald-300/80' : 'text-emerald-700'}`}>
                                {pwNewCount} pass awal di-hash
                            </span>
                        )}
                    </div>
                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Akun Diperbarui:</span>
                        <span className="font-bold text-sky-500">{updatedCount}</span>
                        {hasSeparatedPass && updatedCount > 0 && (
                            <span className={`block text-[9.5px] mt-0.5 ${isDark ? 'text-sky-300/80' : 'text-sky-700'}`}>
                                {[
                                    pwUpdatedCount > 0 ? `${pwUpdatedCount} ganti pass` : null,
                                    profileOnlyUpdatedCount > 0 ? `${profileOnlyUpdatedCount} ubah data saja` : null,
                                ].filter(Boolean).join(', ')}
                            </span>
                        )}
                    </div>
                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            Total Password Di-Hash:
                        </span>
                        <span className="font-bold text-amber-500">{totalHashed}</span>
                        {hasSeparatedPass && totalHashed > 0 && pwEquationParts.length > 0 && (
                            <span className={`block text-[9.5px] mt-0.5 ${isDark ? 'text-amber-300/90' : 'text-amber-700'}`}>
                                {pwUpdatedCount} ganti pass + {pwNewCount} akun baru
                            </span>
                        )}
                    </div>
                    <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                        <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Error / Kendala:</span>
                        <span className={`font-bold ${changes.errors_count > 0 ? 'text-rose-500' : 'text-slate-400'}`}>{changes.errors_count ?? 0}</span>
                    </div>
                </div>

                {(createdCount > 0 || updatedCount > 0 || totalHashed > 0) && (
                    <div className={`p-2.5 rounded-lg border text-[11px] space-y-1 leading-relaxed ${
                        isDark ? 'bg-slate-950/70 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700'
                    }`}>
                        <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                            Ringkasan Kejadian
                        </div>
                        <p>
                            {totalHashed > 0 && hasSeparatedPass && pwEquationParts.length > 0 ? (
                                <>
                                    Total <strong>{totalHashed} password di-hash</strong> (
                                    <strong>{pwEquationParts.join(' + ')}</strong>)
                                    {skippedCount !== undefined && skippedCount > 0 ? `, sementara ${skippedCount} akun lain tidak berubah.` : '.'}
                                </>
                            ) : (
                                <>
                                    Diproses <strong>{createdCount} akun baru</strong> dan <strong>{updatedCount} akun diperbarui</strong>
                                    {totalHashed > 0 ? ` (${totalHashed} password di-hash)` : ''}
                                    {skippedCount !== undefined && skippedCount > 0 ? `, ${skippedCount} akun lain tetap.` : '.'}
                                </>
                            )}
                        </p>
                        {appliedList.length > 0 && (
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] pt-0.5">
                                {createdNames.length > 0 && (
                                    <span>
                                        <strong className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>Akun baru:</strong>{' '}
                                        {createdNames.join(', ')}
                                    </span>
                                )}
                                {pwUpdatedNames.length > 0 && (
                                    <span>
                                        <strong className={isDark ? 'text-amber-300' : 'text-amber-700'}>Ganti password:</strong>{' '}
                                        {pwUpdatedNames.join(', ')}
                                    </span>
                                )}
                                {profileOnlyNames.length > 0 && (
                                    <span>
                                        <strong className={isDark ? 'text-sky-300' : 'text-sky-700'}>Ubah data saja:</strong>{' '}
                                        {profileOnlyNames.join(', ')}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {appliedList.length > 0 ? (
                    <div className="space-y-1.5">
                        <span className={`text-[10px] font-bold uppercase tracking-wider block ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                            Rincian Perubahan Per Akun ({appliedList.length}):
                        </span>
                        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                            {appliedList.map((item, idx) => {
                                const isCreatedItem = item.action === 'created';
                                const itemDiffs = Array.isArray(item.diffs) ? item.diffs : [];
                                const hasPassDiff = itemDiffs.some((d) => d.field === 'password');
                                const hasOtherDiff = itemDiffs.some((d) => d.field !== 'password');

                                let itemBadgeText = 'Ubah Data';
                                let itemBadgeClass = isDark
                                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                                    : 'bg-sky-100 text-sky-800 border-sky-200';
                                if (isCreatedItem) {
                                    itemBadgeText = 'Akun Baru';
                                    itemBadgeClass = isDark
                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                        : 'bg-emerald-100 text-emerald-800 border-emerald-200';
                                } else if (hasPassDiff && hasOtherDiff) {
                                    itemBadgeText = 'Data & Password';
                                    itemBadgeClass = isDark
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                        : 'bg-amber-100 text-amber-800 border-amber-200';
                                } else if (hasPassDiff) {
                                    itemBadgeText = 'Ganti Password';
                                    itemBadgeClass = isDark
                                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                        : 'bg-amber-100 text-amber-800 border-amber-200';
                                }

                                return (
                                    <div
                                        key={`${item.row || idx}-${item.email || item.name || idx}`}
                                        className={`p-2.5 rounded-lg border space-y-1.5 ${
                                            isDark ? 'bg-slate-950/90 border-slate-800' : 'bg-white border-slate-200'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {item.row && (
                                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold border ${
                                                        isDark ? 'bg-slate-900 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'
                                                    }`}>
                                                        Baris #{item.row}
                                                    </span>
                                                )}
                                                <span className={`font-bold text-xs truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                    {item.name}
                                                </span>
                                                {item.email && (
                                                    <span className={`text-[10px] font-mono truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        ({item.email})
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1">
                                                {isCreatedItem && hasPassDiff && (
                                                    <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                                                        isDark ? 'bg-teal-500/15 text-teal-300 border-teal-500/30' : 'bg-teal-50 text-teal-700 border-teal-200'
                                                    }`}>
                                                        +Pass Awal
                                                    </span>
                                                )}
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${itemBadgeClass}`}>
                                                    {itemBadgeText}
                                                </span>
                                            </div>
                                        </div>

                                        {itemDiffs.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                                {itemDiffs.map((d, dIdx) => (
                                                    <span
                                                        key={`${d.field || dIdx}-${dIdx}`}
                                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                                                            d.sensitive
                                                                ? (isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 font-semibold' : 'bg-amber-50 text-amber-800 border-amber-200 font-semibold')
                                                                : (isDark ? 'bg-slate-900 text-slate-300 border-slate-800' : 'bg-slate-50 text-slate-700 border-slate-200')
                                                        }`}
                                                    >
                                                        <strong>{d.label}:</strong>
                                                        {d.before ? (
                                                            <>
                                                                <span>{d.before}</span>
                                                                <span>→</span>
                                                                <span>{d.after}</span>
                                                            </>
                                                        ) : (
                                                            <span>{d.after}</span>
                                                        )}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ) : (
                    ((changes.created_count ?? 0) > 0 || (changes.updated_count ?? 0) > 0) && (
                        <p className={`text-[10.5px] italic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            Log sinkronisasi lama tidak menyimpan daftar ringkasan per akun — rincian setiap akun tercatat pada entri log individual tepat di bawah baris ini.
                        </p>
                    )
                )}

                {changes.spreadsheet_id && (
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                        ID Spreadsheet: {changes.spreadsheet_id}
                    </div>
                )}
            </div>
        );
    }

    if (['BATCH_PERMISSIONS_UPDATED', 'USER_PERMISSIONS_BATCH_UPDATED'].includes(log.action)) {
        const accountCount = changes.account_count || changes.accounts?.length || 0;
        const accounts = changes.accounts || [];
        const permChanges = changes.permission_changes || {};
        const actionApplied = changes.action_applied || 'set';

        return (
            <div className="space-y-3 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-3 shadow-md ${
                    isDark ? 'bg-slate-900/90 border-emerald-500/30' : 'bg-slate-50 border-emerald-200'
                }`}>
                    <div className={`flex items-center justify-between gap-2 flex-wrap pb-2 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                        <div className="flex items-center gap-2">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center border shrink-0 ${
                                isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            }`}>
                                <Sliders className="h-4 w-4" />
                            </div>
                            <div>
                                <span className={`font-semibold text-xs sm:text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    Laporan Perubahan Izin Massal
                                </span>
                                <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    Diterapkan serentak untuk {accountCount} akun
                                </p>
                            </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums bg-emerald-600 text-white keep-white">
                            {accountCount} AKUN
                        </span>
                    </div>

                    <div className="space-y-1.5">
                        <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                            Izin yang Diubah:
                        </span>
                        {actionApplied === 'reset_default' ? (
                            <div className={`p-2 rounded-lg border text-xs flex items-center gap-1.5 ${
                                isDark ? 'bg-sky-950/30 border-sky-500/30 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-800'
                            }`}>
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Seluruh izin direset kembali ke standar default role akun masing-masing.</span>
                            </div>
                        ) : Object.keys(permChanges).length > 0 ? (
                            <div className="space-y-1.5">
                                {Object.entries(permChanges).map(([permKey, permVal]) => {
                                    const label = PERMISSION_CONFIG[permKey] || permKey;
                                    const isEnabled = Boolean(permVal);
                                    return (
                                        <div 
                                            key={permKey}
                                            className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                                                isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                                            }`}
                                        >
                                            <span className={`text-xs font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}>{label}</span>
                                            {isEnabled ? (
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                    isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                }`}>
                                                    <CheckCircle2 className="h-3 w-3" /> DIAKTIFKAN (ON)
                                                </span>
                                            ) : (
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                    isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'
                                                }`}>
                                                    <XCircle className="h-3 w-3" /> DINONAKTIFKAN (OFF)
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                Izin diperbarui secara serentak.
                            </div>
                        )}
                    </div>

                    {accounts.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                Daftar Akun yang Diperbarui ({accounts.length}):
                            </span>
                            <div className={`flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border ${
                                isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'
                            }`}>
                                {accounts.map((acc, idx) => (
                                    <span 
                                        key={acc.id || idx}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
                                            isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800'
                                        }`}
                                    >
                                        <span className="font-semibold">{acc.name}</span>
                                        {acc.department && (
                                            <span className={`text-[9px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>({acc.department})</span>
                                        )}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (['BATCH_USERS_ARCHIVED', 'BATCH_USERS_RESTORED'].includes(log.action)) {
        const isArchivedBatch = log.action === 'BATCH_USERS_ARCHIVED';
        const accountCount = changes.account_count || changes.accounts?.length || 0;
        const accounts = changes.accounts || [];
        const skippedAccounts = changes.skipped_accounts || [];

        return (
            <div className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                isArchivedBatch
                    ? (isDark ? 'bg-rose-950/25 border-rose-500/30' : 'bg-rose-50 border-rose-200')
                    : (isDark ? 'bg-purple-950/25 border-purple-500/30' : 'bg-purple-50 border-purple-200')
            }`}>
                <div className={`flex items-center justify-between gap-2 flex-wrap font-bold ${
                    isArchivedBatch
                        ? (isDark ? 'text-rose-400' : 'text-rose-700')
                        : (isDark ? 'text-purple-300' : 'text-purple-800')
                }`}>
                    <div className="flex items-center gap-1.5">
                        {isArchivedBatch ? <Trash2 className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                        <span>{isArchivedBatch ? 'Arsip / Nonaktifkan Akun Massal' : 'Pemulihan Akun Massal'}</span>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums text-white keep-white ${
                        isArchivedBatch ? 'bg-rose-600' : 'bg-purple-600'
                    }`}>
                        {accountCount} AKUN
                    </span>
                </div>

                {accounts.length > 0 && (
                    <div className={`flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border ${
                        isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'
                    }`}>
                        {accounts.map((acc, idx) => (
                            <span
                                key={acc.id || idx}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] border ${
                                    isDark ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                            >
                                <span className="font-semibold">{acc.name}</span>
                                {acc.department && (
                                    <span className={`text-[9px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>({acc.department})</span>
                                )}
                            </span>
                        ))}
                    </div>
                )}

                {skippedAccounts.length > 0 && (
                    <p className={`text-[10.5px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        Dilewati: {skippedAccounts.join(', ')}
                    </p>
                )}
            </div>
        );
    }

    if (changes.archived_user || log.action === 'USER_ARCHIVED') {
        return (
            <div className={`p-3 rounded-xl border text-xs space-y-1 ${
                isDark ? 'bg-rose-950/25 border-rose-500/30' : 'bg-rose-50 border-rose-200'
            }`}>
                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-rose-400' : 'text-rose-700'}`}>
                    <Trash2 className="h-4 w-4" />
                    <span>Akun Dinonaktifkan (Soft Delete)</span>
                </div>
                <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-rose-900/80'}`}>
                    Pengguna dinonaktifkan sementara dan tidak dapat login ke sistem. Seluruh data pelaporan, relasi, dan riwayat tugas tetap terjaga aman.
                </p>
            </div>
        );
    }

    if (changes.restored_user || log.action === 'USER_RESTORED') {
        return (
            <div className={`p-3 rounded-xl border text-xs space-y-1 ${
                isDark ? 'bg-purple-950/25 border-purple-500/30' : 'bg-purple-50 border-purple-200'
            }`}>
                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-purple-300' : 'text-purple-800'}`}>
                    <RotateCcw className="h-4 w-4" />
                    <span>Akun Berhasil Dipulihkan</span>
                </div>
                <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-purple-900/80'}`}>
                    Pengguna telah dikembalikan ke daftar staf aktif dan dapat kembali login serta mengakses sistem sesuai izinnya.
                </p>
            </div>
        );
    }

    const renderRawJsonToggle = () => (
        <>
            <div className="pt-1 text-right">
                <button
                    type="button"
                    onClick={() => setShowRaw(!showRaw)}
                    className={`inline-flex items-center gap-1 text-[10px] transition-colors cursor-pointer ${
                        isDark ? 'text-slate-400 hover:text-emerald-300' : 'text-slate-500 hover:text-emerald-700'
                    }`}
                >
                    <Code className="h-3 w-3" />
                    <span>{showRaw ? (isEn ? 'Hide Technical JSON' : 'Sembunyikan JSON Teknis') : (isEn ? 'View Raw JSON Data' : 'Lihat Data JSON Mentah')}</span>
                </button>
            </div>

            {showRaw && (
                <div className={`mt-1 p-2.5 rounded-lg border text-[10px] font-mono overflow-x-auto ${
                    isDark ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-900 border-slate-700 text-slate-100'
                }`}>
                    <pre className="whitespace-pre-wrap leading-relaxed">
                        {JSON.stringify(changes, null, 2)}
                    </pre>
                </div>
            )}
        </>
    );

    if (log.action === 'EMPLOYEES_EXPORTED_TO_SHEET') {
        return (
            <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                isDark ? 'bg-slate-900/90 border-teal-500/30' : 'bg-teal-50/70 border-teal-200'
            }`}>
                <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-teal-400' : 'text-teal-800'}`}>
                    <FileSpreadsheet className="h-4 w-4 text-teal-500" />
                    <span>Ekspor Data Karyawan ke Google Spreadsheet</span>
                </div>
                <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-teal-900/80'}`}>
                    Sebanyak <strong>{changes.count ?? 0} akun karyawan</strong> berhasil diekspor lengkap dengan hash kata sandi Bcrypt ke tab <em>Data Karyawan</em>.
                </p>
                {changes.spreadsheet_id && (
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                        ID Spreadsheet: {changes.spreadsheet_id}
                    </div>
                )}
            </div>
        );
    }

    // WhatsApp template edits & toggles
    if (log.action === 'wa_template_updated' || log.action === 'wa_template_toggled') {
        const hasStatusChange = Boolean(changes.is_enabled && typeof changes.is_enabled === 'object');
        const hasBodyChange = Boolean(changes.body && typeof changes.body === 'object');
        const formatWaStatus = (val) => {
            const active = val === 'aktif' || val === true || val === 1;
            return active ? (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                    isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}>
                    <CheckCircle2 className="h-3 w-3" /> Aktif
                </span>
            ) : (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                    isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'
                }`}>
                    <XCircle className="h-3 w-3" /> Nonaktif
                </span>
            );
        };

        return (
            <div className="space-y-2.5 pt-1">
                <div className={`p-3 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                }`}>
                    <div className={`flex items-center gap-2 text-xs font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                        <div className={`p-1 rounded-md ${isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-100 text-emerald-700'}`}>
                            <MessageSquare className="h-3.5 w-3.5" />
                        </div>
                        <span>Perubahan Template Pesan WhatsApp</span>
                    </div>

                    {!hasStatusChange && !hasBodyChange && (
                        <div className={`p-2.5 rounded-lg border text-xs ${
                            isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}>
                            Template disimpan tanpa perubahan teks maupun status.
                        </div>
                    )}

                    {hasStatusChange && (
                        <div className="space-y-1.5">
                            <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                Status Notifikasi
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                                <div className={`p-2.5 rounded-lg border space-y-1 ${
                                    isDark ? 'bg-rose-950/20 border-rose-500/20' : 'bg-rose-50 border-rose-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>
                                        Sebelum
                                    </span>
                                    {formatWaStatus(changes.is_enabled.from)}
                                </div>
                                <div className={`flex justify-center ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                    <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                </div>
                                <div className={`p-2.5 rounded-lg border space-y-1 ${
                                    isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>
                                        Sesudah
                                    </span>
                                    {formatWaStatus(changes.is_enabled.to)}
                                </div>
                            </div>
                        </div>
                    )}

                    {hasBodyChange && (
                        <div className="space-y-1.5">
                            <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                Teks Pesan (Cuplikan Perubahan)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className={`p-3 rounded-lg border space-y-1.5 ${
                                    isDark ? 'bg-rose-950/20 border-rose-500/25' : 'bg-rose-50/80 border-rose-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/90' : 'text-rose-700'}`}>
                                        Sebelum
                                    </span>
                                    <p className={`whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed ${
                                        isDark ? 'text-rose-100' : 'text-rose-900'
                                    }`}>
                                        {changes.body.from || '(Kosong)'}
                                    </p>
                                </div>
                                <div className={`p-3 rounded-lg border space-y-1.5 ${
                                    isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50/80 border-emerald-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/90' : 'text-emerald-700'}`}>
                                        Sesudah
                                    </span>
                                    <p className={`whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed ${
                                        isDark ? 'text-emerald-100' : 'text-emerald-900'
                                    }`}>
                                        {changes.body.to || '(Kosong)'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // WhatsApp template reset (single or all)
    if (log.action === 'wa_template_reset' || log.action === 'wa_templates_reset_all') {
        const isAll = log.action === 'wa_templates_reset_all';
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    isDark ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-amber-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                        <RotateCcw className="h-4 w-4 shrink-0" />
                        <span>{isAll ? 'Reset Semua Template Pesan WhatsApp' : 'Reset Template Pesan WhatsApp ke Default'}</span>
                    </div>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-amber-100/90' : 'text-amber-900/90'}`}>
                        {isAll ? (
                            <>Sebanyak <strong>{changes.reset_count ?? 0} template kustom</strong> telah dikembalikan ke format bawaan sistem.</>
                        ) : (
                            <>Template <code className="px-1.5 py-0.5 rounded bg-black/10 font-mono">{changes.key || '-'}</code> dikembalikan ke teks &amp; status bawaan sistem.</>
                        )}
                    </p>
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Department created
    if (log.action === 'department_created') {
        const subs = Array.isArray(changes.subdivisions) ? changes.subdivisions : [];
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-3 ${
                    isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                        <Plus className="h-4 w-4 shrink-0" />
                        <span>Departemen Baru Ditambahkan</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Nama Sistem</span>
                            <span className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{changes.name || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Label Tampilan</span>
                            <span className={`font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>{changes.display_label || changes.name || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Kode Singkat</span>
                            <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>{changes.short_code || '-'}</span>
                        </div>
                    </div>
                    {subs.length > 0 && (
                        <div className="space-y-1">
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Subdivisi ({subs.length}):</span>
                            <div className="flex flex-wrap gap-1.5">
                                {subs.map((sub, idx) => (
                                    <span key={idx} className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                                        isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-white text-emerald-800 border-emerald-200'
                                    }`}>
                                        {sub}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Department updated
    if (log.action === 'department_updated') {
        const before = changes.before || {};
        const after = changes.after || {};
        const fields = [
            { key: 'display_label', label: 'Label Tampilan', type: 'text' },
            { key: 'short_code', label: 'Kode Singkat', type: 'mono' },
            { key: 'color_bg', label: 'Warna Badge', type: 'color' },
            { key: 'is_active', label: 'Status Departemen', type: 'status' },
        ];
        const changedFields = fields.filter((f) => before[f.key] !== after[f.key]);
        const beforeSubs = Array.isArray(before.subdivisions) ? before.subdivisions : [];
        const afterSubs = Array.isArray(after.subdivisions) ? after.subdivisions : [];
        const subsChanged = JSON.stringify(beforeSubs) !== JSON.stringify(afterSubs);
        const addedSubs = afterSubs.filter((s) => !beforeSubs.includes(s));
        const removedSubs = beforeSubs.filter((s) => !afterSubs.includes(s));

        return (
            <div className="space-y-2.5 pt-1">
                <div className={`p-3.5 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex items-center gap-2 text-xs font-bold ${isDark ? 'text-sky-300' : 'text-sky-800'}`}>
                            <div className={`p-1 rounded-md ${isDark ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-100 text-sky-700'}`}>
                                <Building2 className="h-3.5 w-3.5" />
                            </div>
                            <span>Pembaruan Pengaturan Departemen</span>
                        </div>
                        {Number(changes.synced_users) > 0 && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}>
                                {changes.synced_users} akun staf ikut diperbarui otomatis
                            </span>
                        )}
                    </div>

                    {changedFields.length === 0 && !subsChanged && (
                        <div className={`p-2.5 rounded-lg border text-xs ${
                            isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}>
                            Disimpan tanpa perubahan nilai pada pengaturan departemen.
                        </div>
                    )}

                    {changedFields.map((f) => {
                        const renderVal = (val) => {
                            if (f.type === 'color') {
                                return (
                                    <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold">
                                        <span
                                            className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                                            style={{ backgroundColor: val || '#607D8B' }}
                                        />
                                        <span>{val || '-'}</span>
                                    </span>
                                );
                            }
                            if (f.type === 'status') {
                                const active = Boolean(val);
                                return (
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                        active
                                            ? isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                            : isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'
                                    }`}>
                                        {active ? 'Aktif' : 'Nonaktif'}
                                    </span>
                                );
                            }
                            return (
                                <span className={`text-[11px] ${f.type === 'mono' ? 'font-mono font-bold' : 'font-semibold'}`}>
                                    {val || '(Kosong)'}
                                </span>
                            );
                        };

                        return (
                            <div key={f.key} className="space-y-1">
                                <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                    {f.label}
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                                    <div className={`p-2 rounded-lg border space-y-0.5 ${
                                        isDark ? 'bg-rose-950/20 border-rose-500/20 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
                                    }`}>
                                        <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>Sebelum</span>
                                        {renderVal(before[f.key])}
                                    </div>
                                    <div className={`flex justify-center ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                        <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                    </div>
                                    <div className={`p-2 rounded-lg border space-y-0.5 ${
                                        isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    }`}>
                                        <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>Sesudah</span>
                                        {renderVal(after[f.key])}
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {subsChanged && (
                        <div className="space-y-1.5">
                            <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                Daftar Subdivisi
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className={`p-2.5 rounded-lg border space-y-1.5 ${
                                    isDark ? 'bg-rose-950/20 border-rose-500/20' : 'bg-rose-50 border-rose-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>
                                        Sebelum ({beforeSubs.length})
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                        {beforeSubs.map((sub, idx) => {
                                            const removed = removedSubs.includes(sub);
                                            return (
                                                <span key={idx} className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                                                    removed
                                                        ? isDark ? 'bg-rose-500/25 text-rose-200 border-rose-400/40 line-through' : 'bg-rose-100 text-rose-800 border-rose-300 line-through'
                                                        : isDark ? 'bg-slate-900 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-200'
                                                }`}>
                                                    {sub}
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                                <div className={`p-2.5 rounded-lg border space-y-1.5 ${
                                    isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                                }`}>
                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>
                                        Sesudah ({afterSubs.length})
                                    </span>
                                    <div className="flex flex-wrap gap-1">
                                        {afterSubs.map((sub, idx) => {
                                            const added = addedSubs.includes(sub);
                                            return (
                                                <span key={idx} className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                                                    added
                                                        ? isDark ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40 font-bold' : 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold'
                                                        : isDark ? 'bg-slate-900 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-200'
                                                }`}>
                                                    {added ? `+ ${sub}` : sub}
                                                </span>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Department deleted
    if (log.action === 'department_deleted') {
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    isDark ? 'bg-rose-950/20 border-rose-500/30' : 'bg-rose-50 border-rose-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-rose-300' : 'text-rose-800'}`}>
                        <Trash2 className="h-4 w-4 shrink-0" />
                        <span>Departemen Dihapus Permanen</span>
                    </div>
                    <p className={`text-[11px] ${isDark ? 'text-rose-100/90' : 'text-rose-900'}`}>
                        Departemen <strong>{changes.display_label || changes.name || '-'}</strong>{' '}
                        {changes.name && changes.display_label && changes.name !== changes.display_label && (
                            <span className="font-mono text-[10px] opacity-80">({changes.name})</span>
                        )}{' '}
                        telah dihapus dari katalog sistem.
                    </p>
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Subdivision added / renamed / removed
    if (['subdivision_added', 'subdivision_renamed', 'subdivision_removed'].includes(log.action)) {
        const isAdded = log.action === 'subdivision_added';
        const isRenamed = log.action === 'subdivision_renamed';
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    isAdded
                        ? isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'
                        : isRenamed
                        ? isDark ? 'bg-sky-950/20 border-sky-500/30' : 'bg-sky-50/70 border-sky-200'
                        : isDark ? 'bg-rose-950/20 border-rose-500/30' : 'bg-rose-50/70 border-rose-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${
                        isAdded
                            ? isDark ? 'text-emerald-300' : 'text-emerald-800'
                            : isRenamed
                            ? isDark ? 'text-sky-300' : 'text-sky-800'
                            : isDark ? 'text-rose-300' : 'text-rose-800'
                    }`}>
                        <Tag className="h-4 w-4 shrink-0" />
                        <span>
                            {isAdded
                                ? 'Subdivisi Ditambahkan'
                                : isRenamed
                                ? 'Subdivisi Diubah Namanya'
                                : 'Subdivisi Dihapus'}
                        </span>
                    </div>
                    <div className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        Departemen: <strong>{changes.department || '-'}</strong>
                    </div>

                    {isRenamed ? (
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                            <div className={`p-2 rounded-lg border ${isDark ? 'bg-rose-950/20 border-rose-500/20 text-rose-200' : 'bg-white border-rose-200 text-rose-900'}`}>
                                <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>Sebelum</span>
                                <span className="font-mono text-[11px] line-through">{changes.from || '-'}</span>
                            </div>
                            <div className={`flex justify-center ${isDark ? 'text-sky-400' : 'text-sky-600'}`}>
                                <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                            </div>
                            <div className={`p-2 rounded-lg border ${isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200' : 'bg-white border-emerald-200 text-emerald-900'}`}>
                                <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>Sesudah</span>
                                <span className="font-mono text-[11px] font-semibold">{changes.to || '-'}</span>
                            </div>
                        </div>
                    ) : (
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold text-[11px] ${
                            isAdded
                                ? isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-white text-emerald-800 border-emerald-300'
                                : isDark ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : 'bg-white text-rose-800 border-rose-300'
                        }`}>
                            <span>{isAdded ? `+ ${changes.subdivision}` : `- ${changes.subdivision}`}</span>
                        </div>
                    )}

                    {Number(changes.synced_users) > 0 && (
                        <p className={`text-[11px] ${isDark ? 'text-sky-300' : 'text-sky-800'}`}>
                            {changes.synced_users} akun staf ikut diperbarui otomatis.
                        </p>
                    )}
                    {Number(changes.affected_users) > 0 && (
                        <p className={`text-[11px] ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                            Catatan: {changes.affected_users} akun staf sebelumnya tercatat pada subdivisi ini.
                        </p>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Issue edited / updated
    if (log.action === 'ISSUE_UPDATED') {
        const fieldEntries = changes.changes && typeof changes.changes === 'object'
            ? Object.entries(changes.changes)
            : [];
        const restoredLocked = changes.restored_locked_columns && typeof changes.restored_locked_columns === 'object' && !Array.isArray(changes.restored_locked_columns)
            ? Object.entries(changes.restored_locked_columns)
            : [];
        const isFromSheet = String(changes.source || '').toLowerCase().includes('google sheet') || restoredLocked.length > 0;
        const headerTitle = isFromSheet && fieldEntries.length > 0 && restoredLocked.length > 0
            ? (isEn ? 'Pull & Restore Google Sheet Columns' : 'Tarik Edit & Restore Kolom Google Sheet')
            : isFromSheet && restoredLocked.length > 0
            ? (isEn ? 'Restore Locked Columns in Google Sheet' : 'Restore Kolom Terkunci di Google Sheet')
            : isFromSheet && fieldEntries.length > 0
            ? (isEn ? 'Pull Safe Text Edits from Google Sheet' : 'Tarik Edit Teks dari Google Sheet')
            : (isEn ? 'Issue Ticket Data Changes' : 'Perubahan Data Tiket Isu');
        const headerAccentClass = isFromSheet && restoredLocked.length > 0
            ? isDark ? 'text-amber-300' : 'text-amber-900'
            : isFromSheet && fieldEntries.length > 0
            ? isDark ? 'text-emerald-300' : 'text-emerald-800'
            : isDark ? 'text-sky-300' : 'text-sky-800';
        const headerIconWrapClass = isFromSheet && restoredLocked.length > 0
            ? isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-100 text-amber-700'
            : isFromSheet && fieldEntries.length > 0
            ? isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
            : isDark ? 'bg-sky-500/15 text-sky-400' : 'bg-sky-100 text-sky-700';
        const HeaderIcon = isFromSheet && restoredLocked.length > 0 && fieldEntries.length === 0
            ? RotateCcw
            : isFromSheet
            ? FileSpreadsheet
            : Sliders;
        return (
            <div className="space-y-2.5 pt-1">
                <div className={`p-3.5 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex items-center gap-2 text-xs font-bold ${headerAccentClass}`}>
                            <div className={`p-1 rounded-md ${headerIconWrapClass}`}>
                                <HeaderIcon className="h-3.5 w-3.5" />
                            </div>
                            <span>{headerTitle}</span>
                        </div>
                        {changes.edit_number && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                isDark ? 'bg-sky-500/15 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-800 border-sky-200'
                            }`}>
                                Edit #{changes.edit_number}
                            </span>
                        )}
                    </div>

                    {changes.source && (
                        <div className={`px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 ${
                            isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        }`}>
                            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            <span>{isEn ? 'Source:' : 'Sumber:'} <strong>{changes.source}</strong></span>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Ticket Code' : 'Kode Tiket'}</span>
                            <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>#{changes.issue_code || changes.issue_id || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border sm:col-span-2 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Title & Location' : 'Judul & Lokasi'}</span>
                            <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                {changes.title || '-'}{changes.location ? ` • ${changes.location}` : ''}
                            </span>
                        </div>
                    </div>

                    {fieldEntries.length === 0 && restoredLocked.length === 0 ? (
                        <div className={`p-2.5 rounded-lg border text-xs ${
                            isDark ? 'bg-slate-900 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}>
                            {isEn ? 'No field change details recorded.' : 'Tidak ada rincian field yang tercatat.'}
                        </div>
                    ) : fieldEntries.length > 0 ? (
                        <div className="space-y-2">
                            {fieldEntries.map(([fieldName, diffVal]) => {
                                const emptyLbl = isEn ? '(Empty)' : '(Kosong)';
                                const beforeText = typeof diffVal === 'object' && diffVal !== null
                                    ? String(diffVal.from ?? emptyLbl)
                                    : emptyLbl;
                                const afterText = typeof diffVal === 'object' && diffVal !== null
                                    ? String(diffVal.to ?? emptyLbl)
                                    : String(diffVal ?? emptyLbl);
                                return (
                                    <div key={fieldName} className="space-y-1">
                                        <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                            {fieldName}
                                        </span>
                                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-start gap-2">
                                            <div className={`p-2.5 rounded-lg border space-y-0.5 ${
                                                isDark ? 'bg-rose-950/20 border-rose-500/20 text-rose-100' : 'bg-rose-50 border-rose-200 text-rose-900'
                                            }`}>
                                                <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>{isEn ? 'Before' : 'Sebelum'}</span>
                                                <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed">{beforeText || emptyLbl}</p>
                                            </div>
                                            <div className={`flex justify-center pt-3 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                                <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                            </div>
                                            <div className={`p-2.5 rounded-lg border space-y-0.5 ${
                                                isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-100' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                            }`}>
                                                <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>{isEn ? 'After' : 'Sesudah'}</span>
                                                <p className="whitespace-pre-wrap break-words text-[11px] font-medium leading-relaxed">{afterText || emptyLbl}</p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : null}

                    {restoredLocked.length > 0 && (
                        <div className={`p-3 rounded-lg border space-y-2 ${
                            isDark ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50/70 border-amber-200'
                        }`}>
                            <div className={`flex items-center gap-1.5 text-[11px] font-bold ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                                <RotateCcw className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                <span>{isEn ? `Locked Columns Restored in Google Sheet (${restoredLocked.length})` : `Kolom Terkunci Dikembalikan di Google Sheet (${restoredLocked.length})`}</span>
                            </div>
                            <div className="space-y-2">
                                {restoredLocked.map(([colName, val]) => {
                                    const emptyLbl = isEn ? '(Empty)' : '(Kosong)';
                                    const sheetVal = typeof val === 'object' && val !== null ? String(val.sheet ?? emptyLbl) : String(val ?? emptyLbl);
                                    const restoreVal = typeof val === 'object' && val !== null ? String(val.restore_to ?? emptyLbl) : (isEn ? '(Matches Dashboard)' : '(Sesuai Dashboard)');
                                    return (
                                        <div key={colName} className="space-y-1">
                                            <span className={`text-[11px] font-semibold inline-flex items-center gap-1 ${isDark ? 'text-amber-200' : 'text-amber-900'}`}>
                                                <Lock className="h-3 w-3 opacity-75 shrink-0" />
                                                {colName}
                                            </span>
                                            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-start gap-2">
                                                <div className={`p-2 rounded-lg border space-y-0.5 ${
                                                    isDark ? 'bg-rose-950/25 border-rose-500/25 text-rose-100' : 'bg-rose-50 border-rose-200 text-rose-900'
                                                }`}>
                                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/90' : 'text-rose-700'}`}>{isEn ? 'Changed in Sheet' : 'Diubah di Sheet'}</span>
                                                    <p className="whitespace-pre-wrap break-words text-[11px] line-through opacity-90 leading-relaxed">{sheetVal || emptyLbl}</p>
                                                </div>
                                                <div className={`flex justify-center pt-2.5 ${isDark ? 'text-amber-400' : 'text-amber-600'}`}>
                                                    <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                                </div>
                                                <div className={`p-2 rounded-lg border space-y-0.5 ${
                                                    isDark ? 'bg-sky-950/25 border-sky-500/30 text-sky-100' : 'bg-sky-50 border-sky-200 text-sky-900'
                                                }`}>
                                                    <span className={`block text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-sky-400/90' : 'text-sky-700'}`}>{isEn ? 'Restored to Dashboard' : 'Dikembalikan ke Dashboard'}</span>
                                                    <p className="whitespace-pre-wrap break-words text-[11px] font-medium leading-relaxed">{restoreVal || emptyLbl}</p>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Issue reopened
    if (log.action === 'ISSUE_REOPENED') {
        const depts = Array.isArray(changes.target_departments) ? changes.target_departments : [];
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    isDark ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-amber-200'
                }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                            <RotateCcw className="h-4 w-4 shrink-0" />
                            <span>{isEn ? 'Issue Ticket Reopened' : 'Tiket Isu Dibuka Kembali (Reopen)'}</span>
                        </div>
                        {changes.reopen_count && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isDark ? 'bg-amber-500/20 text-amber-200 border-amber-500/40' : 'bg-white text-amber-800 border-amber-300'
                            }`}>
                                {isEn ? `Reopen #${changes.reopen_count}` : `Dibuka kembali ke-${changes.reopen_count}`}
                            </span>
                        )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-amber-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Ticket Code' : 'Kode Tiket'}</span>
                            <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>#{changes.issue_code || changes.issue_id || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-amber-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Target Department' : 'Departemen Tujuan'}</span>
                            <span className={`font-semibold ${isDark ? 'text-amber-200' : 'text-amber-900'}`}>{depts.length > 0 ? depts.join(', ') : '-'}</span>
                        </div>
                    </div>
                    {changes.title && (
                        <div className={`text-[11px] font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                            {isEn ? 'Title:' : 'Judul:'} {changes.title}
                        </div>
                    )}
                    {changes.reason && (
                        <div className={`p-2.5 rounded-lg border text-[11px] ${isDark ? 'bg-slate-950 border-slate-800 text-amber-100' : 'bg-white border-amber-200 text-amber-950'}`}>
                            <span className={`block text-[10px] font-semibold mb-0.5 ${isDark ? 'text-amber-400' : 'text-amber-700'}`}>{isEn ? 'Reopen Reason:' : 'Alasan Dibuka Kembali:'}</span>
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{changes.reason}</p>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Issue deleted (soft delete)
    if (log.action === 'ISSUE_DELETED') {
        const depts = Array.isArray(changes.target_departments) ? changes.target_departments : [];
        const deleteReason = changes.deletion_reason || changes.reason || '';
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    isDark ? 'bg-rose-950/20 border-rose-500/30' : 'bg-rose-50 border-rose-200'
                }`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-rose-300' : 'text-rose-800'}`}>
                            <Trash2 className="h-4 w-4 shrink-0" />
                            <span>{isEn ? 'Issue Ticket Deleted (Soft Delete)' : 'Tiket Isu Dihapus (Soft Delete)'}</span>
                        </div>
                        {changes.status_at_deletion && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isDark ? 'bg-rose-500/20 text-rose-200 border-rose-500/40' : 'bg-white text-rose-800 border-rose-300'
                            }`}>
                                {isEn ? 'Status at deletion:' : 'Status saat dihapus:'} {changes.status_at_deletion} ({changes.age_minutes ?? 0}m)
                            </span>
                        )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-rose-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Ticket Code' : 'Kode Tiket'}</span>
                            <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>#{changes.issue_code || changes.issue_id || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-rose-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Location & Department' : 'Lokasi & Departemen'}</span>
                            <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                {changes.location || '-'}{depts.length > 0 ? ` • ${depts.join(', ')}` : ''}
                            </span>
                        </div>
                    </div>
                    {changes.title && (
                        <div className={`text-[11px] font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                            {isEn ? 'Title:' : 'Judul:'} {changes.title}
                        </div>
                    )}
                    {deleteReason && (
                        <div className={`p-2.5 rounded-lg border text-[11px] ${isDark ? 'bg-slate-950 border-slate-800 text-rose-100' : 'bg-white border-rose-200 text-rose-950'}`}>
                            <span className={`block text-[10px] font-semibold mb-0.5 ${isDark ? 'text-rose-400' : 'text-rose-700'}`}>{isEn ? 'Deletion Reason:' : 'Alasan Penghapusan:'}</span>
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{deleteReason}</p>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Issue delete requested / rejected
    if (log.action === 'ISSUE_DELETE_REQUESTED' || log.action === 'ISSUE_DELETE_REQUEST_REJECTED') {
        const isRejected = log.action === 'ISSUE_DELETE_REQUEST_REJECTED';
        const reasonText = isRejected ? (changes.rejection_reason || '') : (changes.reason || '');
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    isRejected
                        ? isDark ? 'bg-orange-950/20 border-orange-500/30' : 'bg-orange-50 border-orange-200'
                        : isDark ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-amber-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${
                        isRejected
                            ? isDark ? 'text-orange-300' : 'text-orange-800'
                            : isDark ? 'text-amber-300' : 'text-amber-800'
                    }`}>
                        <Shield className="h-4 w-4 shrink-0" />
                        <span>{isRejected ? (isEn ? 'Ticket Delete Request Rejected by Admin' : 'Pengajuan Hapus Tiket Ditolak Admin') : (isEn ? 'Ticket Delete Request to Admin' : 'Pengajuan Hapus Tiket ke Admin')}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{isEn ? 'Ticket Code' : 'Kode Tiket'}</span>
                            <span className={`font-mono font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>#{changes.issue_code || changes.issue_id || '-'}</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'}`}>
                            <span className={`block text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isRejected ? (isEn ? 'Rejected Requester' : 'Pemohon yang Ditolak') : (isEn ? 'Status / Location' : 'Status / Lokasi')}
                            </span>
                            <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                {isRejected
                                    ? (changes.rejected_requester || '-')
                                    : `${changes.status || '-'}${changes.location ? ` • ${changes.location}` : ''}`}
                            </span>
                        </div>
                    </div>
                    {changes.title && (
                        <div className={`text-[11px] font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                            {isEn ? 'Title:' : 'Judul:'} {changes.title}
                        </div>
                    )}
                    {isRejected && changes.original_request_reason && (
                        <div className={`p-2.5 rounded-lg border text-[11px] ${isDark ? 'bg-slate-950 border-slate-800 text-slate-300' : 'bg-white border-slate-200 text-slate-700'}`}>
                            <span className="block text-[10px] font-semibold mb-0.5 opacity-80">{isEn ? 'Original Request Reason:' : 'Alasan Pengajuan Awal:'}</span>
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{changes.original_request_reason}</p>
                        </div>
                    )}
                    {reasonText && (
                        <div className={`p-2.5 rounded-lg border text-[11px] ${isDark ? 'bg-slate-950 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
                            <span className="block text-[10px] font-semibold mb-0.5 opacity-80">
                                {isRejected ? (isEn ? 'Admin Rejection Reason:' : 'Alasan Penolakan Admin:') : (isEn ? 'Delete Request Reason:' : 'Alasan Pengajuan Hapus:')}
                            </span>
                            <p className="whitespace-pre-wrap break-words leading-relaxed">{reasonText}</p>
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Spreadsheet connected / full sync
    if (log.action === 'SPREADSHEET_CONNECTED' || log.action === 'SHEETS_FULL_SYNC') {
        const isConnected = log.action === 'SPREADSHEET_CONNECTED';
        return (
            <div className="space-y-2 pt-1">
                <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                    isDark ? 'bg-teal-950/20 border-teal-500/30' : 'bg-teal-50/70 border-teal-200'
                }`}>
                    <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-teal-300' : 'text-teal-800'}`}>
                        <FileSpreadsheet className="h-4 w-4 shrink-0" />
                        <span>{isConnected ? (isEn ? 'Yearly Google Spreadsheet Connected' : 'Google Spreadsheet Tahunan Dihubungkan') : (isEn ? 'Full Google Sheets Sync' : 'Sinkronisasi Penuh Google Sheets')}</span>
                    </div>
                    {isConnected ? (
                        <div className="space-y-1 text-[11px]">
                            <div>{isEn ? 'Operating Year:' : 'Tahun Operasional:'} <strong>{changes.year || '-'}</strong></div>
                            {changes.spreadsheet_id && <div className="font-mono text-[10px] break-all opacity-80">ID: {changes.spreadsheet_id}</div>}
                            {changes.url && <div className="font-mono text-[10px] break-all opacity-80">URL: {changes.url}</div>}
                        </div>
                    ) : (
                        <div className="space-y-1 text-[11px]">
                            <div>Status: <strong>{changes.success ? (isEn ? 'Success' : 'Berhasil') : (isEn ? 'Failed' : 'Gagal')}</strong></div>
                            {changes.total_issues !== null && changes.total_issues !== undefined && (
                                <div>{isEn ? 'Total Issues Synced:' : 'Total Isu Disinkronkan:'} <strong>{changes.total_issues}</strong></div>
                            )}
                            {changes.message && <p className="opacity-90">{changes.message}</p>}
                        </div>
                    )}
                </div>
                {renderRawJsonToggle()}
            </div>
        );
    }

    // Standard Diff comparison (before & after)
    const diffs = extractDifferences(changes);

    return (
        <div className="space-y-2 pt-1">
            {changes.source && (
                <div className={`px-3 py-1.5 rounded-lg border text-[11px] flex items-center gap-2 ${
                    isDark ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}>
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    <span>Sumber: <strong>{changes.source}</strong> {changes.row ? `(Baris #${changes.row})` : ''}</span>
                </div>
            )}
            {diffs.length === 0 ? (
                <div className={`p-3 rounded-xl border text-center text-xs space-y-1 ${
                    isDark ? 'bg-slate-950 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}>
                    <Info className={`h-4 w-4 mx-auto ${isDark ? 'text-emerald-400/70' : 'text-emerald-600'}`} />
                    <p className={`font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>Disimpan Tanpa Perubahan Nilai</p>
                    <p className="text-[10px]">Data profil dan seluruh hak akses akun tetap persis sama.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    <div className={`flex items-center justify-between text-[10px] px-1 font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <span>{diffs.length} Perubahan Terdeteksi:</span>
                        <span className="hidden sm:inline">Perbandingan Sebelum & Sesudah</span>
                    </div>

                    <div className="space-y-2">
                        {diffs.map((diff, index) => {
                            const IconComponent = diff.icon || Info;
                            return (
                                <div
                                    key={diff.key || index}
                                    className={`p-3 rounded-xl border transition-colors duration-150 space-y-2 shadow-xs ${
                                        isDark
                                            ? 'bg-slate-950 border-slate-800 hover:border-emerald-500/40'
                                            : 'bg-white border-slate-200 hover:border-emerald-300'
                                    }`}
                                >
                                    {/* Header: Field label */}
                                    <div className={`flex items-center gap-1.5 text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                        <div className={`p-1 rounded-md ${isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-100 text-emerald-700'}`}>
                                            <IconComponent className="h-3 w-3" />
                                        </div>
                                        <span>{diff.label}</span>
                                    </div>

                                    {/* Before & After comparison row */}
                                    {diff.type === 'permission' ? (
                                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 pt-0.5">
                                            {/* Before */}
                                            <div className={`p-2 rounded-lg border flex flex-col gap-1 ${
                                                isDark ? 'bg-rose-950/20 border-rose-500/20' : 'bg-rose-50 border-rose-200'
                                            }`}>
                                                <span className={`text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>
                                                    Sebelum
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {diff.beforeBool ? (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                            isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                        }`}>
                                                            <CheckCircle2 className="h-3 w-3" /> Diizinkan (Aktif)
                                                        </span>
                                                    ) : (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                            isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'
                                                        }`}>
                                                            <XCircle className="h-3 w-3" /> Dibatasi (Nonaktif)
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Arrow */}
                                            <div className={`flex justify-center items-center ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                                <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                            </div>

                                            {/* After */}
                                            <div className={`p-2 rounded-lg border flex flex-col gap-1 ${
                                                isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                                            }`}>
                                                <span className={`text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>
                                                    Sesudah
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {diff.afterBool ? (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                            isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                                        }`}>
                                                            <CheckCircle2 className="h-3 w-3" /> Diizinkan (Aktif)
                                                        </span>
                                                    ) : (
                                                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                                            isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-200'
                                                        }`}>
                                                            <XCircle className="h-3 w-3" /> Dibatasi (Nonaktif)
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2 pt-0.5">
                                            {/* Before */}
                                            <div className={`p-2 rounded-lg border flex flex-col gap-0.5 overflow-hidden ${
                                                isDark ? 'bg-rose-950/20 border-rose-500/20' : 'bg-rose-50 border-rose-200'
                                            }`}>
                                                <span className={`text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-rose-400/80' : 'text-rose-700'}`}>
                                                    Sebelum
                                                </span>
                                                <span className={`text-[11px] font-mono line-through truncate ${isDark ? 'text-rose-200' : 'text-rose-800'}`} title={diff.beforeText}>
                                                    {diff.beforeText}
                                                </span>
                                            </div>

                                            {/* Arrow */}
                                            <div className={`flex justify-center items-center ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                                <ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" />
                                            </div>

                                            {/* After */}
                                            <div className={`p-2 rounded-lg border flex flex-col gap-0.5 overflow-hidden ${
                                                isDark ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200'
                                            }`}>
                                                <span className={`text-[9px] font-bold uppercase tracking-wider ${isDark ? 'text-emerald-400/80' : 'text-emerald-700'}`}>
                                                    Sesudah
                                                </span>
                                                <span className={`text-[11px] font-mono font-semibold truncate ${isDark ? 'text-emerald-200' : 'text-emerald-800'}`} title={diff.afterText}>
                                                    {diff.afterText}
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Optional Raw JSON view toggle for advanced debugging */}
            <div className="pt-1 text-right">
                <button
                    type="button"
                    onClick={() => setShowRaw(!showRaw)}
                    className={`inline-flex items-center gap-1 text-[10px] transition-colors cursor-pointer ${
                        isDark ? 'text-slate-400 hover:text-emerald-300' : 'text-slate-500 hover:text-emerald-700'
                    }`}
                >
                    <Code className="h-3 w-3" />
                    <span>{showRaw ? (isEn ? 'Hide Technical JSON' : 'Sembunyikan JSON Teknis') : (isEn ? 'View Raw JSON Data' : 'Lihat Data JSON Mentah')}</span>
                </button>
            </div>

            {showRaw && (
                <div className={`mt-1 p-2.5 rounded-lg border text-[10px] font-mono overflow-x-auto ${
                    isDark ? 'bg-slate-950 border-slate-800 text-slate-200' : 'bg-slate-900 border-slate-700 text-slate-100'
                }`}>
                    <pre className="whitespace-pre-wrap leading-relaxed">
                        {JSON.stringify(changes, null, 2)}
                    </pre>
                </div>
            )}
        </div>
    );
}
