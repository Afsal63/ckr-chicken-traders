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
import { PurchaseBillDialog } from "@/components/PurchaseBillDialog";
import { fetchAndDownloadPurchaseBillPdf } from "@/lib/bill-pdf";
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

interface Supplier {
  id: string;
  name: string;
  phone?: string | null;
  openingBalance: number;
  pendingBalance: number;
}

interface PurchasePayment {
  id: string;
  paymentNo: string;
  amount: string | number;
  paymentMethod: string;
  paymentDate: string;
}

interface PurchaseRow {
  id: string;
  invoiceNo: string;
  purchaseDate: string;
  supplierId: string;
  supplier: { id: string; name: string; openingBalance?: string | number };
  totalQuantityKg: string | number;
  ratePerKg: string | number;
  baseAmount: string | number;
  additionalCharges: string | number;
  totalAmount: string | number;
  amountPaid: string | number;
  balanceAmount: string | number;
  previousBalance: number;
  runningBalance: number;
  primaryPaymentMethod: string | null;
  payments: PurchasePayment[];
  paymentStatus: "PAID" | "PARTIAL" | "PENDING";
  notes: string | null;
}

interface SummaryTotals {
  daily: { amount: number; kg: number };
  weekly: { amount: number; kg: number; pending?: number };
  monthly: { amount: number; kg: number };
  yearly: { amount: number; kg: number };
  weeklyMethodBreakdown?: MethodBreakdown;
}

