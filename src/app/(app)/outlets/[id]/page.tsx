"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExportBar } from "@/components/ExportBar";
import { PrintHeader } from "@/components/PrintHeader";
import { exportReportToExcel, exportReportToPDF } from "@/lib/export-utils";
import { formatINR, formatKg, formatDateDisplay, DatePreset, cn, toNum } from "@/lib/utils";

interface OutletReportData {
  outlet: {
    id: string;
    name: string;
    type: string;
    contactPerson: string | null;
    phone: string | null;
    address: string | null;
  };
  period: { start: string; end: string; preset: string };
  summary: {
    totalKg: number;
    totalSalesAmount: number;
    totalPaymentsReceived: number;
    periodOutstanding: number;
    totalOutstandingAllTime: number;
    averageSellingRate: number;
    totalCogs: number;
    grossProfit: number;
    outletExpenses: number;
    profitContribution: number;
  };
  sales: Array<{
    id: string;
    invoiceNo: string;
    saleDate: string;
    totalQuantityKg: string | number;
    ratePerKg: string | number;
    finalAmount: string | number;
    amountReceived: string | number;
    balanceAmount: string | number;
    grossProfit: string | number;
  }>;
  expenses: Array<{
    id: string;
    expenseDate: string;
    description: string;
    amount: string | number;
    category: { name: string };
  }>;
}

