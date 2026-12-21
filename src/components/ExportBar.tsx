"use client";

import React from "react";
import { Printer, FileDown, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/components/AppContext";

export function ExportBar({
  onPrint,
  onPdf,
  onExcel,
}: {
  onPrint?: () => void;
  onPdf?: () => void;
  onExcel?: () => void;
}) {
  const { t } = useApp();

  return (
    <div className="flex flex-wrap items-center gap-2 no-print">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onPrint ?? (() => window.print())}
      >
        <Printer className="h-4 w-4" aria-hidden="true" />
        <span>{t.forms.print}</span>
      </Button>
      {onPdf && (
        <Button type="button" variant="outline" size="sm" onClick={onPdf}>
          <FileDown className="h-4 w-4 text-red-700" aria-hidden="true" />
          <span>{t.forms.downloadPdf}</span>
        </Button>
      )}
      {onExcel && (
        <Button type="button" variant="outline" size="sm" onClick={onExcel}>
          <FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>{t.forms.downloadExcel}</span>
        </Button>
      )}
    </div>
  );
}
