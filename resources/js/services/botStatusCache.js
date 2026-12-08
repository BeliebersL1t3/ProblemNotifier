import axios from 'axios';

let cachedStatus = null;
let cachedAt = 0;
let inFlightPromise = null;
const listeners = new Set();

export function getCachedBotStatus() {
    return cachedStatus;
}

export function subscribeBotStatus(listener) {
    if (typeof listener !== 'function') {
        return () => {};
    }
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

function notifyListeners(status) {
    listeners.forEach((listener) => {
        try {
            listener(status);
        } catch (err) {
            console.warn('[botStatusCache] Listener error:', err?.message || err);
        }
    });
}

export async function fetchBotStatusShared({ force = false, maxAgeMs = 4000 } = {}) {
    if (!force && cachedStatus !== null && Date.now() - cachedAt < maxAgeMs) {
        return cachedStatus;
    }

    if (!force && inFlightPromise) {
        return inFlightPromise;
    }

    const suffix = force ? '?fresh=1' : '';
    const run = (async () => {
        try {
            let res;
            try {
                res = await axios.get(`/api/bot/status${suffix}`);
            } catch (apiErr) {
                console.warn('[botStatusCache] /api/bot/status fallback to /bot/status:', apiErr?.message || apiErr);
                res = await axios.get(`/bot/status${suffix}`);
            }

            const payload = res?.data ?? { connected: false, status: 'offline', wa_url: null };
            cachedStatus = payload;
            cachedAt = Date.now();
            notifyListeners(payload);
            return payload;
        } catch (err) {
            console.warn('[botStatusCache] Failed polling bot status:', err?.message || err);
            if (cachedStatus !== null) {
                return cachedStatus;
            }
            const fallbackPayload = { connected: false, status: 'offline', wa_url: null };
            notifyListeners(fallbackPayload);
            return fallbackPayload;
        } finally {
            if (inFlightPromise === run) {
                inFlightPromise = null;
            }
        }
    })();

    inFlightPromise = run;
    return run;
}
