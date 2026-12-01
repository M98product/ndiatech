import { useEffect, useRef, useState } from "react";
import { createChart, CrosshairMode } from "lightweight-charts";
import { priceFromReserves } from "../lib/indexer.js";
import { TOTAL_SUPPLY } from "../config.js";

const FRAMES = [["1m", 60], ["5m", 300], ["15m", 900], ["1h", 3600], ["4h", 14400]];

/** Bougies construites à partir des trades réels du token. */
function buildCandles(trades, startPrice, createdAt, tf, mult) {
  const out = [];
  let prev = startPrice * mult;
  let cur = null;
  const push = () => cur && out.push(cur);
  const bucket = (ts) => Math.floor(ts / tf) * tf;
  cur = { time: bucket(createdAt), open: prev, high: prev, low: prev, close: prev };
  for (const t of trades) {
    const p = priceFromReserves(t.reserveHype, t.reserveToken) * mult;
    const b = bucket(t.ts);
    if (b !== cur.time) {
      push();
      cur = { time: b, open: prev, high: Math.max(prev, p), low: Math.min(prev, p), close: p };
    } else {
      cur.high = Math.max(cur.high, p);
      cur.low = Math.min(cur.low, p);
      cur.close = p;
    }
    prev = p;
  }
  push();
  // dédoublonnage de sécurité (le temps doit être strictement croissant)
  return out.filter((c, i) => i === 0 || c.time > out[i - 1].time);
}

export default function PriceChart({ token, trades, virtualHype, usd }) {
  const box = useRef(null);
  const chart = useRef(null);
  const series = useRef(null);
  const [tf, setTf] = useState(300);
  const [mode, setMode] = useState("mcap"); // mcap | price

  useEffect(() => {
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: "#0a0a0b" }, textColor: "#a7aab0", fontFamily: "Inter, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: "#17171a" }, horzLines: { color: "#17171a" } },
      rightPriceScale: { borderColor: "#1f1f22" },
      timeScale: { borderColor: "#1f1f22", timeVisible: true, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
    });
    series.current = c.addCandlestickSeries({
      upColor: "#3ddc84", downColor: "#ff5470", borderVisible: false, wickUpColor: "#3ddc84", wickDownColor: "#ff5470",
      priceFormat: { type: "custom", minMove: 1e-12, formatter: (v) => fmt(v) },
    });
    chart.current = c;
    return () => c.remove();
  }, []);

  const unit = usd ? "$" : "";
  function fmt(v) {
    const a = Math.abs(v);
    const s = a >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : a >= 1e3 ? `${(v / 1e3).toFixed(2)}K` : a >= 1 ? v.toFixed(2) : v.toPrecision(4);
    return `${unit}${s}`;
  }

  useEffect(() => {
    if (!series.current || !virtualHype) return;
    const start = priceFromReserves(virtualHype, TOTAL_SUPPLY);
    const mult = (usd || 1) * (mode === "mcap" ? 1e9 : 1);
    const data = buildCandles(trades, start, token.createdAt, tf, mult);
    series.current.applyOptions({ priceFormat: { type: "custom", minMove: 1e-12, formatter: fmt } });
    series.current.setData(data);
  }, [trades.length, tf, mode, usd, virtualHype, token.createdAt]); // eslint-disable-line

  useEffect(() => { chart.current?.timeScale().fitContent(); }, [tf, mode]);

  return (
    <div>
      <div className="chart-tools">
        {FRAMES.map(([l, s]) => <button key={s} className={`chip ${tf === s ? "on" : ""}`} onClick={() => setTf(s)}>{l}</button>)}
        <span style={{ flex: 1 }} />
        <button className={`chip ${mode === "mcap" ? "on" : ""}`} onClick={() => setMode("mcap")}>Market cap</button>
        <button className={`chip ${mode === "price" ? "on" : ""}`} onClick={() => setMode("price")}>Prix</button>
        <span className="chip" style={{ cursor: "default" }}>{usd ? "USD" : "HYPE"}</span>
      </div>
      <div className="chart-box" ref={box} />
    </div>
  );
}
