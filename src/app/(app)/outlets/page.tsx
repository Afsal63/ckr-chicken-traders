"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Plus, Phone, MapPin, ArrowRight } from "lucide-react";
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
import { formatINR, formatKg } from "@/lib/utils";

interface Outlet {
  id: string;
  name: string;
  type: "OUTLET" | "CUSTOMER" | "WHOLESALE";
  contactPerson: string | null;
  phone: string | null;
  address: string | null;
  defaultRatePerKg: number | null;
  totalKg: number;
  totalSales: number;
  totalReceived: number;
  outstandingBalance: number;
  grossProfit: number;
  saleCount: number;
}

export default function OutletsPage() {
  const { t } = useApp();
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [openAdd, setOpenAdd] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<"OUTLET" | "CUSTOMER" | "WHOLESALE">("OUTLET");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [defaultRate, setDefaultRate] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/outlets");
    if (res.ok) setOutlets((await res.json()).outlets);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/outlets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        type,
        contactPerson,
        phone,
        address,
        defaultRatePerKg: defaultRate ? parseFloat(defaultRate) : null,
        notes,
      }),
    });
    if (res.ok) {
      setOpenAdd(false);
      setName("");
      setContactPerson("");
      setPhone("");
      setAddress("");
      setDefaultRate("");
      setNotes("");
      load();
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
            Select any outlet or customer to see its complete sales, balance & profit report.
          </p>
        </div>
        <Button size="lg" variant="success" onClick={() => setOpenAdd(true)}>
          <Plus className="h-5 w-5" />
          <span>Add Outlet / Customer</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {outlets.map((o) => (
          <Card key={o.id} className="hover:border-amber-400 transition-colors">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <CardTitle>{o.name}</CardTitle>
                <Badge>{o.type}</Badge>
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
                  <p className="text-xs text-slate-500">Pending Due</p>
                  <p className="font-bold text-red-700">
                    {formatINR(o.outstandingBalance)}
                  </p>
                  <p className="text-xs text-emerald-700">
                    GP: {formatINR(o.grossProfit)}
                  </p>
                </div>
              </div>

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
            <DialogTitle>Add Customer / Outlet</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-4">
            <div>
              <Label htmlFor="out-name">Outlet / Customer Name</Label>
              <Input
                id="out-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <Label htmlFor="out-rate">Default Rate/KG (Optional)</Label>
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
                Save Outlet
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
