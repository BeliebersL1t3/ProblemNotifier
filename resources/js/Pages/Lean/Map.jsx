import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';
import LeanHeader from '@/Components/CampusFix/LeanHeader';
import LeanBottomNav from '@/Components/CampusFix/LeanBottomNav';
import ScrollToTopButton from '@/Components/CampusFix/ScrollToTopButton';
const IssueActivityTimeline = lazy(() => import('@/Components/CampusFix/IssueActivityTimeline'));

const LeanInteractiveMapView = lazy(() =>
    import('@/Components/CampusFix/LeanInteractiveMapView')
);
const LocationPickerFields = lazy(() => import('@/Components/CampusFix/LocationPickerFields'));
const ResortMiniMapPicker = lazy(() => import('@/Components/CampusFix/ResortMiniMapPicker'));
import { MapCanvasSkeleton, ImageWithSkeleton, InitialDeferred } from '@/Components/CampusFix/SkeletonUI';
import { TravelingIssueModal, useTravelingModal } from '@/Components/CampusFix/TravelingIssueModal';
import { compressImage } from '@/services/imageCompressor';
import { normalizeDepartment, formatDepartmentDisplay } from '@/constants/staff';
import {
    composeLocationString,
    findMatchingAreaOption,
    getAreaMapPin,
    computeVisualMapDistance,
    findNearestMapArea,
    buildProximityPinLabel,
    buildProximitySpecificPrefix,
} from '@/constants/locations';
import {
    addToOutbox,
    getOutboxCount,
    getOutboxTickets,
    registerOutboxAutoSync,
} from '@/services/offlineOutbox';
import {
    X,
    MapPin,
    Calendar,
    User,
    Users,
    CheckCircle2,
    Clock,
    AlertTriangle,
    History,
    MessageSquare,
    ExternalLink,
    Lock,
    PauseCircle,
    Play,
    ArrowRightLeft,
    Wrench,
    Building2,
    Camera,
    RefreshCw,
    Send,
    HardDrive,
    WifiOff,
    Plus,
} from 'lucide-react';
import axios from 'axios';

