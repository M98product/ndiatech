// Indexeur côté navigateur : lit les événements du launchpad directement sur
// la chaîne (eth_getLogs), les met en cache localement et se met à jour en continu.
// Aucune donnée simulée : tout ce qui s'affiche vient de la blockchain.
import { useSyncExternalStore } from "react";
import { getAbiItem, formatEther } from "viem";
import { publicClient } from "./client.js";
import { launchpadAbi } from "./abi.js";
import { LAUNCHPAD, DEPLOY_BLOCK, CHAIN_ID, CONFIGURED, TOTAL_SUPPLY } from "../config.js";

const EV_CREATED = getAbiItem({ abi: launchpadAbi, name: "TokenCreated" });
const EV_TRADE = getAbiItem({ abi: launchpadAbi, name: "Trade" });
const CACHE_KEY = `obsyd:idx:v1:${CHAIN_ID}:${LAUNCHPAD.toLowerCase()}`;

const state = {
  ready: false,
  syncing: false,
  error: null,
  head: 0n,
  cursor: DEPLOY_BLOCK > 0n ? DEPLOY_BLOCK - 1n : -1n, // dernier bloc indexé
  virtualHype: null,
  tokens: new Map(), // address(lower) -> token
  trades: [], // triés par (block, logIndex)
  version: 0,
};
const listeners = new Set();
function emit() {
  state.version++;
  snapshot = { ...state };
  listeners.forEach((l) => l());
}
let snapshot = { ...state };

export function parseMetadata(str) {
  try {
    const m = JSON.parse(str || "{}");
    const safeUrl = (u) => (typeof u === "string" && /^(https?:\/\/|ipfs:\/\/)/i.test(u) ? u : "");
    return {
      image: safeUrl(m.image),
      description: typeof m.description === "string" ? m.description.slice(0, 600) : "",
      website: safeUrl(m.website),
      x: safeUrl(m.x),
      telegram: safeUrl(m.telegram),
    };
  } catch {
    return { image: "", description: "", website: "", x: "", telegram: "" };
  }
}

function addLogs(logs) {
  for (const l of logs) {
    if (l.eventName === "TokenCreated") {
      const a = l.args;
      const key = a.token.toLowerCase();
      if (!state.tokens.has(key)) {
        state.tokens.set(key, {
          address: a.token,
          creator: a.creator,
          name: a.name,
          symbol: a.symbol,
          meta: parseMetadata(a.metadata),
          createdAt: Number(a.timestamp),
          block: l.blockNumber,
        });
      }
    } else if (l.eventName === "Trade") {
      const a = l.args;
      state.trades.push({
        id: `${l.transactionHash}:${l.logIndex}`,
        token: a.token.toLowerCase(),
        trader: a.trader,
        isBuy: a.isBuy,
        hype: a.hypeAmount,
        amount: a.tokenAmount,
        fee: a.fee,
        reserveHype: a.reserveHype,
        reserveToken: a.reserveToken,
        ts: Number(a.timestamp),
        hash: l.transactionHash,
        block: l.blockNumber,
        logIndex: l.logIndex,
      });
    }
  }
}

function save() {
  try {
    const data = {
      cursor: state.cursor.toString(),
      virtualHype: state.virtualHype?.toString() ?? null,
      tokens: [...state.tokens.values()].map((t) => ({ ...t, block: t.block.toString() })),
      trades: state.trades.map((t) => ({
        ...t,
        hype: t.hype.toString(), amount: t.amount.toString(), fee: t.fee.toString(),
        reserveHype: t.reserveHype.toString(), reserveToken: t.reserveToken.toString(), block: t.block.toString(),
      })),
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // quota dépassé : on garde juste l'état en mémoire
  }
}

function load() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    state.cursor = BigInt(d.cursor);
    state.virtualHype = d.virtualHype ? BigInt(d.virtualHype) : null;
    for (const t of d.tokens) state.tokens.set(t.address.toLowerCase(), { ...t, block: BigInt(t.block) });
    state.trades = d.trades.map((t) => ({
      ...t,
      hype: BigInt(t.hype), amount: BigInt(t.amount), fee: BigInt(t.fee),
      reserveHype: BigInt(t.reserveHype), reserveToken: BigInt(t.reserveToken), block: BigInt(t.block),
    }));
    state.ready = state.tokens.size > 0 || state.trades.length > 0;
  } catch {
    localStorage.removeItem(CACHE_KEY);
  }
}

