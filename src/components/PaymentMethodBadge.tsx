"use client";

import React from "react";
import { Banknote, Smartphone, Building2, Layers } from "lucide-react";
import { cn, formatPaymentMethod } from "@/lib/utils";

export function PaymentMethodBadge({
  method,
  className,
}: {
  method?: string | null;
  className?: string;
}) {
  if (!method) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-600",
          className
        )}
      >
        Credit
      </span>
    );
  }

  const upper = method.toUpperCase();
  if (upper === "CASH") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200",
          className
        )}
      >
        <Banknote className="h-3 w-3 shrink-0" />
        Cash
      </span>
    );
  }

  if (upper === "UPI" || upper === "GPAY") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200",
          className
        )}
      >
        <Smartphone className="h-3 w-3 shrink-0" />
        GPay
      </span>
    );
  }

  if (upper === "BANK") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-sky-100 text-sky-800 border border-sky-200",
          className
        )}
      >
        <Building2 className="h-3 w-3 shrink-0" />
        Bank
      </span>
    );
  }

  if (upper === "MIXED") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-200",
          className
        )}
      >
        <Layers className="h-3 w-3 shrink-0" />
        Cash + GPay
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-800",
        className
      )}
    >
      {formatPaymentMethod(method)}
    </span>
  );
}
