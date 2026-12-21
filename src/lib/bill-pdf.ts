"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatDateDisplay,
  formatINR,
  formatKg,
  formatPaymentMethod,
  numberToWordsINR,
  round2,
} from "@/lib/utils";

export interface ReceiptData {
  id: string;
  paymentNo: string;
  paymentDate: string;
  direction: "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER";
  amount: number;
  paymentMethod: string;
  referenceNo: string | null;
  notes: string | null;
  createdByName: string;
  createdAt: string;
  party: {
    type: "SUPPLIER" | "OUTLET";
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    gstNumber: string | null;
  } | null;
  linkedInvoice: {
    type: "PURCHASE" | "SALE";
    invoiceNo: string;
    date: string;
    quantityKg: number;
    ratePerKg: number;
    totalAmount: number;
    balanceAmount: number;
  } | null;
  balances: {
    openingBalance: number;
    previousBalance: number;
    amountPaid: number;
    balanceAfter: number;
    currentBalance: number;
  };
  business: {
    name: string;
    subtitle: string;
    phone: string;
    address: string;
  };
}

export interface SaleBillData {
  id: string;
  invoiceNo: string;
  saleDate: string;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  totalQuantityKg: number;
  ratePerKg: number;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  amountReceived: number;
  balanceAmount: number;
  previousBalance: number;
  runningBalance: number;
  primaryPaymentMethod: string | null;
  notes: string | null;
  createdByName: string;
  createdAt: string;
  outlet: {
    id: string;
    name: string;
    type: string;
    contactPerson: string | null;
    phone: string | null;
    address: string | null;
  } | null;
  items: Array<{
    id: string;
    itemName: string;
    quantityKg: number;
    ratePerKg: number;
    amount: number;
  }>;
  payments: Array<{
    id: string;
    paymentNo: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string | null;
  }>;
  business: {
    name: string;
    subtitle: string;
    phone: string;
    address: string;
  };
}

export interface PurchaseBillData {
  id: string;
  invoiceNo: string;
  purchaseDate: string;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  totalQuantityKg: number;
  ratePerKg: number;
  baseAmount: number;
  additionalCharges: number;
  totalAmount: number;
  amountPaid: number;
  balanceAmount: number;
  previousBalance: number;
  runningBalance: number;
  primaryPaymentMethod: string | null;
  notes: string | null;
  createdByName: string;
  createdAt: string;
  supplier: {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    gstNumber: string | null;
  } | null;
  items: Array<{
    id: string;
    itemName: string;
    quantityKg: number;
    ratePerKg: number;
    amount: number;
  }>;
  payments: Array<{
    id: string;
    paymentNo: string;
    paymentDate: string;
    amount: number;
    paymentMethod: string;
    referenceNo: string | null;
  }>;
  business: {
    name: string;
    subtitle: string;
    phone: string;
    address: string;
  };
}

function pdfINR(amount: number): string {
  const val = round2(amount);
  return `Rs. ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val)}`;
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function sanitizeFilename(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "-");
}

export function getPaymentModeLabel(method: string | null): string {
  if (!method) return "Credit";
  if (method === "MIXED") return "Cash + GPay";
  return formatPaymentMethod(method);
}

function drawA5Header(
  doc: jsPDF,
  business: { name: string; subtitle: string; phone: string; address: string },
  rgb: [number, number, number]
): number {
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);
  doc.rect(0, 0, pageW, 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(business.name, 10, 10);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(business.subtitle, 10, 15);
  doc.text(`${business.address} | Ph: ${business.phone}`, 10, 20);
  return pageW;
}

