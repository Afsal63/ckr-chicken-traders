import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { startOfDay } from "date-fns";
import type { DbClient, DbTxClient } from "@/lib/db-types";
import {
  ensureMongoHydrated,
  syncDeleteToMongo,
  syncTablesToMongo,
  syncUpsertToMongo,
} from "@/lib/mongo-db";

const txStorage = new AsyncLocalStorage<{ dirtyModels: Set<ModelName> }>();

type AnyRecord = Record<string, unknown>;

interface RelationDef {
  type: "one" | "many";
  target: ModelName;
  foreignKey: string; // field on source if "one", field on target if "many"
}

type ModelName =
  | "role"
  | "user"
  | "systemSetting"
  | "expenseCategory"
  | "vehicle"
  | "supplier"
  | "outlet"
  | "purchase"
  | "purchaseItem"
  | "sale"
  | "saleItem"
  | "fifoAllocation"
  | "inventoryTransaction"
  | "expense"
  | "payment"
  | "stockAdjustment"
  | "wastageRecord"
  | "auditLog";

type MockStore = Record<ModelName, AnyRecord[]>;

const RELATIONS: Record<ModelName, Record<string, RelationDef>> = {
  role: {
    users: { type: "many", target: "user", foreignKey: "roleId" },
  },
  user: {
    role: { type: "one", target: "role", foreignKey: "roleId" },
  },
  systemSetting: {},
  expenseCategory: {
    expenses: { type: "many", target: "expense", foreignKey: "categoryId" },
  },
  vehicle: {
    expenses: { type: "many", target: "expense", foreignKey: "vehicleId" },
  },
  supplier: {
    purchases: { type: "many", target: "purchase", foreignKey: "supplierId" },
    payments: { type: "many", target: "payment", foreignKey: "supplierId" },
  },
  outlet: {
    sales: { type: "many", target: "sale", foreignKey: "outletId" },
    expenses: { type: "many", target: "expense", foreignKey: "outletId" },
    payments: { type: "many", target: "payment", foreignKey: "outletId" },
  },
  purchase: {
    supplier: { type: "one", target: "supplier", foreignKey: "supplierId" },
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
    items: { type: "many", target: "purchaseItem", foreignKey: "purchaseId" },
    payments: { type: "many", target: "payment", foreignKey: "purchaseId" },
  },
  purchaseItem: {
    purchase: { type: "one", target: "purchase", foreignKey: "purchaseId" },
    allocations: { type: "many", target: "fifoAllocation", foreignKey: "purchaseItemId" },
    inventoryTransactions: {
      type: "many",
      target: "inventoryTransaction",
      foreignKey: "purchaseItemId",
    },
  },
  sale: {
    outlet: { type: "one", target: "outlet", foreignKey: "outletId" },
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
    items: { type: "many", target: "saleItem", foreignKey: "saleId" },
    payments: { type: "many", target: "payment", foreignKey: "saleId" },
  },
  saleItem: {
    sale: { type: "one", target: "sale", foreignKey: "saleId" },
    allocations: { type: "many", target: "fifoAllocation", foreignKey: "saleItemId" },
  },
  fifoAllocation: {
    saleItem: { type: "one", target: "saleItem", foreignKey: "saleItemId" },
    purchaseItem: { type: "one", target: "purchaseItem", foreignKey: "purchaseItemId" },
  },
  inventoryTransaction: {
    purchaseItem: { type: "one", target: "purchaseItem", foreignKey: "purchaseItemId" },
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
  },
  expense: {
    category: { type: "one", target: "expenseCategory", foreignKey: "categoryId" },
    vehicle: { type: "one", target: "vehicle", foreignKey: "vehicleId" },
    outlet: { type: "one", target: "outlet", foreignKey: "outletId" },
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
  },
  payment: {
    outlet: { type: "one", target: "outlet", foreignKey: "outletId" },
    supplier: { type: "one", target: "supplier", foreignKey: "supplierId" },
    sale: { type: "one", target: "sale", foreignKey: "saleId" },
    purchase: { type: "one", target: "purchase", foreignKey: "purchaseId" },
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
  },
  stockAdjustment: {
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
  },
  wastageRecord: {
    createdBy: { type: "one", target: "user", foreignKey: "createdById" },
  },
  auditLog: {
    user: { type: "one", target: "user", foreignKey: "userId" },
  },
};