let chunk = 200_000n;
async function syncOnce() {
  if (!CONFIGURED || state.syncing) return;
  state.syncing = true;
  try {
    if (state.virtualHype === null) {
      state.virtualHype = await publicClient.readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "virtualHype" });
    }
    const head = await publicClient.getBlockNumber();
    state.head = head;
    while (state.cursor < head) {
      const from = state.cursor + 1n;
      const to = from + chunk - 1n > head ? head : from + chunk - 1n;
      let logs;
      try {
        logs = await publicClient.getLogs({ address: LAUNCHPAD, events: [EV_CREATED, EV_TRADE], fromBlock: from, toBlock: to, strict: true });
      } catch (e) {
        if (chunk > 1_000n) { chunk /= 4n; continue; }
        throw e;
      }
      addLogs(logs);
      state.cursor = to;
      if (chunk < 2_000_000n) chunk *= 2n;
      if (logs.length) emit();
    }
    state.trades.sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1));
    state.error = null;
    state.ready = true;
    save();
  } catch (e) {
    state.error = e?.shortMessage || e?.message || String(e);
  } finally {
    state.syncing = false;
    emit();
  }
}

let started = false;
export function startIndexer() {
  if (started) return;
  started = true;
  load();
  emit();
  syncOnce();
  setInterval(syncOnce, 2500);
}
export const refreshNow = () => syncOnce();

export function useIndex() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => snapshot,
  );
}

// ------------------------------------------------------------------ dérivés

/** Prix en HYPE (nombre) à partir des réserves. */
export function priceFromReserves(rh, rt) {
  if (!rt) return 0;
  return Number(formatEther((rh * 10n ** 18n) / rt));
}

/** Statistiques par token, calculées à partir des trades réels. */
export function computeMarkets(idx) {
  const now = Date.now() / 1000;
  const startPrice = idx.virtualHype ? priceFromReserves(idx.virtualHype, TOTAL_SUPPLY) : 0;
  const m = new Map();
  for (const t of idx.tokens.values()) {
    m.set(t.address.toLowerCase(), {
      ...t,
      price: startPrice,
      price24hAgo: null,
      vol24: 0, vol1h: 0, volAll: 0,
      trades: 0, trades24: 0,
      lastTradeAt: t.createdAt,
      liquidity: 0, // HYPE réels dans le pool
      creatorFees: 0,
      spark: [],
      traders1h: new Set(),
    });
  }
  for (const tr of idx.trades) {
    const k = m.get(tr.token);
    if (!k) continue;
    const p = priceFromReserves(tr.reserveHype, tr.reserveToken);
    const h = Number(formatEther(tr.hype));
    if (tr.ts <= now - 86400) k.price24hAgo = p;
    k.price = p;
    k.volAll += h;
    k.trades += 1;
    k.lastTradeAt = tr.ts;
    k.liquidity = Number(formatEther(tr.reserveHype - (idx.virtualHype ?? 0n)));
    k.creatorFees += Number(formatEther(tr.fee)) / 2;
    if (tr.ts > now - 86400) { k.vol24 += h; k.trades24 += 1; k.spark.push(p); }
    if (tr.ts > now - 3600) { k.vol1h += h; k.traders1h.add(tr.trader); }
  }
  const out = [];
  for (const k of m.values()) {
    const ref = k.price24hAgo ?? startPrice;
    k.change24 = ref ? ((k.price - ref) / ref) * 100 : 0;
    k.mcap = k.price * 1_000_000_000;
    k.traders1h = k.traders1h.size;
    if (k.spark.length === 0) k.spark = [ref, k.price];
    else k.spark = [ref, ...k.spark];
    out.push(k);
  }
  return out;
}

export function platformStats(idx, markets) {
  const now = Date.now() / 1000;
  let vol24 = 0, fees = 0;
  for (const tr of idx.trades) {
    if (tr.ts > now - 86400) vol24 += Number(formatEther(tr.hype));
    fees += Number(formatEther(tr.fee));
  }
  return { vol24, fees, tokens: markets.length, trades: idx.trades.length };
}
