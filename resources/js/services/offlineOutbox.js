/**
 * Offline Outbox Service using IndexedDB for Telunas Resorts
 * Stores tickets and photos locally when offline (0 bar) and auto-syncs when online.
 */

import axios from 'axios';

const DB_NAME = 'telunas_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'outbox_tickets';

let dbPromise = null;

function formatTxError(error, fallbackMsg) {
    if (error?.name === 'QuotaExceededError') {
        return 'Memori penyimpanan offline HP penuh. Hapus sebagian draf atau foto terlebih dahulu.';
    }
    return error?.message || fallbackMsg;
}

/**
 * Open or reuse the IndexedDB database connection
 * @returns {Promise<IDBDatabase>}
 */
export function openOutboxDB() {
    if (dbPromise) {
        return dbPromise;
    }

    dbPromise = new Promise((resolve, reject) => {
        if (typeof window === 'undefined' || !window.indexedDB) {
            dbPromise = null;
            reject(new Error('IndexedDB tidak didukung pada peramban ini.'));
            return;
        }

        const request = window.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
                store.createIndex('status', 'status', { unique: false });
                store.createIndex('createdAt', 'createdAt', { unique: false });
            }
        };

        request.onsuccess = (event) => {
            const db = event.target.result;
            db.onclose = () => {
                dbPromise = null;
            };
            db.onversionchange = () => {
                db.close();
                dbPromise = null;
            };
            resolve(db);
        };

        request.onblocked = () => {
            dbPromise = null;
            reject(new Error('IndexedDB sedang terkunci oleh tab lain.'));
        };

        request.onerror = (event) => {
            dbPromise = null;
            console.error('[OfflineOutbox] Database open error:', event.target.error);
            reject(new Error(`Gagal membuka IndexedDB: ${event.target.error?.message || 'Akses ditolak'}`));
        };
    });

    return dbPromise;
}

/**
 * Notify application components that outbox count has changed
 */
export async function notifyOutboxChanged() {
    try {
        const count = await getOutboxCount();
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('telunas:outbox-updated', {
                detail: { count }
            }));
        }
    } catch (err) {
        console.warn('[OfflineOutbox] Failed to dispatch outbox-updated event:', err);
    }
}

/**
 * Add a ticket to the offline outbox
 * @param {Object} ticket
 * @returns {Promise<number>} ID of inserted ticket
 */
export async function addToOutbox(ticket) {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);

        const clientUuid = ticket.client_uuid || (
            typeof crypto !== 'undefined' && crypto.randomUUID
                ? crypto.randomUUID()
                : 'offline-' + Date.now() + '-' + Math.random().toString(36).substring(2, 11)
        );

        // Never store ephemeral blob: URLs in IndexedDB; only persist data:image/ thumbnails
        const safePreview = typeof ticket.imagePreview === 'string' && ticket.imagePreview.startsWith('data:image/')
            ? ticket.imagePreview
            : null;

        const outboxRecord = {
            client_uuid: clientUuid,
            title: ticket.title || '',
            description: ticket.description || '',
            location: ticket.location || '',
            target_departments: (Array.isArray(ticket.target_departments) && ticket.target_departments.length > 0)
                ? ticket.target_departments
                : [ticket.reporter_dept || 'Umum'],
            reporter_name: ticket.reporter_name || '',
            reporter_dept: ticket.reporter_dept || '',
            reporter_phone: ticket.reporter_phone || '',
            start_in_progress: ticket.start_in_progress !== undefined ? Boolean(ticket.start_in_progress) : true,
            assigned_workers: ticket.assigned_workers || null,
            map_resort: ticket.map_resort || null,
            map_x: ticket.map_x ?? null,
            map_y: ticket.map_y ?? null,
            map_label: ticket.map_label || null,
            imageBlob: ticket.imageBlob || null,
            imageName: ticket.imageName || (ticket.imageBlob ? 'photo.jpg' : null),
            imagePreview: safePreview,
            status: 'pending',
            errorMessage: null,
            retryCount: 0,
            createdAt: new Date().toISOString(),
        };

        let insertedId = null;
        const request = store.add(outboxRecord);

        request.onsuccess = (event) => {
            insertedId = event.target.result;
        };

        transaction.oncomplete = () => {
            notifyOutboxChanged();
            resolve(insertedId);
        };

        transaction.onabort = () => {
            const msg = formatTxError(transaction.error, 'Transaksi penyimpanan offline dibatalkan.');
            console.error('[OfflineOutbox] Add transaction aborted:', transaction.error);
            reject(new Error(`Gagal menyimpan laporan ke antrean lokal: ${msg}`));
        };

        transaction.onerror = (event) => {
            const err = event.target?.error || transaction.error;
            const msg = formatTxError(err, 'Kesalahan sistem');
            console.error('[OfflineOutbox] Failed to add item to outbox:', err);
            reject(new Error(`Gagal menyimpan laporan ke antrean lokal: ${msg}`));
        };
    });
}