const MODEL_DEFAULTS: Partial<Record<ModelName, AnyRecord>> = {
  user: { preferredLang: "en", isActive: true },
  supplier: { openingBalance: 0, isActive: true },
  outlet: { type: "OUTLET", openingBalance: 0, isActive: true },
  vehicle: { isActive: true },
  expenseCategory: { isSystem: true, isActive: true },
  purchase: { additionalCharges: 0, amountPaid: 0, paymentStatus: "PENDING", isDeleted: false },
  purchaseItem: { itemName: "Live Broiler Chicken" },
  sale: {
    discountAmount: 0,
    amountReceived: 0,
    paymentStatus: "PENDING",
    cogsAmount: 0,
    grossProfit: 0,
    isDeleted: false,
  },
  saleItem: { itemName: "Chicken", cogsAmount: 0 },
  expense: { paymentMethod: "CASH", isDeleted: false },
  payment: { paymentMethod: "CASH", isDeleted: false },
  systemSetting: {
    businessName: "CKR Chicken Traders",
    businessSubtitle: "Wholesale & Distribution",
    businessPhone: "+91 98470 00000",
    businessAddress: "Main Market Road, Kerala",
    costingMethod: "FIFO",
    inventoryTrackingEnabled: true,
  },
};

function nextId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function createInitialStore(): MockStore {
  const today = startOfDay(new Date());
  const d3 = today;

  const adminHash = bcrypt.hashSync("admin123", 10);
  const staffHash = bcrypt.hashSync("staff123", 10);

  const roles: AnyRecord[] = [
    {
      id: "role_admin",
      name: "ADMIN",
      description: "Owner / Administrator with full business & financial access",
      createdAt: d3,
    },
    {
      id: "role_staff",
      name: "STAFF",
      description: "Operations staff able to record purchases, sales, and daily expenses",
      createdAt: d3,
    },
  ];

  const users: AnyRecord[] = [
    {
      id: "demo-admin",
      name: "CKR Owner (Admin)",
      username: "admin",
      email: "owner@ckrchickentraders.in",
      phone: "+91 98470 12345",
      passwordHash: adminHash,
      roleId: "role_admin",
      preferredLang: "en",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "demo-staff",
      name: "Rafi (Counter Staff)",
      username: "staff",
      email: "staff@ckrchickentraders.in",
      phone: "+91 98470 54321",
      passwordHash: staffHash,
      roleId: "role_staff",
      preferredLang: "en",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
  ];

  const systemSettings: AnyRecord[] = [
    {
      id: "default",
      businessName: "CKR Chicken Traders",
      businessSubtitle: "Wholesale & Distribution",
      businessPhone: "+91 98470 12345",
      businessAddress: "NH Bypass, Kozhikode, Kerala",
      costingMethod: "FIFO",
      inventoryTrackingEnabled: true,
      updatedAt: d3,
    },
  ];

  const expenseCategories: AnyRecord[] = [
    { id: "cat_t1", name: "Driver Salary / Daily Allowance", nameMl: "ഡ്രൈവർ ശമ്പളം / ബത്ത", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t2", name: "Fuel (Diesel / Petrol)", nameMl: "ഇന്ധനം (ഡീസൽ / പെട്രോൾ)", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t3", name: "Vehicle Maintenance", nameMl: "വാഹന അറ്റകുറ്റപ്പണി", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t4", name: "Loading & Unloading Charges", nameMl: "കയറ്റിറക്ക് കൂലി", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t5", name: "Toll Charges", nameMl: "ടോൾ ചാർജ്", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t6", name: "Parking Charges", nameMl: "പാർക്കിംഗ് ഫീസ്", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t7", name: "Vehicle Rental", nameMl: "വാഹന വാടക", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_t8", name: "Other Transportation Expenses", nameMl: "മറ്റ് യാത്രാ ചെലവുകൾ", group: "TRANSPORT", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o1", name: "Staff Salary", nameMl: "സ്റ്റാഫ് ശമ്പളം", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o2", name: "Electricity", nameMl: "വൈദ്യുതി ബിൽ", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o3", name: "Rent", nameMl: "വാടക", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o4", name: "Packaging Materials", nameMl: "പാക്കിംഗ് സാമഗ്രികൾ", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o5", name: "Ice Expenses", nameMl: "ഐസ് ചെലവ്", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o6", name: "Phone / Internet", nameMl: "ഫോൺ / ഇന്റർനെറ്റ്", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
    { id: "cat_o7", name: "Miscellaneous Expenses", nameMl: "മറ്റ് ചെലവുകൾ", group: "OPERATING", isSystem: true, isActive: true, createdAt: d3 },
  ];

  return {
    role: roles,
    user: users,
    systemSetting: systemSettings,
    expenseCategory: expenseCategories,
    vehicle: [],
    supplier: [],
    outlet: [],
    purchase: [],
    purchaseItem: [],
    sale: [],
    saleItem: [],
    fifoAllocation: [],
    inventoryTransaction: [],
    expense: [],
    payment: [],
    stockAdjustment: [],
    wastageRecord: [],
    auditLog: [],
  };
}

const globalForMock = globalThis as unknown as {
  __ckrMockStore?: MockStore;
};

function createEmptyStore(): MockStore {
  return {
    role: [],
    user: [],
    systemSetting: [],
    expenseCategory: [],
    vehicle: [],
    supplier: [],
    outlet: [],
    purchase: [],
    purchaseItem: [],
    sale: [],
    saleItem: [],
    fifoAllocation: [],
    inventoryTransaction: [],
    expense: [],
    payment: [],
    stockAdjustment: [],
    wastageRecord: [],
    auditLog: [],
  };
}

function getStore(): MockStore {
  if (!globalForMock.__ckrMockStore) {
    globalForMock.__ckrMockStore = createEmptyStore();
  }
  return globalForMock.__ckrMockStore;
}

function toComparable(val: unknown): number | string | boolean | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === "object" && "toNumber" in val && typeof (val as { toNumber: () => number }).toNumber === "function") {
    return (val as { toNumber: () => number }).toNumber();
  }
  if (typeof val === "number" || typeof val === "boolean" || typeof val === "string") {
    return val;
  }
  return String(val);
}

