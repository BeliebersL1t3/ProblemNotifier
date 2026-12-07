const test = require('node:test');
const assert = require('node:assert/strict');
const {
    createOutboundSendQueue,
    createSlidingWindowLimiter,
} = require('../services/outboundRateLimiter');

test('outbound send queue enforces sequential pacing at minIntervalMs', async () => {
    let fakeNow = 1000;
    const sleepCalls = [];
    const executionTimes = [];

    const queue = createOutboundSendQueue({
        minIntervalMs: 400,
        maxQueueSize: 10,
        now: () => fakeNow,
        sleep: async (ms) => {
            sleepCalls.push(ms);
            fakeNow += ms;
        },
    });

    const p1 = queue.enqueue(async () => {
        executionTimes.push(fakeNow);
        return 'first';
    });
    const p2 = queue.enqueue(async () => {
        executionTimes.push(fakeNow);
        return 'second';
    });
    const p3 = queue.enqueue(async () => {
        executionTimes.push(fakeNow);
        return 'third';
    });

    const results = await Promise.all([p1, p2, p3]);
    assert.deepEqual(results, ['first', 'second', 'third']);
    assert.deepEqual(executionTimes, [1000, 1400, 1800]);
    assert.deepEqual(sleepCalls, [400, 400]);
    assert.equal(queue.getStats().pending, 0);
});

test('outbound send queue isolates task failure and continues processing', async () => {
    let fakeNow = 5000;
    const queue = createOutboundSendQueue({
        minIntervalMs: 100,
        maxQueueSize: 5,
        now: () => fakeNow,
        sleep: async (ms) => {
            fakeNow += ms;
        },
    });

    const failing = queue.enqueue(async () => {
        throw new Error('simulated send failure');
    });
    const succeeding = queue.enqueue(async () => 'recovered');

    await assert.rejects(failing, /simulated send failure/);
    assert.equal(await succeeding, 'recovered');
    assert.equal(queue.getStats().pending, 0);
});

test('outbound send queue rejects with 429 OUTBOUND_QUEUE_FULL when maxQueueSize exceeded', async () => {
    let releaseFirst;
    const blocker = new Promise((resolve) => {
        releaseFirst = resolve;
    });

    const queue = createOutboundSendQueue({
        minIntervalMs: 0,
        maxQueueSize: 2,
    });

    const p1 = queue.enqueue(() => blocker);
    const p2 = queue.enqueue(async () => 'second');
    const p3 = queue.enqueue(async () => 'overflow');

    await assert.rejects(p3, (err) => {
        assert.equal(err.code, 'OUTBOUND_QUEUE_FULL');
        assert.equal(err.statusCode, 429);
        return true;
    });

    releaseFirst('done');
    assert.deepEqual(await Promise.all([p1, p2]), ['done', 'second']);
    assert.equal(queue.getStats().pending, 0);
});

test('sliding window limiter enforces maxRequests and resets once window elapses', () => {
    let fakeNow = 10_000;
    const limiter = createSlidingWindowLimiter({
        maxRequests: 3,
        windowMs: 1000,
        now: () => fakeNow,
    });

    assert.equal(limiter.check('ip:1').allowed, true);
    fakeNow += 100;
    assert.equal(limiter.check('ip:1').allowed, true);
    fakeNow += 100;
    assert.equal(limiter.check('ip:1').allowed, true);

    const blocked = limiter.check('ip:1');
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
    assert.ok(blocked.retryAfterSec >= 1);

    // Other key remains unblocked
    assert.equal(limiter.check('ip:2').allowed, true);

    // Advance past window expiry from first request (10_000 + 1000)
    fakeNow = 11_050;
    const afterExpiry = limiter.check('ip:1');
    assert.equal(afterExpiry.allowed, true);
});
