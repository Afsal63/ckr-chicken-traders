"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Package, AlertTriangle, Scale } from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, SelectNative, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatINR, formatKg, formatDateDisplay, toDateInputValue } from "@/lib/utils";

interface InventoryData {
  stock: {
    remainingKg: number;
    stockValue: number;
    avgCostPerKg: number;
    batchCount: number;
  };
  settings: {
    costingMethod: string;
    inventoryTrackingEnabled: boolean;
  };
  openBatches: Array<{
    id: string;
    quantityKg: string | number;
    remainingQtyKg: string | number;
    unitCostPerKg: string | number;
    purchase: {
      invoiceNo: string;
      purchaseDate: string;
      supplier: { name: string };
    };
  }>;
  wastageRecords: Array<{
    id: string;
    wastageDate: string;
    quantityKg: string | number;
    reason: string;
    costValue: string | number;
    notes: string | null;
  }>;
  adjustments: Array<{
    id: string;
    adjustmentDate: string;
    adjustmentType: string;
    quantityKg: string | number;
    totalCost: string | number;
    reason: string;
  }>;
}

export default function InventoryPage() {
  const { t } = useApp();
  const [data, setData] = useState<InventoryData | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Wastage Modal
  const [openWastage, setOpenWastage] = useState(false);
  const [wDate, setWDate] = useState(toDateInputValue());
  const [wQty, setWQty] = useState("");
  const [wReason, setWReason] = useState("WEIGHT_SHRINKAGE");
  const [wNotes, setWNotes] = useState("");

  // Adjustment Modal
  const [openAdj, setOpenAdj] = useState(false);
  const [aDate, setADate] = useState(toDateInputValue());
  const [aType, setAType] = useState<"INCREASE" | "DECREASE">("DECREASE");
  const [aQty, setAQty] = useState("");
  const [aReason, setAReason] = useState("Scale weight difference");

  const load = useCallback(async () => {
    const res = await fetch("/api/inventory");
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "WASTAGE",
        date: wDate,
        quantityKg: parseFloat(wQty),
        reason: wReason,
        notes: wNotes,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: json.error || "Failed to record wastage" });
      return;
    }
    setOpenWastage(false);
    setWQty("");
    setWNotes("");
    setFeedback({ type: "ok", msg: "Wastage recorded & FIFO stock updated." });
    load();
  };

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "ADJUSTMENT",
        date: aDate,
        adjustmentType: aType,
        quantityKg: parseFloat(aQty),
        reason: aReason,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setFeedback({ type: "err", msg: json.error || "Failed to adjust stock" });
      return;
    }
    setOpenAdj(false);
    setAQty("");
    setFeedback({ type: "ok", msg: "Stock adjustment saved." });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.inventory}
          </h1>
          <p className="text-sm text-slate-600">
            Live FIFO chicken stock batches, weight shrinkage, and wastage tracking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setOpenAdj(true)}>
            <Scale className="h-4 w-4" />
            <span>Stock Adjustment</span>
          </Button>
          <Button variant="destructive" onClick={() => setOpenWastage(true)}>
            <AlertTriangle className="h-4 w-4" />
            <span>Record Wastage</span>
          </Button>
        </div>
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

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border-l-4 border-l-amber-600">
              <CardContent className="p-4 flex items-center gap-3">
                <Package className="h-8 w-8 text-amber-700" />
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Remaining Stock
                  </p>
                  <p className="text-2xl font-bold">{formatKg(data.stock.remainingKg)}</p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Stock Value ({data.settings.costingMethod})
                </p>
                <p className="text-2xl font-bold">{formatINR(data.stock.stockValue)}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Avg Landed Cost / KG
                </p>
                <p className="text-2xl font-bold">{formatINR(data.stock.avgCostPerKg)}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Open Stock Batches (FIFO Queue)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 px-3">Purchase Date</th>
                      <th className="py-2 px-3">Invoice</th>
                      <th className="py-2 px-3">Supplier</th>
                      <th className="py-2 px-3 text-right">Bought (KG)</th>
                      <th className="py-2 px-3 text-right">Remaining (KG)</th>
                      <th className="py-2 px-3 text-right">Cost / KG</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.openBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2.5 px-3">
                          {formatDateDisplay(b.purchase.purchaseDate)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs">
                          {b.purchase.invoiceNo}
                        </td>
                        <td className="py-2.5 px-3 font-medium">
                          {b.purchase.supplier.name}
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatKg(b.quantityKg)}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-amber-800">
                          {formatKg(b.remainingQtyKg)}
                        </td>
                        <td className="py-2.5 px-3 text-right">{formatINR(b.unitCostPerKg)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Wastage & Shrinkage Records</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.wastageRecords.length === 0 ? (
                  <p className="text-sm text-slate-500">No wastage recorded.</p>
                ) : (
                  data.wastageRecords.map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100"
                    >
                      <div>
                        <p className="font-semibold text-sm">
                          {w.reason.replaceAll("_", " ")} · {formatKg(w.quantityKg)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDateDisplay(w.wastageDate)} {w.notes ? `· ${w.notes}` : ""}
                        </p>
                      </div>
                      <p className="font-bold text-red-700">{formatINR(w.costValue)}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Stock Adjustments</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.adjustments.length === 0 ? (
                  <p className="text-sm text-slate-500">No stock adjustments yet.</p>
                ) : (
                  data.adjustments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between p-3 rounded-xl border border-slate-100"
                    >
                      <div>
                        <p className="font-semibold text-sm">
                          {a.adjustmentType} · {formatKg(a.quantityKg)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDateDisplay(a.adjustmentDate)} · {a.reason}
                        </p>
                      </div>
                      <p className="font-semibold">{formatINR(a.totalCost)}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Wastage Modal */}
      <Dialog open={openWastage} onOpenChange={setOpenWastage}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Wastage / Weight Loss</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitWastage} className="space-y-4">
            <div>
              <Label htmlFor="w-date">Date</Label>
              <Input
                id="w-date"
                type="date"
                required
                value={wDate}
                onChange={(e) => setWDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="w-qty">Weight Lost (KG)</Label>
              <Input
                id="w-qty"
                type="number"
                step="0.001"
                min="0.01"
                required
                value={wQty}
                onChange={(e) => setWQty(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="w-reason">Reason</Label>
              <SelectNative
                id="w-reason"
                value={wReason}
                onChange={(e) => setWReason(e.target.value)}
              >
                <option value="WEIGHT_SHRINKAGE">Weight Shrinkage</option>
                <option value="DEAD_BIRD">Dead Bird / Transit Loss</option>
                <option value="DRESSING_LOSS">Dressing Loss</option>
                <option value="SPOILAGE">Spoilage</option>
                <option value="OTHER">Other</option>
              </SelectNative>
            </div>
            <div>
              <Label htmlFor="w-notes">Notes</Label>
              <Textarea
                id="w-notes"
                value={wNotes}
                onChange={(e) => setWNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenWastage(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive">
                Save Wastage
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Stock Adjustment Modal */}
      <Dialog open={openAdj} onOpenChange={setOpenAdj}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stock Adjustment</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitAdjustment} className="space-y-4">
            <div>
              <Label htmlFor="a-date">Date</Label>
              <Input
                id="a-date"
                type="date"
                required
                value={aDate}
                onChange={(e) => setADate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="a-type">Adjustment Type</Label>
              <SelectNative
                id="a-type"
                value={aType}
                onChange={(e) => setAType(e.target.value as "INCREASE" | "DECREASE")}
              >
                <option value="DECREASE">Decrease Stock (- KG)</option>
                <option value="INCREASE">Increase Stock (+ KG)</option>
              </SelectNative>
            </div>
            <div>
              <Label htmlFor="a-qty">Quantity (KG)</Label>
              <Input
                id="a-qty"
                type="number"
                step="0.001"
                min="0.01"
                required
                value={aQty}
                onChange={(e) => setAQty(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="a-reason">Reason</Label>
              <Input
                id="a-reason"
                required
                value={aReason}
                onChange={(e) => setAReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenAdj(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Adjustment</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
