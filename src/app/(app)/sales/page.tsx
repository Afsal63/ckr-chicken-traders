"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Pencil, Trash2, Search, Receipt, FileText, Download } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, SelectNative, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExportBar } from "@/components/ExportBar";
import { PrintHeader } from "@/components/PrintHeader";
import { PaymentMethodBadge } from "@/components/PaymentMethodBadge";
import { PaymentReceiptDialog } from "@/components/PaymentReceiptDialog";
import { SaleBillDialog } from "@/components/SaleBillDialog";
import { fetchAndDownloadSaleBillPdf } from "@/lib/bill-pdf";
import { exportReportToExcel, exportReportToPDF } from "@/lib/export-utils";
import { submitWithOfflineFallback } from "@/lib/offline-sync";
import {
  formatINR,
  formatKg,
  formatDateDisplay,
  formatPaymentMethod,
  toDateInputValue,
  round2,
  toNum,
  MethodBreakdown,
} from "@/lib/utils";

interface Outlet {
  id: string;
  name: string;
  type: "OUTLET" | "CUSTOMER" | "WHOLESALE";
  defaultRatePerKg: number | null;
  openingBalance: number;
  outstandingBalance: number;
}

interface SalePayment {
  id: string;
  paymentNo: string;
  amount: string | number;
  paymentMethod: string;
  paymentDate: string;
}

interface SaleRow {
  id: string;
  invoiceNo: string;
  saleDate: string;
  outletId: string;
  outlet: { id: string; name: string; type: string; openingBalance?: string | number };
  totalQuantityKg: string | number;
  ratePerKg: string | number;
  subtotalAmount: string | number;
  discountAmount: string | number;
  finalAmount: string | number;
  amountReceived: string | number;
  balanceAmount: string | number;
  previousBalance: number;
  runningBalance: number;
  primaryPaymentMethod: string | null;
  payments: SalePayment[];
  cogsAmount: string | number;
  grossProfit: string | number;
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  notes: string | null;
}

interface SummaryTotals {
  daily: { amount: number; kg: number };
  weekly: { amount: number; kg: number };
  monthly: { amount: number; kg: number };
  yearly: { amount: number; kg: number };
  weeklyMethodBreakdown?: MethodBreakdown;
}

