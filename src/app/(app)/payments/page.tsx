"use client";

import React, { useEffect, useState, useCallback } from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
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
import { submitWithOfflineFallback } from "@/lib/offline-sync";
import { formatINR, formatDateDisplay, toDateInputValue } from "@/lib/utils";

interface PendingParty {
  id: string;
  name: string;
  phone: string | null;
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

export default function PaymentsPage() {
  const { t } = useApp();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [pendingOutlets, setPendingOutlets] = useState<PendingParty[]>([]);
  const [pendingSuppliers, setPendingSuppliers] = useState<PendingParty[]>([]);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [openModal, setOpenModal] = useState(false);
  const [direction, setDirection] = useState<"RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER">(
    "RECEIPT_FROM_OUTLET"
  );
  const [partyId, setPartyId] = useState("");
  const [partyName, setPartyName] = useState("");
  const [paymentDate, setPaymentDate] = useState(toDateInputValue());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"CASH" | "UPI" | "BANK">("CASH");
  const [refNo, setRefNo] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/payments");
    if (res.ok) {
      const d = await res.json();
      setPayments(d.payments);
      setPendingOutlets(d.pendingOutlets);
      setPendingSuppliers(d.pendingSuppliers);
    }
  }, []);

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
    setAmount(String(party.outstanding));
    setPaymentDate(toDateInputValue());
    setMethod("CASH");
    setRefNo("");
    setNotes("");
    setOpenModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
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
      setFeedback({
        type: "ok",
        msg:
          res.mode === "offline-queued"
            ? "Offline: Payment queued for sync."
            : "Payment recorded & invoice balances updated!",
      });
      load();
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Payment failed.",
      });
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          {t.nav.payments}
        </h1>
        <p className="text-sm text-slate-600">
          Collect pending payments from outlets/customers and settle supplier dues.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-sm font-semibold border ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pending Customer Receivables */}
        <Card>
          <CardHeader>
            <CardTitle className="text-emerald-800">
              Pending Customer Collections ({pendingOutlets.length})
            </CardTitle>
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
                    <p className="text-xs text-slate-500">{o.phone || "No phone"}</p>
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
          <CardHeader>
            <CardTitle className="text-red-800">
              Pending Supplier Payments ({pendingSuppliers.length})
            </CardTitle>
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
                    <p className="text-xs text-slate-500">{s.phone || "No phone"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-bold text-red-700">{formatINR(s.outstanding)}</p>
                    <Button
                      size="sm"
                      onClick={() => startPayment("PAYMENT_TO_SUPPLIER", s)}
                    >
                      Pay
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
        <CardHeader>
          <CardTitle>Payment Ledger ({payments.length})</CardTitle>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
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
                      {p.paymentMethod} {p.referenceNo ? `(${p.referenceNo})` : ""}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold">
                      {formatINR(p.amount)}
                    </td>
                  </tr>
                ))}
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
                <Label htmlFor="pay-method">Method</Label>
                <SelectNative
                  id="pay-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as "CASH" | "UPI" | "BANK")}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK">Bank Transfer</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="pay-ref">Reference / UTR (Optional)</Label>
                <Input
                  id="pay-ref"
                  value={refNo}
                  onChange={(e) => setRefNo(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="pay-notes">Notes</Label>
              <Textarea
                id="pay-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenModal(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Payment</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
