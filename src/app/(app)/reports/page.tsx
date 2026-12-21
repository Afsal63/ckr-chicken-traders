"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Search, ArrowUpDown } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportBar } from "@/components/ExportBar";
import { PrintHeader } from "@/components/PrintHeader";
import { exportReportToExcel, exportReportToPDF, ExportColumn } from "@/lib/export-utils";
import { formatINR, formatKg, formatDateDisplay, formatPaymentMethod, toNum } from "@/lib/utils";
import type { ProfitAndLossSummary } from "@/lib/accounting";

type ReportType =
  | "daily-pnl"
  | "weekly-pnl"
  | "monthly-pnl"
  | "yearly-pnl"
  | "purchase"
  | "sales"
  | "expense"
  | "transport-expense"
  | "supplier-wise"
  | "outlet-wise"
  | "outstanding"
  | "stock-wastage";

const REPORT_LIST: Array<{ id: ReportType; title: string }> = [
  { id: "daily-pnl", title: "1. Daily Profit & Loss Report" },
  { id: "weekly-pnl", title: "2. Weekly Profit & Loss Report" },
  { id: "monthly-pnl", title: "3. Monthly Profit & Loss Report" },
  { id: "yearly-pnl", title: "4. Yearly Profit & Loss Report" },
  { id: "purchase", title: "5. Purchase Report" },
  { id: "sales", title: "6. Sales Report" },
  { id: "expense", title: "7. Expense Report" },
  { id: "transport-expense", title: "8. Transportation Expense Report" },
  { id: "supplier-wise", title: "9. Supplier-wise Report" },
  { id: "outlet-wise", title: "10. Outlet-wise Report" },
  { id: "outstanding", title: "11. Outstanding Payment Report" },
  { id: "stock-wastage", title: "12. Stock & Wastage Report" },
];

