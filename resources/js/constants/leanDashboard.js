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
