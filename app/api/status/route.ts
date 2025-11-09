import { NextResponse } from "next/server";
import { getAccountMetrics } from "@/lib/metaapi";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { accountInformation, positions, orders } = await getAccountMetrics();
    const env = getEnv();
    return NextResponse.json({
      account: {
        balance: accountInformation.balance,
        equity: accountInformation.equity,
        margin: accountInformation.margin,
        freeMargin: accountInformation.marginFree,
        leverage: accountInformation.leverage
      },
      preferences: {
        symbols: env.META_TRADING_SYMBOLS
      },
      positions,
      orders
    });
  } catch (error) {
    console.error("Status route error", error);
    return NextResponse.json(
      {
        error: "Failed to retrieve account status. Verify MetaApi credentials."
      },
      { status: 500 }
    );
  }
}