export default function ReportsPage() {
  const { t } = useApp();
  const [reportType, setReportType] = useState<ReportType>("daily-pnl");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [categoryId, setCategoryId] = useState("ALL");
  const [outletId, setOutletId] = useState("ALL");
  const [supplierId, setSupplierId] = useState("ALL");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [outlets, setOutlets] = useState<Array<{ id: string; name: string }>>([]);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/expense-categories").then((r) => (r.ok ? r.json() : { categories: [] })),
      fetch("/api/outlets").then((r) => (r.ok ? r.json() : { outlets: [] })),
      fetch("/api/suppliers").then((r) => (r.ok ? r.json() : { suppliers: [] })),
    ]).then(([c, o, s]) => {
      setCategories(c.categories || []);
      setOutlets(o.outlets || []);
      setSuppliers(s.suppliers || []);
    });
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ type: reportType, sortDir });
      if (startDate) sp.set("start", startDate);
      if (endDate) sp.set("end", endDate);
      if (searchQ) sp.set("q", searchQ);
      if (categoryId !== "ALL") sp.set("categoryId", categoryId);
      if (outletId !== "ALL") sp.set("outletId", outletId);
      if (supplierId !== "ALL") sp.set("supplierId", supplierId);

      const res = await fetch(`/api/reports?${sp.toString()}`);
      if (res.ok) setReportData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [reportType, startDate, endDate, searchQ, categoryId, outletId, supplierId, sortDir]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const currentMeta = REPORT_LIST.find((r) => r.id === reportType)!;
  const dateRangeLabel = reportData?.start
    ? `${formatDateDisplay(reportData.start)} – ${formatDateDisplay(reportData.end)}`
    : "";

  const getExportTable = (): {
    columns: ExportColumn[];
    rows: Array<Record<string, string | number>>;
    summaryLines?: Array<{ label: string; value: string }>;
  } => {
    if (!reportData) return { columns: [], rows: [] };

    if (reportType.endsWith("-pnl")) {
      const pnl: ProfitAndLossSummary = reportData.pnl;
      const summaryLines = pnl
        ? [
            { label: "Sales Revenue", value: formatINR(pnl.salesRevenue) },
            { label: "Cost of Goods Sold (FIFO)", value: formatINR(pnl.cogs) },
            { label: "Gross Profit", value: formatINR(pnl.grossProfit) },
            { label: "Transportation Expenses", value: formatINR(pnl.transportExpenses) },
            { label: "Operating Expenses", value: formatINR(pnl.operatingExpenses) },
            { label: "Net Profit", value: formatINR(pnl.netProfit) },
          ]
        : [];
      return {
        summaryLines,
        columns: [
          { header: "Date", key: "label" },
          { header: "Purchases", key: "purchaseCost", align: "right" },
          { header: "Sales (KG)", key: "salesKg", align: "right" },
          { header: "Sales Rev", key: "salesRevenue", align: "right" },
          { header: "COGS", key: "cogs", align: "right" },
          { header: "Gross Profit", key: "grossProfit", align: "right" },
          { header: "Transport Exp", key: "transportExpenses", align: "right" },
          { header: "Operating Exp", key: "operatingExpenses", align: "right" },
          { header: "Net Profit", key: "netProfit", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          label: r.label,
          purchaseCost: formatINR(r.purchaseCost),
          salesKg: r.salesKg,
          salesRevenue: formatINR(r.salesRevenue),
          cogs: formatINR(r.cogs),
          grossProfit: formatINR(r.grossProfit),
          transportExpenses: formatINR(r.transportExpenses),
          operatingExpenses: formatINR(r.operatingExpenses),
          netProfit: formatINR(r.netProfit),
        })),
      };
    }

    if (reportType === "purchase") {
      return {
        columns: [
          { header: "Date", key: "date" },
          { header: "Invoice", key: "invoice" },
          { header: "Supplier", key: "supplier" },
          { header: "Qty (KG)", key: "qty", align: "right" },
          { header: "Total", key: "total", align: "right" },
          { header: "Paid", key: "paid", align: "right" },
          { header: "Balance", key: "balance", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          date: formatDateDisplay(r.purchaseDate),
          invoice: r.invoiceNo,
          supplier: r.supplier?.name || "",
          qty: toNum(r.totalQuantityKg),
          total: formatINR(r.totalAmount),
          paid: formatINR(r.amountPaid),
          balance: formatINR(r.balanceAmount),
        })),
      };
    }

    if (reportType === "sales") {
      return {
        columns: [
          { header: "Date", key: "date" },
          { header: "Invoice", key: "invoice" },
          { header: "Outlet", key: "outlet" },
          { header: "Qty (KG)", key: "qty", align: "right" },
          { header: "Final Amt", key: "final", align: "right" },
          { header: "Gross Profit", key: "gp", align: "right" },
          { header: "Balance", key: "balance", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          date: formatDateDisplay(r.saleDate),
          invoice: r.invoiceNo,
          outlet: r.outlet?.name || "",
          qty: toNum(r.totalQuantityKg),
          final: formatINR(r.finalAmount),
          gp: formatINR(r.grossProfit),
          balance: formatINR(r.balanceAmount),
        })),
      };
    }

    if (reportType === "expense" || reportType === "transport-expense") {
      return {
        columns: [
          { header: "Date", key: "date" },
          { header: "Category", key: "category" },
          { header: "Description", key: "description" },
          { header: "Vehicle", key: "vehicle" },
          { header: "Method", key: "method" },
          { header: "Amount", key: "amount", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          date: formatDateDisplay(r.expenseDate),
          category: r.category?.name || "",
          description: r.description,
          vehicle: r.vehicle?.registrationNo || "-",
          method: formatPaymentMethod(r.paymentMethod),
          amount: formatINR(r.amount),
        })),
      };
    }

    if (reportType === "supplier-wise") {
      return {
        columns: [
          { header: "Supplier", key: "name" },
          { header: "Orders", key: "count", align: "right" },
          { header: "Total KG", key: "totalKg", align: "right" },
          { header: "Avg Rate", key: "avgRate", align: "right" },
          { header: "Total Purchased", key: "totalAmount", align: "right" },
          { header: "Paid", key: "amountPaid", align: "right" },
          { header: "Balance", key: "balance", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          name: r.name,
          count: r.count,
          totalKg: r.totalKg,
          avgRate: formatINR(r.avgRate),
          totalAmount: formatINR(r.totalAmount),
          amountPaid: formatINR(r.amountPaid),
          balance: formatINR(r.balance),
        })),
      };
    }

    if (reportType === "outlet-wise") {
      return {
        columns: [
          { header: "Outlet / Customer", key: "name" },
          { header: "Qty (KG)", key: "totalKg", align: "right" },
          { header: "Avg Rate", key: "avgRate", align: "right" },
          { header: "Total Sales", key: "totalSales", align: "right" },
          { header: "Received", key: "amountReceived", align: "right" },
          { header: "Due", key: "balance", align: "right" },
          { header: "Profit Contrib.", key: "profitContribution", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          name: r.name,
          totalKg: r.totalKg,
          avgRate: formatINR(r.avgRate),
          totalSales: formatINR(r.totalSales),
          amountReceived: formatINR(r.amountReceived),
          balance: formatINR(r.balance),
          profitContribution: formatINR(r.profitContribution),
        })),
      };
    }

    if (reportType === "outstanding") {
      return {
        columns: [
          { header: "Party Type", key: "partyType" },
          { header: "Name", key: "name" },
          { header: "Phone", key: "phone" },
          { header: "Open Invoices", key: "invoiceCount", align: "right" },
          { header: "Pending Amount", key: "amount", align: "right" },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rows: (reportData.rows || []).map((r: any) => ({
          partyType: r.partyType,
          name: r.name,
          phone: r.phone || "-",
          invoiceCount: r.invoiceCount,
          amount: formatINR(r.amount),
        })),
      };
    }

    // stock-wastage
    return {
      summaryLines: reportData.stock
        ? [
            { label: "Remaining Stock", value: formatKg(reportData.stock.remainingKg) },
            { label: "Stock Value", value: formatINR(reportData.stock.stockValue) },
          ]
        : [],
      columns: [
        { header: "Date", key: "date" },
        { header: "Reason", key: "reason" },
        { header: "Qty (KG)", key: "qty", align: "right" },
        { header: "Loss Value", key: "cost", align: "right" },
      ],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rows: (reportData.wastage || []).map((w: any) => ({
        date: formatDateDisplay(w.wastageDate),
        reason: w.reason,
        qty: toNum(w.quantityKg),
        cost: formatINR(w.costValue),
      })),
    };
  };

  const tableSpec = getExportTable();

  return (
    <div className="space-y-5">
      <PrintHeader title={currentMeta.title} dateRange={dateRangeLabel} />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.reports}
          </h1>
          <p className="text-sm text-slate-600">
            All 12 business reports with search, filtering, A4 print, PDF & Excel export.
          </p>
        </div>
        <ExportBar
          onPdf={() =>
            exportReportToPDF({
              title: currentMeta.title,
              dateRangeLabel,
              filename: `CKR-${reportType}`,
              columns: tableSpec.columns,
              rows: tableSpec.rows,
              summaryLines: tableSpec.summaryLines,
            })
          }
          onExcel={() =>
            exportReportToExcel({
              sheetName: reportType,
              filename: `CKR-${reportType}`,
              columns: tableSpec.columns,
              rows: tableSpec.rows,
              summaryLines: tableSpec.summaryLines,
            })
          }
        />
      </div>

      {/* Report Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 no-print">
        {REPORT_LIST.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setReportType(r.id)}
            className={`text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer ${
              reportType === r.id
                ? "bg-amber-700 text-white border-amber-700 shadow-sm"
                : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {r.title}
          </button>
        ))}
      </div>

      {/* Filters */}
      <Card className="no-print">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div>
              <Label htmlFor="rep-q">Search</Label>
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  id="rep-q"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search..."
                  className="pl-9"
                />
              </div>
            </div>
            <div>
              <Label htmlFor="rep-s">From Date</Label>
              <Input
                id="rep-s"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="rep-e">To Date</Label>
              <Input
                id="rep-e"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="rep-out">Outlet</Label>
              <SelectNative
                id="rep-out"
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
              >
                <option value="ALL">All Outlets</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </SelectNative>
            </div>
            <div>
              <Label htmlFor="rep-sup">Supplier</Label>
              <SelectNative
                id="rep-sup"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
              >
                <option value="ALL">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </SelectNative>
            </div>
            <div>
              <Label htmlFor="rep-cat">Expense Category</Label>
              <SelectNative
                id="rep-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectNative>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
            >
              <ArrowUpDown className="h-4 w-4" />
              <span>Sort: {sortDir === "desc" ? "Newest / Highest" : "Oldest / Lowest"}</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Summary Cards if present */}
      {tableSpec.summaryLines && tableSpec.summaryLines.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {tableSpec.summaryLines.map((s) => (
            <Card key={s.label}>
              <CardContent className="p-3.5">
                <p className="text-xs font-semibold uppercase text-slate-500">{s.label}</p>
                <p className="text-base sm:text-lg font-bold text-slate-900 mt-1">
                  {s.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Report Data Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>
            {currentMeta.title}{" "}
            {dateRangeLabel && (
              <span className="text-xs font-normal text-slate-500 ml-2">
                ({dateRangeLabel})
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-slate-500">Generating report...</p>
          ) : tableSpec.rows.length === 0 ? (
            <p className="py-8 text-center text-slate-500">
              No records found for this report and filter selection.
            </p>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label={currentMeta.title} tabIndex={0}>
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    {tableSpec.columns.map((c) => (
                      <th
                        key={c.key}
                        className={`py-2.5 px-3 ${c.align === "right" ? "text-right" : ""}`}
                      >
                        {c.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableSpec.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {tableSpec.columns.map((c) => (
                        <td
                          key={c.key}
                          className={`py-2.5 px-3 ${
                            c.align === "right" ? "text-right font-medium" : ""
                          }`}
                        >
                          {row[c.key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
