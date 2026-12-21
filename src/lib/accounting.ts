import type { DbTxClient } from "@/lib/db-types";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import {
  round2,
  round3,
  round4,
  toNum,
  computePaymentStatus,
  generateDocNo,
  formatPaymentMethod,
  sumByPaymentMethod,
  MethodBreakdown,
} from "@/lib/utils";

type Tx = DbTxClient;

export async function getSystemSettings(client: Tx | typeof prisma = prisma) {
  let settings = await client.systemSetting.findUnique({ where: { id: "default" } });
  if (!settings) {
    settings = await client.systemSetting.create({
      data: {
        id: "default",
        businessName: "CKR Chicken Traders",
        businessSubtitle: "Wholesale & Distribution",
        businessPhone: "+91 98470 00000",
        businessAddress: "Main Market Road, Kerala",
        costingMethod: "FIFO",
        inventoryTrackingEnabled: true,
      },
    });
  }
  return settings;
}

export async function getRemainingStockSummary(client: Tx | typeof prisma = prisma) {
  const openBatches = await client.purchaseItem.findMany({
    where: {
      remainingQtyKg: { gt: 0 },
      purchase: { isDeleted: false },
    },
    select: {
      id: true,
      remainingQtyKg: true,
      unitCostPerKg: true,
      purchase: { select: { purchaseDate: true, invoiceNo: true } },
    },
    orderBy: [{ purchase: { purchaseDate: "asc" } }, { purchase: { createdAt: "asc" } }],
  });

  let totalKg = 0;
  let totalValue = 0;
  for (const b of openBatches) {
    const qty = toNum(b.remainingQtyKg);
    const cost = toNum(b.unitCostPerKg);
    totalKg = round3(totalKg + qty);
    totalValue = round2(totalValue + qty * cost);
  }

  return {
    remainingKg: totalKg,
    stockValue: totalValue,
    avgCostPerKg: totalKg > 0 ? round4(totalValue / totalKg) : 0,
    batchCount: openBatches.length,
  };
}

export async function allocateStockCost(
  tx: Tx,
  qtyToConsume: number,
  options: {
    saleItemId?: string;
    costingMethod: "FIFO" | "WEIGHTED_AVERAGE";
    inventoryTrackingEnabled: boolean;
  }
): Promise<{
  totalCogs: number;
  weightedUnitCost: number;
  allocations: Array<{ purchaseItemId: string; quantityKg: number; unitCostPerKg: number; totalCost: number }>;
}> {
  const targetQty = round3(qtyToConsume);
  if (targetQty <= 0) {
    throw new Error("Quantity must be greater than zero.");
  }

  const openBatches = await tx.purchaseItem.findMany({
    where: {
      remainingQtyKg: { gt: 0 },
      purchase: { isDeleted: false },
    },
    include: {
      purchase: { select: { purchaseDate: true, createdAt: true } },
    },
    orderBy: [{ purchase: { purchaseDate: "asc" } }, { purchase: { createdAt: "asc" } }],
  });

  const totalAvailable = round3(
    openBatches.reduce((sum, b) => sum + toNum(b.remainingQtyKg), 0)
  );

  if (options.inventoryTrackingEnabled && totalAvailable + 0.001 < targetQty) {
    throw new Error(
      `Insufficient stock: ${targetQty} KG requested, but only ${totalAvailable} KG available in stock.`
    );
  }

  // Compute weighted average across available batches if needed
  let weightedAvgCost = 0;
  if (totalAvailable > 0) {
    const totalVal = openBatches.reduce(
      (sum, b) => sum + toNum(b.remainingQtyKg) * toNum(b.unitCostPerKg),
      0
    );
    weightedAvgCost = round4(totalVal / totalAvailable);
  } else {
    const latestPurchaseItem = await tx.purchaseItem.findFirst({
      where: { purchase: { isDeleted: false } },
      orderBy: { purchase: { purchaseDate: "desc" } },
    });
    weightedAvgCost = latestPurchaseItem ? toNum(latestPurchaseItem.unitCostPerKg) : 0;
  }

  let remainingToAllocate = targetQty;
  let totalCogs = 0;
  const allocations: Array<{
    purchaseItemId: string;
    quantityKg: number;
    unitCostPerKg: number;
    totalCost: number;
  }> = [];

  for (const batch of openBatches) {
    if (remainingToAllocate <= 0.0001) break;
    const avail = toNum(batch.remainingQtyKg);
    if (avail <= 0) continue;

    const take = round3(Math.min(avail, remainingToAllocate));
    const unitCost =
      options.costingMethod === "WEIGHTED_AVERAGE"
        ? weightedAvgCost
        : toNum(batch.unitCostPerKg);
    const lineCost = round2(take * unitCost);

    await tx.purchaseItem.update({
      where: { id: batch.id },
      data: { remainingQtyKg: round3(avail - take) },
    });

    if (options.saleItemId) {
      await tx.fifoAllocation.create({
        data: {
          saleItemId: options.saleItemId,
          purchaseItemId: batch.id,
          quantityKg: take,
          unitCostPerKg: unitCost,
          totalCost: lineCost,
        },
      });
    }

    allocations.push({
      purchaseItemId: batch.id,
      quantityKg: take,
      unitCostPerKg: unitCost,
      totalCost: lineCost,
    });

    totalCogs = round2(totalCogs + lineCost);
    remainingToAllocate = round3(remainingToAllocate - take);
  }

  // If inventory tracking is disabled and stock ran below 0, cost remaining at latest/weighted cost
  if (remainingToAllocate > 0.0001 && !options.inventoryTrackingEnabled) {
    totalCogs = round2(totalCogs + remainingToAllocate * weightedAvgCost);
  }

  const effectiveUnitCost = targetQty > 0 ? round4(totalCogs / targetQty) : 0;

  return {
    totalCogs,
    weightedUnitCost: effectiveUnitCost,
    allocations,
  };
}

