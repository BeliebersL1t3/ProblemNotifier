/**
 * Consolidated Resort Departments & Staff Rosters
 * 
 * Combinations:
 * - GR: GR + Service + Bar + Spa + TiRek
 * - HR: HR + Legal + Tekong
 * - HK: HK + Pest Control
 * - Fasilitas: Fasilitas + Security
 */

export const ALL_DEPARTMENTS = [
    'HR',
    'GR',
    'OE',
    'Kitchen',
    'HK',
    'IT',
    'Procurement',
    'Finance',
    'Reservasi',
    'Engineer',
    'Fasilitas',
];

// Sub-units / Sub-Departments under each parent department
export const DEPARTMENT_SUBDIVISIONS = {
    'HR': ['HR', 'Legal', 'LnD', 'Transportasi', 'Tekong'],
    'GR': ['GRE', 'Service', 'TIrek', 'Spa', 'Bar'],
    'OE': ['OE'],
    'Kitchen': ['Kitchen'],
    'HK': ['HK', 'Pest Control'],
    'IT': ['IT'],
    'Procurement': ['Procurement'],
    'Finance': ['Finance'],
    'Reservasi': ['Reservasi', 'Sales', 'Marketing'],
    'Engineer': ['Engineer'],
    'Fasilitas': ['Fasilitas', 'Security'],
};

// Department Mapping / Alias Normalizer
export const DEPARTMENT_ALIASES = {
    // 🏢 HR Group
    'hr': 'HR',
    'human resources': 'HR',
    'hr, legal, l&d': 'HR',
    'hr, legal, lnd': 'HR',
    'legal': 'HR',
    'lnd': 'HR',
    'learning & development': 'HR',
    'transportasi': 'HR',
    'tekong': 'HR',

    // 🌟 GR Group
    'gr': 'GR',
    'gre': 'GR',
    'guest relations': 'GR',
    'service': 'GR',
    'bar': 'GR',
    'spa': 'GR',
    'tirek': 'GR',

    // 💡 OE Group
    'oe': 'OE',

    // 🍳 Kitchen Group (formerly F&B)
    'kitchen': 'Kitchen',
    'f&b': 'Kitchen',
    'fnb': 'Kitchen',
    'food & beverage': 'Kitchen',

    // 🧹 HK Group
    'hk': 'HK',
    'housekeeping': 'HK',
    'pest control': 'HK',
    'pestcontrol': 'HK',

    // 💻 IT Group
    'it': 'IT',
    'it & technology': 'IT',

    // 📦 Procurement Group
    'procurement': 'Procurement',

    // 💵 Finance Group
    'finance': 'Finance',

    // 🛎️ Reservasi Group (includes Sales & Marketing)
    'reservasi': 'Reservasi',
    'reservation': 'Reservasi',
    'sales, marketing & reservasi': 'Reservasi',
    'sales, marketing, reservasi': 'Reservasi',
    'sales': 'Reservasi',
    'marketing': 'Reservasi',
    'sales/marketing': 'Reservasi',
    'sales marketing': 'Reservasi',

    // 🔧 Engineer Group
    'engineer': 'Engineer',
    'engineering': 'Engineer',
    'maintenance': 'Engineer',

    // 🛠️ Fasilitas Group
    'fasilitas': 'Fasilitas',
    'facility': 'Fasilitas',
    'facilities': 'Fasilitas',
    'security': 'Fasilitas',
};

let dynamicDepartmentsCatalog = null;
const dynamicDisplayLabels = {};
const dynamicShortCodes = {};
const catalogListeners = new Set();

export function subscribeDepartmentsCatalog(listener) {
    if (typeof listener !== 'function') return () => {};
    catalogListeners.add(listener);
    return () => {
        catalogListeners.delete(listener);
    };
}

export function getDynamicDepartmentsCatalog() {
    return dynamicDepartmentsCatalog;
}

export function getDynamicShortCode(deptName) {
    if (!deptName) return null;
    const key = String(deptName).toLowerCase().trim();
    const canonical = normalizeDepartment(deptName);
    const canonKey = String(canonical || '').toLowerCase().trim();
    return dynamicShortCodes[canonKey] || dynamicShortCodes[key] || null;
}

/**
 * Hydrate department arrays, subdivisions, aliases, display labels, and short codes in-place
 * so every existing import across the app reflects live Admin changes immediately.
 */