function compareValues(a: unknown, b: unknown): number {
  const ca = toComparable(a);
  const cb = toComparable(b);
  if (ca === cb) return 0;
  if (ca === null) return -1;
  if (cb === null) return 1;
  if (typeof ca === "number" && typeof cb === "number") return ca - cb;
  return String(ca).localeCompare(String(cb));
}

function matchScalar(val: unknown, cond: unknown): boolean {
  if (cond === undefined) return true;
  if (cond === null) return val === null || val === undefined;
  if (cond instanceof Date) {
    return val instanceof Date ? val.getTime() === cond.getTime() : String(val) === cond.toISOString();
  }
  if (typeof cond !== "object") {
    return toComparable(val) === toComparable(cond);
  }

  const filter = cond as AnyRecord;
  const cVal = toComparable(val);

  if ("equals" in filter && filter.equals !== undefined) {
    if (cVal !== toComparable(filter.equals)) return false;
  }
  if ("not" in filter && filter.not !== undefined) {
    if (cVal === toComparable(filter.not)) return false;
  }
  if ("in" in filter && Array.isArray(filter.in)) {
    const allowed = filter.in.map(toComparable);
    if (!allowed.includes(cVal)) return false;
  }
  if ("gt" in filter && filter.gt !== undefined) {
    const target = toComparable(filter.gt);
    if (cVal === null || target === null || compareValues(cVal, target) <= 0) return false;
  }
  if ("gte" in filter && filter.gte !== undefined) {
    const target = toComparable(filter.gte);
    if (cVal === null || target === null || compareValues(cVal, target) < 0) return false;
  }
  if ("lt" in filter && filter.lt !== undefined) {
    const target = toComparable(filter.lt);
    if (cVal === null || target === null || compareValues(cVal, target) >= 0) return false;
  }
  if ("lte" in filter && filter.lte !== undefined) {
    const target = toComparable(filter.lte);
    if (cVal === null || target === null || compareValues(cVal, target) > 0) return false;
  }
  if ("contains" in filter && filter.contains !== undefined) {
    const needle = String(filter.contains);
    const hay = val === null || val === undefined ? "" : String(val);
    if (filter.mode === "insensitive") {
      if (!hay.toLowerCase().includes(needle.toLowerCase())) return false;
    } else if (!hay.includes(needle)) {
      return false;
    }
  }
  return true;
}

