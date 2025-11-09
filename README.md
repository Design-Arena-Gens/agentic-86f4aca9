# Agentic Forex AI Autopilot

Autonomous forex trading dashboard that merges Gemini market intelligence with live MetaTrader 5 execution via the MetaApi bridge. Built with Next.js 14, Tailwind CSS, and React Query for real-time orchestration.

> ⚠️ **Risk disclaimer:** This software does not guarantee profits. Foreign exchange trading is highly speculative and may result in substantial losses. Operate on demo accounts before going live and comply with all regulatory/ broker obligations.

## Features

- Gemini-driven market analysis tuned for disciplined risk-aware outputs
- Real-time MetaTrader 5 account telemetry (balance, equity, margin, open positions)
- One-click or autonomous trade execution with adaptive lot sizing
- Historical trade review sourced directly from MetaTrader deals/orders
- Responsive, animated UI optimised for desktop monitoring dashboards

## Quickstart

```bash
npm install
npm run dev
```

Then browse to `http://localhost:3000`.

## Environment

Set the following environment variables (e.g. in `.env.local`):

```bash
GEMINI_API_KEY=your_gemini_key
METAAPI_TOKEN=your_metaapi_token
METAAPI_ACCOUNT_ID=your_metaapi_account_id
# Optional comma-separated override
META_TRADING_SYMBOLS=EURUSD,GBPUSD,USDJPY
```

- **Gemini**: obtain from Google AI Studio.
- **MetaApi**: create a MetaApi account, connect your MT5 broker account, and grab the token + account ID.

## Scripts

- `npm run dev` – start local development server
- `npm run build` – generate production build
- `npm run start` – run production build locally
- `npm run lint` – lint with Next.js defaults

## Deployment

Deploy to Vercel; ensure environment variables are configured in project settings. Use the provided production command:

```bash
vercel deploy --prod --yes --token $VERCEL_TOKEN --name agentic-86f4aca9
```

Verify DNS propagation afterwards:

```bash
curl https://agentic-86f4aca9.vercel.app
```

## Architecture Notes

- API routes under `app/api` proxy all Gemini and MetaApi actions on the server for security.
- Market analytics compute EMA, RSI, and ATR locally before prompting Gemini for a trade plan.
- Auto-trading cadence is orchestrated client-side to keep Vercel hosting stateless; background schedulers may require external cron services.

## Compliance Checklist

- Always test on demo before funding live.
- Monitor broker trade limits, slippage, and network latency.
- Consider additional guardrails (daily loss caps, session throttling) before scaling capital.

Use responsibly. Continuous oversight is mandatory for any autonomous trading workflow.