export async function createPurchaseTx(
  input: {
    purchaseDate: Date;
    supplierId: string;
    totalQuantityKg: number;
    ratePerKg: number;
    additionalCharges?: number;
    amountPaid?: number;
    paymentMethod?: "CASH" | "UPI" | "BANK";
    notes?: string | null;
    itemName?: string;
    clientTxId?: string | null;
  },
  userId: string
) {
  if (input.clientTxId) {
    const existing = await prisma.purchase.findUnique({
      where: { clientTxId: input.clientTxId },
      include: { supplier: true, items: true },
    });
    if (existing) return existing;
  }

  const qty = round3(input.totalQuantityKg);
  const rate = round2(input.ratePerKg);
  const addCharges = round2(input.additionalCharges ?? 0);
  if (qty <= 0) throw new Error("Quantity (KG) must be greater than 0.");
  if (rate <= 0) throw new Error("Rate per KG must be greater than 0.");
  if (addCharges < 0) throw new Error("Additional charges cannot be negative.");

  const baseAmount = round2(qty * rate);
  const totalAmount = round2(baseAmount + addCharges);
  const paid = round2(input.amountPaid ?? 0);
  if (paid < 0) throw new Error("Amount paid cannot be negative.");
  if (paid > totalAmount + 0.01) {
    throw new Error("Amount paid cannot exceed total purchase amount.");
  }

  const balanceAmount = round2(Math.max(0, totalAmount - paid));
  const paymentStatus = computePaymentStatus(totalAmount, paid);
  const unitCostPerKg = round4(totalAmount / qty);
  const invoiceNo = generateDocNo("PUR");

  return prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.create({
      data: {
        invoiceNo,
        purchaseDate: input.purchaseDate,
        supplierId: input.supplierId,
        totalQuantityKg: qty,
        ratePerKg: rate,
        baseAmount,
        additionalCharges: addCharges,
        totalAmount,
        amountPaid: paid,
        balanceAmount,
        paymentStatus,
        notes: input.notes || null,
        clientTxId: input.clientTxId || null,
        createdById: userId,
        items: {
          create: {
            itemName: input.itemName || "Live Broiler Chicken",
            quantityKg: qty,
            ratePerKg: rate,
            amount: baseAmount,
            remainingQtyKg: qty,
            unitCostPerKg,
          },
        },
      },
      include: { supplier: true, items: true },
    });

    const item = purchase.items[0];
    await tx.inventoryTransaction.create({
      data: {
        txDate: input.purchaseDate,
        txType: "PURCHASE_IN",
        quantityKg: qty,
        unitCostPerKg,
        totalCost: totalAmount,
        referenceType: "PURCHASE",
        referenceId: purchase.id,
        purchaseItemId: item.id,
        notes: `Purchase ${invoiceNo} from ${purchase.supplier.name}`,
        createdById: userId,
      },
    });

    if (paid > 0) {
      await tx.payment.create({
        data: {
          paymentNo: generateDocNo("PAY"),
          paymentDate: input.purchaseDate,
          direction: "PAYMENT_TO_SUPPLIER",
          amount: paid,
          paymentMethod: input.paymentMethod || "CASH",
          supplierId: input.supplierId,
          purchaseId: purchase.id,
          notes: `Payment on purchase ${invoiceNo}`,
          createdById: userId,
        },
      });
    }

    await writeAuditLog(tx, {
      userId,
      action: "CREATE",
      entityType: "PURCHASE",
      entityId: purchase.id,
      summary: `Created purchase ${invoiceNo}: ${qty} KG @ ₹${rate} (Total ₹${totalAmount})`,
      afterData: {
        invoiceNo,
        supplierId: input.supplierId,
        totalQuantityKg: qty,
        ratePerKg: rate,
        totalAmount,
        amountPaid: paid,
      },
    });

    return purchase;
  });
}

