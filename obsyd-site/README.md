# Obsyd — obsyd.online

Demo trading on real Hyperliquid perps: long / short up to 1000x, live prices, L2 order book, trade tape and TradingView (Lightweight Charts) candles. Balance and positions are simulated in the browser (localStorage).

## Files
- `index.html` — landing page (live market board)
- `trade.html` — trading app (`/trade`, `/trade#BTC`, `/trade#xyz:NVDA`)
- `assets/hl.js` — Hyperliquid public API + WebSocket helpers (no API key needed)
- `assets/app.js` — demo engine: isolated margin, liquidation, TP/SL, limit orders, fees toggle
- `assets/style.css`, `assets/logo.svg`, `favicon.svg`, `vercel.json`

## Deploy on Vercel
1. Push this folder to a GitHub repo (or drag the folder into vercel.com/new).
2. Framework preset: **Other**. No build command, output directory = root.
3. Add the domain `obsyd.online` in Project → Settings → Domains.

## Data
- REST: `https://api.hyperliquid.xyz/info` (`metaAndAssetCtxs`, `allMids`, `candleSnapshot`) for main perps and the `xyz` dex (stocks, indices, commodities, FX).
- WebSocket: `wss://api.hyperliquid.xyz/ws` (`candle`, `l2Book`, `trades`) for the selected market.

## Demo rules
- Start balance $10,000 (+$10k button, Reset button).
- Liquidation price: entry × (1 ∓ (1/leverage − MMR)), MMR = min(0.5%, 0.5/leverage).
- Optional taker fee 0.045% on open and close.
