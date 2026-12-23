import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Button } from '@/Components/UI/Button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/UI/Dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/UI/Select';
import {
    Loader2, Download, FileText, Filter, RefreshCw, CheckCircle2,
    Clock, AlertTriangle, Layers, Building2, SlidersHorizontal, Check, X,
    ExternalLink, ZoomIn, ZoomOut, Maximize2, Minimize2, PanelLeftClose,
    PanelLeftOpen, RotateCcw, Calendar, ChevronDown
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useAuth } from '@/hooks/useAuth';
import { formatDepartmentDisplay } from '@/constants/staff';
import {
    MONTH_OPTIONS_TIME_FILTER,
    getWibDateKey,
    shiftDateKeyDays,
    formatShortDateKey,
} from '@/constants/leanDashboard';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const STATUS_OPTIONS = [
    { id: 'open', labelId: 'Open', labelEn: 'Open', color: 'text-rose-500' },
    { id: 'in_progress', labelId: 'In Progress', labelEn: 'In Progress', color: 'text-blue-500' },
    { id: 'pending', labelId: 'Pending', labelEn: 'Pending', color: 'text-amber-500' },
    { id: 'resolved', labelId: 'Selesai (Resolved)', labelEn: 'Resolved', color: 'text-emerald-500' },
];

const LIMIT_OPTIONS = [15, 30, 50, 100, 200, 'All'];
const ZOOM_LEVELS = [75, 100, 125, 150, 175, 200];

const QUICK_TIME_OPTIONS = [
    { id: 'all', shortId: 'Semua Bulan', shortEn: 'All Months', labelId: 'Semua Bulan', labelEn: 'All Months' },
    { id: 'today', shortId: 'Hari Ini', shortEn: 'Today', labelId: 'Hari Ini', labelEn: 'Today' },
    { id: '1w', shortId: '1 Minggu', shortEn: '1 Week', labelId: '1 Minggu Terakhir', labelEn: 'Last 1 Week' },
    { id: '2w', shortId: '2 Minggu', shortEn: '2 Weeks', labelId: '2 Minggu Terakhir', labelEn: 'Last 2 Weeks' },
    { id: '3w', shortId: '3 Minggu', shortEn: '3 Weeks', labelId: '3 Minggu Terakhir', labelEn: 'Last 3 Weeks' },
    { id: '4w', shortId: '4 Minggu', shortEn: '4 Weeks', labelId: '4 Minggu Terakhir', labelEn: 'Last 4 Weeks' },
];

const getCurrentWibYearStr = () => getWibDateKey(new Date())?.slice(0, 4) || String(new Date().getFullYear());

const getCurrentWibMonthStr = () => {
    const key = getWibDateKey(new Date());
    if (!key) return String(new Date().getMonth() + 1);
    return String(parseInt(key.slice(5, 7), 10));
};

