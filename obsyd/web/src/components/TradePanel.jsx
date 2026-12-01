import { useEffect, useState } from "react";
import { formatEther, parseEther } from "viem";
import { publicClient, launchpadAbi, tokenAbi } from "../lib/client.js";
import { useWallet } from "../lib/wallet.js";
import { sendContract, errorText, toast } from "../lib/tx.js";
import { openWalletModal } from "./WalletModal.jsx";
import { useBalance } from "./Layout.jsx";
import { fmtNum, fmtUsd, useHypeUsd } from "../lib/format.js";
import { LAUNCHPAD } from "../config.js";

export function useTokenBalance(token, address, dep) {
  const [b, setB] = useState(null);
  useEffect(() => {
    if (!token || !address) return setB(null);
    let on = true;
    const f = () => publicClient.readContract({ address: token, abi: tokenAbi, functionName: "balanceOf", args: [address] }).then((v) => on && setB(v)).catch(() => {});
    f();
    const i = setInterval(f, 5000);
    return () => { on = false; clearInterval(i); };
  }, [token, address, dep]);
  return b;
}

function useDebounced(v, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

function parseAmount(s) {
  try {
    const clean = String(s).replace(",", ".").trim();
    if (!clean || !/^\d*\.?\d*$/.test(clean)) return 0n;
    return parseEther(clean);
  } catch { return 0n; }
}

export default function TradePanel({ token, defaultSide = "buy" }) {
  const w = useWallet();
  const usd = useHypeUsd();
  const [side, setSide] = useState(defaultSide);
  const [amount, setAmount] = useState("");
  const [slip, setSlip] = useState(2);
  const [quote, setQuote] = useState(null);
  const [qErr, setQErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [nonce, setNonce] = useState(0);
  const hype = useBalance(w.address);
  const tokBal = useTokenBalance(token.address, w.address, nonce);
  const amt = parseAmount(useDebounced(amount));

  useEffect(() => {
    setQuote(null); setQErr("");
    if (amt <= 0n) return;
    let on = true;
    publicClient
      .readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: side === "buy" ? "quoteBuy" : "quoteSell", args: [token.address, amt] })
      .then(([out, fee]) => on && setQuote({ out, fee, input: amt }))
      .catch((e) => on && setQErr(errorText(e)));
    return () => { on = false; };
  }, [amt, side, token.address, nonce]);

  const insufficient = w.address && amt > 0n && (side === "buy" ? hype !== null && amt > hype : tokBal !== null && amt > tokBal);

  async function submit() {
    if (!w.address) return openWalletModal();
    if (!quote || quote.out === 0n) return;
    const min = (quote.out * BigInt(Math.round((100 - slip) * 100))) / 10000n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    setBusy(true);
    try {
      if (side === "buy") {
        await sendContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "buy", args: [token.address, min, deadline], value: amt, label: `Achat de ${token.symbol}` });
      } else {
        await sendContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "sell", args: [token.address, amt, min, deadline], label: `Vente de ${token.symbol}` });
      }
      setAmount("");
      setNonce((n) => n + 1);
    } catch (e) {
      toast("error", errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const outNum = quote ? Number(formatEther(quote.out)) : 0;
  const inNum = Number(formatEther(amt));
  return (
    <div className="card card-pad">
      <div className="seg">
        <button className={side === "buy" ? "on-buy" : ""} onClick={() => { setSide("buy"); setAmount(""); }}>Acheter</button>
        <button className={side === "sell" ? "on-sell" : ""} onClick={() => { setSide("sell"); setAmount(""); }}>Vendre</button>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
        <span className="muted">Tu paies</span>
        <span className="dim">
          Solde : {side === "buy"
            ? (hype !== null ? `${fmtNum(Number(formatEther(hype)), 4)} HYPE` : "—")
            : (tokBal !== null ? `${fmtNum(Number(formatEther(tokBal)))} ${token.symbol}` : "—")}
        </span>
      </div>
      <div className="input-row">
        <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <span className="unit">{side === "buy" ? "HYPE" : token.symbol}</span>
      </div>
      <div className="chips">
        {side === "buy"
          ? ["0.1", "0.5", "1", "5"].map((v) => <button key={v} className="chip" onClick={() => setAmount(v)}>{v} HYPE</button>)
          : [25, 50, 75, 100].map((p) => (
              <button key={p} className="chip" disabled={!tokBal} onClick={() => tokBal && setAmount(formatEther((tokBal * BigInt(p)) / 100n))}>{p}%</button>
            ))}
      </div>

      <div style={{ marginTop: 16 }}>
        <div className="kv"><span className="k">Tu reçois (estimé)</span>
          <span className="mono">{quote ? `${fmtNum(outNum, 4)} ${side === "buy" ? token.symbol : "HYPE"}` : "—"}</span>
        </div>
        <div className="kv"><span className="k">Minimum garanti</span>
          <span className="mono">{quote ? fmtNum(outNum * (1 - slip / 100), 4) : "—"}</span>
        </div>
        <div className="kv"><span className="k">Frais</span>
          <span className="mono">{quote ? `${fmtNum(Number(formatEther(quote.fee)), 5)} HYPE` : "—"}</span>
        </div>
        {usd && quote && (
          <div className="kv"><span className="k">Valeur</span>
            <span className="mono">{fmtUsd((side === "buy" ? inNum : outNum) * usd)}</span>
          </div>
        )}
        <div className="kv">
          <span className="k">Slippage max</span>
          <span style={{ display: "flex", gap: 4 }}>
            {[1, 2, 5, 10].map((s) => <button key={s} className={`chip ${slip === s ? "on" : ""}`} onClick={() => setSlip(s)}>{s}%</button>)}
          </span>
        </div>
      </div>
      {qErr && <div className="alert alert-err" style={{ marginTop: 10 }}>{qErr}</div>}

      <button
        className={`btn btn-lg btn-block ${side === "buy" ? "btn-buy" : "btn-sell"}`}
        style={{ marginTop: 16 }}
        disabled={busy || (w.address && (!quote || quote.out === 0n || insufficient))}
        onClick={submit}
      >
        {busy ? <span className="spin" /> : !w.address ? "Connecter un wallet" : insufficient ? "Solde insuffisant" : side === "buy" ? `Acheter ${token.symbol}` : `Vendre ${token.symbol}`}
      </button>
      <p className="dim" style={{ fontSize: 11, marginTop: 10, marginBottom: 0 }}>
        Le trade passe directement par le contrat du pool. Pas d'approbation à signer pour vendre.
      </p>
    </div>
  );
}
