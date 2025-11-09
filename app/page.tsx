"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { motion } from "framer-motion";
import clsx from "clsx";

type StatusPayload = {
  account: {
    balance: number;
    equity: number;
    margin: number;
    freeMargin: number;
    leverage: number;
  };
  preferences: {
    symbols: string[];
  };
  positions: Array<{
    id: string;
    symbol: string;
    type: string;
    volume: number;
    openPrice: number;
    currentPrice: number;
    swap: number;
    profit: number;
    comment?: string;
    time: string;
  }>;
  orders: unknown[];
};

type AnalysisResponse = {
  decision: {
    action: "buy" | "sell" | "hold";
    confidence: number;
    rationale: string[];
    stopLossPips?: number;
    takeProfitPips?: number;
    timeHorizonMinutes?: number;
  };
  metrics: {
    emaFast: number;
    emaSlow: number;
    rsi: number;
    atr: number;
    pipValue: number;
    riskPercentage: number;
    suggestedLotSize: number;
  };
  market: {
    bid: number;
    ask: number;
    symbol: string;
    timeframe: string;
  };
  candles: Array<{
    time: string;
    open: number;
    high: number;
    low: number;
    close: number;
  }>;
};

type HistoryResponse = {
  orders: Array<{
    id: string;
    type: string;
    symbol: string;
    volume: number;
    createTimestamp: string;
    doneTimestamp: string;
    currentPrice: number;
    profit: number;
    comment?: string;
  }>;
  deals: Array<{
    id: string;
    type: string;
    symbol: string;
    volume: number;
    entryType: string;
    openPrice: number;
    profit: number;
    commission: number;
    swap: number;
    timestamp: string;
  }>;
};

const timeframes = ["M5", "M15", "H1", "H4"];
const riskProfiles = [
  { value: "conservative", label: "Conservative" },
  { value: "balanced", label: "Balanced" },
  { value: "aggressive", label: "Aggressive" }
] as const;

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD"
  }).format(value);
}

function toPips(priceDifference: number, symbol: string) {
  const factor = symbol.endsWith("JPY") ? 0.01 : 0.0001;
  return priceDifference / factor;
}

function pipFactor(symbol: string) {
  return symbol.endsWith("JPY") ? 0.01 : 0.0001;
}

function pricePrecision(symbol: string) {
  return symbol.endsWith("JPY") ? 3 : 5;
}

