import { useSyncExternalStore } from "react";
import { publicClient } from "./client.js";
import { prepareToSend } from "./wallet.js";
import { refreshNow } from "./indexer.js";

// ---------------------------------------------------------------- toasts
let toasts = [];
const ls = new Set();
const emit = () => ls.forEach((l) => l());
export const useToasts = () => useSyncExternalStore((cb) => { ls.add(cb); return () => ls.delete(cb); }, () => toasts);
export function toast(kind, text, hash) {
  const id = Math.random().toString(36).slice(2);
  toasts = [...toasts, { id, kind, text, hash }];
  emit();
  setTimeout(() => dismiss(id), kind === "error" ? 9000 : 6000);
  return id;
}
export function dismiss(id) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function errorText(e) {
  const m = e?.shortMessage || e?.details || e?.message || String(e);
  if (/User rejected|denied|4001/i.test(m)) return "Transaction refusée dans le wallet.";
  if (/insufficient funds/i.test(m)) return "Solde HYPE insuffisant (montant + gas).";
  if (/Slippage/i.test(m)) return "Le prix a bougé au-delà de ta tolérance de slippage. Réessaie.";
  if (/Expired/i.test(m)) return "Transaction expirée. Réessaie.";
  if (/InsufficientCreationFee/i.test(m)) return "Frais de création insuffisants.";
  if (/BadName/i.test(m)) return "Nom (32 max) ou ticker (12 max) invalide.";
  return m.split("\n")[0].slice(0, 220);
}

/** Envoie un appel de contrat, attend la confirmation, notifie. */
export async function sendContract({ address, abi, functionName, args, value, label }) {
  const client = await prepareToSend();
  // simulation préalable : on obtient la vraie erreur avant de signer
  await publicClient.simulateContract({ account: client.account, address, abi, functionName, args, value });
  const hash = await client.writeContract({ address, abi, functionName, args, value, account: client.account, chain: client.chain });
  const id = toast("pending", `${label} : en attente de confirmation…`, hash);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
  dismiss(id);
  if (receipt.status !== "success") throw new Error("La transaction a échoué sur la chaîne.");
  toast("success", `${label} : confirmé`, hash);
  refreshNow();
  return receipt;
}

export async function sendNative({ to, value, label }) {
  const client = await prepareToSend();
  const hash = await client.sendTransaction({ to, value, account: client.account, chain: client.chain });
  const id = toast("pending", `${label} : en attente…`, hash);
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
  dismiss(id);
  if (receipt.status !== "success") throw new Error("La transaction a échoué.");
  toast("success", `${label} : confirmé`, hash);
  return receipt;
}
