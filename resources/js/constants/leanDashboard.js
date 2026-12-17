import { normalizeDepartment } from '@/constants/staff';

export const URGENCY_COLORS = {
    'Darurat': '#f43f5e',
    'Tinggi': '#fb923c',
    'Sedang': '#facc15',
    'Rendah': '#10b981',
};

const WIB_DATE_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const SHORT_DATE_KEY_FORMATTER_ID = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
});

const SHORT_DATE_KEY_FORMATTER_EN = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
});

export const MONTH_OPTIONS_TIME_FILTER = [
    { value: '1', labelId: 'Jan', labelEn: 'Jan', fullId: 'Januari', fullEn: 'January' },
    { value: '2', labelId: 'Feb', labelEn: 'Feb', fullId: 'Februari', fullEn: 'February' },
    { value: '3', labelId: 'Mar', labelEn: 'Mar', fullId: 'Maret', fullEn: 'March' },
    { value: '4', labelId: 'Apr', labelEn: 'Apr', fullId: 'April', fullEn: 'April' },
    { value: '5', labelId: 'Mei', labelEn: 'May', fullId: 'Mei', fullEn: 'May' },
    { value: '6', labelId: 'Jun', labelEn: 'Jun', fullId: 'Juni', fullEn: 'June' },
    { value: '7', labelId: 'Jul', labelEn: 'Jul', fullId: 'Juli', fullEn: 'July' },
    { value: '8', labelId: 'Agu', labelEn: 'Aug', fullId: 'Agustus', fullEn: 'August' },
    { value: '9', labelId: 'Sep', labelEn: 'Sep', fullId: 'September', fullEn: 'September' },
    { value: '10', labelId: 'Okt', labelEn: 'Oct', fullId: 'Oktober', fullEn: 'October' },
    { value: '11', labelId: 'Nov', labelEn: 'Nov', fullId: 'November', fullEn: 'November' },
    { value: '12', labelId: 'Des', labelEn: 'Dec', fullId: 'Desember', fullEn: 'December' },
];

export const isValidDateKey = (val) => typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);

export const getWibDateKey = (dateInput) => {
    if (!dateInput) return null;
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(dt.getTime())) return null;
    const formatted = WIB_DATE_KEY_FORMATTER.format(dt);
    return isValidDateKey(formatted) ? formatted : null;
};

export const shiftDateKeyDays = (ymdStr, deltaDays) => {
    if (!isValidDateKey(ymdStr)) return null;
    const [y, m, d] = ymdStr.split('-').map((n) => parseInt(n, 10));
    const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
    if (isNaN(shifted.getTime())) return null;
    return shifted.toISOString().slice(0, 10);
};

export const formatShortDateKey = (ymdStr, isEn = false) => {
    if (!isValidDateKey(ymdStr)) return '';
    const [y, m, d] = ymdStr.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (isNaN(dt.getTime())) return ymdStr;
    return (isEn ? SHORT_DATE_KEY_FORMATTER_EN : SHORT_DATE_KEY_FORMATTER_ID).format(dt);
};

export const DEFAULT_COLUMNS = {
    id: true,
    photo: true,
    title: true,
    location: true,
    dept: true,
    reporter: true,
    desc: true,
    status: true,
    accNotif: true,
    eta: true,
    time: true,
    workers: true,
    resolvedBadge: true,
    actions: true,
};