const getDaysInMonth = (yearNum, monthNum) => {
    const y = Number(yearNum);
    const m = Number(monthNum);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return 31;
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const normalizeInitialTimeRange = (val) => {
    if (!val || typeof val !== 'string') return 'all';
    if (val === '7d') return '1w';
    if (val === '30d') return '4w';
    if (val === 'all' || val === 'today' || val === 'custom_date') return val;
    if (/^[1-4]w$/.test(val)) return val;
    if (/^month_([1-9]|1[0-2])$/.test(val)) return val;
    return 'all';
};

const buildYearMonthDayKey = (yearStr, monthStr, dayStr) => {
    const y = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const d = parseInt(dayStr, 10);
    if (!Number.isInteger(y) || y < 1970 || !Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(d) || d < 1) {
        return null;
    }
    const maxDay = getDaysInMonth(y, m);
    const clampedDay = Math.min(d, maxDay);
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
};

const resolveConcreteYear = (candidate, availYears, issueList) => {
    const candStr = String(candidate || '');
    if (/^\d{4}$/.test(candStr)) {
        return candStr;
    }
    const yearSet = new Set();
    (availYears || []).forEach((yr) => {
        const num = parseInt(yr, 10);
        if (!isNaN(num) && num >= 1970) yearSet.add(num);
    });
    (issueList || []).forEach((iss) => {
        const rawDate = iss?.created_at || iss?.reported_at || iss?.reportedAt;
        const dk = getWibDateKey(rawDate);
        if (dk) yearSet.add(parseInt(dk.slice(0, 4), 10));
    });
    if (yearSet.size > 0) {
        return String(Math.max(...Array.from(yearSet)));
    }
    return getCurrentWibYearStr();
};

export function ExportPdfModal({
    open,
    onOpenChange,
    issues = [],
    allIssues = null,
    initialYear = 'all',
    initialTimeRange = 'all',
    availableYears = [],
    departments = [],
    timeLabel = '',
    stats = {},
    deptTargetData = [],
    hotspotList = [],
}) {
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    const { isDark } = useLeanTheme();
    const { canExportReports } = useAuth();

    const sourceIssues = Array.isArray(allIssues) ? allIssues : issues;

    const [selectedYear, setSelectedYear] = useState(() =>
        resolveConcreteYear(initialYear, availableYears, sourceIssues)
    );
    const [selectedTimeRange, setSelectedTimeRange] = useState(() =>
        normalizeInitialTimeRange(initialTimeRange)
    );
    const [showPeriodMenu, setShowPeriodMenu] = useState(false);
    const periodMenuRef = useRef(null);
    const [customStartMonth, setCustomStartMonth] = useState('');
    const [customStartDay, setCustomStartDay] = useState('');
    const [customEndMonth, setCustomEndMonth] = useState('');
    const [customEndDay, setCustomEndDay] = useState('');
    const [selectedStatuses, setSelectedStatuses] = useState(['open', 'in_progress', 'pending', 'resolved']);
    const [selectedDept, setSelectedDept] = useState('all');
    const [selectedLocation, setSelectedLocation] = useState('all');
    const [sortOrder, setSortOrder] = useState('newest');
    const [limit, setLimit] = useState('All');
    const [includeKpiSummary, setIncludeKpiSummary] = useState(true);
    const [includePendingTimeline, setIncludePendingTimeline] = useState(true);
    const [includeReopenTimeline, setIncludeReopenTimeline] = useState(true);

    const [previewUrl, setPreviewUrl] = useState(null);
    const [isPreviewLoading, setIsPreviewLoading] = useState(false);
    const [isExporting, setIsExporting] = useState(false);

    // Preview zoom & layout controls
    const [previewZoom, setPreviewZoom] = useState('fit'); // 'fit' | 75 | 100 | 125 | 150 | 175 | 200
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);

    const handleZoomIn = () => {
        setPreviewZoom((prev) => {
            if (prev === 'fit') return 125;
            const idx = ZOOM_LEVELS.indexOf(prev);
            if (idx === -1) return 125;
            return ZOOM_LEVELS[Math.min(idx + 1, ZOOM_LEVELS.length - 1)];
        });
    };

    const handleZoomOut = () => {
        setPreviewZoom((prev) => {
            if (prev === 'fit') return 75;
            const idx = ZOOM_LEVELS.indexOf(prev);
            if (idx === -1) return 100;
            return ZOOM_LEVELS[Math.max(idx - 1, 0)];
        });
    };

    const handleZoomReset = () => setPreviewZoom('fit');

    const canZoomIn = previewZoom === 'fit' || previewZoom < ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
    const canZoomOut = previewZoom === 'fit' || previewZoom > ZOOM_LEVELS[0];

    // Freeze/snapshot issues dataset on modal open so background 4s polling does not trigger PDF rebuilds
    const [modalIssues, setModalIssues] = useState(sourceIssues);
    const prevOpenRef = useRef(false);

    useEffect(() => {
        if (open && !prevOpenRef.current) {
            setModalIssues(sourceIssues);
            setSelectedYear(resolveConcreteYear(initialYear, availableYears, sourceIssues));
            setSelectedTimeRange(normalizeInitialTimeRange(initialTimeRange));
            setShowPeriodMenu(false);
            setCustomStartMonth('');
            setCustomStartDay('');
            setCustomEndMonth('');
            setCustomEndDay('');
            setIsFullscreen(false);
            setIsSidebarOpen(true);
            setPreviewZoom('fit');
        }
        prevOpenRef.current = open;
    }, [open, sourceIssues, initialYear, initialTimeRange, availableYears]);

    // Close period popover on outside click or Escape (without dismissing parent dialog)
    useEffect(() => {
        if (!showPeriodMenu) return undefined;

        const handleMouseDown = (event) => {
            if (!periodMenuRef.current?.contains(event.target)) {
                setShowPeriodMenu(false);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setShowPeriodMenu(false);
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown, true);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [showPeriodMenu]);

    // Clamp custom days when year/month changes (e.g. Feb 29 -> Feb 28 in non-leap years)
    useEffect(() => {
        const yrNum = parseInt(selectedYear, 10);
        if (customStartMonth && customStartDay) {
            const maxD = getDaysInMonth(yrNum, parseInt(customStartMonth, 10));
            if (parseInt(customStartDay, 10) > maxD) {
                setCustomStartDay(String(maxD));
            }
        }
        if (customEndMonth && customEndDay) {
            const maxD = getDaysInMonth(yrNum, parseInt(customEndMonth, 10));
            if (parseInt(customEndDay, 10) > maxD) {
                setCustomEndDay(String(maxD));
            }
        }
    }, [selectedYear, customStartMonth, customStartDay, customEndMonth, customEndDay]);

    const handleStartMonthChange = (m) => {
        setCustomStartMonth(m);
        if (!m) {
            setCustomStartDay('');
            return;
        }
        const maxD = getDaysInMonth(parseInt(selectedYear, 10), parseInt(m, 10));
        if (!customStartDay) {
            setCustomStartDay('1');
        } else if (parseInt(customStartDay, 10) > maxD) {
            setCustomStartDay(String(maxD));
        }
    };

    const handleStartDayChange = (d) => {
        setCustomStartDay(d);
        if (d && !customStartMonth) {
            const fallbackMonth = getCurrentWibMonthStr();
            setCustomStartMonth(fallbackMonth);
            const maxD = getDaysInMonth(parseInt(selectedYear, 10), parseInt(fallbackMonth, 10));
            if (parseInt(d, 10) > maxD) {
                setCustomStartDay(String(maxD));
            }
        }
    };

    const handleEndMonthChange = (m) => {
        setCustomEndMonth(m);
        if (!m) {
            setCustomEndDay('');
            return;
        }
        const maxD = getDaysInMonth(parseInt(selectedYear, 10), parseInt(m, 10));
        if (!customEndDay) {
            const defaultDay = customStartMonth === m && customStartDay ? customStartDay : '1';
            setCustomEndDay(String(Math.min(parseInt(defaultDay, 10) || 1, maxD)));
        } else if (parseInt(customEndDay, 10) > maxD) {
            setCustomEndDay(String(maxD));
        }
    };

    const handleEndDayChange = (d) => {
        setCustomEndDay(d);
        if (d && !customEndMonth) {
            const fallbackMonth = customStartMonth || getCurrentWibMonthStr();
            setCustomEndMonth(fallbackMonth);
            const maxD = getDaysInMonth(parseInt(selectedYear, 10), parseInt(fallbackMonth, 10));
            if (parseInt(d, 10) > maxD) {
                setCustomEndDay(String(maxD));
            }
        }
    };

    const clearCustomDates = () => {
        setCustomStartMonth('');
        setCustomStartDay('');
        setCustomEndMonth('');
        setCustomEndDay('');
        if (selectedTimeRange === 'custom_date') {
            setSelectedTimeRange('all');
        }
    };

    const customStartKey = useMemo(
        () => buildYearMonthDayKey(selectedYear, customStartMonth, customStartDay),
        [selectedYear, customStartMonth, customStartDay]
    );
    const customEndKey = useMemo(
        () => buildYearMonthDayKey(selectedYear, customEndMonth, customEndDay),
        [selectedYear, customEndMonth, customEndDay]
    );

    const startDayOptions = useMemo(() => {
        const count = customStartMonth
            ? getDaysInMonth(parseInt(selectedYear, 10), parseInt(customStartMonth, 10))
            : 31;
        return Array.from({ length: count }, (_, idx) => String(idx + 1));
    }, [selectedYear, customStartMonth]);

    const endDayOptions = useMemo(() => {
        const count = customEndMonth
            ? getDaysInMonth(parseInt(selectedYear, 10), parseInt(customEndMonth, 10))
            : 31;
        return Array.from({ length: count }, (_, idx) => String(idx + 1));
    }, [selectedYear, customEndMonth]);

    // Derive sorted concrete year options from availableYears prop + modalIssues (WIB) + current WIB year
    const yearOptions = useMemo(() => {
        const yearSet = new Set();
        (availableYears || []).forEach((yr) => {
            const num = parseInt(yr, 10);
            if (!isNaN(num) && num >= 1970) yearSet.add(num);
        });
        (modalIssues || []).forEach((iss) => {
            const rawDate = iss?.created_at || iss?.reported_at || iss?.reportedAt;
            const dk = getWibDateKey(rawDate);
            if (dk) yearSet.add(parseInt(dk.slice(0, 4), 10));
        });
        const currYr = parseInt(getCurrentWibYearStr(), 10);
        if (!isNaN(currYr)) yearSet.add(currYr);
        const selYr = parseInt(selectedYear, 10);
        if (!isNaN(selYr)) yearSet.add(selYr);
        return Array.from(yearSet).sort((a, b) => b - a);
    }, [availableYears, modalIssues, selectedYear]);

    // Filter modalIssues strictly by fixed selectedYear + selectedTimeRange in WIB (Asia/Jakarta)
    const periodFilteredIssues = useMemo(() => {
        const todayWibKey = getWibDateKey(new Date());
        const rollingDaysMap = {
            '1w': 7,
            '2w': 14,
            '3w': 21,
            '4w': 28,
            '7d': 7,
            '30d': 30,
        };

        return (modalIssues || []).filter((issue) => {
            const rawDate = issue.created_at || issue.reported_at || issue.reportedAt;
            const issueDateKey = getWibDateKey(rawDate);
            if (!issueDateKey) return true;

            // Year is always fixed to selectedYear
            if (issueDateKey.slice(0, 4) !== selectedYear) {
                return false;
            }

            if (selectedTimeRange === 'all') return true;
            if (selectedTimeRange === 'today') {
                return Boolean(todayWibKey && issueDateKey === todayWibKey);
            }
            if (rollingDaysMap[selectedTimeRange]) {
                if (!todayWibKey) return true;
                const days = rollingDaysMap[selectedTimeRange];
                const startKey = shiftDateKeyDays(todayWibKey, -(days - 1));
                if (!startKey) return true;
                return issueDateKey >= startKey && issueDateKey <= todayWibKey;
            }
            if (selectedTimeRange.startsWith('month_')) {
                const mNum = parseInt(selectedTimeRange.replace('month_', ''), 10);
                return parseInt(issueDateKey.slice(5, 7), 10) === mNum;
            }
            if (selectedTimeRange === 'custom_date') {
                if (customStartKey && customEndKey) {
                    const minK = customStartKey <= customEndKey ? customStartKey : customEndKey;
                    const maxK = customStartKey <= customEndKey ? customEndKey : customStartKey;
                    return issueDateKey >= minK && issueDateKey <= maxK;
                }
                const singleKey = customStartKey || customEndKey;
                if (singleKey) {
                    return issueDateKey === singleKey;
                }
                return true;
            }
            return true;
        });
    }, [modalIssues, selectedYear, selectedTimeRange, customStartKey, customEndKey]);

    // Extract unique locations from periodFilteredIssues
    const availableLocations = useMemo(() => {
        const set = new Set();
        periodFilteredIssues.forEach((i) => {
            if (i.location && typeof i.location === 'string' && i.location.trim()) {
                set.add(i.location.trim());
            }
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    }, [periodFilteredIssues]);

    // Reset selectedLocation if it no longer exists in the newly selected year/period
    useEffect(() => {
        if (selectedLocation !== 'all' && !availableLocations.includes(selectedLocation)) {
            setSelectedLocation('all');
        }
    }, [availableLocations, selectedLocation]);

    const logoImgRef = useRef(null);

    // Preload logo for jsPDF without transparent canvas artifacts
    useEffect(() => {
        if (!logoImgRef.current && typeof window !== 'undefined') {
            const img = new Image();
            img.src = '/logo.png';
            img.onload = () => {
                try {
                    const canvas = document.createElement('canvas');
                    canvas.width = img.width || 240;
                    canvas.height = img.height || 240;
                    const ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0);
                    logoImgRef.current = canvas.toDataURL('image/jpeg', 0.95);
                } catch (e) {
                    console.warn('[ExportPdfModal] Failed to convert logo to canvas:', e);
                }
            };
        }
    }, []);

    // Filter & sort issues based on user selection in modal (using stable periodFilteredIssues snapshot)
    const filteredIssues = useMemo(() => {
        const result = periodFilteredIssues.filter((issue) => {
            // Status match
            const statusKey = issue.status === 'solved' ? 'resolved' : (issue.status || 'open');
            if (!selectedStatuses.includes(statusKey)) return false;

            // Department match
            if (selectedDept !== 'all') {
                const targetDepts = Array.isArray(issue.target_departments)
                    ? issue.target_departments
                    : (issue.department ? [issue.department] : []);
                const match = targetDepts.some((d) => String(d).toLowerCase() === selectedDept.toLowerCase());
                if (!match) return false;
            }

            // Location match
            if (selectedLocation !== 'all') {
                if (String(issue.location || '').trim().toLowerCase() !== selectedLocation.toLowerCase()) {
                    return false;
                }
            }

            return true;
        });

        // Apply sort order
        return result.sort((a, b) => {
            const timeA = new Date(a.created_at || a.reported_at || a.reportedAt || 0).getTime();
            const timeB = new Date(b.created_at || b.reported_at || b.reportedAt || 0).getTime();

            if (sortOrder === 'oldest') {
                return timeA - timeB;
            }
            if (sortOrder === 'duration') {
                const durA = (a.resolved_at ? new Date(a.resolved_at).getTime() : Date.now()) - timeA;
                const durB = (b.resolved_at ? new Date(b.resolved_at).getTime() : Date.now()) - timeB;
                return durB - durA;
            }
            // default newest
            return timeB - timeA;
        });
    }, [periodFilteredIssues, selectedStatuses, selectedDept, selectedLocation, sortOrder]);

    const displayIssues = useMemo(() => {
        if (limit === 'All') return filteredIssues;
        const num = parseInt(limit, 10);
        return isNaN(num) ? filteredIssues : filteredIssues.slice(0, num);
    }, [filteredIssues, limit]);

    // Dynamic period label derived from modal's fixed selectedYear & selectedTimeRange (ASCII-safe for jsPDF Helvetica)
    const periodRangeLabel = useMemo(() => {
        const quickOpt = QUICK_TIME_OPTIONS.find((o) => o.id === selectedTimeRange);
        if (quickOpt) {
            return isEn ? quickOpt.labelEn : quickOpt.labelId;
        }
        if (selectedTimeRange.startsWith('month_')) {
            const mVal = selectedTimeRange.replace('month_', '');
            const mOpt = MONTH_OPTIONS_TIME_FILTER.find((m) => m.value === mVal);
            if (mOpt) {
                return isEn ? mOpt.fullEn : `Bulan ${mOpt.fullId}`;
            }
        }
        if (selectedTimeRange === 'custom_date') {
            if (customStartKey && customEndKey) {
                const minK = customStartKey <= customEndKey ? customStartKey : customEndKey;
                const maxK = customStartKey <= customEndKey ? customEndKey : customStartKey;
                if (minK === maxK) {
                    return formatShortDateKey(minK, isEn);
                }
                return `${formatShortDateKey(minK, isEn)} - ${formatShortDateKey(maxK, isEn)}`;
            }
            const singleKey = customStartKey || customEndKey;
            if (singleKey) {
                return formatShortDateKey(singleKey, isEn);
            }
            return isEn ? 'Custom Date' : 'Tanggal Khusus';
        }
        return timeLabel || (isEn ? 'All Months' : 'Semua Bulan');
    }, [selectedTimeRange, customStartKey, customEndKey, isEn, timeLabel]);

    const resolvedPeriod = useMemo(() => {
        const yrText = isEn ? `Year ${selectedYear}` : `Tahun ${selectedYear}`;
        return `${yrText} | ${periodRangeLabel}`;
    }, [selectedYear, periodRangeLabel, isEn]);

    // Dynamic KPI summary stats recomputed from filteredIssues inside the modal
    const computedStats = useMemo(() => {
        const total = filteredIssues.length;
        const resolved = filteredIssues.filter((i) => i.status === 'resolved' || i.status === 'solved').length;
        const activeCount = total - resolved;
        const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
        const backlogRate = total > 0 ? Math.round((activeCount / total) * 100) : 0;

        let evaluatedSlaCount = 0;
        let onTimeResolvedCount = 0;

        filteredIssues.forEach((issue) => {
            const isRes = issue.status === 'resolved' || issue.status === 'solved';
            const rawEta = issue.estimated_completion_at || issue.estimatedCompletionAt;
            if (!isRes || !rawEta) return;

            const etaMs = new Date(rawEta).getTime();
            const rawRes = issue.resolved_at || issue.solved_at || issue.solvedAt || issue.updated_at;
            const resMs = rawRes ? new Date(rawRes).getTime() : NaN;
            if (isNaN(etaMs) || isNaN(resMs)) return;

            evaluatedSlaCount += 1;
            if (resMs <= etaMs) {
                onTimeResolvedCount += 1;
            }
        });

        const onTimeRate = evaluatedSlaCount > 0
            ? Math.round((onTimeResolvedCount / evaluatedSlaCount) * 100)
            : 0;

        return {
            total,
            resolved,
            activeCount,
            resolutionRate,
            backlogRate,
            evaluatedSlaCount,
            onTimeResolvedCount,
            onTimeRate,
        };
    }, [filteredIssues]);

    // Helpers
    const formatDateTime = (val) => {
        if (!val) return '-';
        let d;
        if (typeof val === 'number') {
            d = new Date(val);
        } else if (/^\d+$/.test(String(val).trim())) {
            let num = parseInt(val, 10);
            if (num < 10000000000) num *= 1000;
            d = new Date(num);
        } else {
            d = new Date(val);
        }
        if (isNaN(d.getTime())) return String(val);
        return d.toLocaleString('en-GB', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        }).replace(',', '');
    };

    const formatFullDateTimeWib = (val) => {
        if (!val) return '-';
        const d = new Date(val);
        if (isNaN(d.getTime())) return String(val);
        const formatted = d.toLocaleString(isEn ? 'en-GB' : 'id-ID', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).replace(',', '');
        return `${formatted} WIB`;
    };

    const formatMinutesCompact = (totalMins) => {
        if (totalMins === null || totalMins === undefined || Number.isNaN(Number(totalMins))) return '-';
        const mins = Math.max(0, Math.round(Number(totalMins)));
        if (mins < 60) return `${mins}m`;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        if (h < 24) {
            return isEn
                ? (m > 0 ? `${h}h ${m}m` : `${h}h`)
                : (m > 0 ? `${h}j ${m}m` : `${h}j`);
        }
        const d = Math.floor(h / 24);
        const remH = h % 24;
        const parts = [`${d}${isEn ? 'd' : 'h'}`];
        if (remH > 0) parts.push(`${remH}${isEn ? 'h' : 'j'}`);
        if (m > 0 && d < 7) parts.push(`${m}m`);
        return parts.join(' ');
    };

    const resolveActivePendingSince = (issue) => (
        issue?.pending_since || issue?.last_progress_at || issue?.updated_at || issue?.claimed_at || issue?.created_at || null
    );

    const computeTimeSolveInfo = (issue) => {
        const isResolved = issue.status === 'resolved' || issue.status === 'solved';
        const createdMs = issue.created_at || issue.reported_at || issue.reportedAt
            ? new Date(issue.created_at || issue.reported_at || issue.reportedAt).getTime()
            : NaN;
        const resolvedRaw = issue.resolved_at || issue.solved_at || issue.solvedAt;
        const resolvedMs = resolvedRaw ? new Date(resolvedRaw).getTime() : NaN;

        let solveText = '-';
        if (isResolved && !isNaN(createdMs) && !isNaN(resolvedMs)) {
            const elapsedMins = Math.max(0, Math.round((resolvedMs - createdMs) / 60000));
            solveText = formatMinutesCompact(elapsedMins);
        } else {
            const legacy = cleanDuration(issue.duration_label || issue.time_to_solve || issue.durationLabel);
            if (legacy && legacy !== '-') solveText = legacy;
        }

        const history = Array.isArray(issue.pending_history) ? issue.pending_history : [];
        let pendingTotalMins = Number(issue.total_pending_minutes || 0);
        if (!Number.isFinite(pendingTotalMins) || pendingTotalMins <= 0) {
            pendingTotalMins = history.reduce((acc, h) => acc + Math.max(0, Number(h?.duration_minutes || 0)), 0);
        }

        let activePendingMins = 0;
        const activePendingStart = issue.status === 'pending' ? resolveActivePendingSince(issue) : null;
        if (activePendingStart) {
            const pStartMs = new Date(activePendingStart).getTime();
            if (!isNaN(pStartMs)) {
                activePendingMins = Math.max(0, Math.round((Date.now() - pStartMs) / 60000));
                pendingTotalMins += activePendingMins;
            }
        }

        return {
            solveText,
            pendingTotalMins,
            activePendingMins,
            pendingTotalText: pendingTotalMins > 0 ? formatMinutesCompact(pendingTotalMins) : null,
        };
    };

    const cleanDuration = (val) => {
        if (!val) return '-';
        return String(val).replace(/(\d+\.\d+)/g, (match) => Math.round(parseFloat(match)));
    };

    const sanitizePdfText = (str) => {
        if (!str || typeof str !== 'string') return '';
        return str
            .replace(/[\u2794\u2192\u21D2\u27A1]/g, '->')
            .replace(/🎯/g, '[Assign] ')
            .replace(/📢/g, '[Tag] ')
            .replace(/↩️|↩/g, '[ROLLBACK] ')
            .replace(/✏️|✏/g, '[EDIT] ')
            .replace(/✅/g, '[SOLVED] ')
            .replace(/⏳/g, '[PENDING] ')
            .replace(/🔧/g, '[CLAIM] ')
            .replace(/⚠️/g, '[!] ')
            .replace(/[^\x20-\x7E\n\r\t]/g, '');
    };

    const toggleStatus = (stId) => {
        setSelectedStatuses((prev) => {
            if (prev.includes(stId)) {
                if (prev.length <= 1) return prev; // Keep at least one
                return prev.filter((s) => s !== stId);
            }
            return [...prev, stId];
        });
    };

    // PDF Builder Engine (A4 Landscape - Classic Single-Flow Layout)
    const buildPdfDocument = () => {
        const doc = new jsPDF('landscape', 'mm', 'a4');
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();

        // =========================================================================
        // KOP RESMI TELUNAS RESORTS (PAGE 1)
        // =========================================================================
        // Logo top left
        if (logoImgRef.current) {
            try {
                doc.addImage(logoImgRef.current, 'JPEG', 10, 8, 22, 22);
            } catch (e) {
                console.warn('[ExportPdfModal] Failed to add image to jsPDF:', e);
            }
        }

        // Company & Address header
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Island Connections International - Telunas Resorts', 36, 12);
        doc.text('Ruko Imperium Superblok Blok B No 35&36, Jl. Sudirman, Taman Baloi, Batam Kota, Riau Islands 29432', 36, 16);
        doc.text(
            isEn
                ? 'Official Operational Issue Tracking & Resolution Report'
                : 'Laporan Resmi Penanganan & Rekapitulasi Isu Operasional',
            36,
            20
        );

        // Document Title & Filter Period
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(28, 27, 14); // #1C1B0E
        const deptLabel = selectedDept === 'all' ? (isEn ? 'All Depts' : 'Semua Dept') : formatDepartmentDisplay(selectedDept, isEn);
        doc.text(
            `Issue Tracking Report — Period: ${resolvedPeriod} | Filter: ${deptLabel}`,
            36,
            25
        );

        // Optional Compact 1-line KPI strip (dynamically computed from modal filters)
        let startY = 28;
        if (includeKpiSummary) {
            const totalCount = computedStats.total;
            const resCount = computedStats.resolved;
            const resRate = computedStats.resolutionRate;
            const unresCount = computedStats.activeCount;
            const backlogRate = computedStats.backlogRate;
            const slaText = computedStats.evaluatedSlaCount > 0
                ? `${computedStats.onTimeResolvedCount}/${computedStats.evaluatedSlaCount} (${computedStats.onTimeRate}%)`
                : '-';

            const summaryY = 27.5;
            const summaryHeight = 6.5;

            doc.setFillColor(250, 248, 242); // Warm cream
            doc.setDrawColor(227, 209, 170); // Tan border
            doc.setLineWidth(0.3);
            doc.roundedRect(10, summaryY, pageWidth - 20, summaryHeight, 1.5, 1.5, 'FD');

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(28, 27, 14);

            const summaryLine = isEn
                ? `TOTAL: ${totalCount} issues  |  SOLVED: ${resCount} (${resRate}%)  |  BACKLOG: ${unresCount} (${backlogRate}%)`
                : `TOTAL: ${totalCount} tiket  |  SELESAI: ${resCount} (${resRate}%)  |  BELUM SELESAI: ${unresCount} (${backlogRate}%)`;

            doc.text(summaryLine, 14, summaryY + 4.5);

            startY = 36.5;
        }

        // =========================================================================
        // CLASSIC DETAILED 12-COLUMN ISSUE TRACKING TABLE (STARTS ON PAGE 1)
        // =========================================================================
        const tableData = [];

        const idColWidth = 22.5;
        const idColInnerWidth = idColWidth - 2.6;
        const idFontSize = 6.6;
        const problemColInnerWidth = 70 - 4.4;
        const pendingColInnerWidth = 277 - 4.4 - 1.8;

        const wrapIdCode = (rawText, maxWidth, fontSize) => {
            const text = sanitizePdfText(String(rawText || '-').trim()) || '-';
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(fontSize);

            if (doc.getTextWidth(text) <= maxWidth) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.2);
                return [text];
            }

            const parts = text.split(/(?<=-)/).filter(Boolean);
            const lines = [];
            let current = '';

            parts.forEach((part) => {
                const candidate = current + part;
                if (!current) {
                    if (doc.getTextWidth(part) <= maxWidth) {
                        current = part;
                    } else {
                        const splitPart = doc.splitTextToSize(part, maxWidth);
                        if (splitPart.length > 1) {
                            lines.push(...splitPart.slice(0, -1));
                            current = splitPart[splitPart.length - 1];
                        } else {
                            current = part;
                        }
                    }
                } else if (doc.getTextWidth(candidate) <= maxWidth) {
                    current = candidate;
                } else {
                    lines.push(current);
                    if (doc.getTextWidth(part) <= maxWidth) {
                        current = part;
                    } else {
                        const splitPart = doc.splitTextToSize(part, maxWidth);
                        if (splitPart.length > 1) {
                            lines.push(...splitPart.slice(0, -1));
                            current = splitPart[splitPart.length - 1];
                        } else {
                            current = part;
                        }
                    }
                }
            });

            if (current) {
                lines.push(current);
            }

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.2);
            return lines.length > 0 ? lines : [text];
        };

        const wrapRichSegments = (segments, maxWidth, fontSize) => {
            doc.setFontSize(fontSize);
            const lines = [];
            let currentLine = [];
            let currentWidth = 0;

            const pushToken = (text, style, color) => {
                if (!text) return;
                doc.setFont('helvetica', style || 'normal');
                const w = doc.getTextWidth(text);
                if (currentLine.length > 0 && currentWidth + w > maxWidth) {
                    const trimmedStart = text.replace(/^\s+/, '');
                    if (!trimmedStart) return;
                    lines.push(currentLine);
                    currentLine = [{ text: trimmedStart, style: style || 'normal', color }];
                    currentWidth = doc.getTextWidth(trimmedStart);
                } else {
                    currentLine.push({ text, style: style || 'normal', color });
                    currentWidth += w;
                }
            };

            segments.forEach((seg) => {
                const rawText = String(seg.text || '');
                if (!rawText) return;
                const tokens = rawText.split(/(\s+)/);
                tokens.forEach((tok) => {
                    if (!tok) return;
                    if (/^\s+$/.test(tok) && currentLine.length === 0) return;
                    pushToken(tok, seg.style, seg.color);
                });
            });

            if (currentLine.length > 0) {
                lines.push(currentLine);
            }
            doc.setFont('helvetica', 'normal');
            return lines;
        };

        displayIssues.forEach((i) => {
            const rawCode = String(i.issue_code || i.id || '').replace(/^TEL-|^LEAN-/, '');
            const reportedTime = formatDateTime(i.created_at || i.reported_at || i.reportedAt);
            const isSolved = i.status === 'resolved' || i.status === 'solved';

            // Problem column: distinct Title | Description | Resolved sections separated by divider lines
            doc.setFontSize(7.2);
            const titleRaw = sanitizePdfText(String(i.title || '-').trim()) || '-';
            const descRaw = (i.description && i.description.trim() && i.description.trim().toLowerCase() !== String(i.title || '').trim().toLowerCase())
                ? sanitizePdfText(i.description.trim())
                : '';
            const resRaw = (isSolved && i.resolution_note && String(i.resolution_note).trim())
                ? sanitizePdfText(String(i.resolution_note).trim())
                : '';

            doc.setFont('helvetica', 'bold');
            const titleLines = doc.splitTextToSize(titleRaw, problemColInnerWidth);
            doc.setFont('helvetica', 'normal');
            const descLines = descRaw
                ? doc.splitTextToSize(`${isEn ? 'Description' : 'Deskripsi'}: ${descRaw}`, problemColInnerWidth)
                : [];
            const resLines = resRaw
                ? doc.splitTextToSize(`${isEn ? 'Resolved' : 'Selesai'}: ${resRaw}`, problemColInnerWidth)
                : [];

            const problemSections = [];
            if (titleLines.length > 0) problemSections.push({ kind: 'title', lines: titleLines });
            if (descLines.length > 0) problemSections.push({ kind: 'desc', lines: descLines });
            if (resLines.length > 0) problemSections.push({ kind: 'resolved', lines: resLines });

            const preWrappedContent = problemSections
                .map((sec) => sec.lines.join('\n'))
                .join('\n\n');

            const problemCell = {
                content: preWrappedContent || '-',
                _problemSections: problemSections,
            };

            // Taken Cell: date + worker name(s)
            let takenCell = '-';
            const takenTime = i.in_progress_at || i.claimed_at || i.taken_at || i.takenAt;
            const activeWorkerList = Array.isArray(i.active_workers) && i.active_workers.length > 0
                ? i.active_workers
                : (Array.isArray(i.progress_workers) && i.progress_workers.length > 0
                    ? i.progress_workers
                    : (i.claimed_by_name ? [i.claimed_by_name] : []));
            const shortWorkerNames = activeWorkerList.map((w) => String(w).split(' ')[0]).join(', ');

            if (takenTime) {
                takenCell = shortWorkerNames ? `${formatDateTime(takenTime)}\n[${shortWorkerNames}]` : formatDateTime(takenTime);
            } else if (i.status === 'in_progress') {
                takenCell = shortWorkerNames ? `[PROGRESS]\n${shortWorkerNames}` : '[PROGRESS]';
            } else if (i.status === 'pending') {
                takenCell = shortWorkerNames ? `[PENDING]\n${shortWorkerNames}` : '[PENDING]';
            }

            // Solved Cell: date + resolver name(s)
            let solvedCell = '-';
            const solvedTime = i.resolved_at || i.solved_at || i.solvedAt;
            const finalWorkerList = Array.isArray(i.final_workers) && i.final_workers.length > 0
                ? i.final_workers
                : (i.resolved_by_name ? [i.resolved_by_name] : activeWorkerList);
            const shortResolverNames = finalWorkerList.map((w) => String(w).split(' ')[0]).join(', ');

            if (solvedTime) {
                solvedCell = shortResolverNames ? `${formatDateTime(solvedTime)}\n[${shortResolverNames}]` : formatDateTime(solvedTime);
            } else if (isSolved) {
                solvedCell = shortResolverNames ? `[SOLVED]\n${shortResolverNames}` : '[SOLVED]';
            }

            // Time Solve (total elapsed from Open to Solved across all statuses + pending summary)
            const timeSolveInfo = computeTimeSolveInfo(i);
            let durationCell = timeSolveInfo.solveText;
            if (timeSolveInfo.pendingTotalText) {
                durationCell = `${timeSolveInfo.solveText}\n(Pending: ${timeSolveInfo.pendingTotalText})`;
            }

            // Departments (clean, without [Dikerjakan]/[Working] tag)
            const targetDepts = Array.isArray(i.target_departments)
                ? i.target_departments
                : (i.department ? [i.department] : []);
            const deptLines = targetDepts.map((dept) => formatDepartmentDisplay(dept, isEn));
            const taggedDepts = Array.isArray(i.tagged_departments) ? i.tagged_departments : [];
            if (taggedDepts.length > 0) {
                deptLines.push(`Tag: ${taggedDepts.join(', ')}`);
            }
            const combinedDeptTags = sanitizePdfText(deptLines.join('\n')) || '-';

            // Reporter + Reporter Department
            const reporterName = sanitizePdfText(i.reporter_name || i.reporter || '-');
            const reporterDeptLabel = i.reporter_dept ? sanitizePdfText(formatDepartmentDisplay(i.reporter_dept, isEn)) : '';
            const reporterCell = reporterDeptLabel ? `${reporterName}\n(${reporterDeptLabel})` : reporterName;

            // Status string
            let statusStr = (i.status || 'OPEN').toUpperCase();
            if (statusStr === 'IN_PROGRESS') statusStr = 'PROGRESS';
            if (statusStr === 'RESOLVED') statusStr = 'SOLVED';

            // Reopen metadata (keep same ID + add purple badge below ID in PDF)
            const reopenCount = Number(i.reopen_count || 0);
            const reopenHistory = Array.isArray(i.reopen_history) ? i.reopen_history : [];
            const effectiveReopenCount = Math.max(reopenCount, reopenHistory.length);
            const idLines = wrapIdCode(rawCode, idColInnerWidth, idFontSize);
            const idCell = effectiveReopenCount > 0
                ? {
                    content: [...idLines, ' ', ' '].join('\n'),
                    _idCode: rawCode,
                    _idLines: idLines,
                    _reopenCount: effectiveReopenCount,
                }
                : idLines.join('\n');

            tableData.push([
                idCell,
                reportedTime,
                takenCell,
                solvedCell,
                durationCell,
                problemCell,
                sanitizePdfText(i.location || '-'),
                combinedDeptTags,
                reporterCell,
                statusStr,
            ]);

            // Sub-row: Complete Pending History (persists even after ticket is Resolved) with rich bold/color hierarchy
            const pendingHistory = Array.isArray(i.pending_history) ? i.pending_history : [];
            const hasActivePending = i.status === 'pending' || Boolean(i.pending_reason);
            if (includePendingTimeline && (pendingHistory.length > 0 || hasActivePending)) {
                const richLines = [];

                pendingHistory.forEach((h, idx) => {
                    const openTs = sanitizePdfText(formatFullDateTimeWib(h?.started_at));
                    const closeTs = sanitizePdfText(formatFullDateTimeWib(h?.ended_at));
                    const openReason = sanitizePdfText(String(h?.reason || 'Tertunda pengerjaan'));
                    const closeReason = h?.close_reason
                        ? sanitizePdfText(String(h.close_reason))
                        : (h?.ended_by
                            ? sanitizePdfText(isEn ? `Closed by ${h.ended_by}` : `Ditutup oleh ${h.ended_by}`)
                            : '-');
                    const durText = sanitizePdfText(formatMinutesCompact(h?.duration_minutes ?? 0));

                    const segs = [
                        { text: `Pending ${idx + 1}`, style: 'bold', color: [154, 52, 18] },
                        { text: '  |  ', style: 'normal', color: [180, 140, 100] },
                        { text: 'Open: ', style: 'bold', color: [194, 65, 12] },
                        { text: openTs, style: 'bold', color: [51, 65, 85] },
                        { text: ` ("${openReason}")`, style: 'normal', color: [30, 41, 59] },
                        { text: '  ->  ', style: 'bold', color: [148, 163, 184] },
                        { text: 'Close: ', style: 'bold', color: [21, 128, 61] },
                        { text: closeTs, style: 'bold', color: [51, 65, 85] },
                        { text: ` ("${closeReason}")`, style: 'normal', color: [30, 41, 59] },
                        { text: '  |  ', style: 'normal', color: [180, 140, 100] },
                        { text: isEn ? 'Duration: ' : 'Durasi: ', style: 'bold', color: [124, 45, 18] },
                        { text: durText, style: 'bold', color: [28, 27, 14] },
                    ];
                    richLines.push(...wrapRichSegments(segs, pendingColInnerWidth, 6.6));
                });

                if (hasActivePending) {
                    const activeNum = pendingHistory.length + 1;
                    const activeOpenTs = sanitizePdfText(formatFullDateTimeWib(resolveActivePendingSince(i)));
                    const activeReason = sanitizePdfText(String(i.pending_reason || 'Tertunda pengerjaan'));
                    const activeDurText = sanitizePdfText(formatMinutesCompact(timeSolveInfo.activePendingMins));

                    const segs = [
                        { text: `Pending ${activeNum}`, style: 'bold', color: [154, 52, 18] },
                        { text: isEn ? ' (Active)' : ' (Aktif)', style: 'bold', color: [220, 38, 38] },
                        { text: '  |  ', style: 'normal', color: [180, 140, 100] },
                        { text: 'Open: ', style: 'bold', color: [194, 65, 12] },
                        { text: activeOpenTs, style: 'bold', color: [51, 65, 85] },
                        { text: ` ("${activeReason}")`, style: 'normal', color: [30, 41, 59] },
                        { text: '  |  ', style: 'normal', color: [180, 140, 100] },
                        { text: isEn ? 'Duration: ' : 'Durasi: ', style: 'bold', color: [124, 45, 18] },
                        { text: activeDurText, style: 'bold', color: [28, 27, 14] },
                    ];
                    richLines.push(...wrapRichSegments(segs, pendingColInnerWidth, 6.6));
                }

                if (timeSolveInfo.pendingTotalText && (pendingHistory.length > 1 || (pendingHistory.length === 1 && hasActivePending))) {
                    const segs = [
                        { text: isEn ? 'Total Pending Duration: ' : 'Total Durasi Pending: ', style: 'bold', color: [124, 45, 18] },
                        { text: sanitizePdfText(timeSolveInfo.pendingTotalText), style: 'bold', color: [28, 27, 14] },
                    ];
                    richLines.push(...wrapRichSegments(segs, pendingColInnerWidth, 6.6));
                }

                const plainLines = richLines.map((ln) => ln.map((s) => s.text).join(''));
                tableData.push([
                    {
                        content: plainLines.join('\n'),
                        colSpan: 10,
                        _pendingRichLines: richLines,
                        styles: {
                            fillColor: [255, 247, 237],
                            textColor: [154, 52, 18],
                            fontSize: 6.6,
                            fontStyle: 'normal',
                            cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 4.0 },
                        },
                    },
                ]);
            }

            // Sub-row: Complete Reopen History (persists even after ticket is Resolved again)
            if (includeReopenTimeline && effectiveReopenCount > 0) {
                const reopenRichLines = [];

                if (reopenHistory.length > 0) {
                    reopenHistory.forEach((h, idx) => {
                        const reopenTs = sanitizePdfText(formatFullDateTimeWib(h?.reopened_at));
                        const reopenReasonText = sanitizePdfText(String(h?.reason || '-'));
                        const byName = h?.reopened_by ? sanitizePdfText(String(h.reopened_by)) : '';
                        const byDept = h?.reopened_by_dept ? sanitizePdfText(formatDepartmentDisplay(h.reopened_by_dept, isEn)) : '';
                        const byText = byName
                            ? (isEn ? ` by ${byName}${byDept ? ` (${byDept})` : ''}` : ` oleh ${byName}${byDept ? ` (${byDept})` : ''}`)
                            : '';

                        const segs = [
                            { text: isEn ? `Reopen #${idx + 1}` : `Dibuka Lagi #${idx + 1}`, style: 'bold', color: [107, 33, 168] },
                            { text: '  |  ', style: 'normal', color: [192, 132, 252] },
                            { text: isEn ? 'Reopened: ' : 'Dibuka: ', style: 'bold', color: [126, 34, 206] },
                            { text: reopenTs, style: 'bold', color: [51, 65, 85] },
                            { text: `${byText} ("${reopenReasonText}")`, style: 'normal', color: [30, 41, 59] },
                        ];

                        if (h?.previous_resolved_at || h?.previous_resolved_by_name || h?.previous_resolution_note) {
                            const prevTs = h?.previous_resolved_at ? sanitizePdfText(formatFullDateTimeWib(h.previous_resolved_at)) : '';
                            const prevBy = h?.previous_resolved_by_name ? sanitizePdfText(String(h.previous_resolved_by_name)) : '';
                            const prevNote = h?.previous_resolution_note ? sanitizePdfText(String(h.previous_resolution_note)) : '';
                            const prevDetailParts = [];
                            if (prevBy) prevDetailParts.push(prevBy);
                            if (prevNote) prevDetailParts.push(`"${prevNote}"`);

                            segs.push(
                                { text: '  |  ', style: 'normal', color: [192, 132, 252] },
                                { text: isEn ? 'Prev. Resolved: ' : 'Selesai Sebelumnya: ', style: 'bold', color: [21, 128, 61] }
                            );
                            if (prevTs) {
                                segs.push({ text: prevTs, style: 'bold', color: [51, 65, 85] });
                            }
                            if (prevDetailParts.length > 0) {
                                segs.push({ text: ` (${prevDetailParts.join(' - ')})`, style: 'normal', color: [30, 41, 59] });
                            }
                        }

                        reopenRichLines.push(...wrapRichSegments(segs, pendingColInnerWidth, 6.6));
                    });
                } else {
                    const segs = [
                        {
                            text: isEn ? `Reopened (${effectiveReopenCount}x)` : `Dibuka Lagi (${effectiveReopenCount}x)`,
                            style: 'bold',
                            color: [107, 33, 168],
                        },
                        { text: '  |  ', style: 'normal', color: [192, 132, 252] },
                        {
                            text: isEn ? 'Same ticket was reopened.' : 'Tiket yang sama dibuka kembali.',
                            style: 'normal',
                            color: [30, 41, 59],
                        },
                    ];
                    reopenRichLines.push(...wrapRichSegments(segs, pendingColInnerWidth, 6.6));
                }

                const reopenPlainLines = reopenRichLines.map((ln) => ln.map((s) => s.text).join(''));
                tableData.push([
                    {
                        content: reopenPlainLines.join('\n'),
                        colSpan: 10,
                        _reopenRichLines: reopenRichLines,
                        styles: {
                            fillColor: [250, 245, 255],
                            textColor: [107, 33, 168],
                            fontSize: 6.6,
                            fontStyle: 'normal',
                            cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 4.0 },
                        },
                    },
                ]);
            }
        });

        if (tableData.length === 0) {
            tableData.push([
                {
                    content: isEn
                        ? 'No records found matching the selected filter criteria.'
                        : 'Tidak ada laporan isu yang cocok dengan kriteria filter yang dipilih.',
                    colSpan: 10,
                    styles: { halign: 'center', textColor: [120, 120, 120], fontStyle: 'italic', cellPadding: 8 },
                },
            ]);
        }

        autoTable(doc, {
            startY: startY,
            margin: { left: 10, right: 10, bottom: 15 },
            showHead: 'everyPage',
            rowPageBreak: 'avoid',
            head: [[
                'ID',
                'Submitted\n(Tgl & Waktu)',
                'Taken / Petugas\n(Tgl & Waktu)',
                'Solved / Penyelesai\n(Tgl & Waktu)',
                'Time Solve',
                isEn ? 'Title / Description / Resolved' : 'Judul / Deskripsi / Selesai',
                'Location',
                isEn ? 'Assigned Dept' : 'Dept Penerima',
                isEn ? 'Reporter' : 'Pelapor',
                'Status',
            ]],
            body: tableData,
            theme: 'grid',
            styles: {
                font: 'helvetica',
                fontSize: 7.2,
                cellPadding: 2.2,
            },
            headStyles: {
                fillColor: [227, 209, 170], // Telunas tan/gold
                textColor: [28, 27, 14],
                fontStyle: 'bold',
                lineColor: [200, 180, 150],
                lineWidth: 0.1,
            },
            alternateRowStyles: {
                fillColor: [250, 248, 242], // Warm cream
            },
            columnStyles: {
                0: { cellWidth: 22.5, halign: 'center', fontStyle: 'bold', fontSize: 6.6, cellPadding: { top: 2.2, right: 1.2, bottom: 2.2, left: 1.2 } }, // ID
                1: { cellWidth: 19.5, cellPadding: { top: 2.2, right: 1.3, bottom: 2.2, left: 1.3 } }, // Submitted
                2: { cellWidth: 23 }, // Taken / Petugas
                3: { cellWidth: 23 }, // Solved / Penyelesai
                4: { cellWidth: 17 }, // Time Solve
                5: { cellWidth: 70 }, // Problem (Judul & Ket - broadened after ETA removal)
                6: { cellWidth: 28 }, // Location
                7: { cellWidth: 30 }, // Dept Penerima
                8: { cellWidth: 23 }, // Pelapor
                9: { cellWidth: 21, fontStyle: 'bold', halign: 'center' }, // Status
            },
            didParseCell: function (data) {
                // Color code Status column (Index 9)
                if (data.section === 'body' && data.column.index === 9) {
                    const st = String(data.cell.raw || '');
                    if (st === 'SOLVED') {
                        data.cell.styles.textColor = [22, 163, 74]; // Emerald
                    } else if (st === 'PROGRESS') {
                        data.cell.styles.textColor = [37, 99, 235]; // Blue
                    } else if (st === 'PENDING') {
                        data.cell.styles.textColor = [234, 88, 12]; // Orange
                    } else if (st === 'OPEN') {
                        data.cell.styles.textColor = [220, 38, 38]; // Red
                    }
                }
            },
            willDrawCell: function (data) {
                if (
                    data.section === 'body' &&
                    data.cell.raw &&
                    typeof data.cell.raw === 'object' &&
                    (
                        (data.column.index === 0 && Number(data.cell.raw._reopenCount || 0) > 0) ||
                        (data.column.index === 5 && Array.isArray(data.cell.raw._problemSections)) ||
                        Array.isArray(data.cell.raw._pendingRichLines) ||
                        Array.isArray(data.cell.raw._reopenRichLines)
                    )
                ) {
                    data.cell.text = [];
                }
            },
            didDrawCell: function (data) {
                if (data.section !== 'body' || !data.cell.raw || typeof data.cell.raw !== 'object') {
                    return;
                }

                // Custom ID column badge for Reopened tickets (keeps same ID + purple indicator below)
                if (data.column.index === 0 && Number(data.cell.raw._reopenCount || 0) > 0) {
                    if (data.cell.raw._drawnIdReopen) return;
                    data.cell.raw._drawnIdReopen = true;

                    const cx = data.cell.x + data.cell.width / 2;
                    let cursorY = data.cell.y + data.cell.padding('top');
                    const idLineH = (idFontSize * 1.15) / doc.internal.scaleFactor;
                    const idLines = Array.isArray(data.cell.raw._idLines) && data.cell.raw._idLines.length > 0
                        ? data.cell.raw._idLines
                        : [String(data.cell.raw._idCode || '-')];

                    doc.setFont('helvetica', 'bold');
                    doc.setFontSize(idFontSize);
                    doc.setTextColor(28, 27, 14);
                    idLines.forEach((line) => {
                        doc.text(String(line), cx, cursorY, { align: 'center', baseline: 'top' });
                        cursorY += idLineH;
                    });

                    const badgeX = data.cell.x + 1.4;
                    const badgeY = cursorY + 0.9;
                    const badgeW = data.cell.width - 2.8;
                    const badgeH = 3.8;

                    doc.setFillColor(243, 232, 255);
                    doc.setDrawColor(192, 132, 252);
                    doc.setLineWidth(0.15);
                    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 0.8, 0.8, 'FD');

                    const badgeText = `${isEn ? 'Reopened' : 'Dibuka Lagi'} (${data.cell.raw._reopenCount}x)`;
                    doc.setFont('helvetica', 'bold');
                    let badgeFontSize = 5.5;
                    doc.setFontSize(badgeFontSize);
                    if (doc.getTextWidth(badgeText) > badgeW - 1.2) {
                        badgeFontSize = 5.0;
                        doc.setFontSize(badgeFontSize);
                    }
                    doc.setTextColor(107, 33, 168);
                    doc.text(badgeText, cx, badgeY + 0.95, { align: 'center', baseline: 'top' });

                    doc.setFont('helvetica', 'normal');
                    doc.setFontSize(7.2);
                    doc.setTextColor(28, 27, 14);
                    return;
                }

                // Rich typography sub-row for Reopen History (purple left accent bar + bold labels)
                if (Array.isArray(data.cell.raw._reopenRichLines)) {
                    const richLines = data.cell.raw._reopenRichLines;
                    if (richLines.length === 0) return;

                    // Left purple accent bar (1.2mm)
                    doc.setFillColor(147, 51, 234);
                    doc.rect(data.cell.x, data.cell.y, 1.2, data.cell.height, 'F');

                    const padTop = data.cell.padding('top');
                    const padBottom = data.cell.padding('bottom');
                    const padLeft = data.cell.padding('left');
                    const lineH = (6.6 * 1.15) / doc.internal.scaleFactor;
                    const maxBottom = data.cell.y + data.cell.height - padBottom + 0.1;

                    const startOffset = Number(data.cell.raw._drawnReopenLines || 0);
                    if (startOffset >= richLines.length) return;

                    doc.setFontSize(6.6);
                    let cursorY = data.cell.y + padTop;
                    let consumed = startOffset;

                    for (let i = startOffset; i < richLines.length; i++) {
                        if (i > startOffset && cursorY + lineH > maxBottom) {
                            break;
                        }
                        let cursorX = data.cell.x + padLeft;
                        richLines[i].forEach((seg) => {
                            doc.setFont('helvetica', seg.style || 'normal');
                            const c = seg.color || [30, 41, 59];
                            doc.setTextColor(c[0], c[1], c[2]);
                            doc.text(seg.text, cursorX, cursorY, { baseline: 'top' });
                            cursorX += doc.getTextWidth(seg.text);
                        });
                        cursorY += lineH;
                        consumed = i + 1;
                    }

                    data.cell.raw._drawnReopenLines = consumed;
                    doc.setFont('helvetica', 'normal');
                    doc.setTextColor(28, 27, 14);
                    return;
                }

                // Rich typography sub-row for Pending History (left accent bar + bold labels + color-coded Open/Close)
                if (Array.isArray(data.cell.raw._pendingRichLines)) {
                    const richLines = data.cell.raw._pendingRichLines;
                    if (richLines.length === 0) return;

                    // Left orange accent bar (1.2mm)
                    doc.setFillColor(234, 88, 12);
                    doc.rect(data.cell.x, data.cell.y, 1.2, data.cell.height, 'F');

                    const padTop = data.cell.padding('top');
                    const padBottom = data.cell.padding('bottom');
                    const padLeft = data.cell.padding('left');
                    const lineH = (6.6 * 1.15) / doc.internal.scaleFactor;
                    const maxBottom = data.cell.y + data.cell.height - padBottom + 0.1;

                    const startOffset = Number(data.cell.raw._drawnPendingLines || 0);
                    if (startOffset >= richLines.length) return;

                    doc.setFontSize(6.6);
                    let cursorY = data.cell.y + padTop;
                    let consumed = startOffset;

                    for (let i = startOffset; i < richLines.length; i++) {
                        if (i > startOffset && cursorY + lineH > maxBottom) {
                            break;
                        }
                        let cursorX = data.cell.x + padLeft;
                        richLines[i].forEach((seg) => {
                            doc.setFont('helvetica', seg.style || 'normal');
                            const c = seg.color || [30, 41, 59];
                            doc.setTextColor(c[0], c[1], c[2]);
                            doc.text(seg.text, cursorX, cursorY, { baseline: 'top' });
                            cursorX += doc.getTextWidth(seg.text);
                        });
                        cursorY += lineH;
                        consumed = i + 1;
                    }

                    data.cell.raw._drawnPendingLines = consumed;
                    doc.setFont('helvetica', 'normal');
                    doc.setTextColor(28, 27, 14);
                    return;
                }

                if (
                    data.column.index !== 5 ||
                    !Array.isArray(data.cell.raw._problemSections)
                ) {
                    return;
                }
                const sections = data.cell.raw._problemSections;
                if (sections.length === 0) return;

                const padTop = data.cell.padding('top');
                const padBottom = data.cell.padding('bottom');
                const padLeft = data.cell.padding('left');
                const padRight = data.cell.padding('right');
                const x = data.cell.x + padLeft;
                const lineH = (7.2 * 1.15) / doc.internal.scaleFactor;
                const maxBottom = data.cell.y + data.cell.height - padBottom + 0.1;

                // Flatten sections into ordered draw items so page-break continuations never overlap or squish text
                const drawItems = [];
                sections.forEach((sec, idx) => {
                    sec.lines.forEach((line) => {
                        drawItems.push({ isDivider: false, kind: sec.kind, text: String(line) });
                    });
                    if (idx < sections.length - 1) {
                        drawItems.push({ isDivider: true });
                    }
                });

                const startOffset = Number(data.cell.raw._drawnLineCount || 0);
                if (startOffset >= drawItems.length) return;

                doc.setFontSize(7.2);
                let cursorY = data.cell.y + padTop;
                let consumed = startOffset;

                for (let i = startOffset; i < drawItems.length; i++) {
                    if (i > startOffset && cursorY + lineH > maxBottom) {
                        break;
                    }
                    const item = drawItems[i];
                    if (item.isDivider) {
                        const divY = cursorY + lineH * 0.42;
                        doc.setDrawColor(205, 196, 178);
                        doc.setLineWidth(0.2);
                        doc.line(x, divY, data.cell.x + data.cell.width - padRight, divY);
                    } else {
                        if (item.kind === 'title') {
                            doc.setFont('helvetica', 'bold');
                            doc.setTextColor(28, 27, 14);
                        } else if (item.kind === 'resolved') {
                            doc.setFont('helvetica', 'normal');
                            doc.setTextColor(21, 128, 61);
                        } else {
                            doc.setFont('helvetica', 'normal');
                            doc.setTextColor(51, 65, 85);
                        }
                        doc.text(item.text, x, cursorY, { baseline: 'top' });
                    }
                    cursorY += lineH;
                    consumed = i + 1;
                }

                data.cell.raw._drawnLineCount = consumed;
                doc.setFont('helvetica', 'normal');
                doc.setTextColor(28, 27, 14);
            },
            didDrawPage: function (data) {
                const pageSize = doc.internal.pageSize;
                const pHeight = pageSize.height ? pageSize.height : pageSize.getHeight();
                const pWidth = pageSize.width ? pageSize.width : pageSize.getWidth();

                // Footer Left: Timestamp
                const str = `Downloaded on: ${new Date().toLocaleString('en-GB')} WIB`;
                doc.setFontSize(7.5);
                doc.setFont('helvetica', 'italic');
                doc.setTextColor(150, 150, 150);
                doc.text(str, data.settings.margin.left, pHeight - 6);

                // Footer Right: Title, Record Count & Page Number
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                doc.setTextColor(100, 100, 100);

                const footerRight = `Official Issue Report (${resolvedPeriod}) | Total: ${displayIssues.length} | Page ${data.pageNumber}`;
                const footerRightWidth = doc.getTextWidth(footerRight);

                doc.text(footerRight, pWidth - data.settings.margin.right - footerRightWidth, pHeight - 6);
            },
        });

        return doc;
    };

    // Live PDF Preview debounced generator
    useEffect(() => {
        if (!open) {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
            }
            return;
        }

        setIsPreviewLoading(true);
        const timer = setTimeout(() => {
            try {
                const doc = buildPdfDocument();
                const blob = doc.output('blob');
                const url = URL.createObjectURL(blob);
                setPreviewUrl((prev) => {
                    if (prev) {
                        URL.revokeObjectURL(prev);
                    }
                    return url;
                });
            } catch (err) {
                console.error('[ExportPdfModal] Failed generating preview:', err);
            } finally {
                setIsPreviewLoading(false);
            }
        }, 250);

        return () => clearTimeout(timer);
    }, [
        open,
        displayIssues,
        selectedYear,
        selectedTimeRange,
        customStartMonth,
        customStartDay,
        customEndMonth,
        customEndDay,
        selectedStatuses,
        selectedDept,
        selectedLocation,
        sortOrder,
        includeKpiSummary,
        includePendingTimeline,
        includeReopenTimeline,
        resolvedPeriod,
        computedStats,
    ]);

    // Handle Download Action
    const handleDownload = () => {
        if (!canExportReports) return;
        setIsExporting(true);
        try {
            const doc = buildPdfDocument();
            const dateSlug = new Date().toISOString().slice(0, 10);
            const periodSlug = (resolvedPeriod || 'Report')
                .replace(/[^a-zA-Z0-9]+/g, '_')
                .replace(/^_|_$/g, '');
            doc.save(`Telunas_Issue_Report_${periodSlug}_${dateSlug}.pdf`);
            onOpenChange(false);
        } catch (err) {
            console.error('[ExportPdfModal] Download failed:', err);
            alert(isEn ? 'Failed to download PDF report.' : 'Gagal mengunduh laporan PDF.');
        } finally {
            setIsExporting(false);
        }
    };

    const selectTriggerClass = `w-full rounded-xl text-xs font-medium border shadow-2xs transition-colors ${
        isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800/90'
            : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-50'
    }`;
    const headerPillTriggerClass = `h-8 w-auto rounded-full px-3 py-1 text-xs font-bold border shadow-2xs transition-colors gap-1.5 ${
        isDark
            ? 'bg-amber-950/60 border-amber-500/40 text-amber-300 hover:bg-amber-950/90'
            : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100/80'
    }`;
    const selectContentClass = isDark
        ? 'bg-slate-900 border-slate-700 text-slate-100'
        : 'bg-white border-slate-200 text-slate-900 shadow-lg';
    const selectItemClass = isDark
        ? 'text-xs focus:bg-slate-800 focus:text-white'
        : 'text-xs focus:bg-emerald-50 focus:text-emerald-900';
    const compactNativeSelectClass = `w-full rounded-lg border px-2 py-1.5 text-[11px] font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer ${
        isDark
            ? 'bg-slate-950/80 border-white/15 text-slate-100'
            : 'bg-slate-50 border-slate-200 text-slate-800'
    }`;

    const iframeZoomFragment = previewZoom === 'fit' ? 'view=FitH' : `zoom=${previewZoom}`;

    if (!canExportReports) return null;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={`${
                    isFullscreen
                        ? 'max-w-none w-[99vw] h-[97vh] max-h-[97vh] rounded-2xl'
                        : 'max-w-[1520px] w-[95vw] h-[92vh] max-h-[92vh] rounded-3xl'
                } flex flex-col p-0 overflow-hidden border shadow-2xl transition-all duration-200 liquid-glass-modal ${
                    isDark
                        ? 'liquid-glass-dark bg-slate-900 border-slate-800 text-slate-100'
                        : 'liquid-glass-light bg-white border-slate-200 text-slate-800'
                }`}
            >
                {/* Header */}
                <DialogHeader className={`relative z-30 px-6 pr-12 py-3.5 border-b flex-shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                            <div
                                className={`w-10 h-10 rounded-2xl flex items-center justify-center border shadow-xs shrink-0 ${
                                    isDark
                                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                            >
                                <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                                <DialogTitle className={`text-base sm:text-lg font-extrabold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {isEn ? 'Export Official PDF Report (Classic Landscape)' : 'Ekspor Laporan PDF Resmi (Format Klasik Landscape)'}
                                </DialogTitle>
                                <DialogDescription className={`text-xs mt-0.5 truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? 'Official Telunas Resorts 12-column issue tracking report (A4 Landscape).'
                                        : 'Laporan resmi pelacakan isu operasional 12 kolom Telunas Resorts (A4 Landscape).'}
                                </DialogDescription>
                            </div>
                        </div>

                        {/* Interactive Fixed Year + Custom Month/Day Period Popover */}
                        <div className="flex items-center gap-2 flex-wrap sm:justify-end shrink-0">
                            {/* Year Selector (Fixed per year — no "All Years") */}
                            <Select value={selectedYear} onValueChange={setSelectedYear}>
                                <SelectTrigger
                                    className={`${headerPillTriggerClass} min-w-[126px]`}
                                    title={isEn ? 'Select report year' : 'Pilih tahun laporan'}
                                >
                                    <span className="inline-flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                        <SelectValue placeholder={isEn ? 'Select Year' : 'Pilih Tahun'} />
                                    </span>
                                </SelectTrigger>
                                <SelectContent className={selectContentClass}>
                                    {yearOptions.map((yr) => (
                                        <SelectItem key={yr} value={String(yr)} className={selectItemClass}>
                                            {isEn ? `Year ${yr}` : `Tahun ${yr}`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {/* Custom Period / Month & Day Popover */}
                            <div className="relative" ref={periodMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowPeriodMenu((prev) => !prev)}
                                    aria-expanded={showPeriodMenu}
                                    aria-haspopup="dialog"
                                    title={isEn ? 'Filter by Quick Range, Month & Day, or Month' : 'Filter Cepat, Tanggal/Bulan, atau Per Bulan'}
                                    className={`${headerPillTriggerClass} inline-flex items-center min-w-[155px] max-w-[260px] cursor-pointer ${
                                        selectedTimeRange !== 'all' ? 'ring-1 ring-amber-500/40' : ''
                                    }`}
                                >
                                    <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                    <span className="truncate flex-1 text-left">{periodRangeLabel}</span>
                                    <ChevronDown
                                        className={`w-3.5 h-3.5 shrink-0 opacity-75 transition-transform duration-150 ${
                                            showPeriodMenu ? 'rotate-180' : ''
                                        }`}
                                    />
                                </button>

                                {showPeriodMenu && (
                                    <div
                                        role="dialog"
                                        aria-label={isEn ? 'Report Period Filter' : 'Filter Periode Laporan'}
                                        className={`absolute top-full left-0 sm:left-auto sm:right-0 mt-2 z-50 w-[300px] sm:w-[340px] max-h-[72vh] overflow-y-auto rounded-2xl border p-3.5 backdrop-blur-xl shadow-2xl text-left ${
                                            isDark
                                                ? 'bg-slate-900/95 border-white/15 text-slate-200'
                                                : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.22)]'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-2.5">
                                            <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                                                <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                                                <span>
                                                    {isEn
                                                        ? `Period (Year ${selectedYear})`
                                                        : `Periode (Tahun ${selectedYear})`}
                                                </span>
                                            </span>
                                            {selectedTimeRange !== 'all' && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedTimeRange('all');
                                                        setCustomStartMonth('');
                                                        setCustomStartDay('');
                                                        setCustomEndMonth('');
                                                        setCustomEndDay('');
                                                    }}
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

                                        {/* Section 1: Quick Range */}
                                        <div className="mb-2.5">
                                            <div className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'Quick Range' : 'Cepat'}
                                            </div>
                                            <div className="grid grid-cols-3 gap-1.5">
                                                {QUICK_TIME_OPTIONS.map((opt) => {
                                                    const isActive = selectedTimeRange === opt.id;
                                                    return (
                                                        <button
                                                            key={opt.id}
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedTimeRange(opt.id);
                                                                setShowPeriodMenu(false);
                                                            }}
                                                            className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                                                isActive
                                                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                                    : isDark
                                                                    ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                                                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                            }`}
                                                        >
                                                            {isEn ? opt.shortEn : opt.shortId}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                                        {/* Section 2: Specific Month & Day / Range (Year fixed to selectedYear) */}
                                        <div className="mb-2.5 space-y-2">
                                            <div>
                                                <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {isEn
                                                        ? 'Specific Date / Range (Month & Day)'
                                                        : 'Tanggal Spesifik / Rentang (Bulan & Tgl)'}
                                                </div>
                                                <p className={`text-[10px] mt-0.5 leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {isEn
                                                        ? `Pick 1 date or a From-To range inside ${selectedYear} (WIB).`
                                                        : `Isi 1 tanggal atau rentang Dari-Sampai di tahun ${selectedYear} (WIB).`}
                                                </p>
                                            </div>

                                            {/* Start Date (Month + Day only) */}
                                            <div className="space-y-1">
                                                <span className={`block text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                    {isEn ? 'Date / From' : 'Tanggal / Dari'}
                                                </span>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <select
                                                        value={customStartMonth}
                                                        onChange={(e) => handleStartMonthChange(e.target.value)}
                                                        aria-label={isEn ? 'Start month' : 'Bulan awal'}
                                                        style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                                        className={compactNativeSelectClass}
                                                    >
                                                        <option value="">{isEn ? '— Month —' : '— Bulan —'}</option>
                                                        {MONTH_OPTIONS_TIME_FILTER.map((m) => (
                                                            <option key={`pdf-sm-${m.value}`} value={m.value}>
                                                                {isEn ? m.fullEn : m.fullId}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={customStartDay}
                                                        onChange={(e) => handleStartDayChange(e.target.value)}
                                                        aria-label={isEn ? 'Start day' : 'Tanggal awal'}
                                                        style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                                        className={compactNativeSelectClass}
                                                    >
                                                        <option value="">{isEn ? '— Day —' : '— Tgl —'}</option>
                                                        {startDayOptions.map((d) => (
                                                            <option key={`pdf-sd-${d}`} value={d}>
                                                                {String(d).padStart(2, '0')}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {/* End Date (Month + Day only, optional) */}
                                            <div className="space-y-1">
                                                <span className={`block text-[10px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                    {isEn ? 'To (Optional)' : 'Sampai (Opsional)'}
                                                </span>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <select
                                                        value={customEndMonth}
                                                        onChange={(e) => handleEndMonthChange(e.target.value)}
                                                        aria-label={isEn ? 'End month' : 'Bulan akhir'}
                                                        style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                                        className={compactNativeSelectClass}
                                                    >
                                                        <option value="">{isEn ? '— Month —' : '— Bulan —'}</option>
                                                        {MONTH_OPTIONS_TIME_FILTER.map((m) => (
                                                            <option key={`pdf-em-${m.value}`} value={m.value}>
                                                                {isEn ? m.fullEn : m.fullId}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={customEndDay}
                                                        onChange={(e) => handleEndDayChange(e.target.value)}
                                                        aria-label={isEn ? 'End day' : 'Tanggal akhir'}
                                                        style={{ colorScheme: isDark ? 'dark' : 'light' }}
                                                        className={compactNativeSelectClass}
                                                    >
                                                        <option value="">{isEn ? '— Day —' : '— Tgl —'}</option>
                                                        {endDayOptions.map((d) => (
                                                            <option key={`pdf-ed-${d}`} value={d}>
                                                                {String(d).padStart(2, '0')}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {(customStartKey || customEndKey) && (
                                                <div className="flex items-center justify-end gap-1.5 pt-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={clearCustomDates}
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
                                                            setSelectedTimeRange('custom_date');
                                                            setShowPeriodMenu(false);
                                                        }}
                                                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-[10.5px] font-semibold transition-colors cursor-pointer"
                                                    >
                                                        {isEn ? 'Apply' : 'Terapkan'}
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        <div className={`my-2.5 h-px ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />

                                        {/* Section 3: Per Calendar Month (3x4 Grid) */}
                                        <div>
                                            <div className={`text-[10px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'By Month' : 'Per Bulan'}
                                            </div>
                                            <div className="grid grid-cols-4 gap-1.5">
                                                {MONTH_OPTIONS_TIME_FILTER.map((m) => {
                                                    const mKey = `month_${m.value}`;
                                                    const isActive = selectedTimeRange === mKey;
                                                    return (
                                                        <button
                                                            key={mKey}
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedTimeRange(mKey);
                                                                setShowPeriodMenu(false);
                                                            }}
                                                            className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                                                                isActive
                                                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                                    : isDark
                                                                    ? 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
                                                                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                            }`}
                                                        >
                                                            {isEn ? m.labelEn : m.labelId}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </DialogHeader>

                {/* Body: Left Filter Controls & Right Live Preview */}
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden min-h-0">
                    {/* Left Filter Sidebar (Collapsible) */}
                    {isSidebarOpen && (
                    <div
                        className={`lg:col-span-4 xl:col-span-3 p-4 sm:p-5 space-y-4 overflow-y-auto border-b lg:border-b-0 lg:border-r ${
                            isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'
                        }`}
                    >
                        {/* Status Filter */}
                        <div>
                            <label className={`block text-xs font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Filter by Status' : 'Status Tiket'}
                            </label>
                            <div className="grid grid-cols-2 gap-1.5">
                                {STATUS_OPTIONS.map((st) => {
                                    const active = selectedStatuses.includes(st.id);
                                    return (
                                        <button
                                            key={st.id}
                                            type="button"
                                            onClick={() => toggleStatus(st.id)}
                                            className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                                                active
                                                    ? isDark
                                                        ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300 shadow-xs'
                                                        : 'bg-emerald-50 border-emerald-400 text-emerald-800 shadow-xs'
                                                    : isDark
                                                    ? 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                                                    : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                                            }`}
                                        >
                                            <span className="truncate">{isEn ? st.labelEn : st.labelId}</span>
                                            {active ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                            ) : (
                                                <span className="w-3.5 h-3.5" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Department Scope */}
                        <div>
                            <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Target Department' : 'Cakupan Departemen'}
                            </label>
                            <Select value={selectedDept} onValueChange={setSelectedDept}>
                                <SelectTrigger className={selectTriggerClass}>
                                    <SelectValue placeholder={isEn ? 'All Departments' : 'Semua Departemen'} />
                                </SelectTrigger>
                                <SelectContent className={selectContentClass}>
                                    <SelectItem value="all" className={selectItemClass}>{isEn ? 'All Departments (Entire Resort)' : 'Semua Departemen (Seluruh Resort)'}</SelectItem>
                                    {(departments || []).map((d) => (
                                        <SelectItem key={d} value={d} className={selectItemClass}>
                                            {formatDepartmentDisplay(d, isEn)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Location Scope */}
                        <div>
                            <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Location / Area' : 'Cakupan Lokasi'}
                            </label>
                            <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                                <SelectTrigger className={selectTriggerClass}>
                                    <SelectValue placeholder={isEn ? 'All Locations' : 'Semua Lokasi'} />
                                </SelectTrigger>
                                <SelectContent className={selectContentClass}>
                                    <SelectItem value="all" className={selectItemClass}>{isEn ? 'All Locations (Entire Resort)' : 'Semua Lokasi (Seluruh Area)'}</SelectItem>
                                    {availableLocations.map((loc) => (
                                        <SelectItem key={loc} value={loc} className={selectItemClass}>
                                            {loc}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Sort Order */}
                        <div>
                            <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Sort Order' : 'Urutan Data'}
                            </label>
                            <Select value={sortOrder} onValueChange={setSortOrder}>
                                <SelectTrigger className={selectTriggerClass}>
                                    <SelectValue placeholder={isEn ? 'Newest First' : 'Terbaru Dahulu'} />
                                </SelectTrigger>
                                <SelectContent className={selectContentClass}>
                                    <SelectItem value="newest" className={selectItemClass}>{isEn ? 'Newest Reported First' : 'Terbaru Dilaporkan'}</SelectItem>
                                    <SelectItem value="oldest" className={selectItemClass}>{isEn ? 'Oldest Reported First' : 'Terlama Dilaporkan'}</SelectItem>
                                    <SelectItem value="duration" className={selectItemClass}>{isEn ? 'Longest Duration / Pending' : 'Durasi Penanganan Terlama'}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Max Rows (Limit) */}
                        <div>
                            <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Record Limit' : 'Batas Jumlah Baris'}
                            </label>
                            <Select value={String(limit)} onValueChange={setLimit}>
                                <SelectTrigger className={selectTriggerClass}>
                                    <SelectValue placeholder="All" />
                                </SelectTrigger>
                                <SelectContent className={selectContentClass}>
                                    {LIMIT_OPTIONS.map((opt) => (
                                        <SelectItem key={String(opt)} value={String(opt)} className={selectItemClass}>
                                            {opt === 'All' ? (isEn ? 'All Filtered Records' : 'Semua Data Terfilter') : `${opt} Data Teratas`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Additional Content Checkboxes */}
                        <div className={`pt-3 border-t space-y-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <label className={`block text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                {isEn ? 'Report Options' : 'Opsi Konten Laporan'}
                            </label>

                            <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none">
                                <input
                                    type="checkbox"
                                    checked={includeKpiSummary}
                                    onChange={(e) => setIncludeKpiSummary(e.target.checked)}
                                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                                />
                                <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                                    {isEn ? 'Include KPI Summary Header Strip' : 'Sertakan Baris Ringkasan KPI di Atas Tabel'}
                                </span>
                            </label>

                            <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none">
                                <input
                                    type="checkbox"
                                    checked={includePendingTimeline}
                                    onChange={(e) => setIncludePendingTimeline(e.target.checked)}
                                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                                />
                                <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                                    {isEn ? 'Include Pending Delay Reason sub-rows' : 'Sertakan Catatan Keterlambatan Pending'}
                                </span>
                            </label>

                            <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold select-none">
                                <input
                                    type="checkbox"
                                    checked={includeReopenTimeline}
                                    onChange={(e) => setIncludeReopenTimeline(e.target.checked)}
                                    className="rounded border-slate-300 text-purple-600 focus:ring-purple-500 w-4 h-4 cursor-pointer"
                                />
                                <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                                    {isEn ? 'Include Reopen History sub-rows' : 'Sertakan Riwayat Tiket Dibuka Lagi'}
                                </span>
                            </label>
                        </div>

                        {/* Record count summary pill & sync button */}
                        <div
                            className={`p-3 rounded-2xl border text-xs flex items-center justify-between ${
                                isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                            }`}
                        >
                            <div>
                                <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                                    {isEn ? 'Total issues to export:' : 'Total isu yang diekspor:'}
                                </span>
                                <span className={`ml-1.5 font-extrabold ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                                    {displayIssues.length} {isEn ? 'issues' : 'isu'}
                                </span>
                            </div>

                            <button
                                type="button"
                                onClick={() => setModalIssues(sourceIssues)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                                    isDark
                                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                                        : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                                title={isEn ? 'Sync latest issues from live dashboard' : 'Tarik data isu paling mutakhir dari dashboard'}
                            >
                                <RefreshCw className="w-3 h-3" />
                                <span>{isEn ? 'Sync' : 'Sinkronkan'}</span>
                            </button>
                        </div>
                    </div>
                    )}

                    {/* Right Live Preview Area */}
                    <div className={`${isSidebarOpen ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'} flex flex-col h-full relative overflow-hidden min-h-[350px] ${
                        isDark ? 'bg-slate-950' : 'bg-slate-100'
                    }`}>
                        {/* Top bar with Sidebar Toggle, Paper Info, Zoom Controls, Fullscreen & Open in New Tab */}
                        <div
                            className={`px-3 sm:px-4 py-2 border-b flex items-center justify-between gap-2 flex-wrap text-xs font-semibold ${
                                isDark ? 'border-slate-800 bg-slate-900/90 text-slate-300' : 'border-slate-200 bg-white/90 text-slate-600'
                            }`}
                        >
                            <div className="flex items-center gap-2 min-w-0">
                                {/* Toggle Filter Sidebar Button */}
                                <button
                                    type="button"
                                    onClick={() => setIsSidebarOpen((prev) => !prev)}
                                    className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                                        !isSidebarOpen
                                            ? isDark
                                                ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                                                : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                            : isDark
                                            ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                                    }`}
                                    title={
                                        isSidebarOpen
                                            ? (isEn ? 'Hide filter panel for wider preview' : 'Sembunyikan panel filter agar pratinjau penuh')
                                            : (isEn ? 'Show filter panel' : 'Tampilkan kembali panel filter')
                                    }
                                >
                                    {isSidebarOpen ? (
                                        <>
                                            <PanelLeftClose className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Hide Filters' : 'Sembunyikan Filter'}</span>
                                        </>
                                    ) : (
                                        <>
                                            <PanelLeftOpen className="w-3.5 h-3.5" />
                                            <span>{isEn ? 'Show Filters' : 'Tampilkan Filter'}</span>
                                        </>
                                    )}
                                </button>

                                <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">{isEn ? 'Preview: A4 Landscape' : 'Pratinjau: A4 Landscape'}</span>
                                {isPreviewLoading && (
                                    <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-500 font-medium ml-1 animate-pulse shrink-0">
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                        <span>{isEn ? 'Updating...' : 'Memperbarui...'}</span>
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                {/* Zoom Controls (- | Fit / % | + | Reset) */}
                                {previewUrl && (
                                    <div
                                        className={`inline-flex items-center gap-0.5 p-0.5 rounded-lg border ${
                                            isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'
                                        }`}
                                        role="group"
                                        aria-label={isEn ? 'PDF Preview Zoom Controls' : 'Kontrol Zoom Pratinjau PDF'}
                                    >
                                        <button
                                            type="button"
                                            onClick={handleZoomOut}
                                            disabled={!canZoomOut}
                                            className={`p-1 rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                                isDark ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200/80 text-slate-700'
                                            }`}
                                            title={isEn ? 'Zoom Out' : 'Perkecil (-)'}
                                        >
                                            <ZoomOut className="w-3.5 h-3.5" />
                                        </button>

                                        <button
                                            type="button"
                                            onClick={handleZoomReset}
                                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold min-w-[46px] text-center transition-colors cursor-pointer ${
                                                previewZoom === 'fit'
                                                    ? isDark
                                                        ? 'bg-emerald-950/70 text-emerald-300'
                                                        : 'bg-emerald-100/80 text-emerald-800'
                                                    : isDark
                                                    ? 'text-slate-200 hover:bg-slate-700'
                                                    : 'text-slate-800 hover:bg-slate-200/80'
                                            }`}
                                            title={isEn ? 'Click to reset zoom to Fit Width' : 'Klik untuk reset zoom ke Fit Lebar'}
                                        >
                                            {previewZoom === 'fit' ? 'Fit' : `${previewZoom}%`}
                                        </button>

                                        <button
                                            type="button"
                                            onClick={handleZoomIn}
                                            disabled={!canZoomIn}
                                            className={`p-1 rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                                isDark ? 'hover:bg-slate-700 text-slate-300' : 'hover:bg-slate-200/80 text-slate-700'
                                            }`}
                                            title={isEn ? 'Zoom In' : 'Perbesar (+)'}
                                        >
                                            <ZoomIn className="w-3.5 h-3.5" />
                                        </button>

                                        {previewZoom !== 'fit' && (
                                            <button
                                                type="button"
                                                onClick={handleZoomReset}
                                                className={`p-1 rounded-md transition-colors cursor-pointer ${
                                                    isDark ? 'hover:bg-slate-700 text-slate-400 hover:text-white' : 'hover:bg-slate-200/80 text-slate-500 hover:text-slate-900'
                                                }`}
                                                title={isEn ? 'Reset to Fit Width' : 'Reset ke Fit Lebar'}
                                            >
                                                <RotateCcw className="w-3 h-3" />
                                            </button>
                                        )}
                                    </div>
                                )}

                                {/* Maximize / Restore Modal Button */}
                                <button
                                    type="button"
                                    onClick={() => setIsFullscreen((prev) => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                        isFullscreen
                                            ? isDark
                                                ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                                                : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                            : isDark
                                            ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
                                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                                    }`}
                                    title={isFullscreen ? (isEn ? 'Restore modal size' : 'Kembalikan ukuran normal') : (isEn ? 'Expand modal to fullscreen' : 'Perbesar modal ke layar penuh')}
                                >
                                    {isFullscreen ? (
                                        <>
                                            <Minimize2 className="w-3.5 h-3.5" />
                                            <span className="hidden sm:inline">{isEn ? 'Normal' : 'Normal'}</span>
                                        </>
                                    ) : (
                                        <>
                                            <Maximize2 className="w-3.5 h-3.5" />
                                            <span className="hidden sm:inline">{isEn ? 'Expand' : 'Perbesar'}</span>
                                        </>
                                    )}
                                </button>

                                {/* Open Fullscreen in New Browser Tab */}
                                {previewUrl && (
                                    <button
                                        type="button"
                                        onClick={() => window.open(previewUrl, '_blank')}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300 hover:text-white'
                                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 hover:text-slate-900'
                                        }`}
                                        title={isEn ? 'Open full document in new tab' : 'Buka dokumen penuh di tab baru'}
                                    >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">{isEn ? 'New Tab' : 'Tab Baru'}</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Content viewport */}
                        <div className="flex-1 relative p-2 sm:p-3 overflow-hidden flex flex-col">
                            {!previewUrl && isPreviewLoading && (
                                <div className={`absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 rounded-2xl ${
                                    isDark ? 'bg-slate-950 text-slate-400' : 'bg-slate-100 text-slate-500'
                                }`}>
                                    <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
                                    <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                        {isEn ? 'Rendering A4 Landscape Preview...' : 'Menyusun Pratinjau PDF A4 Landscape...'}
                                    </span>
                                </div>
                            )}

                            {previewUrl ? (
                                <iframe
                                    key={`${previewUrl}-${previewZoom}`}
                                    src={`${previewUrl}#toolbar=0&navpanes=0&scrollbar=1&${iframeZoomFragment}`}
                                    title="Telunas PDF Preview"
                                    className={`w-full h-full flex-1 rounded-xl bg-white shadow-md border ${
                                        isDark ? 'border-slate-800' : 'border-slate-300'
                                    }`}
                                />
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center">
                                    <FileText className={`w-12 h-12 mb-3 ${isDark ? 'text-slate-600' : 'text-slate-400'}`} />
                                    <p className={`text-sm font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                        {isEn ? 'Preparing PDF Preview...' : 'Pratinjau PDF Sedang Disiapkan'}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer Buttons */}
                <DialogFooter
                    className={`px-6 py-3.5 border-t flex-shrink-0 flex items-center justify-between gap-3 flex-row ${
                        isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-slate-50/60'
                    }`}
                >
                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                            isDark
                                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                    >
                        {isEn ? 'Close' : 'Tutup'}
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleDownload}
                            disabled={isExporting || isPreviewLoading || displayIssues.length === 0}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 active:scale-95 text-white keep-white transition-all shadow-lg hover:shadow-xl cursor-pointer disabled:opacity-50"
                        >
                            {isExporting ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>{isEn ? 'Exporting PDF...' : 'Mengunduh PDF...'}</span>
                                </>
                            ) : (
                                <>
                                    <Download className="w-4 h-4" />
                                    <span>{isEn ? 'Download PDF Report' : 'Unduh Laporan PDF'}</span>
                                </>
                            )}
                        </button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default ExportPdfModal;