function drawSignaturesAndFooter(
  doc: jsPDF,
  startY: number,
  leftSigLabel: string,
  businessName: string,
  recordedBy: string
): void {
  const pageW = doc.internal.pageSize.getWidth();
  const sigY = Math.max(startY + 14, 165);
  doc.setDrawColor(100, 116, 139);
  doc.line(12, sigY, 55, sigY);
  doc.line(pageW - 55, sigY, pageW - 12, sigY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(leftSigLabel, 33.5, sigY + 4.5, { align: "center" });
  doc.text(`Authorized Signatory (${businessName})`, pageW - 33.5, sigY + 4.5, {
    align: "center",
  });

  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Recorded by: ${recordedBy} | Thank you for your business!`,
    pageW / 2,
    doc.internal.pageSize.getHeight() - 8,
    { align: "center" }
  );
}

function buildPaymentReceiptPdf(receipt: ReceiptData): { doc: jsPDF; filename: string } {
  const isSupplier = receipt.direction === "PAYMENT_TO_SUPPLIER";
  const methodLabel = formatPaymentMethod(receipt.paymentMethod);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
  const pageW = drawA5Header(
    doc,
    receipt.business,
    isSupplier ? [180, 83, 9] : [4, 120, 87]
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(
    isSupplier ? "PAYMENT RECEIPT (SUPPLIER)" : "PAYMENT RECEIPT (CUSTOMER)",
    pageW / 2,
    32,
    { align: "center" }
  );

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Receipt No: ${receipt.paymentNo}`, 10, 40);
  doc.text(`Date: ${formatDateDisplay(receipt.paymentDate)}`, pageW - 10, 40, { align: "right" });

  doc.setDrawColor(203, 213, 225);
  doc.line(10, 43, pageW - 10, 43);

  doc.setFont("helvetica", "bold");
  doc.text(isSupplier ? "Paid To (Supplier):" : "Received From (Customer / Shop):", 10, 49);
  doc.setFontSize(10.5);
  doc.text(receipt.party?.name || "-", 10, 55);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  let y = 60;
  if (receipt.party?.phone) {
    doc.text(`Phone: ${receipt.party.phone}`, 10, y);
    y += 4.5;
  }
  if (receipt.party?.address) {
    doc.text(`Address: ${receipt.party.address}`, 10, y);
    y += 4.5;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(pageW - 56, 46, 46, 17, 2, 2, "FD");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text("PAYMENT MODE", pageW - 33, 51.5, { align: "center" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(methodLabel.toUpperCase(), pageW - 33, 57.5, { align: "center" });
  if (receipt.referenceNo) {
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    doc.text(`Ref: ${receipt.referenceNo}`, pageW - 33, 61.5, { align: "center" });
  }

  y = Math.max(y + 4, 68);

  const tableBody: Array<[string, string]> = [];
  if (receipt.linkedInvoice) {
    tableBody.push([
      `Against Bill (${receipt.linkedInvoice.invoiceNo})`,
      `${formatKg(receipt.linkedInvoice.quantityKg)} | ${pdfINR(receipt.linkedInvoice.totalAmount)}`,
    ]);
  }
  tableBody.push(["Previous / Old Balance", pdfINR(receipt.balances.previousBalance)]);
  tableBody.push([
    isSupplier ? `Amount Paid (${methodLabel})` : `Amount Received (${methodLabel})`,
    pdfINR(receipt.amount),
  ]);
  tableBody.push(["Remaining / Closing Balance", pdfINR(receipt.balances.balanceAfter)]);

  autoTable(doc, {
    startY: y,
    head: [["Particulars", "Amount"]],
    body: tableBody,
    theme: "grid",
    headStyles: {
      fillColor: isSupplier ? [30, 41, 59] : [6, 95, 70],
      textColor: 255,
      fontSize: 9,
    },
    bodyStyles: { fontSize: 9, cellPadding: 3 },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    didParseCell: (data) => {
      if (data.section === "body" && data.row.index === tableBody.length - 2) {
        data.cell.styles.fillColor = isSupplier ? [254, 243, 199] : [209, 250, 229];
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fontSize = 10;
      }
      if (data.section === "body" && data.row.index === tableBody.length - 1) {
        data.cell.styles.textColor =
          receipt.balances.balanceAfter > 0 ? [185, 28, 28] : [6, 95, 70];
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: 10, right: 10 },
  });

  const afterTableY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 36) + 6;

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "italic");
  doc.text(`In Words: ${numberToWordsINR(receipt.amount)}`, 10, afterTableY, {
    maxWidth: pageW - 20,
  });

  let noteY = afterTableY + 8;
  if (receipt.notes) {
    doc.setFont("helvetica", "normal");
    doc.text(`Notes: ${receipt.notes}`, 10, noteY, { maxWidth: pageW - 20 });
    noteY += 8;
  }

  drawSignaturesAndFooter(
    doc,
    noteY,
    isSupplier ? "Supplier's Signature" : "Customer's Signature",
    receipt.business.name,
    receipt.createdByName
  );

  const filename = `${receipt.paymentNo}-${sanitizeFilename(receipt.party?.name || "party")}.pdf`;
  return { doc, filename };
}

export function downloadPaymentReceiptPdf(receipt: ReceiptData): void {
  const { doc, filename } = buildPaymentReceiptPdf(receipt);
  doc.save(filename);
}

export function getPaymentReceiptPdfFile(receipt: ReceiptData): File {
  const { doc, filename } = buildPaymentReceiptPdf(receipt);
  const blob = doc.output("blob");
  return new File([blob], filename, { type: "application/pdf" });
}

export function printPaymentReceipt(receipt: ReceiptData): void {
  const win = window.open("", "_blank", "width=720,height=840");
  if (!win) {
    window.print();
    return;
  }
  const isSupplier = receipt.direction === "PAYMENT_TO_SUPPLIER";
  const methodLabel = formatPaymentMethod(receipt.paymentMethod);
  const accent = isSupplier ? "#b45309" : "#047857";
  const tint = isSupplier ? "#fef3c7" : "#d1fae5";

  win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>${escHtml(receipt.paymentNo)} - Payment Receipt</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; color: #0f172a; }
    .box { max-width: 560px; margin: 0 auto; border: 2px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
    .head { background: ${accent}; color: #fff; padding: 18px 20px; }
    .head h1 { margin: 0; font-size: 20px; }
    .head p { margin: 3px 0 0; font-size: 12px; opacity: 0.92; }
    .body { padding: 20px; }
    .title { text-align: center; font-size: 15px; font-weight: 800; letter-spacing: 0.5px; margin: 0 0 12px; text-transform: uppercase; }
    .meta { display: flex; justify-content: space-between; font-size: 12px; padding-bottom: 12px; border-bottom: 1px dashed #cbd5e1; }
    .party-row { display: flex; justify-content: space-between; gap: 12px; margin: 14px 0; align-items: flex-start; }
    .party-label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; margin: 0 0 4px; }
    .party-name { font-size: 16px; font-weight: 800; margin: 0; }
    .party-sub { font-size: 12px; color: #475569; margin: 2px 0 0; }
    .mode-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 8px; padding: 8px 14px; text-align: center; min-width: 120px; }
    .mode-box span { display: block; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
    .mode-box strong { display: block; font-size: 15px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 9px 12px; }
    th { background: #1e293b; color: #fff; text-align: left; }
    td.amt, th.amt { text-align: right; }
    tr.highlight td { background: ${tint}; font-weight: 800; font-size: 15px; }
    tr.closing td { font-weight: 800; }
    .words { font-size: 12px; font-style: italic; color: #334155; margin-top: 12px; }
    .notes { font-size: 12px; color: #334155; margin-top: 8px; padding: 8px 10px; background: #f8fafc; border-radius: 6px; }
    .sigs { display: flex; justify-content: space-between; margin-top: 48px; font-size: 11px; color: #475569; }
    .sig { width: 42%; border-top: 1px solid #64748b; padding-top: 6px; text-align: center; }
    .foot { text-align: center; font-size: 11px; color: #94a3b8; margin-top: 18px; }
    @media print { body { padding: 0; } .box { border: 1px solid #000; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="head">
      <h1>${escHtml(receipt.business.name)}</h1>
      <p>${escHtml(receipt.business.subtitle)}</p>
      <p>${escHtml(receipt.business.address)} &bull; Ph: ${escHtml(receipt.business.phone)}</p>
    </div>
    <div class="body">
      <p class="title">${isSupplier ? "Payment Receipt (Supplier)" : "Payment Receipt (Customer)"}</p>
      <div class="meta">
        <span><strong>Receipt No:</strong> ${escHtml(receipt.paymentNo)}</span>
        <span><strong>Date:</strong> ${escHtml(formatDateDisplay(receipt.paymentDate))}</span>
      </div>
      <div class="party-row">
        <div>
          <p class="party-label">${isSupplier ? "Paid To (Supplier)" : "Received From"}</p>
          <p class="party-name">${escHtml(receipt.party?.name || "-")}</p>
          ${receipt.party?.phone ? `<p class="party-sub">Ph: ${escHtml(receipt.party.phone)}</p>` : ""}
          ${receipt.party?.address ? `<p class="party-sub">${escHtml(receipt.party.address)}</p>` : ""}
        </div>
        <div class="mode-box">
          <span>Payment Mode</span>
          <strong>${escHtml(methodLabel)}</strong>
          ${receipt.referenceNo ? `<small style="font-size:10px;color:#475569;">Ref: ${escHtml(receipt.referenceNo)}</small>` : ""}
        </div>
      </div>
      <table>
        <thead>
          <tr><th>Particulars</th><th class="amt">Amount</th></tr>
        </thead>
        <tbody>
          ${
            receipt.linkedInvoice
              ? `<tr><td>Against Bill (${escHtml(receipt.linkedInvoice.invoiceNo)})</td><td class="amt">${escHtml(formatKg(receipt.linkedInvoice.quantityKg))} &bull; ${escHtml(formatINR(receipt.linkedInvoice.totalAmount))}</td></tr>`
              : ""
          }
          <tr><td>Previous / Old Balance</td><td class="amt">${escHtml(formatINR(receipt.balances.previousBalance))}</td></tr>
          <tr class="highlight"><td>${isSupplier ? "Amount Paid" : "Amount Received"} (${escHtml(methodLabel)})</td><td class="amt">${escHtml(formatINR(receipt.amount))}</td></tr>
          <tr class="closing"><td>Remaining / Closing Balance</td><td class="amt" style="color:${receipt.balances.balanceAfter > 0 ? "#b91c1c" : "#047857"}">${escHtml(formatINR(receipt.balances.balanceAfter))}</td></tr>
        </tbody>
      </table>
      <p class="words"><strong>In Words:</strong> ${escHtml(numberToWordsINR(receipt.amount))}</p>
      ${receipt.notes ? `<div class="notes"><strong>Notes:</strong> ${escHtml(receipt.notes)}</div>` : ""}
      <div class="sigs">
        <div class="sig">${isSupplier ? "Supplier's Signature" : "Customer's Signature"}</div>
        <div class="sig">Authorized Signatory</div>
      </div>
      <p class="foot">Recorded by ${escHtml(receipt.createdByName)} &bull; Thank you!</p>
    </div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
  win.document.close();
}

function buildBillPdf(opts: {
  title: string;
  headerRgb: [number, number, number];
  highlightRgb: [number, number, number];
  business: { name: string; subtitle: string; phone: string; address: string };
  invoiceNo: string;
  billDate: string;
  partyHeading: string;
  partyName: string;
  partyPhone: string | null;
  partyAddress: string | null;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  modeLabel: string;
  items: Array<{ itemName: string; quantityKg: number; ratePerKg: number; amount: number }>;
  summaryRows: Array<[string, string]>;
  highlightLabel: string;
  closingLabel: string;
  closingBalance: number;
  totalAmountForWords: number;
  notes: string | null;
  leftSigLabel: string;
  createdByName: string;
}): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a5" });
  const pageW = drawA5Header(doc, opts.business, opts.headerRgb);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(opts.title, pageW / 2, 32, { align: "center" });

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Bill No: ${opts.invoiceNo}`, 10, 40);
  doc.text(`Date: ${formatDateDisplay(opts.billDate)}`, pageW - 10, 40, { align: "right" });

  doc.setDrawColor(203, 213, 225);
  doc.line(10, 43, pageW - 10, 43);

  doc.setFont("helvetica", "bold");
  doc.text(opts.partyHeading, 10, 49);
  doc.setFontSize(10.5);
  doc.text(opts.partyName, 10, 55);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  let y = 60;
  if (opts.partyPhone) {
    doc.text(`Phone: ${opts.partyPhone}`, 10, y);
    y += 4.5;
  }
  if (opts.partyAddress) {
    doc.text(`Address: ${opts.partyAddress}`, 10, y);
    y += 4.5;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(pageW - 52, 46, 42, 17, 2, 2, "FD");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text("BILL STATUS", pageW - 31, 51.5, { align: "center" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(
    opts.paymentStatus === "PAID" ? 4 : opts.paymentStatus === "PARTIAL" ? 180 : 185,
    opts.paymentStatus === "PAID" ? 120 : opts.paymentStatus === "PARTIAL" ? 83 : 28,
    opts.paymentStatus === "PAID" ? 87 : opts.paymentStatus === "PARTIAL" ? 9 : 28
  );
  doc.text(opts.paymentStatus, pageW - 31, 57.5, { align: "center" });
  doc.setFontSize(6.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  doc.text(`Mode: ${opts.modeLabel}`, pageW - 31, 61.5, { align: "center" });

  y = Math.max(y + 4, 68);

  autoTable(doc, {
    startY: y,
    head: [["Item", "Qty (KG)", "Rate/KG", "Amount"]],
    body: opts.items.map((it) => [
      it.itemName,
      formatKg(it.quantityKg),
      pdfINR(it.ratePerKg),
      pdfINR(it.amount),
    ]),
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right", fontStyle: "bold" },
    },
    margin: { left: 10, right: 10 },
  });

  const afterItemsY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 4;

  autoTable(doc, {
    startY: afterItemsY,
    body: opts.summaryRows,
    theme: "grid",
    bodyStyles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    didParseCell: (data) => {
      const label = opts.summaryRows[data.row.index]?.[0] || "";
      if (label === opts.highlightLabel) {
        data.cell.styles.fillColor = opts.highlightRgb;
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fontSize = 9.5;
      }
      if (label === opts.closingLabel) {
        data.cell.styles.textColor =
          opts.closingBalance > 0 ? [185, 28, 28] : [6, 95, 70];
        data.cell.styles.fontStyle = "bold";
      }
    },
    margin: { left: 10, right: 10 },
  });

  const afterSummaryY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
      afterItemsY + 32) + 6;

  doc.setTextColor(51, 65, 85);
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "italic");
  doc.text(`Bill In Words: ${numberToWordsINR(opts.totalAmountForWords)}`, 10, afterSummaryY, {
    maxWidth: pageW - 20,
  });

  let noteY = afterSummaryY + 8;
  if (opts.notes) {
    doc.setFont("helvetica", "normal");
    doc.text(`Notes: ${opts.notes}`, 10, noteY, { maxWidth: pageW - 20 });
    noteY += 8;
  }

  drawSignaturesAndFooter(
    doc,
    noteY,
    opts.leftSigLabel,
    opts.business.name,
    opts.createdByName
  );

  const filename = `${opts.invoiceNo}-${sanitizeFilename(opts.partyName || "party")}.pdf`;
  return { doc, filename };
}

function buildSaleBillPdf(bill: SaleBillData): { doc: jsPDF; filename: string } {
  const modeLabel = getPaymentModeLabel(bill.primaryPaymentMethod);
  const summaryRows: Array<[string, string]> = [];
  if (bill.discountAmount > 0) {
    summaryRows.push(["Subtotal", pdfINR(bill.subtotalAmount)]);
    summaryRows.push(["Discount", `-${pdfINR(bill.discountAmount)}`]);
  }
  summaryRows.push(["Current Bill Amount", pdfINR(bill.finalAmount)]);
  summaryRows.push(["Previous / Old Balance", pdfINR(bill.previousBalance)]);
  summaryRows.push([`Amount Received (${modeLabel})`, pdfINR(bill.amountReceived)]);
  if (bill.balanceAmount > 0) {
    summaryRows.push(["This Bill Balance Due", pdfINR(bill.balanceAmount)]);
  }
  summaryRows.push(["Total Balance Due", pdfINR(bill.runningBalance)]);

  return buildBillPdf({
    title: "SALES BILL / INVOICE",
    headerRgb: [4, 120, 87],
    highlightRgb: [209, 250, 229],
    business: bill.business,
    invoiceNo: bill.invoiceNo,
    billDate: bill.saleDate,
    partyHeading: "Bill To (Customer / Shop):",
    partyName: bill.outlet?.name || "-",
    partyPhone: bill.outlet?.phone || null,
    partyAddress: bill.outlet?.address || null,
    paymentStatus: bill.paymentStatus,
    modeLabel,
    items: bill.items,
    summaryRows,
    highlightLabel: "Current Bill Amount",
    closingLabel: "Total Balance Due",
    closingBalance: bill.runningBalance,
    totalAmountForWords: bill.finalAmount,
    notes: bill.notes,
    leftSigLabel: "Customer's Signature",
    createdByName: bill.createdByName,
  });
}

function buildPurchaseBillPdf(bill: PurchaseBillData): { doc: jsPDF; filename: string } {
  const modeLabel = getPaymentModeLabel(bill.primaryPaymentMethod);
  const summaryRows: Array<[string, string]> = [];
  if (bill.additionalCharges > 0) {
    summaryRows.push(["Base Amount", pdfINR(bill.baseAmount)]);
    summaryRows.push(["Additional Charges", pdfINR(bill.additionalCharges)]);
  }
  summaryRows.push(["Current Purchase Bill", pdfINR(bill.totalAmount)]);
  summaryRows.push(["Previous / Old Payable", pdfINR(bill.previousBalance)]);
  summaryRows.push([`Amount Paid (${modeLabel})`, pdfINR(bill.amountPaid)]);
  if (bill.balanceAmount > 0) {
    summaryRows.push(["This Bill Payable Due", pdfINR(bill.balanceAmount)]);
  }
  summaryRows.push(["Total Payable Due", pdfINR(bill.runningBalance)]);

  return buildBillPdf({
    title: "PURCHASE BILL / VOUCHER",
    headerRgb: [180, 83, 9],
    highlightRgb: [254, 243, 199],
    business: bill.business,
    invoiceNo: bill.invoiceNo,
    billDate: bill.purchaseDate,
    partyHeading: "Supplier:",
    partyName: bill.supplier?.name || "-",
    partyPhone: bill.supplier?.phone || null,
    partyAddress: bill.supplier?.address || null,
    paymentStatus: bill.paymentStatus,
    modeLabel,
    items: bill.items,
    summaryRows,
    highlightLabel: "Current Purchase Bill",
    closingLabel: "Total Payable Due",
    closingBalance: bill.runningBalance,
    totalAmountForWords: bill.totalAmount,
    notes: bill.notes,
    leftSigLabel: "Supplier's Signature",
    createdByName: bill.createdByName,
  });
}

export function downloadSaleBillPdf(bill: SaleBillData): void {
  const { doc, filename } = buildSaleBillPdf(bill);
  doc.save(filename);
}

export function getSaleBillPdfFile(bill: SaleBillData): File {
  const { doc, filename } = buildSaleBillPdf(bill);
  const blob = doc.output("blob");
  return new File([blob], filename, { type: "application/pdf" });
}

export function downloadPurchaseBillPdf(bill: PurchaseBillData): void {
  const { doc, filename } = buildPurchaseBillPdf(bill);
  doc.save(filename);
}

export function getPurchaseBillPdfFile(bill: PurchaseBillData): File {
  const { doc, filename } = buildPurchaseBillPdf(bill);
  const blob = doc.output("blob");
  return new File([blob], filename, { type: "application/pdf" });
}

function openPrintWindow(html: string): void {
  const win = window.open("", "_blank", "width=760,height=880");
  if (!win) {
    window.print();
    return;
  }
  win.document.write(html);
  win.document.close();
}

function buildBillPrintHtml(opts: {
  pageTitle: string;
  docHeading: string;
  accentColor: string;
  highlightBg: string;
  business: { name: string; subtitle: string; phone: string; address: string };
  invoiceNo: string;
  billDate: string;
  partyHeading: string;
  partyName: string;
  partyPhone: string | null;
  partyAddress: string | null;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  modeLabel: string;
  items: Array<{ itemName: string; quantityKg: number; ratePerKg: number; amount: number }>;
  summaryHtmlRows: string;
  totalAmountForWords: number;
  notes: string | null;
  leftSigLabel: string;
  createdByName: string;
}): string {
  const statusColor =
    opts.paymentStatus === "PAID"
      ? "#047857"
      : opts.paymentStatus === "PARTIAL"
      ? "#b45309"
      : "#b91c1c";

  return `<!DOCTYPE html>
<html>
<head>
  <title>${escHtml(opts.invoiceNo)} - ${escHtml(opts.pageTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px; color: #0f172a; }
    .box { max-width: 600px; margin: 0 auto; border: 2px solid #cbd5e1; border-radius: 12px; overflow: hidden; }
    .head { background: ${opts.accentColor}; color: #fff; padding: 18px 20px; }
    .head h1 { margin: 0; font-size: 20px; }
    .head p { margin: 3px 0 0; font-size: 12px; opacity: 0.92; }
    .body { padding: 20px; }
    .title { text-align: center; font-size: 15px; font-weight: 800; letter-spacing: 0.5px; margin: 0 0 12px; text-transform: uppercase; }
    .meta { display: flex; justify-content: space-between; font-size: 12px; padding-bottom: 12px; border-bottom: 1px dashed #cbd5e1; }
    .party-row { display: flex; justify-content: space-between; gap: 12px; margin: 14px 0; align-items: flex-start; }
    .party-label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; margin: 0 0 4px; }
    .party-name { font-size: 16px; font-weight: 800; margin: 0; }
    .party-sub { font-size: 12px; color: #475569; margin: 2px 0 0; }
    .status-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 8px; padding: 8px 14px; text-align: center; min-width: 120px; }
    .status-box span { display: block; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: 700; }
    .status-box strong { display: block; font-size: 15px; margin-top: 2px; color: ${statusColor}; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; }
    th { background: #1e293b; color: #fff; text-align: left; }
    td.num, th.num { text-align: right; }
    tr.highlight td { background: ${opts.highlightBg}; font-weight: 800; font-size: 14px; }
    tr.closing td { font-weight: 800; }
    .words { font-size: 12px; font-style: italic; color: #334155; margin-top: 12px; }
    .notes { font-size: 12px; color: #334155; margin-top: 8px; padding: 8px 10px; background: #f8fafc; border-radius: 6px; }
    .sigs { display: flex; justify-content: space-between; margin-top: 44px; font-size: 11px; color: #475569; }
    .sig { width: 42%; border-top: 1px solid #64748b; padding-top: 6px; text-align: center; }
    .foot { text-align: center; font-size: 11px; color: #94a3b8; margin-top: 18px; }
    @media print { body { padding: 0; } .box { border: 1px solid #000; max-width: 100%; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="head">
      <h1>${escHtml(opts.business.name)}</h1>
      <p>${escHtml(opts.business.subtitle)}</p>
      <p>${escHtml(opts.business.address)} &bull; Ph: ${escHtml(opts.business.phone)}</p>
    </div>
    <div class="body">
      <p class="title">${escHtml(opts.docHeading)}</p>
      <div class="meta">
        <span><strong>Bill No:</strong> ${escHtml(opts.invoiceNo)}</span>
        <span><strong>Date:</strong> ${escHtml(formatDateDisplay(opts.billDate))}</span>
      </div>
      <div class="party-row">
        <div>
          <p class="party-label">${escHtml(opts.partyHeading)}</p>
          <p class="party-name">${escHtml(opts.partyName)}</p>
          ${opts.partyPhone ? `<p class="party-sub">Ph: ${escHtml(opts.partyPhone)}</p>` : ""}
          ${opts.partyAddress ? `<p class="party-sub">${escHtml(opts.partyAddress)}</p>` : ""}
        </div>
        <div class="status-box">
          <span>Status</span>
          <strong>${escHtml(opts.paymentStatus)}</strong>
          <small style="font-size:10px;color:#475569;">Mode: ${escHtml(opts.modeLabel)}</small>
        </div>
      </div>
      <table>
        <thead>
          <tr><th>Item</th><th class="num">Qty (KG)</th><th class="num">Rate/KG</th><th class="num">Amount</th></tr>
        </thead>
        <tbody>
          ${opts.items
            .map(
              (it) =>
                `<tr><td>${escHtml(it.itemName)}</td><td class="num">${escHtml(formatKg(it.quantityKg))}</td><td class="num">${escHtml(formatINR(it.ratePerKg))}</td><td class="num">${escHtml(formatINR(it.amount))}</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
      <table>
        <tbody>${opts.summaryHtmlRows}</tbody>
      </table>
      <p class="words"><strong>In Words:</strong> ${escHtml(numberToWordsINR(opts.totalAmountForWords))}</p>
      ${opts.notes ? `<div class="notes"><strong>Notes:</strong> ${escHtml(opts.notes)}</div>` : ""}
      <div class="sigs">
        <div class="sig">${escHtml(opts.leftSigLabel)}</div>
        <div class="sig">Authorized Signatory</div>
      </div>
      <p class="foot">Recorded by ${escHtml(opts.createdByName)} &bull; Thank you!</p>
    </div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;
}

export function printSaleBill(bill: SaleBillData): void {
  const modeLabel = getPaymentModeLabel(bill.primaryPaymentMethod);
  const summaryHtmlRows = `
    ${
      bill.discountAmount > 0
        ? `<tr><td>Subtotal</td><td class="num">${escHtml(formatINR(bill.subtotalAmount))}</td></tr>
           <tr><td>Discount</td><td class="num">-${escHtml(formatINR(bill.discountAmount))}</td></tr>`
        : ""
    }
    <tr class="highlight"><td>Current Bill Amount</td><td class="num">${escHtml(formatINR(bill.finalAmount))}</td></tr>
    <tr><td>Previous / Old Balance</td><td class="num">${escHtml(formatINR(bill.previousBalance))}</td></tr>
    <tr><td>Amount Received (${escHtml(modeLabel)})</td><td class="num">${escHtml(formatINR(bill.amountReceived))}</td></tr>
    ${
      bill.balanceAmount > 0
        ? `<tr><td>This Bill Balance Due</td><td class="num" style="color:#b91c1c">${escHtml(formatINR(bill.balanceAmount))}</td></tr>`
        : ""
    }
    <tr class="closing"><td>Total Balance Due</td><td class="num" style="color:${bill.runningBalance > 0 ? "#b91c1c" : "#047857"}">${escHtml(formatINR(bill.runningBalance))}</td></tr>
  `;
  openPrintWindow(
    buildBillPrintHtml({
      pageTitle: "Sales Bill",
      docHeading: "Sales Bill / Invoice",
      accentColor: "#047857",
      highlightBg: "#d1fae5",
      business: bill.business,
      invoiceNo: bill.invoiceNo,
      billDate: bill.saleDate,
      partyHeading: "Bill To (Customer / Shop)",
      partyName: bill.outlet?.name || "-",
      partyPhone: bill.outlet?.phone || null,
      partyAddress: bill.outlet?.address || null,
      paymentStatus: bill.paymentStatus,
      modeLabel,
      items: bill.items,
      summaryHtmlRows,
      totalAmountForWords: bill.finalAmount,
      notes: bill.notes,
      leftSigLabel: "Customer's Signature",
      createdByName: bill.createdByName,
    })
  );
}

export function printPurchaseBill(bill: PurchaseBillData): void {
  const modeLabel = getPaymentModeLabel(bill.primaryPaymentMethod);
  const summaryHtmlRows = `
    ${
      bill.additionalCharges > 0
        ? `<tr><td>Base Amount</td><td class="num">${escHtml(formatINR(bill.baseAmount))}</td></tr>
           <tr><td>Additional Charges</td><td class="num">${escHtml(formatINR(bill.additionalCharges))}</td></tr>`
        : ""
    }
    <tr class="highlight"><td>Current Purchase Bill</td><td class="num">${escHtml(formatINR(bill.totalAmount))}</td></tr>
    <tr><td>Previous / Old Payable</td><td class="num">${escHtml(formatINR(bill.previousBalance))}</td></tr>
    <tr><td>Amount Paid (${escHtml(modeLabel)})</td><td class="num">${escHtml(formatINR(bill.amountPaid))}</td></tr>
    ${
      bill.balanceAmount > 0
        ? `<tr><td>This Bill Payable Due</td><td class="num" style="color:#b91c1c">${escHtml(formatINR(bill.balanceAmount))}</td></tr>`
        : ""
    }
    <tr class="closing"><td>Total Payable Due</td><td class="num" style="color:${bill.runningBalance > 0 ? "#b91c1c" : "#047857"}">${escHtml(formatINR(bill.runningBalance))}</td></tr>
  `;
  openPrintWindow(
    buildBillPrintHtml({
      pageTitle: "Purchase Bill",
      docHeading: "Purchase Bill / Voucher",
      accentColor: "#b45309",
      highlightBg: "#fef3c7",
      business: bill.business,
      invoiceNo: bill.invoiceNo,
      billDate: bill.purchaseDate,
      partyHeading: "Supplier",
      partyName: bill.supplier?.name || "-",
      partyPhone: bill.supplier?.phone || null,
      partyAddress: bill.supplier?.address || null,
      paymentStatus: bill.paymentStatus,
      modeLabel,
      items: bill.items,
      summaryHtmlRows,
      totalAmountForWords: bill.totalAmount,
      notes: bill.notes,
      leftSigLabel: "Supplier's Signature",
      createdByName: bill.createdByName,
    })
  );
}

/**
 * Shares the generated PDF file via the Web Share API (mobile WhatsApp/customer share sheet),
 * or downloads the PDF and opens WhatsApp text share as desktop fallback.
 */
export async function sharePdfToCustomer(opts: {
  file: File;
  title: string;
  text: string;
  phone?: string | null;
}): Promise<"shared-file" | "whatsapp-fallback"> {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [opts.file] })
  ) {
    try {
      await navigator.share({
        title: opts.title,
        text: opts.text,
        files: [opts.file],
      });
      return "shared-file";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "shared-file";
      }
    }
  }

  // Fallback: download PDF file + open WhatsApp with summary text
  const urlObj = URL.createObjectURL(opts.file);
  const a = document.createElement("a");
  a.href = urlObj;
  a.download = opts.file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(urlObj), 4000);

  const encoded = encodeURIComponent(opts.text);
  const phoneDigits = (opts.phone || "").replace(/\D/g, "");
  const waUrl =
    phoneDigits.length >= 10
      ? `https://wa.me/${phoneDigits.length === 10 ? "91" + phoneDigits : phoneDigits}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");
  return "whatsapp-fallback";
}

export async function fetchAndDownloadPaymentPdf(paymentId: string): Promise<void> {
  const res = await fetch(`/api/payments/${paymentId}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load receipt.");
  downloadPaymentReceiptPdf(data.receipt as ReceiptData);
}

export async function fetchAndDownloadSaleBillPdf(saleId: string): Promise<void> {
  const res = await fetch(`/api/sales/${saleId}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load sale bill.");
  downloadSaleBillPdf(data.bill as SaleBillData);
}

export async function fetchAndDownloadPurchaseBillPdf(purchaseId: string): Promise<void> {
  const res = await fetch(`/api/purchases/${purchaseId}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to load purchase bill.");
  downloadPurchaseBillPdf(data.bill as PurchaseBillData);
}
