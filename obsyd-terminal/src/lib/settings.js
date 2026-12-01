// Réglages du terminal, gardés dans le navigateur.
import { useSyncExternalStore } from "react";

const KEY = "obsyd:terminal:settings:v1";
const DEFAULTS = {
  quickBuy: "0.5",          // HYPE par achat rapide
  buyPresets: ["0.1", "0.5", "1", "5"],
  sellPresets: [25, 50, 100],
  slippage: 5,              // %
  sound: true,
  tracked: [],              // [{ address, label }]
  filters: { new: {}, graduating: {}, graduated: {} }, // filtres du Pulse par colonne
  presets: [
    { quickBuy: "0.5", slippage: 5 },
    { quickBuy: "1", slippage: 10 },
    { quickBuy: "5", slippage: 20 },
  ],
  preset: 0,
};

let st = (() => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { ...DEFAULTS }; }
})();
const ls = new Set();
export function setSettings(patch) {
  st = { ...st, ...(typeof patch === "function" ? patch(st) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* quota */ }
  ls.forEach((l) => l());
}
export const getSettings = () => st;

/** Change le montant d'achat rapide / le slippage, et l'enregistre dans le preset actif. */
export function setTrading(patch) {
  setSettings((cur) => {
    const presets = [...(cur.presets ?? DEFAULTS.presets)];
    presets[cur.preset ?? 0] = { ...presets[cur.preset ?? 0], ...patch };
    return { ...patch, presets };
  });
}
/** Active un preset (montant + slippage). */
export function applyPreset(i) {
  setSettings((cur) => {
    const p = (cur.presets ?? DEFAULTS.presets)[i];
    return { preset: i, quickBuy: p.quickBuy, slippage: p.slippage };
  });
}
export const useSettings = () => useSyncExternalStore((cb) => { ls.add(cb); return () => ls.delete(cb); }, () => st);

// Petit bip (sans fichier audio)
let ctx;
export function beep(kind = "buy") {
  if (!st.sound) return;
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = kind === "buy" ? 880 : 440;
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  } catch { /* audio bloqué tant que l'utilisateur n'a pas cliqué */ }
}
