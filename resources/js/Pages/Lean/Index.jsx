import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { 
    AlertTriangle, 
    CheckCircle2, 
    Clock, 
    Plus, 
    Camera, 
    RefreshCw, 
    X, 
    XCircle,
    ChevronRight, 
    ChevronDown,
    User, 
    MapPin, 
    Building2, 
    ShieldCheck, 
    Trash2, 
    Filter,
    Check,
    ArrowLeft,
    ArrowUpDown,
    AlertCircle,
    ExternalLink,
    LogIn,
    LogOut,
    MessageSquare,
    Table,
    LayoutGrid,
    BarChart3,
    SlidersHorizontal,
    Search,
    Eye,
    EyeOff,
    RotateCcw,
    Sparkles,
    Wrench,
    WifiOff,
    CloudUpload,
    Send,
    HardDrive,
    Users,
    PauseCircle,
    Play,
    ArrowRightLeft,
    History,
    Lock,
    Pencil,
    Award,
    Calendar,
    CalendarClock,
    Bell,
    BellRing,
    FileText,
    Loader2,
    ZoomIn,
    ZoomOut,
    Hash,
    Tag
} from 'lucide-react';
import axios from 'axios';
import { LeanHeader } from '@/Components/CampusFix/LeanHeader';
import LeanBottomNav from '@/Components/CampusFix/LeanBottomNav';
import IssueActivityTimeline from '@/Components/CampusFix/IssueActivityTimeline';
import LocationPickerFields from '@/Components/CampusFix/LocationPickerFields';
import ResortMiniMapPicker from '@/Components/CampusFix/ResortMiniMapPicker';
import { DashboardIssuesSkeleton, ImageWithSkeleton, InitialDeferred } from '@/Components/CampusFix/SkeletonUI';
import { TravelingIssueModal, useTravelingModal } from '@/Components/CampusFix/TravelingIssueModal';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import {
    EtaPickerField,
    toJakartaDatetimeLocal,
    jakartaLocalToIso,
    parseEtaTimestampMs,
    formatEtaDisplayWib,
    getEtaBadgeInfo,
    getAutoTimerBadgeInfo,
} from '@/Components/CampusFix/EtaPickerField';
import {
    resolveIssueResortAndZone,
    composeLocationString,
    findMatchingAreaOption,
    getAreaMapPin,
    resolveIssueMainLocation,
    parseLocationParts as parseStructuredLocation,
    computeVisualMapDistance,
    findNearestMapArea,
    buildProximityPinLabel,
    buildProximitySpecificPrefix,
} from '@/constants/locations';
import { normalizeDepartment } from '@/constants/staff';
import { useLanguage } from '@/context/LanguageContext';
import { compressImage } from '@/services/imageCompressor';
import {
    addToOutbox,
    getOutboxCount,
    getOutboxTickets,
    removeOutboxTicket,
    syncAllOutboxTickets,
    registerOutboxAutoSync
} from '@/services/offlineOutbox';



const URGENCY_COLORS = {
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

const MONTH_OPTIONS_TIME_FILTER = [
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

const isValidDateKey = (val) => typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);

const getWibDateKey = (dateInput) => {
    if (!dateInput) return null;
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(dt.getTime())) return null;
    const formatted = WIB_DATE_KEY_FORMATTER.format(dt);
    return isValidDateKey(formatted) ? formatted : null;
};

const shiftDateKeyDays = (ymdStr, deltaDays) => {
    if (!isValidDateKey(ymdStr)) return null;
    const [y, m, d] = ymdStr.split('-').map((n) => parseInt(n, 10));
    const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
    if (isNaN(shifted.getTime())) return null;
    return shifted.toISOString().slice(0, 10);
};

const formatShortDateKey = (ymdStr, isEn = false) => {
    if (!isValidDateKey(ymdStr)) return '';
    const [y, m, d] = ymdStr.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (isNaN(dt.getTime())) return ymdStr;
    return (isEn ? SHORT_DATE_KEY_FORMATTER_EN : SHORT_DATE_KEY_FORMATTER_ID).format(dt);
};

const DEFAULT_COLUMNS = {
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

const DEPARTMENT_CARD_PALETTE = [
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

const DEPARTMENT_CARD_MAP = Object.fromEntries(
    DEPARTMENT_CARD_PALETTE.map((entry) => [entry.dept, entry])
);

function getDepartmentCardAccent(deptName, isDark) {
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

export default function LeanIndex({ 
    issues = [], 
    departments = [], 
    locations = ['TBR', 'TPI', 'Kantor'], 
    currentUser = null,
    staffDirectory = [],
    spreadsheetUrl = 'https://docs.google.com/spreadsheets/d/1hF2X6DrcWvOv4h77T_B4pmcNklO2-Zq2CzAiAR-UYIg/edit?usp=sharing',
    monthGids = {},
    needsAutoReconcile = false,
    unconnectedYearAlerts = {},
}) {
    const { props: pageProps } = usePage();
    const isIssuesLoaded = pageProps?.issues !== undefined;
    const authUser = pageProps?.auth?.user || null;
    const { lang, setLang } = useLanguage();
    const isEn = lang === 'en';

    const columnDefs = useMemo(() => [
        { id: 'id', label: isEn ? 'Issue ID' : 'ID Isu', icon: Hash },
        { id: 'photo', label: isEn ? 'Photo Proof' : 'Foto Bukti', icon: Camera },
        { id: 'title', label: isEn ? 'Issue Title' : 'Judul Masalah', icon: FileText },
        { id: 'location', label: isEn ? 'Location' : 'Lokasi', icon: MapPin },
        { id: 'dept', label: isEn ? 'Assigned Department' : 'Departemen Penangan', icon: Building2 },
        { id: 'reporter', label: isEn ? 'Reporter Name' : 'Nama Pelapor', icon: User },
        { id: 'desc', label: isEn ? 'Detailed Description' : 'Deskripsi Detail', icon: FileText },
        { id: 'status', label: 'Status', icon: Tag },
        { id: 'accNotif', label: isEn ? 'ACC & Transfer Alerts' : 'Notif ACC & Pengalihan', icon: BellRing },
        { id: 'eta', label: isEn ? 'Progress Timer' : 'Timer Progres', icon: Clock },
        { id: 'time', label: isEn ? 'Reported Time' : 'Waktu Pelaporan', icon: Calendar },
        { id: 'workers', label: isEn ? 'Assigned Workers' : 'Tim Pekerja', icon: Users },
        { id: 'resolvedBadge', label: isEn ? 'Resolved Badge' : 'Badge Status Selesai', icon: CheckCircle2 },
        { id: 'actions', label: isEn ? 'Action / Delete Button' : 'Tombol Aksi / Hapus', icon: Trash2 },
    ], [isEn]);

    const prevLangRef = useRef(lang);
    useEffect(() => {
        if (prevLangRef.current === lang) return;
        prevLangRef.current = lang;
        if (typeof navigator === 'undefined' || navigator.onLine) {
            router.reload({
                only: ['issues'],
                preserveScroll: true,
                preserveState: true,
            });
        }
    }, [lang]);

    // --- Supervisor / Department Account Info ---
    const myName = currentUser?.name || 'Supervisor';
    const myDept = currentUser?.department || (currentUser?.is_admin ? 'Admin' : 'Supervisor');
    const hasOperationalDept = Boolean(myDept && myDept !== 'Supervisor' && myDept.toLowerCase() !== 'admin');
    const defaultAdminTargetDept = (Array.isArray(departments) && departments.length > 0) ? departments[0] : 'Engineer';
    const [formTargetDept, setFormTargetDept] = useState('');

    const formatDeptDisplay = (dept) => {
        if (!dept) return dept;
        if (isEn && (dept === 'Umum' || dept === 'Lainnya')) return 'General';
        return dept;
    };

    // --- Unified staff suggestions for fast autocomplete (strictly active, approved DB users) ---
    const staffSuggestions = useMemo(() => {
        const map = new Map();

        (staffDirectory || []).forEach(u => {
            if (u.name) {
                const key = u.name.toLowerCase().trim();
                if (key && !map.has(key)) {
                    map.set(key, {
                        name: u.name,
                        department: u.department || '',
                        subdivision: u.subdivision || '',
                        phone: u.whatsapp_number || '',
                    });
                }
            }
        });

        return Array.from(map.values());
    }, [staffDirectory]);

    // --- UI Filters & View Modes ---
    // Department Filter: 'all' | specific department (supports ?dept= query param & localStorage persistence)
    const [selectedDeptFilter, setSelectedDeptFilter] = useState(() => {
        if (typeof window !== 'undefined') {
            const deptParam = new URLSearchParams(window.location.search).get('dept');
            if (deptParam) {
                if (deptParam.toLowerCase() === 'all') return 'all';
                const norm = normalizeDepartment(deptParam);
                const matched = (departments || []).find((d) => d.toLowerCase() === norm.toLowerCase());
                return matched || norm;
            }
            try {
                const saved = localStorage.getItem('lean_erp_selected_dept');
                if (saved) {
                    if (saved.toLowerCase() === 'all') return 'all';
                    const norm = normalizeDepartment(saved);
                    const matched = (departments || []).find((d) => d.toLowerCase() === norm.toLowerCase());
                    return matched || norm;
                }
            } catch (err) {
                console.warn('[LeanIndex] Failed reading lean_erp_selected_dept:', err);
            }
        }
        return 'all';
    });

    useEffect(() => {
        if (typeof window !== 'undefined' && selectedDeptFilter) {
            try {
                localStorage.setItem('lean_erp_selected_dept', selectedDeptFilter);
            } catch (err) {
                console.warn('[LeanIndex] Failed writing lean_erp_selected_dept:', err);
            }
        }
    }, [selectedDeptFilter]);
    // Time Filter Mode: 'all' | 'today' | '1w' | '2w' | '3w' | '4w' | 'custom_date' | '1'..'12'
    const [selectedMonthFilter, setSelectedMonthFilter] = useState('all');
    const [customStartDate, setCustomStartDate] = useState(''); // YYYY-MM-DD (WIB)
    const [customEndDate, setCustomEndDate] = useState(''); // YYYY-MM-DD (WIB, optional for range)
    const [showTimeFilterMenu, setShowTimeFilterMenu] = useState(false);
    const mobileTimeMenuRef = useRef(null);
    const desktopTimeMenuRef = useRef(null);

    const resetTimeFilter = () => {
        setSelectedMonthFilter('all');
        setCustomStartDate('');
        setCustomEndDate('');
        setShowTimeFilterMenu(false);
    };
    const [showTransferredOut, setShowTransferredOut] = useState(false);
    const [showMyReports, setShowMyReports] = useState(false);
    const [selectedLocationFilter, setSelectedLocationFilter] = useState('all'); // 'all' | 'TBR' | 'TPI' | 'Kantor'

    // --- ERP Customization States ---
    const [visibleColumns, setVisibleColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('lean_erp_columns');
            if (saved) {
                const parsed = JSON.parse(saved);
                delete parsed.category;
                return { ...DEFAULT_COLUMNS, ...parsed };
            }
        } catch (err) {
            console.warn('[LeanIndex] Failed parsing lean_erp_columns from localStorage:', err);
        }
        return DEFAULT_COLUMNS;
    });

    const [viewMode, setViewMode] = useState(() => {
        if (typeof window !== 'undefined') {
            const viewParam = new URLSearchParams(window.location.search).get('view');
            if (viewParam === 'table') return 'table';
            if (viewParam === 'cards') return 'cards';
            if (window.innerWidth < 768) return 'cards';
            try {
                const saved = localStorage.getItem('lean_erp_view_mode');
                if (saved === 'table' || saved === 'cards') return saved;
            } catch (err) {
                console.warn('[LeanIndex] Failed reading lean_erp_view_mode:', err);
            }
        }
        return 'cards';
    });

    const lastListViewRef = useRef(viewMode === 'table' ? 'table' : 'cards');
    useEffect(() => {
        if (viewMode === 'cards' || viewMode === 'table') {
            lastListViewRef.current = viewMode;
        }
    }, [viewMode]);

    const handleViewModeChange = (nextView) => {
        const target = nextView === 'table' ? 'table' : 'cards';
        setViewMode(target);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (target === 'table') {
                url.searchParams.set('view', 'table');
            } else {
                url.searchParams.delete('view');
            }
            window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
        }
    };

    // Multi-select status checklist
    const [selectedStatuses, setSelectedStatuses] = useState({
        open: true,
        in_progress: true,
        pending: true,
        resolved: true,
    });

    const [searchQuery, setSearchQuery] = useState('');
    const [showColumnModal, setShowColumnModal] = useState(false);
    const [returnTicket, setReturnTicket] = useState(null);

    const canManageIssuePin = (iss) => {
        if (!iss || !currentUser) return false;
        if (currentUser.is_admin || (currentUser.role && currentUser.role.toLowerCase() === 'admin')) return true;
        const userDept = currentUser.department;
        if (!userDept) return false;
        const targets = Array.isArray(iss.target_departments)
            ? iss.target_departments
            : (iss.department ? [iss.department] : []);
        const matchesTarget = targets.some((d) => d && d.toLowerCase() === userDept.toLowerCase());
        const matchesReporter = iss.reporter_dept && iss.reporter_dept.toLowerCase() === userDept.toLowerCase();
        return Boolean(matchesTarget || matchesReporter);
    };

    const handleNavigateToMap = (issue) => {
        if (!issue) return;
        router.visit(`/lapangan/peta?focus_map=${issue.id}`);
    };

    const handleStartPinningFromModal = (issue) => {
        if (!issue) return;
        router.visit(`/lapangan/peta?pin_issue=${issue.id}`);
    };

    // Quick Sort Mode: 'status' | 'newest' | 'oldest' | 'waiting_acc'
    const [sortBy, setSortBy] = useState(() => {
        try {
            return localStorage.getItem('telunas_field_sort_by') || 'status';
        } catch (err) {
            console.warn('[LeanIndex] Failed reading telunas_field_sort_by:', err);
            return 'status';
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem('telunas_field_sort_by', sortBy);
        } catch (err) {
            console.warn('[LeanIndex] Failed saving telunas_field_sort_by:', err);
        }
    }, [sortBy]);

    // Save preferences to localStorage
    useEffect(() => {
        try {
            localStorage.setItem('lean_erp_columns', JSON.stringify(visibleColumns));
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_erp_columns:', err);
        }
    }, [visibleColumns]);

    useEffect(() => {
        try {
            if (viewMode === 'table' || viewMode === 'cards') {
                localStorage.setItem('lean_erp_view_mode', viewMode);
            }
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_erp_view_mode:', err);
        }
    }, [viewMode]);

    // Card Grid Columns preference (1 | 2 | 3 | 4), persisted in localStorage
    const [cardGridCols, setCardGridCols] = useState(() => {
        try {
            const saved = parseInt(localStorage.getItem('lean_card_grid_cols') || '', 10);
            if ([1, 2, 3, 4].includes(saved)) return saved;
        } catch (err) {
            console.warn('[LeanIndex] Failed reading lean_card_grid_cols:', err);
        }
        return 3;
    });

    useEffect(() => {
        try {
            localStorage.setItem('lean_card_grid_cols', String(cardGridCols));
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_card_grid_cols:', err);
        }
    }, [cardGridCols]);

    const CARD_GRID_CLASSES = {
        1: 'grid-cols-1 gap-4',
        2: 'grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5',
        3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5',
        4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-3.5',
    };
    const isCompactCard = cardGridCols === 4;

    // Card Photo Display Mode ('compact' | 'original'), persisted in localStorage
    const [photoDisplayMode, setPhotoDisplayMode] = useState(() => {
        try {
            const saved = localStorage.getItem('lean_card_photo_mode');
            if (saved === 'original' || saved === 'compact') return saved;
        } catch (err) {
            console.warn('[LeanIndex] Failed reading lean_card_photo_mode:', err);
        }
        return 'compact';
    });

    useEffect(() => {
        try {
            localStorage.setItem('lean_card_photo_mode', photoDisplayMode);
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_card_photo_mode:', err);
        }
    }, [photoDisplayMode]);

    const isOriginalPhotoMode = photoDisplayMode === 'original';

    // Card Accent Color Mode ('status' | 'department'), persisted in localStorage
    const [cardColorMode, setCardColorMode] = useState(() => {
        try {
            const saved = localStorage.getItem('lean_erp_card_color_mode');
            if (saved === 'status' || saved === 'department') return saved;
        } catch (err) {
            console.warn('[LeanIndex] Failed reading lean_erp_card_color_mode:', err);
        }
        return 'status';
    });

    useEffect(() => {
        try {
            localStorage.setItem('lean_erp_card_color_mode', cardColorMode);
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_erp_card_color_mode:', err);
        }
    }, [cardColorMode]);

    // Mobile Table View Mode ('compact' | 'spreadsheet'), persisted in localStorage
    const [mobileTableMode, setMobileTableMode] = useState(() => {
        try {
            const saved = localStorage.getItem('lean_mobile_table_mode');
            if (saved === 'compact' || saved === 'spreadsheet') return saved;
        } catch (err) {
            console.warn('[LeanIndex] Failed reading lean_mobile_table_mode:', err);
        }
        return 'compact';
    });

    useEffect(() => {
        try {
            localStorage.setItem('lean_mobile_table_mode', mobileTableMode);
        } catch (err) {
            console.warn('[LeanIndex] Failed saving lean_mobile_table_mode:', err);
        }
    }, [mobileTableMode]);

    const [expandedMobileRowId, setExpandedMobileRowId] = useState(null);

    // Theme preference (dark / light) synced across Lean pages & header
    const { theme, isDark } = useLeanTheme();

    // Unified location badge showing whether the issue is already pinned on the Map, unpinned, or Office (non-map)
    const renderLocationBadge = (issue, variant = 'card') => {
        if (!issue || !issue.location) return null;

        const hasMapPin = issue.map_x != null && issue.map_y != null;
        const locInfo = resolveIssueResortAndZone(issue);
        const isOfficeNonMap = !hasMapPin && locInfo.isOffice;
        const canPlacePin = !hasMapPin && !isOfficeNonMap && canManageIssuePin(issue);
        const canClickMap = hasMapPin || canPlacePin;

        const statusLabel = hasMapPin
            ? (isEn ? 'On Map' : 'Di Map')
            : isOfficeNonMap
            ? (isEn ? 'No Map' : 'Non-Peta')
            : (isEn ? 'Not on Map' : 'Belum di Map');

        const tooltipText = hasMapPin
            ? `${issue.location} — ${isEn ? 'Pinned on Map (click to view on Map)' : 'Sudah diletakkan di Peta (klik untuk lihat di Peta)'}`
            : canPlacePin
            ? `${issue.location} — ${isEn ? 'Not yet pinned on Map (click to place pin)' : 'Belum diletakkan di Peta (klik untuk letakkan pin di Peta)'}`
            : isOfficeNonMap
            ? `${issue.location} — ${isEn ? 'Office location (no island map)' : 'Lokasi Kantor (tidak memiliki denah pulau)'}`
            : `${issue.location} — ${isEn ? 'Not yet pinned on Map' : 'Belum diletakkan di Peta'}`;

        const toneClasses = hasMapPin
            ? (isDark
                ? 'bg-emerald-950/75 text-emerald-300 border-emerald-700/70 hover:bg-emerald-900/80 hover:border-emerald-500'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-400')
            : isOfficeNonMap
            ? (isDark
                ? 'bg-slate-800/80 text-slate-300 border-slate-700/80'
                : 'bg-slate-100 text-slate-700 border-slate-200')
            : (isDark
                ? `bg-amber-950/60 text-amber-300 border-amber-700/60 ${canPlacePin ? 'hover:bg-amber-900/70 hover:border-amber-500' : ''}`
                : `bg-amber-50 text-amber-800 border-amber-200 ${canPlacePin ? 'hover:bg-amber-100 hover:border-amber-400' : ''}`);

        const pillClasses = hasMapPin
            ? (isDark ? 'bg-emerald-500/20 text-emerald-200' : 'bg-emerald-200/75 text-emerald-900')
            : isOfficeNonMap
            ? (isDark ? 'bg-slate-700/80 text-slate-300' : 'bg-slate-200/80 text-slate-600')
            : (isDark ? 'bg-amber-500/20 text-amber-200' : 'bg-amber-200/75 text-amber-900');

        const iconColor = hasMapPin
            ? (isDark ? 'text-emerald-400' : 'text-emerald-600')
            : isOfficeNonMap
            ? 'text-slate-400'
            : (isDark ? 'text-amber-400' : 'text-amber-600');

        const sizeConfig = variant === 'card'
            ? {
                wrap: 'px-2 py-0.5 rounded-md font-bold text-[10px] gap-1 shadow-2xs max-w-full',
                icon: 'w-3 h-3',
                text: cardGridCols === 1 ? 'max-w-[260px]' : isCompactCard ? 'max-w-[85px]' : 'max-w-[125px]',
                pill: 'px-1 py-0.2 rounded text-[8.5px] font-bold',
            }
            : variant === 'table'
            ? {
                wrap: 'px-1.5 py-0.5 rounded font-bold text-[10px] gap-1',
                icon: 'w-2.5 h-2.5',
                text: 'max-w-[125px]',
                pill: 'px-1 py-0.2 rounded text-[8.5px] font-bold',
            }
            : variant === 'mobile-sheet'
            ? {
                wrap: 'px-1.5 py-0.5 rounded font-bold text-[9.5px] gap-1',
                icon: 'w-2.5 h-2.5',
                text: 'max-w-[95px]',
                pill: 'px-1 py-0.2 rounded text-[8px] font-bold',
            }
            : {
                wrap: 'px-1.5 py-0.2 rounded font-semibold text-[9px] gap-1',
                icon: 'w-2.5 h-2.5',
                text: 'max-w-[90px]',
                pill: 'px-1 py-0.2 rounded text-[7.5px] font-bold',
            };

        const content = (
            <>
                <MapPin className={`${sizeConfig.icon} ${iconColor} shrink-0`} />
                <span className={`truncate ${sizeConfig.text}`}>{issue.location}</span>
                <span className={`${sizeConfig.pill} ${pillClasses} shrink-0 leading-tight whitespace-nowrap`}>
                    {statusLabel}
                </span>
            </>
        );

        const baseClasses = `inline-flex items-center border transition-colors ${sizeConfig.wrap} ${toneClasses}`;

        if (canClickMap) {
            return (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        if (hasMapPin) {
                            handleNavigateToMap(issue);
                        } else if (canPlacePin) {
                            handleStartPinningFromModal(issue);
                        }
                    }}
                    title={tooltipText}
                    className={`${baseClasses} cursor-pointer text-left`}
                >
                    {content}
                </button>
            );
        }

        return (
            <span title={tooltipText} className={baseClasses}>
                {content}
            </span>
        );
    };

    const toggleColumn = (colId) => {
        setVisibleColumns((prev) => ({ ...prev, [colId]: !prev[colId] }));
    };

    const setAllColumns = (val) => {
        const next = {};
        columnDefs.forEach((c) => { next[c.id] = val; });
        setVisibleColumns(next);
    };

    const resetColumns = () => {
        setVisibleColumns(DEFAULT_COLUMNS);
        setPhotoDisplayMode('compact');
        setCardColorMode('status');
    };

    const toggleStatus = (statusKey) => {
        setSelectedStatuses((prev) => {
            const next = { ...prev, [statusKey]: !prev[statusKey] };
            const hasAny = Object.values(next).some(Boolean);
            return hasAny ? next : prev;
        });
    };

    const setStatusPreset = (preset) => {
        if (preset === 'all') {
            setSelectedStatuses({ open: true, in_progress: true, pending: true, resolved: true });
        } else if (preset === 'active') {
            setSelectedStatuses({ open: true, in_progress: true, pending: true, resolved: false });
        } else if (preset === 'resolved') {
            setSelectedStatuses({ open: false, in_progress: false, pending: false, resolved: true });
        }
    };

    const [showMobilePresetMenu, setShowMobilePresetMenu] = useState(false);
    const mobilePresetMenuRef = useRef(null);
    const [showDesktopFilterMenu, setShowDesktopFilterMenu] = useState(false);
    const desktopFilterMenuRef = useRef(null);

    const activeExtraFilterCount =
        (selectedLocationFilter !== 'all' ? 1 : 0) +
        (showMyReports ? 1 : 0) +
        (showTransferredOut ? 1 : 0);

    const resetExtraFilters = () => {
        setSelectedLocationFilter('all');
        setShowMyReports(false);
        setShowTransferredOut(false);
    };

    useEffect(() => {
        if (!showMobilePresetMenu) return undefined;
        const handleOutsideOrEsc = (event) => {
            if (event.type === 'keydown') {
                if (event.key === 'Escape') {
                    setShowMobilePresetMenu(false);
                }
                return;
            }
            if (mobilePresetMenuRef.current && !mobilePresetMenuRef.current.contains(event.target)) {
                setShowMobilePresetMenu(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideOrEsc);
        document.addEventListener('touchstart', handleOutsideOrEsc, { passive: true });
        document.addEventListener('keydown', handleOutsideOrEsc);
        return () => {
            document.removeEventListener('mousedown', handleOutsideOrEsc);
            document.removeEventListener('touchstart', handleOutsideOrEsc);
            document.removeEventListener('keydown', handleOutsideOrEsc);
        };
    }, [showMobilePresetMenu]);

    useEffect(() => {
        if (!showDesktopFilterMenu) return undefined;
        const handleOutsideOrEsc = (event) => {
            if (event.type === 'keydown') {
                if (event.key === 'Escape') {
                    setShowDesktopFilterMenu(false);
                }
                return;
            }
            if (desktopFilterMenuRef.current && !desktopFilterMenuRef.current.contains(event.target)) {
                setShowDesktopFilterMenu(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideOrEsc);
        document.addEventListener('touchstart', handleOutsideOrEsc, { passive: true });
        document.addEventListener('keydown', handleOutsideOrEsc);
        return () => {
            document.removeEventListener('mousedown', handleOutsideOrEsc);
            document.removeEventListener('touchstart', handleOutsideOrEsc);
            document.removeEventListener('keydown', handleOutsideOrEsc);
        };
    }, [showDesktopFilterMenu]);

    useEffect(() => {
        if (!showTimeFilterMenu) return undefined;
        const handleOutsideOrEsc = (event) => {
            if (event.type === 'keydown') {
                if (event.key === 'Escape') {
                    setShowTimeFilterMenu(false);
                }
                return;
            }
            const clickedMobile = mobileTimeMenuRef.current?.contains(event.target);
            const clickedDesktop = desktopTimeMenuRef.current?.contains(event.target);
            if (!clickedMobile && !clickedDesktop) {
                setShowTimeFilterMenu(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideOrEsc);
        document.addEventListener('touchstart', handleOutsideOrEsc, { passive: true });
        document.addEventListener('keydown', handleOutsideOrEsc);
        return () => {
            document.removeEventListener('mousedown', handleOutsideOrEsc);
            document.removeEventListener('touchstart', handleOutsideOrEsc);
            document.removeEventListener('keydown', handleOutsideOrEsc);
        };
    }, [showTimeFilterMenu]);

    const activeStatusPresetKey = useMemo(() => {
        const { open, in_progress, pending, resolved } = selectedStatuses;
        if (open && in_progress && pending && resolved) return 'all';
        if (open && in_progress && pending && !resolved) return 'active';
        if (!open && !in_progress && !pending && resolved) return 'resolved';
        return 'custom';
    }, [selectedStatuses]);

    const activeColumnCount = useMemo(() => {
        return columnDefs.filter((c) => Boolean(visibleColumns[c.id])).length;
    }, [visibleColumns, columnDefs]);

    const allColumnsSelected = activeColumnCount === columnDefs.length;

    // --- Real-time Auto-refresh Polling (Every 4 seconds, version-checked, online-only) ---
    const isPollingRef = useRef(false);
    const lastIssuesVersionRef = useRef(null);
    useEffect(() => {
        const pollTimer = setInterval(async () => {
            if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            if (isPollingRef.current) return;

            isPollingRef.current = true;
            try {
                const res = await axios.get('/lapangan/issues-version');
                const nextVersion = res?.data?.version || null;
                if (nextVersion) {
                    if (lastIssuesVersionRef.current === null) {
                        lastIssuesVersionRef.current = nextVersion;
                        isPollingRef.current = false;
                        return;
                    }
                    if (nextVersion === lastIssuesVersionRef.current) {
                        isPollingRef.current = false;
                        return;
                    }
                    lastIssuesVersionRef.current = nextVersion;
                }
            } catch (err) {
                console.warn('[LeanDashboard] Version poll failed:', err?.message || err);
                isPollingRef.current = false;
                return;
            }

            router.reload({
                only: ['issues'],
                preserveScroll: true,
                preserveState: true,
                onFinish: () => {
                    isPollingRef.current = false;
                },
            });
        }, 4000);

        return () => clearInterval(pollTimer);
    }, []);

    // --- Modal States ---
    const [selectedDetailIssue, setSelectedDetailIssue] = useState(null);
    const {
        openIssue: openDetailIssue,
        closeIssue: closeDetailIssue,
        originRect: detailOriginRect,
        isClosing: isDetailModalClosing,
    } = useTravelingModal(setSelectedDetailIssue);
    const [showReportModal, setShowReportModal] = useState(false);
    const [showResolveModal, setShowResolveModal] = useState(null); // issue object
    const [showClaimModal, setShowClaimModal] = useState(null);
    const [showProgressModal, setShowProgressModal] = useState(null);
    const [showPendingModal, setShowPendingModal] = useState(null);
    const [showTransferModal, setShowTransferModal] = useState(null);
    const [showRejectTransferModal, setShowRejectTransferModal] = useState(null);
    const [rejectTransferReason, setRejectTransferReason] = useState('');
    const [showReopenModal, setShowReopenModal] = useState(null);
    const [reopenReason, setReopenReason] = useState('');
    const [showEditModal, setShowEditModal] = useState(null);
    const [editMainLoc, setEditMainLoc] = useState('TBR');
    const [editArea, setEditArea] = useState('');
    const [editSpecificLoc, setEditSpecificLoc] = useState('');
    const [editAreaError, setEditAreaError] = useState('');
    const editAreaInputRef = useRef(null);
    const [editDescription, setEditDescription] = useState('');
    const [editImage, setEditImage] = useState(null);
    const [editImagePreview, setEditImagePreview] = useState(null);
    const [editRemoveImage, setEditRemoveImage] = useState(false);
    const [editMapResort, setEditMapResort] = useState(null);
    const [editMapX, setEditMapX] = useState(null);
    const [editMapY, setEditMapY] = useState(null);
    const [editMapLabel, setEditMapLabel] = useState('');
    const [editPinSource, setEditPinSource] = useState(null); // 'manual' | 'auto' | null
    const [resolveConfirmMultiDept, setResolveConfirmMultiDept] = useState(false);
    const [lightboxImage, setLightboxImage] = useState(null);
    const [lightboxZoomed, setLightboxZoomed] = useState(false);

    useEffect(() => {
        setLightboxZoomed(false);
        if (!lightboxImage) return;
        const handleLightboxKeyDown = (e) => {
            if (e.key === 'Escape') {
                setLightboxImage(null);
            }
        };
        document.addEventListener('keydown', handleLightboxKeyDown);
        return () => document.removeEventListener('keydown', handleLightboxKeyDown);
    }, [lightboxImage]);
    const [issueToDelete, setIssueToDelete] = useState(null);
    const [deleteReason, setDeleteReason] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [showRequestDeleteModal, setShowRequestDeleteModal] = useState(null);
    const [requestDeleteReason, setRequestDeleteReason] = useState('');
    const [isRequestingDelete, setIsRequestingDelete] = useState(false);
    const [showRejectDeleteModal, setShowRejectDeleteModal] = useState(null);
    const [rejectDeleteReason, setRejectDeleteReason] = useState('');
    const [isRejectingDelete, setIsRejectingDelete] = useState(false);

    const openDeleteModal = (issue, initialReason = '') => {
        setDeleteReason(initialReason || '');
        setIssueToDelete(issue);
    };

    const closeDeleteModal = () => {
        setIssueToDelete(null);
        setDeleteReason('');
    };

    useEffect(() => {
        setRequestDeleteReason('');
    }, [showRequestDeleteModal?.id]);

    useEffect(() => {
        setRejectDeleteReason('');
    }, [showRejectDeleteModal?.id]);
    const [actionNotice, setActionNotice] = useState(null);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [editNowMs, setEditNowMs] = useState(() => Date.now());

    // Keep latest issues accessible to global event listeners & deep-link handlers
    const issuesRef = useRef(issues);
    issuesRef.current = issues;
    const pendingOpenIssueRef = useRef(null);

    const findIssueMatch = (issueList, rawIdentifier) => {
        if (!rawIdentifier || !Array.isArray(issueList)) return null;
        const cleaned = String(rawIdentifier).trim().replace(/^#/, '').toLowerCase();
        if (!cleaned) return null;
        return (
            issueList.find((i) => String(i.id) === cleaned) ||
            issueList.find((i) => (i.issue_code || '').toLowerCase() === cleaned) ||
            issueList.find((i) => `lean-${i.id}` === cleaned) ||
            issueList.find((i) => (i.title || '').toLowerCase().includes(cleaned)) ||
            null
        );
    };

    useEffect(() => {
        const applyUrlParams = () => {
            if (typeof window === 'undefined') return;
            const url = new URL(window.location.href);
            const params = url.searchParams;
            let shouldCleanUrl = false;

            const viewParam = params.get('view');
            if (viewParam === 'table') {
                setViewMode('table');
            } else if (viewParam === 'cards') {
                setViewMode('cards');
            }

            const deptParam = params.get('dept');
            if (deptParam) {
                if (deptParam.toLowerCase() === 'all') {
                    setSelectedDeptFilter('all');
                } else {
                    const norm = normalizeDepartment(deptParam);
                    const matched = (departments || []).find((d) => d.toLowerCase() === norm.toLowerCase());
                    setSelectedDeptFilter(matched || norm);
                }
            }

            const reportParam = params.get('report');
            if (reportParam === '1' || reportParam === 'true') {
                setShowReportModal(true);
                const rMapResort = params.get('map_resort');
                const rMapX = params.get('map_x');
                const rMapY = params.get('map_y');
                const rMapLabel = params.get('map_label');
                const parsedX = rMapX !== null ? parseFloat(rMapX) : NaN;
                const parsedY = rMapY !== null ? parseFloat(rMapY) : NaN;
                if (rMapResort && Number.isFinite(parsedX) && Number.isFinite(parsedY) && applyManualPinToReportRef.current) {
                    applyManualPinToReportRef.current({
                        resort: rMapResort,
                        x: parsedX,
                        y: parsedY,
                        explicitLabel: rMapLabel || '',
                    });
                } else {
                    if (rMapResort) setFormMapResort(rMapResort);
                    if (Number.isFinite(parsedX)) setFormMapX(parsedX);
                    if (Number.isFinite(parsedY)) setFormMapY(parsedY);
                    if (rMapLabel) setFormMapLabel(rMapLabel);
                }
                params.delete('report');
                params.delete('map_resort');
                params.delete('map_x');
                params.delete('map_y');
                params.delete('map_label');
                shouldCleanUrl = true;
            }

            const issueParam = params.get('issue') || params.get('id') || params.get('search');
            if (issueParam) {
                const found = findIssueMatch(issuesRef.current, issueParam);
                if (found) {
                    setSelectedDetailIssue(found);
                    pendingOpenIssueRef.current = null;
                } else {
                    pendingOpenIssueRef.current = issueParam;
                }
                params.delete('issue');
                params.delete('id');
                params.delete('search');
                shouldCleanUrl = true;
            }

            const focusMapParam = params.get('focus_map') || params.get('map_issue');
            if (focusMapParam) {
                router.visit(`/lapangan/peta?focus_map=${focusMapParam}`);
                return;
            }

            if (shouldCleanUrl) {
                const nextSearch = params.toString();
                const cleanPath = url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash;
                window.history.replaceState(window.history.state, '', cleanPath);
            }
        };

        applyUrlParams();
        const removeNavigateListener = router.on('navigate', applyUrlParams);

        const handleOpenIssueEvent = (e) => {
            const targetIdentifier = e.detail?.issueId;
            if (!targetIdentifier) return;
            const found = findIssueMatch(issuesRef.current, targetIdentifier);
            if (found) {
                setSelectedDetailIssue(found);
                pendingOpenIssueRef.current = null;
            } else {
                pendingOpenIssueRef.current = targetIdentifier;
                router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
            }
        };

        window.addEventListener('campusfix-open-issue', handleOpenIssueEvent);
        return () => {
            removeNavigateListener();
            window.removeEventListener('campusfix-open-issue', handleOpenIssueEvent);
        };
    }, [departments]);

    useEffect(() => {
        if (!pendingOpenIssueRef.current) return;
        const found = findIssueMatch(issues, pendingOpenIssueRef.current);
        if (found) {
            setSelectedDetailIssue(found);
            pendingOpenIssueRef.current = null;
        }
    }, [issues]);

    useEffect(() => {
        const timer = setInterval(() => setNowMs(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);

    const showNotice = (type, text) => {
        setActionNotice({ type, text, id: Date.now() });
    };

    useEffect(() => {
        if (!actionNotice) return;
        const t = setTimeout(() => setActionNotice(null), 5000);
        return () => clearTimeout(t);
    }, [actionNotice]);

    // Check if logged-in account is Admin or belongs to the issue's target department(s)
    const canManageIssue = (issue) => {
        if (!issue || !currentUser) return false;
        if (typeof issue.can_manage === 'boolean') return issue.can_manage;
        if (currentUser.is_admin) return true;
        const userDept = normalizeDepartment(currentUser.department).toLowerCase();
        if (!userDept) return false;
        const targets = Array.isArray(issue.target_departments) ? issue.target_departments : [];
        return targets.some((d) => normalizeDepartment(d).toLowerCase() === userDept);
    };

    const parseDeptTokens = (val) => {
        const arr = Array.isArray(val) ? val : String(val || '').split(',');
        return arr
            .map((d) => normalizeDepartment(String(d || '').trim()).toLowerCase())
            .filter(Boolean);
    };

    const wasTransferredFromDept = (issue, normalizedDeptLower) => {
        if (!issue || !normalizedDeptLower) return false;
        const targets = parseDeptTokens(issue.target_departments);
        if (targets.includes(normalizedDeptLower)) return false;
        const history = Array.isArray(issue.transfer_history) ? issue.transfer_history : [];
        return history.some((tr) => parseDeptTokens(tr?.from_department).includes(normalizedDeptLower));
    };

    const getActiveDeptScopeLower = () => {
        if (selectedDeptFilter !== 'all') {
            return normalizeDepartment(selectedDeptFilter).toLowerCase();
        }
        if (!currentUser?.is_admin && hasOperationalDept) {
            return normalizeDepartment(myDept).toLowerCase();
        }
        return null;
    };

    const isTransferredOutForCurrentView = (issue) => {
        if (!issue) return false;
        const scope = getActiveDeptScopeLower();
        if (scope) {
            return wasTransferredFromDept(issue, scope);
        }
        return showTransferredOut && Array.isArray(issue.transfer_history) && issue.transfer_history.length > 0;
    };

    const getPendingAccDept = (issue) => {
        if (!issue || issue.status !== 'open' || !canManageIssue(issue)) return null;
        const targets = Array.isArray(issue.target_departments) ? issue.target_departments : [];
        const accs = issue.department_accs && typeof issue.department_accs === 'object' ? issue.department_accs : {};
        const findEntry = (deptName) => {
            const norm = normalizeDepartment(deptName).toLowerCase();
            const key = Object.keys(accs).find((k) => normalizeDepartment(k).toLowerCase() === norm);
            return key ? accs[key] : null;
        };

        if (!currentUser?.is_admin && hasOperationalDept) {
            const myNorm = normalizeDepartment(myDept).toLowerCase();
            const myTarget = targets.find((t) => normalizeDepartment(t).toLowerCase() === myNorm);
            if (!myTarget) return null;
            const entry = findEntry(myTarget);
            return entry && entry.is_acc === false ? myTarget : null;
        }

        for (const t of targets) {
            const entry = findEntry(t);
            if (entry && entry.is_acc === false) {
                return t;
            }
        }
        return null;
    };

    const formatHeldMinutes = (mins) => {
        if (mins === null || mins === undefined || Number.isNaN(Number(mins))) return null;
        const total = Math.max(0, Math.round(Number(mins)));
        if (total < 60) return isEn ? `${total}m` : `${total}m`;
        const h = Math.floor(total / 60);
        const m = total % 60;
        if (h < 24) return isEn ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : (m > 0 ? `${h}j ${m}m` : `${h}j`);
        const d = Math.floor(h / 24);
        const remH = h % 24;
        return isEn ? (remH > 0 ? `${d}d ${remH}h` : `${d}d`) : (remH > 0 ? `${d}h ${remH}j` : `${d}h`);
    };

    // Unified candidate worker list for multi-select worker pickers per issue
    const getWorkersPoolForIssue = (issue) => {
        const seen = new Set();
        const result = [];
        const addName = (raw) => {
            const name = String(raw || '').trim();
            if (!name) return;
            const key = name.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                result.push(name);
            }
        };

        // 1. Existing workers on this issue first
        if (issue) {
            (issue.active_workers || []).forEach(addName);
            (issue.initial_workers || []).forEach(addName);
            (issue.progress_workers || []).forEach(addName);
            (issue.contributors || []).forEach(addName);
        }

        // 2. Current user (include admin too so admin can assign themselves or anyone during testing)
        if (currentUser && (currentUser.staff_name || currentUser.name)) {
            const uName = currentUser.staff_name || currentUser.name;
            addName(uName);
        }

        // 3. Matching active staff from live database directory for issue target_departments
        const targetDeptsNorm = (issue?.target_departments || []).map((d) =>
            normalizeDepartment(d).toLowerCase()
        );
        if (targetDeptsNorm.length === 0 && myDept && myDept !== 'Supervisor' && myDept.toLowerCase() !== 'admin') {
            targetDeptsNorm.push(normalizeDepartment(myDept).toLowerCase());
        }

        (staffDirectory || []).forEach((u) => {
            const uDeptNorm = normalizeDepartment(u.department || '').toLowerCase();
            if (u.name && uDeptNorm && targetDeptsNorm.includes(uDeptNorm)) {
                addName(u.name);
            }
        });

        // 4. For Admin users: also allow selecting ANY active DB worker across all departments (for testing & cross-dept operations)
        if (currentUser?.is_admin) {
            (staffDirectory || []).forEach((u) => {
                if (u.name) addName(u.name);
            });
        }

        return result;
    };

    // Extract month number (1-12) consistently in Asia/Jakarta (WIB)
    const getWibMonthNumber = (isoStr) => {
        if (!isoStr) return null;
        const dt = new Date(isoStr);
        if (isNaN(dt.getTime())) return null;
        const mStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', month: '2-digit' }).format(dt);
        const mNum = parseInt(mStr, 10);
        return Number.isNaN(mNum) ? null : mNum;
    };

    const createTimeFilterMatcher = (mode, startDate, endDate) => {
        if (!mode || mode === 'all') {
            return () => true;
        }
        const todayWibKey = getWibDateKey(new Date());
        if (mode === 'today') {
            if (!todayWibKey) return () => true;
            return (item) => getWibDateKey(item.created_at) === todayWibKey;
        }
        const weekOffsets = { '1w': -6, '2w': -13, '3w': -20, '4w': -27 };
        if (Object.prototype.hasOwnProperty.call(weekOffsets, mode)) {
            if (!todayWibKey) return () => true;
            const minDateKey = shiftDateKeyDays(todayWibKey, weekOffsets[mode]);
            if (!minDateKey) return () => true;
            return (item) => {
                const itemKey = getWibDateKey(item.created_at);
                return Boolean(itemKey && itemKey >= minDateKey && itemKey <= todayWibKey);
            };
        }
        if (mode === 'custom_date') {
            const startOk = isValidDateKey(startDate);
            const endOk = isValidDateKey(endDate);
            if (startOk && endOk) {
                const minD = startDate <= endDate ? startDate : endDate;
                const maxD = startDate <= endDate ? endDate : startDate;
                return (item) => {
                    const itemKey = getWibDateKey(item.created_at);
                    return Boolean(itemKey && itemKey >= minD && itemKey <= maxD);
                };
            }
            if (startOk || endOk) {
                const singleKey = startOk ? startDate : endDate;
                return (item) => getWibDateKey(item.created_at) === singleKey;
            }
            return () => true;
        }
        const targetMonthNum = parseInt(mode, 10);
        if (!Number.isNaN(targetMonthNum) && targetMonthNum >= 1 && targetMonthNum <= 12) {
            return (item) => {
                const mNum = getWibMonthNumber(item.created_at);
                return mNum !== null && mNum === targetMonthNum;
            };
        }
        return () => true;
    };

    const timeFilterDisplayLabel = useMemo(() => {
        if (selectedMonthFilter === 'all') return isEn ? 'All Time' : 'Semua Waktu';
        if (selectedMonthFilter === 'today') return isEn ? 'Today' : 'Hari Ini';
        const weekLabels = {
            '1w': isEn ? 'Last 1 Wk' : '1 Minggu',
            '2w': isEn ? 'Last 2 Wks' : '2 Minggu',
            '3w': isEn ? 'Last 3 Wks' : '3 Minggu',
            '4w': isEn ? 'Last 4 Wks' : '4 Minggu',
        };
        if (weekLabels[selectedMonthFilter]) return weekLabels[selectedMonthFilter];
        if (selectedMonthFilter === 'custom_date') {
            const startOk = isValidDateKey(customStartDate);
            const endOk = isValidDateKey(customEndDate);
            if (startOk && endOk) {
                const minD = customStartDate <= customEndDate ? customStartDate : customEndDate;
                const maxD = customStartDate <= customEndDate ? customEndDate : customStartDate;
                if (minD === maxD) return formatShortDateKey(minD, isEn);
                return `${formatShortDateKey(minD, isEn)} – ${formatShortDateKey(maxD, isEn)}`;
            }
            if (startOk) return formatShortDateKey(customStartDate, isEn);
            if (endOk) return formatShortDateKey(customEndDate, isEn);
            return isEn ? 'Pick Date' : 'Pilih Tanggal';
        }
        const monthMeta = MONTH_OPTIONS_TIME_FILTER.find((m) => m.value === String(selectedMonthFilter));
        if (monthMeta) return isEn ? monthMeta.fullEn : monthMeta.fullId;
        return isEn ? 'All Time' : 'Semua Waktu';
    }, [selectedMonthFilter, customStartDate, customEndDate, isEn]);

    const formatDateTimeId = (isoStr, withShortDateStyle = false) => {
        if (!isoStr) return '';
        try {
            const localeCode = isEn ? 'en-US' : 'id-ID';
            if (withShortDateStyle) {
                return new Date(isoStr).toLocaleString(localeCode, {
                    timeZone: 'Asia/Jakarta',
                    dateStyle: 'short',
                    timeStyle: 'short',
                });
            }
            return new Date(isoStr).toLocaleString(localeCode, {
                timeZone: 'Asia/Jakarta',
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch (err) {
            console.warn('[LeanIndex] Failed formatting date:', err);
            return isoStr;
        }
    };

    const formatRelativeTime = (isoStr, fallbackHuman) => {
        if (!isoStr) return fallbackHuman || '';
        try {
            const dt = new Date(isoStr);
            if (isNaN(dt.getTime())) return fallbackHuman || '';
            const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
            if (diffSec < 45) return isEn ? 'Just now' : 'Baru saja';
            const diffMin = Math.floor(diffSec / 60);
            if (diffMin < 60) return isEn ? `${diffMin} min ago` : `${diffMin} menit yang lalu`;
            const diffHour = Math.floor(diffMin / 60);
            if (diffHour < 24) return isEn ? `${diffHour} hr${diffHour > 1 ? 's' : ''} ago` : `${diffHour} jam yang lalu`;
            const diffDay = Math.floor(diffHour / 24);
            if (diffDay < 30) return isEn ? `${diffDay} day${diffDay > 1 ? 's' : ''} ago` : `${diffDay} hari yang lalu`;
            return dt.toLocaleDateString(isEn ? 'en-US' : 'id-ID', {
                timeZone: 'Asia/Jakarta',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
            });
        } catch (err) {
            console.warn('[LeanIndex] Failed formatting relative time:', err);
            return fallbackHuman || '';
        }
    };

    // Keep activeDetailIssue reactively in sync with fresh issues from polling (never keep deleted snapshot)
    const activeDetailIssue = useMemo(() => {
        if (!selectedDetailIssue) return null;
        return issues.find((i) => i.id === selectedDetailIssue.id) || null;
    }, [issues, selectedDetailIssue]);

    useEffect(() => {
        if (!isIssuesLoaded) return;
        if (selectedDetailIssue && !issues.some((i) => i.id === selectedDetailIssue.id)) {
            setSelectedDetailIssue(null);
            showNotice('info', isEn
                ? 'This ticket is no longer available (removed or archived).'
                : 'Tiket ini sudah tidak tersedia (telah dihapus atau diarsipkan).');
        }
    }, [issues, selectedDetailIssue, isEn, isIssuesLoaded]);

    // Dedicated 1s live countdown ticker ONLY while Edit Modal or eligible Open Detail Modal is open
    const editWatchTarget = showEditModal || activeDetailIssue;
    const editWatchExpiresAt = editWatchTarget?.edit_window_expires_at || null;
    const editWatchActive = Boolean(
        editWatchTarget
        && editWatchTarget.status === 'open'
        && editWatchTarget.can_edit_report
        && editWatchExpiresAt
    );

    useEffect(() => {
        setEditNowMs(Date.now());
        if (!editWatchActive || !editWatchExpiresAt) return;
        const expiresMs = Date.parse(editWatchExpiresAt);
        if (!Number.isFinite(expiresMs)) return;

        const intervalId = setInterval(() => {
            const now = Date.now();
            setEditNowMs(now);
            if (now > expiresMs + 1500) {
                clearInterval(intervalId);
            }
        }, 1000);

        return () => clearInterval(intervalId);
    }, [editWatchActive, editWatchExpiresAt, editWatchTarget?.id, editWatchTarget?.edit_count]);

    // --- Report Form State ---
    const [formMainLoc, setFormMainLoc] = useState(() => {
        if (typeof window !== 'undefined') {
            try {
                const saved = localStorage.getItem('lean_erp_resort');
                if (saved === 'TBR' || saved === 'TPI') return saved;
            } catch (err) {
                console.warn('[LeanIndex] Failed reading lean_erp_resort for formMainLoc:', err);
            }
        }
        return 'TBR';
    });
    const [formArea, setFormArea] = useState('');
    const [formSpecificLoc, setFormSpecificLoc] = useState('');
    const [formAreaError, setFormAreaError] = useState('');
    const formAreaInputRef = useRef(null);
    const [formTitle, setFormTitle] = useState('');
    const [formDescription, setFormDescription] = useState('');
    const [formImage, setFormImage] = useState(null);
    const [formImagePreview, setFormImagePreview] = useState(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    // Unified non-instant action buffering state across modals:
    // { target: 'report'|'resolve'|'claim'|'progress'|'pending'|'transfer'|'delete'|'outbox', phase: 'working'|'done', title: string, detail?: string, progress?: number|null, accent?: 'amber'|'emerald'|'sky'|'orange'|'indigo'|'rose' }
    const [actionBuffer, setActionBuffer] = useState(null);
    const [bufferDisplayPct, setBufferDisplayPct] = useState(0);
    const bufferTargetRef = useRef(null);
    const bufferCloseTimerRef = useRef(null);

    useEffect(() => () => {
        if (bufferCloseTimerRef.current) {
            clearTimeout(bufferCloseTimerRef.current);
        }
    }, []);

    useEffect(() => {
        if (!actionBuffer) {
            bufferTargetRef.current = null;
            setBufferDisplayPct(0);
            return;
        }

        const isNewTarget = bufferTargetRef.current !== actionBuffer.target;
        bufferTargetRef.current = actionBuffer.target;

        if (actionBuffer.phase === 'done') {
            setBufferDisplayPct(100);
            return;
        }

        const explicitPct = typeof actionBuffer.progress === 'number' ? actionBuffer.progress : null;
        const floor = explicitPct !== null ? Math.max(10, explicitPct) : 12;
        const cap = explicitPct !== null && explicitPct >= 94 ? 97 : 92;

        setBufferDisplayPct((prev) => (isNewTarget ? floor : Math.max(prev, floor)));

        const timer = setInterval(() => {
            setBufferDisplayPct((prev) => {
                const base = Math.max(prev, floor);
                if (base >= cap) return base;
                const step = Math.max(0.7, (cap - base) * 0.14);
                return Math.min(cap, base + step);
            });
        }, 180);

        return () => clearInterval(timer);
    }, [actionBuffer?.target, actionBuffer?.phase, actionBuffer?.progress]);

    const clearActionBuffer = () => {
        if (bufferCloseTimerRef.current) {
            clearTimeout(bufferCloseTimerRef.current);
            bufferCloseTimerRef.current = null;
        }
        setActionBuffer(null);
    };

    const finishActionBuffer = ({ target, title, detail = '', busySetter = setIsSubmitting, onDone, delayMs = 420 }) => {
        if (bufferCloseTimerRef.current) {
            clearTimeout(bufferCloseTimerRef.current);
        }
        setActionBuffer({
            target,
            phase: 'done',
            title,
            detail,
            progress: 100,
            accent: 'emerald',
        });
        bufferCloseTimerRef.current = setTimeout(() => {
            bufferCloseTimerRef.current = null;
            setActionBuffer(null);
            if (busySetter) busySetter(false);
            onDone?.();
        }, delayMs);
    };

    const renderModalBufferOverlay = (target) => {
        if (!actionBuffer || actionBuffer.target !== target) return null;

        const isDone = actionBuffer.phase === 'done';
        const accentMap = {
            emerald: {
                badge: isDark ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400 shadow-emerald-950/50' : 'bg-emerald-100 border-emerald-300 text-emerald-600 shadow-emerald-200/70',
                bar: 'bg-emerald-500',
                pct: isDark ? 'text-emerald-300' : 'text-emerald-700',
            },
            amber: {
                badge: isDark ? 'bg-amber-500/20 border-amber-500/40 text-amber-400 shadow-amber-950/50' : 'bg-amber-100 border-amber-300 text-amber-600 shadow-amber-200/70',
                bar: 'bg-amber-500',
                pct: isDark ? 'text-amber-300' : 'text-amber-700',
            },
            sky: {
                badge: isDark ? 'bg-sky-500/20 border-sky-500/40 text-sky-400 shadow-sky-950/50' : 'bg-sky-100 border-sky-300 text-sky-600 shadow-sky-200/70',
                bar: 'bg-sky-500',
                pct: isDark ? 'text-sky-300' : 'text-sky-700',
            },
            orange: {
                badge: isDark ? 'bg-orange-500/20 border-orange-500/40 text-orange-400 shadow-orange-950/50' : 'bg-orange-100 border-orange-300 text-orange-600 shadow-orange-200/70',
                bar: 'bg-orange-500',
                pct: isDark ? 'text-orange-300' : 'text-orange-700',
            },
            indigo: {
                badge: isDark ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-400 shadow-indigo-950/50' : 'bg-indigo-100 border-indigo-300 text-indigo-600 shadow-indigo-200/70',
                bar: 'bg-indigo-500',
                pct: isDark ? 'text-indigo-300' : 'text-indigo-700',
            },
            rose: {
                badge: isDark ? 'bg-rose-500/20 border-rose-500/40 text-rose-400 shadow-rose-950/50' : 'bg-rose-100 border-rose-300 text-rose-600 shadow-rose-200/70',
                bar: 'bg-rose-500',
                pct: isDark ? 'text-rose-300' : 'text-rose-700',
            },
        };

        const palette = isDone ? accentMap.emerald : (accentMap[actionBuffer.accent] || accentMap.sky);
        const pctRounded = isDone
            ? 100
            : Math.min(97, Math.max(8, Math.round(bufferDisplayPct || (typeof actionBuffer.progress === 'number' ? actionBuffer.progress : 12))));

        return (
            <div
                role="status"
                aria-live="polite"
                className={`absolute inset-0 z-30 rounded-[inherit] backdrop-blur-md flex flex-col items-center justify-center p-6 text-center transition-all duration-200 animate-in fade-in ${
                    isDark ? 'bg-slate-950/85' : 'bg-white/90'
                }`}
            >
                <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center shadow-lg transition-transform duration-200 ${palette.badge} ${isDone ? 'scale-105' : ''}`}>
                    {isDone ? (
                        <CheckCircle2 className="w-8 h-8" />
                    ) : (
                        <Loader2 className="w-7 h-7 animate-spin" />
                    )}
                </div>

                <h4 className={`text-sm sm:text-base font-bold mt-3.5 ${
                    isDone
                        ? (isDark ? 'text-emerald-300' : 'text-emerald-700')
                        : (isDark ? 'text-white' : 'text-slate-900')
                }`}>
                    {actionBuffer.title}
                </h4>

                {actionBuffer.detail && (
                    <p className={`text-[11px] sm:text-xs mt-1 max-w-xs leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {actionBuffer.detail}
                    </p>
                )}

                <div className="w-full max-w-[240px] mt-4 space-y-1.5">
                    <div className={`w-full h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                        <div
                            className={`relative h-full rounded-full overflow-hidden transition-[width] duration-300 ease-out ${isDone ? 'bg-emerald-500' : palette.bar}`}
                            style={{ width: `${pctRounded}%` }}
                        >
                            {!isDone && (
                                <span className="lean-progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                            )}
                        </div>
                    </div>
                    <span className={`text-[10.5px] font-bold tabular-nums block ${isDone ? (isDark ? 'text-emerald-300' : 'text-emerald-700') : palette.pct}`}>
                        {pctRounded}%
                    </span>
                </div>
            </div>
        );
    };

    // --- Report Form Map Pin State ---
    const [formMapResort, setFormMapResort] = useState(null);
    const [formMapX, setFormMapX] = useState(null);
    const [formMapY, setFormMapY] = useState(null);
    const [formMapLabel, setFormMapLabel] = useState('');
    const [formPinSource, setFormPinSource] = useState(null); // 'manual' | 'auto' | null
    const [formAreaOrigin, setFormAreaOrigin] = useState(null); // 'dropdown' | 'map' | null
    const [formAutoSpecificText, setFormAutoSpecificText] = useState('');
    const [formPinProximity, setFormPinProximity] = useState(null);
    const formSpecificInputRef = useRef(null);
    const applyManualPinToReportRef = useRef(null);

    const syncAutoSpecificField = (currentSpecific, prevAutoText, nextAutoText, setSpecific, setAutoText) => {
        if (String(currentSpecific || '').trim() === '' || currentSpecific === prevAutoText) {
            setSpecific(nextAutoText);
        }
        setAutoText(nextAutoText);
    };

    const resolveManualPinOutcome = ({ resort, x, y, explicitLabel = '', currentArea, currentAreaOrigin }) => {
        const nearest = findNearestMapArea(resort, x, y);
        const explicitMatchedArea = explicitLabel ? findMatchingAreaOption(resort, explicitLabel) : null;

        if (nearest.tier === 'far' && !explicitMatchedArea) {
            return {
                nextMain: resort === 'TPI' || resort === 'TBR' ? resort : null,
                nextArea: currentArea,
                nextAreaOrigin: currentAreaOrigin,
                nextMapLabel: explicitLabel || buildProximityPinLabel(null, 'far', isEn),
                nextAutoSpecific: '',
                clearAreaError: false,
                nextProximity: { tier: 'far', nearestArea: null, suggestedSwitchArea: null, coLocatedAreas: [] },
            };
        }

        const effectiveNearestArea = nearest.areaName || explicitMatchedArea;
        const effectiveTier = nearest.tier === 'far' ? 'nearby' : nearest.tier;
        const coLocated = nearest.coLocatedAreas || [];

        const isDropdownLockedOther =
            currentAreaOrigin === 'dropdown' &&
            Boolean(currentArea) &&
            currentArea !== effectiveNearestArea &&
            !coLocated.includes(currentArea);

        if (isDropdownLockedOther) {
            const ownPin = getAreaMapPin(resort, currentArea);
            const nearOwnPin = ownPin && computeVisualMapDistance(resort, x, y, ownPin.x, ownPin.y) <= 4.5;
            return {
                nextMain: resort === 'TPI' || resort === 'TBR' ? resort : null,
                nextArea: currentArea,
                nextAreaOrigin: currentAreaOrigin,
                nextMapLabel: nearOwnPin
                    ? buildProximityPinLabel(currentArea, 'nearby', isEn)
                    : buildProximityPinLabel(effectiveNearestArea, effectiveTier, isEn),
                nextAutoSpecific: nearOwnPin ? buildProximitySpecificPrefix(currentArea, isEn) : '',
                clearAreaError: false,
                nextProximity: {
                    tier: effectiveTier,
                    nearestArea: effectiveNearestArea,
                    suggestedSwitchArea: effectiveNearestArea,
                    coLocatedAreas: coLocated,
                },
            };
        }

        const targetArea =
            currentArea && coLocated.includes(currentArea)
                ? currentArea
                : (explicitMatchedArea && (nearest.tier === 'far' || coLocated.includes(explicitMatchedArea) || !currentArea)
                    ? explicitMatchedArea
                    : effectiveNearestArea);

        return {
            nextMain: resort === 'TPI' || resort === 'TBR' ? resort : null,
            nextArea: targetArea,
            nextAreaOrigin: currentAreaOrigin === 'dropdown' ? 'dropdown' : 'map',
            nextMapLabel: buildProximityPinLabel(targetArea, effectiveTier, isEn),
            nextAutoSpecific: effectiveTier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '',
            clearAreaError: true,
            nextProximity: {
                tier: effectiveTier,
                nearestArea: targetArea,
                suggestedSwitchArea: null,
                coLocatedAreas: coLocated,
            },
        };
    };

    const handleReportMainLocChange = (nextMain) => {
        setFormMainLoc(nextMain);
        setFormAreaOrigin(null);
        setFormPinProximity(null);
        syncAutoSpecificField(formSpecificLoc, formAutoSpecificText, '', setFormSpecificLoc, setFormAutoSpecificText);
        if (formPinSource === 'auto' || (formMapResort && nextMain !== formMapResort)) {
            setFormMapResort(null);
            setFormMapX(null);
            setFormMapY(null);
            setFormMapLabel('');
            setFormPinSource(null);
        }
    };

    const handleReportAreaChange = (areaName) => {
        setFormArea(areaName);
        setFormAreaOrigin(areaName ? 'dropdown' : null);
        setFormPinProximity(null);
        syncAutoSpecificField(formSpecificLoc, formAutoSpecificText, '', setFormSpecificLoc, setFormAutoSpecificText);
        const pin = areaName ? getAreaMapPin(formMainLoc, areaName) : null;
        if (pin) {
            setFormMapResort(pin.resort);
            setFormMapX(pin.x);
            setFormMapY(pin.y);
            setFormMapLabel(pin.label || areaName);
            setFormPinSource('auto');
        } else if (formPinSource === 'auto') {
            setFormMapResort(null);
            setFormMapX(null);
            setFormMapY(null);
            setFormMapLabel('');
            setFormPinSource(null);
        } else if (!areaName && formPinSource === 'manual') {
            setFormMapLabel(buildProximityPinLabel(null, 'far', isEn));
        }
    };

    const resolveCustomExplicitSpecific = (targetResort, explicitLabel, outcome) => {
        const trimmed = String(explicitLabel || '').trim();
        if (!trimmed) return outcome.nextAutoSpecific;
        const isOfficial = Boolean(findMatchingAreaOption(targetResort, trimmed));
        const isDefaultPinText =
            trimmed === outcome.nextMapLabel ||
            trimmed === buildProximityPinLabel(null, 'far', isEn) ||
            trimmed === buildProximityPinLabel(outcome.nextArea, 'nearby', isEn);
        return !isOfficial && !isDefaultPinText ? trimmed : outcome.nextAutoSpecific;
    };

    const applyManualPinToReport = ({ resort, x, y, explicitLabel = '' }) => {
        const targetResort = resort === 'TPI' || resort === 'TBR' ? resort : formMainLoc;
        const outcome = resolveManualPinOutcome({
            resort: targetResort,
            x,
            y,
            explicitLabel,
            currentArea: formArea,
            currentAreaOrigin: formAreaOrigin,
        });
        const targetAutoSpecific = resolveCustomExplicitSpecific(targetResort, explicitLabel, outcome);

        setFormMapResort(targetResort);
        setFormMapX(x);
        setFormMapY(y);
        setFormPinSource('manual');
        if (outcome.nextMain && outcome.nextMain !== formMainLoc) {
            setFormMainLoc(outcome.nextMain);
        }
        if (outcome.nextArea !== formArea) {
            setFormArea(outcome.nextArea || '');
        }
        setFormAreaOrigin(outcome.nextAreaOrigin);
        if (outcome.clearAreaError) {
            setFormAreaError('');
        }
        setFormMapLabel(outcome.nextMapLabel);
        syncAutoSpecificField(
            formSpecificLoc,
            formAutoSpecificText,
            targetAutoSpecific,
            setFormSpecificLoc,
            setFormAutoSpecificText
        );
        setFormPinProximity(outcome.nextProximity);
    };
    applyManualPinToReportRef.current = applyManualPinToReport;

    const handleReportMapClick = ({ resort, x, y }) => {
        applyManualPinToReport({ resort, x, y });
    };

    const handleAcceptReportSuggestedArea = () => {
        const targetArea = formPinProximity?.suggestedSwitchArea;
        if (!targetArea) return;
        const tier = formPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setFormArea(targetArea);
        setFormAreaOrigin('map');
        setFormAreaError('');
        setFormMapLabel(buildProximityPinLabel(targetArea, tier, isEn));
        syncAutoSpecificField(
            formSpecificLoc,
            formAutoSpecificText,
            tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '',
            setFormSpecificLoc,
            setFormAutoSpecificText
        );
        setFormPinProximity((prev) => (prev ? { ...prev, nearestArea: targetArea, suggestedSwitchArea: null } : null));
    };

    const handleSelectReportCoLocatedArea = (areaName) => {
        if (!areaName) return;
        const tier = formPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setFormArea(areaName);
        setFormAreaError('');
        setFormMapLabel(buildProximityPinLabel(areaName, tier, isEn));
        if (tier === 'nearby') {
            syncAutoSpecificField(
                formSpecificLoc,
                formAutoSpecificText,
                buildProximitySpecificPrefix(areaName, isEn),
                setFormSpecificLoc,
                setFormAutoSpecificText
            );
        }
        setFormPinProximity((prev) => (prev ? { ...prev, nearestArea: areaName, suggestedSwitchArea: null } : null));
    };

    const handleReportResetToAutoPin = () => {
        const pin = getAreaMapPin(formMainLoc, formArea);
        if (!pin) return;
        setFormMapResort(pin.resort);
        setFormMapX(pin.x);
        setFormMapY(pin.y);
        setFormMapLabel(pin.label || formArea);
        setFormPinSource('auto');
        setFormPinProximity(null);
        syncAutoSpecificField(formSpecificLoc, formAutoSpecificText, '', setFormSpecificLoc, setFormAutoSpecificText);
    };

    const handleReportClearPin = () => {
        setFormMapResort(null);
        setFormMapX(null);
        setFormMapY(null);
        setFormMapLabel('');
        setFormPinSource(null);
        setFormPinProximity(null);
        syncAutoSpecificField(formSpecificLoc, formAutoSpecificText, '', setFormSpecificLoc, setFormAutoSpecificText);
    };

    const handleOpenCreateIssueFromMap = ({ resort, x, y, label }) => {
        const targetMain = (resort === 'TPI' || resort === 'TBR') ? resort : formMainLoc;
        setFormArea('');
        setFormAreaOrigin(null);
        setFormSpecificLoc('');
        setFormAutoSpecificText('');
        setFormAreaError('');
        const outcome = resolveManualPinOutcome({
            resort: targetMain,
            x,
            y,
            explicitLabel: label || '',
            currentArea: '',
            currentAreaOrigin: null,
        });
        setFormMapResort(targetMain);
        setFormMapX(x);
        setFormMapY(y);
        setFormPinSource('manual');
        if (resort === 'TPI' || resort === 'TBR') {
            setFormMainLoc(resort);
        }
        setFormArea(outcome.nextArea || '');
        setFormAreaOrigin(outcome.nextAreaOrigin);
        setFormMapLabel(outcome.nextMapLabel);
        const nextSpec = resolveCustomExplicitSpecific(targetMain, label || '', outcome);
        setFormSpecificLoc(nextSpec);
        setFormAutoSpecificText(nextSpec);
        setFormPinProximity(outcome.nextProximity);
        setShowReportModal(true);
    };

    // --- Mobile & Offline Outbox State ---
    const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const [outboxCount, setOutboxCount] = useState(0);
    const [outboxTickets, setOutboxTickets] = useState([]);
    const [showOutboxModal, setShowOutboxModal] = useState(false);
    const [isSyncingOutbox, setIsSyncingOutbox] = useState(false);
    const [startInProgress, setStartInProgress] = useState(true);
    const [staffReporterName, setStaffReporterName] = useState('');
    const [staffReporterDept, setStaffReporterDept] = useState('');
    const [staffReporterPhone, setStaffReporterPhone] = useState('');
    const [staffSearchQuery, setStaffSearchQuery] = useState('');
    const [showStaffDropdown, setShowStaffDropdown] = useState(false);
    const staffDropdownRef = useRef(null);
    const [assignedWorkers, setAssignedWorkers] = useState([]);
    const [customWorkerInput, setCustomWorkerInput] = useState('');
    const [workerPickerQuery, setWorkerPickerQuery] = useState('');
    const [formEta, setFormEta] = useState('');

    // Dismiss staff autocomplete dropdown when clicking/tapping outside or pressing Escape
    useEffect(() => {
        if (!showStaffDropdown) return;
        const handleOutsidePointer = (e) => {
            if (staffDropdownRef.current && !staffDropdownRef.current.contains(e.target)) {
                setShowStaffDropdown(false);
            }
        };
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                setShowStaffDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleOutsidePointer);
        document.addEventListener('touchstart', handleOutsidePointer);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsidePointer);
            document.removeEventListener('touchstart', handleOutsidePointer);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showStaffDropdown]);

    // Reset worker quick-search whenever switching or closing worker-assignment modals
    useEffect(() => {
        setWorkerPickerQuery('');
    }, [showReportModal, showResolveModal, showClaimModal, showProgressModal]);

    // Auto-select recording supervisor ONLY when Create Report modal opens in default In Progress mode
    const wasReportModalOpenRef = useRef(false);
    useEffect(() => {
        const justOpened = showReportModal && !wasReportModalOpenRef.current;
        wasReportModalOpenRef.current = showReportModal;
        if (justOpened && startInProgress && assignedWorkers.length === 0 && myName && myName !== 'Supervisor') {
            setAssignedWorkers([myName]);
        }
    }, [showReportModal, startInProgress, myName]);

    // Lookup maps: lowercase worker name -> formatted department label & normalized raw dept key
    const workerDeptByName = useMemo(() => {
        const map = new Map();
        (staffDirectory || []).forEach((u) => {
            if (u.name && u.department) {
                map.set(String(u.name).toLowerCase().trim(), formatDeptDisplay(u.department));
            }
        });
        return map;
    }, [staffDirectory, isEn]);

    const workerRawDeptByName = useMemo(() => {
        const map = new Map();
        (staffDirectory || []).forEach((u) => {
            if (u.name && u.department) {
                map.set(String(u.name).toLowerCase().trim(), normalizeDepartment(u.department).toLowerCase());
            }
        });
        return map;
    }, [staffDirectory]);

    const filterWorkerListByQuery = (chips, query) => {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return chips;
        return chips.filter((workerName) => {
            const nameLower = String(workerName).toLowerCase();
            const deptLower = String(workerDeptByName.get(nameLower) || '').toLowerCase();
            return nameLower.includes(q) || deptLower.includes(q);
        });
    };

    const isAllWorkersAdmin = Boolean(currentUser?.is_admin) || (myDept && myDept.toLowerCase() === 'admin');

    const renderWorkerChipsPicker = ({
        chips,
        selectedList,
        onToggle,
        primaryDepts = null,
        activeClass,
        inactiveClass = 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200',
        focusBorderClass = 'focus:border-amber-500',
        chipSizeClass = 'px-2.5 py-1 rounded-lg text-[11px]',
    }) => {
        const showSearch = chips.length > 8;
        const displayedChips = showSearch ? filterWorkerListByQuery(chips, workerPickerQuery) : chips;
        const basePrimary = Array.isArray(primaryDepts)
            ? primaryDepts
            : (hasOperationalDept ? [myDept] : []);
        const primaryDeptsSet = new Set(
            basePrimary.map((d) => normalizeDepartment(String(d || '')).toLowerCase()).filter(Boolean)
        );

        return (
            <div className="space-y-2">
                {showSearch && (
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={workerPickerQuery}
                            onChange={(e) => setWorkerPickerQuery(e.target.value)}
                            placeholder={isEn ? 'Search worker or department...' : 'Cari nama pekerja atau departemen...'}
                            className={`w-full text-xs bg-slate-900/90 border border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-white placeholder-slate-500 focus:outline-none ${focusBorderClass}`}
                        />
                        {workerPickerQuery && (
                            <button
                                type="button"
                                onClick={() => setWorkerPickerQuery('')}
                                aria-label={isEn ? 'Clear worker search' : 'Hapus pencarian pekerja'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                )}

                <div className={`flex flex-wrap gap-1.5 ${showSearch ? 'max-h-36 overflow-y-auto pr-1' : ''}`}>
                    {displayedChips.length > 0 ? (
                        displayedChips.map((workerName) => {
                            const keyLower = String(workerName).toLowerCase().trim();
                            const selected = selectedList.some((w) => String(w).toLowerCase().trim() === keyLower);
                            const rawWorkerDept = workerRawDeptByName.get(keyLower);
                            const isCrossDept = Boolean(rawWorkerDept && primaryDeptsSet.size > 0 && !primaryDeptsSet.has(rawWorkerDept));
                            const deptTag = (isAllWorkersAdmin || isCrossDept) ? workerDeptByName.get(keyLower) : null;
                            return (
                                <button
                                    type="button"
                                    key={workerName}
                                    onClick={() => onToggle(workerName)}
                                    className={`${chipSizeClass} font-semibold border flex items-center gap-1 transition-all cursor-pointer ${
                                        selected ? activeClass : inactiveClass
                                    }`}
                                >
                                    <span>{workerName}</span>
                                    {deptTag && (
                                        <span className={`text-[9px] font-medium ${selected ? 'text-white/80' : 'text-slate-500'}`}>
                                            · {deptTag}
                                        </span>
                                    )}
                                    {selected && <Check className="w-3 h-3 text-white shrink-0" />}
                                </button>
                            );
                        })
                    ) : (
                        <p className="text-[11px] text-slate-400 py-1">
                            {isEn
                                ? `No workers match "${workerPickerQuery}".`
                                : `Tidak ada pekerja yang cocok dengan "${workerPickerQuery}".`}
                        </p>
                    )}
                </div>
            </div>
        );
    };

    const renderAddCollaboratorInput = ({
        value,
        setValue,
        selectedList,
        onAddName,
        focusBorderClass = 'focus:border-amber-500',
        placeholder,
    }) => {
        const trimmed = String(value || '').trim();
        const q = trimmed.toLowerCase();
        const selectedSet = new Set((selectedList || []).map((w) => String(w).toLowerCase().trim()));

        const matches = [];
        if (q.length > 0) {
            const seenNames = new Set();
            for (const u of (staffDirectory || [])) {
                if (!u.name) continue;
                const nameLower = String(u.name).toLowerCase().trim();
                if (!nameLower || selectedSet.has(nameLower) || seenNames.has(nameLower)) continue;
                const deptStr = String(u.department || '').toLowerCase();
                const deptDispStr = String(u.department ? formatDeptDisplay(u.department) : '').toLowerCase();
                const subdivStr = String(u.subdivision || '').toLowerCase();
                if (nameLower.includes(q) || deptStr.includes(q) || deptDispStr.includes(q) || subdivStr.includes(q)) {
                    seenNames.add(nameLower);
                    matches.push(u);
                    if (matches.length >= 8) break;
                }
            }
        }

        const commitAdd = (rawName) => {
            const clean = String(rawName || '').trim();
            if (!clean) return;
            const cleanLower = clean.toLowerCase();
            const dirMatch = (staffDirectory || []).find((u) => u.name && String(u.name).toLowerCase().trim() === cleanLower);
            const canonicalName = dirMatch ? String(dirMatch.name).trim() : clean;
            onAddName(canonicalName);
            setValue('');
        };

        return (
            <div className="relative pt-1 space-y-1.5">
                <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const exactMatch = matches.find((u) => String(u.name).toLowerCase().trim() === q);
                                    commitAdd(exactMatch ? exactMatch.name : value);
                                } else if (e.key === 'Escape' && value) {
                                    e.preventDefault();
                                    setValue('');
                                }
                            }}
                            placeholder={placeholder || (isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...')}
                            className={`w-full text-xs bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-7 py-1.5 text-white placeholder-slate-500 focus:outline-none ${focusBorderClass}`}
                        />
                        {value && (
                            <button
                                type="button"
                                onClick={() => setValue('')}
                                aria-label={isEn ? 'Clear search' : 'Hapus pencarian'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => commitAdd(value)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200 transition-colors cursor-pointer shrink-0"
                    >
                        {isEn ? '+ Add' : '+ Tambah'}
                    </button>
                </div>

                {q.length > 0 && matches.length > 0 && (
                    <div className="rounded-xl border border-slate-700 bg-slate-900/95 shadow-xl max-h-44 overflow-y-auto divide-y divide-slate-800/80">
                        {matches.map((u) => (
                            <button
                                type="button"
                                key={`collab-${u.id || u.name}`}
                                onClick={() => commitAdd(u.name)}
                                className="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-slate-800/90 transition-colors cursor-pointer"
                            >
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-xs font-semibold text-white truncate">{u.name}</span>
                                    {u.department && (
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 shrink-0">
                                            {formatDeptDisplay(u.department)}
                                            {u.subdivision ? ` · ${u.subdivision}` : ''}
                                        </span>
                                    )}
                                </div>
                                <span className="text-[10.5px] font-bold text-amber-400 shrink-0">
                                    {isEn ? '+ Add' : '+ Pilih'}
                                </span>
                            </button>
                        ))}
                    </div>
                )}

                {q.length > 0 && matches.length === 0 && (
                    <p className="text-[10px] text-slate-400 px-0.5">
                        {isEn
                            ? 'Not in staff directory — click "+ Add" to add as custom collaborator.'
                            : 'Tidak ada di direktori staf — klik "+ Tambah" untuk tambah manual.'}
                    </p>
                )}
            </div>
        );
    };

    // Coworkers in the recording leader's department for assigning (strictly active, approved DB users; Admin can select ALL active workers)
    const myDeptTeammates = useMemo(() => {
        const set = new Set();
        const list = [];
        const myDeptNorm = myDept ? normalizeDepartment(myDept).toLowerCase() : '';

        // 1. Current user always included first
        if (myName && myName !== 'Supervisor') {
            set.add(myName.toLowerCase().trim());
            list.push(myName);
        }

        // 2. Active teammates from staffDirectory (all active staff for Admin; same department for non-Admin)
        (staffDirectory || []).forEach(u => {
            const name = u.name;
            if (!name) return;
            const uDeptNorm = u.department ? normalizeDepartment(u.department).toLowerCase() : '';
            const matches = isAllWorkersAdmin
                || (uDeptNorm && myDeptNorm && uDeptNorm === myDeptNorm);
            const key = name.toLowerCase().trim();
            if (matches && key && !set.has(key)) {
                set.add(key);
                list.push(name);
            }
        });

        if (list.length === 0 && myName) {
            list.push(myName);
        }

        return list;
    }, [staffDirectory, myDept, myName, isAllWorkersAdmin]);

    // Toggle multi-select worker (case-insensitive to match chip selection check)
    const toggleAssignedWorker = (name) => {
        const key = String(name || '').toLowerCase().trim();
        if (!key) return;
        setAssignedWorkers(prev => {
            const exists = prev.some((n) => String(n).toLowerCase().trim() === key);
            if (exists) {
                return prev.filter((n) => String(n).toLowerCase().trim() !== key);
            }
            return [...prev, String(name).trim()];
        });
    };

    // Add custom worker name
    const handleAddCustomWorker = () => {
        const trimmed = customWorkerInput.trim();
        const key = trimmed.toLowerCase();
        if (trimmed && !assignedWorkers.some((n) => String(n).toLowerCase().trim() === key)) {
            setAssignedWorkers(prev => [...prev, trimmed]);
            setCustomWorkerInput('');
        }
    };

    // Filter staff suggestions by name, department, or phone
    const filteredStaff = useMemo(() => {
        const query = staffSearchQuery.trim().toLowerCase();
        if (!query) return staffSuggestions.slice(0, 10);
        return staffSuggestions.filter(s =>
            s.name.toLowerCase().includes(query) ||
            (s.department && s.department.toLowerCase().includes(query)) ||
            (s.phone && s.phone.includes(query))
        ).slice(0, 15);
    }, [staffSuggestions, staffSearchQuery]);

    const handleSelectStaff = (staff) => {
        setStaffReporterName(staff.name);
        setStaffSearchQuery(staff.name);
        setStaffReporterDept(staff.department || '');
        if (staff.phone) {
            setStaffReporterPhone(staff.phone);
        }
        setShowStaffDropdown(false);
    };

    // Keep a live ref to showOutboxModal so background auto-sync listeners never read a stale closure
    const showOutboxModalRef = useRef(showOutboxModal);
    useEffect(() => {
        showOutboxModalRef.current = showOutboxModal;
    }, [showOutboxModal]);

    // Fetch outbox tickets & status
    const refreshOutbox = async () => {
        try {
            const count = await getOutboxCount();
            setOutboxCount(count);
            if (showOutboxModalRef.current) {
                const tickets = await getOutboxTickets();
                setOutboxTickets(tickets);
            }
        } catch (err) {
            console.error('[Index] Error fetching outbox count:', err);
        }
    };

    useEffect(() => {
        refreshOutbox();

        const cleanupAutoSync = registerOutboxAutoSync(({ isOnline: online, outboxCount: count }) => {
            setIsOnline(online);
            setOutboxCount(count);
        });

        const handleOutboxUpdate = (e) => {
            if (e.detail?.count !== undefined) {
                setOutboxCount(e.detail.count);
                if (showOutboxModalRef.current) {
                    getOutboxTickets()
                        .then((tickets) => setOutboxTickets(tickets))
                        .catch((err) => console.error('[Index] Error refreshing outbox list:', err));
                }
            } else {
                refreshOutbox();
            }
        };

        const handleOutboxSynced = () => {
            refreshOutbox();
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
        };

        window.addEventListener('telunas:outbox-updated', handleOutboxUpdate);
        window.addEventListener('telunas:outbox-synced', handleOutboxSynced);

        return () => {
            cleanupAutoSync();
            window.removeEventListener('telunas:outbox-updated', handleOutboxUpdate);
            window.removeEventListener('telunas:outbox-synced', handleOutboxSynced);
        };
    }, []);

    // Silent self-healing reconciliation when SQL has unsynced changes for Google Sheets
    const autoSyncAttemptedRef = useRef(false);
    useEffect(() => {
        if (!needsAutoReconcile || !isOnline) {
            autoSyncAttemptedRef.current = false;
            return;
        }
        if (autoSyncAttemptedRef.current) return;
        autoSyncAttemptedRef.current = true;

        axios
            .post('/lapangan/auto-sync')
            .then((res) => {
                const data = res?.data;
                if (data?.remaining > 0) {
                    autoSyncAttemptedRef.current = false;
                } else if (data?.synced > 0) {
                    router.reload({ only: ['needsAutoReconcile'], preserveScroll: true, preserveState: true });
                }
            })
            .catch((err) => {
                console.warn('[AutoSyncSheets] Background reconcile deferred:', err);
            });
    }, [needsAutoReconcile, isOnline]);

    // Manual Outbox Sync
    const handleManualSync = async () => {
        if (!navigator.onLine) {
            alert(isEn
                ? 'Your device is currently offline (not connected to internet/Wi-Fi). Please connect to the internet first.'
                : 'Perangkat Anda saat ini masih offline (belum terhubung ke internet/Wi-Fi). Silakan hubungkan internet terlebih dahulu.');
            return;
        }

        setIsSyncingOutbox(true);
        setActionBuffer({
            target: 'outbox',
            phase: 'working',
            title: isEn ? 'Syncing offline queue...' : 'Menyinkronkan antrean offline...',
            detail: isEn ? 'Preparing queued reports for upload' : 'Menyiapkan laporan tertunda untuk diunggah',
            progress: 10,
            accent: 'sky',
        });
        let didFinishWithBuffer = false;
        try {
            const result = await syncAllOutboxTickets((current, total, ticket) => {
                const pct = total > 0 ? Math.min(94, Math.max(15, Math.round((current / total) * 90))) : 50;
                setActionBuffer({
                    target: 'outbox',
                    phase: 'working',
                    title: isEn ? `Uploading ticket ${current} of ${total}...` : `Mengunggah tiket ${current} dari ${total}...`,
                    detail: ticket?.title || '',
                    progress: pct,
                    accent: 'sky',
                });
            }, { includeValidationFailed: true });
            await refreshOutbox();
            const tickets = await getOutboxTickets();
            setOutboxTickets(tickets);

            if (result.synced > 0 && result.failed === 0) {
                didFinishWithBuffer = true;
                finishActionBuffer({
                    target: 'outbox',
                    title: isEn ? 'Queue Synced!' : 'Antrean Tersinkron!',
                    detail: isEn ? `${result.synced} report(s) uploaded to server & Sheets` : `${result.synced} laporan diunggah ke server & Sheets`,
                    busySetter: setIsSyncingOutbox,
                    onDone: () => {
                        router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
                        showNotice('success', isEn
                            ? `Successfully synced ${result.synced} report(s) to the server & Google Sheets!`
                            : `Berhasil menyinkronkan ${result.synced} laporan ke server & Google Sheets!`);
                        if (tickets.length === 0) {
                            setShowOutboxModal(false);
                        }
                    },
                });
            } else {
                clearActionBuffer();
                if (result.synced > 0) {
                    router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
                    showNotice('success', isEn
                        ? `Synced ${result.synced} report(s). ${result.failed} failed — please retry.`
                        : `Tersinkron ${result.synced} laporan. ${result.failed} gagal — silakan coba lagi.`);
                } else if (result.failed > 0) {
                    showNotice('error', isEn
                        ? `${result.failed} report(s) failed to send. Please check your connection and try again.`
                        : `Ada ${result.failed} laporan yang gagal terkirim. Silakan periksa koneksi dan coba lagi.`);
                }
            }
        } catch (err) {
            console.error('[Index] Manual sync error:', err);
            clearActionBuffer();
            showNotice('error', isEn ? `Failed to sync queue: ${err.message}` : `Gagal menyinkronkan antrean: ${err.message}`);
        } finally {
            if (!didFinishWithBuffer) {
                setIsSyncingOutbox(false);
            }
        }
    };

    // Delete single outbox item
    const handleDeleteOutboxItem = async (id) => {
        if (!confirm(isEn
            ? 'Are you sure you want to delete this draft report from your device queue?'
            : 'Apakah Anda yakin ingin menghapus draf laporan ini dari antrean HP?')) {
            return;
        }
        try {
            await removeOutboxTicket(id);
            const tickets = await getOutboxTickets();
            setOutboxTickets(tickets);
            setOutboxCount(tickets.length);
        } catch (err) {
            console.error('[Index] Error deleting outbox item:', err);
            alert(isEn ? `Failed to delete draft: ${err.message}` : `Gagal menghapus draf: ${err.message}`);
        }
    };

    // --- Workflow Action Form States ---
    const [resolveNote, setResolveNote] = useState('');
    const [resolveImage, setResolveImage] = useState(null);
    const [resolveImagePreview, setResolveImagePreview] = useState(null);
    const [resolveWorkers, setResolveWorkers] = useState([]);
    const [resolveCustomWorker, setResolveCustomWorker] = useState('');

    const [claimWorkers, setClaimWorkers] = useState([]);
    const [claimCustomWorker, setClaimCustomWorker] = useState('');
    const [claimNote, setClaimNote] = useState('');
    const [claimEta, setClaimEta] = useState('');
    const [claimNotifyReporter, setClaimNotifyReporter] = useState(true);

    const [progressComment, setProgressComment] = useState('');
    const [progressWorkers, setProgressWorkers] = useState([]);
    const [progressCustomWorker, setProgressCustomWorker] = useState('');
    const [progressEta, setProgressEta] = useState('');
    const [progressNotifyReporter, setProgressNotifyReporter] = useState(true);

    const [pendingReason, setPendingReason] = useState('');
    const [pendingEta, setPendingEta] = useState('');

    const [transferTargetDept, setTransferTargetDept] = useState('');
    const [transferReason, setTransferReason] = useState('');
    const [retryingNotificationId, setRetryingNotificationId] = useState(null);

    // Safe preview URL helper & unmount cleanup to avoid blob URL memory leaks on mobile
    const formImagePreviewRef = useRef(null);
    const resolveImagePreviewRef = useRef(null);

    const revokeBlobUrl = (url) => {
        if (typeof url === 'string' && url.startsWith('blob:')) {
            try {
                URL.revokeObjectURL(url);
            } catch {
                // Ignore if already revoked
            }
        }
    };

    const setFormPreviewSafely = (nextUrl) => {
        if (formImagePreviewRef.current && formImagePreviewRef.current !== nextUrl) {
            revokeBlobUrl(formImagePreviewRef.current);
        }
        formImagePreviewRef.current = nextUrl;
        setFormImagePreview(nextUrl);
    };

    const setResolvePreviewSafely = (nextUrl) => {
        if (resolveImagePreviewRef.current && resolveImagePreviewRef.current !== nextUrl) {
            revokeBlobUrl(resolveImagePreviewRef.current);
        }
        resolveImagePreviewRef.current = nextUrl;
        setResolveImagePreview(nextUrl);
    };

    useEffect(() => {
        return () => {
            revokeBlobUrl(formImagePreviewRef.current);
            revokeBlobUrl(resolveImagePreviewRef.current);
        };
    }, []);

    // Centralize full reset of report form & map pin state
    const resetReportForm = () => {
        setFormArea('');
        setFormAreaOrigin(null);
        setFormSpecificLoc('');
        setFormAutoSpecificText('');
        setFormPinProximity(null);
        setFormAreaError('');
        setFormTitle('');
        setFormDescription('');
        setFormMapResort(null);
        setFormMapX(null);
        setFormMapY(null);
        setFormMapLabel('');
        setFormPinSource(null);
        setFormImage(null);
        setFormPreviewSafely(null);
        setStaffReporterName('');
        setStaffReporterDept('');
        setStaffReporterPhone('');
        setStaffSearchQuery('');
        setFormTargetDept('');
        setAssignedWorkers([]);
        setCustomWorkerInput('');
        setFormEta('');
        setStartInProgress(false);
        setShowStaffDropdown(false);
    };

    const isMyReportedIssue = (item) => {
        if (!item || !currentUser) return false;
        if (item.reporter_user_id && currentUser.id) {
            return Number(item.reporter_user_id) === Number(currentUser.id);
        }
        const ticketRep = String(item.reporter_name || '').trim().toLowerCase();
        const userStaff = String(currentUser.staff_name || '').trim().toLowerCase();
        const userName = String(currentUser.name || '').trim().toLowerCase();
        return Boolean(ticketRep && ((userStaff && ticketRep === userStaff) || (userName && ticketRep === userName)));
    };

    const formatEditCountdown = (totalSeconds) => {
        const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
        const mins = Math.floor(safe / 60);
        const secs = safe % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const getEditEligibility = (issue, referenceNowMs = editNowMs) => {
        if (!issue) {
            return {
                allowed: false,
                remainingEdits: 0,
                remainingMinutes: 0,
                remainingSeconds: 0,
                expired: false,
                isUrgent: false,
                isCritical: false,
            };
        }
        const maxEdits = Number(issue.max_edits || 2);
        const usedEdits = Number(issue.edit_count || 0);
        const remainingEdits = Math.max(0, maxEdits - usedEdits);
        const expiresMs = issue.edit_window_expires_at ? Date.parse(issue.edit_window_expires_at) : null;
        const hasExpires = expiresMs !== null && Number.isFinite(expiresMs);
        const diffMs = hasExpires ? (expiresMs - referenceNowMs) : 0;
        const remainingSeconds = hasExpires ? Math.max(0, Math.ceil(diffMs / 1000)) : 0;
        const remainingMinutes = hasExpires ? Math.max(0, Math.ceil(diffMs / 60000)) : 0;
        const expired = hasExpires && referenceNowMs > expiresMs;
        const allowed = Boolean(issue.can_edit_report)
            && issue.status === 'open'
            && remainingEdits > 0
            && !expired;
        return {
            allowed,
            remainingEdits,
            remainingMinutes,
            remainingSeconds,
            expired,
            isUrgent: remainingSeconds > 0 && remainingSeconds <= 300,
            isCritical: remainingSeconds > 0 && remainingSeconds <= 60,
        };
    };

    const [editAreaOrigin, setEditAreaOrigin] = useState(null); // 'dropdown' | 'map' | null
    const [editAutoSpecificText, setEditAutoSpecificText] = useState('');
    const [editPinProximity, setEditPinProximity] = useState(null);
    const editSpecificInputRef = useRef(null);

    const handleEditMainLocChange = (nextMain) => {
        setEditMainLoc(nextMain);
        setEditAreaOrigin(null);
        setEditPinProximity(null);
        syncAutoSpecificField(editSpecificLoc, editAutoSpecificText, '', setEditSpecificLoc, setEditAutoSpecificText);
        if (editPinSource === 'auto' || (editMapResort && nextMain !== editMapResort)) {
            setEditMapResort(null);
            setEditMapX(null);
            setEditMapY(null);
            setEditMapLabel('');
            setEditPinSource(null);
        }
    };

    const handleEditAreaChange = (areaName) => {
        setEditArea(areaName);
        setEditAreaOrigin(areaName ? 'dropdown' : null);
        setEditPinProximity(null);
        syncAutoSpecificField(editSpecificLoc, editAutoSpecificText, '', setEditSpecificLoc, setEditAutoSpecificText);
        const pin = areaName ? getAreaMapPin(editMainLoc, areaName) : null;
        if (pin) {
            setEditMapResort(pin.resort);
            setEditMapX(pin.x);
            setEditMapY(pin.y);
            setEditMapLabel(pin.label || areaName);
            setEditPinSource('auto');
        } else if (editPinSource === 'auto') {
            setEditMapResort(null);
            setEditMapX(null);
            setEditMapY(null);
            setEditMapLabel('');
            setEditPinSource(null);
        } else if (!areaName && editPinSource === 'manual') {
            setEditMapLabel(buildProximityPinLabel(null, 'far', isEn));
        }
    };

    const handleEditMapClick = ({ resort, x, y }) => {
        const targetResort = resort === 'TPI' || resort === 'TBR' ? resort : editMainLoc;
        const outcome = resolveManualPinOutcome({
            resort: targetResort,
            x,
            y,
            currentArea: editArea,
            currentAreaOrigin: editAreaOrigin,
        });

        setEditMapResort(targetResort);
        setEditMapX(x);
        setEditMapY(y);
        setEditPinSource('manual');
        if (outcome.nextMain && outcome.nextMain !== editMainLoc) {
            setEditMainLoc(outcome.nextMain);
        }
        if (outcome.nextArea !== editArea) {
            setEditArea(outcome.nextArea || '');
        }
        setEditAreaOrigin(outcome.nextAreaOrigin);
        if (outcome.clearAreaError) {
            setEditAreaError('');
        }
        setEditMapLabel(outcome.nextMapLabel);
        syncAutoSpecificField(
            editSpecificLoc,
            editAutoSpecificText,
            outcome.nextAutoSpecific,
            setEditSpecificLoc,
            setEditAutoSpecificText
        );
        setEditPinProximity(outcome.nextProximity);
    };

    const handleAcceptEditSuggestedArea = () => {
        const targetArea = editPinProximity?.suggestedSwitchArea;
        if (!targetArea) return;
        const tier = editPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setEditArea(targetArea);
        setEditAreaOrigin('map');
        setEditAreaError('');
        setEditMapLabel(buildProximityPinLabel(targetArea, tier, isEn));
        syncAutoSpecificField(
            editSpecificLoc,
            editAutoSpecificText,
            tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '',
            setEditSpecificLoc,
            setEditAutoSpecificText
        );
        setEditPinProximity((prev) => (prev ? { ...prev, nearestArea: targetArea, suggestedSwitchArea: null } : null));
    };

    const handleSelectEditCoLocatedArea = (areaName) => {
        if (!areaName) return;
        const tier = editPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setEditArea(areaName);
        setEditAreaError('');
        setEditMapLabel(buildProximityPinLabel(areaName, tier, isEn));
        if (tier === 'nearby') {
            syncAutoSpecificField(
                editSpecificLoc,
                editAutoSpecificText,
                buildProximitySpecificPrefix(areaName, isEn),
                setEditSpecificLoc,
                setEditAutoSpecificText
            );
        }
        setEditPinProximity((prev) => (prev ? { ...prev, nearestArea: areaName, suggestedSwitchArea: null } : null));
    };

    const handleEditResetToAutoPin = () => {
        const pin = getAreaMapPin(editMainLoc, editArea);
        if (!pin) return;
        setEditMapResort(pin.resort);
        setEditMapX(pin.x);
        setEditMapY(pin.y);
        setEditMapLabel(pin.label || editArea);
        setEditPinSource('auto');
        setEditPinProximity(null);
        syncAutoSpecificField(editSpecificLoc, editAutoSpecificText, '', setEditSpecificLoc, setEditAutoSpecificText);
    };

    const handleEditClearPin = () => {
        setEditMapResort(null);
        setEditMapX(null);
        setEditMapY(null);
        setEditMapLabel('');
        setEditPinSource(null);
        setEditPinProximity(null);
        syncAutoSpecificField(editSpecificLoc, editAutoSpecificText, '', setEditSpecificLoc, setEditAutoSpecificText);
    };

    const openEditModal = (issue) => {
        if (!issue) return;
        const locParts = parseStructuredLocation(issue.location);
        setEditMainLoc(locParts.main);
        setEditArea(locParts.area);
        setEditAreaOrigin(locParts.area ? 'dropdown' : null);
        setEditSpecificLoc(locParts.specific);
        setEditAutoSpecificText('');
        setEditPinProximity(null);
        setEditAreaError('');
        setEditDescription(issue.description || '');
        setEditImage(null);
        setEditImagePreview(issue.image_url || null);
        setEditRemoveImage(false);
        setEditMapResort(issue.map_resort || null);
        setEditMapX(issue.map_x ?? null);
        setEditMapY(issue.map_y ?? null);
        setEditMapLabel(issue.map_label || '');
        setEditPinSource(issue.map_resort ? 'manual' : null);
        setShowEditModal(issue);
    };

    const handleEditSubmit = async (e) => {
        e.preventDefault();
        if (!showEditModal || isSubmitting) return;

        const matchedEditArea = findMatchingAreaOption(editMainLoc, editArea);
        if (!matchedEditArea) {
            setEditAreaError(
                isEn
                    ? 'Please choose a valid Area from the dropdown list.'
                    : 'Mohon pilih Area yang valid dari daftar saran yang tersedia.'
            );
            editAreaInputRef.current?.focus();
            return;
        }
        setEditAreaError('');

        const nextLocation = composeLocationString(editMainLoc, matchedEditArea, editSpecificLoc);

        setIsSubmitting(true);
        try {
            let compressed = null;
            if (editImage) {
                try {
                    compressed = await compressImage(editImage);
                } catch (cErr) {
                    console.warn('[EditSubmit] Compression fallback to raw file:', cErr);
                }
            }

            const data = new FormData();
            data.append('location', nextLocation);
            data.append('description', editDescription);
            if (editRemoveImage) {
                data.append('remove_image', '1');
            }
            if (compressed?.file) {
                data.append('image', compressed.file);
            } else if (editImage) {
                data.append('image', editImage);
            }
            data.append('map_resort', editMapResort || '');
            data.append('map_x', editMapX !== null && editMapX !== undefined ? String(editMapX) : '');
            data.append('map_y', editMapY !== null && editMapY !== undefined ? String(editMapY) : '');
            data.append('map_label', editMapLabel || '');

            const tokenMeta = typeof document !== 'undefined' ? document.querySelector('meta[name="csrf-token"]') : null;
            const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

            const res = await axios.post(`/lapangan/issues/${showEditModal.id}/edit`, data, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                },
                timeout: 45000,
            });

            const updatedIssue = res?.data?.issue;
            if (updatedIssue && selectedDetailIssue && Number(selectedDetailIssue.id) === Number(updatedIssue.id)) {
                setSelectedDetailIssue((prev) => ({ ...prev, ...updatedIssue }));
            }

            setShowEditModal(null);
            setEditImage(null);
            setEditImagePreview(null);
            showNotice('success', res?.data?.message || (isEn ? 'Report updated successfully.' : 'Laporan berhasil diperbarui.'));
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
        } catch (err) {
            const errs = err?.response?.data?.errors;
            const firstErr = errs ? Object.values(errs).flat()[0] : null;
            showNotice('error', firstErr || err?.response?.data?.message || err.message || (isEn ? 'Failed to update report.' : 'Gagal memperbarui laporan.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    // Build shared Inertia visit callbacks that always clear busy & buffering state on finish/cancel/network errors
    const makeSafeInertiaHandlers = ({
        onSuccess,
        onError,
        defaultErrorMsg,
        busySetter = setIsSubmitting,
        bufferTarget = null,
        doneTitle = null,
        doneDetail = '',
        onProgress = null,
    }) => {
        let handled = false;
        let waitingFinishBuffer = false;
        return {
            preserveScroll: true,
            ...(onProgress ? { onProgress } : {}),
            onSuccess: (...args) => {
                handled = true;
                if (bufferTarget) {
                    waitingFinishBuffer = true;
                    finishActionBuffer({
                        target: bufferTarget,
                        title: doneTitle || (isEn ? 'Saved!' : 'Tersimpan!'),
                        detail: doneDetail,
                        busySetter,
                        onDone: () => onSuccess?.(...args),
                    });
                } else {
                    busySetter(false);
                    onSuccess?.(...args);
                }
            },
            onError: (errors) => {
                handled = true;
                clearActionBuffer();
                busySetter(false);
                if (onError) {
                    onError(errors);
                } else {
                    showNotice('error', extractErrorMsg(errors, defaultErrorMsg));
                }
            },
            onCancel: () => {
                handled = true;
                clearActionBuffer();
                busySetter(false);
            },
            onFinish: () => {
                if (!waitingFinishBuffer) {
                    busySetter(false);
                }
                if (!handled) {
                    clearActionBuffer();
                    showNotice('error', isEn
                        ? 'Connection lost or server error occurred. Please try again.'
                        : 'Koneksi terputus atau terjadi gangguan server. Silakan coba lagi.');
                }
            },
        };
    };

    // Handle Report Image selection
    const handleImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setFormImage(file);
            setFormPreviewSafely(URL.createObjectURL(file));
        }
    };

    // Handle Resolve Image selection
    const handleResolveImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setResolveImage(file);
            setResolvePreviewSafely(URL.createObjectURL(file));
        }
    };

    // Submit Report (Reporter-Driven Open Workflow with Client-Side Compression & Offline Support)
    const handleReportSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        if (!formTargetDept) {
            alert(isEn ? 'Please select the assigned department for this issue.' : 'Mohon pilih departemen ditugaskan untuk isu ini.');
            return;
        }

        const matchedArea = findMatchingAreaOption(formMainLoc, formArea);
        if (!matchedArea) {
            setFormAreaError(
                isEn
                    ? 'Please choose a valid Area from the dropdown list.'
                    : 'Mohon pilih Area yang valid dari daftar saran yang tersedia.'
            );
            formAreaInputRef.current?.focus();
            return;
        }
        setFormAreaError('');

        if (!formTitle.trim()) {
            alert(isEn ? 'Please enter the issue title / problem found.' : 'Mohon isi judul / masalah yang ditemukan.');
            return;
        }

        const fullLocation = composeLocationString(formMainLoc, matchedArea, formSpecificLoc);

        const actualReporter = myName;
        const actualReporterDept = hasOperationalDept ? myDept : null;
        const targetDepts = [formTargetDept];

        const clientUuid = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
            ? crypto.randomUUID()
            : `report-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

        setIsSubmitting(true);
        let didFinishWithTimer = false;
        setActionBuffer({
            target: 'report',
            phase: 'working',
            title: formImage
                ? (isEn ? 'Compressing photo...' : 'Mengompres foto...')
                : (isEn ? 'Submitting report...' : 'Mengirim laporan...'),
            detail: formImage
                ? (isEn ? 'Optimizing image for fast upload' : 'Mengoptimalkan foto agar cepat diunggah')
                : (isEn ? 'Saving & notifying department' : 'Menyimpan & mengirim notifikasi'),
            progress: formImage ? 12 : null,
            accent: 'amber',
        });

        try {
            // Compress image client-side if attached
            let compressed = null;
            if (formImage) {
                try {
                    compressed = await compressImage(formImage);
                } catch (cErr) {
                    console.warn('[ReportSubmit] Compression fallback to raw file:', cErr);
                }
            }

            const outboxPayload = {
                client_uuid: clientUuid,
                title: formTitle.trim(),
                description: formDescription,
                location: fullLocation,
                target_departments: targetDepts,
                reporter_name: actualReporter,
                reporter_dept: actualReporterDept,
                reporter_phone: '',
                start_in_progress: false,
                assigned_workers: null,
                map_resort: formMapResort || null,
                map_x: formMapX ?? null,
                map_y: formMapY ?? null,
                map_label: formMapLabel || null,
                imageBlob: compressed?.blob || formImage || null,
                imageName: compressed?.file?.name || formImage?.name || 'offline_photo.jpg',
                imagePreview: compressed?.thumbnailDataUrl || null,
            };

            // Offline mode: store directly in IndexedDB outbox
            if (!navigator.onLine) {
                setActionBuffer({
                    target: 'report',
                    phase: 'working',
                    title: isEn ? 'Saving to offline queue...' : 'Menyimpan ke antrean offline...',
                    detail: isEn ? 'Storing report & photo safely on device' : 'Menyimpan laporan & foto aman di perangkat',
                    progress: 75,
                    accent: 'amber',
                });
                await addToOutbox(outboxPayload);
                didFinishWithTimer = true;
                finishActionBuffer({
                    target: 'report',
                    title: isEn ? 'Saved Offline!' : 'Tersimpan Offline!',
                    detail: isEn ? 'Will auto-upload once signal returns' : 'Otomatis terkirim saat sinyal kembali',
                    onDone: () => {
                        setShowReportModal(false);
                        resetReportForm();
                        refreshOutbox();
                        showNotice('success', isEn
                            ? 'Offline Mode: Report & photo safely saved on device! It will automatically upload once Wi-Fi / Starlink reconnects.'
                            : 'Mode Offline: Laporan & foto telah tersimpan aman di HP Anda! Otomatis terkirim saat sinyal Wi-Fi / Starlink kembali.');
                    },
                });
                return;
            }

            // Online mode: submit via Axios so network drops & HTTP status codes trigger exact fallbacks
            const data = new FormData();
            data.append('client_uuid', clientUuid);
            data.append('location', fullLocation);
            data.append('title', formTitle.trim());
            data.append('description', formDescription);
            targetDepts.forEach((d) => data.append('target_departments[]', d));
            if (compressed?.file) {
                data.append('image', compressed.file);
            } else if (formImage) {
                data.append('image', formImage);
            }
            if (formMapResort) {
                data.append('map_resort', formMapResort);
            }
            if (formMapX !== null && formMapX !== undefined) {
                data.append('map_x', String(formMapX));
            }
            if (formMapY !== null && formMapY !== undefined) {
                data.append('map_y', String(formMapY));
            }
            if (formMapLabel) {
                data.append('map_label', formMapLabel);
            }

            const tokenMeta = typeof document !== 'undefined' ? document.querySelector('meta[name="csrf-token"]') : null;
            const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

            setActionBuffer({
                target: 'report',
                phase: 'working',
                title: formImage
                    ? (isEn ? 'Uploading report & photo...' : 'Mengunggah laporan & foto...')
                    : (isEn ? 'Submitting report...' : 'Mengirim laporan...'),
                detail: isEn ? 'Sending data to server' : 'Mengirim data ke server',
                progress: formImage ? 20 : null,
                accent: 'amber',
            });

            await axios.post('/lapangan/issues', data, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                },
                timeout: 45000,
                onUploadProgress: (progressEvent) => {
                    if (!progressEvent.total) return;
                    const pct = Math.round((progressEvent.loaded / progressEvent.total) * 100);
                    const mapped = Math.min(92, Math.max(20, 20 + Math.round(pct * 0.72)));
                    setActionBuffer((prev) => {
                        if (!prev || prev.target !== 'report' || prev.phase !== 'working') return prev;
                        if (pct >= 100) {
                            return {
                                ...prev,
                                title: isEn ? 'Saving & syncing...' : 'Menyimpan & sinkronisasi...',
                                detail: isEn ? 'Updating dashboard & Google Sheets' : 'Memperbarui dashboard & Google Sheets',
                                progress: 96,
                            };
                        }
                        return {
                            ...prev,
                            title: `${isEn ? 'Uploading' : 'Mengunggah'} (${pct}%)...`,
                            detail: isEn ? 'Sending data to server' : 'Mengirim data ke server',
                            progress: mapped,
                        };
                    });
                },
            });

            didFinishWithTimer = true;
            finishActionBuffer({
                target: 'report',
                title: isEn ? 'Report Submitted!' : 'Laporan Terkirim!',
                detail: isEn ? 'Dashboard & team notified' : 'Dashboard & tim telah diberi notifikasi',
                onDone: () => {
                    setShowReportModal(false);
                    resetReportForm();
                    showNotice('success', isEn ? 'Report submitted successfully.' : 'Laporan berhasil dicatat.');
                    router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
                },
            });
        } catch (submitErr) {
            clearActionBuffer();
            console.error('[ReportSubmit] Submission error:', submitErr);
            const httpStatus = submitErr?.response?.status;

            // True network/timeout drop: safely queue in IndexedDB outbox with the exact same client_uuid
            if (!submitErr?.response || (typeof navigator !== 'undefined' && !navigator.onLine)) {
                try {
                    let fallbackCompressed = null;
                    if (formImage) {
                        try {
                            fallbackCompressed = await compressImage(formImage);
                        } catch {
                            // Keep raw file fallback
                        }
                    }
                    await addToOutbox({
                        client_uuid: clientUuid,
                        title: formTitle.trim(),
                        description: formDescription,
                        location: fullLocation,
                        target_departments: targetDepts,
                        reporter_name: actualReporter,
                        reporter_dept: actualReporterDept,
                        reporter_phone: '',
                        start_in_progress: false,
                        assigned_workers: null,
                        map_resort: formMapResort || null,
                        map_x: formMapX ?? null,
                        map_y: formMapY ?? null,
                        map_label: formMapLabel || null,
                        imageBlob: fallbackCompressed?.blob || formImage || null,
                        imageName: fallbackCompressed?.file?.name || formImage?.name || 'offline_photo.jpg',
                        imagePreview: fallbackCompressed?.thumbnailDataUrl || null,
                    });
                    alert(isEn
                        ? 'Connection dropped while sending. Your report has been queued offline on this device.'
                        : 'Koneksi terputus saat pengiriman. Laporan diamankan di antrean offline perangkat ini.');
                    setShowReportModal(false);
                    resetReportForm();
                    await refreshOutbox();
                } catch (saveErr) {
                    console.error('[ReportSubmit] Failed fallback to outbox:', saveErr);
                    showNotice('error', saveErr.message || (isEn ? 'Failed to queue report offline.' : 'Gagal menyimpan ke antrean offline.'));
                }
            } else if (httpStatus === 422) {
                const errs = submitErr.response?.data?.errors;
                const firstErr = errs ? Object.values(errs).flat()[0] : null;
                showNotice('error', firstErr || submitErr.response?.data?.message || (isEn ? 'Please check the form inputs.' : 'Periksa kembali data yang diinput.'));
            } else if (httpStatus === 413) {
                showNotice('error', isEn ? 'Photo file is too large (max 10 MB).' : 'Ukuran foto terlalu besar (maksimal 10 MB).');
            } else if (httpStatus === 419) {
                showNotice('error', isEn ? 'Session expired. Please refresh the page and try again.' : 'Sesi berakhir. Silakan muat ulang halaman lalu coba lagi.');
            } else {
                showNotice('error', submitErr.response?.data?.message || submitErr.message || (isEn ? 'Failed to submit report.' : 'Gagal mengirim laporan.'));
            }
        } finally {
            if (!didFinishWithTimer) {
                setIsSubmitting(false);
            }
        }
    };

    const toggleListWorker = (setter, name) => {
        const lower = String(name).toLowerCase().trim();
        setter((prev) => {
            const exists = prev.some((n) => String(n).toLowerCase().trim() === lower);
            return exists
                ? prev.filter((n) => String(n).toLowerCase().trim() !== lower)
                : [...prev, name];
        });
    };

    const addCustomListWorker = (inputVal, setInputVal, list, setList) => {
        const trimmed = inputVal.trim();
        if (!trimmed) return;
        const exists = list.some((w) => w.toLowerCase() === trimmed.toLowerCase());
        if (!exists) {
            setList((prev) => [...prev, trimmed]);
        }
        setInputVal('');
    };

    const extractErrorMsg = (errors, fallback) => {
        if (!errors) return fallback;
        if (typeof errors === 'string') return errors;
        const firstKey = Object.keys(errors)[0];
        if (firstKey && errors[firstKey]) {
            return Array.isArray(errors[firstKey]) ? errors[firstKey][0] : errors[firstKey];
        }
        return fallback;
    };

    // Open & Submit Claim / Start Working (or Resume Pending -> Progress) Modal
    const openClaimModal = (issue) => {
        if (!issue) return;
        const existingActive = Array.isArray(issue.active_workers) && issue.active_workers.length > 0
            ? issue.active_workers
            : (Array.isArray(issue.initial_workers) && issue.initial_workers.length > 0
                ? issue.initial_workers
                : (issue.claimed_by_name ? issue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean) : []));
        const defaultWorkers = existingActive.length > 0
            ? existingActive
            : (!currentUser?.is_admin && (currentUser?.staff_name || currentUser?.name) ? [currentUser.staff_name || currentUser.name] : []);
        setClaimWorkers(defaultWorkers);
        setClaimCustomWorker('');
        setClaimNote('');
        setClaimEta('');
        setClaimNotifyReporter(true);
        setShowClaimModal(issue);
    };

    const handleClaimSubmit = (e) => {
        e.preventDefault();
        if (!showClaimModal || isSubmitting) return;
        if (claimWorkers.length === 0) {
            alert(isEn ? 'Select at least 1 assigned worker.' : 'Pilih minimal 1 pekerja yang ditugaskan.');
            return;
        }
        const isResuming = showClaimModal.status === 'pending';
        const notifyOnResume = claimNotifyReporter;
        setIsSubmitting(true);
        setActionBuffer({
            target: 'claim',
            phase: 'working',
            title: isResuming
                ? (isEn ? 'Resuming progress...' : 'Melanjutkan progress...')
                : (isEn ? 'Starting work...' : 'Memulai pengerjaan...'),
            detail: isEn ? 'Updating status & notifying reporter' : 'Memperbarui status & mengabari pelapor',
            progress: null,
            accent: isResuming ? 'sky' : 'amber',
        });
        router.post(`/lapangan/issues/${showClaimModal.id}/claim`, {
            workers: claimWorkers,
            note: claimNote.trim(),
            dept: hasOperationalDept ? myDept : (showClaimModal.target_departments?.[0] || ''),
            notify_reporter: isResuming ? notifyOnResume : true,
        }, makeSafeInertiaHandlers({
            bufferTarget: 'claim',
            doneTitle: isResuming
                ? (isEn ? 'Progress Resumed!' : 'Progress Dilanjutkan!')
                : (isEn ? 'Started Working!' : 'Mulai Dikerjakan!'),
            doneDetail: isEn ? 'Status updated & team notified' : 'Status diperbarui & tim diberi kabar',
            defaultErrorMsg: isResuming
                ? (isEn ? 'Failed to resume issue to In Progress. Please verify department permissions.' : 'Gagal melanjutkan isu ke tahap Progress. Pastikan hak akses departemen sesuai.')
                : (isEn ? 'Failed to claim issue. Please verify department permissions.' : 'Gagal mengambil pekerjaan. Pastikan hak akses departemen sesuai.'),
            onSuccess: () => {
                setShowClaimModal(null);
                setClaimWorkers([]);
                setClaimCustomWorker('');
                setClaimNote('');
                setClaimEta('');
                setClaimNotifyReporter(true);
                showNotice(
                    'success',
                    isResuming
                        ? (notifyOnResume
                            ? (isEn ? 'Issue resumed to In Progress & reporter notified via WA.' : 'Isu dilanjutkan ke tahap Progress & pelapor dikabari via WA.')
                            : (isEn ? 'Issue resumed to In Progress.' : 'Isu dilanjutkan ke tahap Progress.'))
                        : (isEn ? 'Issue marked as In Progress.' : 'Isu mulai dikerjakan (In Progress).')
                );
            },
        }));
    };

    const handleRetryReporterWa = async (issueId, notificationId) => {
        if (!issueId || !notificationId || retryingNotificationId) return;
        setRetryingNotificationId(notificationId);
        try {
            const res = await axios.post(`/lapangan/issues/${issueId}/notifications/${notificationId}/retry`);
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
            if (res.data?.success) {
                showNotice('success', res.data?.message || (isEn ? 'Reporter WhatsApp notification resent.' : 'Notifikasi WhatsApp pelapor berhasil dikirim ulang.'));
            } else {
                showNotice('warning', res.data?.message || (isEn ? 'Failed to resend WhatsApp notification.' : 'Gagal mengirim ulang pesan WhatsApp.'));
            }
        } catch (err) {
            const errMsg = err?.response?.data?.message || (isEn ? 'Failed to resend WhatsApp notification.' : 'Gagal mengirim ulang pesan WhatsApp.');
            showNotice('error', errMsg);
        } finally {
            setRetryingNotificationId(null);
        }
    };

    const renderReporterWaBadge = (entry, issue) => {
        const waStatus = entry?.wa_status || (entry?.notified_wa ? 'sent' : null);
        if (!waStatus) return null;

        const sentTimeLabel = entry?.wa_sent_at ? formatDateTimeId(entry.wa_sent_at) : '';
        const delayedTag = entry?.wa_was_delayed
            ? (isEn ? ' (delayed)' : ' (tertunda)')
            : '';

        if (waStatus === 'sent') {
            return (
                <span
                    className="text-[9.5px] text-emerald-400 font-semibold ml-auto inline-flex items-center gap-1"
                    title={sentTimeLabel ? `${isEn ? 'Sent at' : 'Terkirim pada'} ${sentTimeLabel}${delayedTag}` : ''}
                >
                    {isEn ? 'Reporter WA Sent ✓' : 'WA Pelapor Terkirim ✓'}
                    {entry?.wa_was_delayed && sentTimeLabel && (
                        <span className="opacity-80 font-normal">({sentTimeLabel})</span>
                    )}
                </span>
            );
        }

        const canRetry = Boolean(entry?.wa_notification_id) && canManageIssue(issue);
        const isRetrying = retryingNotificationId === entry?.wa_notification_id;

        if (waStatus === 'pending') {
            return (
                <span className="ml-auto inline-flex items-center gap-1.5 flex-wrap">
                    <span
                        className={`text-[9.5px] font-semibold inline-flex items-center gap-1 px-1.5 py-0.2 rounded border ${
                            isDark
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-amber-50 text-amber-700 border-amber-300'
                        }`}
                        title={isEn ? 'Queued for automatic delivery when WhatsApp reconnects' : 'Menunggu antrean kirim otomatis saat WhatsApp kembali aktif'}
                    >
                        {isEn ? 'Reporter WA Pending' : 'WA Pelapor Pending'}
                    </span>
                    {canRetry && (
                        <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => handleRetryReporterWa(issue.id, entry.wa_notification_id)}
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded border transition-colors cursor-pointer disabled:opacity-50 ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                                    : 'bg-white hover:bg-sky-50 text-sky-700 border-sky-300'
                            }`}
                        >
                            {isRetrying ? (isEn ? 'Sending...' : 'Mengirim...') : (isEn ? 'Retry' : 'Kirim Ulang')}
                        </button>
                    )}
                </span>
            );
        }

        if (waStatus === 'failed') {
            return (
                <span className="ml-auto inline-flex items-center gap-1.5 flex-wrap">
                    <span
                        className={`text-[9.5px] font-semibold inline-flex items-center gap-1 px-1.5 py-0.2 rounded border ${
                            isDark
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                : 'bg-rose-50 text-rose-700 border-rose-300'
                        }`}
                        title={entry?.wa_error || (isEn ? 'Failed to deliver WhatsApp message' : 'Gagal mengirim pesan WhatsApp')}
                    >
                        {isEn ? 'Reporter WA Failed' : 'WA Pelapor Gagal'}
                    </span>
                    {canRetry && (
                        <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => handleRetryReporterWa(issue.id, entry.wa_notification_id)}
                            className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded border transition cursor-pointer disabled:opacity-50 ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-rose-200 border-slate-700'
                                    : 'bg-white hover:bg-rose-50 text-rose-700 border-rose-300'
                            }`}
                        >
                            {isRetrying ? (isEn ? 'Sending...' : 'Mengirim...') : (isEn ? 'Retry' : 'Kirim Ulang')}
                        </button>
                    )}
                </span>
            );
        }

        return null;
    };

    // Open & Submit Progress Comment + Team Update Modal
    const openProgressModal = (issue) => {
        if (!issue) return;
        const currentActive = Array.isArray(issue.active_workers) && issue.active_workers.length > 0
            ? issue.active_workers
            : (Array.isArray(issue.initial_workers) && issue.initial_workers.length > 0
                ? issue.initial_workers
                : (issue.claimed_by_name ? issue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean) : []));
        setProgressWorkers(currentActive);
        setProgressCustomWorker('');
        setProgressComment('');
        setProgressEta('');
        setProgressNotifyReporter(true);
        setShowProgressModal(issue);
    };

    const handleProgressSubmit = (e) => {
        e.preventDefault();
        if (!showProgressModal || isSubmitting) return;
        if (progressWorkers.length === 0) {
            alert(isEn
                ? 'At least 1 active worker is required while status is In Progress.'
                : 'Minimal harus ada 1 pekerja aktif saat status In Progress.');
            return;
        }
        setIsSubmitting(true);
        setActionBuffer({
            target: 'progress',
            phase: 'working',
            title: isEn ? 'Saving progress update...' : 'Menyimpan update progress...',
            detail: isEn ? 'Updating team, timeline & notifications' : 'Memperbarui tim, linimasa & notifikasi',
            progress: null,
            accent: 'sky',
        });
        router.post(`/lapangan/issues/${showProgressModal.id}/progress`, {
            comment: progressComment.trim(),
            workers: progressWorkers,
            notify_reporter: progressNotifyReporter,
        }, makeSafeInertiaHandlers({
            bufferTarget: 'progress',
            doneTitle: isEn ? 'Progress Updated!' : 'Progress Diperbarui!',
            doneDetail: progressNotifyReporter
                ? (isEn ? 'Saved & WA update sent to reporter' : 'Tersimpan & info WA dikirim ke pelapor')
                : (isEn ? 'Timeline & team saved' : 'Linimasa & tim berhasil disimpan'),
            defaultErrorMsg: isEn ? 'Failed to save progress update.' : 'Gagal menyimpan update progress.',
            onSuccess: () => {
                setShowProgressModal(null);
                setProgressComment('');
                setProgressWorkers([]);
                setProgressCustomWorker('');
                setProgressEta('');
                showNotice('success', progressNotifyReporter
                    ? (isEn ? 'Progress & team saved, WA update sent to reporter.' : 'Progress & tim disimpan, info WA dikirim ke pelapor.')
                    : (isEn ? 'Progress & team updated successfully.' : 'Progress & tim berhasil diperbarui.')
                );
            },
        }));
    };

    // Open & Submit Pending Modal
    const openPendingModal = (issue) => {
        if (!issue) return;
        setPendingReason(issue.status === 'pending' ? (issue.pending_reason || '') : '');
        setPendingEta('');
        setShowPendingModal(issue);
    };

    const handlePendingSubmit = (e) => {
        e.preventDefault();
        if (!showPendingModal || isSubmitting) return;
        if (!pendingReason.trim()) {
            alert(isEn ? 'Pending reason is required.' : 'Alasan pending wajib diisi.');
            return;
        }
        setIsSubmitting(true);
        setActionBuffer({
            target: 'pending',
            phase: 'working',
            title: isEn ? 'Updating status to Pending...' : 'Mengubah status ke Pending...',
            detail: isEn ? 'Pausing notify timer & informing reporter' : 'Menjeda timer & mengabari pelapor',
            progress: null,
            accent: 'orange',
        });
        router.post(`/lapangan/issues/${showPendingModal.id}/pending`, {
            reason: pendingReason.trim(),
        }, makeSafeInertiaHandlers({
            bufferTarget: 'pending',
            doneTitle: isEn ? 'Marked as Pending!' : 'Status Diubah ke Pending!',
            doneDetail: isEn ? 'Timer paused & reporter notified' : 'Timer dijeda & pelapor diberi kabar',
            defaultErrorMsg: isEn ? 'Failed to update status to Pending.' : 'Gagal mengubah status ke Pending.',
            onSuccess: () => {
                setShowPendingModal(null);
                setPendingReason('');
                setPendingEta('');
                showNotice('success', isEn
                    ? 'Issue status updated to Pending & reporter notified.'
                    : 'Status isu diperbarui menjadi Pending & pelapor dikabari.');
            },
        }));
    };

    // Open & Submit Resolve Modal (Mandatory note, Optional photo, Cumulative final_workers)
    const openResolveModal = (issue) => {
        if (!issue) return;
        const currentActive = Array.isArray(issue.active_workers) && issue.active_workers.length > 0
            ? issue.active_workers
            : (Array.isArray(issue.progress_workers) && issue.progress_workers.length > 0
                ? issue.progress_workers
                : (Array.isArray(issue.initial_workers) && issue.initial_workers.length > 0
                    ? issue.initial_workers
                    : (issue.claimed_by_name ? issue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean) : [])));
        const fallbackWorker = (!currentUser?.is_admin && (currentUser?.staff_name || currentUser?.name))
            ? [currentUser.staff_name || currentUser.name]
            : [];
        setResolveWorkers(currentActive.length > 0 ? currentActive : fallbackWorker);
        setResolveCustomWorker('');
        setResolveNote('');
        setResolveImage(null);
        setResolvePreviewSafely(null);
        setResolveConfirmMultiDept(false);
        setShowResolveModal(issue);
    };

    const getUnconfirmedSiblingDepts = (issue) => {
        if (!issue || currentUser?.is_admin) return [];
        const targets = Array.isArray(issue.target_departments) ? issue.target_departments : [];
        if (targets.length <= 1) return [];
        const myNorm = hasOperationalDept ? normalizeDepartment(myDept).toLowerCase() : '';
        const accs = issue.department_accs && typeof issue.department_accs === 'object' ? issue.department_accs : {};
        return targets.filter((t) => {
            const normT = normalizeDepartment(t).toLowerCase();
            if (myNorm && normT === myNorm) return false;
            const accKey = Object.keys(accs).find((k) => normalizeDepartment(k).toLowerCase() === normT);
            const entry = accKey ? accs[accKey] : null;
            return !entry || !entry.is_acc;
        });
    };

    const handleResolveSubmit = async (e) => {
        e.preventDefault();
        if (!showResolveModal || isSubmitting) return;
        if (!resolveNote.trim()) {
            alert(isEn ? 'Resolution description / note is required.' : 'Deskripsi / catatan penyelesaian wajib diisi.');
            return;
        }
        if (resolveWorkers.length === 0) {
            alert(isEn ? 'Select at least 1 worker who resolved / contributed.' : 'Pilih minimal 1 pekerja yang menyelesaikan / berkontribusi.');
            return;
        }
        const unconfirmedSiblings = getUnconfirmedSiblingDepts(showResolveModal);
        if (unconfirmedSiblings.length > 0 && !resolveConfirmMultiDept) {
            alert(isEn
                ? `Please confirm that ${unconfirmedSiblings.map(formatDeptDisplay).join(', ')} also completed their part before closing this shared ticket.`
                : `Harap centang konfirmasi bahwa departemen terkait (${unconfirmedSiblings.map(formatDeptDisplay).join(', ')}) juga telah menyelesaikan bagiannya.`);
            return;
        }

        setIsSubmitting(true);
        setActionBuffer({
            target: 'resolve',
            phase: 'working',
            title: resolveImage
                ? (isEn ? 'Compressing proof photo...' : 'Mengompres foto bukti...')
                : (isEn ? 'Marking issue as resolved...' : 'Menandai isu selesai...'),
            detail: resolveImage
                ? (isEn ? 'Optimizing proof image before upload' : 'Mengoptimalkan foto bukti sebelum unggah')
                : (isEn ? 'Recording contributors, notifying team & syncing Sheets' : 'Mencatat kontributor, memberi kabar tim & sinkronisasi Sheets'),
            progress: resolveImage ? 12 : null,
            accent: 'emerald',
        });
        try {
            let compressed = null;
            if (resolveImage) {
                try {
                    compressed = await compressImage(resolveImage);
                } catch (cErr) {
                    console.warn('[ResolveSubmit] Compression fallback:', cErr);
                }
            }

            const data = new FormData();
            data.append('dept', hasOperationalDept ? myDept : (showResolveModal.target_departments?.[0] || ''));
            data.append('staff_name', resolveWorkers.join(', '));
            resolveWorkers.forEach((w) => data.append('final_workers[]', w));
            data.append('note', resolveNote.trim());
            if (!currentUser?.is_admin && (showResolveModal.target_departments || []).length > 1) {
                data.append('confirm_multi_dept', resolveConfirmMultiDept ? '1' : '0');
            }
            if (compressed?.file) {
                data.append('proof_image', compressed.file);
            } else if (resolveImage) {
                data.append('proof_image', resolveImage);
            }

            if (resolveImage) {
                setActionBuffer({
                    target: 'resolve',
                    phase: 'working',
                    title: isEn ? 'Uploading proof & saving...' : 'Mengunggah bukti & menyimpan...',
                    detail: isEn ? 'Sending completion details to server' : 'Mengirim detail penyelesaian ke server',
                    progress: 22,
                    accent: 'emerald',
                });
            }

            router.post(`/lapangan/issues/${showResolveModal.id}/resolve`, data, makeSafeInertiaHandlers({
                bufferTarget: 'resolve',
                doneTitle: isEn ? 'Issue Resolved!' : 'Isu Ditandai Selesai!',
                doneDetail: isEn ? 'Contributors recorded & synced' : 'Kontributor tercatat & tersinkron',
                onProgress: resolveImage
                    ? (p) => {
                        const pct = p?.percentage ?? null;
                        if (pct === null) return;
                        const mapped = Math.min(94, Math.max(22, 22 + Math.round(pct * 0.72)));
                        setActionBuffer((prev) => {
                            if (!prev || prev.target !== 'resolve' || prev.phase !== 'working') return prev;
                            return {
                                ...prev,
                                title: pct >= 100
                                    ? (isEn ? 'Finalizing & syncing...' : 'Menyelesaikan & sinkronisasi...')
                                    : `${isEn ? 'Uploading proof' : 'Mengunggah bukti'} (${Math.round(pct)}%)...`,
                                detail: pct >= 100
                                    ? (isEn ? 'Updating dashboard & Google Sheets' : 'Memperbarui dashboard & Google Sheets')
                                    : (isEn ? 'Sending proof photo to server' : 'Mengirim foto bukti ke server'),
                                progress: pct >= 100 ? 96 : mapped,
                            };
                        });
                    }
                    : null,
                defaultErrorMsg: isEn ? 'Failed to mark issue as resolved.' : 'Gagal menandai isu selesai.',
                onSuccess: () => {
                    setShowResolveModal(null);
                    setResolveNote('');
                    setResolveImage(null);
                    setResolvePreviewSafely(null);
                    setResolveWorkers([]);
                    setResolveCustomWorker('');
                    setResolveConfirmMultiDept(false);
                    showNotice('success', isEn
                        ? 'Issue marked as Resolved & contributor list recorded!'
                        : 'Isu berhasil ditandai Selesai & daftar kontributor tercatat!');
                },
            }));
        } catch (err) {
            clearActionBuffer();
            console.error('[ResolveSubmit] Unexpected error:', err);
            setIsSubmitting(false);
            showNotice('error', isEn
                ? `Failed to process resolution: ${err.message}`
                : `Gagal memproses penyelesaian: ${err.message}`);
        }
    };

    // Reopen a Resolved issue (Admin or owning HOD/Supervisor only, mandatory reason)
    const openReopenModal = (issue) => {
        if (!issue) return;
        setReopenReason('');
        setShowReopenModal(issue);
    };

    const handleReopenSubmit = (e) => {
        e.preventDefault();
        if (!showReopenModal || isSubmitting) return;
        const trimmed = reopenReason.trim();
        if (trimmed.length < 5) {
            alert(isEn ? 'Reopen reason must be at least 5 characters.' : 'Alasan membuka kembali tiket minimal 5 karakter.');
            return;
        }
        setIsSubmitting(true);
        setActionBuffer({
            target: 'reopen',
            phase: 'working',
            title: isEn ? 'Reopening ticket...' : 'Membuka kembali tiket...',
            detail: isEn ? 'Logging audit trail & restoring to Open queue' : 'Mencatat audit trail & mengembalikan ke antrean Open',
            progress: null,
            accent: 'amber',
        });
        router.post(`/lapangan/issues/${showReopenModal.id}/reopen`, {
            reason: trimmed,
        }, makeSafeInertiaHandlers({
            bufferTarget: 'reopen',
            doneTitle: isEn ? 'Ticket Reopened!' : 'Tiket Dibuka Kembali!',
            doneDetail: isEn ? 'Returned to active Open status' : 'Kembali ke status aktif Open',
            defaultErrorMsg: isEn
                ? 'Failed to reopen ticket. Only Admin or department Supervisor/HOD can reopen.'
                : 'Gagal membuka kembali tiket. Hanya Admin atau Supervisor/HOD departemen penangan yang diizinkan.',
            onSuccess: () => {
                setShowReopenModal(null);
                setReopenReason('');
                showNotice('success', isEn
                    ? 'Resolved ticket reopened cleanly & recorded in Audit Trail.'
                    : 'Tiket selesai berhasil dibuka kembali & dicatat di Audit Trail.');
            },
        }));
    };

    // Open & Submit Transfer Modal (Alihkan ke Dept Lain)
    const openTransferModal = (issue) => {
        if (!issue) return;
        const currentTargets = (issue.target_departments || []).map((d) => normalizeDepartment(d).toLowerCase());
        const candidates = (departments || []).filter((d) =>
            currentTargets.length !== 1 || normalizeDepartment(d).toLowerCase() !== currentTargets[0]
        );
        setTransferTargetDept(candidates[0] || departments?.[0] || '');
        setTransferReason('');
        setShowTransferModal(issue);
    };

    const handleTransferSubmit = (e) => {
        e.preventDefault();
        if (!showTransferModal || isSubmitting) return;
        if (!transferTargetDept) {
            alert(isEn ? 'Select a new target department.' : 'Pilih departemen tujuan baru.');
            return;
        }
        if (!transferReason.trim()) {
            alert(isEn ? 'Department transfer reason is required.' : 'Alasan pengalihan departemen wajib diisi.');
            return;
        }
        setIsSubmitting(true);
        setActionBuffer({
            target: 'transfer',
            phase: 'working',
            title: isEn ? `Transferring to ${transferTargetDept}...` : `Mengalihkan ke ${transferTargetDept}...`,
            detail: isEn ? 'Reassigning ticket & syncing Google Sheets' : 'Memindahkan tiket & sinkronisasi Google Sheets',
            progress: null,
            accent: 'indigo',
        });
        router.post(`/lapangan/issues/${showTransferModal.id}/transfer`, {
            to_department: transferTargetDept,
            reason: transferReason.trim(),
        }, makeSafeInertiaHandlers({
            bufferTarget: 'transfer',
            doneTitle: isEn ? 'Transfer Request Sent!' : 'Pengajuan Pengalihan Terkirim!',
            doneDetail: isEn ? `Awaiting ACC from ${formatDeptDisplay(transferTargetDept)}` : `Menunggu ACC dari ${formatDeptDisplay(transferTargetDept)}`,
            defaultErrorMsg: isEn ? 'Failed to submit department transfer request.' : 'Gagal mengajukan pengalihan departemen.',
            onSuccess: () => {
                setShowTransferModal(null);
                setTransferTargetDept('');
                setTransferReason('');
                showNotice('success', isEn
                    ? `Transfer request to ${formatDeptDisplay(transferTargetDept)} submitted (awaiting ACC).`
                    : `Pengajuan pengalihan ke ${formatDeptDisplay(transferTargetDept)} terkirim (Menunggu ACC).`);
            },
        }));
    };

    const handleAcceptTransfer = (issue) => {
        if (!issue?.pending_transfer || isSubmitting) return;
        const targetDept = formatDeptDisplay(issue.pending_transfer.to_department);
        setIsSubmitting(true);
        setActionBuffer({
            target: 'acc',
            phase: 'working',
            title: isEn ? `Accepting transfer (${targetDept})...` : `Menyetujui pengalihan (${targetDept})...`,
            detail: isEn ? 'Transferring ownership & creating new sheet row' : 'Memindahkan kepemilikan & memperbarui Google Sheets',
            progress: null,
            accent: 'emerald',
        });
        router.post(`/lapangan/issues/${issue.id}/transfer/accept`, {}, makeSafeInertiaHandlers({
            bufferTarget: 'acc',
            doneTitle: isEn ? 'Transfer Accepted (ACC)!' : 'Pengalihan Di-ACC!',
            doneDetail: isEn ? `Officially moved to ${targetDept}` : `Resmi dipindahkan ke ${targetDept}`,
            defaultErrorMsg: isEn ? 'Failed to accept transfer request.' : 'Gagal menyetujui pengalihan departemen.',
            onSuccess: () => {
                showNotice('success', isEn
                    ? `Transfer officially accepted by ${targetDept}.`
                    : `Pengalihan resmi di-ACC oleh ${targetDept}.`);
            },
        }));
    };

    const handleRejectTransferSubmit = (e) => {
        e.preventDefault();
        if (!showRejectTransferModal || isSubmitting) return;
        const trimmed = rejectTransferReason.trim();
        if (trimmed.length < 3) {
            alert(isEn ? 'Rejection reason is required (minimum 3 characters).' : 'Alasan penolakan wajib diisi minimal 3 karakter.');
            return;
        }
        const toDept = formatDeptDisplay(showRejectTransferModal.pending_transfer?.to_department || '');
        const fromDept = formatDeptDisplay(showRejectTransferModal.pending_transfer?.from_department || '');
        setIsSubmitting(true);
        setActionBuffer({
            target: 'acc',
            phase: 'working',
            title: isEn ? 'Rejecting transfer request...' : 'Menolak pengalihan departemen...',
            detail: isEn ? `Returning notice to ${fromDept}` : `Mengirim notifikasi penolakan ke ${fromDept}`,
            progress: null,
            accent: 'rose',
        });
        router.post(`/lapangan/issues/${showRejectTransferModal.id}/transfer/reject`, {
            rejection_reason: trimmed,
        }, makeSafeInertiaHandlers({
            bufferTarget: 'acc',
            doneTitle: isEn ? 'Transfer Rejected' : 'Pengalihan Ditolak',
            doneDetail: isEn ? `Returned to ${fromDept}` : `Tetap di departemen ${fromDept}`,
            defaultErrorMsg: isEn ? 'Failed to reject transfer request.' : 'Gagal menolak pengalihan departemen.',
            onSuccess: () => {
                setShowRejectTransferModal(null);
                setRejectTransferReason('');
                showNotice('warning', isEn
                    ? `Transfer to ${toDept} rejected. Ticket stays with ${fromDept}.`
                    : `Pengalihan ke ${toDept} ditolak. Isu tetap ditangani oleh ${fromDept}.`);
            },
        }));
    };

    const handleCancelTransfer = (issue) => {
        if (!issue?.pending_transfer || isSubmitting) return;
        const toDept = formatDeptDisplay(issue.pending_transfer.to_department);
        setIsSubmitting(true);
        setActionBuffer({
            target: 'acc',
            phase: 'working',
            title: isEn ? 'Cancelling transfer request...' : 'Membatalkan pengajuan pengalihan...',
            detail: isEn ? `Withdrawing request to ${toDept}` : `Membatalkan pengajuan ke ${toDept}`,
            progress: null,
            accent: 'amber',
        });
        router.post(`/lapangan/issues/${issue.id}/transfer/cancel`, {}, makeSafeInertiaHandlers({
            bufferTarget: 'acc',
            doneTitle: isEn ? 'Transfer Cancelled' : 'Pengalihan Dibatalkan',
            doneDetail: isEn ? 'Pending request withdrawn' : 'Pengajuan pengalihan dibatalkan',
            defaultErrorMsg: isEn ? 'Failed to cancel transfer request.' : 'Gagal membatalkan pengajuan pengalihan.',
            onSuccess: () => {
                showNotice('info', isEn
                    ? `Pending transfer request to ${toDept} cancelled.`
                    : `Pengajuan pengalihan ke ${toDept} telah dibatalkan.`);
            },
        }));
    };

    // Confirm Receipt / ACC on an Open (e.g. transferred or multi-dept) issue
    const handleAccConfirm = (issue, deptName) => {
        if (!issue || !deptName || isSubmitting) return;
        setIsSubmitting(true);
        setActionBuffer({
            target: 'acc',
            phase: 'working',
            title: isEn ? `Confirming receipt (${formatDeptDisplay(deptName)})...` : `Mengkonfirmasi penerimaan (${formatDeptDisplay(deptName)})...`,
            detail: isEn ? 'Acknowledging handoff & updating Google Sheets' : 'Mencatat ACC penerimaan & memperbarui Google Sheets',
            progress: null,
            accent: 'emerald',
        });
        router.post(`/lapangan/issues/${issue.id}/acc`, {
            dept: deptName,
        }, makeSafeInertiaHandlers({
            bufferTarget: 'acc',
            doneTitle: isEn ? 'Receipt Confirmed (ACC)!' : 'Penerimaan Dikonfirmasi (ACC)!',
            doneDetail: isEn ? `Acknowledged by ${formatDeptDisplay(deptName)}` : `Di-ACC oleh ${formatDeptDisplay(deptName)}`,
            defaultErrorMsg: isEn ? 'Failed to confirm issue receipt.' : 'Gagal mengkonfirmasi penerimaan isu.',
            onSuccess: () => {
                showNotice('success', isEn
                    ? `Issue receipt confirmed for ${formatDeptDisplay(deptName)}.`
                    : `Penerimaan isu berhasil di-ACC untuk ${formatDeptDisplay(deptName)}.`);
            },
        }));
    };

    // Trigger Soft Delete Issue
    const handleDeleteConfirm = () => {
        if (!issueToDelete || isDeleting) return;
        const trimmedReason = deleteReason.trim();
        if (trimmedReason.length < 5) {
            alert(isEn ? 'Deletion reason is required (minimum 5 characters).' : 'Alasan penghapusan tiket wajib diisi minimal 5 karakter.');
            return;
        }
        setIsDeleting(true);
        setActionBuffer({
            target: 'delete',
            phase: 'working',
            title: isEn ? 'Removing ticket...' : 'Menghapus tiket...',
            detail: isEn ? 'Archiving ticket & updating Google Sheets' : 'Mengarsipkan tiket & memperbarui Google Sheets',
            progress: null,
            accent: 'rose',
        });
        router.delete(`/lapangan/issues/${issueToDelete.id}`, {
            data: { deletion_reason: trimmedReason },
            ...makeSafeInertiaHandlers({
                busySetter: setIsDeleting,
                bufferTarget: 'delete',
                doneTitle: isEn ? 'Ticket Removed!' : 'Tiket Dihapus!',
                doneDetail: isEn ? 'Archived from dashboard' : 'Diarsipkan dari dashboard',
                defaultErrorMsg: isEn
                    ? 'Failed to delete ticket. Please verify department permissions & deletion reason.'
                    : 'Gagal menghapus tiket. Pastikan izin departemen & alasan penghapusan sudah valid.',
                onSuccess: () => {
                    const deletedId = issueToDelete.id;
                    setIssueToDelete(null);
                    setDeleteReason('');
                    if (selectedDetailIssue?.id === deletedId) {
                        setSelectedDetailIssue(null);
                    }
                    showNotice('success', isEn
                        ? 'Ticket removed from dashboard.'
                        : 'Tiket berhasil dihapus dari dashboard.');
                },
            }),
        });
    };

    // Submit Formal Request-Delete Notification to Admin
    const handleRequestDeleteSubmit = async (e) => {
        e.preventDefault();
        if (!showRequestDeleteModal || isRequestingDelete) return;
        const trimmedReason = requestDeleteReason.trim();
        if (trimmedReason.length < 5) {
            alert(isEn ? 'Request reason is required (minimum 5 characters).' : 'Alasan pengajuan hapus wajib diisi minimal 5 karakter.');
            return;
        }

        setIsRequestingDelete(true);
        try {
            const tokenMeta = typeof document !== 'undefined' ? document.querySelector('meta[name="csrf-token"]') : null;
            const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

            const res = await axios.post(`/lapangan/issues/${showRequestDeleteModal.id}/request-delete`, {
                reason: trimmedReason,
            }, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                },
                timeout: 30000,
            });

            const updatedIssue = res?.data?.issue;
            if (updatedIssue && selectedDetailIssue && Number(selectedDetailIssue.id) === Number(updatedIssue.id)) {
                setSelectedDetailIssue((prev) => ({ ...prev, ...updatedIssue }));
            }

            const waSentCount = Number(res?.data?.wa_sent_count || 0);
            setShowRequestDeleteModal(null);
            setRequestDeleteReason('');
            showNotice(
                waSentCount > 0 ? 'success' : 'warning',
                res?.data?.message || (isEn ? 'Deletion request sent to Admin.' : 'Pengajuan hapus berhasil dikirim ke Admin.')
            );
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
        } catch (err) {
            const errs = err?.response?.data?.errors;
            const firstErr = errs ? Object.values(errs).flat()[0] : null;
            showNotice('error', firstErr || err?.response?.data?.message || err.message || (isEn ? 'Failed to send deletion request.' : 'Gagal mengirim pengajuan hapus.'));
        } finally {
            setIsRequestingDelete(false);
        }
    };

    // Submit Admin Rejection of Active Ticket Deletion Request
    const handleRejectDeleteSubmit = async (e) => {
        e.preventDefault();
        if (!showRejectDeleteModal || isRejectingDelete) return;
        const trimmedReason = rejectDeleteReason.trim();
        if (trimmedReason.length < 5) {
            alert(isEn ? 'Rejection reason is required (minimum 5 characters).' : 'Alasan penolakan wajib diisi minimal 5 karakter.');
            return;
        }

        setIsRejectingDelete(true);
        try {
            const tokenMeta = typeof document !== 'undefined' ? document.querySelector('meta[name="csrf-token"]') : null;
            const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

            const res = await axios.post(`/lapangan/issues/${showRejectDeleteModal.id}/reject-delete-request`, {
                reason: trimmedReason,
            }, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                },
                timeout: 30000,
            });

            const updatedIssue = res?.data?.issue;
            if (updatedIssue && selectedDetailIssue && Number(selectedDetailIssue.id) === Number(updatedIssue.id)) {
                setSelectedDetailIssue((prev) => ({ ...prev, ...updatedIssue }));
            }

            setShowRejectDeleteModal(null);
            setRejectDeleteReason('');
            showNotice(
                'success',
                res?.data?.message || (isEn ? 'Deletion request rejected and requester notified.' : 'Pengajuan hapus ditolak dan pemohon telah diberi kabar.')
            );
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
        } catch (err) {
            const errs = err?.response?.data?.errors;
            const firstErr = errs ? Object.values(errs).flat()[0] : null;
            showNotice('error', firstErr || err?.response?.data?.message || err.message || (isEn ? 'Failed to reject deletion request.' : 'Gagal menolak pengajuan hapus.'));
        } finally {
            setIsRejectingDelete(false);
        }
    };

    // --- Filter & Sort Issues based on Status Checklist, Department, Live Search & Sort Mode ---
    const filteredIssues = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const urgencyWeight = {
            'Darurat': 4,
            'Tinggi': 3,
            'Sedang': 2,
            'Rendah': 1,
        };

        const matchesTime = createTimeFilterMatcher(selectedMonthFilter, customStartDate, customEndDate);
        const normalizedDeptFilter = selectedDeptFilter !== 'all' ? normalizeDepartment(selectedDeptFilter).toLowerCase() : null;
        const myDeptLower = !currentUser?.is_admin && hasOperationalDept ? normalizeDepartment(myDept).toLowerCase() : null;

        const result = issues.filter((item) => {
            // Unified time filter (All / Today / 1-4 Weeks / Specific Date Range / Month, WIB)
            if (!matchesTime(item)) {
                return false;
            }

            // 1. Department filter (or "Laporan Saya" quick filter across all departments)
            if (showMyReports) {
                if (!isMyReportedIssue(item)) return false;
            } else if (normalizedDeptFilter) {
                const targets = Array.isArray(item.target_departments) ? item.target_departments : [];
                const matches = targets.some((d) => typeof d === 'string' && normalizeDepartment(d).toLowerCase() === normalizedDeptFilter);
                const matchesTransferred = showTransferredOut && wasTransferredFromDept(item, normalizedDeptFilter);
                if (!matches && !matchesTransferred) return false;
            } else if (showTransferredOut) {
                if (myDeptLower) {
                    if (!wasTransferredFromDept(item, myDeptLower)) return false;
                } else if (!Array.isArray(item.transfer_history) || item.transfer_history.length === 0) {
                    return false;
                }
            }

            // 1B. Main Location Filter (Semua | TBR | TPI | Kantor)
            if (selectedLocationFilter !== 'all') {
                if (resolveIssueMainLocation(item) !== selectedLocationFilter) {
                    return false;
                }
            }

            // 2. Status checklist filtering
            if (!selectedStatuses[item.status]) {
                return false;
            }

            // 3. Live Search
            if (q) {
                const code = (item.issue_code || ('LEAN-' + item.id)).toLowerCase();
                const title = (item.title || '').toLowerCase();
                const desc = (item.description || '').toLowerCase();
                const loc = (item.location || '').toLowerCase();
                const rep = (item.reporter_name || '').toLowerCase();
                const dept = (item.reporter_dept || '').toLowerCase();
                const targetsStr = (item.target_departments || []).join(' ').toLowerCase();
                if (
                    !code.includes(q) &&
                    !title.includes(q) &&
                    !desc.includes(q) &&
                    !loc.includes(q) &&
                    !rep.includes(q) &&
                    !dept.includes(q) &&
                    !targetsStr.includes(q)
                ) {
                    return false;
                }
            }

            return true;
        });

        // 4. Sort Cepat Multi-Criteria
        return result.sort((a, b) => {
            if (sortBy === 'newest') {
                return new Date(b.created_at || 0) - new Date(a.created_at || 0);
            }

            if (sortBy === 'oldest') {
                return new Date(a.created_at || 0) - new Date(b.created_at || 0);
            }

            if (sortBy === 'eta_urgent') {
                const aIsResolved = a.status === 'resolved';
                const bIsResolved = b.status === 'resolved';
                if (aIsResolved !== bIsResolved) {
                    return aIsResolved ? 1 : -1;
                }

                // Prioritize running timers (open/in_progress) longest without update first, then pending, then resolved
                const rankStatus = (s) => (s === 'open' || s === 'in_progress' ? 0 : s === 'pending' ? 1 : 2);
                const rankDiff = rankStatus(a.status) - rankStatus(b.status);
                if (rankDiff !== 0) return rankDiff;

                // For running issues: oldest last_progress_at / created_at (longest without update) first
                if (rankStatus(a.status) === 0) {
                    const aAnchor = parseEtaTimestampMs(a.last_progress_at) ?? parseEtaTimestampMs(a.created_at) ?? 0;
                    const bAnchor = parseEtaTimestampMs(b.last_progress_at) ?? parseEtaTimestampMs(b.created_at) ?? 0;
                    if (aAnchor !== bAnchor) return aAnchor - bAnchor;
                }

                return new Date(b.created_at || 0) - new Date(a.created_at || 0);
            }

            if (sortBy === 'open_first' || sortBy === 'waiting_acc') {
                // Priority: tiket yang masih Open di paling atas
                const aIsOpen = a.status === 'open';
                const bIsOpen = b.status === 'open';
                if (aIsOpen !== bIsOpen) {
                    return aIsOpen ? -1 : 1;
                }
                const aIsResolved = a.status === 'resolved';
                const bIsResolved = b.status === 'resolved';
                if (aIsResolved !== bIsResolved) {
                    return aIsResolved ? 1 : -1;
                }
                // Tie-breaker: newest first
                return new Date(b.created_at || 0) - new Date(a.created_at || 0);
            }

            // Default: 'status' (Prioritas Status Terbuka / Sedang Dikerjakan)
            // Urutan: Open (4) > Pending (3) > In Progress (2) > Resolved (1)
            const statusWeight = { open: 4, pending: 3, in_progress: 2, resolved: 1 };
            const weightA = statusWeight[a.status] || 0;
            const weightB = statusWeight[b.status] || 0;

            if (weightB !== weightA) {
                return weightB - weightA;
            }

            // Secondary: Non-resolved issues before resolved issues
            const aIsResolved = a.status === 'resolved';
            const bIsResolved = b.status === 'resolved';
            if (aIsResolved !== bIsResolved) {
                return aIsResolved ? 1 : -1;
            }

            // Tie-breaker: newest first
            return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        });
        }, [issues, selectedMonthFilter, customStartDate, customEndDate, selectedStatuses, selectedDeptFilter, selectedLocationFilter, showTransferredOut, showMyReports, searchQuery, sortBy, currentUser, hasOperationalDept, myDept]);

    // Counters for status filters and totals (aligned with Time + normalized Department / My Reports / Location filters)
    const counts = useMemo(() => {
        const matchesTime = createTimeFilterMatcher(selectedMonthFilter, customStartDate, customEndDate);
        const normalizedDeptFilter = selectedDeptFilter !== 'all' ? normalizeDepartment(selectedDeptFilter).toLowerCase() : null;
        const activeScopeLower = normalizedDeptFilter || (!currentUser?.is_admin && hasOperationalDept ? normalizeDepartment(myDept).toLowerCase() : null);

        const monthItems = issues.filter(matchesTime);

        const myReports = monthItems.filter(isMyReportedIssue).length;

        const transferredOut = monthItems.filter((item) => {
            if (activeScopeLower) {
                return wasTransferredFromDept(item, activeScopeLower);
            }
            return Array.isArray(item.transfer_history) && item.transfer_history.length > 0;
        }).length;

        const scopeBaseItems = monthItems.filter((item) => {
            if (showMyReports) {
                return isMyReportedIssue(item);
            }
            if (normalizedDeptFilter) {
                const targets = Array.isArray(item.target_departments) ? item.target_departments : [];
                const matches = targets.some((d) => typeof d === 'string' && normalizeDepartment(d).toLowerCase() === normalizedDeptFilter);
                const matchesTransferred = showTransferredOut && wasTransferredFromDept(item, normalizedDeptFilter);
                if (!matches && !matchesTransferred) return false;
            } else if (showTransferredOut) {
                if (activeScopeLower) {
                    if (!wasTransferredFromDept(item, activeScopeLower)) return false;
                } else if (!Array.isArray(item.transfer_history) || item.transfer_history.length === 0) {
                    return false;
                }
            }
            return true;
        });

        const locationCounts = {
            all: scopeBaseItems.length,
            TBR: scopeBaseItems.filter((i) => resolveIssueMainLocation(i) === 'TBR').length,
            TPI: scopeBaseItems.filter((i) => resolveIssueMainLocation(i) === 'TPI').length,
            Kantor: scopeBaseItems.filter((i) => resolveIssueMainLocation(i) === 'Kantor').length,
        };

        const baseItems = selectedLocationFilter !== 'all'
            ? scopeBaseItems.filter((i) => resolveIssueMainLocation(i) === selectedLocationFilter)
            : scopeBaseItems;

        const total = baseItems.length;
        const open = baseItems.filter((i) => i.status === 'open').length;
        const inProgress = baseItems.filter((i) => i.status === 'in_progress').length;
        const pending = baseItems.filter((i) => i.status === 'pending').length;
        const resolved = baseItems.filter((i) => i.status === 'resolved').length;

        return { total, open, inProgress, pending, resolved, transferredOut, myReports, locationCounts };
    }, [issues, selectedMonthFilter, customStartDate, customEndDate, selectedDeptFilter, selectedLocationFilter, showTransferredOut, showMyReports, currentUser, hasOperationalDept, myDept]);

    const handleCustomDateChange = (which, nextVal) => {
        const nextStart = which === 'start' ? nextVal : customStartDate;
        const nextEnd = which === 'end' ? nextVal : customEndDate;
        if (which === 'start') {
            setCustomStartDate(nextVal);
        } else {
            setCustomEndDate(nextVal);
        }
        if (nextStart || nextEnd) {
            setSelectedMonthFilter('custom_date');
        } else if (selectedMonthFilter === 'custom_date') {
            setSelectedMonthFilter('all');
        }
    };

    const renderTimeFilterPopover = (widthClass) => {
        const quickOptions = [
            { key: 'all', label: isEn ? 'All Time' : 'Semua' },
            { key: 'today', label: isEn ? 'Today' : 'Hari Ini' },
            { key: '1w', label: isEn ? '1 Week' : '1 Minggu' },
            { key: '2w', label: isEn ? '2 Weeks' : '2 Minggu' },
            { key: '3w', label: isEn ? '3 Weeks' : '3 Minggu' },
            { key: '4w', label: isEn ? '4 Weeks' : '4 Minggu' },
        ];

        return (
            <div
                role="dialog"
                aria-label={isEn ? 'Time Filter' : 'Filter Waktu'}
                className={`absolute top-full left-0 mt-2 z-50 rounded-2xl border p-3 max-h-[75vh] overflow-y-auto backdrop-blur-xl ${widthClass} ${
                    isDark
                        ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                        : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
                }`}
            >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                        <span>{isEn ? 'Time Filter' : 'Filter Waktu'}</span>
                    </span>
                    {selectedMonthFilter !== 'all' && (
                        <button
                            type="button"
                            onClick={resetTimeFilter}
                            className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                isDark
                                    ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                        >
                            Reset
                        </button>
                    )}
                </div>

                {/* Section 1: Quick Rolling Presets */}
                <div className="mb-2.5">
                    <div
                        className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                    >
                        {isEn ? 'Quick Range' : 'Cepat'}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                        {quickOptions.map((opt) => {
                            const isActive = selectedMonthFilter === opt.key;
                            return (
                                <button
                                    key={opt.key}
                                    type="button"
                                    onClick={() => {
                                        setSelectedMonthFilter(opt.key);
                                        setShowTimeFilterMenu(false);
                                    }}
                                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                        isActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                            : isDark
                                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* Section 2: Specific Date or Optional Range */}
                <div className="mb-2.5">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                                isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}
                        >
                            {isEn ? 'Specific Date / Range' : 'Tanggal Spesifik / Rentang'}
                        </span>
                    </div>
                    <p className={`text-[10px] mb-2 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isEn
                            ? 'Pick 1 date or a From–To range (WIB).'
                            : 'Isi 1 tanggal atau rentang Dari–Sampai (WIB).'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex flex-col gap-1 min-w-0">
                            <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {isEn ? 'Date / From' : 'Tanggal / Dari'}
                            </span>
                            <input
                                type="date"
                                value={customStartDate}
                                onChange={(e) => handleCustomDateChange('start', e.target.value)}
                                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                className={`w-full rounded-lg border px-2 py-1 text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-950/70 border-white/15 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                            />
                        </label>
                        <label className="flex flex-col gap-1 min-w-0">
                            <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {isEn ? 'To (Optional)' : 'Sampai (Opsional)'}
                            </span>
                            <input
                                type="date"
                                value={customEndDate}
                                onChange={(e) => handleCustomDateChange('end', e.target.value)}
                                style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                className={`w-full rounded-lg border px-2 py-1 text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                    isDark
                                        ? 'bg-slate-950/70 border-white/15 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                            />
                        </label>
                    </div>
                    {(customStartDate || customEndDate) && (
                        <div className="mt-2 flex items-center justify-end gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    setCustomStartDate('');
                                    setCustomEndDate('');
                                    if (selectedMonthFilter === 'custom_date') {
                                        setSelectedMonthFilter('all');
                                    }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                    isDark
                                        ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                            >
                                {isEn ? 'Clear Dates' : 'Hapus Tanggal'}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedMonthFilter('custom_date');
                                    setShowTimeFilterMenu(false);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                            >
                                {isEn ? 'Apply' : 'Terapkan'}
                            </button>
                        </div>
                    )}
                </div>

                <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                {/* Section 3: Per Calendar Month */}
                <div>
                    <div
                        className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                    >
                        {isEn ? 'By Month' : 'Per Bulan'}
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                        {MONTH_OPTIONS_TIME_FILTER.map((mOpt) => {
                            const isActive = selectedMonthFilter === mOpt.value;
                            return (
                                <button
                                    key={mOpt.value}
                                    type="button"
                                    onClick={() => {
                                        setSelectedMonthFilter(mOpt.value);
                                        setShowTimeFilterMenu(false);
                                    }}
                                    className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                        isActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                            : isDark
                                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                    }`}
                                >
                                    {isEn ? mOpt.labelEn : mOpt.labelId}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        );
    };

    const renderExtraFilterSections = () => (
        <>
            {/* Section: Location */}
            <div>
                <div
                    className={`px-0.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                >
                    <MapPin className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>{isEn ? 'Location' : 'Lokasi'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                    {[
                        { key: 'all', label: isEn ? 'All' : 'Semua' },
                        { key: 'TBR', label: 'TBR' },
                        { key: 'TPI', label: 'TPI' },
                        { key: 'Kantor', label: isEn ? 'Office' : 'Kantor' },
                    ].map((locOpt) => {
                        const isLocActive = selectedLocationFilter === locOpt.key;
                        const locCount = counts.locationCounts?.[locOpt.key] ?? 0;
                        return (
                            <button
                                key={locOpt.key}
                                type="button"
                                onClick={() => {
                                    if (locOpt.key === 'all') {
                                        setSelectedLocationFilter('all');
                                    } else {
                                        setSelectedLocationFilter((prev) => (prev === locOpt.key ? 'all' : locOpt.key));
                                    }
                                }}
                                aria-pressed={isLocActive}
                                className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-1 min-w-0 transition-colors cursor-pointer ${
                                    isLocActive
                                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                        : isDark
                                        ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                }`}
                            >
                                <span className="truncate">{locOpt.label}</span>
                                <span
                                    className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold tabular-nums shrink-0 ${
                                        isLocActive
                                            ? 'bg-black/25 text-white keep-white'
                                            : isDark
                                            ? 'bg-slate-950/70 text-slate-400'
                                            : 'bg-slate-200/80 text-slate-600'
                                    }`}
                                >
                                    {isIssuesLoaded ? locCount : '-'}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

            {/* Section: Special Filter */}
            <div className="flex flex-col gap-1.5">
                <div
                    className={`px-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                >
                    {isEn ? 'Special Filter' : 'Filter Khusus'}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        setShowMyReports((prev) => {
                            const next = !prev;
                            if (next) setShowTransferredOut(false);
                            return next;
                        });
                    }}
                    aria-pressed={showMyReports}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        showMyReports
                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                            : isDark
                            ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                    }`}
                >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                        <User className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{isEn ? 'My Reports' : 'Laporan Saya'}</span>
                    </span>
                    <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                            showMyReports
                                ? 'bg-black/25 text-white keep-white'
                                : isDark
                                ? 'bg-emerald-950 text-emerald-300'
                                : 'bg-emerald-100 text-emerald-800'
                        }`}
                    >
                        {counts.myReports}
                    </span>
                </button>

                {(counts.transferredOut > 0 || showTransferredOut) && (
                    <button
                        type="button"
                        onClick={() => {
                            setShowTransferredOut((prev) => {
                                const next = !prev;
                                if (next) setShowMyReports(false);
                                return next;
                            });
                        }}
                        aria-pressed={showTransferredOut}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-[11.5px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            showTransferredOut
                                ? 'bg-indigo-600 border-indigo-500 text-white keep-white'
                                : isDark
                                ? 'bg-white/5 border-white/10 hover:bg-white/10 text-indigo-300'
                                : 'bg-indigo-50/70 border-indigo-200 hover:bg-indigo-100/80 text-indigo-700'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                            <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{isEn ? 'Transferred' : 'Dialihkan'}</span>
                        </span>
                        <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${
                                showTransferredOut
                                    ? 'bg-black/25 text-white keep-white'
                                    : isDark
                                    ? 'bg-indigo-950 text-indigo-300'
                                    : 'bg-indigo-100 text-indigo-800'
                            }`}
                        >
                            {counts.transferredOut}
                        </span>
                    </button>
                )}
            </div>
        </>
    );

    const formatMainLocDisplay = (loc) => {
        if (isEn && loc === 'Kantor') return 'Office';
        return loc;
    };

    const getEtaChipClasses = (badge) => {
        if (!badge) return '';
        if (badge.state === 'owner_escalated') {
            return isDark
                ? 'bg-rose-950/75 text-rose-300 border-rose-500/50'
                : 'bg-rose-50 text-rose-700 border-rose-300';
        }
        if (
            badge.state === 'group_escalated' ||
            badge.state === 'warning_soon' ||
            badge.state === 'resolved_owner_escalated' ||
            badge.state === 'resolved_group_escalated'
        ) {
            return isDark
                ? 'bg-amber-950/75 text-amber-300 border-amber-500/50'
                : 'bg-amber-50 text-amber-800 border-amber-300';
        }
        if (badge.state === 'resolved_clean') {
            return isDark
                ? 'bg-emerald-950/75 text-emerald-300 border-emerald-600/40'
                : 'bg-emerald-50 text-emerald-700 border-emerald-300';
        }
        if (badge.state === 'paused') {
            return isDark
                ? 'bg-slate-800/80 text-slate-300 border-slate-600/60'
                : 'bg-slate-100 text-slate-700 border-slate-300';
        }
        return isDark
            ? 'bg-sky-950/70 text-sky-300 border-sky-600/40'
            : 'bg-sky-50 text-sky-700 border-sky-200';
    };

    return (
        <div className={`lean-root ${isDark ? 'lean-theme-dark text-[#F2F3EF]' : 'lean-theme-light text-slate-800'} flex flex-col font-sans pb-36 md:pb-12 transition-colors duration-300 w-full max-w-full overflow-x-clip min-h-screen`}>
            <Head title="Dashboard — Telunas Issue Tracker" />
            <LeanHeader
                activePage="dashboard"
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
                currentUser={currentUser}
                outboxProps={{
                    outboxCount,
                    isOnline,
                    onOpenOutbox: async () => {
                        const tickets = await getOutboxTickets();
                        setOutboxTickets(tickets);
                        setShowOutboxModal(true);
                    },
                }}
            />

            {/* MAIN CONTENT CONTAINER */}
            <main className="w-full px-4 sm:px-6 lg:px-8 pt-4 flex-1">

                {/* OUTBOX BANNER: TICKETS QUEUED IN PHONE STORAGE */}
                {outboxCount > 0 && (
                    <div className={`mb-4 p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-md transition-all liquid-glass-card liquid-glass-tint-amber ${
                        isDark
                            ? 'text-amber-200'
                            : 'text-amber-950'
                    }`}>
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${isDark ? 'bg-amber-500/20 text-amber-400' : 'bg-amber-100 text-amber-700'}`}>
                                <CloudUpload className="w-4 h-4 animate-bounce" />
                            </div>
                            <div className="min-w-0">
                                <p className="font-bold text-xs truncate">
                                    {isEn
                                        ? `${outboxCount} Report(s) Saved on Device (Offline Outbox)`
                                        : `Ada ${outboxCount} Laporan Tersimpan di HP (Offline Outbox)`}
                                </p>
                                <p className={`text-[11px] mt-0.5 leading-relaxed truncate ${isDark ? 'text-amber-300/80' : 'text-amber-800'}`}>
                                    {isOnline
                                        ? (isEn ? 'Signal restored! Tickets are ready to sync to the Cloud server & Google Sheets.' : 'Sinyal pulih! Tiket siap disinkronkan ke server Cloud & Google Sheets.')
                                        : (isEn ? 'Device is currently offline (0 bars). Tickets are safely stored on your device.' : 'Perangkat sedang offline (0 bar). Tiket tersimpan aman di memori HP.')}
                                </p>
                            </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                            <button
                                type="button"
                                onClick={handleManualSync}
                                disabled={!isOnline || isSyncingOutbox}
                                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                                {isSyncingOutbox ? (
                                    <>
                                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                        <span>{isEn ? 'Sending...' : 'Mengirim...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Send className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Send Now' : 'Kirim Sekarang'}</span>
                                    </>
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    const tickets = await getOutboxTickets();
                                    setOutboxTickets(tickets);
                                    setShowOutboxModal(true);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors ${
                                    isDark
                                        ? 'border-amber-600/50 hover:bg-amber-900/40 text-amber-300'
                                        : 'border-amber-300 hover:bg-amber-100 text-amber-900'
                                }`}
                                title={isEn ? 'Open queue list' : 'Buka daftar antrean'}
                            >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{isEn ? 'Details' : 'Detail'}</span>
                            </button>
                        </div>
                    </div>
                )}


                {/* ERP CONTROLS BAR: SEARCH, DEPT, SORT, VIEW MODE, STATUS CHECKLIST */}
                <div className="space-y-2 mb-3 relative z-30">
                            {/* MOBILE ROW 1: MASTER SEARCH + ICON-ONLY VIEW SWITCHER & COLUMN CUSTOMIZER (ICON-FIRST) */}
                            <div className="flex sm:hidden items-center gap-1.5">
                                <div className="relative flex-1 min-w-0">
                                    <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                    <input
                                        type="text"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        placeholder={isEn ? 'Search tickets' : 'Cari tiket'}
                                        className={`w-full text-xs rounded-xl pl-8 pr-7 py-2 focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors border liquid-glass-control ${
                                            isDark
                                                ? 'text-slate-200 placeholder-slate-500'
                                                : 'text-slate-900 placeholder-slate-400'
                                        }`}
                                    />
                                    {searchQuery && (
                                        <button
                                            type="button"
                                            onClick={() => setSearchQuery('')}
                                            className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                                            title={isEn ? 'Clear search' : 'Hapus pencarian'}
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>

                                {/* Mobile Quick Icon: Switch Cards / Table */}
                                <button
                                    type="button"
                                    onClick={() => handleViewModeChange(viewMode === 'cards' ? 'table' : 'cards')}
                                    className={`w-9 h-9 flex items-center justify-center rounded-xl border transition-colors shrink-0 cursor-pointer liquid-glass-subtle ${
                                        viewMode === 'cards'
                                            ? 'bg-emerald-600 text-white keep-white'
                                            : isDark
                                            ? 'text-slate-300'
                                            : 'text-slate-700'
                                    }`}
                                    title={viewMode === 'cards' ? (isEn ? 'Switch to Table' : 'Beralih ke Tabel') : (isEn ? 'Switch to Cards' : 'Beralih ke Kartu')}
                                    aria-label="Toggle Mode Tampilan"
                                >
                                    {viewMode === 'cards' ? <LayoutGrid className="w-4 h-4" /> : <Table className="w-4 h-4" />}
                                </button>

                                {/* Mobile Quick Icon: Columns Customizer with Badge */}
                                <button
                                    type="button"
                                    onClick={() => setShowColumnModal(true)}
                                    className={`w-9 h-9 flex items-center justify-center rounded-xl border transition-colors shrink-0 relative cursor-pointer liquid-glass-subtle ${
                                        isDark ? 'text-slate-200' : 'text-slate-800'
                                    }`}
                                    title={isEn ? 'Choose columns' : 'Atur Tampilan Kolom'}
                                    aria-label="Atur Kolom"
                                >
                                    <SlidersHorizontal className="w-4 h-4 text-slate-400" />
                                    <span className="absolute -top-1 -right-1 px-1 py-0.5 rounded-full bg-emerald-600 text-white font-mono font-medium tabular-nums text-[10px] leading-none">
                                        {activeColumnCount}
                                    </span>
                                </button>
                            </div>

                            {/* MOBILE ROW 2: 3-COLUMN COMPACT STRIP (WAKTU, DEPT, URUTKAN) */}
                            <div className="grid grid-cols-3 sm:hidden gap-1.5">
                                {/* 1. Time Filter Popover Trigger */}
                                <div ref={mobileTimeMenuRef} className="relative min-w-0">
                                    <button
                                        type="button"
                                        onClick={() => setShowTimeFilterMenu((prev) => !prev)}
                                        aria-expanded={showTimeFilterMenu}
                                        aria-haspopup="dialog"
                                        title={isEn ? 'Filter by Time, Week, Date or Month' : 'Filter Waktu, Minggu, Tanggal atau Bulan'}
                                        className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-5 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border flex items-center text-left relative liquid-glass-control ${
                                            selectedMonthFilter !== 'all' ? 'border-emerald-500/60' : ''
                                        } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                                    >
                                        <Calendar className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none shrink-0" />
                                        <span className="truncate">{timeFilterDisplayLabel}</span>
                                        <ChevronDown
                                            className={`w-3 h-3 opacity-65 absolute right-1.5 pointer-events-none shrink-0 transition-transform ${
                                                showTimeFilterMenu ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>
                                    {showTimeFilterMenu && renderTimeFilterPopover('w-[min(320px,calc(100vw-24px))]')}
                                </div>

                                {/* 2. Department */}
                                <div className="relative flex items-center min-w-0">
                                    <Building2 className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none z-10 shrink-0" />
                                    <select
                                        value={selectedDeptFilter}
                                        onChange={(e) => setSelectedDeptFilter(e.target.value)}
                                        className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-2 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border truncate liquid-glass-control ${
                                            isDark ? 'text-slate-200' : 'text-slate-800'
                                        }`}
                                        title={isEn ? 'Select Department' : 'Pilih Departemen'}
                                    >
                                        <option value="all">{isEn ? 'All Dept' : 'Semua Dept'}</option>
                                        {departments.map((dept) => (
                                            <option key={dept} value={dept}>{formatDeptDisplay(dept)}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* 3. Sort */}
                                <div className="relative flex items-center min-w-0">
                                    <ArrowUpDown className="w-3 h-3 text-emerald-500 absolute left-2 pointer-events-none z-10 shrink-0" />
                                    <select
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                        className={`w-full text-[11px] font-semibold rounded-xl pl-6 pr-2 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm border truncate liquid-glass-control ${
                                            isDark ? 'text-slate-200' : 'text-slate-800'
                                        }`}
                                        title={isEn ? 'Sort by' : 'Urutkan'}
                                    >
                                        <option value="newest">{isEn ? 'Newest' : 'Terbaru'}</option>
                                        <option value="oldest">{isEn ? 'Oldest' : 'Terlama'}</option>
                                        <option value="status">{isEn ? 'Status' : 'Status'}</option>
                                        <option value="eta_urgent">{isEn ? 'Overdue' : 'Tanpa Update'}</option>
                                        <option value="open_first">{isEn ? 'Open First' : 'Open Dulu'}</option>
                                    </select>
                                </div>
                            </div>

                            {/* DESKTOP ROW 1: SEARCH BAR FULL WIDTH (SM AND UP) */}
                            <div className="hidden sm:block relative w-full">
                                <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder={isEn ? 'Search ID, title, reporter, location' : 'Cari ID, judul, pelapor, lokasi'}
                                    className={`w-full text-xs rounded-xl pl-8 pr-7 py-2.5 focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors border liquid-glass-control ${
                                        isDark
                                            ? 'text-slate-200 placeholder-slate-500'
                                            : 'text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'}`}
                                        title={isEn ? 'Clear search' : 'Hapus pencarian'}
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {/* DESKTOP ROW 2: TIME FILTER, DEPT, CARDS/TABLE, COLUMNS, SORT & DESKTOP TOOLS (SM AND UP) */}
                            <div className="hidden sm:flex sm:flex-wrap items-center gap-2">
                                {/* 1. Time Filter Popover Trigger */}
                                <div ref={desktopTimeMenuRef} className="relative w-auto order-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowTimeFilterMenu((prev) => !prev)}
                                        aria-expanded={showTimeFilterMenu}
                                        aria-haspopup="dialog"
                                        title={isEn ? 'Filter by Time, Week, Date or Month' : 'Filter Waktu, Minggu, Tanggal atau Bulan'}
                                        className={`w-auto h-9 text-xs font-medium rounded-lg pl-8 pr-7 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border inline-flex items-center gap-1.5 relative liquid-glass-control ${
                                            selectedMonthFilter !== 'all' ? 'border-emerald-500/60' : ''
                                        } ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
                                    >
                                        <Calendar className="w-3.5 h-3.5 text-emerald-500 absolute left-2.5 pointer-events-none shrink-0" />
                                        <span className="truncate max-w-[160px]">{timeFilterDisplayLabel}</span>
                                        <ChevronDown
                                            className={`w-3.5 h-3.5 opacity-65 absolute right-2 pointer-events-none shrink-0 transition-transform ${
                                                showTimeFilterMenu ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>
                                    {showTimeFilterMenu && renderTimeFilterPopover('w-[332px]')}
                                </div>

                                {/* 2. Department Filter */}
                                <div className="w-auto order-2">
                                    <select
                                        value={selectedDeptFilter}
                                        onChange={(e) => setSelectedDeptFilter(e.target.value)}
                                        className={`w-auto h-9 text-xs font-medium rounded-lg px-3 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border truncate liquid-glass-control ${
                                            isDark
                                                ? 'text-slate-200'
                                                : 'text-slate-800'
                                        }`}
                                    >
                                        <option value="all">{isEn ? 'All Departments' : 'Semua Departemen'}</option>
                                        {departments.map((dept) => (
                                            <option key={dept} value={dept}>{formatDeptDisplay(dept)}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* 3. View Switcher between Cards and Table inside Dashboard */}
                                <div className="w-auto order-4 md:ml-auto">
                                    <div
                                        className={`w-auto h-9 flex items-center gap-0.5 p-1 rounded-xl border liquid-glass-subtle shrink-0 ${
                                            isDark ? 'text-slate-300' : 'text-slate-700'
                                        }`}
                                        role="group"
                                        aria-label="Tampilan Kartu atau Tabel"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleViewModeChange('cards')}
                                            className={`h-full px-2.5 py-1 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                                                viewMode === 'cards'
                                                    ? 'bg-emerald-600 text-white keep-white'
                                                    : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                            title={isEn ? 'Cards View' : 'Tampilan Kartu'}
                                        >
                                            <LayoutGrid className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Cards' : 'Kartu'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleViewModeChange('table')}
                                            className={`h-full px-2.5 py-1 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                                                viewMode === 'table'
                                                    ? 'bg-emerald-600 text-white keep-white'
                                                    : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                            title={isEn ? 'ERP Spreadsheet Table View' : 'Tampilan Tabel ERP'}
                                        >
                                            <Table className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Table' : 'Tabel'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* 4. Column Customizer Button */}
                                <div className="w-auto order-7">
                                    <button
                                        type="button"
                                        onClick={() => setShowColumnModal(true)}
                                        className={`w-auto h-9 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 border liquid-glass-subtle cursor-pointer ${
                                            isDark
                                                ? 'text-slate-200 hover:bg-white/5'
                                                : 'text-slate-800 hover:bg-slate-50'
                                        }`}
                                        title={isEn ? 'Choose which data/columns to display' : 'Pilih data/kolom apa saja yang ingin ditampilkan'}
                                    >
                                        <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                                        <span>{isEn ? 'Columns' : 'Tampilan'}</span>
                                        <span className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                                            isDark
                                                ? 'bg-white/10 text-slate-300'
                                                : 'bg-slate-100 text-slate-700'
                                        }`}>
                                            {activeColumnCount}/{columnDefs.length}
                                        </span>
                                    </button>
                                </div>

                                {/* 5. Sort Cepat Control */}
                                <div className="w-auto relative flex items-center order-3">
                                    <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none z-10" />
                                    <select
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value)}
                                        className={`w-auto h-9 text-xs font-medium rounded-lg pl-8 pr-3 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border truncate liquid-glass-control ${
                                            isDark
                                                ? 'text-slate-200'
                                                : 'text-slate-800'
                                        }`}
                                        title={isEn ? 'Quickly sort ticket list' : 'Urutkan daftar tiket secara cepat'}
                                    >
                                        <option value="newest">{isEn ? 'Newest' : 'Terbaru'}</option>
                                        <option value="oldest">{isEn ? 'Oldest' : 'Terlama'}</option>
                                        <option value="status">{isEn ? 'Progress Status' : 'Status Progres'}</option>
                                        <option value="eta_urgent">{isEn ? 'Longest Without Update' : 'Paling Lama Tanpa Update'}</option>
                                        <option value="open_first">{isEn ? 'Open (Unclaimed)' : 'Belum Ditangani (Open)'}</option>
                                    </select>
                                </div>

                                {/* 6. Desktop-Only Controls: Grid Density Switcher & Desktop New Report */}
                                <div className="hidden md:flex items-center gap-2 order-5">
                                    {/* Card Grid Density Switcher (Desktop, Cards View Only) */}
                                    {viewMode === 'cards' && (
                                <div
                                    className={`inline-flex items-center gap-0.5 h-9 p-1 rounded-xl border liquid-glass-subtle shrink-0 ${
                                        isDark ? 'text-slate-300' : 'text-slate-700'
                                    }`}
                                    role="group"
                                    aria-label={isEn ? 'Cards per row' : 'Jumlah kartu per baris'}
                                    title={isEn ? 'Number of cards per row' : 'Jumlah kartu per baris'}
                                >
                                    <span className={`px-1.5 flex items-center gap-1 text-[11px] font-medium select-none ${
                                        isDark ? 'text-slate-400' : 'text-slate-500'
                                    }`}>
                                        <LayoutGrid className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                        <span className="hidden lg:inline">Grid</span>
                                    </span>
                                    {[1, 2, 3, 4].map((cols) => {
                                        const isActive = cardGridCols === cols;
                                        return (
                                            <button
                                                key={cols}
                                                type="button"
                                                onClick={() => setCardGridCols(cols)}
                                                aria-pressed={isActive}
                                                title={isEn ? `${cols} card${cols > 1 ? 's' : ''} per row` : `${cols} kartu per baris`}
                                                className={`w-6 h-6 rounded-lg text-[11px] font-mono font-medium tabular-nums flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                                                    isActive
                                                        ? 'bg-emerald-600 text-white keep-white'
                                                        : isDark
                                                        ? 'text-slate-400 hover:text-white hover:bg-white/10'
                                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                                                }`}
                                            >
                                                {cols}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={() => setShowReportModal(true)}
                                className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-medium text-xs rounded-lg transition-colors duration-150 cursor-pointer shrink-0 sm:order-6"
                                title={isEn ? 'Report New Issue' : 'Laporkan Masalah Baru'}
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{isEn ? 'New Report' : 'Lapor Baru'}</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Row 3: MULTI-SELECT STATUS CHECKLIST PILLS, LOCATION FILTER CHIPS & PRESETS */}
                <div className="flex flex-col gap-2 mb-3 p-2 rounded-xl border liquid-glass-subtle relative z-20">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    {/* Status Checklist Pills: 4-Column Grid on Mobile (No dots, fits 100% width), Flex on Desktop */}
                    <div className="grid grid-cols-4 gap-1 sm:flex sm:items-center sm:gap-1.5 w-full sm:w-auto">
                        {/* Open Checkbox Pill */}
                        <button
                            type="button"
                            onClick={() => toggleStatus('open')}
                            className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                                selectedStatuses.open
                                    ? isDark
                                        ? 'bg-rose-950/80 border-rose-500/60 text-rose-300 shadow-sm'
                                        : 'bg-rose-50 border-rose-300 text-rose-800 shadow-xs'
                                    : isDark
                                    ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                                    : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                selectedStatuses.open ? 'bg-rose-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                            }`} />
                            <span className="truncate">Open</span>
                            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                                selectedStatuses.open
                                    ? (isDark ? 'text-rose-200' : 'text-rose-800')
                                    : (isDark ? 'text-slate-500' : 'text-slate-400')
                            }`}>
                                {isIssuesLoaded ? counts.open : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                            </span>
                        </button>

                        {/* Progress Checkbox Pill */}
                        <button
                            type="button"
                            onClick={() => toggleStatus('in_progress')}
                            className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                                selectedStatuses.in_progress
                                    ? isDark
                                        ? 'bg-sky-950/80 border-sky-500/60 text-sky-300 shadow-sm'
                                        : 'bg-sky-50 border-sky-300 text-sky-800 shadow-xs'
                                    : isDark
                                    ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                                    : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                selectedStatuses.in_progress ? 'bg-sky-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                            }`} />
                            <span className="truncate hidden xs:inline">{isEn ? 'In Progress' : 'Progress'}</span>
                            <span className="truncate xs:hidden">Prog</span>
                            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                                selectedStatuses.in_progress
                                    ? (isDark ? 'text-sky-200' : 'text-sky-800')
                                    : (isDark ? 'text-slate-500' : 'text-slate-400')
                            }`}>
                                {isIssuesLoaded ? counts.inProgress : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                            </span>
                        </button>

                        {/* Pending / Tertunda Checkbox Pill */}
                        <button
                            type="button"
                            onClick={() => toggleStatus('pending')}
                            className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                                selectedStatuses.pending
                                    ? isDark
                                        ? 'bg-amber-950/80 border-amber-500/60 text-amber-300 shadow-sm'
                                        : 'bg-amber-50 border-amber-300 text-amber-800 shadow-xs'
                                    : isDark
                                    ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                                    : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                selectedStatuses.pending ? 'bg-amber-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                            }`} />
                            <span className="truncate">Pending</span>
                            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                                selectedStatuses.pending
                                    ? (isDark ? 'text-amber-200' : 'text-amber-800')
                                    : (isDark ? 'text-slate-500' : 'text-slate-400')
                            }`}>
                                {isIssuesLoaded ? counts.pending : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                            </span>
                        </button>

                        {/* Resolved / Selesai Checkbox Pill */}
                        <button
                            type="button"
                            onClick={() => toggleStatus('resolved')}
                            className={`flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 px-1.5 sm:px-2.5 py-1.5 rounded-lg font-semibold text-[10.5px] sm:text-xs transition-colors duration-150 border ${
                                selectedStatuses.resolved
                                    ? isDark
                                        ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-300 shadow-sm'
                                        : 'bg-emerald-50 border-emerald-300 text-emerald-800 shadow-xs'
                                    : isDark
                                    ? 'bg-transparent border-white/10 text-slate-400 hover:text-slate-200'
                                    : 'bg-transparent border-slate-200 text-slate-500 hover:text-slate-800'
                            }`}
                        >
                            <span className={`hidden sm:inline-block w-1.5 h-1.5 rounded-full shrink-0 ${
                                selectedStatuses.resolved ? 'bg-emerald-500' : (isDark ? 'bg-slate-600' : 'bg-slate-300')
                            }`} />
                            <span className="truncate">{isEn ? 'Resolved' : 'Selesai'}</span>
                            <span className={`font-mono text-[10px] sm:text-[11px] tabular-nums shrink-0 ${
                                selectedStatuses.resolved
                                    ? (isDark ? 'text-emerald-200' : 'text-emerald-800')
                                    : (isDark ? 'text-slate-500' : 'text-slate-400')
                            }`}>
                                {isIssuesLoaded ? counts.resolved : <span className="inline-block w-3 h-2.5 rounded bg-current opacity-30 animate-pulse" />}
                            </span>
                        </button>
                    </div>

                    {/* Quick Presets + Unified Filter Popup (Desktop inline only; consolidated into bottom-right FAB on mobile) */}
                    <div className="hidden sm:flex items-center gap-1.5 w-auto">
                        {[
                            { key: 'all', label: isEn ? 'All' : 'Semua' },
                            { key: 'active', label: isEn ? 'Active' : 'Isu Aktif' },
                            { key: 'resolved', label: isEn ? 'Resolved' : 'Selesai Saja' },
                        ].map((presetOpt) => {
                            const isPresetActive = activeStatusPresetKey === presetOpt.key;
                            return (
                                <button
                                    key={presetOpt.key}
                                    type="button"
                                    onClick={() => setStatusPreset(presetOpt.key)}
                                    aria-pressed={isPresetActive}
                                    className={`px-2.5 py-1 rounded-lg border text-center text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                                        isPresetActive
                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white shadow-xs'
                                            : isDark
                                            ? 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border-white/10'
                                            : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 border-slate-200'
                                    }`}
                                >
                                    {presetOpt.label}
                                </button>
                            );
                        })}

                        <div ref={desktopFilterMenuRef} className="relative">
                            <button
                                type="button"
                                onClick={() => setShowDesktopFilterMenu((prev) => !prev)}
                                aria-expanded={showDesktopFilterMenu}
                                aria-haspopup="dialog"
                                title={isEn ? 'Filter Location, My Reports & Transferred' : 'Filter Lokasi, Laporan Saya & Dialihkan'}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                    activeExtraFilterCount > 0
                                        ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white keep-white shadow-xs'
                                        : isDark
                                        ? 'bg-white/5 hover:bg-white/10 border-white/15 text-slate-200'
                                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                                }`}
                            >
                                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                                <span>Filter</span>
                                {activeExtraFilterCount > 0 && (
                                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums bg-black/25 text-white keep-white">
                                        {activeExtraFilterCount}
                                    </span>
                                )}
                                <ChevronDown
                                    className={`w-3 h-3 opacity-75 shrink-0 transition-transform ${
                                        showDesktopFilterMenu ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>

                            {showDesktopFilterMenu && (
                                <div
                                    role="dialog"
                                    aria-label="Filter"
                                    className={`absolute top-full right-0 mt-2 z-50 w-64 p-3 rounded-2xl border backdrop-blur-xl ${
                                        isDark
                                            ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                                            : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.18)]'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2 mb-2.5">
                                        <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                                            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
                                            <span>Filter</span>
                                        </span>
                                        {activeExtraFilterCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={resetExtraFilters}
                                                className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                                    isDark
                                                        ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                                }`}
                                            >
                                                Reset
                                            </button>
                                        )}
                                    </div>
                                    {renderExtraFilterSections()}
                                </div>
                            )}
                        </div>
                    </div>
                    </div>
                </div>

                {/* DATA PRESENTATION: EMPTY STATE OR ERP TABLE / CARDS */}
                <InitialDeferred
                    data="issues"
                    fallback={<DashboardIssuesSkeleton viewMode={viewMode} isDark={isDark} isCompactCard={isCompactCard} />}
                >
                {filteredIssues.length === 0 ? (
                    <div className="py-16 text-center border rounded-2xl p-6 liquid-glass-card">
                        <div className="w-12 h-12 rounded-full bg-slate-800 text-slate-500 flex items-center justify-center mx-auto mb-3">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h3 className="text-sm font-bold text-slate-300">
                            {isEn ? 'No issues found' : 'Tidak ada masalah ditemukan'}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                            {searchQuery
                                ? (isEn ? `No issues matched the keyword "${searchQuery}".` : `Tidak ditemukan isu yang cocok dengan kata kunci "${searchQuery}".`)
                                : showMyReports
                                ? (isEn ? 'No reports submitted by your account match the active filters.' : 'Tidak ada laporan yang Anda buat pada filter yang sedang aktif.')
                                : showTransferredOut
                                ? (isEn ? 'No transferred tickets match the active filters.' : 'Tidak ada tiket dialihkan pada filter yang sedang aktif.')
                                : selectedMonthFilter !== 'all'
                                ? (isEn ? `No issues found in period "${timeFilterDisplayLabel}".` : `Tidak ada masalah pada periode "${timeFilterDisplayLabel}".`)
                                : selectedLocationFilter !== 'all'
                                ? (isEn ? `No issues found in ${formatMainLocDisplay(selectedLocationFilter)} under active status filters.` : `Tidak ada masalah di lokasi ${formatMainLocDisplay(selectedLocationFilter)} untuk filter status aktif.`)
                                : selectedDeptFilter !== 'all'
                                ? (isEn ? `No issues found for ${formatDeptDisplay(selectedDeptFilter)} department.` : `Tidak ada masalah untuk departemen ${selectedDeptFilter}.`)
                                : (isEn ? 'No issues in the list yet.' : 'Belum ada masalah di dalam daftar.')}
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                            {searchQuery ? (
                                <button
                                    onClick={() => setSearchQuery('')}
                                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                    {isEn ? 'Reset Search' : 'Reset Pencarian'}
                                </button>
                            ) : showMyReports ? (
                                <button
                                    onClick={() => setShowMyReports(false)}
                                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                    {isEn ? 'Turn Off My Reports' : 'Matikan Filter Laporan Saya'}
                                </button>
                            ) : showTransferredOut ? (
                                <button
                                    onClick={() => setShowTransferredOut(false)}
                                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                    {isEn ? 'Turn Off Transferred' : 'Matikan Filter Dialihkan'}
                                </button>
                            ) : selectedMonthFilter !== 'all' ? (
                                <button
                                    onClick={resetTimeFilter}
                                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                    {isEn ? 'Show All Time' : 'Tampilkan Semua Waktu'}
                                </button>
                            ) : selectedLocationFilter !== 'all' ? (
                                <button
                                    onClick={() => setSelectedLocationFilter('all')}
                                    className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                                >
                                    {isEn ? 'Show All Locations' : 'Tampilkan Semua Lokasi'}
                                </button>
                            ) : null}
                        </div>
                    </div>
                ) : viewMode === 'table' ? (
                    /* --- VIEW 1: ERP SPREADSHEET TABLE (HYBRID MOBILE + FULL DESKTOP) --- */
                    <div className="rounded-2xl overflow-hidden border shadow-xl transition-all liquid-glass-card">
                        {/* MOBILE-ONLY HYBRID TABLE SWITCHER & VIEWS (< 768px) */}
                        <div className="md:hidden">
                            {/* Top Switcher Bar: Ringkas vs Geser Penuh */}
                            <div className={`px-3 py-2 border-b flex items-center justify-between gap-2 ${
                                isDark
                                    ? 'bg-slate-900/90 border-slate-700/80 text-slate-300'
                                    : 'bg-slate-50/95 border-slate-200 text-slate-600'
                            }`}>
                                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold min-w-0 truncate">
                                    {mobileTableMode === 'compact' ? (
                                        <span className="truncate">
                                            {isEn
                                                ? `${filteredIssues.length} rows • Tap ▾ to expand`
                                                : `${filteredIssues.length} baris • Ketuk ▾ untuk detail`}
                                        </span>
                                    ) : (
                                        <span className={`inline-flex items-center gap-1 truncate ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                            <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                            <span>{isEn ? 'Swipe columns horizontally' : 'Geser kolom ke samping'}</span>
                                        </span>
                                    )}
                                </div>

                                <div
                                    className={`inline-flex items-center p-0.5 rounded-lg border shrink-0 ${
                                        isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200 shadow-2xs'
                                    }`}
                                    role="group"
                                    aria-label={isEn ? 'Mobile table style' : 'Mode tabel mobile'}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setMobileTableMode('compact')}
                                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                                            mobileTableMode === 'compact'
                                                ? 'bg-emerald-600 text-white keep-white shadow-2xs'
                                                : isDark
                                                ? 'text-slate-400 hover:text-slate-200'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isEn ? 'Compact' : 'Ringkas'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setMobileTableMode('spreadsheet')}
                                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                                            mobileTableMode === 'spreadsheet'
                                                ? 'bg-emerald-600 text-white keep-white shadow-2xs'
                                                : isDark
                                                ? 'text-slate-400 hover:text-slate-200'
                                                : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isEn ? 'Full Swipe' : 'Geser Penuh'}
                                    </button>
                                </div>
                            </div>

                            {mobileTableMode === 'compact' ? (
                                /* --- MOBILE MODE A: COMPACT EXPANDABLE TABLE (ZERO HORIZONTAL SCROLL) --- */
                                <table className="w-full table-fixed text-left text-[11px] border-collapse">
                                    <thead>
                                        <tr className={`font-bold border-b uppercase tracking-wider text-[9.5px] ${
                                            isDark ? 'bg-slate-900/70 text-slate-400 border-slate-700/80' : 'bg-slate-100/90 text-slate-600 border-slate-200'
                                        }`}>
                                            <th className="py-2 pl-3 pr-1.5 w-auto">{isEn ? 'Ticket / Issue' : 'Tiket / Masalah'}</th>
                                            <th className="py-2 px-1.5 w-[88px] text-right">Status</th>
                                            <th className="py-2 pl-0.5 pr-2 w-[30px] text-center" aria-label="Expand" />
                                        </tr>
                                    </thead>
                                    <tbody className={`divide-y ${isDark ? 'divide-slate-700/60' : 'divide-slate-200'}`}>
                                        {filteredIssues.map((issue) => {
                                            const isExpanded = expandedMobileRowId === issue.id;
                                            const etaBadge = visibleColumns.eta ? getEtaBadgeInfo(issue, nowMs, isEn) : null;
                                            const statusStripe = {
                                                open: 'border-l-rose-500',
                                                in_progress: 'border-l-sky-500',
                                                pending: 'border-l-amber-500',
                                                resolved: 'border-l-emerald-500',
                                            }[issue.status] || 'border-l-slate-400';

                                            const targetDepts = issue.target_departments || [];

                                            return (
                                                <React.Fragment key={`m-compact-${issue.id}`}>
                                                    <tr
                                                        onClick={(e) => openDetailIssue(issue, e)}
                                                        className={`border-l-[3px] cursor-pointer transition-all duration-200 ${statusStripe} ${
                                                            selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                                                ? 'opacity-45'
                                                                : isExpanded
                                                                ? isDark
                                                                    ? 'bg-slate-800/70'
                                                                    : 'bg-emerald-50/40'
                                                                : isDark
                                                                ? 'hover:bg-slate-800/40'
                                                                : 'hover:bg-slate-50/80'
                                                        }`}
                                                    >
                                                        {/* Col 1: ID + Title + Micro Meta */}
                                                        <td className="py-2.5 pl-2.5 pr-1.5 align-top min-w-0">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                {visibleColumns.id && (
                                                                    <span className={`font-mono font-bold text-[10px] ${
                                                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                                                    }`}>
                                                                        #{issue.issue_code || ('LEAN-' + issue.id)}
                                                                    </span>
                                                                )}
                                                                {visibleColumns.time && (
                                                                    <span className={`text-[9.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                        • {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                                                    </span>
                                                                )}
                                                            </div>

                                                            {visibleColumns.title && (
                                                                <p className={`mt-0.5 font-bold text-[11.5px] leading-snug line-clamp-1 ${
                                                                    isDark ? 'text-white' : 'text-slate-900'
                                                                }`}>
                                                                    {issue.title}
                                                                </p>
                                                            )}

                                                            <div className="mt-1 flex items-center gap-1 flex-wrap">
                                                                {visibleColumns.location && issue.location && renderLocationBadge(issue, 'mobile-compact')}
                                                                {visibleColumns.dept && targetDepts.length > 0 && (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-semibold border truncate max-w-[90px] ${
                                                                        isDark
                                                                            ? 'bg-slate-800 border-slate-700 text-slate-300'
                                                                            : 'bg-slate-100 border-slate-200 text-slate-700'
                                                                    }`}>
                                                                        {formatDeptDisplay(targetDepts[0])}{targetDepts.length > 1 ? ` +${targetDepts.length - 1}` : ''}
                                                                    </span>
                                                                )}
                                                                {issue.pending_transfer?.to_department ? (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border inline-flex items-center gap-0.5 ${
                                                                        isDark
                                                                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                            : 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    }`}>
                                                                        <Clock className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Pending ACC' : 'Menunggu ACC'} ➔ {formatDeptDisplay(issue.pending_transfer.to_department)}
                                                                    </span>
                                                                ) : isTransferredOutForCurrentView(issue) ? (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border inline-flex items-center gap-0.5 ${
                                                                        isDark
                                                                            ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                                                                            : 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                                                    }`}>
                                                                        <ArrowRightLeft className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Sent' : 'Dialihkan'} ➔ {targetDepts.map(formatDeptDisplay).join(', ')}
                                                                    </span>
                                                                ) : getPendingAccDept(issue) && (
                                                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border inline-flex items-center gap-0.5 ${
                                                                        isDark
                                                                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                                                            : 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    }`}>
                                                                        <BellRing className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Needs ACC' : 'Perlu ACC'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Col 2: Status + Mini ETA */}
                                                        <td className="py-2.5 px-1.5 align-top text-right whitespace-nowrap">
                                                            <div className="inline-flex flex-col items-end gap-1">
                                                                {visibleColumns.status && (
                                                                    <>
                                                                        {issue.status === 'open' && (
                                                                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold inline-flex items-center gap-1 border ${
                                                                                isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                                                            }`}>
                                                                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                                                Open
                                                                            </span>
                                                                        )}
                                                                        {issue.status === 'in_progress' && (
                                                                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold inline-flex items-center gap-1 border ${
                                                                                isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                                            }`}>
                                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                                                {isEn ? 'Prog' : 'Progress'}
                                                                            </span>
                                                                        )}
                                                                        {issue.status === 'pending' && (
                                                                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold inline-flex items-center gap-1 border ${
                                                                                isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                                                            }`}>
                                                                                <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                                                                Pending
                                                                            </span>
                                                                        )}
                                                                        {issue.status === 'resolved' && (
                                                                            <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold inline-flex items-center gap-1 border ${
                                                                                isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                                            }`}>
                                                                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                                                                {isEn ? 'Done' : 'Selesai'}
                                                                            </span>
                                                                        )}
                                                                    </>
                                                                )}

                                                                {etaBadge && (
                                                                    <span
                                                                        className={`px-1.5 py-0.2 rounded border text-[8.5px] font-bold truncate max-w-[82px] ${getEtaChipClasses(etaBadge)}`}
                                                                        title={etaBadge.formattedFullTarget}
                                                                    >
                                                                        {(etaBadge.state === 'owner_escalated' || etaBadge.state === 'group_escalated')
                                                                            ? (isEn ? 'Escalated' : 'Eskalasi')
                                                                            : etaBadge.formattedTarget}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Col 3: Expand Drawer Chevron */}
                                                        <td
                                                            className="py-2.5 pl-0.5 pr-1.5 align-middle text-center"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setExpandedMobileRowId(isExpanded ? null : issue.id);
                                                            }}
                                                        >
                                                            <button
                                                                type="button"
                                                                aria-expanded={isExpanded}
                                                                aria-label={isEn ? 'Toggle row details' : 'Buka/tutup detail baris'}
                                                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                                                    isExpanded
                                                                        ? isDark
                                                                            ? 'bg-emerald-500/20 text-emerald-300'
                                                                            : 'bg-emerald-100 text-emerald-700'
                                                                        : isDark
                                                                        ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                                                                        : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
                                                                }`}
                                                            >
                                                                <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                                            </button>
                                                        </td>
                                                    </tr>

                                                    {/* Expanded Inline Sub-Row */}
                                                    {isExpanded && (
                                                        <tr className={`border-l-[3px] ${statusStripe} ${
                                                            isDark ? 'bg-slate-900/70' : 'bg-slate-50/90'
                                                        }`}>
                                                            <td colSpan={3} className="px-3 pb-3 pt-1.5 space-y-2.5">
                                                                {visibleColumns.desc && issue.description && (
                                                                    <p className={`text-[11px] leading-relaxed p-2 rounded-lg border ${
                                                                        isDark
                                                                            ? 'bg-slate-950/60 border-slate-800 text-slate-300'
                                                                            : 'bg-white border-slate-200 text-slate-700'
                                                                    }`}>
                                                                        {issue.description}
                                                                    </p>
                                                                )}

                                                                <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                                                                    {visibleColumns.reporter && (
                                                                        <div>
                                                                            <span className={`block text-[9px] uppercase font-bold ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                                                {isEn ? 'Reporter' : 'Pelapor'}
                                                                            </span>
                                                                            <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                                                {issue.reporter_name}
                                                                            </span>
                                                                            {issue.reporter_dept && (
                                                                                <span className={`block text-[9.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                                    {formatDeptDisplay(issue.reporter_dept)}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    )}

                                                                    {visibleColumns.location && (
                                                                        <div>
                                                                            <span className={`block text-[9px] uppercase font-bold ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                                                {isEn ? 'Location' : 'Lokasi'}
                                                                            </span>
                                                                            <span className={`font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                                                                                {issue.location || '-'}
                                                                            </span>
                                                                        </div>
                                                                    )}

                                                                    {visibleColumns.dept && targetDepts.length > 0 && (
                                                                        <div className="col-span-2">
                                                                            <span className={`block text-[9px] uppercase font-bold mb-1 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                                                {isEn ? 'Assigned Department' : 'Departemen Penangan'}
                                                                            </span>
                                                                            <div className="flex flex-wrap gap-1">
                                                                                {targetDepts.map((dept) => (
                                                                                    <span
                                                                                        key={dept}
                                                                                        className={`px-2 py-0.5 rounded text-[9.5px] font-semibold border ${
                                                                                            isDark
                                                                                                ? 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                                                                                                : 'bg-slate-100 border-slate-300 text-slate-800'
                                                                                        }`}
                                                                                    >
                                                                                        {formatDeptDisplay(dept)}
                                                                                    </span>
                                                                                ))}
                                                                            </div>
                                                                        </div>
                                                                    )}

                                                                    {etaBadge && (
                                                                        <div className="col-span-2">
                                                                            <span className={`block text-[9px] uppercase font-bold mb-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                                                {isEn ? 'Target Completion (ETA)' : 'Target Selesai (ETA)'}
                                                                            </span>
                                                                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold ${getEtaChipClasses(etaBadge)}`}>
                                                                                <CalendarClock className="w-3 h-3 shrink-0" />
                                                                                <span>{etaBadge.formattedTarget} • {etaBadge.statusLabel}</span>
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>

                                                                {visibleColumns.photo && issue.image_url && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setLightboxImage(issue.image_url);
                                                                        }}
                                                                        className={`inline-flex items-center gap-2 p-1.5 pr-2.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                                                                            isDark
                                                                                ? 'border-slate-700 bg-slate-900/80 text-emerald-300'
                                                                                : 'border-slate-300 bg-white/90 text-emerald-700'
                                                                        }`}
                                                                    >
                                                                        <img src={issue.image_url} alt="" loading="lazy" decoding="async" className="w-8 h-8 rounded object-cover" />
                                                                        <span className="inline-flex items-center gap-1">
                                                                            <Eye className="w-3 h-3" />
                                                                            {isEn ? 'View Evidence Photo' : 'Lihat Foto Bukti'}
                                                                        </span>
                                                                    </button>
                                                                )}

                                                                <div className={`flex items-center justify-between gap-2 pt-1.5 border-t ${
                                                                    isDark ? 'border-slate-800' : 'border-slate-200/80'
                                                                }`}>
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => openDetailIssue(issue, e)}
                                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-bold text-[10.5px] shadow-xs cursor-pointer"
                                                                    >
                                                                        <Eye className="w-3 h-3" />
                                                                        <span>{isEn ? 'Full Details' : 'Lihat Rincian'}</span>
                                                                    </button>

                                                                    {currentUser?.is_admin ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                openDeleteModal(issue);
                                                                            }}
                                                                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer ${
                                                                                isDark
                                                                                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                                            }`}
                                                                        >
                                                                            <Trash2 className="w-3 h-3" />
                                                                            <span>{isEn ? 'Delete' : 'Hapus'}</span>
                                                                        </button>
                                                                    ) : (
                                                                        <span
                                                                            className={`inline-flex items-center gap-1 text-[10px] italic cursor-help ${
                                                                                isDark ? 'text-slate-500' : 'text-slate-400'
                                                                            }`}
                                                                            title={
                                                                                isEn
                                                                                    ? 'Only Admin can delete (soft delete) tickets. Contact Admin if submitted by mistake.'
                                                                                    : 'Hanya Admin yang dapat menghapus tiket. Hubungi Admin jika terjadi salah input.'
                                                                            }
                                                                        >
                                                                            <Lock className="w-3 h-3 shrink-0" />
                                                                            <span>{isEn ? 'Delete: Admin only' : 'Hapus: Khusus Admin'}</span>
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </React.Fragment>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                /* --- MOBILE MODE B: STICKY-COLUMN SPREADSHEET (STATUS PULLED FORWARD) --- */
                                <div className="relative">
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-[10.5px] border-collapse">
                                            <thead>
                                                <tr className={`font-medium border-b text-[11px] ${
                                                    isDark ? 'bg-[#151619] text-slate-400 border-white/10' : 'bg-slate-50 text-slate-600 border-slate-200'
                                                }`}>
                                                    <th className={`sticky left-0 z-20 py-2 px-2.5 min-w-[148px] max-w-[162px] border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.18)] ${
                                                        isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-slate-100 border-slate-200'
                                                    }`}>
                                                        {isEn ? 'ID & Issue' : 'ID & Masalah'}
                                                    </th>
                                                    {visibleColumns.status && <th className="py-2 px-2 whitespace-nowrap">Status</th>}
                                                    {visibleColumns.location && <th className="py-2 px-2 whitespace-nowrap">{isEn ? 'Location' : 'Lokasi'}</th>}
                                                    {visibleColumns.dept && <th className="py-2 px-2 whitespace-nowrap">{isEn ? 'Department' : 'Departemen'}</th>}
                                                    {visibleColumns.eta && <th className="py-2 px-2 whitespace-nowrap">{isEn ? 'Target ETA' : 'Target Selesai'}</th>}
                                                    {visibleColumns.reporter && <th className="py-2 px-2 whitespace-nowrap">{isEn ? 'Reporter' : 'Pelapor'}</th>}
                                                    {visibleColumns.desc && <th className="py-2 px-2 min-w-[140px]">{isEn ? 'Description' : 'Deskripsi'}</th>}
                                                    {visibleColumns.photo && <th className="py-2 px-1.5 text-center whitespace-nowrap">{isEn ? 'Photo' : 'Foto'}</th>}
                                                    {visibleColumns.time && <th className="py-2 px-2 whitespace-nowrap">{isEn ? 'Time' : 'Waktu'}</th>}
                                                    {visibleColumns.actions && <th className="py-2 px-2 text-center whitespace-nowrap">{isEn ? 'Action' : 'Aksi'}</th>}
                                                </tr>
                                            </thead>
                                            <tbody className={`divide-y font-medium ${isDark ? 'divide-slate-700/60' : 'divide-slate-200'}`}>
                                                {filteredIssues.map((issue) => {
                                                    const etaBadge = visibleColumns.eta ? getEtaBadgeInfo(issue, nowMs, isEn) : null;

                                                    return (
                                                        <tr
                                                            key={`m-sheet-${issue.id}`}
                                                            onClick={(e) => openDetailIssue(issue, e)}
                                                            className={`cursor-pointer transition-all duration-200 ${
                                                                selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                                                    ? 'opacity-45'
                                                                    : isDark ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            {/* Sticky First Column: ID + Title */}
                                                            <td className={`sticky left-0 z-10 py-2 px-2.5 min-w-[148px] max-w-[162px] border-r shadow-[4px_0_8px_-4px_rgba(0,0,0,0.16)] ${
                                                                isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-white border-slate-200'
                                                            }`}>
                                                                {visibleColumns.id && (
                                                                    <div className={`font-mono font-bold text-[10px] leading-tight ${
                                                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                                                    }`}>
                                                                        #{issue.issue_code || ('LEAN-' + issue.id)}
                                                                    </div>
                                                                )}
                                                                {visibleColumns.title && (
                                                                    <div className={`font-semibold text-[11px] leading-snug line-clamp-1 mt-0.5 ${
                                                                        isDark ? 'text-white' : 'text-slate-900'
                                                                    }`} title={issue.title}>
                                                                        {issue.title}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            {/* Col 2: Status (Pulled Forward) */}
                                                            {visibleColumns.status && (
                                                                <td className="py-2 px-2 whitespace-nowrap">
                                                                    {issue.status === 'open' && (
                                                                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold inline-flex items-center gap-1 border ${
                                                                            isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                                                        }`}>
                                                                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                                            Open
                                                                        </span>
                                                                    )}
                                                                    {issue.status === 'in_progress' && (
                                                                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold inline-flex items-center gap-1 border ${
                                                                            isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                                        }`}>
                                                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                                            {isEn ? 'Progress' : 'Progress'}
                                                                        </span>
                                                                    )}
                                                                    {issue.status === 'pending' && (
                                                                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold inline-flex items-center gap-1 border ${
                                                                            isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                                                        }`}>
                                                                            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                                                            Pending
                                                                        </span>
                                                                    )}
                                                                    {issue.status === 'resolved' && (
                                                                        <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold inline-flex items-center gap-1 border ${
                                                                            isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                                        }`}>
                                                                            <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                                                            {isEn ? 'Resolved' : 'Selesai'}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            )}

                                                            {/* Col 3: Location */}
                                                            {visibleColumns.location && (
                                                                <td className="py-2 px-2 whitespace-nowrap">
                                                                    {renderLocationBadge(issue, 'mobile-sheet')}
                                                                </td>
                                                            )}

                                                            {/* Col 4: Department */}
                                                            {visibleColumns.dept && (
                                                                <td className="py-2 px-2 whitespace-nowrap">
                                                                    <div className="flex flex-wrap gap-1">
                                                                        {(issue.target_departments || []).map((dept) => (
                                                                            <span
                                                                                key={dept}
                                                                                className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                                                                                    isDark
                                                                                        ? 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                                                                                        : 'bg-slate-100 border-slate-300 text-slate-800'
                                                                                }`}
                                                                            >
                                                                                {formatDeptDisplay(dept)}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </td>
                                                            )}

                                                            {/* Col 5: Target ETA */}
                                                            {visibleColumns.eta && (
                                                                <td className="py-2 px-2 whitespace-nowrap">
                                                                    {etaBadge ? (
                                                                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold ${getEtaChipClasses(etaBadge)}`}>
                                                                            <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                                                            <span>{etaBadge.formattedTarget}</span>
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-slate-400 text-[10px]">—</span>
                                                                    )}
                                                                </td>
                                                            )}

                                                            {/* Col 6: Reporter */}
                                                            {visibleColumns.reporter && (
                                                                <td className="py-2 px-2 whitespace-nowrap">
                                                                    <div className={`font-semibold text-[10.5px] leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                                        {issue.reporter_name}
                                                                    </div>
                                                                    <div className={`text-[9px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                        {issue.reporter_dept ? formatDeptDisplay(issue.reporter_dept) : (isEn ? 'Staff' : 'Staf')}
                                                                    </div>
                                                                </td>
                                                            )}

                                                            {/* Col 7: Description */}
                                                            {visibleColumns.desc && (
                                                                <td className={`py-2 px-2 max-w-[160px] truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                                    {issue.description || <span className="text-slate-400 italic">-</span>}
                                                                </td>
                                                            )}

                                                            {/* Col 8: Photo */}
                                                            {visibleColumns.photo && (
                                                                <td className="py-2 px-1.5 text-center">
                                                                    {issue.image_url ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                setLightboxImage(issue.image_url);
                                                                            }}
                                                                            className={`w-7 h-7 rounded overflow-hidden border inline-block ${
                                                                                isDark ? 'border-slate-700' : 'border-slate-300'
                                                                            }`}
                                                                        >
                                                                            <img src={issue.image_url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                                        </button>
                                                                    ) : (
                                                                        <span className="text-slate-400 text-[10px]">-</span>
                                                                    )}
                                                                </td>
                                                            )}

                                                            {/* Col 9: Time */}
                                                            {visibleColumns.time && (
                                                                <td className={`py-2 px-2 whitespace-nowrap text-[9.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                    {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                                                </td>
                                                            )}

                                                            {/* Col 10: Delete Action */}
                                                            {visibleColumns.actions && (
                                                                <td className="py-2 px-2 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                                                    {currentUser?.is_admin ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openDeleteModal(issue)}
                                                                            className={`p-1 rounded-md border ${
                                                                                isDark
                                                                                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                                                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                                                            }`}
                                                                        >
                                                                            <Trash2 className="w-3 h-3" />
                                                                        </button>
                                                                    ) : (
                                                                        <span
                                                                            className={`inline-flex items-center justify-center p-1 rounded-md cursor-help ${
                                                                                isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'
                                                                            }`}
                                                                            title={
                                                                                isEn
                                                                                    ? 'Only Admin can delete tickets'
                                                                                    : 'Hanya Admin yang dapat menghapus tiket'
                                                                            }
                                                                            aria-label={isEn ? 'Delete restricted to Admin' : 'Hapus dibatasi khusus Admin'}
                                                                        >
                                                                            <Lock className="w-3 h-3 opacity-65" />
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            )}
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                    {/* Subtle right-edge scroll fade cue */}
                                    <div className={`pointer-events-none absolute top-0 right-0 bottom-0 w-4 bg-gradient-to-l ${
                                        isDark ? 'from-slate-950/60 to-transparent' : 'from-slate-200/60 to-transparent'
                                    }`} />
                                </div>
                            )}
                        </div>

                        {/* DESKTOP FULL 11-COLUMN ERP SPREADSHEET TABLE (md+) */}
                        <div className="hidden md:block overflow-x-auto">
                            {['id', 'photo', 'title', 'location', 'dept', 'reporter', 'desc', 'status', 'eta', 'time', 'actions'].some((k) => Boolean(visibleColumns[k])) ? (
                            <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                    <tr className={`font-medium border-b text-xs ${
                                        isDark ? 'bg-[#151619] text-slate-400 border-white/10' : 'bg-slate-50 text-slate-600 border-slate-200'
                                    }`}>
                                        {visibleColumns.id && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Issue ID' : 'ID Isu'}</th>}
                                        {visibleColumns.photo && <th className="py-2.5 px-1 text-center whitespace-nowrap">{isEn ? 'Photo' : 'Foto'}</th>}
                                        {visibleColumns.title && <th className="py-2.5 px-2 min-w-[110px] max-w-[160px]">{isEn ? 'Issue Title' : 'Judul Masalah'}</th>}
                                        {visibleColumns.location && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Location' : 'Lokasi'}</th>}
                                        {visibleColumns.dept && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Department' : 'Departemen'}</th>}
                                        {visibleColumns.reporter && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Reporter' : 'Pelapor'}</th>}
                                        {visibleColumns.desc && <th className="py-2.5 px-2 min-w-[130px] max-w-[180px]">{isEn ? 'Description' : 'Deskripsi'}</th>}
                                        {visibleColumns.status && <th className="py-2.5 px-2 whitespace-nowrap">Status</th>}
                                        {visibleColumns.eta && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Est. Completion' : 'Target Selesai'}</th>}
                                        {visibleColumns.time && <th className="py-2.5 px-2 whitespace-nowrap">{isEn ? 'Time' : 'Waktu'}</th>}
                                        {visibleColumns.actions && <th className="py-2.5 px-1.5 text-center whitespace-nowrap">{isEn ? 'Action' : 'Aksi'}</th>}
                                    </tr>
                                </thead>
                                <tbody className={`divide-y font-medium ${
                                    isDark ? 'divide-slate-700/60' : 'divide-slate-200'
                                }`}>
                                    {filteredIssues.map((issue) => {
                                        return (
                                            <tr
                                                key={issue.id}
                                                onClick={(e) => openDetailIssue(issue, e)}
                                                className={`cursor-pointer transition-all duration-200 group ${
                                                    selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                                        ? 'opacity-45'
                                                        : isDark ? 'hover:bg-slate-700/50' : 'hover:bg-slate-50'
                                                }`}
                                                title={isEn ? 'Click row to view full issue details' : 'Klik baris untuk melihat rincian lengkap isu'}
                                            >
                                                {/* ID ISU */}
                                                {visibleColumns.id && (
                                                    <td className={`py-2 px-2 font-mono font-bold whitespace-nowrap text-[11px] ${
                                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                                    }`}>
                                                        #{issue.issue_code || ('LEAN-' + issue.id)}
                                                    </td>
                                                )}

                                                {/* FOTO BUKTI */}
                                                {visibleColumns.photo && (
                                                    <td className="py-2 px-1 text-center">
                                                        {issue.image_url ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setLightboxImage(issue.image_url);
                                                                }}
                                                                className={`w-8 h-8 rounded-md overflow-hidden border inline-block transition-colors ${
                                                                    isDark ? 'border-slate-700 hover:border-emerald-500' : 'border-slate-300 hover:border-emerald-500'
                                                                }`}
                                                                title={isEn ? 'Click to view photo' : 'Klik untuk lihat foto'}
                                                            >
                                                                <img src={issue.image_url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                                                            </button>
                                                        ) : (
                                                            <span className="text-slate-400 text-[10px] italic">-</span>
                                                        )}
                                                    </td>
                                                )}

                                                {/* JUDUL MASALAH */}
                                                {visibleColumns.title && (
                                                    <td className={`py-2 px-2 font-semibold leading-snug max-w-[160px] truncate ${
                                                        isDark ? 'text-white' : 'text-slate-900'
                                                    }`} title={issue.title}>
                                                        {issue.title}
                                                    </td>
                                                )}

                                                {/* LOKASI */}
                                                {visibleColumns.location && (
                                                    <td className="py-2 px-2 whitespace-nowrap">
                                                        {renderLocationBadge(issue, 'table')}
                                                    </td>
                                                )}

                                                {/* DEPARTEMEN TUJUAN */}
                                                {visibleColumns.dept && (
                                                    <td className="py-2 px-2 whitespace-nowrap">
                                                        <div className="flex flex-wrap gap-1">
                                                            {(issue.target_departments || []).map((dept) => (
                                                                <span
                                                                    key={dept}
                                                                    className={`px-2 py-0.5 rounded text-[9.5px] font-semibold border ${
                                                                        isDark
                                                                            ? 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                                                                            : 'bg-slate-100 border-slate-300 text-slate-800'
                                                                    }`}
                                                                >
                                                                    {formatDeptDisplay(dept)}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </td>
                                                )}

                                                {/* NAMA PELAPOR */}
                                                {visibleColumns.reporter && (
                                                    <td className="py-2 px-2 whitespace-nowrap">
                                                        <div className={`font-semibold leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {issue.reporter_name}
                                                        </div>
                                                        <div className={`text-[9px] leading-tight ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                            {issue.reporter_dept ? formatDeptDisplay(issue.reporter_dept) : (isEn ? 'Staff' : 'Staf')}
                                                        </div>
                                                    </td>
                                                )}

                                                {/* DESKRIPSI */}
                                                {visibleColumns.desc && (
                                                    <td className={`py-2 px-2 text-[11px] max-w-[180px] truncate ${
                                                        isDark ? 'text-slate-300' : 'text-slate-600'
                                                    }`} title={issue.description}>
                                                        {issue.description || <span className="text-slate-400 italic">{isEn ? 'No description' : 'Tidak ada keterangan'}</span>}
                                                    </td>
                                                )}

                                                {/* STATUS BADGE */}
                                                {visibleColumns.status && (
                                                    <td className="py-2 px-2 whitespace-nowrap">
                                                        {issue.status === 'open' && (
                                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                                isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                                            }`}>
                                                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                                Open
                                                            </span>
                                                        )}
                                                        {issue.status === 'in_progress' && (
                                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                                isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                            }`}>
                                                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                                {isEn ? 'In Progress' : 'Progress'}
                                                            </span>
                                                        )}
                                                        {issue.status === 'pending' && (
                                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                                isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                                            }`}>
                                                                <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                                                                Pending
                                                            </span>
                                                        )}
                                                        {issue.status === 'resolved' && (
                                                            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 border ${
                                                                isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                            }`}>
                                                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                                                                {isEn ? 'Resolved' : 'Selesai'}
                                                            </span>
                                                        )}
                                                        {visibleColumns.accNotif && (
                                                            issue.pending_transfer?.to_department ? (
                                                                <div className="mt-1">
                                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold inline-flex items-center gap-1 border ${
                                                                        isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    }`}>
                                                                        <Clock className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Pending ACC' : 'Menunggu ACC'} ➔ {formatDeptDisplay(issue.pending_transfer.to_department)}
                                                                    </span>
                                                                </div>
                                                            ) : isTransferredOutForCurrentView(issue) ? (
                                                                <div className="mt-1">
                                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold inline-flex items-center gap-1 border ${
                                                                        isDark ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' : 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                                                    }`}>
                                                                        <ArrowRightLeft className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Sent' : 'Dialihkan'} ➔ {(issue.target_departments || []).map(formatDeptDisplay).join(', ')}
                                                                    </span>
                                                                </div>
                                                            ) : getPendingAccDept(issue) && (
                                                                <div className="mt-1">
                                                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold inline-flex items-center gap-1 border ${
                                                                        isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    }`}>
                                                                        <BellRing className="w-2.5 h-2.5 shrink-0" />
                                                                        {isEn ? 'Needs ACC' : 'Perlu ACC'}
                                                                    </span>
                                                                </div>
                                                            )
                                                        )}
                                                    </td>
                                                )}

                                                {/* PERKIRAAN WAKTU SELESAI (ETA) */}
                                                {visibleColumns.eta && (() => {
                                                    const etaBadge = getEtaBadgeInfo(issue, nowMs, isEn);
                                                    return (
                                                        <td className="py-2 px-2 whitespace-nowrap">
                                                            {etaBadge ? (
                                                                <div
                                                                    className={`inline-flex flex-col gap-0.5 px-1.5 py-0.5 rounded border text-[9.5px] leading-tight ${getEtaChipClasses(etaBadge)}`}
                                                                    title={etaBadge.formattedFullTarget}
                                                                >
                                                                    <span className="font-bold flex items-center gap-1">
                                                                        <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                                                        <span>{etaBadge.formattedTarget}</span>
                                                                    </span>
                                                                    <span className="text-[9px] font-semibold opacity-90">
                                                                        {etaBadge.statusLabel}
                                                                    </span>
                                                                </div>
                                                            ) : (
                                                                <span className="text-slate-400 text-[10px] italic">—</span>
                                                            )}
                                                        </td>
                                                    );
                                                })()}

                                                {/* WAKTU PELAPORAN */}
                                                {visibleColumns.time && (
                                                    <td className={`py-2 px-2 whitespace-nowrap text-[10px] ${
                                                        isDark ? 'text-slate-400' : 'text-slate-500'
                                                    }`}>
                                                        {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                                    </td>
                                                )}

                                                {/* AKSI HAPUS */}
                                                {visibleColumns.actions && (
                                                    <td className="py-2 px-1.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                                        {currentUser?.is_admin ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openDeleteModal(issue)}
                                                                className={`p-1 rounded-md border transition ${
                                                                    isDark
                                                                        ? 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30 hover:border-rose-500/60'
                                                                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                                                }`}
                                                                title={isEn ? 'Delete / Hide Ticket' : 'Hapus / Sembunyikan Tiket'}
                                                            >
                                                                <Trash2 className="w-3 h-3" />
                                                            </button>
                                                        ) : (
                                                            <span
                                                                className={`inline-flex items-center justify-center p-1 rounded-md cursor-help ${
                                                                    isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'
                                                                }`}
                                                                title={
                                                                    isEn
                                                                        ? 'Only Admin can delete tickets'
                                                                        : 'Hanya Admin yang dapat menghapus tiket'
                                                                }
                                                                aria-label={isEn ? 'Delete restricted to Admin' : 'Hapus dibatasi khusus Admin'}
                                                            >
                                                                <Lock className="w-3 h-3 opacity-65" />
                                                            </span>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            ) : (
                                <div className={`p-8 text-center space-y-2.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    <EyeOff className="w-6 h-6 mx-auto opacity-60" />
                                    <p className="text-xs font-semibold">
                                        {isEn ? 'All table columns are hidden.' : 'Semua kolom tabel disembunyikan.'}
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setShowColumnModal(true)}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-bold transition-colors cursor-pointer"
                                    >
                                        {isEn ? 'Customize Displayed Fields' : 'Atur Tampilan Data'}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    /* --- VIEW 2: VISUAL CARD VIEW (MODERN RESPONSIVE GRID - OPTION 1 & 2) --- */
                    <div className={`grid ${CARD_GRID_CLASSES[cardGridCols] || CARD_GRID_CLASSES[3]}`}>
                        {filteredIssues.map((issue) => {
                            const statusMeta = {
                                open: {
                                    borderLeft: 'border-l-rose-500 hover:border-l-rose-600',
                                    topBar: 'bg-rose-500',
                                    headerBg: isDark ? 'bg-rose-950/20' : 'bg-rose-50/60',
                                    pill: 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30',
                                    dot: 'bg-rose-500',
                                    label: 'Open',
                                },
                                in_progress: {
                                    borderLeft: 'border-l-sky-500 hover:border-l-sky-600',
                                    topBar: 'bg-sky-500',
                                    headerBg: isDark ? 'bg-sky-950/20' : 'bg-sky-50/60',
                                    pill: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
                                    dot: 'bg-sky-500',
                                    label: isEn ? 'In Progress' : 'Progress',
                                },
                                pending: {
                                    borderLeft: 'border-l-amber-500 hover:border-l-amber-600',
                                    topBar: 'bg-amber-500',
                                    headerBg: isDark ? 'bg-amber-950/20' : 'bg-amber-50/60',
                                    pill: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
                                    dot: 'bg-amber-500',
                                    label: 'Pending',
                                },
                                resolved: {
                                    borderLeft: 'border-l-emerald-500 hover:border-l-emerald-600',
                                    topBar: 'bg-emerald-500',
                                    headerBg: isDark ? 'bg-emerald-950/20' : 'bg-emerald-50/60',
                                    pill: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
                                    dot: 'bg-emerald-500',
                                    label: isEn ? 'Resolved' : 'Selesai',
                                },
                            }[issue.status] || {
                                borderLeft: 'border-l-slate-400 hover:border-l-slate-500',
                                topBar: 'bg-slate-400',
                                headerBg: isDark ? 'bg-slate-900/30' : 'bg-slate-50/60',
                                pill: 'bg-slate-500/15 text-slate-500 dark:text-slate-300 border-slate-500/30',
                                dot: 'bg-slate-400',
                                label: issue.status || 'Unknown',
                            };

                            const isResolved = issue.status === 'resolved';
                            const primaryHandlingDept =
                                (Array.isArray(issue.target_departments) && issue.target_departments[0]) ||
                                issue.department ||
                                '';
                            const cardAccent =
                                cardColorMode === 'department'
                                    ? getDepartmentCardAccent(primaryHandlingDept, isDark)
                                    : statusMeta;
                            const hasAccOrTransferBadge = Boolean(
                                isTransferredOutForCurrentView(issue) ||
                                    (issue.transfer_history && issue.transfer_history.length > 0) ||
                                    issue.pending_transfer?.to_department ||
                                    getPendingAccDept(issue)
                            );
                            const showCardHeader = Boolean(
                                visibleColumns.id ||
                                    visibleColumns.status ||
                                    visibleColumns.time ||
                                    (visibleColumns.actions && currentUser?.is_admin) ||
                                    (visibleColumns.accNotif && hasAccOrTransferBadge)
                            );
                            const hasWorkersChip = Boolean(
                                visibleColumns.workers &&
                                    ((Array.isArray(issue.active_workers) && issue.active_workers.length > 0) ||
                                        issue.claimed_by_name)
                            );
                            const hasResolvedChip = Boolean(visibleColumns.resolvedBadge && isResolved);
                            const showCardFooter = Boolean(
                                visibleColumns.reporter || hasWorkersChip || hasResolvedChip
                            );

                            return (
                                <div
                                    key={issue.id}
                                    data-issue-card={issue.id}
                                    onClick={(e) => openDetailIssue(issue, e)}
                                    className={`relative border-2 transition-[border-color,background-color,opacity,transform] duration-150 cursor-pointer flex flex-col overflow-hidden group liquid-glass-card liquid-glass-interactive ${
                                        isCompactCard ? 'rounded-xl border-l-[5px]' : 'rounded-2xl border-l-[6px]'
                                    } ${cardAccent.borderLeft} ${
                                        selectedDetailIssue?.id === issue.id && !isDetailModalClosing
                                            ? 'opacity-35 scale-[0.98] pointer-events-none'
                                            : ''
                                    }`}
                                    title={isEn ? 'Click card to view full issue details' : 'Klik kartu untuk melihat rincian lengkap isu'}
                                >
                                    {/* Top Status / Department Accent Bar */}
                                    <div className={`${isCompactCard ? 'h-1' : 'h-1.5'} w-full shrink-0 ${cardAccent.topBar}`} />

                                    <div className="flex-1 flex flex-col">
                                        {/* Signature Card Header Plate: Monospace Ticket ID + Tinted Status Pill */}
                                        {showCardHeader && (
                                        <div className={`${isCompactCard ? 'px-3 py-2.5' : 'px-4 py-3'} border-b transition-colors ${cardAccent.headerBg} ${
                                            isDark ? 'border-white/10' : 'border-slate-200/80'
                                        }`}>
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    {/* ID Isu */}
                                                    {visibleColumns.id && (
                                                        <span className={`font-mono font-medium tabular-nums text-xs ${
                                                            isDark ? 'text-slate-300' : 'text-slate-700'
                                                        }`}>
                                                            #{issue.issue_code || ('LEAN-' + issue.id)}
                                                        </span>
                                                    )}

                                                    {/* Status Badge */}
                                                    {visibleColumns.status && (
                                                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold inline-flex items-center gap-1 ${statusMeta.pill}`}>
                                                            {issue.status === 'resolved' ? (
                                                                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                                                            ) : (
                                                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                                            )}
                                                            <span>{statusMeta.label}</span>
                                                        </span>
                                                    )}

                                                    {/* Transfer / Receipt Badges */}
                                                    {visibleColumns.accNotif && (
                                                        isTransferredOutForCurrentView(issue) ? (
                                                            <span
                                                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1 ${
                                                                    isDark
                                                                        ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                                                        : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                                                }`}
                                                                title={isEn ? 'Transferred out to another department (Read-Only)' : 'Dialihkan ke departemen lain (Mode Lihat Saja)'}
                                                            >
                                                                <ArrowRightLeft className="w-3 h-3 text-indigo-400 shrink-0" />
                                                                <span>
                                                                    {isEn ? 'Sent to' : 'Ke'} {(issue.target_departments || []).map(formatDeptDisplay).join(', ')}
                                                                </span>
                                                            </span>
                                                        ) : (
                                                            <>
                                                                {issue.transfer_history && issue.transfer_history.length > 0 && (
                                                                    <span
                                                                        className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/25 flex items-center gap-1 tabular-nums"
                                                                        title={isEn
                                                                            ? `Transferred ${issue.transfer_history.length} time(s)`
                                                                            : `Dialihkan ${issue.transfer_history.length} kali`}
                                                                    >
                                                                        <RotateCcw className="w-3 h-3 shrink-0" />
                                                                        <span>{issue.transfer_history.length}x</span>
                                                                    </span>
                                                                )}
                                                                {issue.pending_transfer?.to_department ? (
                                                                    <span
                                                                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1 ${
                                                                            isDark
                                                                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                                                        }`}
                                                                        title={isEn ? 'Transfer request awaiting destination ACC' : 'Pengajuan pengalihan menunggu ACC departemen tujuan'}
                                                                    >
                                                                        <Clock className="w-3 h-3 shrink-0" />
                                                                        <span>{isEn ? 'Pending ACC' : 'Menunggu ACC'} · {formatDeptDisplay(issue.pending_transfer.to_department)}</span>
                                                                    </span>
                                                                ) : getPendingAccDept(issue) && (
                                                                    <span
                                                                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border flex items-center gap-1 ${
                                                                            isDark
                                                                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                                                        }`}
                                                                        title={isEn ? 'Awaiting receiving department confirmation (ACC)' : 'Menunggu konfirmasi penerimaan (ACC)'}
                                                                    >
                                                                        <BellRing className="w-3 h-3 shrink-0" />
                                                                        <span>{isEn ? 'Needs ACC' : 'Perlu ACC'}</span>
                                                                    </span>
                                                                )}
                                                            </>
                                                        )
                                                    )}
                                                </div>

                                                {/* Time & Delete Action */}
                                                <div className="flex items-center gap-1.5 shrink-0">
                                                    {visibleColumns.time && (
                                                        <span className={`text-[11px] font-mono tabular-nums flex items-center gap-1 ${
                                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                                        }`}>
                                                            {formatRelativeTime(issue.created_at, issue.created_at_human)}
                                                        </span>
                                                    )}
                                                    {visibleColumns.actions && currentUser?.is_admin && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                openDeleteModal(issue);
                                                            }}
                                                            className={`opacity-0 group-hover:opacity-100 p-1 rounded-md transition-opacity ${
                                                                isDark
                                                                    ? 'hover:bg-rose-950/80 text-slate-500 hover:text-rose-400 border border-transparent hover:border-rose-800'
                                                                    : 'hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-transparent hover:border-rose-200'
                                                            }`}
                                                            title={isEn ? 'Delete / Hide Ticket' : 'Hapus / Sembunyikan Tiket'}
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        )}

                                        {/* Card Body Content */}
                                        <div className={`${isCompactCard ? 'p-3 gap-2' : 'p-4 gap-3'} flex-1 flex flex-col`}>
                                            {/* Title & Location Meta */}
                                            <div className={isCompactCard ? 'space-y-1' : 'space-y-1.5'}>
                                                {visibleColumns.title && (
                                                    <h4 className={`font-bold leading-snug line-clamp-2 group-hover:text-emerald-500 transition-colors ${
                                                        isCompactCard ? 'text-[13px]' : 'text-sm'
                                                    } ${
                                                        isDark ? 'text-white' : 'text-slate-900'
                                                    }`}>
                                                        {issue.title}
                                                    </h4>
                                                )}

                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {/* Lokasi + Status Pin Peta */}
                                                    {visibleColumns.location && renderLocationBadge(issue, 'card')}

                                                    {/* Perkiraan Waktu Selesai (ETA) Badge */}
                                                    {visibleColumns.eta && (() => {
                                                        const etaBadge = getEtaBadgeInfo(issue, nowMs, isEn);
                                                        if (!etaBadge) return null;
                                                        return (
                                                            <span
                                                                className={`px-2 py-0.5 rounded-md font-bold text-[10px] flex items-center gap-1 border shadow-2xs max-w-full ${getEtaChipClasses(etaBadge)}`}
                                                                title={`${isEn ? 'Est. Completion' : 'Target Selesai'}: ${etaBadge.formattedFullTarget}`}
                                                            >
                                                                <CalendarClock className="w-3 h-3 shrink-0" />
                                                                <span className="truncate">{etaBadge.formattedTarget}</span>
                                                                <span className="opacity-75">&bull;</span>
                                                                <span className="truncate">{etaBadge.statusLabel}</span>
                                                            </span>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            {/* Description Snippet */}
                                            {visibleColumns.desc && issue.description && (
                                                <p className={`leading-relaxed line-clamp-2 rounded-lg border text-ellipsis ${
                                                    isCompactCard ? 'text-[11px] p-2' : 'text-xs p-2.5'
                                                } ${
                                                    isDark
                                                        ? 'bg-slate-900/60 text-slate-300 border-slate-700/60'
                                                        : 'bg-slate-50/80 text-slate-600 border-slate-200'
                                                }`}>
                                                    {issue.description}
                                                </p>
                                            )}

                                            {/* Pending Reason Callout */}
                                            {issue.status === 'pending' && issue.pending_reason && (
                                                <div
                                                    className={`rounded-lg border border-l-[3px] ${
                                                        isCompactCard ? 'px-2 py-1.5' : 'px-2.5 py-2'
                                                    } ${
                                                        isDark
                                                            ? 'bg-amber-950/45 border-amber-500/30 border-l-amber-400 text-amber-100'
                                                            : 'bg-amber-50/95 border-amber-200/90 border-l-amber-500 text-amber-950'
                                                    }`}
                                                    title={`${isEn ? 'Pending Reason' : 'Alasan Pending'}: ${issue.pending_reason}`}
                                                >
                                                    <div className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide mb-0.5 ${
                                                        isDark ? 'text-amber-300' : 'text-amber-700'
                                                    }`}>
                                                        <PauseCircle className="w-3 h-3 shrink-0" />
                                                        <span>{isEn ? 'Pending Reason' : 'Alasan Pending'}</span>
                                                    </div>
                                                    <p className={`${isCompactCard ? 'text-[11px]' : 'text-xs'} leading-snug line-clamp-2 break-words font-medium ${
                                                        isDark ? 'text-amber-100/95' : 'text-amber-950/90'
                                                    }`}>
                                                        {issue.pending_reason}
                                                    </p>
                                                </div>
                                            )}

                                            {/* Photo Thumbnail Preview (Landscape with View Badge or Subtle Empty Placeholder) */}
                                            {visibleColumns.photo && (
                                                <div className="pt-0.5 flex-1 flex flex-col">
                                                    {issue.image_url ? (
                                                        <div
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setLightboxImage(issue.image_url);
                                                            }}
                                                            className={
                                                                isOriginalPhotoMode
                                                                    ? `group/img relative flex-1 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700/60 w-full flex items-center justify-center shadow-xs ${
                                                                          isDark ? 'bg-slate-950/75' : 'bg-slate-100/90'
                                                                      }`
                                                                    : `group/img relative flex-1 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700/60 w-full bg-slate-950/50 block shadow-xs ${
                                                                          isCompactCard ? 'min-h-[6rem]' : 'min-h-[8rem]'
                                                                      }`
                                                            }
                                                        >
                                                            {isOriginalPhotoMode ? (
                                                                <ImageWithSkeleton
                                                                    src={issue.image_url}
                                                                    alt={isEn ? 'Issue Evidence' : 'Bukti Masalah'}
                                                                    isDark={isDark}
                                                                    containerClassName="w-full flex items-center justify-center"
                                                                    className="w-full h-auto max-h-[420px] object-contain"
                                                                />
                                                            ) : (
                                                                <div className="absolute inset-0">
                                                                    <ImageWithSkeleton
                                                                        src={issue.image_url}
                                                                        alt={isEn ? 'Issue Evidence' : 'Bukti Masalah'}
                                                                        isDark={isDark}
                                                                        containerClassName="w-full h-full"
                                                                        className="w-full h-full object-cover"
                                                                    />
                                                                </div>
                                                            )}
                                                            <div
                                                                className={
                                                                    isOriginalPhotoMode
                                                                        ? 'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent flex items-end justify-between p-2 pointer-events-none'
                                                                        : 'absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end justify-between p-2 pointer-events-none'
                                                                }
                                                            >
                                                                <span className="text-[11px] text-white keep-white font-medium bg-black/55 px-2 py-0.5 rounded-md flex items-center gap-1">
                                                                    <Eye className="w-3 h-3" /> {isEn ? 'Evidence' : 'Bukti'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div
                                                            aria-hidden="true"
                                                            className={`rounded-lg border border-dashed w-full flex-1 flex flex-col items-center justify-center gap-1.5 select-none ${
                                                                isOriginalPhotoMode
                                                                    ? 'min-h-[160px]'
                                                                    : isCompactCard
                                                                    ? 'min-h-[6rem]'
                                                                    : 'min-h-[8rem]'
                                                            } ${
                                                                isDark
                                                                    ? 'bg-slate-900/35 border-slate-700/60 text-slate-500'
                                                                    : 'bg-slate-100/60 border-slate-300/80 text-slate-400'
                                                            }`}
                                                        >
                                                            <img
                                                                src="/logo.png"
                                                                alt=""
                                                                loading="lazy"
                                                                decoding="async"
                                                                className={`${isCompactCard ? 'h-9' : 'h-11'} w-auto max-w-[110px] object-contain pointer-events-none ${
                                                                    isDark ? 'brightness-0 invert opacity-35' : 'opacity-30'
                                                                }`}
                                                            />
                                                            <span className="text-[10.5px] font-medium tracking-wide">
                                                                {isEn ? 'No Evidence Photo' : 'Tanpa Foto Bukti'}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Creator Department (Dept Pembuat) */}
                                            {visibleColumns.dept && (
                                                <div className={`mt-auto pt-2 border-t flex flex-wrap items-center gap-1.5 ${
                                                    isDark ? 'border-slate-700/60' : 'border-slate-200'
                                                }`}>
                                                    <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn ? 'Creator Dept:' : 'Dept Pembuat:'}
                                                    </span>
                                                    <div
                                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors shadow-2xs ${
                                                            isDark
                                                                ? 'bg-slate-800/80 border-slate-700/80 text-slate-200'
                                                                : 'bg-slate-100 border-slate-300 text-slate-800'
                                                        }`}
                                                    >
                                                        <span>{issue.reporter_dept ? formatDeptDisplay(issue.reporter_dept) : (isEn ? 'Staff' : 'Staf')}</span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Card Footer: Pelapor & Assignee Info with Subtle Tint */}
                                    {showCardFooter && (
                                    <div className={`${isCompactCard ? 'p-2.5 pt-2 text-[11px]' : 'p-3.5 sm:p-4 pt-2.5 text-xs'} border-t flex items-center justify-between gap-2 shrink-0 transition-colors ${
                                        isDark ? 'bg-slate-900/40 border-slate-700/70' : 'bg-slate-50/70 border-slate-200/90'
                                    }`}>
                                        {/* Pelapor */}
                                        {visibleColumns.reporter ? (
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold shrink-0 ${
                                                    isDark ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/60' : 'bg-emerald-100 text-emerald-800'
                                                }`}>
                                                    {(issue.reporter_name || 'U').substring(0, 1).toUpperCase()}
                                                </div>
                                                <span className={`text-[11px] truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                    <strong className={isDark ? 'text-white' : 'text-slate-900'}>{issue.reporter_name}</strong>
                                                </span>
                                            </div>
                                        ) : <div />}

                                        {/* Status / Worker Badge */}
                                        {(hasWorkersChip || hasResolvedChip) && (
                                            <div className="shrink-0 flex items-center gap-1 flex-wrap justify-end">
                                                {hasWorkersChip && (
                                                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 truncate ${
                                                        isCompactCard ? 'max-w-[110px]' : 'max-w-[180px]'
                                                    } ${
                                                        isDark ? 'bg-amber-950/60 text-amber-300 border-amber-800/40' : 'bg-amber-50 text-amber-800 border-amber-200'
                                                    }`} title={`${isEn ? 'Team' : 'Tim'}: ${(issue.active_workers?.length ? issue.active_workers.join(', ') : issue.claimed_by_name)}`}>
                                                        <Users className="w-2.5 h-2.5 shrink-0" />
                                                        <span className="truncate">{issue.active_workers?.length ? issue.active_workers.join(', ') : issue.claimed_by_name}</span>
                                                    </span>
                                                )}
                                                {hasResolvedChip && (
                                                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 ${
                                                        isDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/40' : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                    }`}>
                                                        <CheckCircle2 className="w-2.5 h-2.5" />
                                                        {Array.isArray(issue.contributors) && issue.contributors.length > 0
                                                            ? (isEn ? `Resolved (${issue.contributors.length} Team)` : `Selesai (${issue.contributors.length} Tim)`)
                                                            : (isEn ? 'Resolved' : 'Selesai')}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
                </InitialDeferred>
            </main>

            {/* MODAL 1: REPORT ISSUE MODAL (SPLIT MAP ON DESKTOP, INLINE MAP ON MOBILE) */}
            {showReportModal && (() => {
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
            })()}

            {/* MODAL 2: RESOLVE / TANDAI SELESAI */}
            {showResolveModal && (() => {
                const pool = getWorkersPoolForIssue(showResolveModal);
                const chipMap = new Map();
                [...pool, ...resolveWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'resolve' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('resolve')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                        {isEn ? 'Mark Issue Resolved' : 'Tandai Masalah Selesai'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showResolveModal.issue_code || showResolveModal.id} &bull; {showResolveModal.location} — {showResolveModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowResolveModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleResolveSubmit} className="space-y-3.5">
                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Resolution Description / Notes ' : 'Deskripsi / Catatan Penyelesaian '}
                                        <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                    </label>
                                    <textarea
                                        value={resolveNote}
                                        onChange={(e) => setResolveNote(e.target.value)}
                                        placeholder={isEn
                                            ? 'Explain the repair completed (e.g., Pipe seal replaced, tested with no leaks)'
                                            : 'Jelaskan tindakan perbaikan yang dilakukan (Contoh: Pipa telah diganti seal baru, sudah dites tidak bocor)'}
                                        rows={3}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1 flex items-center gap-1">
                                        <Camera className="w-3.5 h-3.5 text-emerald-400" />
                                        {isEn ? 'Resolution Proof Photo ' : 'Foto Bukti Selesai '}
                                        <span className="text-[10px] font-normal text-slate-400">
                                            {isEn ? '(Optional — please attach whenever possible per SOP)' : '(Opsional — sebisa mungkin dilampirkan sesuai SOP)'}
                                        </span>
                                    </label>
                                    {resolveImagePreview ? (
                                        <div className="relative rounded-lg overflow-hidden border border-slate-700 max-h-36 bg-black/40 flex items-center justify-center">
                                            <img src={resolveImagePreview} alt="Preview" className="max-h-36 object-contain" />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setResolveImage(null);
                                                    setResolvePreviewSafely(null);
                                                }}
                                                className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ) : (
                                        <label className="flex items-center justify-center gap-2 p-3 border border-dashed border-slate-700 hover:border-slate-600 rounded-lg cursor-pointer bg-slate-800/40 text-xs text-slate-300">
                                            <Camera className="w-4 h-4 text-slate-400" />
                                            <span>{isEn ? 'Take Repair Proof Photo (Optional)' : 'Ambil Foto Hasil Perbaikan (Opsional)'}</span>
                                            <input
                                                type="file"
                                                accept="image/*"
                                                onChange={handleResolveImageChange}
                                                className="hidden"
                                            />
                                        </label>
                                    )}
                                </div>

                                {/* Tim Penyelesai / Kontributor Final */}
                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center gap-1.5">
                                        <Users className="w-3.5 h-3.5 text-emerald-400" />
                                        {isEn ? 'Resolved By / Final Contributors *' : 'Tim yang Menyelesaikan / Berkontribusi Akhir *'}
                                    </label>
                                    {Array.isArray(showResolveModal.contributors) && showResolveModal.contributors.length > 0 && (
                                        <p className="text-[10px] text-emerald-300/80">
                                            {isEn ? 'Previously recorded contributors:' : 'Kontributor tercatat sebelumnya:'}{' '}
                                            <span className="font-semibold">{showResolveModal.contributors.join(', ')}</span>{' '}
                                            {isEn ? '(retained cumulatively for evaluation).' : '(akan tetap terakumulasi untuk evaluasi).'}
                                        </p>
                                    )}
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: resolveWorkers,
                                        onToggle: (workerName) => toggleListWorker(setResolveWorkers, workerName),
                                        primaryDepts: showResolveModal?.target_departments || [],
                                        activeClass: 'bg-emerald-600 text-white border-emerald-500 shadow-xs',
                                        focusBorderClass: 'focus:border-emerald-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: resolveCustomWorker,
                                        setValue: setResolveCustomWorker,
                                        selectedList: resolveWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setResolveCustomWorker, resolveWorkers, setResolveWorkers),
                                        focusBorderClass: 'focus:border-emerald-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                </div>

                                {(() => {
                                    const siblings = getUnconfirmedSiblingDepts(showResolveModal);
                                    if (siblings.length === 0) return null;
                                    return (
                                        <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/40 space-y-2 text-[11px] text-amber-200">
                                            <div className="flex items-start gap-2">
                                                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                                <p className="leading-snug">
                                                    {isEn
                                                        ? <>Shared ticket: <strong>{siblings.map(formatDeptDisplay).join(', ')}</strong> still shows unconfirmed ACC. Closing marks this ticket Resolved for all assigned departments.</>
                                                        : <>Tiket lintas departemen: <strong>{siblings.map(formatDeptDisplay).join(', ')}</strong> belum ACC. Menutup tiket akan menandainya Selesai untuk semua departemen.</>}
                                                </p>
                                            </div>
                                            <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-amber-100">
                                                <input
                                                    type="checkbox"
                                                    checked={resolveConfirmMultiDept}
                                                    onChange={(e) => setResolveConfirmMultiDept(e.target.checked)}
                                                    className="w-4 h-4 rounded bg-slate-800 border-amber-500/60 text-amber-500 focus:ring-amber-500 cursor-pointer"
                                                />
                                                <span>
                                                    {isEn
                                                        ? 'I confirm all assigned departments have finished their work'
                                                        : 'Saya konfirmasi seluruh departemen terkait sudah menyelesaikan tugasnya'}
                                                </span>
                                            </label>
                                        </div>
                                    );
                                })()}

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowResolveModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || (getUnconfirmedSiblingDepts(showResolveModal).length > 0 && !resolveConfirmMultiDept)}
                                        className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isEn ? 'Confirm Resolved' : 'Konfirmasi Selesai')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2F: REOPEN RESOLVED TICKET (ADMIN / HOD ONLY) */}
            {showReopenModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                        actionBuffer?.target === 'reopen' ? 'overflow-hidden' : 'overflow-y-auto'
                    } liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('reopen')}
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                    <RotateCcw className="w-4 h-4 text-amber-400" />
                                    {isEn ? 'Reopen Resolved Ticket' : 'Buka Kembali Tiket Selesai'}
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    #{showReopenModal.issue_code || showReopenModal.id} &bull; {showReopenModal.title}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowReopenModal(null)}
                                className="text-slate-400 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleReopenSubmit} className="space-y-3.5">
                            <div className="p-2.5 rounded-lg bg-amber-950/35 border border-amber-500/30 text-[11px] text-amber-200 leading-relaxed">
                                {isEn ? (
                                    <>Prior completion info will be archived in <strong>reopen_history</strong>, logged to the Audit Trail, and the ticket returns to <strong>Open</strong>.</>
                                ) : (
                                    <>Riwayat penyelesaian sebelumnya akan diarsipkan, dicatat ke <strong>Audit Trail</strong>, dan tiket dikembalikan ke antrean <strong>Open</strong>.</>
                                )}
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <label className="block text-xs font-bold text-slate-200">
                                        {isEn ? 'Reason for Reopening ' : 'Alasan Membuka Kembali '}
                                        <span className="text-rose-400">{isEn ? '* (Min 5 chars)' : '* (Min 5 karakter)'}</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold ${reopenReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'}`}>
                                        {reopenReason.trim().length}/5
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Issue recurred', 'Closed prematurely', 'Incomplete repair']
                                        : ['Masalah kambuh lagi', 'Ditutup terlalu cepat', 'Perbaikan belum tuntas']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setReopenReason(preset)}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                reopenReason.trim() === preset
                                                    ? 'bg-amber-600/30 border-amber-400/60 text-amber-200'
                                                    : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    rows={3}
                                    value={reopenReason}
                                    onChange={(e) => setReopenReason(e.target.value)}
                                    placeholder={isEn ? 'Explain why this ticket needs to be reopened...' : 'Jelaskan mengapa tiket ini harus dibuka kembali...'}
                                    className="w-full rounded-xl bg-slate-900/80 border border-slate-700 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 px-3 py-2 text-xs text-white placeholder-slate-500"
                                    required
                                />
                            </div>

                            <div className="pt-1 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowReopenModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || reopenReason.trim().length < 5}
                                    className="flex-1 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{isSubmitting ? (isEn ? 'Reopening...' : 'Memproses...') : (isEn ? 'Confirm Reopen' : 'Konfirmasi Reopen')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 2A-EDIT: EDIT LAPORAN KHUSUS PELAPOR (SPLIT MAP ON DESKTOP, INLINE MAP ON MOBILE) */}
            {showEditModal && (() => {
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
            })()}

            {/* MODAL 2B: CLAIM / MULAI KERJAKAN */}
            {showClaimModal && (() => {
                const pool = getWorkersPoolForIssue(showClaimModal);
                const chipMap = new Map();
                [...pool, ...claimWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());
                const isResuming = showClaimModal.status === 'pending';

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'claim' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('claim')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <Play className={`w-4 h-4 ${isResuming ? 'text-sky-400' : 'text-amber-400'}`} />
                                        {isResuming
                                            ? (isEn ? 'Resume to In Progress' : 'Lanjutkan ke Progress')
                                            : (isEn ? 'Start Working (Claim)' : 'Mulai Kerjakan Isu (Claim)')}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showClaimModal.issue_code || showClaimModal.id} &bull; {showClaimModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowClaimModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleClaimSubmit} className="space-y-3.5">
                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center gap-1.5">
                                        <Users className={`w-3.5 h-3.5 ${isResuming ? 'text-sky-400' : 'text-amber-400'}`} />
                                        {isEn ? 'Select Assigned Worker(s) * (Multiple allowed)' : 'Pilih Pekerja yang Mengerjakan * (Bisa lebih dari 1)'}
                                    </label>
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: claimWorkers,
                                        onToggle: (workerName) => toggleListWorker(setClaimWorkers, workerName),
                                        primaryDepts: showClaimModal?.target_departments || [],
                                        activeClass: isResuming
                                            ? 'bg-sky-600 text-white border-sky-500 shadow-xs'
                                            : 'bg-amber-600 text-white border-amber-500 shadow-xs',
                                        focusBorderClass: isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: claimCustomWorker,
                                        setValue: setClaimCustomWorker,
                                        selectedList: claimWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setClaimCustomWorker, claimWorkers, setClaimWorkers),
                                        focusBorderClass: isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                    {claimWorkers.length > 0 && (
                                        <p className={`text-[11px] ${isResuming ? 'text-sky-300' : 'text-amber-300'}`}>
                                            {isEn ? 'Selected' : 'Terpilih'} ({claimWorkers.length}): <strong className="text-white">{claimWorkers.join(', ')}</strong>
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-300 mb-1">
                                        {isResuming
                                            ? (isEn ? 'Resume Progress Note (Optional)' : 'Catatan Lanjut Progress (Opsional)')
                                            : (isEn ? 'Initial Work Note (Optional)' : 'Catatan Awal Pengerjaan (Opsional)')}
                                    </label>
                                    <textarea
                                        value={claimNote}
                                        onChange={(e) => setClaimNote(e.target.value)}
                                        placeholder={isResuming
                                            ? (isEn ? 'Example: Spare parts have arrived, resuming on-site installation' : 'Contoh: Material sparepart sudah tiba, lanjut pemasangan di lokasi')
                                            : (isEn ? 'Example: Team bringing tools to the location now' : 'Contoh: Tim membawa peralatan menuju lokasi sekarang')}
                                        rows={2}
                                        className={`w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none ${isResuming ? 'focus:border-sky-500' : 'focus:border-amber-500'}`}
                                    />
                                </div>

                                {isResuming && (
                                    <label className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 flex items-start gap-2.5 cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={claimNotifyReporter}
                                            onChange={(e) => setClaimNotifyReporter(e.target.checked)}
                                            className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-700 border-slate-600 focus:ring-emerald-500 cursor-pointer"
                                        />
                                        <div>
                                            <span className="text-xs font-bold text-emerald-300 block">
                                                {isEn ? 'Send this progress update to reporter WhatsApp' : 'Kirim info progress ini ke WhatsApp pelapor'}
                                            </span>
                                            <span className="text-[10px] text-slate-400">
                                                {showClaimModal.reporter_phone
                                                    ? (isEn
                                                        ? `Auto-sent to ${showClaimModal.reporter_name} (${showClaimModal.reporter_phone}).`
                                                        : `Dikirim otomatis ke ${showClaimModal.reporter_name} (${showClaimModal.reporter_phone}).`)
                                                    : (isEn
                                                        ? 'Enabled by default (reporter WA number not recorded on this ticket yet).'
                                                        : 'Aktif secara default (No. WA pelapor belum tercatat di tiket ini).')}
                                            </span>
                                        </div>
                                    </label>
                                )}

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowClaimModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || claimWorkers.length === 0}
                                        className={`flex-1 py-2 rounded-lg ${
                                            isResuming
                                                ? 'bg-sky-600 hover:bg-sky-500'
                                                : 'bg-amber-600 hover:bg-amber-500'
                                        } disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5`}
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isResuming
                                                    ? (isEn ? 'Resume Progress' : 'Lanjutkan Progress')
                                                    : (isEn ? 'Start Working' : 'Mulai Kerjakan'))}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2C: UPDATE PROGRESS & TIM */}
            {showProgressModal && (() => {
                const pool = getWorkersPoolForIssue(showProgressModal);
                const chipMap = new Map();
                [...pool, ...progressWorkers].forEach((n) => {
                    const key = String(n).toLowerCase().trim();
                    if (key && !chipMap.has(key)) chipMap.set(key, String(n).trim());
                });
                const workerChips = Array.from(chipMap.values());

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                            actionBuffer?.target === 'progress' ? 'overflow-hidden' : 'overflow-y-auto'
                        } liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('progress')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <MessageSquare className="w-4 h-4 text-sky-400" />
                                        {isEn ? 'Update Progress & Assigned Team' : 'Update Progress & Tim Pelaksana'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showProgressModal.issue_code || showProgressModal.id} &bull; {showProgressModal.title}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowProgressModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleProgressSubmit} className="space-y-3.5">
                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Work Progress Comment' : 'Komentar Perkembangan Pekerjaan'}
                                    </label>
                                    <textarea
                                        value={progressComment}
                                        onChange={(e) => setProgressComment(e.target.value)}
                                        placeholder={isEn
                                            ? 'Example: Pipe line disassembled, waiting for adhesive to cure and elbow replacement...'
                                            : 'Contoh: Jalur pipa sudah dibongkar, menunggu pengeringan lem dan penggantian elbow...'}
                                        rows={3}
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                                    />
                                </div>

                                <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
                                    <label className="block text-xs font-bold text-slate-200 flex items-center justify-between">
                                        <span className="flex items-center gap-1.5">
                                            <Users className="w-3.5 h-3.5 text-sky-400" />
                                            {isEn ? 'Active Workers Now (Add / Remove)' : 'Pekerja Aktif Sekarang (Tambah / Kurangi)'}
                                        </span>
                                        <span className="text-[10px] font-normal text-slate-400">
                                            {isEn ? 'Min. 1 worker' : 'Min. 1 pekerja'}
                                        </span>
                                    </label>
                                    <p className="text-[10px] text-slate-400 leading-snug">
                                        {isEn
                                            ? 'Click a name to add or remove from the active team. Removed workers remain recorded in contributor evaluation data.'
                                            : 'Klik nama untuk menambah atau mengeluarkan dari tim aktif. Pekerja yang dikurangi tetap tersimpan dalam data kontributor evaluasi.'}
                                    </p>
                                    {renderWorkerChipsPicker({
                                        chips: workerChips,
                                        selectedList: progressWorkers,
                                        onToggle: (workerName) => toggleListWorker(setProgressWorkers, workerName),
                                        primaryDepts: showProgressModal?.target_departments || [],
                                        activeClass: 'bg-sky-600 text-white border-sky-500 shadow-xs',
                                        focusBorderClass: 'focus:border-sky-500',
                                    })}
                                    {renderAddCollaboratorInput({
                                        value: progressCustomWorker,
                                        setValue: setProgressCustomWorker,
                                        selectedList: progressWorkers,
                                        onAddName: (canonicalName) => addCustomListWorker(canonicalName, setProgressCustomWorker, progressWorkers, setProgressWorkers),
                                        focusBorderClass: 'focus:border-sky-500',
                                        placeholder: isEn ? 'Search other staff / dept or type name...' : 'Cari staf / dept lain atau ketik nama...',
                                    })}
                                </div>

                                {/* WA Notify Toggle (Checked by default) */}
                                <label className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 flex items-start gap-2.5 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={progressNotifyReporter}
                                        onChange={(e) => setProgressNotifyReporter(e.target.checked)}
                                        className="w-4 h-4 mt-0.5 rounded text-emerald-500 bg-slate-700 border-slate-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                    <div>
                                        <span className="text-xs font-bold text-emerald-300 block">
                                            {isEn ? 'Send this progress update to reporter WhatsApp' : 'Kirim info progress ini ke WhatsApp pelapor'}
                                        </span>
                                        <span className="text-[10px] text-slate-400">
                                            {showProgressModal.reporter_phone
                                                ? (isEn
                                                    ? `Auto-sent to ${showProgressModal.reporter_name} (${showProgressModal.reporter_phone}).`
                                                    : `Dikirim otomatis ke ${showProgressModal.reporter_name} (${showProgressModal.reporter_phone}).`)
                                                : (isEn
                                                    ? 'Enabled by default (reporter WA number not recorded on this ticket yet).'
                                                    : 'Aktif secara default (No. WA pelapor belum tercatat di tiket ini).')}
                                        </span>
                                    </div>
                                </label>

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowProgressModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || progressWorkers.length === 0}
                                        className="flex-1 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Saving...' : 'Menyimpan...')
                                                : (isEn ? 'Save Update' : 'Simpan Update')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 2D: PENDING / TUNDA */}
            {showPendingModal && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] ${
                        actionBuffer?.target === 'pending' ? 'overflow-hidden' : 'overflow-y-auto'
                    } liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('pending')}
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                    <PauseCircle className="w-4 h-4 text-orange-400" />
                                    {showPendingModal.status === 'pending'
                                        ? (isEn ? 'Update Pending Reason' : 'Update Alasan Pending')
                                        : (isEn ? 'Mark Issue as Pending' : 'Pending Isu')}
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    #{showPendingModal.issue_code || showPendingModal.id} &bull; {showPendingModal.title}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPendingModal(null)}
                                className="text-slate-400 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handlePendingSubmit} className="space-y-3.5">
                            <div className="p-2.5 rounded-lg bg-orange-950/30 border border-orange-500/30 text-[11px] text-orange-200 leading-relaxed">
                                {isEn ? (
                                    <>Ticket status will be set to <strong>Pending</strong> and the reporter will automatically receive an update with the hold reason via WhatsApp.</>
                                ) : (
                                    <>Status tiket akan diubah ke <strong>Pending</strong> dan pelapor akan otomatis mendapatkan pemberitahuan beserta alasan penundaan melalui WhatsApp.</>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-200 mb-1">
                                    {isEn ? 'Pending / Blocker Reason ' : 'Alasan Pending / Kendala '}
                                    <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                </label>
                                <textarea
                                    value={pendingReason}
                                    onChange={(e) => setPendingReason(e.target.value)}
                                    placeholder={isEn
                                        ? 'Example: Waiting for valve spare part from Batam tomorrow morning / Waiting for guest room check-out at 12:00'
                                        : 'Contoh: Menunggu sparepart valve tiba dari Batam besok pagi / Menunggu kamar tamu check-out jam 12:00'}
                                    rows={3}
                                    required
                                    className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
                                />
                            </div>

                            <div className="pt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowPendingModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="flex-1 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>
                                        {isSubmitting
                                            ? (isEn ? 'Saving...' : 'Menyimpan...')
                                            : (isEn ? 'Save Pending Status' : 'Simpan Status Pending')}
                                    </span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 2E: ALIHKAN KE DEPARTEMEN LAIN */}
            {showTransferModal && (() => {
                const currentTargets = (showTransferModal.target_departments || []).map((d) =>
                    normalizeDepartment(d).toLowerCase()
                );
                const availableDepts = (departments || []).filter((d) =>
                    currentTargets.length !== 1 || normalizeDepartment(d).toLowerCase() !== currentTargets[0]
                );

                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl p-5 space-y-4 overflow-hidden liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                        }`}>
                            {renderModalBufferOverlay('transfer')}
                            <div className="flex items-start justify-between">
                                <div>
                                    <h3 className="font-bold text-base text-white flex items-center gap-1.5">
                                        <ArrowRightLeft className="w-4 h-4 text-indigo-400" />
                                        {isEn ? 'Transfer to Another Department' : 'Alihkan ke Departemen Lain'}
                                    </h3>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                        #{showTransferModal.issue_code || showTransferModal.id} &bull; {isEn ? 'From' : 'Dari'} {(showTransferModal.target_departments || []).map(formatDeptDisplay).join(', ')}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowTransferModal(null)}
                                    className="text-slate-400 hover:text-white"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            <form onSubmit={handleTransferSubmit} className="space-y-3.5">
                                <div className="p-2.5 rounded-lg bg-indigo-950/30 border border-indigo-500/30 text-[11px] text-indigo-200 leading-relaxed">
                                    {isEn ? (
                                        <>The issue will return to <strong>Open</strong> status for the new target department, current active team and ETA target will be cleared while contributor history remains preserved, and the reporter will be notified via WA.</>
                                    ) : (
                                        <>Isu akan dikembalikan ke status <strong>Open</strong> untuk departemen tujuan baru, tim aktif &amp; target waktu selesai saat ini dikosongkan, riwayat kontributor tetap aman, dan pelapor dikabari via WA.</>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'New Target Department ' : 'Departemen Tujuan Baru '}<span className="text-rose-400">*</span>
                                    </label>
                                    <select
                                        value={transferTargetDept}
                                        onChange={(e) => setTransferTargetDept(e.target.value)}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                                    >
                                        {availableDepts.map((dept) => (
                                            <option key={dept} value={dept}>{formatDeptDisplay(dept)}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-200 mb-1">
                                        {isEn ? 'Transfer Reason ' : 'Alasan Pengalihan '}
                                        <span className="text-rose-400">{isEn ? '* (Required)' : '* (Wajib)'}</span>
                                    </label>
                                    <textarea
                                        value={transferReason}
                                        onChange={(e) => setTransferReason(e.target.value)}
                                        placeholder={isEn
                                            ? 'Example: After on-site inspection, the issue is on the Wi-Fi Access Point network managed by the IT team.'
                                            : 'Contoh: Setelah dicek di lokasi, kendala berada pada jaringan Wi-Fi Access Point yang menjadi wewenang tim IT.'}
                                        rows={3}
                                        required
                                        className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                                    />
                                </div>

                                <div className="pt-2 flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowTransferModal(null)}
                                        className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                    >
                                        {isEn ? 'Cancel' : 'Batal'}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isSubmitting || !editMeta.allowed}
                                        className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                    >
                                        {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                        <span>
                                            {isSubmitting
                                                ? (isEn ? 'Submitting...' : 'Mengajukan...')
                                                : (isEn ? 'Request Transfer (ACC)' : 'Ajukan Pengalihan (ACC)')}
                                        </span>
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL: TOLAK PENGALIHAN DEPARTEMEN */}
            {showRejectTransferModal && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
                    <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-rose-500/40 shadow-2xl overflow-hidden animate-in zoom-in-95">
                        {renderModalBufferOverlay('acc')}
                        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/90">
                            <div>
                                <h3 className="font-bold text-sm text-white flex items-center gap-2">
                                    <XCircle className="w-4 h-4 text-rose-400" />
                                    {isEn ? 'Reject Department Transfer' : 'Tolak Pengalihan Departemen'}
                                </h3>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                    #{showRejectTransferModal.issue_code || showRejectTransferModal.id} &bull;{' '}
                                    {formatDeptDisplay(showRejectTransferModal.pending_transfer?.from_department)} ➔{' '}
                                    {formatDeptDisplay(showRejectTransferModal.pending_transfer?.to_department)}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRejectTransferModal(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRejectTransferSubmit} className="p-4 space-y-3">
                            <p className="text-[11px] text-slate-300 leading-relaxed">
                                {isEn
                                    ? 'Please explain why your department is rejecting this transfer. The ticket will stay active with the source department and be logged as [DITOLAK] in Google Sheets.'
                                    : 'Berikan alasan mengapa departemen Anda menolak pengalihan ini. Tiket akan tetap aktif di departemen asal dan dicatat dengan label [DITOLAK] merah di Google Sheets.'}
                            </p>
                            <div>
                                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                                    {isEn ? 'Rejection Reason' : 'Alasan Penolakan'} <span className="text-rose-400">*</span>
                                </label>
                                <textarea
                                    value={rejectTransferReason}
                                    onChange={(e) => setRejectTransferReason(e.target.value)}
                                    placeholder={isEn
                                        ? 'Example: This leak originates from the main plumbing line (Engineer responsibility), not Housekeeping.'
                                        : 'Contoh: Kerusakan berasal dari jalur pipa utama yang menjadi wewenang tim Engineer, bukan departemen kami.'}
                                    rows={3}
                                    required
                                    minLength={3}
                                    className="w-full text-xs bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-rose-500"
                                />
                            </div>
                            <div className="pt-2 flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowRejectTransferModal(null)}
                                    className="flex-1 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSubmitting || rejectTransferReason.trim().length < 3}
                                    className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold shadow-md cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                    <span>{isEn ? 'Confirm Rejection' : 'Konfirmasi Tolak'}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}



            {/* MODAL: DETAIL ISU LENGKAP (SESUAI PREFERENSI KOLOM ERP) */}
            <TravelingIssueModal
                isOpen={Boolean(activeDetailIssue)}
                originRect={detailOriginRect}
                isClosing={isDetailModalClosing}
                onRequestClose={closeDetailIssue}
                disableEscape={Boolean(
                    lightboxImage ||
                        issueToDelete ||
                        showResolveModal ||
                        showClaimModal ||
                        showProgressModal ||
                        showPendingModal ||
                        showTransferModal ||
                        showRejectTransferModal ||
                        showReopenModal
                )}
                panelClassName={`relative w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col liquid-glass-modal ${
                    isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
                }`}
            >
                {({ contentStyle }) =>
                    activeDetailIssue ? (
                        <>
                        {renderModalBufferOverlay('acc')}
                        {/* Header Modal */}
                        <div className={`p-4 border-b flex items-start justify-between gap-3 liquid-glass-subtle ${
                            isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                        }`}>
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                    {visibleColumns.id && (
                                        <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded border ${
                                            isDark ? 'text-amber-300 bg-slate-800 border-slate-700' : 'text-amber-800 bg-amber-50 border-amber-300'
                                        }`}>
                                            #{activeDetailIssue.issue_code || ('LEAN-' + activeDetailIssue.id)}
                                        </span>
                                    )}
                                    {visibleColumns.status && (
                                        <span className="text-[11px] font-bold">
                                            {activeDetailIssue.status === 'open' && (
                                                <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                    isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-800 border-rose-300'
                                                }`}>
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Open
                                                </span>
                                            )}
                                            {activeDetailIssue.status === 'in_progress' && (
                                                <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                    isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                }`}>
                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> {isEn ? 'In Progress' : 'Progress'}
                                                </span>
                                            )}
                                            {activeDetailIssue.status === 'pending' && (
                                                <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                    isDark ? 'bg-orange-500/20 text-orange-300 border-orange-500/40' : 'bg-orange-100 text-orange-800 border-orange-300'
                                                }`}>
                                                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500" /> Pending
                                                </span>
                                            )}
                                            {activeDetailIssue.status === 'resolved' && (
                                                <span className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                                    isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                }`}>
                                                    <CheckCircle2 className="w-3 h-3 text-emerald-600" /> {isEn ? 'Resolved' : 'Selesai'}
                                                </span>
                                            )}
                                        </span>
                                    )}
                                    {Number(activeDetailIssue.total_pending_minutes || 0) > 0 && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                            isDark ? 'bg-orange-500/15 text-orange-300 border-orange-500/40' : 'bg-orange-50 text-orange-800 border-orange-300'
                                        }`} title={isEn ? 'Total accumulated Pending pause duration' : 'Total akumulasi waktu jeda Pending'}>
                                            <PauseCircle className="w-3 h-3 text-orange-500" />
                                            {isEn ? 'Paused' : 'Jeda'} {formatHeldMinutes(activeDetailIssue.total_pending_minutes)}
                                        </span>
                                    )}
                                    {Number(activeDetailIssue.reopen_count || 0) > 0 && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                            isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/40' : 'bg-amber-50 text-amber-800 border-amber-300'
                                        }`}>
                                            <RotateCcw className="w-3 h-3 text-amber-500" />
                                            {isEn ? `Reopened ${activeDetailIssue.reopen_count}x` : `Dibuka Ulang ${activeDetailIssue.reopen_count}x`}
                                        </span>
                                    )}
                                </div>
                                {visibleColumns.title ? (
                                    <h3 className={`font-bold text-base leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {activeDetailIssue.title}
                                    </h3>
                                ) : (
                                    <h3 className={`font-bold text-sm italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Field Issue Details' : 'Detail Isu Lapangan'}
                                    </h3>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {activeDetailIssue.map_x != null && activeDetailIssue.map_y != null ? (
                                    <button
                                        type="button"
                                        onClick={() => handleNavigateToMap(activeDetailIssue)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                            isDark
                                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/40 ring-1 ring-emerald-400/30'
                                                : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200'
                                        }`}
                                        title={isEn ? 'Show and focus on the Island Map' : 'Tampilkan dan fokuskan di Peta Lapangan'}
                                    >
                                        <MapPin className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Show on Map' : 'Tampilkan di Map'}</span>
                                    </button>
                                ) : (
                                    canManageIssuePin(activeDetailIssue) && !resolveIssueResortAndZone(activeDetailIssue).isOffice && (
                                        <button
                                            type="button"
                                            onClick={() => handleStartPinningFromModal(activeDetailIssue)}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                                                isDark
                                                    ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-amber-950/40 ring-1 ring-amber-400/30'
                                                    : 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-200'
                                            }`}
                                            title={isEn ? 'Drop a pin for this issue on the Island Map' : 'Tentukan dan letakkan titik pin isu ini di peta'}
                                        >
                                            <MapPin className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Place on Map' : 'Letakkan di Map'}</span>
                                        </button>
                                    )
                                )}
                                <button
                                    type="button"
                                    onClick={closeDetailIssue}
                                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                                        isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                    }`}
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Body Modal (Scrollable) */}
                        <div className="p-4 overflow-y-auto space-y-4 flex-1" style={contentStyle}>
                            {/* BANNER PENGAJUAN PENGALIHAN MENUNGGU ACC */}
                            {activeDetailIssue.status !== 'resolved' && activeDetailIssue.pending_transfer && (() => {
                                const pt = activeDetailIssue.pending_transfer;
                                return (
                                    <div className={`p-3 rounded-xl border space-y-2.5 ${
                                        isDark ? 'bg-amber-950/35 border-amber-500/45 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-950'
                                    }`}>
                                        <div className="flex items-start justify-between gap-2 flex-wrap">
                                            <div className="flex items-start gap-2 min-w-0">
                                                <ArrowRightLeft className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                                <div className="text-xs leading-snug space-y-0.5">
                                                    <p className="font-bold flex items-center gap-1.5 flex-wrap">
                                                        <span>{isEn ? 'Department Transfer Pending ACC' : 'Pengajuan Pengalihan Menunggu ACC'}</span>
                                                        <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border ${
                                                            isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300'
                                                        }`}>
                                                            {formatDeptDisplay(pt.from_department)} ➔ {formatDeptDisplay(pt.to_department)}
                                                        </span>
                                                    </p>
                                                    <p className={`text-[11px] ${isDark ? 'text-amber-200/90' : 'text-amber-900/90'}`}>
                                                        {isEn ? 'Requested by' : 'Diajukan oleh'} <strong>{pt.requested_by}</strong>: "{pt.reason}"
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {(activeDetailIssue.can_decide_transfer || activeDetailIssue.can_cancel_transfer) && (
                                            <div className="flex items-center gap-2 flex-wrap pt-0.5">
                                                {activeDetailIssue.can_decide_transfer && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled={isSubmitting}
                                                            onClick={() => handleAcceptTransfer(activeDetailIssue)}
                                                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                                                        >
                                                            <Check className="w-3.5 h-3.5" />
                                                            <span>{isEn ? 'ACC Accept Transfer' : 'ACC Terima Pengalihan'}</span>
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isSubmitting}
                                                            onClick={() => {
                                                                setRejectTransferReason('');
                                                                setShowRejectTransferModal(activeDetailIssue);
                                                            }}
                                                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white keep-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                                                        >
                                                            <XCircle className="w-3.5 h-3.5" />
                                                            <span>{isEn ? 'Reject Transfer' : 'Tolak Pengalihan'}</span>
                                                        </button>
                                                    </>
                                                )}
                                                {activeDetailIssue.can_cancel_transfer && (
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => handleCancelTransfer(activeDetailIssue)}
                                                        className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                                            isDark
                                                                ? 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                                                                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                                                        }`}
                                                    >
                                                        <RotateCcw className="w-3 h-3" />
                                                        <span>{isEn ? 'Cancel Request' : 'Batalkan Pengalihan'}</span>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* PANEL AKSI STATUS & HAK AKSES DEPARTEMEN */}
                            {activeDetailIssue.status !== 'resolved' && (
                                canManageIssue(activeDetailIssue) ? (
                                    <div className={`p-3 rounded-xl border space-y-2 ${
                                        isDark ? 'bg-slate-800/70 border-emerald-500/30' : 'bg-emerald-50/60 border-emerald-200'
                                    }`}>
                                        <div className="flex items-center justify-between gap-2">
                                            <span className={`text-[11px] font-bold flex items-center gap-1.5 ${
                                                isDark ? 'text-emerald-300' : 'text-emerald-800'
                                            }`}>
                                                <Wrench className="w-3.5 h-3.5" />
                                                {isEn ? 'Manage Issue Status & Progress' : 'Kelola Status & Progress Isu'}
                                            </span>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                                                isDark ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300' : 'bg-white border-emerald-300 text-emerald-700'
                                            }`}>
                                                {currentUser?.is_admin ? (isEn ? 'Admin Access' : 'Akses Admin') : `Dept: ${formatDeptDisplay(myDept)}`}
                                            </span>
                                        </div>
                                        {(() => {
                                            const pendingAccDept = getPendingAccDept(activeDetailIssue);
                                            if (!pendingAccDept) return null;
                                            const latestTr = Array.isArray(activeDetailIssue.transfer_history) && activeDetailIssue.transfer_history.length > 0
                                                ? activeDetailIssue.transfer_history[activeDetailIssue.transfer_history.length - 1]
                                                : null;
                                            return (
                                                <div className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                                    isDark
                                                        ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                                                        : 'bg-amber-50 border-amber-300 text-amber-900'
                                                }`}>
                                                    <div className="flex items-start gap-2 min-w-0">
                                                        <BellRing className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                                        <div className="text-[11px] leading-snug">
                                                            <p className="font-bold">
                                                                {isEn
                                                                    ? `Awaiting receipt confirmation (${formatDeptDisplay(pendingAccDept)})`
                                                                    : `Menunggu konfirmasi penerimaan / ACC (${formatDeptDisplay(pendingAccDept)})`}
                                                            </p>
                                                            <p className={`text-[10px] ${isDark ? 'text-amber-300/80' : 'text-amber-800/80'}`}>
                                                                {latestTr
                                                                    ? (isEn
                                                                        ? `Transferred from ${formatDeptDisplay(latestTr.from_department)}. Acknowledge receipt or start working directly.`
                                                                        : `Dialihkan dari ${formatDeptDisplay(latestTr.from_department)}. Klik ACC terima atau langsung mulai kerjakan.`)
                                                                    : (isEn
                                                                        ? 'Acknowledge receipt for this department or start working directly.'
                                                                        : 'Konfirmasi penerimaan tiket untuk departemen ini atau langsung kerjakan.')}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        disabled={isSubmitting}
                                                        onClick={() => handleAccConfirm(activeDetailIssue, pendingAccDept)}
                                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                                    >
                                                        <Check className="w-3.5 h-3.5" />
                                                        <span>{isEn ? 'Confirm Receipt (ACC)' : 'Konfirmasi Terima (ACC)'}</span>
                                                    </button>
                                                </div>
                                            );
                                        })()}
                                        <div className="grid grid-cols-4 gap-2">
                                            {(activeDetailIssue.status === 'open' || activeDetailIssue.status === 'pending') && (() => {
                                                const isPend = activeDetailIssue.status === 'pending';
                                                const fullTitle = isPend
                                                    ? (isEn ? 'Resume Progress' : 'Lanjutkan Progress')
                                                    : (isEn ? 'Start Working' : 'Mulai Kerjakan');
                                                return (
                                                    <button
                                                        type="button"
                                                        onClick={() => openClaimModal(activeDetailIssue)}
                                                        title={fullTitle}
                                                        aria-label={fullTitle}
                                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                            isPend
                                                                ? (isDark
                                                                    ? 'bg-sky-600/15 hover:bg-sky-600/25 border-sky-500/40 text-sky-300'
                                                                    : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700')
                                                                : (isDark
                                                                    ? 'bg-amber-600/15 hover:bg-amber-600/25 border-amber-500/40 text-amber-300'
                                                                    : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-700')
                                                        }`}
                                                    >
                                                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shadow-xs transition-transform group-hover:scale-105 ${
                                                            isPend ? 'bg-sky-600 text-white' : 'bg-amber-600 text-white'
                                                        }`}>
                                                            <Play className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                        </span>
                                                        <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                            {isPend ? (isEn ? 'Resume' : 'Lanjut') : (isEn ? 'Start' : 'Kerjakan')}
                                                        </span>
                                                    </button>
                                                );
                                            })()}

                                            {activeDetailIssue.status === 'in_progress' && (() => {
                                                const fullTitle = isEn ? 'Update Progress & Team' : 'Update Progress & Tim';
                                                return (
                                                    <button
                                                        type="button"
                                                        onClick={() => openProgressModal(activeDetailIssue)}
                                                        title={fullTitle}
                                                        aria-label={fullTitle}
                                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                            isDark
                                                                ? 'bg-sky-600/15 hover:bg-sky-600/25 border-sky-500/40 text-sky-300'
                                                                : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                                                        }`}
                                                    >
                                                        <span className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                            <MessageSquare className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                        </span>
                                                        <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                            Progress
                                                        </span>
                                                    </button>
                                                );
                                            })()}

                                            {(() => {
                                                const pendingTitle = activeDetailIssue.status === 'pending'
                                                    ? (isEn ? 'Update Pending Reason' : 'Update Alasan Pending')
                                                    : 'Pending';
                                                return (
                                                    <button
                                                        type="button"
                                                        onClick={() => openPendingModal(activeDetailIssue)}
                                                        title={pendingTitle}
                                                        aria-label={pendingTitle}
                                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                            isDark
                                                                ? 'bg-orange-600/15 hover:bg-orange-600/25 border-orange-500/40 text-orange-300'
                                                                : 'bg-orange-50 hover:bg-orange-100 border-orange-200 text-orange-700'
                                                        }`}
                                                    >
                                                        <span className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                            <PauseCircle className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                        </span>
                                                        <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                            Pending
                                                        </span>
                                                    </button>
                                                );
                                            })()}

                                            {(() => {
                                                const resolveTitle = isEn ? 'Mark Resolved' : 'Tandai Selesai';
                                                return (
                                                    <button
                                                        type="button"
                                                        onClick={() => openResolveModal(activeDetailIssue)}
                                                        title={resolveTitle}
                                                        aria-label={resolveTitle}
                                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group ${
                                                            isDark
                                                                ? 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/40 text-emerald-300'
                                                                : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                                                        }`}
                                                    >
                                                        <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                            <CheckCircle2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                        </span>
                                                        <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                            {isEn ? 'Resolve' : 'Selesai'}
                                                        </span>
                                                    </button>
                                                );
                                            })()}

                                            {(() => {
                                                const transferBlocked = Boolean(activeDetailIssue.pending_transfer);
                                                const transferTitle = transferBlocked
                                                    ? (isEn ? 'Transfer request is already awaiting ACC' : 'Menunggu keputusan ACC pengalihan aktif')
                                                    : (isEn ? 'Transfer to Another Dept' : 'Alihkan ke Dept Lain');
                                                return (
                                                    <button
                                                        type="button"
                                                        disabled={transferBlocked}
                                                        onClick={() => openTransferModal(activeDetailIssue)}
                                                        title={transferTitle}
                                                        aria-label={transferTitle}
                                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl border transition-all cursor-pointer active:scale-[0.97] group disabled:opacity-45 disabled:cursor-not-allowed ${
                                                            isDark
                                                                ? 'bg-indigo-600/15 hover:bg-indigo-600/25 border-indigo-500/40 text-indigo-300'
                                                                : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                                                        }`}
                                                    >
                                                        <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs transition-transform group-hover:scale-105">
                                                            <ArrowRightLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                        </span>
                                                        <span className="text-[10px] sm:text-[11px] font-bold leading-none truncate max-w-full">
                                                            {isEn ? 'Transfer' : 'Alihkan'}
                                                        </span>
                                                    </button>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                ) : (
                                    <div className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                                        isTransferredOutForCurrentView(activeDetailIssue)
                                            ? (isDark ? 'bg-indigo-950/40 border-indigo-500/40 text-indigo-200' : 'bg-indigo-50 border-indigo-300 text-indigo-900')
                                            : (isDark ? 'bg-slate-800/50 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-700')
                                    }`}>
                                        {isTransferredOutForCurrentView(activeDetailIssue)
                                            ? <ArrowRightLeft className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                                            : <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                                        <div>
                                            <p className="font-bold">
                                                {isTransferredOutForCurrentView(activeDetailIssue)
                                                    ? (isEn
                                                        ? `Transferred Out to ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')} (Read-Only)`
                                                        : `Dialihkan ke ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')} (Lihat Saja)`)
                                                    : (isEn ? 'View-Only Mode' : 'Mode Lihat Saja')}
                                            </p>
                                            <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                                {isTransferredOutForCurrentView(activeDetailIssue)
                                                    ? (isEn
                                                        ? `Confirmation trail: current live status is "${activeDetailIssue.status}". Ownership now belongs to ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}.`
                                                        : `Jejak konfirmasi: status aktif saat ini "${activeDetailIssue.status}". Kendali tiket kini berada di ${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}.`)
                                                    : (!currentUser
                                                        ? (isEn
                                                            ? 'Please log in with the handling department account to update this issue status.'
                                                            : 'Silakan login terlebih dahulu menggunakan akun departemen penangan untuk mengubah status isu.')
                                                        : (isEn
                                                            ? `You are logged in as ${myName} (${formatDeptDisplay(myDept)}). Only owners of the assigned department (${(activeDetailIssue.target_departments || []).map(formatDeptDisplay).join(', ')}) or Admin can update this issue status.`
                                                            : `Anda masuk sebagai ${myName} (${myDept}). Hanya pemilik departemen penangan (${(activeDetailIssue.target_departments || []).join(', ')}) atau Admin yang dapat mengubah status isu ini.`))}
                                            </p>
                                        </div>
                                    </div>
                                )
                            )}

                            {/* BANNER PERMINTAAN HAPUS KE ADMIN (PENDING ATAU DITOLAK) */}
                            {(() => {
                                const logs = Array.isArray(activeDetailIssue.progress_logs) ? activeDetailIssue.progress_logs : [];
                                const deleteEvents = logs.filter((l) => l && (l.type === 'delete_requested' || l.type === 'delete_rejected'));
                                if (deleteEvents.length === 0) return null;
                                const latestEvent = deleteEvents[deleteEvents.length - 1];
                                const reqCount = deleteEvents.filter((l) => l.type === 'delete_requested').length;

                                if (latestEvent.type === 'delete_rejected') {
                                    const rejReason = latestEvent.rejection_reason || latestEvent.message || '';
                                    return (
                                        <div className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                                            isDark ? 'bg-amber-950/30 border-amber-500/35 text-amber-100' : 'bg-amber-50 border-amber-300 text-amber-950'
                                        }`}>
                                            <XCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                                            <div className="text-[11px] leading-snug space-y-0.5">
                                                <p className="font-bold">
                                                    {isEn ? 'Deletion Request Rejected by Admin' : 'Pengajuan Hapus Ditolak Admin'}
                                                </p>
                                                <p className={isDark ? 'text-amber-200/90' : 'text-amber-900/90'}>
                                                    <strong>{latestEvent.actor}</strong> (Admin): "{rejReason}"
                                                    {latestEvent.rejected_requester ? ` • ${isEn ? 'Requested by:' : 'Pemohon:'} ${latestEvent.rejected_requester}` : ''}
                                                </p>
                                                {latestEvent.created_at && (
                                                    <p className={`text-[10px] ${isDark ? 'text-amber-300/70' : 'text-amber-800/75'}`}>
                                                        {formatDateTimeId(latestEvent.created_at)}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    );
                                }

                                const reqReasonText = latestEvent.reason || '';
                                return (
                                    <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                        isDark ? 'bg-rose-950/35 border-rose-500/40 text-rose-100' : 'bg-rose-50 border-rose-300 text-rose-950'
                                    }`}>
                                        <div className="flex items-start gap-2 min-w-0">
                                            <Trash2 className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                            <div className="text-[11px] leading-snug space-y-0.5">
                                                <p className="font-bold">
                                                    {isEn ? 'Deletion Requested to Admin' : 'Pengajuan Hapus Dikirim ke Admin'}
                                                    {reqCount > 1 ? ` (${reqCount}x)` : ''}
                                                </p>
                                                <p className={isDark ? 'text-rose-200/90' : 'text-rose-900/90'}>
                                                    <strong>{latestEvent.actor}</strong>
                                                    {latestEvent.actor_dept ? ` (${formatDeptDisplay(latestEvent.actor_dept)})` : ''}: "{reqReasonText || latestEvent.message}"
                                                </p>
                                                {latestEvent.created_at && (
                                                    <p className={`text-[10px] ${isDark ? 'text-rose-300/70' : 'text-rose-700/75'}`}>
                                                        {formatDateTimeId(latestEvent.created_at)}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        {currentUser?.is_admin && (
                                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                                                <button
                                                    type="button"
                                                    onClick={() => openDeleteModal(
                                                        activeDetailIssue,
                                                        `[Permintaan ${latestEvent.actor}] ${reqReasonText}`.trim()
                                                    )}
                                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                    <span>{isEn ? 'Delete Ticket Now' : 'Hapus Tiket Sekarang'}</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowRejectDeleteModal(activeDetailIssue)}
                                                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                                                        isDark
                                                            ? 'bg-slate-800 hover:bg-slate-700 border-amber-500/40 text-amber-300'
                                                            : 'bg-white hover:bg-amber-50 border-amber-300 text-amber-800'
                                                    }`}
                                                >
                                                    <XCircle className="w-3.5 h-3.5 text-amber-500" />
                                                    <span>{isEn ? 'Reject Request' : 'Tolak Permintaan'}</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* PANEL EDIT LAPORAN KHUSUS PELAPOR (OPEN, <= 30 MENIT, MAKS 2X) */}
                            {(() => {
                                const editMeta = getEditEligibility(activeDetailIssue);
                                if (!editMeta.allowed) return null;
                                const countdownPillClass = editMeta.isCritical
                                    ? (isDark ? 'bg-rose-500/25 text-rose-200 border-rose-500/50 animate-pulse' : 'bg-rose-100 text-rose-800 border-rose-300 animate-pulse')
                                    : editMeta.isUrgent
                                    ? (isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/45' : 'bg-amber-100 text-amber-800 border-amber-300')
                                    : (isDark ? 'bg-indigo-500/20 text-indigo-200 border-indigo-500/45' : 'bg-indigo-100 text-indigo-800 border-indigo-300');
                                return (
                                    <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                        isDark ? 'bg-indigo-950/35 border-indigo-500/35 text-indigo-200' : 'bg-indigo-50 border-indigo-300 text-indigo-900'
                                    }`}>
                                        <div className="flex items-start gap-2 min-w-0">
                                            <Pencil className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
                                            <div className="text-[11px] leading-snug space-y-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <p className="font-bold">
                                                        {isEn
                                                            ? `Edit Report (${editMeta.remainingEdits}/2 edits left)`
                                                            : `Edit Laporan (Sisa ${editMeta.remainingEdits}/2 edit)`}
                                                    </p>
                                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums border ${countdownPillClass}`}>
                                                        <Clock className="w-3 h-3" />
                                                        <span>{formatEditCountdown(editMeta.remainingSeconds)} {isEn ? 'left' : 'tersisa'}</span>
                                                    </span>
                                                </div>
                                                <p className={`text-[10.5px] ${isDark ? 'text-indigo-300/80' : 'text-indigo-800/80'}`}>
                                                    {isEn
                                                        ? 'You can refine description, location, or photo while status is still Open (Title stays locked).'
                                                        : 'Anda dapat memperbaiki deskripsi, lokasi, atau foto selama status masih Open (Judul tetap terkunci).'}
                                                </p>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => openEditModal(activeDetailIssue)}
                                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                        >
                                            <Pencil className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Edit Report' : 'Edit Laporan'}</span>
                                        </button>
                                    </div>
                                );
                            })()}

                            {/* PANEL REOPEN TIKET SELESAI (HANYA ADMIN / HOD DEPARTEMEN) */}
                            {activeDetailIssue.status === 'resolved' && activeDetailIssue.can_reopen && (
                                <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                                    isDark ? 'bg-amber-950/30 border-amber-500/35 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
                                }`}>
                                    <div className="flex items-start gap-2 min-w-0">
                                        <RotateCcw className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                        <div className="text-[11px] leading-snug">
                                            <p className="font-bold">
                                                {isEn ? 'Issue recurred or closed prematurely?' : 'Masalah muncul lagi atau ditutup terlalu cepat?'}
                                            </p>
                                            <p className={`text-[10.5px] ${isDark ? 'text-amber-300/80' : 'text-amber-800/80'}`}>
                                                {isEn
                                                    ? 'Supervisor/HOD & Admin can reopen this ticket cleanly with an audited reason.'
                                                    : 'Supervisor/HOD & Admin dapat membuka kembali tiket ini dengan alasan yang tercatat di Audit Trail.'}
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => openReopenModal(activeDetailIssue)}
                                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white keep-white text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Reopen Ticket' : 'Buka Kembali'}</span>
                                    </button>
                                </div>
                            )}

                            {/* Callout Alasan Pending Aktif */}
                            {activeDetailIssue.status === 'pending' && activeDetailIssue.pending_reason && (
                                <div className={`p-3 rounded-xl border space-y-1 text-xs ${
                                    isDark ? 'bg-orange-950/40 border-orange-500/40 text-orange-200' : 'bg-orange-50 border-orange-300 text-orange-900'
                                }`}>
                                    <div className="flex items-center justify-between gap-2 font-bold">
                                        <span className="flex items-center gap-1.5">
                                            <PauseCircle className="w-4 h-4 text-orange-500" />
                                            {isEn ? 'Pending Status' : 'Status Pending'}
                                        </span>
                                        {activeDetailIssue.pending_since && (
                                            <span className="text-[10px] font-medium opacity-80">
                                                {isEn ? 'Since:' : 'Sejak:'} {formatDateTimeId(activeDetailIssue.pending_since)}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs leading-relaxed">
                                        {isEn ? 'Reason:' : 'Alasan:'} <strong>{activeDetailIssue.pending_reason}</strong>
                                    </p>
                                </div>
                            )}

                            {/* Grid Informasi Utama */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {visibleColumns.location && (() => {
                                    const locInfo = resolveIssueResortAndZone(activeDetailIssue);
                                    const hasMapPin = activeDetailIssue.map_x != null && activeDetailIssue.map_y != null;
                                    const canPlacePin = !hasMapPin && canManageIssuePin(activeDetailIssue) && !locInfo.isOffice;
                                    const canNavigate = hasMapPin || canPlacePin;
                                    const mapResortName = (activeDetailIssue.map_resort || locInfo.resort || 'Map').toUpperCase();

                                    return (
                                        <div
                                            onClick={
                                                hasMapPin
                                                    ? () => handleNavigateToMap(activeDetailIssue)
                                                    : canPlacePin
                                                    ? () => handleStartPinningFromModal(activeDetailIssue)
                                                    : undefined
                                            }
                                            className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 transition-all ${
                                                canNavigate
                                                    ? isDark
                                                        ? hasMapPin
                                                            ? 'bg-slate-800/90 border-slate-700/80 hover:bg-slate-750 hover:border-emerald-500/60 cursor-pointer group shadow-sm'
                                                            : 'bg-slate-800/90 border-slate-700/80 hover:bg-slate-750 hover:border-amber-500/60 cursor-pointer group shadow-sm'
                                                        : hasMapPin
                                                            ? 'bg-slate-50 border-slate-200 hover:bg-emerald-50/50 hover:border-emerald-300 cursor-pointer group shadow-2xs'
                                                            : 'bg-slate-50 border-slate-200 hover:bg-amber-50/50 hover:border-amber-300 cursor-pointer group shadow-2xs'
                                                    : isDark
                                                    ? 'bg-slate-800/80 border-slate-700/80'
                                                    : 'bg-slate-50 border-slate-200'
                                            }`}
                                            title={
                                                hasMapPin
                                                    ? (isEn ? `Click to view and focus location pin on ${mapResortName} Map` : `Klik untuk melihat dan fokuskan titik lokasi pada Denah ${mapResortName}`)
                                                    : canPlacePin
                                                    ? (isEn ? `Click to place location pin on ${mapResortName} Map` : `Klik untuk meletakkan titik pin pada Denah ${mapResortName}`)
                                                    : (isEn ? 'Office Location (Island map not available)' : 'Lokasi Kantor / Office (Denah pulau tidak tersedia)')
                                            }
                                        >
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                hasMapPin
                                                    ? (isDark ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700')
                                                    : canPlacePin
                                                    ? (isDark ? 'bg-amber-500/15 border-amber-500/30 text-amber-400' : 'bg-amber-100 border-amber-200 text-amber-700')
                                                    : (isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-100 border-sky-200 text-sky-700')
                                            }`}>
                                                <MapPin className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform group-hover:scale-110" />
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn ? 'Issue Location' : 'Lokasi Masalah'}
                                                    </span>
                                                    {hasMapPin ? (
                                                        <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 transition-colors shrink-0 ${
                                                            isDark
                                                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 group-hover:bg-emerald-500 group-hover:text-slate-950'
                                                                : 'bg-emerald-100 text-emerald-800 border-emerald-200 group-hover:bg-emerald-600 group-hover:text-white'
                                                        }`}>
                                                            <span>{isEn ? `${mapResortName} Map` : `Peta ${mapResortName}`}</span>
                                                            <ExternalLink className="w-2.5 h-2.5" />
                                                        </span>
                                                    ) : canPlacePin ? (
                                                        <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 transition-colors shrink-0 ${
                                                            isDark
                                                                ? 'bg-amber-500/15 text-amber-400 border-amber-500/30 group-hover:bg-amber-500 group-hover:text-slate-950'
                                                                : 'bg-amber-100 text-amber-800 border-amber-200 group-hover:bg-amber-600 group-hover:text-white'
                                                        }`}>
                                                            <span>{isEn ? '+ Place Pin' : '+ Letakkan di Map'}</span>
                                                            <MapPin className="w-2.5 h-2.5" />
                                                        </span>
                                                    ) : (
                                                        <span className={`text-[9.5px] px-1.5 py-0.5 rounded border font-semibold shrink-0 ${
                                                            isDark ? 'bg-slate-900/60 border-slate-700 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
                                                        }`}>
                                                            {isEn ? 'Office' : 'Kantor'}
                                                        </span>
                                                    )}
                                                </div>
                                                <span className={`text-xs font-bold block mt-0.5 break-words ${
                                                    hasMapPin
                                                        ? isDark ? 'text-emerald-300 group-hover:text-emerald-200' : 'text-emerald-700 group-hover:text-emerald-800'
                                                        : canPlacePin
                                                        ? isDark ? 'text-amber-300 group-hover:text-amber-200' : 'text-amber-700 group-hover:text-amber-800'
                                                        : isDark ? 'text-slate-100' : 'text-slate-800'
                                                }`}>
                                                    {activeDetailIssue.location}
                                                </span>
                                                {(() => {
                                                    const gmapMatch = activeDetailIssue.location?.match(/https:\/\/maps\.google\.com\S+/);
                                                    if (!gmapMatch) return null;
                                                    return (
                                                        <a
                                                            href={gmapMatch[0]}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            onClick={(e) => e.stopPropagation()}
                                                            className={`inline-flex items-center gap-1 text-[10px] font-bold mt-1 underline ${
                                                                isDark ? 'text-sky-400 hover:text-sky-300' : 'text-sky-600 hover:text-sky-700'
                                                            }`}
                                                            title={isEn ? 'Open coordinates in Google Maps' : 'Buka titik koordinat di Google Maps'}
                                                        >
                                                            <span>{isEn ? 'Open Google Maps Pin' : 'Buka Pin Google Maps'}</span>
                                                            <ExternalLink className="w-2.5 h-2.5" />
                                                        </a>
                                                    );
                                                })()}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {visibleColumns.time && (
                                    <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                        isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                    }`}>
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                            isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-100 border-sky-200 text-sky-700'
                                        }`}>
                                            <Clock className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'Reported Time' : 'Waktu Pelaporan'}
                                            </span>
                                            <span className={`text-xs font-bold block mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                {formatRelativeTime(activeDetailIssue.created_at, activeDetailIssue.created_at_human) || activeDetailIssue.created_at}
                                            </span>
                                            {activeDetailIssue.created_at && (
                                                <span className={`text-[10.5px] block mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {formatDateTimeId(activeDetailIssue.created_at, true)} WIB
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {visibleColumns.reporter && (
                                    <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                        isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                    }`}>
                                        <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-xs border ${
                                            isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-300 text-emerald-700'
                                        }`}>
                                            <User className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'Reporter' : 'Pelapor'}
                                            </span>
                                            <span className={`text-xs font-bold block mt-0.5 truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                {activeDetailIssue.reporter_name}
                                            </span>
                                            {activeDetailIssue.reporter_dept && (
                                                <span className={`inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                                                    isDark ? 'bg-slate-900/70 border-slate-700 text-slate-300' : 'bg-white border-slate-200 text-slate-600'
                                                }`}>
                                                    <Building2 className="w-2.5 h-2.5 opacity-80 shrink-0" />
                                                    <span>{formatDeptDisplay(activeDetailIssue.reporter_dept)}</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {visibleColumns.eta && (() => {
                                    const etaBadge = getEtaBadgeInfo(activeDetailIssue, nowMs, isEn);
                                    const badgeState = etaBadge?.state;
                                    const isEscalatedOrWarn = badgeState === 'group_escalated'
                                        || badgeState === 'warning_soon'
                                        || badgeState === 'resolved_owner_escalated'
                                        || badgeState === 'resolved_group_escalated';

                                    let iconBoxClass = isDark
                                        ? 'bg-slate-700/40 border-slate-600/50 text-slate-400'
                                        : 'bg-slate-100 border-slate-200 text-slate-500';
                                    let TimerIcon = Bell;

                                    if (etaBadge) {
                                        if (badgeState === 'owner_escalated') {
                                            iconBoxClass = isDark
                                                ? 'bg-rose-500/15 border-rose-500/35 text-rose-400'
                                                : 'bg-rose-100 border-rose-200 text-rose-600';
                                            TimerIcon = BellRing;
                                        } else if (isEscalatedOrWarn) {
                                            iconBoxClass = isDark
                                                ? 'bg-amber-500/15 border-amber-500/35 text-amber-400'
                                                : 'bg-amber-100 border-amber-200 text-amber-700';
                                            TimerIcon = BellRing;
                                        } else if (badgeState === 'resolved_clean') {
                                            iconBoxClass = isDark
                                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                                                : 'bg-emerald-100 border-emerald-200 text-emerald-700';
                                            TimerIcon = CheckCircle2;
                                        } else if (badgeState === 'paused') {
                                            iconBoxClass = isDark
                                                ? 'bg-orange-500/15 border-orange-500/35 text-orange-400'
                                                : 'bg-orange-100 border-orange-200 text-orange-700';
                                            TimerIcon = PauseCircle;
                                        } else {
                                            iconBoxClass = isDark
                                                ? 'bg-sky-500/15 border-sky-500/35 text-sky-400'
                                                : 'bg-sky-100 border-sky-200 text-sky-700';
                                            TimerIcon = Bell;
                                        }
                                    }

                                    const mainTimerText = etaBadge ? (etaBadge.primaryLabel || etaBadge.formattedFullTarget) : '';
                                    const showSubBadge = Boolean(
                                        etaBadge?.statusLabel && etaBadge.statusLabel.trim() !== String(mainTimerText || '').trim()
                                    );

                                    return (
                                        <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                            isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                        }`}>
                                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${iconBoxClass}`}>
                                                <TimerIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    Notify Timer
                                                </span>
                                                {etaBadge ? (
                                                    <div className="mt-0.5 space-y-1">
                                                        <span className={`text-xs font-bold block leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {mainTimerText}
                                                        </span>
                                                        {showSubBadge && (
                                                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${getEtaChipClasses(etaBadge)}`}>
                                                                {etaBadge.statusLabel}
                                                            </span>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className={`text-xs italic block mt-0.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                        {isEn ? 'Not active' : 'Tidak aktif'}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}
                            </div>

                            {/* Departemen Penangan & Deskripsi Masalah (Adaptive Logofied Layout) */}
                            {(visibleColumns.dept || visibleColumns.desc) && (() => {
                                const descText = String(activeDetailIssue.description || '').trim();
                                const isShortDesc = !descText || (descText.length < 80 && !descText.includes('\n'));
                                const useTwoColPair = Boolean(visibleColumns.dept && visibleColumns.desc && isShortDesc);
                                const rawWorkers = Array.isArray(activeDetailIssue.active_workers) && activeDetailIssue.active_workers.length > 0
                                    ? activeDetailIssue.active_workers
                                    : (activeDetailIssue.claimed_by_name ? activeDetailIssue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean) : []);
                                const activeCount = rawWorkers.length;
                                const isResolvedStatus = activeDetailIssue.status === 'resolved';
                                const deptStatusBadgeClass = isResolvedStatus
                                    ? (isDark ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                                    : activeCount > 0
                                    ? (isDark ? 'bg-amber-500/15 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200')
                                    : (isDark ? 'bg-slate-900/70 text-slate-400 border-slate-700' : 'bg-white text-slate-500 border-slate-200');
                                const deptStatusLabel = isResolvedStatus
                                    ? (isEn ? 'Resolved' : 'Selesai')
                                    : activeCount > 0
                                    ? `${isEn ? 'Working' : 'Aktif'} · ${activeCount}`
                                    : (isEn ? 'Open' : 'Menunggu');

                                return (
                                    <div className={useTwoColPair ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : 'space-y-3'}>
                                        {visibleColumns.dept && (
                                            <div className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-3 ${
                                                isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                            }`}>
                                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                    isDark ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-400' : 'bg-indigo-100 border-indigo-200 text-indigo-700'
                                                }`}>
                                                    <Building2 className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                </div>
                                                <div className="min-w-0 flex-1 space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                            {isEn ? 'Assigned Dept' : 'Departemen'}
                                                        </span>
                                                        <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${deptStatusBadgeClass}`}>
                                                            {deptStatusLabel}
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap gap-1.5 items-center">
                                                        {(activeDetailIssue.target_departments || []).map((dept) => (
                                                            <span
                                                                key={dept}
                                                                className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                                    isDark
                                                                        ? 'bg-indigo-950/60 border-indigo-500/30 text-indigo-200'
                                                                        : 'bg-white border-indigo-200 text-indigo-800 shadow-2xs'
                                                                }`}
                                                            >
                                                                {formatDeptDisplay(dept)}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {visibleColumns.desc && (
                                            <div className={`p-2.5 sm:p-3 rounded-xl border border-l-4 flex items-start gap-3 ${
                                                isDark
                                                    ? 'bg-slate-800/80 border-slate-700/80 border-l-sky-500'
                                                    : 'bg-white border-slate-200 border-l-sky-500 shadow-2xs'
                                            }`}>
                                                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                                    isDark ? 'bg-sky-500/15 border-sky-500/30 text-sky-400' : 'bg-sky-50 border-sky-200 text-sky-700'
                                                }`}>
                                                    <FileText className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className={`text-[10px] font-medium block truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                            {isEn ? 'Issue Description' : 'Deskripsi Masalah'}
                                                        </span>
                                                        <span className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                                                            isDark ? 'bg-slate-900/60 border-slate-700 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                                                        }`}>
                                                            {descText
                                                                ? (isShortDesc ? (isEn ? 'Field Note' : 'Catatan') : (isEn ? 'Detailed' : 'Detail'))
                                                                : (isEn ? 'Empty' : 'Kosong')}
                                                        </span>
                                                    </div>
                                                    {descText ? (
                                                        isShortDesc ? (
                                                            <p className={`text-[13px] font-semibold leading-snug break-words mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                                {descText}
                                                            </p>
                                                        ) : (
                                                            <p className={`text-xs leading-relaxed whitespace-pre-line break-words mt-1 ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                                {activeDetailIssue.description}
                                                            </p>
                                                        )
                                                    ) : (
                                                        <p className={`text-xs italic mt-1 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                            {isEn ? 'No additional description attached.' : 'Tidak ada deskripsi tambahan yang dilampirkan.'}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* Foto Bukti */}
                            {visibleColumns.photo && activeDetailIssue.image_url && (
                                <div className="space-y-1.5">
                                    <span className={`text-xs font-bold flex items-center gap-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                        <Camera className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                        {isEn ? 'Attached Issue Photo:' : 'Lampiran Foto Masalah:'}
                                    </span>
                                    <div
                                        onClick={() => setLightboxImage(activeDetailIssue.image_url)}
                                        className={`relative rounded-xl overflow-hidden border cursor-pointer group max-h-56 flex items-center justify-center ${
                                            isDark ? 'border-slate-700 bg-black/40' : 'border-slate-300 bg-slate-100'
                                        }`}
                                        title={isEn ? 'Click to enlarge photo' : 'Klik untuk perbesar foto'}
                                    >
                                        <ImageWithSkeleton
                                            src={activeDetailIssue.image_url}
                                            alt={isEn ? 'Photo proof' : 'Bukti'}
                                            isDark={isDark}
                                            containerClassName="w-full"
                                            className="max-h-56 w-full object-cover group-hover:scale-105 transition-transform"
                                        />
                                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                            <span className="text-xs font-bold text-white bg-black/70 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                                                <Eye className="w-4 h-4" /> {isEn ? 'Click to Enlarge' : 'Klik untuk Perbesar'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Status Penugasan, Kontributor & Penyelesaian */}
                            {visibleColumns.status && (
                                activeDetailIssue.claimed_by_name ||
                                activeDetailIssue.resolved_by_name ||
                                (activeDetailIssue.active_workers && activeDetailIssue.active_workers.length > 0) ||
                                (activeDetailIssue.contributors && activeDetailIssue.contributors.length > 0)
                            ) && (() => {
                                const sameNameSet = (a = [], b = []) => {
                                    const sa = [...new Set(a.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].sort();
                                    const sb = [...new Set(b.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].sort();
                                    return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
                                };

                                const isResolved = activeDetailIssue.status === 'resolved';
                                const activeList = !isResolved
                                    ? (Array.isArray(activeDetailIssue.active_workers) && activeDetailIssue.active_workers.length > 0
                                        ? activeDetailIssue.active_workers
                                        : (activeDetailIssue.claimed_by_name
                                            ? activeDetailIssue.claimed_by_name.split(',').map((s) => s.trim()).filter(Boolean)
                                            : []))
                                    : [];
                                const initialList = Array.isArray(activeDetailIssue.initial_workers)
                                    ? activeDetailIssue.initial_workers.filter(Boolean)
                                    : [];
                                const contribList = Array.isArray(activeDetailIssue.contributors)
                                    ? activeDetailIssue.contributors.filter(Boolean)
                                    : [];

                                const showInitialRow = initialList.length > 0
                                    && (activeList.length === 0 ? !sameNameSet(initialList, contribList) : !sameNameSet(initialList, activeList));
                                const showContributorsRow = contribList.length > 0
                                    && (isResolved || activeList.length === 0 || !sameNameSet(contribList, activeList));

                                const targetDeptsNormSet = new Set(
                                    (activeDetailIssue.target_departments || []).map((d) => normalizeDepartment(d).toLowerCase()).filter(Boolean)
                                );
                                const getCrossDeptTag = (workerName) => {
                                    const keyLower = String(workerName || '').toLowerCase().trim();
                                    const rawDept = workerRawDeptByName.get(keyLower);
                                    if (rawDept && targetDeptsNormSet.size > 0 && !targetDeptsNormSet.has(rawDept)) {
                                        return workerDeptByName.get(keyLower) || null;
                                    }
                                    return null;
                                };
                                const staffCount = contribList.length || activeList.length;

                                return (
                                    <div className={`p-3 rounded-xl border text-xs flex items-start gap-3 ${
                                        isDark ? 'bg-slate-800/70 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                    }`}>
                                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-xs border ${
                                            isResolved
                                                ? (isDark ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400' : 'bg-emerald-100 border-emerald-200 text-emerald-700')
                                                : (isDark ? 'bg-amber-500/15 border-amber-500/35 text-amber-400' : 'bg-amber-100 border-amber-200 text-amber-700')
                                        }`}>
                                            <Award className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className={`font-bold text-xs ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                    {isEn ? 'Assigned Team' : 'Tim Pelaksana'}
                                                </span>
                                                {staffCount > 0 && (
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                                        isResolved
                                                            ? (isDark ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-700')
                                                            : (isDark ? 'bg-amber-950/60 border-amber-700/60 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700')
                                                    }`}>
                                                        {staffCount} {isEn ? 'staff' : 'staf'}
                                                    </span>
                                                )}
                                            </div>

                                            {activeList.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {activeList.map((w) => {
                                                        const crossDept = getCrossDeptTag(w);
                                                        return (
                                                            <span key={w} className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                                isDark ? 'bg-amber-950/70 border-amber-500/40 text-amber-200' : 'bg-amber-100 border-amber-300 text-amber-900'
                                                            }`}>
                                                                <User className="w-3 h-3 shrink-0 opacity-80" />
                                                                <span>{w}</span>
                                                                {crossDept && (
                                                                    <span className={`text-[9.5px] font-semibold ${isDark ? 'text-amber-300/80' : 'text-amber-700'}`}>
                                                                        · {crossDept}
                                                                    </span>
                                                                )}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {showInitialRow && (
                                                <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                    {isEn ? 'Initial Assigned:' : 'Pekerja Awal:'} <strong>{initialList.join(', ')}</strong>
                                                </p>
                                            )}

                                            {activeDetailIssue.resolved_by_name && (
                                                <div className={`p-2.5 rounded-lg border space-y-2 ${
                                                    isDark ? 'bg-emerald-950/30 border-emerald-700/40 text-emerald-200' : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                                }`}>
                                                    <p>
                                                        {isEn ? 'Resolved by:' : 'Diselesaikan oleh:'} <strong>{activeDetailIssue.resolved_by_name}</strong> ({formatDeptDisplay(activeDetailIssue.resolved_by_dept)})
                                                    </p>
                                                    {activeDetailIssue.resolution_note && (
                                                        <p className="text-[11px] italic">"{activeDetailIssue.resolution_note}"</p>
                                                    )}
                                                    {activeDetailIssue.resolution_image_url && (
                                                        <div
                                                            onClick={() => setLightboxImage(activeDetailIssue.resolution_image_url)}
                                                            className="relative rounded-lg overflow-hidden border border-emerald-500/30 cursor-pointer max-h-40 flex items-center justify-center bg-black/40"
                                                            title={isEn ? 'Click to enlarge resolution photo' : 'Klik untuk perbesar foto bukti selesai'}
                                                        >
                                                            <ImageWithSkeleton
                                                                src={activeDetailIssue.resolution_image_url}
                                                                alt={isEn ? 'Resolution proof' : 'Bukti Penyelesaian'}
                                                                isDark={isDark}
                                                                containerClassName="w-full"
                                                                className="max-h-40 w-full object-cover"
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {showContributorsRow && (
                                                <div className={`pt-1.5 border-t flex flex-wrap items-center gap-1.5 ${
                                                    isDark ? 'border-slate-700/60' : 'border-slate-200'
                                                }`}>
                                                    <span className={`text-[11px] font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-800'}`}>
                                                        {isEn ? `All Contributors (${contribList.length}):` : `Seluruh Kontributor (${contribList.length}):`}
                                                    </span>
                                                    {contribList.map((c) => {
                                                        const crossDept = getCrossDeptTag(c);
                                                        return (
                                                            <span key={c} className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                                                                isDark ? 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                                            }`}>
                                                                <span>{c}</span>
                                                                {crossDept && (
                                                                    <span className="opacity-75 font-medium">· {crossDept}</span>
                                                                )}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Timeline Komentar Progress & Aktivitas (Per-Fase Departemen jika pernah dialihkan) */}
                            <IssueActivityTimeline
                                issue={activeDetailIssue}
                                isDark={isDark}
                                isEn={isEn}
                                formatDateTimeId={formatDateTimeId}
                                formatDeptDisplay={formatDeptDisplay}
                                formatEtaDisplayWib={formatEtaDisplayWib}
                                renderReporterWaBadge={renderReporterWaBadge}
                            />

                            {/* Riwayat Pengalihan Departemen (Transfer History) */}
                            {activeDetailIssue.transfer_history && activeDetailIssue.transfer_history.length > 0 && (
                                <div className={`p-3 rounded-xl border space-y-2 text-xs ${
                                    isDark ? 'bg-slate-900/90 border-amber-900/50' : 'bg-amber-50/70 border-amber-300'
                                }`}>
                                    <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-amber-400' : 'text-amber-800'}`}>
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        <span>{isEn ? `Department Transfer History (${activeDetailIssue.transfer_history.length}x)` : `Riwayat Pengalihan Departemen (${activeDetailIssue.transfer_history.length}x)`}</span>
                                    </div>
                                    <div className="space-y-1.5 pl-2 border-l-2 border-amber-500/40">
                                        {activeDetailIssue.transfer_history.map((hist, idx) => {
                                            const heldLabel = formatHeldMinutes(hist.held_minutes);
                                            const prevWorkers = Array.isArray(hist.previous_workers) ? hist.previous_workers : [];
                                            const hasSnapshot = Boolean(heldLabel || hist.previous_status || prevWorkers.length > 0 || hist.previous_pending_reason);
                                            const trStatus = hist.status || 'accepted';
                                            const statusPill = trStatus === 'rejected'
                                                ? { label: isEn ? 'REJECTED' : 'DITOLAK', cls: isDark ? 'bg-rose-500/25 text-rose-300 border-rose-500/45' : 'bg-rose-100 text-rose-800 border-rose-300' }
                                                : trStatus === 'pending_acc'
                                                ? { label: isEn ? 'PENDING ACC' : 'MENUNGGU ACC', cls: isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300' }
                                                : trStatus === 'cancelled'
                                                ? { label: isEn ? 'CANCELLED' : 'DIBATALKAN', cls: isDark ? 'bg-slate-700 text-slate-300 border-slate-600' : 'bg-slate-200 text-slate-700 border-slate-300' }
                                                : { label: isEn ? 'ACCEPTED' : 'DITERIMA', cls: isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300' };
                                            return (
                                                <div key={idx} className={`p-2 rounded-lg border space-y-1 ${
                                                    isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-white border-amber-200 shadow-2xs'
                                                }`}>
                                                    <div className={`flex items-center justify-between gap-2 text-[11px] font-semibold flex-wrap ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                                        <span className="inline-flex items-center gap-1.5 flex-wrap">
                                                            <span className={`px-1.5 py-0.2 rounded text-[9.5px] font-extrabold border ${statusPill.cls}`}>
                                                                {statusPill.label}
                                                            </span>
                                                            <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{formatDeptDisplay(hist.from_department)}</span>
                                                            <span className="text-amber-500 mx-0.5">➔</span>
                                                            <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>{formatDeptDisplay(hist.to_department)}</span>
                                                        </span>
                                                        <span className={`text-[10px] font-normal ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                            {hist.transferred_at ? formatDateTimeId(hist.transferred_at, true) : ''}
                                                        </span>
                                                    </div>
                                                    <p className={`text-[11px] italic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                        "{hist.reason}"
                                                    </p>
                                                    {trStatus === 'rejected' && hist.rejection_reason && (
                                                        <div className={`p-1.5 rounded-md border text-[10.5px] ${
                                                            isDark ? 'bg-rose-950/40 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'
                                                        }`}>
                                                            <strong>{isEn ? 'Rejected by' : 'Ditolak oleh'} {hist.decided_by || formatDeptDisplay(hist.to_department)}:</strong> "{hist.rejection_reason}"
                                                        </div>
                                                    )}
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <p className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                            {isEn ? 'By:' : 'Oleh:'} <strong className={isDark ? 'text-slate-400' : 'text-slate-600'}>{hist.transferred_by}</strong>
                                                            {hist.decided_by && trStatus !== 'rejected' && (
                                                                <span className="ml-2">({trStatus === 'cancelled' ? (isEn ? 'Cancelled:' : 'Batal:') : 'ACC:'} <strong>{hist.decided_by}</strong>)</span>
                                                            )}
                                                        </p>
                                                        {renderReporterWaBadge(hist, activeDetailIssue)}
                                                    </div>
                                                    {hasSnapshot && (
                                                        <div className={`pt-1 mt-1 border-t flex flex-wrap gap-1 text-[9.5px] ${
                                                            isDark ? 'border-slate-800/80' : 'border-amber-100'
                                                        }`}>
                                                            {heldLabel && (
                                                                <span className={`px-1.5 py-0.5 rounded font-medium tabular-nums inline-flex items-center gap-1 ${
                                                                    isDark ? 'bg-slate-800 text-amber-300' : 'bg-amber-50 text-amber-800 border border-amber-200'
                                                                }`}>
                                                                    <Clock className="w-3 h-3 shrink-0" />
                                                                    <span>{isEn ? `Held ${heldLabel}` : `Ditahan ${heldLabel}`}</span>
                                                                </span>
                                                            )}
                                                            {hist.previous_status && (
                                                                <span className={`px-1.5 py-0.5 rounded font-medium ${
                                                                    isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'
                                                                }`}>
                                                                    {isEn ? 'Prior status:' : 'Status sblm:'} {hist.previous_status}
                                                                </span>
                                                            )}
                                                            {prevWorkers.length > 0 && (
                                                                <span className={`px-1.5 py-0.5 rounded font-medium inline-flex items-center gap-1 ${
                                                                    isDark ? 'bg-sky-950/60 text-sky-300 border border-sky-800/50' : 'bg-sky-50 text-sky-800 border border-sky-200'
                                                                }`}>
                                                                    <Users className="w-3 h-3 shrink-0" />
                                                                    <span>{isEn ? 'Prior team:' : 'Tim sblm:'} {prevWorkers.join(', ')}</span>
                                                                </span>
                                                            )}
                                                            {hist.previous_pending_reason && (
                                                                <span className={`px-1.5 py-0.5 rounded font-medium ${
                                                                    isDark ? 'bg-orange-950/50 text-orange-300' : 'bg-orange-50 text-orange-800'
                                                                }`}>
                                                                    {isEn ? 'Prior hold:' : 'Pending sblm:'} "{hist.previous_pending_reason}"
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Footer Modal */}
                        <div className={`p-3 border-t flex items-center justify-between gap-2 flex-wrap ${
                            isDark ? 'border-slate-800 bg-slate-950/80' : 'border-slate-200 bg-slate-50'
                        }`}>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowColumnModal(true)}
                                    className={`text-[11px] flex items-center gap-1.5 transition-colors ${
                                        isDark ? 'text-slate-400 hover:text-emerald-400' : 'text-slate-600 hover:text-emerald-700'
                                    }`}
                                    title={isEn ? 'Customize columns shown in modal & table' : 'Ubah kolom yang ditampilkan di modal & tabel'}
                                >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                    <span>{isEn ? `Customize View (${activeColumnCount}/${columnDefs.length})` : `Sesuaikan Tampilan Data (${activeColumnCount}/${columnDefs.length})`}</span>
                                </button>
                                {currentUser?.is_admin && (
                                    <button
                                        type="button"
                                        onClick={() => openDeleteModal(activeDetailIssue)}
                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                            isDark
                                                ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                        }`}
                                    >
                                        <Trash2 className="w-3 h-3 text-rose-500" />
                                        <span>{isEn ? 'Delete Ticket' : 'Hapus Tiket'}</span>
                                    </button>
                                )}
                                {!currentUser?.is_admin && activeDetailIssue.can_request_delete && (
                                    <button
                                        type="button"
                                        onClick={() => setShowRequestDeleteModal(activeDetailIssue)}
                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                                            isDark
                                                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35'
                                                : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                        }`}
                                    >
                                        <Send className="w-3 h-3 text-rose-400" />
                                        <span>{isEn ? 'Request Admin Delete' : 'Ajukan Hapus ke Admin'}</span>
                                    </button>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={closeDetailIssue}
                                className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-200' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                }`}
                            >
                                {isEn ? 'Close' : 'Tutup'}
                            </button>
                        </div>
                        </>
                    ) : null
                }
            </TravelingIssueModal>

            {/* LIGHTBOX MODAL */}
            {lightboxImage && (
                <div
                    onClick={() => setLightboxImage(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-label={isEn ? 'Enlarged proof photo' : 'Tampilan foto bukti diperbesar'}
                    className="fixed inset-0 z-[70] bg-black/95 backdrop-blur-xs flex items-center justify-center animate-in fade-in"
                >
                    {/* Fixed Top-Right Controls (always visible inside viewport) */}
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="fixed top-4 right-4 z-[75] flex items-center gap-2"
                    >
                        <button
                            type="button"
                            onClick={() => setLightboxZoomed((prev) => !prev)}
                            className="flex items-center gap-1.5 text-white text-xs font-semibold bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer"
                        >
                            {lightboxZoomed ? (
                                <>
                                    <ZoomOut className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Reset (1x)' : 'Normal (1x)'}</span>
                                </>
                            ) : (
                                <>
                                    <ZoomIn className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Zoom' : 'Perbesar'}</span>
                                </>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setLightboxImage(null)}
                            className="flex items-center gap-1 text-white text-xs font-semibold bg-white/20 hover:bg-white/30 border border-white/20 px-3 py-1.5 rounded-full backdrop-blur-md transition-colors cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                            <span>{isEn ? 'Close' : 'Tutup'}</span>
                        </button>
                    </div>

                    {/* Scrollable Image Stage */}
                    <div
                        className={`w-full h-full flex p-4 sm:p-6 ${
                            lightboxZoomed
                                ? 'overflow-auto pt-16 pb-14'
                                : 'overflow-hidden items-center justify-center'
                        }`}
                    >
                        <img
                            src={lightboxImage}
                            alt={isEn ? 'Enlarged proof' : 'Bukti Besar'}
                            onClick={(e) => {
                                e.stopPropagation();
                                setLightboxZoomed((prev) => !prev);
                            }}
                            className={
                                lightboxZoomed
                                    ? 'm-auto max-w-none max-h-none h-[150vh] w-auto object-contain rounded-lg shadow-2xl cursor-zoom-out select-none shrink-0'
                                    : 'max-w-[92vw] max-h-[86vh] w-auto h-auto object-contain rounded-xl shadow-2xl cursor-zoom-in select-none'
                            }
                        />
                    </div>

                    {/* Bottom Hint */}
                    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] pointer-events-none">
                        <span className="text-[11px] text-white/75 bg-black/60 border border-white/15 px-3 py-1 rounded-full backdrop-blur-md whitespace-nowrap">
                            {lightboxZoomed
                                ? (isEn ? 'Click photo to reset • Press Esc to close' : 'Klik foto untuk normal • Tekan Esc untuk tutup')
                                : (isEn ? 'Click photo to zoom • Click outside or Esc to close' : 'Klik foto untuk perbesar • Klik luar / Esc untuk tutup')}
                        </span>
                    </div>
                </div>
            )}

            {/* TOAST FEEDBACK NOTIFICATION */}
            {actionNotice && (
                <div className="fixed top-16 right-4 z-[80] max-w-sm animate-in slide-in-from-top-3 fade-in">
                    <div className={`px-4 py-3 rounded-xl border shadow-2xl flex items-start gap-2.5 text-xs backdrop-blur-md ${
                        actionNotice.type === 'error'
                            ? 'bg-rose-950/95 border-rose-500/60 text-rose-200'
                            : actionNotice.type === 'warning'
                            ? 'bg-amber-950/95 border-amber-500/60 text-amber-200'
                            : actionNotice.type === 'info'
                            ? 'bg-sky-950/95 border-sky-500/60 text-sky-200'
                            : 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
                    }`}>
                        {actionNotice.type === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        ) : actionNotice.type === 'warning' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        ) : actionNotice.type === 'info' ? (
                            <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <span className="font-semibold leading-snug">{actionNotice.text}</span>
                        <button
                            type="button"
                            onClick={() => setActionNotice(null)}
                            className="ml-2 text-slate-400 hover:text-white shrink-0"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            )}

            {/* MODAL 5: ERP COLUMN CUSTOMIZER */}
            {showColumnModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
                    <div className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
                    }`}>
                        {/* Header */}
                        <div className={`p-4 border-b flex items-center justify-between liquid-glass-subtle ${
                            isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                        }`}>
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold">
                                    <SlidersHorizontal className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>{isEn ? 'Customize Data View' : 'Kustomisasi Tampilan Data'}</h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? `Select fields to display (${activeColumnCount} of ${columnDefs.length} active)` : `Pilih data yang ingin dimunculkan (${activeColumnCount} dari ${columnDefs.length} aktif)`}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowColumnModal(false)}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                }`}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Column Toggles & Card Color Mode */}
                        <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto">
                            {/* Card Accent Color Mode Selector */}
                            <div
                                className={`p-2.5 rounded-xl border space-y-2 mb-1 ${
                                    isDark
                                        ? 'bg-slate-800/75 border-slate-700/80'
                                        : 'bg-slate-50/90 border-slate-200'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2">
                                        <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                                        <span className={`text-xs font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {isEn ? 'Card Accent Color' : 'Warna Kartu Isu'}
                                        </span>
                                    </div>
                                    <div
                                        role="group"
                                        aria-label={isEn ? 'Card accent color' : 'Warna kartu isu'}
                                        className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-bold ${
                                            isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setCardColorMode('status')}
                                            aria-pressed={cardColorMode === 'status'}
                                            className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                cardColorMode === 'status'
                                                    ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                    : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            {isEn ? 'Issue Status' : 'Status Isu'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCardColorMode('department')}
                                            aria-pressed={cardColorMode === 'department'}
                                            className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                cardColorMode === 'department'
                                                    ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                    : isDark
                                                    ? 'text-slate-400 hover:text-white'
                                                    : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                        >
                                            {isEn ? 'Department' : 'Departemen'}
                                        </button>
                                    </div>
                                </div>

                                {cardColorMode === 'department' && (
                                    <div
                                        className={`pt-2 border-t flex flex-wrap gap-1.5 ${
                                            isDark ? 'border-slate-700/70' : 'border-slate-200/80'
                                        }`}
                                    >
                                        {DEPARTMENT_CARD_PALETTE.map((item) => (
                                            <span
                                                key={item.dept}
                                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                                    isDark
                                                        ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
                                                        : 'bg-white border-slate-200 text-slate-700'
                                                }`}
                                            >
                                                <span className={`w-2 h-2 rounded-full shrink-0 ${item.swatch}`} />
                                                <span>{formatDeptDisplay(item.dept)}</span>
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {columnDefs.map((col) => {
                                const isVisible = !!visibleColumns[col.id];
                                return (
                                    <div key={col.id} className="space-y-1.5">
                                        <button
                                            type="button"
                                            onClick={() => toggleColumn(col.id)}
                                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                                                isVisible
                                                    ? isDark
                                                        ? 'bg-slate-800/90 border-emerald-500/50 text-white'
                                                        : 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                                                    : isDark
                                                    ? 'bg-slate-900/60 border-slate-800 text-slate-500 hover:border-slate-700'
                                                    : 'bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5">
                                                {(() => {
                                                    const ColIcon = col.icon;
                                                    return <ColIcon className={`w-4 h-4 shrink-0 ${isVisible ? 'text-emerald-400' : 'text-slate-400'}`} />;
                                                })()}
                                                <span className={isVisible ? (isDark ? 'text-white font-semibold' : 'text-slate-900 font-semibold') : (isDark ? 'text-slate-400' : 'text-slate-500')}>{col.label}</span>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                {isVisible ? (
                                                    <span className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                                                        isDark ? 'text-emerald-400 bg-emerald-950/80 border-emerald-800/60' : 'text-emerald-800 bg-emerald-100 border-emerald-300'
                                                    }`}>
                                                        <Eye className="w-3 h-3" />
                                                        {isEn ? 'Shown' : 'Tampil'}
                                                    </span>
                                                ) : (
                                                    <span className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                                                        isDark ? 'text-slate-500 bg-slate-800/60 border-slate-800' : 'text-slate-500 bg-slate-200 border-slate-300'
                                                    }`}>
                                                        <EyeOff className="w-3 h-3" />
                                                        {isEn ? 'Hidden' : 'Disembunyikan'}
                                                    </span>
                                                )}
                                            </div>
                                        </button>

                                        {col.id === 'photo' && isVisible && (
                                            <div
                                                className={`ml-3 pl-3 border-l-2 flex items-center justify-between gap-2 py-1 ${
                                                    isDark ? 'border-emerald-500/40' : 'border-emerald-300'
                                                }`}
                                            >
                                                <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                    {isEn ? 'Card Photo Size' : 'Ukuran Foto di Kartu'}
                                                </span>
                                                <div
                                                    role="group"
                                                    aria-label={isEn ? 'Card photo size' : 'Ukuran foto di kartu'}
                                                    className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-bold ${
                                                        isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => setPhotoDisplayMode('compact')}
                                                        aria-pressed={photoDisplayMode === 'compact'}
                                                        className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                            photoDisplayMode === 'compact'
                                                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                                : isDark
                                                                ? 'text-slate-400 hover:text-white'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        {isEn ? 'Compact' : 'Ringkas'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setPhotoDisplayMode('original')}
                                                        aria-pressed={photoDisplayMode === 'original'}
                                                        className={`px-2 py-1 rounded-md transition-all cursor-pointer ${
                                                            photoDisplayMode === 'original'
                                                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                                : isDark
                                                                ? 'text-slate-400 hover:text-white'
                                                                : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        {isEn ? 'Original' : 'Ukuran Asli'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Actions Footer */}
                        <div className={`p-3 border-t flex items-center justify-between gap-2 ${
                            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                        }`}>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setAllColumns(!allColumnsSelected)}
                                    className={`px-2.5 py-1.5 text-[11px] rounded-lg transition-colors cursor-pointer ${
                                        isDark ? 'text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700' : 'text-slate-700 hover:text-slate-900 bg-slate-200 hover:bg-slate-300'
                                    }`}
                                >
                                    {allColumnsSelected
                                        ? (isEn ? 'Hide All' : 'Sembunyikan Semua')
                                        : (isEn ? 'Select All' : 'Pilih Semua')}
                                </button>
                                <button
                                    type="button"
                                    onClick={resetColumns}
                                    title={isEn ? 'Reset fields, photo size & card colors to default' : 'Kembalikan kolom, ukuran foto & warna kartu ke bawaan'}
                                    className={`px-2.5 py-1.5 text-[11px] rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                                        isDark ? 'text-slate-400 hover:text-slate-200 bg-slate-800/60 hover:bg-slate-800' : 'text-slate-600 hover:text-slate-800 bg-slate-200 hover:bg-slate-300'
                                    }`}
                                >
                                    <RotateCcw className="w-3 h-3" />
                                    Reset
                                </button>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowColumnModal(false)}
                                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition-all"
                            >
                                {isEn ? 'Done' : 'Selesai'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: DELETE / SOFT DELETE ISSUE */}
            {issueToDelete && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('delete')}
                        <div className="p-4 border-b border-slate-800 bg-rose-950/30 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold">
                                    <Trash2 className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-sm text-white">{isEn ? 'Delete Ticket' : 'Hapus Tiket'} #{issueToDelete.issue_code || ('LEAN-' + issueToDelete.id)}</h3>
                                    <p className="text-[11px] text-slate-400">{isEn ? 'Soft Delete & Spreadsheet Sync' : 'Soft Delete & Sinkronisasi Spreadsheet'}</p>
                                </div>
                            </div>
                            <button
                                onClick={closeDeleteModal}
                                disabled={isDeleting}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="p-3 bg-slate-800/80 border border-slate-700 rounded-xl space-y-1">
                                <div className="text-xs font-bold text-white line-clamp-2">{issueToDelete.title}</div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-2">
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className="text-slate-300">{issueToDelete.location}</strong></span>
                                    <span>•</span>
                                    <span>{isEn ? 'Reporter:' : 'Pelapor:'} <strong className="text-slate-300">{issueToDelete.reporter_name}</strong></span>
                                </div>
                            </div>

                            <div className="p-3 bg-amber-950/30 border border-amber-500/30 rounded-xl text-xs space-y-1 text-amber-200/90 leading-relaxed">
                                <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    {isEn ? 'Data Integrity Policy:' : 'Kebijakan Integritas Data:'}
                                </p>
                                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-200/80">
                                    {isEn ? (
                                        <li>Your name, deletion reason &amp; timestamp will be logged in the Audit Trail.</li>
                                    ) : (
                                        <li>Nama Anda, alasan penghapusan &amp; waktu akan dicatat di Audit Trail.</li>
                                    )}
                                </ul>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-delete-reason" className="block text-xs font-semibold text-slate-200">
                                        {isEn ? 'Deletion Reason (Required):' : 'Alasan Penghapusan (Wajib Diisi):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold ${
                                        deleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {deleteReason.trim().length}/5 {isEn ? 'min' : 'min.'}
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Duplicate report', 'Wrong / test entry', 'Resolved outside system']
                                        : ['Laporan duplikat', 'Salah input / uji coba', 'Selesai di luar sistem']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setDeleteReason(preset)}
                                            disabled={isDeleting}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                deleteReason.trim() === preset
                                                    ? 'bg-rose-600/30 border-rose-400/60 text-rose-200'
                                                    : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-delete-reason"
                                    rows={2}
                                    value={deleteReason}
                                    onChange={(e) => setDeleteReason(e.target.value)}
                                    disabled={isDeleting}
                                    placeholder={isEn
                                        ? 'Explain why this ticket should be archived (min 5 chars)...'
                                        : 'Jelaskan alasan tiket ini dihapus (minimal 5 karakter)...'}
                                    className="w-full rounded-xl bg-slate-900/80 border border-slate-700 focus:border-rose-500 focus:ring-1 focus:ring-rose-500 px-3 py-2 text-xs text-white placeholder-slate-500"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                                    {isEn ? 'Deleted By Authenticated Account:' : 'Dihapus Oleh Akun Terautentikasi:'}
                                </label>
                                <div className="w-full bg-slate-800/70 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 text-xs font-semibold flex items-center justify-between gap-2">
                                    <span className="truncate">{currentUser?.staff_name || myName}</span>
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 shrink-0">
                                        {currentUser?.is_admin ? 'Admin' : formatDeptDisplay(myDept)}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={closeDeleteModal}
                                disabled={isDeleting}
                                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={isDeleting || deleteReason.trim().length < 5}
                                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                            >
                                <Trash2 className={`w-3.5 h-3.5 ${isDeleting ? 'animate-spin' : ''}`} />
                                <span>{isDeleting ? (isEn ? 'Deleting...' : 'Menghapus...') : (isEn ? 'Delete Ticket' : 'Hapus Tiket')}</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL: REQUEST DELETE TO ADMIN */}
            {showRequestDeleteModal && (
                <div className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        <div className="p-4 border-b border-slate-800 bg-amber-950/30 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold">
                                    <Send className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? 'Request Admin Delete' : 'Ajukan Hapus ke Admin'} #{showRequestDeleteModal.issue_code || ('LEAN-' + showRequestDeleteModal.id)}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Sends direct WhatsApp alert & dashboard notification to Admin' : 'Kirim notifikasi WhatsApp langsung & dashboard ke Admin'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRequestDeleteModal(null)}
                                disabled={isRequestingDelete}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRequestDeleteSubmit} className="p-5 space-y-4">
                            <div className={`p-3 border rounded-xl space-y-1 ${
                                isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'
                            }`}>
                                <div className={`text-xs font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showRequestDeleteModal.title}
                                </div>
                                <div className={`text-[11px] flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{showRequestDeleteModal.location}</strong></span>
                                    <span>&bull;</span>
                                    <span>{isEn ? 'Status:' : 'Status:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{String(showRequestDeleteModal.status || 'open').toUpperCase()}</strong></span>
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-request-delete-reason" className={`block text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                        {isEn ? 'Deletion Request Reason (Required):' : 'Alasan Pengajuan Hapus (Wajib):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold tabular-nums ${
                                        requestDeleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {requestDeleteReason.trim().length}/500 ({isEn ? 'min 5' : 'min. 5'})
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Duplicate report', 'Wrong title / department', 'Wrong entry / test', 'No longer needed']
                                        : ['Laporan duplikat', 'Salah judul / departemen', 'Salah input / uji coba', 'Tidak jadi dilaporkan']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setRequestDeleteReason(preset)}
                                            disabled={isRequestingDelete}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                requestDeleteReason.trim() === preset
                                                    ? 'bg-rose-600/30 border-rose-400/60 text-rose-200'
                                                    : isDark
                                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-request-delete-reason"
                                    rows={3}
                                    maxLength={500}
                                    value={requestDeleteReason}
                                    onChange={(e) => setRequestDeleteReason(e.target.value)}
                                    disabled={isRequestingDelete}
                                    placeholder={isEn
                                        ? 'Explain why Admin should delete this ticket (min 5 chars)...'
                                        : 'Jelaskan mengapa Admin perlu menghapus tiket ini (minimal 5 karakter)...'}
                                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:border-rose-500 ${
                                        isDark
                                            ? 'bg-slate-900/80 border-slate-700 text-white placeholder-slate-500'
                                            : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                            </div>

                            <div className="pt-1 flex items-center justify-end gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setShowRequestDeleteModal(null)}
                                    disabled={isRequestingDelete}
                                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isRequestingDelete || requestDeleteReason.trim().length < 5}
                                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                                >
                                    {isRequestingDelete ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <Send className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isRequestingDelete ? (isEn ? 'Sending...' : 'Mengirim...') : (isEn ? 'Send Request' : 'Kirim Pengajuan')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: REJECT DELETE REQUEST (ADMIN ONLY) */}
            {showRejectDeleteModal && (
                <div className="fixed inset-0 z-[66] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-md border rounded-2xl shadow-2xl overflow-hidden flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        <div className="p-4 border-b border-slate-800 bg-amber-950/35 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold">
                                    <XCircle className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? 'Reject Deletion Request' : 'Tolak Permintaan Hapus'} #{showRejectDeleteModal.issue_code || ('LEAN-' + showRejectDeleteModal.id)}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Notifies requester via WhatsApp, Web Push & Dashboard' : 'Memberi tahu pemohon lewat WhatsApp, Web Push & Dashboard'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowRejectDeleteModal(null)}
                                disabled={isRejectingDelete}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleRejectDeleteSubmit} className="p-5 space-y-4">
                            <div className={`p-3 border rounded-xl space-y-1 ${
                                isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'
                            }`}>
                                <div className={`text-xs font-bold line-clamp-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {showRejectDeleteModal.title}
                                </div>
                                <div className={`text-[11px] flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    <span>{isEn ? 'Location:' : 'Lokasi:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{showRejectDeleteModal.location}</strong></span>
                                    <span>&bull;</span>
                                    <span>{isEn ? 'Status:' : 'Status:'} <strong className={isDark ? 'text-slate-300' : 'text-slate-800'}>{String(showRejectDeleteModal.status || 'open').toUpperCase()}</strong></span>
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <label htmlFor="lean-reject-delete-reason" className={`block text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                                        {isEn ? 'Rejection Reason (Required):' : 'Alasan Penolakan (Wajib):'} <span className="text-rose-400">*</span>
                                    </label>
                                    <span className={`text-[10px] font-semibold tabular-nums ${
                                        rejectDeleteReason.trim().length >= 5 ? 'text-emerald-400' : 'text-amber-300'
                                    }`}>
                                        {rejectDeleteReason.trim().length}/500 ({isEn ? 'min 5' : 'min. 5'})
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 mb-2">
                                    {(isEn
                                        ? ['Valid ticket / needs work', 'Not a duplicate report', 'Reason unclear — please clarify', 'Already being handled']
                                        : ['Tiket masih valid / perlu dikerjakan', 'Bukan laporan duplikat', 'Alasan kurang jelas — mohon lengkapi', 'Sudah dalam proses penanganan']
                                    ).map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setRejectDeleteReason(preset)}
                                            disabled={isRejectingDelete}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border transition cursor-pointer ${
                                                rejectDeleteReason.trim() === preset
                                                    ? 'bg-amber-600/30 border-amber-400/60 text-amber-200'
                                                    : isDark
                                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>
                                <textarea
                                    id="lean-reject-delete-reason"
                                    rows={3}
                                    maxLength={500}
                                    value={rejectDeleteReason}
                                    onChange={(e) => setRejectDeleteReason(e.target.value)}
                                    disabled={isRejectingDelete}
                                    placeholder={isEn
                                        ? 'Explain why this deletion request is rejected (min 5 chars)...'
                                        : 'Jelaskan alasan penolakan permintaan hapus ini (minimal 5 karakter)...'}
                                    className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:border-amber-500 ${
                                        isDark
                                            ? 'bg-slate-900/80 border-slate-700 text-white placeholder-slate-500'
                                            : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                    }`}
                                />
                            </div>

                            <div className="pt-1 flex items-center justify-end gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setShowRejectDeleteModal(null)}
                                    disabled={isRejectingDelete}
                                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                                >
                                    {isEn ? 'Cancel' : 'Batal'}
                                </button>
                                <button
                                    type="submit"
                                    disabled={isRejectingDelete || rejectDeleteReason.trim().length < 5}
                                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-md shadow-amber-600/30 flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                                >
                                    {isRejectingDelete ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                        <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    <span>{isRejectingDelete ? (isEn ? 'Rejecting...' : 'Menolak...') : (isEn ? 'Reject Request' : 'Tolak Permintaan')}</span>
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 6: OFFLINE OUTBOX MODAL (HP LOCAL STORAGE QUEUE) */}
            {showOutboxModal && (
                <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
                    <div className={`relative w-full max-w-lg border rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                    }`}>
                        {renderModalBufferOverlay('outbox')}
                        {/* Header */}
                        <div className={`p-4 border-b flex items-center justify-between liquid-glass-subtle ${
                            isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                        }`}>
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center">
                                    <CloudUpload className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? 'Device Offline Queue (Outbox)' : 'Antrean Offline HP (Outbox)'}
                                    </h3>
                                    <p className="text-[11px] text-slate-400">
                                        {outboxTickets.length} {isEn ? 'ticket(s) saved in device memory' : 'tiket tersimpan di memori perangkat'}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setShowOutboxModal(false)}
                                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Outbox Content List */}
                        <div className="p-4 overflow-y-auto space-y-3 flex-1">
                            {outboxTickets.length === 0 ? (
                                <div className="text-center py-8 text-slate-400">
                                    <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 mb-2 opacity-80" />
                                    <p className="font-bold text-xs">{isEn ? 'Queue Clean / Empty' : 'Antrean Bersih / Kosong'}</p>
                                    <p className="text-[11px] mt-0.5 max-w-xs mx-auto">
                                        {isEn
                                            ? 'All reports from this device have been sent to the Cloud server and synced to Google Sheets.'
                                            : 'Semua laporan dari HP ini telah berhasil dikirim ke server Cloud dan disinkronkan ke Google Sheets.'}
                                    </p>
                                </div>
                            ) : (
                                outboxTickets.map((item) => (
                                    <div
                                        key={item.id}
                                        className={`p-3 rounded-xl border flex gap-3 items-start justify-between transition-all ${
                                            isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200 shadow-xs'
                                        }`}
                                    >
                                        {/* Photo thumbnail */}
                                        <div className="w-14 h-14 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
                                            {item.imagePreview ? (
                                                <img src={item.imagePreview} alt={isEn ? 'Photo' : 'Foto'} className="w-full h-full object-cover" />
                                            ) : (
                                                <img
                                                    src="/logo.png"
                                                    alt=""
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="w-8 h-8 object-contain brightness-0 invert opacity-45 pointer-events-none"
                                                />
                                            )}
                                        </div>

                                        {/* Ticket Details */}
                                        <div className="min-w-0 flex-1">
                                            <h4 className={`font-bold text-xs truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                {item.title}
                                            </h4>
                                            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 mt-0.5">
                                                <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                                                <span className="truncate">{item.location}</span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                                {item.target_departments?.map((d) => (
                                                    <span key={d} className="text-[9.5px] px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-300 font-semibold border border-indigo-500/30">
                                                        {formatDeptDisplay(d)}
                                                    </span>
                                                ))}
                                                <span className="text-[9.5px] text-slate-500 ml-auto">
                                                    {new Date(item.createdAt).toLocaleTimeString(isEn ? 'en-US' : 'id-ID', { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                            {item.estimated_completion_at && (
                                                <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                    <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                                    <span>
                                                        {isEn ? 'Target:' : 'Target:'}{' '}
                                                        {formatEtaDisplayWib(item.estimated_completion_at, isEn, true)}
                                                    </span>
                                                </div>
                                            )}
                                            {item.errorMessage && (
                                                <p className="text-[10px] text-rose-400 mt-1 bg-rose-950/40 px-2 py-0.5 rounded border border-rose-800/40 truncate">
                                                    {isEn ? 'Failed:' : 'Gagal:'} {item.errorMessage}
                                                </p>
                                            )}
                                        </div>

                                        {/* Delete Action */}
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteOutboxItem(item.id)}
                                            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
                                            title={isEn ? 'Cancel and delete this draft' : 'Batalkan dan hapus draf ini'}
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Footer */}
                        <div className={`p-3.5 border-t flex items-center justify-between gap-3 ${
                            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                        }`}>
                            <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                    {isOnline ? (isEn ? 'Online (Ready to Send)' : 'Online (Siap Kirim)') : (isEn ? 'Offline (Waiting for Signal)' : 'Offline (Menunggu Sinyal)')}
                                </span>
                            </div>
                            {outboxTickets.length > 0 && (
                                <button
                                    type="button"
                                    onClick={handleManualSync}
                                    disabled={!isOnline || isSyncingOutbox}
                                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                    {isSyncingOutbox ? (
                                        <>
                                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                            <span>{isEn ? 'Sending...' : 'Mengirim...'}</span>
                                        </>
                                    ) : (
                                        <>
                                            <CloudUpload className="w-3.5 h-3.5" />
                                            <span>{isEn ? `Send All (${outboxTickets.length})` : `Kirim Semua (${outboxTickets.length})`}</span>
                                        </>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* FLOATING QUICK-RETURN TO TICKET BUTTON */}
            {returnTicket && viewMode === 'analytics' && (
                <div className={`fixed bottom-28 md:bottom-6 right-4 sm:right-6 z-50 flex items-center gap-2 border rounded-2xl p-2 pl-3.5 shadow-2xl animate-in slide-in-from-bottom-4 duration-200 liquid-glass-pill ${
                    isDark ? 'liquid-glass-dark text-sky-300' : 'liquid-glass-light text-sky-700'
                }`}>
                    <button
                        type="button"
                        onClick={() => {
                            handleViewModeChange(returnTicket.previousViewMode || 'cards');
                            setSelectedDetailIssue(returnTicket.issue);
                            setReturnTicket(null);
                        }}
                        className={`flex items-center gap-2 text-xs font-bold transition-colors cursor-pointer ${
                            isDark ? 'text-sky-300 hover:text-white' : 'text-sky-700 hover:text-sky-900'
                        }`}
                    >
                        <ArrowLeft className="w-4 h-4 text-sky-400 animate-pulse" />
                        <span>{isEn ? 'Back to Ticket' : 'Kembali ke Tiket'} #{returnTicket.issue.issue_code || returnTicket.issue.id}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setReturnTicket(null)}
                        className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs ml-1 transition-colors cursor-pointer"
                        title={isEn ? 'Dismiss back button' : 'Tutup tombol kembali'}
                    >
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Mobile Single Bottom-Right High-Contrast Filter Popup Above Bottom Nav */}
            {!returnTicket && (
                <div
                    ref={mobilePresetMenuRef}
                    className="fixed bottom-[76px] right-3 z-30 sm:hidden"
                >
                    {showMobilePresetMenu && (
                        <div
                            role="dialog"
                            aria-label="Filter"
                            className={`absolute bottom-full right-0 mb-2 w-64 p-3 rounded-2xl border max-h-[75vh] overflow-y-auto backdrop-blur-xl flex flex-col ${
                                isDark
                                    ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-2xl'
                                    : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.22)]'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                                <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                                    <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-500" />
                                    <span>Filter</span>
                                </span>
                                {activeExtraFilterCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={resetExtraFilters}
                                        className={`px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-white/10 hover:bg-white/15 text-slate-300'
                                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                        }`}
                                    >
                                        Reset
                                    </button>
                                )}
                            </div>

                            {/* Section 1: Preset Status */}
                            <div
                                className={`px-0.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider ${
                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                            >
                                {isEn ? 'Status Preset' : 'Preset Status'}
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                {[
                                    { key: 'all', label: isEn ? 'All' : 'Semua' },
                                    { key: 'active', label: isEn ? 'Active' : 'Isu Aktif' },
                                    { key: 'resolved', label: isEn ? 'Resolved' : 'Selesai' },
                                ].map((presetOpt) => {
                                    const isPresetActive = activeStatusPresetKey === presetOpt.key;
                                    return (
                                        <button
                                            key={presetOpt.key}
                                            type="button"
                                            onClick={() => setStatusPreset(presetOpt.key)}
                                            aria-pressed={isPresetActive}
                                            className={`px-1.5 py-1.5 rounded-xl border text-[10.5px] font-semibold text-center truncate transition-colors cursor-pointer ${
                                                isPresetActive
                                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                    : isDark
                                                    ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                            }`}
                                        >
                                            {presetOpt.label}
                                        </button>
                                    );
                                })}
                            </div>

                            <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                            {renderExtraFilterSections()}
                        </div>
                    )}

                    <button
                        type="button"
                        onClick={() => setShowMobilePresetMenu((prev) => !prev)}
                        aria-expanded={showMobilePresetMenu}
                        aria-haspopup="dialog"
                        className={`h-9 px-3.5 rounded-full border text-[11.5px] font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                            activeExtraFilterCount > 0
                                ? 'bg-emerald-600 border-emerald-400/80 text-white keep-white shadow-[0_10px_28px_rgba(4,120,87,0.45)]'
                                : isDark
                                ? 'bg-[#1c2333] border-white/20 text-white keep-white shadow-[0_10px_28px_rgba(0,0,0,0.55)]'
                                : 'bg-[#14171f] border-slate-700/80 text-white keep-white shadow-[0_10px_28px_rgba(15,23,42,0.4)]'
                        }`}
                    >
                        <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                        <span>Filter</span>
                        {activeExtraFilterCount > 0 && (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums bg-black/25 text-white keep-white">
                                {activeExtraFilterCount}
                            </span>
                        )}
                        <span className="text-[10px] leading-none opacity-85">
                            {showMobilePresetMenu ? '▾' : '▴'}
                        </span>
                    </button>
                </div>
            )}

            {/* Mobile Bottom Navigation Bar */}
            <LeanBottomNav
                activePage="dashboard"
                onReport={() => setShowReportModal(true)}
            />
        </div>
    );
}
