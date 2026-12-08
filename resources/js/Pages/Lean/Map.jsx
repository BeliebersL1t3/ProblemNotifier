import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { useLeanTheme } from '@/hooks/useLeanTheme';
import { useLanguage } from '@/context/LanguageContext';
import LeanHeader from '@/Components/CampusFix/LeanHeader';
import LeanBottomNav from '@/Components/CampusFix/LeanBottomNav';
import LeanInteractiveMapView from '@/Components/CampusFix/LeanInteractiveMapView';
import IssueActivityTimeline from '@/Components/CampusFix/IssueActivityTimeline';
import { MapCanvasSkeleton, ImageWithSkeleton, InitialDeferred } from '@/Components/CampusFix/SkeletonUI';
import { TravelingIssueModal, useTravelingModal } from '@/Components/CampusFix/TravelingIssueModal';
import {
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
    const formatDeptDisplay = (dept) => {
        if (!dept) return dept;
        if (isEn && (dept === 'Umum' || dept === 'Lainnya')) return 'General';
        return dept;
    };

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

    // Handle Open Create Issue from Map -> navigate to dashboard with prefilled query
    const handleOpenCreateIssueFromMap = ({ resort, x, y, label }) => {
        const query = new URLSearchParams();
        query.set('report', '1');
        if (resort) query.set('map_resort', resort);
        if (x !== null && x !== undefined) query.set('map_x', String(x));
        if (y !== null && y !== undefined) query.set('map_y', String(y));
        if (label) query.set('map_label', label);
        router.visit(`/lapangan?${query.toString()}`);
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
                    <LeanInteractiveMapView
                        issues={issues}
                        currentUser={currentUser}
                        onSelectIssue={openDetailIssue}
                        onOpenCreateIssue={handleOpenCreateIssueFromMap}
                        focusedIssueId={focusedMapIssueId}
                        onClearFocusIssue={() => setFocusedMapIssueId(null)}
                        initialPendingPinIssue={pendingPinIssue}
                        onClearPendingPinIssue={() => setPendingPinIssue(null)}
                        isDark={isDark}
                        isEn={isEn}
                    />
                </InitialDeferred>
            </main>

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
                            <IssueActivityTimeline
                                issue={activeDetailIssue}
                                isDark={isDark}
                                isEn={isEn}
                                formatDateTimeId={formatDateTimeId}
                                formatDeptDisplay={formatDeptDisplay}
                                showActorDept={false}
                                title={isEn ? 'Activity History' : 'Riwayat Aktivitas'}
                            />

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

            {/* Mobile Bottom Navigation Bar */}
            <LeanBottomNav activePage="map" />
        </div>
    );
}
