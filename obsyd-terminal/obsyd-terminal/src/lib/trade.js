// Trading sur les pools Montra (Uniswap v4 + hook Montra) via leur LaunchRouter.
// Chaque pool est vérifié sur la chaîne avant tout trade : le routeur et le hook
// doivent être ceux listés par le registre officiel de Montra.
import { stringToHex, maxUint256, erc20Abi } from "viem";
import { publicClient } from "./client.js";
import { routerAbi, hookAbi, registryAbi, launchTokenAbi } from "./montraAbi.js";
import { MONTRA_REGISTRY, MONTRA_ROUTER, NATIVE } from "../config.js";
import { sendContract } from "./tx.js";
import { getWallet } from "./wallet.js";

const lc = (a) => (a || "").toLowerCase();
const DUMMY = "0x000000000000000000000000000000000000dEaD";

let venuePromise = null;
/** Routeur + hooks officiels lus dans le registre Montra. */
export function getVenue() {
  venuePromise ??= (async () => {
    const [router, hooks] = await Promise.all([
      publicClient.readContract({ address: MONTRA_REGISTRY, abi: registryAbi, functionName: "get", args: [stringToHex("router", { size: 32 })] }),
      publicClient.readContract({ address: MONTRA_REGISTRY, abi: registryAbi, functionName: "hooks" }),
    ]);
    if (lc(router) !== lc(MONTRA_ROUTER)) {
      throw new Error("Le registre Montra désigne un autre routeur que celui prévu. Trading désactivé par sécurité.");
    }
    return { router, hooks: hooks.map(lc) };
  })().catch((e) => { venuePromise = null; throw e; });
  return venuePromise;
}

const poolCache = new Map();
/** Retrouve et vérifie le pool d'un token Montra. */
export function resolvePool(token) {
  const k = lc(token);
  if (!poolCache.has(k)) {
    poolCache.set(k, (async () => {
      const venue = await getVenue();
      const [poolId, hook] = await Promise.all([
        publicClient.readContract({ address: token, abi: launchTokenAbi, functionName: "poolId" }),
        publicClient.readContract({ address: token, abi: launchTokenAbi, functionName: "hook" }),
      ]);
      if (!venue.hooks.includes(lc(hook))) throw new Error("Ce token n'utilise pas un hook listé par Montra.");
      const key = await publicClient.readContract({ address: hook, abi: hookAbi, functionName: "poolKey", args: [poolId] });
      if (lc(key.hooks) !== lc(hook)) throw new Error("Le pool ne correspond pas au hook du token.");
      if (lc(key.currency0) !== k && lc(key.currency1) !== k) throw new Error("Le pool ne contient pas ce token.");
      const quote = lc(key.currency1) === k ? key.currency0 : key.currency1;
      return { token, poolId, hook, key, quote, native: lc(quote) === NATIVE, router: venue.router };
    })().catch((e) => { poolCache.delete(k); throw e; }));
  }
  return poolCache.get(k);
}

function direction(pool, side) {
  const currencyIn = side === "buy" ? pool.quote : pool.token;
  return { currencyIn, zeroForOne: lc(currencyIn) === lc(pool.key.currency0) };
}

/** Montant reçu estimé, calculé par le routeur lui-même (simulation). */
export async function quote(pool, side, amountIn) {
  const { zeroForOne } = direction(pool, side);
  const { result } = await publicClient.simulateContract({
    address: pool.router, abi: routerAbi, functionName: "quoteExactIn",
    args: [pool.key, zeroForOne, amountIn],
    account: getWallet().address || DUMMY,
  });
  return result;
}

/** Frais d'achat actuel (inclut la taxe anti-sniper des premières minutes), en %. */
export async function buyFeePct(pool) {
  try {
    const pips = await publicClient.readContract({ address: pool.hook, abi: hookAbi, functionName: "currentBuyFeeRate", args: [pool.poolId] });
    return Number(pips) / 10_000;
  } catch {
    return null;
  }
}

/** Exécute un swap. Pour vendre, approuve le routeur une fois (montant illimité). */
export async function swap(pool, side, amountIn, minOut, label) {
  const w = getWallet();
  if (!w.address) throw new Error("Connecte un wallet d'abord.");
  const { currencyIn, zeroForOne } = direction(pool, side);
  const nativeIn = lc(currencyIn) === NATIVE;
  if (!nativeIn) {
    const allowance = await publicClient.readContract({ address: currencyIn, abi: erc20Abi, functionName: "allowance", args: [w.address, pool.router] });
    if (allowance < amountIn) {
      await sendContract({ address: currencyIn, abi: erc20Abi, functionName: "approve", args: [pool.router, maxUint256], label: "Autorisation du routeur Montra" });
    }
  }
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 300);
  return sendContract({
    address: pool.router, abi: routerAbi, functionName: "swapExactIn",
    args: [{ key: pool.key, zeroForOne, amountIn, minAmountOut: minOut, recipient: w.address, deadline }],
    value: nativeIn ? amountIn : undefined,
    label,
  });
}

export async function balanceOf(token, owner) {
  if (lc(token) === NATIVE) return publicClient.getBalance({ address: owner });
  return publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [owner] });
}
