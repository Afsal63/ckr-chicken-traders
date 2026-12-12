import bcrypt from "bcryptjs";
import { subDays, startOfDay } from "date-fns";
import type { PrismaClient } from "@prisma/client";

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

let seqCounter = 1000;
function nextId(prefix: string): string {
  seqCounter += 1;
  return `${prefix}_${seqCounter}_${Math.random().toString(36).slice(2, 7)}`;
}

function createInitialStore(): MockStore {
  const now = new Date();
  const today = startOfDay(now);
  const d3 = subDays(today, 3);
  const d2 = subDays(today, 2);
  const d1 = subDays(today, 1);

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

  const vehicles: AnyRecord[] = [
    {
      id: "veh_1",
      registrationNo: "KL-11-BW-4421",
      name: "Bolero Pickup #1",
      driverName: "Suresh Kumar",
      driverPhone: "+91 98950 11223",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "veh_2",
      registrationNo: "KL-11-CD-8890",
      name: "Tata Ace Mini Truck",
      driverName: "Manoj M",
      driverPhone: "+91 98950 44556",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
  ];

  const suppliers: AnyRecord[] = [
    {
      id: "sup_1",
      name: "Malabar Poultry Farms",
      phone: "+91 94470 10001",
      address: "Koduvally, Kozhikode",
      gstNumber: null,
      openingBalance: 0,
      notes: "Primary live broiler farm supplier",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "sup_2",
      name: "Coimbatore Broiler Hatcheries",
      phone: "+91 98422 20002",
      address: "Pollachi Road, Coimbatore",
      gstNumber: null,
      openingBalance: 0,
      notes: "Bulk interstate broiler supply",
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "sup_3",
      name: "Wayanad Fresh Poultry",
      phone: "+91 94460 30003",
      address: "Kalpetta, Wayanad",
      gstNumber: null,
      openingBalance: 0,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
  ];

  const outlets: AnyRecord[] = [
    {
      id: "out_1",
      name: "CKR Retail Outlet - Town",
      type: "OUTLET",
      contactPerson: "Shameer",
      phone: "+91 97450 11111",
      address: "SM Street Junction, Kozhikode",
      openingBalance: 0,
      defaultRatePerKg: 180,
      creditLimit: null,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "out_2",
      name: "CKR Retail Outlet - Medical College",
      type: "OUTLET",
      contactPerson: "Noushad",
      phone: "+91 97450 22222",
      address: "Medical College Road",
      openingBalance: 0,
      defaultRatePerKg: 182,
      creditLimit: null,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "out_3",
      name: "Bismillah Hotel & Catering",
      type: "WHOLESALE",
      contactPerson: "Hameed",
      phone: "+91 98471 33333",
      address: "Mavoor Road",
      openingBalance: 0,
      defaultRatePerKg: 175,
      creditLimit: null,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "out_4",
      name: "Green Valley Super Market",
      type: "CUSTOMER",
      contactPerson: "Arun",
      phone: "+91 98472 44444",
      address: "Thondayad Bypass",
      openingBalance: 0,
      defaultRatePerKg: 178,
      creditLimit: null,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "out_5",
      name: "City Fresh Chicken Stall",
      type: "WHOLESALE",
      contactPerson: "Babu",
      phone: "+91 98473 55555",
      address: "Palayam Market",
      openingBalance: 0,
      defaultRatePerKg: 174,
      creditLimit: null,
      notes: null,
      isActive: true,
      createdAt: d3,
      updatedAt: d3,
    },
  ];

  // Purchases & PurchaseItems (4 batches)
  const purchases: AnyRecord[] = [
    {
      id: "pur_1",
      invoiceNo: "PUR-DEMO-1001",
      purchaseDate: d3,
      supplierId: "sup_1",
      totalQuantityKg: 600,
      ratePerKg: 140,
      baseAmount: 84000,
      additionalCharges: 1200,
      totalAmount: 85200,
      amountPaid: 85200,
      balanceAmount: 0,
      paymentStatus: "PAID",
      notes: "Morning live bird load",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "pur_2",
      invoiceNo: "PUR-DEMO-1002",
      purchaseDate: d2,
      supplierId: "sup_2",
      totalQuantityKg: 500,
      ratePerKg: 148,
      baseAmount: 74000,
      additionalCharges: 1000,
      totalAmount: 75000,
      amountPaid: 60000,
      balanceAmount: 15000,
      paymentStatus: "PARTIAL",
      notes: "Coimbatore morning truck",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d2,
      updatedAt: today,
    },
    {
      id: "pur_3",
      invoiceNo: "PUR-DEMO-1003",
      purchaseDate: d1,
      supplierId: "sup_1",
      totalQuantityKg: 450,
      ratePerKg: 150,
      baseAmount: 67500,
      additionalCharges: 500,
      totalAmount: 68000,
      amountPaid: 40000,
      balanceAmount: 28000,
      paymentStatus: "PARTIAL",
      notes: "Yesterday supply",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d1,
      updatedAt: d1,
    },
    {
      id: "pur_4",
      invoiceNo: "PUR-DEMO-1004",
      purchaseDate: today,
      supplierId: "sup_3",
      totalQuantityKg: 500,
      ratePerKg: 150,
      baseAmount: 75000,
      additionalCharges: 750,
      totalAmount: 75750,
      amountPaid: 50000,
      balanceAmount: 25750,
      paymentStatus: "PARTIAL",
      notes: "Today morning fresh batch",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: today,
      updatedAt: today,
    },
  ];

  const purchaseItems: AnyRecord[] = [
    {
      id: "pi_1",
      purchaseId: "pur_1",
      itemName: "Live Broiler Chicken",
      quantityKg: 600,
      ratePerKg: 140,
      amount: 84000,
      remainingQtyKg: 0,
      unitCostPerKg: 142,
    },
    {
      id: "pi_2",
      purchaseId: "pur_2",
      itemName: "Live Broiler Chicken",
      quantityKg: 500,
      ratePerKg: 148,
      amount: 74000,
      remainingQtyKg: 0,
      unitCostPerKg: 150,
    },
    {
      id: "pi_3",
      purchaseId: "pur_3",
      itemName: "Live Broiler Chicken",
      quantityKg: 450,
      ratePerKg: 150,
      amount: 67500,
      remainingQtyKg: 21.5,
      unitCostPerKg: 151.1111,
    },
    {
      id: "pi_4",
      purchaseId: "pur_4",
      itemName: "Live Broiler Chicken",
      quantityKg: 500,
      ratePerKg: 150,
      amount: 75000,
      remainingQtyKg: 500,
      unitCostPerKg: 151.5,
    },
  ];

  // Sales & SaleItems (8 sales across d3..today)
  const sales: AnyRecord[] = [
    {
      id: "sal_1",
      invoiceNo: "SAL-DEMO-2001",
      saleDate: d3,
      outletId: "out_1",
      totalQuantityKg: 220,
      ratePerKg: 178,
      subtotalAmount: 39160,
      discountAmount: 0,
      finalAmount: 39160,
      amountReceived: 39160,
      balanceAmount: 0,
      paymentStatus: "PAID",
      cogsAmount: 31240,
      grossProfit: 7920,
      notes: null,
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d3,
      updatedAt: d3,
    },
    {
      id: "sal_2",
      invoiceNo: "SAL-DEMO-2002",
      saleDate: d3,
      outletId: "out_3",
      totalQuantityKg: 180,
      ratePerKg: 172,
      subtotalAmount: 30960,
      discountAmount: 200,
      finalAmount: 30760,
      amountReceived: 25000,
      balanceAmount: 5760,
      paymentStatus: "PARTIAL",
      cogsAmount: 25560,
      grossProfit: 5200,
      notes: "Balance next week",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-staff",
      createdAt: d3,
      updatedAt: today,
    },
    {
      id: "sal_3",
      invoiceNo: "SAL-DEMO-2003",
      saleDate: d2,
      outletId: "out_2",
      totalQuantityKg: 260,
      ratePerKg: 182,
      subtotalAmount: 47320,
      discountAmount: 0,
      finalAmount: 47320,
      amountReceived: 47320,
      balanceAmount: 0,
      paymentStatus: "PAID",
      cogsAmount: 37400,
      grossProfit: 9920,
      notes: null,
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d2,
      updatedAt: d2,
    },
    {
      id: "sal_4",
      invoiceNo: "SAL-DEMO-2004",
      saleDate: d1,
      outletId: "out_4",
      totalQuantityKg: 210,
      ratePerKg: 180,
      subtotalAmount: 37800,
      discountAmount: 300,
      finalAmount: 37500,
      amountReceived: 25000,
      balanceAmount: 12500,
      paymentStatus: "PARTIAL",
      cogsAmount: 31500,
      grossProfit: 6000,
      notes: null,
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-staff",
      createdAt: d1,
      updatedAt: d1,
    },
    {
      id: "sal_5",
      invoiceNo: "SAL-DEMO-2005",
      saleDate: d1,
      outletId: "out_5",
      totalQuantityKg: 175,
      ratePerKg: 175,
      subtotalAmount: 30625,
      discountAmount: 0,
      finalAmount: 30625,
      amountReceived: 30625,
      balanceAmount: 0,
      paymentStatus: "PAID",
      cogsAmount: 26250,
      grossProfit: 4375,
      notes: null,
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: d1,
      updatedAt: d1,
    },
    {
      id: "sal_6",
      invoiceNo: "SAL-DEMO-2006",
      saleDate: today,
      outletId: "out_1",
      totalQuantityKg: 190,
      ratePerKg: 184,
      subtotalAmount: 34960,
      discountAmount: 0,
      finalAmount: 34960,
      amountReceived: 34960,
      balanceAmount: 0,
      paymentStatus: "PAID",
      cogsAmount: 28659.44,
      grossProfit: 6300.56,
      notes: "Morning delivery",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: today,
      updatedAt: today,
    },
    {
      id: "sal_7",
      invoiceNo: "SAL-DEMO-2007",
      saleDate: today,
      outletId: "out_2",
      totalQuantityKg: 165,
      ratePerKg: 185,
      subtotalAmount: 30525,
      discountAmount: 125,
      finalAmount: 30400,
      amountReceived: 20000,
      balanceAmount: 10400,
      paymentStatus: "PARTIAL",
      cogsAmount: 24933.33,
      grossProfit: 5466.67,
      notes: "Remaining ₹10,400 pending evening collection",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-staff",
      createdAt: today,
      updatedAt: today,
    },
    {
      id: "sal_8",
      invoiceNo: "SAL-DEMO-2008",
      saleDate: today,
      outletId: "out_3",
      totalQuantityKg: 120,
      ratePerKg: 178,
      subtotalAmount: 21360,
      discountAmount: 0,
      finalAmount: 21360,
      amountReceived: 0,
      balanceAmount: 21360,
      paymentStatus: "PENDING",
      cogsAmount: 18133.33,
      grossProfit: 3226.67,
      notes: "Credit supply - bill due tomorrow",
      clientTxId: null,
      isDeleted: false,
      createdById: "demo-admin",
      createdAt: today,
      updatedAt: today,
    },
  ];

  const saleItems: AnyRecord[] = [
    { id: "si_1", saleId: "sal_1", itemName: "Chicken", quantityKg: 220, ratePerKg: 178, amount: 39160, cogsAmount: 31240 },
    { id: "si_2", saleId: "sal_2", itemName: "Chicken", quantityKg: 180, ratePerKg: 172, amount: 30960, cogsAmount: 25560 },
    { id: "si_3", saleId: "sal_3", itemName: "Chicken", quantityKg: 260, ratePerKg: 182, amount: 47320, cogsAmount: 37400 },
    { id: "si_4", saleId: "sal_4", itemName: "Chicken", quantityKg: 210, ratePerKg: 180, amount: 37800, cogsAmount: 31500 },
    { id: "si_5", saleId: "sal_5", itemName: "Chicken", quantityKg: 175, ratePerKg: 175, amount: 30625, cogsAmount: 26250 },
    { id: "si_6", saleId: "sal_6", itemName: "Chicken", quantityKg: 190, ratePerKg: 184, amount: 34960, cogsAmount: 28659.44 },
    { id: "si_7", saleId: "sal_7", itemName: "Chicken", quantityKg: 165, ratePerKg: 185, amount: 30525, cogsAmount: 24933.33 },
    { id: "si_8", saleId: "sal_8", itemName: "Chicken", quantityKg: 120, ratePerKg: 178, amount: 21360, cogsAmount: 18133.33 },
  ];

  const fifoAllocations: AnyRecord[] = [
    { id: "fa_1", saleItemId: "si_1", purchaseItemId: "pi_1", quantityKg: 220, unitCostPerKg: 142, totalCost: 31240, createdAt: d3 },
    { id: "fa_2", saleItemId: "si_2", purchaseItemId: "pi_1", quantityKg: 180, unitCostPerKg: 142, totalCost: 25560, createdAt: d3 },
    { id: "fa_3", saleItemId: "si_3", purchaseItemId: "pi_1", quantityKg: 200, unitCostPerKg: 142, totalCost: 28400, createdAt: d2 },
    { id: "fa_4", saleItemId: "si_3", purchaseItemId: "pi_2", quantityKg: 60, unitCostPerKg: 150, totalCost: 9000, createdAt: d2 },
    { id: "fa_5", saleItemId: "si_4", purchaseItemId: "pi_2", quantityKg: 210, unitCostPerKg: 150, totalCost: 31500, createdAt: d1 },
    { id: "fa_6", saleItemId: "si_5", purchaseItemId: "pi_2", quantityKg: 175, unitCostPerKg: 150, totalCost: 26250, createdAt: d1 },
    { id: "fa_7", saleItemId: "si_6", purchaseItemId: "pi_2", quantityKg: 46.5, unitCostPerKg: 150, totalCost: 6975, createdAt: today },
    { id: "fa_8", saleItemId: "si_6", purchaseItemId: "pi_3", quantityKg: 143.5, unitCostPerKg: 151.1111, totalCost: 21684.44, createdAt: today },
    { id: "fa_9", saleItemId: "si_7", purchaseItemId: "pi_3", quantityKg: 165, unitCostPerKg: 151.1111, totalCost: 24933.33, createdAt: today },
    { id: "fa_10", saleItemId: "si_8", purchaseItemId: "pi_3", quantityKg: 120, unitCostPerKg: 151.1111, totalCost: 18133.33, createdAt: today },
  ];

  const wastageRecords: AnyRecord[] = [
    {
      id: "wst_1",
      wastageDate: d1,
      quantityKg: 8.5,
      reason: "DEAD_BIRD",
      costValue: 1275,
      notes: "Transit mortality & weight shrinkage",
      clientTxId: null,
      createdById: "demo-admin",
      createdAt: d1,
    },
  ];

  const inventoryTransactions: AnyRecord[] = [
    { id: "itx_1", txDate: d3, txType: "PURCHASE_IN", quantityKg: 600, unitCostPerKg: 142, totalCost: 85200, referenceType: "PURCHASE", referenceId: "pur_1", purchaseItemId: "pi_1", notes: "Purchase PUR-DEMO-1001 from Malabar Poultry Farms", createdById: "demo-admin", createdAt: d3 },
    { id: "itx_2", txDate: d3, txType: "SALE_OUT", quantityKg: 220, unitCostPerKg: 142, totalCost: 31240, referenceType: "SALE", referenceId: "sal_1", purchaseItemId: null, notes: "Sale SAL-DEMO-2001 to CKR Retail Outlet - Town", createdById: "demo-admin", createdAt: d3 },
    { id: "itx_3", txDate: d3, txType: "SALE_OUT", quantityKg: 180, unitCostPerKg: 142, totalCost: 25560, referenceType: "SALE", referenceId: "sal_2", purchaseItemId: null, notes: "Sale SAL-DEMO-2002 to Bismillah Hotel & Catering", createdById: "demo-staff", createdAt: d3 },
    { id: "itx_4", txDate: d2, txType: "PURCHASE_IN", quantityKg: 500, unitCostPerKg: 150, totalCost: 75000, referenceType: "PURCHASE", referenceId: "pur_2", purchaseItemId: "pi_2", notes: "Purchase PUR-DEMO-1002 from Coimbatore Broiler Hatcheries", createdById: "demo-admin", createdAt: d2 },
    { id: "itx_5", txDate: d2, txType: "SALE_OUT", quantityKg: 260, unitCostPerKg: 143.8462, totalCost: 37400, referenceType: "SALE", referenceId: "sal_3", purchaseItemId: null, notes: "Sale SAL-DEMO-2003 to CKR Retail Outlet - Medical College", createdById: "demo-admin", createdAt: d2 },
    { id: "itx_6", txDate: d1, txType: "PURCHASE_IN", quantityKg: 450, unitCostPerKg: 151.1111, totalCost: 68000, referenceType: "PURCHASE", referenceId: "pur_3", purchaseItemId: "pi_3", notes: "Purchase PUR-DEMO-1003 from Malabar Poultry Farms", createdById: "demo-admin", createdAt: d1 },
    { id: "itx_7", txDate: d1, txType: "SALE_OUT", quantityKg: 210, unitCostPerKg: 150, totalCost: 31500, referenceType: "SALE", referenceId: "sal_4", purchaseItemId: null, notes: "Sale SAL-DEMO-2004 to Green Valley Super Market", createdById: "demo-staff", createdAt: d1 },
    { id: "itx_8", txDate: d1, txType: "SALE_OUT", quantityKg: 175, unitCostPerKg: 150, totalCost: 26250, referenceType: "SALE", referenceId: "sal_5", purchaseItemId: null, notes: "Sale SAL-DEMO-2005 to City Fresh Chicken Stall", createdById: "demo-admin", createdAt: d1 },
    { id: "itx_9", txDate: d1, txType: "WASTAGE_OUT", quantityKg: 8.5, unitCostPerKg: 150, totalCost: 1275, referenceType: "WASTAGE", referenceId: "wst_1", purchaseItemId: null, notes: "Wastage (DEAD_BIRD): Transit mortality & weight shrinkage", createdById: "demo-admin", createdAt: d1 },
    { id: "itx_10", txDate: today, txType: "PURCHASE_IN", quantityKg: 500, unitCostPerKg: 151.5, totalCost: 75750, referenceType: "PURCHASE", referenceId: "pur_4", purchaseItemId: "pi_4", notes: "Purchase PUR-DEMO-1004 from Wayanad Fresh Poultry", createdById: "demo-admin", createdAt: today },
    { id: "itx_11", txDate: today, txType: "SALE_OUT", quantityKg: 190, unitCostPerKg: 150.8392, totalCost: 28659.44, referenceType: "SALE", referenceId: "sal_6", purchaseItemId: null, notes: "Sale SAL-DEMO-2006 to CKR Retail Outlet - Town", createdById: "demo-admin", createdAt: today },
    { id: "itx_12", txDate: today, txType: "SALE_OUT", quantityKg: 165, unitCostPerKg: 151.1111, totalCost: 24933.33, referenceType: "SALE", referenceId: "sal_7", purchaseItemId: null, notes: "Sale SAL-DEMO-2007 to CKR Retail Outlet - Medical College", createdById: "demo-staff", createdAt: today },
    { id: "itx_13", txDate: today, txType: "SALE_OUT", quantityKg: 120, unitCostPerKg: 151.1111, totalCost: 18133.33, referenceType: "SALE", referenceId: "sal_8", purchaseItemId: null, notes: "Sale SAL-DEMO-2008 to Bismillah Hotel & Catering", createdById: "demo-admin", createdAt: today },
  ];

  const expenses: AnyRecord[] = [
    { id: "exp_1", expenseDate: d3, categoryId: "cat_t2", description: "Diesel refill for Bolero Pickup", amount: 1850, paymentMethod: "CASH", vehicleId: "veh_1", outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d3, updatedAt: d3 },
    { id: "exp_2", expenseDate: d2, categoryId: "cat_t1", description: "Driver daily allowance (Suresh & Manoj)", amount: 1400, paymentMethod: "CASH", vehicleId: "veh_1", outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d2, updatedAt: d2 },
    { id: "exp_3", expenseDate: d2, categoryId: "cat_o5", description: "Ice blocks for dressed stock cooling", amount: 650, paymentMethod: "CASH", vehicleId: null, outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d2, updatedAt: d2 },
    { id: "exp_4", expenseDate: d1, categoryId: "cat_t5", description: "Highway toll - Coimbatore load", amount: 420, paymentMethod: "UPI", vehicleId: "veh_2", outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d1, updatedAt: d1 },
    { id: "exp_5", expenseDate: d1, categoryId: "cat_o4", description: "Carry bags & crates cleaning supplies", amount: 850, paymentMethod: "CASH", vehicleId: null, outletId: "out_1", notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d1, updatedAt: d1 },
    { id: "exp_6", expenseDate: today, categoryId: "cat_t2", description: "Morning diesel fill - KL-11-BW-4421", amount: 1500, paymentMethod: "UPI", vehicleId: "veh_1", outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today, updatedAt: today },
    { id: "exp_7", expenseDate: today, categoryId: "cat_t1", description: "Driver batta for morning outlet route", amount: 700, paymentMethod: "CASH", vehicleId: "veh_1", outletId: "out_1", notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today, updatedAt: today },
    { id: "exp_8", expenseDate: today, categoryId: "cat_t4", description: "Morning bird unloading labour", amount: 600, paymentMethod: "CASH", vehicleId: null, outletId: null, notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today, updatedAt: today },
    { id: "exp_9", expenseDate: today, categoryId: "cat_o5", description: "Crushed ice for outlet crates", amount: 400, paymentMethod: "CASH", vehicleId: null, outletId: "out_2", notes: null, receiptUrl: null, clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today, updatedAt: today },
  ];

  const payments: AnyRecord[] = [
    { id: "pay_1", paymentNo: "PAY-DEMO-3001", paymentDate: d3, direction: "PAYMENT_TO_SUPPLIER", amount: 85200, paymentMethod: "BANK", outletId: null, supplierId: "sup_1", saleId: null, purchaseId: "pur_1", referenceNo: null, notes: "Payment on purchase PUR-DEMO-1001", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d3 },
    { id: "pay_2", paymentNo: "PAY-DEMO-3002", paymentDate: d2, direction: "PAYMENT_TO_SUPPLIER", amount: 50000, paymentMethod: "BANK", outletId: null, supplierId: "sup_2", saleId: null, purchaseId: "pur_2", referenceNo: null, notes: "Payment on purchase PUR-DEMO-1002", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d2 },
    { id: "pay_3", paymentNo: "PAY-DEMO-3003", paymentDate: d1, direction: "PAYMENT_TO_SUPPLIER", amount: 40000, paymentMethod: "UPI", outletId: null, supplierId: "sup_1", saleId: null, purchaseId: "pur_3", referenceNo: null, notes: "Payment on purchase PUR-DEMO-1003", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d1 },
    { id: "pay_4", paymentNo: "PAY-DEMO-3004", paymentDate: today, direction: "PAYMENT_TO_SUPPLIER", amount: 50000, paymentMethod: "BANK", outletId: null, supplierId: "sup_3", saleId: null, purchaseId: "pur_4", referenceNo: null, notes: "Payment on purchase PUR-DEMO-1004", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today },
    { id: "pay_5", paymentNo: "RCP-DEMO-3005", paymentDate: d3, direction: "RECEIPT_FROM_OUTLET", amount: 39160, paymentMethod: "CASH", outletId: "out_1", supplierId: null, saleId: "sal_1", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2001", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d3 },
    { id: "pay_6", paymentNo: "RCP-DEMO-3006", paymentDate: d3, direction: "RECEIPT_FROM_OUTLET", amount: 20000, paymentMethod: "UPI", outletId: "out_3", supplierId: null, saleId: "sal_2", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2002", clientTxId: null, isDeleted: false, createdById: "demo-staff", createdAt: d3 },
    { id: "pay_7", paymentNo: "RCP-DEMO-3007", paymentDate: d2, direction: "RECEIPT_FROM_OUTLET", amount: 47320, paymentMethod: "CASH", outletId: "out_2", supplierId: null, saleId: "sal_3", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2003", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d2 },
    { id: "pay_8", paymentNo: "RCP-DEMO-3008", paymentDate: d1, direction: "RECEIPT_FROM_OUTLET", amount: 25000, paymentMethod: "BANK", outletId: "out_4", supplierId: null, saleId: "sal_4", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2004", clientTxId: null, isDeleted: false, createdById: "demo-staff", createdAt: d1 },
    { id: "pay_9", paymentNo: "RCP-DEMO-3009", paymentDate: d1, direction: "RECEIPT_FROM_OUTLET", amount: 30625, paymentMethod: "UPI", outletId: "out_5", supplierId: null, saleId: "sal_5", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2005", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: d1 },
    { id: "pay_10", paymentNo: "RCP-DEMO-3010", paymentDate: today, direction: "RECEIPT_FROM_OUTLET", amount: 34960, paymentMethod: "CASH", outletId: "out_1", supplierId: null, saleId: "sal_6", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2006", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today },
    { id: "pay_11", paymentNo: "RCP-DEMO-3011", paymentDate: today, direction: "RECEIPT_FROM_OUTLET", amount: 20000, paymentMethod: "UPI", outletId: "out_2", supplierId: null, saleId: "sal_7", purchaseId: null, referenceNo: null, notes: "Receipt on sale SAL-DEMO-2007", clientTxId: null, isDeleted: false, createdById: "demo-staff", createdAt: today },
    { id: "pay_12", paymentNo: "PAY-DEMO-3012", paymentDate: today, direction: "PAYMENT_TO_SUPPLIER", amount: 10000, paymentMethod: "UPI", outletId: null, supplierId: "sup_2", saleId: null, purchaseId: "pur_2", referenceNo: "UTR66192011", notes: "Partial balance paid for Coimbatore load", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today },
    { id: "pay_13", paymentNo: "RCP-DEMO-3013", paymentDate: today, direction: "RECEIPT_FROM_OUTLET", amount: 5000, paymentMethod: "CASH", outletId: "out_3", supplierId: null, saleId: null, purchaseId: null, referenceNo: null, notes: "Collected old due from Bismillah Hotel", clientTxId: null, isDeleted: false, createdById: "demo-admin", createdAt: today },
  ];

  const auditLogs: AnyRecord[] = [
    {
      id: "aud_1",
      userId: "demo-admin",
      action: "CREATE",
      entityType: "PURCHASE",
      entityId: "pur_4",
      summary: "Created purchase PUR-DEMO-1004: 500 KG @ ₹150 (Total ₹75750)",
      beforeData: null,
      afterData: null,
      createdAt: today,
    },
    {
      id: "aud_2",
      userId: "demo-staff",
      action: "CREATE",
      entityType: "SALE",
      entityId: "sal_7",
      summary: "Created sale SAL-DEMO-2007: 165 KG @ ₹185 (Final ₹30400, COGS ₹24933.33)",
      beforeData: null,
      afterData: null,
      createdAt: today,
    },
  ];

  return {
    role: roles,
    user: users,
    systemSetting: systemSettings,
    expenseCategory: expenseCategories,
    vehicle: vehicles,
    supplier: suppliers,
    outlet: outlets,
    purchase: purchases,
    purchaseItem: purchaseItems,
    sale: sales,
    saleItem: saleItems,
    fifoAllocation: fifoAllocations,
    inventoryTransaction: inventoryTransactions,
    expense: expenses,
    payment: payments,
    stockAdjustment: [],
    wastageRecord: wastageRecords,
    auditLog: auditLogs,
  };
}

const globalForMock = globalThis as unknown as {
  __ckrMockStore?: MockStore;
};

function getStore(): MockStore {
  if (!globalForMock.__ckrMockStore) {
    globalForMock.__ckrMockStore = createInitialStore();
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

function createModelDelegate(store: MockStore, model: ModelName) {
  return {
    async findUnique(args: { where: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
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
      let rows = store[model].filter((r) => matchWhere(store, model, r, args.where));
      rows = sortRows(store, model, rows, args.orderBy);
      if (typeof args.skip === "number") rows = rows.slice(args.skip);
      if (typeof args.take === "number") rows = rows.slice(0, args.take);
      return rows.map((r) => projectRow(store, model, r, args.include, args.select));
    },

    async count(args: { where?: AnyRecord } = {}) {
      return store[model].filter((r) => matchWhere(store, model, r, args.where)).length;
    },

    async create(args: { data: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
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

      for (const nc of nestedCreates) {
        const childDelegate = createModelDelegate(store, nc.target);
        for (const itemData of nc.items) {
          await childDelegate.create({
            data: { ...itemData, [nc.fk]: record.id },
          });
        }
      }

      return projectRow(store, model, record, args.include, args.select);
    },

    async update(args: { where: AnyRecord; data: AnyRecord; include?: AnyRecord; select?: AnyRecord }) {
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
      return projectRow(store, model, existing, args.include, args.select);
    },

    async updateMany(args: { where?: AnyRecord; data: AnyRecord }) {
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
      return { count };
    },

    async upsert(args: {
      where: AnyRecord;
      update: AnyRecord;
      create: AnyRecord;
      include?: AnyRecord;
      select?: AnyRecord;
    }) {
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
      const idx = store[model].findIndex((r) => matchWhere(store, model, r, args.where));
      if (idx === -1) throw new Error(`Record not found in ${model}`);
      const [removed] = store[model].splice(idx, 1);
      return removed;
    },

    async deleteMany(args: { where?: AnyRecord } = {}) {
      const before = store[model].length;
      store[model] = store[model].filter((r) => !matchWhere(store, model, r, args.where));
      return { count: before - store[model].length };
    },

    async aggregate(args: { where?: AnyRecord; _sum?: Record<string, boolean> }) {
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

function buildMockClient(): PrismaClient {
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

  client.$transaction = async <T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> => {
    const snapshot: Partial<MockStore> = {};
    for (const m of models) {
      snapshot[m] = store[m].map((r) => ({ ...r }));
    }
    try {
      return await fn(client as unknown as PrismaClient);
    } catch (err) {
      for (const m of models) {
        if (snapshot[m]) store[m] = snapshot[m]!;
      }
      throw err;
    }
  };

  client.$connect = async () => {};
  client.$disconnect = async () => {};

  return client as unknown as PrismaClient;
}

const globalForMockClient = globalThis as unknown as {
  __ckrMockPrisma?: PrismaClient;
};

export function getMockPrisma(): PrismaClient {
  if (!globalForMockClient.__ckrMockPrisma) {
    globalForMockClient.__ckrMockPrisma = buildMockClient();
  }
  return globalForMockClient.__ckrMockPrisma;
}