/**
 * Retrieve all tickets from outbox
 * @returns {Promise<Array>}
 */
export async function getOutboxTickets() {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = (event) => {
            const items = event.target.result || [];
            // Sort by newest first
            items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            resolve(items);
        };

        request.onerror = (event) => {
            console.error('[OfflineOutbox] Failed to fetch outbox tickets:', event.target.error);
            reject(new Error(`Gagal membaca antrean lokal: ${event.target.error?.message}`));
        };
    });
}

/**
 * Get count of pending tickets in outbox
 * @returns {Promise<number>}
 */
export async function getOutboxCount() {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.count();

        request.onsuccess = (event) => {
            resolve(event.target.result || 0);
        };

        request.onerror = (event) => {
            console.error('[OfflineOutbox] Failed to get outbox count:', event.target.error);
            resolve(0);
        };
    });
}

/**
 * Delete a ticket from outbox after successful sync
 * @param {number} id
 * @returns {Promise<void>}
 */
export async function removeOutboxTicket(id) {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        store.delete(id);

        transaction.oncomplete = () => {
            notifyOutboxChanged();
            resolve();
        };

        transaction.onabort = () => {
            const msg = formatTxError(transaction.error, 'Penghapusan dibatalkan.');
            console.error(`[OfflineOutbox] Delete transaction aborted for #${id}:`, transaction.error);
            reject(new Error(`Gagal menghapus tiket #${id} dari antrean: ${msg}`));
        };

        transaction.onerror = (event) => {
            const err = event.target?.error || transaction.error;
            console.error(`[OfflineOutbox] Failed to remove item #${id}:`, err);
            reject(new Error(`Gagal menghapus tiket #${id} dari antrean: ${formatTxError(err, 'Kesalahan sistem')}`));
        };
    });
}

/**
 * Update outbox ticket status (e.g., syncing, failed)
 * @param {number} id
 * @param {Object} updates
 */
export async function updateOutboxTicket(id, updates) {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const getReq = store.get(id);

        getReq.onsuccess = (event) => {
            const data = event.target.result;
            if (!data) {
                return;
            }

            Object.assign(data, updates);
            store.put(data);
        };

        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error || new Error('Update transaction aborted'));
        transaction.onerror = (event) => reject(event.target?.error || transaction.error);
    });
}

/**
 * Atomically check and claim an outbox ticket inside a single readwrite IDB transaction
 * so multiple browser tabs cannot upload the same ticket concurrently.
 */
