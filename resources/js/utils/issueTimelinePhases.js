/**
 * Parse an ISO-8601 date string into epoch milliseconds, or null if invalid.
 */
export function parseIsoTimeMs(isoStr) {
    if (!isoStr || typeof isoStr !== 'string') {
        return null;
    }
    const ms = Date.parse(isoStr);
    return Number.isFinite(ms) ? ms : null;
}

/**
 * Format duration in minutes into a compact human-readable label (ID or EN).
 */
export function formatPhaseDuration(minutes, isEn = false) {
    if (minutes === null || minutes === undefined || minutes === '' || !Number.isFinite(Number(minutes))) {
        return null;
    }
    const total = Math.max(0, Math.round(Number(minutes)));
    if (total < 60) {
        return `${total}m`;
    }
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (h < 24) {
        return isEn
            ? (m > 0 ? `${h}h ${m}m` : `${h}h`)
            : (m > 0 ? `${h}j ${m}m` : `${h}j`);
    }
    const d = Math.floor(h / 24);
    const remH = h % 24;
    return isEn
        ? (remH > 0 ? `${d}d ${remH}h` : `${d}d`)
        : (remH > 0 ? `${d}h ${remH}j` : `${d}h`);
}

function diffMinutesBetween(startAt, endAtOrMs) {
    const startMs = parseIsoTimeMs(startAt);
    const endMs = typeof endAtOrMs === 'number' ? endAtOrMs : parseIsoTimeMs(endAtOrMs);
    if (startMs === null || endMs === null) {
        return null;
    }
    return Math.max(0, Math.round((endMs - startMs) / 60000));
}

function normDept(dept) {
    return String(dept || '').trim().toLowerCase();
}

/**
 * Partition an issue's activity logs into per-department phases separated by
 * accepted department transfers, while keeping legacy issues and failed/cancelled
 * transfer attempts cleanly inside their owning department phase.
 */
