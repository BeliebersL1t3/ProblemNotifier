import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import {
    Building2,
    Plus,
    Search,
    Edit3,
    Trash2,
    Power,
    Users,
    FileText,
    Check,
    X,
    Loader2,
    RefreshCw,
    AlertTriangle,
    Tag,
    Palette,
} from 'lucide-react';
import { setDynamicDepartmentsCatalog } from '@/constants/staff';
import { syncDepartmentColorsFromCatalog } from '@/constants/departments';
import { DepartmentLivePreview } from './DepartmentLivePreview';

const COLOR_PRESETS = [
    '#737FCC', // Lavender (HR)
    '#FDB256', // Tangerine (GR)
    '#F09BFF', // Amethyst (OE)
    '#EE6E78', // Cranberry (Kitchen)
    '#8CEDAE', // Mint (HK)
    '#87DEF4', // Aqua (IT)
    '#19A6ED', // Azure (Procurement)
    '#76E553', // Kiwi (Finance)
    '#0058FF', // Cobalt (Reservasi)
    '#61A6F1', // Sky (Engineer)
    '#F2CD5A', // Sunny (Fasilitas)
    '#64748B', // Slate
    '#10B981', // Emerald
    '#F97316', // Orange
    '#EC4899', // Pink
    '#14B8A6', // Teal
];

function computeContrastText(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return '#FFFFFF';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.56 ? '#14130B' : '#FFFFFF';
}

function deriveShortCode(name) {
    const clean = String(name || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!clean) return 'GEN';
    if (clean.startsWith('HOU')) return 'HK';
    return clean.slice(0, Math.min(3, clean.length));
}

function syncCatalogGlobally(catalog) {
    if (Array.isArray(catalog) && catalog.length > 0) {
        syncDepartmentColorsFromCatalog(catalog);
        setDynamicDepartmentsCatalog(catalog, true);
    }
}

