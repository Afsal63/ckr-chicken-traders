"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Phone, MapPin, History, Pencil, Receipt, FileText, Download } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PaymentMethodBadge } from "@/components/PaymentMethodBadge";
import { PaymentReceiptDialog } from "@/components/PaymentReceiptDialog";
import { PurchaseBillDialog } from "@/components/PurchaseBillDialog";
import { fetchAndDownloadPurchaseBillPdf } from "@/lib/bill-pdf";
import { formatINR, formatKg, formatDateDisplay, MethodBreakdown } from "@/lib/utils";

interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstNumber: string | null;
  openingBalance: number;
  notes: string | null;
  totalKg: number;
  totalPurchased: number;
  totalPaid: number;
  paymentBreakdown?: MethodBreakdown;
  pendingBalance: number;
  purchaseCount: number;
}

interface SupplierHistory {
  supplier: Supplier;
  summary: {
    openingBalance: number;
    invoiceBalance: number;
    totalKg: number;
    totalPurchased: number;
    totalPaid: number;
    paymentMethodBreakdown: MethodBreakdown;
    balance: number;
    avgRate: number;
  };
  purchases: Array<{
    id: string;
    invoiceNo: string;
    purchaseDate: string;
    totalQuantityKg: string | number;
    ratePerKg: string | number;
    totalAmount: string | number;
    balanceAmount: string | number;
  }>;
  payments: Array<{
    id: string;
    paymentNo: string;
    paymentDate: string;
    amount: string | number;
    paymentMethod: string;
    referenceNo: string | null;
    notes: string | null;
  }>;
}