function resolveOne(store: MockStore, rel: RelationDef, row: AnyRecord): AnyRecord | null {
  const fk = row[rel.foreignKey];
  if (!fk) return null;
  return store[rel.target].find((r) => r.id === fk) ?? null;
}

function matchWhere(store: MockStore, model: ModelName, row: AnyRecord, where?: AnyRecord): boolean {
  if (!where) return true;
  const modelRels = RELATIONS[model];

  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === "OR" && Array.isArray(cond)) {
      if (!cond.some((sub) => matchWhere(store, model, row, sub as AnyRecord))) return false;
      continue;
    }
    if (key === "AND" && Array.isArray(cond)) {
      if (!cond.every((sub) => matchWhere(store, model, row, sub as AnyRecord))) return false;
      continue;
    }
    if (key === "NOT" && cond && typeof cond === "object") {
      if (matchWhere(store, model, row, cond as AnyRecord)) return false;
      continue;
    }

    const rel = modelRels[key];
    if (rel && cond && typeof cond === "object") {
      if (rel.type === "one") {
        const targetRow = resolveOne(store, rel, row);
        if (!targetRow) return false;
        if (!matchWhere(store, rel.target, targetRow, cond as AnyRecord)) return false;
      } else {
        // Prisma `some` / `none` / `every` if ever used
        const children = store[rel.target].filter((r) => r[rel.foreignKey] === row.id);
        const relFilter = cond as AnyRecord;
        if ("some" in relFilter) {
          if (!children.some((c) => matchWhere(store, rel.target, c, relFilter.some as AnyRecord))) {
            return false;
          }
        }
      }
      continue;
    }

    if (!matchScalar(row[key], cond)) return false;
  }
  return true;
}

function resolveSortValue(
  store: MockStore,
  model: ModelName,
  row: AnyRecord,
  spec: AnyRecord
): { val: unknown; dir: "asc" | "desc" } | null {
  const entries = Object.entries(spec);
  if (entries.length === 0) return null;
  const [key, val] = entries[0];
  if (val === "asc" || val === "desc") {
    return { val: row[key], dir: val };
  }
  if (val && typeof val === "object") {
    const rel = RELATIONS[model][key];
    if (rel && rel.type === "one") {
      const parent = resolveOne(store, rel, row);
      if (!parent) return { val: null, dir: "asc" };
      return resolveSortValue(store, rel.target, parent, val as AnyRecord);
    }
  }
  return null;
}

function sortRows(
  store: MockStore,
  model: ModelName,
  rows: AnyRecord[],
  orderBy?: AnyRecord | AnyRecord[]
): AnyRecord[] {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      const ra = resolveSortValue(store, model, a, spec);
      const rb = resolveSortValue(store, model, b, spec);
      if (!ra || !rb) continue;
      const cmp = compareValues(ra.val, rb.val);
      if (cmp !== 0) return ra.dir === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}

function projectRow(
  store: MockStore,
  model: ModelName,
  row: AnyRecord,
  include?: AnyRecord,
  select?: AnyRecord
): AnyRecord {
  const modelRels = RELATIONS[model];
  const out: AnyRecord = {};

  if (select) {
    for (const [key, spec] of Object.entries(select)) {
      if (!spec) continue;
      const rel = modelRels[key];
      if (rel) {
        out[key] = hydrateRelation(store, rel, row, typeof spec === "object" ? (spec as AnyRecord) : {});
      } else {
        out[key] = row[key];
      }
    }
    return out;
  }

  for (const [k, v] of Object.entries(row)) {
    out[k] = v instanceof Date ? new Date(v.getTime()) : v;
  }

  if (include) {
    for (const [key, spec] of Object.entries(include)) {
      if (!spec) continue;
      const rel = modelRels[key];
      if (!rel) continue;
      out[key] = hydrateRelation(store, rel, row, typeof spec === "object" ? (spec as AnyRecord) : {});
    }
  }

  return out;
}