export function setDynamicDepartmentsCatalog(catalog, notify = true) {
    if (!Array.isArray(catalog) || catalog.length === 0) return;
    dynamicDepartmentsCatalog = catalog;

    const activeNames = catalog
        .filter((d) => d && d.name && d.is_active !== false)
        .map((d) => String(d.name));

    if (activeNames.length > 0) {
        ALL_DEPARTMENTS.splice(0, ALL_DEPARTMENTS.length, ...activeNames);
    }

    catalog.forEach((d) => {
        if (!d || !d.name) return;
        const name = String(d.name);
        const nameLower = name.toLowerCase().trim();
        const subs = Array.isArray(d.subdivisions) && d.subdivisions.length > 0
            ? d.subdivisions.map((s) => String(s)).filter(Boolean)
            : [name];

        DEPARTMENT_SUBDIVISIONS[name] = subs;
        if (!Array.isArray(DEPARTMENT_STAFF[name])) {
            DEPARTMENT_STAFF[name] = [];
        }

        DEPARTMENT_ALIASES[nameLower] = name;
        const label = String(d.display_label || name).trim();
        if (label) {
            DEPARTMENT_ALIASES[label.toLowerCase()] = name;
            dynamicDisplayLabels[nameLower] = label;
        }
        if (d.short_code) {
            dynamicShortCodes[nameLower] = String(d.short_code).toUpperCase().trim();
        }
        subs.forEach((sub) => {
            DEPARTMENT_ALIASES[String(sub).toLowerCase().trim()] = name;
        });
        if (Array.isArray(d.aliases)) {
            d.aliases.forEach((al) => {
                const aKey = String(al || '').toLowerCase().trim();
                if (aKey) DEPARTMENT_ALIASES[aKey] = name;
            });
        }
    });

    if (notify) {
        catalogListeners.forEach((fn) => {
            try {
                fn(catalog);
            } catch (err) {
                console.warn('[departments] Catalog listener error:', err);
            }
        });
    }
}

export function normalizeDepartment(deptName) {
    if (!deptName) return '';
    const key = String(deptName).toLowerCase().trim();
    return DEPARTMENT_ALIASES[key] || deptName;
}

export function formatDepartmentDisplay(dept, isEn = false) {
    if (!dept) return dept || '';
    const raw = String(dept).trim();
    if (isEn && (raw === 'Umum' || raw === 'Lainnya')) return 'General';
    const canonical = normalizeDepartment(raw);
    const canonKey = String(canonical || '').toLowerCase().trim();
    if (dynamicDisplayLabels[canonKey]) return dynamicDisplayLabels[canonKey];
    if (canonical === 'HR') return 'HR, Legal, L&D';
    if (canonical === 'Reservasi') return 'Sales, Marketing & Reservasi';
    return raw;
}

// Intentionally empty: active, approved database accounts are the sole source of truth.
export const DEPARTMENT_STAFF = {
    'HR': [],
    'GR': [],
    'OE': [],
    'Kitchen': [],
    'HK': [],
    'IT': [],
    'Procurement': [],
    'Finance': [],
    'Reservasi': [],
    'Engineer': [],
    'Fasilitas': [],
};

let dynamicRosterCache = null;
let archivedStaffCache = new Set();

/**
 * Cache or update the dynamic staff roster from the database (active users).
 */
export function setDynamicStaffRoster(roster) {
    if (roster && typeof roster === 'object') {
        dynamicRosterCache = roster;
    }
}

export function getDynamicStaffRoster() {
    return dynamicRosterCache;
}

/**
 * Cache or update the list of archived (soft-deleted) staff names.
 */
export function setArchivedStaffNames(names) {
    if (Array.isArray(names)) {
        archivedStaffCache = new Set(
            names
                .filter(Boolean)
                .map(n => String(n).toLowerCase().trim())
        );
    }
}

export function getArchivedStaffNames() {
    return archivedStaffCache;
}

function isStaffArchived(name, archivedSet) {
    if (!name || typeof name !== 'string' || !archivedSet || archivedSet.size === 0) return false;

    const nLower = name.toLowerCase().trim();
    if (archivedSet.has(nLower)) return true;

    // Strip parentheses and brackets: "Dani (IT)" -> "dani"
    const nClean = name.replace(/\([^)]*\)/g, '').trim().toLowerCase();
    if (nClean && archivedSet.has(nClean)) return true;

    // Alphanumeric compact comparison: "dani (it)" -> "daniit" vs "dani it" -> "daniit"
    const nAlpha = nLower.replace(/[^a-z0-9]/g, '');
    const nCleanAlpha = nClean.replace(/[^a-z0-9]/g, '');

    for (const arch of archivedSet) {
        if (!arch) continue;
        const archAlpha = String(arch).toLowerCase().replace(/[^a-z0-9]/g, '');
        if (nAlpha === archAlpha || (nCleanAlpha && nCleanAlpha === archAlpha)) {
            return true;
        }
    }

    return false;
}

