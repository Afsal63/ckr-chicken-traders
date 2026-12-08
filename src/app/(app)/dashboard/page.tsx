"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  ShoppingCart,
  Store,
  Truck,
  FileBarChart2,
  TrendingUp,
  Scale,
  Wallet,
  Package,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react";
import { useApp } from "@/components/AppContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatINR, formatKg, formatDateDisplay, cn } from "@/lib/utils";

interface DashboardData {
  today: {
    purchaseCost: number;
    purchaseKg: number;
    salesRevenue: number;
    salesKg: number;
    cogs: number;
    grossProfit: number;
    transportExpenses: number;
    operatingExpenses: number;
    totalExpenses: number;
    netProfit: number;
  };
  month: {
    salesRevenue: number;
    salesKg: number;
    netProfit: number;
    totalExpenses: number;
  };
  stock: {
    remainingKg: number;
    stockValue: number;
    avgCostPerKg: number;
  };
  settings: {
    inventoryTrackingEnabled: boolean;
    costingMethod: string;
  };
  outstandingCustomerPayments: number;
  outstandingSupplierPayments: number;
  recentPurchases: Array<{
    id: string;
    invoiceNo: string;
    purchaseDate: string;
    totalQuantityKg: string | number;
    totalAmount: string | number;
    paymentStatus: "PAID" | "PARTIAL" | "PENDING";
    supplier: { name: string };
  }>;
  recentSales: Array<{
    id: string;
    invoiceNo: string;
    saleDate: string;
    totalQuantityKg: string | number;
    finalAmount: string | number;
    grossProfit: string | number;
    paymentStatus: "PAID" | "PARTIAL" | "PENDING";
    outlet: { name: string };
  }>;
  recentExpenses: Array<{
    id: string;
    expenseDate: string;
    description: string;
    amount: string | number;
    category: { name: string; group: string };
  }>;
  topOutlets: Array<{
    outletId: string;
    name: string;
    type: string;
    revenue: number;
    kg: number;
    grossProfit: number;
  }>;
}

