import { createPublicClient, http } from "viem";
import { elysium, MULTICALL } from "../config.js";
import { launchpadAbi, tokenAbi } from "./abi.js";

export const publicClient = createPublicClient({
  chain: elysium,
  transport: http(undefined, { retryCount: 2, timeout: 20_000 }),
  batch: MULTICALL ? { multicall: true } : undefined,
});

/** Plusieurs lectures : multicall si dispo, sinon appels parallèles. */
export async function readMany(calls) {
  if (!calls.length) return [];
  if (MULTICALL) {
    const res = await publicClient.multicall({ contracts: calls, allowFailure: true });
    return res.map((r) => (r.status === "success" ? r.result : null));
  }
  return Promise.all(calls.map((c) => publicClient.readContract(c).catch(() => null)));
}

export { launchpadAbi, tokenAbi };
