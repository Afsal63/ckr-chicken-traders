"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Smartphone,
  Building2,
  Receipt,
  Download,
} from "lucide-react";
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
import { PaymentMethodBadge } from "@/components/PaymentMethodBadge";
import { PaymentReceiptDialog } from "@/components/PaymentReceiptDialog";
import { fetchAndDownloadPaymentPdf } from "@/lib/bill-pdf";
import { submitWithOfflineFallback } from "@/lib/offline-sync";
import {
  formatINR,
  formatDateDisplay,
  toDateInputValue,
  cn,
  round2,
  MethodBreakdown,
} from "@/lib/utils";

interface PendingParty {
  id: string;
  name: string;
  phone: string | null;
  openingBalance: number;
  invoiceBalance: number;
  outstanding: number;
}

interface PaymentRow {
  id: string;
  paymentNo: string;
  paymentDate: string;
  direction: "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER";
  amount: string | number;
  paymentMethod: string;
  referenceNo: string | null;
  notes: string | null;
  outlet: { name: string } | null;
  supplier: { name: string } | null;
}

interface TallyPeriod {
  received: MethodBreakdown;
  paidToSuppliers: MethodBreakdown;
  expenses: MethodBreakdown;
  net: MethodBreakdown;
}

export default function PaymentsPage() {
  const { t } = useApp();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [pendingOutlets, setPendingOutlets] = useState<PendingParty[]>([]);
  const [pendingSuppliers, setPendingSuppliers] = useState<PendingParty[]>([]);
  const [tally, setTally] = useState<{
    today: TallyPeriod;
    week: TallyPeriod;
    allTime: TallyPeriod;
  } | null>(null);
  const [weekSummary, setWeekSummary] = useState<{
    purchasesTotal: number;
    purchasesPaid: number;
    purchasesPending: number;
    salesTotal: number;
    salesReceived: number;
    salesPending: number;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
    paymentId?: string;
  } | null>(null);

  const [filterDir, setFilterDir] = useState("ALL");
  const [filterMethod, setFilterMethod] = useState("ALL");
  const [receiptPaymentId, setReceiptPaymentId] = useState<string | null>(null);
  const [downloadingPaymentId, setDownloadingPaymentId] = useState<string | null>(null);

  const [openModal, setOpenModal] = useState(false);
  const [direction, setDirection] = useState<"RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER">(
    "RECEIPT_FROM_OUTLET"
  );
  const [partyId, setPartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [partyOldBalance, setPartyOldBalance] = useState(0);
  const [paymentDate, setPaymentDate] = useState(toDateInputValue());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "UPI" | "BANK">("CASH");
  const [refNo, setRefNo] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (filterDir !== "ALL") sp.set("direction", filterDir);
    if (filterMethod !== "ALL") sp.set("method", filterMethod);
    const res = await fetch(`/api/payments?${sp.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setPayments(d.payments);
      setPendingOutlets(d.pendingOutlets);
      setPendingSuppliers(d.pendingSuppliers);
      setTally(d.tally);
      setWeekSummary(d.weekSummary);
    }
  }, [filterDir, filterMethod]);

  useEffect(() => {
    load();
  }, [load]);

  const startPayment = (
    dir: "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER",
    party: PendingParty
  ) => {
    setDirection(dir);
    setPartyId(party.id);
    setPartyName(party.name);
    setPartyOldBalance(party.outstanding);
    setAmount(String(party.outstanding));
    setPaymentDate(toDateInputValue());
    setMethod("CASH");
    setRefNo("");
    setNotes(dir === "PAYMENT_TO_SUPPLIER" ? "Weekly settlement" : "");
    setOpenModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await submitWithOfflineFallback({
        url: "/api/payments",
        body: {
          paymentDate,
          direction,
          amount: parseFloat(amount),
          paymentMethod: method,
          outletId: direction === "RECEIPT_FROM_OUTLET" ? partyId : null,
          supplierId: direction === "PAYMENT_TO_SUPPLIER" ? partyId : null,
          referenceNo: refNo || null,
          notes: notes || null,
        },
        offlineType: "PAYMENT",
        offlineLabel: `${
          direction === "RECEIPT_FROM_OUTLET" ? "Receipt from" : "Payment to"
        } ${partyName}: ₹${amount}`,
      });
      setOpenModal(false);
      if (res.mode === "offline-queued") {
        setFeedback({
          type: "ok",
          msg: "Offline: Payment queued for sync.",
        });
      } else {
        const createdId = (res.data as { payment?: { id?: string } })?.payment?.id;
        setFeedback({
          type: "ok",
          msg:
            direction === "PAYMENT_TO_SUPPLIER"
              ? "Supplier payment saved & receipt is ready!"
              : "Customer payment collected & receipt is ready!",
          paymentId: createdId,
        });
        if (createdId) {
          setReceiptPaymentId(createdId);
        }
      }
      load();
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Payment failed.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const amtNum = round2(parseFloat(amount) || 0);
  const newRemaining = round2(Math.max(0, partyOldBalance - amtNum));
  const netBalance = tally?.allTime.net;
  const totalSupplierDue = round2(
    pendingSuppliers.reduce((acc, s) => acc + s.outstanding, 0)
  );
  const totalOutletDue = round2(
    pendingOutlets.reduce((acc, o) => acc + o.outstanding, 0)
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          {t.nav.payments}
        </h1>
        <p className="text-sm text-slate-600">
          Collect shop dues, settle weekly supplier balances via Cash or GPay, and print/share receipts.
        </p>
      </div>

      {/* Live Cash & GPay Tally Cards */}
      {tally && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="border-l-4 border-l-emerald-600">
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                <Banknote className="h-4 w-4 text-emerald-700" />
                Cash Balance Available
              </p>
              <p
                className={cn(
                  "text-xl font-extrabold mt-1",
                  tally.allTime.net.cash >= 0 ? "text-emerald-800" : "text-red-700"
                )}
              >
                {formatINR(tally.allTime.net.cash)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                In: {formatINR(tally.allTime.received.cash)} · Out:{" "}
                {formatINR(tally.allTime.paidToSuppliers.cash + tally.allTime.expenses.cash)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-indigo-600">
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                <Smartphone className="h-4 w-4 text-indigo-700" />
                GPay Balance Available
              </p>
              <p
                className={cn(
                  "text-xl font-extrabold mt-1",
                  tally.allTime.net.gpay >= 0 ? "text-indigo-800" : "text-red-700"
                )}
              >
                {formatINR(tally.allTime.net.gpay)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                In: {formatINR(tally.allTime.received.gpay)} · Out:{" "}
                {formatINR(tally.allTime.paidToSuppliers.gpay + tally.allTime.expenses.gpay)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-sky-600">
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-sky-700" />
                Bank Balance Available
              </p>
              <p
                className={cn(
                  "text-xl font-extrabold mt-1",
                  tally.allTime.net.bank >= 0 ? "text-sky-800" : "text-red-700"
                )}
              >
                {formatINR(tally.allTime.net.bank)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                In: {formatINR(tally.allTime.received.bank)} · Out:{" "}
                {formatINR(tally.allTime.paidToSuppliers.bank + tally.allTime.expenses.bank)}
              </p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-red-600 bg-red-50/40">
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-red-800">
                Weekly Supplier Payable
              </p>
              <p className="text-xl font-extrabold text-red-700 mt-1">
                {formatINR(totalSupplierDue)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                This week due: {formatINR(weekSummary?.purchasesPending ?? 0)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm font-semibold border flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <span>{feedback.msg}</span>
          {feedback.paymentId && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setReceiptPaymentId(feedback.paymentId!)}
            >
              <Receipt className="h-4 w-4" />
              <span>View / Print Receipt</span>
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Customer Receivables */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-emerald-800">
              Pending Shop Collections ({pendingOutlets.length})
            </CardTitle>
            <span className="text-sm font-extrabold text-emerald-800">
              {formatINR(totalOutletDue)}
            </span>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingOutlets.length === 0 ? (
              <p className="text-sm text-slate-500">All customer payments settled!</p>
            ) : (
              pendingOutlets.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-100"
                >
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{o.name}</p>
                    <p className="text-xs text-slate-500">
                      {o.openingBalance > 0
                        ? `Old Bal: ${formatINR(o.openingBalance)} · Bills: ${formatINR(o.invoiceBalance)}`
                        : o.phone || "No phone"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-bold text-emerald-800">
                      {formatINR(o.outstanding)}
                    </p>
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => startPayment("RECEIPT_FROM_OUTLET", o)}
                    >
                      Collect
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Pending Supplier Payables */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-red-800">
              Weekly Supplier Dues ({pendingSuppliers.length})
            </CardTitle>
            <span className="text-sm font-extrabold text-red-700">
              {formatINR(totalSupplierDue)}
            </span>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {pendingSuppliers.length === 0 ? (
              <p className="text-sm text-slate-500">No supplier dues pending!</p>
            ) : (
              pendingSuppliers.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-100"
                >
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{s.name}</p>
                    <p className="text-xs text-slate-500">
                      {s.openingBalance > 0
                        ? `Old Bal: ${formatINR(s.openingBalance)} · Bills: ${formatINR(s.invoiceBalance)}`
                        : s.phone || "No phone"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-bold text-red-700">{formatINR(s.outstanding)}</p>
                    <Button
                      size="sm"
                      onClick={() => startPayment("PAYMENT_TO_SUPPLIER", s)}
                    >
                      Pay &amp; Receipt
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Payment Ledger */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <CardTitle>Payment Ledger ({payments.length})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <SelectNative
              value={filterDir}
              onChange={(e) => setFilterDir(e.target.value)}
              className="w-auto min-w-36"
            >
              <option value="ALL">All Types</option>
              <option value="RECEIPT_FROM_OUTLET">Received (Shops)</option>
              <option value="PAYMENT_TO_SUPPLIER">Paid (Suppliers)</option>
            </SelectNative>
            <SelectNative
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value)}
              className="w-auto min-w-32"
            >
              <option value="ALL">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI">GPay</option>
              <option value="BANK">Bank</option>
            </SelectNative>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 px-3">Date / Receipt</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Party</th>
                  <th className="py-2 px-3">Method</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No payment entries found.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <p className="font-medium">{formatDateDisplay(p.paymentDate)}</p>
                        <p className="text-xs font-mono text-slate-500">{p.paymentNo}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        {p.direction === "RECEIPT_FROM_OUTLET" ? (
                          <Badge variant="paid" className="gap-1">
                            <ArrowDownLeft className="h-3 w-3" /> Received
                          </Badge>
                        ) : (
                          <Badge variant="pending" className="gap-1">
                            <ArrowUpRight className="h-3 w-3" /> Paid
                          </Badge>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        {p.outlet?.name || p.supplier?.name || "-"}
                        {p.notes && <p className="text-xs text-slate-500">{p.notes}</p>}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col items-start gap-0.5">
                          <PaymentMethodBadge method={p.paymentMethod} />
                          {p.referenceNo && (
                            <span className="text-[11px] font-mono text-slate-500">
                              {p.referenceNo}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold">
                        {formatINR(p.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setReceiptPaymentId(p.id)}
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            <span>Receipt</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            title="Download Receipt PDF"
                            aria-label={`Download PDF ${p.paymentNo}`}
                            disabled={downloadingPaymentId === p.id}
                            onClick={async () => {
                              setDownloadingPaymentId(p.id);
                              try {
                                await fetchAndDownloadPaymentPdf(p.id);
                              } catch (err) {
                                setFeedback({
                                  type: "err",
                                  msg: err instanceof Error ? err.message : "PDF download failed.",
                                });
                              } finally {
                                setDownloadingPaymentId(null);
                              }
                            }}
                          >
                            <Download className="h-4 w-4 text-slate-700" />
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

      {/* Record Payment Modal */}
      <Dialog open={openModal} onOpenChange={setOpenModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {direction === "RECEIPT_FROM_OUTLET"
                ? `Collect Payment from ${partyName}`
                : `Pay Supplier ${partyName}`}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Available Balance Reminder for Supplier Settlement */}
            {direction === "PAYMENT_TO_SUPPLIER" && netBalance && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div
                  className={cn(
                    "rounded-xl border px-3 py-2 cursor-pointer transition-colors",
                    method === "CASH"
                      ? "bg-emerald-50 border-emerald-400"
                      : "bg-slate-50 border-slate-200"
                  )}
                  onClick={() => setMethod("CASH")}
                >
                  <p className="text-slate-600 font-semibold">Cash Available</p>
                  <p
                    className={cn(
                      "text-sm font-extrabold",
                      netBalance.cash >= 0 ? "text-emerald-800" : "text-red-700"
                    )}
                  >
                    {formatINR(netBalance.cash)}
                  </p>
                </div>
                <div
                  className={cn(
                    "rounded-xl border px-3 py-2 cursor-pointer transition-colors",
                    method === "UPI"
                      ? "bg-indigo-50 border-indigo-400"
                      : "bg-slate-50 border-slate-200"
                  )}
                  onClick={() => setMethod("UPI")}
                >
                  <p className="text-slate-600 font-semibold">GPay Available</p>
                  <p
                    className={cn(
                      "text-sm font-extrabold",
                      netBalance.gpay >= 0 ? "text-indigo-800" : "text-red-700"
                    )}
                  >
                    {formatINR(netBalance.gpay)}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pay-date">Payment Date</Label>
                <Input
                  id="pay-date"
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pay-amt">Amount (₹)</Label>
                <Input
                  id="pay-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="pay-method">Payment Method</Label>
                <SelectNative
                  id="pay-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as "CASH" | "UPI" | "BANK")}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">GPay</option>
                  <option value="BANK">Bank Transfer</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="pay-ref">
                  {method === "UPI" ? "GPay / UTR Ref (Optional)" : "Reference / UTR (Optional)"}
                </Label>
                <Input
                  id="pay-ref"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                  placeholder={method === "UPI" ? "e.g. 432198..." : ""}
                />
              </div>
            </div>

            {/* Balance Preview */}
            <div className="rounded-xl bg-slate-900 text-white px-4 py-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-300">Old / Current Balance</span>
                <span>{formatINR(partyOldBalance)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-300">
                  − {direction === "PAYMENT_TO_SUPPLIER" ? "Paying Now" : "Receiving Now"}
                </span>
                <span className="text-emerald-300">−{formatINR(amtNum)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-700 text-sm font-extrabold">
                <span>Remaining Balance</span>
                <span className={newRemaining > 0 ? "text-amber-300" : "text-emerald-300"}>
                  {formatINR(newRemaining)}
                </span>
              </div>
            </div>

            <div>
              <Label htmlFor="pay-notes">Notes</Label>
              <Textarea
                id="pay-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Weekly settlement..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : "Save & Open Receipt"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <PaymentReceiptDialog
        paymentId={receiptPaymentId}
        open={!!receiptPaymentId}
        onOpenChange={(o) => !o && setReceiptPaymentId(null)}
      />
    </div>
  );
}