export async function createSaleTx(
  input: {
    saleDate: Date;
    outletId: string;
    totalQuantityKg: number;
    ratePerKg: number;
    discountAmount?: number;
    amountReceived?: number;
    paymentMethod?: "CASH" | "UPI" | "BANK";
    notes?: string | null;
    itemName?: string;
    clientTxId?: string | null;
  },
  userId: string
) {
  if (input.clientTxId) {
    const existing = await prisma.sale.findUnique({
      where: { clientTxId: input.clientTxId },
      include: { outlet: true, items: true },
    });
    if (existing) return existing;
  }

  const qty = round3(input.totalQuantityKg);
  const rate = round2(input.ratePerKg);
  const discount = round2(input.discountAmount ?? 0);
  if (qty <= 0) throw new Error("Quantity (KG) must be greater than 0.");
  if (rate <= 0) throw new Error("Selling rate per KG must be greater than 0.");
  if (discount < 0) throw new Error("Discount cannot be negative.");

  const subtotalAmount = round2(qty * rate);
  if (discount > subtotalAmount) {
    throw new Error("Discount cannot exceed subtotal amount.");
  }
  const finalAmount = round2(subtotalAmount - discount);
  const received = round2(input.amountReceived ?? 0);
  if (received < 0) throw new Error("Amount received cannot be negative.");
  if (received > finalAmount + 0.01) {
    throw new Error("Amount received cannot exceed final sale amount.");
  }

  const balanceAmount = round2(Math.max(0, finalAmount - received));
  const paymentStatus = computePaymentStatus(finalAmount, received);
  const invoiceNo = generateDocNo("SAL");

  return prisma.$transaction(async (tx) => {
    const settings = await getSystemSettings(tx);

    const sale = await tx.sale.create({
      data: {
        invoiceNo,
        saleDate: input.saleDate,
        outletId: input.outletId,
        totalQuantityKg: qty,
        ratePerKg: rate,
        subtotalAmount,
        discountAmount: discount,
        finalAmount,
        amountReceived: received,
        balanceAmount,
        paymentStatus,
        notes: input.notes || null,
        clientTxId: input.clientTxId || null,
        createdById: userId,
        items: {
          create: {
            itemName: input.itemName || "Chicken",
            quantityKg: qty,
            ratePerKg: rate,
            amount: subtotalAmount,
            cogsAmount: 0,
          },
        },
      },
      include: { outlet: true, items: true },
    });

    const saleItem = sale.items[0];
    const allocationResult = await allocateStockCost(tx, qty, {
      saleItemId: saleItem.id,
      costingMethod: settings.costingMethod,
      inventoryTrackingEnabled: settings.inventoryTrackingEnabled,
    });

    const cogsAmount = round2(allocationResult.totalCogs);
    const grossProfit = round2(finalAmount - cogsAmount);

    await tx.saleItem.update({
      where: { id: saleItem.id },
      data: { cogsAmount },
    });

    const updatedSale = await tx.sale.update({
      where: { id: sale.id },
      data: { cogsAmount, grossProfit },
      include: { outlet: true, items: true },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: input.saleDate,
        txType: "SALE_OUT",
        quantityKg: qty,
        unitCostPerKg: allocationResult.weightedUnitCost,
        totalCost: cogsAmount,
        referenceType: "SALE",
        referenceId: sale.id,
        notes: `Sale ${invoiceNo} to ${sale.outlet.name}`,
        createdById: userId,
      },
    });

    if (received > 0) {
      await tx.payment.create({
        data: {
          paymentNo: generateDocNo("RCP"),
          paymentDate: input.saleDate,
          direction: "RECEIPT_FROM_OUTLET",
          amount: received,
          paymentMethod: input.paymentMethod || "CASH",
          outletId: input.outletId,
          saleId: sale.id,
          notes: `Receipt on sale ${invoiceNo}`,
          createdById: userId,
        },
      });
    }

    await writeAuditLog(tx, {
      userId,
      action: "CREATE",
      entityType: "SALE",
      entityId: sale.id,
      summary: `Created sale ${invoiceNo}: ${qty} KG @ ₹${rate} (Final ₹${finalAmount}, COGS ₹${cogsAmount})`,
      afterData: {
        invoiceNo,
        outletId: input.outletId,
        totalQuantityKg: qty,
        finalAmount,
        cogsAmount,
        grossProfit,
      },
    });

    return updatedSale;
  });
}

export async function deleteSaleTx(saleId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({
      where: { id: saleId },
      include: {
        outlet: true,
        items: { include: { allocations: true } },
      },
    });
    if (!sale || sale.isDeleted) {
      throw new Error("Sale record not found.");
    }

    // Restore FIFO batches
    for (const item of sale.items) {
      for (const alloc of item.allocations) {
        const pi = await tx.purchaseItem.findUnique({ where: { id: alloc.purchaseItemId } });
        if (pi) {
          await tx.purchaseItem.update({
            where: { id: pi.id },
            data: {
              remainingQtyKg: round3(toNum(pi.remainingQtyKg) + toNum(alloc.quantityKg)),
            },
          });
        }
      }
    }

    await tx.sale.update({
      where: { id: saleId },
      data: { isDeleted: true },
    });

    await tx.payment.updateMany({
      where: { saleId },
      data: { isDeleted: true },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: new Date(),
        txType: "REVERSAL",
        quantityKg: sale.totalQuantityKg,
        unitCostPerKg:
          toNum(sale.totalQuantityKg) > 0
            ? round4(toNum(sale.cogsAmount) / toNum(sale.totalQuantityKg))
            : 0,
        totalCost: sale.cogsAmount,
        referenceType: "SALE_DELETE",
        referenceId: sale.id,
        notes: `Reversed deleted sale ${sale.invoiceNo}`,
        createdById: userId,
      },
    });

    await writeAuditLog(tx, {
      userId,
      action: "DELETE",
      entityType: "SALE",
      entityId: sale.id,
      summary: `Deleted sale ${sale.invoiceNo} (${sale.outlet.name}, ₹${toNum(sale.finalAmount)})`,
      beforeData: {
        invoiceNo: sale.invoiceNo,
        finalAmount: toNum(sale.finalAmount),
        totalQuantityKg: toNum(sale.totalQuantityKg),
      },
    });

    return { deleted: true };
  });
}

