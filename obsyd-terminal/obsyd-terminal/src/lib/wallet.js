// État du wallet connecté : extension (MetaMask, Rabby…) ou wallet Obsyd importé.
import { useSyncExternalStore } from "react";
import { createWalletClient, custom, http, numberToHex } from "viem";
import { elysium, RPC_URL, EXPLORER_URL, CHAIN_ID } from "../config.js";
import { unlockVault } from "./vault.js";

const LAST = "obsyd:last-connector";

let st = { kind: null, address: null, client: null, providerName: null };
const listeners = new Set();
const set = (patch) => {
  st = { ...st, ...patch };
  listeners.forEach((l) => l());
};
export const useWallet = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => st);
export const getWallet = () => st;

// --------------------------------------------------------- EIP-6963 discovery
const discovered = new Map();
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e) => {
    discovered.set(e.detail.info.uuid, e.detail);
    listeners.forEach((l) => l());
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
export function listInjected() {
  const list = [...discovered.values()].map((d) => ({ id: d.info.uuid, name: d.info.name, icon: d.info.icon, provider: d.provider }));
  if (!list.length && typeof window !== "undefined" && window.ethereum) {
    list.push({ id: "injected", name: "Wallet du navigateur", icon: null, provider: window.ethereum });
  }
  return list;
}

async function ensureChain(provider) {
  const current = Number(await provider.request({ method: "eth_chainId" }));
  if (current === CHAIN_ID) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: numberToHex(CHAIN_ID) }] });
  } catch (e) {
    if (e?.code === 4001) throw new Error("Changement de réseau refusé.");
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: numberToHex(CHAIN_ID),
        chainName: elysium.name,
        nativeCurrency: elysium.nativeCurrency,
        rpcUrls: [RPC_URL],
        ...(EXPLORER_URL ? { blockExplorerUrls: [EXPLORER_URL] } : {}),
      }],
    });
  }
}

let activeProvider = null;
function onAccounts(accs) {
  if (!accs?.length) return disconnect();
  if (st.kind === "injected") set({ address: accs[0], client: createWalletClient({ account: accs[0], chain: elysium, transport: custom(activeProvider) }) });
}

export async function connectInjected(entry) {
  const provider = entry.provider;
  const accs = await provider.request({ method: "eth_requestAccounts" });
  await ensureChain(provider);
  activeProvider?.removeListener?.("accountsChanged", onAccounts);
  activeProvider = provider;
  provider.on?.("accountsChanged", onAccounts);
  localStorage.setItem(LAST, JSON.stringify({ kind: "injected", id: entry.id }));
  set({
    kind: "injected",
    address: accs[0],
    providerName: entry.name,
    client: createWalletClient({ account: accs[0], chain: elysium, transport: custom(provider) }),
  });
}

export async function connectLocal(password) {
  const { account } = await unlockVault(password);
  localStorage.setItem(LAST, JSON.stringify({ kind: "local" }));
  set({
    kind: "local",
    address: account.address,
    providerName: "Wallet Obsyd",
    client: createWalletClient({ account, chain: elysium, transport: http(RPC_URL) }),
  });
}

export function disconnect() {
  activeProvider?.removeListener?.("accountsChanged", onAccounts);
  activeProvider = null;
  localStorage.removeItem(LAST);
  set({ kind: null, address: null, client: null, providerName: null });
}

/** Avant chaque transaction via extension, on revérifie le réseau. */
export async function prepareToSend() {
  if (!st.client) throw new Error("Connecte un wallet d'abord.");
  if (st.kind === "injected" && activeProvider) await ensureChain(activeProvider);
  return st.client;
}

/** Reconnexion silencieuse à l'extension utilisée la dernière fois. */
export async function autoReconnect() {
  try {
    const last = JSON.parse(localStorage.getItem(LAST) || "null");
    if (last?.kind !== "injected") return;
    await new Promise((r) => setTimeout(r, 300));
    const entry = listInjected().find((e) => e.id === last.id) ?? listInjected()[0];
    if (!entry) return;
    const accs = await entry.provider.request({ method: "eth_accounts" });
    if (accs?.length) await connectInjected(entry);
  } catch {
    // l'utilisateur se reconnectera à la main
  }
}
