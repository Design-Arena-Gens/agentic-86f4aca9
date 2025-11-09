import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeMarket } from "@/lib/gemini";
import { getMetaApiConnection, getPrice } from "@/lib/metaapi";
import { getRiskPercentage, calculatePositionSize, computePipValue } from "@/lib/risk";

const requestSchema = z.object({
  symbol: z.string().min(3),
  timeframe: z.string().min(2),
  riskProfile: z.enum(["conservative", "balanced", "aggressive"])
});

const EMA_FAST_PERIOD = 12;
const EMA_SLOW_PERIOD = 26;
const RSI_PERIOD = 14;
const ATR_PERIOD = 14;

function calculateEMA(prices: number[], period: number) {
  const k = 2 / (period + 1);
  let ema = prices.slice(0, period).reduce((acc, cur) => acc + cur, 0) / period;
  for (let i = period; i < prices.length; i += 1) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

function calculateRSI(closes: number[], period: number) {
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) {
      gains += delta;
    } else {
      losses -= delta;
    }
  }

  gains /= period;
  losses /= period;

  for (let i = period + 1; i < closes.length; i += 1) {
    const delta = closes[i] - closes[i - 1];
    if (delta >= 0) {
      gains = (gains * (period - 1) + delta) / period;
      losses = (losses * (period - 1)) / period;
    } else {
      losses = (losses * (period - 1) - delta) / period;
      gains = (gains * (period - 1)) / period;
    }
  }

  if (losses === 0) {
    return 100;
  }

  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

function calculateATR(candles: { high: number; low: number; close: number }[], period: number) {
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const current = candles[i];
    const prev = candles[i - 1];
    const highLow = current.high - current.low;
    const highClose = Math.abs(current.high - prev.close);
    const lowClose = Math.abs(current.low - prev.close);
    trs.push(Math.max(highLow, highClose, lowClose));
  }

  const atrs: number[] = [];
  let atr = trs.slice(0, period).reduce((acc, cur) => acc + cur, 0) / period;
  atrs.push(atr);
  for (let i = period; i < trs.length; i += 1) {
    atr = ((atr * (period - 1) + trs[i]) / period);
    atrs.push(atr);
  }

  return atrs[atrs.length - 1];
}

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = requestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const { symbol, timeframe, riskProfile } = parsed.data;
    const connection = await getMetaApiConnection();
    const candles = (await connection.getCandles(
      symbol,
      timeframe,
      200
    )) as Array<{
      time: string;
      open: number;
      high: number;
      low: number;
      close: number;
    }>;

    if (!candles || candles.length < 60) {
      throw new Error("Not enough candle data returned for analysis.");
    }

    const closes = candles.map((candle) => candle.close);
    const highs = candles.map((candle) => candle.high);
    const lows = candles.map((candle) => candle.low);

    const emaFast = calculateEMA(closes, EMA_FAST_PERIOD);
    const emaSlow = calculateEMA(closes, EMA_SLOW_PERIOD);
    const rsi = calculateRSI(closes.slice(-RSI_PERIOD - 15), RSI_PERIOD);
    const atr = calculateATR(
      candles.map(({ high, low, close }) => ({ high, low, close })),
      ATR_PERIOD
    );

    const sentiments = [
      emaFast > emaSlow ? "Momentum leaning bullish" : "Momentum leaning bearish",
      rsi > 70 ? "RSI indicates potential overbought" : rsi < 30 ? "RSI indicates potential oversold" : "RSI neutral",
      atr > 0 ? `Current ATR ${atr.toFixed(5)} suggests volatility baseline` : "ATR unavailable"
    ];

    const price = await getPrice(symbol);

    const decision = await analyzeMarket({
      symbol,
      timeframe,
      riskProfile,
      recentPrice: price.bid,
      technicals: {
        emaFast,
        emaSlow,
        rsi,
        atr
      },
      sentimentSnapshot: sentiments
    });

    const accountInfo = await connection.getAccountInformation();
    const riskPercentage = getRiskPercentage(riskProfile);
    const pipValue = computePipValue(symbol, 1);
    const stopLossPips = decision.action === "hold" ? 0 : decision.stopLossPips ?? 20;
    const positionSize = calculatePositionSize({
      balance: accountInfo.balance,
      riskPercentage,
      stopLossPips,
      pipValue
    });

    return NextResponse.json({
      decision,
      metrics: {
        emaFast,
        emaSlow,
        rsi,
        atr,
        pipValue,
        riskPercentage,
        suggestedLotSize: Number(positionSize.toFixed(2))
      },
      market: {
        bid: price.bid,
        ask: price.ask,
        symbol,
        timeframe
      },
      candles: candles.slice(-120).map((candle) => ({
        time: candle.time,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close
      }))
    });
  } catch (error) {
    console.error("Analysis error", error);
    return NextResponse.json(
      { error: (error as Error).message ?? "Analysis failed" },
      { status: 500 }
    );
  }
}