export async function updateSaleTx(
  saleId: string,
  input: {
    saleDate: Date;
    outletId: string;
    totalQuantityKg: number;
    ratePerKg: number;
    discountAmount?: number;
    notes?: string | null;
  },
  userId: string
) {
  const qty = round3(input.totalQuantityKg);
  const rate = round2(input.ratePerKg);
  const discount = round2(input.discountAmount ?? 0);
  if (qty <= 0) throw new Error("Quantity (KG) must be greater than 0.");
  if (rate <= 0) throw new Error("Rate per KG must be greater than 0.");
  if (discount < 0) throw new Error("Discount cannot be negative.");

  const subtotalAmount = round2(qty * rate);
  if (discount > subtotalAmount) throw new Error("Discount cannot exceed subtotal.");
  const finalAmount = round2(subtotalAmount - discount);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.sale.findUnique({
      where: { id: saleId },
      include: { items: { include: { allocations: true } }, outlet: true },
    });
    if (!existing || existing.isDeleted) throw new Error("Sale record not found.");

    // Restore previous FIFO allocations first
    for (const item of existing.items) {
      for (const alloc of item.allocations) {
        const pi = await tx.purchaseItem.findUnique({ where: { id: alloc.purchaseItemId } });
        if (pi) {
          await tx.purchaseItem.update({
            where: { id: pi.id },
            data: { remainingQtyKg: round3(toNum(pi.remainingQtyKg) + toNum(alloc.quantityKg)) },
          });
        }
      }
      await tx.fifoAllocation.deleteMany({ where: { saleItemId: item.id } });
    }

    const settings = await getSystemSettings(tx);
    const saleItem = existing.items[0];
    const allocationResult = await allocateStockCost(tx, qty, {
      saleItemId: saleItem?.id,
      costingMethod: settings.costingMethod,
      inventoryTrackingEnabled: settings.inventoryTrackingEnabled,
    });

    const cogsAmount = round2(allocationResult.totalCogs);
    const grossProfit = round2(finalAmount - cogsAmount);
    const received = round2(toNum(existing.amountReceived));
    const cappedReceived = Math.min(received, finalAmount);
    const balanceAmount = round2(Math.max(0, finalAmount - cappedReceived));
    const paymentStatus = computePaymentStatus(finalAmount, cappedReceived);

    if (saleItem) {
      await tx.saleItem.update({
        where: { id: saleItem.id },
        data: {
          quantityKg: qty,
          ratePerKg: rate,
          amount: subtotalAmount,
          cogsAmount,
        },
      });
    }

    const updated = await tx.sale.update({
      where: { id: saleId },
      data: {
        saleDate: input.saleDate,
        outletId: input.outletId,
        totalQuantityKg: qty,
        ratePerKg: rate,
        subtotalAmount,
        discountAmount: discount,
        finalAmount,
        amountReceived: cappedReceived,
        balanceAmount,
        paymentStatus,
        cogsAmount,
        grossProfit,
        notes: input.notes ?? existing.notes,
      },
      include: { outlet: true, items: true },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: input.saleDate,
        txType: "REVERSAL",
        quantityKg: qty,
        unitCostPerKg: allocationResult.weightedUnitCost,
        totalCost: cogsAmount,
        referenceType: "SALE_EDIT",
        referenceId: saleId,
        notes: `Adjusted sale ${existing.invoiceNo} on edit`,
        createdById: userId,
      },
    });

    await writeAuditLog(tx, {
      userId,
      action: "UPDATE",
      entityType: "SALE",
      entityId: saleId,
      summary: `Edited sale ${existing.invoiceNo}: ${qty} KG @ ₹${rate} (Final ₹${finalAmount})`,
      beforeData: {
        totalQuantityKg: toNum(existing.totalQuantityKg),
        ratePerKg: toNum(existing.ratePerKg),
        finalAmount: toNum(existing.finalAmount),
      },
      afterData: {
        totalQuantityKg: qty,
        ratePerKg: rate,
        finalAmount,
        cogsAmount,
      },
    });

    return updated;
  });
}

export async function deletePurchaseTx(purchaseId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        supplier: true,
        items: {
          include: {
            allocations: {
              include: { saleItem: { include: { sale: true } } },
            },
          },
        },
      },
    });
    if (!purchase || purchase.isDeleted) {
      throw new Error("Purchase record not found.");
    }

    const activeAllocs = purchase.items.flatMap((it) =>
      it.allocations.filter((a) => !a.saleItem.sale.isDeleted)
    );
    if (activeAllocs.length > 0) {
      const invoices = Array.from(
        new Set(activeAllocs.map((a) => a.saleItem.sale.invoiceNo))
      ).join(", ");
      throw new Error(
        `Cannot delete purchase ${purchase.invoiceNo} because stock from this batch was already sold in: ${invoices}.`
      );
    }

    for (const item of purchase.items) {
      await tx.purchaseItem.update({
        where: { id: item.id },
        data: { remainingQtyKg: 0 },
      });
    }

    await tx.purchase.update({
      where: { id: purchaseId },
      data: { isDeleted: true },
    });

    await tx.payment.updateMany({
      where: { purchaseId },
      data: { isDeleted: true },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: new Date(),
        txType: "REVERSAL",
        quantityKg: purchase.totalQuantityKg,
        unitCostPerKg:
          toNum(purchase.totalQuantityKg) > 0
            ? round4(toNum(purchase.totalAmount) / toNum(purchase.totalQuantityKg))
            : 0,
        totalCost: purchase.totalAmount,
        referenceType: "PURCHASE_DELETE",
        referenceId: purchase.id,
        notes: `Reversed deleted purchase ${purchase.invoiceNo}`,
        createdById: userId,
      },
    });

    await writeAuditLog(tx, {
      userId,
      action: "DELETE",
      entityType: "PURCHASE",
      entityId: purchase.id,
      summary: `Deleted purchase ${purchase.invoiceNo} (${purchase.supplier.name}, ₹${toNum(purchase.totalAmount)})`,
      beforeData: {
        invoiceNo: purchase.invoiceNo,
        totalAmount: toNum(purchase.totalAmount),
        totalQuantityKg: toNum(purchase.totalQuantityKg),
      },
    });

    return { deleted: true };
  });
}

