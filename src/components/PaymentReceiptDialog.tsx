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
import { PaymentMethodBadge } from "@/components/PaymentMethodBadge";
import {
  downloadPaymentReceiptPdf,
  getPaymentReceiptPdfFile,
  printPaymentReceipt,
  sharePdfToCustomer,
  type ReceiptData,
} from "@/lib/bill-pdf";
import {
  formatDateDisplay,
  formatINR,
  formatKg,
  formatPaymentMethod,
  numberToWordsINR,
} from "@/lib/utils";

export type { ReceiptData };

export function PaymentReceiptDialog({
  paymentId,
  open,
  onOpenChange,
}: {
  paymentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open || !paymentId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    setReceipt(null);
    fetch(`/api/payments/${paymentId}`)
      .then(async (res) => {
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || "Failed to load receipt.");
        return d.receipt as ReceiptData;
      })
      .then((data) => {
        if (!cancelled) setReceipt(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load receipt.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, paymentId]);

  const isSupplier = receipt?.direction === "PAYMENT_TO_SUPPLIER";
  const methodLabel = formatPaymentMethod(receipt?.paymentMethod);

  const buildShareText = () => {
    if (!receipt) return "";
    const lines = [
      `*${receipt.business.name}*`,
      isSupplier ? "PAYMENT RECEIPT (SUPPLIER)" : "PAYMENT RECEIPT",
      `Receipt No: ${receipt.paymentNo}`,
      `Date: ${formatDateDisplay(receipt.paymentDate)}`,
      `${isSupplier ? "Paid To" : "Received From"}: ${receipt.party?.name || "-"}`,
      `Payment Mode: ${methodLabel}${receipt.referenceNo ? ` (Ref: ${receipt.referenceNo})` : ""}`,
    ];
    if (receipt.linkedInvoice) {
      lines.push(`Bill: ${receipt.linkedInvoice.invoiceNo} (${formatINR(receipt.linkedInvoice.totalAmount)})`);
    }
    lines.push(`Old Balance: ${formatINR(receipt.balances.previousBalance)}`);
    lines.push(`${isSupplier ? "Amount Paid" : "Amount Received"}: ${formatINR(receipt.amount)}`);
    lines.push(`Balance Pending: ${formatINR(receipt.balances.balanceAfter)}`);
    if (receipt.notes) lines.push(`Note: ${receipt.notes}`);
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

  const handleWhatsAppShare = async () => {
    if (!receipt) return;
    setSharing(true);
    try {
      const file = getPaymentReceiptPdfFile(receipt);
      await sharePdfToCustomer({
        file,
        title: `${receipt.paymentNo} - Payment Receipt`,
        text: buildShareText(),
        phone: receipt.party?.phone,
      });
    } finally {
      setSharing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isSupplier ? "Supplier Payment Receipt" : "Payment Receipt"}
          </DialogTitle>
        </DialogHeader>

        {loading && (
          <div className="py-10 text-center text-sm text-slate-500">
            Generating receipt...
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {receipt && (
          <div className="space-y-4">
            <div className="rounded-2xl border-2 border-slate-200 overflow-hidden bg-white">
              <div
                className={
                  isSupplier
                    ? "bg-amber-700 text-white px-4 py-3.5"
                    : "bg-emerald-700 text-white px-4 py-3.5"
                }
              >
                <p className="font-extrabold text-lg leading-tight">
                  {receipt.business.name}
                </p>
                <p className="text-xs opacity-90">{receipt.business.subtitle}</p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  {receipt.business.address} · Ph: {receipt.business.phone}
                </p>
              </div>

              <div className="p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed border-slate-300 text-xs">
                  <div>
                    <span className="text-slate-500">Receipt No: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {receipt.paymentNo}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Date: </span>
                    <span className="font-semibold text-slate-900">
                      {formatDateDisplay(receipt.paymentDate)}
                    </span>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase text-slate-500">
                      {isSupplier ? "Paid To (Supplier)" : "Received From (Shop / Customer)"}
                    </p>
                    <p className="text-base font-extrabold text-slate-900">
                      {receipt.party?.name || "—"}
                    </p>
                    {receipt.party?.phone && (
                      <p className="text-xs text-slate-600">{receipt.party.phone}</p>
                    )}
                    {receipt.party?.address && (
                      <p className="text-xs text-slate-500">{receipt.party.address}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      Payment Mode
                    </p>
                    <PaymentMethodBadge method={receipt.paymentMethod} />
                    {receipt.referenceNo && (
                      <p className="text-[11px] font-mono text-slate-600">
                        UTR: {receipt.referenceNo}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 overflow-hidden text-sm">
                  {receipt.linkedInvoice && (
                    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50 text-xs">
                      <span className="text-slate-600">
                        Against Bill{" "}
                        <strong className="font-mono text-slate-900">
                          {receipt.linkedInvoice.invoiceNo}
                        </strong>
                      </span>
                      <span className="font-semibold text-slate-800">
                        {formatKg(receipt.linkedInvoice.quantityKg)} ·{" "}
                        {formatINR(receipt.linkedInvoice.totalAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                    <span className="text-slate-600">Previous / Old Balance</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(receipt.balances.previousBalance)}
                    </span>
                  </div>
                  <div
                    className={`flex items-center justify-between px-3 py-2.5 border-b border-slate-200 ${
                      isSupplier ? "bg-amber-50" : "bg-emerald-50"
                    }`}
                  >
                    <span className="font-bold text-slate-900">
                      {isSupplier ? "Amount Paid" : "Amount Received"} ({methodLabel})
                    </span>
                    <span
                      className={`text-lg font-extrabold ${
                        isSupplier ? "text-amber-900" : "text-emerald-800"
                      }`}
                    >
                      {formatINR(receipt.amount)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 bg-white">
                    <span className="font-bold text-slate-700">
                      Remaining / Closing Balance
                    </span>
                    <span
                      className={`font-extrabold ${
                        receipt.balances.balanceAfter > 0
                          ? "text-red-700"
                          : "text-emerald-700"
                      }`}
                    >
                      {formatINR(receipt.balances.balanceAfter)}
                    </span>
                  </div>
                </div>

                <p className="text-xs italic text-slate-600">
                  <strong className="not-italic text-slate-700">In Words:</strong>{" "}
                  {numberToWordsINR(receipt.amount)}
                </p>

                {receipt.notes && (
                  <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                    <strong>Notes:</strong> {receipt.notes}
                  </p>
                )}

                <div className="flex items-end justify-between pt-6 text-[11px] text-slate-500">
                  <div className="w-36 border-t border-slate-400 pt-1 text-center">
                    {isSupplier ? "Supplier Signature" : "Customer Signature"}
                  </div>
                  <div className="w-36 border-t border-slate-400 pt-1 text-center">
                    Authorized Signatory
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button type="button" onClick={() => printPaymentReceipt(receipt)} className="w-full">
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => downloadPaymentReceiptPdf(receipt)}
                className="w-full"
              >
                <Download className="h-4 w-4" />
                <span>PDF</span>
              </Button>
              <Button
                type="button"
                variant="success"
                disabled={sharing}
                onClick={handleWhatsAppShare}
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