async function claimTicketForSync(id, { includeValidationFailed = false } = {}) {
    const db = await openOutboxDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const getReq = store.get(id);
        let claimedRecord = null;

        getReq.onsuccess = (event) => {
            const data = event.target.result;
            if (!data) {
                return;
            }
            if (data.status === 'syncing' && data.syncStartedAt && (Date.now() - data.syncStartedAt < 60000)) {
                return;
            }
            if (!includeValidationFailed && data.status === 'validation_failed') {
                return;
            }

            data.status = 'syncing';
            data.syncStartedAt = Date.now();
            data.errorMessage = null;
            claimedRecord = { ...data };
            store.put(data);
        };

        transaction.oncomplete = () => resolve(claimedRecord);
        transaction.onabort = () => reject(transaction.error || new Error('Claim transaction aborted'));
        transaction.onerror = (event) => reject(event.target?.error || transaction.error);
    });
}

/**
 * Synchronize a single ticket to the backend server
 * @param {Object} ticket
 * @returns {Promise<Object>} Server response
 */
export async function syncSingleTicket(ticket) {
    const formData = new FormData();
    if (ticket.client_uuid) {
        formData.append('client_uuid', ticket.client_uuid);
    }
    formData.append('title', ticket.title);
    formData.append('description', ticket.description || '');
    formData.append('location', ticket.location);
    formData.append('reporter_name', ticket.reporter_name);
    formData.append('reporter_dept', ticket.reporter_dept || '');
    if (ticket.reporter_phone) {
        formData.append('reporter_phone', ticket.reporter_phone);
    }
    if (ticket.createdAt) {
        formData.append('reported_at', ticket.createdAt);
    }
    formData.append('start_in_progress', ticket.start_in_progress ? '1' : '0');
    if (ticket.assigned_workers) {
        formData.append('assigned_workers', ticket.assigned_workers);
    }

    if (Array.isArray(ticket.target_departments)) {
        ticket.target_departments.forEach((dept) => {
            formData.append('target_departments[]', dept);
        });
    }

    if (ticket.map_resort) {
        formData.append('map_resort', ticket.map_resort);
    }
    if (ticket.map_x !== null && ticket.map_x !== undefined) {
        formData.append('map_x', String(ticket.map_x));
    }
    if (ticket.map_y !== null && ticket.map_y !== undefined) {
        formData.append('map_y', String(ticket.map_y));
    }
    if (ticket.map_label) {
        formData.append('map_label', ticket.map_label);
    }

    if (ticket.imageBlob) {
        const fileName = ticket.imageName || 'offline_photo.jpg';
        formData.append('image', ticket.imageBlob, fileName);
    }

    // Get CSRF token from page
    const tokenMeta = document.querySelector('meta[name="csrf-token"]');
    const csrfToken = tokenMeta ? tokenMeta.getAttribute('content') : null;

    const response = await axios.post('/lapangan/issues', formData, {
        headers: {
            'Accept': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(csrfToken ? { 'X-CSRF-TOKEN': csrfToken } : {})
        },
        timeout: 45000, // 45s timeout for mobile upload
    });

    return response.data;
}

let isSyncInProgress = false;

/**
 * Synchronize all pending tickets in outbox (cross-tab locked + atomic IDB claim)
 * @param {Function} [onProgress] Callback (current, total, item)
 * @param {Object} [options] Optional settings ({ includeValidationFailed: boolean })
 * @returns {Promise<{ synced: number, failed: number, errors: Array }>}
 */
