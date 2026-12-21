"use client";

import React, { useEffect, useState } from "react";
import { Printer, Download, Share2, Check, Copy } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  downloadPurchaseBillPdf,
  getPaymentModeLabel,
  getPurchaseBillPdfFile,
  printPurchaseBill,
  sharePdfToCustomer,
  type PurchaseBillData,
} from "@/lib/bill-pdf";
import {
  formatDateDisplay,
  formatINR,
  formatKg,
  numberToWordsINR,
} from "@/lib/utils";

export function PurchaseBillDialog({
  purchaseId,
  open,
  onOpenChange,
}: {
  purchaseId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [bill, setBill] = useState<PurchaseBillData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open || !purchaseId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setBill(null);
    fetch(`/api/purchases/${purchaseId}`)
      .then(async (res) => {
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Failed to load purchase bill.");
        return d.bill as PurchaseBillData;
      })
      .then((data) => {
        if (!cancelled) setBill(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load purchase bill.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, purchaseId]);

  const modeLabel = getPaymentModeLabel(bill?.primaryPaymentMethod ?? null);

  const buildShareText = () => {
    if (!bill) return "";
    const lines = [
      `*${bill.business.name}*`,
      "PURCHASE BILL / VOUCHER",
      `Bill No: ${bill.invoiceNo}`,
      `Date: ${formatDateDisplay(bill.purchaseDate)}`,
      `Supplier: ${bill.supplier?.name || "-"}`,
      `Qty: ${formatKg(bill.totalQuantityKg)} @ ${formatINR(bill.ratePerKg)}/KG`,
    ];
    if (bill.additionalCharges > 0) {
      lines.push(`Base Amount: ${formatINR(bill.baseAmount)}`);
      lines.push(`Charges: ${formatINR(bill.additionalCharges)}`);
    }
    lines.push(`Bill Total: ${formatINR(bill.totalAmount)}`);
    lines.push(`Old Payable: ${formatINR(bill.previousBalance)}`);
    lines.push(`Paid (${modeLabel}): ${formatINR(bill.amountPaid)}`);
    lines.push(`Total Payable Due: ${formatINR(bill.runningBalance)}`);
    if (bill.notes) lines.push(`Note: ${bill.notes}`);
    return lines.join("\n");
  };

  const handleCopy = async () => {
    const text = buildShareText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSendPdf = async () => {
    if (!bill) return;
    setSharing(true);
    try {
      const file = getPurchaseBillPdfFile(bill);
      await sharePdfToCustomer({
        file,
        title: `${bill.invoiceNo} - Purchase Bill`,
        text: buildShareText(),
        phone: bill.supplier?.phone,
      });
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Purchase Bill / Voucher</DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="py-10 text-center text-sm text-slate-500">
            Generating purchase bill...
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {bill && (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-slate-200 overflow-hidden bg-white">
              <div className="bg-amber-700 text-white px-4 py-3.5">
                <p className="font-extrabold text-lg leading-tight">
                  {bill.business.name}
                </p>
                <p className="text-xs opacity-90">{bill.business.subtitle}</p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  {bill.business.address} · Ph: {bill.business.phone}
                </p>
              </div>

              <div className="p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed border-slate-300 text-xs">
                  <div>
                    <span className="text-slate-500">Bill No: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {bill.invoiceNo}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Date: </span>
                    <span className="font-semibold text-slate-900">
                      {formatDateDisplay(bill.purchaseDate)}
                    </span>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500">
                      Supplier
                    </p>
                    <p className="text-base font-extrabold text-slate-900">
                      {bill.supplier?.name || "—"}
                    </p>
                    {bill.supplier?.phone && (
                      <p className="text-xs text-slate-600">{bill.supplier.phone}</p>
                    )}
                    {bill.supplier?.address && (
                      <p className="text-xs text-slate-500">{bill.supplier.address}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <Badge
                      variant={
                        bill.paymentStatus === "PAID"
                          ? "paid"
                          : bill.paymentStatus === "PARTIAL"
                          ? "partial"
                          : "pending"
                      }
                    >
                      {bill.paymentStatus}
                    </Badge>
                    <p className="text-[11px] text-slate-600">Mode: {modeLabel}</p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-800 text-white">
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Rate/KG</th>
                        <th className="py-2 px-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bill.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-medium text-slate-900">{it.itemName}</td>
                          <td className="py-2 px-3 text-right">{formatKg(it.quantityKg)}</td>
                          <td className="py-2 px-3 text-right">{formatINR(it.ratePerKg)}</td>
                          <td className="py-2 px-3 text-right font-bold">{formatINR(it.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden text-sm">
                  {bill.additionalCharges > 0 && (
                    <>
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100 text-xs">
                        <span className="text-slate-600">Base Amount</span>
                        <span className="font-semibold">{formatINR(bill.baseAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-100 text-xs">
                        <span className="text-slate-600">Additional Charges</span>
                        <span className="font-semibold">{formatINR(bill.additionalCharges)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-200 bg-amber-50">
                    <span className="font-bold text-slate-900">Current Purchase Bill</span>
                    <span className="text-lg font-extrabold text-amber-900">
                      {formatINR(bill.totalAmount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                    <span className="text-slate-600">Previous / Old Payable</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(bill.previousBalance)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                    <span className="text-slate-600">Amount Paid ({modeLabel})</span>
                    <span className="font-semibold text-emerald-700">
                      {formatINR(bill.amountPaid)}
                    </span>
                  </div>
                  {bill.balanceAmount > 0 && (
                    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 text-xs">
                      <span className="text-slate-600">This Bill Payable Due</span>
                      <span className="font-bold text-red-700">
                        {formatINR(bill.balanceAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-3 py-2 bg-white">
                    <span className="font-bold text-slate-700">Total Payable Due</span>
                    <span
                      className={`font-extrabold ${
                        bill.runningBalance > 0 ? "text-red-700" : "text-emerald-700"
                      }`}
                    >
                      {formatINR(bill.runningBalance)}
                    </span>
                  </div>
                </div>

                <p className="text-xs italic text-slate-600">
                  <strong className="not-italic text-slate-700">Bill In Words:</strong>{" "}
                  {numberToWordsINR(bill.totalAmount)}
                </p>

                {bill.notes && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                    <strong>Notes:</strong> {bill.notes}
                  </p>
                )}

                <div className="flex items-end justify-between pt-6 text-[11px] text-slate-500">
                  <div className="w-36 border-t border-slate-400 pt-1 text-center">
                    Supplier Signature
                  </div>
                  <div className="w-36 border-t border-slate-400 pt-1 text-center">
                    Authorized Signatory
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button type="button" onClick={() => printPurchaseBill(bill)} className="w-full">
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => downloadPurchaseBillPdf(bill)}
                className="w-full"
              >
                <Download className="h-4 w-4" />
                <span>Bill PDF</span>
              </Button>
              <Button
                type="button"
                variant="success"
                disabled={sharing}
                onClick={handleSendPdf}
                className="w-full"
              >
                <Share2 className="h-4 w-4" />
                <span>{sharing ? "Sending..." : "Send PDF"}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleCopy}
                className="w-full"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? "Copied!" : "Copy"}</span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
