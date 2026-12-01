import { useEffect, useState } from "react";

export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");

export function fmtUsd(n) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (a >= 1) return `$${n.toFixed(2)}`;
  if (a === 0) return "$0";
  return `$${n.toPrecision(3)}`;
}

export function fmtNum(n, max = 2) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1)}K`;
  if (a >= 1) return n.toLocaleString("fr-FR", { maximumFractionDigits: max });
  if (a === 0) return "0";
  return n.toLocaleString("fr-FR", { maximumSignificantDigits: 3 });
}

/** Petit prix lisible : 0.0₅123 */
export function fmtPrice(p) {
  if (!p || !isFinite(p)) return "—";
  if (p >= 0.01) return p.toLocaleString("fr-FR", { maximumFractionDigits: 4 });
  const s = p.toExponential(3);
  const [m, e] = s.split("e-");
  const zeros = Number(e) - 1;
  const digits = m.replace(".", "").slice(0, 4);
  const sub = String(zeros).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[d]).join("");
  return `0.0${sub}${digits}`;
}

export function fmtPct(n) {
  if (!isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

export function ago(ts) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}j`;
}

export function ipfs(url) {
  if (!url) return "";
  if (url.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${url.slice(7)}`;
  return url;
}

// Prix HYPE/USD depuis l'API publique Hyperliquid
let hypeUsd = null;
let mids = {};
let hypeListeners = new Set();
let midListeners = new Set();
let hypeStarted = false;
async function fetchHype() {
  try {
    const r = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "allMids" }),
    });
    const d = await r.json();
    mids = { BTC: Number(d?.BTC) || null, ETH: Number(d?.ETH) || null, HYPE: Number(d?.HYPE) || null };
    midListeners.forEach((l) => l(mids));
    const v = Number(d?.HYPE);
    if (v > 0) {
      hypeUsd = v;
      hypeListeners.forEach((l) => l(v));
    }
  } catch {
    // on garde la dernière valeur
  }
}
export function useHypeUsd() {
  const [v, setV] = useState(hypeUsd);
  useEffect(() => {
    hypeListeners.add(setV);
    if (!hypeStarted) {
      hypeStarted = true;
      fetchHype();
      setInterval(fetchHype, 30_000);
    }
    return () => hypeListeners.delete(setV);
  }, []);
  return v;
}

/** Prix BTC / ETH / HYPE (Hyperliquid), rafraîchis toutes les 30 s */
export function useMids() {
  const [v, setV] = useState(mids);
  useEffect(() => {
    midListeners.add(setV);
    if (!hypeStarted) {
      hypeStarted = true;
      fetchHype();
      setInterval(fetchHype, 30_000);
    }
    return () => midListeners.delete(setV);
  }, []);
  return v;
}

/** Re-render régulier (pour les "il y a 12s") */
export function useTick(ms = 5000) {
  const [, s] = useState(0);
  useEffect(() => {
    const i = setInterval(() => s((x) => x + 1), ms);
    return () => clearInterval(i);
  }, [ms]);
}
