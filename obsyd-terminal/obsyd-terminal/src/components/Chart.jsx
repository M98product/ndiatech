import { useEffect, useRef, useState } from "react";
import { createChart, CrosshairMode } from "lightweight-charts";
import { montra, usePoll } from "../lib/api.js";

const FRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"];

function fmt(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(2)}K`;
  if (a >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toPrecision(4)}`;
}

/** Chart en bougies à partir des bougies de l'API Montra (prix en devise de cotation, converti en USD). */
export default function Chart({ token, circulating }) {
  const box = useRef(null);
  const chart = useRef(null);
  const series = useRef(null);
  const [tf, setTf] = useState("1m");
  const [mode, setMode] = useState("mcap");
  const { data, error } = usePoll(() => montra.candles(token, tf, 500), [token, tf], 10_000);
  const fitted = useRef("");

  useEffect(() => {
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: "#0a0a0b" }, textColor: "#a7aab0", fontFamily: "Inter, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: "#151517" }, horzLines: { color: "#151517" } },
      rightPriceScale: { borderColor: "#1f1f22" },
      timeScale: { borderColor: "#1f1f22", timeVisible: true, secondsVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
    });
    series.current = c.addCandlestickSeries({
      upColor: "#3ddc84", downColor: "#ff5470", borderVisible: false, wickUpColor: "#3ddc84", wickDownColor: "#ff5470",
      priceFormat: { type: "custom", minMove: 1e-12, formatter: fmt },
    });
    chart.current = c;
    return () => c.remove();
  }, []);

  useEffect(() => {
    const candles = data?.candles;
    if (!series.current || !Array.isArray(candles)) return;
    const mult = mode === "mcap" ? circulating : 1;
    const rows = candles
      .map((c) => {
        const k = (Number(c.quoteUsd) || 1) * mult;
        return { time: Math.floor(c.t / 1000), open: Number(c.open) * k, high: Number(c.high) * k, low: Number(c.low) * k, close: Number(c.close) * k };
      })
      .filter((c, i, a) => c.close > 0 && (i === 0 || c.time > a[i - 1].time));
    series.current.setData(rows);
    const key = `${token}:${tf}:${mode}`;
    if (fitted.current !== key && rows.length) {
      chart.current.timeScale().fitContent();
      fitted.current = key;
    }
  }, [data, mode, circulating, token, tf]);

  return (
    <div className="panel">
      <div className="panel-title" style={{ gap: 6 }}>
        <div style={{ display: "flex", gap: 4 }}>
          {FRAMES.map((f) => <button key={f} className={`chip ${tf === f ? "on" : ""}`} onClick={() => setTf(f)}>{f}</button>)}
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          <button className={`chip ${mode === "mcap" ? "on" : ""}`} onClick={() => setMode("mcap")}>Market cap</button>
          <button className={`chip ${mode === "price" ? "on" : ""}`} onClick={() => setMode("price")}>Prix</button>
        </div>
      </div>
      <div style={{ height: 440, position: "relative" }}>
        <div ref={box} style={{ position: "absolute", inset: 0 }} />
        {error && !data && <div className="empty" style={{ position: "absolute", inset: 0 }}>{error}</div>}
      </div>
    </div>
  );
}