export async function updatePurchaseTx(
  purchaseId: string,
  input: {
    purchaseDate: Date;
    supplierId: string;
    totalQuantityKg: number;
    ratePerKg: number;
    additionalCharges?: number;
    notes?: string | null;
  },
  userId: string
) {
  const qty = round3(input.totalQuantityKg);
  const rate = round2(input.ratePerKg);
  const addCharges = round2(input.additionalCharges ?? 0);
  if (qty <= 0) throw new Error("Quantity (KG) must be greater than 0.");
  if (rate <= 0) throw new Error("Rate per KG must be greater than 0.");
  if (addCharges < 0) throw new Error("Additional charges cannot be negative.");

  const baseAmount = round2(qty * rate);
  const totalAmount = round2(baseAmount + addCharges);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { items: true, supplier: true },
    });
    if (!existing || existing.isDeleted) {
      throw new Error("Purchase record not found.");
    }

    const item = existing.items[0];
    const consumedKg = item
      ? round3(toNum(item.quantityKg) - toNum(item.remainingQtyKg))
      : 0;
    if (qty < consumedKg - 0.001) {
      throw new Error(
        `Cannot reduce quantity below ${consumedKg} KG because ${consumedKg} KG has already been consumed.`
      );
    }

    const newRemaining = round3(qty - consumedKg);
    const unitCostPerKg = round4(totalAmount / qty);
    const paid = round2(toNum(existing.amountPaid));
    const cappedPaid = Math.min(paid, totalAmount);
    const balanceAmount = round2(Math.max(0, totalAmount - cappedPaid));
    const paymentStatus = computePaymentStatus(totalAmount, cappedPaid);

    if (item) {
      await tx.purchaseItem.update({
        where: { id: item.id },
        data: {
          quantityKg: qty,
          ratePerKg: rate,
          amount: baseAmount,
          remainingQtyKg: newRemaining,
          unitCostPerKg,
        },
      });
    }

    const updated = await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        purchaseDate: input.purchaseDate,
        supplierId: input.supplierId,
        totalQuantityKg: qty,
        ratePerKg: rate,
        baseAmount,
        additionalCharges: addCharges,
        totalAmount,
        amountPaid: cappedPaid,
        balanceAmount,
        paymentStatus,
        notes: input.notes ?? existing.notes,
      },
      include: { supplier: true, items: true },
    });

    await writeAuditLog(tx, {
      userId,
      action: "UPDATE",
      entityType: "PURCHASE",
      entityId: purchaseId,
      summary: `Edited purchase ${existing.invoiceNo}: ${qty} KG @ ₹${rate} (Total ₹${totalAmount})`,
      beforeData: {
        totalQuantityKg: toNum(existing.totalQuantityKg),
        ratePerKg: toNum(existing.ratePerKg),
        totalAmount: toNum(existing.totalAmount),
      },
      afterData: {
        totalQuantityKg: qty,
        ratePerKg: rate,
        totalAmount,
      },
    });

    return updated;
  });
}

