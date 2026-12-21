export type RoleName = "ADMIN" | "STAFF";
export type OutletType = "OUTLET" | "CUSTOMER" | "WHOLESALE";
export type PaymentStatus = "PAID" | "PARTIAL" | "PENDING";
export type PaymentMethod = "CASH" | "UPI" | "BANK";
export type PaymentDirection = "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER";
export type ExpenseGroup = "TRANSPORT" | "OPERATING";
export type InventoryTxType =
  | "PURCHASE_IN"
  | "SALE_OUT"
  | "WASTAGE_OUT"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT"
  | "REVERSAL";
export type AdjustmentType = "INCREASE" | "DECREASE";
export type WastageReason =
  | "DEAD_BIRD"
  | "WEIGHT_SHRINKAGE"
  | "DRESSING_LOSS"
  | "SPOILAGE"
  | "OTHER";
export type CostingMethod = "FIFO" | "WEIGHTED_AVERAGE";

export interface RoleRecord {
  id: string;
  name: RoleName;
  description: string;
  createdAt: Date;
  users: UserRecord[];
}

export interface UserRecord {
  id: string;
  name: string;
  username: string;
  email: string | null;
  phone: string | null;
  passwordHash: string;
  roleId: string;
  role: RoleRecord;
  preferredLang: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstNumber: string | null;
  openingBalance: number;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  purchases: PurchaseRecord[];
  payments: PaymentRecord[];
}

export interface OutletRecord {
  id: string;
  name: string;
  type: OutletType;
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  openingBalance: number;
  defaultRatePerKg: number | null;
  creditLimit: number | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  sales: SaleRecord[];
  expenses: ExpenseRecord[];
  payments: PaymentRecord[];
}

export interface VehicleRecord {
  id: string;
  registrationNo: string;
  name: string;
  driverName: string | null;
  driverPhone: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  expenses: ExpenseRecord[];
}

export interface PurchaseRecord {
  id: string;
  invoiceNo: string;
  purchaseDate: Date;
  supplierId: string;
  supplier: SupplierRecord;
  totalQuantityKg: number;
  ratePerKg: number;
  baseAmount: number;
  additionalCharges: number;
  totalAmount: number;
  amountPaid: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  notes: string | null;
  clientTxId: string | null;
  isDeleted: boolean;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
  updatedAt: Date;
  items: PurchaseItemRecord[];
  payments: PaymentRecord[];
}

export interface PurchaseItemRecord {
  id: string;
  purchaseId: string;
  purchase: PurchaseRecord;
  itemName: string;
  quantityKg: number;
  ratePerKg: number;
  amount: number;
  remainingQtyKg: number;
  unitCostPerKg: number;
  allocations: FifoAllocationRecord[];
  inventoryTransactions: InventoryTransactionRecord[];
}

export interface SaleRecord {
  id: string;
  invoiceNo: string;
  saleDate: Date;
  outletId: string;
  outlet: OutletRecord;
  totalQuantityKg: number;
  ratePerKg: number;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  amountReceived: number;
  balanceAmount: number;
  paymentStatus: PaymentStatus;
  cogsAmount: number;
  grossProfit: number;
  notes: string | null;
  clientTxId: string | null;
  isDeleted: boolean;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
  updatedAt: Date;
  items: SaleItemRecord[];
  payments: PaymentRecord[];
}

export interface SaleItemRecord {
  id: string;
  saleId: string;
  sale: SaleRecord;
  itemName: string;
  quantityKg: number;
  ratePerKg: number;
  amount: number;
  cogsAmount: number;
  allocations: FifoAllocationRecord[];
}

export interface FifoAllocationRecord {
  id: string;
  saleItemId: string;
  saleItem: SaleItemRecord;
  purchaseItemId: string;
  purchaseItem: PurchaseItemRecord;
  quantityKg: number;
  unitCostPerKg: number;
  totalCost: number;
  createdAt: Date;
}

export interface InventoryTransactionRecord {
  id: string;
  txDate: Date;
  txType: InventoryTxType;
  quantityKg: number;
  unitCostPerKg: number;
  totalCost: number;
  referenceType: string;
  referenceId: string;
  purchaseItemId: string | null;
  purchaseItem: PurchaseItemRecord | null;
  notes: string | null;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
}

export interface ExpenseCategoryRecord {
  id: string;
  name: string;
  nameMl: string | null;
  group: ExpenseGroup;
  isSystem: boolean;
  isActive: boolean;
  createdAt: Date;
  expenses: ExpenseRecord[];
}

