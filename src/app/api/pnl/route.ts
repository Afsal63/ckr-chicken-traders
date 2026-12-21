import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { calculateProfitAndLoss } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { getDateRangeForPreset, DatePreset } from "@/lib/utils";
import { eachDayOfInterval, startOfDay, endOfDay, format } from "date-fns";

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DatePreset) || "today";
    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");
    const outletId = searchParams.get("outletId");

    const { start, end } = getDateRangeForPreset(preset, startParam, endParam);
    const summary = await calculateProfitAndLoss(start, end, outletId);

    // Day-by-day breakdown when range <= 31 days
    const days = eachDayOfInterval({ start, end });
    const dailyRows =
      days.length <= 35
        ? await Promise.all(
            days.map(async (d) => {
              const pnl = await calculateProfitAndLoss(startOfDay(d), endOfDay(d), outletId);
              return {
                date: format(d, "yyyy-MM-dd"),
                label: format(d, "dd MMM"),
                salesRevenue: pnl.salesRevenue,
                salesKg: pnl.salesKg,
                cogs: pnl.cogs,
                grossProfit: pnl.grossProfit,
                transportExpenses: pnl.transportExpenses,
                operatingExpenses: pnl.operatingExpenses,
                netProfit: pnl.netProfit,
              };
            })
          )
        : [];

    return NextResponse.json({
      preset,
      summary,
      dailyRows,
    });
  } catch (err) {
    return apiError(err);
  }
}