export async function syncAllOutboxTickets(onProgress = null, options = {}) {
    if (isSyncInProgress) {
        console.warn('[OfflineOutbox] Sync is already running, skipping duplicate trigger.');
        return { synced: 0, failed: 0, errors: [] };
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
        console.warn('[OfflineOutbox] Cannot sync: Device is currently offline.');
        return { synced: 0, failed: 0, errors: ['Device offline'] };
    }

    const executeSync = async () => {
        isSyncInProgress = true;
        const errors = [];
        let synced = 0;
        let failed = 0;

        try {
            const tickets = await getOutboxTickets();
            if (tickets.length === 0) {
                return { synced: 0, failed: 0, errors: [] };
            }

            console.log(`[OfflineOutbox] Starting sync for ${tickets.length} tickets...`);

            for (let i = 0; i < tickets.length; i++) {
                const ticket = tickets[i];

                // Atomic per-ticket claim across tabs inside a single IDB transaction
                const claimed = await claimTicketForSync(ticket.id, options);
                if (!claimed) {
                    continue;
                }

                if (onProgress) {
                    onProgress(i + 1, tickets.length, claimed);
                }

                try {
                    await syncSingleTicket(claimed);
                    await removeOutboxTicket(claimed.id);
                    synced++;
                    console.log(`[OfflineOutbox] Successfully synced ticket #${claimed.id}: "${claimed.title}"`);
                } catch (err) {
                    failed++;
                    const httpStatus = err.response?.status;
                    const firstValidationError = httpStatus === 422 && err.response?.data?.errors
                        ? Object.values(err.response.data.errors).flat()[0]
                        : null;
                    const errMsg = firstValidationError || err.response?.data?.message || err.message || 'Gagal mengirim tiket ke server';
                    console.error(`[OfflineOutbox] Failed to sync ticket #${claimed.id}:`, errMsg);
                    errors.push({ id: claimed.id, title: claimed.title, error: errMsg, status: httpStatus });

                    await updateOutboxTicket(claimed.id, {
                        status: httpStatus === 422 ? 'validation_failed' : 'failed',
                        syncStartedAt: null,
                        errorMessage: errMsg,
                        retryCount: (claimed.retryCount || 0) + 1
                    });

                    // Stop batch immediately if offline or session/auth expired
                    if (!err.response || (typeof navigator !== 'undefined' && !navigator.onLine) || httpStatus === 401 || httpStatus === 419) {
                        console.warn('[OfflineOutbox] Stopping sync batch early due to network/auth interruption.');
                        break;
                    }
                }
            }
        } catch (globalErr) {
            console.error('[OfflineOutbox] Fatal error during sync loop:', globalErr);
            errors.push({ error: globalErr.message });
        } finally {
            isSyncInProgress = false;
            notifyOutboxChanged();
        }

        return { synced, failed, errors };
    };

    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        return navigator.locks.request('telunas_outbox_sync', { ifAvailable: true }, (lock) => {
            if (!lock) {
                console.warn('[OfflineOutbox] Another browser tab holds the outbox sync lock, skipping.');
                return { synced: 0, failed: 0, errors: [] };
            }
            return executeSync();
        });
    }

    return executeSync();
}

/**
 * Setup listeners for auto-sync when network reconnects
 * @param {Function} [onStatusChange] Optional callback receiving ({ isOnline, outboxCount })
 * @returns {Function} Cleanup function
 */
export function registerOutboxAutoSync(onStatusChange = null) {
    if (typeof window === 'undefined') return () => {};

    let debounceTimer = null;

    const handleNetworkChange = () => {
        if (debounceTimer) {
            clearTimeout(debounceTimer);
        }

        debounceTimer = setTimeout(async () => {
            const isOnline = navigator.onLine;
            const count = await getOutboxCount();

            if (onStatusChange) {
                onStatusChange({ isOnline, outboxCount: count });
            }

            if (isOnline && count > 0) {
                console.log('[OfflineOutbox] Network restored & outbox items detected. Triggering auto-sync...');
                try {
                    const res = await syncAllOutboxTickets();
                    if (res.synced > 0) {
                        console.log(`[OfflineOutbox] Auto-synced ${res.synced} tickets.`);
                        // Dispatch a custom event so UI can display a success toast or refresh list
                        window.dispatchEvent(new CustomEvent('telunas:outbox-synced', {
                            detail: { syncedCount: res.synced }
                        }));
                    }
                } catch (syncErr) {
                    console.error('[OfflineOutbox] Error during auto-sync:', syncErr);
                }
            }
        }, 300);
    };

    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);

    // Initial check on page load
    handleNetworkChange();

    return () => {
        if (debounceTimer) {
            clearTimeout(debounceTimer);
        }
        window.removeEventListener('online', handleNetworkChange);
        window.removeEventListener('offline', handleNetworkChange);
    };
}

