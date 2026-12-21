import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import {
  startOfDay,
  endOfDay,
  subDays,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  format,
} from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function round2(n: number | string | { toNumber?: () => number } | null | undefined): number {
  const val = toNum(n);
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function round3(n: number | string | { toNumber?: () => number } | null | undefined): number {
  const val = toNum(n);
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}

export function round4(n: number | string | { toNumber?: () => number } | null | undefined): number {
  const val = toNum(n);
  return Math.round((val + Number.EPSILON) * 10000) / 10000;
}

export function toNum(n: number | string | { toNumber?: () => number } | null | undefined): number {
  if (n === null || n === undefined) return 0;
  if (typeof n === "number") return Number.isFinite(n) ? n : 0;
  if (typeof n === "string") {
    const parsed = parseFloat(n);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof n === "object" && typeof n.toNumber === "function") {
    return n.toNumber();
  }
  return 0;
}

export function formatINR(amount: number | string | { toNumber?: () => number } | null | undefined): string {
  const value = round2(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatKg(qty: number | string | { toNumber?: () => number } | null | undefined): string {
  const value = round3(qty);
  return `${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 3,
  }).format(value)} KG`;
}

export function formatDateDisplay(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return format(date, "dd MMM yyyy");
}

export function toDateInputValue(d: Date = new Date()): string {
  return format(d, "yyyy-MM-dd");
}

export type DatePreset = "today" | "yesterday" | "week" | "month" | "year" | "custom";

export function getDateRangeForPreset(
  preset: DatePreset,
  customStart?: string | null,
  customEnd?: string | null
): { start: Date; end: Date } {
  const now = new Date();
  switch (preset) {
    case "yesterday": {
      const y = subDays(now, 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case "week":
      return {
        start: startOfWeek(now, { weekStartsOn: 1 }),
        end: endOfWeek(now, { weekStartsOn: 1 }),
      };
    case "month":
      return { start: startOfMonth(now), end: endOfMonth(now) };
    case "year":
      return { start: startOfYear(now), end: endOfYear(now) };
    case "custom": {
      const s = customStart ? startOfDay(new Date(customStart)) : startOfMonth(now);
      const e = customEnd ? endOfDay(new Date(customEnd)) : endOfDay(now);
      return { start: s, end: e };
    }
    case "today":
    default:
      return { start: startOfDay(now), end: endOfDay(now) };
  }
}

export function computePaymentStatus(total: number, paid: number): "PAID" | "PARTIAL" | "PENDING" {
  const t = round2(total);
  const p = round2(paid);
  if (p >= t && t > 0) return "PAID";
  if (p > 0 && p < t) return "PARTIAL";
  return "PENDING";
}

export function generateDocNo(prefix: string): string {
  const now = new Date();
  const datePart = format(now, "yyyyMMdd");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${datePart}-${rand}`;
}

export type AppPaymentMethod = "CASH" | "UPI" | "BANK";

export function formatPaymentMethod(method?: string | null): string {
  if (!method) return "—";
  switch (method.toUpperCase()) {
    case "CASH":
      return "Cash";
    case "UPI":
    case "GPAY":
      return "GPay";
    case "BANK":
      return "Bank";
    default:
      return method;
  }
}

export interface MethodBreakdown {
  cash: number;
  gpay: number;
  bank: number;
  total: number;
}

export function emptyMethodBreakdown(): MethodBreakdown {
  return { cash: 0, gpay: 0, bank: 0, total: 0 };
}

export function sumByPaymentMethod(
  rows: Array<{ paymentMethod?: string | null; amount: number | string | { toNumber?: () => number } | null | undefined }>
): MethodBreakdown {
  let cash = 0;
  let gpay = 0;
  let bank = 0;
  for (const r of rows) {
    const amt = toNum(r.amount);
    const m = (r.paymentMethod || "CASH").toUpperCase();
    if (m === "CASH") cash += amt;
    else if (m === "UPI" || m === "GPAY") gpay += amt;
    else if (m === "BANK") bank += amt;
    else cash += amt;
  }
  cash = round2(cash);
  gpay = round2(gpay);
  bank = round2(bank);
  return {
    cash,
    gpay,
    bank,
    total: round2(cash + gpay + bank),
  };
}

export function numberToWordsINR(amount: number): string {
  const num = Math.floor(Math.abs(round2(amount)));
  const paise = Math.round((Math.abs(round2(amount)) - num) * 100);
  if (num === 0 && paise === 0) return "Rupees Zero Only";

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
  ];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`;
  };

  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    const parts: string[] = [];
    if (h > 0) parts.push(`${ones[h]} Hundred`);
    if (rem > 0) parts.push(twoDigits(rem));
    return parts.join(" ");
  };

  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigits(rest));

  let result = `Rupees ${parts.join(" ") || "Zero"}`;
  if (paise > 0) {
    result += ` and ${twoDigits(paise)} Paise`;
  }
  return `${result} Only`;
}