function hydrateRelation(
  store: MockStore,
  rel: RelationDef,
  row: AnyRecord,
  spec: AnyRecord
): unknown {
  if (rel.type === "one") {
    const targetRow = resolveOne(store, rel, row);
    if (!targetRow) return null;
    return projectRow(
      store,
      rel.target,
      targetRow,
      spec.include as AnyRecord | undefined,
      spec.select as AnyRecord | undefined
    );
  }

  let children = store[rel.target].filter((r) => r[rel.foreignKey] === row.id);
  if (spec.where) {
    children = children.filter((c) => matchWhere(store, rel.target, c, spec.where as AnyRecord));
  }
  if (spec.orderBy) {
    children = sortRows(store, rel.target, children, spec.orderBy as AnyRecord | AnyRecord[]);
  }
  if (typeof spec.take === "number") {
    children = children.slice(0, spec.take);
  }
  return children.map((c) =>
    projectRow(
      store,
      rel.target,
      c,
      spec.include as AnyRecord | undefined,
      spec.select as AnyRecord | undefined
    )
  );
}

async function ensureStoreReady(store: MockStore): Promise<void> {
  if (!txStorage.getStore()) {
    await ensureMongoHydrated(store, createInitialStore);
  }
}

function markDirty(model: ModelName): void {
  txStorage.getStore()?.dirtyModels.add(model);
}

