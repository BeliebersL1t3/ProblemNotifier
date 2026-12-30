import React, { useMemo, useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    ComposedChart,
    Line,
    ReferenceLine,
    LabelList,
    XAxis,
    YAxis,
    Tooltip as RechartsTooltip,
    Legend,
    PieChart,
    Pie,
    Cell,
    CartesianGrid,
} from 'recharts';
import {
    AlertTriangle,
    ShieldCheck,
    Wrench,
    CheckCircle2,
    RefreshCw,
    TrendingUp,
    MapPin,
    Package,
    Flame,
    Info,
    Layers,
    Search,
    Building2,
    BarChart2,
    Users,
    User,
    Check,
    Briefcase,
    Calendar,
    Clock,
    Filter,
    FileSpreadsheet,
    ExternalLink,
    ZoomIn,
    ZoomOut,
    Eye,
    EyeOff,
    SlidersHorizontal,
    Table,
    LayoutGrid,
    RotateCcw,
    ChevronDown,
    Activity,
    CheckSquare,
    Square,
    FileText,
    Download,
    Ticket,
    X,
    Maximize2,
    ArrowUpRight,
    CalendarClock,
    Settings,
    Copy,
    CheckCheck,
    Loader2,
    PlusCircle,
    ChevronRight,
    ArrowRightLeft,
    DownloadCloud,
} from 'lucide-react';
import axios from 'axios';
import { getEtaBadgeInfo, formatEtaDisplayWib } from '@/Components/CampusFix/EtaPickerField';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/hooks/useAuth';
import { formatDepartmentDisplay } from '@/constants/staff';

const ExportPdfModal = lazy(() =>
    import('@/Components/CampusFix/ExportPdfModal').then((m) => ({ default: m.ExportPdfModal }))
);
const PullIssueSheetEditsModal = lazy(() =>
    import('@/Components/CampusFix/PullIssueSheetEditsModal').then((m) => ({
        default: m.PullIssueSheetEditsModal,
    }))
);

const DEPARTMENT_COLORS = {
    'Engineer': '#38bdf8',          // Sky
    'Housekeeping': '#ec4899',      // Pink
    'Fasilitas': '#fbbf24',         // Amber
    'Kitchen': '#f97316',           // Orange
    'IT': '#818cf8',                // Indigo
    'Guest Relations': '#34d399',   // Emerald
    'HR': '#a78bfa',                // Purple
    'Procurement': '#14b8a6',       // Teal
    'Finance': '#06b6d4',           // Cyan
    'Reservasi': '#e879f9',         // Fuchsia
    'Operasional Eksekutif': '#f43f5e', // Rose
    'Umum': '#94a3b8',              // Slate
};

const CATEGORY_COLORS = DEPARTMENT_COLORS;

const PROGRESS_STATUS_COLORS = {
    open: '#f43f5e',         // Rose / Merah (Belum Dikerjakan)
    in_progress: '#0284c7',  // Sky / Biru (Sedang Dikerjakan)
    pending: '#f59e0b',      // Amber / Kuning (Tertunda / Butuh Sparepart)
    resolved: '#10b981',     // Emerald / Hijau (Semua Selesai)
    none: '#94a3b8',         // Slate / Abu-abu (Tidak Ada Laporan)
};

// Custom Tooltip for Pareto: shows count, individual share, and cumulative share
const CustomParetoTooltip = ({ active, payload }) => {
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    if (!active || !payload || !payload.length) return null;
    const data = payload[0]?.payload;
    if (!data) return null;

    return (
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg p-3 shadow-xl text-xs tabular-nums backdrop-blur-sm min-w-[210px] z-50">
            <p className="font-bold text-white mb-2 pb-1.5 border-b border-slate-800 flex items-center justify-between">
                <span>{data.fullName || data.name}</span>
                {data.isVital ? (
                    <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/30">
                        Top 80%
                    </span>
                ) : (
                    <span className="text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700">
                        {isEn ? 'Secondary' : 'Sekunder'}
                    </span>
                )}
            </p>
            <div className="space-y-1.5">
                <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
                        {isEn ? 'Case Count:' : 'Jumlah Kasus:'}
                    </span>
                    <span className="font-bold text-white text-sm">{data.count}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                    <span className="text-slate-400">{isEn ? 'Share of Total:' : 'Porsi dari Total:'}</span>
                    <span className="font-semibold text-emerald-300">{data.percentage}%</span>
                </div>
                <div className="flex items-center justify-between text-slate-300 pt-1 border-t border-slate-800">
                    <span className="flex items-center gap-1.5 text-amber-400 font-medium">
                        <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                        {isEn ? 'Cumulative Share:' : 'Akumulasi Kumulatif:'}
                    </span>
                    <span className="font-bold text-amber-300">{data.cumulativePercentage}%</span>
                </div>
            </div>
        </div>
    );
};

// Format duration in minutes into clear readable string (e.g. "45 mnt", "3 jam 20 mnt", "27 hari 19 jam")
const formatDurationCompact = (minutes, isEn = false) => {
    if (minutes === null || minutes === undefined || Number.isNaN(minutes) || minutes < 0) {
        return '-';
    }
    const totalMins = Math.round(minutes);
    if (totalMins < 60) {
        return isEn ? `${totalMins}m` : `${totalMins} mnt`;
    }
    const hours = Math.floor(totalMins / 60);
    const remMins = totalMins % 60;
    if (hours < 24) {
        if (remMins === 0) return isEn ? `${hours}h` : `${hours} jam`;
        return isEn ? `${hours}h ${remMins}m` : `${hours} jam ${remMins} mnt`;
    }
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (remHours === 0) return isEn ? `${days}d` : `${days} hari`;
    return isEn ? `${days}d ${remHours}h` : `${days} hari ${remHours} jam`;
};

// Custom Tooltip for Department Workload
const CustomDeptTooltip = ({ active, payload, label }) => {
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    if (!active || !payload || !payload.length) return null;
    const total = payload.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
    return (
        <div className="bg-slate-900 border border-slate-700/80 rounded-lg p-2.5 shadow-xl text-xs tabular-nums min-w-[170px]">
            <p className="font-bold text-white mb-1.5 pb-1 border-b border-slate-800">{label || (isEn ? 'Department' : 'Departemen')}</p>
            <div className="space-y-1">
                {payload.map((item) => (
                    <div key={item.dataKey} className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-300">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                            {item.name}
                        </span>
                        <span className="font-bold text-white">{item.value}</span>
                    </div>
                ))}
            </div>
            <div className="pt-1.5 mt-1.5 border-t border-slate-800 flex justify-between text-slate-400 font-semibold">
                <span>{isEn ? 'Total Workload:' : 'Total Beban:'}</span>
                <span className="text-white font-bold">{total}</span>
            </div>
        </div>
    );
};

