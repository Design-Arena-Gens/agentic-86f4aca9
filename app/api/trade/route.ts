import { NextResponse } from "next/server";
import { z } from "zod";
import { createOrder, getMetaApiConnection } from "@/lib/metaapi";

const tradeRequestSchema = z.object({
  symbol: z.string().min(3),
  action: z.enum(["buy", "sell"]),
  volume: z.number().positive(),
  stopLoss: z.number().optional(),
  takeProfit: z.number().optional(),
  comment: z.string().optional()
});

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const payload = await request.json();
  const parsed = tradeRequestSchema.safeParse(payload);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const { symbol, action, volume, stopLoss, takeProfit, comment } = parsed.data;

    const result = await createOrder({
      symbol,
      action,
      volume,
      stopLoss,
      takeProfit,
      comment
    });

    const connection = await getMetaApiConnection();
    const positions = await connection.getPositions();

    return NextResponse.json({
      message: "Trade executed",
      order: result,
      positions
    });
  } catch (error) {
    console.error("Trade execution failed", error);
    return NextResponse.json(
      { error: (error as Error).message ?? "Trade execution failed" },
      { status: 500 }
    );
  }
}
