import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildDepartmentTimelinePhases,
    formatPhaseDuration,
    parseIsoTimeMs,
} from '../../resources/js/utils/issueTimelinePhases.js';

test('non-transferred issue returns hasTransfers=false and filters legacy transfer logs', () => {
    const issue = {
        id: 101,
        status: 'in_progress',
        created_at: '2026-12-01T08:00:00+07:00',
        target_departments: ['IT'],
        progress_logs: [
            { id: 'log-1', type: 'created', actor: 'Admin', created_at: '2026-12-01T08:00:00+07:00' },
            { id: 'log-tr', type: 'transfer', actor: 'Legacy', created_at: '2026-12-01T09:00:00+07:00' },
            { id: 'log-2', type: 'progress', actor: 'Tech A', created_at: '2026-12-01T10:00:00+07:00' },
        ],
        transfer_history: [
            {
                status: 'rejected',
                from_department: 'IT',
                to_department: 'Engineer',
                transferred_at: '2026-12-01T09:30:00+07:00',
            },
        ],
    };

    const result = buildDepartmentTimelinePhases(issue);
    assert.equal(result.hasTransfers, false);
    assert.equal(result.phases.length, 0);
    assert.equal(result.activityLogs.length, 2);
    assert.deepEqual(
        result.activityLogs.map((l) => l.id),
        ['log-1', 'log-2']
    );
});

test('legacy transferred issue (#395 shape) partitions into source Engineer phase (4 logs) and active OE phase (0 logs)', () => {
    const issue = {
        id: 395,
        status: 'open',
        created_at: '2026-12-02T09:57:26+07:00',
        target_departments: ['OE'],
        progress_logs: [
            { id: 'l1', type: 'claim', created_on_report: true, actor: 'Phillip', created_at: '2026-12-02T09:57:26+07:00' },
            { id: 'l2', type: 'progress', actor: 'Phillip', created_at: '2026-12-02T10:10:00+07:00' },
            { id: 'l3', type: 'progress', actor: 'Phillip', created_at: '2026-12-02T10:17:00+07:00' },
            { id: 'l4', type: 'progress', actor: 'Phillip', created_at: '2026-12-02T14:04:00+07:00' },
        ],
        transfer_history: [
            {
                from_department: 'Engineer',
                to_department: 'OE',
                transferred_at: '2026-12-03T15:05:55+07:00',
                transferred_by: 'Phillip',
                reason: 'rtrtrtrtrtr',
                held_minutes: 1748,
            },
        ],
    };

    const nowMs = parseIsoTimeMs('2026-12-03T17:05:55+07:00');
    const result = buildDepartmentTimelinePhases(issue, nowMs);

    assert.equal(result.hasTransfers, true);
    assert.equal(result.displayedLogs, 4);
    assert.equal(result.phases.length, 2);

    const [p1, p2] = result.phases;
    assert.equal(p1.dept, 'Engineer');
    assert.equal(p1.phaseNumber, 1);
    assert.equal(p1.isCurrent, false);
    assert.equal(p1.heldMinutes, 1748);
    assert.equal(p1.startAt, '2026-12-02T09:57:26+07:00');
    assert.equal(p1.endAt, '2026-12-03T15:05:55+07:00');
    assert.deepEqual(p1.logs.map((l) => l.id), ['l1', 'l2', 'l3', 'l4']);
    assert.equal(p1.outgoingTransfer.to_department, 'OE');
    assert.equal(p1.outgoingTransferLog, null);

    assert.equal(p2.dept, 'OE');
    assert.equal(p2.phaseNumber, 2);
    assert.equal(p2.isCurrent, true);
    assert.equal(p2.isResolvedEnd, false);
    assert.equal(p2.startAt, '2026-12-03T15:05:55+07:00');
    assert.equal(p2.endAt, null);
    assert.equal(p2.heldMinutes, 120);
    assert.equal(p2.logs.length, 0);
    assert.equal(p2.outgoingTransfer, null);
});

