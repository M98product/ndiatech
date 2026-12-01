import { useEffect, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { resolvePool, quote, swap, balanceOf, buyFeePct } from "../lib/trade.js";
import { useWallet } from "../lib/wallet.js";
import { useSettings, setSettings } from "../lib/settings.js";
import { toast, errorText } from "../lib/tx.js";
import { openWalletModal } from "./WalletModal.jsx";
import { fmtNum, fmtUsd } from "../lib/format.js";

function useDebounced(v, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export default function TradeBox({ t, onTraded }) {
  const w = useWallet();
  const s = useSettings();
  const [side, setSide] = useState("buy");
  const [amount, setAmount] = useState("");
  const [pool, setPool] = useState(null);
  const [poolErr, setPoolErr] = useState("");
  const [fee, setFee] = useState(null);
  const [q, setQ] = useState(null);
  const [qErr, setQErr] = useState("");
  const [bal, setBal] = useState({ quote: null, token: null });
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(0);
  const qd = t.quote?.decimals ?? 18;
  const qSym = t.quote?.symbol ?? "HYPE";

  useEffect(() => {
    setPool(null); setPoolErr("");
    resolvePool(t.address).then(setPool).catch((e) => setPoolErr(errorText(e)));
  }, [t.address]);

  useEffect(() => {
    if (!pool) return;
    let on = true;
    const f = () => buyFeePct(pool).then((v) => on && setFee(v));
    f();
    const i = setInterval(f, 15_000);
    return () => { on = false; clearInterval(i); };
  }, [pool]);

  useEffect(() => {
    if (!pool || !w.address) return setBal({ quote: null, token: null });
    let on = true;
    const f = () => Promise.all([balanceOf(pool.quote, w.address), balanceOf(t.address, w.address)])
      .then(([a, b]) => on && setBal({ quote: a, token: b })).catch(() => {});
    f();
    const i = setInterval(f, 5000);
    return () => { on = false; clearInterval(i); };
  }, [pool, w.address, nonce, t.address]);

  let amt = 0n;
  try { amt = amount ? parseUnits(amount.replace(",", "."), side === "buy" ? qd : 18) : 0n; } catch { amt = -1n; }
  const dAmt = useDebounced(amt);

  useEffect(() => {
    setQ(null); setQErr("");
    if (!pool || dAmt <= 0n) return;
    let on = true;
    quote(pool, side, dAmt).then((r) => on && setQ(r)).catch((e) => on && setQErr(errorText(e)));
    return () => { on = false; };
  }, [pool, side, dAmt, nonce]);

  const have = side === "buy" ? bal.quote : bal.token;
  const insufficient = w.address && amt > 0n && have !== null && amt > have;
  const outNum = q ? Number(formatUnits(q, side === "buy" ? 18 : qd)) : 0;
  const minOut = q ? (q * BigInt(Math.round((100 - s.slippage) * 100))) / 10000n : 0n;
  const highFee = fee !== null && fee > 5;

  async function submit() {
    if (!w.address) return openWalletModal();
    if (!pool || !q || amt <= 0n) return;
    if (highFee && side === "buy" && !confirm(`Le frais d'achat est actuellement de ${fee.toFixed(1)} % (taxe anti-sniper des premières minutes). Continuer ?`)) return;
    setBusy(true);
    try {
      await swap(pool, side, amt, minOut, `${side === "buy" ? "Achat" : "Vente"} ${t.symbol}`);
      setAmount("");
      setNonce((n) => n + 1);
      onTraded?.();
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel panel-pad">
      <div className="seg">
        <button className={side === "buy" ? "on-buy" : ""} onClick={() => { setSide("buy"); setAmount(""); }}>Acheter</button>
        <button className={side === "sell" ? "on-sell" : ""} onClick={() => { setSide("sell"); setAmount(""); }}>Vendre</button>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
        <span className="muted">Montant</span>
        <span className="dim">
          Solde : {have === null ? "—" : `${fmtNum(Number(formatUnits(have, side === "buy" ? qd : 18)), 4)} ${side === "buy" ? qSym : t.symbol}`}
        </span>
      </div>
      <div className="input-row">
        <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="unit">{side === "buy" ? qSym : t.symbol}</span>
      </div>
      <div className="chips">
        {side === "buy"
          ? s.buyPresets.map((v) => <button key={v} className="chip" onClick={() => setAmount(v)}>{v}</button>)
          : s.sellPresets.map((p) => (
              <button key={p} className="chip" disabled={!bal.token} onClick={() => bal.token && setAmount(formatUnits((bal.token * BigInt(p)) / 100n, 18))}>{p}%</button>
            ))}
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="kv"><span className="k">Tu reçois (estimé)</span><span className="mono">{q ? `${fmtNum(outNum, 4)} ${side === "buy" ? t.symbol : qSym}` : "—"}</span></div>
        <div className="kv"><span className="k">Minimum garanti</span><span className="mono">{q ? fmtNum(Number(formatUnits(minOut, side === "buy" ? 18 : qd)), 4) : "—"}</span></div>
        {q && t.quote?.usd && <div className="kv"><span className="k">Valeur</span><span className="mono">{fmtUsd((side === "buy" ? Number(formatUnits(amt, qd)) : outNum) * t.quote.usd)}</span></div>}
        <div className="kv"><span className="k">Frais d'achat actuel</span><span className={`mono ${highFee ? "down" : ""}`}>{fee === null ? "—" : `${fee.toFixed(2)} %`}</span></div>
        <div className="kv">
          <span className="k">Slippage</span>
          <span style={{ display: "flex", gap: 4 }}>
            {[1, 5, 10, 20].map((v) => <button key={v} className={`chip ${s.slippage === v ? "on" : ""}`} onClick={() => setSettings({ slippage: v })}>{v}%</button>)}
          </span>
        </div>
      </div>
      {poolErr && <div className="alert alert-err" style={{ marginTop: 10 }}>{poolErr}</div>}
      {qErr && <div className="alert alert-err" style={{ marginTop: 10 }}>{qErr}</div>}

      <button
        className={`btn btn-lg btn-block ${side === "buy" ? "btn-buy" : "btn-sell"}`}
        style={{ marginTop: 14 }}
        disabled={busy || (w.address && (!pool || !q || insufficient || amt <= 0n))}
        onClick={submit}
      >
        {busy ? <span className="spin" /> : !w.address ? "Connecter un wallet" : insufficient ? "Solde insuffisant" : side === "buy" ? `Acheter ${t.symbol}` : `Vendre ${t.symbol}`}
      </button>
      <p className="dim" style={{ fontSize: 11, margin: "10px 0 0" }}>
        Trade exécuté dans le pool Montra du token via leur routeur officiel. La première vente demande une autorisation du routeur.
      </p>
    </div>
  );
}
