import type { SaleInput, Transaction } from "@/lib/pelu-api";
import { createSale, summarizeLines } from "@/lib/pelu-api";

const DB_NAME = "pos-offline";
const STORE = "pending-sales";
const CACHE_KEY = "pos.offline.cache";

export interface PendingSale {
  uuid: string;
  payload: SaleInput;
  client_name: string;
  amount: number;
  created_at: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "uuid" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export function newUuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function listPending(): Promise<PendingSale[]> {
  if (typeof indexedDB === "undefined") return [];
  const rows = await tx<PendingSale[]>("readonly", (s) => s.getAll());
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function queueSale(sale: PendingSale): Promise<void> {
  await tx("readwrite", (s) => s.put(sale));
  emitChange();
}

async function removePending(uuid: string) {
  await tx("readwrite", (s) => s.delete(uuid));
}

// -------- change notifications --------
const listeners = new Set<() => void>();
export function onOfflineChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function emitChange() {
  listeners.forEach((l) => l());
}

// -------- offline catalog cache (products + clients) --------
export function cacheData(key: string, value: unknown) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(`${CACHE_KEY}.${key}`, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

export function readCache<T>(key: string): T | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${CACHE_KEY}.${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}

/**
 * Submit a sale. When there is no connection (or the request fails because of
 * the network) the sale is stored locally and synced later. Never lost, never
 * duplicated: the client_uuid makes the server insert idempotent.
 */
export async function submitSale(
  payload: SaleInput,
  clientName: string,
): Promise<{ tx: Transaction | null; queued: boolean }> {
  const amount = summarizeLines(payload.lines).amount;
  if (isOnline()) {
    try {
      const t = await createSale(payload);
      return { tx: t, queued: false };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      const networkish =
        !isOnline() ||
        /fetch|network|failed to fetch|load failed|timeout|offline/i.test(msg);
      if (!networkish) throw e;
    }
  }
  await queueSale({
    uuid: payload.client_uuid,
    payload,
    client_name: clientName,
    amount,
    created_at: payload.offline_created_at ?? new Date().toISOString(),
  });
  return { tx: null, queued: true };
}

let syncing = false;

/** Flush the local queue in creation order. Returns how many synced. */
export async function syncPending(): Promise<number> {
  if (syncing || !isOnline() || typeof indexedDB === "undefined") return 0;
  syncing = true;
  let done = 0;
  try {
    const pending = await listPending();
    for (const p of pending) {
      try {
        await createSale(p.payload);
        await removePending(p.uuid);
        done += 1;
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        if (/NOT_AUTHENTICATED|fetch|network|load failed|offline/i.test(msg)) break;
        // Permanent rejection (e.g. deleted client): keep it queued for review.
        break;
      }
    }
  } finally {
    syncing = false;
    if (done > 0) emitChange();
  }
  return done;
}
