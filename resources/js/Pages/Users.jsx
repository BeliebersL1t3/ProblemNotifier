import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import axios from 'axios';
import { Head, Link, usePage } from '@inertiajs/react';
import { 
    Users as UsersIcon, Plus, Search, Shield, ShieldCheck, ShieldAlert, 
    KeyRound, Building2, Phone, CheckCircle2, AlertCircle, Edit, Trash2, 
    RefreshCw, RotateCcw, Activity, Eye, Filter, ArrowLeft,
    CheckSquare, Square, MinusSquare, FileSpreadsheet, MessageSquare
} from 'lucide-react';

import { useLanguage } from '@/context/LanguageContext';
import { LeanHeader } from '@/Components/CampusFix/LeanHeader';
import { MobileBottomNav } from '@/Components/CampusFix/MobileBottomNav';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useAuth } from '@/hooks/useAuth';
import { getDepartmentTheme, formatDepartmentDisplay, useDepartmentsCatalog } from '@/constants/departments';
import SubdivisionTag from '@/Components/CampusFix/SubdivisionTag';
import { UsersListSkeleton, AuditTrailSkeleton, SkeletonBlock } from '@/Components/CampusFix/SkeletonUI';

const UserModal = lazy(() =>
    import('@/Components/Users/UserModal').then((m) => ({ default: m.UserModal }))
);
const AuditTrailTab = lazy(() =>
    import('@/Components/Users/AuditTrailTab').then((m) => ({ default: m.AuditTrailTab }))
);
const BatchPermissionsModal = lazy(() =>
    import('@/Components/Users/BatchPermissionsModal').then((m) => ({ default: m.BatchPermissionsModal }))
);
const EmployeeSheetSyncModal = lazy(() =>
    import('@/Components/Users/EmployeeSheetSyncModal').then((m) => ({ default: m.EmployeeSheetSyncModal }))
);
const WhatsAppTemplatesTab = lazy(() =>
    import('@/Components/Users/WhatsAppTemplatesTab').then((m) => ({ default: m.WhatsAppTemplatesTab }))
);
const DepartmentsTab = lazy(() =>
    import('@/Components/Users/DepartmentsTab').then((m) => ({ default: m.DepartmentsTab }))
);
const GoogleIntegrationTab = lazy(() =>
    import('@/Components/Users/GoogleIntegrationTab').then((m) => ({ default: m.GoogleIntegrationTab }))
);

export default function UsersPage({ initialUsers = [], initialStats = {} }) {
    return <UsersInner initialUsers={initialUsers} initialStats={initialStats} />;
}

