// Client de l'API publique Montra (données réelles d'Elysium).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { API_BASE, STREAM_URL } from "../config.js";

let pausedUntil = 0; // respect du rate limit (429 + Retry-After)

export async function api(path, opts = {}) {
  if (Date.now() < pausedUntil) throw new Error("API en pause (limite de requêtes), nouvel essai sous peu.");
  // Paramètre anti-cache : sans lui, le navigateur ou le proxy Vercel peut renvoyer
  // une ancienne réponse et le Pulse affiche des lancements vieux de plusieurs minutes.
  const sep = path.includes("?") ? "&" : "?";
  const url = `${API_BASE}${path}${sep}_t=${Date.now()}`;
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12_000), cache: "no-store", ...opts });
  if (r.status === 429) {
    pausedUntil = Date.now() + 1000 * Math.min(60, Number(r.headers.get("retry-after")) || 10);
    throw new Error("Trop de requêtes, pause de quelques secondes.");
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`L'API Montra a répondu ${r.status}`);
  return r.json();
}

const qs = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const montra = {
  stats: () => api("/stats"),
  tokens: (params = {}) => api(`/tokens${qs(params)}`),
  token: (a) => api(`/tokens/${a.toLowerCase()}`),
  trades: (a, limit = 60, before) => api(`/tokens/${a.toLowerCase()}/trades${qs({ limit, before })}`),
  candles: (a, interval = "5m", limit = 400) => api(`/tokens/${a.toLowerCase()}/candles${qs({ interval, limit })}`),
  holders: (a, limit = 50) => api(`/tokens/${a.toLowerCase()}/holders${qs({ limit })}`),
  position: (a, w) => api(`/tokens/${a.toLowerCase()}/position/${w.toLowerCase()}`, { cache: "no-store" }),
  holdings: (w, page = 1) => api(`/wallets/${w.toLowerCase()}/holdings${qs({ page })}`, { cache: "no-store" }),
  walletTrades: (w) => api(`/wallets/${w.toLowerCase()}/trades`, { cache: "no-store" }),
  launches: (w) => api(`/wallets/${w.toLowerCase()}/launches`),
};

/** Requête qui se rafraîchit toute seule. */
export function usePoll(fn, deps, ms = 5000, enabled = true) {
  const [state, set] = useState({ data: null, error: null, loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    if (!enabled) return set({ data: null, error: null, loading: false });
    let on = true;
    let timer;
    set((s) => ({ ...s, loading: true }));
    const run = async () => {
      try {
        const d = await fnRef.current();
        if (on) set({ data: d, error: null, loading: false });
      } catch (e) {
        if (on) set((s) => ({ ...s, error: e.message, loading: false }));
      }
      if (on && ms) timer = setTimeout(run, document.hidden ? ms * 4 : ms);
    };
    run();
    return () => { on = false; clearTimeout(timer); };
  }, [...deps, enabled]); // eslint-disable-line
  return state;
}

// ---------------------------------------------------------------- flux temps réel
// Flux SSE de tous les trades Montra. Si le navigateur ne peut pas s'y connecter,
// les pages continuent en rafraîchissement régulier.
const subs = new Set();
let es = null;
let status = "off"; // off | live | down
const stListeners = new Set();
const setStatus = (s) => { status = s; stListeners.forEach((l) => l()); };
export const useStreamStatus = () => useSyncExternalStore((cb) => { stListeners.add(cb); return () => stListeners.delete(cb); }, () => status);

let retry = 0;
function connect() {
  try {
    es = new EventSource(STREAM_URL);
  } catch {
    return setStatus("down");
  }
  es.addEventListener("open", () => { retry = 0; setStatus("live"); });
  es.addEventListener("trade", (e) => {
    try {
      const t = JSON.parse(e.data);
      subs.forEach((s) => s(t));
    } catch { /* trame illisible */ }
  });
  es.addEventListener("error", () => {
    setStatus("down");
    if (es.readyState === EventSource.CLOSED) {
      es.close();
      setTimeout(connect, Math.min(60_000, 2000 * 2 ** retry++));
    }
  });
}
export function onTrade(fn) {
  subs.add(fn);
  if (!es) connect();
  return () => subs.delete(fn);
}

// ---------------------------------------------------------------- helpers de données
export const num = (v) => (v === null || v === undefined ? null : Number(v));
export const wei = (v, d = 18) => (v ? Number(v) / 10 ** d : 0);
export const tokenUsd = (t) => t?.marketCapUsd ?? null;
