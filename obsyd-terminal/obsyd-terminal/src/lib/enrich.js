// Données supplémentaires par token (part du dev, liquidité, historique du dev),
// chargées seulement quand un filtre en a besoin, avec cache et peu de requêtes en parallèle.
import { useEffect, useState } from "react";
import { montra } from "./api.js";

const holderCache = new Map(); // token -> { at, data }
const devCache = new Map();    // creator -> { at, data }
const HOLDER_TTL = 60_000;
const DEV_TTL = 10 * 60_000;

const queue = [];
let running = 0;
const MAX = 3;
const listeners = new Set();
let version = 0;
const notify = () => { version++; listeners.forEach((l) => l(version)); };

function pump() {
  while (running < MAX && queue.length) {
    const job = queue.shift();
    running++;
    job().finally(() => { running--; notify(); pump(); });
  }
}
const pending = new Set();
function enqueue(key, fn) {
  if (pending.has(key)) return;
  pending.add(key);
  queue.push(() => fn().catch(() => {}).finally(() => pending.delete(key)));
  pump();
}

const fresh = (c, ttl) => c && Date.now() - c.at < ttl;

/** Part du dev, tokens dans le pool, top 10. */
export function holderInfo(t) {
  const c = holderCache.get(t.address);
  if (!fresh(c, HOLDER_TTL)) {
    enqueue(`h:${t.address}`, async () => {
      const d = await montra.holders(t.address, 1);
      if (!d) return;
      const circulating = (Number(t.supply) - Number(t.burned)) / 1e18;
      holderCache.set(t.address, {
        at: Date.now(),
        data: {
          devPct: d.creatorPct ?? 0,
          top10Pct: d.top10Pct ?? 0,
          inPoolPct: d.inPoolPct ?? 0,
          // valeur en $ des tokens encore dans le pool (approximation de la liquidité)
          liqUsd: ((d.inPoolPct ?? 0) / 100) * circulating * (t.priceUsd ?? 0),
        },
      });
    });
  }
  return c?.data ?? null;
}

/** Nombre de lancements du dev et combien ont gradué. */
export function devInfo(creator) {
  const c = devCache.get(creator);
  if (!fresh(c, DEV_TTL)) {
    enqueue(`d:${creator}`, async () => {
      const d = await montra.launches(creator);
      if (!d) return;
      const tokens = d.tokens ?? [];
      devCache.set(creator, {
        at: Date.now(),
        data: { launches: d.total ?? tokens.length, graduated: tokens.filter((x) => x.graduation?.stage === "graduated").length },
      });
    });
  }
  return c?.data ?? null;
}

/** Re-render quand de nouvelles données arrivent. */
export function useEnrichVersion() {
  const [v, setV] = useState(version);
  useEffect(() => { listeners.add(setV); return () => listeners.delete(setV); }, []);
  return v;
}

// ---------------------------------------------------------------- filtres

export const FILTER_FIELDS = [
  { key: "ageMin", label: "Âge min", unit: "min", group: "Token" },
  { key: "ageMax", label: "Âge max", unit: "min", group: "Token" },
  { key: "mcMin", label: "Market cap min", unit: "k$", group: "Marché" },
  { key: "mcMax", label: "Market cap max", unit: "k$", group: "Marché" },
  { key: "vol1hMin", label: "Volume 1h min", unit: "k$", group: "Marché" },
  { key: "vol24hMin", label: "Volume 24h min", unit: "k$", group: "Marché" },
  { key: "liqMin", label: "Liquidité min", unit: "k$", group: "Marché", enrich: "holders" },
  { key: "holdersMin", label: "Holders min", unit: "", group: "Marché" },
  { key: "tradersMin", label: "Traders 1h min", unit: "", group: "Marché" },
  { key: "devHoldMax", label: "Dev détient max", unit: "%", group: "Dev", enrich: "holders" },
  { key: "top10Max", label: "Top 10 détient max", unit: "%", group: "Dev", enrich: "holders" },
  { key: "devLaunchMax", label: "Lancements du dev max", unit: "", group: "Dev", enrich: "dev" },
  { key: "devGradMin", label: "Tokens gradués du dev min", unit: "", group: "Dev", enrich: "dev" },
];

export const activeCount = (f) => FILTER_FIELDS.filter((x) => f?.[x.key] !== "" && f?.[x.key] !== undefined).length;

const n = (v) => (v === "" || v === undefined ? null : Number(v));

/** Renvoie true / false, ou null si une donnée nécessaire n'est pas encore chargée. */
export function passes(t, f) {
  if (!f) return true;
  const ageMin = (Date.now() - t.launchedAt) / 60_000;
  const chk = [
    [n(f.ageMin), (v) => ageMin >= v],
    [n(f.ageMax), (v) => ageMin <= v],
    [n(f.mcMin), (v) => (t.marketCapUsd ?? 0) >= v * 1000],
    [n(f.mcMax), (v) => (t.marketCapUsd ?? 0) <= v * 1000],
    [n(f.vol1hMin), (v) => (t.volume1hUsd ?? 0) >= v * 1000],
    [n(f.vol24hMin), (v) => (t.volume24hUsd ?? 0) >= v * 1000],
    [n(f.holdersMin), (v) => (t.holders ?? 0) >= v],
    [n(f.tradersMin), (v) => (t.traders1h ?? 0) >= v],
  ];
  for (const [v, ok] of chk) if (v !== null && !ok(v)) return false;

  const needH = [f.liqMin, f.devHoldMax, f.top10Max].some((v) => n(v) !== null);
  const needD = [f.devLaunchMax, f.devGradMin].some((v) => n(v) !== null);
  let unknown = false;
  if (needH) {
    const h = holderInfo(t);
    if (!h) unknown = true;
    else {
      if (n(f.liqMin) !== null && h.liqUsd < n(f.liqMin) * 1000) return false;
      if (n(f.devHoldMax) !== null && h.devPct > n(f.devHoldMax)) return false;
      if (n(f.top10Max) !== null && h.top10Pct > n(f.top10Max)) return false;
    }
  }
  if (needD) {
    const d = devInfo(t.creator);
    if (!d) unknown = true;
    else {
      if (n(f.devLaunchMax) !== null && d.launches > n(f.devLaunchMax)) return false;
      if (n(f.devGradMin) !== null && d.graduated < n(f.devGradMin)) return false;
    }
  }
  return unknown ? null : true;
}

/** Lecture du cache sans déclencher de requête (pour l'affichage sur les cartes). */
export const peekHolder = (address) => holderCache.get(address)?.data ?? null;
export const peekDev = (creator) => devCache.get(creator)?.data ?? null;