export default function LeanMap({
    issues = [],
    departments = [],
    locations = [],
    currentUser = null,
    staffDirectory = [],
    spreadsheetUrl = null,
    monthGids = [],
    needsAutoReconcile = false,
    unconnectedYearAlerts = [],
}) {
    const { props: pageProps } = usePage();
    const isIssuesLoaded = pageProps?.issues !== undefined;
    const { theme, isDark } = useLeanTheme();
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const [focusedMapIssueId, setFocusedMapIssueId] = useState(null);
    const [pendingPinIssue, setPendingPinIssue] = useState(null);
    const [selectedDetailIssue, setSelectedDetailIssue] = useState(null);
    const {
        openIssue: openDetailIssue,
        closeIssue: closeDetailIssue,
        originRect: detailOriginRect,
        isClosing: isDetailModalClosing,
    } = useTravelingModal(setSelectedDetailIssue);

    const myName = currentUser?.name || 'Supervisor';
    const myDept = currentUser?.department || (currentUser?.is_admin ? 'Admin' : 'Supervisor');
    const hasOperationalDept = Boolean(myDept && myDept !== 'Supervisor' && myDept.toLowerCase() !== 'admin');

    // In-page Create Issue Modal state
    const [showReportModal, setShowReportModal] = useState(false);
    const [clearDraftSignal, setClearDraftSignal] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [mapNotice, setMapNotice] = useState(null);
    const noticeTimerRef = useRef(null);

    const [formTargetDept, setFormTargetDept] = useState('');
    const [formMainLoc, setFormMainLoc] = useState('TPI');
    const [formArea, setFormArea] = useState('');
    const [formIsManualArea, setFormIsManualArea] = useState(false);
    const [formAreaOrigin, setFormAreaOrigin] = useState(null);
    const [formSpecificLoc, setFormSpecificLoc] = useState('');
    const [formAutoSpecificText, setFormAutoSpecificText] = useState('');
    const [formAreaError, setFormAreaError] = useState('');
    const [formTitle, setFormTitle] = useState('');
    const [formDescription, setFormDescription] = useState('');
    const [formImage, setFormImage] = useState(null);
    const [formImagePreview, setFormImagePreview] = useState(null);
    const previewUrlRef = useRef(null);

    const [formMapResort, setFormMapResort] = useState(null);
    const [formMapX, setFormMapX] = useState(null);
    const [formMapY, setFormMapY] = useState(null);
    const [formMapLabel, setFormMapLabel] = useState('');
    const [formPinSource, setFormPinSource] = useState(null);
    const [formPinProximity, setFormPinProximity] = useState(null);

    const formAreaInputRef = useRef(null);
    const formSpecificInputRef = useRef(null);

    const showMapNotice = (type, text) => {
        if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
        setMapNotice({ type, text });
        noticeTimerRef.current = setTimeout(() => setMapNotice(null), 5000);
    };

    const setFormPreviewSafely = (nextUrl) => {
        if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
            URL.revokeObjectURL(previewUrlRef.current);
        }
        previewUrlRef.current = nextUrl;
        setFormImagePreview(nextUrl);
    };

    useEffect(() => {
        return () => {
            if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
            if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
                URL.revokeObjectURL(previewUrlRef.current);
            }
        };
    }, []);

    // Mobile & Offline Outbox State for LeanHeader
    const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const [outboxCount, setOutboxCount] = useState(0);

    const refreshOutbox = async () => {
        try {
            const count = await getOutboxCount();
            setOutboxCount(count);
        } catch (err) {
            console.warn('[LeanMap] Error fetching outbox count:', err);
        }
    };

    useEffect(() => {
        refreshOutbox();
        const cleanupAutoSync = registerOutboxAutoSync(({ isOnline: online, outboxCount: count }) => {
            setIsOnline(online);
            setOutboxCount(count);
        });
        return () => cleanupAutoSync();
    }, []);

    // Read URL params: ?focus_map=ID or ?pin_issue=ID
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const url = new URL(window.location.href);
        const params = url.searchParams;
        let shouldClean = false;

        const focusParam = params.get('focus_map') || params.get('map_issue');
        if (focusParam) {
            setFocusedMapIssueId(focusParam);
            params.delete('focus_map');
            params.delete('map_issue');
            shouldClean = true;
        }

        if (!isIssuesLoaded) return;

        const pinParam = params.get('pin_issue');
        if (pinParam) {
            const target = issues.find(i => String(i.id) === String(pinParam) || (i.issue_code && i.issue_code.toLowerCase() === pinParam.toLowerCase()));
            if (target) {
                setPendingPinIssue(target);
            }
            params.delete('pin_issue');
            shouldClean = true;
        }

        if (shouldClean) {
            const nextSearch = params.toString();
            const cleanPath = url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash;
            window.history.replaceState(window.history.state, '', cleanPath);
        }
    }, [issues, isIssuesLoaded]);

    // Formatters
    const formatDeptDisplay = (dept) => formatDepartmentDisplay(dept, isEn);

    const formatDateTimeId = (isoStr) => {
        if (!isoStr) return '';
        try {
            const localeCode = isEn ? 'en-US' : 'id-ID';
            return new Date(isoStr).toLocaleString(localeCode, {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch (err) {
            return isoStr;
        }
    };

    const activeDetailIssue = useMemo(() => {
        if (!selectedDetailIssue) return null;
        return issues.find((i) => i.id === selectedDetailIssue.id) || selectedDetailIssue;
    }, [issues, selectedDetailIssue]);

    // Handle Open Create Issue directly on Map Page (no page redirect)
    const formatMainLocDisplay = (loc) => (isEn && loc === 'Kantor' ? 'Office' : loc);

    const syncFormAutoSpecific = (nextAutoText) => {
        if (String(formSpecificLoc || '').trim() === '' || formSpecificLoc === formAutoSpecificText) {
            setFormSpecificLoc(nextAutoText);
        }
        setFormAutoSpecificText(nextAutoText);
    };

    const resetReportForm = () => {
        setFormTargetDept('');
        setFormArea('');
        setFormIsManualArea(false);
        setFormAreaOrigin(null);
        setFormSpecificLoc('');
        setFormAutoSpecificText('');
        setFormAreaError('');
        setFormTitle('');
        setFormDescription('');
        setFormImage(null);
        setFormPreviewSafely(null);
        setFormMapResort(null);
        setFormMapX(null);
        setFormMapY(null);
        setFormMapLabel('');
        setFormPinSource(null);
        setFormPinProximity(null);
    };

    const handleFormMainLocChange = (nextMain) => {
        setFormMainLoc(nextMain);
        setFormAreaOrigin(null);
        setFormPinProximity(null);
        syncFormAutoSpecific('');
        if (formPinSource === 'auto' || (formMapResort && nextMain !== formMapResort)) {
            setFormMapResort(null);
            setFormMapX(null);
            setFormMapY(null);
            setFormMapLabel('');
            setFormPinSource(null);
        }
    };

    const handleFormAreaChange = (areaName) => {
        setFormArea(areaName);
        setFormAreaOrigin(areaName ? 'dropdown' : null);
        setFormPinProximity(null);
        syncFormAutoSpecific('');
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

    const handleFormMapClick = ({ resort, x, y }) => {
        const targetResort = resort === 'TPI' || resort === 'TBR' ? resort : formMainLoc;
        const nearest = findNearestMapArea(targetResort, x, y);
        const coLocated = nearest.coLocatedAreas || [];

        setFormMapResort(targetResort);
        setFormMapX(x);
        setFormMapY(y);
        setFormPinSource('manual');
        if (targetResort !== formMainLoc) setFormMainLoc(targetResort);

        if (nearest.tier === 'far') {
            setFormMapLabel(buildProximityPinLabel(null, 'far', isEn));
            setFormPinProximity({ tier: 'far', nearestArea: null, suggestedSwitchArea: null, coLocatedAreas: [] });
            syncFormAutoSpecific('');
            return;
        }

        const isDropdownLockedOther =
            formAreaOrigin === 'dropdown' &&
            Boolean(formArea) &&
            formArea !== nearest.areaName &&
            !coLocated.includes(formArea);

        if (isDropdownLockedOther) {
            const ownPin = getAreaMapPin(targetResort, formArea);
            const nearOwn = ownPin && computeVisualMapDistance(targetResort, x, y, ownPin.x, ownPin.y) <= 4.5;
            setFormMapLabel(
                nearOwn
                    ? buildProximityPinLabel(formArea, 'nearby', isEn)
                    : buildProximityPinLabel(nearest.areaName, nearest.tier, isEn)
            );
            syncFormAutoSpecific(nearOwn ? buildProximitySpecificPrefix(formArea, isEn) : '');
            setFormPinProximity({
                tier: nearest.tier,
                nearestArea: nearest.areaName,
                suggestedSwitchArea: nearest.areaName,
                coLocatedAreas: coLocated,
            });
            return;
        }

        const targetArea = formArea && coLocated.includes(formArea) ? formArea : nearest.areaName;
        setFormArea(targetArea || '');
        setFormAreaOrigin(formAreaOrigin === 'dropdown' ? 'dropdown' : 'map');
        setFormAreaError('');
        setFormMapLabel(buildProximityPinLabel(targetArea, nearest.tier, isEn));
        syncFormAutoSpecific(nearest.tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '');
        setFormPinProximity({
            tier: nearest.tier,
            nearestArea: targetArea,
            suggestedSwitchArea: null,
            coLocatedAreas: coLocated,
        });
    };

    const handleAcceptFormSuggestedArea = () => {
        const targetArea = formPinProximity?.suggestedSwitchArea;
        if (!targetArea) return;
        const tier = formPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setFormArea(targetArea);
        setFormAreaOrigin('map');
        setFormAreaError('');
        setFormMapLabel(buildProximityPinLabel(targetArea, tier, isEn));
        syncFormAutoSpecific(tier === 'nearby' ? buildProximitySpecificPrefix(targetArea, isEn) : '');
        setFormPinProximity((prev) => (prev ? { ...prev, nearestArea: targetArea, suggestedSwitchArea: null } : null));
    };

    const handleSelectFormCoLocatedArea = (areaName) => {
        if (!areaName) return;
        const tier = formPinProximity?.tier === 'nearby' ? 'nearby' : 'exact';
        setFormArea(areaName);
        setFormAreaError('');
        setFormMapLabel(buildProximityPinLabel(areaName, tier, isEn));
        if (tier === 'nearby') {
            syncFormAutoSpecific(buildProximitySpecificPrefix(areaName, isEn));
        }
        setFormPinProximity((prev) => (prev ? { ...prev, nearestArea: areaName, suggestedSwitchArea: null } : null));
    };

    const handleFormResetToAutoPin = () => {
        const pin = getAreaMapPin(formMainLoc, formArea);
        if (!pin) return;
        setFormMapResort(pin.resort);
        setFormMapX(pin.x);
        setFormMapY(pin.y);
        setFormMapLabel(pin.label || formArea);
        setFormPinSource('auto');
        setFormPinProximity(null);
        syncFormAutoSpecific('');
    };

    const handleFormClearPin = () => {
        setFormMapResort(null);
        setFormMapX(null);
        setFormMapY(null);
        setFormMapLabel('');
        setFormPinSource(null);
        setFormPinProximity(null);
        syncFormAutoSpecific('');
    };

    const handleOpenCreateIssueFromMap = ({ resort, x, y, label = '', pinSource = null, area = '', specific = '' }) => {
        const targetMain = resort === 'TPI' || resort === 'TBR' ? resort : 'TPI';
        setFormTargetDept('');
        setFormTitle('');
        setFormDescription('');
        setFormImage(null);
        setFormPreviewSafely(null);
        setFormAreaError('');
        setFormMainLoc(targetMain);
        setFormMapResort(targetMain);
        setFormMapX(x);
        setFormMapY(y);
        setFormPinSource(pinSource || 'manual');

        if (area) {
            const matchedExplicit = findMatchingAreaOption(targetMain, area) || area;
            const nearest = findNearestMapArea(targetMain, x, y);
            const effTier = nearest.tier === 'far' ? 'nearby' : nearest.tier;
            setFormArea(matchedExplicit);
            setFormAreaOrigin(pinSource === 'auto' ? 'dropdown' : 'map');
            setFormSpecificLoc(specific || '');
            setFormAutoSpecificText(specific || '');
            setFormMapLabel(label || buildProximityPinLabel(matchedExplicit, effTier, isEn));
            setFormPinProximity(
                pinSource === 'auto'
                    ? null
                    : { tier: effTier, nearestArea: matchedExplicit, suggestedSwitchArea: null, coLocatedAreas: nearest.coLocatedAreas || [] }
            );
        } else {
            const nearest = findNearestMapArea(targetMain, x, y);
            const explicitMatched = label ? findMatchingAreaOption(targetMain, label) : null;
            const resolvedArea = explicitMatched || nearest.areaName || '';
            const effTier = nearest.tier === 'far' && explicitMatched ? 'nearby' : nearest.tier;
            const nextMapLbl = resolvedArea
                ? buildProximityPinLabel(resolvedArea, effTier, isEn)
                : (label || buildProximityPinLabel(null, 'far', isEn));
            const trimmedLbl = String(label || '').trim();
            const isCustomNote =
                Boolean(trimmedLbl) &&
                !explicitMatched &&
                trimmedLbl !== nextMapLbl &&
                trimmedLbl !== buildProximityPinLabel(null, 'far', isEn) &&
                trimmedLbl !== buildProximityPinLabel(resolvedArea, 'nearby', isEn);
            const nextSpec = isCustomNote
                ? trimmedLbl
                : (effTier === 'nearby' && resolvedArea ? buildProximitySpecificPrefix(resolvedArea, isEn) : '');

            setFormArea(resolvedArea);
            setFormAreaOrigin(resolvedArea ? 'map' : null);
            setFormSpecificLoc(nextSpec);
            setFormAutoSpecificText(nextSpec);
            setFormMapLabel(nextMapLbl);
            setFormPinProximity(
                effTier === 'far' && !resolvedArea
                    ? { tier: 'far', nearestArea: null, suggestedSwitchArea: null, coLocatedAreas: [] }
                    : { tier: effTier, nearestArea: resolvedArea, suggestedSwitchArea: null, coLocatedAreas: nearest.coLocatedAreas || [] }
            );
        }
        setShowReportModal(true);
    };

    const handleOpenBlankReportOnMap = () => {
        resetReportForm();
        setFormMainLoc('TPI');
        setShowReportModal(true);
    };

    const handleFormImageChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {
            setFormImage(file);
            setFormPreviewSafely(URL.createObjectURL(file));
        }
    };

    const handleReportSubmit = async (e) => {
        e.preventDefault();
        if (isSubmitting) return;

        if (!formTargetDept) {
            showMapNotice('error', isEn ? 'Please select the assigned department for this issue.' : 'Mohon pilih departemen ditugaskan untuk isu ini.');
            return;
        }

        const matchedArea = formIsManualArea
            ? formArea.trim()
            : findMatchingAreaOption(formMainLoc, formArea);
        if (!matchedArea) {
            setFormAreaError(
                formIsManualArea
                    ? (isEn ? 'Please enter the manual area name.' : 'Mohon isi nama area manual.')
                    : (isEn
                        ? 'Please choose a valid Area from the dropdown list or use Manual Input.'
                        : 'Mohon pilih Area dari daftar saran atau gunakan Input Manual.')
            );
            formAreaInputRef.current?.focus();
            return;
        }
        setFormAreaError('');

        if (!formTitle.trim()) {
            showMapNotice('error', isEn ? 'Please enter the issue title / problem found.' : 'Mohon isi judul / masalah yang ditemukan.');
            return;
        }

        const fullLocation = composeLocationString(formMainLoc, matchedArea, formSpecificLoc);
        const targetDepts = [formTargetDept];
        const clientUuid = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
            ? crypto.randomUUID()
            : `report-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

        setIsSubmitting(true);
        try {
            let compressed = null;
            if (formImage) {
                try {
                    compressed = await compressImage(formImage);
                } catch (cErr) {
                    console.warn('[MapReportSubmit] Compression fallback to raw file:', cErr);
                }
            }

            const outboxPayload = {
                client_uuid: clientUuid,
                title: formTitle.trim(),
                description: formDescription,
                location: fullLocation,
                target_departments: targetDepts,
                reporter_name: myName,
                reporter_dept: hasOperationalDept ? myDept : null,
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

            if (!navigator.onLine) {
                await addToOutbox(outboxPayload);
                setShowReportModal(false);
                resetReportForm();
                refreshOutbox();
                showMapNotice(
                    'success',
                    isEn
                        ? 'Offline Mode: Report saved on device and will sync automatically when online.'
                        : 'Mode Offline: Laporan tersimpan di perangkat dan akan otomatis dikirim saat online.'
                );
                return;
            }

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
            if (formMapResort) data.append('map_resort', formMapResort);
            if (formMapX !== null && formMapX !== undefined) data.append('map_x', String(formMapX));
            if (formMapY !== null && formMapY !== undefined) data.append('map_y', String(formMapY));
            if (formMapLabel) data.append('map_label', formMapLabel);

            const tokenMeta = typeof document !== 'undefined' ? document.querySelector('meta[name="csrf-token"]') : null;
            const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

            await axios.post('/lapangan/issues', data, {
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {}),
                },
                timeout: 45000,
            });

            setShowReportModal(false);
            resetReportForm();
            setClearDraftSignal((n) => n + 1);
            showMapNotice('success', isEn ? 'Report submitted & pinned to the map!' : 'Laporan berhasil dikirim dan langsung terpasang di peta!');
            router.reload({ only: ['issues'], preserveScroll: true, preserveState: true });
        } catch (submitErr) {
            console.error('[MapReportSubmit] Submission error:', submitErr);
            if (!submitErr?.response || (typeof navigator !== 'undefined' && !navigator.onLine)) {
                try {
                    await addToOutbox({
                        client_uuid: clientUuid,
                        title: formTitle.trim(),
                        description: formDescription,
                        location: fullLocation,
                        target_departments: targetDepts,
                        reporter_name: myName,
                        reporter_dept: hasOperationalDept ? myDept : null,
                        reporter_phone: '',
                        start_in_progress: false,
                        assigned_workers: null,
                        map_resort: formMapResort || null,
                        map_x: formMapX ?? null,
                        map_y: formMapY ?? null,
                        map_label: formMapLabel || null,
                        imageBlob: formImage || null,
                        imageName: formImage?.name || 'offline_photo.jpg',
                        imagePreview: null,
                    });
                    setShowReportModal(false);
                    resetReportForm();
                    refreshOutbox();
                    showMapNotice(
                        'success',
                        isEn
                            ? 'Connection dropped — report safely saved to device offline queue.'
                            : 'Koneksi terputus — laporan tersimpan aman ke antrean offline perangkat.'
                    );
                    return;
                } catch (outErr) {
                    console.error('[MapReportSubmit] Offline outbox fallback failed:', outErr);
                }
            }
            const errMsg = submitErr?.response?.data?.message || submitErr?.message || (isEn ? 'Failed to submit report.' : 'Gagal mengirim laporan.');
            showMapNotice('error', errMsg);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className={`lean-root ${isDark ? 'lean-theme-dark text-[#F2F3EF]' : 'lean-theme-light text-slate-800'} flex flex-col font-sans pb-24 md:pb-6 transition-colors duration-300 w-full max-w-full overflow-x-clip min-h-screen`}>
            <Head title="Peta Denah — Telunas Issue Tracker" />
            <LeanHeader
                activePage="map"
                viewMode="map"
                currentUser={currentUser}
                outboxProps={{
                    outboxCount,
                    isOnline,
                    onOpenOutbox: () => router.visit('/lapangan'),
                }}
            />

            <main className="w-full px-2 sm:px-4 lg:px-8 pt-2 sm:pt-4 flex-1">
                <InitialDeferred data="issues" fallback={<MapCanvasSkeleton isDark={isDark} />}>
                    <Suspense fallback={<MapCanvasSkeleton isDark={isDark} />}>
                        <LeanInteractiveMapView
                            issues={issues}
                            currentUser={currentUser}
                            onSelectIssue={openDetailIssue}
                            onOpenCreateIssue={handleOpenCreateIssueFromMap}
                            focusedIssueId={focusedMapIssueId}
                            onClearFocusIssue={() => setFocusedMapIssueId(null)}
                            initialPendingPinIssue={pendingPinIssue}
                            onClearPendingPinIssue={() => setPendingPinIssue(null)}
                            clearDraftSignal={clearDraftSignal}
                            isDark={isDark}
                            isEn={isEn}
                        />
                    </Suspense>
                </InitialDeferred>
            </main>

            {mapNotice && (
                <div className="fixed top-16 right-4 z-[70] max-w-sm animate-in fade-in slide-in-from-top-3 duration-200">
                    <div
                        className={`px-4 py-2.5 rounded-xl shadow-2xl border text-xs font-semibold flex items-center gap-2 ${
                            mapNotice.type === 'error'
                                ? 'bg-rose-950/95 text-rose-100 border-rose-500/60'
                                : 'bg-emerald-950/95 text-emerald-100 border-emerald-500/60'
                        }`}
                    >
                        {mapNotice.type === 'error' ? (
                            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        <span>{mapNotice.text}</span>
                    </div>
                </div>
            )}

            {/* IN-PAGE REPORT ISSUE MODAL (NO PAGE REDIRECT) */}
            {showReportModal && (() => {
                const showReportMap = formMainLoc === 'TPI' || formMainLoc === 'TBR';
                const hasReportAutoPin = Boolean(getAreaMapPin(formMainLoc, formArea));
                return (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm">
                        <div className={`relative w-full transition-[max-width] duration-300 ${
                            showReportMap ? 'max-w-lg lg:max-w-6xl xl:max-w-7xl' : 'max-w-lg'
                        } border rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col liquid-glass-modal ${
                            isDark ? 'liquid-glass-dark text-white' : 'liquid-glass-light text-slate-900'
                        }`}>
                            {/* Modal Header */}
                            <div className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 shrink-0 liquid-glass-subtle ${
                                isDark ? 'liquid-glass-dark border-white/10' : 'liquid-glass-light border-slate-200/70'
                            }`}>
                                <div>
                                    <h3 className={`font-semibold tracking-tight text-base flex items-center gap-2 ${
                                        isDark ? 'text-white' : 'text-slate-900'
                                    }`}>
                                        <Plus className="w-4 h-4 text-emerald-400" />
                                        {isEn ? 'Report New Issue' : 'Buat Laporan Masalah Baru'}
                                    </h3>
                                    <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                        {isEn
                                            ? 'Directly on Map — adjust pin or submit immediately'
                                            : 'Langsung di halaman Peta — sesuaikan titik pin atau kirim langsung'}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowReportModal(false);
                                        resetReportForm();
                                    }}
                                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 ${
                                        isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                    }`}
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>

                            {/* Split Body: Form Left + Interactive Resort Map Right */}
                            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                                <form
                                    onSubmit={handleReportSubmit}
                                    className={`p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 lg:flex-none ${
                                        showReportMap ? 'lg:w-[440px] xl:w-[470px] shrink-0' : 'w-full'
                                    }`}
                                >
                                    {/* Reporter Card */}
                                    <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 flex-wrap ${
                                        isDark ? 'bg-slate-800/80 border-emerald-500/30' : 'bg-emerald-50/70 border-emerald-200'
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
                                            isDark ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-white text-emerald-700 border-emerald-300'
                                        }`}>
                                            {isEn ? 'Starts Open' : 'Status Awal: Open'}
                                        </span>
                                    </div>

                                    {/* 1. Assigned Department */}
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
                                                isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                            }`}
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
                                                    ? 'Reporting to your own department: enters as Open so your Supervisor can claim and assign a technician.'
                                                    : 'Lapor ke departemen sendiri: masuk berstatus Open agar Supervisor bisa claim & tunjuk pekerja.'}
                                            </p>
                                        )}
                                    </div>

                                    {/* 2. Location Picker */}
                                    <Suspense fallback={null}>
                                        <LocationPickerFields
                                            mainLoc={formMainLoc}
                                            onChangeMainLoc={handleFormMainLocChange}
                                            selectedArea={formArea}
                                            onChangeSelectedArea={handleFormAreaChange}
                                            isManualArea={formIsManualArea}
                                            onChangeIsManualArea={setFormIsManualArea}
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
                                                          onAcceptSuggestedArea: handleAcceptFormSuggestedArea,
                                                          onSelectCoLocatedArea: handleSelectFormCoLocatedArea,
                                                      }
                                                    : null
                                            }
                                        />
                                    </Suspense>

                                    {/* Inline Mini Map on Mobile */}
                                    {showReportMap && (
                                        <div className="lg:hidden">
                                            <Suspense fallback={null}>
                                                <ResortMiniMapPicker
                                                    resort={formMainLoc}
                                                    pinX={formMapResort === formMainLoc ? formMapX : null}
                                                    pinY={formMapResort === formMainLoc ? formMapY : null}
                                                    pinLabel={formMapLabel || formArea}
                                                    pinSource={formPinSource}
                                                    canResetToAutoPin={hasReportAutoPin}
                                                    onPickCoordinate={handleFormMapClick}
                                                    onResetToAutoPin={handleFormResetToAutoPin}
                                                    onClearPin={handleFormClearPin}
                                                    isDark={isDark}
                                                    isEn={isEn}
                                                    variant="inline"
                                                />
                                            </Suspense>
                                        </div>
                                    )}

                                    {/* 3. Issue Title */}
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
                                                isDark ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                            }`}
                                            required
                                        />
                                    </div>

                                    {/* 4. Description */}
                                    <div>
                                        <label className={`block text-xs font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                            {isEn ? '4. Issue Description' : '4. Deskripsi Isu'}
                                        </label>
                                        <textarea
                                            value={formDescription}
                                            onChange={(e) => setFormDescription(e.target.value)}
                                            placeholder={isEn ? 'Explain the problem clearly...' : 'Jelaskan detail masalah (contoh: Air menetes deras ke lantai kolong wastafel)'}
                                            rows={2}
                                            className={`w-full text-xs border rounded-lg px-3 py-2 focus:outline-none focus:border-emerald-500 ${
                                                isDark ? 'bg-slate-800 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                            }`}
                                        />
                                    </div>

                                    {/* 5. Photo Proof */}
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
                                                isDark ? 'border-slate-700 hover:border-slate-600 bg-slate-800/40 hover:bg-slate-800/70' : 'border-slate-300 hover:border-emerald-400 bg-slate-50 hover:bg-slate-100'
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
                                                    onChange={handleFormImageChange}
                                                    className="hidden"
                                                />
                                            </label>
                                        )}
                                    </div>

                                    {!isOnline && (
                                        <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-2">
                                            <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
                                            <span className="text-[11px] leading-tight">
                                                {isEn
                                                    ? 'Device is offline. Report will be saved to offline queue.'
                                                    : 'Perangkat sedang offline. Laporan akan disimpan ke antrean offline.'}
                                            </span>
                                        </div>
                                    )}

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

                                {/* Desktop Side Map */}
                                {showReportMap && (
                                    <div className={`hidden lg:flex lg:flex-1 lg:min-w-0 border-l ${
                                        isDark ? 'border-white/10' : 'border-slate-200/80'
                                    }`}>
                                        <div className="w-full h-full">
                                            <Suspense fallback={null}>
                                                <ResortMiniMapPicker
                                                    resort={formMainLoc}
                                                    pinX={formMapResort === formMainLoc ? formMapX : null}
                                                    pinY={formMapResort === formMainLoc ? formMapY : null}
                                                    pinLabel={formMapLabel || formArea}
                                                    pinSource={formPinSource}
                                                    canResetToAutoPin={hasReportAutoPin}
                                                    onPickCoordinate={handleFormMapClick}
                                                    onResetToAutoPin={handleFormResetToAutoPin}
                                                    onClearPin={handleFormClearPin}
                                                    isDark={isDark}
                                                    isEn={isEn}
                                                    variant="side"
                                                />
                                            </Suspense>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* DETAIL MODAL FROM MAP SELECTION */}
            <TravelingIssueModal
                isOpen={Boolean(activeDetailIssue)}
                originRect={detailOriginRect}
                isClosing={isDetailModalClosing}
                onRequestClose={closeDetailIssue}
                panelClassName={`w-full max-w-lg border rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden liquid-glass-modal ${
                    isDark ? 'liquid-glass-dark' : 'liquid-glass-light'
                }`}
            >
                {({ contentStyle }) =>
                    activeDetailIssue ? (
                        <>
                        {/* Header */}
                        <div className={`p-4 border-b flex items-start justify-between gap-3 ${
                            isDark ? 'border-slate-800' : 'border-slate-200'
                        }`}>
                            <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className={`font-mono font-semibold tabular-nums text-xs ${
                                        isDark ? 'text-emerald-400' : 'text-emerald-700'
                                    }`}>
                                        #{activeDetailIssue.issue_code || ('LEAN-' + activeDetailIssue.id)}
                                    </span>
                                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                                        activeDetailIssue.status === 'open'
                                            ? (isDark ? 'bg-rose-950/50 text-rose-300 border-rose-500/30' : 'bg-rose-50 text-rose-700 border-rose-200')
                                            : activeDetailIssue.status === 'in_progress'
                                            ? (isDark ? 'bg-amber-950/50 text-amber-300 border-amber-500/30' : 'bg-amber-50 text-amber-700 border-amber-200')
                                            : activeDetailIssue.status === 'pending'
                                            ? (isDark ? 'bg-sky-950/50 text-sky-300 border-sky-500/30' : 'bg-sky-50 text-sky-700 border-sky-200')
                                            : (isDark ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                                    }`}>
                                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            activeDetailIssue.status === 'open'
                                                ? 'bg-rose-500'
                                                : activeDetailIssue.status === 'in_progress'
                                                ? 'bg-amber-500'
                                                : activeDetailIssue.status === 'pending'
                                                ? 'bg-sky-500'
                                                : 'bg-emerald-500'
                                        }`} />
                                        {activeDetailIssue.status === 'open'
                                            ? (isEn ? 'Open' : 'Baru')
                                            : activeDetailIssue.status === 'in_progress'
                                            ? (isEn ? 'In Progress' : 'Dikerjakan')
                                            : activeDetailIssue.status === 'pending'
                                            ? 'Pending'
                                            : (isEn ? 'Resolved' : 'Selesai')}
                                    </span>
                                </div>
                                <h3 className={`font-semibold tracking-tight text-base leading-snug truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {activeDetailIssue.title}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={closeDetailIssue}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors duration-150 shrink-0 ${
                                    isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
                                }`}
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        {/* Body */}
                        <div className="p-4 overflow-y-auto space-y-4 flex-1 text-xs" style={contentStyle}>
                            {/* Location & Time */}
                            <div className="grid grid-cols-2 gap-2">
                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                                    <span className="text-[10px] text-slate-400 block">{isEn ? 'Location' : 'Lokasi'}</span>
                                    <span className={`font-semibold flex items-center gap-1 mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                        <MapPin className="w-3.5 h-3.5" />
                                        {activeDetailIssue.location}
                                    </span>
                                </div>
                                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                                    <span className="text-[10px] text-slate-400 block">{isEn ? 'Created At' : 'Dilaporkan'}</span>
                                    <span className="font-semibold tabular-nums flex items-center gap-1 mt-0.5">
                                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                                        {formatDateTimeId(activeDetailIssue.created_at)}
                                    </span>
                                </div>
                            </div>

                            {/* Description */}
                            {activeDetailIssue.description && (
                                <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-800/50 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'}`}>
                                    <p className="text-[11px] font-bold text-slate-400 mb-1">{isEn ? 'Description' : 'Deskripsi Masalah'}</p>
                                    <p className="leading-relaxed whitespace-pre-wrap">{activeDetailIssue.description}</p>
                                </div>
                            )}

                            {/* Photo Proof */}
                            {activeDetailIssue.image_url && (
                                <div className="space-y-1">
                                    <span className="text-[11px] font-bold text-slate-400">{isEn ? 'Photo Evidence' : 'Foto Bukti'}</span>
                                    <div className="rounded-xl overflow-hidden border border-slate-700 max-h-56 bg-black/40">
                                        <ImageWithSkeleton
                                            src={activeDetailIssue.image_url}
                                            alt="Proof"
                                            isDark={isDark}
                                            containerClassName="w-full"
                                            className="w-full max-h-56 object-cover"
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Timeline Aktivitas (Per-Fase Departemen jika pernah dialihkan) */}
                            <Suspense fallback={null}>
                                <IssueActivityTimeline
                                    issue={activeDetailIssue}
                                    isDark={isDark}
                                    isEn={isEn}
                                    formatDateTimeId={formatDateTimeId}
                                    formatDeptDisplay={formatDeptDisplay}
                                    showActorDept={false}
                                    title={isEn ? 'Activity History' : 'Riwayat Aktivitas'}
                                />
                            </Suspense>

                            {/* View Full in Dashboard Link */}
                            <div className="pt-2">
                                <button
                                    type="button"
                                    onClick={() => router.visit(`/lapangan?issue=${activeDetailIssue.id}`)}
                                    className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                                >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>{isEn ? 'Open Full Issue Details in Dashboard' : 'Buka Detail Penuh di Dashboard'}</span>
                                </button>
                            </div>
                        </div>
                        </>
                    ) : null
                }
            </TravelingIssueModal>

            {/* Scroll-to-Top Floating Button (Desktop + Mobile) */}
            <ScrollToTopButton isDark={isDark} isEn={isEn} />

            {/* Mobile Bottom Navigation Bar */}
            <LeanBottomNav activePage="map" onReport={handleOpenBlankReportOnMap} />
        </div>
    );
}
