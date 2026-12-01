import { defineChain } from "viem";

const env = import.meta.env;

export const CHAIN_ID = Number(env.VITE_CHAIN_ID || 99901);
export const RPC_URL = env.VITE_RPC_URL || "https://rpc.elysium.kinetiq.xyz";
export const EXPLORER_URL = (env.VITE_EXPLORER_URL || "").replace(/\/$/, "");
export const MULTICALL = env.VITE_MULTICALL ?? "0xcA11bde05977b3631167028862bE2a173976CA11";
export const X_URL = env.VITE_X_URL || "https://x.com/";

// API publique Montra. En production on passe par le proxy Vercel (/mapi → api.montramarkets.xyz/api)
// pour éviter les blocages CORS ; le flux temps réel (SSE) est lu en direct.
export const API_BASE = (env.VITE_MONTRA_API || "/mapi").replace(/\/$/, "");
export const STREAM_URL = env.VITE_MONTRA_STREAM || "https://api.montramarkets.xyz/api/stream";

// Contrats Montra sur Elysium (lus depuis leur site, vérifiés à chaque chargement via le registre)
export const MONTRA_REGISTRY = env.VITE_MONTRA_REGISTRY || "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7";
export const MONTRA_ROUTER = env.VITE_MONTRA_ROUTER || "0xc6E9a8E1a99023B67067B8A3605403b8d7B3A157";

export const NATIVE = "0x0000000000000000000000000000000000000000";

export const elysium = defineChain({
  id: CHAIN_ID,
  name: CHAIN_ID === 99901 ? "Elysium" : CHAIN_ID === 99801 ? "Elysium Testnet" : `Chain ${CHAIN_ID}`,
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: EXPLORER_URL ? { default: { name: "Explorer", url: EXPLORER_URL } } : undefined,
  contracts: MULTICALL ? { multicall3: { address: MULTICALL } } : undefined,
});

export function txUrl(hash) {
  return EXPLORER_URL ? `${EXPLORER_URL}/tx/${hash}` : null;
}
export function addressUrl(a) {
  return EXPLORER_URL ? `${EXPLORER_URL}/address/${a}` : null;
}
