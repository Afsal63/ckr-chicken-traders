import { MongoClient, type AnyBulkWriteOperation, type Db } from "mongodb";

type AnyRecord = Record<string, unknown>;
type MongoDoc = AnyRecord & { _id: string };

export const MODEL_TO_COLLECTION = {
  role: "roles",
  user: "users",
  systemSetting: "system_settings",
  expenseCategory: "expense_categories",
  vehicle: "vehicles",
  supplier: "suppliers",
  outlet: "outlets",
  purchase: "purchases",
  purchaseItem: "purchase_items",
  sale: "sales",
  saleItem: "sale_items",
  fifoAllocation: "fifo_allocations",
  inventoryTransaction: "inventory_transactions",
  expense: "expenses",
  payment: "payments",
  stockAdjustment: "stock_adjustments",
  wastageRecord: "wastage_records",
  auditLog: "audit_logs",
} as const;

export type MongoModelName = keyof typeof MODEL_TO_COLLECTION;
export type MongoStore = Record<MongoModelName, AnyRecord[]>;

const CACHE_TTL_MS = 5_000;

const globalForMongo = globalThis as unknown as {
  __ckrMongoClient?: MongoClient;
  __ckrMongoConnectPromise?: Promise<Db>;
  __ckrMongoHydrated?: boolean;
  __ckrMongoLastSync?: number;
  __ckrMongoInFlight?: Promise<void>;
  __ckrMongoWriteQueue?: Promise<void>;
};

async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error("MONGODB_URI is not configured in environment.");
  }
  const dbName = process.env.MONGODB_DB?.trim() || "ckr_chicken_traders";

  if (!globalForMongo.__ckrMongoConnectPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
    });
    globalForMongo.__ckrMongoClient = client;
    globalForMongo.__ckrMongoConnectPromise = client
      .connect()
      .then((connected) => connected.db(dbName))
      .catch((err) => {
        globalForMongo.__ckrMongoConnectPromise = undefined;
        globalForMongo.__ckrMongoClient = undefined;
        throw err;
      });
  }

  return globalForMongo.__ckrMongoConnectPromise;
}

function toDoc(row: AnyRecord): MongoDoc {
  const id = String(row.id);
  return { ...row, _id: id, id };
}

function fromDoc(doc: MongoDoc): AnyRecord {
  const { _id, ...rest } = doc;
  if (!rest.id && _id) {
    rest.id = String(_id);
  }
  return rest;
}

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const prev = globalForMongo.__ckrMongoWriteQueue || Promise.resolve();
  const next = prev.then(task, task);
  globalForMongo.__ckrMongoWriteQueue = next.catch(() => {});
  return next;
}

function replaceStoreContents(target: MongoStore, nextData: MongoStore): void {
  for (const model of Object.keys(MODEL_TO_COLLECTION) as MongoModelName[]) {
    target[model].splice(0, target[model].length, ...(nextData[model] || []));
  }
}

export async function ensureMongoHydrated(
  store: MongoStore,
  createInitialStore: () => MongoStore
): Promise<void> {
  if (globalForMongo.__ckrMongoWriteQueue) {
    await globalForMongo.__ckrMongoWriteQueue.catch(() => {});
  }

  const now = Date.now();
  if (
    globalForMongo.__ckrMongoHydrated &&
    globalForMongo.__ckrMongoLastSync &&
    now - globalForMongo.__ckrMongoLastSync < CACHE_TTL_MS
  ) {
    return;
  }

  if (globalForMongo.__ckrMongoInFlight) {
    return globalForMongo.__ckrMongoInFlight;
  }

  globalForMongo.__ckrMongoInFlight = (async () => {
    const db = await getDb();
    const models = Object.keys(MODEL_TO_COLLECTION) as MongoModelName[];

    const entries = await Promise.all(
      models.map(async (model) => {
        const docs = await db
          .collection<MongoDoc>(MODEL_TO_COLLECTION[model])
          .find({})
          .toArray();
        return [model, docs.map(fromDoc)] as const;
      })
    );

    const loaded = {} as MongoStore;
    for (const [model, rows] of entries) {
      loaded[model] = rows;
    }

    if (loaded.role.length === 0 && loaded.user.length === 0) {
      const seeded = createInitialStore();
      replaceStoreContents(store, seeded);
      await Promise.all(
        models.map(async (model) => {
          const rows = store[model];
          if (rows.length > 0) {
            await db
              .collection<MongoDoc>(MODEL_TO_COLLECTION[model])
              .insertMany(rows.map(toDoc));
          }
        })
      );
    } else {
      replaceStoreContents(store, loaded);
    }

    globalForMongo.__ckrMongoHydrated = true;
    globalForMongo.__ckrMongoLastSync = Date.now();
  })();

  try {
    await globalForMongo.__ckrMongoInFlight;
  } finally {
    globalForMongo.__ckrMongoInFlight = undefined;
  }
}

export async function syncUpsertToMongo(model: MongoModelName, row: AnyRecord): Promise<void> {
  await enqueueWrite(async () => {
    const db = await getDb();
    const doc = toDoc(row);
    await db
      .collection<MongoDoc>(MODEL_TO_COLLECTION[model])
      .replaceOne({ _id: doc._id }, doc, { upsert: true });
    globalForMongo.__ckrMongoHydrated = true;
    globalForMongo.__ckrMongoLastSync = Date.now();
  });
}

export async function syncDeleteToMongo(model: MongoModelName, id: string): Promise<void> {
  await enqueueWrite(async () => {
    const db = await getDb();
    await db.collection<MongoDoc>(MODEL_TO_COLLECTION[model]).deleteOne({ _id: String(id) });
    globalForMongo.__ckrMongoHydrated = true;
    globalForMongo.__ckrMongoLastSync = Date.now();
  });
}

export async function syncTablesToMongo(
  store: MongoStore,
  models: MongoModelName[]
): Promise<void> {
  if (models.length === 0) return;
  const unique = Array.from(new Set(models));

  await enqueueWrite(async () => {
    const db = await getDb();
    await Promise.all(
      unique.map(async (model) => {
        const docs = store[model];
        const ids = docs.map((d) => String(d.id));
        const ops: AnyBulkWriteOperation<MongoDoc>[] = docs.map((d) => {
          const doc = toDoc(d);
          return {
            replaceOne: {
              filter: { _id: doc._id },
              replacement: doc,
              upsert: true,
            },
          };
        });
        ops.push({
          deleteMany: {
            filter: ids.length > 0 ? { _id: { $nin: ids } } : {},
          },
        });
        await db.collection<MongoDoc>(MODEL_TO_COLLECTION[model]).bulkWrite(ops, { ordered: false });
      })
    );
    globalForMongo.__ckrMongoHydrated = true;
    globalForMongo.__ckrMongoLastSync = Date.now();
  });
}
