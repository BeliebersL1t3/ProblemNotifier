import { useEffect } from 'react';
import { usePage } from '@inertiajs/react';
import { setDynamicStaffRoster, setArchivedStaffNames, setDynamicDepartmentsCatalog } from '@/constants/staff';
import { syncDepartmentColorsFromCatalog } from '@/constants/departments';

/**
 * useAuth — Access the authenticated user and role helpers.
 *
 * Returns:
 *   user         — full user object from Inertia shared props
 *   isAdmin      — true if role === 'admin'
 *   isDeptUser   — true if role === 'department'
 *   department   — consolidated dept e.g. 'HR', 'GR'
 *   subdivision  — sub-unit e.g. 'Legal', 'Bar' (null for standalone depts)
 *   staffName    — display name e.g. 'Hendro Legal'
 *   activeStaffRoster — map of active department staff from database
 *   archivedStaffNames — list of soft-deleted staff names
 */
export function useAuth() {
    const { auth, active_staff_roster, archived_staff_names, departments_catalog } = usePage().props;
    const user = auth?.user ?? null;
    const isAdmin = user?.role === 'admin';
    const permissions = user?.permissions ?? {};

    if (departments_catalog && Array.isArray(departments_catalog)) {
        syncDepartmentColorsFromCatalog(departments_catalog);
        setDynamicDepartmentsCatalog(departments_catalog, false);
    }

    useEffect(() => {
        if (departments_catalog && Array.isArray(departments_catalog)) {
            syncDepartmentColorsFromCatalog(departments_catalog);
            setDynamicDepartmentsCatalog(departments_catalog, true);
        }
    }, [departments_catalog]);
    if (active_staff_roster) {
        setDynamicStaffRoster(active_staff_roster);
    }
    if (archived_staff_names) {
        setArchivedStaffNames(archived_staff_names);
    }

    const hasPermission = (key, defaultVal = true) => {
        if (isAdmin) return true;
        if (permissions && permissions[key] !== undefined) return Boolean(permissions[key]);
        return defaultVal;
    };

    const avatarUrl = user?.avatar_url || (user?.avatar ? (user.avatar.startsWith('http') ? user.avatar : `/uploads/avatars/${user.avatar}`) : null);

    return {
        user,
        isAdmin,
        isHOD: false,
        isDeptUser: user?.role === 'department',
        department: user?.department ?? null,
        subdivision: user?.subdivision ?? null,
        staffName: user?.staff_name ?? user?.name ?? null,
        whatsappNumber: user?.whatsapp_number ?? null,
        avatar: avatarUrl,
        avatarUrl,
        activeStaffRoster: active_staff_roster ?? null,
        permissions,
        // Specific capability helpers
        canViewAllDepartments: hasPermission('can_view_all_departments', true),
        canManageIssues: hasPermission('can_manage_issues', true),
        canDeleteIssues: isAdmin,
        canExportReports: hasPermission('can_export_reports', true),
    };
}
