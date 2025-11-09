import { NextResponse } from "next/server";
import { getMetaApiConnection } from "@/lib/metaapi";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const connection = await getMetaApiConnection();
    const now = new Date();
    const start = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const [orders, deals] = await Promise.all([
      connection.getHistoryOrdersByTimeRange(start, now, 100),
      connection.getDealsByTimeRange(start, now, 100)
    ]);

    return NextResponse.json({
      orders,
      deals
    });
  } catch (error) {
    console.error("History route error", error);
    return NextResponse.json(
      { error: (error as Error).message ?? "Failed to fetch history" },
      { status: 500 }
    );
  }
}