function createModelDelegate(store: MockStore, model: ModelName) {
  return {
    async findUnique(args: { where: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
      await ensureStoreReady(store);
      const found = store[model].find((r) => matchWhere(store, model, r, args.where));
      if (!found) return null;
      return projectRow(store, model, found, args.include, args.select);
    },

    async findFirst(args: {
      where?: AnyRecord;
      include?: AnyRecord;
      select?: AnyRecord;
      orderBy?: AnyRecord | AnyRecord[];
    } = {}) {
      await ensureStoreReady(store);
      let rows = store[model].filter((r) => matchWhere(store, model, r, args.where));
      rows = sortRows(store, model, rows, args.orderBy);
      const found = rows[0];
      if (!found) return null;
      return projectRow(store, model, found, args.include, args.select);
    },

    async findMany(args: {
      where?: AnyRecord;
      include?: AnyRecord;
      select?: AnyRecord;
      orderBy?: AnyRecord | AnyRecord[];
      take?: number;
      skip?: number;
    } = {}) {
      await ensureStoreReady(store);
      let rows = store[model].filter((r) => matchWhere(store, model, r, args.where));
      rows = sortRows(store, model, rows, args.orderBy);
      if (typeof args.skip === "number") rows = rows.slice(args.skip);
      if (typeof args.take === "number") rows = rows.slice(0, args.take);
      return rows.map((r) => projectRow(store, model, r, args.include, args.select));
    },

    async count(args: { where?: AnyRecord } = {}) {
      await ensureStoreReady(store);
      return store[model].filter((r) => matchWhere(store, model, r, args.where)).length;
    },

    async create(args: { data: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
      await ensureStoreReady(store);
      const now = new Date();
      const defaults = MODEL_DEFAULTS[model] || {};
      const record: AnyRecord = {
        ...defaults,
        id: (args.data.id as string) || nextId(model.slice(0, 3)),
        createdAt: now,
        updatedAt: now,
      };
      const nestedCreates: Array<{ target: ModelName; fk: string; items: AnyRecord[] }> = [];
      const modelRels = RELATIONS[model];

      for (const [k, v] of Object.entries(args.data)) {
        if (v === undefined) continue;
        const rel = modelRels[k];
        if (rel && rel.type === "many" && v && typeof v === "object" && "create" in v) {
          const rawCreate = (v as { create: AnyRecord | AnyRecord[] }).create;
          const items = Array.isArray(rawCreate) ? rawCreate : [rawCreate];
          nestedCreates.push({ target: rel.target, fk: rel.foreignKey, items });
          continue;
        }
        record[k] = v;
      }

      store[model].push(record);
      markDirty(model);

      const inTx = Boolean(txStorage.getStore());
      const touchedModels = new Set<ModelName>([model]);

      for (const nc of nestedCreates) {
        touchedModels.add(nc.target);
        const childDelegate = createModelDelegate(store, nc.target);
        for (const itemData of nc.items) {
          if (inTx) {
            await childDelegate.create({
              data: { ...itemData, [nc.fk]: record.id },
            });
          } else {
            await txStorage.run({ dirtyModels: new Set() }, () =>
              childDelegate.create({
                data: { ...itemData, [nc.fk]: record.id },
              })
            );
          }
        }
      }

      if (!inTx) {
        if (nestedCreates.length > 0) {
          await syncTablesToMongo(store, Array.from(touchedModels));
        } else {
          await syncUpsertToMongo(model, record);
        }
      }

      return projectRow(store, model, record, args.include, args.select);
    },

    async update(args: { where: AnyRecord; data: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
      await ensureStoreReady(store);
      const idx = store[model].findIndex((r) => matchWhere(store, model, r, args.where));
      if (idx === -1) {
        throw new Error(`Record not found in ${model}`);
      }
      const existing = store[model][idx];
      for (const [k, v] of Object.entries(args.data)) {
        if (v === undefined) continue;
        existing[k] = v;
      }
      if ("updatedAt" in existing) {
        existing.updatedAt = new Date();
      }
      markDirty(model);
      if (!txStorage.getStore()) {
        await syncUpsertToMongo(model, existing);
      }
      return projectRow(store, model, existing, args.include, args.select);
    },

    async updateMany(args: { where?: AnyRecord; data: AnyRecord }) {
      await ensureStoreReady(store);
      let count = 0;
      for (const row of store[model]) {
        if (matchWhere(store, model, row, args.where)) {
          for (const [k, v] of Object.entries(args.data)) {
            if (v !== undefined) row[k] = v;
          }
          if ("updatedAt" in row) row.updatedAt = new Date();
          count += 1;
        }
      }
      if (count > 0) {
        markDirty(model);
        if (!txStorage.getStore()) {
          await syncTablesToMongo(store, [model]);
        }
      }
      return { count };
    },

    async upsert(args: {
      where: AnyRecord;
      update: AnyRecord;
      create: AnyRecord;
      include?: AnyRecord;
      select?: AnyRecord;
    }) {
      await ensureStoreReady(store);
      const existing = store[model].find((r) => matchWhere(store, model, r, args.where));
      if (existing) {
        return createModelDelegate(store, model).update({
          where: args.where,
          data: args.update,
          include: args.include,
          select: args.select,
        });
      }
      return createModelDelegate(store, model).create({
        data: args.create,
        include: args.include,
        select: args.select,
      });
    },

    async delete(args: { where: AnyRecord }) {
      await ensureStoreReady(store);
      const idx = store[model].findIndex((r) => matchWhere(store, model, r, args.where));
      if (idx === -1) throw new Error(`Record not found in ${model}`);
      const [removed] = store[model].splice(idx, 1);
      markDirty(model);
      if (!txStorage.getStore() && removed?.id) {
        await syncDeleteToMongo(model, String(removed.id));
      }
      return removed;
    },

    async deleteMany(args: { where?: AnyRecord } = {}) {
      await ensureStoreReady(store);
      const before = store[model].length;
      store[model] = store[model].filter((r) => !matchWhere(store, model, r, args.where));
      const count = before - store[model].length;
      if (count > 0) {
        markDirty(model);
        if (!txStorage.getStore()) {
          await syncTablesToMongo(store, [model]);
        }
      }
      return { count };
    },

    async aggregate(args: { where?: AnyRecord; _sum?: Record<string, boolean> }) {
      await ensureStoreReady(store);
      const rows = store[model].filter((r) => matchWhere(store, model, r, args.where));
      const _sum: Record<string, number | null> = {};
      if (args._sum) {
        for (const [field, enabled] of Object.entries(args._sum)) {
          if (!enabled) continue;
          if (rows.length === 0) {
            _sum[field] = null;
          } else {
            _sum[field] = rows.reduce((acc, r) => acc + Number(r[field] ?? 0), 0);
          }
        }
      }
      return { _sum };
    },

    async groupBy(args: {
      by: string[];
      where?: AnyRecord;
      _sum?: Record<string, boolean>;
      orderBy?: AnyRecord;
      take?: number;
    }) {
      await ensureStoreReady(store);
      const rows = store[model].filter((r) => matchWhere(store, model, r, args.where));
      const groups = new Map<string, { keys: AnyRecord; rows: AnyRecord[] }>();

      for (const r of rows) {
        const keyParts = args.by.map((b) => String(r[b] ?? ""));
        const mapKey = keyParts.join("::");
        let entry = groups.get(mapKey);
        if (!entry) {
          const keys: AnyRecord = {};
          for (const b of args.by) keys[b] = r[b];
          entry = { keys, rows: [] };
          groups.set(mapKey, entry);
        }
        entry.rows.push(r);
      }

      let result = Array.from(groups.values()).map((g) => {
        const item: AnyRecord = { ...g.keys };
        if (args._sum) {
          const _sum: Record<string, number> = {};
          for (const [field, enabled] of Object.entries(args._sum)) {
            if (enabled) {
              _sum[field] = g.rows.reduce((acc, r) => acc + Number(r[field] ?? 0), 0);
            }
          }
          item._sum = _sum;
        }
        return item;
      });

      if (args.orderBy && args.orderBy._sum) {
        const [[field, dir]] = Object.entries(args.orderBy._sum as Record<string, "asc" | "desc">);
        result.sort((a, b) => {
          const av = Number((a._sum as AnyRecord)?.[field] ?? 0);
          const bv = Number((b._sum as AnyRecord)?.[field] ?? 0);
          return dir === "desc" ? bv - av : av - bv;
        });
      }

      if (typeof args.take === "number") {
        result = result.slice(0, args.take);
      }
      return result;
    },
  };
}

function buildMockClient(): DbClient {
  const store = getStore();
  const models: ModelName[] = [
    "role",
    "user",
    "systemSetting",
    "expenseCategory",
    "vehicle",
    "supplier",
    "outlet",
    "purchase",
    "purchaseItem",
    "sale",
    "saleItem",
    "fifoAllocation",
    "inventoryTransaction",
    "expense",
    "payment",
    "stockAdjustment",
    "wastageRecord",
    "auditLog",
  ];

  const client: AnyRecord = {};
  for (const m of models) {
    client[m] = createModelDelegate(store, m);
  }

  client.$transaction = async <T>(
    fnOrPromises: ((tx: DbTxClient) => Promise<T>) | readonly unknown[]
  ): Promise<T> => {
    if (typeof fnOrPromises !== "function") {
      return Promise.all(fnOrPromises) as unknown as Promise<T>;
    }
    const fn = fnOrPromises;
    const existingCtx = txStorage.getStore();
    if (existingCtx) {
      return fn(client as unknown as DbTxClient);
    }

    await ensureStoreReady(store);
    const snapshot: Partial<MockStore> = {};
    for (const m of models) {
      snapshot[m] = store[m].map((r) => ({ ...r }));
    }
    const ctx = { dirtyModels: new Set<ModelName>() };
    try {
      const result = await txStorage.run(ctx, () => fn(client as unknown as DbTxClient));
      if (ctx.dirtyModels.size > 0) {
        await syncTablesToMongo(store, Array.from(ctx.dirtyModels));
      }
      return result;
    } catch (err) {
      for (const m of models) {
        if (snapshot[m]) store[m] = snapshot[m]!;
      }
      throw err;
    }
  };

  client.$connect = async () => {};
  client.$disconnect = async () => {};

  return client as unknown as DbClient;
}

const globalForMockClient = globalThis as unknown as {
  __ckrMockPrisma?: DbClient;
};

export function getMockPrisma(): DbClient {
  if (!globalForMockClient.__ckrMockPrisma) {
    globalForMockClient.__ckrMockPrisma = buildMockClient();
  }
  return globalForMockClient.__ckrMockPrisma;
}
