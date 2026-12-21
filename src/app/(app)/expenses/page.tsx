"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Trash2, Search, Truck, Receipt } from "lucide-react";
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
import { exportReportToExcel, exportReportToPDF } from "@/lib/export-utils";
import { submitWithOfflineFallback } from "@/lib/offline-sync";
import { formatINR, formatDateDisplay, formatPaymentMethod, toDateInputValue, toNum } from "@/lib/utils";

interface ExpenseCategory {
  id: string;
  name: string;
  nameMl: string | null;
  group: "TRANSPORT" | "OPERATING";
}

interface Vehicle {
  id: string;
  registrationNo: string;
  name: string;
  driverName: string | null;
}

interface Outlet {
  id: string;
  name: string;
}

interface ExpenseRow {
  id: string;
  expenseDate: string;
  categoryId: string;
  category: ExpenseCategory;
  description: string;
  amount: string | number;
  paymentMethod: "CASH" | "UPI" | "BANK";
  vehicle: Vehicle | null;
  outlet: { id: string; name: string } | null;
  notes: string | null;
  receiptUrl: string | null;
}

interface ExpenseSummaries {
  daily: number;
  weekly: number;
  monthly: number;
  yearly: number;
  dailyTransport: number;
  monthlyTransport: number;
}

export default function ExpensesPage() {
  const { t, lang } = useApp();
  const searchParams = useSearchParams();
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [summaries, setSummaries] = useState<ExpenseSummaries | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Filters
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filterGroup, setFilterGroup] = useState("ALL");
  const [filterCat, setFilterCat] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");

  // Modal Form
  const [openModal, setOpenModal] = useState(false);
  const [expenseDate, setExpenseDate] = useState(toDateInputValue());
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "UPI" | "BANK">("CASH");
  const [vehicleId, setVehicleId] = useState("");
  const [outletId, setOutletId] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptUrl, setReceiptUrl] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  // Add Vehicle Modal
  const [openVehModal, setOpenVehModal] = useState(false);
  const [vehReg, setVehReg] = useState("");
  const [vehName, setVehName] = useState("");
  const [vehDriver, setVehDriver] = useState("");

  // Receipt Preview Modal
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set("start", startDate);
      if (endDate) params.set("end", endDate);
      if (filterGroup !== "ALL") params.set("group", filterGroup);
      if (filterCat !== "ALL") params.set("categoryId", filterCat);
      if (searchQ) params.set("q", searchQ);

      const [expRes, catRes, vehRes, outRes] = await Promise.all([
        fetch(`/api/expenses?${params.toString()}`),
        fetch("/api/expense-categories"),
        fetch("/api/vehicles"),
        fetch("/api/outlets"),
      ]);

      if (expRes.ok) {
        const d = await expRes.json();
        setExpenses(d.expenses);
        setSummaries(d.summaries);
      }
      if (catRes.ok) {
        const c = await catRes.json();
        setCategories(c.categories);
        if (c.categories.length > 0) {
          setCategoryId((prev) => prev || c.categories[0].id);
        }
      }
      if (vehRes.ok) setVehicles((await vehRes.json()).vehicles);
      if (outRes.ok) setOutlets((await outRes.json()).outlets);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, filterGroup, filterCat, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setOpenModal(true);
    }
  }, [searchParams]);

  const handleReceiptChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setReceiptUrl("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setReceiptUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const resetFormForAnother = () => {
    setDescription("");
    setAmount("");
    setNotes("");
    setReceiptUrl("");
  };

  const submitExpense = async (keepOpen: boolean) => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await submitWithOfflineFallback({
        url: "/api/expenses",
        body: {
          expenseDate,
          categoryId,
          description,
          amount: parseFloat(amount),
          paymentMethod,
          vehicleId: vehicleId || null,
          outletId: outletId || null,
          notes: notes || null,
          receiptUrl: receiptUrl || null,
        },
        offlineType: "EXPENSE",
        offlineLabel: `Expense ₹${amount} - ${description}`,
      });

      if (res.mode === "offline-queued") {
        setFeedback({
          type: "ok",
          msg: "Offline: Expense queued safely and will upload when online.",
        });
      } else {
        setFeedback({ type: "ok", msg: "Expense recorded successfully!" });
      }

      if (keepOpen) {
        resetFormForAnother();
      } else {
        setOpenModal(false);
        resetFormForAnother();
      }
      loadData();
    } catch (err) {
      setFeedback({
        type: "err",
        msg: err instanceof Error ? err.message : "Could not save expense.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (row: ExpenseRow) => {
    if (!confirm(`Delete expense "${row.description}" (${formatINR(row.amount)})?`)) return;
    const res = await fetch(`/api/expenses/${row.id}`, { method: "DELETE" });
    if (res.ok) {
      setFeedback({ type: "ok", msg: "Expense deleted & logged in audit trail." });
      loadData();
    }
  };

  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registrationNo: vehReg,
        name: vehName,
        driverName: vehDriver,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setVehicles((prev) => [...prev, data.vehicle]);
      setVehicleId(data.vehicle.id);
      setVehReg("");
      setVehName("");
      setVehDriver("");
      setOpenVehModal(false);
    }
  };

  const transportCategories = categories.filter((c) => c.group === "TRANSPORT");
  const operatingCategories = categories.filter((c) => c.group === "OPERATING");

  const exportCols = [
    { header: "Date", key: "date" },
    { header: "Category", key: "category" },
    { header: "Type", key: "group" },
    { header: "Description", key: "description" },
    { header: "Vehicle", key: "vehicle" },
    { header: "Outlet", key: "outlet" },
    { header: "Method", key: "method" },
    { header: "Amount", key: "amount", align: "right" as const },
  ];

  const exportRows = expenses.map((e) => ({
    date: formatDateDisplay(e.expenseDate),
    category: e.category.name,
    group: e.category.group,
    description: e.description,
    vehicle: e.vehicle ? `${e.vehicle.name} (${e.vehicle.registrationNo})` : "-",
    outlet: e.outlet?.name || "-",
    method: formatPaymentMethod(e.paymentMethod),
    amount: formatINR(e.amount),
  }));

  return (
    <div className="space-y-5">
      <PrintHeader
        title="Transportation & Daily Expense Statement"
        dateRange={startDate || endDate ? `${startDate || "..."} to ${endDate || "..."}` : "All Dates"}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.nav.expenses}
          </h1>
          <p className="text-sm text-slate-600">
            Track transportation costs (fuel, driver, tolls, loading) & daily shop expenses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportBar
            onPdf={() =>
              exportReportToPDF({
                title: "Expense Statement",
                filename: "CKR-Expenses",
                columns: exportCols,
                rows: exportRows,
              })
            }
            onExcel={() =>
              exportReportToExcel({
                sheetName: "Expenses",
                filename: "CKR-Expenses",
                columns: exportCols,
                rows: exportRows,
              })
            }
          />
          <Button size="lg" onClick={() => setOpenModal(true)}>
            <Plus className="h-5 w-5" />
            <span>{t.dashboard.addExpense}</span>
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl px-4 py-3 text-sm font-semibold border no-print ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Daily / Weekly / Monthly / Yearly Expense Summaries */}
      {summaries && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card className="border-l-4 border-l-sky-600">
            <CardContent className="p-3.5">
              <p className="text-xs font-semibold uppercase text-slate-500">Today Total</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatINR(summaries.daily)}
              </p>
              <p className="text-xs text-sky-700 font-medium">
                Transport: {formatINR(summaries.dailyTransport)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-xs font-semibold uppercase text-slate-500">This Week</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatINR(summaries.weekly)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-xs font-semibold uppercase text-slate-500">This Month</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatINR(summaries.monthly)}
              </p>
              <p className="text-xs text-sky-700 font-medium">
                Transport: {formatINR(summaries.monthlyTransport)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-xs font-semibold uppercase text-slate-500">This Year</p>
              <p className="text-lg font-bold text-slate-900 mt-0.5">
                {formatINR(summaries.yearly)}
              </p>
            </CardContent>
          </Card>
          <Card className="bg-sky-50 border-sky-200">
            <CardContent className="p-3.5 flex items-center gap-2.5">
              <Truck className="h-6 w-6 text-sky-700 shrink-0" />
              <div>
                <p className="text-xs font-semibold uppercase text-sky-800">
                  Month Transport
                </p>
                <p className="text-lg font-bold text-sky-950">
                  {formatINR(summaries.monthlyTransport)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filter Bar */}
      <Card className="no-print">
        <CardContent className="p-4">
          <search>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <Label htmlFor="exp-q">Search</Label>
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    id="exp-q"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Description or category..."
                    className="pl-9"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="exp-grp">Expense Type</Label>
                <SelectNative
                  id="exp-grp"
                  value={filterGroup}
                  onChange={(e) => setFilterGroup(e.target.value)}
                >
                  <option value="ALL">All Types</option>
                  <option value="TRANSPORT">Transportation Only</option>
                  <option value="OPERATING">Other Business Expenses</option>
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="exp-cat">Category</Label>
                <SelectNative
                  id="exp-cat"
                  value={filterCat}
                  onChange={(e) => setFilterCat(e.target.value)}
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === "ml" && c.nameMl ? c.nameMl : c.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="exp-start">From Date</Label>
                <Input
                  id="exp-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="exp-end">To Date</Label>
                <Input
                  id="exp-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
          </search>
        </CardContent>
      </Card>

      {/* Expenses Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>
            Expenses ({expenses.length}) · Total:{" "}
            {formatINR(expenses.reduce((s, e) => s + toNum(e.amount), 0))}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto" role="region" aria-label="Expenses list" tabIndex={0}>
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Vehicle / Outlet</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3 text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Loading expenses...
                    </td>
                  </tr>
                ) : expenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No expenses found.
                    </td>
                  </tr>
                ) : (
                  expenses.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-medium">
                        {formatDateDisplay(e.expenseDate)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-1 items-start">
                          <span className="font-semibold text-slate-900">
                            {lang === "ml" && e.category.nameMl
                              ? e.category.nameMl
                              : e.category.name}
                          </span>
                          <Badge
                            variant={
                              e.category.group === "TRANSPORT" ? "transport" : "operating"
                            }
                          >
                            {e.category.group === "TRANSPORT" ? "Transport" : "Operating"}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="text-slate-900">{e.description}</p>
                        {e.notes && <p className="text-xs text-slate-500">{e.notes}</p>}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">
                        {e.vehicle && <p>🚚 {e.vehicle.registrationNo}</p>}
                        {e.outlet && <p>🏪 {e.outlet.name}</p>}
                        {!e.vehicle && !e.outlet && "—"}
                      </td>
                      <td className="py-2.5 px-3">
                        <PaymentMethodBadge method={e.paymentMethod} />
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-red-700">
                        {formatINR(e.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          {e.receiptUrl && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="View receipt"
                              onClick={() => setPreviewUrl(e.receiptUrl)}
                            >
                              <Receipt className="h-4 w-4 text-amber-700" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Delete expense"
                            onClick={() => handleDelete(e)}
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

      {/* Add Expense Modal */}
      <Dialog open={openModal} onOpenChange={setOpenModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.dashboard.addExpense}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitExpense(false);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="fe-date">{t.forms.date}</Label>
                <Input
                  id="fe-date"
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="fe-method">{t.forms.paymentMethod}</Label>
                <SelectNative
                  id="fe-method"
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
            </div>

            <div>
              <Label htmlFor="fe-cat">{t.forms.category}</Label>
              <SelectNative
                id="fe-cat"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <optgroup label="Transportation Expenses">
                  {transportCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === "ml" && c.nameMl ? `${c.nameMl} (${c.name})` : c.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Other Business Expenses">
                  {operatingCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {lang === "ml" && c.nameMl ? `${c.nameMl} (${c.name})` : c.name}
                    </option>
                  ))}
                </optgroup>
              </SelectNative>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="fe-desc">{t.forms.description}</Label>
                <Input
                  id="fe-desc"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Morning diesel fill"
                />
              </div>
              <div>
                <Label htmlFor="fe-amt">Amount (₹)</Label>
                <Input
                  id="fe-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 1500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="fe-veh" className="mb-0">
                    {t.forms.vehicle}
                  </Label>
                  <button
                    type="button"
                    onClick={() => setOpenVehModal(true)}
                    className="text-xs font-bold text-amber-700 hover:underline"
                  >
                    + Add Vehicle
                  </button>
                </div>
                <SelectNative
                  id="fe-veh"
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                >
                  <option value="">None</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.registrationNo})
                    </option>
                  ))}
                </SelectNative>
              </div>
              <div>
                <Label htmlFor="fe-out">{t.forms.relatedOutlet}</Label>
                <SelectNative
                  id="fe-out"
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                >
                  <option value="">None (General)</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </SelectNative>
              </div>
            </div>

            <div>
              <Label htmlFor="fe-receipt">{t.forms.receipt}</Label>
              <Input
                id="fe-receipt"
                type="file"
                accept="image/*"
                onChange={handleReceiptChange}
                className="py-2"
              />
            </div>

            <div>
              <Label htmlFor="fe-notes">{t.forms.notes}</Label>
              <Textarea
                id="fe-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpenModal(false)}>
                {t.forms.cancel}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={submitting || !description || !amount}
                onClick={() => submitExpense(true)}
              >
                Save & Add Another
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? t.forms.saving : t.forms.save}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Add Vehicle Modal */}
      <Dialog open={openVehModal} onOpenChange={setOpenVehModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Vehicle</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateVehicle} className="space-y-4">
            <div>
              <Label htmlFor="nv-reg">Registration No.</Label>
              <Input
                id="nv-reg"
                required
                value={vehReg}
                onChange={(e) => setVehReg(e.target.value)}
                placeholder="e.g. KL-11-AB-1234"
              />
            </div>
            <div>
              <Label htmlFor="nv-name">Vehicle Name</Label>
              <Input
                id="nv-name"
                required
                value={vehName}
                onChange={(e) => setVehName(e.target.value)}
                placeholder="e.g. Bolero Pickup #2"
              />
            </div>
            <div>
              <Label htmlFor="nv-drv">Driver Name</Label>
              <Input
                id="nv-drv"
                value={vehDriver}
                onChange={(e) => setVehDriver(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenVehModal(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Vehicle</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Receipt Image Preview */}
      <Dialog open={!!previewUrl} onOpenChange={(o) => !o && setPreviewUrl(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Expense Receipt</DialogTitle>
          </DialogHeader>
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Expense receipt"
              className="w-full rounded-xl border border-slate-200 max-h-[70dvh] object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