/**
 * Returns the list of staff names for a given department.
 * - When user is authenticated / dynamic roster is present: Database is the STRICT single source of truth.
 * - If all accounts in this department are turned off / archived, returns STRICTLY [] (empty array).
 * - Soft-deleted / inactive / rejected accounts are strictly excluded.
 */
export function getStaffForDepartment(departmentName, overrideRoster = null, overrideArchived = null) {
    if (!departmentName) return [];
    const normalized = normalizeDepartment(departmentName);
    const dynamic = overrideRoster || dynamicRosterCache;
    const archived = overrideArchived ? new Set(overrideArchived.map(n => String(n).toLowerCase().trim())) : archivedStaffCache;

    // 1. If dynamic database roster is available: DATABASE IS THE STRICT SINGLE SOURCE OF TRUTH!
    if (dynamic && typeof dynamic === 'object') {
        const dynKey = Object.keys(dynamic).find(
            (k) => normalizeDepartment(k).toLowerCase() === normalized.toLowerCase()
        );
        if (dynKey && Array.isArray(dynamic[dynKey])) {
            return dynamic[dynKey].filter(name => !isStaffArchived(name, archived));
        }

        // If the department has NO active accounts in the database (or all accounts were turned off/archived),
        // return strictly empty ([]) so ghost/inactive accounts are NEVER selectable!
        return [];
    }

    // 2. Base static roster ONLY as offline / unauthenticated fallback
    let staticList = DEPARTMENT_STAFF[normalized] || [];
    if (!staticList.length) {
        const key = Object.keys(DEPARTMENT_STAFF).find(
            (k) => k.toLowerCase() === normalized.toLowerCase()
        );
        if (key && DEPARTMENT_STAFF[key]) {
            staticList = DEPARTMENT_STAFF[key];
        }
    }

    return staticList.filter(name => !isStaffArchived(name, archived));
}

/**
 * Detects / returns the department for a given staff name string.
 * Priority: Dynamic database roster -> Issue context -> Static roster
 */
export function getDepartmentForStaff(staffName, issue = null, overrideRoster = null) {
    if (!staffName || typeof staffName !== 'string') return null;

    const cleanStaff = staffName.replace(/\s*via\s+WhatsApp/i, '').trim().toLowerCase();
    const dynamic = overrideRoster || dynamicRosterCache;

    // 1. Dynamic active database accounts (reflects real-time transfers)
    if (dynamic && typeof dynamic === 'object') {
        for (const [dept, roster] of Object.entries(dynamic)) {
            if (Array.isArray(roster)) {
                if (roster.some(name => {
                    const n = String(name).toLowerCase().trim();
                    return n === cleanStaff || cleanStaff.includes(n) || n.includes(cleanStaff);
                })) {
                    return normalizeDepartment(dept);
                }
            }
        }
    }

    // 2. Department tag in parentheses e.g. "Ana (Marketing)"
    const match = staffName.match(/\(([^)]+)\)/);
    if (match && match[1]) {
        const potentialDept = normalizeDepartment(match[1].trim());
        const found = ALL_DEPARTMENTS.find(
            d => d.toLowerCase() === potentialDept.toLowerCase() ||
                 (potentialDept.toLowerCase() === 'eng' && d === 'Engineer')
        );
        if (found) return found;
    }

    // 3. Issue candidate departments
    if (issue) {
        const candidateDepts = [
            ...(Array.isArray(issue.assignedDepartments) ? issue.assignedDepartments : (issue.assignedDepartments ? [issue.assignedDepartments] : [])),
            ...(Array.isArray(issue.taggedDepartments) ? issue.taggedDepartments : (issue.taggedDepartments ? [issue.taggedDepartments] : [])),
            ...(issue.department ? [issue.department] : [])
        ].map(d => normalizeDepartment(d));

        for (const dept of candidateDepts) {
            const roster = getStaffForDepartment(dept, dynamic);
            if (roster.some(name => {
                const n = String(name).toLowerCase().trim();
                return n === cleanStaff || cleanStaff.includes(n) || n.includes(cleanStaff);
            })) {
                return dept;
            }
        }
    }

    // 4. Default static roster
    for (const [dept, roster] of Object.entries(DEPARTMENT_STAFF)) {
        if (roster.some(name => {
            const n = String(name).toLowerCase().trim();
            return n === cleanStaff || cleanStaff.includes(n) || n.includes(cleanStaff);
        })) {
            return dept;
        }
    }

    for (const dept of ALL_DEPARTMENTS) {
        if (cleanStaff.includes(dept.toLowerCase())) {
            return dept;
        }
    }

    return null;
}
