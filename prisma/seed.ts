import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { subDays, startOfDay } from "date-fns";
import {
  createPurchaseTx,
  createSaleTx,
  recordPaymentTx,
  recordWastageTx,
} from "../src/lib/accounting";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding CKR Chicken Traders database...");

  // 1. System Settings
  await prisma.systemSetting.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      businessName: "CKR Chicken Traders",
      businessSubtitle: "Wholesale & Distribution",
      businessPhone: "+91 98470 12345",
      businessAddress: "NH Bypass, Kozhikode, Kerala",
      costingMethod: "FIFO",
      inventoryTrackingEnabled: true,
    },
  });

  // 2. Roles
  const adminRole = await prisma.role.upsert({
    where: { name: "ADMIN" },
    update: {},
    create: {
      name: "ADMIN",
      description: "Owner / Administrator with full business & financial access",
    },
  });

  const staffRole = await prisma.role.upsert({
    where: { name: "STAFF" },
    update: {},
    create: {
      name: "STAFF",
      description: "Operations staff able to record purchases, sales, and daily expenses",
    },
  });

  // 3. Users
  const adminHash = await bcrypt.hash("admin123", 10);
  const staffHash = await bcrypt.hash("staff123", 10);

  const adminUser = await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: {
      name: "CKR Owner (Admin)",
      username: "admin",
      email: "owner@ckrchickentraders.in",
      phone: "+91 98470 12345",
      passwordHash: adminHash,
      roleId: adminRole.id,
      preferredLang: "en",
      isActive: true,
    },
  });

  const staffUser = await prisma.user.upsert({
    where: { username: "staff" },
    update: {},
    create: {
      name: "Rafi (Counter Staff)",
      username: "staff",
      email: "staff@ckrchickentraders.in",
      phone: "+91 98470 54321",
      passwordHash: staffHash,
      roleId: staffRole.id,
      preferredLang: "en",
      isActive: true,
    },
  });

  // 4. Expense Categories (Transport & Operating)
  const categories = [
    // Transport
    { name: "Driver Salary / Daily Allowance", nameMl: "ഡ്രൈവർ ശമ്പളം / ബത്ത", group: "TRANSPORT" as const },
    { name: "Fuel (Diesel / Petrol)", nameMl: "ഇന്ധനം (ഡീസൽ / പെട്രോൾ)", group: "TRANSPORT" as const },
    { name: "Vehicle Maintenance", nameMl: "വാഹന അറ്റകുറ്റപ്പണി", group: "TRANSPORT" as const },
    { name: "Loading & Unloading Charges", nameMl: "കയറ്റിറക്ക് കൂലി", group: "TRANSPORT" as const },
    { name: "Toll Charges", nameMl: "ടോൾ ചാർജ്", group: "TRANSPORT" as const },
    { name: "Parking Charges", nameMl: "പാർക്കിംഗ് ഫീസ്", group: "TRANSPORT" as const },
    { name: "Vehicle Rental", nameMl: "വാഹന വാടക", group: "TRANSPORT" as const },
    { name: "Other Transportation Expenses", nameMl: "മറ്റ് യാത്രാ ചെലവുകൾ", group: "TRANSPORT" as const },
    // Operating
    { name: "Staff Salary", nameMl: "സ്റ്റാഫ് ശമ്പളം", group: "OPERATING" as const },
    { name: "Electricity", nameMl: "വൈദ്യുതി ബിൽ", group: "OPERATING" as const },
    { name: "Rent", nameMl: "വാടക", group: "OPERATING" as const },
    { name: "Packaging Materials", nameMl: "പാക്കിംഗ് സാമഗ്രികൾ", group: "OPERATING" as const },
    { name: "Ice Expenses", nameMl: "ഐസ് ചെലവ്", group: "OPERATING" as const },
    { name: "Phone / Internet", nameMl: "ഫോൺ / ഇന്റർനെറ്റ്", group: "OPERATING" as const },
    { name: "Miscellaneous Expenses", nameMl: "മറ്റ് ചെലവുകൾ", group: "OPERATING" as const },
  ];

  const catMap = new Map<string, string>();
  for (const c of categories) {
    const row = await prisma.expenseCategory.upsert({
      where: { name: c.name },
      update: { nameMl: c.nameMl, group: c.group },
      create: { name: c.name, nameMl: c.nameMl, group: c.group, isSystem: true, isActive: true },
    });
    catMap.set(c.name, row.id);
  }

  // Check if sample transactions already exist to make seed idempotent
  const existingPurchases = await prisma.purchase.count();
  if (existingPurchases > 0) {
    console.log("Sample business data already seeded. Skipping transactional seed.");
    return;
  }

  // 5. Vehicles
  const v1 = await prisma.vehicle.create({
    data: {
      registrationNo: "KL-11-BW-4421",
      name: "Bolero Pickup #1",
      driverName: "Suresh Kumar",
      driverPhone: "+91 98950 11223",
    },
  });
  const v2 = await prisma.vehicle.create({
    data: {
      registrationNo: "KL-11-CD-8890",
      name: "Tata Ace Mini Truck",
      driverName: "Manoj M",
      driverPhone: "+91 98950 44556",
    },
  });

  // 6. Suppliers
  const sup1 = await prisma.supplier.create({
    data: {
      name: "Malabar Poultry Farms",
      phone: "+91 94470 10001",
      address: "Koduvally, Kozhikode",
      notes: "Primary live broiler farm supplier",
    },
  });
  const sup2 = await prisma.supplier.create({
    data: {
      name: "Coimbatore Broiler Hatcheries",
      phone: "+91 98422 20002",
      address: "Pollachi Road, Coimbatore",
      notes: "Bulk interstate broiler supply",
    },
  });
  const sup3 = await prisma.supplier.create({
    data: {
      name: "Wayanad Fresh Poultry",
      phone: "+91 94460 30003",
      address: "Kalpetta, Wayanad",
    },
  });

  // 7. Outlets / Customers
  const out1 = await prisma.outlet.create({
    data: {
      name: "CKR Retail Outlet - Town",
      type: "OUTLET",
      contactPerson: "Shameer",
      phone: "+91 97450 11111",
      address: "SM Street Junction, Kozhikode",
      defaultRatePerKg: 180,
    },
  });
  const out2 = await prisma.outlet.create({
    data: {
      name: "CKR Retail Outlet - Medical College",
      type: "OUTLET",
      contactPerson: "Noushad",
      phone: "+91 97450 22222",
      address: "Medical College Road",
      defaultRatePerKg: 182,
    },
  });
  const out3 = await prisma.outlet.create({
    data: {
      name: "Bismillah Hotel & Catering",
      type: "WHOLESALE",
      contactPerson: "Hameed",
      phone: "+91 98471 33333",
      address: "Mavoor Road",
      defaultRatePerKg: 175,
    },
  });
  const out4 = await prisma.outlet.create({
    data: {
      name: "Green Valley Super Market",
      type: "CUSTOMER",
      contactPerson: "Arun",
      phone: "+91 98472 44444",
      address: "Thondayad Bypass",
      defaultRatePerKg: 178,
    },
  });
  const out5 = await prisma.outlet.create({
    data: {
      name: "City Fresh Chicken Stall",
      type: "WHOLESALE",
      contactPerson: "Babu",
      phone: "+91 98473 55555",
      address: "Palayam Market",
      defaultRatePerKg: 174,
    },
  });

  // 8. Multi-day Purchases, Sales (FIFO), Expenses, Payments, Wastage
  const today = startOfDay(new Date());
  const d3 = subDays(today, 3);
  const d2 = subDays(today, 2);
  const d1 = subDays(today, 1);

  // Day -3 Purchase: 600 KG @ 140 + 1200 loading = 85,200 (142.00/kg)
  await createPurchaseTx(
    {
      purchaseDate: d3,
      supplierId: sup1.id,
      totalQuantityKg: 600,
      ratePerKg: 140,
      additionalCharges: 1200,
      amountPaid: 85200,
      paymentMethod: "BANK",
      notes: "Morning live bird load",
    },
    adminUser.id
  );

  // Day -2 Purchase: 500 KG @ 148 = 74,000
  const p2 = await createPurchaseTx(
    {
      purchaseDate: d2,
      supplierId: sup2.id,
      totalQuantityKg: 500,
      ratePerKg: 148,
      additionalCharges: 1000,
      amountPaid: 50000,
      paymentMethod: "BANK",
      notes: "Coimbatore morning truck",
    },
    adminUser.id
  );

  // Day -1 Purchase: 450 KG @ 150 = 67,500
  await createPurchaseTx(
    {
      purchaseDate: d1,
      supplierId: sup1.id,
      totalQuantityKg: 450,
      ratePerKg: 150,
      additionalCharges: 500,
      amountPaid: 40000,
      paymentMethod: "UPI",
      notes: "Yesterday supply",
    },
    adminUser.id
  );

  // Today Purchase: 500 KG @ 150 = 75,000
  await createPurchaseTx(
    {
      purchaseDate: today,
      supplierId: sup3.id,
      totalQuantityKg: 500,
      ratePerKg: 150,
      additionalCharges: 750,
      amountPaid: 50000,
      paymentMethod: "BANK",
      notes: "Today morning fresh batch",
    },
    adminUser.id
  );

  // Sales over past days + today (FIFO automatically allocates oldest batches!)
  await createSaleTx(
    {
      saleDate: d3,
      outletId: out1.id,
      totalQuantityKg: 220,
      ratePerKg: 178,
      discountAmount: 0,
      amountReceived: 39160,
      paymentMethod: "CASH",
    },
    adminUser.id
  );

  await createSaleTx(
    {
      saleDate: d3,
      outletId: out3.id,
      totalQuantityKg: 180,
      ratePerKg: 172,
      discountAmount: 200,
      amountReceived: 20000,
      paymentMethod: "UPI",
      notes: "Balance next week",
    },
    staffUser.id
  );

  await createSaleTx(
    {
      saleDate: d2,
      outletId: out2.id,
      totalQuantityKg: 260,
      ratePerKg: 182,
      discountAmount: 0,
      amountReceived: 47320,
      paymentMethod: "CASH",
    },
    adminUser.id
  );

  await createSaleTx(
    {
      saleDate: d1,
      outletId: out4.id,
      totalQuantityKg: 210,
      ratePerKg: 180,
      discountAmount: 300,
      amountReceived: 25000,
      paymentMethod: "BANK",
    },
    staffUser.id
  );

  await createSaleTx(
    {
      saleDate: d1,
      outletId: out5.id,
      totalQuantityKg: 175,
      ratePerKg: 175,
      discountAmount: 0,
      amountReceived: 30625,
      paymentMethod: "UPI",
    },
    adminUser.id
  );

  // Today's sales
  await createSaleTx(
    {
      saleDate: today,
      outletId: out1.id,
      totalQuantityKg: 190,
      ratePerKg: 184,
      discountAmount: 0,
      amountReceived: 34960,
      paymentMethod: "CASH",
      notes: "Morning delivery",
    },
    adminUser.id
  );

  await createSaleTx(
    {
      saleDate: today,
      outletId: out2.id,
      totalQuantityKg: 165,
      ratePerKg: 185,
      discountAmount: 125,
      amountReceived: 20000,
      paymentMethod: "UPI",
      notes: "Remaining ₹10,400 pending evening collection",
    },
    staffUser.id
  );

  await createSaleTx(
    {
      saleDate: today,
      outletId: out3.id,
      totalQuantityKg: 120,
      ratePerKg: 178,
      discountAmount: 0,
      amountReceived: 0,
      paymentMethod: "CASH",
      notes: "Credit supply - bill due tomorrow",
    },
    adminUser.id
  );

  // Wastage record yesterday
  await recordWastageTx(
    {
      wastageDate: d1,
      quantityKg: 8.5,
      reason: "DEAD_BIRD",
      notes: "Transit mortality & weight shrinkage",
    },
    adminUser.id
  );

  // Expenses (Transport + Operating)
  const expenseSeeds = [
    {
      date: d3,
      cat: "Fuel (Diesel / Petrol)",
      desc: "Diesel refill for Bolero Pickup",
      amount: 1850,
      method: "CASH" as const,
      vehicleId: v1.id,
      outletId: null,
    },
    {
      date: d2,
      cat: "Driver Salary / Daily Allowance",
      desc: "Driver daily allowance (Suresh & Manoj)",
      amount: 1400,
      method: "CASH" as const,
      vehicleId: v1.id,
      outletId: null,
    },
    {
      date: d2,
      cat: "Ice Expenses",
      desc: "Ice blocks for dressed stock cooling",
      amount: 650,
      method: "CASH" as const,
      vehicleId: null,
      outletId: null,
    },
    {
      date: d1,
      cat: "Toll Charges",
      desc: "Highway toll - Coimbatore load",
      amount: 420,
      method: "UPI" as const,
      vehicleId: v2.id,
      outletId: null,
    },
    {
      date: d1,
      cat: "Packaging Materials",
      desc: "Carry bags & crates cleaning supplies",
      amount: 850,
      method: "CASH" as const,
      vehicleId: null,
      outletId: out1.id,
    },
    {
      date: today,
      cat: "Fuel (Diesel / Petrol)",
      desc: "Morning diesel fill - KL-11-BW-4421",
      amount: 1500,
      method: "UPI" as const,
      vehicleId: v1.id,
      outletId: null,
    },
    {
      date: today,
      cat: "Driver Salary / Daily Allowance",
      desc: "Driver batta for morning outlet route",
      amount: 700,
      method: "CASH" as const,
      vehicleId: v1.id,
      outletId: out1.id,
    },
    {
      date: today,
      cat: "Loading & Unloading Charges",
      desc: "Morning bird unloading labour",
      amount: 600,
      method: "CASH" as const,
      vehicleId: null,
      outletId: null,
    },
    {
      date: today,
      cat: "Ice Expenses",
      desc: "Crushed ice for outlet crates",
      amount: 400,
      method: "CASH" as const,
      vehicleId: null,
      outletId: out2.id,
    },
  ];

  for (const e of expenseSeeds) {
    const categoryId = catMap.get(e.cat)!;
    await prisma.expense.create({
      data: {
        expenseDate: e.date,
        categoryId,
        description: e.desc,
        amount: e.amount,
        paymentMethod: e.method,
        vehicleId: e.vehicleId,
        outletId: e.outletId,
        createdById: adminUser.id,
      },
    });
  }

  // Record a follow-up payment to supplier & collection from outlet
  await recordPaymentTx(
    {
      paymentDate: today,
      direction: "PAYMENT_TO_SUPPLIER",
      amount: 10000,
      paymentMethod: "UPI",
      supplierId: sup2.id,
      purchaseId: p2.id,
      referenceNo: "UTR66192011",
      notes: "Partial balance paid for Coimbatore load",
    },
    adminUser.id
  );

  await recordPaymentTx(
    {
      paymentDate: today,
      direction: "RECEIPT_FROM_OUTLET",
      amount: 5000,
      paymentMethod: "CASH",
      outletId: out3.id,
      notes: "Collected old due from Bismillah Hotel",
    },
    adminUser.id
  );

  console.log("Seed completed successfully!");
  console.log("Demo Admin: username=admin / password=admin123");
  console.log("Demo Staff: username=staff / password=staff123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