export function buildDepartmentTimelinePhases(issue, nowMs = Date.now()) {
    const activityLogs = (Array.isArray(issue?.progress_logs) ? issue.progress_logs : [])
        .filter((log) => log && log.type !== 'transfer');

    const rawTransfers = Array.isArray(issue?.transfer_history) ? issue.transfer_history : [];
    const acceptedWrappers = rawTransfers
        .map((hist, origIdx) => {
            if (!hist || (hist.status || 'accepted') !== 'accepted') {
                return null;
            }
            const handoverAt = hist.decided_at || hist.transferred_at || null;
            return {
                hist,
                origIdx,
                handoverAt,
                handoverMs: parseIsoTimeMs(handoverAt),
            };
        })
        .filter(Boolean)
        .sort((a, b) => {
            if (a.handoverMs !== null && b.handoverMs !== null && a.handoverMs !== b.handoverMs) {
                return a.handoverMs - b.handoverMs;
            }
            if (a.handoverMs !== null && b.handoverMs === null) return -1;
            if (a.handoverMs === null && b.handoverMs !== null) return 1;
            return a.origIdx - b.origIdx;
        });

    if (acceptedWrappers.length === 0) {
        return {
            hasTransfers: false,
            totalLogs: activityLogs.length,
            displayedLogs: activityLogs.length,
            activityLogs,
            phases: [],
        };
    }

    const acceptedTransfers = acceptedWrappers.map((item) => item.hist);
    const phaseCount = acceptedTransfers.length + 1;
    const phases = [];

    for (let i = 0; i < phaseCount; i++) {
        const isCurrent = i === phaseCount - 1;
        const isResolvedEnd = isCurrent && issue?.status === 'resolved' && Boolean(issue?.resolved_at);
        const outgoingTransfer = i < acceptedTransfers.length ? acceptedTransfers[i] : null;
        const incomingTransfer = i > 0 ? acceptedTransfers[i - 1] : null;

        const dept = outgoingTransfer
            ? (outgoingTransfer.from_department || 'Umum')
            : (acceptedTransfers[acceptedTransfers.length - 1].to_department || issue?.target_departments?.[0] || 'Umum');

        const startAt = i === 0
            ? (issue?.created_at || activityLogs[0]?.created_at || null)
            : (incomingTransfer?.decided_at || incomingTransfer?.transferred_at || null);

        const endAt = outgoingTransfer
            ? (outgoingTransfer.decided_at || outgoingTransfer.transferred_at || null)
            : (isResolvedEnd ? issue.resolved_at : null);

        let heldMinutes = null;
        if (outgoingTransfer) {
            const rawHeld = outgoingTransfer.held_minutes;
            if (rawHeld !== null && rawHeld !== undefined && rawHeld !== '' && Number.isFinite(Number(rawHeld))) {
                heldMinutes = Math.max(0, Math.round(Number(rawHeld)));
            } else {
                heldMinutes = diffMinutesBetween(startAt, endAt);
            }
        } else {
            heldMinutes = diffMinutesBetween(startAt, endAt || nowMs);
        }

        phases.push({
            index: i,
            phaseNumber: i + 1,
            dept,
            startAt,
            endAt,
            isCurrent,
            isResolvedEnd,
            heldMinutes,
            outgoingTransfer,
            outgoingTransferLog: null,
            logs: [],
        });
    }

    const matchedBoundaryByLogIndex = new Map();
    const boundaryMatched = new Array(acceptedTransfers.length).fill(false);

    // Pass 1: exact log_id match for 2-step ACC transfers
    activityLogs.forEach((log, logIdx) => {
        if (log.type !== 'transfer_accepted' || !log.id) {
            return;
        }
        const matchIdx = acceptedTransfers.findIndex(
            (hist, k) => !boundaryMatched[k] && hist.log_id && hist.log_id === log.id
        );
        if (matchIdx !== -1) {
            matchedBoundaryByLogIndex.set(logIdx, matchIdx);
            boundaryMatched[matchIdx] = true;
        }
    });

    // Pass 2: fallback matching for remaining transfer_accepted logs without log_id
    activityLogs.forEach((log, logIdx) => {
        if (log.type !== 'transfer_accepted' || matchedBoundaryByLogIndex.has(logIdx)) {
            return;
        }
        const logFrom = normDept(log.from_department);
        const logTo = normDept(log.to_department);
        let matchIdx = -1;

        if (logFrom && logTo) {
            matchIdx = acceptedTransfers.findIndex(
                (hist, k) => !boundaryMatched[k]
                    && normDept(hist.from_department) === logFrom
                    && normDept(hist.to_department) === logTo
            );
        }
        if (matchIdx === -1) {
            matchIdx = acceptedTransfers.findIndex((_, k) => !boundaryMatched[k]);
        }
        if (matchIdx !== -1) {
            matchedBoundaryByLogIndex.set(logIdx, matchIdx);
            boundaryMatched[matchIdx] = true;
        }
    });

    let currentPhaseIdx = 0;

    activityLogs.forEach((log, idx) => {
        if (matchedBoundaryByLogIndex.has(idx)) {
            const boundaryIdx = matchedBoundaryByLogIndex.get(idx);
            phases[boundaryIdx].outgoingTransferLog = log;
            currentPhaseIdx = Math.max(currentPhaseIdx, boundaryIdx + 1);
            return;
        }

        const logMs = parseIsoTimeMs(log.created_at);
        while (currentPhaseIdx < acceptedTransfers.length && !boundaryMatched[currentPhaseIdx]) {
            const boundaryMs = acceptedWrappers[currentPhaseIdx].handoverMs;
            if (boundaryMs !== null && logMs !== null && logMs > boundaryMs) {
                currentPhaseIdx += 1;
            } else {
                break;
            }
        }

        phases[currentPhaseIdx].logs.push(log);
    });

    const displayedLogs = phases.reduce((sum, phase) => sum + phase.logs.length, 0);

    return {
        hasTransfers: true,
        totalLogs: activityLogs.length,
        displayedLogs,
        activityLogs,
        phases,
    };
}