export function DepartmentsTab({ isDark, lang, showToast, onCatalogChanged }) {
    const isEn = lang !== 'id';
    const [departments, setDepartments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'

    // Quick-add subdivision per department card: { [deptId]: string }
    const [newSubDrafts, setNewSubDrafts] = useState({});
    const [addingSubDeptId, setAddingSubDeptId] = useState(null);

    // Inline rename subdivision: { deptId, oldName, value } | null
    const [editingSub, setEditingSub] = useState(null);
    const [renamingSubLoading, setRenamingSubLoading] = useState(false);

    // Action loaders
    const [togglingDeptId, setTogglingDeptId] = useState(null);
    const [deletingDeptId, setDeletingDeptId] = useState(null);

    // Add/Edit Department Modal
    const [modalOpen, setModalOpen] = useState(false);
    const [editingDept, setEditingDept] = useState(null); // null = create
    const [formName, setFormName] = useState('');
    const [formLabel, setFormLabel] = useState('');
    const [formCode, setFormCode] = useState('');
    const [formColor, setFormColor] = useState('#10B981');
    const [formSubs, setFormSubs] = useState([]);
    const [formSubInput, setFormSubInput] = useState('');
    const [formAliases, setFormAliases] = useState('');
    const [formOrder, setFormOrder] = useState(120);
    const [formActive, setFormActive] = useState(true);
    const [formSubmitting, setFormSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const [focusedField, setFocusedField] = useState(null);

    const duplicateCheck = useMemo(() => {
        const norm = (v) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
        const others = departments.filter((d) => !editingDept || d.id !== editingDept.id);
        const normName = norm(formName);
        const normLabel = norm(formLabel);

        let nameError = '';
        let labelError = '';
        let codeWarning = '';

        const inactiveHint = (d) =>
            d.is_active
                ? ''
                : isEn
                    ? ' (currently inactive — reactivate it from the list instead)'
                    : ' (saat ini nonaktif — aktifkan kembali dari daftar)';

        if (!editingDept && normName) {
            if (normName === 'admin' || normName === 'administrator') {
                nameError = isEn ? '"Admin" is reserved by the system.' : 'Nama "Admin" dicadangkan oleh sistem.';
            } else {
                for (const d of others) {
                    const exName = norm(d.name);
                    const exLabelRaw = String(d.display_label || d.name).trim();
                    const exLabel = norm(exLabelRaw);
                    const exAliases = Array.isArray(d.aliases) ? d.aliases.map((a) => norm(a)).filter(Boolean) : [];

                    if (normName === exName) {
                        nameError = isEn
                            ? `Department "${d.name}" already exists${inactiveHint(d)}.`
                            : `Departemen "${d.name}" sudah ada${inactiveHint(d)}.`;
                        break;
                    }
                    if (normName === exLabel) {
                        nameError = isEn
                            ? `Conflicts with display label "${exLabelRaw}" of department ${d.name}${inactiveHint(d)}.`
                            : `Nama departemen bentrok dengan nama tampilan "${exLabelRaw}" milik departemen ${d.name}${inactiveHint(d)}.`;
                        break;
                    }
                    if (exAliases.includes(normName)) {
                        nameError = isEn
                            ? `"${formName.trim()}" is already registered as an alias for ${exLabelRaw}${inactiveHint(d)}.`
                            : `"${formName.trim()}" sudah terdaftar sebagai alias departemen ${exLabelRaw}${inactiveHint(d)}.`;
                        break;
                    }
                }
            }
        }

        if (normLabel) {
            for (const d of others) {
                const exName = norm(d.name);
                const exLabelRaw = String(d.display_label || d.name).trim();
                const exLabel = norm(exLabelRaw);

                if (normLabel === exName || normLabel === exLabel) {
                    labelError = isEn
                        ? `Display label "${formLabel.trim()}" is already used by ${exLabelRaw}${inactiveHint(d)}.`
                        : `Nama tampilan "${formLabel.trim()}" sudah digunakan oleh departemen ${exLabelRaw}${inactiveHint(d)}.`;
                    break;
                }
            }
        }

        if (formCode.trim() || formName.trim()) {
            const effectiveCode = (formCode.trim() || deriveShortCode(formName)).toUpperCase();
            const codeOwner = others.find((d) => String(d.short_code || '').toUpperCase() === effectiveCode);
            if (codeOwner) {
                const ownerLabel = codeOwner.display_label || codeOwner.name;
                codeWarning = isEn
                    ? `Prefix "${effectiveCode}" is already used by ${ownerLabel}. Consider using a unique prefix.`
                    : `Prefix "${effectiveCode}" sudah dipakai oleh ${ownerLabel}. Sebaiknya pakai prefix unik.`;
            }
        }

        return {
            nameError,
            labelError,
            codeWarning,
            blockingError: nameError || labelError || '',
        };
    }, [departments, editingDept, formName, formLabel, formCode, isEn]);

    const fetchDepartments = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const res = await axios.get('/api/departments');
            if (res.data?.success) {
                setDepartments(Array.isArray(res.data.departments) ? res.data.departments : []);
                if (Array.isArray(res.data.catalog)) {
                    syncCatalogGlobally(res.data.catalog);
                }
            } else {
                setLoadError(res.data?.message || (isEn ? 'Failed loading departments.' : 'Gagal memuat daftar departemen.'));
            }
        } catch (err) {
            console.error('[DepartmentsTab] Fetch failed:', err);
            setLoadError(
                err.response?.data?.message ||
                    (isEn ? 'Failed loading departments.' : 'Gagal memuat daftar departemen.')
            );
        } finally {
            setLoading(false);
        }
    }, [isEn]);

    useEffect(() => {
        fetchDepartments();
    }, [fetchDepartments]);

    const stats = useMemo(() => {
        const active = departments.filter((d) => d.is_active).length;
        const inactive = departments.length - active;
        const totalSubs = departments.reduce((acc, d) => acc + (Array.isArray(d.subdivisions) ? d.subdivisions.length : 0), 0);
        return { total: departments.length, active, inactive, totalSubs };
    }, [departments]);

    const filteredDepartments = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return departments.filter((d) => {
            if (statusFilter === 'active' && !d.is_active) return false;
            if (statusFilter === 'inactive' && d.is_active) return false;
            if (!q) return true;
            const inSubs = (d.subdivisions || []).some((s) => String(s).toLowerCase().includes(q));
            return (
                String(d.name || '').toLowerCase().includes(q) ||
                String(d.display_label || '').toLowerCase().includes(q) ||
                String(d.short_code || '').toLowerCase().includes(q) ||
                inSubs
            );
        });
    }, [departments, searchQuery, statusFilter]);

    const replaceDepartmentState = (updatedDept, nextCatalog) => {
        setDepartments((prev) => {
            const exists = prev.some((d) => d.id === updatedDept.id);
            const next = exists ? prev.map((d) => (d.id === updatedDept.id ? updatedDept : d)) : [...prev, updatedDept];
            return next.sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.name.localeCompare(b.name));
        });
        if (Array.isArray(nextCatalog)) {
            syncCatalogGlobally(nextCatalog);
        }
        onCatalogChanged?.();
    };

    const openCreateModal = () => {
        setEditingDept(null);
        setFormName('');
        setFormLabel('');
        setFormCode('');
        setFormCodeAuto(true);
        setFormColor('#10B981');
        setFormSubs([]);
        setFormSubInput('');
        setFormAliases('');
        const maxOrder = departments.reduce((m, d) => Math.max(m, Number(d.sort_order || 0)), 110);
        setFormOrder(maxOrder + 10);
        setFormActive(true);
        setFormError('');
        setFocusedField(null);
        setModalOpen(true);
    };

    const [formCodeAuto, setFormCodeAuto] = useState(true);

    const openEditModal = (dept) => {
        setEditingDept(dept);
        setFormName(dept.name || '');
        setFormLabel(dept.display_label || dept.name || '');
        setFormCode(dept.short_code || deriveShortCode(dept.name));
        setFormCodeAuto(false);
        setFormColor(dept.color_bg || '#607D8B');
        setFormSubs(Array.isArray(dept.subdivisions) ? [...dept.subdivisions] : [dept.name]);
        setFormSubInput('');
        setFormAliases(Array.isArray(dept.aliases) ? dept.aliases.join(', ') : '');
        setFormOrder(Number(dept.sort_order ?? 100));
        setFormActive(Boolean(dept.is_active));
        setFormError('');
        setFocusedField(null);
        setModalOpen(true);
    };

    const handleAddSubChipInModal = () => {
        const clean = formSubInput.trim();
        if (!clean) return;
        if (formSubs.some((s) => s.toLowerCase() === clean.toLowerCase())) {
            setFormSubInput('');
            return;
        }
        setFormSubs((prev) => [...prev, clean]);
        setFormSubInput('');
    };

    const handleSubmitModal = async (e) => {
        e.preventDefault();
        setFormError('');
        if (duplicateCheck.blockingError) {
            setFormError(duplicateCheck.blockingError);
            return;
        }
        const cleanName = formName.trim();
        if (!editingDept && !cleanName) {
            setFormError(isEn ? 'Department name is required.' : 'Nama departemen wajib diisi.');
            return;
        }

        const pendingSub = formSubInput.trim();
        const finalSubs = [...formSubs];
        if (pendingSub && !finalSubs.some((s) => s.toLowerCase() === pendingSub.toLowerCase())) {
            finalSubs.push(pendingSub);
        }

        const aliasesArr = formAliases
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean);

        setFormSubmitting(true);
        try {
            if (editingDept) {
                const payload = {
                    display_label: formLabel.trim() || editingDept.name,
                    short_code: (formCode.trim() || deriveShortCode(editingDept.name)).toUpperCase(),
                    color_bg: formColor,
                    color_text: computeContrastText(formColor),
                    aliases: aliasesArr,
                    sort_order: Number(formOrder) || 100,
                    is_active: Boolean(formActive),
                };
                const res = await axios.put(`/api/departments/${editingDept.id}`, payload);
                if (res.data?.success && res.data?.department) {
                    replaceDepartmentState(res.data.department, res.data.catalog);
                    showToast?.(res.data.message);
                    setModalOpen(false);
                } else {
                    setFormError(res.data?.message || (isEn ? 'Failed updating department.' : 'Gagal memperbarui departemen.'));
                }
            } else {
                const payload = {
                    name: cleanName,
                    display_label: formLabel.trim() || cleanName,
                    short_code: (formCode.trim() || deriveShortCode(cleanName)).toUpperCase(),
                    color_bg: formColor,
                    color_text: computeContrastText(formColor),
                    subdivisions: finalSubs.length > 0 ? finalSubs : [cleanName],
                    aliases: aliasesArr,
                    sort_order: Number(formOrder) || 100,
                    is_active: Boolean(formActive),
                };
                const res = await axios.post('/api/departments', payload);
                if (res.data?.success && res.data?.department) {
                    replaceDepartmentState(res.data.department, res.data.catalog);
                    showToast?.(res.data.message);
                    setModalOpen(false);
                } else {
                    setFormError(res.data?.message || (isEn ? 'Failed creating department.' : 'Gagal menambahkan departemen.'));
                }
            }
        } catch (err) {
            console.error('[DepartmentsTab] Submit failed:', err);
            setFormError(
                err.response?.data?.message ||
                    Object.values(err.response?.data?.errors || {})?.[0]?.[0] ||
                    (isEn ? 'Failed saving department.' : 'Gagal menyimpan departemen.')
            );
        } finally {
            setFormSubmitting(false);
        }
    };

    const handleQuickAddSub = async (dept) => {
        const val = String(newSubDrafts[dept.id] || '').trim();
        if (!val) return;
        setAddingSubDeptId(dept.id);
        try {
            const res = await axios.post(`/api/departments/${dept.id}/subdivisions`, { name: val });
            if (res.data?.success && res.data?.department) {
                replaceDepartmentState(res.data.department, res.data.catalog);
                setNewSubDrafts((prev) => ({ ...prev, [dept.id]: '' }));
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed adding subdivision.' : 'Gagal menambah subdivisi.'), true);
            }
        } catch (err) {
            console.error('[DepartmentsTab] Add subdivision failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed adding subdivision.' : 'Gagal menambah subdivisi.'), true);
        } finally {
            setAddingSubDeptId(null);
        }
    };

    const handleConfirmRenameSub = async () => {
        if (!editingSub) return;
        const newName = editingSub.value.trim();
        if (!newName || newName === editingSub.oldName) {
            setEditingSub(null);
            return;
        }
        setRenamingSubLoading(true);
        try {
            const res = await axios.patch(`/api/departments/${editingSub.deptId}/subdivisions`, {
                old_name: editingSub.oldName,
                new_name: newName,
            });
            if (res.data?.success && res.data?.department) {
                replaceDepartmentState(res.data.department, res.data.catalog);
                showToast?.(res.data.message);
                setEditingSub(null);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed renaming subdivision.' : 'Gagal mengubah nama subdivisi.'), true);
            }
        } catch (err) {
            console.error('[DepartmentsTab] Rename subdivision failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed renaming subdivision.' : 'Gagal mengubah nama subdivisi.'), true);
        } finally {
            setRenamingSubLoading(false);
        }
    };

    const handleRemoveSub = async (dept, subName) => {
        const count = Number(dept.subdivision_counts?.[subName] || 0);
        const warning =
            count > 0
                ? isEn
                    ? `Remove subdivision "${subName}" from ${dept.display_label}? ${count} active staff account(s) currently use this name.`
                    : `Hapus subdivisi "${subName}" dari ${dept.display_label}? Saat ini ada ${count} akun staf aktif yang memakainya.`
                : isEn
                    ? `Remove subdivision "${subName}" from ${dept.display_label}?`
                    : `Hapus subdivisi "${subName}" dari ${dept.display_label}?`;
        if (!window.confirm(warning)) return;

        try {
            const res = await axios.delete(`/api/departments/${dept.id}/subdivisions`, {
                data: { name: subName },
            });
            if (res.data?.success && res.data?.department) {
                replaceDepartmentState(res.data.department, res.data.catalog);
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed removing subdivision.' : 'Gagal menghapus subdivisi.'), true);
            }
        } catch (err) {
            console.error('[DepartmentsTab] Remove subdivision failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed removing subdivision.' : 'Gagal menghapus subdivisi.'), true);
        }
    };

    const handleToggleActive = async (dept) => {
        const nextActive = !dept.is_active;
        setTogglingDeptId(dept.id);
        try {
            const res = await axios.put(`/api/departments/${dept.id}`, { is_active: nextActive });
            if (res.data?.success && res.data?.department) {
                replaceDepartmentState(res.data.department, res.data.catalog);
                showToast?.(
                    nextActive
                        ? isEn
                            ? `"${dept.display_label}" activated.`
                            : `Departemen "${dept.display_label}" diaktifkan.`
                        : isEn
                            ? `"${dept.display_label}" deactivated.`
                            : `Departemen "${dept.display_label}" dinonaktifkan.`
                );
            }
        } catch (err) {
            console.error('[DepartmentsTab] Toggle active failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed updating department status.' : 'Gagal mengubah status departemen.'), true);
        } finally {
            setTogglingDeptId(null);
        }
    };

    const handleDeleteDept = async (dept) => {
        const ok = window.confirm(
            isEn
                ? `Permanently delete unused department "${dept.display_label}"?`
                : `Hapus permanen departemen "${dept.display_label}" yang belum digunakan?`
        );
        if (!ok) return;
        setDeletingDeptId(dept.id);
        try {
            const res = await axios.delete(`/api/departments/${dept.id}`);
            if (res.data?.success) {
                setDepartments((prev) => prev.filter((d) => d.id !== dept.id));
                if (Array.isArray(res.data.catalog)) {
                    syncCatalogGlobally(res.data.catalog);
                }
                onCatalogChanged?.();
                showToast?.(res.data.message);
            }
        } catch (err) {
            console.error('[DepartmentsTab] Delete failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed deleting department.' : 'Gagal menghapus departemen.'), true);
        } finally {
            setDeletingDeptId(null);
        }
    };

    if (loading) {
        return (
            <div className="rounded-2xl border p-12 flex flex-col items-center justify-center gap-3 liquid-glass-card">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isEn ? 'Loading departments & subdivisions...' : 'Memuat data departemen & subdivisi...'}
                </p>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="rounded-2xl border p-8 flex flex-col items-center justify-center gap-3 liquid-glass-card">
                <AlertTriangle className="h-7 w-7 text-rose-500" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{loadError}</p>
                <button
                    type="button"
                    onClick={fetchDepartments}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer"
                >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Retry' : 'Coba Lagi'}</span>
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Toolbar */}
            <div className="rounded-2xl border p-4 sm:p-5 space-y-3.5 liquid-glass-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <Building2 className="h-4 w-4 text-emerald-500 shrink-0" />
                            <h2 className={`text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'Departments & Subdivisions' : 'Kelola Departemen & Subdivisi'}
                            </h2>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border tabular-nums ${
                                    isDark
                                        ? 'bg-slate-800/80 border-slate-700 text-slate-300'
                                        : 'bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                            >
                                {stats.active} {isEn ? 'active' : 'aktif'} • {stats.totalSubs} subdivisi
                                {stats.inactive > 0 ? ` • ${stats.inactive} ${isEn ? 'inactive' : 'nonaktif'}` : ''}
                            </span>
                        </div>
                        <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Add, edit, recolor, or manage subdivisions dynamically. Renaming a subdivision automatically syncs assigned staff accounts.'
                                : 'Tambah, edit nama tampilan, warna, kode tiket, dan subdivisi secara dinamis. Mengubah nama subdivisi otomatis memperbarui akun staf terkait.'}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={openCreateModal}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm cursor-pointer shrink-0 self-start sm:self-center"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Add Department' : 'Tambah Departemen'}</span>
                    </button>
                </div>

                <div
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t ${
                        isDark ? 'border-slate-800' : 'border-slate-200/80'
                    }`}
                >
                    <div className="relative w-full sm:max-w-sm">
                        <Search className={`h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder={isEn ? 'Search dept or subdivision...' : 'Cari departemen / subdivisi...'}
                            className={`w-full pl-8 pr-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                isDark
                                    ? 'bg-slate-900/70 border-slate-700 text-slate-100 placeholder:text-slate-500'
                                    : 'bg-white border-slate-300 text-slate-800 placeholder:text-slate-400'
                            }`}
                        />
                    </div>

                    <div
                        className={`inline-flex rounded-xl border p-0.5 shrink-0 self-start sm:self-auto ${
                            isDark ? 'bg-slate-900/70 border-slate-700' : 'bg-slate-100 border-slate-200'
                        }`}
                    >
                        {[
                            { id: 'all', label: isEn ? 'All' : 'Semua' },
                            { id: 'active', label: isEn ? 'Active' : 'Aktif' },
                            { id: 'inactive', label: isEn ? 'Off' : 'Nonaktif' },
                        ].map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setStatusFilter(opt.id)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                                    statusFilter === opt.id
                                        ? 'bg-emerald-600 text-white keep-white'
                                        : isDark
                                            ? 'text-slate-300 hover:text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Department Cards Grid */}
            {filteredDepartments.length === 0 ? (
                <div className="rounded-2xl border p-10 text-center liquid-glass-card">
                    <p className={`text-sm font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isEn ? 'No departments match your filter.' : 'Tidak ada departemen yang cocok dengan filter.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredDepartments.map((dept) => {
                        const inUse = Number(dept.users_count || 0) > 0 || Number(dept.issues_count || 0) > 0;
                        const subs = Array.isArray(dept.subdivisions) ? dept.subdivisions : [];

                        return (
                            <div
                                key={dept.id}
                                className={`rounded-2xl border overflow-hidden flex flex-col liquid-glass-card ${
                                    !dept.is_active ? 'opacity-70' : ''
                                }`}
                            >
                                {/* Colored top bar */}
                                <div className="h-1.5 w-full" style={{ backgroundColor: dept.color_bg || '#607D8B' }} />

                                <div className="p-4 flex-1 flex flex-col gap-3">
                                    {/* Card Header */}
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            <span
                                                className="px-2 py-1 rounded-lg text-[11px] font-bold tracking-wide shrink-0 shadow-xs"
                                                style={{
                                                    backgroundColor: dept.color_bg || '#607D8B',
                                                    color: dept.color_text || '#FFFFFF',
                                                }}
                                            >
                                                {dept.short_code}
                                            </span>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <h3 className={`text-sm font-semibold leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                        {dept.display_label}
                                                    </h3>
                                                    {!dept.is_active && (
                                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-500">
                                                            {isEn ? 'Inactive' : 'Nonaktif'}
                                                        </span>
                                                    )}
                                                </div>
                                                {dept.display_label !== dept.name && (
                                                    <div className={`text-[10px] font-mono mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        Key: {dept.name}
                                                    </div>
                                                )}
                                                <div className={`flex items-center gap-3 mt-1 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                                        <Users className="h-3 w-3" />
                                                        {dept.active_users_count || 0} staf
                                                    </span>
                                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                                        <FileText className="h-3 w-3" />
                                                        {dept.issues_count || 0} tiket
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Header Actions */}
                                        <div className="flex items-center gap-1 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => openEditModal(dept)}
                                                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                                    isDark
                                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                                        : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
                                                }`}
                                                title={isEn ? 'Edit department' : 'Edit departemen'}
                                            >
                                                <Edit3 className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleToggleActive(dept)}
                                                disabled={togglingDeptId === dept.id}
                                                className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                                                    dept.is_active
                                                        ? isDark
                                                            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-400'
                                                            : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                                                        : isDark
                                                            ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-300'
                                                            : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-700'
                                                }`}
                                                title={dept.is_active ? (isEn ? 'Deactivate' : 'Nonaktifkan') : (isEn ? 'Activate' : 'Aktifkan')}
                                            >
                                                <Power className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleDeleteDept(dept)}
                                                disabled={inUse || deletingDeptId === dept.id}
                                                className={`p-1.5 rounded-lg border transition-colors ${
                                                    inUse
                                                        ? 'opacity-35 cursor-not-allowed border-transparent text-slate-400'
                                                        : isDark
                                                            ? 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/30 text-rose-400 cursor-pointer'
                                                            : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600 cursor-pointer'
                                                }`}
                                                title={
                                                    inUse
                                                        ? isEn
                                                            ? 'Cannot delete department used by accounts or tickets (deactivate instead)'
                                                            : 'Tidak bisa dihapus karena masih dipakai akun/tiket (gunakan Nonaktifkan)'
                                                        : isEn
                                                            ? 'Delete unused department'
                                                            : 'Hapus departemen'
                                                }
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Subdivisions Section */}
                                    <div className={`pt-2.5 border-t space-y-2 flex-1 ${isDark ? 'border-slate-800' : 'border-slate-200/80'}`}>
                                        <div className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            <Tag className="h-3 w-3" />
                                            <span>{isEn ? `Subdivisions (${subs.length})` : `Subdivisi (${subs.length})`}</span>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                            {subs.map((sub) => {
                                                const isEditingThis =
                                                    editingSub && editingSub.deptId === dept.id && editingSub.oldName === sub;
                                                const subCount = Number(dept.subdivision_counts?.[sub] || 0);

                                                if (isEditingThis) {
                                                    return (
                                                        <div key={sub} className="flex items-center gap-1 w-full">
                                                            <input
                                                                type="text"
                                                                autoFocus
                                                                value={editingSub.value}
                                                                onChange={(e) =>
                                                                    setEditingSub((prev) => ({ ...prev, value: e.target.value }))
                                                                }
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter') {
                                                                        e.preventDefault();
                                                                        handleConfirmRenameSub();
                                                                    } else if (e.key === 'Escape') {
                                                                        setEditingSub(null);
                                                                    }
                                                                }}
                                                                className={`flex-1 min-w-0 px-2 py-1 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                                    isDark
                                                                        ? 'bg-slate-950 border-emerald-500 text-white'
                                                                        : 'bg-white border-emerald-500 text-slate-900'
                                                                }`}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={handleConfirmRenameSub}
                                                                disabled={renamingSubLoading}
                                                                className="p-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer"
                                                                title={isEn ? 'Save rename' : 'Simpan nama baru'}
                                                            >
                                                                {renamingSubLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingSub(null)}
                                                                className={`p-1 rounded-lg border cursor-pointer ${
                                                                    isDark
                                                                        ? 'bg-slate-800 border-slate-700 text-slate-300'
                                                                        : 'bg-white border-slate-300 text-slate-600'
                                                                }`}
                                                                title={isEn ? 'Cancel' : 'Batal'}
                                                            >
                                                                <X className="h-3.5 w-3.5" />
                                                            </button>
                                                        </div>
                                                    );
                                                }

                                                return (
                                                    <span
                                                        key={sub}
                                                        className={`inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg text-[11px] font-medium border ${
                                                            isDark
                                                                ? 'bg-slate-800/80 border-slate-700 text-slate-200'
                                                                : 'bg-slate-50 border-slate-200 text-slate-800'
                                                        }`}
                                                    >
                                                        <span>{sub}</span>
                                                        {subCount > 0 && (
                                                            <span
                                                                className={`text-[10px] px-1 rounded tabular-nums ${
                                                                    isDark ? 'bg-slate-900 text-slate-400' : 'bg-white text-slate-500'
                                                                }`}
                                                            >
                                                                {subCount}
                                                            </span>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingSub({ deptId: dept.id, oldName: sub, value: sub })}
                                                            className="p-0.5 rounded hover:bg-emerald-500/20 text-slate-400 hover:text-emerald-500 cursor-pointer"
                                                            title={
                                                                isEn
                                                                    ? 'Rename subdivision (auto-syncs staff accounts)'
                                                                    : 'Ubah nama subdivisi (otomatis sync akun staf)'
                                                            }
                                                        >
                                                            <Edit3 className="h-2.5 w-2.5" />
                                                        </button>
                                                        {subs.length > 1 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleRemoveSub(dept, sub)}
                                                                className="p-0.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-500 cursor-pointer"
                                                                title={isEn ? 'Remove subdivision' : 'Hapus subdivisi'}
                                                            >
                                                                <X className="h-2.5 w-2.5" />
                                                            </button>
                                                        )}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Quick Add Subdivision Input */}
                                    <div className="flex items-center gap-1.5 pt-1">
                                        <input
                                            type="text"
                                            value={newSubDrafts[dept.id] || ''}
                                            onChange={(e) => setNewSubDrafts((prev) => ({ ...prev, [dept.id]: e.target.value }))}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleQuickAddSub(dept);
                                                }
                                            }}
                                            placeholder={isEn ? '+ Add subdivision...' : '+ Tambah subdivisi baru...'}
                                            className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                isDark
                                                    ? 'bg-slate-950/70 border-slate-700 text-slate-100 placeholder:text-slate-500'
                                                    : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                            }`}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handleQuickAddSub(dept)}
                                            disabled={addingSubDeptId === dept.id || !String(newSubDrafts[dept.id] || '').trim()}
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                                        >
                                            {addingSubDeptId === dept.id ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <Plus className="h-3.5 w-3.5" />
                                            )}
                                            <span>{isEn ? 'Add' : 'Tambah'}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Add / Edit Department Modal (2-column with Live Dashboard Preview) */}
            {modalOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs"
                    onClick={() => setModalOpen(false)}
                >
                    <form
                        onSubmit={handleSubmitModal}
                        onClick={(e) => e.stopPropagation()}
                        className={`w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark bg-slate-900 border-slate-700 text-slate-100' : 'liquid-glass-light bg-white border-slate-200 text-slate-900'
                        }`}
                    >
                        {/* Modal Header */}
                        <div className={`flex items-center justify-between gap-2 px-5 py-4 border-b shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
                                    <Building2 className="h-4 w-4" />
                                </div>
                                <div>
                                    <h3 className={`text-sm sm:text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {editingDept
                                            ? isEn
                                                ? 'Edit Department'
                                                : 'Edit Departemen'
                                            : isEn
                                                ? 'Add New Department'
                                                : 'Tambah Departemen Baru'}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn
                                            ? 'Synced automatically across forms, filters, PDFs, and WhatsApp bot.'
                                            : 'Langsung aktif di Tambah Akun, Lapor Isu, Filter, PDF, dan bot WA.'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                className={`p-1.5 rounded-lg hover:bg-slate-500/20 cursor-pointer ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        {/* Scrollable 2-Column Body */}
                        <div className="flex-1 overflow-y-auto px-5 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-5 items-start">
                                {/* Left Column: Form Fields */}
                                <div className="space-y-3.5">
                                    {formError && (
                                        <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs flex items-start gap-2">
                                            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                            <span>{formError}</span>
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Canonical Key Name *' : 'Nama Kanonik / Key *'}
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                disabled={Boolean(editingDept)}
                                                value={formName}
                                                onFocus={() => setFocusedField('name')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    setFormName(val);
                                                    if (!editingDept && formCodeAuto) {
                                                        setFormCode(deriveShortCode(val));
                                                    }
                                                }}
                                                placeholder={isEn ? 'e.g. Laundry' : 'cth. Laundry'}
                                                className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 disabled:opacity-60 ${
                                                    duplicateCheck.nameError
                                                        ? 'border-rose-500 ring-2 ring-rose-500/30 focus:ring-rose-500/40'
                                                        : 'focus:ring-emerald-500/40'
                                                } ${
                                                    isDark
                                                        ? `bg-slate-950 ${duplicateCheck.nameError ? '' : 'border-slate-700'} text-white`
                                                        : `bg-white ${duplicateCheck.nameError ? '' : 'border-slate-300'} text-slate-900`
                                                }`}
                                            />
                                            {duplicateCheck.nameError ? (
                                                <p className="text-[10px] mt-1 leading-snug text-rose-500 font-medium flex items-start gap-1">
                                                    <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                                    <span>{duplicateCheck.nameError}</span>
                                                </p>
                                            ) : (
                                                <p className={`text-[10px] mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {isEn
                                                        ? 'Permanent ID stored in DB & Google Sheet.'
                                                        : 'ID permanen yang tersimpan di DB & Google Sheet.'}
                                                </p>
                                            )}
                                        </div>

                                        <div>
                                            <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Ticket Code Prefix' : 'Kode Singkat / Prefix Tiket'}
                                            </label>
                                            <input
                                                type="text"
                                                maxLength={5}
                                                value={formCode}
                                                onFocus={() => setFocusedField('code')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => {
                                                    setFormCodeAuto(false);
                                                    setFormCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                                                }}
                                                placeholder={isEn ? 'e.g. LAU' : 'cth. LAU'}
                                                className={`w-full rounded-xl border px-3 py-2 text-xs font-mono font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            />
                                            {duplicateCheck.codeWarning ? (
                                                <p className="text-[10px] mt-1 leading-snug text-amber-500 font-medium flex items-start gap-1">
                                                    <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                                    <span>{duplicateCheck.codeWarning}</span>
                                                </p>
                                            ) : (
                                                <p className={`text-[10px] mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {isEn
                                                        ? 'Front letters of every ticket ID.'
                                                        : 'Huruf depan pada nomor tiket isu.'}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                            {isEn ? 'Display Label' : 'Nama Tampilan'}
                                        </label>
                                        <input
                                            type="text"
                                            value={formLabel}
                                            onFocus={() => setFocusedField('label')}
                                            onBlur={() => setFocusedField(null)}
                                            onChange={(e) => setFormLabel(e.target.value)}
                                            placeholder={formName || (isEn ? 'e.g. HR, Legal, L&D' : 'cth. HR, Legal, L&D')}
                                            className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 ${
                                                duplicateCheck.labelError
                                                    ? 'border-rose-500 ring-2 ring-rose-500/30 focus:ring-rose-500/40'
                                                    : 'focus:ring-emerald-500/40'
                                            } ${
                                                isDark
                                                    ? `bg-slate-950 ${duplicateCheck.labelError ? '' : 'border-slate-700'} text-white`
                                                    : `bg-white ${duplicateCheck.labelError ? '' : 'border-slate-300'} text-slate-900`
                                            }`}
                                        />
                                        {duplicateCheck.labelError ? (
                                            <p className="text-[10px] mt-1 leading-snug text-rose-500 font-medium flex items-start gap-1">
                                                <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
                                                <span>{duplicateCheck.labelError}</span>
                                            </p>
                                        ) : (
                                            <p className={`text-[10px] mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn
                                                    ? 'Name shown in cards, filters & dropdowns (editable anytime).'
                                                    : 'Nama yang tampil di kartu, filter & dropdown (bebas diubah kapan saja).'}
                                            </p>
                                        )}
                                    </div>

                                    {/* Color Picker */}
                                    <div
                                        className="space-y-2"
                                        onMouseEnter={() => focusedField === null && setFocusedField('color')}
                                        onMouseLeave={() => focusedField === 'color' && setFocusedField(null)}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <label className={`text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                <Palette className="h-3.5 w-3.5" />
                                                <span>{isEn ? 'Department Color' : 'Warna Departemen'}</span>
                                            </label>
                                            <span
                                                className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold opacity-80"
                                                style={{ backgroundColor: formColor, color: computeContrastText(formColor) }}
                                            >
                                                {formColor}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {COLOR_PRESETS.map((hex) => (
                                                <button
                                                    key={hex}
                                                    type="button"
                                                    onFocus={() => setFocusedField('color')}
                                                    onBlur={() => setFocusedField(null)}
                                                    onClick={() => setFormColor(hex)}
                                                    className={`w-6 h-6 rounded-lg border-2 transition-transform cursor-pointer ${
                                                        formColor.toUpperCase() === hex.toUpperCase()
                                                            ? 'scale-110 border-white ring-2 ring-emerald-500'
                                                            : 'border-transparent hover:scale-105'
                                                    }`}
                                                    style={{ backgroundColor: hex }}
                                                    title={hex}
                                                />
                                            ))}
                                            <input
                                                type="color"
                                                value={formColor}
                                                onFocus={() => setFocusedField('color')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => setFormColor(e.target.value.toUpperCase())}
                                                className="w-8 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                                                title={isEn ? 'Pick custom color' : 'Pilih warna custom'}
                                            />
                                        </div>
                                    </div>

                                    {/* Subdivisions chip builder (on create only; existing departments manage inline on cards) */}
                                    {!editingDept && (
                                        <div className="space-y-2">
                                            <label className={`block text-[11px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Subdivisions (optional)' : 'Subdivisi / Unit Kerja (opsional)'}
                                            </label>
                                            <div className="flex items-center gap-1.5">
                                                <input
                                                    type="text"
                                                    value={formSubInput}
                                                    onFocus={() => setFocusedField('subdivisions')}
                                                    onBlur={() => setFocusedField(null)}
                                                    onChange={(e) => setFormSubInput(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            handleAddSubChipInModal();
                                                        }
                                                    }}
                                                    placeholder={isEn ? 'Type subdivision & press Enter' : 'Ketik subdivisi lalu klik Tambah / Enter'}
                                                    className={`flex-1 rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                        isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                    }`}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={handleAddSubChipInModal}
                                                    className={`px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                                                        isDark
                                                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                                            : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
                                                    }`}
                                                >
                                                    + {isEn ? 'Add' : 'Tambah'}
                                                </button>
                                            </div>
                                            <p className={`text-[10px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn
                                                    ? 'Sub-units selectable for staff accounts. Defaults to department name if empty.'
                                                    : 'Pilihan unit kerja pada akun staf. Default mengikuti nama departemen bila kosong.'}
                                            </p>
                                            {formSubs.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {formSubs.map((s) => (
                                                        <span
                                                            key={s}
                                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border ${
                                                                isDark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'
                                                            }`}
                                                        >
                                                            {s}
                                                            <button
                                                                type="button"
                                                                onClick={() => setFormSubs((prev) => prev.filter((x) => x !== s))}
                                                                className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                                            >
                                                                <X className="h-3 w-3" />
                                                            </button>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="sm:col-span-2">
                                            <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Aliases (comma-separated)' : 'Alias / Kata Kunci Sync'}
                                            </label>
                                            <input
                                                type="text"
                                                value={formAliases}
                                                onFocus={() => setFocusedField('aliases')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => setFormAliases(e.target.value)}
                                                placeholder={isEn ? 'e.g. linen, cuci' : 'cth. linen, cuci'}
                                                className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            />
                                            <p className={`text-[10px] mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn
                                                    ? 'Alternate names matched during Employee Sheet sync.'
                                                    : 'Nama alternatif yang dikenali saat sync Sheet Karyawan.'}
                                            </p>
                                        </div>
                                        <div>
                                            <label className={`block text-[11px] font-semibold uppercase tracking-wider mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                {isEn ? 'Sort Order' : 'Urutan'}
                                            </label>
                                            <input
                                                type="number"
                                                min={0}
                                                max={9999}
                                                value={formOrder}
                                                onFocus={() => setFocusedField('order')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => setFormOrder(e.target.value)}
                                                className={`w-full rounded-xl border px-3 py-2 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                                }`}
                                            />
                                            <p className={`text-[10px] mt-1 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'Smaller = higher up.' : 'Kecil = tampil di atas.'}
                                            </p>
                                        </div>
                                    </div>

                                    <div
                                        className="pt-1 space-y-1"
                                        onMouseEnter={() => focusedField === null && setFocusedField('active')}
                                        onMouseLeave={() => focusedField === 'active' && setFocusedField(null)}
                                    >
                                        <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={formActive}
                                                onFocus={() => setFocusedField('active')}
                                                onBlur={() => setFocusedField(null)}
                                                onChange={(e) => setFormActive(e.target.checked)}
                                                className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500"
                                            />
                                            <span>{isEn ? 'Active (shown in dropdowns and bot sync)' : 'Aktif (muncul di semua dropdown & sinkronisasi bot)'}</span>
                                        </label>
                                        <p className={`text-[10px] pl-6 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {isEn
                                                ? 'Checked: selectable in Report Issue, Add User, filters & synced to WhatsApp Bot. Unchecked: hidden from new forms/bot while keeping old tickets intact.'
                                                : 'Dicentang: muncul di Lapor Isu, Tambah Akun, filter & dikenali Bot WA. Tidak dicentang: disembunyikan dari form baru/bot tanpa menghapus tiket lama.'}
                                        </p>
                                    </div>
                                </div>

                                {/* Right Column: Live Dashboard Preview */}
                                <div className="lg:sticky lg:top-0">
                                    <DepartmentLivePreview
                                        name={formName}
                                        displayLabel={formLabel}
                                        shortCode={formCode || deriveShortCode(formName)}
                                        colorBg={formColor}
                                        colorText={computeContrastText(formColor)}
                                        subdivisions={
                                            editingDept
                                                ? editingDept.subdivisions
                                                : formSubInput.trim()
                                                    ? [...formSubs, formSubInput.trim()]
                                                    : formSubs
                                        }
                                        aliases={formAliases}
                                        sortOrder={formOrder}
                                        isActive={formActive}
                                        existingDepartments={departments}
                                        editingDeptId={editingDept?.id || null}
                                        focusedField={focusedField}
                                        isDark={isDark}
                                        isEn={isEn}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className={`flex items-center justify-end gap-2 px-5 py-3.5 border-t shrink-0 ${isDark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-200 bg-slate-50/80'}`}>
                            <button
                                type="button"
                                onClick={() => setModalOpen(false)}
                                className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                                    isDark
                                        ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                            <button
                                type="submit"
                                disabled={formSubmitting || Boolean(duplicateCheck.blockingError)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer disabled:opacity-50"
                            >
                                {formSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                <span>{editingDept ? (isEn ? 'Save Changes' : 'Simpan Perubahan') : (isEn ? 'Create Department' : 'Tambah Departemen')}</span>
                            </button>
                        </div>
                    </form>
                </div>,
                document.body
            )}
        </div>
    );
}
