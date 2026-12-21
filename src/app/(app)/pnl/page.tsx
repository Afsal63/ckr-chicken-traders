"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, SelectNative } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ExportBar } from "@/components/ExportBar";
import { PrintHeader } from "@/components/PrintHeader";
import { exportReportToExcel, exportReportToPDF } from "@/lib/export-utils";
import {
  formatINR,
  formatKg,
  formatDateDisplay,
  DatePreset,
  cn,
} from "@/lib/utils";
import type { ProfitAndLossSummary } from "@/lib/accounting";

interface DailyRow {
  date: string;
  label: string;
  salesRevenue: number;
  salesKg: number;
  cogs: number;
  grossProfit: number;
  transportExpenses: number;
  operatingExpenses: number;
  netProfit: number;
}

export default function PnlPage() {
  const { t } = useApp();
  const [preset, setPreset] = useState<DatePreset>("today");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [outletId, setOutletId] = useState("ALL");
  const [outlets, setOutlets] = useState<Array<{ id: string; name: string }>>([]);
  const [summary, setSummary] = useState<ProfitAndLossSummary | null>(null);
  const [dailyRows, setDailyRows] = useState<DailyRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/outlets")
      .then((r) => (r.ok ? r.json() : { outlets: [] }))
      .then((d) => setOutlets(d.outlets || []))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ preset });
      if (preset === "custom" && customStart) sp.set("start", customStart);
      if (preset === "custom" && customEnd) sp.set("end", customEnd);
      if (outletId !== "ALL") sp.set("outletId", outletId);

      const res = await fetch(`/api/pnl?${sp.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setSummary(d.summary);
        setDailyRows(d.dailyRows || []);
      }
    } finally {
      setLoading(false);
    }
  }, [preset, customStart, customEnd, outletId]);

  useEffect(() => {
    load();
  }, [load]);

  const presets: Array<{ id: DatePreset; label: string }> = [
    { id: "today", label: t.presets.today },
    { id: "yesterday", label: t.presets.yesterday },
    { id: "week", label: t.presets.week },
    { id: "month", label: t.presets.month },
    { id: "year", label: t.presets.year },
    { id: "custom", label: t.presets.custom },
  ];

  const periodLabel = summary
    ? `${formatDateDisplay(summary.startDate)} – ${formatDateDisplay(summary.endDate)}`
    : "";

  const handlePdf = () => {
    if (!summary) return;
    exportReportToPDF({
      title: `Profit & Loss Statement (${preset.toUpperCase()})`,
      dateRangeLabel: periodLabel,
      filename: `CKR-PnL-${preset}`,
      summaryLines: [
        { label: "Total Sales Revenue", value: formatINR(summary.salesRevenue) },
        { label: "Less: Cost of Goods Sold (FIFO)", value: formatINR(summary.cogs) },
        { label: "Gross Profit", value: formatINR(summary.grossProfit) },
        { label: "Less: Transportation Expenses", value: formatINR(summary.transportExpenses) },
        { label: "Less: Other Operating Expenses", value: formatINR(summary.operatingExpenses) },
        { label: "Net Profit / (Loss)", value: formatINR(summary.netProfit) },
        { label: "Total Purchases in Period", value: formatINR(summary.purchaseCost) },
        { label: "Cash Collected from Sales", value: formatINR(summary.cashCollectedFromSales) },
        { label: "Pending Customer Payments", value: formatINR(summary.pendingCustomerPaymentsInPeriod) },
      ],
      columns: [
        { header: "Date", key: "label" },
        { header: "Sales (KG)", key: "kg", align: "right" },
        { header: "Revenue", key: "rev", align: "right" },
        { header: "COGS", key: "cogs", align: "right" },
        { header: "Gross Profit", key: "gp", align: "right" },
        { header: "Expenses", key: "exp", align: "right" },
        { header: "Net Profit", key: "np", align: "right" },
      ],
      rows: dailyRows.map((r) => ({
        label: r.label,
        kg: r.salesKg,
        rev: formatINR(r.salesRevenue),
        cogs: formatINR(r.cogs),
        gp: formatINR(r.grossProfit),
        exp: formatINR(r.transportExpenses + r.operatingExpenses),
        np: formatINR(r.netProfit),
      })),
    });
  };

  const handleExcel = () => {
    if (!summary) return;
    exportReportToExcel({
      sheetName: "Profit & Loss",
      filename: `CKR-PnL-${preset}`,
      summaryLines: [
        { label: "Sales Revenue", value: summary.salesRevenue },
        { label: "Cost of Goods Sold (FIFO)", value: summary.cogs },
        { label: "Gross Profit", value: summary.grossProfit },
        { label: "Transportation Expenses", value: summary.transportExpenses },
        { label: "Operating Expenses", value: summary.operatingExpenses },
        { label: "Net Profit", value: summary.netProfit },
      ],
      columns: [
        { header: "Date", key: "date" },
        { header: "Sales KG", key: "salesKg", align: "right" },
        { header: "Sales Revenue", key: "salesRevenue", align: "right" },
        { header: "COGS (FIFO)", key: "cogs", align: "right" },
        { header: "Gross Profit", key: "grossProfit", align: "right" },
        { header: "Transport Exp", key: "transportExpenses", align: "right" },
        { header: "Operating Exp", key: "operatingExpenses", align: "right" },
        { header: "Net Profit", key: "netProfit", align: "right" },
      ],
      rows: dailyRows.map((r) => ({ ...r })),
    });
  };

  return (
    <div className="space-y-5">
      <PrintHeader title="Profit & Loss (P&L) Statement" dateRange={periodLabel} />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.pnl}
          </h1>
          <p className="text-sm text-slate-600">
            Accurate FIFO inventory costing: Gross Profit = Sales − Cost of Chicken Sold.
          </p>
        </div>
        <ExportBar onPdf={handlePdf} onExcel={handleExcel} />
      </div>

      {/* Filters */}
      <Card className="no-print">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={preset === p.id ? "default" : "outline"}
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="pnl-outlet">Filter by Outlet (Optional)</Label>
              <SelectNative
                id="pnl-outlet"
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
              >
                <option value="ALL">All Business (Combined)</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </SelectNative>
            </div>
            {preset === "custom" && (
              <>
                <div>
                  <Label htmlFor="pnl-start">From Date</Label>
                  <Input
                    id="pnl-start"
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="pnl-end">To Date</Label>
                  <Input
                    id="pnl-end"
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {loading && !summary ? (
        <p className="text-slate-500 p-4">Calculating Profit & Loss...</p>
      ) : (
        summary && (
          <>
            {/* Transparent P&L Waterfall Statement */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Profit & Loss Breakdown ({periodLabel})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="font-semibold text-slate-800">
                      Total Sales Revenue ({formatKg(summary.salesKg)})
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatINR(summary.salesRevenue)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 text-slate-700">
                    <span>Less: Cost of Chicken Sold (FIFO Inventory Cost)</span>
                    <span className="font-semibold text-red-700">
                      − {formatINR(summary.cogs)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5 px-3 rounded-xl bg-indigo-50 text-indigo-950 font-bold">
                    <span>Gross Profit ({summary.grossMarginPct}%)</span>
                    <span>{formatINR(summary.grossProfit)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 text-slate-700">
                    <span>Less: Transportation Expenses</span>
                    <span className="font-semibold text-red-700">
                      − {formatINR(summary.transportExpenses)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 text-slate-700">
                    <span>Less: Other Operating Expenses</span>
                    <span className="font-semibold text-red-700">
                      − {formatINR(summary.operatingExpenses)}
                    </span>
                  </div>
                  <div
                    className={cn(
                      "flex justify-between py-3 px-4 rounded-xl text-base font-extrabold",
                      summary.netProfit >= 0
                        ? "bg-emerald-700 text-white"
                        : "bg-red-700 text-white"
                    )}
                  >
                    <span>
                      {summary.netProfit >= 0 ? "Net Profit" : "Net Loss"} (
                      {summary.netMarginPct}%)
                    </span>
                    <span>{formatINR(summary.netProfit)}</span>
                  </div>
                </CardContent>
              </Card>

              {/* Cash Flow & Purchases Separation Card */}
              <Card className="bg-slate-50">
                <CardHeader>
                  <CardTitle>Cash Flow & Stock Context</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="text-xs text-slate-600">
                    Purchases made today go into stock first and become cost only when
                    sold.
                  </p>
                  <div className="flex justify-between py-1.5 border-b border-slate-200">
                    <span>Purchases in Period</span>
                    <span className="font-bold">
                      {formatINR(summary.purchaseCost)} ({formatKg(summary.purchaseKg)})
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-200">
                    <span>Cash Collected on Sales</span>
                    <span className="font-bold text-emerald-700">
                      {formatINR(summary.cashCollectedFromSales)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-200">
                    <span>Pending Customer Dues</span>
                    <span className="font-bold text-red-700">
                      {formatINR(summary.pendingCustomerPaymentsInPeriod)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-200">
                    <span>Total Payments Received</span>
                    <span className="font-bold">
                      {formatINR(summary.totalPaymentsReceivedInPeriod)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-200">
                    <span>Paid to Suppliers</span>
                    <span className="font-bold">
                      {formatINR(summary.totalPaymentsToSuppliersInPeriod)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <span>Wastage Cost in Period</span>
                    <span className="font-bold text-amber-800">
                      {formatINR(summary.wastageCost)} ({formatKg(summary.wastageKg)})
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Expense Category Breakdown */}
            {summary.expenseBreakdown.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Expense Breakdown</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {summary.expenseBreakdown.map((eb) => (
                    <div
                      key={eb.categoryId}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100"
                    >
                      <div>
                        <p className="font-semibold text-sm">{eb.categoryName}</p>
                        <Badge
                          variant={eb.group === "TRANSPORT" ? "transport" : "operating"}
                        >
                          {eb.group}
                        </Badge>
                      </div>
                      <p className="font-bold text-red-700">{formatINR(eb.amount)}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Daily Breakdown Table */}
            {dailyRows.length > 1 && (
              <Card>
                <CardHeader>
                  <CardTitle>Day-by-Day Performance</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3 text-right">Sold (KG)</th>
                          <th className="py-2 px-3 text-right">Sales</th>
                          <th className="py-2 px-3 text-right">COGS</th>
                          <th className="py-2 px-3 text-right">Gross Profit</th>
                          <th className="py-2 px-3 text-right">Expenses</th>
                          <th className="py-2 px-3 text-right">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dailyRows.map((r) => (
                          <tr key={r.date}>
                            <td className="py-2 px-3 font-medium">{r.label}</td>
                            <td className="py-2 px-3 text-right">{formatKg(r.salesKg)}</td>
                            <td className="py-2 px-3 text-right">
                              {formatINR(r.salesRevenue)}
                            </td>
                            <td className="py-2 px-3 text-right">{formatINR(r.cogs)}</td>
                            <td className="py-2 px-3 text-right font-semibold">
                              {formatINR(r.grossProfit)}
                            </td>
                            <td className="py-2 px-3 text-right text-red-700">
                              {formatINR(r.transportExpenses + r.operatingExpenses)}
                            </td>
                            <td
                              className={cn(
                                "py-2 px-3 text-right font-bold",
                                r.netProfit >= 0 ? "text-emerald-700" : "text-red-700"
                              )}
                            >
                              {formatINR(r.netProfit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )
      )}
    </div>
  );
}