export interface ExpenseRecord {
  id: string;
  expenseDate: Date;
  categoryId: string;
  category: ExpenseCategoryRecord;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  vehicleId: string | null;
  vehicle: VehicleRecord | null;
  outletId: string | null;
  outlet: OutletRecord | null;
  notes: string | null;
  receiptUrl: string | null;
  clientTxId: string | null;
  isDeleted: boolean;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentRecord {
  id: string;
  paymentNo: string;
  paymentDate: Date;
  direction: PaymentDirection;
  amount: number;
  paymentMethod: PaymentMethod;
  outletId: string | null;
  outlet: OutletRecord | null;
  supplierId: string | null;
  supplier: SupplierRecord | null;
  saleId: string | null;
  sale: SaleRecord | null;
  purchaseId: string | null;
  purchase: PurchaseRecord | null;
  referenceNo: string | null;
  notes: string | null;
  clientTxId: string | null;
  isDeleted: boolean;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
}

export interface StockAdjustmentRecord {
  id: string;
  adjustmentDate: Date;
  adjustmentType: AdjustmentType;
  quantityKg: number;
  unitCostPerKg: number;
  totalCost: number;
  reason: string;
  notes: string | null;
  clientTxId: string | null;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
}

export interface WastageRecordType {
  id: string;
  wastageDate: Date;
  quantityKg: number;
  reason: WastageReason;
  costValue: number;
  notes: string | null;
  clientTxId: string | null;
  createdById: string;
  createdBy: UserRecord;
  createdAt: Date;
}

export interface AuditLogRecord {
  id: string;
  userId: string;
  user: UserRecord;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  beforeData: unknown;
  afterData: unknown;
  createdAt: Date;
}

export interface SystemSettingRecord {
  id: string;
  businessName: string;
  businessSubtitle: string;
  businessPhone: string;
  businessAddress: string;
  costingMethod: CostingMethod;
  inventoryTrackingEnabled: boolean;
  updatedAt: Date;
}

type QueryRecord = Record<string, unknown>;

export interface ModelDelegate<Row> {
  findUnique(args: {
    where: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
  }): Promise<Row | null>;

  findFirst(args?: {
    where?: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
    orderBy?: QueryRecord | QueryRecord[];
  }): Promise<Row | null>;

  findMany(args?: {
    where?: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
    orderBy?: QueryRecord | QueryRecord[];
    take?: number;
    skip?: number;
  }): Promise<Row[]>;

  count(args?: { where?: QueryRecord }): Promise<number>;

  create(args: {
    data: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
  }): Promise<Row>;

  update(args: {
    where: QueryRecord;
    data: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
  }): Promise<Row>;

  updateMany(args: {
    where?: QueryRecord;
    data: QueryRecord;
  }): Promise<{ count: number }>;

  upsert(args: {
    where: QueryRecord;
    update: QueryRecord;
    create: QueryRecord;
    include?: QueryRecord;
    select?: QueryRecord;
  }): Promise<Row>;

  delete(args: { where: QueryRecord }): Promise<Row>;

  deleteMany(args?: { where?: QueryRecord }): Promise<{ count: number }>;

  aggregate(args: {
    where?: QueryRecord;
    _sum?: Partial<Record<keyof Row, boolean>>;
  }): Promise<{ _sum: Partial<Record<keyof Row, number | null>> }>;

  groupBy(args: {
    by: Array<keyof Row & string>;
    where?: QueryRecord;
    _sum?: Partial<Record<keyof Row, boolean>>;
    orderBy?: QueryRecord;
    take?: number;
  }): Promise<Array<Row & { _sum: Partial<Record<keyof Row, number | null>> }>>;
}

export interface DbTxClient {
  role: ModelDelegate<RoleRecord>;
  user: ModelDelegate<UserRecord>;
  systemSetting: ModelDelegate<SystemSettingRecord>;
  expenseCategory: ModelDelegate<ExpenseCategoryRecord>;
  vehicle: ModelDelegate<VehicleRecord>;
  supplier: ModelDelegate<SupplierRecord>;
  outlet: ModelDelegate<OutletRecord>;
  purchase: ModelDelegate<PurchaseRecord>;
  purchaseItem: ModelDelegate<PurchaseItemRecord>;
  sale: ModelDelegate<SaleRecord>;
  saleItem: ModelDelegate<SaleItemRecord>;
  fifoAllocation: ModelDelegate<FifoAllocationRecord>;
  inventoryTransaction: ModelDelegate<InventoryTransactionRecord>;
  expense: ModelDelegate<ExpenseRecord>;
  payment: ModelDelegate<PaymentRecord>;
  stockAdjustment: ModelDelegate<StockAdjustmentRecord>;
  wastageRecord: ModelDelegate<WastageRecordType>;
  auditLog: ModelDelegate<AuditLogRecord>;
}

export interface DbClient extends DbTxClient {
  $transaction<T>(fn: (tx: DbTxClient) => Promise<T>): Promise<T>;
  $transaction<T extends readonly unknown[]>(promises: [...T]): Promise<T>;
  $connect(): Promise<void>;
  $disconnect(): Promise<void>;
}