function UsersInner({ initialUsers, initialStats }) {
    const { props: pageProps } = usePage();
    const isInitialUsersLoaded = pageProps?.initialUsers !== undefined;
    const isInitialStatsLoaded = pageProps?.initialStats !== undefined;
    const { lang } = useLanguage();
    const { isDark } = useLeanTheme();
    const { user: currentUser } = useAuth();
    const { departments: DEPARTMENTS } = useDepartmentsCatalog();

    const [users, setUsers] = useState(initialUsers || []);
    const [stats, setStats] = useState(initialStats || {});
    const [hasManualFetch, setHasManualFetch] = useState(false);
    const isFirstFilterRunRef = useRef(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');
    const [deptFilter, setDeptFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'archived'
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!hasManualFetch && Array.isArray(pageProps?.initialUsers)) {
            setUsers(pageProps.initialUsers);
        }
    }, [pageProps?.initialUsers, hasManualFetch]);

    useEffect(() => {
        if (!hasManualFetch && pageProps?.initialStats && typeof pageProps.initialStats === 'object') {
            setStats(pageProps.initialStats);
        }
    }, [pageProps?.initialStats, hasManualFetch]);

    const showInitialStatsSkeleton = !isInitialStatsLoaded && !hasManualFetch;
    const showUsersSkeleton = (!isInitialUsersLoaded && !hasManualFetch) || (loading && users.length === 0);

    // Multi-Select & Batch Action State
    const [selectedUserIds, setSelectedUserIds] = useState([]);
    const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
    const [isBatchDeleteModalOpen, setIsBatchDeleteModalOpen] = useState(false);
    const [batchDeleteLoading, setBatchDeleteLoading] = useState(false);
    const [batchRestoreLoading, setBatchRestoreLoading] = useState(false);

    // Modals
    const [isUserModalOpen, setIsUserModalOpen] = useState(false);
    const [selectedUser, setSelectedUser] = useState(null);
    const [isEmployeeSheetModalOpen, setIsEmployeeSheetModalOpen] = useState(false);
    const [googleIssuesCount, setGoogleIssuesCount] = useState(0);
    const [activeMainTab, setActiveMainTab] = useState(() => {
        if (typeof window === 'undefined') return 'users';
        const tabParam = new URLSearchParams(window.location.search).get('tab');
        if (
            tabParam === 'wa-templates' ||
            tabParam === 'audit' ||
            tabParam === 'departments' ||
            tabParam === 'issue-audit' ||
            tabParam === 'google-integration'
        ) {
            return tabParam;
        }
        return 'users';
    }); // 'users' | 'audit' | 'wa-templates' | 'departments' | 'issue-audit' | 'google-integration'

    // Lightweight cached Google Sheets permission badge check (zero Google API calls)
    useEffect(() => {
        let active = true;
        axios
            .get('/api/google-integration/status')
            .then((res) => {
                if (!active) return;
                const count = Number(res.data?.access_report?.summary?.needs_attention ?? 0);
                if (Number.isFinite(count)) {
                    setGoogleIssuesCount(count);
                }
            })
            .catch((err) => {
                console.warn('[Users] Failed checking cached Google integration status:', err);
            });
        return () => {
            active = false;
        };
    }, []);

    const switchMainTab = (nextTab) => {
        setActiveMainTab(nextTab);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (nextTab === 'users') {
                url.searchParams.delete('tab');
            } else {
                url.searchParams.set('tab', nextTab);
            }
            window.history.replaceState({}, '', url.toString());
        }
    };

    // Toast notification (memoized so child tabs never re-run mount effects on parent state updates)
    const [toastMessage, setToastMessage] = useState(null);
    const toastTimerRef = useRef(null);

    const showToast = useCallback((msg, isError = false) => {
        setToastMessage({ text: msg, isError });
        if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = setTimeout(() => {
            setToastMessage(null);
            toastTimerRef.current = null;
        }, 4000);
    }, []);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    // Reset selection when changing status tabs
    useEffect(() => {
        setSelectedUserIds([]);
    }, [statusFilter]);

    // Selection helpers: in archived tab, selectable are archived; in active tab, only department/staff accounts (admins excluded from auto-select all)
    const selectableUsers = statusFilter === 'archived'
        ? users.filter(u => u.is_archived)
        : users.filter(u => !u.is_archived && u.role !== 'admin');

    const isAllSelected = selectableUsers.length > 0 && selectableUsers.every(u => selectedUserIds.includes(u.id));
    const isSomeSelected = selectedUserIds.length > 0 && !isAllSelected;

    const selectedUsers = users.filter(u => selectedUserIds.includes(u.id));
    const selectedAdminUsers = selectedUsers.filter(u => u.role === 'admin');
    const selectedDeptUsers = selectedUsers.filter(u => u.role !== 'admin');
    const selectedIncludesSelf = selectedUserIds.includes(currentUser?.id);

    // Only non-admin active users can be deleted via batch (excluding current user and admins)
    const effectiveDeleteCount = selectedUsers.filter(u => u.id !== currentUser?.id && u.role !== 'admin').length;

    const handleSelectAll = () => {
        if (isAllSelected) {
            setSelectedUserIds([]);
        } else {
            setSelectedUserIds(selectableUsers.map(u => u.id));
        }
    };

    const handleSelectUser = (id) => {
        setSelectedUserIds(prev => 
            prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
        );
    };

    const handleDeselectAll = () => {
        setSelectedUserIds([]);
    };

    const handleBatchSuccess = (updatedUsersList) => {
        if (updatedUsersList && updatedUsersList.length > 0) {
            setUsers(prev => {
                const updatedMap = new Map(updatedUsersList.map(u => [u.id, u]));
                return prev.map(u => updatedMap.get(u.id) || u);
            });
        } else {
            fetchUsers();
        }
        setSelectedUserIds([]);
    };

    const handleConfirmBatchDelete = async () => {
        if (selectedUserIds.length === 0) return;
        setBatchDeleteLoading(true);
        try {
            const res = await axios.post('/api/users/batch-destroy', {
                user_ids: selectedUserIds,
            });
            if (res.data?.success) {
                showToast(res.data.message || `${res.data.archived_count} akun berhasil di-archive`);
                setIsBatchDeleteModalOpen(false);
                setSelectedUserIds([]);
                fetchUsers();
            } else {
                showToast(res.data?.message || 'Gagal meng-archive akun', true);
            }
        } catch (e) {
            showToast(e.response?.data?.message || 'Terjadi kesalahan sistem saat menghapus akun', true);
        } finally {
            setBatchDeleteLoading(false);
        }
    };

    const handleBatchRestore = async () => {
        if (selectedUserIds.length === 0) return;
        const confirmMsg = lang === 'id'
            ? `Pulihkan ${selectedUserIds.length} akun yang dipilih agar aktif kembali?`
            : `Restore ${selectedUserIds.length} selected accounts so they become active again?`;
        if (!confirm(confirmMsg)) return;

        setBatchRestoreLoading(true);
        try {
            const res = await axios.post('/api/users/batch-restore', {
                user_ids: selectedUserIds,
            });
            if (res.data?.success) {
                showToast(res.data.message || `${res.data.restored_count} akun berhasil dipulihkan`);
                setSelectedUserIds([]);
                fetchUsers();
            } else {
                showToast(res.data?.message || 'Gagal memulihkan akun', true);
            }
        } catch (e) {
            showToast(e.response?.data?.message || 'Terjadi kesalahan sistem saat memulihkan akun', true);
        } finally {
            setBatchRestoreLoading(false);
        }
    };

    const fetchUsers = async () => {
        setHasManualFetch(true);
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (searchQuery) params.append('q', searchQuery);
            if (roleFilter !== 'all') params.append('role', roleFilter);
            if (deptFilter !== 'all') params.append('department', deptFilter);
            if (statusFilter) params.append('status', statusFilter);

            const res = await axios.get(`/api/users?${params.toString()}`);
            if (res.data?.success) {
                setUsers(res.data.data || []);
                if (res.data.stats) setStats(res.data.stats);
            }
        } catch (e) {
            console.error('Failed to fetch users:', e);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isFirstFilterRunRef.current) {
            isFirstFilterRunRef.current = false;
            return undefined;
        }
        const timer = setTimeout(() => {
            fetchUsers();
        }, 250);
        return () => clearTimeout(timer);
    }, [searchQuery, roleFilter, deptFilter, statusFilter]);

    const handleCreateUser = () => {
        setSelectedUser(null);
        setIsUserModalOpen(true);
    };

    const handleEditUser = (u) => {
        setSelectedUser(u);
        setIsUserModalOpen(true);
    };

    const handleArchiveUser = async (targetUser) => {
        if (targetUser.id === currentUser?.id) {
            alert(lang === 'id' ? 'Anda tidak dapat meng-archive akun Anda sendiri yang sedang aktif.' : 'You cannot archive your own active account.');
            return;
        }

        const confirmMsg = lang === 'id'
            ? `Archive (Soft Delete) akun ${targetUser.name}?\nAkun ini tidak akan bisa login lagi, namun seluruh riwayat data isu dan pelaporan tetap aman.`
            : `Archive (Soft Delete) account ${targetUser.name}?\nThis account won't be able to log in, but all historical issue reports and logs remain safe.`;

        if (!confirm(confirmMsg)) return;

        try {
            const res = await axios.delete(`/api/users/${targetUser.id}`);
            if (res.data?.success) {
                showToast(res.data.message || 'Akun berhasil di-archive');
                fetchUsers();
            } else {
                showToast(res.data?.message || 'Gagal meng-archive akun', true);
            }
        } catch (e) {
            showToast(e.response?.data?.message || 'Terjadi kesalahan sistem', true);
        }
    };

    const handleRestoreUser = async (targetUser) => {
        const confirmMsg = lang === 'id'
            ? `Pulihkan akun ${targetUser.name} agar dapat aktif dan login kembali?`
            : `Restore account ${targetUser.name} so it can log in and be active again?`;

        if (!confirm(confirmMsg)) return;

        try {
            const res = await axios.post(`/api/users/${targetUser.id}/restore`);
            if (res.data?.success) {
                showToast(res.data.message || 'Akun berhasil dipulihkan');
                fetchUsers();
            } else {
                showToast(res.data?.message || 'Gagal memulihkan akun', true);
            }
        } catch (e) {
            showToast(e.response?.data?.message || 'Terjadi kesalahan sistem', true);
        }
    };

    const handleResetPassword = async (targetUser) => {
        const confirmMsg = lang === 'id'
            ? `Reset password untuk ${targetUser.name}?\nSistem akan membuat password baru dan mencatatnya ke audit log.`
            : `Reset password for ${targetUser.name}?\nThe system will generate a new password and log the action.`;

        if (!confirm(confirmMsg)) return;

        try {
            const res = await axios.post(`/api/users/${targetUser.id}/reset-password`);
            if (res.data?.success) {
                showToast(`Password ${targetUser.name} berhasil direset: "${res.data.new_password}"`);
                fetchUsers();
            } else {
                showToast(res.data?.message || 'Gagal mereset password', true);
            }
        } catch (e) {
            showToast(e.response?.data?.message || 'Terjadi kesalahan sistem', true);
        }
    };


    return (
        <div
            className={`lean-root ${
                isDark ? 'lean-theme-dark text-slate-100' : 'lean-theme-light text-slate-800'
            } min-h-screen flex flex-col font-sans pb-28 md:pb-12 transition-colors duration-300 w-full max-w-full overflow-x-clip selection:bg-emerald-500 selection:text-white`}
        >
            <Head title={lang === 'id' ? 'Panel Admin & Konfigurasi' : 'Admin Panel & Configuration'} />

            <LeanHeader activePage="users" />

            <main className="mx-auto w-full max-w-[1600px] 2xl:max-w-[1760px] flex-1 space-y-5 px-4 pt-6 sm:px-6 lg:px-8">
                {/* Header Banner & Breadcrumbs */}
                <div
                    className={`rounded-2xl p-5 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border shadow-lg transition-colors liquid-glass-card`}
                >
                    <div className="flex items-center gap-4">
                        <Link
                            href="/profile"
                            className={`p-2.5 rounded-xl border transition-colors duration-150 cursor-pointer shadow-xs ${
                                isDark
                                    ? 'bg-slate-800/90 hover:bg-emerald-600 hover:text-white hover:border-emerald-500 text-slate-300 border-slate-700'
                                    : 'bg-slate-100 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-slate-600 border-slate-200'
                            }`}
                            title={lang === 'id' ? 'Kembali ke Profile' : 'Back to Profile'}
                        >
                            <ArrowLeft className="h-5 w-5" />
                        </Link>
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h1
                                    className={`text-xl sm:text-2xl font-semibold tracking-tight ${
                                        isDark ? 'text-white' : 'text-slate-900'
                                    }`}
                                >
                                    {lang === 'id' ? 'Panel Admin & Konfigurasi' : 'Admin Panel & Configuration'}
                                </h1>
                                <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                                    isDark
                                        ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}>
                                    Admin Hub
                                </span>
                            </div>
                            <p className={`text-xs sm:text-sm mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {lang === 'id'
                                    ? 'Kelola akun staf, audit perubahan isu & sistem, template pesan WA, serta departemen resort'
                                    : 'Manage staff accounts, issue & security audit logs, WhatsApp templates, and resort departments'}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Primary Tab Navigation: Users Management vs Audit Trail vs WhatsApp Templates vs Departments */}
                <div
                    className={`grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 border-b pb-3 ${
                        isDark ? 'border-white/10' : 'border-slate-200/70'
                    }`}
                >
                    <button
                        type="button"
                        onClick={() => switchMainTab('users')}
                        className={`flex items-center justify-center sm:justify-start gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'users'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <UsersIcon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{lang === 'id' ? 'Daftar Pengguna' : 'Users Directory'}</span>
                        <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tabular-nums shrink-0 ${
                                activeMainTab === 'users'
                                    ? 'bg-white/20 text-white keep-white'
                                    : isDark
                                        ? 'bg-slate-800 text-emerald-400'
                                        : 'bg-emerald-50 text-emerald-700'
                            }`}
                        >
                            {stats.total_users ?? 0}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => switchMainTab('audit')}
                        className={`flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'audit'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Activity className={`h-4 w-4 shrink-0 ${activeMainTab === 'audit' ? 'text-white' : 'text-emerald-500'}`} />
                        <span className="truncate">{lang === 'id' ? 'Audit & Sheets' : 'Audit Trail'}</span>
                        <span
                            className={`hidden sm:inline-flex px-1.5 py-0.5 rounded-md text-[10px] font-medium items-center gap-1 shrink-0 ${
                                activeMainTab === 'audit'
                                    ? 'bg-white/20 text-white keep-white'
                                    : isDark
                                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                        >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${activeMainTab === 'audit' ? 'bg-white' : 'bg-emerald-500'}`} />
                            Live Sync
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() => switchMainTab('wa-templates')}
                        className={`flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'wa-templates'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <MessageSquare className={`h-4 w-4 shrink-0 ${activeMainTab === 'wa-templates' ? 'text-white' : 'text-emerald-500'}`} />
                        <span className="truncate">{lang === 'id' ? 'Template WA' : 'WA Templates'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => switchMainTab('departments')}
                        className={`flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'departments'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Building2 className={`h-4 w-4 shrink-0 ${activeMainTab === 'departments' ? 'text-white' : 'text-emerald-500'}`} />
                        <span className="truncate">{lang === 'id' ? 'Departemen' : 'Departments'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => switchMainTab('issue-audit')}
                        className={`flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'issue-audit'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <FileSpreadsheet className={`h-4 w-4 shrink-0 ${activeMainTab === 'issue-audit' ? 'text-white' : 'text-sky-500'}`} />
                        <span className="truncate">{lang === 'id' ? 'Audit & Sheet Isu' : 'Issues Audit & Sheets'}</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => switchMainTab('google-integration')}
                        className={`flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer border ${
                            activeMainTab === 'google-integration'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-sm'
                                : isDark
                                    ? 'liquid-glass-subtle text-slate-300 hover:text-white'
                                    : 'liquid-glass-subtle text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <KeyRound className={`h-4 w-4 shrink-0 ${activeMainTab === 'google-integration' ? 'text-white' : 'text-amber-500'}`} />
                        <span className="truncate">{lang === 'id' ? 'Integrasi Google' : 'Google Integration'}</span>
                        {googleIssuesCount > 0 && (
                            <span
                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                                    activeMainTab === 'google-integration'
                                        ? 'bg-white/25 text-white keep-white'
                                        : 'bg-rose-500 text-white keep-white'
                                }`}
                                title={
                                    lang === 'id'
                                        ? `${googleIssuesCount} spreadsheet belum memiliki izin Editor`
                                        : `${googleIssuesCount} spreadsheet(s) missing Editor access`
                                }
                            >
                                {googleIssuesCount}
                            </span>
                        )}
                    </button>
                </div>

                {activeMainTab === 'users' ? (
                    <>
                        {/* Users Directory Toolbar */}
                        <div className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 liquid-glass-card">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <UsersIcon className="h-4 w-4 text-emerald-500 shrink-0" />
                                    <h2 className={`text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {lang === 'id' ? 'Daftar Pengguna' : 'Users Directory'}
                                    </h2>
                                </div>
                                <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {lang === 'id'
                                        ? 'Kelola akun staf, izin akses, reset password, serta sinkronisasi dari Master Spreadsheet Karyawan.'
                                        : 'Manage staff accounts, permissions, password resets, and sync from the Master Employee Sheet.'}
                                </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsEmployeeSheetModalOpen(true)}
                                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors duration-150 border cursor-pointer ${
                                        isDark
                                            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/50'
                                            : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                    }`}
                                    title={lang === 'id' ? 'Sinkronkan data staf dari Google Spreadsheet Master' : 'Sync staff from Google Spreadsheet'}
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                                    <span>{lang === 'id' ? 'Sync Spreadsheet Karyawan' : 'Sync Employee Sheet'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleCreateUser}
                                    className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors duration-150 shadow-sm cursor-pointer"
                                >
                                    <Plus className="h-4 w-4" />
                                    <span>{lang === 'id' ? 'Tambah Akun' : 'New User'}</span>
                                </button>
                            </div>
                        </div>

                        {/* Quick Stats Grid - 4 Balanced Columns, All Clickable with Two-Way Filter Sync */}
                        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {/* Total Akun Stat Card */}
                            <div
                                onClick={() => {
                                    setStatusFilter('active');
                                    setRoleFilter('all');
                                }}
                                className={`rounded-2xl border p-3.5 sm:p-4 space-y-1.5 cursor-pointer transition-colors duration-150 liquid-glass-card liquid-glass-interactive ${
                                    statusFilter === 'active' && roleFilter === 'all'
                                        ? 'liquid-glass-tint-emerald outline-2 outline-emerald-500 -outline-offset-2'
                                        : ''
                                }`}
                                title={lang === 'id' ? 'Klik untuk tampilkan semua akun aktif' : 'Click to show all active accounts'}
                            >
                                <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    <span>{lang === 'id' ? 'Total Akun' : 'Total Accounts'}</span>
                                    {statusFilter === 'active' && roleFilter === 'all' && (
                                        <span className="text-[10px] font-semibold bg-emerald-600 text-white keep-white px-1.5 py-0.5 rounded-md">
                                            Aktif
                                        </span>
                                    )}
                                </div>
                                <div className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showInitialStatsSkeleton ? <SkeletonBlock isDark={isDark} className="h-7 w-12 mt-0.5" /> : (stats.total_users ?? 0)}
                                </div>
                            </div>

                            {/* Admin Stat Card */}
                            <div
                                onClick={() => {
                                    if (roleFilter === 'admin' && statusFilter === 'active') {
                                        setRoleFilter('all');
                                    } else {
                                        setStatusFilter('active');
                                        setRoleFilter('admin');
                                    }
                                }}
                                className={`rounded-2xl border p-3.5 sm:p-4 space-y-1.5 cursor-pointer transition-colors duration-150 liquid-glass-card liquid-glass-interactive liquid-glass-tint-emerald ${
                                    roleFilter === 'admin' && statusFilter === 'active'
                                        ? 'outline-2 outline-emerald-400 -outline-offset-2'
                                        : ''
                                }`}
                                title={lang === 'id' ? 'Klik untuk filter akun Administrator' : 'Click to filter Administrator accounts'}
                            >
                                <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                    <span>Admin</span>
                                    {roleFilter === 'admin' && statusFilter === 'active' && (
                                        <span className="text-[10px] font-semibold bg-emerald-600 text-white keep-white px-1.5 py-0.5 rounded-md">
                                            Aktif
                                        </span>
                                    )}
                                </div>
                                <div className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    {showInitialStatsSkeleton ? <SkeletonBlock isDark={isDark} className="h-7 w-12 mt-0.5" /> : (stats.total_admins ?? 0)}
                                </div>
                            </div>

                            {/* User Biasa / Departemen Stat Card */}
                            <div
                                onClick={() => {
                                    if (roleFilter === 'department' && statusFilter === 'active') {
                                        setRoleFilter('all');
                                    } else {
                                        setStatusFilter('active');
                                        setRoleFilter('department');
                                    }
                                }}
                                className={`rounded-2xl border p-3.5 sm:p-4 space-y-1.5 cursor-pointer transition-colors duration-150 liquid-glass-card liquid-glass-interactive liquid-glass-tint-sky ${
                                    roleFilter === 'department' && statusFilter === 'active'
                                        ? 'outline-2 outline-sky-400 -outline-offset-2'
                                        : ''
                                }`}
                                title={lang === 'id' ? 'Klik untuk filter akun User Biasa / Departemen' : 'Click to filter Department accounts'}
                            >
                                <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-sky-400' : 'text-sky-700'}`}>
                                    <span>{lang === 'id' ? 'User Biasa / Staf' : 'Department Staff'}</span>
                                    {roleFilter === 'department' && statusFilter === 'active' && (
                                        <span className="text-[10px] font-semibold bg-sky-600 text-white keep-white px-1.5 py-0.5 rounded-md">
                                            Aktif
                                        </span>
                                    )}
                                </div>
                                <div className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                                    {showInitialStatsSkeleton ? <SkeletonBlock isDark={isDark} className="h-7 w-12 mt-0.5" /> : (stats.total_departments ?? 0)}
                                </div>
                            </div>

                            {/* Di-Archive Stat Card */}
                            <div
                                onClick={() => {
                                    if (statusFilter === 'archived') {
                                        setStatusFilter('active');
                                    } else {
                                        setStatusFilter('archived');
                                    }
                                }}
                                className={`rounded-2xl border p-3.5 sm:p-4 space-y-1.5 cursor-pointer transition-colors duration-150 liquid-glass-card liquid-glass-interactive ${
                                    statusFilter === 'archived'
                                        ? 'liquid-glass-tint-rose outline-2 outline-rose-400 -outline-offset-2'
                                        : ''
                                }`}
                                title={lang === 'id' ? 'Klik untuk filter akun yang di-archive' : 'Click to filter archived accounts'}
                            >
                                <div className={`text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    <span>{lang === 'id' ? 'Di-Archive' : 'Archived'}</span>
                                    {statusFilter === 'archived' && (
                                        <span className="text-[10px] font-semibold bg-rose-600 text-white keep-white px-1.5 py-0.5 rounded-md">
                                            {lang === 'id' ? 'Aktif' : 'Active'}
                                        </span>
                                    )}
                                </div>
                                <div className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showInitialStatsSkeleton ? <SkeletonBlock isDark={isDark} className="h-7 w-12 mt-0.5" /> : (stats.total_archived ?? 0)}
                                </div>
                            </div>
                        </div>

                        {/* Filter & Search Bar */}
                        <div
                            className="rounded-2xl border p-3.5 sm:p-4 shadow-lg space-y-3 liquid-glass-card"
                        >
                            {/* Top: Full-Width Search Input */}
                            <div className="relative w-full">
                                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={e => setSearchQuery(e.target.value)}
                                    placeholder={lang === 'id' ? 'Cari nama, email, departemen, nomor WA...' : 'Search name, email, department, phone...'}
                                    className={`w-full rounded-xl border pl-10 pr-4 py-2.5 text-xs font-medium focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 focus:outline-none transition-colors liquid-glass-control ${
                                        isDark
                                            ? 'text-slate-100 placeholder-slate-500'
                                            : 'text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                            </div>

                            {/* Bottom: Filter Controls & Status Tab */}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                                <div className="grid grid-cols-2 gap-2 flex-1">
                                    {/* Role Filter */}
                                    <select
                                        value={roleFilter}
                                        onChange={e => setRoleFilter(e.target.value)}
                                        className={`w-full rounded-xl border px-3 py-2 text-xs font-medium focus:border-emerald-500 focus:outline-none cursor-pointer truncate liquid-glass-control ${
                                            isDark
                                                ? 'text-slate-100'
                                                : 'text-slate-900'
                                        }`}
                                    >
                                        <option value="all">{lang === 'id' ? 'Semua Role' : 'All Roles'}</option>
                                        <option value="admin">Administrator</option>
                                        <option value="department">{lang === 'id' ? 'User Biasa / Staf' : 'Department Staff'}</option>
                                    </select>

                                    {/* Department Filter */}
                                    <select
                                        value={deptFilter}
                                        onChange={e => setDeptFilter(e.target.value)}
                                        className={`w-full rounded-xl border px-3 py-2 text-xs font-medium focus:border-emerald-500 focus:outline-none cursor-pointer truncate liquid-glass-control ${
                                            isDark
                                                ? 'text-slate-100'
                                                : 'text-slate-900'
                                        }`}
                                    >
                                        <option value="all">{lang === 'id' ? 'Semua Dept' : 'All Depts'}</option>
                                        {DEPARTMENTS.map(d => (
                                            <option key={d} value={d}>{formatDepartmentDisplay(d)}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Status Filter Tabs (Aktif / Archived) */}
                                <div
                                    className="flex items-center rounded-xl border p-1 text-xs font-bold shrink-0 liquid-glass-subtle"
                                >
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('active')}
                                        className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg transition-colors duration-150 tabular-nums text-center cursor-pointer ${
                                            statusFilter === 'active'
                                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {lang === 'id' ? 'Aktif' : 'Active'} ({showInitialStatsSkeleton ? '...' : (stats.total_users ?? 0)})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStatusFilter('archived')}
                                        className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg transition-colors duration-150 tabular-nums text-center cursor-pointer ${
                                            statusFilter === 'archived'
                                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        Archived ({showInitialStatsSkeleton ? '...' : (stats.total_archived ?? 0)})
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Toast Alert */}
                        {toastMessage && (
                            <div
                                className={`p-4 rounded-xl border shadow-lg flex items-center justify-between gap-3 text-xs font-bold animate-in fade-in slide-in-from-top-2 duration-200 ${
                                    toastMessage.isError
                                        ? isDark
                                            ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                                            : 'bg-rose-50 border-rose-200 text-rose-800'
                                        : isDark
                                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                }`}
                            >
                                <div className="flex items-center gap-2">
                                    {toastMessage.isError ? (
                                        <AlertCircle className={`h-4 w-4 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
                                    ) : (
                                        <CheckCircle2 className={`h-4 w-4 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                    )}
                                    <span>{toastMessage.text}</span>
                                </div>
                                <button type="button" onClick={() => setToastMessage(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
                                    &times;
                                </button>
                            </div>
                        )}

                        {/* Batch Action Toolbar */}
                        {selectedUserIds.length > 0 && (
                            <div
                                className="rounded-2xl border-2 p-4 sm:p-5 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in fade-in slide-in-from-top-4 duration-300 liquid-glass-card liquid-glass-tint-emerald"
                            >
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white keep-white flex items-center justify-center font-semibold tabular-nums text-sm shadow-sm shrink-0">
                                        {selectedUserIds.length}
                                    </div>
                                    <div>
                                        <div className={`font-semibold tracking-tight text-sm sm:text-base flex items-center gap-2 flex-wrap ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            <span>
                                                {lang === 'id'
                                                    ? selectedAdminUsers.length > 0 && selectedDeptUsers.length > 0
                                                        ? `${selectedUserIds.length} Akun Dipilih (${selectedDeptUsers.length} Staf, ${selectedAdminUsers.length} Admin)`
                                                        : selectedAdminUsers.length > 0
                                                            ? `${selectedAdminUsers.length} Akun Administrator Dipilih`
                                                            : `${selectedDeptUsers.length} Akun Staf Dipilih`
                                                    : selectedAdminUsers.length > 0 && selectedDeptUsers.length > 0
                                                        ? `${selectedUserIds.length} Accounts Selected (${selectedDeptUsers.length} Staff, ${selectedAdminUsers.length} Admin)`
                                                        : selectedAdminUsers.length > 0
                                                            ? `${selectedAdminUsers.length} Administrator Account(s) Selected`
                                                            : `${selectedDeptUsers.length} Staff Account(s) Selected`}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleDeselectAll}
                                                className={`text-xs underline cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
                                            >
                                                {lang === 'id' ? 'Batalkan' : 'Cancel'}
                                            </button>
                                        </div>
                                        <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                            {lang === 'id'
                                                ? statusFilter === 'archived'
                                                    ? 'Pulihkan massal akun yang dipilih agar aktif kembali.'
                                                    : selectedAdminUsers.length > 0
                                                        ? 'Akun Administrator memiliki hak penuh inheren dan dilindungi dari pembatasan akses.'
                                                        : 'Ubah izin massal atau archive (soft delete) akun staf terpilih dengan aman.'
                                                : statusFilter === 'archived'
                                                    ? 'Batch restore selected accounts so they become active again.'
                                                    : selectedAdminUsers.length > 0
                                                        ? 'Administrator accounts have inherent full access and are protected from restrictions.'
                                                        : 'Safely update permissions or soft-delete (archive) selected staff accounts.'}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                                    {statusFilter === 'archived' ? (
                                        <button
                                            type="button"
                                            onClick={handleBatchRestore}
                                            disabled={batchRestoreLoading}
                                            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors duration-150 shadow-sm cursor-pointer disabled:opacity-50"
                                        >
                                            <RotateCcw className={`h-4 w-4 ${batchRestoreLoading ? 'animate-spin' : ''}`} />
                                            <span>
                                                {batchRestoreLoading
                                                    ? (lang === 'id' ? 'Memulihkan...' : 'Restoring...')
                                                    : (lang === 'id' ? `Pulihkan ${selectedUserIds.length} Akun` : `Restore ${selectedUserIds.length} Account(s)`)}
                                            </span>
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (selectedDeptUsers.length === 0) {
                                                        showToast(lang === 'id' ? 'Akun Administrator memiliki hak akses penuh inheren dan tidak dapat diubah izinnya via matriks staf.' : 'Administrator accounts have full inherent permissions.', true);
                                                        return;
                                                    }
                                                    setIsBatchModalOpen(true);
                                                }}
                                                disabled={batchDeleteLoading || selectedDeptUsers.length === 0}
                                                className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors duration-150 shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                                title={selectedDeptUsers.length === 0 ? 'Izin Administrator tidak dapat diubah via matriks staf' : 'Atur hak akses granular staf terpilih'}
                                            >
                                                <ShieldCheck className="h-4 w-4" />
                                                <span>{lang === 'id' ? 'Atur Izin...' : 'Permissions...'}</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (effectiveDeleteCount === 0) {
                                                        showToast(lang === 'id' ? 'Akun Administrator dan akun sendiri dilindungi dari penghapusan massal.' : 'Administrator accounts and your own account are protected from batch deletion.', true);
                                                        return;
                                                    }
                                                    setIsBatchDeleteModalOpen(true);
                                                }}
                                                disabled={batchDeleteLoading || effectiveDeleteCount === 0}
                                                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors duration-150 shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                                    isDark
                                                        ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-300'
                                                        : 'bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-700'
                                                }`}
                                                title={effectiveDeleteCount === 0 ? 'Akun yang dipilih dilindungi dari penghapusan massal' : `Archive ${effectiveDeleteCount} akun staf yang dipilih`}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                                <span>{lang === 'id' ? `Hapus / Archive (${effectiveDeleteCount})` : `Archive (${effectiveDeleteCount})`}</span>
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Mobile View: Responsive Card List (block md:hidden) */}
                        <div className="block md:hidden space-y-3">
                            {users.length > 0 && (
                                <div className={`flex items-center justify-between px-2 py-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    <label className={`flex items-center gap-2 cursor-pointer font-bold select-none ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                                        <input
                                            type="checkbox"
                                            checked={isAllSelected}
                                            ref={el => { if (el) el.indeterminate = isSomeSelected; }}
                                            onChange={handleSelectAll}
                                            className={`w-4 h-4 rounded text-emerald-600 accent-emerald-600 focus:ring-emerald-500 cursor-pointer ${
                                                isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
                                            }`}
                                        />
                                        <span>
                                            {isAllSelected
                                                ? 'Batalkan Semua'
                                                : statusFilter === 'active'
                                                    ? 'Pilih Semua Staf'
                                                    : 'Pilih Semua Akun'}
                                        </span>
                                    </label>
                                    <span className="text-[11px] font-medium">{users.length} akun</span>
                                </div>
                            )}

                            {showUsersSkeleton ? (
                                <UsersListSkeleton isDark={isDark} variant="mobile" />
                            ) : users.length === 0 ? (
                                <div
                                    className={`rounded-2xl border p-8 text-center space-y-2 liquid-glass-card ${
                                        isDark ? 'text-slate-400' : 'text-slate-500'
                                    }`}
                                >
                                    <UsersIcon className={`h-8 w-8 mx-auto ${isDark ? 'text-slate-700' : 'text-slate-300'}`} />
                                    <div>Tidak ada akun yang sesuai dengan filter.</div>
                                </div>
                            ) : (
                                users.map(u => {
                                    const deptTheme = u.department ? getDepartmentTheme(u.department) : { bg: '#059669', text: '#FFFFFF' };
                                    const isMe = u.id === currentUser?.id;
                                    const isSelected = selectedUserIds.includes(u.id);

                                    return (
                                        <div
                                            key={u.id}
                                            className={`rounded-2xl border transition-colors duration-150 p-3.5 space-y-2.5 shadow-sm liquid-glass-card liquid-glass-interactive ${
                                                isSelected
                                                    ? 'liquid-glass-tint-emerald outline-2 outline-emerald-500 -outline-offset-2'
                                                    : u.is_archived
                                                        ? 'liquid-glass-tint-rose opacity-85'
                                                        : ''
                                            }`}
                                        >
                                            {/* Top Row */}
                                            <div className="flex items-start justify-between gap-2.5">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <input
                                                        type="checkbox"
                                                        checked={isSelected}
                                                        onChange={() => handleSelectUser(u.id)}
                                                        className={`w-4 h-4 rounded text-emerald-600 accent-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0 mt-0.5 ${
                                                            isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
                                                        }`}
                                                    />
                                                    <div
                                                        className="w-9 h-9 rounded-xl flex items-center justify-center font-semibold text-sm shrink-0 border border-white/10 shadow-xs overflow-hidden"
                                                        style={{ backgroundColor: deptTheme.bg, color: deptTheme.text }}
                                                    >
                                                        {(u.avatar_url || (u.avatar ? (u.avatar.startsWith('http') ? u.avatar : `/uploads/avatars/${u.avatar}`) : null)) ? (
                                                            <img
                                                                src={u.avatar_url || (u.avatar.startsWith('http') ? u.avatar : `/uploads/avatars/${u.avatar}`)}
                                                                alt={u.name}
                                                                className="w-full h-full object-cover rounded-xl"
                                                            />
                                                        ) : (
                                                            u.name.charAt(0).toUpperCase()
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className={`font-bold text-sm flex items-center gap-1.5 flex-wrap leading-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                                                            <span className="truncate">{u.staff_name || u.name}</span>
                                                            {isMe && (
                                                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-600 text-white keep-white">
                                                                    You
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className={`text-[11px] truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                            {u.email}
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Role Badge */}
                                                <div className="shrink-0 flex items-center gap-1">
                                                    {Boolean(u.is_supervisor || u.is_hod) && (
                                                        <span
                                                            title={u.hod_title || 'Supervisor Departemen'}
                                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                                                                isDark
                                                                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                    : 'bg-amber-50 text-amber-800 border-amber-300'
                                                            }`}
                                                        >
                                                            <ShieldCheck className="h-2.5 w-2.5 text-amber-500" />
                                                            SPV
                                                        </span>
                                                    )}
                                                    {u.role === 'admin' ? (
                                                        <span
                                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                                                isDark
                                                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            }`}
                                                        >
                                                            <ShieldCheck className="h-3 w-3" />
                                                            Admin
                                                        </span>
                                                    ) : (
                                                        <span
                                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                                                                isDark
                                                                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                                                    : 'bg-sky-50 text-sky-700 border-sky-200'
                                                            }`}
                                                        >
                                                            <Building2 className="h-3 w-3" />
                                                            Dept
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Middle Row */}
                                            <div className={`flex items-center justify-between gap-2 pt-1.5 border-t text-xs ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                                                <div className="min-w-0">
                                                    {u.department ? (
                                                        <SubdivisionTag
                                                            department={u.department}
                                                            subdivision={u.subdivision}
                                                            size="xs"
                                                        />
                                                    ) : (
                                                        <span className={`italic text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Semua Dept</span>
                                                    )}
                                                </div>

                                                <div>
                                                    {u.whatsapp_number ? (
                                                        <div className={`flex items-center gap-1 text-[11px] font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                            <Phone className="h-3 w-3" />
                                                            <span>{u.whatsapp_number}</span>
                                                        </div>
                                                    ) : (
                                                        <span className={`text-[10px] italic ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>No WA</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Bottom Row */}
                                            <div className={`flex items-center justify-between gap-1 pt-1.5 border-t ${isDark ? 'border-slate-800/80' : 'border-slate-100'}`}>
                                                <div className="flex items-center gap-1 text-[10px]">
                                                    {u.is_archived && (
                                                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${isDark ? 'bg-rose-500/20 text-rose-300' : 'bg-rose-100 text-rose-800'}`}>Archived</span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleResetPassword(u)}
                                                        title="Reset Password 1-Klik"
                                                        className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                            isDark
                                                                ? 'text-slate-400 hover:text-emerald-400 hover:bg-slate-800 cursor-pointer'
                                                                : 'text-slate-500 hover:text-emerald-700 hover:bg-slate-100 cursor-pointer'
                                                        }`}
                                                    >
                                                        <KeyRound className="h-3.5 w-3.5" />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => handleEditUser(u)}
                                                        title="Edit Akun & Izin"
                                                        className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                            isDark
                                                                ? 'text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer'
                                                                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer'
                                                        }`}
                                                    >
                                                        <Edit className="h-3.5 w-3.5" />
                                                    </button>

                                                    {u.is_archived ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRestoreUser(u)}
                                                            title="Pulihkan Akun Ini"
                                                            className={`p-1.5 rounded-lg transition-colors duration-150 cursor-pointer ${
                                                                isDark ? 'text-emerald-400 hover:bg-emerald-500/20' : 'text-emerald-700 hover:bg-emerald-50'
                                                            }`}
                                                        >
                                                            <RotateCcw className="h-3.5 w-3.5" />
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleArchiveUser(u)}
                                                            disabled={isMe}
                                                            title={isMe ? 'Anda tidak dapat meng-archive akun sendiri' : 'Archive (Soft Delete) Akun'}
                                                            className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                                isMe
                                                                    ? 'text-slate-500 cursor-not-allowed opacity-40'
                                                                    : isDark
                                                                        ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer'
                                                                        : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                                                            }`}
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop View: Compact Table (hidden md:block) */}
                        <div
                            className="hidden md:block rounded-2xl border shadow-xl overflow-hidden liquid-glass-card"
                        >
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr
                                            className={`border-b uppercase tracking-wider font-bold ${
                                                isDark
                                                    ? 'border-slate-800 bg-slate-950/70 text-slate-400'
                                                    : 'border-slate-200 bg-slate-50 text-slate-500'
                                            }`}
                                        >
                                            <th className="w-12 py-3.5 px-3 text-center">
                                                <input
                                                    type="checkbox"
                                                    checked={isAllSelected}
                                                    ref={el => { if (el) el.indeterminate = isSomeSelected; }}
                                                    onChange={handleSelectAll}
                                                    className={`w-4 h-4 rounded text-emerald-600 accent-emerald-600 focus:ring-emerald-500 cursor-pointer ${
                                                        isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
                                                    }`}
                                                    title={isAllSelected ? 'Batalkan semua pilihan' : statusFilter === 'active' ? 'Pilih semua staf departemen (Akun Admin dikecualikan)' : 'Pilih semua akun'}
                                                />
                                            </th>
                                            <th className="py-3.5 px-4">{lang === 'id' ? 'Pengguna / Nama Staf' : 'User / Staff Name'}</th>
                                            <th className="py-3.5 px-4">{lang === 'id' ? 'Peran (Role)' : 'Role'}</th>
                                            <th className="py-3.5 px-4">{lang === 'id' ? 'Departemen / Unit' : 'Department / Unit'}</th>
                                            <th className="py-3.5 px-4">WhatsApp Bot</th>
                                            <th className="py-3.5 px-4 text-right">{lang === 'id' ? 'Aksi' : 'Actions'}</th>
                                        </tr>
                                    </thead>
                                    <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                        {showUsersSkeleton ? (
                                            <UsersListSkeleton isDark={isDark} variant="table" />
                                        ) : users.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} className={`py-16 text-center space-y-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    <UsersIcon className={`h-8 w-8 mx-auto ${isDark ? 'text-slate-700' : 'text-slate-300'}`} />
                                                    <div>{lang === 'id' ? 'Tidak ada akun yang sesuai dengan filter.' : 'No accounts match the selected filters.'}</div>
                                                </td>
                                            </tr>
                                        ) : (
                                            users.map(u => {
                                                const deptTheme = u.department ? getDepartmentTheme(u.department) : { bg: '#059669', text: '#FFFFFF' };
                                                const isMe = u.id === currentUser?.id;
                                                const isSelected = selectedUserIds.includes(u.id);

                                                return (
                                                    <tr
                                                        key={u.id}
                                                        className={`transition-colors ${
                                                            isSelected
                                                                ? isDark ? 'bg-emerald-500/15' : 'bg-emerald-50/90'
                                                                : u.is_archived
                                                                    ? isDark ? 'opacity-65 bg-rose-950/15' : 'opacity-70 bg-rose-50/40'
                                                                    : isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50/90'
                                                        }`}
                                                    >
                                                        <td className="w-12 py-3 px-3 text-center" onClick={e => e.stopPropagation()}>
                                                            <input
                                                                type="checkbox"
                                                                checked={isSelected}
                                                                onChange={() => handleSelectUser(u.id)}
                                                                className={`w-4 h-4 rounded text-emerald-600 accent-emerald-600 focus:ring-emerald-500 cursor-pointer ${
                                                                    isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
                                                                }`}
                                                            />
                                                        </td>

                                                        {/* User & Staff Name */}
                                                        <td className="py-3 px-4">
                                                            <div className="flex items-center gap-3">
                                                                <div
                                                                    className="w-9 h-9 rounded-xl flex items-center justify-center font-semibold text-sm shrink-0 border border-white/10 shadow-xs overflow-hidden"
                                                                    style={{ backgroundColor: deptTheme.bg, color: deptTheme.text }}
                                                                >
                                                                    {(u.avatar_url || (u.avatar ? (u.avatar.startsWith('http') ? u.avatar : `/uploads/avatars/${u.avatar}`) : null)) ? (
                                                                        <img
                                                                            src={u.avatar_url || (u.avatar.startsWith('http') ? u.avatar : `/uploads/avatars/${u.avatar}`)}
                                                                            alt={u.name}
                                                                            className="w-full h-full object-cover rounded-xl"
                                                                        />
                                                                    ) : (
                                                                        u.name.charAt(0).toUpperCase()
                                                                    )}
                                                                </div>
                                                                <div className="min-w-0">
                                                                    <div className={`font-semibold text-sm flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                                                                        <span>{u.staff_name || u.name}</span>
                                                                        {isMe && (
                                                                            <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-600 text-white keep-white">
                                                                                You
                                                                            </span>
                                                                        )}
                                                                        {u.is_archived && (
                                                                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' : 'bg-rose-100 text-rose-800 border-rose-300'}`}>
                                                                                ARCHIVED
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <div className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                        {u.email}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </td>

                                                        {/* Role */}
                                                        <td className="py-3 px-4">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                {u.role === 'admin' ? (
                                                                    <span
                                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                                                            isDark
                                                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                        }`}
                                                                    >
                                                                        <ShieldCheck className="h-3.5 w-3.5" />
                                                                        Administrator
                                                                    </span>
                                                                ) : (
                                                                    <span
                                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                                                            isDark
                                                                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                                                                : 'bg-sky-50 text-sky-700 border-sky-200'
                                                                        }`}
                                                                    >
                                                                        <Building2 className="h-3.5 w-3.5" />
                                                                        Department
                                                                    </span>
                                                                )}
                                                                {Boolean(u.is_supervisor || u.is_hod) && (
                                                                    <span
                                                                        title={u.hod_title || 'Supervisor Departemen'}
                                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                                                                            isDark
                                                                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                                : 'bg-amber-50 text-amber-800 border-amber-300'
                                                                        }`}
                                                                    >
                                                                        <ShieldCheck className="h-3 w-3 text-amber-500" />
                                                                        {u.hod_title || 'SPV'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Department & Subdiv */}
                                                        <td className="py-3 px-4">
                                                            {u.department ? (
                                                                <SubdivisionTag
                                                                    department={u.department}
                                                                    subdivision={u.subdivision}
                                                                    size="sm"
                                                                />
                                                            ) : (
                                                                <span className={`italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Semua Departemen</span>
                                                            )}
                                                        </td>

                                                        {/* WhatsApp status */}
                                                        <td className="py-3 px-4">
                                                            {u.whatsapp_number ? (
                                                                <div className={`flex items-center gap-1.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                                                    <Phone className="h-3.5 w-3.5 text-emerald-500" />
                                                                    <span className="font-mono text-[11px] font-medium">{u.whatsapp_number}</span>
                                                                </div>
                                                            ) : (
                                                                <span className={`text-[11px] italic ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>Belum terhubung</span>
                                                            )}
                                                        </td>

                                                        {/* Actions */}
                                                        <td className="py-3 px-4 text-right">
                                                            <div className="flex items-center justify-end gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleResetPassword(u)}
                                                                    title="Reset Password 1-Klik"
                                                                    className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                                        isDark
                                                                            ? 'text-slate-400 hover:text-emerald-400 hover:bg-slate-800 cursor-pointer'
                                                                            : 'text-slate-500 hover:text-emerald-700 hover:bg-slate-100 cursor-pointer'
                                                                    }`}
                                                                >
                                                                    <KeyRound className="h-4 w-4" />
                                                                </button>

                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleEditUser(u)}
                                                                    title="Edit Akun & Izin"
                                                                    className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                                        isDark
                                                                            ? 'text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer'
                                                                            : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer'
                                                                    }`}
                                                                >
                                                                    <Edit className="h-4 w-4" />
                                                                </button>

                                                                {u.is_archived ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleRestoreUser(u)}
                                                                        title="Pulihkan Akun Ini"
                                                                        className={`p-1.5 rounded-lg transition-colors duration-150 cursor-pointer ${
                                                                            isDark ? 'text-emerald-400 hover:bg-emerald-500/20' : 'text-emerald-700 hover:bg-emerald-50'
                                                                        }`}
                                                                    >
                                                                        <RotateCcw className="h-4 w-4" />
                                                                    </button>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleArchiveUser(u)}
                                                                        disabled={isMe}
                                                                        title={isMe ? 'Anda tidak dapat meng-archive akun sendiri' : 'Archive (Soft Delete) Akun'}
                                                                        className={`p-1.5 rounded-lg transition-colors duration-150 ${
                                                                            isMe
                                                                                ? 'text-slate-500 cursor-not-allowed opacity-40'
                                                                                : isDark
                                                                                    ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer'
                                                                                    : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer'
                                                                        }`}
                                                                    >
                                                                        <Trash2 className="h-4 w-4" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </>
                ) : activeMainTab === 'wa-templates' ? (
                    <Suspense fallback={<AuditTrailSkeleton isDark={isDark} />}>
                        <WhatsAppTemplatesTab isDark={isDark} lang={lang} showToast={showToast} />
                    </Suspense>
                ) : activeMainTab === 'departments' ? (
                    <Suspense fallback={<AuditTrailSkeleton isDark={isDark} />}>
                        <DepartmentsTab isDark={isDark} lang={lang} showToast={showToast} onCatalogChanged={fetchUsers} />
                    </Suspense>
                ) : activeMainTab === 'issue-audit' ? (
                    <Suspense fallback={<AuditTrailSkeleton isDark={isDark} />}>
                        <AuditTrailTab key="audit-issues" mode="issues" />
                    </Suspense>
                ) : activeMainTab === 'google-integration' ? (
                    <Suspense fallback={<AuditTrailSkeleton isDark={isDark} />}>
                        <GoogleIntegrationTab
                            isDark={isDark}
                            lang={lang}
                            showToast={showToast}
                            onIssuesCountChange={setGoogleIssuesCount}
                        />
                    </Suspense>
                ) : (
                    <Suspense fallback={<AuditTrailSkeleton isDark={isDark} />}>
                        <AuditTrailTab key="audit-general" mode="general" />
                    </Suspense>
                )}
            </main>

            {/* Mobile Bottom Navigation */}
            <MobileBottomNav currentTab="users" />

            {/* User Modal (Create & Edit) */}
            {isUserModalOpen && (
                <Suspense fallback={null}>
                    <UserModal
                        isOpen={isUserModalOpen}
                        onClose={() => setIsUserModalOpen(false)}
                        user={selectedUser}
                        onSaved={() => {
                            showToast(selectedUser ? 'Akun berhasil diperbarui' : 'Akun baru berhasil dibuat');
                            fetchUsers();
                        }}
                    />
                </Suspense>
            )}

            {/* Batch Permissions Modal */}
            {isBatchModalOpen && (
                <Suspense fallback={null}>
                    <BatchPermissionsModal
                        isOpen={isBatchModalOpen}
                        onClose={() => setIsBatchModalOpen(false)}
                        selectedUsers={users.filter(u => selectedUserIds.includes(u.id) && u.role !== 'admin')}
                        onBatchSuccess={handleBatchSuccess}
                        showToast={showToast}
                    />
                </Suspense>
            )}

            {/* Employee Spreadsheet Sync Modal (Option B) */}
            {isEmployeeSheetModalOpen && (
                <Suspense fallback={null}>
                    <EmployeeSheetSyncModal
                        isOpen={isEmployeeSheetModalOpen}
                        onClose={() => setIsEmployeeSheetModalOpen(false)}
                        onSyncSuccess={() => {
                            showToast(lang === 'id' ? 'Sinkronisasi spreadsheet karyawan selesai!' : 'Employee sheet sync complete!');
                            fetchUsers();
                        }}
                    />
                </Suspense>
            )}

            {/* Batch Delete Confirmation Modal */}
            {isBatchDeleteModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
                    <div
                        className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-4 liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark text-slate-100' : 'liquid-glass-light text-slate-900'
                        }`}
                    >
                        <div className="flex items-center gap-3 text-rose-500">
                            <div
                                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                                    isDark ? 'bg-rose-500/15 border-rose-500/30 text-rose-400' : 'bg-rose-50 border-rose-200 text-rose-600'
                                }`}
                            >
                                <Trash2 className="h-5 w-5" />
                            </div>
                            <div>
                                <h3 className={`text-base font-semibold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {lang === 'id' ? 'Archive (Soft Delete) Akun Massal' : 'Batch Archive (Soft Delete) Accounts'}
                                </h3>
                                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {lang === 'id' ? 'Konfirmasi penonaktifan akun terpilih' : 'Confirm deactivation of selected accounts'}
                                </p>
                            </div>
                        </div>

                        <div
                            className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                                isDark ? 'bg-rose-950/30 border-rose-500/30 text-slate-200' : 'bg-rose-50 border-rose-200 text-slate-800'
                            }`}
                        >
                            <p>
                                Anda akan meng-archive <strong className={`font-bold ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>{effectiveDeleteCount} akun</strong>.
                            </p>
                            <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                Akun yang di-archive tidak dapat login ke sistem lagi, namun seluruh riwayat isu, log penugasan, dan tiket tetap aman di database (Soft Delete). Anda dapat memulihkannya kapan saja di tab <strong>Archived</strong>.
                            </p>
                        </div>

                        {selectedIncludesSelf && (
                            <div
                                className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                                    isDark ? 'bg-amber-500/15 border-amber-500/40 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}
                            >
                                <AlertCircle className={`h-4 w-4 shrink-0 mt-0.5 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
                                <div>
                                    <span className={`font-bold ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>Proteksi Keamanan:</span> Akun Anda sendiri ({currentUser?.name || 'Administrator'}) otomatis dilewati dan tidak akan di-archive.
                                </div>
                            </div>
                        )}

                        {selectedAdminUsers.length > 0 && (
                            <div
                                className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                                    isDark ? 'bg-sky-500/15 border-sky-500/40 text-sky-200' : 'bg-sky-50 border-sky-200 text-sky-900'
                                }`}
                            >
                                <ShieldCheck className={`h-4 w-4 shrink-0 mt-0.5 ${isDark ? 'text-sky-400' : 'text-sky-600'}`} />
                                <div>
                                    <span className={`font-bold ${isDark ? 'text-sky-300' : 'text-sky-800'}`}>Proteksi Administrator:</span> {selectedAdminUsers.length} akun Administrator otomatis dilindungi dan tidak dapat di-archive secara massal.
                                </div>
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2.5 pt-2">
                            <button
                                type="button"
                                onClick={() => setIsBatchDeleteModalOpen(false)}
                                disabled={batchDeleteLoading}
                                className={`px-4 py-2 rounded-xl border text-xs font-semibold transition-colors duration-150 cursor-pointer disabled:opacity-50 ${
                                    isDark
                                        ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800'
                                        : 'border-slate-300 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                            >
                                {lang === 'id' ? 'Batal' : 'Cancel'}
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmBatchDelete}
                                disabled={batchDeleteLoading || effectiveDeleteCount === 0}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold shadow-sm transition-colors duration-150 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                                {batchDeleteLoading ? (
                                    <>
                                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                        <span>{lang === 'id' ? 'Memproses...' : 'Processing...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span>{lang === 'id' ? `Ya, Archive (${effectiveDeleteCount})` : `Yes, Archive (${effectiveDeleteCount})`}</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