export default function SalesPage() {
  const { t } = useApp();
  const searchParams = useSearchParams();
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [summaries, setSummaries] = useState<SummaryTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string; saleId?: string } | null>(null);
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [billSaleId, setBillSaleId] = useState<string | null>(null);
  const [downloadingBillId, setDownloadingBillId] = useState<string | null>(null);

  // Filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filterOutlet, setFilterOutlet] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");

  // Modal Form
  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saleDate, setSaleDate] = useState(toDateInputValue());
  const [outletId, setOutletId] = useState("");
  const [qtyKg, setQtyKg] = useState("");
  const [ratePerKg, setRatePerKg] = useState("");
  const [discount, setDiscount] = useState("0");
  const [payMode, setPayMode] = useState<"PAID" | "PARTIAL" | "PENDING">("PAID");
  const [amountReceived, setAmountReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI" | "BANK">("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Quick Add Outlet
  const [openOutletModal, setOpenOutletModal] = useState(false);
  const [newOutletName, setNewOutletName] = useState("");
  const [newOutletType, setNewOutletType] = useState<"OUTLET" | "CUSTOMER" | "WHOLESALE">("OUTLET");
  const [newOutletPhone, setNewOutletPhone] = useState("");
  const [newOutletOpening, setNewOutletOpening] = useState("0");

  const subtotal = round2((parseFloat(qtyKg) || 0) * (parseFloat(ratePerKg) || 0));
  const discountVal = round2(parseFloat(discount) || 0);
  const finalAmt = round2(Math.max(0, subtotal - discountVal));

  useEffect(() => {
    if (payMode === "PAID") {
      setAmountReceived(finalAmt > 0 ? String(finalAmt) : "0");
    } else if (payMode === "PENDING") {
      setAmountReceived("0");
    }
  }, [payMode, finalAmt]);

  const receivedNum = Math.min(round2(parseFloat(amountReceived) || 0), finalAmt);
  const balanceNum = round2(Math.max(0, finalAmt - receivedNum));

  const selectedOutlet = outlets.find((o) => o.id === outletId);
  const selectedOutletOldBalance = round2(selectedOutlet?.outstandingBalance ?? 0);
  const newOutletTotalBalance = round2(selectedOutletOldBalance + balanceNum);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("start", startDate);
      if (endDate) params.set("end", endDate);
      if (filterOutlet !== "ALL") params.set("outletId", filterOutlet);
      if (filterStatus !== "ALL") params.set("status", filterStatus);
      if (searchQ) params.set("q", searchQ);

      const [salRes, outRes] = await Promise.all([
        fetch(`/api/sales?${params.toString()}`),
        fetch("/api/outlets"),
      ]);
      if (salRes.ok) {
        const d = await salRes.json();
        setSales(d.sales);
        setSummaries(d.summaries);
      }
      if (outRes.ok) {
        const o = await outRes.json();
        setOutlets(o.outlets);
        if (o.outlets.length > 0) {
          setOutletId((prev) => prev || o.outlets[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, filterOutlet, filterStatus, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      openNewForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleOutletChange = (id: string) => {
    setOutletId(id);
    const found = outlets.find((o) => o.id === id);
    if (found?.defaultRatePerKg && !editingId) {
      setRatePerKg(String(found.defaultRatePerKg));
    }
  };

  const openNewForm = () => {
    setEditingId(null);
    setSaleDate(toDateInputValue());
    const first = outlets[0];
    if (first && !outletId) {
      setOutletId(first.id);
      if (first.defaultRatePerKg) setRatePerKg(String(first.defaultRatePerKg));
    } else if (outletId) {
      const found = outlets.find((o) => o.id === outletId);
      setRatePerKg(found?.defaultRatePerKg ? String(found.defaultRatePerKg) : "");
    }
    setQtyKg("");
    setDiscount("0");
    setPayMode("PAID");
    setAmountReceived("");
    setPaymentMethod("CASH");
    setNotes("");
    setOpenModal(true);
  };

  const openEditForm = (s: SaleRow) => {
    setEditingId(s.id);
    setSaleDate(toDateInputValue(new Date(s.saleDate)));
    setOutletId(s.outletId);
    setQtyKg(String(toNum(s.totalQuantityKg)));
    setRatePerKg(String(toNum(s.ratePerKg)));
    setDiscount(String(toNum(s.discountAmount)));
    setNotes(s.notes || "");
    setOpenModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      if (editingId) {
        const res = await fetch(`/api/sales/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            saleDate,
            outletId,
            totalQuantityKg: parseFloat(qtyKg),
            ratePerKg: parseFloat(ratePerKg),
            discountAmount: parseFloat(discount) || 0,
            notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Update failed");
        setFeedback({ type: "ok", msg: "Sale updated & FIFO cost recalculated." });
      } else {
        const res = await submitWithOfflineFallback({
          url: "/api/sales",
          body: {
            saleDate,
            outletId,
            totalQuantityKg: parseFloat(qtyKg),
            ratePerKg: parseFloat(ratePerKg),
            discountAmount: parseFloat(discount) || 0,
            amountReceived: receivedNum,
            paymentMethod,
            notes,
          },
          offlineType: "SALE",
          offlineLabel: `Sale ${qtyKg} KG @ ₹${ratePerKg}`,
        });
        if (res.mode === "offline-queued") {
          setFeedback({
            type: "ok",
            msg: "Offline: Sale queued safely and will sync when internet returns.",
          });
        } else {
          const createdSaleId = (res.data as { sale?: { id?: string } })?.sale?.id;
          setFeedback({
            type: "ok",
            msg: "Sale saved & FIFO inventory updated!",
            saleId: createdSaleId,
          });
        }
      }
      setOpenModal(false);
      loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Could not save sale.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (s: SaleRow) => {
    if (!confirm(`Delete sale ${s.invoiceNo} (${formatINR(s.finalAmount)})? Stock will be restored.`))
      return;
    setFeedback(null);
    const res = await fetch(`/api/sales/${s.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Delete failed." });
      return;
    }
    setFeedback({ type: "ok", msg: `Deleted ${s.invoiceNo} and restored FIFO stock.` });
    loadData();
  };

  const handleCreateOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/outlets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newOutletName,
        type: newOutletType,
        phone: newOutletPhone,
        openingBalance: parseFloat(newOutletOpening) || 0,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      const created: Outlet = {
        ...data.outlet,
        openingBalance: toNum(data.outlet.openingBalance),
        outstandingBalance: toNum(data.outlet.openingBalance),
      };
      setOutlets((prev) => [...prev, created]);
      setOutletId(created.id);
      setNewOutletName("");
      setNewOutletPhone("");
      setNewOutletOpening("0");
      setOpenOutletModal(false);
    } else {
      setFeedback({ type: "err", msg: data.error || "Could not create outlet." });
    }
  };

  const exportCols = [
    { header: "Date", key: "date" },
    { header: "Invoice", key: "invoice" },
    { header: "Outlet / Customer", key: "outlet" },
    { header: "Qty (KG)", key: "qty", align: "right" as const },
    { header: "Old Balance", key: "oldBal", align: "right" as const },
    { header: "Bill Amt", key: "final", align: "right" as const },
    { header: "Received", key: "received", align: "right" as const },
    { header: "Method", key: "method" },
    { header: "Bill Due", key: "balance", align: "right" as const },
    { header: "Total Balance", key: "totalBal", align: "right" as const },
  ];

  const exportRows = sales.map((s) => ({
    date: formatDateDisplay(s.saleDate),
    invoice: s.invoiceNo,
    outlet: s.outlet.name,
    qty: toNum(s.totalQuantityKg),
    oldBal: formatINR(s.previousBalance),
    final: formatINR(s.finalAmount),
    received: formatINR(s.amountReceived),
    method: s.primaryPaymentMethod === "MIXED" ? "Cash + GPay" : s.primaryPaymentMethod ? formatPaymentMethod(s.primaryPaymentMethod) : "Credit",
    balance: formatINR(s.balanceAmount),
    totalBal: formatINR(s.runningBalance),
  }));

  return (
    <div className="space-y-5">
      <PrintHeader
        title="Sales Statement"
        dateRange={startDate || endDate ? `${startDate || "..."} to ${endDate || "..."}` : "All Dates"}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.nav.sales}</h1>
          <p className="text-sm text-slate-600">
            Track supply bills, old/previous shop balances, Cash &amp; GPay collections.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportBar
            onPdf={() =>
              exportReportToPDF({
                title: "Sales Statement",
                filename: "CKR-Sales",
                columns: exportCols,
                rows: exportRows,
              })
            }
            onExcel={() =>
              exportReportToExcel({
                sheetName: "Sales",
                filename: "CKR-Sales",
                columns: exportCols,
                rows: exportRows,
              })
            }
          />
          <Button size="lg" variant="success" onClick={openNewForm}>
            <Plus className="h-5 w-5" />
            <span>{t.dashboard.addSale}</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl px-4 py-3 text-sm font-semibold border no-print flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{feedback.msg}</span>
          {feedback.saleId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setBillSaleId(feedback.saleId!)}
            >
              <FileText className="h-4 w-4" />
              <span>View / Print Bill PDF</span>
            </Button>
          )}
        </div>
      )}

      {summaries && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Today", val: summaries.daily },
            { label: "This Week", val: summaries.weekly },
            { label: "This Month", val: summaries.monthly },
            { label: "This Year", val: summaries.yearly },
          ].map((s) => (
            <Card key={s.label}>
              <CardContent className="p-3.5">
                <p className="text-xs font-semibold uppercase text-slate-500">{s.label}</p>
                <p className="text-lg font-bold text-emerald-800 mt-0.5">
                  {formatINR(s.val.amount)}
                </p>
                <p className="text-xs text-slate-600">{formatKg(s.val.kg)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Weekly Cash vs GPay Collection Strip */}
      {summaries?.weeklyMethodBreakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-emerald-800">
              Week Cash Received
            </p>
            <p className="text-base font-extrabold text-emerald-900">
              {formatINR(summaries.weeklyMethodBreakdown.cash)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-indigo-800">
              Week GPay Received
            </p>
            <p className="text-base font-extrabold text-indigo-900">
              {formatINR(summaries.weeklyMethodBreakdown.gpay)}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-sky-800">
              Week Bank Received
            </p>
            <p className="text-base font-extrabold text-sky-900">
              {formatINR(summaries.weeklyMethodBreakdown.bank)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-slate-500">
              Total Collected (Week)
            </p>
            <p className="text-base font-extrabold text-slate-900">
              {formatINR(summaries.weeklyMethodBreakdown.total)}
            </p>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="no-print">
        <CardContent className="p-4">
          <search>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <Label htmlFor="sal-q">Search</Label>
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="sal-q"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Invoice or outlet..."
                    className="pl-9"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="sal-out">Outlet / Customer</Label>
                <SelectNative
                  id="sal-out"
                  value={filterOutlet}
                  onChange={(e) => setFilterOutlet(e.target.value)}
                >
                  <option value="ALL">All Outlets & Customers</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="sal-status">Payment Status</Label>
                <SelectNative
                  id="sal-status"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PAID">Paid</option>
                  <option value="PARTIAL">Partial</option>
                  <option value="PENDING">Pending</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="sal-start">From Date</Label>
                <Input
                  id="sal-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="sal-end">To Date</Label>
                <Input
                  id="sal-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
          </search>
        </CardContent>
      </Card>

      {/* Sales Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Sales Entries ({sales.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto" role="region" aria-label="Sales list" tabIndex={0}>
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date / Invoice</th>
                  <th className="py-2.5 px-3">Shop / Outlet</th>
                  <th className="py-2.5 px-3 text-right">Qty / Rate</th>
                  <th className="py-2.5 px-3 text-right">Old Balance</th>
                  <th className="py-2.5 px-3 text-right">Bill Amt</th>
                  <th className="py-2.5 px-3 text-right">Received / Mode</th>
                  <th className="py-2.5 px-3 text-right">Total Balance</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      Loading sales...
                    </td>
                  </tr>
                ) : sales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No sales found.
                    </td>
                  </tr>
                ) : (
                  sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900">
                          {formatDateDisplay(s.saleDate)}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">{s.invoiceNo}</p>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {s.outlet.name}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p className="font-semibold">{formatKg(s.totalQuantityKg)}</p>
                        <p className="text-xs text-slate-500">{formatINR(s.ratePerKg)}/kg</p>
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-800 font-medium">
                        {formatINR(s.previousBalance)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p className="font-bold text-slate-900">{formatINR(s.finalAmount)}</p>
                        <p className="text-[11px] text-emerald-700">
                          GP: {formatINR(s.grossProfit)}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p className="font-semibold text-emerald-700">
                          {formatINR(s.amountReceived)}
                        </p>
                        <div className="mt-0.5 flex justify-end">
                          <PaymentMethodBadge method={s.primaryPaymentMethod} />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p
                          className={`font-bold ${
                            s.runningBalance > 0 ? "text-red-700" : "text-emerald-700"
                          }`}
                        >
                          {formatINR(s.runningBalance)}
                        </p>
                        {toNum(s.balanceAmount) > 0 && (
                          <p className="text-[11px] text-slate-500">
                            This bill: {formatINR(s.balanceAmount)}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          variant={
                            s.paymentStatus === "PAID"
                              ? "paid"
                              : s.paymentStatus === "PARTIAL"
                              ? "partial"
                              : "pending"
                          }
                        >
                          {t.status[s.paymentStatus]}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="View / Print Sales Bill"
                            aria-label={`Bill ${s.invoiceNo}`}
                            onClick={() => setBillSaleId(s.id)}
                          >
                            <FileText className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Bill</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Download Bill PDF"
                            aria-label={`Download PDF ${s.invoiceNo}`}
                            disabled={downloadingBillId === s.id}
                            onClick={async () => {
                              setDownloadingBillId(s.id);
                              try {
                                await fetchAndDownloadSaleBillPdf(s.id);
                              } catch (err) {
                                setFeedback({
                                  type: "err",
                                  msg: err instanceof Error ? err.message : "PDF download failed.",
                                });
                              } finally {
                                setDownloadingBillId(null);
                              }
                            }}
                          >
                            <Download className="h-4 w-4 text-slate-700" />
                          </Button>
                          {s.payments?.[0] && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              title="View Payment Receipt"
                              aria-label={`Receipt ${s.invoiceNo}`}
                              onClick={() => setReceiptPaymentId(s.payments[0].id)}
                            >
                              <Receipt className="h-4 w-4 text-amber-700" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${s.invoiceNo}`}
                            onClick={() => openEditForm(s)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${s.invoiceNo}`}
                            onClick={() => handleDelete(s)}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add / Edit Sale Modal */}
      <Dialog open={openModal} onOpenChange={setOpenModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Sale" : t.dashboard.addSale}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="f-sdate">{t.forms.date}</Label>
                <Input
                  id="f-sdate"
                  type="date"
                  required
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="f-sout" className="mb-0">
                    {t.forms.outlet}
                  </Label>
                  <button
                    type="button"
                    onClick={() => setOpenOutletModal(true)}
                    className="text-xs font-bold text-amber-700 hover:underline"
                  >
                    + New Outlet
                  </button>
                </div>
                <SelectNative
                  id="f-sout"
                  required
                  value={outletId}
                  onChange={(e) => handleOutletChange(e.target.value)}
                >
                  <option value="">Select outlet / customer...</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.type})
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>

            {/* Live Old Balance Banner */}
            {!editingId && selectedOutlet && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-amber-900">
                  Old / Previous Balance ({selectedOutlet.name})
                </span>
                <span
                  className={`font-extrabold ${
                    selectedOutletOldBalance > 0 ? "text-red-700" : "text-emerald-700"
                  }`}
                >
                  {formatINR(selectedOutletOldBalance)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor="f-sqty">{t.forms.quantityKg}</Label>
                <Input
                  id="f-sqty"
                  type="number"
                  step="0.001"
                  min="0.01"
                  required
                  inputMode="decimal"
                  value={qtyKg}
                  onChange={(e) => setQtyKg(e.target.value)}
                  placeholder="e.g. 150"
                />
              </div>
              <div>
                <Label htmlFor="f-srate">{t.forms.ratePerKg}</Label>
                <Input
                  id="f-srate"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  inputMode="decimal"
                  value={ratePerKg}
                  onChange={(e) => setRatePerKg(e.target.value)}
                  placeholder="e.g. 180"
                />
              </div>
              <div>
                <Label htmlFor="f-sdisc">{t.forms.discount}</Label>
                <Input
                  id="f-sdisc"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-emerald-900">
                {t.forms.finalAmount}
              </span>
              <span className="text-xl font-extrabold text-emerald-900">
                {formatINR(finalAmt)}
              </span>
            </div>

            {!editingId && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="f-smode">{t.forms.paymentStatus}</Label>
                    <SelectNative
                      id="f-smode"
                      value={payMode}
                      onChange={(e) =>
                        setPayMode(e.target.value as "PAID" | "PARTIAL" | "PENDING")
                      }
                    >
                      <option value="PAID">Paid (Full)</option>
                      <option value="PARTIAL">Partial Payment</option>
                      <option value="PENDING">Pending (Credit)</option>
                    </SelectNative>
                  </div>
                  <div>
                    <Label htmlFor="f-srec">{t.forms.amountReceived}</Label>
                    <Input
                      id="f-srec"
                      type="number"
                      step="0.01"
                      min="0"
                      max={finalAmt || undefined}
                      disabled={payMode !== "PARTIAL"}
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                    />
                  </div>
                </div>

                {receivedNum > 0 && (
                  <div>
                    <Label htmlFor="f-smethod">{t.forms.paymentMethod}</Label>
                    <SelectNative
                      id="f-smethod"
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as "CASH" | "UPI" | "BANK")
                      }
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">GPay</option>
                      <option value="BANK">Bank Transfer</option>
                    </SelectNative>
                  </div>
                )}

                {/* Live Total Balance Summary */}
                <div className="rounded-xl bg-slate-900 text-white px-4 py-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Old / Previous Balance</span>
                    <span>{formatINR(selectedOutletOldBalance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">+ Current Bill</span>
                    <span>{formatINR(finalAmt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">− Received Now</span>
                    <span className="text-emerald-300">−{formatINR(receivedNum)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-700 text-sm font-extrabold">
                    <span>New Total Balance</span>
                    <span className={newOutletTotalBalance > 0 ? "text-amber-300" : "text-emerald-300"}>
                      {formatINR(newOutletTotalBalance)}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div>
              <Label htmlFor="f-snotes">{t.forms.notes}</Label>
              <Textarea
                id="f-snotes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpenModal(false)}
              >
                {t.forms.cancel}
              </Button>
              <Button type="submit" variant="success" disabled={submitting}>
                {submitting ? t.forms.saving : t.forms.save}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Outlet Modal */}
      <Dialog open={openOutletModal} onOpenChange={setOpenOutletModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Customer / Outlet</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateOutlet} className="space-y-4">
            <div>
              <Label htmlFor="no-name">Outlet / Customer Name</Label>
              <Input
                id="no-name"
                required
                value={newOutletName}
                onChange={(e) => setNewOutletName(e.target.value)}
                placeholder="e.g. CKR Outlet - Feroke"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="no-type">Type</Label>
                <SelectNative
                  id="no-type"
                  value={newOutletType}
                  onChange={(e) =>
                    setNewOutletType(e.target.value as "OUTLET" | "CUSTOMER" | "WHOLESALE")
                  }
                >
                  <option value="OUTLET">Retail Outlet</option>
                  <option value="WHOLESALE">Wholesale Buyer</option>
                  <option value="CUSTOMER">Regular Customer</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="no-open">Old / Opening Balance (₹)</Label>
                <Input
                  id="no-open"
                  type="number"
                  step="0.01"
                  min="0"
                  value={newOutletOpening}
                  onChange={(e) => setNewOutletOpening(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="no-phone">Phone</Label>
              <Input
                id="no-phone"
                type="tel"
                value={newOutletPhone}
                onChange={(e) => setNewOutletPhone(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenOutletModal(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="success">
                Create Outlet
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <SaleBillDialog
        saleId={billSaleId}
        open={!!billSaleId}
        onOpenChange={(o) => !o && setBillSaleId(null)}
      />

      <PaymentReceiptDialog
        paymentId={receiptPaymentId}
        open={!!receiptPaymentId}
        onOpenChange={(o) => !o && setReceiptPaymentId(null)}
      />
    </div>
  );
}