export default function Home() {
  const queryClient = useQueryClient();
  const [symbol, setSymbol] = useState("EURUSD");
  const [timeframe, setTimeframe] = useState("M15");
  const [riskProfile, setRiskProfile] = useState<
    "conservative" | "balanced" | "aggressive"
  >("balanced");
  const [autoTrading, setAutoTrading] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [lastActionAt, setLastActionAt] = useState<number | null>(null);
  const autoTimer = useRef<NodeJS.Timeout | null>(null);

  const statusQuery = useQuery<StatusPayload>({
    queryKey: ["status"],
    queryFn: async () => {
      const response = await fetch("/api/status");
      if (!response.ok) {
        throw new Error("Unable to fetch status");
      }
      return response.json();
    },
    refetchInterval: 8000
  });

  const positionsQuery = useQuery<{ positions: StatusPayload["positions"] }>({
    queryKey: ["positions"],
    queryFn: async () => {
      const response = await fetch("/api/positions");
      if (!response.ok) {
        throw new Error("Unable to fetch positions");
      }
      return response.json();
    },
    refetchInterval: 6000
  });

  const historyQuery = useQuery<HistoryResponse>({
    queryKey: ["history"],
    queryFn: async () => {
      const response = await fetch("/api/history");
      if (!response.ok) {
        throw new Error("Unable to fetch history");
      }
      return response.json();
    },
    refetchInterval: 60000
  });

  const analyzeMutation = useMutation<AnalysisResponse, Error, void>({
    mutationFn: async () => {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, timeframe, riskProfile })
      });
      if (!response.ok) {
        const errorPayload = await response.json();
        throw new Error(errorPayload.error ?? "Analysis failed");
      }
      return response.json();
    },
    onSuccess: (data) => {
      setAnalysis(data);
    }
  });

  const tradeMutation = useMutation<
    unknown,
    Error,
    {
      action: "buy" | "sell";
      volume: number;
      stopLoss?: number;
      takeProfit?: number;
    }
  >({
    mutationFn: async ({ action, volume, stopLoss, takeProfit }) => {
      if (!analysis) {
        throw new Error("Run analysis first");
      }
      const body = {
        symbol: analysis.market.symbol,
        action,
        volume,
        stopLoss,
        takeProfit,
        comment: `Auto by Agentic Forex AI ${new Date().toISOString()}`
      };
      const response = await fetch("/api/trade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error ?? "Trade failed");
      }
      return response.json();
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["status"] }),
        queryClient.invalidateQueries({ queryKey: ["positions"] }),
        queryClient.invalidateQueries({ queryKey: ["history"] })
      ]);
      setLastActionAt(Date.now());
    }
  });

  useEffect(() => {
    if (autoTrading) {
      analyzeMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTrading, symbol, timeframe, riskProfile]);

  useEffect(() => {
    if (autoTrading) {
      autoTimer.current = setInterval(() => {
        analyzeMutation.mutate();
      }, 1000 * 60 * 3);
    } else if (autoTimer.current) {
      clearInterval(autoTimer.current);
      autoTimer.current = null;
    }
    return () => {
      if (autoTimer.current) {
        clearInterval(autoTimer.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTrading]);

  useEffect(() => {
    if (!autoTrading || !analysis) {
      return;
    }
    if (analysis.decision.action === "hold") {
      return;
    }
    const alreadyTradedRecently =
      lastActionAt && Date.now() - lastActionAt < 1000 * 60 * 2;
    if (alreadyTradedRecently) {
      return;
    }

    const factor = pipFactor(analysis.market.symbol);
    const precision = pricePrecision(analysis.market.symbol);
    const stopLossPrice =
      analysis.market.bid -
      (analysis.decision.action === "buy" ? 1 : -1) *
        (analysis.decision.stopLossPips ?? 20) *
        factor;
    const takeProfitPrice =
      analysis.market.bid +
      (analysis.decision.action === "buy" ? 1 : -1) *
        (analysis.decision.takeProfitPips ?? 40) *
        factor;

    tradeMutation.mutate({
      action: analysis.decision.action,
      volume: Math.max(0.01, analysis.metrics.suggestedLotSize),
      stopLoss: Number(stopLossPrice.toFixed(precision)),
      takeProfit: Number(takeProfitPrice.toFixed(precision))
    });
  }, [analysis, autoTrading, lastActionAt, tradeMutation]);

  const chartData = useMemo(
    () =>
      analysis?.candles.map((candle) => ({
        time: new Date(candle.time).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit"
        }),
        close: candle.close
      })) ?? [],
    [analysis?.candles]
  );

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-8 px-6 py-10">
      <header className="space-y-4">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="text-3xl font-semibold text-slate-50 md:text-4xl">
              Agentic Forex AI Autopilot
            </h1>
            <p className="text-sm text-slate-400 md:text-base">
              Gemini-powered market intelligence with MetaTrader5 execution. This
              tool is experimental—always monitor live trading and use at your
              own risk.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={clsx(
                "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium",
                autoTrading
                  ? "bg-emerald-600/20 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "bg-slate-800 text-slate-300 ring-1 ring-slate-700"
              )}
            >
              <span className="size-2 rounded-full bg-current" />
              {autoTrading ? "Auto trading active" : "Manual supervision"}
            </span>
            <motion.button
              whileTap={{ scale: 0.96 }}
              className={clsx(
                "rounded-md px-5 py-2 text-sm font-semibold transition",
                autoTrading
                  ? "bg-rose-500 text-white hover:bg-rose-400"
                  : "bg-primary-500 text-white hover:bg-primary-400"
              )}
              onClick={() => setAutoTrading((state) => !state)}
            >
              {autoTrading ? "Pause Autopilot" : "Start Autopilot"}
            </motion.button>
          </div>
        </div>
      </header>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
          <p className="text-sm text-slate-400">Balance</p>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {statusQuery.data ? formatCurrency(statusQuery.data.account.balance) : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
          <p className="text-sm text-slate-400">Equity</p>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {statusQuery.data ? formatCurrency(statusQuery.data.account.equity) : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
          <p className="text-sm text-slate-400">Free Margin</p>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {statusQuery.data ? formatCurrency(statusQuery.data.account.freeMargin) : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
          <p className="text-sm text-slate-400">Leverage</p>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {statusQuery.data ? `${statusQuery.data.account.leverage}:1` : "—"}
          </p>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[380px,1fr]">
        <motion.div
          layout
          className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/40 p-6"
        >
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              Market Preferences
            </h2>
            <p className="text-xs text-slate-400">
              Configure the AI context before requesting analysis or letting the autopilot run.
            </p>
          </div>
          <div className="grid gap-4">
            {statusQuery.data?.preferences.symbols && (
              <div className="flex flex-wrap gap-2">
                {statusQuery.data.preferences.symbols.map((item) => (
                  <button
                    key={item}
                    onClick={() => setSymbol(item)}
                    className={clsx(
                      "rounded-full border px-3 py-1 text-xs transition",
                      symbol === item
                        ? "border-primary-500 bg-primary-500/20 text-primary-200"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:border-primary-500/40"
                    )}
                    type="button"
                  >
                    {item}
                  </button>
                ))}
              </div>
            )}
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-slate-300">Symbol</span>
              <input
                value={symbol}
                onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-slate-300">Timeframe</span>
              <select
                value={timeframe}
                onChange={(event) => setTimeframe(event.target.value)}
                className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 outline-none focus:ring-2 focus:ring-primary-500"
              >
                {timeframes.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-slate-300">Risk profile</span>
              <div className="grid grid-cols-3 gap-2">
                {riskProfiles.map((option) => (
                  <button
                    key={option.value}
                    onClick={() => setRiskProfile(option.value)}
                    className={clsx(
                      "rounded-md border px-3 py-2 text-sm transition",
                      riskProfile === option.value
                        ? "border-primary-500 bg-primary-500/20 text-primary-200"
                        : "border-slate-700 bg-slate-950 text-slate-300 hover:border-primary-500/50"
                    )}
                    type="button"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </label>
          </div>
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => analyzeMutation.mutate()}
            disabled={analyzeMutation.isPending}
            className="rounded-lg bg-primary-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-primary-400 disabled:cursor-progress disabled:bg-primary-500/40"
          >
            {analyzeMutation.isPending ? "Analyzing..." : "Run Gemini Analysis"}
          </motion.button>
          {analyzeMutation.isError && (
            <p className="rounded-md border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-sm text-rose-300">
              {analyzeMutation.error.message}
            </p>
          )}
        </motion.div>
        <motion.div
          layout
          className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6"
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">
                Gemini Decision Engine
              </h2>
              <p className="text-xs text-slate-400">
                Decisions are probabilistic. No outcome is guaranteed—apply risk management.
              </p>
            </div>
            {analysis && (
              <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
                Confidence {Math.round(analysis.decision.confidence * 100)}%
              </span>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Action</p>
              <p className="text-2xl font-semibold text-primary-200">
                {analysis ? analysis.decision.action.toUpperCase() : "—"}
              </p>
            </div>
            <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
              <p className="text-xs uppercase tracking-wide text-slate-500">Lot size</p>
              <p className="text-2xl font-semibold text-primary-200">
                {analysis ? analysis.metrics.suggestedLotSize.toFixed(2) : "—"}
              </p>
            </div>
          </div>
          {analysis && (
            <div className="space-y-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">Rationale</p>
              <ul className="space-y-2 text-sm text-slate-300">
                {analysis.decision.rationale.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1 size-1.5 rounded-full bg-primary-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorClose" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" stroke="#64748b" />
                <YAxis stroke="#64748b" domain={["auto", "auto"]} />
                <Tooltip
                  wrapperClassName="text-xs"
                  contentStyle={{
                    backgroundColor: "rgba(15,23,42,0.9)",
                    borderColor: "#1e293b",
                    color: "#e2e8f0"
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="close"
                  stroke="#38bdf8"
                  fillOpacity={1}
                  fill="url(#colorClose)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </section>

      <section className="grid gap-6 lg:grid-cols-[380px,1fr]">
        <motion.div
          layout
          className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/40 p-6"
        >
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Manual Execution</h2>
            <p className="text-xs text-slate-400">
              Override or confirm trades before sending them to MetaTrader5.
            </p>
          </div>
          <motion.button
            whileTap={{ scale: 0.97 }}
            disabled={
              !analysis ||
              analysis.decision.action === "hold" ||
              tradeMutation.isPending
            }
            onClick={() => {
              if (!analysis || analysis.decision.action === "hold") {
                return;
              }
              const factor = pipFactor(analysis.market.symbol);
              const precision = pricePrecision(analysis.market.symbol);
              const stopLossPrice =
                analysis.market.bid -
                (analysis.decision.action === "buy" ? 1 : -1) *
                  (analysis.decision.stopLossPips ?? 20) *
                  factor;
              const takeProfitPrice =
                analysis.market.bid +
                (analysis.decision.action === "buy" ? 1 : -1) *
                  (analysis.decision.takeProfitPips ?? 40) *
                  factor;

              tradeMutation.mutate({
                action: analysis.decision.action,
                volume: Math.max(0.01, analysis.metrics.suggestedLotSize),
                stopLoss: Number(stopLossPrice.toFixed(precision)),
                takeProfit: Number(takeProfitPrice.toFixed(precision))
              });
            }}
            className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800"
          >
            {tradeMutation.isPending ? "Executing..." : "Execute Recommended Trade"}
          </motion.button>
          {tradeMutation.isError && (
            <p className="rounded-md border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-sm text-rose-300">
              {tradeMutation.error.message}
            </p>
          )}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-300">
            <p className="font-semibold text-slate-200">Risk Footnote</p>
            <p>
              No trading system can guarantee profits. Deploy on demo before live
              capital. Consider additional safeguards such as max daily loss and equity
              alerts.
            </p>
          </div>
        </motion.div>
        <motion.div
          layout
          className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900/40 p-6"
        >
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-slate-100">Open Positions</h2>
            <p className="text-xs text-slate-400">
              Live positions synced from the MetaTrader 5 account via MetaApi.
            </p>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-800">
            <table className="min-w-full divide-y divide-slate-800 text-sm">
              <thead className="bg-slate-950/50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Symbol</th>
                  <th className="px-3 py-2 text-left">Side</th>
                  <th className="px-3 py-2 text-right">Volume</th>
                  <th className="px-3 py-2 text-right">Entry</th>
                  <th className="px-3 py-2 text-right">P/L</th>
                  <th className="px-3 py-2 text-right">Pips</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/40">
                {positionsQuery.data?.positions.length ? (
                  positionsQuery.data.positions.map((position) => {
                    const pipGain = toPips(
                      position.currentPrice - position.openPrice,
                      position.symbol
                    );
                    const isBuy = position.type.toLowerCase().includes("buy");
                    const profitColor =
                      position.profit >= 0 ? "text-emerald-400" : "text-rose-400";
                    return (
                      <tr key={position.id}>
                        <td className="px-3 py-2 font-semibold text-slate-200">
                          {position.symbol}
                        </td>
                        <td className="px-3 py-2 text-slate-300">
                          {isBuy ? "BUY" : "SELL"}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {position.volume.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-400">
                          {position.openPrice.toFixed(5)}
                        </td>
                        <td className={clsx("px-3 py-2 text-right", profitColor)}>
                          {formatCurrency(position.profit)}
                        </td>
                        <td className={clsx("px-3 py-2 text-right", profitColor)}>
                          {pipGain.toFixed(1)}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      No open positions detected.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">Trade History</h2>
            <p className="text-xs text-slate-400">
              Recent MetaTrader executions and their contribution to performance.
            </p>
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-slate-800">
          <table className="min-w-full divide-y divide-slate-800 text-sm">
            <thead className="bg-slate-950/50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Time</th>
                <th className="px-3 py-2 text-left">Symbol</th>
                <th className="px-3 py-2 text-left">Type</th>
                <th className="px-3 py-2 text-right">Volume</th>
                <th className="px-3 py-2 text-right">Price</th>
                <th className="px-3 py-2 text-right">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/40">
              {historyQuery.data?.deals.length ? (
                historyQuery.data.deals.map((deal) => (
                  <tr key={deal.id}>
                    <td className="px-3 py-2 text-slate-400">
                      {new Date(deal.timestamp).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-slate-200">{deal.symbol}</td>
                    <td className="px-3 py-2 text-slate-300">{deal.type}</td>
                    <td className="px-3 py-2 text-right text-slate-300">
                      {deal.volume.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-400">
                      {deal.openPrice?.toFixed(5) ?? "—"}
                    </td>
                    <td
                      className={clsx(
                        "px-3 py-2 text-right",
                        deal.profit >= 0 ? "text-emerald-400" : "text-rose-400"
                      )}
                    >
                      {formatCurrency(deal.profit)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    Waiting for completed trades.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6 text-xs text-slate-500">
        <p>
          This application does not guarantee profits. Market conditions can change
          rapidly, and automated execution requires vigilant monitoring. Always comply
          with local regulations and broker agreements when deploying automated
          trading strategies.
        </p>
      </footer>
    </main>
  );
}