test('two-step transfer keeps rejected/cancelled attempts in source phase, binds transfer_accepted via log_id, and splits same-second post-ACC logs', () => {
    const issue = {
        id: 500,
        status: 'in_progress',
        created_at: '2026-12-05T08:00:00+07:00',
        target_departments: ['IT'],
        progress_logs: [
            { id: 'c1', type: 'created', actor: 'Reporter', created_at: '2026-12-05T08:00:00+07:00' },
            { id: 'tr-req-1', type: 'transfer_request', actor: 'Budi', created_at: '2026-12-05T09:00:00+07:00' },
            { id: 'tr-rej-1', type: 'transfer_rejected', actor: 'Andi', created_at: '2026-12-05T09:15:00+07:00' },
            { id: 'tr-req-2', type: 'transfer_request', actor: 'Budi', created_at: '2026-12-05T09:30:00+07:00' },
            { id: 'tr-can-2', type: 'transfer_cancelled', actor: 'Budi', created_at: '2026-12-05T09:40:00+07:00' },
            { id: 'tr-req-3', type: 'transfer_request', actor: 'Budi', created_at: '2026-12-05T10:00:00+07:00' },
            { id: 'acc-log-3', type: 'transfer_accepted', actor: 'Rina', created_at: '2026-12-05T10:05:00+07:00', wa_status: 'sent' },
            { id: 'it-claim', type: 'claim', actor: 'Rina', created_at: '2026-12-05T10:05:00+07:00' },
        ],
        transfer_history: [
            {
                transfer_id: 't1',
                status: 'rejected',
                from_department: 'Engineer',
                to_department: 'OE',
                transferred_at: '2026-12-05T09:00:00+07:00',
                decided_at: '2026-12-05T09:15:00+07:00',
            },
            {
                transfer_id: 't2',
                status: 'cancelled',
                from_department: 'Engineer',
                to_department: 'Housekeeping',
                transferred_at: '2026-12-05T09:30:00+07:00',
                decided_at: '2026-12-05T09:40:00+07:00',
            },
            {
                transfer_id: 't3',
                status: 'accepted',
                log_id: 'acc-log-3',
                from_department: 'Engineer',
                to_department: 'IT',
                transferred_at: '2026-12-05T10:00:00+07:00',
                decided_at: '2026-12-05T10:05:00+07:00',
                held_minutes: 125,
            },
        ],
    };

    const result = buildDepartmentTimelinePhases(issue, parseIsoTimeMs('2026-12-05T11:05:00+07:00'));
    assert.equal(result.hasTransfers, true);
    assert.equal(result.phases.length, 2);
    assert.equal(result.displayedLogs, 7);

    const [p1, p2] = result.phases;
    assert.deepEqual(
        p1.logs.map((l) => l.id),
        ['c1', 'tr-req-1', 'tr-rej-1', 'tr-req-2', 'tr-can-2', 'tr-req-3']
    );
    assert.equal(p1.outgoingTransferLog.id, 'acc-log-3');
    assert.equal(p1.heldMinutes, 125);

    assert.equal(p2.dept, 'IT');
    assert.deepEqual(p2.logs.map((l) => l.id), ['it-claim']);
    assert.equal(p2.heldMinutes, 60);
});

test('multi-hop resolved transfer produces 3 phases with accurate boundaries and resolved marker', () => {
    const issue = {
        id: 777,
        status: 'resolved',
        created_at: '2026-12-01T08:00:00+07:00',
        resolved_at: '2026-12-03T12:00:00+07:00',
        target_departments: ['IT'],
        progress_logs: [
            { id: 'p1-a', type: 'created', actor: 'A', created_at: '2026-12-01T08:00:00+07:00' },
            { id: 'p1-req', type: 'transfer_request', actor: 'A', created_at: '2026-12-01T10:00:00+07:00' },
            { id: 'acc-1', type: 'transfer_accepted', actor: 'B', created_at: '2026-12-01T11:00:00+07:00' },
            { id: 'p2-a', type: 'progress', actor: 'B', created_at: '2026-12-02T09:00:00+07:00' },
            { id: 'acc-2', type: 'transfer_accepted', actor: 'C', created_at: '2026-12-02T15:00:00+07:00' },
            { id: 'p3-a', type: 'resolved', actor: 'C', created_at: '2026-12-03T12:00:00+07:00' },
        ],
        transfer_history: [
            {
                status: 'accepted',
                log_id: 'acc-1',
                from_department: 'Engineer',
                to_department: 'OE',
                transferred_at: '2026-12-01T10:00:00+07:00',
                decided_at: '2026-12-01T11:00:00+07:00',
                held_minutes: 180,
            },
            {
                status: 'accepted',
                log_id: 'acc-2',
                from_department: 'OE',
                to_department: 'IT',
                transferred_at: '2026-12-02T14:30:00+07:00',
                decided_at: '2026-12-02T15:00:00+07:00',
            },
        ],
    };

    const result = buildDepartmentTimelinePhases(issue);
    assert.equal(result.hasTransfers, true);
    assert.equal(result.phases.length, 3);
    assert.equal(result.displayedLogs, 4);

    assert.equal(result.phases[0].dept, 'Engineer');
    assert.deepEqual(result.phases[0].logs.map((l) => l.id), ['p1-a', 'p1-req']);
    assert.equal(result.phases[0].heldMinutes, 180);

    assert.equal(result.phases[1].dept, 'OE');
    assert.equal(result.phases[1].startAt, '2026-12-01T11:00:00+07:00');
    assert.equal(result.phases[1].endAt, '2026-12-02T15:00:00+07:00');
    assert.deepEqual(result.phases[1].logs.map((l) => l.id), ['p2-a']);
    assert.equal(result.phases[1].heldMinutes, 28 * 60);

    assert.equal(result.phases[2].dept, 'IT');
    assert.equal(result.phases[2].isCurrent, true);
    assert.equal(result.phases[2].isResolvedEnd, true);
    assert.equal(result.phases[2].startAt, '2026-12-02T15:00:00+07:00');
    assert.equal(result.phases[2].endAt, '2026-12-03T12:00:00+07:00');
    assert.deepEqual(result.phases[2].logs.map((l) => l.id), ['p3-a']);
    assert.equal(result.phases[2].heldMinutes, 21 * 60);
});

test('formatPhaseDuration formats minutes, hours, and days cleanly in ID and EN', () => {
    assert.equal(formatPhaseDuration(null, false), null);
    assert.equal(formatPhaseDuration(45, false), '45m');
    assert.equal(formatPhaseDuration(45, true), '45m');
    assert.equal(formatPhaseDuration(125, false), '2j 5m');
    assert.equal(formatPhaseDuration(125, true), '2h 5m');
    assert.equal(formatPhaseDuration(1748, false), '1h 5j');
    assert.equal(formatPhaseDuration(1748, true), '1d 5h');
    assert.equal(formatPhaseDuration(2880, false), '2h');
    assert.equal(formatPhaseDuration(2880, true), '2d');
});
