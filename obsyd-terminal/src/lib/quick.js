// Achat / vente rapide en un clic, avec les réglages du terminal.
import { parseEther } from "viem";
import { resolvePool, quote, swap, balanceOf } from "./trade.js";
import { getSettings } from "./settings.js";
import { getWallet } from "./wallet.js";
import { toast, errorText } from "./tx.js";
import { openWalletModal } from "../components/WalletModal.jsx";

const applySlip = (out, pct) => (out * BigInt(Math.round((100 - pct) * 100))) / 10000n;

export async function quickBuy(token, symbol, amountStr) {
  if (!getWallet().address) { openWalletModal(); return false; }
  const s = getSettings();
  try {
    const amount = parseEther(String(amountStr ?? s.quickBuy).replace(",", "."));
    const pool = await resolvePool(token);
    if (!pool.native) throw new Error(`${symbol} n'est pas en paire HYPE : achète-le depuis sa page.`);
    const out = await quote(pool, "buy", amount);
    await swap(pool, "buy", amount, applySlip(out, s.slippage), `Achat ${symbol}`);
    return true;
  } catch (e) {
    toast("error", errorText(e));
    return false;
  }
}

export async function quickSell(token, symbol, pct) {
  const w = getWallet();
  if (!w.address) { openWalletModal(); return false; }
  const s = getSettings();
  try {
    const bal = await balanceOf(token, w.address);
    const amount = (bal * BigInt(pct)) / 100n;
    if (amount === 0n) throw new Error(`Tu n'as pas de ${symbol}.`);
    const pool = await resolvePool(token);
    const out = await quote(pool, "sell", amount);
    await swap(pool, "sell", amount, applySlip(out, s.slippage), `Vente ${pct}% ${symbol}`);
    return true;
  } catch (e) {
    toast("error", errorText(e));
    return false;
  }
}
