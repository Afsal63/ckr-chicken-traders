"use client";

export type OfflineTxType = "PURCHASE" | "SALE" | "EXPENSE" | "PAYMENT" | "WASTAGE";

export interface QueuedTransaction {
  clientTxId: string;
  type: OfflineTxType;
  label: string;
  payload: Record<string, unknown>;
  createdAt: string;
  lastError?: string;
}

const DB_NAME = "ckr_traders_offline_db";
const STORE_NAME = "tx_queue";
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "clientTxId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function createClientTxId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function enqueueOfflineTx(
  type: OfflineTxType,
  label: string,
  payload: Record<string, unknown>,
  existingClientTxId?: string
): Promise<QueuedTransaction> {
  const item: QueuedTransaction = {
    clientTxId: existingClientTxId || createClientTxId(),
    type,
    label,
    payload,
    createdAt: new Date().toISOString(),
  };

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  window.dispatchEvent(new CustomEvent("ckr-sync-updated"));
  return item;
}

export async function getQueuedTransactions(): Promise<QueuedTransaction[]> {
  try {
    const db = await openDB();
    return await new Promise<QueuedTransaction[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as QueuedTransaction[]) || [];
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeQueuedTx(clientTxId: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(clientTxId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateQueuedTxError(
  clientTxId: string,
  lastError: string
): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(clientTxId);
    getReq.onsuccess = () => {
      const item = getReq.result as QueuedTransaction | undefined;
      if (item) {
        item.lastError = lastError;
        store.put(item);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function syncPendingTransactions(): Promise<{
  synced: number;
  failed: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const queue = await getQueuedTransactions();
  if (queue.length === 0) return { synced: 0, failed: 0 };

  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: queue.map((q) => ({
          clientTxId: q.clientTxId,
          type: q.type,
          payload: q.payload,
        })),
      }),
    });

    if (!res.ok) {
      return { synced: 0, failed: queue.length };
    }

    const data = (await res.json()) as {
      results: Array<{ clientTxId: string; status: "SYNCED" | "ERROR"; error?: string }>;
    };

    let synced = 0;
    let failed = 0;
    for (const r of data.results) {
      if (r.status === "SYNCED") {
        // Only remove from IndexedDB AFTER server explicitly confirms SYNCED
        await removeQueuedTx(r.clientTxId);
        synced++;
      } else {
        await updateQueuedTxError(r.clientTxId, r.error || "Sync failed");
        failed++;
      }
    }

    window.dispatchEvent(new CustomEvent("ckr-sync-updated"));
    return { synced, failed };
  } catch {
    return { synced: 0, failed: queue.length };
  }
}

/**
 * Helper for submitting any mutation online-first, falling back to IndexedDB queue
 * only on network failure (never discarding data or falsely marking synced).
 */
export async function submitWithOfflineFallback<T>(opts: {
  url: string;
  method?: string;
  body: Record<string, unknown>;
  offlineType: OfflineTxType;
  offlineLabel: string;
}): Promise<{ mode: "online"; data: T } | { mode: "offline-queued"; clientTxId: string }> {
  const clientTxId = createClientTxId();
  const payload = { ...opts.body, clientTxId };

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueOfflineTx(opts.offlineType, opts.offlineLabel, payload, clientTxId);
    return { mode: "offline-queued", clientTxId };
  }

  try {
    const res = await fetch(opts.url, {
      method: opts.method || "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || "Request failed");
    }
    return { mode: "online", data: json as T };
  } catch (err) {
    // Only queue if network error (TypeError from fetch or offline)
    if (err instanceof TypeError || (typeof navigator !== "undefined" && !navigator.onLine)) {
      await enqueueOfflineTx(opts.offlineType, opts.offlineLabel, payload, clientTxId);
      return { mode: "offline-queued", clientTxId };
    }
    throw err;
  }
}
