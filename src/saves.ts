// Browser persistence is deliberately independent of campaign serialization.
import { CAMPAIGN_SAVE_VERSION } from './save-format';
const DB_NAME = 'frontiers-io';
const STORE_NAME = 'campaigns';
const SLOT = `strategic-command-v${CAMPAIGN_SAVE_VERSION}`;
const FALLBACK_KEY = `frontiers-io-campaign-storage-v${CAMPAIGN_SAVE_VERSION}`;

interface SaveRecord {
    updatedAt: number;
    text: string | null;
}

let lastTimestamp = 0;
function makeRecord(text: string | null): SaveRecord {
    lastTimestamp = Math.max(Date.now(), lastTimestamp + 1);
    return { updatedAt: lastTimestamp, text };
}

function isRecord(value: unknown): value is SaveRecord {
    if (!value || typeof value !== 'object') return false;
    const r = value as Partial<SaveRecord>;
    return Number.isSafeInteger(r.updatedAt) && (r.text === null || typeof r.text === 'string');
}

function openDatabase(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = globalThis.indexedDB.open(DB_NAME, 1);
        let failed = false;
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains(STORE_NAME)) {
                request.result.createObjectStore(STORE_NAME);
            }
        };
        request.onerror = () => {
            failed = true;
            reject(request.error ?? new Error('Cannot open campaign database'));
        };
        request.onblocked = () => {
            failed = true;
            reject(new Error('Campaign database is blocked by another tab'));
        };
        request.onsuccess = () => {
            const db = request.result;
            if (failed) {
                db.close();
                return;
            }
            db.onversionchange = () => db.close();
            resolve(db);
        };
    });
}

// Wait for transaction completion, not just request success: a quota error
// or abort can still occur after a successful put request.
async function transaction<T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
    const db = await openDatabase();
    try {
        return await new Promise<T>((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, mode);
            tx.onabort = () => reject(tx.error ?? new Error('Campaign transaction aborted'));
            tx.onerror = () => reject(tx.error ?? new Error('Campaign transaction failed'));
            let request: IDBRequest<T>;
            tx.oncomplete = () => resolve(request.result);
            try {
                request = operation(tx.objectStore(STORE_NAME));
            } catch (error) {
                try {
                    tx.abort();
                } catch {
                    /* transaction already inactive */
                }
                reject(error);
            }
        });
    } finally {
        db.close();
    }
}

async function databaseRecord(): Promise<SaveRecord | null> {
    const value: unknown = await transaction('readonly', (store) => store.get(SLOT));
    if (value === undefined) return null;
    if (!isRecord(value)) throw new Error('Invalid campaign storage record');
    return value;
}

function localRecord(): SaveRecord | null {
    const storage = globalThis.localStorage;
    const raw = storage.getItem(FALLBACK_KEY);
    if (raw !== null) {
        const value: unknown = JSON.parse(raw);
        if (!isRecord(value)) throw new Error('Invalid fallback campaign record');
        return value;
    }
    return null;
}

// Serialize operations within this tab so an autosave cannot race deletion
// or overwrite a later explicit save. Rejection never poisons the queue.
let pending: Promise<unknown> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
}

function cleanupLocal(record: SaveRecord): void {
    try {
        const storage = globalThis.localStorage;
        const existing = localRecord();
        // Do not remove a newer fallback written by another tab.
        if (!existing || existing.updatedAt <= record.updatedAt) {
            storage.removeItem(FALLBACK_KEY);
        }
    } catch {
        /* primary transaction has already committed */
    }
}

async function persist(text: string | null): Promise<void> {
    const record = makeRecord(text);
    try {
        await transaction('readwrite', (store) => store.put(record, SLOT));
        cleanupLocal(record);
        return;
    } catch (databaseError) {
        try {
            // A timestamped fallback must win over an older IndexedDB save if
            // IndexedDB temporarily fails and subsequently becomes available.
            globalThis.localStorage.setItem(FALLBACK_KEY, JSON.stringify(record));
        } catch (localError) {
            throw new Error(
                'Cannot persist campaign in browser storage. Export a save file instead. ' +
                    'IndexedDB: ' +
                    String(databaseError) +
                    '; localStorage: ' +
                    String(localError),
            );
        }
    }
}

async function currentRecord(): Promise<SaveRecord | null> {
    let primary: SaveRecord | null = null;
    let fallback: SaveRecord | null = null;
    let primaryError: unknown;
    let fallbackError: unknown;
    let primaryFailed = false;
    let fallbackFailed = false;
    try {
        primary = await databaseRecord();
    } catch (error) {
        primaryFailed = true;
        primaryError = error;
    }
    try {
        fallback = localRecord();
    } catch (error) {
        fallbackFailed = true;
        fallbackError = error;
    }
    if (primaryFailed && fallbackFailed) {
        throw new Error(
            'Cannot read campaign storage. IndexedDB: ' +
                String(primaryError) +
                '; localStorage: ' +
                String(fallbackError),
        );
    }
    const record =
        !primary || (fallback && fallback.updatedAt > primary.updatedAt) ? fallback : primary;
    if (record) lastTimestamp = Math.max(lastTimestamp, record.updatedAt);
    return record;
}

/** Store an opaque serialized campaign without the localStorage size limit. */
export async function storeSave(text: string): Promise<void> {
    return enqueue(() => persist(text));
}

/** Read the latest accessible save, including current localStorage fallback. */
export async function readSave(): Promise<string | null> {
    return enqueue(async () => (await currentRecord())?.text ?? null);
}

export async function hasSave(): Promise<boolean> {
    return (await readSave()) !== null;
}

/** Replace the payload with a tombstone so a stale fallback cannot resurrect it. */
export async function deleteSave(): Promise<void> {
    return enqueue(() => persist(null));
}
