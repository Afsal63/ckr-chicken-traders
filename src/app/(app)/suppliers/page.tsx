"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Plus, Phone, MapPin, History } from "lucide-react";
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
import { formatINR, formatKg, formatDateDisplay } from "@/lib/utils";

interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstNumber: string | null;
  totalKg: number;
  totalPurchased: number;
  totalPaid: number;
  pendingBalance: number;
  purchaseCount: number;
}

interface SupplierHistory {
  supplier: Supplier;
  summary: {
    totalKg: number;
    totalPurchased: number;
    totalPaid: number;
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
}

export default function SuppliersPage() {
  const { t } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [history, setHistory] = useState<SupplierHistory | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/suppliers");
    if (res.ok) setSuppliers((await res.json()).suppliers);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, address, notes }),
    });
    if (res.ok) {
      setOpenAdd(false);
      setName("");
      setPhone("");
      setAddress("");
      setNotes("");
      load();
    }
  };

  const openHistory = async (id: string) => {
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
            Manage poultry farms/suppliers and view supplier-wise purchase history.
          </p>
        </div>
        <Button size="lg" onClick={() => setOpenAdd(true)}>
          <Plus className="h-5 w-5" />
          <span>Add Supplier</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {suppliers.map((s) => (
          <Card key={s.id}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between">
                <span>{s.name}</span>
                <span className="text-xs font-medium text-slate-500">
                  {s.purchaseCount} orders
                </span>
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
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => openHistory(s.id)}
              >
                <History className="h-4 w-4" />
                <span>Purchase History</span>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Add Supplier Modal */}
      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Supplier</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-4">
            <div>
              <Label htmlFor="sup-name">Supplier Name</Label>
              <Input
                id="sup-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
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
              <Button type="submit">Save Supplier</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Supplier History Modal */}
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{history?.supplier.name} – Purchase History</DialogTitle>
          </DialogHeader>
          {history && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="text-xs text-slate-500">Total KG</p>
                  <p className="font-bold">{formatKg(history.summary.totalKg)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="text-xs text-slate-500">Purchased</p>
                  <p className="font-bold">{formatINR(history.summary.totalPurchased)}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50">
                  <p className="text-xs text-slate-500">Avg Rate</p>
                  <p className="font-bold">{formatINR(history.summary.avgRate)}/KG</p>
                </div>
                <div className="p-2.5 rounded-xl bg-red-50">
                  <p className="text-xs text-red-700">Balance</p>
                  <p className="font-bold text-red-800">
                    {formatINR(history.summary.balance)}
                  </p>
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border rounded-xl">
                {history.purchases.map((p) => (
                  <div key={p.id} className="p-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-semibold">{formatDateDisplay(p.purchaseDate)}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {p.invoiceNo} · {formatKg(p.totalQuantityKg)} @ {formatINR(p.ratePerKg)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold">{formatINR(p.totalAmount)}</p>
                      <p className="text-xs text-red-700">
                        Due: {formatINR(p.balanceAmount)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
