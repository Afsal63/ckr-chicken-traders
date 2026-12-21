"use client";

import React from "react";

export function PrintHeader({
  title,
  dateRange,
}: {
  title: string;
  dateRange?: string;
}) {
  return (
    <div className="print-only mb-4 pb-3 border-b-2 border-slate-800">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">CKR Chicken Traders</h1>
          <p className="text-xs text-slate-600">
            Wholesale & Retail Poultry Distribution Accounting
          </p>
        </div>
        <div className="text-right text-xs text-slate-600">
          <p className="font-semibold text-slate-900">{title}</p>
          {dateRange && <p>Period: {dateRange}</p>}
          <p>Generated: {new Date().toLocaleString("en-IN")}</p>
        </div>
      </div>
    </div>
  );
}
