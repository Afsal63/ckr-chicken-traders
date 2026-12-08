"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";

export interface ExportColumn {
  header: string;
  key: string;
  align?: "left" | "right" | "center";
}

export interface PdfExportOptions {
  title: string;
  subtitle?: string;
  dateRangeLabel?: string;
  filename: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string | number>>;
  summaryLines?: Array<{ label: string; value: string }>;
}

export function exportReportToPDF(opts: PdfExportOptions) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  // Business Header
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("CKR Chicken Traders", 14, 16);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(90);
  doc.text(opts.subtitle || "Wholesale & Distribution Accounting", 14, 22);

  doc.setDrawColor(210);
  doc.line(14, 25, 196, 25);

  doc.setTextColor(20);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text(opts.title, 14, 33);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(80);
  if (opts.dateRangeLabel) {
    doc.text(`Period: ${opts.dateRangeLabel}`, 14, 39);
  }
  doc.text(`Generated: ${new Date().toLocaleString("en-IN")}`, 196, 39, { align: "right" });

  let startY = 45;

  if (opts.summaryLines && opts.summaryLines.length > 0) {
    autoTable(doc, {
      startY,
      head: [["Summary Item", "Amount / Value"]],
      body: opts.summaryLines.map((s) => [s.label, s.value]),
      theme: "grid",
      headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 9.5 },
      bodyStyles: { fontSize: 9.5 },
      columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
      margin: { left: 14, right: 14 },
    });
    startY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 75) + 6;
  }

  if (opts.rows.length > 0) {
    autoTable(doc, {
      startY,
      head: [opts.columns.map((c) => c.header)],
      body: opts.rows.map((r) => opts.columns.map((c) => String(r[c.key] ?? ""))),
      theme: "striped",
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      columnStyles: Object.fromEntries(
        opts.columns.map((c, idx) => [idx, { halign: c.align || "left" }])
      ),
      margin: { left: 14, right: 14 },
    });
  }

  doc.save(`${opts.filename}.pdf`);
}

export function exportReportToExcel(opts: {
  sheetName: string;
  filename: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string | number>>;
  summaryLines?: Array<{ label: string; value: string | number }>;
}) {
  const wb = XLSX.utils.book_new();

  const dataRows = opts.rows.map((r) => {
    const obj: Record<string, string | number> = {};
    for (const c of opts.columns) {
      obj[c.header] = r[c.key] ?? "";
    }
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(dataRows);
  XLSX.utils.book_append_sheet(wb, ws, opts.sheetName.slice(0, 31));

  if (opts.summaryLines && opts.summaryLines.length > 0) {
    const summaryWs = XLSX.utils.json_to_sheet(
      opts.summaryLines.map((s) => ({ Metric: s.label, Value: s.value }))
    );
    XLSX.utils.book_append_sheet(wb, summaryWs, "Summary");
  }

  XLSX.writeFile(wb, `${opts.filename}.xlsx`);
}
