import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
    MapPin,
    Plus,
    ZoomIn,
    ZoomOut,
    RotateCcw,
    Search,
    Calendar,
    CheckCircle2,
    Clock,
    AlertCircle,
    User,
    Layers,
    X,
    Link as LinkIcon,
    Unlink,
    Trash2,
    Compass,
    Check,
    PanelRightClose,
    PanelRightOpen,
    ArrowRight,
    HelpCircle,
    Filter,
    SlidersHorizontal,
    Lock,
    Hand,
    Building2,
    ChevronDown,
} from 'lucide-react';
import axios from 'axios';
import { router } from '@inertiajs/react';
import { useTextSize } from '@/hooks/useTextSize';
import { formatDepartmentDisplay } from '@/constants/staff';
import LocationPickerFields from '@/Components/CampusFix/LocationPickerFields';
import {
    findNearestMapArea,
    buildProximityPinLabel,
    buildProximitySpecificPrefix,
    computeVisualMapDistance,
    getAreaMapPin,
    findMatchingAreaOption,
    composeLocationString,
} from '@/constants/locations';

const MIN_MAP_ZOOM = 0.65;
const MAX_MAP_ZOOM = 3.5;

export default function LeanInteractiveMapView({
    issues = [],
    currentUser = null,
    onSelectIssue = () => {},
    onOpenCreateIssue = () => {},
    focusedIssueId = null,
    onClearFocusIssue = () => {},
    initialPendingPinIssue = null,
    onClearPendingPinIssue = () => {},
    clearDraftSignal = 0,
    isDark = true,
    isEn = false,
}) {
    const { isLarge: isLargeText } = useTextSize();

    const getMapStatusMeta = useCallback((status) => {
        if (status === 'open') {
            return {
                dot: 'bg-rose-500',
                pill: isDark ? 'text-rose-300 border-rose-500/30 bg-rose-950/50' : 'text-rose-700 border-rose-200 bg-rose-50',
                label: isEn ? 'Open' : 'Baru',
            };
        }
        if (status === 'in_progress') {
            return {
                dot: 'bg-amber-500',
                pill: isDark ? 'text-amber-300 border-amber-500/30 bg-amber-950/50' : 'text-amber-700 border-amber-200 bg-amber-50',
                label: isEn ? 'In Progress' : 'Dikerjakan',
            };
        }
        if (status === 'pending') {
            return {
                dot: 'bg-sky-500',
                pill: isDark ? 'text-sky-300 border-sky-500/30 bg-sky-950/50' : 'text-sky-700 border-sky-200 bg-sky-50',
                label: 'Pending',
            };
        }
        return {
            dot: 'bg-emerald-500',
            pill: isDark ? 'text-emerald-300 border-emerald-500/30 bg-emerald-950/50' : 'text-emerald-700 border-emerald-200 bg-emerald-50',
            label: isEn ? 'Resolved' : 'Selesai',
        };
    }, [isDark, isEn]);

    // 1. Resort selection: TPI (default) or TBR (persisted in localStorage)
    const [activeResort, setActiveResort] = useState(() => {
        if (typeof window !== 'undefined') {
            try {
                const saved = localStorage.getItem('lean_erp_resort');
                if (saved === 'TBR' || saved === 'TPI') return saved;
            } catch (err) {
                console.warn('[LeanInteractiveMapView] Failed reading lean_erp_resort:', err);
            }
        }
        return 'TPI';
    });

    useEffect(() => {
        if (typeof window !== 'undefined' && activeResort) {
            try {
                localStorage.setItem('lean_erp_resort', activeResort);
            } catch (err) {
                console.warn('[LeanInteractiveMapView] Failed writing lean_erp_resort:', err);
            }
        }
    }, [activeResort]);

    // 2. Interaction mode: 'navigate' vs 'pin'
    const [interactionMode, setInteractionMode] = useState('navigate');

    // 3. Zoom & Pan State
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0, hasMoved: false });
    const canvasContainerRef = useRef(null);
    const mapImageRef = useRef(null);
    const zoomRef = useRef(zoom);
    const panRef = useRef(pan);
    zoomRef.current = zoom;
    panRef.current = pan;

    const clampPan = useCallback((rawX, rawY, targetZoom) => {
        const container = canvasContainerRef.current;
        const img = mapImageRef.current;
        if (!container || !img) {
            return { x: Math.round(rawX), y: Math.round(rawY) };
        }
        const containerW = container.clientWidth || 800;
        const containerH = container.clientHeight || 600;
        const scaledImgW = (img.offsetWidth || 1280) * targetZoom;
        const scaledImgH = (img.offsetHeight || 600) * targetZoom;

        const maxPanX = Math.max(containerW * 0.35, scaledImgW / 2 + containerW * 0.15);
        const maxPanY = Math.max(containerH * 0.35, scaledImgH / 2 + containerH * 0.15);

        return {
            x: Math.round(Math.max(-maxPanX, Math.min(maxPanX, rawX))),
            y: Math.round(Math.max(-maxPanY, Math.min(maxPanY, rawY))),
        };
    }, []);

    useEffect(() => {
        const container = canvasContainerRef.current;
        if (!container) return undefined;

        const handleWheel = (e) => {
            e.preventDefault();
            const prevZoom = zoomRef.current;
            const prevPan = panRef.current;
            const normalizedDelta = Math.max(-120, Math.min(120, e.deltaY));
            const factor = Math.exp(-normalizedDelta * 0.0022);
            const nextZoom = Math.min(
                MAX_MAP_ZOOM,
                Math.max(MIN_MAP_ZOOM, Math.round(prevZoom * factor * 100) / 100)
            );
            if (nextZoom === prevZoom) return;

            const rect = container.getBoundingClientRect();
            const cursorX = e.clientX - (rect.left + rect.width / 2);
            const cursorY = e.clientY - (rect.top + rect.height / 2);
            const ratio = nextZoom / prevZoom;

            const rawPanX = cursorX - (cursorX - prevPan.x) * ratio;
            const rawPanY = cursorY - (cursorY - prevPan.y) * ratio;
            const nextPan = clampPan(rawPanX, rawPanY, nextZoom);

            zoomRef.current = nextZoom;
            panRef.current = nextPan;
            setZoom(nextZoom);
            setPan(nextPan);
        };

        container.addEventListener('wheel', handleWheel, { passive: false });
        return () => container.removeEventListener('wheel', handleWheel);
    }, [clampPan]);

    // 4. Filters: Time, Department, Status
    const [timeFilter, setTimeFilter] = useState('all_active'); // 'all_active', '24h', '7d', '30d', 'custom'
    const [customStartDate, setCustomStartDate] = useState('');
    const [customEndDate, setCustomEndDate] = useState('');
    const [selectedDeptFilter, setSelectedDeptFilter] = useState(() => {
        if (typeof window !== 'undefined') {
            try {
                const saved = localStorage.getItem('lean_erp_selected_dept');
                if (saved) return saved;
            } catch (err) {
                console.warn('[LeanInteractiveMapView] Failed reading lean_erp_selected_dept:', err);
            }
        }
        return 'all';
    });

    useEffect(() => {
        if (typeof window !== 'undefined' && selectedDeptFilter) {
            try {
                localStorage.setItem('lean_erp_selected_dept', selectedDeptFilter);
            } catch (err) {
                console.warn('[LeanInteractiveMapView] Failed writing lean_erp_selected_dept:', err);
            }
        }
    }, [selectedDeptFilter]);
    const [selectedStatusFilter, setSelectedStatusFilter] = useState('all'); // 'all', 'open', 'in_progress', 'pending', 'resolved'
    const [showMobileFilters, setShowMobileFilters] = useState(false);
    const [openFilterMenu, setOpenFilterMenu] = useState(null); // null | 'time' | 'dept' | 'status'
    const filterMenusRef = useRef(null);

    useEffect(() => {
        if (!openFilterMenu) return undefined;

        const handleMouseDown = (event) => {
            if (!filterMenusRef.current?.contains(event.target)) {
                setOpenFilterMenu(null);
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOpenFilterMenu(null);
            }
        };

        document.addEventListener('mousedown', handleMouseDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleMouseDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [openFilterMenu]);

    const toggleFilterMenu = (key) => {
        setOpenFilterMenu((prev) => (prev === key ? null : key));
    };

    // 5. Sidebar Tray & Direct Pinning State
    const [showSidebar, setShowSidebar] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
    const [sidebarTab, setSidebarTab] = useState('unmapped'); // 'unmapped' | 'pinned'
    const [sidebarSearch, setSidebarSearch] = useState('');

    // Specific issue waiting to be placed onto the map via click
    const [pendingIssueToPin, setPendingIssueToPin] = useState(null);

    // Single-issue Isolation State (Focus on Map)
    const [isolatedIssueId, setIsolatedIssueId] = useState(() => focusedIssueId || null);

    useEffect(() => {
        if (focusedIssueId) {
            setIsolatedIssueId(focusedIssueId);
        }
    }, [focusedIssueId]);

    const handleClearIsolation = useCallback(() => {
        setIsolatedIssueId(null);
        onClearFocusIssue();
    }, [onClearFocusIssue]);

    const isolatedIssue = useMemo(() => {
        if (!isolatedIssueId) return null;
        return issues.find((i) => String(i.id) === String(isolatedIssueId)) || null;
    }, [issues, isolatedIssueId]);

    // Helper to check if an issue was resolved today (WIB timezone Asia/Jakarta)
    const isResolvedTodayWib = useCallback((iss) => {
        if (!iss || iss.status !== 'resolved') return false;
        const resolvedDateStr = iss.resolved_at || iss.updated_at;
        if (!resolvedDateStr) return false;
        const d = new Date(resolvedDateStr);
        if (isNaN(d.getTime())) return false;
        const resolvedDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
        const todayDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
        return resolvedDay === todayDay;
    }, []);

    // 6. Selected Pin / Coordinates Drawer State & Draft 2-Way Location State
    const [activeSelection, setActiveSelection] = useState(null);
    const [customPinLabel, setCustomPinLabel] = useState('');
    const [unmappedSearch, setUnmappedSearch] = useState('');
    const [isPinningLoading, setIsPinningLoading] = useState(false);
    const [draftArea, setDraftArea] = useState('');
    const [draftAreaOrigin, setDraftAreaOrigin] = useState(null); // 'dropdown' | 'map' | null
    const [draftSpecific, setDraftSpecific] = useState('');
    const [draftAutoSpecificText, setDraftAutoSpecificText] = useState('');
    const [draftPinSource, setDraftPinSource] = useState('manual'); // 'auto' | 'manual'
    const [draftPinProximity, setDraftPinProximity] = useState(null);

    const resetDraftStates = useCallback(() => {
        setDraftArea('');
        setDraftAreaOrigin(null);
        setDraftSpecific('');
        setDraftAutoSpecificText('');
        setDraftPinSource('manual');
        setDraftPinProximity(null);
        setCustomPinLabel('');
    }, []);

    const syncDraftAutoSpecific = (nextAutoText) => {
        if (String(draftSpecific || '').trim() === '' || draftSpecific === draftAutoSpecificText) {
            setDraftSpecific(nextAutoText);
        }
        setDraftAutoSpecificText(nextAutoText);
    };

    const focusMapCoordinate = useCallback((targetX, targetY, targetZoom = 1.75) => {
        setZoom(targetZoom);
        zoomRef.current = targetZoom;
        const applyCenter = () => {
            if (!mapImageRef.current) return;
            const img = mapImageRef.current;
            const imgW = img.offsetWidth || 1000;
            const imgH = img.offsetHeight || 600;
            const targetPixelX = (targetX / 100) * imgW;
            const targetPixelY = (targetY / 100) * imgH;
            const newPanX = (imgW / 2 - targetPixelX) * targetZoom;
            const newPanY = (imgH / 2 - targetPixelY) * targetZoom;
            const clamped = clampPan(newPanX, newPanY, targetZoom);
            panRef.current = clamped;
            setPan(clamped);
        };
        if (mapImageRef.current && mapImageRef.current.offsetWidth > 0) {
            applyCenter();
        } else if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(applyCenter);
        }
    }, [clampPan]);

    useEffect(() => {
        if (!clearDraftSignal) return;
        setActiveSelection(null);
        resetDraftStates();
        setInteractionMode('navigate');
    }, [clearDraftSignal, resetDraftStates]);

    // Auto-center, switch resort, and activate selection when focused/isolated issue changes
    useEffect(() => {
        if (!isolatedIssue) return;

        const targetResort = (isolatedIssue.map_resort || 'TPI').toUpperCase();
        if (targetResort !== activeResort.toUpperCase()) {
            setActiveResort(targetResort);
        }

        const ix = parseFloat(isolatedIssue.map_x);
        const iy = parseFloat(isolatedIssue.map_y);
        if (isNaN(ix) || isNaN(iy)) return;

        setActiveSelection({
            type: 'cluster',
            resort: targetResort,
            x: ix,
            y: iy,
            issues: [isolatedIssue],
            label: isolatedIssue.map_label || isolatedIssue.location || isolatedIssue.title,
        });
        setCustomPinLabel(isolatedIssue.map_label || '');

        const targetZoom = 1.8;
        setZoom(targetZoom);

        const timer = setTimeout(() => {
            if (mapImageRef.current) {
                const img = mapImageRef.current;
                const imgW = img.offsetWidth || 1000;
                const imgH = img.offsetHeight || 600;
                const targetPixelX = (ix / 100) * imgW;
                const targetPixelY = (iy / 100) * imgH;

                const newPanX = (imgW / 2 - targetPixelX) * targetZoom;
                const newPanY = (imgH / 2 - targetPixelY) * targetZoom;
                const clamped = clampPan(newPanX, newPanY, targetZoom);

                zoomRef.current = targetZoom;
                panRef.current = clamped;
                setPan(clamped);
            }
        }, 120);

        return () => clearTimeout(timer);
    }, [isolatedIssue, activeResort, clampPan]);

    // 7. Toast Notification
    const [toastMessage, setToastMessage] = useState(null);
    const showToast = useCallback((msg, type = 'success') => {
        setToastMessage({ msg, type });
        setTimeout(() => setToastMessage(null), 4000);
    }, []);

    // Auto-activate pin placement when navigated from detail modal with an unpinned issue
    useEffect(() => {
        if (!initialPendingPinIssue) return;

        const locUpper = (initialPendingPinIssue.location || '').toUpperCase();
        let targetResort = (initialPendingPinIssue.map_resort || '').toUpperCase();
        if (targetResort !== 'TPI' && targetResort !== 'TBR') {
            if (locUpper.includes('TBR') || locUpper.includes('BEACH') || locUpper.includes('PRIVATE')) {
                targetResort = 'TBR';
            } else {
                targetResort = 'TPI';
            }
        }

        if (targetResort !== activeResort.toUpperCase()) {
            setActiveResort(targetResort);
        }

        setPendingIssueToPin(initialPendingPinIssue);
        setInteractionMode('pin');

        showToast(
            isEn
                ? `Click on the ${targetResort} map to place pin for #${initialPendingPinIssue.issue_code || initialPendingPinIssue.id}`
                : `Klik pada denah ${targetResort} untuk meletakkan pin #${initialPendingPinIssue.issue_code || initialPendingPinIssue.id}`,
            'info'
        );

        onClearPendingPinIssue();
    }, [initialPendingPinIssue, activeResort, isEn, onClearPendingPinIssue, showToast]);

    // Department & Admin helpers
    const userDept = currentUser?.department || '';
    const isAdmin = currentUser?.is_admin || (currentUser?.role && currentUser.role.toLowerCase() === 'admin');

    // Check if current user is authorized to place/update pin for this issue
    const canManageIssuePin = useCallback((iss) => {
        if (!iss) return false;
        if (isAdmin) return true;
        if (!userDept) return false;
        const targets = Array.isArray(iss.target_departments)
            ? iss.target_departments
            : (iss.department ? [iss.department] : []);
        const matchesTarget = targets.some((d) => d && d.toLowerCase() === userDept.toLowerCase());
        const matchesReporter = iss.reporter_dept && iss.reporter_dept.toLowerCase() === userDept.toLowerCase();
        return Boolean(matchesTarget || matchesReporter);
    }, [isAdmin, userDept]);

    // Unique departments
    const departmentsList = useMemo(() => {
        const depts = new Set();
        issues.forEach((iss) => {
            if (Array.isArray(iss.target_departments)) {
                iss.target_departments.forEach((d) => depts.add(d));
            } else if (iss.department) {
                depts.add(iss.department);
            }
        });
        return Array.from(depts).filter(Boolean).sort();
    }, [issues]);

    // Issues for current resort
    const resortIssues = useMemo(() => {
        return issues.filter((iss) => {
            const r = (iss.map_resort || 'TPI').toUpperCase();
            return r === activeResort.toUpperCase();
        });
    }, [issues, activeResort]);

    // Issues that have valid coordinates on current resort
    const pinnedIssues = useMemo(() => {
        const now = new Date().getTime();

        return resortIssues.filter((iss) => {
            if (iss.map_x === null || iss.map_x === undefined || iss.map_y === null || iss.map_y === undefined) {
                return false;
            }

            // Mode Isolasi: jika sedang memfokuskan 1 isu tertentu
            if (isolatedIssueId) {
                return String(iss.id) === String(isolatedIssueId);
            }

            if (selectedDeptFilter !== 'all') {
                const depts = Array.isArray(iss.target_departments) ? iss.target_departments : [iss.department];
                if (!depts.includes(selectedDeptFilter)) return false;
            }

            if (selectedStatusFilter !== 'all') {
                if (iss.status !== selectedStatusFilter) return false;
            }

            const createdAt = iss.created_at ? new Date(iss.created_at).getTime() : now;
            if (timeFilter === 'all_active') {
                // Jika user secara eksplisit memilih status resolved di dropdown filter
                if (selectedStatusFilter === 'resolved') {
                    return true;
                }
                // Default: Isu aktif selalu tampil. Isu resolved hanya tampil jika diselesaikan HARI INI (WIB).
                // Besoknya otomatis hilang dari peta.
                if (iss.status === 'resolved') {
                    return isResolvedTodayWib(iss);
                }
                return true;
            } else if (timeFilter === '24h') {
                return (now - createdAt) / (1000 * 60 * 60) <= 24;
            } else if (timeFilter === '7d') {
                return (now - createdAt) / (1000 * 60 * 60 * 24) <= 7;
            } else if (timeFilter === '30d') {
                return (now - createdAt) / (1000 * 60 * 60 * 24) <= 30;
            } else if (timeFilter === 'custom') {
                if (customStartDate && createdAt < new Date(customStartDate).getTime()) return false;
                if (customEndDate && createdAt > new Date(customEndDate).setHours(23, 59, 59, 999)) return false;
            }

            return true;
        });
    }, [resortIssues, isolatedIssueId, selectedDeptFilter, selectedStatusFilter, timeFilter, customStartDate, customEndDate, isResolvedTodayWib]);

    // Issues without coordinates (unmapped) for current resort
    const unmappedIssues = useMemo(() => {
        return resortIssues.filter((iss) => {
            const hasCoords = iss.map_x !== null && iss.map_x !== undefined && iss.map_y !== null && iss.map_y !== undefined;
            if (hasCoords) return false;
            if (iss.status === 'resolved') return false;

            if (sidebarSearch.trim()) {
                const q = sidebarSearch.toLowerCase();
                const code = (iss.issue_code || '').toLowerCase();
                const title = (iss.title || '').toLowerCase();
                const loc = (iss.location || '').toLowerCase();
                return code.includes(q) || title.includes(q) || loc.includes(q);
            }

            return true;
        });
    }, [resortIssues, sidebarSearch]);

    // Clustering pins within close proximity
    const clusters = useMemo(() => {
        const clusterRadius = Math.max(1.8, 3.8 / zoom);
        const clustersList = [];

        pinnedIssues.forEach((issue) => {
            const ix = parseFloat(issue.map_x);
            const iy = parseFloat(issue.map_y);
            if (isNaN(ix) || isNaN(iy)) return;

            let found = null;
            for (const c of clustersList) {
                const dist = Math.hypot(c.x - ix, c.y - iy);
                if (dist <= clusterRadius) {
                    found = c;
                    break;
                }
            }

            if (found) {
                found.issues.push(issue);
                const count = found.issues.length;
                found.x = (found.x * (count - 1) + ix) / count;
                found.y = (found.y * (count - 1) + iy) / count;
            } else {
                clustersList.push({
                    id: `cluster-${issue.id}`,
                    x: ix,
                    y: iy,
                    issues: [issue],
                    label: issue.map_label || issue.location || '',
                });
            }
        });

        return clustersList;
    }, [pinnedIssues, zoom]);

    // Handle Pan & Drag on canvas
    const handleMouseDown = (e) => {
        if (e.button !== 0) return;
        setIsDragging(true);
        dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: pan.x,
            panY: pan.y,
            hasMoved: false,
        };
    };

    const handleMouseMove = (e) => {
        if (!isDragging) return;
        const dx = e.clientX - dragStartRef.current.x;
        const dy = e.clientY - dragStartRef.current.y;

        if (Math.hypot(dx, dy) > 4) {
            dragStartRef.current.hasMoved = true;
        }

        const nextPan = clampPan(
            dragStartRef.current.panX + dx,
            dragStartRef.current.panY + dy,
            zoomRef.current
        );
        panRef.current = nextPan;
        setPan(nextPan);
    };

    const handleMouseUp = () => {
        setIsDragging(false);
    };

    // Touch support for mobile pan & pinch
    const touchStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0, dist: 0, hasMoved: false });
    const handleTouchStart = (e) => {
        if (e.touches.length === 1) {
            const touch = e.touches[0];
            touchStartRef.current = {
                x: touch.clientX,
                y: touch.clientY,
                panX: pan.x,
                panY: pan.y,
                dist: 0,
                hasMoved: false,
            };
        } else if (e.touches.length === 2) {
            const dist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            touchStartRef.current.dist = dist;
        }
    };

    const handleTouchMove = (e) => {
        if (e.touches.length === 1) {
            const touch = e.touches[0];
            const dx = touch.clientX - touchStartRef.current.x;
            const dy = touch.clientY - touchStartRef.current.y;
            if (Math.hypot(dx, dy) > 6) {
                touchStartRef.current.hasMoved = true;
            }
            const nextPan = clampPan(
                touchStartRef.current.panX + dx,
                touchStartRef.current.panY + dy,
                zoomRef.current
            );
            panRef.current = nextPan;
            setPan(nextPan);
        } else if (e.touches.length === 2 && touchStartRef.current.dist > 0) {
            const newDist = Math.hypot(
                e.touches[0].clientX - e.touches[1].clientX,
                e.touches[0].clientY - e.touches[1].clientY
            );
            const scaleFactor = newDist / touchStartRef.current.dist;
            const prevZoom = zoomRef.current;
            const nextZoom = Math.min(
                MAX_MAP_ZOOM,
                Math.max(MIN_MAP_ZOOM, Math.round(prevZoom * scaleFactor * 100) / 100)
            );
            const ratio = nextZoom / prevZoom;
            const nextPan = clampPan(
                panRef.current.x * ratio,
                panRef.current.y * ratio,
                nextZoom
            );
            zoomRef.current = nextZoom;
            panRef.current = nextPan;
            setZoom(nextZoom);
            setPan(nextPan);
            touchStartRef.current.dist = newDist;
        }
    };

    // Canvas click: drop pin, attach pending issue, or open point drawer
    const handleCanvasClick = async (e) => {
        if (dragStartRef.current.hasMoved || touchStartRef.current.hasMoved) {
            return;
        }

        if (!mapImageRef.current) return;
        const rect = mapImageRef.current.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        if (clickX < 0 || clickX > rect.width || clickY < 0 || clickY > rect.height) {
            return;
        }

        const pctX = Math.round(((clickX / rect.width) * 100) * 10) / 10;
        const pctY = Math.round(((clickY / rect.height) * 100) * 10) / 10;

        // If user was placing a specific issue from the sidebar:
        if (pendingIssueToPin) {
            const pendingNearest = findNearestMapArea(activeResort, pctX, pctY);
            const pendingDetectedLabel =
                pendingNearest.tier !== 'far'
                    ? buildProximityPinLabel(pendingNearest.areaName, pendingNearest.tier, isEn)
                    : '';
            await handleAttachIssue(pendingIssueToPin.id, pctX, pctY, pendingIssueToPin.location || pendingDetectedLabel);
            setPendingIssueToPin(null);
            setInteractionMode('navigate');
            return;
        }

        // If not in 'pin' mode, clicking the empty map canvas dismisses active pin selection
        if (interactionMode !== 'pin') {
            if (activeSelection) {
                setActiveSelection(null);
                setCustomPinLabel('');
            }
            return;
        }

        const nearbyIssues = pinnedIssues.filter((iss) => {
            const dx = parseFloat(iss.map_x) - pctX;
            const dy = parseFloat(iss.map_y) - pctY;
            return Math.hypot(dx, dy) <= 3.5;
        });

        if (nearbyIssues.length > 0) {
            const clusterLabel = nearbyIssues[0]?.map_label || nearbyIssues[0]?.location || '';
            setActiveSelection({
                type: 'cluster',
                resort: activeResort,
                x: pctX,
                y: pctY,
                issues: nearbyIssues,
                label: clusterLabel,
            });
            setCustomPinLabel(clusterLabel);
            setShowSidebar(true);
            return;
        }

        const nearest = findNearestMapArea(activeResort, pctX, pctY);
        const coLocated = nearest.coLocatedAreas || [];

        if (nearest.tier === 'far') {
            const farLabel = buildProximityPinLabel(null, 'far', isEn);
            setDraftPinSource('manual');
            setDraftPinProximity({ tier: 'far', nearestArea: null, suggestedSwitchArea: null, coLocatedAreas: [] });
            syncDraftAutoSpecific('');
            setCustomPinLabel(farLabel);
            setActiveSelection({
                type: 'draft',
                resort: activeResort,
                x: pctX,
                y: pctY,
                issues: [],
                label: farLabel,
            });
            setShowSidebar(true);
            return;
        }

        const isDropdownLockedOther =
            draftAreaOrigin === 'dropdown' &&
            Boolean(draftArea) &&
            draftArea !== nearest.areaName &&
            !coLocated.includes(draftArea);

        let nextArea = draftArea;
        let nextOrigin = draftAreaOrigin;
        let nextLabel = '';
        let nextAutoSpec = '';
        let nextProximity = null;

        if (isDropdownLockedOther) {
            const ownPin = getAreaMapPin(activeResort, draftArea);
            const nearOwnPin = ownPin && computeVisualMapDistance(activeResort, pctX, pctY, ownPin.x, ownPin.y) <= 4.5;
            nextLabel = nearOwnPin
                ? buildProximityPinLabel(draftArea, 'nearby', isEn)
                : buildProximityPinLabel(nearest.areaName, nearest.tier, isEn);
            nextAutoSpec = nearOwnPin ? buildProximitySpecificPrefix(draftArea, isEn) : '';
            nextProximity = {
                tier: nearest.tier,
                nearestArea: nearest.areaName,
                suggestedSwitchArea: nearest.areaName,
                coLocatedAreas: coLocated,
            };
        } else {
            const targetArea = draftArea && coLocated.includes(draftArea) ? draftArea : nearest.areaName;
            nextArea = targetArea;
            nextOrigin = draftAreaOrigin === 'dropdown' ? 'dropdown' : 'map';
            nextLabel = buildProximityPinLabel(targetArea, nearest.tier, isEn);
            nextAutoSpec = nearest.tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '';
            nextProximity = {
                tier: nearest.tier,
                nearestArea: targetArea,
                suggestedSwitchArea: null,
                coLocatedAreas: coLocated,
            };
        }

        setDraftPinSource('manual');
        setDraftArea(nextArea || '');
        setDraftAreaOrigin(nextOrigin);
        syncDraftAutoSpecific(nextAutoSpec);
        setDraftPinProximity(nextProximity);
        setCustomPinLabel(nextLabel);
        setActiveSelection({
            type: 'draft',
            resort: activeResort,
            x: pctX,
            y: pctY,
            issues: [],
            label: nextLabel,
        });
        setShowSidebar(true);
    };

    const handleDraftMainLocChange = (nextResort) => {
        if (nextResort !== 'TPI' && nextResort !== 'TBR') return;
        setActiveResort(nextResort);
        setActiveSelection(null);
        resetDraftStates();
        setInteractionMode('pin');
    };

    const handleDraftAreaChange = (areaName) => {
        setDraftArea(areaName);
        setDraftAreaOrigin(areaName ? 'dropdown' : null);
        setDraftPinProximity(null);
        syncDraftAutoSpecific('');
        const pin = areaName ? getAreaMapPin(activeResort, areaName) : null;
        if (pin) {
            const nextLabel = pin.label || areaName;
            setDraftPinSource('auto');
            setCustomPinLabel(nextLabel);
            setActiveSelection({
                type: 'draft',
                resort: pin.resort,
                x: pin.x,
                y: pin.y,
                issues: [],
                label: nextLabel,
            });
            focusMapCoordinate(pin.x, pin.y, 1.75);
        } else if (!areaName && activeSelection?.type === 'draft') {
            const neutralLabel = buildProximityPinLabel(null, 'far', isEn);
            setDraftPinSource('manual');
            setCustomPinLabel(neutralLabel);
            setActiveSelection((prev) => (prev ? { ...prev, label: neutralLabel } : null));
        }
    };

    const handleDraftResetToAutoPin = () => {
        const pin = getAreaMapPin(activeResort, draftArea);
        if (!pin) return;
        const nextLabel = pin.label || draftArea;
        setDraftPinSource('auto');
        setDraftPinProximity(null);
        syncDraftAutoSpecific('');
        setCustomPinLabel(nextLabel);
        setActiveSelection({
            type: 'draft',
            resort: pin.resort,
            x: pin.x,
            y: pin.y,
            issues: [],
            label: nextLabel,
        });
        focusMapCoordinate(pin.x, pin.y, 1.75);
    };

    const handleAcceptDraftSuggestedArea = () => {
        const targetArea = draftPinProximity?.suggestedSwitchArea;
        if (!targetArea) return;
        const tier = draftPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        const nextLabel = buildProximityPinLabel(targetArea, tier, isEn);
        setDraftArea(targetArea);
        setDraftAreaOrigin('map');
        setCustomPinLabel(nextLabel);
        setActiveSelection((prev) => (prev ? { ...prev, label: nextLabel } : null));
        syncDraftAutoSpecific(tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '');
        setDraftPinProximity((prev) => (prev ? { ...prev, nearestArea: targetArea, suggestedSwitchArea: null } : null));
    };

    const handleSelectDraftCoLocatedArea = (areaName) => {
        if (!areaName) return;
        const tier = draftPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        const nextLabel = buildProximityPinLabel(areaName, tier, isEn);
        setDraftArea(areaName);
        setCustomPinLabel(nextLabel);
        setActiveSelection((prev) => (prev ? { ...prev, label: nextLabel } : null));
        if (tier === 'nearby') {
            syncDraftAutoSpecific(buildProximitySpecificPrefix(areaName, isEn));
        }
        setDraftPinProximity((prev) => (prev ? { ...prev, nearestArea: areaName, suggestedSwitchArea: null } : null));
    };

    // Zoom Controls
    const handleZoomIn = () => {
        const prevZoom = zoomRef.current;
        const nextZoom = Math.min(MAX_MAP_ZOOM, Math.round((prevZoom + 0.25) * 100) / 100);
        const ratio = nextZoom / prevZoom;
        const nextPan = clampPan(panRef.current.x * ratio, panRef.current.y * ratio, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
    };
    const handleZoomOut = () => {
        const prevZoom = zoomRef.current;
        const nextZoom = Math.max(MIN_MAP_ZOOM, Math.round((prevZoom - 0.25) * 100) / 100);
        const ratio = nextZoom / prevZoom;
        const nextPan = clampPan(panRef.current.x * ratio, panRef.current.y * ratio, nextZoom);
        zoomRef.current = nextZoom;
        panRef.current = nextPan;
        setZoom(nextZoom);
        setPan(nextPan);
    };
    const handleResetView = () => {
        zoomRef.current = 1;
        panRef.current = { x: 0, y: 0 };
        setZoom(1);
        setPan({ x: 0, y: 0 });
    };

    // Attach unmapped issue to coordinate
    const handleAttachIssue = async (issueId, targetX, targetY, labelText = '') => {
        const x = targetX !== undefined ? targetX : activeSelection?.x;
        const y = targetY !== undefined ? targetY : activeSelection?.y;
        if (x === undefined || y === undefined) return;

        const targetIssue = issues.find((i) => i.id === issueId);
        if (targetIssue && !canManageIssuePin(targetIssue)) {
            showToast(
                isEn
                    ? 'You do not have permission to map issues from other departments.'
                    : 'Anda tidak memiliki hak akses untuk memetakan tiket departemen lain.',
                'error'
            );
            return;
        }

        setIsPinningLoading(true);

        try {
            const res = await axios.post(`/lapangan/issues/${issueId}/pin`, {
                map_resort: activeResort,
                map_x: x,
                map_y: y,
                map_label: labelText.trim() || customPinLabel.trim() || undefined,
            });

            if (res.data.success) {
                showToast(
                    isEn
                        ? `Issue #${issueId} mapped to coordinates (${x}%, ${y}%)!`
                        : `Isu #${issueId} berhasil dipetakan di titik (${x}%, ${y}%)!`
                );
                router.reload({
                    only: ['issues'],
                    preserveScroll: true,
                    onSuccess: () => {
                        setIsPinningLoading(false);
                    },
                });
            }
        } catch (err) {
            const msg = err.response?.data?.message || err.message;
            showToast(msg, 'error');
            setIsPinningLoading(false);
        }
    };

    // Detach pin from an issue
    const handleDetachPin = async (issueId) => {
        if (!confirm(isEn ? 'Remove map pin from this issue?' : 'Lepas pin lokasi dari isu ini?')) return;
        setIsPinningLoading(true);

        try {
            const res = await axios.post(`/lapangan/issues/${issueId}/pin`, {
                clear: true,
            });

            if (res.data.success) {
                showToast(isEn ? `Pin removed from issue #${issueId}` : `Pin berhasil dilepas dari isu #${issueId}`);
                router.reload({
                    only: ['issues'],
                    preserveScroll: true,
                    onSuccess: () => {
                        setIsPinningLoading(false);
                        setActiveSelection((prev) => {
                            if (!prev) return null;
                            const remaining = prev.issues.filter((i) => i.id !== issueId);
                            if (remaining.length === 0) return null;
                            return { ...prev, issues: remaining };
                        });
                    },
                });
            }
        } catch (err) {
            const msg = err.response?.data?.message || err.message;
            showToast(msg, 'error');
            setIsPinningLoading(false);
        }
    };

    // Helper: Pin Urgency Color
    const getClusterColor = (clusterIssues) => {
        const hasOpen = clusterIssues.some((i) => i.status === 'open');
        if (hasOpen) return 'bg-rose-500 text-white ring-rose-400 border-rose-300 shadow-rose-500/40';

        const hasInProgress = clusterIssues.some((i) => i.status === 'in_progress');
        if (hasInProgress) return 'bg-amber-500 text-slate-950 ring-amber-400 border-amber-300 shadow-amber-500/40';

        const hasPending = clusterIssues.some((i) => i.status === 'pending');
        if (hasPending) return 'bg-sky-500 text-white ring-sky-400 border-sky-300 shadow-sky-500/40';

        return 'bg-emerald-500 text-white ring-emerald-400 border-emerald-300 shadow-emerald-500/40';
    };

    return (
        <div className="relative w-full flex flex-col space-y-3 pb-8 select-none">
            {/* TOAST ALERT */}
            {toastMessage && (
                <div className="fixed top-16 right-4 z-50 animate-in fade-in slide-in-from-top-4 duration-200">
                    <div
                        className={`px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-semibold border ${
                            toastMessage.type === 'error'
                                ? 'bg-rose-950/95 text-rose-200 border-rose-500/50'
                                : 'bg-emerald-950/95 text-emerald-200 border-emerald-500/50'
                        }`}
                    >
                        {toastMessage.type === 'error' ? (
                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        <span>{toastMessage.msg}</span>
                    </div>
                </div>
            )}

            {/* TOP BAR: ROW 1 (RESORT + MODES + ZOOM + SIDEBAR TOGGLE) */}
            <div
                className={`p-2 sm:p-3 rounded-2xl border shadow-md flex items-center justify-between gap-1.5 sm:gap-2 min-w-0 max-w-full ${
                    isDark ? 'bg-slate-900/90 border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-800'
                }`}
            >
                {/* 1. Resort Switcher Pill */}
                <div
                    className={`flex items-center p-1 rounded-xl border min-w-0 shrink ${
                        isDark ? 'bg-slate-950/80 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                    }`}
                >
                    <button
                        type="button"
                        onClick={() => {
                            if (isolatedIssueId) handleClearIsolation();
                            setActiveResort('TPI');
                            setActiveSelection(null);
                            resetDraftStates();
                            setPendingIssueToPin(null);
                        }}
                        className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                            activeResort === 'TPI'
                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                : isDark
                                ? 'text-slate-400 hover:text-white'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <span>
                            <span className="hidden sm:inline">Private Island (</span>TPI<span className="hidden sm:inline">)</span>
                        </span>
                        <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums ${
                                activeResort === 'TPI' ? 'bg-black/25 text-white' : (isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700')
                            }`}
                        >
                            {issues.filter((i) => (i.map_resort || 'TPI').toUpperCase() === 'TPI' && i.status !== 'resolved').length}
                        </span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (isolatedIssueId) handleClearIsolation();
                            setActiveResort('TBR');
                            setActiveSelection(null);
                            resetDraftStates();
                            setPendingIssueToPin(null);
                        }}
                        className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                            activeResort === 'TBR'
                                ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                : isDark
                                ? 'text-slate-400 hover:text-white'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <span>
                            <span className="hidden sm:inline">Beach Resort (</span>TBR<span className="hidden sm:inline">)</span>
                        </span>
                        <span
                            className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums ${
                                activeResort === 'TBR' ? 'bg-black/25 text-white' : (isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700')
                            }`}
                        >
                            {issues.filter((i) => (i.map_resort || '').toUpperCase() === 'TBR' && i.status !== 'resolved').length}
                        </span>
                    </button>
                </div>

                {/* Right controls for Desktop (LG and UP) */}
                <div className="hidden lg:flex items-center gap-2 flex-wrap">
                    {/* Interaction Mode Toggle */}
                    <div
                        className={`flex items-center p-1 rounded-xl border ${
                            isDark ? 'bg-slate-950/80 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                        }`}
                    >
                        <button
                            type="button"
                            onClick={() => {
                                setInteractionMode('navigate');
                                setPendingIssueToPin(null);
                            }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                interactionMode === 'navigate' && !pendingIssueToPin
                                    ? isDark
                                        ? 'bg-slate-700 text-white shadow-xs'
                                        : 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-300'
                                    : isDark
                                    ? 'text-slate-400 hover:text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title={isEn ? 'Pan & Inspect' : 'Navigasi & Geser'}
                        >
                            <Compass className="w-3.5 h-3.5 text-emerald-500" />
                            <span>{isEn ? 'Explore' : 'Navigasi'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setInteractionMode('pin');
                                setPendingIssueToPin(null);
                            }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                interactionMode === 'pin' || pendingIssueToPin
                                    ? 'bg-amber-500 text-slate-950 font-bold shadow-xs ring-1 ring-white/30'
                                    : 'text-amber-500 hover:text-amber-600'
                            }`}
                            title={isEn ? 'Click map anywhere to drop pin' : 'Klik denah di mana saja untuk menaruh pin'}
                        >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>{isEn ? '+ Drop Pin' : '+ Taruh Pin'}</span>
                        </button>
                    </div>

                    {/* Zoom in/out/reset */}
                    <div
                        className={`flex items-center gap-1 rounded-xl border p-1 ${
                            isDark ? 'bg-slate-950/80 border-slate-700/80' : 'bg-slate-100 border-slate-300/80'
                        }`}
                    >
                        <button
                            type="button"
                            onClick={handleZoomOut}
                            className={`p-1.5 rounded-lg transition-colors ${
                                isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                            }`}
                            title="Zoom Out (-25%)"
                        >
                            <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-1 text-xs font-mono font-bold min-w-[42px] text-center">
                            {Math.round(zoom * 100)}%
                        </span>
                        <button
                            type="button"
                            onClick={handleZoomIn}
                            className={`p-1.5 rounded-lg transition-colors ${
                                isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-white'
                            }`}
                            title="Zoom In (+25%)"
                        >
                            <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={handleResetView}
                            className={`p-1.5 rounded-lg transition-colors ml-0.5 ${
                                isDark ? 'text-slate-400 hover:text-amber-400 hover:bg-slate-800' : 'text-slate-500 hover:text-amber-600 hover:bg-white'
                            }`}
                            title="Reset Zoom (100%)"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Toggle Sidebar Tray Button */}
                    <button
                        type="button"
                        onClick={() => {
                            setShowSidebar((s) => {
                                const next = !s;
                                if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                                    setActiveSelection(null);
                                }
                                return next;
                            });
                        }}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer ${
                            showSidebar
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                                : isDark
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                        }`}
                    >
                        {showSidebar ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
                        <span className="text-xs">{isEn ? 'Tickets' : 'Daftar Isu'}</span>
                        {unmappedIssues.length > 0 && (
                            <span className="px-1.5 py-0.2 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums">
                                {unmappedIssues.length}
                            </span>
                        )}
                    </button>
                </div>

                {/* Right controls for Mobile (Icon-First Header Bar) */}
                <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                    {/* Mobile Quick Mode Toggle Icon Button */}
                    <button
                        type="button"
                        onClick={() => {
                            const next = interactionMode === 'pin' ? 'navigate' : 'pin';
                            setInteractionMode(next);
                            setPendingIssueToPin(null);
                        }}
                        className={`h-9 rounded-xl border flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 ${
                            isLargeText ? 'w-9 px-0' : 'px-2.5 gap-1 text-xs font-semibold'
                        } ${
                            interactionMode === 'pin' || pendingIssueToPin
                                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold shadow-xs ring-2 ring-amber-400/30'
                                : isDark
                                ? 'bg-slate-800 text-slate-300 border-slate-700'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                        title={
                            interactionMode === 'pin'
                                ? (isEn ? 'Pin Mode Active' : 'Mode Pin Aktif')
                                : (isEn ? 'Drop New Pin' : 'Taruh Pin Baru')
                        }
                        aria-label={
                            interactionMode === 'pin'
                                ? (isEn ? 'Pin Mode Active' : 'Mode Pin Aktif')
                                : (isEn ? 'Drop New Pin' : 'Taruh Pin Baru')
                        }
                    >
                        <MapPin className="w-3.5 h-3.5 text-inherit shrink-0" />
                        {!isLargeText && (
                            <span className="text-[11px] whitespace-nowrap">
                                {interactionMode === 'pin'
                                    ? (isEn ? 'Pin Active' : 'Pin Aktif')
                                    : (isEn ? 'Drop Pin' : 'Taruh Pin')}
                            </span>
                        )}
                    </button>

                    {/* Mobile Filter Toggle Icon Button */}
                    <button
                        type="button"
                        onClick={() => setShowMobileFilters((f) => !f)}
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 ${
                            showMobileFilters
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                                : isDark
                                ? 'bg-slate-800 text-slate-300 border-slate-700'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                        title={isEn ? 'Time & Status Filters' : 'Filter Waktu & Status'}
                        aria-label={isEn ? 'Time & Status Filters' : 'Filter Waktu & Status'}
                    >
                        <SlidersHorizontal className="w-4 h-4" />
                    </button>

                    {/* Mobile Drawer Toggle Icon Button */}
                    <button
                        type="button"
                        onClick={() => {
                            setShowSidebar((s) => {
                                const next = !s;
                                if (next) setActiveSelection(null);
                                return next;
                            });
                        }}
                        className={`h-9 min-w-[2.25rem] px-2 rounded-xl border flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer shrink-0 ${
                            showSidebar
                                ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                                : isDark
                                ? 'bg-slate-800 text-slate-300 border-slate-700'
                                : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                        title={isEn ? 'Map Issue List' : 'Daftar Isu Denah'}
                        aria-label={isEn ? 'Map Issue List' : 'Daftar Isu Denah'}
                    >
                        <Layers className="w-4 h-4 shrink-0" />
                        {unmappedIssues.length > 0 && (
                            <span className="px-1.5 py-0.2 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold tabular-nums">
                                {unmappedIssues.length}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* MAIN WORKSPACE: CANVAS (LEFT) + SIDEBAR TRAY (RIGHT) */}
            <div className="flex flex-col lg:flex-row items-stretch gap-3 w-full">
                {/* 1. UNIFIED WHITE MAP CARD (INTEGRATED HEADER STRIP + CANVAS) */}
                <div
                    className={`flex-1 min-w-0 flex flex-col rounded-2xl border shadow-lg bg-white ${
                        isDark ? 'border-slate-700/80' : 'border-slate-300'
                    }`}
                >
                    {/* INTEGRATED PURE-WHITE TOP STRIP (z-30 keeps all popovers above canvas z-10) */}
                    {(() => {
                        const mapTimeOptions = [
                            {
                                key: 'all_active',
                                label: isEn ? 'All Active (Unresolved)' : 'Semua Isu Aktif',
                                mobileLabel: isEn ? 'Active' : 'Aktif',
                            },
                            {
                                key: '24h',
                                label: isEn ? 'Last 24 Hours' : '24 Jam Terakhir',
                                mobileLabel: isEn ? '24h' : '24 Jam',
                            },
                            {
                                key: '7d',
                                label: isEn ? 'Last 7 Days' : '7 Hari Terakhir',
                                mobileLabel: isEn ? '7 Days' : '7 Hari',
                            },
                            {
                                key: '30d',
                                label: isEn ? 'Last 30 Days' : '30 Hari Terakhir',
                                mobileLabel: isEn ? '30 Days' : '30 Hari',
                            },
                        ];
                        const mapStatusOptions = [
                            { key: 'all', label: isEn ? 'All Status' : 'Semua Status', mobileLabel: 'Status', dot: null },
                            { key: 'open', label: 'Open', mobileLabel: 'Open', dot: 'bg-rose-500' },
                            { key: 'in_progress', label: isEn ? 'In Progress' : 'Dikerjakan', mobileLabel: isEn ? 'Progress' : 'Dikerjakan', dot: 'bg-sky-500' },
                            { key: 'pending', label: 'Pending', mobileLabel: 'Pending', dot: 'bg-amber-500' },
                            { key: 'resolved', label: isEn ? 'Resolved' : 'Selesai', mobileLabel: isEn ? 'Resolved' : 'Selesai', dot: 'bg-emerald-500' },
                        ];

                        const activeTimeOpt = mapTimeOptions.find((o) => o.key === timeFilter);
                        const timeDesktopLabel =
                            timeFilter === 'custom'
                                ? customStartDate && customEndDate
                                    ? `${customStartDate.slice(5)} – ${customEndDate.slice(5)}`
                                    : customStartDate || customEndDate || (isEn ? 'Custom Date' : 'Tanggal Khusus')
                                : activeTimeOpt?.label || (isEn ? 'All Active (Unresolved)' : 'Semua Isu Aktif');
                        const timeMobileLabel =
                            timeFilter === 'custom'
                                ? isEn ? 'Custom' : 'Tanggal'
                                : activeTimeOpt?.mobileLabel || (isEn ? 'Active' : 'Aktif');

                        const deptDesktopLabel =
                            selectedDeptFilter === 'all'
                                ? isEn ? 'All Departments' : 'Semua Departemen'
                                : formatDepartmentDisplay(selectedDeptFilter, isEn);
                        const deptMobileLabel =
                            selectedDeptFilter === 'all'
                                ? isEn ? 'All Dept' : 'Semua Dept'
                                : formatDepartmentDisplay(selectedDeptFilter, isEn);

                        const activeStatusOpt = mapStatusOptions.find((o) => o.key === selectedStatusFilter) || mapStatusOptions[0];
                        const popoverShellClass =
                            'absolute top-full mt-2 z-50 rounded-2xl border p-3 max-h-[75vh] overflow-y-auto backdrop-blur-xl bg-white/98 border-slate-200/90 text-slate-800 shadow-[0_18px_44px_rgba(15,23,42,0.20)]';
                        const triggerBaseClass =
                            'w-full lg:w-auto lg:h-9 text-[11px] lg:text-xs font-semibold lg:font-medium rounded-xl lg:rounded-lg pl-6 lg:pl-8 pr-5 lg:pr-7 py-1.5 focus:ring-1 focus:ring-emerald-500 cursor-pointer border flex lg:inline-flex items-center text-left relative transition-colors';

                        return (
                            <div className="relative z-30 rounded-t-2xl bg-white text-slate-800 px-2.5 sm:px-3 pt-2.5 sm:pt-3 pb-2 border-b border-slate-100 flex flex-col lg:flex-row lg:flex-wrap lg:items-center gap-2">
                                {/* Top/Left: Geser / + Taruh Pin Capsule + Mobile Compact Counters */}
                                <div className="flex items-center justify-between gap-2 shrink-0">
                                    {!isolatedIssue ? (
                                        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/90">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setInteractionMode('navigate');
                                                    setPendingIssueToPin(null);
                                                }}
                                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                                    interactionMode === 'navigate' && !pendingIssueToPin
                                                        ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                        : 'text-slate-600 hover:bg-white'
                                                }`}
                                                title={isEn ? 'Pan & inspect pins' : 'Geser & lihat pin'}
                                            >
                                                <Hand className="w-3.5 h-3.5 shrink-0" />
                                                <span>{isEn ? 'Pan' : 'Geser'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setInteractionMode('pin');
                                                    setPendingIssueToPin(null);
                                                }}
                                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                                    interactionMode === 'pin' || pendingIssueToPin
                                                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                                                        : 'text-amber-700 hover:bg-amber-50'
                                                }`}
                                                title={isEn ? 'Click directly on map to drop pin' : 'Klik langsung di denah untuk taruh pin'}
                                            >
                                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                                <span>{isEn ? '+ Drop Pin' : '+ Taruh Pin'}</span>
                                            </button>
                                        </div>
                                    ) : (
                                        <div />
                                    )}

                                    {/* Mobile Compact Counter */}
                                    <div className="flex lg:hidden items-center gap-2 text-[11px] font-semibold shrink-0">
                                        <span className="flex items-center gap-1 text-emerald-600 tabular-nums">
                                            <MapPin className="w-3 h-3 shrink-0" />
                                            <strong>{pinnedIssues.length}</strong>
                                        </span>
                                        <span className="text-slate-300">•</span>
                                        <span className="flex items-center gap-1 text-amber-600 tabular-nums">
                                            <AlertCircle className="w-3 h-3 shrink-0" />
                                            <strong>{unmappedIssues.length}</strong>
                                        </span>
                                    </div>
                                </div>

                                {/* 3-Filter Group: Equal 3-Col Grid on Mobile (collapsible), Flex Row on Desktop */}
                                <div
                                    ref={filterMenusRef}
                                    className={`${showMobileFilters ? 'grid' : 'hidden'} grid-cols-3 gap-1.5 w-full lg:flex lg:w-auto lg:items-center lg:gap-2`}
                                >
                                    {/* 1. Time Filter Popover */}
                                    <div className="relative min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleFilterMenu('time')}
                                            aria-expanded={openFilterMenu === 'time'}
                                            aria-haspopup="dialog"
                                            title={isEn ? 'Filter by Time Range' : 'Filter Rentang Waktu'}
                                            className={`${triggerBaseClass} ${
                                                timeFilter !== 'all_active'
                                                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                                                    : 'bg-slate-50/95 hover:bg-slate-100/90 border-slate-200/90 text-slate-800'
                                            }`}
                                        >
                                            <Clock className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-emerald-600 absolute left-2 lg:left-2.5 pointer-events-none shrink-0" />
                                            <span className="truncate sm:hidden">{timeMobileLabel}</span>
                                            <span className="truncate hidden sm:inline lg:max-w-[165px]">{timeDesktopLabel}</span>
                                            <ChevronDown
                                                className={`w-3 h-3 lg:w-3.5 lg:h-3.5 opacity-60 absolute right-1.5 lg:right-2 pointer-events-none shrink-0 transition-transform ${
                                                    openFilterMenu === 'time' ? 'rotate-180' : ''
                                                }`}
                                            />
                                        </button>

                                        {openFilterMenu === 'time' && (
                                            <div
                                                role="dialog"
                                                aria-label={isEn ? 'Time Filter' : 'Filter Waktu'}
                                                className={`${popoverShellClass} left-0 w-[min(320px,calc(100vw-24px))] lg:w-[320px]`}
                                            >
                                                <div className="flex items-center justify-between gap-2 mb-2.5">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 text-slate-800">
                                                        <Clock className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span>{isEn ? 'Time Filter' : 'Filter Waktu'}</span>
                                                    </span>
                                                    {timeFilter !== 'all_active' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setTimeFilter('all_active');
                                                                setCustomStartDate('');
                                                                setCustomEndDate('');
                                                                if (isolatedIssueId) handleClearIsolation();
                                                                setOpenFilterMenu(null);
                                                            }}
                                                            className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                        >
                                                            Reset
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-2 gap-1.5">
                                                    {mapTimeOptions.map((opt) => {
                                                        const isActive = timeFilter === opt.key;
                                                        return (
                                                            <button
                                                                key={opt.key}
                                                                type="button"
                                                                onClick={() => {
                                                                    setTimeFilter(opt.key);
                                                                    if (isolatedIssueId) handleClearIsolation();
                                                                    setOpenFilterMenu(null);
                                                                }}
                                                                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold text-left flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                                                                    isActive
                                                                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                                }`}
                                                            >
                                                                <span className="leading-snug">{opt.label}</span>
                                                                {isActive && <Check className="w-3 h-3 shrink-0" />}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                <div className="my-2.5 h-px bg-slate-200" />

                                                <div className="space-y-2">
                                                    <div className="text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 text-slate-500">
                                                        <Calendar className="w-3 h-3 text-emerald-600" />
                                                        <span>{isEn ? 'Custom Date Range' : 'Rentang Tanggal Khusus'}</span>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                        <input
                                                            type="date"
                                                            value={customStartDate}
                                                            onChange={(e) => {
                                                                setCustomStartDate(e.target.value);
                                                                setTimeFilter('custom');
                                                                if (isolatedIssueId) handleClearIsolation();
                                                            }}
                                                            className="w-full rounded-xl px-2 py-1.5 text-[11px] border focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50 border-slate-200 text-slate-900"
                                                        />
                                                        <input
                                                            type="date"
                                                            value={customEndDate}
                                                            onChange={(e) => {
                                                                setCustomEndDate(e.target.value);
                                                                setTimeFilter('custom');
                                                                if (isolatedIssueId) handleClearIsolation();
                                                            }}
                                                            className="w-full rounded-xl px-2 py-1.5 text-[11px] border focus:ring-1 focus:ring-emerald-500 focus:outline-none bg-slate-50 border-slate-200 text-slate-900"
                                                        />
                                                    </div>
                                                    <div className="flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => setOpenFilterMenu(null)}
                                                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-[11px] font-semibold transition-colors cursor-pointer"
                                                        >
                                                            {isEn ? 'Done' : 'Terapkan'}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* 2. Department Filter Popover (2-Column Grid) */}
                                    <div className="relative min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleFilterMenu('dept')}
                                            aria-expanded={openFilterMenu === 'dept'}
                                            aria-haspopup="dialog"
                                            title={isEn ? 'Filter by Department' : 'Filter Departemen'}
                                            className={`${triggerBaseClass} ${
                                                selectedDeptFilter !== 'all'
                                                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                                                    : 'bg-slate-50/95 hover:bg-slate-100/90 border-slate-200/90 text-slate-800'
                                            }`}
                                        >
                                            <Building2 className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-emerald-600 absolute left-2 lg:left-2.5 pointer-events-none shrink-0" />
                                            <span className="truncate sm:hidden">{deptMobileLabel}</span>
                                            <span className="truncate hidden sm:inline lg:max-w-[155px]">{deptDesktopLabel}</span>
                                            <ChevronDown
                                                className={`w-3 h-3 lg:w-3.5 lg:h-3.5 opacity-60 absolute right-1.5 lg:right-2 pointer-events-none shrink-0 transition-transform ${
                                                    openFilterMenu === 'dept' ? 'rotate-180' : ''
                                                }`}
                                            />
                                        </button>

                                        {openFilterMenu === 'dept' && (
                                            <div
                                                role="dialog"
                                                aria-label={isEn ? 'Department Filter' : 'Filter Departemen'}
                                                className={`${popoverShellClass} left-1/2 -translate-x-1/2 lg:left-0 lg:translate-x-0 w-[min(340px,calc(100vw-24px))] lg:w-[348px]`}
                                            >
                                                <div className="flex items-center justify-between gap-2 mb-2.5">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 text-slate-800">
                                                        <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span>{isEn ? 'Department' : 'Filter Departemen'}</span>
                                                    </span>
                                                    {selectedDeptFilter !== 'all' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedDeptFilter('all');
                                                                if (isolatedIssueId) handleClearIsolation();
                                                                setOpenFilterMenu(null);
                                                            }}
                                                            className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                        >
                                                            Reset
                                                        </button>
                                                    )}
                                                </div>

                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedDeptFilter('all');
                                                        if (isolatedIssueId) handleClearIsolation();
                                                        setOpenFilterMenu(null);
                                                    }}
                                                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                                                        selectedDeptFilter === 'all'
                                                            ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                    }`}
                                                >
                                                    <span className="truncate">{isEn ? 'All Departments' : 'Semua Departemen'}</span>
                                                    {selectedDeptFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
                                                </button>

                                                <div className="my-2.5 h-px bg-slate-200" />

                                                <div className="grid grid-cols-2 gap-1.5">
                                                    {departmentsList.map((d) => {
                                                        const isActive = selectedDeptFilter === d;
                                                        const displayLabel = formatDepartmentDisplay(d, isEn);
                                                        return (
                                                            <button
                                                                key={d}
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedDeptFilter(d);
                                                                    if (isolatedIssueId) handleClearIsolation();
                                                                    setOpenFilterMenu(null);
                                                                }}
                                                                title={displayLabel}
                                                                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold text-left flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                                                                    isActive
                                                                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                                }`}
                                                            >
                                                                <span className="leading-snug break-words">{displayLabel}</span>
                                                                {isActive && <Check className="w-3 h-3 shrink-0" />}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* 3. Status Filter Popover */}
                                    <div className="relative min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => toggleFilterMenu('status')}
                                            aria-expanded={openFilterMenu === 'status'}
                                            aria-haspopup="dialog"
                                            title={isEn ? 'Filter by Status' : 'Filter Status'}
                                            className={`${triggerBaseClass} ${
                                                selectedStatusFilter !== 'all'
                                                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                                                    : 'bg-slate-50/95 hover:bg-slate-100/90 border-slate-200/90 text-slate-800'
                                            }`}
                                        >
                                            <Filter className="w-3 h-3 lg:w-3.5 lg:h-3.5 text-emerald-600 absolute left-2 lg:left-2.5 pointer-events-none shrink-0" />
                                            <span className="truncate sm:hidden">{activeStatusOpt.mobileLabel}</span>
                                            <span className="truncate hidden sm:inline lg:max-w-[125px]">{activeStatusOpt.label}</span>
                                            <ChevronDown
                                                className={`w-3 h-3 lg:w-3.5 lg:h-3.5 opacity-60 absolute right-1.5 lg:right-2 pointer-events-none shrink-0 transition-transform ${
                                                    openFilterMenu === 'status' ? 'rotate-180' : ''
                                                }`}
                                            />
                                        </button>

                                        {openFilterMenu === 'status' && (
                                            <div
                                                role="dialog"
                                                aria-label={isEn ? 'Status Filter' : 'Filter Status'}
                                                className={`${popoverShellClass} right-0 lg:left-0 lg:right-auto w-[min(220px,calc(100vw-24px))] lg:w-[220px]`}
                                            >
                                                <div className="flex items-center justify-between gap-2 mb-2.5">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 text-slate-800">
                                                        <Filter className="w-3.5 h-3.5 text-emerald-600" />
                                                        <span>{isEn ? 'Status Filter' : 'Filter Status'}</span>
                                                    </span>
                                                    {selectedStatusFilter !== 'all' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedStatusFilter('all');
                                                                if (isolatedIssueId) handleClearIsolation();
                                                                setOpenFilterMenu(null);
                                                            }}
                                                            className="px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-colors cursor-pointer bg-slate-100 hover:bg-slate-200 text-slate-700"
                                                        >
                                                            Reset
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="space-y-1.5">
                                                    {mapStatusOptions.map((opt) => {
                                                        const isActive = selectedStatusFilter === opt.key;
                                                        return (
                                                            <button
                                                                key={opt.key}
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedStatusFilter(opt.key);
                                                                    if (isolatedIssueId) handleClearIsolation();
                                                                    setOpenFilterMenu(null);
                                                                }}
                                                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-[11px] font-semibold text-left transition-colors cursor-pointer ${
                                                                    isActive
                                                                        ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                                                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                                                                }`}
                                                            >
                                                                <span className="flex items-center gap-2 truncate">
                                                                    {opt.dot && (
                                                                        <span className={`w-2 h-2 rounded-full shrink-0 ${isActive ? 'bg-white' : opt.dot}`} />
                                                                    )}
                                                                    <span className="truncate">{opt.label}</span>
                                                                </span>
                                                                {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Desktop Right: Counter Stats */}
                                <div className="hidden lg:flex items-center gap-2.5 text-xs font-semibold ml-auto shrink-0">
                                    <span className="flex items-center gap-1.5 text-emerald-600 tabular-nums">
                                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                                        <strong>{pinnedIssues.length}</strong> {isEn ? 'pinned on map' : 'di peta'}
                                    </span>
                                    <span className="text-slate-300">•</span>
                                    <span className="flex items-center gap-1.5 text-amber-600 tabular-nums">
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                        <strong>{unmappedIssues.length}</strong> {isEn ? 'unmapped' : 'belum ada pin'}
                                    </span>
                                </div>
                            </div>
                        );
                    })()}

                    {/* 1. MAP CANVAS (z-10 keeps pins, banners & zoom strictly under top strip z-30) */}
                    <div
                        ref={canvasContainerRef}
                        className={`relative z-10 flex-1 h-[540px] sm:h-[600px] lg:h-[640px] rounded-b-2xl overflow-hidden flex items-center justify-center select-none transition-colors bg-white ${
                            pendingIssueToPin || interactionMode === 'pin'
                                ? 'cursor-crosshair'
                                : isDragging
                                ? 'cursor-grabbing'
                                : 'cursor-grab'
                        }`}
                        style={{ backgroundColor: '#ffffff' }}
                        onMouseDown={handleMouseDown}
                        onMouseMove={handleMouseMove}
                        onMouseUp={handleMouseUp}
                        onMouseLeave={handleMouseUp}
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                    >

                    {/* FLOATING ACTION BANNER */}
                    {isolatedIssue ? (
                        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white text-xs font-semibold shadow-2xl border border-emerald-500/60 flex items-center gap-3 backdrop-blur-md animate-in fade-in slide-in-from-top-2">
                            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                            <div className="flex items-center gap-1.5">
                                <span className="text-emerald-400 font-bold">{isEn ? 'Focused Issue:' : 'Isu Terfokus:'}</span>
                                <span className="max-w-[200px] sm:max-w-[340px] truncate">
                                    #{isolatedIssue.issue_code || isolatedIssue.id} - {isolatedIssue.title}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={handleClearIsolation}
                                className="ml-1 px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold text-[11px] flex items-center gap-1 transition-colors duration-150 cursor-pointer shadow-sm"
                                title={isEn ? 'Show all issues on the map' : 'Tampilkan seluruh isu di peta'}
                            >
                                <X className="w-3.5 h-3.5" />
                                <span>{isEn ? 'Show All Issues' : 'Tampilkan Semua Isu'}</span>
                            </button>
                        </div>
                    ) : pendingIssueToPin ? (
                        <div
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-24px)] px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold shadow-xl border border-white/80 flex items-center gap-2"
                        >
                            <MapPin className="w-4 h-4 shrink-0" />
                            <span className="truncate">
                                {isEn ? 'Click map to place:' : 'Klik di peta untuk menaruh:'} #{pendingIssueToPin.issue_code || pendingIssueToPin.id} ({pendingIssueToPin.title})
                            </span>
                            <button
                                type="button"
                                onClick={() => setPendingIssueToPin(null)}
                                className="ml-1 px-2 py-0.5 rounded bg-black/20 hover:bg-black/40 text-[10px] text-white cursor-pointer shrink-0"
                            >
                                {isEn ? 'Cancel' : 'Batal'}
                            </button>
                        </div>
                    ) : interactionMode === 'pin' ? (
                        <div
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100%-24px)] px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-[11.5px] font-semibold shadow-xl border border-white/80 flex items-center gap-2"
                        >
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                                {isEn ? 'Tap anywhere on map to drop pin' : 'Klik titik di denah untuk menaruh pin'}
                            </span>
                            <button
                                type="button"
                                onClick={() => setInteractionMode('navigate')}
                                className="ml-1 px-2 py-0.5 rounded-md bg-slate-900/85 hover:bg-slate-900 text-white keep-white text-[10px] font-bold cursor-pointer shrink-0"
                            >
                                {isEn ? 'Done' : 'Selesai'}
                            </button>
                        </div>
                    ) : null}

                    {/* Status Legend Pill */}
                    <div
                        className={`absolute bottom-3 left-3 z-30 hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold backdrop-blur-md shadow-md ${
                            isDark ? 'bg-slate-900/90 border-slate-700/80 text-slate-300' : 'bg-white/95 border-slate-300 text-slate-700'
                        }`}
                    >
                        <span className="text-slate-400">{isEn ? 'Status:' : 'Status:'}</span>
                        <span className="flex items-center gap-1.5 text-rose-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Open
                        </span>
                        <span className="flex items-center gap-1.5 text-amber-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Dikerjakan
                        </span>
                        <span className="flex items-center gap-1.5 text-sky-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" /> Pending
                        </span>
                        <span className="flex items-center gap-1.5 text-emerald-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Selesai
                        </span>
                    </div>

                    {/* FLOATING ZOOM DOCK FOR MOBILE (Google Maps Style) */}
                    <div
                        className={`absolute bottom-3 right-3 z-30 lg:hidden flex flex-col items-center gap-1 p-1 rounded-2xl shadow-xl border backdrop-blur-md ${
                            isDark ? 'bg-slate-900/90 border-slate-700/80 text-white' : 'bg-white/95 border-slate-300 text-slate-800'
                        }`}
                    >
                        <button
                            type="button"
                            onClick={handleZoomIn}
                            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-black/10 transition-colors duration-150 cursor-pointer"
                            title="Zoom In"
                        >
                            <ZoomIn className="w-4 h-4 text-emerald-500" />
                        </button>
                        <span className="text-[10px] font-mono font-semibold tabular-nums select-none px-1">
                            {Math.round(zoom * 100)}%
                        </span>
                        <button
                            type="button"
                            onClick={handleZoomOut}
                            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-black/10 transition-colors duration-150 cursor-pointer"
                            title="Zoom Out"
                        >
                            <ZoomOut className="w-4 h-4 text-emerald-500" />
                        </button>
                        <div className={`w-5 h-px my-0.5 ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`} />
                        <button
                            type="button"
                            onClick={handleResetView}
                            className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-black/10 transition-colors duration-150 cursor-pointer"
                            title="Reset Zoom"
                        >
                            <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                        </button>
                    </div>

                    {/* Transformable Canvas Layer */}
                    <div
                        style={{
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            transformOrigin: 'center center',
                            transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                        }}
                        className="relative shrink-0 max-w-none inline-block p-4"
                        onClick={handleCanvasClick}
                    >
                        {/* Masterplan Image */}
                        <img
                            ref={mapImageRef}
                            src={
                                activeResort === 'TPI'
                                    ? '/images/maps/tpi_masterplan_v3.webp?v=1'
                                    : '/images/maps/tbr_masterplan.webp'
                            }
                            alt={`${activeResort} Masterplan`}
                            draggable={false}
                            className="max-w-none block select-none pointer-events-none bg-white"
                            style={{
                                width: activeResort === 'TPI' ? '1280px' : '1180px',
                                height: 'auto',
                            }}
                        />

                        {/* DRAFT PIN (Unified Pulsing Marker matching Report Modal) */}
                        {activeSelection && activeSelection.type === 'draft' && (() => {
                            const draftCounterScale = zoom > 1 ? 1 / Math.sqrt(zoom) : 1;
                            const draftBubbleLabel = customPinLabel || activeSelection.label || (isEn ? 'Manual Pin' : 'Titik Manual');
                            return (
                                <div
                                    className="absolute z-40 pointer-events-auto flex flex-col items-center"
                                    style={{
                                        left: `${activeSelection.x}%`,
                                        top: `${activeSelection.y}%`,
                                        transform: `translate(-50%, -100%) scale(${draftCounterScale})`,
                                        transformOrigin: '50% 100%',
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div
                                        className={`mb-1 px-2 py-0.5 rounded-full border shadow-md text-[10px] font-bold whitespace-nowrap max-w-[190px] flex items-center gap-1 ${
                                            isDark
                                                ? 'bg-slate-900/95 text-white border-white/25'
                                                : 'bg-white/95 text-slate-900 border-slate-300'
                                        }`}
                                    >
                                        <span className="truncate">{draftBubbleLabel}</span>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setActiveSelection(null);
                                                resetDraftStates();
                                            }}
                                            className={`p-0.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                                                isDark ? 'hover:bg-white/15 text-slate-300' : 'hover:bg-slate-200 text-slate-600'
                                            }`}
                                            title={isEn ? 'Cancel / Remove pin' : 'Batal / Hilangkan pin baru'}
                                        >
                                            <X className="w-2.5 h-2.5 stroke-[2.5]" />
                                        </button>
                                    </div>
                                    <div className="relative flex items-center justify-center">
                                        <span
                                            className={`absolute w-7 h-7 rounded-full animate-ping opacity-55 ${
                                                draftPinSource === 'auto' ? 'bg-emerald-400' : 'bg-amber-400'
                                            }`}
                                        />
                                        <span
                                            className={`relative w-6 h-6 rounded-full border-2 border-white shadow-lg flex items-center justify-center ${
                                                draftPinSource === 'auto' ? 'bg-emerald-600' : 'bg-amber-500'
                                            }`}
                                        >
                                            <MapPin className="w-3.5 h-3.5 text-white keep-white" />
                                        </span>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* CLUSTERED PINS */}
                        {clusters.map((cluster) => {
                            const count = cluster.issues.length;
                            const isSelected =
                                activeSelection &&
                                Math.hypot(activeSelection.x - cluster.x, activeSelection.y - cluster.y) < 1.0;
                            const isIsolated =
                                isolatedIssueId && cluster.issues.some((i) => String(i.id) === String(isolatedIssueId));
                            const isFocusedPin = Boolean(isIsolated || isSelected);
                            const colorClass = getClusterColor(cluster.issues);

                            return (
                                <button
                                    key={cluster.id}
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveSelection({
                                            type: 'cluster',
                                            resort: activeResort,
                                            x: cluster.x,
                                            y: cluster.y,
                                            issues: cluster.issues,
                                            label: cluster.label,
                                        });
                                        setCustomPinLabel(cluster.label);
                                        setShowSidebar(true);
                                    }}
                                    className={`absolute -translate-x-1/2 -translate-y-1/2 z-30 transition-transform duration-150 group cursor-pointer focus:outline-none ${
                                        isFocusedPin ? 'z-40' : ''
                                    }`}
                                    style={{ left: `${cluster.x}%`, top: `${cluster.y}%` }}
                                    title={`${cluster.label || 'Titik Isu'}: ${count} issue(s)`}
                                >
                                    {/* ARCHITECTURAL DOUBLE RING ON EXPLICITLY FOCUSED PIN */}
                                    {isFocusedPin && (
                                        <>
                                            {isIsolated && (
                                                <div className="absolute -inset-4 rounded-full bg-emerald-400/30 animate-ping pointer-events-none" />
                                            )}
                                            <div className="absolute -inset-2 rounded-full ring-4 ring-emerald-500/35 pointer-events-none shadow-lg" />
                                        </>
                                    )}

                                    <div
                                        className={`relative px-2 py-1 rounded-full text-xs font-bold border shadow-md flex items-center gap-1 ring-2 transition-colors duration-150 ${colorClass} ${
                                            isFocusedPin ? 'ring-white ring-offset-2 ring-offset-emerald-950 shadow-lg' : ''
                                        }`}
                                    >
                                        <MapPin className="w-3 h-3 shrink-0" />
                                        <span className="font-mono tabular-nums text-[11px]">{count}</span>
                                    </div>

                                    {/* Hover tooltip label */}
                                    <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 whitespace-nowrap">
                                        <div className="px-2 py-0.5 rounded-md bg-slate-950/90 text-white border border-slate-700 text-[10px] font-bold shadow-xl">
                                            {cluster.label || `#${cluster.issues[0]?.issue_code || 'Issue'}`}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                    </div>
                </div>

                {/* 2. SIDEBAR TRAY: UNMAPPED ISSUES & PINNED ISSUES */}
                {showSidebar && (
                    <>
                        {/* Mobile Backdrop */}
                        <div
                            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 lg:hidden animate-in fade-in duration-200"
                            onClick={() => setShowSidebar(false)}
                        />

                        {/* Drawer Container: Responsive Bottom Sheet on Mobile, Static Side Tray on Desktop */}
                        <div
                            className={`fixed inset-x-0 bottom-0 z-50 rounded-t-3xl border-t shadow-2xl max-h-[82vh] h-[540px] flex flex-col animate-in slide-in-from-bottom duration-300 lg:static lg:w-96 lg:h-[680px] lg:rounded-2xl lg:border lg:shadow-lg lg:z-auto lg:animate-none overflow-hidden pb-safe ${
                                isDark ? 'bg-slate-900 border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-800'
                            }`}
                        >
                            {/* Drag Indicator Pill for Mobile */}
                            <div className={`w-12 h-1.5 rounded-full mx-auto my-2.5 lg:hidden shrink-0 ${
                                isDark ? 'bg-slate-700' : 'bg-slate-300'
                            }`} />

                            {activeSelection ? (
                                /* PIN ACTION VIEW (Directly in Sidebar) */
                                <div className="flex flex-col h-full overflow-hidden">
                                    {/* Header */}
                                    <div className={`p-3 border-b space-y-2.5 shrink-0 ${
                                        isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                                    }`}>
                                        <div className="flex items-center justify-between">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                                                    activeSelection.type === 'draft' && draftPinSource === 'auto'
                                                        ? 'bg-emerald-500/20 text-emerald-500'
                                                        : 'bg-amber-500/20 text-amber-500'
                                                }`}>
                                                    <MapPin className="w-4 h-4" />
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <h4 className={`font-bold text-xs truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {activeSelection.type === 'draft'
                                                                ? isEn ? 'New Pin Dropped' : 'Titik Pin Baru'
                                                                : isEn ? 'Selected Pin' : 'Titik Pin Terpilih'}
                                                        </h4>
                                                        {activeSelection.type === 'draft' && (
                                                            <span className={`px-1.5 py-0.2 rounded-full text-[9.5px] font-bold border ${
                                                                draftPinSource === 'auto'
                                                                    ? (isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-800 border-emerald-300')
                                                                    : (isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-800 border-amber-300')
                                                            }`}>
                                                                {draftPinSource === 'auto' ? 'Auto-Pin' : (isEn ? 'Manual Pin' : 'Pin Manual')}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className={`text-[10px] font-mono tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {activeSelection.resort} • X: {activeSelection.x.toFixed(1)}%, Y: {activeSelection.y.toFixed(1)}%
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                {activeSelection.type === 'draft' && draftPinSource === 'manual' && Boolean(getAreaMapPin(activeSelection.resort, draftArea)) && (
                                                    <button
                                                        type="button"
                                                        onClick={handleDraftResetToAutoPin}
                                                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                                            isDark
                                                                ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300'
                                                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                                        }`}
                                                        title="Reset Auto-Pin"
                                                    >
                                                        <RotateCcw className="w-3 h-3" />
                                                        <span className="hidden sm:inline">Auto-Pin</span>
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveSelection(null);
                                                        resetDraftStates();
                                                    }}
                                                    className={`p-1 rounded-lg transition-colors shrink-0 ${
                                                        isDark
                                                            ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                                            : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200'
                                                    }`}
                                                    title={isEn ? 'Close & return to issue list' : 'Tutup & batalkan pin'}
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>

                                        {/* Draft 2-Way Location Picker OR Cluster Pin Label Input */}
                                        {activeSelection.type === 'draft' ? (
                                            <LocationPickerFields
                                                allowedMainLocations={['TBR', 'TPI']}
                                                mainLoc={activeSelection.resort}
                                                onChangeMainLoc={handleDraftMainLocChange}
                                                selectedArea={draftArea}
                                                onChangeSelectedArea={handleDraftAreaChange}
                                                specificLoc={draftSpecific}
                                                onChangeSpecificLoc={setDraftSpecific}
                                                isDark={isDark}
                                                isEn={isEn}
                                                accent="emerald"
                                                labelText={isEn ? 'Pin Location (2-Way Sync)' : 'Lokasi Pin (Sinkron 2-Arah)'}
                                                mapProximityInfo={
                                                    draftPinProximity
                                                        ? {
                                                              ...draftPinProximity,
                                                              onAcceptSuggestedArea: handleAcceptDraftSuggestedArea,
                                                              onSelectCoLocatedArea: handleSelectDraftCoLocatedArea,
                                                          }
                                                        : null
                                                }
                                            />
                                        ) : (
                                            <input
                                                type="text"
                                                value={customPinLabel}
                                                onChange={(e) => setCustomPinLabel(e.target.value)}
                                                placeholder={isEn ? 'Location label (e.g. Villa 05)...' : 'Label lokasi (cth: Villa 05, Pool)...'}
                                                className={`w-full text-xs rounded-xl px-2.5 py-1.5 border focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                                                    isDark
                                                        ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                                                        : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                                }`}
                                            />
                                        )}

                                        {/* Action Buttons: Create Issue & Cancel Pin */}
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onOpenCreateIssue({
                                                        resort: activeSelection.resort,
                                                        x: activeSelection.x,
                                                        y: activeSelection.y,
                                                        label: customPinLabel.trim() || activeSelection.label,
                                                        ...(activeSelection.type === 'draft'
                                                            ? {
                                                                  pinSource: draftPinSource,
                                                                  area: draftArea,
                                                                  specific: draftSpecific,
                                                              }
                                                            : {}),
                                                    });
                                                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                        setShowSidebar(false);
                                                    }
                                                }}
                                                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold text-xs shadow-sm transition-colors duration-150 cursor-pointer"
                                            >
                                                <Plus className="w-3.5 h-3.5" />
                                                <span>{isEn ? 'Report New Issue Here' : '+ Buat Isu Baru Di Sini'}</span>
                                            </button>

                                            {activeSelection.type === 'draft' && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setActiveSelection(null);
                                                        resetDraftStates();
                                                    }}
                                                    className={`px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors duration-150 flex items-center gap-1 cursor-pointer shrink-0 ${
                                                        isDark
                                                            ? 'border-slate-700 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 hover:border-rose-500/30'
                                                            : 'border-slate-300 bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 hover:border-rose-300'
                                                    }`}
                                                    title={isEn ? 'Cancel & remove this pin' : 'Batal & hilangkan pin ini'}
                                                >
                                                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                                    <span>{isEn ? 'Cancel' : 'Batal Pin'}</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {/* Scrollable Content: Issues at this point + Link Unmapped Issues */}
                                    <div className="flex-1 overflow-y-auto p-3 space-y-4">
                                        {/* Section 1: Issues already at this point */}
                                        <div className="space-y-2">
                                            <div className={`flex items-center justify-between text-xs font-bold ${
                                                isDark ? 'text-slate-300' : 'text-slate-700'
                                            }`}>
                                                <span className={`flex items-center gap-1.5 uppercase text-[11px] tracking-wider ${
                                                    isDark ? 'text-slate-400' : 'text-slate-500'
                                                }`}>
                                                    <Layers className="w-3.5 h-3.5 text-sky-500" />
                                                    {isEn ? 'Issues at this point' : 'Isu di Titik Ini'} ({activeSelection.issues.length})
                                                </span>
                                            </div>

                                            {activeSelection.issues.length === 0 ? (
                                                <div className={`p-3 rounded-xl border border-dashed text-center ${
                                                    isDark ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-200'
                                                }`}>
                                                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn
                                                            ? 'No issues linked yet. Choose an unmapped ticket below to link it here.'
                                                            : 'Belum ada tiket tertaut. Pilih tiket tanpa pin di bawah untuk menautkannya ke titik ini.'}
                                                    </p>
                                                </div>
                                            ) : (
                                                activeSelection.issues.map((iss) => {
                                                    const statusMeta = getMapStatusMeta(iss.status);
                                                    return (
                                                    <div
                                                        key={iss.id}
                                                        className={`p-2.5 rounded-xl border space-y-1.5 ${
                                                            isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-500">
                                                                #{iss.issue_code || iss.id}
                                                            </span>
                                                            <span
                                                                className={`inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-md font-medium border ${statusMeta.pill}`}
                                                            >
                                                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                                                {statusMeta.label}
                                                            </span>
                                                        </div>
                                                        <h5 className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                                            {iss.title}
                                                        </h5>
                                                        <p className={`text-[11px] flex items-center gap-1 min-w-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                            <MapPin className="w-3 h-3 shrink-0 opacity-60" />
                                                            <span className="truncate">{iss.location}</span>
                                                        </p>
                                                        <div className={`flex items-center justify-between pt-1 border-t text-[11px] ${
                                                            isDark ? 'border-slate-800/80' : 'border-slate-200'
                                                        }`}>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    onSelectIssue(iss, e);
                                                                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                                        setShowSidebar(false);
                                                                    }
                                                                }}
                                                                className="text-emerald-500 font-semibold hover:underline"
                                                            >
                                                                {isEn ? 'View Detail' : 'Lihat Detail'}
                                                            </button>
                                                            {(isAdmin || (userDept && (Array.isArray(iss.target_departments) ? iss.target_departments.includes(userDept) : iss.department === userDept))) && (
                                                                <button
                                                                    type="button"
                                                                    disabled={isPinningLoading}
                                                                    onClick={() => handleDetachPin(iss.id)}
                                                                    className="text-rose-500 hover:text-rose-600 flex items-center gap-1"
                                                                >
                                                                    <Unlink className="w-3 h-3" />
                                                                    <span>{isEn ? 'Unpin' : 'Lepas Pin'}</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })
                                            )}
                                        </div>

                                        {/* Section 2: Link unmapped tickets to this coordinate */}
                                        <div className={`space-y-2 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                                            <div className="flex items-center justify-between">
                                                <span className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                                                    isDark ? 'text-slate-300' : 'text-slate-600'
                                                }`}>
                                                    <LinkIcon className="w-3.5 h-3.5 text-amber-500" />
                                                    {isEn ? 'Link Ticket to Here' : 'Tautkan Tiket ke Sini'}
                                                </span>
                                                <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                    {unmappedIssues.length} {isEn ? 'available' : 'tersedia'}
                                                </span>
                                            </div>

                                            {/* Search unmapped */}
                                            <div className="relative">
                                                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                                <input
                                                    type="text"
                                                    value={unmappedSearch}
                                                    onChange={(e) => setUnmappedSearch(e.target.value)}
                                                    placeholder={isEn ? 'Search ticket to link...' : 'Cari tiket untuk ditautkan...'}
                                                    className={`w-full text-xs rounded-xl pl-8 pr-3 py-1.5 border focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                                                        isDark
                                                            ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                                                            : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                                                    }`}
                                                />
                                            </div>

                                            {/* List unmapped issues */}
                                            <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                                                {unmappedIssues.length === 0 ? (
                                                    <p className={`text-[11px] text-center py-3 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                        {isEn ? 'No unmapped tickets found.' : 'Tidak ada tiket tanpa pin ditemukan.'}
                                                    </p>
                                                ) : (
                                                    unmappedIssues.map((iss) => (
                                                        <div
                                                            key={iss.id}
                                                            className={`p-2 rounded-xl border flex items-center justify-between gap-2 ${
                                                                isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                                                            }`}
                                                        >
                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="font-mono text-[10px] font-bold text-amber-500">
                                                                        #{iss.issue_code || iss.id}
                                                                    </span>
                                                                    <span className={`text-xs font-semibold truncate ${
                                                                        isDark ? 'text-white' : 'text-slate-900'
                                                                    }`}>
                                                                        {iss.title}
                                                                    </span>
                                                                </div>
                                                                <p className={`text-[10px] flex items-center gap-1 min-w-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                                    <MapPin className="w-3 h-3 shrink-0 opacity-60" />
                                                                    <span className="truncate">{iss.location}</span>
                                                                </p>
                                                            </div>
                                                            {canManageIssuePin(iss) ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={isPinningLoading}
                                                                    onClick={() =>
                                                                        handleAttachIssue(
                                                                            iss.id,
                                                                            undefined,
                                                                            undefined,
                                                                            activeSelection.type === 'draft'
                                                                                ? (customPinLabel.trim() || composeLocationString(activeSelection.resort, draftArea, draftSpecific) || activeSelection.label || '')
                                                                                : ''
                                                                        )
                                                                    }
                                                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] transition-colors shrink-0 disabled:opacity-50 cursor-pointer shadow-2xs"
                                                                >
                                                                    <LinkIcon className="w-3 h-3" />
                                                                    <span>{isEn ? 'Link' : 'Tautkan'}</span>
                                                                </button>
                                                            ) : (
                                                                <div
                                                                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-[11px] shrink-0 border cursor-not-allowed select-none ${
                                                                        isDark
                                                                            ? 'bg-slate-900 border-slate-800 text-slate-500'
                                                                            : 'bg-slate-200 border-slate-300 text-slate-500'
                                                                    }`}
                                                                    title={
                                                                        isEn
                                                                            ? `Only ${(iss.target_departments || []).map((d) => formatDepartmentDisplay(d, isEn)).join(', ') || formatDepartmentDisplay(iss.department, isEn) || 'the assigned'} department or Admin can map this ticket.`
                                                                            : `Hanya departemen ${(iss.target_departments || []).map((d) => formatDepartmentDisplay(d, isEn)).join(', ') || formatDepartmentDisplay(iss.department, isEn) || 'terkait'} atau Admin yang dapat memetakan tiket ini.`
                                                                    }
                                                                >
                                                                    <Lock className="w-3 h-3 text-slate-400" />
                                                                    <span>{isEn ? 'Locked' : 'Dept Lain'}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                /* NORMAL TICKET DRAWER VIEW */
                                <div className="flex flex-col h-full overflow-hidden">
                                    {/* Sidebar Header & Tab Switcher */}
                                    <div className={`p-3 border-b space-y-2.5 shrink-0 ${
                                        isDark ? 'border-slate-800' : 'border-slate-200'
                                    }`}>
                                        <div className="flex items-center justify-between">
                                            <h3 className={`font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 ${
                                                isDark ? 'text-slate-400' : 'text-slate-600'
                                            }`}>
                                                <Layers className="w-4 h-4 text-emerald-500" />
                                                <span>{isEn ? 'Resort Issues Drawer' : 'Daftar Isu Denah'}</span>
                                            </h3>
                                            <button
                                                type="button"
                                                onClick={() => setShowSidebar(false)}
                                                className={`p-1 rounded-lg transition-colors ${
                                                    isDark
                                                        ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                                        : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                                }`}
                                                title="Tutup Panel"
                                            >
                                                <X className="w-4 h-4" />
                                            </button>
                                        </div>

                                        {/* Tab Switcher: Belum Ada Pin vs Sudah di Peta */}
                                        <div className={`flex items-center p-1 rounded-xl border ${
                                            isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-100 border-slate-200'
                                        }`}>
                                            <button
                                                type="button"
                                                onClick={() => setSidebarTab('unmapped')}
                                                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer ${
                                                    sidebarTab === 'unmapped'
                                                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                                                        : isDark
                                                        ? 'text-slate-400 hover:text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                <span>{isEn ? 'Unmapped' : 'Belum Ada Pin'}</span>
                                                <span className="px-1.5 py-0.2 rounded-md bg-black/20 text-[10px] font-mono tabular-nums">
                                                    {unmappedIssues.length}
                                                </span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setSidebarTab('pinned')}
                                                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer ${
                                                    sidebarTab === 'pinned'
                                                        ? 'bg-emerald-600 text-white keep-white shadow-xs'
                                                        : isDark
                                                        ? 'text-slate-400 hover:text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                <span>{isEn ? 'On Map' : 'Sudah di Peta'}</span>
                                                <span className="px-1.5 py-0.2 rounded-md bg-black/20 text-[10px] font-mono tabular-nums">
                                                    {pinnedIssues.length}
                                                </span>
                                            </button>
                                        </div>

                                        {/* Search bar in sidebar */}
                                        <div className="relative">
                                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                value={sidebarSearch}
                                                onChange={(e) => setSidebarSearch(e.target.value)}
                                                placeholder={
                                                    sidebarTab === 'unmapped'
                                                        ? isEn ? 'Search unmapped issues...' : 'Cari tiket tanpa pin...'
                                                        : isEn ? 'Search pinned issues...' : 'Cari isu di peta...'
                                                }
                                                className={`w-full text-xs rounded-xl pl-8 pr-3 py-1.5 border focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                                                    isDark
                                                        ? 'bg-slate-950 border-slate-800 text-white placeholder:text-slate-500'
                                                        : 'bg-slate-100 border-slate-200 text-slate-900 placeholder:text-slate-400'
                                                }`}
                                            />
                                        </div>
                                    </div>

                                    {/* List Content */}
                                    <div className="p-3 overflow-y-auto flex-1 space-y-2">
                                        {sidebarTab === 'unmapped' ? (
                                            unmappedIssues.length === 0 ? (
                                                <div className="py-12 text-center text-slate-400 space-y-1">
                                                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-80" />
                                                    <p className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                        {isEn ? 'All issues mapped!' : 'Semua isu sudah memiliki pin!'}
                                                    </p>
                                                    <p className="text-[11px] text-slate-500">
                                                        {isEn ? 'No active unmapped issues for this resort.' : 'Tidak ada tiket aktif yang belum dipetakan.'}
                                                    </p>
                                                </div>
                                            ) : (
                                                unmappedIssues.map((iss) => {
                                                    const statusMeta = getMapStatusMeta(iss.status);
                                                    return (
                                                    <div
                                                        key={iss.id}
                                                        className={`p-3 rounded-xl border transition-colors duration-150 ${
                                                            pendingIssueToPin?.id === iss.id
                                                                ? `border-amber-500 ring-2 ring-amber-400 ${isDark ? 'bg-amber-950/40' : 'bg-amber-50/70'}`
                                                                : isDark
                                                                ? 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                                                                : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                                            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-500">
                                                                #{iss.issue_code || iss.id}
                                                            </span>
                                                            <span
                                                                className={`inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-md font-medium border ${statusMeta.pill}`}
                                                            >
                                                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                                                {statusMeta.label}
                                                            </span>
                                                        </div>

                                                        <h4 className={`text-xs font-semibold truncate mb-0.5 ${
                                                            isDark ? 'text-white' : 'text-slate-900'
                                                        }`}>
                                                            {iss.title}
                                                        </h4>
                                                        <p className={`text-[11px] flex items-center gap-1 min-w-0 mb-2 ${
                                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                                        }`}>
                                                            <MapPin className="w-3 h-3 shrink-0 opacity-60" />
                                                            <span className="truncate">{iss.location}</span>
                                                        </p>

                                                        <div className={`flex items-center justify-between gap-2 pt-1 border-t ${
                                                            isDark ? 'border-slate-800/80' : 'border-slate-200'
                                                        }`}>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    onSelectIssue(iss, e);
                                                                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                                        setShowSidebar(false);
                                                                    }
                                                                }}
                                                                className="text-[11px] text-slate-500 hover:text-emerald-500"
                                                            >
                                                                {isEn ? 'View Detail' : 'Lihat Detail'}
                                                            </button>

                                                            {canManageIssuePin(iss) ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        if (pendingIssueToPin?.id === iss.id) {
                                                                            setPendingIssueToPin(null);
                                                                        } else {
                                                                            setPendingIssueToPin(iss);
                                                                            setInteractionMode('pin');
                                                                            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                                                setShowSidebar(false);
                                                                            }
                                                                            showToast(
                                                                                isEn
                                                                                    ? `Now click anywhere on the map to place #${iss.issue_code || iss.id}!`
                                                                                    : `Klik di mana saja pada denah untuk menempatkan pin #${iss.issue_code || iss.id}!`
                                                                            );
                                                                        }
                                                                    }}
                                                                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                                                                        pendingIssueToPin?.id === iss.id
                                                                            ? 'bg-rose-500 text-white'
                                                                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-xs'
                                                                    }`}
                                                                >
                                                                    <MapPin className="w-3 h-3" />
                                                                    <span>
                                                                        {pendingIssueToPin?.id === iss.id
                                                                            ? isEn ? 'Cancel' : 'Batal'
                                                                            : isEn ? 'Drop Pin' : 'Taruh Pin'}
                                                                    </span>
                                                                </button>
                                                            ) : (
                                                                <div
                                                                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border cursor-not-allowed select-none ${
                                                                        isDark
                                                                            ? 'bg-slate-900 border-slate-800 text-slate-500'
                                                                            : 'bg-slate-200 border-slate-300 text-slate-500'
                                                                    }`}
                                                                    title={
                                                                        isEn
                                                                            ? `Only ${(iss.target_departments || []).map((d) => formatDepartmentDisplay(d, isEn)).join(', ') || formatDepartmentDisplay(iss.department, isEn) || 'the assigned'} department or Admin can place a pin for this ticket.`
                                                                            : `Hanya departemen ${(iss.target_departments || []).map((d) => formatDepartmentDisplay(d, isEn)).join(', ') || formatDepartmentDisplay(iss.department, isEn) || 'terkait'} atau Admin yang dapat menaruh pin tiket ini.`
                                                                    }
                                                                >
                                                                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                                                                    <span>{isEn ? 'Locked' : 'Dept Lain'}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })
                                            )
                                        ) : (
                                            pinnedIssues.length === 0 ? (
                                                <div className="py-12 text-center text-slate-400 space-y-1">
                                                    <MapPin className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
                                                    <p className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                                        {isEn ? 'No pinned issues yet' : 'Belum ada isu yang dipetakan'}
                                                    </p>
                                                    <p className="text-[11px] text-slate-500">
                                                        {isEn ? 'Click "Drop Pin" on any unmapped issue.' : 'Pilih tab "Belum Ada Pin" lalu klik "Taruh Pin".'}
                                                    </p>
                                                </div>
                                            ) : (
                                                pinnedIssues.map((iss) => {
                                                    const statusMeta = getMapStatusMeta(iss.status);
                                                    return (
                                                    <div
                                                        key={iss.id}
                                                        className={`p-3 rounded-xl border transition-colors duration-150 ${
                                                            isDark
                                                                ? 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                                                                : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 mb-1">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="font-mono text-xs font-semibold tabular-nums text-emerald-500">
                                                                    #{iss.issue_code || iss.id}
                                                                </span>
                                                                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                                                                    ({iss.map_x}%, {iss.map_y}%)
                                                                </span>
                                                            </div>
                                                            <span
                                                                className={`inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-md font-medium border ${statusMeta.pill}`}
                                                            >
                                                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dot}`} />
                                                                {statusMeta.label}
                                                            </span>
                                                        </div>

                                                        <h4 className={`text-xs font-semibold truncate mb-0.5 ${
                                                            isDark ? 'text-white' : 'text-slate-900'
                                                        }`}>
                                                            {iss.title}
                                                        </h4>
                                                        <p className={`text-[11px] flex items-center gap-1 min-w-0 mb-2 ${
                                                            isDark ? 'text-slate-400' : 'text-slate-500'
                                                        }`}>
                                                            <MapPin className="w-3 h-3 shrink-0 opacity-60" />
                                                            <span className="truncate">{iss.map_label || iss.location}</span>
                                                        </p>

                                                        <div className={`flex items-center justify-between gap-2 pt-1 border-t ${
                                                            isDark ? 'border-slate-800/80' : 'border-slate-200'
                                                        }`}>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    onSelectIssue(iss, e);
                                                                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                                                        setShowSidebar(false);
                                                                    }
                                                                }}
                                                                className="text-[11px] text-emerald-500 font-semibold hover:underline"
                                                            >
                                                                {isEn ? 'View Detail' : 'Lihat Detail'}
                                                            </button>

                                                            {(isAdmin || (userDept && (Array.isArray(iss.target_departments) ? iss.target_departments.includes(userDept) : iss.department === userDept))) && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDetachPin(iss.id)}
                                                                    className="text-[11px] text-rose-500 hover:text-rose-600 flex items-center gap-1"
                                                                >
                                                                    <Unlink className="w-3 h-3" />
                                                                    <span>{isEn ? 'Unpin' : 'Lepas Pin'}</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    );
                                                })
                                            )
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