export default function OutletDetailPage() {
  const params = useParams<{ id: string }>();
  const [preset, setPreset] = useState<DatePreset>("month");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [data, setData] = useState<OutletReportData | null>(null);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ preset });
    if (preset === "custom" && customStart) sp.set("start", customStart);
    if (preset === "custom" && customEnd) sp.set("end", customEnd);
    const res = await fetch(`/api/outlets/${params.id}?${sp.toString()}`);
    if (res.ok) setData(await res.json());
  }, [params.id, preset, customStart, customEnd]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return <p className="text-sm text-slate-500 p-6">Loading outlet report...</p>;
  }

  const presets: Array<{ id: DatePreset; label: string }> = [
    { id: "today", label: "Today" },
    { id: "yesterday", label: "Yesterday" },
    { id: "week", label: "This Week" },
    { id: "month", label: "This Month" },
    { id: "year", label: "This Year" },
    { id: "custom", label: "Custom" },
  ];

  const dateRangeLabel = `${formatDateDisplay(data.period.start)} - ${formatDateDisplay(
    data.period.end
  )}`;

  const exportCols = [
    { header: "Date", key: "date" },
    { header: "Invoice", key: "invoice" },
    { header: "Qty (KG)", key: "qty", align: "right" as const },
    { header: "Rate/KG", key: "rate", align: "right" as const },
    { header: "Sales Amt", key: "amount", align: "right" as const },
    { header: "Received", key: "received", align: "right" as const },
    { header: "Balance", key: "balance", align: "right" as const },
  ];

  const exportRows = data.sales.map((s) => ({
    date: formatDateDisplay(s.saleDate),
    invoice: s.invoiceNo,
    qty: toNum(s.totalQuantityKg),
    rate: formatINR(s.ratePerKg),
    amount: formatINR(s.finalAmount),
    received: formatINR(s.amountReceived),
    balance: formatINR(s.balanceAmount),
  }));

  return (
    <div className="space-y-5">
      <PrintHeader
        title={`Outlet Report: ${data.outlet.name}`}
        dateRange={dateRangeLabel}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/outlets">
            <Button variant="outline" size="icon" aria-label="Back to outlets">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {data.outlet.name}
            </h1>
            <p className="text-sm text-slate-600">
              {data.outlet.type} · {data.outlet.phone || "No phone"} · {dateRangeLabel}
            </p>
          </div>
        </div>

        <ExportBar
          onPdf={() =>
            exportReportToPDF({
              title: `Outlet Statement – ${data.outlet.name}`,
              dateRangeLabel,
              filename: `CKR-Outlet-${data.outlet.name.replaceAll(" ", "-")}`,
              columns: exportCols,
              rows: exportRows,
              summaryLines: [
                { label: "Total Quantity Supplied", value: formatKg(data.summary.totalKg) },
                { label: "Total Sales Amount", value: formatINR(data.summary.totalSalesAmount) },
                { label: "Payments Received", value: formatINR(data.summary.totalPaymentsReceived) },
                { label: "Outstanding Balance (All-Time)", value: formatINR(data.summary.totalOutstandingAllTime) },
                { label: "Average Selling Rate", value: `${formatINR(data.summary.averageSellingRate)}/KG` },
                { label: "Profit Contribution", value: formatINR(data.summary.profitContribution) },
              ],
            })
          }
          onExcel={() =>
            exportReportToExcel({
              sheetName: data.outlet.name.slice(0, 30),
              filename: `CKR-Outlet-${data.outlet.name.replaceAll(" ", "-")}`,
              columns: exportCols,
              rows: exportRows,
            })
          }
        />
      </div>

      {/* Date Filter Buttons */}
      <Card className="no-print">
        <CardContent className="p-3.5 space-y-3">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={preset === p.id ? "default" : "outline"}
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>
          {preset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
              <div>
                <Label htmlFor="od-s">From</Label>
                <Input
                  id="od-s"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="od-e">To</Label>
                <Input
                  id="od-e"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Outlet Financial Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Chicken Supplied
            </p>
            <p className="text-xl font-bold mt-1">{formatKg(data.summary.totalKg)}</p>
            <p className="text-xs text-slate-600">
              Avg Rate: {formatINR(data.summary.averageSellingRate)}/KG
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Total Sales</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {formatINR(data.summary.totalSalesAmount)}
            </p>
            <p className="text-xs text-emerald-700">
              Received: {formatINR(data.summary.totalPaymentsReceived)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">
              Outstanding Balance
            </p>
            <p className="text-xl font-bold text-red-700 mt-1">
              {formatINR(data.summary.totalOutstandingAllTime)}
            </p>
            <p className="text-xs text-slate-600">
              In period: {formatINR(data.summary.periodOutstanding)}
            </p>
          </CardContent>
        </Card>
        <Card
          className={cn(
            data.summary.profitContribution >= 0 ? "bg-emerald-50" : "bg-red-50"
          )}
        >
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase text-slate-600">
              Profit Contribution
            </p>
            <p className="text-xl font-bold text-emerald-800 mt-1">
              {formatINR(data.summary.profitContribution)}
            </p>
            <p className="text-xs text-slate-600">
              Outlet Exp: {formatINR(data.summary.outletExpenses)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Transactions Table */}
      <Card>
        <CardHeader>
          <CardTitle>Sales to {data.outlet.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Invoice</th>
                  <th className="py-2 px-3 text-right">Qty (KG)</th>
                  <th className="py-2 px-3 text-right">Rate/KG</th>
                  <th className="py-2 px-3 text-right">Total</th>
                  <th className="py-2 px-3 text-right">Received</th>
                  <th className="py-2 px-3 text-right">Balance</th>
                  <th className="py-2 px-3 text-right">Gross Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.sales.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      No sales in selected date range.
                    </td>
                  </tr>
                ) : (
                  data.sales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 px-3">{formatDateDisplay(s.saleDate)}</td>
                      <td className="py-2 px-3 font-mono text-xs">{s.invoiceNo}</td>
                      <td className="py-2 px-3 text-right">{formatKg(s.totalQuantityKg)}</td>
                      <td className="py-2 px-3 text-right">{formatINR(s.ratePerKg)}</td>
                      <td className="py-2 px-3 text-right font-bold">
                        {formatINR(s.finalAmount)}
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-700">
                        {formatINR(s.amountReceived)}
                      </td>
                      <td className="py-2 px-3 text-right text-red-700">
                        {formatINR(s.balanceAmount)}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-800">
                        {formatINR(s.grossProfit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