// Custom Tooltip for Category Urgency Matrix
const CustomUrgencyTooltip = ({ active, payload, label }) => {
    if (!active || !payload || !payload.length) return null;
    const total = payload.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
    return (
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg p-2.5 shadow-xl text-xs tabular-nums min-w-[170px] backdrop-blur-sm z-50">
            <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-slate-800 font-bold text-white">
                <span>{label}</span>
                <span className="text-[10px] text-slate-400">Total: {total}</span>
            </div>
            <div className="space-y-1">
                {payload.map((item) => (
                    <div key={item.dataKey} className="flex items-center justify-between text-slate-300 gap-3">
                        <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color || item.fill }} />
                            {item.name}:
                        </span>
                        <span className="font-bold text-white">{item.value}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};

// Custom Tooltip for MTTR / Speed Analysis
const CustomMttrTooltip = ({ active, payload }) => {
    const { lang } = useLanguage();
    const isEn = lang === 'en';
    if (!active || !payload || !payload.length) return null;
    const data = payload[0]?.payload;
    if (!data) return null;
    return (
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg p-2.5 shadow-xl text-xs tabular-nums backdrop-blur-sm z-50 min-w-[210px]">
            <p className="font-bold text-white mb-1 pb-1 border-b border-slate-800 flex items-center justify-between">
                <span>{data.department}</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${
                    data.statusType === 'fast'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : data.statusType === 'medium'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                }`}>
                    {data.speedStatus || (isEn ? 'Medium' : 'Sedang')}
                </span>
            </p>
            <div className="space-y-1.5 text-slate-300">
                <div className="flex items-center justify-between gap-4">
                    <span>{isEn ? 'Avg. Resolution Time:' : 'Rata-rata Durasi Selesai:'}</span>
                    <span className="font-bold text-sky-300">
                        {data.avgHours} {isEn ? 'Hours' : 'Jam'}
                    </span>
                </div>
                <div className="flex items-center justify-between gap-4 text-slate-400 text-[10px]">
                    <span>{isEn ? 'Tickets Resolved:' : 'Tiket Diselesaikan:'}</span>
                    <span className="font-semibold text-white">{data.solvedCount}</span>
                </div>
                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800 text-[10px]">
                    <span className="text-amber-400">{isEn ? 'Pending / Sparepart Cases:' : 'Kasus Pending / Sparepart:'}</span>
                    <span className="font-bold text-amber-300">
                        {data.pendingCount || 0} {isEn ? 'Tickets' : 'Tiket'}
                    </span>
                </div>
            </div>
        </div>
    );
};

// Safely normalize target_departments (never returns empty array or non-string entries)
const resolveTargetDepts = (rawDepts) => {
    if (Array.isArray(rawDepts)) {
        const cleaned = rawDepts
            .map((d) => (typeof d === 'string' ? d.trim() : ''))
            .filter(Boolean);
        return cleaned.length > 0 ? cleaned : ['Umum'];
    }
    if (typeof rawDepts === 'string' && rawDepts.trim()) {
        return [rawDepts.trim()];
    }
    return ['Umum'];
};

// Extract calendar parts strictly in Asia/Jakarta (WIB) regardless of viewer browser timezone
const getWibDateParts = (dateInput) => {
    if (!dateInput) return null;
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(d);
    const year = parseInt(parts.find((p) => p.type === 'year')?.value || '', 10);
    const month = parseInt(parts.find((p) => p.type === 'month')?.value || '', 10);
    const day = parseInt(parts.find((p) => p.type === 'day')?.value || '', 10);
    if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null;
    return {
        year,
        month,
        monthIndex: month - 1,
        day,
        ymd: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
};

// =========================================================================
// EXPORT PDF REKAP OPERASIONAL TELUNAS (100% Client-side via jsPDF & AutoTable)
// =========================================================================
export async function exportTelunasPdfReport({
    filteredIssues = [],
    stats = {},
    timeLabel,
    deptTargetData = [],
    mttrByDept = [],
    lang = 'id',
    nowMs = Date.now(),
}) {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
    ]);
    const isEn = lang === 'en';
    const resolvedTimeLabel = timeLabel || (isEn ? 'All Months' : 'Semua Bulan');
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();

    // 1. Header Band Telunas
    doc.setFillColor(15, 23, 42); // Slate-900
    doc.rect(0, 0, pageWidth, 28, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(
        isEn ? 'TELUNAS RESORTS - OPERATIONAL ISSUE REPORT' : 'TELUNAS RESORTS - LAPORAN OPERASIONAL ISU',
        14,
        12
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225); // Slate-300
    doc.text(
        isEn
            ? 'Ticket Summary & Field Analytics (WhatsApp Bot & Field Tracker)'
            : 'Rekapitulasi Tiket & Analisis Lapangan (Pure WhatsApp Bot Input)',
        14,
        18
    );

    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184); // Slate-400
    const nowStr = new Date().toLocaleString(isEn ? 'en-US' : 'id-ID', {
        timeZone: 'Asia/Jakarta',
        dateStyle: 'medium',
        timeStyle: 'short',
    });
    doc.text(
        isEn
            ? `Printed: ${nowStr} WIB | Period Filter: ${resolvedTimeLabel}`
            : `Waktu Cetak: ${nowStr} WIB | Filter Periode: ${resolvedTimeLabel}`,
        14,
        24
    );

    // 2. Summary KPI Cards (3 boxes)
    const boxY = 32;
    const boxWidth = (pageWidth - 28 - 8) / 3;
    const boxHeight = 18;

    // Total Tiket Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(14, boxY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(isEn ? 'TOTAL TICKETS' : 'TOTAL TIKET', 18, boxY + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(String(stats.total || 0), 18, boxY + 14);

    // Selesai Box
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(14 + boxWidth + 4, boxY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(22, 101, 52);
    doc.text(isEn ? 'RESOLVED TICKETS' : 'TIKET SELESAI', 18 + boxWidth + 4, boxY + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(21, 128, 61);
    doc.text(`${stats.resolved || 0} (${stats.resolutionRate || 0}%)`, 18 + boxWidth + 4, boxY + 14);

    // Belum Selesai (Backlog) Box
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(254, 205, 211);
    doc.roundedRect(14 + (boxWidth + 4) * 2, boxY, boxWidth, boxHeight, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(159, 18, 57);
    doc.text(isEn ? 'UNRESOLVED (BACKLOG)' : 'BELUM SELESAI (BACKLOG)', 18 + (boxWidth + 4) * 2, boxY + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(225, 29, 72);
    doc.text(`${stats.activeCount || 0} (${stats.activeRatio || 0}%)`, 18 + (boxWidth + 4) * 2, boxY + 14);

    let startY = 55;
    if ((stats.withEtaCount || 0) > 0) {
        const slaText = (stats.evaluatedSlaCount || 0) > 0
            ? (isEn
                ? `Escalation Timer Compliance: ${stats.onTimeResolvedCount || 0}/${stats.evaluatedSlaCount} Clean (${stats.onTimeRate}%)`
                : `Kepatuhan Timer Eskalasi: ${stats.onTimeResolvedCount || 0}/${stats.evaluatedSlaCount} Tanpa Eskalasi (${stats.onTimeRate}%)`)
            : (isEn ? 'Escalation Timer Compliance: No resolved tickets yet' : 'Kepatuhan Timer Eskalasi: Belum ada tiket selesai');
        const overdueText = isEn
            ? `Active Escalated (1h/3h+): ${stats.overdueActiveCount || 0} ticket(s) | Tracked: ${stats.withEtaCount}`
            : `Aktif Eskalasi (1j/3j+): ${stats.overdueActiveCount || 0} tiket | Terpantau Timer: ${stats.withEtaCount}`;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(`${slaText}   |   ${overdueText}`, 14, 54.5);
        startY = 59;
    }

    // 3. Table: Sebaran Beban per Departemen
    const deptRows = deptTargetData.map((d, idx) => [
        idx + 1,
        d.name === 'Umum' && isEn ? 'General' : d.name,
        d.total,
        d.resolved,
        d.active,
        `${d.backlogRate}%`,
    ]);

    autoTable(doc, {
        startY: startY,
        head: [
            isEn
                ? ['#', 'Target Department', 'Total Issues', 'Resolved', 'Unresolved', 'Backlog Ratio']
                : ['#', 'Departemen Dituju', 'Total Isu', 'Selesai', 'Belum Selesai', 'Rasio Backlog'],
        ],
        body: deptRows,
        theme: 'striped',
        headStyles: { fillColor: [15, 23, 42], fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8 },
        columnStyles: {
            0: { cellWidth: 10, halign: 'center' },
            1: { cellWidth: 50 },
            2: { halign: 'center' },
            3: { halign: 'center', textColor: [21, 128, 61] },
            4: { halign: 'center', textColor: [225, 29, 72] },
            5: { halign: 'center', fontStyle: 'bold' },
        },
        margin: { left: 14, right: 14 },
    });

    startY = doc.lastAutoTable.finalY + 8;

    // 4. Table: Kecepatan Penyelesaian (MTTR) per Departemen
    const mttrRows = (mttrByDept || []).slice(0, 8).map((d, idx) => [
        idx + 1,
        d.department === 'Umum' && isEn ? 'General' : d.department,
        d.solvedCount,
        formatDurationCompact(d.avgMinutes, isEn),
        formatDurationCompact(d.minMinutes, isEn),
        formatDurationCompact(d.maxMinutes, isEn),
    ]);

    if (mttrRows.length > 0) {
        autoTable(doc, {
            startY: startY,
            head: [
                isEn
                    ? ['#', 'Department', 'Resolved', 'Avg. Time (MTTR)', 'Fastest', 'Slowest']
                    : ['#', 'Departemen', 'Tiket Selesai', 'Rata-rata (MTTR)', 'Tercepat', 'Terlama'],
            ],
            body: mttrRows,
            theme: 'striped',
            headStyles: { fillColor: [51, 65, 85], fontSize: 8, fontStyle: 'bold' },
            bodyStyles: { fontSize: 8 },
            columnStyles: {
                0: { cellWidth: 10, halign: 'center' },
                1: { cellWidth: 55 },
                2: { cellWidth: 25, halign: 'center' },
                3: { halign: 'center', fontStyle: 'bold', textColor: [3, 105, 161] },
                4: { halign: 'center', textColor: [21, 128, 61] },
                5: { halign: 'center', textColor: [180, 83, 9] },
            },
            margin: { left: 14, right: 14 },
        });
    }

    startY = doc.lastAutoTable.finalY + 8;

    // 5. Table: Daftar Isu Aktif Belum Selesai
    const activeIssues = filteredIssues.filter(i => i.status !== 'resolved').slice(0, 15);
    if (activeIssues.length > 0) {
        if (startY > 220) {
            doc.addPage();
            startY = 18;
        }

        const activeRows = activeIssues.map(i => [
            i.issue_code || ('#' + i.id),
            i.location || '-',
            (i.target_departments || []).map((d) => (d === 'Umum' && isEn ? 'General' : d)).join(', ') || (isEn ? 'General' : 'Umum'),
            i.title || '-',
            i.reporter_name || '-',
            i.status === 'open'
                ? 'Open'
                : i.status === 'pending'
                ? 'Pending'
                : (isEn ? 'In Progress' : 'Progress'),
            (() => {
                const tb = getEtaBadgeInfo(i, nowMs, isEn);
                return tb ? tb.primaryLabel : '-';
            })(),
            i.pending_reason || '-',
        ]);

        autoTable(doc, {
            startY: startY,
            head: [
                isEn
                    ? ['Code', 'Location', 'Target Dept', 'Issue Title', 'Reporter', 'Status', 'Progress Timer', 'Pending Notes']
                    : ['Kode', 'Lokasi', 'Dept Dituju', 'Judul Masalah', 'Pelapor', 'Status', 'Timer Progres', 'Catatan Pending'],
            ],
            body: activeRows,
            theme: 'grid',
            headStyles: { fillColor: [190, 18, 60], fontSize: 7.5, fontStyle: 'bold' },
            bodyStyles: { fontSize: 7 },
            columnStyles: {
                0: { cellWidth: 22, fontStyle: 'bold' },
                1: { cellWidth: 23 },
                2: { cellWidth: 22 },
                3: { cellWidth: 36 },
                4: { cellWidth: 18 },
                5: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
                6: { cellWidth: 25 },
                7: { cellWidth: 'auto' },
            },
            margin: { left: 14, right: 14 },
        });
    }

    doc.save(`${isEn ? 'Telunas_Analytics_Report' : 'Laporan_Analisis_Telunas'}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

// =========================================================================
// MAIN COMPONENT: LEAN ANALYTICS VIEW
// =========================================================================
export function LeanAnalyticsView({
    issues = [],
    departments = [],
    theme = 'dark',
    onSelectIssue,
    focusMapRequest = null,
    spreadsheetUrl = null,
    monthGids = {},
    unconnectedYearAlerts = {},
}) {
    const { lang } = useLanguage();
    const { isAdmin, canExportReports } = useAuth();
    const isEn = lang === 'en';
    const isDark = theme === 'dark';

    const getStatusLabel = (status) => {
        if (status === 'open') return 'Open';
        if (status === 'in_progress') return isEn ? 'In Progress' : 'Progress';
        if (status === 'pending') return 'Pending';
        if (status === 'resolved') return isEn ? 'Resolved' : 'Selesai';
        return status;
    };

    const formatDeptDisplay = (name) => formatDepartmentDisplay(name, isEn);

    // 0. Global Year Filter (Default to '2026' active operational year per Option A)
    const [selectedYear, setSelectedYear] = useState('2026');

    // 1. Time / Month Filter
    const [timeRange, setTimeRange] = useState('all');

    // Map timeRange selection to canonical Indonesian Google Sheets tab name (for monthGids lookup)
    const activeMonthName = useMemo(() => {
        const monthMap = {
            month_1: 'Januari',
            month_2: 'Februari',
            month_3: 'Maret',
            month_4: 'April',
            month_5: 'Mei',
            month_6: 'Juni',
            month_7: 'Juli',
            month_8: 'Agustus',
            month_9: 'September',
            month_10: 'Oktober',
            month_11: 'November',
            month_12: 'Desember',
        };
        if (monthMap[timeRange]) {
            return monthMap[timeRange];
        }
        const currentM = new Date().getMonth() + 1;
        return monthMap[`month_${currentM}`] || 'November';
    }, [timeRange]);

    const activeMonthDisplayName = useMemo(() => {
        if (!isEn) return activeMonthName;
        const enMap = {
            Januari: 'January',
            Februari: 'February',
            Maret: 'March',
            April: 'April',
            Mei: 'May',
            Juni: 'June',
            Juli: 'July',
            Agustus: 'August',
            September: 'September',
            Oktober: 'October',
            November: 'November',
            Desember: 'December',
        };
        return enMap[activeMonthName] || activeMonthName;
    }, [activeMonthName, isEn]);

    // 2. Customizable Department Mode: 'target_issues' | 'reporters' | 'backlog_ratio'
    const [deptMode, setDeptMode] = useState('target_issues');
    // 2.1. Trend Chart Period Mode: '6m' | '1y' | 'semester' | 'yearly'
    const [trendPeriodMode, setTrendPeriodMode] = useState('6m');
    // 2.1.1. Trend Chart Display Type: 'grouped' (side-by-side) | 'stacked' (vertical stack)
    const [trendDisplayType, setTrendDisplayType] = useState('grouped');
    // 2.1.2. Individual Chart vs Detailed Table View Modes (persisted in localStorage)
    const CHART_VIEW_STORAGE_KEY = 'telunas_analytics_chart_views_v1';
    const [chartViewModes, setChartViewModes] = useState(() => {
        const defaults = { trend: 'chart', sla: 'chart', dept: 'chart', perf: 'chart' };
        try {
            if (typeof window === 'undefined' || !window.localStorage) return defaults;
            const raw = window.localStorage.getItem(CHART_VIEW_STORAGE_KEY);
            if (!raw) return defaults;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return defaults;
            return {
                trend: parsed.trend === 'detail' ? 'detail' : 'chart',
                sla: parsed.sla === 'detail' ? 'detail' : 'chart',
                dept: parsed.dept === 'detail' ? 'detail' : 'chart',
                perf: parsed.perf === 'detail' ? 'detail' : 'chart',
            };
        } catch (err) {
            console.warn('[LeanAnalyticsView] Failed reading chartViewModes from localStorage:', err);
            return defaults;
        }
    });
    useEffect(() => {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(CHART_VIEW_STORAGE_KEY, JSON.stringify(chartViewModes));
            }
        } catch (err) {
            console.warn('[LeanAnalyticsView] Failed saving chartViewModes to localStorage:', err);
        }
    }, [chartViewModes]);
    const setChartViewMode = useCallback((key, mode) => {
        setChartViewModes((prev) => ({ ...prev, [key]: mode === 'detail' ? 'detail' : 'chart' }));
    }, []);
    const setAllChartViews = useCallback((mode) => {
        const target = mode === 'detail' ? 'detail' : 'chart';
        setChartViewModes({ trend: target, sla: target, dept: target, perf: target });
    }, []);
    const allChartsAreGraph = Object.values(chartViewModes).every((v) => v === 'chart');
    const allChartsAreDetail = Object.values(chartViewModes).every((v) => v === 'detail');

    const renderChartViewToggle = (chartKey) => {
        const currentMode = chartViewModes[chartKey] || 'chart';
        return (
            <div
                role="group"
                aria-label={isEn ? 'Switch between Graph and Detail view' : 'Ubah tampilan Grafik atau Detail'}
                className={`inline-flex items-center p-0.5 rounded-lg border text-[10px] font-bold shrink-0 ${
                    isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-100 border-slate-200'
                }`}
            >
                <button
                    type="button"
                    onClick={() => setChartViewMode(chartKey, 'chart')}
                    aria-pressed={currentMode === 'chart'}
                    className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer inline-flex items-center gap-1 ${
                        currentMode === 'chart'
                            ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs keep-white' : 'bg-white text-zinc-900 font-bold shadow-xs')
                            : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                    }`}
                    title={isEn ? 'Graph view' : 'Tampilan grafik'}
                >
                    <BarChart2 className="w-3 h-3 shrink-0" />
                    <span>{isEn ? 'Graph' : 'Grafik'}</span>
                </button>
                <button
                    type="button"
                    onClick={() => setChartViewMode(chartKey, 'detail')}
                    aria-pressed={currentMode === 'detail'}
                    className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer inline-flex items-center gap-1 ${
                        currentMode === 'detail'
                            ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs keep-white' : 'bg-white text-zinc-900 font-bold shadow-xs')
                            : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                    }`}
                    title={isEn ? 'Detailed breakdown view' : 'Tampilan rincian tabel'}
                >
                    <Table className="w-3 h-3 shrink-0" />
                    <span>{isEn ? 'Detail' : 'Detail'}</span>
                </button>
            </div>
        );
    };
    // 2.2. Chart 3 (Workload per Department) Controls: Top N / All + Multi-Department Picker
    const [deptChartLimit, setDeptChartLimit] = useState('6');
    const [deptChartSelectedDepts, setDeptChartSelectedDepts] = useState(null); // null = automatic Top N, string[] = custom multi-select
    const [deptChartIncludeZero, setDeptChartIncludeZero] = useState(false);
    const [isDeptChartPickerOpen, setIsDeptChartPickerOpen] = useState(false);
    const deptChartPickerRef = useRef(null);

    useEffect(() => {
        if (!isDeptChartPickerOpen) return;
        const handleClickOutside = (event) => {
            if (deptChartPickerRef.current && !deptChartPickerRef.current.contains(event.target)) {
                setIsDeptChartPickerOpen(false);
            }
        };
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsDeptChartPickerOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isDeptChartPickerOpen]);

    // 5. Performance & Speed Multi-Mode (KPI 4 & Chart 4) + Detail Modal
    const [perfMode, setPerfMode] = useState('mttr'); // 'mttr' | 'top_resolver' | 'oldest_active'
    const [chart4Mode, setChart4Mode] = useState('mttr_dept'); // 'mttr_dept' | 'top_workers'
    const [selectedPerfModal, setSelectedPerfModal] = useState(null);
    const [perfModalAgeFilter, setPerfModalAgeFilter] = useState('all'); // 'all' | 'overdue_eta' | 'over_7d' | 'over_3d'
    const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
    const [isExportPdfModalOpen, setIsExportPdfModalOpen] = useState(false);
    const [pullSheetYear, setPullSheetYear] = useState(null);
    const [nowMs, setNowMs] = useState(() => Date.now());

    // 6. Yearly Spreadsheets Management State
    const [isSpreadsheetModalOpen, setIsSpreadsheetModalOpen] = useState(false);
    const [yearlySpreadsheets, setYearlySpreadsheets] = useState({});
    const [botEmail, setBotEmail] = useState('campusfix-bot@campusfix-504605.iam.gserviceaccount.com');
    const [newSheetYear, setNewSheetYear] = useState('2027');
    const [newSheetUrl, setNewSheetUrl] = useState('');
    const [isConnectingSheet, setIsConnectingSheet] = useState(false);
    const [sheetConnectMessage, setSheetConnectMessage] = useState(null);
    const [copiedBotEmail, setCopiedBotEmail] = useState(false);
    const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false);
    const [yearSearchQuery, setYearSearchQuery] = useState('');
    const yearComboboxRef = useRef(null);

    // Close searchable year dropdown on click outside
    useEffect(() => {
        function handleClickOutside(event) {
            if (yearComboboxRef.current && !yearComboboxRef.current.contains(event.target)) {
                setIsYearDropdownOpen(false);
            }
        }
        if (isYearDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [isYearDropdownOpen]);

    // Dynamic available years list derived from issues and connected yearly spreadsheets
    const availableYears = useMemo(() => {
        const yearSet = new Set();
        (issues || []).forEach((iss) => {
            if (iss?.created_at) {
                const yr = new Date(iss.created_at).getFullYear();
                if (!isNaN(yr)) yearSet.add(yr);
            }
        });
        Object.keys(yearlySpreadsheets || {}).forEach((yr) => {
            const num = parseInt(yr, 10);
            if (!isNaN(num)) yearSet.add(num);
        });
        yearSet.add(2026);
        return Array.from(yearSet).sort((a, b) => b - a);
    }, [issues, yearlySpreadsheets]);

    // Dynamic wide year options for connecting new yearly spreadsheets (2023 - 2035)
    const selectableConnectionYears = useMemo(() => {
        const currentYr = new Date().getFullYear();
        const startYr = 2023;
        const endYr = Math.max(currentYr + 6, 2035);
        const list = [];
        for (let y = startYr; y <= endYr; y++) {
            const strYr = String(y);
            const isConn = Boolean(yearlySpreadsheets?.[strYr] || (y === 2026 && yearlySpreadsheets?.['2026']));
            const isDef = strYr === '2026';
            list.push({
                year: strYr,
                isConnected: isConn,
                isDefault: isDef,
                label: isDef
                    ? `${strYr} (${isEn ? 'Connected • 2026 Default' : 'Terhubung • Default 2026'})`
                    : isConn
                        ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                        : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
            });
        }
        return list;
    }, [yearlySpreadsheets, isEn]);

    // Dynamic filtered years with custom 4-digit year search support (e.g. 2090)
    const filteredConnectionYears = useMemo(() => {
        const query = yearSearchQuery.trim();
        let list = [...selectableConnectionYears];

        // If user typed a search query
        if (query) {
            const isFourDigits = /^\d{4}$/.test(query);
            const queryNum = parseInt(query, 10);
            const existsInList = list.some((item) => item.year === query);

            // If user typed a valid year between 2000 and 2100 not in the base list (e.g. 2090)
            if (isFourDigits && !existsInList && queryNum >= 2000 && queryNum <= 2100) {
                const isConn = Boolean(yearlySpreadsheets?.[query] || (query === '2026' && yearlySpreadsheets?.['2026']));
                const customItem = {
                    year: query,
                    isConnected: isConn,
                    isDefault: query === '2026',
                    label: isConn
                        ? `${query} (${isEn ? 'Connected' : 'Terhubung'})`
                        : `${query} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
                    isCustom: true,
                };
                list.unshift(customItem);
            }

            return list.filter((item) => item.year.includes(query) || item.label.toLowerCase().includes(query.toLowerCase()));
        }

        // If currently selected year is a custom year not in base list, keep it visible
        if (newSheetYear && !list.some((item) => item.year === String(newSheetYear))) {
            const strYr = String(newSheetYear);
            const isConn = Boolean(yearlySpreadsheets?.[strYr] || (strYr === '2026' && yearlySpreadsheets?.['2026']));
            list.unshift({
                year: strYr,
                isConnected: isConn,
                isDefault: strYr === '2026',
                label: isConn
                    ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                    : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
                isCustom: true,
            });
        }

        return list;
    }, [selectableConnectionYears, yearSearchQuery, yearlySpreadsheets, newSheetYear, isEn]);

    const selectedYearInfo = useMemo(() => {
        const strYr = String(newSheetYear);
        const found = selectableConnectionYears.find((item) => item.year === strYr);
        if (found) return found;
        const isConn = Boolean(yearlySpreadsheets?.[strYr] || (strYr === '2026' && yearlySpreadsheets?.['2026']));
        return {
            year: strYr,
            isConnected: isConn,
            isDefault: strYr === '2026',
            label: isConn
                ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
        };
    }, [newSheetYear, selectableConnectionYears, yearlySpreadsheets, isEn]);

    // Dynamic Google Sheet URL with #gid anchor to open the exact month tab and year
    const dynamicSheetUrl = useMemo(() => {
        const targetYearNum = selectedYear !== 'all' ? parseInt(selectedYear, 10) : 2026;
        const targetSpreadsheetUrl =
            yearlySpreadsheets?.[targetYearNum]?.url ||
            yearlySpreadsheets?.[2026]?.url ||
            spreadsheetUrl;
        const gid = monthGids?.[activeMonthName];
        const baseUrl = (targetSpreadsheetUrl || '').split('#')[0];
        if (gid !== undefined && gid !== null && gid !== '') {
            return `${baseUrl}#gid=${gid}`;
        }
        return targetSpreadsheetUrl;
    }, [activeMonthName, monthGids, spreadsheetUrl, yearlySpreadsheets, selectedYear]);

    const fetchSpreadsheets = useCallback(async () => {
        if (!isAdmin) return;
        try {
            const res = await axios.get('/lapangan/spreadsheets');
            if (res.data?.success) {
                const sheets = res.data.yearly_spreadsheets || res.data.data || {};
                setYearlySpreadsheets(sheets);
                if (res.data.bot_email) {
                    setBotEmail(res.data.bot_email);
                }
            }
        } catch (err) {
            console.error('Failed to fetch spreadsheets config', err);
        }
    }, [isAdmin]);

    useEffect(() => {
        if (isAdmin) {
            fetchSpreadsheets();
        }
    }, [isAdmin, fetchSpreadsheets]);

    useEffect(() => {
        if (isAdmin && isSpreadsheetModalOpen) {
            fetchSpreadsheets();
        }
    }, [isAdmin, isSpreadsheetModalOpen, fetchSpreadsheets]);

    const handleConnectSheet = async (e) => {
        e?.preventDefault();
        const trimmedUrl = newSheetUrl.trim();
        if (!trimmedUrl) {
            setSheetConnectMessage({
                type: 'error',
                text: isEn ? 'Please enter a valid Google Spreadsheet URL or ID.' : 'Harap masukkan URL atau ID Google Spreadsheet yang valid.',
            });
            return;
        }

        setIsConnectingSheet(true);
        setSheetConnectMessage(null);
        try {
            const res = await axios.post('/lapangan/spreadsheets/connect', {
                year: parseInt(newSheetYear, 10),
                url: trimmedUrl,
            });

            if (res.data?.success) {
                setSheetConnectMessage({
                    type: 'success',
                    text: res.data.message || (isEn ? 'Spreadsheet connected and formatted successfully!' : 'Spreadsheet berhasil dihubungkan dan diformat!'),
                });
                setNewSheetUrl('');
                const updatedSheets = res.data.yearly_spreadsheets || res.data.data;
                if (updatedSheets) {
                    setYearlySpreadsheets(updatedSheets);
                }
                await fetchSpreadsheets();
            } else {
                setSheetConnectMessage({
                    type: 'error',
                    text: res.data?.message || (isEn ? 'Failed to connect spreadsheet.' : 'Gagal menghubungkan spreadsheet.'),
                });
            }
        } catch (err) {
            console.error('Error connecting spreadsheet:', err);
            const errMsg = err.response?.data?.message || err.message || (isEn ? 'Error connecting spreadsheet. Please ensure the bot has Editor access.' : 'Gagal menghubungkan spreadsheet. Pastikan bot memiliki akses Editor.');
            setSheetConnectMessage({
                type: 'error',
                text: errMsg,
            });
        } finally {
            setIsConnectingSheet(false);
        }
    };

    const handleCopyBotEmail = () => {
        navigator.clipboard?.writeText(botEmail);
        setCopiedBotEmail(true);
        setTimeout(() => setCopiedBotEmail(false), 2500);
    };

    useEffect(() => {
        const timer = setInterval(() => setNowMs(Date.now()), 30000);
        return () => clearInterval(timer);
    }, []);

    // Filter issues by year and time range (normalized to Asia/Jakarta WIB)
    const todayWibKey = getWibDateParts(new Date(nowMs))?.ymd || '';
    const fiveMinBucket = Math.floor(nowMs / 300000);
    const filteredIssues = useMemo(() => {
        const targetYearNum = selectedYear !== 'all' ? parseInt(selectedYear, 10) : null;
        return issues.filter((i) => {
            if (!i.created_at) return true;
            const issueDate = new Date(i.created_at);
            const parts = getWibDateParts(issueDate);
            if (!parts) return true;

            // 1. Year filter (WIB)
            if (targetYearNum !== null && parts.year !== targetYearNum) {
                return false;
            }

            // 2. Time range / monthly tab filter (WIB)
            if (timeRange === 'all') return true;

            if (timeRange === 'today') {
                return parts.ymd === todayWibKey;
            } else if (timeRange === '7d') {
                const diffMs = nowMs - issueDate.getTime();
                return diffMs <= 7 * 24 * 60 * 60 * 1000;
            } else if (timeRange === '30d') {
                const diffMs = nowMs - issueDate.getTime();
                return diffMs <= 30 * 24 * 60 * 60 * 1000;
            } else if (timeRange.startsWith('month_')) {
                const mNum = parseInt(timeRange.replace('month_', ''), 10);
                return parts.month === mNum;
            }
            return true;
        });
    }, [issues, timeRange, selectedYear, todayWibKey, fiveMinBucket]);

    // KPI Metrics calculation
    const stats = useMemo(() => {
        const total = filteredIssues.length;
        const resolved = filteredIssues.filter((i) => i.status === 'resolved').length;
        const openCount = filteredIssues.filter((i) => i.status === 'open').length;
        const inProgressCount = filteredIssues.filter((i) => i.status === 'in_progress').length;
        const pendingCount = filteredIssues.filter((i) => i.status === 'pending').length;
        const activeCount = total - resolved;
        const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
        const activeRatio = total > 0 ? Math.round((activeCount / total) * 100) : 0;

        let withEtaCount = 0;
        let overdueActiveCount = 0;
        let evaluatedSlaCount = 0;
        let onTimeResolvedCount = 0;
        let lateResolvedCount = 0;

        const cleanResolvedList = [];
        const escalatedResolvedList = [];
        const escalatedActiveList = [];
        const safeActiveList = [];

        filteredIssues.forEach((issue) => {
            const timerBadge = getEtaBadgeInfo(issue, nowMs, isEn);
            const status = String(issue.status || 'open').toLowerCase();

            if (timerBadge) {
                withEtaCount += 1;
            }

            if (status === 'resolved') {
                evaluatedSlaCount += 1;
                if (!timerBadge || timerBadge.state === 'resolved_clean') {
                    onTimeResolvedCount += 1;
                    cleanResolvedList.push(issue);
                } else {
                    lateResolvedCount += 1;
                    escalatedResolvedList.push(issue);
                }
            } else {
                if (timerBadge && (timerBadge.state === 'owner_escalated' || timerBadge.state === 'group_escalated')) {
                    overdueActiveCount += 1;
                    escalatedActiveList.push(issue);
                } else {
                    safeActiveList.push(issue);
                }
            }
        });

        const onTimeRate = evaluatedSlaCount > 0
            ? Math.round((onTimeResolvedCount / evaluatedSlaCount) * 100)
            : (resolved > 0 ? 100 : null);

        return {
            total,
            resolved,
            openCount,
            inProgressCount,
            pendingCount,
            activeCount,
            resolutionRate,
            activeRatio,
            withEtaCount,
            overdueActiveCount,
            evaluatedSlaCount,
            onTimeResolvedCount,
            lateResolvedCount,
            onTimeRate,
            cleanResolvedList,
            escalatedResolvedList,
            escalatedActiveList,
            safeActiveList,
        };
    }, [filteredIssues, nowMs, isEn]);

    // Departemen Terbanyak Data (3 Modes)
    const deptMetrics = useMemo(() => {
        const targetMap = {};
        const reporterMap = {};

        // Initialize with known master departments
        (departments || []).forEach((d) => {
            const name = (d || '').trim();
            if (name) {
                targetMap[name] = { name, total: 0, resolved: 0, active: 0, open: 0, inProgress: 0, pending: 0, issues: [] };
                reporterMap[name] = { name, total: 0 };
            }
        });

        filteredIssues.forEach((issue) => {
            // Target departments
            const depts = resolveTargetDepts(issue.target_departments);

            depts.forEach((name) => {
                if (!targetMap[name]) {
                    targetMap[name] = { name, total: 0, resolved: 0, active: 0, open: 0, inProgress: 0, pending: 0, issues: [] };
                }
                targetMap[name].total += 1;
                targetMap[name].issues.push(issue);
                if (issue.status === 'resolved') {
                    targetMap[name].resolved += 1;
                } else {
                    targetMap[name].active += 1;
                    if (issue.status === 'pending') {
                        targetMap[name].pending += 1;
                    } else if (issue.status === 'in_progress') {
                        targetMap[name].inProgress += 1;
                    } else {
                        targetMap[name].open += 1;
                    }
                }
            });

            // Reporter department
            const repDept = (issue.reporter_dept || 'Umum').trim() || 'Umum';
            if (!reporterMap[repDept]) {
                reporterMap[repDept] = { name: repDept, total: 0 };
            }
            reporterMap[repDept].total += 1;
        });

        // Full target department list (including 0-issue master departments) for multi-select filtering
        const allTargetList = Object.values(targetMap)
            .map((d) => ({
                ...d,
                pct: stats.total > 0 ? Math.round((d.total / stats.total) * 100) : 0,
                backlogRate: d.total > 0 ? Math.round((d.active / d.total) * 100) : 0,
            }))
            .sort((a, b) => {
                if (b.total !== a.total) return b.total - a.total;
                return a.name.localeCompare(b.name);
            });

        // Mode 1: Isu Terbanyak (Beban Ditugaskan)
        const targetList = allTargetList.filter((d) => d.total > 0);

        // Mode 2: Pelapor Terbanyak (Dept Asal Pelapor)
        const reporterList = Object.values(reporterMap)
            .filter((d) => d.total > 0)
            .map((d) => ({
                ...d,
                pct: stats.total > 0 ? Math.round((d.total / stats.total) * 100) : 0,
            }))
            .sort((a, b) => b.total - a.total);

        // Mode 3: Isu Belum Selesai / Total (Rasio Backlog)
        const backlogList = [...targetList].sort((a, b) => {
            if (b.active !== a.active) return b.active - a.active;
            return b.backlogRate - a.backlogRate;
        });

        return {
            targetList,
            allTargetList,
            reporterList,
            backlogList,
        };
    }, [filteredIssues, departments, stats.total]);

    const getResolvedDurationBreakdown = useCallback((issue) => {
        if (!issue || issue.status !== 'resolved') {
            return { deptMinutes: null, endToEndMinutes: null, wasTransferred: false };
        }
        const createdMs = issue.created_at ? new Date(issue.created_at).getTime() : NaN;
        const rawRes = issue.resolved_at || issue.solved_at || issue.updated_at;
        const resolvedMs = rawRes ? new Date(rawRes).getTime() : NaN;

        if (Number.isNaN(resolvedMs)) {
            return { deptMinutes: null, endToEndMinutes: null, wasTransferred: false };
        }

        const endToEndMinutes = !Number.isNaN(createdMs) && resolvedMs >= createdMs
            ? (resolvedMs - createdMs) / 60000
            : null;

        let lastTransferMs = NaN;
        if (Array.isArray(issue.transfer_history) && issue.transfer_history.length > 0) {
            for (let i = issue.transfer_history.length - 1; i >= 0; i -= 1) {
                const rawTr = issue.transfer_history[i]?.transferred_at;
                if (!rawTr) continue;
                const parsed = new Date(rawTr).getTime();
                if (!Number.isNaN(parsed)) {
                    lastTransferMs = parsed;
                    break;
                }
            }
        }

        const wasTransferred = !Number.isNaN(lastTransferMs)
            && lastTransferMs <= resolvedMs
            && (Number.isNaN(createdMs) || lastTransferMs >= createdMs);

        const deptMinutes = wasTransferred
            ? (resolvedMs - lastTransferMs) / 60000
            : endToEndMinutes;

        return { deptMinutes, endToEndMinutes, wasTransferred };
    }, []);

    const formatResolvedDurationLabel = useCallback((issue, prefix = '') => {
        const { deptMinutes, endToEndMinutes, wasTransferred } = getResolvedDurationBreakdown(issue);
        if (deptMinutes === null) return null;
        const pausedMins = Number(issue?.total_pending_minutes || 0);
        const pausedSuffix = pausedMins > 0
            ? ` • ${isEn ? 'Paused' : 'Pending'} ${formatDurationCompact(pausedMins, isEn)}`
            : '';
        if (wasTransferred && endToEndMinutes !== null) {
            return `Dept: ${formatDurationCompact(deptMinutes, isEn)} • Total: ${formatDurationCompact(endToEndMinutes, isEn)}${pausedSuffix}`;
        }
        const formatted = formatDurationCompact(deptMinutes, isEn);
        return (prefix ? `${prefix} ${formatted}` : formatted) + pausedSuffix;
    }, [getResolvedDurationBreakdown, isEn]);

    // Performa & Kecepatan Operasional (100% Akurat: MTTR adil pasca-transfer, Top Teknisi/Staf, Isu Aktif Terlama)
    const performanceMetrics = useMemo(() => {
        const resolvedWithDuration = [];
        const deptMttrMap = {};
        const resolverMap = {};
        const oldestActiveList = [];

        const extractWorkerNames = (issue) => {
            const rawList = [];
            if (Array.isArray(issue.final_workers) && issue.final_workers.length > 0) {
                rawList.push(...issue.final_workers);
            } else if (issue.resolved_by_name) {
                rawList.push(...String(issue.resolved_by_name).split(/[,&]/));
            } else if (Array.isArray(issue.active_workers) && issue.active_workers.length > 0) {
                rawList.push(...issue.active_workers);
            } else if (issue.claimed_by_name) {
                rawList.push(...String(issue.claimed_by_name).split(/[,&]/));
            }

            const seen = new Set();
            const cleaned = [];
            rawList.forEach((raw) => {
                const name = String(raw || '').trim();
                if (!name || name === '-' || name.toLowerCase() === 'null') return;
                const key = name.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    cleaned.push(name);
                }
            });
            return cleaned;
        };

        // Pass 1: Aggregate resolved tickets first so deptMttrMap and resolverMap are initialized before active/pending counts
        const pendingOrActiveIssues = [];
        filteredIssues.forEach((issue) => {
            const createdMs = issue.created_at ? new Date(issue.created_at).getTime() : NaN;
            const targetDepts = resolveTargetDepts(issue.target_departments);

            if (issue.status !== 'resolved') {
                pendingOrActiveIssues.push({ issue, createdMs, targetDepts });
                return;
            }

            const { deptMinutes, endToEndMinutes, wasTransferred } = getResolvedDurationBreakdown(issue);
            const durationMinutes = deptMinutes;

            if (durationMinutes !== null) {
                resolvedWithDuration.push({ issue, durationMinutes, endToEndMinutes, wasTransferred });
            }

            // Aggregate MTTR per target department
            targetDepts.forEach((deptName) => {
                if (!deptMttrMap[deptName]) {
                    deptMttrMap[deptName] = {
                        department: deptName,
                        totalMinutes: 0,
                        timedCount: 0,
                        minMinutes: Infinity,
                        maxMinutes: 0,
                        solvedCount: 0,
                        pendingCount: 0,
                        issues: [],
                    };
                }
                deptMttrMap[deptName].solvedCount += 1;
                deptMttrMap[deptName].issues.push(issue);
                const hadPendingHistory = Number(issue.total_pending_minutes || 0) > 0
                    || Boolean(issue.pending_reason)
                    || (Array.isArray(issue.progress_logs) && issue.progress_logs.some((l) => l?.type === 'pending'));
                if (hadPendingHistory) {
                    deptMttrMap[deptName].pendingCount += 1;
                }
                if (durationMinutes !== null) {
                    deptMttrMap[deptName].totalMinutes += durationMinutes;
                    deptMttrMap[deptName].timedCount += 1;
                    if (durationMinutes < deptMttrMap[deptName].minMinutes) {
                        deptMttrMap[deptName].minMinutes = durationMinutes;
                    }
                    if (durationMinutes > deptMttrMap[deptName].maxMinutes) {
                        deptMttrMap[deptName].maxMinutes = durationMinutes;
                    }
                }
            });

            // Aggregate Top Resolvers (Technicians / Staff)
            const workers = extractWorkerNames(issue);
            workers.forEach((workerName) => {
                const key = workerName.toLowerCase();
                if (!resolverMap[key]) {
                    resolverMap[key] = {
                        name: workerName,
                        shortName: workerName.length > 16 ? `${workerName.substring(0, 16)}...` : workerName,
                        resolvedCount: 0,
                        activeCount: 0,
                        totalMinutes: 0,
                        timedCount: 0,
                        issues: [],
                    };
                }
                resolverMap[key].resolvedCount += 1;
                resolverMap[key].issues.push(issue);
                if (durationMinutes !== null) {
                    resolverMap[key].totalMinutes += durationMinutes;
                    resolverMap[key].timedCount += 1;
                }
            });
        });

        // Pass 2: Aggregate active & pending issues without dropping counts regardless of sort order
        pendingOrActiveIssues.forEach(({ issue, createdMs, targetDepts }) => {
            if (!Number.isNaN(createdMs)) {
                const ageMinutes = Math.max(0, (nowMs - createdMs) / 60000);
                const timerBadge = getEtaBadgeInfo(issue, nowMs, isEn);
                const isOverdueEta = Boolean(
                    timerBadge && (timerBadge.state === 'owner_escalated' || timerBadge.state === 'group_escalated')
                );
                oldestActiveList.push({ issue, ageMinutes, isOverdueEta });
            }

            if (issue.status === 'pending') {
                targetDepts.forEach((deptName) => {
                    if (deptMttrMap[deptName]) {
                        deptMttrMap[deptName].pendingCount += 1;
                    }
                });
            }

            const activeWorkers = extractWorkerNames(issue);
            activeWorkers.forEach((workerName) => {
                const key = workerName.toLowerCase();
                if (resolverMap[key]) {
                    resolverMap[key].activeCount += 1;
                }
            });
        });

        // Sort resolved tickets by duration descending (slowest first for inspection)
        resolvedWithDuration.sort((a, b) => b.durationMinutes - a.durationMinutes);

        const resolvedTimedCount = resolvedWithDuration.length;
        const totalDurationMins = resolvedWithDuration.reduce((sum, item) => sum + item.durationMinutes, 0);
        const avgMttrMinutes = resolvedTimedCount > 0 ? totalDurationMins / resolvedTimedCount : null;
        const minMttrMinutes = resolvedTimedCount > 0 ? resolvedWithDuration[resolvedTimedCount - 1].durationMinutes : null;
        const maxMttrMinutes = resolvedTimedCount > 0 ? resolvedWithDuration[0].durationMinutes : null;

        // Build per-department MTTR array (Unified Option A thresholds: Fast <=3h, Medium 3-6h, Slow >6h)
        const mttrByDept = Object.values(deptMttrMap)
            .filter((d) => d.timedCount > 0)
            .map((d) => {
                const avgMins = d.totalMinutes / d.timedCount;
                const avgHours = Number((avgMins / 60).toFixed(1));
                let statusType = 'medium';
                let speedStatus = isEn ? 'Medium (3–6h)' : 'Sedang (3–6j)';
                if (avgHours <= 3) {
                    statusType = 'fast';
                    speedStatus = isEn ? 'Fast (≤3h)' : 'Cepat (≤3j)';
                } else if (avgHours > 6) {
                    if (d.pendingCount > 0) {
                        statusType = 'pending_delay';
                        speedStatus = isEn ? 'Slow · Pending Delay' : 'Lambat · Terkendala Pending';
                    } else {
                        statusType = 'slow';
                        speedStatus = isEn ? 'Slow (>6h)' : 'Lambat (>6j)';
                    }
                }
                const displayDept = formatDeptDisplay(d.department);
                return {
                    department: displayDept,
                    rawDepartment: d.department,
                    shortName: displayDept.length > 15 ? `${displayDept.substring(0, 15)}...` : displayDept,
                    avgHours,
                    avgMinutes: avgMins,
                    minMinutes: d.minMinutes === Infinity ? null : d.minMinutes,
                    maxMinutes: d.maxMinutes,
                    solvedCount: d.solvedCount,
                    pendingCount: d.pendingCount,
                    statusType,
                    speedStatus,
                    issues: d.issues,
                };
            })
            .sort((a, b) => b.avgHours - a.avgHours);

        // Build Top Resolver ranking
        const resolverList = Object.values(resolverMap)
            .filter((w) => w.resolvedCount > 0)
            .map((w) => ({
                ...w,
                avgMinutes: w.timedCount > 0 ? w.totalMinutes / w.timedCount : null,
            }))
            .sort((a, b) => {
                if (b.resolvedCount !== a.resolvedCount) return b.resolvedCount - a.resolvedCount;
                return (a.avgMinutes ?? Infinity) - (b.avgMinutes ?? Infinity);
            });

        // Sort oldest active issues descending (longest waiting first)
        oldestActiveList.sort((a, b) => b.ageMinutes - a.ageMinutes);
        const activeOver24hCount = oldestActiveList.filter((item) => item.ageMinutes >= 24 * 60).length;
        const activeOver3dCount = oldestActiveList.filter((item) => item.ageMinutes >= 3 * 24 * 60).length;
        const activeOver7dCount = oldestActiveList.filter((item) => item.ageMinutes >= 7 * 24 * 60).length;
        const activeOverdueEtaCount = oldestActiveList.filter((item) => item.isOverdueEta).length;

        return {
            resolvedWithDuration,
            resolvedTimedCount,
            avgMttrMinutes,
            minMttrMinutes,
            maxMttrMinutes,
            mttrByDept,
            resolverList,
            oldestActiveList,
            activeOver24hCount,
            activeOver3dCount,
            activeOver7dCount,
            activeOverdueEtaCount,
        };
    }, [filteredIssues, nowMs, isEn, getResolvedDurationBreakdown]);

    // Transfer & Handoff Insights (Total transfers, avg hold duration before handoff, top From -> To routes)
    const transferMetrics = useMemo(() => {
        const transferredIssues = [];
        let totalHandoffs = 0;
        let totalHeldMins = 0;
        let heldSampleCount = 0;
        const routeMap = {};

        filteredIssues.forEach((issue) => {
            const history = Array.isArray(issue.transfer_history) ? issue.transfer_history : [];
            if (history.length === 0) return;

            transferredIssues.push(issue);
            let prevAnchorMs = issue.created_at ? new Date(issue.created_at).getTime() : NaN;

            history.forEach((entry) => {
                if (!entry || typeof entry !== 'object') return;
                totalHandoffs += 1;

                let entryHeldMins = null;
                if (entry.held_minutes !== null && entry.held_minutes !== undefined && !Number.isNaN(Number(entry.held_minutes))) {
                    entryHeldMins = Math.max(0, Number(entry.held_minutes));
                } else if (entry.transferred_at) {
                    const trMs = new Date(entry.transferred_at).getTime();
                    if (!Number.isNaN(trMs) && !Number.isNaN(prevAnchorMs) && trMs >= prevAnchorMs) {
                        entryHeldMins = (trMs - prevAnchorMs) / 60000;
                    }
                    if (!Number.isNaN(trMs)) {
                        prevAnchorMs = trMs;
                    }
                }

                if (entryHeldMins !== null) {
                    totalHeldMins += entryHeldMins;
                    heldSampleCount += 1;
                }

                const fromRaw = String(entry.from_department || 'Umum').trim() || 'Umum';
                const toRaw = String(entry.to_department || 'Umum').trim() || 'Umum';
                const fromDisplay = formatDeptDisplay(fromRaw);
                const toDisplay = formatDeptDisplay(toRaw);
                const routeKey = `${fromDisplay} -> ${toDisplay}`;

                if (!routeMap[routeKey]) {
                    routeMap[routeKey] = {
                        routeKey,
                        fromDisplay,
                        toDisplay,
                        count: 0,
                        heldTotal: 0,
                        heldCount: 0,
                        issueMap: new Map(),
                    };
                }
                routeMap[routeKey].count += 1;
                if (entryHeldMins !== null) {
                    routeMap[routeKey].heldTotal += entryHeldMins;
                    routeMap[routeKey].heldCount += 1;
                }
                if (!routeMap[routeKey].issueMap.has(issue.id)) {
                    routeMap[routeKey].issueMap.set(issue.id, issue);
                }
            });
        });

        const topRoutes = Object.values(routeMap)
            .map((r) => ({
                routeKey: r.routeKey,
                fromDisplay: r.fromDisplay,
                toDisplay: r.toDisplay,
                count: r.count,
                avgHeldMinutes: r.heldCount > 0 ? r.heldTotal / r.heldCount : null,
                issues: Array.from(r.issueMap.values()),
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);

        return {
            transferredIssues,
            transferredCount: transferredIssues.length,
            transferRatePct: filteredIssues.length > 0 ? Number(((transferredIssues.length / filteredIssues.length) * 100).toFixed(1)) : 0,
            totalHandoffs,
            avgHeldMinutes: heldSampleCount > 0 ? totalHeldMins / heldSampleCount : null,
            topRoutes,
        };
    }, [filteredIssues]);

    // -------------------------------------------------------------
    // Executive Visual Charts Data
    // -------------------------------------------------------------
    // 1. Issue Volume Trend Data (Supports '6m' | '1y' | 'semester' | 'yearly')
    const trendChartData = useMemo(() => {
        const monthNamesId = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
        const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const attachUnresolved = (arr) => arr.map((row) => ({
            ...row,
            unresolved: Math.max(0, (row.total || 0) - (row.resolved || 0)),
        }));

        if (trendPeriodMode === 'yearly') {
            // Group by calendar year (WIB)
            const yearMap = {};
            (issues || []).forEach((issue) => {
                const parts = getWibDateParts(issue.created_at);
                if (!parts) return;
                const y = String(parts.year);
                if (!yearMap[y]) {
                    yearMap[y] = { name: y, fullName: isEn ? `Year ${y}` : `Tahun ${y}`, total: 0, resolved: 0 };
                }
                yearMap[y].total += 1;
                if (issue.status === 'resolved') {
                    yearMap[y].resolved += 1;
                }
            });
            const result = Object.values(yearMap).sort((a, b) => a.name.localeCompare(b.name));
            return attachUnresolved(result.length > 0 ? result : [{ name: '2026', total: 0, resolved: 0 }]);
        }

        if (trendPeriodMode === 'semester') {
            // Group by Semester: S1 (Jan - Jun) vs S2 (Jul - Des) in WIB
            const semMap = {};
            (issues || []).forEach((issue) => {
                const parts = getWibDateParts(issue.created_at);
                if (!parts) return;
                const y = parts.year;
                if (selectedYear !== 'all' && y !== parseInt(selectedYear, 10)) return;
                const m = parts.monthIndex;
                const semNum = m < 6 ? 1 : 2;
                const key = `${y}-S${semNum}`;
                if (!semMap[key]) {
                    const semLabel = semNum === 1
                        ? `S1 ${y} (Jan-Jun)`
                        : (isEn ? `S2 ${y} (Jul-Dec)` : `S2 ${y} (Jul-Des)`);
                    semMap[key] = {
                        key,
                        name: semLabel,
                        fullName: semLabel,
                        total: 0,
                        resolved: 0,
                    };
                }
                semMap[key].total += 1;
                if (issue.status === 'resolved') {
                    semMap[key].resolved += 1;
                }
            });
            const result = Object.values(semMap).sort((a, b) => a.key.localeCompare(b.key));
            return attachUnresolved(result.length > 0 ? result : [
                { name: 'S1 (Jan-Jun)', total: 0, resolved: 0 },
                { name: isEn ? 'S2 (Jul-Dec)' : 'S2 (Jul-Des)', total: 0, resolved: 0 },
            ]);
        }

        if (trendPeriodMode === '1y') {
            // 1 Year Full: 12 months (Jan s.d. Des) for selected year or latest year (WIB)
            let targetYear = selectedYear !== 'all' ? parseInt(selectedYear, 10) : 2026;
            if (selectedYear === 'all') {
                for (const issue of (issues || [])) {
                    const parts = getWibDateParts(issue.created_at);
                    if (parts) {
                        targetYear = Math.max(targetYear, parts.year);
                    }
                }
            }

            const yearMonths = [];
            for (let m = 0; m < 12; m++) {
                yearMonths.push({
                    monthIndex: m,
                    targetYear,
                    name: isEn ? monthNamesEn[m] : monthNamesId[m],
                    fullName: `${isEn ? monthNamesEn[m] : monthNamesId[m]} ${targetYear}`,
                    total: 0,
                    resolved: 0,
                });
            }

            (issues || []).forEach((issue) => {
                const parts = getWibDateParts(issue.created_at);
                if (!parts) return;
                if (parts.year === targetYear) {
                    const m = parts.monthIndex;
                    if (yearMonths[m]) {
                        yearMonths[m].total += 1;
                        if (issue.status === 'resolved') {
                            yearMonths[m].resolved += 1;
                        }
                    }
                }
            });

            return attachUnresolved(yearMonths);
        }

        // Default '6m': Last 6 active monthly entries (WIB)
        const map = {};
        (issues || []).forEach((issue) => {
            const parts = getWibDateParts(issue.created_at);
            if (!parts) return;
            const y = parts.year;
            if (selectedYear !== 'all' && y !== parseInt(selectedYear, 10)) return;
            const m = parts.monthIndex;
            const key = `${y}-${String(parts.month).padStart(2, '0')}`;
            if (!map[key]) {
                map[key] = {
                    key,
                    name: isEn ? monthNamesEn[m] : monthNamesId[m],
                    fullName: `${isEn ? monthNamesEn[m] : monthNamesId[m]} ${y}`,
                    total: 0,
                    resolved: 0,
                };
            }
            map[key].total += 1;
            if (issue.status === 'resolved') {
                map[key].resolved += 1;
            }
        });

        const sorted = Object.values(map).sort((a, b) => a.key.localeCompare(b.key));
        return attachUnresolved(sorted.length > 6 ? sorted.slice(-6) : sorted);
    }, [issues, trendPeriodMode, isEn, selectedYear]);

    // 2. Auto Progress Timer & Escalation Donut Data (4 Transparent Categories - Opsi A)
    const slaStatusSummary = useMemo(() => {
        const cleanList = stats.cleanResolvedList || [];
        const escalatedResolvedList = stats.escalatedResolvedList || [];
        const escalatedActiveList = stats.escalatedActiveList || [];
        const safeActiveList = stats.safeActiveList || [];

        const totalTracked = cleanList.length + escalatedResolvedList.length + escalatedActiveList.length + safeActiveList.length;

        const pct = (v) => (totalTracked > 0 ? Math.round((v / totalTracked) * 100) : 0);

        const rows = [
            {
                key: 'clean',
                name: isEn ? 'Resolved (Clean)' : 'Selesai Tepat Waktu (Bersih)',
                sublabel: isEn ? 'Solved without escalation' : 'Tuntas tanpa eskalasi',
                modalSubtitle: isEn ? 'Issues resolved on time without any escalation' : 'Tiket yang selesai tepat waktu tanpa pernah terkena eskalasi timer',
                value: cleanList.length,
                items: cleanList,
                pct: pct(cleanList.length),
                color: '#10b981',
                dotClass: 'bg-emerald-500',
                barClass: 'bg-emerald-500',
                textClass: isDark ? 'text-emerald-300' : 'text-emerald-700',
                accent: 'emerald',
            },
            {
                key: 'escalated_resolved',
                name: isEn ? 'Resolved (Escalated History)' : 'Selesai (Sempat Eskalasi)',
                sublabel: isEn ? 'Solved after timer escalation' : 'Tuntas setelah sempat eskalasi',
                modalSubtitle: isEn ? 'Issues that were resolved but had triggered supervisor (>1h) or owner (>3h) escalation' : 'Tiket yang sudah tuntas namun sempat melewati batas eskalasi (>1j / >3j)',
                value: escalatedResolvedList.length,
                items: escalatedResolvedList,
                pct: pct(escalatedResolvedList.length),
                color: '#f59e0b',
                dotClass: 'bg-amber-500',
                barClass: 'bg-amber-500',
                textClass: isDark ? 'text-amber-300' : 'text-amber-700',
                accent: 'amber',
            },
            {
                key: 'escalated_active',
                name: isEn ? 'Active Escalated (>1h / >3h)' : 'Aktif Kena Eskalasi (>1j / >3j)',
                sublabel: isEn ? 'Needs immediate attention' : 'Perlu respon & tindakan segera',
                modalSubtitle: isEn ? 'Active issues currently exceeding 1h or 3h limit without updates' : 'Tiket aktif yang saat ini sedang melewati batas timer 1 jam / 3 jam tanpa update',
                value: escalatedActiveList.length,
                items: escalatedActiveList,
                pct: pct(escalatedActiveList.length),
                color: '#f43f5e',
                dotClass: 'bg-rose-500',
                barClass: 'bg-rose-500',
                textClass: isDark ? 'text-rose-300' : 'text-rose-700',
                accent: 'rose',
            },
            {
                key: 'safe_active',
                name: isEn ? 'Active / Paused (Safe)' : 'Aktif / Dijeda (Aman)',
                sublabel: isEn ? 'Within safe timer window' : 'Masih dalam batas aman / pending',
                modalSubtitle: isEn ? 'Active issues in progress within safe time window or paused for spare parts' : 'Tiket aktif yang berjalan normal dalam batas waktu aman atau dijeda sparepart',
                value: safeActiveList.length,
                items: safeActiveList,
                pct: pct(safeActiveList.length),
                color: '#0284c7',
                dotClass: 'bg-sky-500',
                barClass: 'bg-sky-500',
                textClass: isDark ? 'text-sky-300' : 'text-sky-700',
                accent: 'sky',
            },
        ];

        const slices = rows.filter((d) => d.value > 0);
        return {
            totalTracked,
            rows,
            slices: slices.length > 0 ? slices : [{ name: isEn ? 'No Data' : 'Belum Ada', value: 1, color: '#94a3b8', key: 'empty' }],
        };
    }, [stats, isEn, isDark]);

    const slaDonutData = slaStatusSummary.slices;

    // 3. Department Workload Data (Stacked Bar: Resolved vs Active — highest workload at TOP)
    // Supports Top N / All limit, custom multi-department selection, and optional 0-issue departments
    const deptWorkloadFilteredItems = useMemo(() => {
        if (Array.isArray(deptChartSelectedDepts)) {
            const selectedSet = new Set(deptChartSelectedDepts);
            return (deptMetrics.allTargetList || []).filter((d) => selectedSet.has(d.name));
        }
        const sourceList = deptChartIncludeZero
            ? (deptMetrics.allTargetList || [])
            : (deptMetrics.targetList || []);
        if (deptChartLimit === 'all') {
            return sourceList;
        }
        const limitNum = parseInt(deptChartLimit, 10) || 6;
        return sourceList.slice(0, limitNum);
    }, [deptMetrics.allTargetList, deptMetrics.targetList, deptChartSelectedDepts, deptChartIncludeZero, deptChartLimit]);

    const deptWorkloadChartData = useMemo(() => {
        return deptWorkloadFilteredItems.map((d) => ({
            rawName: d.name,
            name: formatDeptDisplay(d.name),
            resolved: d.resolved,
            active: d.active,
            open: d.open || 0,
            inProgress: d.inProgress || 0,
            pending: d.pending || 0,
            total: d.total,
            issues: d.issues || [],
        }));
    }, [deptWorkloadFilteredItems, isEn]);

    const deptWorkloadActiveNamesSet = useMemo(
        () => new Set(deptWorkloadFilteredItems.map((d) => d.name)),
        [deptWorkloadFilteredItems]
    );

    const deptChecklistOptions = useMemo(() => {
        const all = deptMetrics.allTargetList || [];
        if (deptChartIncludeZero) return all;
        return all.filter((d) => d.total > 0 || deptWorkloadActiveNamesSet.has(d.name));
    }, [deptMetrics.allTargetList, deptChartIncludeZero, deptWorkloadActiveNamesSet]);

    const zeroIssueDeptCount = useMemo(
        () => (deptMetrics.allTargetList || []).filter((d) => d.total === 0).length,
        [deptMetrics.allTargetList]
    );

    const deptWorkloadChartHeight = useMemo(
        () => Math.max(240, deptWorkloadChartData.length * 38 + 56),
        [deptWorkloadChartData.length]
    );

    const handleToggleDeptChartItem = useCallback((deptName) => {
        setDeptChartSelectedDepts((prev) => {
            const baseList = Array.isArray(prev)
                ? prev
                : deptWorkloadFilteredItems.map((d) => d.name);
            if (baseList.includes(deptName)) {
                return baseList.filter((name) => name !== deptName);
            }
            return [...baseList, deptName];
        });
    }, [deptWorkloadFilteredItems]);

    const handleSelectAllDeptChart = useCallback(() => {
        const pool = deptChartIncludeZero
            ? (deptMetrics.allTargetList || [])
            : (deptMetrics.targetList || []);
        setDeptChartSelectedDepts(pool.map((d) => d.name));
    }, [deptChartIncludeZero, deptMetrics.allTargetList, deptMetrics.targetList]);

    const handleResetDeptChart = useCallback(() => {
        setDeptChartSelectedDepts(null);
        setDeptChartLimit('6');
        setDeptChartIncludeZero(false);
    }, []);

    // 4. Chart 4 Data: MTTR per Department & Top Resolvers (Technicians / Staff)
    const mttrChartData = useMemo(() => {
        return (performanceMetrics.mttrByDept || []).slice(0, 6);
    }, [performanceMetrics.mttrByDept]);

    const topWorkersChartData = useMemo(() => {
        return (performanceMetrics.resolverList || []).slice(0, 6);
    }, [performanceMetrics.resolverList]);

    const timeLabels = useMemo(() => {
        const base = isEn
            ? {
                  all: 'All Months (All Tabs)',
                  today: 'Today',
                  '7d': 'Last 7 Days',
                  '30d': 'Last 30 Days',
                  month_1: 'January',
                  month_2: 'February',
                  month_3: 'March',
                  month_4: 'April',
                  month_5: 'May',
                  month_6: 'June',
                  month_7: 'July',
                  month_8: 'August',
                  month_9: 'September',
                  month_10: 'October',
                  month_11: 'November',
                  month_12: 'December',
              }
            : {
                  all: 'Semua Bulan (Semua Tab)',
                  today: 'Hari Ini',
                  '7d': '7 Hari Terakhir',
                  '30d': '30 Hari Terakhir',
                  month_1: 'Bulan Januari',
                  month_2: 'Bulan Februari',
                  month_3: 'Bulan Maret',
                  month_4: 'Bulan April',
                  month_5: 'Bulan Mei',
                  month_6: 'Bulan Juni',
                  month_7: 'Bulan Juli',
                  month_8: 'Bulan Agustus',
                  month_9: 'Bulan September',
                  month_10: 'Bulan Oktober',
                  month_11: 'Bulan November',
                  month_12: 'Bulan Desember',
              };

        const yearLabel = selectedYear === 'all'
            ? (isEn ? 'All Years' : 'Semua Tahun')
            : (isEn ? `Year ${selectedYear}` : `Tahun ${selectedYear}`);

        const result = {};
        for (const [k, v] of Object.entries(base)) {
            result[k] = `${yearLabel} • ${v}`;
        }
        return result;
    }, [isEn, selectedYear]);

    // Handle Download PDF: Open official landscape export modal with interactive preview
    const handleDownloadPdf = () => {
        if (!canExportReports) return;
        setIsExportPdfModalOpen(true);
    };

    // Open SLA / Progress Timer Modal (4 Transparent Categories - Opsi A)
    const handleOpenSlaModal = (row) => {
        if (!row || !row.items || row.items.length === 0) return;
        setSelectedPerfModal({
            title: row.name,
            subtitle: `${row.value} ${isEn ? 'tickets' : 'tiket'} (${row.pct}%) • ${row.modalSubtitle || row.sublabel}`,
            accent: row.accent || 'sky',
            items: row.items.map((iss) => {
                const timerBadge = getEtaBadgeInfo(iss, nowMs, isEn);
                const durationLabel = iss.status === 'resolved'
                    ? (timerBadge?.primaryLabel || (iss.resolved_at && iss.created_at ? formatDurationCompact(Math.max(0, new Date(iss.resolved_at).getTime() - new Date(iss.created_at).getTime()) / 60000, isEn) : null))
                    : (timerBadge?.statusLabel || timerBadge?.primaryLabel || null);
                return { issue: iss, durationLabel };
            }),
        });
    };

    // Open Monthly Trend Modal (Shows all tickets in selected month / period using exact WIB calendar & targetYear)
    const handleOpenMonthModal = (entry) => {
        if (!entry) return;
        const targetIssues = (issues || []).filter((iss) => {
            const parts = getWibDateParts(iss.created_at);
            if (!parts) return false;
            const y = parts.year;
            const m = parts.monthIndex;
            if (entry.monthIndex !== undefined) {
                const requiredYear = entry.targetYear !== undefined
                    ? entry.targetYear
                    : (selectedYear !== 'all' ? parseInt(selectedYear, 10) : null);
                if (requiredYear !== null && y !== requiredYear) return false;
                return m === entry.monthIndex;
            }
            if (entry.key && entry.key.includes('-S')) {
                const semNum = m < 6 ? 1 : 2;
                return `${y}-S${semNum}` === entry.key;
            }
            if (entry.key && entry.key.includes('-')) {
                const k = `${y}-${String(parts.month).padStart(2, '0')}`;
                return k === entry.key;
            }
            return String(y) === String(entry.name);
        });

        if (targetIssues.length === 0) return;

        const resolvedCount = targetIssues.filter((iss) => iss.status === 'resolved').length;
        const unresolvedCount = targetIssues.length - resolvedCount;

        setSelectedPerfModal({
            title: `${isEn ? 'Period Tickets' : 'Isu Periode'}: ${entry.fullName || entry.name}`,
            subtitle: `${targetIssues.length} ${isEn ? 'tickets' : 'tiket'} • ${resolvedCount} ${isEn ? 'resolved' : 'selesai'}, ${unresolvedCount} ${isEn ? 'unresolved' : 'belum selesai'}`,
            accent: unresolvedCount > 0 ? 'amber' : 'emerald',
            items: targetIssues.map((iss) => {
                const timerBadge = getEtaBadgeInfo(iss, nowMs, isEn);
                const durationLabel = iss.status === 'resolved'
                    ? (iss.resolved_at && iss.created_at ? formatDurationCompact(Math.max(0, new Date(iss.resolved_at).getTime() - new Date(iss.created_at).getTime()) / 60000, isEn) : null)
                    : (timerBadge?.statusLabel || timerBadge?.primaryLabel || null);
                return { issue: iss, durationLabel };
            }),
        });
    };

    const handleOpenDeptWorkloadModal = (row) => {
        if (!row || !row.issues || row.issues.length === 0) return;
        setSelectedPerfModal({
            title: `${isEn ? 'Department Tickets' : 'Tiket Departemen'}: ${row.name}`,
            subtitle: `${row.total} ${isEn ? 'tickets' : 'tiket'} • ${row.resolved} ${isEn ? 'resolved' : 'selesai'}, ${row.active} ${isEn ? 'active' : 'aktif'}`,
            accent: row.active > 0 ? 'amber' : 'emerald',
            items: row.issues.map((iss) => {
                const timerBadge = getEtaBadgeInfo(iss, nowMs, isEn);
                const durationLabel = iss.status === 'resolved'
                    ? (iss.resolved_at && iss.created_at ? formatDurationCompact(Math.max(0, new Date(iss.resolved_at).getTime() - new Date(iss.created_at).getTime()) / 60000, isEn) : null)
                    : (timerBadge?.statusLabel || timerBadge?.primaryLabel || null);
                return { issue: iss, durationLabel };
            }),
        });
    };

    const handleOpenMttrDeptModal = (entry) => {
        if (!entry || !entry.issues || entry.issues.length === 0) return;
        setSelectedPerfModal({
            title: `${isEn ? 'Resolved Tickets:' : 'Tiket Selesai:'} ${entry.department}`,
            subtitle: `${isEn ? 'Avg. Dept MTTR' : 'Rata-rata MTTR Dept'}: ${formatDurationCompact(entry.avgMinutes, isEn)} (${entry.solvedCount} ${isEn ? 'tickets' : 'tiket'})`,
            accent: 'sky',
            items: entry.issues.map((iss) => ({
                issue: iss,
                durationLabel: formatResolvedDurationLabel(iss),
            })),
        });
    };

    const handleOpenTopWorkerModal = (entry) => {
        if (!entry || !entry.issues || entry.issues.length === 0) return;
        setSelectedPerfModal({
            title: isEn ? `Resolved by ${entry.name}` : `Tiket Diselesaikan: ${entry.name}`,
            subtitle: `${entry.resolvedCount} ${isEn ? 'tickets resolved' : 'tiket selesai'}${entry.avgMinutes !== null ? ` • Avg ${formatDurationCompact(entry.avgMinutes, isEn)}` : ''}`,
            accent: 'emerald',
            items: entry.issues.map((iss) => ({
                issue: iss,
                durationLabel: formatResolvedDurationLabel(iss),
            })),
        });
    };

    const handleOpenTransferInsightsModal = (title, subtitle, issuesList) => {
        if (!issuesList || issuesList.length === 0) return;
        setSelectedPerfModal({
            title,
            subtitle,
            accent: 'indigo',
            items: issuesList.map((iss) => {
                const hist = Array.isArray(iss.transfer_history) ? iss.transfer_history : [];
                const lastTr = hist.length > 0 ? hist[hist.length - 1] : null;
                const heldTxt = lastTr && lastTr.held_minutes !== null && lastTr.held_minutes !== undefined
                    ? `${isEn ? 'Held' : 'Ditahan'} ${formatDurationCompact(lastTr.held_minutes, isEn)}`
                    : null;
                const hopTxt = hist.length > 1 ? `${hist.length}x` : null;
                const label = [hopTxt, heldTxt].filter(Boolean).join(' • ') || (lastTr ? `${formatDeptDisplay(lastTr.from_department)} ➔ ${formatDeptDisplay(lastTr.to_department)}` : null);
                return {
                    issue: iss,
                    durationLabel: label,
                };
            }),
        });
    };

    const getTopDeptForItems = useCallback((items) => {
        if (!items || items.length === 0) return null;
        const counts = {};
        items.forEach((iss) => {
            resolveTargetDepts(iss.target_departments).forEach((d) => {
                counts[d] = (counts[d] || 0) + 1;
            });
        });
        let bestName = null;
        let bestCount = 0;
        Object.entries(counts).forEach(([name, count]) => {
            if (count > bestCount) {
                bestName = name;
                bestCount = count;
            }
        });
        return bestName ? { name: formatDeptDisplay(bestName), count: bestCount } : null;
    }, [isEn]);

    return (
        <div className="space-y-6 animate-in fade-in pb-16">
            {/* SAFE HOLDING WARNING BANNER (ADMIN ONLY) */}
            {isAdmin && Object.keys(unconnectedYearAlerts).length > 0 && (
                <div className="border border-amber-500/40 rounded-2xl p-4 bg-amber-500/10 backdrop-blur-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-200">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-5 h-5 text-amber-400" />
                        </div>
                        <div>
                            <p className="font-bold text-sm text-amber-300">
                                {isEn ? 'Google Spreadsheet Not Connected for New Year' : 'Spreadsheet Belum Terhubung untuk Tahun Baru'}
                            </p>
                            <p className="text-amber-200/80 text-xs mt-0.5">
                                {Object.entries(unconnectedYearAlerts).map(([yr, count]) => (
                                    isEn 
                                        ? `Year ${yr}: ${count} ticket(s) safely held in database awaiting connection.` 
                                        : `Tahun ${yr}: ${count} tiket aman tertahan di database menunggu spreadsheet dihubungkan.`
                                )).join(' ')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            const firstYr = Object.keys(unconnectedYearAlerts)[0];
                            if (firstYr) setNewSheetYear(firstYr);
                            setIsSpreadsheetModalOpen(true);
                            setSheetConnectMessage(null);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs shrink-0 transition-colors duration-150 flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                        <Settings className="w-4 h-4" />
                        <span>{isEn ? 'Connect Year Sheet' : 'Hubungkan Sheet Sekarang'}</span>
                    </button>
                </div>
            )}

            {/* ========================================================= */}
            {/* 1. TOP CONTROL BAR (TIME FILTER + QUICK ACTIONS)           */}
            {/* ========================================================= */}
            <div className="border rounded-2xl p-3 sm:p-4 transition-colors duration-150 liquid-glass-card">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Filter Controls (Year Filter + Time / Month Filter) */}
                    <div className="grid grid-cols-2 gap-2.5 lg:flex lg:items-center lg:gap-3 lg:flex-wrap">
                        {/* 1. Global Year Filter Dropdown */}
                        <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-1.5 min-w-0">
                            <label
                                htmlFor="analytics-year-filter"
                                className={`text-[11px] lg:text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}
                            >
                                <Calendar className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                <span>{isEn ? 'Year' : 'Tahun'}</span>
                                <span className="hidden lg:inline">:</span>
                            </label>
                            <select
                                id="analytics-year-filter"
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(e.target.value)}
                                className={`w-full lg:w-auto text-xs font-semibold rounded-xl pl-3 pr-9 py-2 border shadow-sm cursor-pointer transition-colors duration-150 focus:ring-1 focus:ring-emerald-500 truncate liquid-glass-control ${
                                    isDark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
                                }`}
                                title={isEn ? 'Filter by Operating Year' : 'Filter berdasarkan Tahun Operasional'}
                            >
                                <option value="all">{isEn ? 'All Years' : 'Semua Tahun'}</option>
                                {availableYears.map((yr) => (
                                    <option key={yr} value={String(yr)}>
                                        {yr === 2026
                                            ? `${isEn ? 'Year' : 'Tahun'} ${yr} (${isEn ? 'Live' : 'Aktif'})`
                                            : `${isEn ? 'Year' : 'Tahun'} ${yr}`}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* 2. Time Filter Dropdown */}
                        <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:gap-1.5 min-w-0">
                            <label
                                htmlFor="analytics-period-filter"
                                className={`text-[11px] lg:text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}
                            >
                                <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                <span>{isEn ? 'Period' : 'Periode'}</span>
                                <span className="hidden lg:inline">:</span>
                            </label>
                            <select
                                id="analytics-period-filter"
                                value={timeRange}
                                onChange={(e) => setTimeRange(e.target.value)}
                                className={`w-full lg:w-auto text-xs font-semibold rounded-xl pl-3 pr-9 py-2 border shadow-sm cursor-pointer transition-colors duration-150 focus:ring-1 focus:ring-emerald-500 truncate liquid-glass-control ${
                                    isDark ? 'bg-slate-800 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
                                }`}
                            >
                                <option value="all">{isEn ? 'All Months (All Tabs)' : 'Semua Bulan (Semua Tab)'}</option>
                                <option value="today">{isEn ? 'Today' : 'Hari Ini'}</option>
                                <option value="7d">{isEn ? 'Last 7 Days' : '7 Hari Terakhir'}</option>
                                <option value="30d">{isEn ? 'Last 30 Days' : '30 Hari Terakhir'}</option>
                                <optgroup label={isEn ? 'Monthly Filter' : 'Filter Bulanan'}>
                                    <option value="month_1">{isEn ? 'Month 01 - January' : 'Bulan 01 - Januari'}</option>
                                    <option value="month_2">{isEn ? 'Month 02 - February' : 'Bulan 02 - Februari'}</option>
                                    <option value="month_3">{isEn ? 'Month 03 - March' : 'Bulan 03 - Maret'}</option>
                                    <option value="month_4">{isEn ? 'Month 04 - April' : 'Bulan 04 - April'}</option>
                                    <option value="month_5">{isEn ? 'Month 05 - May' : 'Bulan 05 - Mei'}</option>
                                    <option value="month_6">{isEn ? 'Month 06 - June' : 'Bulan 06 - Juni'}</option>
                                    <option value="month_7">{isEn ? 'Month 07 - July' : 'Bulan 07 - Juli'}</option>
                                    <option value="month_8">{isEn ? 'Month 08 - August' : 'Bulan 08 - Agustus'}</option>
                                    <option value="month_9">{isEn ? 'Month 09 - September' : 'Bulan 09 - September'}</option>
                                    <option value="month_10">{isEn ? 'Month 10 - October' : 'Bulan 10 - Oktober'}</option>
                                    <option value="month_11">{isEn ? 'Month 11 - November' : 'Bulan 11 - November'}</option>
                                    <option value="month_12">{isEn ? 'Month 12 - December' : 'Bulan 12 - Desember'}</option>
                                </optgroup>
                            </select>
                        </div>
                    </div>

                    {/* Quick Actions Bar: Ke Sheet Utama, Kelola Sheet (Hanya Admin) & Download PDF */}
                    {(isAdmin || canExportReports) && (
                        <div className="grid grid-cols-2 gap-2 lg:flex lg:items-center lg:gap-2 lg:flex-wrap lg:justify-end">
                            {isAdmin && (
                                <>
                                    {/* Tombol Ke Sheet Utama (Dinamis per Tab Bulan & Tahun - Khusus Admin) */}
                                    {dynamicSheetUrl && (
                                        <a
                                            href={dynamicSheetUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="col-span-2 lg:col-span-1 w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 lg:py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors duration-150 cursor-pointer group"
                                            title={
                                                isEn
                                                    ? `Open Google Sheet: ${activeMonthDisplayName} Tab (${selectedYear !== 'all' ? selectedYear : '2026'})`
                                                    : `Buka Google Sheet: Tab ${activeMonthName} (${selectedYear !== 'all' ? selectedYear : '2026'})`
                                            }
                                        >
                                            <FileSpreadsheet className="w-4 h-4 shrink-0 text-white" />
                                            <span className="text-white truncate">
                                                {isEn
                                                    ? `Open Sheet (${activeMonthDisplayName}${selectedYear !== 'all' ? ` '${String(selectedYear).slice(-2)}` : ''})`
                                                    : `Ke Sheet (${activeMonthName}${selectedYear !== 'all' ? ` '${String(selectedYear).slice(-2)}` : ''})`}
                                            </span>
                                            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-90 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform text-white" />
                                        </a>
                                    )}

                                    {/* Tombol Kelola Sheet Tahunan (Khusus Admin) */}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsSpreadsheetModalOpen(true);
                                            setSheetConnectMessage(null);
                                        }}
                                        className={`w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 lg:px-3.5 lg:py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors duration-150 cursor-pointer ${
                                            isDark 
                                                ? 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border-slate-700' 
                                                : 'bg-white hover:bg-slate-50 text-emerald-700 border-slate-300'
                                        }`}
                                        title={isEn ? 'Manage Yearly Google Spreadsheets' : 'Kelola Google Spreadsheet Tahunan'}
                                    >
                                        <Settings className="w-4 h-4 shrink-0" />
                                        <span className="truncate">{isEn ? 'Manage Sheets' : 'Kelola Sheet'}</span>
                                    </button>

                                    {/* Tombol Tarik Edit Aman dari Sheet Isu (Khusus Admin - Opsi 1) */}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setPullSheetYear(
                                                selectedYear !== 'all'
                                                    ? Number(selectedYear)
                                                    : new Date().getFullYear()
                                            )
                                        }
                                        className={`w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 lg:px-3.5 lg:py-2 rounded-xl text-xs font-semibold border shadow-sm transition-colors duration-150 cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                                                : 'bg-white hover:bg-sky-50 text-sky-700 border-sky-200'
                                        }`}
                                        title={
                                            isEn
                                                ? 'Preview and pull safe text edits from Issues Google Sheet'
                                                : 'Pratinjau & tarik perubahan teks aman dari Google Sheet Isu'
                                        }
                                    >
                                        <DownloadCloud className="w-4 h-4 shrink-0" />
                                        <span className="truncate">{isEn ? 'Pull Sheet Edits' : 'Tarik Edit Sheet'}</span>
                                    </button>
                                </>
                            )}

                            {/* Tombol Download PDF (Tersedia jika punya izin ekspor laporan) */}
                            {canExportReports && (
                                <button
                                    type="button"
                                    onClick={handleDownloadPdf}
                                    className={`${isAdmin ? '' : 'col-span-2 lg:col-span-1'} w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 lg:px-3.5 lg:py-2 rounded-xl text-xs font-semibold shadow-sm transition-colors duration-150 cursor-pointer ${
                                        isDark
                                            ? 'bg-zinc-100 hover:bg-white text-zinc-950'
                                            : 'bg-zinc-900 hover:bg-zinc-800 text-white keep-white'
                                    }`}
                                    title={isEn ? 'Open Official Telunas Landscape PDF Export (Classic Report with Preview)' : 'Buka Ekspor PDF Resmi Telunas (Format Klasik Landscape & Pratinjau)'}
                                >
                                    <Download className="w-4 h-4 shrink-0" />
                                    <span className="truncate">Download PDF</span>
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* ========================================================= */}
            {/* 2. CORE KPI METRICS 4-GRID BAR                            */}
            {/* ========================================================= */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                {/* KPI 1: Total Tiket */}
                <div className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border shadow-sm relative overflow-hidden transition-colors duration-150 flex flex-col justify-between liquid-glass-card ${
                    isDark ? 'border-slate-700/80' : 'border-slate-200'
                }`}>
                    <div>
                        <div className="flex items-center justify-between gap-1.5">
                            <span className={`text-[11px] sm:text-xs font-semibold leading-tight inline-flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                <Layers className="w-3.5 h-3.5 opacity-60 shrink-0" />
                                <span>
                                    {isEn ? 'Total Tickets' : 'Total Tiket'}
                                    <span className="hidden sm:inline">{isEn ? ' Incoming' : ' Masuk'}</span>
                                </span>
                            </span>
                        </div>
                        <div className="mt-2 sm:mt-2.5 flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                            <span className={`text-2xl sm:text-[32px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {stats.total}
                            </span>
                            <span className={`text-[9.5px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border ${
                                isDark ? 'bg-emerald-950/50 border-emerald-800/50 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            }`}>
                                {stats.resolutionRate}% {isEn ? 'Done' : 'Selesai'}
                            </span>
                            {stats.evaluatedSlaCount > 0 && (
                                <span className={`text-[9px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border ${
                                    stats.onTimeRate >= 80
                                        ? (isDark ? 'bg-sky-950/50 border-sky-800/50 text-sky-300' : 'bg-sky-50 border-sky-200 text-sky-800')
                                        : (isDark ? 'bg-amber-950/50 border-amber-800/50 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-800')
                                }`}>
                                    {stats.onTimeRate}% {isEn ? 'Clean' : 'Tanpa Eskalasi'}
                                </span>
                            )}
                        </div>
                        <div className={`mt-2.5 h-[3px] w-full rounded-full overflow-hidden ${isDark ? 'bg-white/[0.08]' : 'bg-black/[0.06]'}`}>
                            <div
                                className="h-full bg-emerald-500 rounded-full transition-[width] duration-300"
                                style={{ width: `${Math.min(100, Math.max(0, Number(stats.resolutionRate) || 0))}%` }}
                            />
                        </div>
                    </div>
                    <p className={`text-[10px] sm:text-[11px] mt-2 leading-snug tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <span className="sm:hidden">
                            {isEn ? `${stats.resolved}/${stats.total} resolved` : `${stats.resolved}/${stats.total} tiket selesai`}
                        </span>
                        <span className="hidden sm:inline">
                            {isEn
                                ? `${stats.resolved} of ${stats.total} tickets resolved by the field team`
                                : `${stats.resolved} dari ${stats.total} tiket telah dituntaskan tim lapangan`}
                        </span>
                    </p>
                </div>

                {/* KPI 2: Tiket Belum Selesai */}
                {(() => {
                    const canOpenActiveModal = performanceMetrics.oldestActiveList.length > 0;
                    const openActiveTicketsModal = (initialFilter = 'all') => {
                        if (!canOpenActiveModal) return;
                        setPerfModalAgeFilter(initialFilter);
                        setSelectedPerfModal({
                            title: isEn ? 'Unresolved Active Issues' : 'Daftar Tiket Belum Selesai',
                            subtitle: isEn
                                ? `${performanceMetrics.oldestActiveList.length} unresolved tickets • ${performanceMetrics.activeOverdueEtaCount} no update >1h • ${performanceMetrics.activeOver7dCount} waiting > 7 days`
                                : `${performanceMetrics.oldestActiveList.length} tiket belum selesai • ${performanceMetrics.activeOverdueEtaCount} tanpa update >1 jam • ${performanceMetrics.activeOver7dCount} tunggu > 7 hari`,
                            accent: 'rose',
                            enableAgeFilters: true,
                            items: performanceMetrics.oldestActiveList.map((o) => ({
                                issue: o.issue,
                                ageMinutes: o.ageMinutes,
                                isOverdueEta: o.isOverdueEta,
                                durationLabel: `${isEn ? 'Waiting' : 'Menunggu'} ${formatDurationCompact(o.ageMinutes, isEn)}`,
                            })),
                        });
                    };

                    return (
                        <div
                            onClick={() => openActiveTicketsModal('all')}
                            role={canOpenActiveModal ? 'button' : undefined}
                            tabIndex={canOpenActiveModal ? 0 : undefined}
                            onKeyDown={(e) => {
                                if (canOpenActiveModal && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    openActiveTicketsModal('all');
                                }
                            }}
                            title={
                                canOpenActiveModal
                                    ? (isEn ? 'Click to view all unresolved tickets' : 'Klik untuk melihat seluruh tiket yang belum selesai')
                                    : undefined
                            }
                            className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border shadow-sm relative overflow-hidden transition-colors duration-150 flex flex-col justify-between liquid-glass-card ${
                                isDark
                                    ? `border-slate-700/80 ${canOpenActiveModal ? 'hover:border-rose-500/50 cursor-pointer' : ''}`
                                    : `border-slate-200 ${canOpenActiveModal ? 'hover:border-rose-400 cursor-pointer' : ''}`
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between gap-1.5">
                                    <span className={`text-[11px] sm:text-xs font-semibold leading-tight inline-flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <Clock className="w-3.5 h-3.5 opacity-60 shrink-0" />
                                        <span>{isEn ? 'Unresolved' : 'Belum Selesai'}</span>
                                    </span>
                                </div>
                                <div className="mt-2 sm:mt-2.5 flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                                    <span className={`text-2xl sm:text-[32px] font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>
                                        {stats.activeCount}
                                    </span>
                                    <span
                                        title={
                                            isEn
                                                ? `${stats.activeCount} of ${stats.total} total tickets in this period are still unresolved (${stats.activeRatio}%).`
                                                : `${stats.activeCount} dari ${stats.total} total tiket pada periode ini belum selesai (${stats.activeRatio}%).`
                                        }
                                        className={`text-[9.5px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border ${
                                            isDark ? 'bg-rose-950/50 border-rose-800/50 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-800'
                                        }`}
                                    >
                                        {stats.activeRatio}%<span className="hidden sm:inline"> {isEn ? 'of total' : 'dari total'}</span>
                                    </span>
                                    {stats.overdueActiveCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                openActiveTicketsModal('overdue_eta');
                                            }}
                                            title={
                                                isEn
                                                    ? `${stats.overdueActiveCount} active tickets have no progress update for >1 hour (escalated to Supervisor) or >3 hours (escalated to Owner). Click to inspect.`
                                                    : `${stats.overdueActiveCount} tiket aktif belum mendapat update progres >1 jam (eskalasi Supervisor) atau >3 jam (eskalasi Owner). Klik untuk lihat daftarnya.`
                                            }
                                            className={`text-[9px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border transition-colors cursor-pointer ${
                                                isDark
                                                    ? 'bg-rose-950/80 border-rose-600/60 text-rose-200 hover:bg-rose-900'
                                                    : 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                                            }`}
                                        >
                                            {stats.overdueActiveCount} <span className="sm:hidden">{isEn ? '>1h' : '>1 jam'}</span><span className="hidden sm:inline">{isEn ? 'no update >1h' : 'tanpa update >1 jam'}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                            <p className={`text-[10px] sm:text-[11px] mt-2 flex items-center justify-between gap-1.5 flex-wrap leading-snug tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                <span>
                                    <span className="sm:hidden">
                                        O:<strong className={isDark ? 'text-rose-400' : 'text-rose-600'}>{stats.openCount}</strong> · P:<strong className={isDark ? 'text-sky-400' : 'text-sky-600'}>{stats.inProgressCount}</strong> · T:<strong className={isDark ? 'text-amber-400' : 'text-amber-600'}>{stats.pendingCount}</strong>
                                    </span>
                                    <span className="hidden sm:inline">
                                        Open: <strong className={isDark ? 'text-rose-400' : 'text-rose-600'}>{stats.openCount}</strong> • Progress: <strong className={isDark ? 'text-sky-400' : 'text-sky-600'}>{stats.inProgressCount}</strong> • Pending: <strong className={isDark ? 'text-amber-400' : 'text-amber-600'}>{stats.pendingCount}</strong>
                                    </span>
                                </span>
                                {canOpenActiveModal && (
                                    <span className={`text-[9.5px] sm:text-[10px] font-semibold ${isDark ? 'text-rose-400/80' : 'text-rose-600/80'}`}>
                                        {isEn ? 'Details' : 'Rincian'}
                                    </span>
                                )}
                            </p>
                        </div>
                    );
                })()}

                {/* KPI 3: Departemen Terbanyak (Customizable 3 Modes Inside Card) */}
                {(() => {
                    let topDept = null;
                    let rank2 = null;
                    let rank3 = null;
                    let badgeText = '';
                    let badgeStyle = '';
                    let bigValue = '';
                    let subInfo = '';

                    if (deptMode === 'target_issues') {
                        topDept = deptMetrics.targetList[0];
                        rank2 = deptMetrics.targetList[1];
                        rank3 = deptMetrics.targetList[2];
                        bigValue = topDept ? `${topDept.total} ${isEn ? 'Issues' : 'Isu'}` : (isEn ? '0 Issues' : '0 Isu');
                        badgeText = topDept ? `${topDept.pct}% ${isEn ? 'of total' : 'dari total'}` : '0%';
                        badgeStyle = isDark ? 'bg-sky-950/80 border-sky-800/60 text-sky-300' : 'bg-sky-100 border-sky-300 text-sky-800';
                        subInfo = (rank2 || rank3)
                            ? `#2 ${rank2?.name ? formatDeptDisplay(rank2.name) : '-'}: ${rank2?.total || 0} • #3 ${rank3?.name ? formatDeptDisplay(rank3.name) : '-'}: ${rank3?.total || 0}`
                            : (isEn ? 'Highest issue workload' : 'Beban tugas laporan tertinggi');
                    } else if (deptMode === 'reporters') {
                        topDept = deptMetrics.reporterList[0];
                        rank2 = deptMetrics.reporterList[1];
                        rank3 = deptMetrics.reporterList[2];
                        bigValue = topDept ? `${topDept.total} ${isEn ? 'Reports' : 'Laporan'}` : (isEn ? '0 Reports' : '0 Laporan');
                        badgeText = topDept ? `${topDept.pct}% ${isEn ? 'share' : 'kontribusi'}` : '0%';
                        badgeStyle = isDark ? 'bg-emerald-950/80 border-emerald-800/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800';
                        subInfo = (rank2 || rank3)
                            ? `#2 ${rank2?.name ? formatDeptDisplay(rank2.name) : '-'}: ${rank2?.total || 0} • #3 ${rank3?.name ? formatDeptDisplay(rank3.name) : '-'}: ${rank3?.total || 0}`
                            : (isEn ? 'Most active reporting staff' : 'Staf paling aktif melapor');
                    } else { // backlog_ratio
                        topDept = deptMetrics.backlogList[0];
                        rank2 = deptMetrics.backlogList[1];
                        rank3 = deptMetrics.backlogList[2];
                        bigValue = topDept ? `${topDept.active} ${isEn ? 'Unresolved' : 'Belum Selesai'}` : (isEn ? '0 Unresolved' : '0 Belum Selesai');
                        badgeText = topDept ? `${topDept.backlogRate}% Backlog` : '0%';
                        badgeStyle = (topDept && topDept.active > 0)
                            ? (isDark ? 'bg-rose-950/80 border-rose-800/60 text-rose-300' : 'bg-rose-100 border-rose-300 text-rose-800')
                            : (isDark ? 'bg-emerald-950/80 border-emerald-800/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800');
                        subInfo = topDept
                            ? `${topDept.resolved} ${isEn ? 'resolved of' : 'selesai dari'} ${topDept.total} ${isEn ? 'issues' : 'isu'} • #2 ${rank2?.name ? formatDeptDisplay(rank2.name) : '-'}: ${rank2?.active || 0}`
                            : (isEn ? 'No backlog data yet' : 'Belum ada data backlog');
                    }

                    return (
                        <div className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border shadow-sm relative overflow-hidden transition-colors duration-150 flex flex-col justify-between liquid-glass-card ${
                            isDark ? 'border-slate-700/80' : 'border-slate-200'
                        }`}>
                            <div>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-1.5">
                                    <span className={`text-[11px] sm:text-xs font-semibold shrink-0 leading-tight inline-flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <Building2 className="w-3.5 h-3.5 opacity-60 shrink-0" />
                                        <span>{isEn ? 'Top Dept' : 'Dept Terbanyak'}</span>
                                    </span>
                                    {/* Mini Switcher Selector */}
                                    <select
                                        value={deptMode}
                                        onChange={(e) => setDeptMode(e.target.value)}
                                        className={`w-full sm:w-auto sm:max-w-[135px] text-[10px] font-semibold rounded-lg pl-2 pr-6 py-0.5 border cursor-pointer transition-colors duration-150 focus:ring-1 focus:ring-emerald-500 truncate ${
                                            isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-100 border-slate-300 text-slate-800'
                                        }`}
                                        title={isEn ? 'Choose department metric: Most Issues, Top Reporters, or Unresolved / Total' : 'Pilih metrik departemen: Isu Terbanyak, Pelapor Terbanyak, atau Belum Selesai / Total'}
                                    >
                                        <option value="target_issues">{isEn ? 'Most Issues' : 'Isu Terbanyak'}</option>
                                        <option value="reporters">{isEn ? 'Top Reporters' : 'Pelapor Terbanyak'}</option>
                                        <option value="backlog_ratio">{isEn ? 'Unresolved / Total' : 'Belum Selesai / Total'}</option>
                                    </select>
                                </div>
                                <div className="mt-2">
                                    <span className={`text-xs sm:text-sm font-semibold truncate block ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                                        {topDept ? `#1 ${formatDeptDisplay(topDept.name)}` : '-'}
                                    </span>
                                    <div className="mt-1 flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                                        <span className={`text-lg sm:text-2xl font-semibold tracking-tight tabular-nums leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {bigValue}
                                        </span>
                                        <span className={`text-[9.5px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border ${badgeStyle}`}>
                                            {badgeText}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <p className={`text-[10px] sm:text-[11px] mt-2 truncate tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`} title={subInfo}>
                                {subInfo}
                            </p>
                        </div>
                    );
                })()}

                {/* KPI 4: Performa & Kecepatan Operasional (Multi-Mode: MTTR / Top Teknisi / Isu Terlama) */}
                {(() => {
                    let headline = '-';
                    let bigValue = '-';
                    let badgeText = '';
                    let badgeStyle = '';
                    let subInfo = '';
                    let accentText = isDark ? 'text-amber-300' : 'text-amber-700';
                    let hoverBorder = isDark ? 'border-slate-700/80 hover:border-amber-500/50' : 'border-slate-200 hover:border-amber-400';
                    let canOpenModal = false;

                    const handleOpenPerfModal = () => {
                        if (perfMode === 'mttr' && performanceMetrics.resolvedWithDuration.length > 0) {
                            setSelectedPerfModal({
                                title: isEn ? 'Resolution Speed Breakdown (MTTR)' : 'Rincian Kecepatan Penyelesaian (MTTR)',
                                subtitle: isEn
                                    ? `Avg: ${formatDurationCompact(performanceMetrics.avgMttrMinutes, true)} across ${performanceMetrics.resolvedTimedCount} resolved tickets (sorted slowest first)`
                                    : `Rata-rata: ${formatDurationCompact(performanceMetrics.avgMttrMinutes, false)} dari ${performanceMetrics.resolvedTimedCount} tiket selesai (diurutkan terlama)`,
                                accent: 'sky',
                                items: performanceMetrics.resolvedWithDuration.map((r) => ({
                                    issue: r.issue,
                                    durationLabel: r.wasTransferred && r.endToEndMinutes !== null
                                        ? `Dept: ${formatDurationCompact(r.durationMinutes, isEn)} • Total: ${formatDurationCompact(r.endToEndMinutes, isEn)}`
                                        : `${isEn ? 'Resolved in' : 'Selesai dlm'} ${formatDurationCompact(r.durationMinutes, isEn)}`,
                                })),
                            });
                        } else if (perfMode === 'top_resolver' && performanceMetrics.resolverList.length > 0) {
                            const topW = performanceMetrics.resolverList[0];
                            setSelectedPerfModal({
                                title: isEn ? `Resolved by ${topW.name}` : `Tiket Diselesaikan: ${topW.name}`,
                                subtitle: isEn
                                    ? `${topW.resolvedCount} tickets resolved${topW.avgMinutes !== null ? ` • Avg ${formatDurationCompact(topW.avgMinutes, true)}` : ''}`
                                    : `${topW.resolvedCount} tiket tuntas${topW.avgMinutes !== null ? ` • Rata-rata ${formatDurationCompact(topW.avgMinutes, false)}` : ''}`,
                                accent: 'emerald',
                                items: topW.issues.map((iss) => ({
                                    issue: iss,
                                    durationLabel: formatResolvedDurationLabel(iss),
                                })),
                            });
                        } else if (perfMode === 'oldest_active' && performanceMetrics.oldestActiveList.length > 0) {
                            setPerfModalAgeFilter('all');
                            setSelectedPerfModal({
                                title: isEn ? 'Oldest Unresolved Issues' : 'Daftar Isu Aktif Terlama',
                                subtitle: isEn
                                    ? `${performanceMetrics.oldestActiveList.length} active tickets • ${performanceMetrics.activeOverdueEtaCount} escalated (1h/3h+) • ${performanceMetrics.activeOver7dCount} waiting > 7 days`
                                    : `${performanceMetrics.oldestActiveList.length} tiket aktif • ${performanceMetrics.activeOverdueEtaCount} eskalasi (1j/3j+) • ${performanceMetrics.activeOver7dCount} tunggu > 7 hari`,
                                accent: 'rose',
                                enableAgeFilters: true,
                                items: performanceMetrics.oldestActiveList.map((o) => ({
                                    issue: o.issue,
                                    ageMinutes: o.ageMinutes,
                                    isOverdueEta: o.isOverdueEta,
                                    durationLabel: `${isEn ? 'Waiting' : 'Menunggu'} ${formatDurationCompact(o.ageMinutes, isEn)}`,
                                })),
                            });
                        }
                    };

                    if (perfMode === 'mttr') {
                        const hasData = performanceMetrics.resolvedTimedCount > 0;
                        canOpenModal = hasData;
                        accentText = isDark ? 'text-sky-300' : 'text-sky-700';
                        hoverBorder = isDark ? 'border-slate-700/80 hover:border-sky-500/50' : 'border-slate-200 hover:border-sky-400';
                        headline = isEn ? 'Avg. Resolution Time (MTTR)' : 'Rata-rata Durasi Selesai';
                        bigValue = hasData ? formatDurationCompact(performanceMetrics.avgMttrMinutes, isEn) : '-';
                        badgeText = `${performanceMetrics.resolvedTimedCount} ${isEn ? 'resolved' : 'tiket selesai'}`;
                        badgeStyle = isDark ? 'bg-sky-950/80 border-sky-800/60 text-sky-300' : 'bg-sky-100 border-sky-300 text-sky-800';
                        subInfo = hasData
                            ? (isEn
                                ? `Fastest: ${formatDurationCompact(performanceMetrics.minMttrMinutes, true)} • Slowest: ${formatDurationCompact(performanceMetrics.maxMttrMinutes, true)} (Click)`
                                : `Tercepat: ${formatDurationCompact(performanceMetrics.minMttrMinutes, false)} • Terlama: ${formatDurationCompact(performanceMetrics.maxMttrMinutes, false)} (Klik)`)
                            : (isEn ? 'No resolved tickets in this period' : 'Belum ada tiket selesai pada periode ini');
                    } else if (perfMode === 'top_resolver') {
                        const topW = performanceMetrics.resolverList[0] || null;
                        const rank2 = performanceMetrics.resolverList[1] || null;
                        const rank3 = performanceMetrics.resolverList[2] || null;
                        canOpenModal = Boolean(topW);
                        accentText = isDark ? 'text-emerald-300' : 'text-emerald-700';
                        hoverBorder = isDark ? 'border-slate-700/80 hover:border-emerald-500/50' : 'border-slate-200 hover:border-emerald-400';
                        headline = topW ? `#1 ${topW.name}` : '-';
                        bigValue = topW ? `${topW.resolvedCount} ${isEn ? 'Solved' : 'Selesai'}` : (isEn ? '0 Solved' : '0 Selesai');
                        badgeText = topW && topW.avgMinutes !== null
                            ? `Avg ${formatDurationCompact(topW.avgMinutes, isEn)}`
                            : (isEn ? 'Top Staff' : 'Teraktif');
                        badgeStyle = isDark ? 'bg-emerald-950/80 border-emerald-800/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800';
                        subInfo = (rank2 || rank3)
                            ? `#2 ${rank2?.name || '-'}: ${rank2?.resolvedCount || 0} • #3 ${rank3?.name || '-'}: ${rank3?.resolvedCount || 0} (${isEn ? 'Click' : 'Klik'})`
                            : (topW
                                ? (isEn ? 'Most tickets resolved (Click details)' : 'Penyelesaian terbanyak (Klik rincian)')
                                : (isEn ? 'No technician data recorded' : 'Belum ada data penyelesaian teknisi'));
                    } else {
                        const oldest = performanceMetrics.oldestActiveList[0] || null;
                        canOpenModal = Boolean(oldest);
                        accentText = oldest ? (isDark ? 'text-rose-300' : 'text-rose-700') : (isDark ? 'text-emerald-300' : 'text-emerald-700');
                        hoverBorder = isDark ? 'border-slate-700/80 hover:border-rose-500/50' : 'border-slate-200 hover:border-rose-400';
                        headline = oldest
                            ? `#${oldest.issue.issue_code || oldest.issue.id} ${oldest.issue.title}`
                            : (isEn ? 'All Tickets Resolved!' : 'Semua Tiket Tuntas!');
                        bigValue = oldest ? formatDurationCompact(oldest.ageMinutes, isEn) : (isEn ? '0 Active' : '0 Aktif');

                        if (oldest) {
                            const oldestStatus = getStatusLabel(oldest.issue.status);
                            const oldestDeptRaw = resolveTargetDepts(oldest.issue.target_departments)[0];
                            const oldestDept = formatDeptDisplay(oldestDeptRaw);
                            badgeText = `${oldestStatus} · ${oldestDept}`;
                            badgeStyle = oldest.issue.status === 'pending'
                                ? (isDark ? 'bg-amber-950/80 border-amber-700/60 text-amber-300' : 'bg-amber-100 border-amber-300 text-amber-800')
                                : oldest.issue.status === 'in_progress'
                                ? (isDark ? 'bg-sky-950/80 border-sky-700/60 text-sky-300' : 'bg-sky-100 border-sky-300 text-sky-800')
                                : (isDark ? 'bg-rose-950/80 border-rose-800/60 text-rose-300' : 'bg-rose-100 border-rose-300 text-rose-800');

                            const parts = [];
                            if (performanceMetrics.activeOverdueEtaCount > 0) {
                                parts.push(isEn ? `${performanceMetrics.activeOverdueEtaCount} escalated (1h/3h+)` : `${performanceMetrics.activeOverdueEtaCount} eskalasi (1j/3j+)`);
                            }
                            if (performanceMetrics.activeOver7dCount > 0) {
                                parts.push(isEn ? `${performanceMetrics.activeOver7dCount} > 7d` : `${performanceMetrics.activeOver7dCount} tunggu > 7 hari`);
                            } else if (performanceMetrics.activeOver3dCount > 0) {
                                parts.push(isEn ? `${performanceMetrics.activeOver3dCount} > 3d` : `${performanceMetrics.activeOver3dCount} tunggu > 3 hari`);
                            }
                            if (parts.length === 0) {
                                parts.push(isEn ? `${performanceMetrics.oldestActiveList.length} active tickets` : `${performanceMetrics.oldestActiveList.length} tiket aktif`);
                            }
                            subInfo = `${parts.join(' • ')} (${isEn ? 'Click details' : 'Klik rincian'})`;
                        } else {
                            badgeText = isEn ? 'Clear' : 'Tuntas';
                            badgeStyle = isDark ? 'bg-emerald-950/80 border-emerald-800/60 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800';
                            subInfo = isEn ? 'No active backlog remaining' : 'Tidak ada antrean tiket aktif';
                        }
                    }

                    return (
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => canOpenModal && handleOpenPerfModal()}
                            onKeyDown={(e) => {
                                if ((e.key === 'Enter' || e.key === ' ') && canOpenModal) {
                                    e.preventDefault();
                                    handleOpenPerfModal();
                                }
                            }}
                            className={`p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border shadow-sm relative overflow-hidden transition-colors duration-150 ${canOpenModal ? 'cursor-pointer' : 'cursor-default'} group flex flex-col justify-between liquid-glass-card liquid-glass-interactive ${hoverBorder}`}
                            title={canOpenModal ? (isEn ? 'Click to view ticket breakdown' : 'Klik untuk melihat rincian tiket') : undefined}
                        >
                            <div>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-1.5">
                                    <span className={`text-[11px] sm:text-xs font-semibold shrink-0 leading-tight inline-flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <Activity className="w-3.5 h-3.5 opacity-60 shrink-0" />
                                        <span>{isEn ? 'Speed & Team' : 'Performa & Tim'}</span>
                                    </span>
                                    <select
                                        value={perfMode}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => {
                                            e.stopPropagation();
                                            const nextMode = e.target.value;
                                            setPerfMode(nextMode);
                                            if (nextMode === 'mttr') setChart4Mode('mttr_dept');
                                            if (nextMode === 'top_resolver') setChart4Mode('top_workers');
                                        }}
                                        className={`w-full sm:w-auto sm:max-w-[140px] text-[10px] font-semibold rounded-lg pl-2 pr-6 py-0.5 border cursor-pointer transition-colors duration-150 focus:ring-1 focus:ring-emerald-500 truncate ${
                                            isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-100 border-slate-300 text-slate-800'
                                        }`}
                                        title={isEn ? 'Switch metric: MTTR, Top Technician, or Oldest Active' : 'Pilih metrik: Rata-rata Selesai (MTTR), Teknisi Teraktif, atau Isu Terlama'}
                                    >
                                        <option value="mttr">{isEn ? 'Avg. Speed (MTTR)' : 'Rata-rata (MTTR)'}</option>
                                        <option value="top_resolver">{isEn ? 'Top Technician' : 'Teknisi Teraktif'}</option>
                                        <option value="oldest_active">{isEn ? 'Oldest Active' : 'Isu Terlama'}</option>
                                    </select>
                                </div>
                                <div className="mt-2">
                                    <span
                                        title={headline}
                                        className={`text-xs sm:text-sm font-semibold line-clamp-1 leading-snug block ${canOpenModal ? 'group-hover:underline' : ''} ${accentText}`}
                                    >
                                        {headline}
                                    </span>
                                    <div className="mt-1 flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
                                        <span className={`text-lg sm:text-2xl font-semibold tracking-tight tabular-nums leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {bigValue}
                                        </span>
                                        <span className={`text-[9.5px] sm:text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded-md border ${badgeStyle}`}>
                                            {badgeText}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            <p className={`text-[10px] sm:text-[11px] mt-2 truncate tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`} title={subInfo}>
                                {subInfo}
                            </p>
                        </div>
                    );
                })()}
            </div>

            {/* ========================================================= */}
            {/* 4.5. EXECUTIVE OPERATIONS VISUAL CHARTS (THE BIG 4)        */}
            {/* ========================================================= */}
            <div className="space-y-3 sm:space-y-4">
                <div className="pt-2 pb-1 flex items-end justify-between gap-3 flex-wrap">
                    <div>
                        <h3 className={`text-sm sm:text-base font-semibold tracking-tight flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            <BarChart2 className={`w-4 h-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                            {isEn ? 'Executive Operations Analytics' : 'Grafik Analisis Operasional Eksekutif'}
                        </h3>
                        <p className={`text-[11px] sm:text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {isEn ? 'Monthly trends, escalation & team performance' : 'Tren bulanan, status eskalasi & performa tim'}
                            <span className="hidden sm:inline">
                                {isEn ? ' • Department workloads & resolution speed' : ' • Beban kerja departemen & kecepatan MTTR'}
                            </span>
                        </p>
                    </div>

                    <div
                        role="group"
                        aria-label={isEn ? 'Switch all analytics cards view' : 'Ubah tampilan semua kartu analisis'}
                        className={`inline-flex items-center p-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 ${
                            isDark ? 'bg-slate-800/90 border-slate-700' : 'bg-slate-100 border-slate-200'
                        }`}
                    >
                        <button
                            type="button"
                            onClick={() => setAllChartViews('chart')}
                            aria-pressed={allChartsAreGraph}
                            className={`px-2.5 py-1 rounded-md transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
                                allChartsAreGraph
                                    ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs keep-white' : 'bg-white text-zinc-900 font-bold shadow-xs')
                                    : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                            }`}
                            title={isEn ? 'Switch all 4 cards to Graph view' : 'Tampilkan semua dalam bentuk Grafik'}
                        >
                            <BarChart2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'All Graphs' : 'Semua Grafik'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setAllChartViews('detail')}
                            aria-pressed={allChartsAreDetail}
                            className={`px-2.5 py-1 rounded-md transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5 ${
                                allChartsAreDetail
                                    ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs keep-white' : 'bg-white text-zinc-900 font-bold shadow-xs')
                                    : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                            }`}
                            title={isEn ? 'Switch all 4 cards to Detailed table view' : 'Tampilkan semua dalam bentuk Detail Tabel'}
                        >
                            <Table className="w-3.5 h-3.5 shrink-0" />
                            <span>{isEn ? 'All Details' : 'Semua Detail'}</span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* CHART 1: Monthly Issue Trend (Composed Bar + Line with Period Switcher) */}
                    <div className={`p-4 sm:p-5 rounded-2xl border shadow-sm transition-colors duration-150 liquid-glass-card min-w-0 flex flex-col justify-between ${
                        isDark ? 'border-slate-700/80 bg-slate-900/40' : 'border-slate-200 bg-white/70'
                    }`}>
                        <div className="flex items-center justify-between pb-3 border-b border-slate-700/20 mb-3 gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 text-sky-400 shrink-0" />
                                <h4 className={`text-xs sm:text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {trendPeriodMode === 'yearly'
                                        ? (isEn ? 'Yearly Issue Volume Trend' : 'Tren Volume Isu Tahunan')
                                        : trendPeriodMode === 'semester'
                                        ? (isEn ? 'Semester Volume Trend (6 Months)' : 'Tren Volume per 6 Bulan (Semester)')
                                        : trendPeriodMode === '1y'
                                        ? (isEn ? 'Full Year Trend (12 Months)' : 'Tren Volume 1 Tahun Penuh (12 Bulan)')
                                        : (isEn ? 'Last 6 Months Trend' : 'Tren Volume Isu (6 Bulan Terakhir)')}
                                </h4>
                            </div>

                            {/* Interactive Controls: View Toggle + Mode Toggle (Grouped vs Stacked) + Period Switcher */}
                            <div className="flex items-center gap-2 flex-wrap">
                                {renderChartViewToggle('trend')}

                                {chartViewModes.trend === 'chart' && (
                                    <div className={`inline-flex items-center p-0.5 rounded-lg border text-[10.5px] font-semibold ${
                                        isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-100 border-slate-200'
                                    }`}>
                                        <button
                                            type="button"
                                            onClick={() => setTrendDisplayType('grouped')}
                                            className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer flex items-center gap-1 ${
                                                trendDisplayType === 'grouped'
                                                    ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs' : 'bg-white text-zinc-900 font-bold shadow-xs')
                                                    : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                                            }`}
                                            title={isEn ? 'Side-by-side comparison of resolved vs unresolved' : 'Tampilan batang berdampingan'}
                                        >
                                            <BarChart2 className="w-3 h-3 shrink-0" />
                                            <span>{isEn ? 'Side-by-Side' : 'Berdampingan'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setTrendDisplayType('stacked')}
                                            className={`px-2 py-0.5 rounded-md transition-colors duration-150 cursor-pointer flex items-center gap-1 ${
                                                trendDisplayType === 'stacked'
                                                    ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs' : 'bg-white text-zinc-900 font-bold shadow-xs')
                                                    : (isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900')
                                            }`}
                                            title={isEn ? 'Stacked total issue volume' : 'Tampilan bertumpuk'}
                                        >
                                            <Layers className="w-3 h-3 shrink-0" />
                                            <span>{isEn ? 'Stacked' : 'Tumpuk'}</span>
                                        </button>
                                    </div>
                                )}

                                <select
                                    value={trendPeriodMode}
                                    onChange={(e) => setTrendPeriodMode(e.target.value)}
                                    className={`text-[10.5px] font-semibold rounded-lg px-2.5 py-1 border shadow-2xs cursor-pointer transition-colors duration-150 focus:ring-1 focus:ring-emerald-500 ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                            : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                                    }`}
                                    title={isEn ? 'Select trend aggregation period' : 'Pilih periode agregasi tren'}
                                >
                                    <option value="6m">{isEn ? 'Last 6 Months' : '6 Bulan Terakhir'}</option>
                                    <option value="1y">{isEn ? 'Full Year (12 Mos)' : '1 Tahun (12 Bulan)'}</option>
                                    <option value="semester">{isEn ? 'Half-Yearly (Semesters)' : 'Per 6 Bulan (Semester)'}</option>
                                    <option value="yearly">{isEn ? 'Yearly (Annual)' : 'Per Tahun (Tahunan)'}</option>
                                </select>
                            </div>
                        </div>
                        {chartViewModes.trend === 'chart' ? (
                            <>
                                {/* Clear Top Legend & Explanation */}
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-[11px]">
                                    <div className="flex flex-wrap items-center gap-3">
                                        <span className={`inline-flex items-center gap-1.5 font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block shrink-0" />
                                            <span>{isEn ? 'Resolved' : 'Sudah Selesai'}</span>
                                        </span>
                                        <span className={`inline-flex items-center gap-1.5 font-semibold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                                            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block shrink-0" />
                                            <span>{isEn ? 'Unresolved' : 'Belum Selesai'}</span>
                                        </span>
                                    </div>
                                    <span className={`text-[10.5px] font-medium flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <span>{isEn ? 'Click bar to view tickets' : 'Klik batang untuk rincian'}</span>
                                        <span className="opacity-40">•</span>
                                        <span>
                                            {trendDisplayType === 'grouped'
                                                ? (isEn ? 'Side-by-side values' : 'Nilai per kategori')
                                                : (isEn ? 'Total on top' : 'Total di atas batang')}
                                        </span>
                                    </span>
                                </div>
                                <div className="w-full h-[235px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <ComposedChart data={trendChartData} margin={{ top: 22, right: 14, left: -20, bottom: 0 }}>
                                            <CartesianGrid vertical={false} stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'} />
                                            <XAxis
                                                dataKey="name"
                                                tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                                                axisLine={{ stroke: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)' }}
                                                tickLine={false}
                                            />
                                            <YAxis
                                                allowDecimals={false}
                                                domain={[0, (dataMax) => Math.max(8, Math.ceil(dataMax * 1.2))]}
                                                tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <RechartsTooltip
                                                cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)' }}
                                                content={({ active, payload, label }) => {
                                                    if (!active || !payload || !payload.length) return null;
                                                    const row = payload[0]?.payload || {};
                                                    return (
                                                        <div className={`px-3 py-2 rounded-xl border shadow-xl text-[11px] tabular-nums space-y-1 ${
                                                            isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                                                        }`}>
                                                            <div className="font-bold flex items-center justify-between gap-2">
                                                                <span>{row.fullName || label}</span>
                                                                <span className="text-[10px] text-sky-400 font-normal">({isEn ? 'Click to open' : 'Klik untuk rincian'})</span>
                                                            </div>
                                                            <div className={`font-semibold ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                                                                {isEn ? 'Total Incoming' : 'Total Isu Masuk'}: {row.total ?? 0}
                                                            </div>
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="w-2 h-2 rounded-xs bg-emerald-500 inline-block" />
                                                                <span>{isEn ? 'Resolved' : 'Sudah Selesai'}: <strong>{row.resolved ?? 0}</strong></span>
                                                            </div>
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="w-2 h-2 rounded-xs bg-amber-500 inline-block" />
                                                                <span>{isEn ? 'Unresolved' : 'Belum Selesai'}: <strong>{row.unresolved ?? 0}</strong></span>
                                                            </div>
                                                        </div>
                                                    );
                                                }}
                                            />
                                            <Bar
                                                dataKey="resolved"
                                                name={isEn ? 'Resolved' : 'Sudah Selesai'}
                                                stackId={trendDisplayType === 'stacked' ? 'vol' : undefined}
                                                fill="#10b981"
                                                radius={trendDisplayType === 'grouped' ? [4, 4, 0, 0] : undefined}
                                                barSize={
                                                    trendDisplayType === 'grouped'
                                                        ? (trendPeriodMode === '1y' ? 8 : (trendPeriodMode === 'yearly' || trendPeriodMode === 'semester' ? 20 : 12))
                                                        : (trendPeriodMode === '1y' ? 14 : (trendPeriodMode === 'yearly' || trendPeriodMode === 'semester' ? 36 : 22))
                                                }
                                                onClick={(data) => {
                                                    const entry = data?.payload || data;
                                                    handleOpenMonthModal(entry);
                                                }}
                                                className="cursor-pointer transition-opacity hover:opacity-85"
                                            >
                                                {trendDisplayType === 'grouped' && (
                                                    <LabelList
                                                        dataKey="resolved"
                                                        position="top"
                                                        formatter={(val) => (Number(val) > 0 ? String(val) : '')}
                                                        fill={isDark ? '#a7f3d0' : '#065f46'}
                                                        fontSize={trendPeriodMode === '1y' ? 9 : 10}
                                                        fontWeight={700}
                                                    />
                                                )}
                                            </Bar>
                                            <Bar
                                                dataKey="unresolved"
                                                name={isEn ? 'Unresolved' : 'Belum Selesai'}
                                                stackId={trendDisplayType === 'stacked' ? 'vol' : undefined}
                                                fill="#f59e0b"
                                                radius={[4, 4, 0, 0]}
                                                barSize={
                                                    trendDisplayType === 'grouped'
                                                        ? (trendPeriodMode === '1y' ? 8 : (trendPeriodMode === 'yearly' || trendPeriodMode === 'semester' ? 20 : 12))
                                                        : (trendPeriodMode === '1y' ? 14 : (trendPeriodMode === 'yearly' || trendPeriodMode === 'semester' ? 36 : 22))
                                                }
                                                onClick={(data) => {
                                                    const entry = data?.payload || data;
                                                    handleOpenMonthModal(entry);
                                                }}
                                                className="cursor-pointer transition-opacity hover:opacity-85"
                                            >
                                                {trendDisplayType === 'grouped' && (
                                                    <LabelList
                                                        dataKey="unresolved"
                                                        position="top"
                                                        formatter={(val) => (Number(val) > 0 ? String(val) : '')}
                                                        fill={isDark ? '#fde68a' : '#92400e'}
                                                        fontSize={trendPeriodMode === '1y' ? 9 : 10}
                                                        fontWeight={700}
                                                    />
                                                )}
                                            </Bar>

                                            {/* In Stacked mode: robust total label on top of stack */}
                                            {trendDisplayType === 'stacked' && (
                                                <Line
                                                    type="monotone"
                                                    dataKey="total"
                                                    stroke="transparent"
                                                    dot={false}
                                                    activeDot={false}
                                                    legendType="none"
                                                    isAnimationActive={false}
                                                >
                                                    <LabelList
                                                        dataKey="total"
                                                        position="top"
                                                        formatter={(val) => (Number(val) > 0 ? String(val) : '')}
                                                        fill={isDark ? '#e2e8f0' : '#1e293b'}
                                                        fontSize={trendPeriodMode === '1y' ? 9 : 10}
                                                        fontWeight={700}
                                                    />
                                                </Line>
                                            )}
                                        </ComposedChart>
                                    </ResponsiveContainer>
                                </div>
                            </>
                        ) : (() => {
                            const sumTotal = trendChartData.reduce((s, r) => s + Number(r.total || 0), 0);
                            const sumResolved = trendChartData.reduce((s, r) => s + Number(r.resolved || 0), 0);
                            const sumUnresolved = trendChartData.reduce((s, r) => s + Number(r.unresolved || 0), 0);
                            const overallPct = sumTotal > 0 ? Math.round((sumResolved / sumTotal) * 100) : 0;

                            if (trendChartData.length === 0) {
                                return (
                                    <div className="w-full h-[250px] flex flex-col items-center justify-center text-center px-4">
                                        <TrendingUp className={`w-8 h-8 mb-2 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                        <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {isEn ? 'No trend data for this period.' : 'Belum ada data tren untuk periode ini.'}
                                        </p>
                                    </div>
                                );
                            }

                            return (
                                <div className="space-y-2.5">
                                    <div className={`text-[10.5px] font-medium flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <span>{isEn ? 'Click any period row to view tickets' : 'Klik baris periode untuk lihat tiket'}</span>
                                        <span className="font-semibold tabular-nums">{trendChartData.length} {isEn ? 'periods' : 'periode'}</span>
                                    </div>

                                    {/* Desktop Table */}
                                    <div className={`hidden sm:block max-h-[245px] overflow-y-auto rounded-xl border ${
                                        isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-white/80'
                                    }`}>
                                        <table className="w-full text-left border-collapse text-xs">
                                            <thead className={`sticky top-0 z-10 text-[10.5px] uppercase tracking-wider ${
                                                isDark ? 'bg-slate-900 text-slate-400 border-b border-slate-800' : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                                            }`}>
                                                <tr>
                                                    <th className="py-2 px-3 font-bold">{isEn ? 'Period' : 'Periode'}</th>
                                                    <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Total' : 'Total'}</th>
                                                    <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Resolved' : 'Selesai'}</th>
                                                    <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Unresolved' : 'Belum'}</th>
                                                    <th className="py-2 px-3 font-bold text-right">{isEn ? 'Completion %' : 'Tuntas %'}</th>
                                                    <th className="py-2 pr-2 w-5" />
                                                </tr>
                                            </thead>
                                            <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                                {trendChartData.map((row, idx) => {
                                                    const rowTotal = Number(row.total || 0);
                                                    const rowRes = Number(row.resolved || 0);
                                                    const rowUnres = Number(row.unresolved || 0);
                                                    const pct = rowTotal > 0 ? Math.round((rowRes / rowTotal) * 100) : 0;
                                                    const canClick = rowTotal > 0;
                                                    return (
                                                        <tr
                                                            key={row.key || row.name || idx}
                                                            onClick={() => canClick && handleOpenMonthModal(row)}
                                                            className={`transition-colors ${
                                                                canClick
                                                                    ? (isDark ? 'cursor-pointer hover:bg-slate-800/60' : 'cursor-pointer hover:bg-sky-50/70')
                                                                    : 'opacity-60'
                                                            }`}
                                                        >
                                                            <td className={`py-2 px-3 font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                {row.fullName || row.name}
                                                            </td>
                                                            <td className={`py-2 px-2.5 text-right font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                                {rowTotal}
                                                            </td>
                                                            <td className={`py-2 px-2.5 text-right font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                {rowRes}
                                                            </td>
                                                            <td className={`py-2 px-2.5 text-right font-semibold ${rowUnres > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {rowUnres}
                                                            </td>
                                                            <td className="py-2 px-3 text-right">
                                                                <div className="inline-flex items-center justify-end gap-2">
                                                                    <div className={`w-14 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                                                                    </div>
                                                                    <span className={`font-bold tabular-nums w-8 text-right ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                                        {pct}%
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="py-2 pr-2 text-right">
                                                                {canClick && <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline-block" />}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                            <tfoot className={`sticky bottom-0 text-[11px] font-bold border-t ${
                                                isDark ? 'bg-slate-900 text-slate-200 border-slate-700' : 'bg-slate-50 text-slate-800 border-slate-200'
                                            }`}>
                                                <tr>
                                                    <td className="py-2 px-3">{isEn ? 'Total' : 'Total'}</td>
                                                    <td className="py-2 px-2.5 text-right">{sumTotal}</td>
                                                    <td className={`py-2 px-2.5 text-right ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>{sumResolved}</td>
                                                    <td className={`py-2 px-2.5 text-right ${sumUnresolved > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : ''}`}>{sumUnresolved}</td>
                                                    <td className="py-2 px-3 text-right">{overallPct}%</td>
                                                    <td />
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>

                                    {/* Mobile Compact Cards */}
                                    <div className="sm:hidden space-y-2 max-h-[260px] overflow-y-auto pr-0.5">
                                        {trendChartData.map((row, idx) => {
                                            const rowTotal = Number(row.total || 0);
                                            const rowRes = Number(row.resolved || 0);
                                            const rowUnres = Number(row.unresolved || 0);
                                            const pct = rowTotal > 0 ? Math.round((rowRes / rowTotal) * 100) : 0;
                                            const canClick = rowTotal > 0;
                                            return (
                                                <div
                                                    key={`m-trend-${row.key || row.name || idx}`}
                                                    role={canClick ? 'button' : undefined}
                                                    tabIndex={canClick ? 0 : undefined}
                                                    onClick={() => canClick && handleOpenMonthModal(row)}
                                                    onKeyDown={(e) => {
                                                        if (canClick && (e.key === 'Enter' || e.key === ' ')) {
                                                            e.preventDefault();
                                                            handleOpenMonthModal(row);
                                                        }
                                                    }}
                                                    className={`p-2.5 rounded-xl border space-y-1.5 transition-colors duration-150 ${
                                                        canClick ? 'cursor-pointer' : 'opacity-65'
                                                    } ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'}`}
                                                >
                                                    <div className="flex items-center justify-between gap-2 text-xs">
                                                        <span className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {row.fullName || row.name}
                                                        </span>
                                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                                                            isDark ? 'bg-slate-800 text-slate-200' : 'bg-white border border-slate-200 text-slate-800'
                                                        }`}>
                                                            {rowTotal} {isEn ? 'total' : 'total'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2 text-[11px]">
                                                        <div className="flex items-center gap-3">
                                                            <span className={`font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                ✓ {rowRes} {isEn ? 'resolved' : 'selesai'}
                                                            </span>
                                                            <span className={`font-semibold ${rowUnres > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                • {rowUnres} {isEn ? 'open' : 'belum'}
                                                            </span>
                                                        </div>
                                                        <span className={`font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{pct}%</span>
                                                    </div>
                                                    <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>

                    {/* CHART 2: SLA Target Compliance (Split Layout: Donut + Clear Count Breakdown Panel) */}
                    <div className={`p-4 sm:p-5 rounded-2xl border shadow-sm transition-colors duration-150 liquid-glass-card min-w-0 flex flex-col justify-between ${
                        isDark ? 'border-slate-700/80 bg-slate-900/40' : 'border-slate-200 bg-white/70'
                    }`}>
                        <div className="flex items-center justify-between pb-3 border-b border-slate-700/20 mb-3 gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 text-emerald-400" />
                                <h4 className={`text-xs sm:text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {isEn ? 'Progress Timer & Escalation Status' : 'Status Timer Progres & Eskalasi'}
                                </h4>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                                {renderChartViewToggle('sla')}
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                                    isDark ? 'bg-slate-800 text-slate-300 border border-slate-700' : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}>
                                    {slaStatusSummary.totalTracked} {isEn ? 'Tracked Tickets' : 'Tiket Terpantau'}
                                </span>
                            </div>
                        </div>

                        {chartViewModes.sla === 'chart' ? (
                            <div className="flex flex-col sm:flex-row items-center gap-4 min-h-[235px]">
                                {/* Left: Donut with consistent Total center readout */}
                                <div className="relative w-[176px] h-[176px] shrink-0 flex items-center justify-center">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={slaDonutData}
                                                dataKey="value"
                                                nameKey="name"
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={52}
                                                outerRadius={76}
                                                paddingAngle={3}
                                                cursor="pointer"
                                                onClick={(entry) => {
                                                    const row = entry?.payload || entry;
                                                    if (row && row.key && row.key !== 'empty') {
                                                        handleOpenSlaModal(row);
                                                    }
                                                }}
                                            >
                                                {slaDonutData.map((entry, idx) => (
                                                    <Cell
                                                        key={`sla-cell-${idx}`}
                                                        fill={entry.color}
                                                        className="cursor-pointer transition-opacity hover:opacity-80"
                                                    />
                                                ))}
                                            </Pie>
                                            <RechartsTooltip
                                                contentStyle={{
                                                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                                                    borderColor: isDark ? '#334155' : '#e2e8f0',
                                                    borderRadius: '0.75rem',
                                                    fontSize: '11px',
                                                    color: isDark ? '#f8fafc' : '#0f172a',
                                                }}
                                                itemStyle={{ color: isDark ? '#f8fafc' : '#0f172a' }}
                                            />
                                        </PieChart>
                                    </ResponsiveContainer>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                                        <span className={`text-2xl font-semibold tracking-tight tabular-nums leading-none ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {slaStatusSummary.totalTracked}
                                        </span>
                                        <span className={`text-[10px] font-semibold mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {isEn ? 'Total Tickets' : 'Total Tiket'}
                                        </span>
                                    </div>
                                </div>

                                {/* Right: Always-visible breakdown cards (count + % + mini bar, clickable drill-down) */}
                                <div className="flex-1 w-full space-y-2.5">
                                    {slaStatusSummary.rows.map((row) => {
                                        const hasTickets = (row.items || []).length > 0;
                                        return (
                                            <div
                                                key={row.key}
                                                role={hasTickets ? 'button' : undefined}
                                                tabIndex={hasTickets ? 0 : undefined}
                                                onClick={() => hasTickets && handleOpenSlaModal(row)}
                                                onKeyDown={(e) => {
                                                    if (hasTickets && (e.key === 'Enter' || e.key === ' ')) {
                                                        e.preventDefault();
                                                        handleOpenSlaModal(row);
                                                    }
                                                }}
                                                className={`p-2.5 rounded-xl border space-y-1.5 transition-colors duration-150 group ${
                                                    hasTickets
                                                        ? 'cursor-pointer hover:border-slate-400 dark:hover:border-slate-500 hover:shadow-xs'
                                                        : 'opacity-70 cursor-default'
                                                } ${
                                                    isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'
                                                }`}
                                                title={hasTickets ? (isEn ? 'Click to view ticket details' : 'Klik untuk melihat rincian tiket') : undefined}
                                            >
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.dotClass}`} />
                                                        <div className="min-w-0">
                                                            <div className={`font-bold truncate ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                {row.name}
                                                            </div>
                                                            <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                {row.sublabel}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        <div className="text-right tabular-nums">
                                                            <span className={`text-sm font-semibold ${row.textClass}`}>{row.value}</span>
                                                            <span className={`text-[10px] font-semibold ml-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                ({row.pct}%)
                                                            </span>
                                                        </div>
                                                        {hasTickets && (
                                                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-transform duration-150 shrink-0" />
                                                        )}
                                                    </div>
                                                </div>
                                                <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                    <div
                                                        className={`h-full rounded-full transition-[width] duration-300 ${row.barClass}`}
                                                        style={{ width: `${row.pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                <div className={`text-[10.5px] font-medium flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    <span>{isEn ? 'Click any category row to inspect tickets' : 'Klik baris status untuk melihat rincian tiket'}</span>
                                    <span className="font-semibold tabular-nums">4 {isEn ? 'categories' : 'kategori'}</span>
                                </div>

                                {/* Desktop Table */}
                                <div className={`hidden sm:block overflow-x-auto rounded-xl border ${
                                    isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-white/80'
                                }`}>
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead className={`text-[10.5px] uppercase tracking-wider ${
                                            isDark ? 'bg-slate-900 text-slate-400 border-b border-slate-800' : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                                        }`}>
                                            <tr>
                                                <th className="py-2 px-3 font-bold">{isEn ? 'Status Category' : 'Kategori Status'}</th>
                                                <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Tickets' : 'Tiket'}</th>
                                                <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Share %' : 'Porsi %'}</th>
                                                <th className="py-2 px-3 font-bold">{isEn ? 'Top Affected Dept' : 'Dept Terbanyak'}</th>
                                                <th className="py-2 pr-2 w-5" />
                                            </tr>
                                        </thead>
                                        <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                            {slaStatusSummary.rows.map((row) => {
                                                const hasTickets = (row.items || []).length > 0;
                                                const topDept = getTopDeptForItems(row.items);
                                                return (
                                                    <tr
                                                        key={`d-sla-${row.key}`}
                                                        onClick={() => hasTickets && handleOpenSlaModal(row)}
                                                        className={`transition-colors ${
                                                            hasTickets
                                                                ? (isDark ? 'cursor-pointer hover:bg-slate-800/60' : 'cursor-pointer hover:bg-sky-50/70')
                                                                : 'opacity-65'
                                                        }`}
                                                    >
                                                        <td className="py-2.5 px-3">
                                                            <div className="flex items-start gap-2">
                                                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${row.dotClass}`} />
                                                                <div>
                                                                    <div className={`font-bold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                        {row.name}
                                                                    </div>
                                                                    <div className={`text-[10.5px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                        {row.sublabel}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className={`py-2.5 px-2.5 text-right font-semibold tabular-nums text-sm ${row.textClass}`}>
                                                            {row.value}
                                                        </td>
                                                        <td className="py-2.5 px-2.5 text-right">
                                                            <div className="inline-flex items-center justify-end gap-2">
                                                                <div className={`w-12 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                                    <div className={`h-full rounded-full ${row.barClass}`} style={{ width: `${row.pct}%` }} />
                                                                </div>
                                                                <span className={`font-bold tabular-nums w-8 text-right ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                                    {row.pct}%
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td className={`py-2.5 px-3 text-[11px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                            {topDept ? `${topDept.name} (${topDept.count})` : '—'}
                                                        </td>
                                                        <td className="py-2.5 pr-2 text-right">
                                                            {hasTickets && <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline-block" />}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                        <tfoot className={`text-[11px] font-bold border-t ${
                                            isDark ? 'bg-slate-900 text-slate-200 border-slate-700' : 'bg-slate-50 text-slate-800 border-slate-200'
                                        }`}>
                                            <tr>
                                                <td className="py-2 px-3">{isEn ? 'Total Tracked' : 'Total Terpantau'}</td>
                                                <td className="py-2 px-2.5 text-right">{slaStatusSummary.totalTracked}</td>
                                                <td className="py-2 px-2.5 text-right">{slaStatusSummary.totalTracked > 0 ? '100%' : '0%'}</td>
                                                <td className="py-2 px-3" colSpan={2} />
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>

                                {/* Mobile Compact Cards */}
                                <div className="sm:hidden space-y-2">
                                    {slaStatusSummary.rows.map((row) => {
                                        const hasTickets = (row.items || []).length > 0;
                                        const topDept = getTopDeptForItems(row.items);
                                        return (
                                            <div
                                                key={`m-sla-${row.key}`}
                                                role={hasTickets ? 'button' : undefined}
                                                tabIndex={hasTickets ? 0 : undefined}
                                                onClick={() => hasTickets && handleOpenSlaModal(row)}
                                                onKeyDown={(e) => {
                                                    if (hasTickets && (e.key === 'Enter' || e.key === ' ')) {
                                                        e.preventDefault();
                                                        handleOpenSlaModal(row);
                                                    }
                                                }}
                                                className={`p-2.5 rounded-xl border space-y-1.5 transition-colors duration-150 ${
                                                    hasTickets ? 'cursor-pointer' : 'opacity-70'
                                                } ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'}`}
                                            >
                                                <div className="flex items-start justify-between gap-2 text-xs">
                                                    <div className="flex items-start gap-2 min-w-0">
                                                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${row.dotClass}`} />
                                                        <div className="min-w-0">
                                                            <div className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.name}</div>
                                                            <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{row.sublabel}</div>
                                                        </div>
                                                    </div>
                                                    <div className="shrink-0 text-right tabular-nums">
                                                        <span className={`text-sm font-semibold ${row.textClass}`}>{row.value}</span>
                                                        <span className={`text-[10px] font-semibold ml-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>({row.pct}%)</span>
                                                    </div>
                                                </div>
                                                <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                    <div className={`h-full rounded-full ${row.barClass}`} style={{ width: `${row.pct}%` }} />
                                                </div>
                                                {topDept && (
                                                    <div className={`text-[10.5px] font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                        {isEn ? 'Top Dept:' : 'Dept Terbanyak:'} <span className="font-bold">{topDept.name} ({topDept.count})</span>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* CHART 3: Department Workload (Horizontal Stacked Bar) */}
                    <div className={`p-4 sm:p-5 rounded-2xl border shadow-sm transition-colors duration-150 liquid-glass-card min-w-0 flex flex-col justify-between relative ${
                        isDeptChartPickerOpen ? 'z-40' : 'z-0'
                    } ${
                        isDark ? 'border-slate-700/80 bg-slate-900/40' : 'border-slate-200 bg-white/70'
                    }`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-700/20 mb-3">
                            <div className="flex items-center gap-2 min-w-0">
                                <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
                                <h4 className={`text-xs sm:text-sm font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {isEn ? 'Workload per Department' : 'Beban Kerja per Departemen'}
                                </h4>
                            </div>

                            {/* Interactive Controls: View Toggle + Top N / All Dropdown + Multi-Department Checklist Popover */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {renderChartViewToggle('dept')}
                                <select
                                    aria-label={isEn ? 'Department display limit' : 'Batas jumlah departemen'}
                                    value={Array.isArray(deptChartSelectedDepts) ? 'custom' : deptChartLimit}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === 'custom') return;
                                        setDeptChartSelectedDepts(null);
                                        setDeptChartLimit(val);
                                        setDeptChartIncludeZero(val === 'all');
                                    }}
                                    className={`text-[11px] font-semibold rounded-lg px-2 py-1 border cursor-pointer transition-colors focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                        isDark
                                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:border-slate-600'
                                            : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                                    }`}
                                >
                                    {Array.isArray(deptChartSelectedDepts) && (
                                        <option value="custom">
                                            {isEn ? `Custom (${deptWorkloadChartData.length})` : `Kustom (${deptWorkloadChartData.length})`}
                                        </option>
                                    )}
                                    <option value="5">{isEn ? 'Top 5 Depts' : 'Top 5 Dept'}</option>
                                    <option value="6">{isEn ? 'Top 6 Depts' : 'Top 6 Dept'}</option>
                                    <option value="10">{isEn ? 'Top 10 Depts' : 'Top 10 Dept'}</option>
                                    <option value="all">{isEn ? 'All Depts' : 'Semua Dept'}</option>
                                </select>

                                <div className="relative" ref={deptChartPickerRef}>
                                    <button
                                        type="button"
                                        aria-expanded={isDeptChartPickerOpen}
                                        onClick={() => setIsDeptChartPickerOpen((prev) => !prev)}
                                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                                            Array.isArray(deptChartSelectedDepts)
                                                ? (isDark
                                                    ? 'bg-emerald-950/80 border-emerald-600/70 text-emerald-300 hover:bg-emerald-900/70'
                                                    : 'bg-emerald-50 border-emerald-400 text-emerald-700 hover:bg-emerald-100')
                                                : (isDark
                                                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50')
                                        }`}
                                        title={isEn ? 'Select specific departments to compare' : 'Pilih beberapa departemen tertentu untuk dibandingkan'}
                                    >
                                        <Filter className="w-3 h-3 shrink-0" />
                                        <span>
                                            {Array.isArray(deptChartSelectedDepts)
                                                ? (isEn ? `${deptWorkloadChartData.length} Selected` : `${deptWorkloadChartData.length} Dipilih`)
                                                : (isEn ? 'Pick Depts' : 'Pilih Dept')}
                                        </span>
                                        <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${isDeptChartPickerOpen ? 'rotate-180' : ''}`} />
                                    </button>

                                    {isDeptChartPickerOpen && (
                                        <div className={`absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-3rem)] rounded-xl border shadow-2xl z-50 overflow-hidden ${
                                            isDark
                                                ? 'bg-slate-900 border-slate-700 text-slate-100'
                                                : 'bg-white border-slate-200 text-slate-800'
                                        }`}>
                                            <div className={`flex items-center justify-between px-3 py-2 border-b ${
                                                isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-100 bg-slate-50'
                                            }`}>
                                                <span className={`text-[11px] font-bold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                    {isEn ? 'Compare Departments' : 'Pilih Departemen'}
                                                </span>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={handleSelectAllDeptChart}
                                                        className={`text-[10px] font-semibold cursor-pointer ${
                                                            isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-600 hover:text-emerald-700'
                                                        }`}
                                                    >
                                                        {isEn ? 'All' : 'Semua'}
                                                    </button>
                                                    <span className={isDark ? 'text-slate-700' : 'text-slate-300'}>|</span>
                                                    <button
                                                        type="button"
                                                        onClick={handleResetDeptChart}
                                                        className={`inline-flex items-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                                                            isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
                                                        }`}
                                                    >
                                                        <RotateCcw className="w-2.5 h-2.5" />
                                                        {isEn ? 'Reset' : 'Reset'}
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
                                                {deptChecklistOptions.length === 0 ? (
                                                    <p className={`text-[11px] text-center py-4 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn ? 'No departments available.' : 'Belum ada data departemen.'}
                                                    </p>
                                                ) : (
                                                    deptChecklistOptions.map((dept) => {
                                                        const isChecked = deptWorkloadActiveNamesSet.has(dept.name);
                                                        return (
                                                            <button
                                                                key={dept.name}
                                                                type="button"
                                                                onClick={() => handleToggleDeptChartItem(dept.name)}
                                                                className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                                                                    isChecked
                                                                        ? (isDark ? 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-950/80' : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80')
                                                                        : (isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100')
                                                                }`}
                                                            >
                                                                <span className="flex items-center gap-2 min-w-0">
                                                                    {isChecked ? (
                                                                        <CheckSquare className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                                                    ) : (
                                                                        <Square className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                                                                    )}
                                                                    <span className="truncate font-medium">
                                                                        {formatDeptDisplay(dept.name)}
                                                                    </span>
                                                                </span>
                                                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                                                    dept.total > 0
                                                                        ? (isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200/80 text-slate-700')
                                                                        : (isDark ? 'bg-slate-800/60 text-slate-500' : 'bg-slate-100 text-slate-400')
                                                                }`}>
                                                                    {dept.total}
                                                                </span>
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>

                                            {zeroIssueDeptCount > 0 && (
                                                <div className={`px-3 py-2 border-t ${
                                                    isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-100 bg-slate-50'
                                                }`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeptChartIncludeZero((prev) => !prev)}
                                                        className={`w-full flex items-center justify-between text-[11px] font-medium cursor-pointer ${
                                                            isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                                        }`}
                                                    >
                                                        <span className="flex items-center gap-1.5">
                                                            {deptChartIncludeZero ? (
                                                                <CheckSquare className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                                                            ) : (
                                                                <Square className={`w-3.5 h-3.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                                                            )}
                                                            <span>{isEn ? 'Show 0-issue depts' : 'Tampilkan dept 0 isu'}</span>
                                                        </span>
                                                        <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                                            +{zeroIssueDeptCount}
                                                        </span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {(Array.isArray(deptChartSelectedDepts) || deptChartIncludeZero || deptChartLimit !== '6') && (
                                    <button
                                        type="button"
                                        onClick={handleResetDeptChart}
                                        className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-700'
                                                : 'bg-white border-slate-300 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                        }`}
                                        title={isEn ? 'Reset to Top 6' : 'Reset ke Top 6'}
                                        aria-label={isEn ? 'Reset department chart filter' : 'Reset filter grafik departemen'}
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {deptWorkloadChartData.length === 0 ? (
                            <div className="w-full h-[240px] flex flex-col items-center justify-center text-center gap-2.5 px-4">
                                <Building2 className={`w-8 h-8 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                <p className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {Array.isArray(deptChartSelectedDepts)
                                        ? (isEn ? 'No departments selected to display.' : 'Belum ada departemen yang dipilih untuk ditampilkan.')
                                        : (isEn ? 'No department workload data in this period.' : 'Belum ada data beban kerja departemen pada periode ini.')}
                                </p>
                                {Array.isArray(deptChartSelectedDepts) && (
                                    <button
                                        type="button"
                                        onClick={handleResetDeptChart}
                                        className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                                            isDark
                                                ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300 hover:bg-emerald-900/80'
                                                : 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                                        }`}
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                        {isEn ? 'Show Top 6 Departments' : 'Tampilkan Top 6 Departemen'}
                                    </button>
                                )}
                            </div>
                        ) : chartViewModes.dept === 'chart' ? (
                            <div className="w-full max-h-[440px] overflow-y-auto pr-1">
                                <div style={{ height: `${deptWorkloadChartHeight}px`, width: '100%' }}>
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart
                                            layout="vertical"
                                            data={deptWorkloadChartData}
                                            margin={{ top: 5, right: 76, left: 10, bottom: 5 }}
                                        >
                                            <CartesianGrid stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'} horizontal={false} />
                                            <XAxis
                                                type="number"
                                                allowDecimals={false}
                                                tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                                                axisLine={{ stroke: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)' }}
                                                tickLine={false}
                                            />
                                            <YAxis
                                                type="category"
                                                dataKey="name"
                                                width={105}
                                                tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 11 }}
                                                axisLine={false}
                                                tickLine={false}
                                            />
                                            <RechartsTooltip
                                                cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)' }}
                                                contentStyle={{
                                                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                                                    borderColor: isDark ? '#334155' : '#e2e8f0',
                                                    borderRadius: '0.75rem',
                                                    fontSize: '11px',
                                                    color: isDark ? '#f8fafc' : '#0f172a',
                                                }}
                                                itemStyle={{ color: isDark ? '#f8fafc' : '#0f172a' }}
                                            />
                                            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }} />
                                            <Bar
                                                dataKey="resolved"
                                                name={isEn ? 'Resolved' : 'Selesai'}
                                                stackId="deptStack"
                                                fill="#10b981"
                                                barSize={16}
                                            >
                                                <LabelList
                                                    dataKey="total"
                                                    content={(props) => {
                                                        const { x, y, width, height, payload } = props;
                                                        const row = payload || (typeof props.index === 'number' ? deptWorkloadChartData[props.index] : null);
                                                        if (!row || Number(row.active || 0) > 0) return null;
                                                        const label = row.total > 0
                                                            ? `${row.total} (${row.resolved}✓)`
                                                            : '0';
                                                        return (
                                                            <text
                                                                x={Number(x) + Number(width) + 6}
                                                                y={Number(y) + Number(height) / 2 + 3.5}
                                                                textAnchor="start"
                                                                fill={isDark ? '#cbd5e1' : '#334155'}
                                                                fontSize={10}
                                                                fontWeight={700}
                                                            >
                                                                {label}
                                                            </text>
                                                        );
                                                    }}
                                                />
                                            </Bar>
                                            <Bar
                                                dataKey="active"
                                                name={isEn ? 'Active / Backlog' : 'Sedang Berjalan'}
                                                stackId="deptStack"
                                                fill="#f59e0b"
                                                radius={[0, 4, 4, 0]}
                                                barSize={16}
                                            >
                                                <LabelList
                                                    dataKey="total"
                                                    content={(props) => {
                                                        const { x, y, width, height, payload } = props;
                                                        const row = payload || (typeof props.index === 'number' ? deptWorkloadChartData[props.index] : null);
                                                        if (!row || Number(row.active || 0) <= 0) return null;
                                                        const label = `${row.total} (${row.resolved}✓)`;
                                                        return (
                                                            <text
                                                                x={Number(x) + Number(width) + 6}
                                                                y={Number(y) + Number(height) / 2 + 3.5}
                                                                textAnchor="start"
                                                                fill={isDark ? '#cbd5e1' : '#334155'}
                                                                fontSize={10}
                                                                fontWeight={700}
                                                            >
                                                                {label}
                                                            </text>
                                                        );
                                                    }}
                                                />
                                            </Bar>
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            </div>
                        ) : (() => {
                            const sumTotal = deptWorkloadChartData.reduce((s, r) => s + Number(r.total || 0), 0);
                            const sumRes = deptWorkloadChartData.reduce((s, r) => s + Number(r.resolved || 0), 0);
                            const sumOpen = deptWorkloadChartData.reduce((s, r) => s + Number(r.open || 0), 0);
                            const sumProg = deptWorkloadChartData.reduce((s, r) => s + Number(r.inProgress || 0), 0);
                            const sumPend = deptWorkloadChartData.reduce((s, r) => s + Number(r.pending || 0), 0);
                            const sumDonePct = sumTotal > 0 ? Math.round((sumRes / sumTotal) * 100) : 0;

                            const uniqueIssueCounts = new Map();
                            deptWorkloadChartData.forEach((row) => {
                                (row.issues || []).forEach((iss) => {
                                    const key = iss?.id ?? `${iss?.title || ''}_${iss?.created_at || ''}`;
                                    uniqueIssueCounts.set(key, (uniqueIssueCounts.get(key) || 0) + 1);
                                });
                            });
                            const uniqueTicketCount = uniqueIssueCounts.size;
                            let multiDeptTicketCount = 0;
                            uniqueIssueCounts.forEach((count) => {
                                if (count > 1) multiDeptTicketCount += 1;
                            });
                            const hasMultiDeptOverlap = sumTotal > uniqueTicketCount && multiDeptTicketCount > 0;

                            return (
                                <div className="space-y-2.5">
                                    <div className={`text-[10.5px] font-medium flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        <span>{isEn ? 'Click any department to view tickets' : 'Klik departemen untuk lihat tiketnya'}</span>
                                        <span className="font-semibold tabular-nums">{deptWorkloadChartData.length} {isEn ? 'depts' : 'dept'}</span>
                                    </div>

                                    {/* Desktop Table */}
                                    <div className={`hidden sm:block max-h-[380px] overflow-y-auto rounded-xl border ${
                                        isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-white/80'
                                    }`}>
                                        <table className="w-full text-left border-collapse text-xs">
                                            <thead className={`sticky top-0 z-10 text-[10.5px] uppercase tracking-wider ${
                                                isDark ? 'bg-slate-900 text-slate-400 border-b border-slate-800' : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                                            }`}>
                                                <tr>
                                                    <th className="py-2 px-3 font-bold">{isEn ? 'Department' : 'Departemen'}</th>
                                                    <th className="py-2 px-2 font-bold text-right">{isEn ? 'Total' : 'Total'}</th>
                                                    <th className="py-2 px-2 font-bold text-right">{isEn ? 'Resolved' : 'Selesai'}</th>
                                                    <th className="py-2 px-2 font-bold text-right">{isEn ? 'Open' : 'Baru'}</th>
                                                    <th className="py-2 px-2 font-bold text-right">{isEn ? 'Progress' : 'Proses'}</th>
                                                    <th className="py-2 px-2 font-bold text-right">{isEn ? 'Pending' : 'Pending'}</th>
                                                    <th className="py-2 px-3 font-bold text-right">{isEn ? 'Done %' : 'Tuntas %'}</th>
                                                    <th className="py-2 pr-2 w-5" />
                                                </tr>
                                            </thead>
                                            <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                                {deptWorkloadChartData.map((row) => {
                                                    const donePct = row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0;
                                                    const canClick = row.total > 0;
                                                    return (
                                                        <tr
                                                            key={`d-dept-${row.rawName}`}
                                                            onClick={() => canClick && handleOpenDeptWorkloadModal(row)}
                                                            className={`transition-colors ${
                                                                canClick
                                                                    ? (isDark ? 'cursor-pointer hover:bg-slate-800/60' : 'cursor-pointer hover:bg-sky-50/70')
                                                                    : 'opacity-60'
                                                            }`}
                                                        >
                                                            <td className={`py-2 px-3 font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                {row.name}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                                {row.total}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                {row.resolved}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${row.open > 0 ? (isDark ? 'text-rose-400' : 'text-rose-600') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {row.open}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${row.inProgress > 0 ? (isDark ? 'text-sky-400' : 'text-sky-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {row.inProgress}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${row.pending > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {row.pending}
                                                            </td>
                                                            <td className="py-2 px-3 text-right">
                                                                <div className="inline-flex items-center justify-end gap-1.5">
                                                                    <div className={`w-12 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${donePct}%` }} />
                                                                    </div>
                                                                    <span className={`font-bold tabular-nums w-8 text-right ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                                        {donePct}%
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            <td className="py-2 pr-2 text-right">
                                                                {canClick && <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline-block" />}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                            <tfoot className={`sticky bottom-0 text-[11px] font-bold border-t ${
                                                isDark ? 'bg-slate-900 text-slate-200 border-slate-700' : 'bg-slate-50 text-slate-800 border-slate-200'
                                            }`}>
                                                <tr>
                                                    <td
                                                        className="py-2 px-3"
                                                        title={
                                                            hasMultiDeptOverlap
                                                                ? (isEn
                                                                    ? `${sumTotal} department assignments from ${uniqueTicketCount} unique tickets (${multiDeptTicketCount} multi-department ${multiDeptTicketCount === 1 ? 'ticket' : 'tickets'})`
                                                                    : `${sumTotal} penugasan departemen dari ${uniqueTicketCount} tiket unik (${multiDeptTicketCount} tiket melibatkan >1 departemen)`)
                                                                : undefined
                                                        }
                                                    >
                                                        {hasMultiDeptOverlap
                                                            ? (isEn ? 'Total Assignments' : 'Total Penugasan')
                                                            : (isEn ? 'Total' : 'Total')}
                                                    </td>
                                                    <td className="py-2 px-2 text-right">{sumTotal}</td>
                                                    <td className={`py-2 px-2 text-right ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>{sumRes}</td>
                                                    <td className="py-2 px-2 text-right">{sumOpen}</td>
                                                    <td className="py-2 px-2 text-right">{sumProg}</td>
                                                    <td className="py-2 px-2 text-right">{sumPend}</td>
                                                    <td className="py-2 px-3 text-right">{sumDonePct}%</td>
                                                    <td />
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>

                                    {/* Mobile Compact Cards */}
                                    <div className="sm:hidden max-h-[380px] overflow-y-auto space-y-2 pr-0.5">
                                        {deptWorkloadChartData.map((row) => {
                                            const donePct = row.total > 0 ? Math.round((row.resolved / row.total) * 100) : 0;
                                            const canClick = row.total > 0;
                                            return (
                                                <div
                                                    key={`m-dept-${row.rawName}`}
                                                    role={canClick ? 'button' : undefined}
                                                    tabIndex={canClick ? 0 : undefined}
                                                    onClick={() => canClick && handleOpenDeptWorkloadModal(row)}
                                                    onKeyDown={(e) => {
                                                        if (canClick && (e.key === 'Enter' || e.key === ' ')) {
                                                            e.preventDefault();
                                                            handleOpenDeptWorkloadModal(row);
                                                        }
                                                    }}
                                                    className={`p-2.5 rounded-xl border space-y-1.5 transition-colors duration-150 ${
                                                        canClick ? 'cursor-pointer' : 'opacity-65'
                                                    } ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'}`}
                                                >
                                                    <div className="flex items-center justify-between gap-2 text-xs">
                                                        <span className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>{row.name}</span>
                                                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                                                            isDark ? 'bg-slate-800 text-slate-200' : 'bg-white border border-slate-200 text-slate-800'
                                                        }`}>
                                                            {row.total} {isEn ? 'total' : 'total'}
                                                        </span>
                                                    </div>
                                                    <div className="grid grid-cols-4 gap-1.5 text-[10.5px] font-semibold">
                                                        <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                                            {isEn ? 'Done' : 'Selesai'}: {row.resolved}
                                                        </span>
                                                        <span className={row.open > 0 ? (isDark ? 'text-rose-400' : 'text-rose-600') : (isDark ? 'text-slate-500' : 'text-slate-400')}>
                                                            {isEn ? 'Open' : 'Baru'}: {row.open}
                                                        </span>
                                                        <span className={row.inProgress > 0 ? (isDark ? 'text-sky-400' : 'text-sky-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}>
                                                            {isEn ? 'Prog' : 'Proses'}: {row.inProgress}
                                                        </span>
                                                        <span className={row.pending > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}>
                                                            Pend: {row.pending}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                                                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${donePct}%` }} />
                                                        </div>
                                                        <span className={`text-[10.5px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{donePct}%</span>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {hasMultiDeptOverlap && (
                                        <div className={`text-[10.5px] px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 ${
                                            isDark
                                                ? 'bg-sky-950/30 border-sky-800/40 text-sky-300/90'
                                                : 'bg-sky-50/80 border-sky-200/80 text-sky-800'
                                        }`}>
                                            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-80" aria-hidden="true" />
                                            <span>
                                                {isEn
                                                    ? `${sumTotal} department assignments from ${uniqueTicketCount} unique tickets (${multiDeptTicketCount} ${multiDeptTicketCount === 1 ? 'ticket involves' : 'tickets involve'} multiple departments).`
                                                    : `${sumTotal} penugasan departemen dari ${uniqueTicketCount} tiket unik (${multiDeptTicketCount} tiket melibatkan lebih dari 1 departemen).`}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>

                    {/* CHART 4: Resolution Speed (MTTR per Dept) / Top Active Technicians */}
                    <div className={`p-4 sm:p-5 rounded-2xl border shadow-sm transition-colors duration-150 liquid-glass-card min-w-0 flex flex-col justify-between ${
                        isDark ? 'border-slate-700/80 bg-slate-900/40' : 'border-slate-200 bg-white/70'
                    }`}>
                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-700/20 mb-3 flex-wrap">
                            <div className="flex items-center gap-2">
                                {chart4Mode === 'mttr_dept' ? (
                                    <Clock className="w-4 h-4 text-sky-400" />
                                ) : (
                                    <Wrench className="w-4 h-4 text-emerald-400" />
                                )}
                                <h4 className={`text-xs sm:text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {chart4Mode === 'mttr_dept'
                                        ? (isEn ? 'Avg. Resolution Speed (MTTR) by Dept' : 'Kecepatan Penyelesaian (MTTR) per Dept')
                                        : (chartViewModes.perf === 'detail'
                                            ? (isEn ? 'All Technicians / Staff Ranking' : 'Peringkat Semua Teknisi / Staf')
                                            : (isEn ? 'Top Active Technicians / Staff' : 'Top 6 Teknisi / Staf Teraktif'))}
                                </h4>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {renderChartViewToggle('perf')}
                                <div className={`inline-flex items-center p-0.5 rounded-lg border text-[10px] font-bold ${
                                    isDark ? 'bg-slate-900/80 border-slate-700' : 'bg-slate-100 border-slate-200'
                                }`}>
                                    <button
                                        type="button"
                                        onClick={() => setChart4Mode('mttr_dept')}
                                        className={`px-2 py-1 rounded-md transition-colors duration-150 cursor-pointer ${
                                            chart4Mode === 'mttr_dept'
                                                ? (isDark ? 'bg-zinc-700/80 text-white shadow-xs keep-white' : 'bg-white text-zinc-900 shadow-xs')
                                                : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isEn ? 'MTTR Dept' : 'MTTR Dept'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setChart4Mode('top_workers')}
                                        className={`px-2 py-1 rounded-md transition-colors duration-150 cursor-pointer ${
                                            chart4Mode === 'top_workers'
                                                ? 'bg-emerald-600 text-white shadow-xs keep-white'
                                                : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                    >
                                        {isEn ? 'Top Staff' : 'Top Teknisi'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {chart4Mode === 'mttr_dept' && mttrChartData.length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[10.5px]">
                                <div className="flex flex-wrap items-center gap-2.5 font-semibold">
                                    <span className={`inline-flex items-center gap-1 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                                        <span>{isEn ? 'Fast ≤3h' : 'Cepat ≤3j'}</span>
                                    </span>
                                    <span className={`inline-flex items-center gap-1 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                                        <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                                        <span>{isEn ? 'Medium 3–6h' : 'Sedang 3–6j'}</span>
                                    </span>
                                    <span className={`inline-flex items-center gap-1 ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                                        <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                                        <span>{isEn ? 'Slow >6h' : 'Lambat >6j'}</span>
                                    </span>
                                </div>
                                {performanceMetrics.avgMttrMinutes !== null && (
                                    <span className={`font-bold ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                                        {isEn ? 'Overall Avg:' : 'Rata-rata:'} {Number((performanceMetrics.avgMttrMinutes / 60).toFixed(1))}{isEn ? 'h' : 'j'}
                                    </span>
                                )}
                            </div>
                        )}

                        {chartViewModes.perf === 'chart' ? (
                            <div className="w-full h-[230px]">
                                {chart4Mode === 'mttr_dept' ? (
                                    mttrChartData.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                layout="vertical"
                                                data={mttrChartData}
                                                margin={{ top: 18, right: 82, left: 10, bottom: 5 }}
                                            >
                                                <CartesianGrid stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'} horizontal={false} />
                                                <XAxis
                                                    type="number"
                                                    unit={isEn ? 'h' : 'j'}
                                                    tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                                                    axisLine={{ stroke: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)' }}
                                                    tickLine={false}
                                                />
                                                <YAxis
                                                    type="category"
                                                    dataKey="shortName"
                                                    width={110}
                                                    tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 10 }}
                                                    axisLine={false}
                                                    tickLine={false}
                                                />
                                                <RechartsTooltip
                                                    cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)' }}
                                                    content={<CustomMttrTooltip />}
                                                />
                                                {performanceMetrics.avgMttrMinutes !== null && performanceMetrics.avgMttrMinutes > 0 && (
                                                    <ReferenceLine
                                                        x={Number((performanceMetrics.avgMttrMinutes / 60).toFixed(1))}
                                                        stroke={isDark ? '#38bdf8' : '#0284c7'}
                                                        strokeDasharray="4 4"
                                                        strokeWidth={1.5}
                                                        label={{
                                                            value: `${isEn ? 'Avg' : 'Rata²'} ${Number((performanceMetrics.avgMttrMinutes / 60).toFixed(1))}${isEn ? 'h' : 'j'}`,
                                                            position: 'top',
                                                            fill: isDark ? '#7dd3fc' : '#0369a1',
                                                            fontSize: 10,
                                                            fontWeight: 700,
                                                        }}
                                                    />
                                                )}
                                                <Bar
                                                    dataKey="avgHours"
                                                    name={isEn ? 'Avg. Hours' : 'Rata-rata Jam'}
                                                    radius={[0, 4, 4, 0]}
                                                    barSize={16}
                                                    className="cursor-pointer"
                                                    onClick={(entry) => handleOpenMttrDeptModal(entry)}
                                                >
                                                    {mttrChartData.map((entry, idx) => (
                                                        <Cell
                                                            key={`mttr-cell-${idx}`}
                                                            fill={
                                                                entry.avgHours <= 3
                                                                    ? '#10b981'
                                                                    : entry.avgHours <= 6
                                                                    ? '#f59e0b'
                                                                    : '#f43f5e'
                                                            }
                                                        />
                                                    ))}
                                                    <LabelList
                                                        dataKey="avgHours"
                                                        content={(props) => {
                                                            const { x, y, width, height, payload } = props;
                                                            const row = payload || (typeof props.index === 'number' ? mttrChartData[props.index] : null);
                                                            if (!row) return null;
                                                            const label = `${row.avgHours}${isEn ? 'h' : 'j'} (${row.solvedCount} ${isEn ? 'tkt' : 'tkt'})`;
                                                            return (
                                                                <text
                                                                    x={Number(x) + Number(width) + 6}
                                                                    y={Number(y) + Number(height) / 2 + 3.5}
                                                                    textAnchor="start"
                                                                    fill={isDark ? '#e2e8f0' : '#334155'}
                                                                    fontSize={10}
                                                                    fontWeight={700}
                                                                >
                                                                    {label}
                                                                </text>
                                                            );
                                                        }}
                                                    />
                                                </Bar>
                                            </BarChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex flex-col items-center justify-center text-center px-4">
                                            <Clock className={`w-8 h-8 mb-2 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'No resolved ticket timing data for this period' : 'Belum ada data durasi tiket selesai pada periode ini'}
                                            </p>
                                        </div>
                                    )
                                ) : (
                                    topWorkersChartData.length > 0 ? (
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart
                                                layout="vertical"
                                                data={topWorkersChartData}
                                                margin={{ top: 5, right: 36, left: 10, bottom: 5 }}
                                            >
                                                <CartesianGrid stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'} horizontal={false} />
                                                <XAxis
                                                    type="number"
                                                    allowDecimals={false}
                                                    tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11 }}
                                                    axisLine={{ stroke: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)' }}
                                                    tickLine={false}
                                                />
                                                <YAxis
                                                    type="category"
                                                    dataKey="shortName"
                                                    width={110}
                                                    tick={{ fill: isDark ? '#e2e8f0' : '#334155', fontSize: 10 }}
                                                    axisLine={false}
                                                    tickLine={false}
                                                />
                                                <RechartsTooltip
                                                    cursor={{ fill: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)' }}
                                                    formatter={(value, _name, item) => {
                                                        const avgStr = item?.payload?.avgMinutes !== null && item?.payload?.avgMinutes !== undefined
                                                            ? ` • Avg ${formatDurationCompact(item.payload.avgMinutes, isEn)}`
                                                            : '';
                                                        return [
                                                            `${value} ${isEn ? 'resolved' : 'selesai'}${avgStr}`,
                                                            item?.payload?.name || (isEn ? 'Technician' : 'Teknisi'),
                                                        ];
                                                    }}
                                                    contentStyle={{
                                                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                                                        borderColor: isDark ? '#334155' : '#e2e8f0',
                                                        borderRadius: '0.75rem',
                                                        fontSize: '11px',
                                                        color: isDark ? '#f8fafc' : '#0f172a',
                                                    }}
                                                    itemStyle={{ color: isDark ? '#f8fafc' : '#0f172a' }}
                                                />
                                                <Bar
                                                    dataKey="resolvedCount"
                                                    name={isEn ? 'Tickets Resolved' : 'Tiket Selesai'}
                                                    fill="#10b981"
                                                    radius={[0, 4, 4, 0]}
                                                    barSize={16}
                                                    className="cursor-pointer"
                                                    onClick={(entry) => handleOpenTopWorkerModal(entry)}
                                                >
                                                    <LabelList dataKey="resolvedCount" position="right" fill={isDark ? '#e2e8f0' : '#334155'} fontSize={10} fontWeight={600} />
                                                </Bar>
                                            </BarChart>
                                        </ResponsiveContainer>
                                    ) : (
                                        <div className="h-full flex flex-col items-center justify-center text-center px-4">
                                            <Wrench className={`w-8 h-8 mb-2 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'No technician resolution records in this period' : 'Belum ada catatan penyelesaian teknisi pada periode ini'}
                                            </p>
                                        </div>
                                    )
                                )}
                            </div>
                        ) : chart4Mode === 'mttr_dept' ? (
                            (() => {
                                const allMttrDepts = performanceMetrics.mttrByDept || [];
                                if (allMttrDepts.length === 0) {
                                    return (
                                        <div className="w-full h-[230px] flex flex-col items-center justify-center text-center px-4">
                                            <Clock className={`w-8 h-8 mb-2 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'No resolved ticket timing data for this period' : 'Belum ada data durasi tiket selesai pada periode ini'}
                                            </p>
                                        </div>
                                    );
                                }
                                const getSpeedBadgeClass = (statusType) => {
                                    if (statusType === 'fast') {
                                        return isDark ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60' : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                                    }
                                    if (statusType === 'medium') {
                                        return isDark ? 'bg-amber-950/70 text-amber-300 border-amber-700/60' : 'bg-amber-50 text-amber-700 border-amber-200';
                                    }
                                    return isDark ? 'bg-rose-950/70 text-rose-300 border-rose-700/60' : 'bg-rose-50 text-rose-700 border-rose-200';
                                };

                                return (
                                    <div className="space-y-2">
                                        <div className={`text-[10.5px] font-medium flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            <span>{isEn ? 'Click any department to view resolved tickets' : 'Klik departemen untuk lihat tiket selesai'}</span>
                                            <span className="font-semibold">{allMttrDepts.length} {isEn ? 'depts' : 'dept'}</span>
                                        </div>

                                        {/* Desktop Table */}
                                        <div className={`hidden sm:block max-h-[250px] overflow-y-auto rounded-xl border ${
                                            isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-white/80'
                                        }`}>
                                            <table className="w-full text-left border-collapse text-xs">
                                                <thead className={`sticky top-0 z-10 text-[10.5px] uppercase tracking-wider ${
                                                    isDark ? 'bg-slate-900 text-slate-400 border-b border-slate-800' : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                                                }`}>
                                                    <tr>
                                                        <th className="py-2 px-3 font-bold">{isEn ? 'Department' : 'Departemen'}</th>
                                                        <th className="py-2 px-2 font-bold text-right">{isEn ? 'Avg Time' : 'Rata-rata'}</th>
                                                        <th className="py-2 px-2 font-bold text-right">{isEn ? 'Min / Max' : 'Min / Maks'}</th>
                                                        <th className="py-2 px-2 font-bold text-right">{isEn ? 'Solved' : 'Selesai'}</th>
                                                        <th className="py-2 px-2 font-bold text-right">{isEn ? 'Pend.' : 'Pend.'}</th>
                                                        <th className="py-2 px-2.5 font-bold">{isEn ? 'Rating' : 'Status'}</th>
                                                        <th className="py-2 pr-2 w-5" />
                                                    </tr>
                                                </thead>
                                                <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                                    {allMttrDepts.map((entry) => (
                                                        <tr
                                                            key={`d-mttr-${entry.rawDepartment || entry.department}`}
                                                            onClick={() => handleOpenMttrDeptModal(entry)}
                                                            className={`transition-colors cursor-pointer ${
                                                                isDark ? 'hover:bg-slate-800/60' : 'hover:bg-sky-50/70'
                                                            }`}
                                                        >
                                                            <td className={`py-2 px-3 font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                {entry.department}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-bold tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                                {formatDurationCompact(entry.avgMinutes, isEn)}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right text-[10.5px] tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                {entry.minMinutes !== null ? formatDurationCompact(entry.minMinutes, isEn) : '—'} / {entry.maxMinutes !== null && entry.maxMinutes !== undefined ? formatDurationCompact(entry.maxMinutes, isEn) : '—'}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                {entry.solvedCount}
                                                            </td>
                                                            <td className={`py-2 px-2 text-right font-semibold ${entry.pendingCount > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {entry.pendingCount}
                                                            </td>
                                                            <td className="py-2 px-2.5">
                                                                <span className={`inline-block px-1.5 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${getSpeedBadgeClass(entry.statusType)}`}>
                                                                    {entry.speedStatus}
                                                                </span>
                                                            </td>
                                                            <td className="py-2 pr-2 text-right">
                                                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline-block" />
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Mobile Compact Cards */}
                                        <div className="sm:hidden max-h-[250px] overflow-y-auto space-y-2 pr-0.5">
                                            {allMttrDepts.map((entry) => (
                                                <div
                                                    key={`m-mttr-${entry.rawDepartment || entry.department}`}
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => handleOpenMttrDeptModal(entry)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            handleOpenMttrDeptModal(entry);
                                                        }
                                                    }}
                                                    className={`p-2.5 rounded-xl border space-y-1.5 cursor-pointer transition-colors duration-150 ${
                                                        isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2 text-xs">
                                                        <span className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>{entry.department}</span>
                                                        <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${getSpeedBadgeClass(entry.statusType)}`}>
                                                            {entry.speedStatus}
                                                        </span>
                                                    </div>
                                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                                        <span className={`font-bold ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                                                            {isEn ? 'Avg:' : 'Rata²:'} {formatDurationCompact(entry.avgMinutes, isEn)}
                                                        </span>
                                                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                                                            {entry.minMinutes !== null ? formatDurationCompact(entry.minMinutes, isEn) : '—'} – {entry.maxMinutes !== null && entry.maxMinutes !== undefined ? formatDurationCompact(entry.maxMinutes, isEn) : '—'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-3 text-[10.5px] font-semibold">
                                                        <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                                                            ✓ {entry.solvedCount} {isEn ? 'solved' : 'selesai'}
                                                        </span>
                                                        {entry.pendingCount > 0 && (
                                                            <span className={isDark ? 'text-amber-400' : 'text-amber-700'}>
                                                                • {entry.pendingCount} {isEn ? 'pending' : 'pending'}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()
                        ) : (
                            (() => {
                                const allWorkers = performanceMetrics.resolverList || [];
                                if (allWorkers.length === 0) {
                                    return (
                                        <div className="w-full h-[230px] flex flex-col items-center justify-center text-center px-4">
                                            <Wrench className={`w-8 h-8 mb-2 ${isDark ? 'text-slate-600' : 'text-slate-300'}`} />
                                            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'No technician resolution records in this period' : 'Belum ada catatan penyelesaian teknisi pada periode ini'}
                                            </p>
                                        </div>
                                    );
                                }

                                return (
                                    <div className="space-y-2">
                                        <div className={`text-[10.5px] font-medium flex items-center justify-between gap-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            <span>{isEn ? 'Click any staff row to view solved tickets' : 'Klik nama staf untuk melihat tiket selesai'}</span>
                                            <span className="font-semibold tabular-nums">{allWorkers.length} {isEn ? 'staff' : 'staf'}</span>
                                        </div>

                                        {/* Desktop Table */}
                                        <div className={`hidden sm:block max-h-[250px] overflow-y-auto rounded-xl border ${
                                            isDark ? 'border-slate-800 bg-slate-950/40' : 'border-slate-200 bg-white/80'
                                        }`}>
                                            <table className="w-full text-left border-collapse text-xs">
                                                <thead className={`sticky top-0 z-10 text-[10.5px] uppercase tracking-wider ${
                                                    isDark ? 'bg-slate-900 text-slate-400 border-b border-slate-800' : 'bg-slate-50 text-slate-600 border-b border-slate-200'
                                                }`}>
                                                    <tr>
                                                        <th className="py-2 px-2.5 font-bold w-9 text-center">#</th>
                                                        <th className="py-2 px-3 font-bold">{isEn ? 'Staff / Technician' : 'Nama Staf / Teknisi'}</th>
                                                        <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Resolved' : 'Selesai'}</th>
                                                        <th className="py-2 px-2.5 font-bold text-right">{isEn ? 'Active' : 'Aktif'}</th>
                                                        <th className="py-2 px-3 font-bold text-right">{isEn ? 'Avg Speed' : 'Rata-rata'}</th>
                                                        <th className="py-2 pr-2 w-5" />
                                                    </tr>
                                                </thead>
                                                <tbody className={`divide-y ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                                                    {allWorkers.map((entry, idx) => (
                                                        <tr
                                                            key={`d-worker-${entry.name}-${idx}`}
                                                            onClick={() => handleOpenTopWorkerModal(entry)}
                                                            className={`transition-colors cursor-pointer ${
                                                                isDark ? 'hover:bg-slate-800/60' : 'hover:bg-sky-50/70'
                                                            }`}
                                                        >
                                                            <td className={`py-2 px-2.5 text-center font-bold tabular-nums ${
                                                                idx < 3 ? (isDark ? 'text-amber-300' : 'text-amber-600') : (isDark ? 'text-slate-400' : 'text-slate-500')
                                                            }`}>
                                                                {idx + 1}
                                                            </td>
                                                            <td className={`py-2 px-3 font-semibold ${isDark ? 'text-slate-100' : 'text-slate-800'}`}>
                                                                {entry.name}
                                                            </td>
                                                            <td className={`py-2 px-2.5 text-right font-semibold tabular-nums ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                {entry.resolvedCount}
                                                            </td>
                                                            <td className={`py-2 px-2.5 text-right font-semibold ${entry.activeCount > 0 ? (isDark ? 'text-amber-400' : 'text-amber-700') : (isDark ? 'text-slate-500' : 'text-slate-400')}`}>
                                                                {entry.activeCount}
                                                            </td>
                                                            <td className={`py-2 px-3 text-right font-semibold tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                                {entry.avgMinutes !== null ? formatDurationCompact(entry.avgMinutes, isEn) : '—'}
                                                            </td>
                                                            <td className="py-2 pr-2 text-right">
                                                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline-block" />
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Mobile Compact Cards */}
                                        <div className="sm:hidden max-h-[250px] overflow-y-auto space-y-2 pr-0.5">
                                            {allWorkers.map((entry, idx) => (
                                                <div
                                                    key={`m-worker-${entry.name}-${idx}`}
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => handleOpenTopWorkerModal(entry)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            handleOpenTopWorkerModal(entry);
                                                        }
                                                    }}
                                                    className={`p-2.5 rounded-xl border space-y-1.5 cursor-pointer transition-colors duration-150 ${
                                                        isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50/90 border-slate-200/80'
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2 text-xs">
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums shrink-0 ${
                                                                idx < 3
                                                                    ? (isDark ? 'bg-amber-950/80 text-amber-300' : 'bg-amber-100 text-amber-800')
                                                                    : (isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-600')
                                                            }`}>
                                                                #{idx + 1}
                                                            </span>
                                                            <span className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>{entry.name}</span>
                                                        </div>
                                                        <span className={`font-semibold tabular-nums shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                            {entry.resolvedCount} {isEn ? 'solved' : 'selesai'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                                        <span className={entry.activeCount > 0 ? (isDark ? 'text-amber-400 font-semibold' : 'text-amber-700 font-semibold') : (isDark ? 'text-slate-500' : 'text-slate-400')}>
                                                            {isEn ? 'Active:' : 'Aktif:'} {entry.activeCount}
                                                        </span>
                                                        <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                            {isEn ? 'Avg Speed:' : 'Rata²:'} {entry.avgMinutes !== null ? formatDurationCompact(entry.avgMinutes, isEn) : '—'}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()
                        )}
                    </div>
                </div>
            </div>

            {/* ========================================================= */}
            {/* 5b. TRANSFER & HANDOFF INSIGHTS                           */}
            {/* ========================================================= */}
            {filteredIssues.length > 0 && (
                <div className={`rounded-2xl border p-4 sm:p-5 transition-colors duration-150 liquid-glass-card ${
                    isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/80'
                }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
                                <ArrowRightLeft className="w-4 h-4" />
                            </div>
                            <div>
                                <h3 className={`text-sm font-semibold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {isEn ? 'Department Transfer & Handoff Insights' : 'Ringkasan Pengalihan (Transfer) Departemen'}
                                </h3>
                                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? 'MTTR above measures post-transfer time for receiving departments. Audit pre-transfer holds & routes below.'
                                        : 'MTTR di atas mengukur durasi kerja departemen penerima pasca-transfer. Pantau durasi tahan & rute pengalihan di bawah.'}
                                </p>
                            </div>
                        </div>
                        {transferMetrics.transferredCount > 0 && (
                            <button
                                type="button"
                                onClick={() => handleOpenTransferInsightsModal(
                                    isEn ? 'All Transferred Tickets' : 'Semua Tiket Dialihkan',
                                    isEn
                                        ? `${transferMetrics.transferredCount} transferred tickets (${transferMetrics.totalHandoffs} total handoffs)`
                                        : `${transferMetrics.transferredCount} tiket dialihkan (${transferMetrics.totalHandoffs} total pengalihan)`,
                                    transferMetrics.transferredIssues
                                )}
                                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-150 cursor-pointer shrink-0 ${
                                    isDark
                                        ? 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/40 text-indigo-300'
                                        : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700'
                                }`}
                            >
                                <span>{isEn ? 'Inspect All' : 'Lihat Semua'} ({transferMetrics.transferredCount})</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {transferMetrics.transferredCount === 0 ? (
                        <div className={`p-4 rounded-xl border text-center text-xs ${
                            isDark ? 'bg-slate-950/40 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}>
                            {isEn ? 'No department transfers recorded in this filter period.' : 'Belum ada pengalihan departemen pada periode filter ini.'}
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => handleOpenTransferInsightsModal(
                                        isEn ? 'All Transferred Tickets' : 'Semua Tiket Dialihkan',
                                        isEn
                                            ? `${transferMetrics.transferredCount} tickets handed off across departments`
                                            : `${transferMetrics.transferredCount} tiket mengalami pengalihan departemen`,
                                        transferMetrics.transferredIssues
                                    )}
                                    className={`p-3 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${
                                        isDark
                                            ? 'bg-slate-900/70 hover:bg-slate-800/80 border-slate-800'
                                            : 'bg-white hover:bg-indigo-50/60 border-slate-200 shadow-2xs'
                                    }`}
                                >
                                    <p className={`text-[10.5px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Transferred Tickets' : 'Tiket Dialihkan'}
                                    </p>
                                    <div className="flex items-baseline gap-2 mt-1">
                                        <span className={`text-lg font-semibold tabular-nums ${isDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                                            {transferMetrics.transferredCount}
                                        </span>
                                        <span className={`text-[11px] font-semibold tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            ({transferMetrics.transferRatePct}% {isEn ? 'of filtered' : 'dari total'})
                                        </span>
                                    </div>
                                </button>

                                <div className={`p-3 rounded-xl border ${
                                    isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                                }`}>
                                    <p className={`text-[10.5px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Total Handoff Events' : 'Total Kejadian Transfer'}
                                    </p>
                                    <div className="flex items-baseline gap-2 mt-1">
                                        <span className={`text-lg font-semibold tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {transferMetrics.totalHandoffs}
                                        </span>
                                        <span className={`text-[11px] tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {transferMetrics.topRoutes.length} {isEn ? 'unique routes' : 'rute unik'}
                                        </span>
                                    </div>
                                </div>

                                <div className={`p-3 rounded-xl border ${
                                    isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                                }`}>
                                    <p className={`text-[10.5px] font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Avg Hold Before Handoff' : 'Rata² Ditahan Sblm Transfer'}
                                    </p>
                                    <div className="flex items-baseline gap-2 mt-1">
                                        <span className={`text-lg font-semibold tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                                            {transferMetrics.avgHeldMinutes !== null ? formatDurationCompact(transferMetrics.avgHeldMinutes, isEn) : '—'}
                                        </span>
                                        <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            {isEn ? 'prior dept dwell' : 'waktu di dept asal'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {transferMetrics.topRoutes.length > 0 && (
                                <div className="space-y-1.5">
                                    <p className={`text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn ? 'Top transfer routes (click to inspect tickets):' : 'Rute pengalihan terbanyak (klik untuk lihat tiket):'}
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                        {transferMetrics.topRoutes.map((r) => (
                                            <button
                                                key={r.routeKey}
                                                type="button"
                                                onClick={() => handleOpenTransferInsightsModal(
                                                    `${isEn ? 'Transfer Route:' : 'Rute Pengalihan:'} ${r.fromDisplay} ➔ ${r.toDisplay}`,
                                                    `${r.issues.length} ${isEn ? 'tickets' : 'tiket'} • ${r.count}x ${isEn ? 'transfers' : 'pengalihan'}${r.avgHeldMinutes !== null ? ` • Avg ${formatDurationCompact(r.avgHeldMinutes, isEn)} ${isEn ? 'held' : 'ditahan'}` : ''}`,
                                                    r.issues
                                                )}
                                                className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer ${
                                                    isDark
                                                        ? 'bg-slate-950/50 hover:bg-slate-800/70 border-slate-800 text-slate-200'
                                                        : 'bg-white hover:bg-indigo-50/70 border-slate-200 text-slate-800 shadow-2xs'
                                                }`}
                                            >
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold truncate">
                                                        <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{r.fromDisplay}</span>
                                                        <span className="text-amber-500 mx-1">➔</span>
                                                        <span className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>{r.toDisplay}</span>
                                                    </p>
                                                    <p className={`text-[10px] mt-0.5 tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {r.avgHeldMinutes !== null
                                                            ? `${isEn ? 'Avg held:' : 'Rata² ditahan:'} ${formatDurationCompact(r.avgHeldMinutes, isEn)}`
                                                            : (isEn ? 'Click to view tickets' : 'Klik untuk lihat tiket')}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums ${
                                                        isDark ? 'bg-indigo-950/80 text-indigo-300 border border-indigo-700/60' : 'bg-indigo-100 text-indigo-800'
                                                    }`}>
                                                        {r.count}x
                                                    </span>
                                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ========================================================= */}
            {/* 6. MODAL DETAIL POPUP PERFORMA / MTTR / TOP TEKNISI       */}
            {/* ========================================================= */}
            {selectedPerfModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className={`w-full max-w-2xl max-h-[85vh] rounded-2xl border flex flex-col overflow-hidden shadow-2xl liquid-glass-modal ${
                        isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
                    }`}>
                        {/* Modal Header */}
                        <div className={`p-4 border-b flex items-center justify-between gap-3 liquid-glass-subtle ${
                            isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                        }`}>
                            <div className="flex items-center gap-2">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                                    selectedPerfModal.accent === 'emerald'
                                        ? 'bg-emerald-500/20 text-emerald-400'
                                        : selectedPerfModal.accent === 'rose'
                                        ? 'bg-rose-500/20 text-rose-400'
                                        : selectedPerfModal.accent === 'amber'
                                        ? 'bg-amber-500/20 text-amber-400'
                                        : selectedPerfModal.accent === 'indigo'
                                        ? 'bg-indigo-500/20 text-indigo-400'
                                        : 'bg-sky-500/20 text-sky-400'
                                }`}>
                                    {selectedPerfModal.accent === 'emerald' ? (
                                        <Wrench className="w-4 h-4" />
                                    ) : selectedPerfModal.accent === 'rose' ? (
                                        <AlertTriangle className="w-4 h-4" />
                                    ) : selectedPerfModal.accent === 'amber' ? (
                                        <Clock className="w-4 h-4 text-amber-400" />
                                    ) : selectedPerfModal.accent === 'indigo' ? (
                                        <ArrowRightLeft className="w-4 h-4 text-indigo-400" />
                                    ) : (
                                        <Clock className="w-4 h-4" />
                                    )}
                                </div>
                                <div>
                                    <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {selectedPerfModal.title}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {selectedPerfModal.subtitle}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedPerfModal(null)}
                                className={`p-1.5 rounded-lg transition-colors ${
                                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                                }`}
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Age / ETA Filter Pills (for Oldest Active Issues modal) */}
                        {selectedPerfModal.enableAgeFilters && (() => {
                            const allItems = selectedPerfModal.items || [];
                            const filterOptions = [
                                {
                                    key: 'all',
                                    label: isEn ? 'All Active' : 'Semua Aktif',
                                    count: allItems.length,
                                },
                                {
                                    key: 'overdue_eta',
                                    label: isEn ? 'No Update >1h' : 'Tanpa Update >1 Jam',
                                    count: allItems.filter((i) => i.isOverdueEta).length,
                                },
                                {
                                    key: 'over_7d',
                                    label: isEn ? '> 7 Days' : '> 7 Hari',
                                    count: allItems.filter((i) => (i.ageMinutes || 0) >= 7 * 24 * 60).length,
                                },
                                {
                                    key: 'over_3d',
                                    label: isEn ? '> 3 Days' : '> 3 Hari',
                                    count: allItems.filter((i) => (i.ageMinutes || 0) >= 3 * 24 * 60).length,
                                },
                            ];
                            return (
                                <div className={`px-4 py-2.5 border-b flex items-center gap-1.5 flex-wrap ${
                                    isDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200/80 bg-slate-50/80'
                                }`}>
                                    {filterOptions.map((opt) => {
                                        const isActive = perfModalAgeFilter === opt.key;
                                        return (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                onClick={() => setPerfModalAgeFilter(opt.key)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors duration-150 cursor-pointer flex items-center gap-1.5 ${
                                                    isActive
                                                        ? 'bg-rose-600 border-rose-600 text-white keep-white shadow-xs'
                                                        : isDark
                                                        ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white hover:border-slate-500'
                                                        : 'bg-white border-slate-200 text-slate-700 hover:text-slate-900 hover:border-slate-300'
                                                }`}
                                            >
                                                <span>{opt.label}</span>
                                                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : isDark ? 'bg-slate-900 text-slate-400' : 'bg-slate-100 text-slate-600'
                                                }`}>
                                                    {opt.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })()}

                        {/* Modal Body */}
                        <div className="p-4 overflow-y-auto space-y-3 flex-1">
                            {(() => {
                                const visibleItems = selectedPerfModal.enableAgeFilters
                                    ? (selectedPerfModal.items || []).filter((item) => {
                                          if (perfModalAgeFilter === 'overdue_eta') return Boolean(item.isOverdueEta);
                                          if (perfModalAgeFilter === 'over_7d') return (item.ageMinutes || 0) >= 7 * 24 * 60;
                                          if (perfModalAgeFilter === 'over_3d') return (item.ageMinutes || 0) >= 3 * 24 * 60;
                                          return true;
                                      })
                                    : (selectedPerfModal.items || []);

                                if (visibleItems.length === 0) {
                                    return (
                                        <div className="py-10 text-center">
                                            <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                {isEn ? 'No tickets match this filter.' : 'Tidak ada tiket pada kategori filter ini.'}
                                            </p>
                                        </div>
                                    );
                                }

                                return visibleItems.map(({ issue: iss, durationLabel }) => (
                                <div
                                    key={iss.id}
                                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-150 ${
                                        isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200 shadow-2xs'
                                    }`}
                                >
                                    <div className="space-y-1 min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded border ${
                                                isDark ? 'text-amber-300 bg-slate-900 border-slate-700' : 'text-amber-800 bg-amber-50 border-amber-300'
                                            }`}>
                                                #{iss.issue_code || iss.id}
                                            </span>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                                iss.status === 'open'
                                                    ? isDark ? 'bg-rose-500/20 border-rose-500/40 text-rose-300' : 'bg-rose-100 border-rose-300 text-rose-800'
                                                    : iss.status === 'in_progress'
                                                    ? isDark ? 'bg-orange-500/20 border-orange-500/40 text-orange-300' : 'bg-amber-100 border-amber-300 text-amber-800'
                                                    : iss.status === 'pending'
                                                    ? isDark ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-orange-100 border-orange-300 text-orange-800'
                                                    : isDark ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                            }`}>
                                                {getStatusLabel(iss.status)}
                                            </span>
                                            {durationLabel && (
                                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                                                    selectedPerfModal.accent === 'rose'
                                                        ? (isDark ? 'bg-rose-950/75 border-rose-600/50 text-rose-300' : 'bg-rose-50 border-rose-300 text-rose-700')
                                                        : selectedPerfModal.accent === 'amber'
                                                        ? (isDark ? 'bg-amber-950/75 border-amber-600/50 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800')
                                                        : selectedPerfModal.accent === 'emerald'
                                                        ? (isDark ? 'bg-emerald-950/75 border-emerald-600/50 text-emerald-300' : 'bg-emerald-50 border-emerald-300 text-emerald-800')
                                                        : (isDark ? 'bg-sky-950/75 border-sky-600/50 text-sky-300' : 'bg-sky-50 border-sky-300 text-sky-700')
                                                }`}>
                                                    <Clock className="w-2.5 h-2.5 shrink-0" />
                                                    <span>{durationLabel}</span>
                                                </span>
                                            )}
                                            <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                Dept: {(iss.target_departments || []).map(formatDeptDisplay).join(', ') || (isEn ? 'General' : 'Umum')}
                                            </span>
                                            {(() => {
                                                const timerBadge = getEtaBadgeInfo(iss, nowMs, isEn);
                                                if (!timerBadge || (!timerBadge.isEscalated && !timerBadge.isPaused)) return null;
                                                const isResolvedEscalated =
                                                    timerBadge.state === 'resolved_owner_escalated' ||
                                                    timerBadge.state === 'resolved_group_escalated';
                                                const badgeText = isResolvedEscalated ? timerBadge.subLabel : timerBadge.primaryLabel;
                                                const badgeClass =
                                                    timerBadge.state === 'owner_escalated'
                                                        ? (isDark ? 'bg-rose-950/75 border-rose-600/50 text-rose-300' : 'bg-rose-50 border-rose-300 text-rose-700')
                                                        : (
                                                            timerBadge.state === 'group_escalated' ||
                                                            timerBadge.state === 'resolved_owner_escalated' ||
                                                            timerBadge.state === 'resolved_group_escalated'
                                                        )
                                                        ? (isDark ? 'bg-amber-950/75 border-amber-600/50 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-800')
                                                        : (isDark ? 'bg-slate-800 border-slate-600 text-slate-300' : 'bg-slate-100 border-slate-300 text-slate-700');
                                                return (
                                                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border flex items-center gap-1 ${badgeClass}`}>
                                                        <CalendarClock className="w-2.5 h-2.5 shrink-0" />
                                                        <span>{badgeText}</span>
                                                    </span>
                                                );
                                            })()}
                                        </div>
                                        <h4 className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                            {iss.title}
                                        </h4>
                                        {iss.description && (
                                            <p className={`text-[11px] line-clamp-2 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                                {iss.description}
                                            </p>
                                        )}
                                        {iss.pending_reason && (
                                            <p className={`text-[10px] p-1.5 rounded border ${
                                                isDark ? 'text-amber-300 bg-amber-950/40 border-amber-800/50' : 'text-amber-900 bg-amber-50 border-amber-300'
                                            }`}>
                                                {isEn ? 'Pending Reason:' : 'Alasan Pending:'} {iss.pending_reason}
                                            </p>
                                        )}
                                    </div>

                                    {onSelectIssue && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                const originEl = e.currentTarget;
                                                onSelectIssue(iss, originEl);
                                                setSelectedPerfModal(null);
                                            }}
                                            className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold text-xs transition-colors duration-150 flex items-center gap-1 self-end sm:self-center cursor-pointer"
                                        >
                                            <span>{isEn ? 'Details' : 'Rincian'}</span>
                                            <ArrowUpRight className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                                ));
                            })()}
                        </div>
                    </div>
                </div>
            )}

            {/* YEARLY GOOGLE SPREADSHEET MANAGER MODAL (KHUSUS ADMIN) */}
            {isAdmin && isSpreadsheetModalOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
                    onClick={() => setIsSpreadsheetModalOpen(false)}
                >
                    <div
                        className={`border rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden ${
                            isDark ? 'bg-slate-900 border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-900'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${
                            isDark ? 'border-slate-700/70' : 'border-slate-200'
                        }`}>
                            <div className="flex items-center gap-2.5">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                    isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
                                }`}>
                                    <FileSpreadsheet className="w-4 h-4" />
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold">
                                        {isEn ? 'Yearly Google Spreadsheet Manager' : 'Kelola Google Spreadsheet Tahunan'}
                                    </h3>
                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn
                                            ? 'Link separate Google Spreadsheets for each operating year (2025, 2026, etc.)'
                                            : 'Tautkan file Google Spreadsheet terpisah untuk tiap tahun operasional'}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsSpreadsheetModalOpen(false)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Modal Body (Scrollable) */}
                        <div className="px-5 py-4 overflow-y-auto min-h-0 space-y-4 flex-1 text-xs">
                            {/* Alert Message if any */}
                            {sheetConnectMessage && (
                                <div
                                    className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                                        sheetConnectMessage.type === 'success'
                                            ? isDark
                                                ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                                                : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                            : isDark
                                            ? 'bg-rose-950/50 border-rose-700/60 text-rose-300'
                                            : 'bg-rose-50 border-rose-300 text-rose-800'
                                    }`}
                                >
                                    {sheetConnectMessage.type === 'success' ? (
                                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                                    ) : (
                                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                                    )}
                                    <div className="flex-1 font-medium">{sheetConnectMessage.text}</div>
                                </div>
                            )}

                            {/* Section 1: How to connect (Google Service Account sharing) */}
                            <div
                                className={`p-3.5 rounded-xl border space-y-2.5 ${
                                    isDark ? 'bg-slate-800/60 border-slate-700/70' : 'bg-slate-50 border-slate-200'
                                }`}
                            >
                                <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                    <Info className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'How to Add a Yearly Spreadsheet:' : 'Panduan Menghubungkan Spreadsheet Baru:'}</span>
                                </div>
                                <ol className="list-decimal list-inside space-y-1.5 text-[11px] leading-relaxed opacity-90">
                                    <li>
                                        {isEn ? 'Create a new Google Sheet in your personal Google Drive (e.g. named ' : 'Buat file Google Sheet baru di Google Drive Anda (contoh: '}
                                        <span className={`font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>Telunas Issue Tracker - 2025</span>).
                                    </li>
                                    <li>
                                        {isEn ? "Click 'Share' on your Google Sheet and invite this Service Account bot as " : "Klik tombol 'Share' (Bagikan) dan tambahkan bot Service Account ini sebagai "}
                                        <span className={`font-bold underline ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>Editor</span>:
                                    </li>
                                </ol>

                                {/* Monospace Bot Email Box with 1-Click Copy */}
                                <div className="flex items-center gap-2 pt-1">
                                    <div
                                        className={`flex-1 font-mono text-[11px] px-3 py-2 rounded-lg border truncate select-all ${
                                            isDark ? 'bg-slate-950 border-slate-700 text-emerald-400' : 'bg-white border-slate-300 text-emerald-700'
                                        }`}
                                    >
                                        {botEmail}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleCopyBotEmail}
                                        className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs transition-colors duration-150 ${
                                            copiedBotEmail
                                                ? 'bg-emerald-600 text-white'
                                                : isDark
                                                ? 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                                                : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                        }`}
                                    >
                                        {copiedBotEmail ? (
                                            <>
                                                <CheckCheck className="w-3.5 h-3.5" />
                                                <span>{isEn ? 'Copied!' : 'Tersalin!'}</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="w-3.5 h-3.5" />
                                                <span>{isEn ? 'Copy Email' : 'Salin Email'}</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                                <p className={`text-[10px] italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn
                                        ? 'Once shared, our bot will automatically create 12 monthly tabs (Januari - Desember), apply standard teal headers, and sync the tickets.'
                                        : 'Setelah dibagikan, bot otomatis membuat 12 tab bulanan (Januari - Desember), menerapkan header teal standar, dan menyinkronkan tiket.'}
                                </p>
                            </div>

                            {/* Section 2: Form to Connect */}
                            <form
                                onSubmit={handleConnectSheet}
                                className={`p-3.5 rounded-xl border space-y-3 ${
                                    isDark ? 'bg-slate-800/40 border-slate-700/70' : 'bg-slate-50/70 border-slate-200'
                                }`}
                            >
                                <h4 className="font-bold flex items-center gap-1.5">
                                    <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>{isEn ? 'Connect New Year Spreadsheet' : 'Hubungkan Spreadsheet Tahun Baru'}</span>
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                                    <div className="sm:col-span-2">
                                        <label className={`block text-[10px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                            {isEn ? 'Year (Search or Type)' : 'Tahun (Cari atau Ketik)'}
                                        </label>
                                        <div className="relative" ref={yearComboboxRef}>
                                            <button
                                                type="button"
                                                disabled={isConnectingSheet}
                                                onClick={() => {
                                                    setIsYearDropdownOpen(!isYearDropdownOpen);
                                                    setYearSearchQuery('');
                                                }}
                                                className={`w-full px-3 py-2 rounded-lg text-xs font-semibold border flex items-center justify-between gap-1.5 transition-colors duration-150 text-left cursor-pointer ${
                                                    isDark
                                                        ? 'bg-slate-900 border-slate-700 text-white hover:border-slate-500'
                                                        : 'bg-white border-slate-300 text-slate-800 hover:border-slate-400'
                                                }`}
                                            >
                                                <span className="truncate flex items-center gap-1.5 min-w-0">
                                                    <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                    <span className="font-bold text-xs">{selectedYearInfo.year}</span>
                                                    <span
                                                        className={`text-[10px] px-1.5 py-0.5 rounded font-normal truncate ${
                                                            selectedYearInfo.isDefault
                                                                ? 'bg-emerald-500/20 text-emerald-300'
                                                                : selectedYearInfo.isConnected
                                                                ? 'bg-teal-500/20 text-teal-300'
                                                                : 'bg-blue-500/20 text-blue-300'
                                                        }`}
                                                    >
                                                        {selectedYearInfo.isDefault
                                                            ? (isEn ? 'Default' : 'Default')
                                                            : selectedYearInfo.isConnected
                                                            ? (isEn ? 'Connected' : 'Terhubung')
                                                            : (isEn ? '+ Ready' : '+ Siap Dihubungkan')}
                                                    </span>
                                                </span>
                                                <ChevronDown
                                                    className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform ${
                                                        isYearDropdownOpen ? 'rotate-180' : ''
                                                    }`}
                                                />
                                            </button>

                                            {/* Dropdown Menu with Search */}
                                            {isYearDropdownOpen && (
                                                <div
                                                    className={`absolute left-0 mt-1 w-full min-w-[260px] rounded-xl border shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 backdrop-blur-xl ${
                                                        isDark
                                                            ? 'bg-slate-900/95 border-slate-700 text-white'
                                                            : 'bg-white/95 border-slate-200 text-slate-900'
                                                    }`}
                                                >
                                                    {/* Search Input Box */}
                                                    <div className="relative mb-2">
                                                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                                        <input
                                                            type="text"
                                                            autoFocus
                                                            value={yearSearchQuery}
                                                            onChange={(e) => setYearSearchQuery(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    if (filteredConnectionYears.length > 0) {
                                                                        setNewSheetYear(filteredConnectionYears[0].year);
                                                                        setIsYearDropdownOpen(false);
                                                                        setYearSearchQuery('');
                                                                    }
                                                                }
                                                            }}
                                                            placeholder={isEn ? 'Search or type year (e.g. 2090)...' : 'Cari / ketik tahun (cth: 2090)...'}
                                                            className={`w-full pl-8 pr-7 py-1.5 rounded-lg text-xs border outline-none font-medium ${
                                                                isDark
                                                                    ? 'bg-slate-950/80 border-slate-700 text-white placeholder-slate-500 focus:border-emerald-500'
                                                                    : 'bg-slate-100 border-slate-300 text-slate-800 placeholder-slate-400 focus:border-emerald-500'
                                                            }`}
                                                        />
                                                        {yearSearchQuery && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setYearSearchQuery('')}
                                                                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white"
                                                            >
                                                                <X className="w-3 h-3" />
                                                            </button>
                                                        )}
                                                    </div>

                                                    {/* List of Years */}
                                                    <div className="max-h-48 overflow-y-auto space-y-0.5 pr-1 text-xs">
                                                        {filteredConnectionYears.length === 0 ? (
                                                            <div className="py-3 px-2 text-center text-[11px] text-slate-400">
                                                                {isEn
                                                                    ? 'No year matching. Type a 4-digit year like 2090.'
                                                                    : 'Tahun tidak ditemukan. Ketik 4 digit tahun misal 2090.'}
                                                            </div>
                                                        ) : (
                                                            filteredConnectionYears.map((item) => {
                                                                const isSelected = String(newSheetYear) === item.year;
                                                                return (
                                                                    <button
                                                                        key={item.year}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setNewSheetYear(item.year);
                                                                            setIsYearDropdownOpen(false);
                                                                            setYearSearchQuery('');
                                                                        }}
                                                                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                                                                            isSelected
                                                                                ? 'bg-emerald-600/20 text-emerald-300 font-bold border border-emerald-500/30'
                                                                                : isDark
                                                                                ? 'hover:bg-slate-800 text-slate-200'
                                                                                : 'hover:bg-slate-100 text-slate-800'
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2 truncate">
                                                                            <span className="font-mono font-bold text-xs">{item.year}</span>
                                                                            <span
                                                                                className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${
                                                                                    item.isDefault
                                                                                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                                                                        : item.isConnected
                                                                                        ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                                                                                        : 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                                                                                }`}
                                                                            >
                                                                                {item.isDefault
                                                                                    ? (isEn ? 'Default 2026' : 'Default 2026')
                                                                                    : item.isConnected
                                                                                    ? (isEn ? 'Connected' : 'Terhubung')
                                                                                    : (isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan')}
                                                                            </span>
                                                                        </div>
                                                                        {isSelected && (
                                                                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1.5" />
                                                                        )}
                                                                    </button>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="sm:col-span-3">
                                        <label className={`block text-[10px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                            {isEn ? 'Google Spreadsheet URL or Sheet ID' : 'URL atau ID Google Spreadsheet'}
                                        </label>
                                        <input
                                            type="text"
                                            value={newSheetUrl}
                                            onChange={(e) => setNewSheetUrl(e.target.value)}
                                            placeholder="https://docs.google.com/spreadsheets/d/1.../edit"
                                            className={`w-full px-3 py-2 rounded-lg text-xs border font-mono ${
                                                isDark ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'
                                            }`}
                                        />
                                    </div>
                                </div>
                                <div className="flex justify-end pt-1">
                                    <button
                                        type="submit"
                                        disabled={isConnectingSheet}
                                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow-sm transition-colors duration-150 cursor-pointer"
                                    >
                                        {isConnectingSheet ? (
                                            <>
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                <span>{isEn ? 'Configuring 12 tabs & syncing...' : 'Menyiapkan 12 tab & sinkronisasi...'}</span>
                                            </>
                                        ) : (
                                            <>
                                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                                <span>{isEn ? 'Connect & Auto-Format 12 Tabs' : 'Hubungkan & Format 12 Tab'}</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            </form>

                            {/* Section 3: List of Connected Yearly Spreadsheets */}
                            <div className="space-y-2 pt-1">
                                <h4 className="font-bold flex items-center justify-between text-xs">
                                    <span className="flex items-center gap-1.5">
                                        <Layers className="w-3.5 h-3.5 text-sky-400" />
                                        <span>{isEn ? 'Connected Yearly Spreadsheets' : 'Spreadsheet Tahunan Terhubung'}</span>
                                    </span>
                                    <span className="text-[10px] opacity-75">
                                        {Object.keys(yearlySpreadsheets).length} {isEn ? 'connected' : 'terhubung'}
                                    </span>
                                </h4>

                                <div className="space-y-2">
                                    {Object.entries(yearlySpreadsheets).map(([year, info]) => (
                                        <div
                                            key={year}
                                            className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                                isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                            }`}
                                        >
                                            <div className="space-y-1 min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-bold text-sm text-emerald-400">
                                                        {year}
                                                    </span>
                                                    {info.title && (
                                                        <span className={`text-xs font-semibold truncate max-w-xs ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                            • {info.title}
                                                        </span>
                                                    )}
                                                    {info.is_default ? (
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                                            isDark ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300' : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                                        }`}>
                                                            {isEn ? 'Default / Live' : 'Utama / Aktif'}
                                                        </span>
                                                    ) : (
                                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                                            isDark ? 'bg-sky-950/80 border-sky-700 text-sky-300' : 'bg-sky-100 border-sky-300 text-sky-800'
                                                        }`}>
                                                            {isEn ? 'Connected' : 'Terkoneksi'}
                                                        </span>
                                                    )}
                                                    <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        12 {isEn ? 'monthly tabs ready' : 'tab bulanan siap'}
                                                        {info.synced_issues_count !== undefined && (
                                                            <span className={`ml-1 font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                                ({info.synced_issues_count} {isEn ? 'issues synced' : 'tiket disinkronkan'})
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>
                                                <div className={`text-[10px] font-mono truncate max-w-md ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    ID: {info.spreadsheet_id}
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 self-end sm:self-center">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setIsSpreadsheetModalOpen(false);
                                                        setPullSheetYear(Number(year));
                                                    }}
                                                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold text-xs transition-colors duration-150 cursor-pointer ${
                                                        isDark
                                                            ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300'
                                                            : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-700'
                                                    }`}
                                                    title={isEn ? `Preview safe text edits from ${year} Sheet` : `Tinjau perubahan teks aman dari Sheet ${year}`}
                                                >
                                                    <DownloadCloud className="w-3 h-3" />
                                                    <span>{isEn ? 'Pull Edits' : 'Tarik Edit'}</span>
                                                </button>
                                                <a
                                                    href={info.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold text-xs transition-colors duration-150"
                                                >
                                                    <span>{isEn ? 'Open Sheet' : 'Buka Sheet'}</span>
                                                    <ExternalLink className="w-3 h-3" />
                                                </a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className={`px-5 py-3.5 border-t flex justify-end shrink-0 ${
                            isDark ? 'border-slate-700/70' : 'border-slate-200'
                        }`}>
                            <button
                                type="button"
                                onClick={() => setIsSpreadsheetModalOpen(false)}
                                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                }`}
                            >
                                {isEn ? 'Close' : 'Tutup'}
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* PULL SAFE EDITS FROM ISSUES GOOGLE SHEET MODAL (OPTION 1 - ADMIN ONLY) */}
            {isAdmin && pullSheetYear !== null && (
                <Suspense fallback={null}>
                    <PullIssueSheetEditsModal
                        open={pullSheetYear !== null}
                        onOpenChange={(isOpen) => {
                            if (!isOpen) setPullSheetYear(null);
                        }}
                        year={pullSheetYear}
                        availableYears={
                            Object.keys(yearlySpreadsheets || {}).length > 0
                                ? Object.keys(yearlySpreadsheets)
                                : availableYears
                        }
                        onYearChange={(nextYear) => setPullSheetYear(nextYear)}
                        isDark={isDark}
                        lang={lang}
                    />
                </Suspense>
            )}

            {/* OFFICIAL TELUNAS LANDSCAPE PDF EXPORT MODAL WITH LIVE PREVIEW */}
            {canExportReports && isExportPdfModalOpen && (
                <Suspense fallback={null}>
                    <ExportPdfModal
                        open={isExportPdfModalOpen}
                        onOpenChange={setIsExportPdfModalOpen}
                        issues={filteredIssues}
                        allIssues={issues}
                        initialYear={selectedYear}
                        initialTimeRange={timeRange}
                        availableYears={availableYears}
                        departments={departments}
                        timeLabel={timeLabels[timeRange] || timeRange}
                        stats={stats}
                        deptTargetData={deptMetrics.targetList}
                        hotspotList={[]}
                    />
                </Suspense>
            )}
        </div>
    );
}
