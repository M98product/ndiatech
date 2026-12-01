import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatEther } from "viem";
import { useIndex, computeMarkets } from "../lib/indexer.js";
import { readMany, tokenAbi, launchpadAbi, publicClient } from "../lib/client.js";
import { useWallet } from "../lib/wallet.js";
import { useBalance } from "../components/Layout.jsx";
import { TokenImg } from "../components/ui.jsx";
import { openWalletModal } from "../components/WalletModal.jsx";
import { fmtUsd, fmtNum, fmtPct, short, useHypeUsd } from "../lib/format.js";
import { sendContract, toast, errorText } from "../lib/tx.js";
import { LAUNCHPAD } from "../config.js";

export default function Portfolio() {
  const idx = useIndex();
  const w = useWallet();
  const usd = useHypeUsd();
  const hype = useBalance(w.address);
  const markets = useMemo(() => computeMarkets(idx), [idx.version]); // eslint-disable-line
  const [bals, setBals] = useState(null);
  const [claim, setClaim] = useState(null);

  useEffect(() => {
    if (!w.address || !markets.length) return setBals(w.address ? [] : null);
    let on = true;
    const f = async () => {
      const r = await readMany(markets.map((m) => ({ address: m.address, abi: tokenAbi, functionName: "balanceOf", args: [w.address] })));
      if (on) setBals(markets.map((m, i) => ({ m, b: r[i] ?? 0n })).filter((x) => x.b > 0n));
      const c = await publicClient.readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "creatorFees", args: [w.address] }).catch(() => null);
      if (on) setClaim(c);
    };
    f();
    const i = setInterval(f, 8000);
    return () => { on = false; clearInterval(i); };
  }, [w.address, markets.length, idx.version]); // eslint-disable-line

  if (!w.address) {
    return (
      <div className="wrap page-head">
        <h1>Portfolio</h1>
        <p>Connecte un wallet pour voir tes tokens, leur valeur et tes frais de créateur.</p>
        <button className="btn btn-metal btn-lg" onClick={() => openWalletModal()}>Connecter un wallet</button>
      </div>
    );
  }

  const rows = (bals ?? []).map(({ m, b }) => ({ m, b, value: Number(formatEther(b)) * m.price })).sort((a, b) => b.value - a.value);
  const tokensValue = rows.reduce((s, r) => s + r.value, 0);
  const hypeNum = hype !== null ? Number(formatEther(hype)) : 0;
  const created = markets.filter((m) => m.creator.toLowerCase() === w.address.toLowerCase());
  const money = (h) => (usd ? fmtUsd(h * usd) : `${fmtNum(h, 4)} HYPE`);

  return (
    <div className="wrap">
      <div className="page-head">
        <h1>Portfolio</h1>
        <p className="mono">{w.address}</p>
      </div>
      <div className="stats" style={{ marginTop: 0 }}>
        <div className="stat"><div className="k">Valeur totale</div><div className="v">{money(hypeNum + tokensValue)}</div></div>
        <div className="stat"><div className="k">HYPE</div><div className="v">{fmtNum(hypeNum, 4)}</div></div>
        <div className="stat"><div className="k">Tokens</div><div className="v">{money(tokensValue)}</div></div>
        <div className="stat"><div className="k">Frais de créateur à réclamer</div><div className="v">{claim !== null ? `${fmtNum(Number(formatEther(claim)), 5)} HYPE` : "—"}</div>
          {claim > 0n && (
            <button className="btn btn-accent btn-sm" style={{ marginTop: 6 }} onClick={async () => {
              try { await sendContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "claimCreatorFees", args: [], label: "Réclamation des frais" }); }
              catch (e) { toast("error", errorText(e)); }
            }}>Réclamer</button>
          )}
        </div>
      </div>

      <div className="section">
        <div className="section-head"><h2>Positions</h2></div>
        <table className="mk">
          <thead><tr><th>Token</th><th className="num">Quantité</th><th className="num">Valeur</th><th className="num hide-sm">24h</th><th></th></tr></thead>
          <tbody>
            {bals === null && <tr><td colSpan={5} className="empty"><span className="spin" /></td></tr>}
            {bals && rows.length === 0 && <tr><td colSpan={5} className="empty">Aucun token Obsyd dans ce wallet. <Link className="accent" to="/">Explorer les marchés</Link></td></tr>}
            {rows.map(({ m, b, value }) => (
              <tr key={m.address}>
                <td><Link to={`/t/${m.address}`} className="tok"><TokenImg token={m} size={30} /><div><div className="t-name">{m.name}</div><div className="t-sub">{m.symbol}</div></div></Link></td>
                <td className="num mono">{fmtNum(Number(formatEther(b)))}</td>
                <td className="num">{money(value)}</td>
                <td className={`num hide-sm ${m.change24 >= 0 ? "up" : "down"}`}>{fmtPct(m.change24)}</td>
                <td className="num"><Link className="btn btn-sm" to={`/swap?t=${m.address}`}>Trader</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {created.length > 0 && (
        <div className="section" style={{ paddingTop: 0 }}>
          <div className="section-head"><h2>Tes lancements</h2></div>
          <table className="mk">
            <thead><tr><th>Token</th><th className="num">Market cap</th><th className="num">Volume total</th><th className="num">Trades</th></tr></thead>
            <tbody>
              {created.map((m) => (
                <tr key={m.address}>
                  <td><Link to={`/t/${m.address}`} className="tok"><TokenImg token={m} size={30} /><div><div className="t-name">{m.name}</div><div className="t-sub">{short(m.address)}</div></div></Link></td>
                  <td className="num">{money(m.mcap)}</td>
                  <td className="num">{money(m.volAll)}</td>
                  <td className="num">{m.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