export async function recordPaymentTx(
  input: {
    paymentDate: Date;
    direction: "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER";
    amount: number;
    paymentMethod: "CASH" | "UPI" | "BANK";
    outletId?: string | null;
    supplierId?: string | null;
    saleId?: string | null;
    purchaseId?: string | null;
    referenceNo?: string | null;
    notes?: string | null;
    clientTxId?: string | null;
  },
  userId: string
) {
  if (input.clientTxId) {
    const existing = await prisma.payment.findUnique({ where: { clientTxId: input.clientTxId } });
    if (existing) return existing;
  }

  const amt = round2(input.amount);
  if (amt <= 0) throw new Error("Payment amount must be greater than 0.");

  return prisma.$transaction(async (tx) => {
    const paymentNo = generateDocNo(
      input.direction === "RECEIPT_FROM_OUTLET" ? "RCP" : "PAY"
    );

    // Allocate payment against specific sale/purchase or oldest open invoices for that party
    let remainingToApply = amt;

    if (input.direction === "RECEIPT_FROM_OUTLET") {
      if (input.saleId) {
        const sale = await tx.sale.findUnique({ where: { id: input.saleId } });
        if (sale && !sale.isDeleted) {
          const applied = round2(Math.min(remainingToApply, toNum(sale.balanceAmount)));
          const newRec = round2(toNum(sale.amountReceived) + applied);
          const newBal = round2(Math.max(0, toNum(sale.finalAmount) - newRec));
          await tx.sale.update({
            where: { id: sale.id },
            data: {
              amountReceived: newRec,
              balanceAmount: newBal,
              paymentStatus: computePaymentStatus(toNum(sale.finalAmount), newRec),
            },
          });
          remainingToApply = round2(remainingToApply - applied);
        }
      } else if (input.outletId) {
        const openSales = await tx.sale.findMany({
          where: {
            outletId: input.outletId,
            isDeleted: false,
            balanceAmount: { gt: 0 },
          },
          orderBy: { saleDate: "asc" },
        });
        for (const s of openSales) {
          if (remainingToApply <= 0.001) break;
          const bal = toNum(s.balanceAmount);
          const applied = round2(Math.min(remainingToApply, bal));
          const newRec = round2(toNum(s.amountReceived) + applied);
          const newBal = round2(Math.max(0, toNum(s.finalAmount) - newRec));
          await tx.sale.update({
            where: { id: s.id },
            data: {
              amountReceived: newRec,
              balanceAmount: newBal,
              paymentStatus: computePaymentStatus(toNum(s.finalAmount), newRec),
            },
          });
          remainingToApply = round2(remainingToApply - applied);
        }
        if (remainingToApply > 0.001) {
          const outlet = await tx.outlet.findUnique({ where: { id: input.outletId } });
          if (outlet && toNum(outlet.openingBalance) > 0) {
            const oldBal = toNum(outlet.openingBalance);
            const appliedToOld = round2(Math.min(remainingToApply, oldBal));
            await tx.outlet.update({
              where: { id: outlet.id },
              data: { openingBalance: round2(Math.max(0, oldBal - appliedToOld)) },
            });
            remainingToApply = round2(remainingToApply - appliedToOld);
          }
        }
      }
    } else {
      if (input.purchaseId) {
        const pur = await tx.purchase.findUnique({ where: { id: input.purchaseId } });
        if (pur && !pur.isDeleted) {
          const applied = round2(Math.min(remainingToApply, toNum(pur.balanceAmount)));
          const newPaid = round2(toNum(pur.amountPaid) + applied);
          const newBal = round2(Math.max(0, toNum(pur.totalAmount) - newPaid));
          await tx.purchase.update({
            where: { id: pur.id },
            data: {
              amountPaid: newPaid,
              balanceAmount: newBal,
              paymentStatus: computePaymentStatus(toNum(pur.totalAmount), newPaid),
            },
          });
          remainingToApply = round2(remainingToApply - applied);
        }
      } else if (input.supplierId) {
        const openPurchases = await tx.purchase.findMany({
          where: {
            supplierId: input.supplierId,
            isDeleted: false,
            balanceAmount: { gt: 0 },
          },
          orderBy: { purchaseDate: "asc" },
        });
        for (const p of openPurchases) {
          if (remainingToApply <= 0.001) break;
          const bal = toNum(p.balanceAmount);
          const applied = round2(Math.min(remainingToApply, bal));
          const newPaid = round2(toNum(p.amountPaid) + applied);
          const newBal = round2(Math.max(0, toNum(p.totalAmount) - newPaid));
          await tx.purchase.update({
            where: { id: p.id },
            data: {
              amountPaid: newPaid,
              balanceAmount: newBal,
              paymentStatus: computePaymentStatus(toNum(p.totalAmount), newPaid),
            },
          });
          remainingToApply = round2(remainingToApply - applied);
        }
        if (remainingToApply > 0.001) {
          const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
          if (supplier && toNum(supplier.openingBalance) > 0) {
            const oldBal = toNum(supplier.openingBalance);
            const appliedToOld = round2(Math.min(remainingToApply, oldBal));
            await tx.supplier.update({
              where: { id: supplier.id },
              data: { openingBalance: round2(Math.max(0, oldBal - appliedToOld)) },
            });
            remainingToApply = round2(remainingToApply - appliedToOld);
          }
        }
      }
    }

    const payment = await tx.payment.create({
      data: {
        paymentNo,
        paymentDate: input.paymentDate,
        direction: input.direction,
        amount: amt,
        paymentMethod: input.paymentMethod,
        outletId: input.outletId || null,
        supplierId: input.supplierId || null,
        saleId: input.saleId || null,
        purchaseId: input.purchaseId || null,
        referenceNo: input.referenceNo || null,
        notes: input.notes || null,
        clientTxId: input.clientTxId || null,
        createdById: userId,
      },
      include: { outlet: true, supplier: true },
    });

    await writeAuditLog(tx, {
      userId,
      action: "CREATE",
      entityType: "PAYMENT",
      entityId: payment.id,
      summary: `Recorded ${input.direction === "RECEIPT_FROM_OUTLET" ? "receipt" : "payment"} ${paymentNo}: ₹${amt} via ${formatPaymentMethod(input.paymentMethod)}`,
      afterData: { paymentNo, direction: input.direction, amount: amt, paymentMethod: input.paymentMethod },
    });

    return payment;
  });
}

export async function recordWastageTx(
  input: {
    wastageDate: Date;
    quantityKg: number;
    reason: "DEAD_BIRD" | "WEIGHT_SHRINKAGE" | "DRESSING_LOSS" | "SPOILAGE" | "OTHER";
    notes?: string | null;
    clientTxId?: string | null;
  },
  userId: string
) {
  if (input.clientTxId) {
    const existing = await prisma.wastageRecord.findUnique({ where: { clientTxId: input.clientTxId } });
    if (existing) return existing;
  }

  const qty = round3(input.quantityKg);
  if (qty <= 0) throw new Error("Wastage quantity must be greater than 0.");

  return prisma.$transaction(async (tx) => {
    const settings = await getSystemSettings(tx);
    const alloc = await allocateStockCost(tx, qty, {
      costingMethod: settings.costingMethod,
      inventoryTrackingEnabled: settings.inventoryTrackingEnabled,
    });

    const record = await tx.wastageRecord.create({
      data: {
        wastageDate: input.wastageDate,
        quantityKg: qty,
        reason: input.reason,
        costValue: alloc.totalCogs,
        notes: input.notes || null,
        clientTxId: input.clientTxId || null,
        createdById: userId,
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: input.wastageDate,
        txType: "WASTAGE_OUT",
        quantityKg: qty,
        unitCostPerKg: alloc.weightedUnitCost,
        totalCost: alloc.totalCogs,
        referenceType: "WASTAGE",
        referenceId: record.id,
        notes: `Wastage (${input.reason}): ${input.notes || ""}`,
        createdById: userId,
      },
    });

    await writeAuditLog(tx, {
      userId,
      action: "CREATE",
      entityType: "WASTAGE",
      entityId: record.id,
      summary: `Recorded wastage: ${qty} KG (${input.reason}), value ₹${alloc.totalCogs}`,
      afterData: { quantityKg: qty, reason: input.reason, costValue: alloc.totalCogs },
    });

    return record;
  });
}