export default function PurchasesPage() {
  const { t } = useApp();
  const searchParams = useSearchParams();
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [summaries, setSummaries] = useState<SummaryTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string; purchaseId?: string } | null>(null);
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [billPurchaseId, setBillPurchaseId] = useState<string | null>(null);
  const [downloadingBillId, setDownloadingBillId] = useState<string | null>(null);

  // Filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filterSupplier, setFilterSupplier] = useState("ALL");
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");

  // Form Modal
  const [openModal, setOpenModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [purchaseDate, setPurchaseDate] = useState(toDateInputValue());
  const [supplierId, setSupplierId] = useState("");
  const [qtyKg, setQtyKg] = useState("");
  const [ratePerKg, setRatePerKg] = useState("");
  const [addCharges, setAddCharges] = useState("0");
  const [payMode, setPayMode] = useState<"PAID" | "PARTIAL" | "PENDING">("PAID");
  const [amountPaid, setAmountPaid] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI" | "BANK">("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Inline Add Supplier Modal
  const [openSupModal, setOpenSupModal] = useState(false);
  const [newSupName, setNewSupName] = useState("");
  const [newSupPhone, setNewSupPhone] = useState("");
  const [newSupOpening, setNewSupOpening] = useState("0");

  const baseAmt = round2((parseFloat(qtyKg) || 0) * (parseFloat(ratePerKg) || 0));
  const totalAmt = round2(baseAmt + (parseFloat(addCharges) || 0));

  useEffect(() => {
    if (payMode === "PAID") {
      setAmountPaid(totalAmt > 0 ? String(totalAmt) : "0");
    } else if (payMode === "PENDING") {
      setAmountPaid("0");
    }
  }, [payMode, totalAmt]);

  const paidNum = Math.min(round2(parseFloat(amountPaid) || 0), totalAmt);
  const balanceNum = round2(Math.max(0, totalAmt - paidNum));

  const selectedSupplier = suppliers.find((s) => s.id === supplierId);
  const selectedSupplierOldBalance = round2(selectedSupplier?.pendingBalance ?? 0);
  const newSupplierTotalBalance = round2(selectedSupplierOldBalance + balanceNum);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("start", startDate);
      if (endDate) params.set("end", endDate);
      if (filterSupplier !== "ALL") params.set("supplierId", filterSupplier);
      if (filterStatus !== "ALL") params.set("status", filterStatus);
      if (searchQ) params.set("q", searchQ);

      const [purRes, supRes] = await Promise.all([
        fetch(`/api/purchases?${params.toString()}`),
        fetch("/api/suppliers"),
      ]);
      if (purRes.ok) {
        const d = await purRes.json();
        setPurchases(d.purchases);
        setSummaries(d.summaries);
      }
      if (supRes.ok) {
        const s = await supRes.json();
        setSuppliers(s.suppliers);
        if (s.suppliers.length > 0) {
          setSupplierId((prev) => prev || s.suppliers[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, filterSupplier, filterStatus, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      openNewForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openNewForm = () => {
    setEditingId(null);
    setPurchaseDate(toDateInputValue());
    if (suppliers.length > 0 && !supplierId) setSupplierId(suppliers[0].id);
    setQtyKg("");
    setRatePerKg("");
    setAddCharges("0");
    setPayMode("PENDING");
    setAmountPaid("0");
    setPaymentMethod("CASH");
    setNotes("");
    setOpenModal(true);
  };

  const openEditForm = (p: PurchaseRow) => {
    setEditingId(p.id);
    setPurchaseDate(toDateInputValue(new Date(p.purchaseDate)));
    setSupplierId(p.supplierId);
    setQtyKg(String(toNum(p.totalQuantityKg)));
    setRatePerKg(String(toNum(p.ratePerKg)));
    setAddCharges(String(toNum(p.additionalCharges)));
    setNotes(p.notes || "");
    setOpenModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      if (editingId) {
        const res = await fetch(`/api/purchases/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            purchaseDate,
            supplierId,
            totalQuantityKg: parseFloat(qtyKg),
            ratePerKg: parseFloat(ratePerKg),
            additionalCharges: parseFloat(addCharges) || 0,
            notes,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Update failed");
        setFeedback({ type: "ok", msg: "Purchase updated with audit log." });
      } else {
        const result = await submitWithOfflineFallback({
          url: "/api/purchases",
          body: {
            purchaseDate,
            supplierId,
            totalQuantityKg: parseFloat(qtyKg),
            ratePerKg: parseFloat(ratePerKg),
            additionalCharges: parseFloat(addCharges) || 0,
            amountPaid: paidNum,
            paymentMethod,
            notes,
          },
          offlineType: "PURCHASE",
          offlineLabel: `Purchase ${qtyKg} KG @ ₹${ratePerKg}`,
        });
        if (result.mode === "offline-queued") {
          setFeedback({
            type: "ok",
            msg: "Offline: Purchase saved in sync queue. It will upload automatically when online.",
          });
        } else {
          const createdId = (result.data as { purchase?: { id?: string } })?.purchase?.id;
          setFeedback({
            type: "ok",
            msg: "Purchase saved successfully!",
            purchaseId: createdId,
          });
        }
      }
      setOpenModal(false);
      loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Could not save purchase.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (p: PurchaseRow) => {
    if (!confirm(`Delete purchase ${p.invoiceNo} (${formatINR(p.totalAmount)})?`)) return;
    setFeedback(null);
    const res = await fetch(`/api/purchases/${p.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: data.error || "Delete failed." });
      return;
    }
    setFeedback({ type: "ok", msg: `Deleted ${p.invoiceNo} and logged in audit trail.` });
    loadData();
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newSupName,
        phone: newSupPhone,
        openingBalance: parseFloat(newSupOpening) || 0,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      const created: Supplier = {
        ...data.supplier,
        openingBalance: toNum(data.supplier.openingBalance),
        pendingBalance: toNum(data.supplier.openingBalance),
      };
      setSuppliers((prev) => [...prev, created]);
      setSupplierId(created.id);
      setNewSupName("");
      setNewSupPhone("");
      setNewSupOpening("0");
      setOpenSupModal(false);
    } else {
      setFeedback({ type: "err", msg: data.error || "Could not create supplier." });
    }
  };

  const exportCols = [
    { header: "Date", key: "date" },
    { header: "Invoice", key: "invoice" },
    { header: "Supplier", key: "supplier" },
    { header: "Qty (KG)", key: "qty", align: "right" as const },
    { header: "Old Balance", key: "oldBal", align: "right" as const },
    { header: "Bill Total", key: "total", align: "right" as const },
    { header: "Paid", key: "paid", align: "right" as const },
    { header: "Method", key: "method" },
    { header: "Bill Due", key: "balance", align: "right" as const },
    { header: "Total Payable", key: "totalBal", align: "right" as const },
    { header: "Status", key: "status" },
  ];

  const exportRows = purchases.map((p) => ({
    date: formatDateDisplay(p.purchaseDate),
    invoice: p.invoiceNo,
    supplier: p.supplier.name,
    qty: toNum(p.totalQuantityKg),
    oldBal: formatINR(p.previousBalance),
    total: formatINR(p.totalAmount),
    paid: formatINR(p.amountPaid),
    method: p.primaryPaymentMethod === "MIXED" ? "Cash + GPay" : p.primaryPaymentMethod ? formatPaymentMethod(p.primaryPaymentMethod) : "Credit",
    balance: formatINR(p.balanceAmount),
    totalBal: formatINR(p.runningBalance),
    status: p.paymentStatus,
  }));

  return (
    <div className="space-y-5">
      <PrintHeader
        title="Purchase Register Statement"
        dateRange={startDate || endDate ? `${startDate || "..."} to ${endDate || "..."}` : "All Dates"}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.purchases}
          </h1>
          <p className="text-sm text-slate-600">
            Record chicken purchases, track old supplier balances, Cash/GPay payments &amp; receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportBar
            onPdf={() =>
              exportReportToPDF({
                title: "Purchase Statement",
                filename: "CKR-Purchases",
                columns: exportCols,
                rows: exportRows,
              })
            }
            onExcel={() =>
              exportReportToExcel({
                sheetName: "Purchases",
                filename: "CKR-Purchases",
                columns: exportCols,
                rows: exportRows,
              })
            }
          />
          <Button size="lg" onClick={openNewForm}>
            <Plus className="h-5 w-5" />
            <span>{t.dashboard.addPurchase}</span>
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
          {feedback.purchaseId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setBillPurchaseId(feedback.purchaseId!)}
            >
              <FileText className="h-4 w-4" />
              <span>View / Print / Send Bill PDF</span>
            </Button>
          )}
        </div>
      )}

      {/* Daily / Weekly / Monthly / Yearly Summaries */}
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
                <p className="text-lg font-bold text-slate-900 mt-0.5">
                  {formatINR(s.val.amount)}
                </p>
                <p className="text-xs text-slate-600">{formatKg(s.val.kg)}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Weekly Cash vs GPay Paid Strip */}
      {summaries?.weeklyMethodBreakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-emerald-800">
              Week Cash Paid
            </p>
            <p className="text-base font-extrabold text-emerald-900">
              {formatINR(summaries.weeklyMethodBreakdown.cash)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-indigo-800">
              Week GPay Paid
            </p>
            <p className="text-base font-extrabold text-indigo-900">
              {formatINR(summaries.weeklyMethodBreakdown.gpay)}
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-sky-800">
              Week Bank Paid
            </p>
            <p className="text-base font-extrabold text-sky-900">
              {formatINR(summaries.weeklyMethodBreakdown.bank)}
            </p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold uppercase text-red-800">
              Week Pending Settlement
            </p>
            <p className="text-base font-extrabold text-red-900">
              {formatINR(summaries.weekly.pending ?? 0)}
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
                <Label htmlFor="pur-q">Search</Label>
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="pur-q"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Invoice or supplier..."
                    className="pl-9"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="pur-sup">Supplier</Label>
                <SelectNative
                  id="pur-sup"
                  value={filterSupplier}
                  onChange={(e) => setFilterSupplier(e.target.value)}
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
                <Label htmlFor="pur-status">Payment Status</Label>
                <SelectNative
                  id="pur-status"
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
                <Label htmlFor="pur-start">From Date</Label>
                <Input
                  id="pur-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pur-end">To Date</Label>
                <Input
                  id="pur-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
          </search>
        </CardContent>
      </Card>

      {/* Purchases Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Purchase Entries ({purchases.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto" role="region" aria-label="Purchases list" tabIndex={0}>
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date / Invoice</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3 text-right">Qty / Rate</th>
                  <th className="py-2.5 px-3 text-right">Old Balance</th>
                  <th className="py-2.5 px-3 text-right">Bill Total</th>
                  <th className="py-2.5 px-3 text-right">Paid / Mode</th>
                  <th className="py-2.5 px-3 text-right">Total Payable</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      Loading purchases...
                    </td>
                  </tr>
                ) : purchases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No purchases found.
                    </td>
                  </tr>
                ) : (
                  purchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-slate-900">
                          {formatDateDisplay(p.purchaseDate)}
                        </p>
                        <p className="text-xs text-slate-500 font-mono">{p.invoiceNo}</p>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {p.supplier.name}
                        {p.notes && (
                          <p className="text-xs text-slate-500 truncate max-w-48">{p.notes}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p className="font-semibold">{formatKg(p.totalQuantityKg)}</p>
                        <p className="text-xs text-slate-500">{formatINR(p.ratePerKg)}/kg</p>
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-800 font-medium">
                        {formatINR(p.previousBalance)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                        {formatINR(p.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p className="font-semibold text-emerald-700">
                          {formatINR(p.amountPaid)}
                        </p>
                        <div className="mt-0.5 flex justify-end">
                          <PaymentMethodBadge method={p.primaryPaymentMethod} />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <p
                          className={`font-bold ${
                            p.runningBalance > 0 ? "text-red-700" : "text-emerald-700"
                          }`}
                        >
                          {formatINR(p.runningBalance)}
                        </p>
                        {toNum(p.balanceAmount) > 0 && (
                          <p className="text-[11px] text-slate-500">
                            This bill: {formatINR(p.balanceAmount)}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          variant={
                            p.paymentStatus === "PAID"
                              ? "paid"
                              : p.paymentStatus === "PARTIAL"
                              ? "partial"
                              : "pending"
                          }
                        >
                          {t.status[p.paymentStatus]}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            title="View / Print / Send Purchase Bill"
                            aria-label={`Bill ${p.invoiceNo}`}
                            onClick={() => setBillPurchaseId(p.id)}
                          >
                            <FileText className="h-3.5 w-3.5 text-amber-700" />
                            <span>Bill</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Download Purchase Bill PDF"
                            aria-label={`Download PDF ${p.invoiceNo}`}
                            disabled={downloadingBillId === p.id}
                            onClick={async () => {
                              setDownloadingBillId(p.id);
                              try {
                                await fetchAndDownloadPurchaseBillPdf(p.id);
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
                          {p.payments?.[0] && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              title="View Supplier Receipt"
                              aria-label={`Receipt ${p.invoiceNo}`}
                              onClick={() => setReceiptPaymentId(p.payments[0].id)}
                            >
                              <Receipt className="h-4 w-4 text-amber-700" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${p.invoiceNo}`}
                            onClick={() => openEditForm(p)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${p.invoiceNo}`}
                            onClick={() => handleDelete(p)}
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

      {/* Add / Edit Purchase Modal */}
      <Dialog open={openModal} onOpenChange={setOpenModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Purchase" : t.dashboard.addPurchase}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="f-pdate">{t.forms.date}</Label>
                <Input
                  id="f-pdate"
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="f-psup" className="mb-0">
                    {t.forms.supplier}
                  </Label>
                  <button
                    type="button"
                    onClick={() => setOpenSupModal(true)}
                    className="text-xs font-bold text-amber-700 hover:underline"
                  >
                    + New Supplier
                  </button>
                </div>
                <SelectNative
                  id="f-psup"
                  required
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>

            {/* Live Old Balance Banner */}
            {!editingId && selectedSupplier && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between text-sm">
                <span className="font-semibold text-amber-900">
                  Old / Previous Payable ({selectedSupplier.name})
                </span>
                <span
                  className={`font-extrabold ${
                    selectedSupplierOldBalance > 0 ? "text-red-700" : "text-emerald-700"
                  }`}
                >
                  {formatINR(selectedSupplierOldBalance)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor="f-pqty">{t.forms.quantityKg}</Label>
                <Input
                  id="f-pqty"
                  type="number"
                  step="0.001"
                  min="0.01"
                  required
                  inputMode="decimal"
                  value={qtyKg}
                  onChange={(e) => setQtyKg(e.target.value)}
                  placeholder="e.g. 500"
                />
              </div>
              <div>
                <Label htmlFor="f-prate">{t.forms.ratePerKg}</Label>
                <Input
                  id="f-prate"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  inputMode="decimal"
                  value={ratePerKg}
                  onChange={(e) => setRatePerKg(e.target.value)}
                  placeholder="e.g. 150"
                />
              </div>
              <div>
                <Label htmlFor="f-padd">{t.forms.additionalCharges}</Label>
                <Input
                  id="f-padd"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={addCharges}
                  onChange={(e) => setAddCharges(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-amber-900">
                {t.forms.totalAmount}
              </span>
              <span className="text-xl font-extrabold text-amber-900">
                {formatINR(totalAmt)}
              </span>
            </div>

            {!editingId && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="f-pmode">{t.forms.paymentStatus}</Label>
                    <SelectNative
                      id="f-pmode"
                      value={payMode}
                      onChange={(e) =>
                        setPayMode(e.target.value as "PAID" | "PARTIAL" | "PENDING")
                      }
                    >
                      <option value="PENDING">Pending (Weekly Settlement)</option>
                      <option value="PARTIAL">Partial Payment</option>
                      <option value="PAID">Paid (Full)</option>
                    </SelectNative>
                  </div>
                  <div>
                    <Label htmlFor="f-ppaid">{t.forms.amountPaid}</Label>
                    <Input
                      id="f-ppaid"
                      type="number"
                      step="0.01"
                      min="0"
                      max={totalAmt || undefined}
                      disabled={payMode !== "PARTIAL"}
                      value={amountPaid}
                      onChange={(e) => setAmountPaid(e.target.value)}
                    />
                  </div>
                </div>

                {paidNum > 0 && (
                  <div>
                    <Label htmlFor="f-pmethod">{t.forms.paymentMethod}</Label>
                    <SelectNative
                      id="f-pmethod"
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

                {/* Live Total Payable Summary */}
                <div className="rounded-xl bg-slate-900 text-white px-4 py-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Old / Previous Payable</span>
                    <span>{formatINR(selectedSupplierOldBalance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">+ Current Purchase Bill</span>
                    <span>{formatINR(totalAmt)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">− Paid Now</span>
                    <span className="text-emerald-300">−{formatINR(paidNum)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-700 text-sm font-extrabold">
                    <span>New Total Payable</span>
                    <span className={newSupplierTotalBalance > 0 ? "text-amber-300" : "text-emerald-300"}>
                      {formatINR(newSupplierTotalBalance)}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div>
              <Label htmlFor="f-pnotes">{t.forms.notes}</Label>
              <Textarea
                id="f-pnotes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks (e.g. weekly settlement)..."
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
              <Button type="submit" disabled={submitting}>
                {submitting ? t.forms.saving : t.forms.save}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Supplier Modal */}
      <Dialog open={openSupModal} onOpenChange={setOpenSupModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Supplier</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSupplier} className="space-y-4">
            <div>
              <Label htmlFor="ns-name">Supplier Name</Label>
              <Input
                id="ns-name"
                required
                value={newSupName}
                onChange={(e) => setNewSupName(e.target.value)}
                placeholder="e.g. Kerala Farm Broilers"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="ns-phone">Phone Number</Label>
                <Input
                  id="ns-phone"
                  type="tel"
                  value={newSupPhone}
                  onChange={(e) => setNewSupPhone(e.target.value)}
                  placeholder="+91 ..."
                />
              </div>
              <div>
                <Label htmlFor="ns-open">Old / Opening Balance (₹)</Label>
                <Input
                  id="ns-open"
                  type="number"
                  step="0.01"
                  min="0"
                  value={newSupOpening}
                  onChange={(e) => setNewSupOpening(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenSupModal(false)}>
                Cancel
              </Button>
              <Button type="submit">Add Supplier</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <PurchaseBillDialog
        purchaseId={billPurchaseId}
        open={!!billPurchaseId}
        onOpenChange={(o) => !o && setBillPurchaseId(null)}
      />

      <PaymentReceiptDialog
        paymentId={receiptPaymentId}
        open={!!receiptPaymentId}
        onOpenChange={(o) => !o && setReceiptPaymentId(null)}
      />
    </div>
  );
}
