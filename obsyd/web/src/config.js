import { defineChain } from "viem";

const env = import.meta.env;

export const CHAIN_ID = Number(env.VITE_CHAIN_ID || 99901);
export const RPC_URL = env.VITE_RPC_URL || "https://rpc.elysium.kinetiq.xyz";
export const EXPLORER_URL = (env.VITE_EXPLORER_URL || "").replace(/\/$/, "");
export const LAUNCHPAD = env.VITE_LAUNCHPAD || "0x0000000000000000000000000000000000000000";
export const DEPLOY_BLOCK = BigInt(env.VITE_DEPLOY_BLOCK || 0);
export const MULTICALL = env.VITE_MULTICALL || "";
export const X_URL = env.VITE_X_URL || "https://x.com/";
export const CONFIGURED = !/^0x0{40}$/i.test(LAUNCHPAD);

export const elysium = defineChain({
  id: CHAIN_ID,
  name: CHAIN_ID === 99901 ? "Elysium" : CHAIN_ID === 99801 ? "Elysium Testnet" : `Chain ${CHAIN_ID}`,
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: EXPLORER_URL ? { default: { name: "Explorer", url: EXPLORER_URL } } : undefined,
  contracts: MULTICALL ? { multicall3: { address: MULTICALL } } : undefined,
});

export const TOTAL_SUPPLY = 1_000_000_000n * 10n ** 18n;

export function txUrl(hash) {
  return EXPLORER_URL ? `${EXPLORER_URL}/tx/${hash}` : null;
}
export function addressUrl(a) {
  return EXPLORER_URL ? `${EXPLORER_URL}/address/${a}` : null;
}