export async function recordStockAdjustmentTx(
  input: {
    adjustmentDate: Date;
    adjustmentType: "INCREASE" | "DECREASE";
    quantityKg: number;
    reason: string;
    unitCostPerKg?: number;
    notes?: string | null;
    clientTxId?: string | null;
  },
  userId: string
) {
  if (input.clientTxId) {
    const existing = await prisma.stockAdjustment.findUnique({
      where: { clientTxId: input.clientTxId },
    });
    if (existing) return existing;
  }

  const qty = round3(input.quantityKg);
  if (qty <= 0) throw new Error("Adjustment quantity must be greater than 0.");

  return prisma.$transaction(async (tx) => {
    const settings = await getSystemSettings(tx);
    let unitCost = round4(input.unitCostPerKg ?? 0);
    let totalCost = 0;

    if (input.adjustmentType === "DECREASE") {
      const alloc = await allocateStockCost(tx, qty, {
        costingMethod: settings.costingMethod,
        inventoryTrackingEnabled: settings.inventoryTrackingEnabled,
      });
      unitCost = alloc.weightedUnitCost;
      totalCost = alloc.totalCogs;
    } else {
      // INCREASE: add to latest active purchase batch so FIFO stock increases
      const latestItem = await tx.purchaseItem.findFirst({
        where: { purchase: { isDeleted: false } },
        orderBy: { purchase: { purchaseDate: "desc" } },
      });
      if (!latestItem) {
        throw new Error("Please record at least one purchase before adding a stock increase adjustment.");
      }
      if (unitCost <= 0) unitCost = toNum(latestItem.unitCostPerKg);
      totalCost = round2(qty * unitCost);
      await tx.purchaseItem.update({
        where: { id: latestItem.id },
        data: {
          remainingQtyKg: round3(toNum(latestItem.remainingQtyKg) + qty),
        },
      });
    }

    const adj = await tx.stockAdjustment.create({
      data: {
        adjustmentDate: input.adjustmentDate,
        adjustmentType: input.adjustmentType,
        quantityKg: qty,
        unitCostPerKg: unitCost,
        totalCost,
        reason: input.reason,
        notes: input.notes || null,
        clientTxId: input.clientTxId || null,
        createdById: userId,
      },
    });

    await tx.inventoryTransaction.create({
      data: {
        txDate: input.adjustmentDate,
        txType: input.adjustmentType === "INCREASE" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
        quantityKg: qty,
        unitCostPerKg: unitCost,
        totalCost,
        referenceType: "STOCK_ADJUSTMENT",
        referenceId: adj.id,
        notes: `${input.adjustmentType}: ${input.reason}`,
        createdById: userId,
      },
    });

    await writeAuditLog(tx, {
      userId,
      action: "CREATE",
      entityType: "STOCK_ADJUSTMENT",
      entityId: adj.id,
      summary: `Stock ${input.adjustmentType}: ${qty} KG (${input.reason})`,
      afterData: { adjustmentType: input.adjustmentType, quantityKg: qty, totalCost },
    });

    return adj;
  });
}

export interface ProfitAndLossSummary {
  startDate: string;
  endDate: string;
  purchaseCost: number;
  purchaseKg: number;
  salesRevenue: number;
  salesSubtotal: number;
  salesDiscounts: number;
  salesKg: number;
  cogs: number;
  wastageCost: number;
  wastageKg: number;
  grossProfit: number;
  grossMarginPct: number;
  transportExpenses: number;
  operatingExpenses: number;
  totalExpenses: number;
  netProfit: number;
  netMarginPct: number;
  cashCollectedFromSales: number;
  pendingCustomerPaymentsInPeriod: number;
  totalPaymentsReceivedInPeriod: number;
  totalPaymentsToSuppliersInPeriod: number;
  expenseBreakdown: Array<{
    categoryId: string;
    categoryName: string;
    categoryNameMl: string | null;
    group: "TRANSPORT" | "OPERATING";
    amount: number;
  }>;
}