export const DEPARTMENT_CARD_PALETTE = [
    {
        dept: 'Engineer',
        borderLeft: 'border-l-orange-500 hover:border-l-orange-600',
        topBar: 'bg-orange-500',
        darkHeaderBg: 'bg-orange-950/25',
        lightHeaderBg: 'bg-orange-50/70',
        swatch: 'bg-orange-500',
    },
    {
        dept: 'IT',
        borderLeft: 'border-l-cyan-500 hover:border-l-cyan-600',
        topBar: 'bg-cyan-500',
        darkHeaderBg: 'bg-cyan-950/25',
        lightHeaderBg: 'bg-cyan-50/70',
        swatch: 'bg-cyan-500',
    },
    {
        dept: 'HK',
        borderLeft: 'border-l-emerald-500 hover:border-l-emerald-600',
        topBar: 'bg-emerald-500',
        darkHeaderBg: 'bg-emerald-950/25',
        lightHeaderBg: 'bg-emerald-50/70',
        swatch: 'bg-emerald-500',
    },
    {
        dept: 'GR',
        borderLeft: 'border-l-rose-500 hover:border-l-rose-600',
        topBar: 'bg-rose-500',
        darkHeaderBg: 'bg-rose-950/25',
        lightHeaderBg: 'bg-rose-50/70',
        swatch: 'bg-rose-500',
    },
    {
        dept: 'Kitchen',
        borderLeft: 'border-l-red-500 hover:border-l-red-600',
        topBar: 'bg-red-500',
        darkHeaderBg: 'bg-red-950/25',
        lightHeaderBg: 'bg-red-50/70',
        swatch: 'bg-red-500',
    },
    {
        dept: 'Fasilitas',
        borderLeft: 'border-l-teal-500 hover:border-l-teal-600',
        topBar: 'bg-teal-500',
        darkHeaderBg: 'bg-teal-950/25',
        lightHeaderBg: 'bg-teal-50/70',
        swatch: 'bg-teal-500',
    },
    {
        dept: 'HR',
        borderLeft: 'border-l-violet-500 hover:border-l-violet-600',
        topBar: 'bg-violet-500',
        darkHeaderBg: 'bg-violet-950/25',
        lightHeaderBg: 'bg-violet-50/70',
        swatch: 'bg-violet-500',
    },
    {
        dept: 'Finance',
        borderLeft: 'border-l-blue-500 hover:border-l-blue-600',
        topBar: 'bg-blue-500',
        darkHeaderBg: 'bg-blue-950/25',
        lightHeaderBg: 'bg-blue-50/70',
        swatch: 'bg-blue-500',
    },
    {
        dept: 'Procurement',
        borderLeft: 'border-l-indigo-500 hover:border-l-indigo-600',
        topBar: 'bg-indigo-500',
        darkHeaderBg: 'bg-indigo-950/25',
        lightHeaderBg: 'bg-indigo-50/70',
        swatch: 'bg-indigo-500',
    },
    {
        dept: 'Reservasi',
        borderLeft: 'border-l-fuchsia-500 hover:border-l-fuchsia-600',
        topBar: 'bg-fuchsia-500',
        darkHeaderBg: 'bg-fuchsia-950/25',
        lightHeaderBg: 'bg-fuchsia-50/70',
        swatch: 'bg-fuchsia-500',
    },
    {
        dept: 'OE',
        borderLeft: 'border-l-amber-500 hover:border-l-amber-600',
        topBar: 'bg-amber-500',
        darkHeaderBg: 'bg-amber-950/25',
        lightHeaderBg: 'bg-amber-50/70',
        swatch: 'bg-amber-500',
    },
];

export const DEPARTMENT_CARD_MAP = Object.fromEntries(
    DEPARTMENT_CARD_PALETTE.map((entry) => [entry.dept, entry])
);

export function getDepartmentCardAccent(deptName, isDark) {
    const normalized = normalizeDepartment(deptName || '');
    const entry = DEPARTMENT_CARD_MAP[normalized];
    if (!entry) {
        return {
            borderLeft: 'border-l-slate-400 hover:border-l-slate-500',
            topBar: 'bg-slate-400',
            headerBg: isDark ? 'bg-slate-900/30' : 'bg-slate-50/60',
        };
    }
    return {
        borderLeft: entry.borderLeft,
        topBar: entry.topBar,
        headerBg: isDark ? entry.darkHeaderBg : entry.lightHeaderBg,
    };
}
