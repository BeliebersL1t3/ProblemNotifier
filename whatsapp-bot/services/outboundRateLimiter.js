/**
 * Create a sequential FIFO outbound queue that enforces a minimum interval
 * between WhatsApp message sends and bounds queue depth with 429 backpressure.
 */
function createOutboundSendQueue({
    minIntervalMs = 400,
    maxQueueSize = 50,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
    let pendingCount = 0;
    let lastExecutedAt = 0;
    let tail = Promise.resolve();

    function enqueue(task) {
        if (typeof task !== 'function') {
            return Promise.reject(new TypeError('Queued task must be a function.'));
        }

        if (pendingCount >= maxQueueSize) {
            const err = new Error('Outbound WhatsApp notification queue is full.');
            err.code = 'OUTBOUND_QUEUE_FULL';
            err.statusCode = 429;
            return Promise.reject(err);
        }

        pendingCount += 1;

        const runPromise = tail.then(async () => {
            if (lastExecutedAt > 0 && minIntervalMs > 0) {
                const elapsed = now() - lastExecutedAt;
                const waitMs = minIntervalMs - elapsed;
                if (waitMs > 0) {
                    await sleep(waitMs);
                }
            }

            try {
                return await task();
            } finally {
                lastExecutedAt = now();
            }
        });

        tail = runPromise.then(
            () => {
                pendingCount = Math.max(0, pendingCount - 1);
            },
            () => {
                pendingCount = Math.max(0, pendingCount - 1);
            }
        );

        return runPromise;
    }

    function getStats() {
        return {
            pending: pendingCount,
            minIntervalMs,
            maxQueueSize,
        };
    }

    return {
        enqueue,
        getStats,
    };
}

/**
 * Create an in-memory sliding-window rate limiter with Express middleware support.
 */
function createSlidingWindowLimiter({
    maxRequests = 60,
    windowMs = 60_000,
    now = () => Date.now(),
} = {}) {
    const buckets = new Map();

    function pruneExpired(cutoff) {
        if (buckets.size <= 500) {
            return;
        }
        for (const [k, timestamps] of buckets.entries()) {
            const newest = timestamps[timestamps.length - 1] ?? 0;
            if (newest <= cutoff) {
                buckets.delete(k);
            }
        }
    }

    function check(rawKey) {
        const key = String(rawKey || 'anonymous');
        const currentNow = now();
        const cutoff = currentNow - windowMs;

        pruneExpired(cutoff);

        const existing = buckets.get(key) || [];
        const recent = existing.filter((ts) => ts > cutoff);

        if (recent.length >= maxRequests) {
            buckets.set(key, recent);
            const oldestInWindow = recent[0] ?? currentNow;
            const retryAfterMs = Math.max(1, windowMs - (currentNow - oldestInWindow));
            const retryAfterSec = Math.max(1, Math.ceil(retryAfterMs / 1000));
            return {
                allowed: false,
                remaining: 0,
                retryAfterSec,
            };
        }

        recent.push(currentNow);
        buckets.set(key, recent);

        return {
            allowed: true,
            remaining: Math.max(0, maxRequests - recent.length),
            retryAfterSec: 0,
        };
    }

    function middleware(keyFn = (req) => req.ip || 'local') {
        return (req, res, next) => {
            const result = check(keyFn(req));
            if (!result.allowed) {
                res.set('Retry-After', String(result.retryAfterSec));
                return res.status(429).json({
                    success: false,
                    error: 'Too many requests to WhatsApp bot. Please slow down.',
                    retryAfterSec: result.retryAfterSec,
                });
            }
            return next();
        };
    }

    return {
        check,
        middleware,
    };
}

module.exports = {
    createOutboundSendQueue,
    createSlidingWindowLimiter,
};
