"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Plus, Phone, MapPin, ArrowRight, Pencil } from "lucide-react";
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
import { formatINR, formatKg, MethodBreakdown } from "@/lib/utils";

interface Outlet {
  id: string;
  name: string;
  type: "OUTLET" | "CUSTOMER" | "WHOLESALE";
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  openingBalance: number;
  invoiceBalance?: number;
  defaultRatePerKg: number | null;
  notes: string | null;
  totalKg: number;
  totalSales: number;
  totalReceived: number;
  paymentBreakdown?: MethodBreakdown;
  outstandingBalance: number;
  grossProfit: number;
  saleCount: number;
}

export default function OutletsPage() {
  const { t } = useApp();
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<"OUTLET" | "CUSTOMER" | "WHOLESALE">("OUTLET");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [defaultRate, setDefaultRate] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/outlets");
    if (res.ok) setOutlets((await res.json()).outlets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreateModal = () => {
    setEditingId(null);
    setName("");
    setType("OUTLET");
    setContactPerson("");
    setPhone("");
    setAddress("");
    setOpeningBalance("0");
    setDefaultRate("");
    setNotes("");
    setOpenAdd(true);
  };

  const openEditModal = (o: Outlet) => {
    setEditingId(o.id);
    setName(o.name);
    setType(o.type);
    setContactPerson(o.contactPerson || "");
    setPhone(o.phone || "");
    setAddress(o.address || "");
    setOpeningBalance(String(o.openingBalance || 0));
    setDefaultRate(o.defaultRatePerKg ? String(o.defaultRatePerKg) : "");
    setNotes(o.notes || "");
    setOpenAdd(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    const payload = {
      name,
      type,
      contactPerson,
      phone,
      address,
      openingBalance: parseFloat(openingBalance) || 0,
      defaultRatePerKg: defaultRate ? parseFloat(defaultRate) : null,
      notes,
    };
    const res = editingId
      ? await fetch(`/api/outlets/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      : await fetch("/api/outlets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
    if (res.ok) {
      setOpenAdd(false);
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErrorMsg(data.error || "Could not save outlet.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.outlets}
          </h1>
          <p className="text-sm text-slate-600">
            Manage shops/customers, set old opening balance, and view Cash/GPay collections.
          </p>
        </div>
        <Button size="lg" variant="success" onClick={openCreateModal}>
          <Plus className="h-5 w-5" />
          <span>Add Outlet / Customer</span>
        </Button>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {outlets.map((o) => (
          <Card key={o.id} className="hover:border-amber-400 transition-colors">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{o.name}</CardTitle>
                <div className="flex items-center gap-1 shrink-0">
                  <Badge>{o.type}</Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${o.name}`}
                    onClick={() => openEditModal(o)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs text-slate-600 space-y-1">
                {o.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" /> {o.phone}
                    {o.contactPerson ? ` (${o.contactPerson})` : ""}
                  </p>
                )}
                {o.address && (
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" /> {o.address}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Total Sales</p>
                  <p className="font-bold text-slate-900">{formatINR(o.totalSales)}</p>
                  <p className="text-xs text-slate-500">{formatKg(o.totalKg)}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Total Pending Due</p>
                  <p className="font-bold text-red-700">
                    {formatINR(o.outstandingBalance)}
                  </p>
                  {o.openingBalance > 0 && (
                    <p className="text-[11px] text-amber-800">
                      Old Bal: {formatINR(o.openingBalance)}
                    </p>
                  )}
                </div>
              </div>

              {o.paymentBreakdown && o.paymentBreakdown.total > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5 text-slate-700">
                  <span>
                    Cash: <strong className="text-emerald-700">{formatINR(o.paymentBreakdown.cash)}</strong>
                  </span>
                  <span>
                    GPay: <strong className="text-indigo-700">{formatINR(o.paymentBreakdown.gpay)}</strong>
                  </span>
                  {o.paymentBreakdown.bank > 0 && (
                    <span>
                      Bank: <strong className="text-sky-700">{formatINR(o.paymentBreakdown.bank)}</strong>
                    </span>
                  )}
                </div>
              )}

              <Link href={`/outlets/${o.id}`} className="block">
                <Button type="button" variant="outline" size="sm" className="w-full">
                  <span>Open Detailed Report</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={openAdd} onOpenChange={setOpenAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Outlet / Old Balance" : "Add Customer / Outlet"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <Label htmlFor="out-name">Outlet / Customer Name</Label>
              <Input
                id="out-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor="out-type">Type</Label>
                <SelectNative
                  id="out-type"
                  value={type}
                  onChange={(e) =>
                    setType(e.target.value as "OUTLET" | "CUSTOMER" | "WHOLESALE")
                  }
                >
                  <option value="OUTLET">Retail Outlet</option>
                  <option value="WHOLESALE">Wholesale Buyer</option>
                  <option value="CUSTOMER">Regular Customer</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="out-open">Old Balance (₹)</Label>
                <Input
                  id="out-open"
                  type="number"
                  step="0.01"
                  min="0"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="out-rate">Default Rate/KG</Label>
                <Input
                  id="out-rate"
                  type="number"
                  step="0.01"
                  min="0"
                  value={defaultRate}
                  onChange={(e) => setDefaultRate(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="out-cp">Contact Person</Label>
                <Input
                  id="out-cp"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="out-phone">Phone</Label>
                <Input
                  id="out-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="out-addr">Address</Label>
              <Input
                id="out-addr"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="out-notes">Notes</Label>
              <Textarea
                id="out-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="success">
                {editingId ? "Save Changes" : "Save Outlet"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