export async function calculateProfitAndLoss(
  start: Date,
  end: Date,
  outletId?: string | null
): Promise<ProfitAndLossSummary> {
  const [purchasesAgg, salesAgg, expenses, wastageAgg, paymentsReceivedAgg, paymentsPaidAgg] =
    await Promise.all([
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: start, lte: end } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: {
          isDeleted: false,
          saleDate: { gte: start, lte: end },
          ...(outletId ? { outletId } : {}),
        },
        _sum: {
          finalAmount: true,
          subtotalAmount: true,
          discountAmount: true,
          totalQuantityKg: true,
          cogsAmount: true,
          amountReceived: true,
          balanceAmount: true,
        },
      }),
      prisma.expense.findMany({
        where: {
          isDeleted: false,
          expenseDate: { gte: start, lte: end },
          ...(outletId ? { outletId } : {}),
        },
        include: { category: true },
      }),
      prisma.wastageRecord.aggregate({
        where: { wastageDate: { gte: start, lte: end } },
        _sum: { costValue: true, quantityKg: true },
      }),
      prisma.payment.aggregate({
        where: {
          isDeleted: false,
          direction: "RECEIPT_FROM_OUTLET",
          paymentDate: { gte: start, lte: end },
          ...(outletId ? { outletId } : {}),
        },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: {
          isDeleted: false,
          direction: "PAYMENT_TO_SUPPLIER",
          paymentDate: { gte: start, lte: end },
        },
        _sum: { amount: true },
      }),
    ]);

  const purchaseCost = round2(purchasesAgg._sum.totalAmount);
  const purchaseKg = round3(purchasesAgg._sum.totalQuantityKg);

  const salesRevenue = round2(salesAgg._sum.finalAmount);
  const salesSubtotal = round2(salesAgg._sum.subtotalAmount);
  const salesDiscounts = round2(salesAgg._sum.discountAmount);
  const salesKg = round3(salesAgg._sum.totalQuantityKg);
  const cogs = round2(salesAgg._sum.cogsAmount);

  const wastageCost = outletId ? 0 : round2(wastageAgg._sum.costValue);
  const wastageKg = outletId ? 0 : round3(wastageAgg._sum.quantityKg);

  const grossProfit = round2(salesRevenue - cogs);
  const grossMarginPct = salesRevenue > 0 ? round2((grossProfit / salesRevenue) * 100) : 0;

  let transportExpenses = 0;
  let operatingExpenses = 0;
  const catMap = new Map<
    string,
    {
      categoryId: string;
      categoryName: string;
      categoryNameMl: string | null;
      group: "TRANSPORT" | "OPERATING";
      amount: number;
    }
  >();

  for (const exp of expenses) {
    const amt = toNum(exp.amount);
    if (exp.category.group === "TRANSPORT") {
      transportExpenses = round2(transportExpenses + amt);
    } else {
      operatingExpenses = round2(operatingExpenses + amt);
    }
    const existing = catMap.get(exp.categoryId);
    if (existing) {
      existing.amount = round2(existing.amount + amt);
    } else {
      catMap.set(exp.categoryId, {
        categoryId: exp.categoryId,
        categoryName: exp.category.name,
        categoryNameMl: exp.category.nameMl,
        group: exp.category.group,
        amount: round2(amt),
      });
    }
  }

  const totalExpenses = round2(transportExpenses + operatingExpenses);
  // Core formula from prompt:
  // Gross Profit = Sales Revenue - Cost of Goods Sold
  // Net Profit = Gross Profit - Transportation Expenses - Other Operating Expenses
  const netProfit = round2(grossProfit - transportExpenses - operatingExpenses);
  const netMarginPct = salesRevenue > 0 ? round2((netProfit / salesRevenue) * 100) : 0;

  return {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    purchaseCost,
    purchaseKg,
    salesRevenue,
    salesSubtotal,
    salesDiscounts,
    salesKg,
    cogs,
    wastageCost,
    wastageKg,
    grossProfit,
    grossMarginPct,
    transportExpenses,
    operatingExpenses,
    totalExpenses,
    netProfit,
    netMarginPct,
    cashCollectedFromSales: round2(salesAgg._sum.amountReceived),
    pendingCustomerPaymentsInPeriod: round2(salesAgg._sum.balanceAmount),
    totalPaymentsReceivedInPeriod: round2(paymentsReceivedAgg._sum.amount),
    totalPaymentsToSuppliersInPeriod: round2(paymentsPaidAgg._sum.amount),
    expenseBreakdown: Array.from(catMap.values()).sort((a, b) => b.amount - a.amount),
  };
}

export interface CashGpayTally {
  received: MethodBreakdown;
  paidToSuppliers: MethodBreakdown;
  expenses: MethodBreakdown;
  net: MethodBreakdown;
}

export async function getCashGpayTally(
  range?: { start: Date; end: Date },
  client: Tx | typeof prisma = prisma
): Promise<CashGpayTally> {
  const dateFilter = range ? { gte: range.start, lte: range.end } : undefined;

  const [receipts, supplierPayments, expenses] = await Promise.all([
    client.payment.findMany({
      where: {
        isDeleted: false,
        direction: "RECEIPT_FROM_OUTLET",
        ...(dateFilter ? { paymentDate: dateFilter } : {}),
      },
      select: { amount: true, paymentMethod: true },
    }),
    client.payment.findMany({
      where: {
        isDeleted: false,
        direction: "PAYMENT_TO_SUPPLIER",
        ...(dateFilter ? { paymentDate: dateFilter } : {}),
      },
      select: { amount: true, paymentMethod: true },
    }),
    client.expense.findMany({
      where: {
        isDeleted: false,
        ...(dateFilter ? { expenseDate: dateFilter } : {}),
      },
      select: { amount: true, paymentMethod: true },
    }),
  ]);

  const received = sumByPaymentMethod(receipts);
  const paidToSuppliers = sumByPaymentMethod(supplierPayments);
  const exp = sumByPaymentMethod(expenses);

  const netCash = round2(received.cash - paidToSuppliers.cash - exp.cash);
  const netGpay = round2(received.gpay - paidToSuppliers.gpay - exp.gpay);
  const netBank = round2(received.bank - paidToSuppliers.bank - exp.bank);

  return {
    received,
    paidToSuppliers,
    expenses: exp,
    net: {
      cash: netCash,
      gpay: netGpay,
      bank: netBank,
      total: round2(netCash + netGpay + netBank),
    },
  };
}