export default function DashboardPage() {
  const { t } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/dashboard");
      if (!res.ok) throw new Error("Failed to load dashboard");
      const json = await res.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-slate-200 rounded-lg animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="p-6 text-center space-y-3">
          <p className="text-red-700 font-medium">{error || "Unable to load data."}</p>
          <Button onClick={load}>Retry</Button>
        </CardContent>
      </Card>
    );
  }

  const isProfit = data.today.netProfit >= 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {t.dashboard.title}
          </h1>
          <p className="text-sm text-slate-600">{t.dashboard.subtitle}</p>
        </div>
        <div className="text-xs font-medium text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2 self-start">
          Costing: <span className="font-bold text-slate-800">{data.settings.costingMethod}</span>
        </div>
      </div>

      {/* Quick Access Big Action Buttons */}
      <section aria-label={t.dashboard.quickActions}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            href="/purchases?new=1"
            className="flex items-center justify-center gap-2.5 rounded-2xl bg-amber-700 hover:bg-amber-800 text-white font-bold px-4 py-4 shadow-sm transition-colors min-h-14"
          >
            <ShoppingCart className="h-5 w-5 shrink-0" />
            <span>{t.dashboard.addPurchase}</span>
          </Link>
          <Link
            href="/sales?new=1"
            className="flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-4 shadow-sm transition-colors min-h-14"
          >
            <Store className="h-5 w-5 shrink-0" />
            <span>{t.dashboard.addSale}</span>
          </Link>
          <Link
            href="/expenses?new=1"
            className="flex items-center justify-center gap-2.5 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white font-bold px-4 py-4 shadow-sm transition-colors min-h-14"
          >
            <Truck className="h-5 w-5 shrink-0" />
            <span>{t.dashboard.addExpense}</span>
          </Link>
          <Link
            href="/reports"
            className="flex items-center justify-center gap-2.5 rounded-2xl bg-slate-800 hover:bg-slate-900 text-white font-bold px-4 py-4 shadow-sm transition-colors min-h-14"
          >
            <FileBarChart2 className="h-5 w-5 shrink-0" />
            <span>{t.dashboard.viewReports}</span>
          </Link>
        </div>
      </section>

      {/* Primary Financial Overview Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <Card className="border-l-4 border-l-amber-600">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t.dashboard.todaysPurchase}
            </p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatINR(data.today.purchaseCost)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {t.dashboard.kgPurchased}: <strong>{formatKg(data.today.purchaseKg)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-emerald-600">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t.dashboard.todaysSales}
            </p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatINR(data.today.salesRevenue)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {t.dashboard.kgSold}: <strong>{formatKg(data.today.salesKg)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-sky-600">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t.dashboard.todaysExpenses}
            </p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatINR(data.today.totalExpenses)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Transport: <strong>{formatINR(data.today.transportExpenses)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-indigo-600">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t.dashboard.grossProfit}
            </p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatINR(data.today.grossProfit)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              COGS: <strong>{formatINR(data.today.cogs)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "border-l-4",
            isProfit
              ? "border-l-emerald-700 bg-emerald-50/60"
              : "border-l-red-600 bg-red-50/60"
          )}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {isProfit ? t.dashboard.netProfit : t.dashboard.netLoss}
              </p>
              {isProfit ? (
                <ArrowUpRight className="h-4 w-4 text-emerald-700" />
              ) : (
                <ArrowDownRight className="h-4 w-4 text-red-700" />
              )}
            </div>
            <p
              className={cn(
                "text-2xl font-extrabold mt-1",
                isProfit ? "text-emerald-800" : "text-red-700"
              )}
            >
              {formatINR(data.today.netProfit)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Month Net: <strong>{formatINR(data.month.netProfit)}</strong>
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Secondary Operational Cards: Stock & Pending Payments */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {data.settings.inventoryTrackingEnabled && (
          <Card>
            <CardContent className="p-4 flex items-center gap-4">
              <div className="h-12 w-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Package className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  {t.dashboard.remainingStock}
                </p>
                <p className="text-xl font-bold text-slate-900">
                  {formatKg(data.stock.remainingKg)}
                </p>
                <p className="text-xs text-slate-600">
                  Stock Value: {formatINR(data.stock.stockValue)}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        <Link href="/payments" className="block">
          <Card className="hover:border-amber-400 transition-colors h-full">
            <CardContent className="p-4 flex items-center gap-4">
              <div className="h-12 w-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Wallet className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  {t.dashboard.pendingReceivables}
                </p>
                <p className="text-xl font-bold text-emerald-800">
                  {formatINR(data.outstandingCustomerPayments)}
                </p>
                <p className="text-xs text-slate-600">Tap to collect payment →</p>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href="/payments" className="block">
          <Card className="hover:border-amber-400 transition-colors h-full">
            <CardContent className="p-4 flex items-center gap-4">
              <div className="h-12 w-12 rounded-2xl bg-red-100 text-red-800 flex items-center justify-center shrink-0">
                <Scale className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">
                  {t.dashboard.pendingPayables}
                </p>
                <p className="text-xl font-bold text-red-700">
                  {formatINR(data.outstandingSupplierPayments)}
                </p>
                <p className="text-xs text-slate-600">Tap to pay supplier →</p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </section>

      {/* Transparent Profit Calculation Bar */}
      <Card className="bg-slate-900 text-white border-slate-800">
        <CardContent className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-3">
            <TrendingUp className="h-6 w-6 text-amber-400 shrink-0" />
            <div>
              <p className="font-bold text-sm sm:text-base">
                How Today&apos;s Profit is Calculated
              </p>
              <p className="text-xs text-slate-300">{t.dashboard.profitExplanation}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono">
            <span className="bg-slate-800 px-2.5 py-1 rounded-lg">
              Sales {formatINR(data.today.salesRevenue)}
            </span>
            <span>−</span>
            <span className="bg-slate-800 px-2.5 py-1 rounded-lg">
              COGS {formatINR(data.today.cogs)}
            </span>
            <span>−</span>
            <span className="bg-slate-800 px-2.5 py-1 rounded-lg">
              Exp {formatINR(data.today.totalExpenses)}
            </span>
            <span>=</span>
            <span
              className={cn(
                "px-3 py-1 rounded-lg font-bold",
                isProfit ? "bg-emerald-600 text-white" : "bg-red-600 text-white"
              )}
            >
              {formatINR(data.today.netProfit)}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Top Outlets & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle>{t.dashboard.topOutlets}</CardTitle>
            <Link
              href="/outlets"
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              All Outlets →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.topOutlets.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">No sales this month yet.</p>
            ) : (
              data.topOutlets.map((o) => (
                <Link
                  key={o.outletId}
                  href={`/outlets/${o.outletId}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 hover:bg-slate-50 transition-colors"
                >
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{o.name}</p>
                    <p className="text-xs text-slate-500">
                      {formatKg(o.kg)} · Gross Profit {formatINR(o.grossProfit)}
                    </p>
                  </div>
                  <p className="font-bold text-slate-900">{formatINR(o.revenue)}</p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle>{t.dashboard.recentActivity}</CardTitle>
            <Link
              href="/sales"
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              View Sales →
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.recentSales.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-100"
              >
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Sale · {s.outlet.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateDisplay(s.saleDate)} · {formatKg(s.totalQuantityKg)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-emerald-700">
                    +{formatINR(s.finalAmount)}
                  </p>
                  <Badge
                    variant={
                      s.paymentStatus === "PAID"
                        ? "paid"
                        : s.paymentStatus === "PARTIAL"
                        ? "partial"
                        : "pending"
                    }
                  >
                    {t.status[s.paymentStatus]}
                  </Badge>
                </div>
              </div>
            ))}
            {data.recentExpenses.slice(0, 2).map((e) => (
              <div
                key={e.id}
                className="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50"
              >
                <div>
                  <p className="font-semibold text-sm text-slate-900">
                    Expense · {e.category.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateDisplay(e.expenseDate)} · {e.description}
                  </p>
                </div>
                <p className="font-bold text-red-700">−{formatINR(e.amount)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