export default function SuppliersPage() {
  const { t } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [notes, setNotes] = useState("");
  const [history, setHistory] = useState<SupplierHistory | null>(null);
  const [historyTab, setHistoryTab] = useState<"purchases" | "payments">("purchases");
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [billPurchaseId, setBillPurchaseId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/suppliers");
    if (res.ok) setSuppliers((await res.json()).suppliers);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditingId(null);
    setName("");
    setPhone("");
    setAddress("");
    setOpeningBalance("0");
    setNotes("");
    setOpenAdd(true);
  };

  const openEditModal = (s: Supplier) => {
    setEditingId(s.id);
    setName(s.name);
    setPhone(s.phone || "");
    setAddress(s.address || "");
    setOpeningBalance(String(s.openingBalance || 0));
    setNotes(s.notes || "");
    setOpenAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    const payload = {
      name,
      phone,
      address,
      openingBalance: parseFloat(openingBalance) || 0,
      notes,
    };
    const res = editingId
      ? await fetch(`/api/suppliers/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      : await fetch("/api/suppliers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
    if (res.ok) {
      setOpenAdd(false);
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErrorMsg(data.error || "Could not save supplier.");
    }
  };

  const openHistory = async (id: string, tab: "purchases" | "payments" = "purchases") => {
    setHistoryTab(tab);
    const res = await fetch(`/api/suppliers/${id}?all=true`);
    if (res.ok) setHistory(await res.json());
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.suppliers}
          </h1>
          <p className="text-sm text-slate-600">
            Manage suppliers, old opening balances, Cash/GPay payments, and printable payment receipts.
          </p>
        </div>
        <Button size="lg" onClick={openCreateModal}>
          <Plus className="h-5 w-5" />
          <span>Add Supplier</span>
        </Button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers.map((s) => (
          <Card key={s.id}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between gap-2">
                <span className="truncate">{s.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-xs font-medium text-slate-500">
                    {s.purchaseCount} orders
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${s.name}`}
                    onClick={() => openEditModal(s)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs text-slate-600 space-y-1">
                {s.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" /> {s.phone}
                  </p>
                )}
                {s.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" /> {s.address}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Purchased</p>
                  <p className="font-bold">{formatINR(s.totalPurchased)}</p>
                  <p className="text-xs text-slate-500">{formatKg(s.totalKg)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Pending Payable</p>
                  <p className="font-bold text-red-700">{formatINR(s.pendingBalance)}</p>
                  {s.openingBalance > 0 && (
                    <p className="text-[11px] text-amber-800">
                      Old Bal: {formatINR(s.openingBalance)}
                    </p>
                  )}
                </div>
              </div>

              {s.paymentBreakdown && s.paymentBreakdown.total > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5 text-slate-700">
                  <span>
                    Cash: <strong className="text-emerald-700">{formatINR(s.paymentBreakdown.cash)}</strong>
                  </span>
                  <span>
                    GPay: <strong className="text-indigo-700">{formatINR(s.paymentBreakdown.gpay)}</strong>
                  </span>
                  {s.paymentBreakdown.bank > 0 && (
                    <span>
                      Bank: <strong className="text-sky-700">{formatINR(s.paymentBreakdown.bank)}</strong>
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openHistory(s.id, "purchases")}
                >
                  <History className="h-4 w-4" />
                  <span>Purchases</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openHistory(s.id, "payments")}
                >
                  <Receipt className="h-4 w-4 text-amber-700" />
                  <span>Receipts</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Add / Edit Supplier Modal */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Supplier / Old Balance" : "Add New Supplier"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <Label htmlFor="sup-name">Supplier Name</Label>
              <Input
                id="sup-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="sup-phone">Phone</Label>
                <Input
                  id="sup-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="sup-open">Old / Opening Balance (₹)</Label>
                <Input
                  id="sup-open"
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="sup-addr">Address</Label>
              <Input
                id="sup-addr"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="sup-notes">Notes</Label>
              <Textarea
                id="sup-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingId ? "Save Changes" : "Save Supplier"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier History & Receipts Modal */}
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{history?.supplier.name} – Account &amp; Receipts</DialogTitle>
          </DialogHeader>
          {history && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-100">
                  <p className="text-xs text-amber-800">Old Balance</p>
                  <p className="font-bold text-amber-900">
                    {formatINR(history.summary.openingBalance)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="text-xs text-slate-500">Purchased</p>
                  <p className="font-bold">{formatINR(history.summary.totalPurchased)}</p>
                  <p className="text-[11px] text-slate-500">{formatKg(history.summary.totalKg)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50">
                  <p className="text-xs text-emerald-800">Cash / GPay Paid</p>
                  <p className="text-[11px] font-bold text-emerald-900">
                    C: {formatINR(history.summary.paymentMethodBreakdown.cash)}
                  </p>
                  <p className="text-[11px] font-bold text-indigo-800">
                    G: {formatINR(history.summary.paymentMethodBreakdown.gpay)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-red-50">
                  <p className="text-xs text-red-700">Total Payable</p>
                  <p className="font-bold text-red-800">
                    {formatINR(history.summary.balance)}
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setHistoryTab("purchases")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                    historyTab === "purchases" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"
                  }`}
                >
                  Purchases ({history.purchases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("payments")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                    historyTab === "payments" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"
                  }`}
                >
                  Payments &amp; Receipts ({history.payments.length})
                </button>
              </div>

              {historyTab === "purchases" ? (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border rounded-xl">
                  {history.purchases.length === 0 ? (
                    <p className="p-4 text-center text-sm text-slate-500">No purchases yet.</p>
                  ) : (
                    history.purchases.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-2 text-sm">
                        <div>
                          <p className="font-semibold">{formatDateDisplay(p.purchaseDate)}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {p.invoiceNo} · {formatKg(p.totalQuantityKg)} @ {formatINR(p.ratePerKg)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <p className="font-bold">{formatINR(p.totalAmount)}</p>
                            <p className="text-xs text-red-700">
                              Due: {formatINR(p.balanceAmount)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setBillPurchaseId(p.id)}
                          >
                            <FileText className="h-3.5 w-3.5 text-amber-700" />
                            <span>Bill</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            title="Download Purchase Bill PDF"
                            onClick={() => fetchAndDownloadPurchaseBillPdf(p.id)}
                          >
                            <Download className="h-4 w-4 text-slate-700" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border rounded-xl">
                  {history.payments.length === 0 ? (
                    <p className="p-4 text-center text-sm text-slate-500">No payments yet.</p>
                  ) : (
                    history.payments.map((pay) => (
                      <div key={pay.id} className="p-3 flex items-center justify-between gap-2 text-sm">
                        <div>
                          <p className="font-semibold">{formatDateDisplay(pay.paymentDate)}</p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-xs font-mono text-slate-500">{pay.paymentNo}</span>
                            <PaymentMethodBadge method={pay.paymentMethod} />
                          </div>
                          {pay.notes && <p className="text-xs text-slate-500 mt-0.5">{pay.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <p className="font-bold text-slate-900">{formatINR(pay.amount)}</p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setReceiptPaymentId(pay.id)}
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            <span>Receipt</span>
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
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
