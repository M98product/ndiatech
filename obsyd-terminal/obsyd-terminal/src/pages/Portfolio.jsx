import { Link, useNavigate } from "react-router-dom";
import { formatEther } from "viem";
import { montra, usePoll, wei } from "../lib/api.js";
import { useWallet } from "../lib/wallet.js";
import { useBalance } from "../components/Layout.jsx";
import { TokenImg } from "../components/ui.jsx";
import { asImg } from "../components/TokenCard.jsx";
import { openWalletModal } from "../components/WalletModal.jsx";
import { quickSell } from "../lib/quick.js";
import { useSettings } from "../lib/settings.js";
import { fmtUsd, fmtNum, fmtPct, ago, useHypeUsd, useTick } from "../lib/format.js";

export default function Portfolio() {
  const w = useWallet();
  const s = useSettings();
  const usd = useHypeUsd();
  const hype = useBalance(w.address);
  const nav = useNavigate();
  useTick(10_000);
  const h = usePoll(() => montra.holdings(w.address), [w.address], 10_000, !!w.address);
  const tr = usePoll(() => montra.walletTrades(w.address), [w.address], 10_000, !!w.address);

  if (!w.address) {
    return (
      <div className="wrap page-head">
        <h1>Portfolio</h1>
        <p>Connecte un wallet pour voir tes positions Montra, leur valeur et ton historique.</p>
        <button className="btn btn-metal btn-lg" onClick={() => openWalletModal()}>Connecter un wallet</button>
      </div>
    );
  }

  const holdings = (h.data?.holdings ?? []).slice().sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  const tokensUsd = holdings.reduce((x, y) => x + (y.valueUsd ?? 0), 0);
  const hypeNum = hype !== null ? Number(formatEther(hype)) : 0;

  return (
    <div className="wide">
      <div className="pulse-head"><h1>Portfolio</h1><span className="mono dim">{w.address}</span></div>
      <div className="stats" style={{ marginTop: 0 }}>
        <div className="stat"><div className="k">Valeur totale</div><div className="v">{usd ? fmtUsd(hypeNum * usd + tokensUsd) : "—"}</div></div>
        <div className="stat"><div className="k">HYPE</div><div className="v">{fmtNum(hypeNum, 4)}</div></div>
        <div className="stat"><div className="k">Tokens</div><div className="v">{fmtUsd(tokensUsd)}</div></div>
        <div className="stat"><div className="k">Positions</div><div className="v">{holdings.length}</div></div>
      </div>

      <div className="term" style={{ marginTop: 28 }}>
        <div className="panel scroll">
          <div className="panel-title">Positions <span>valeurs Montra, mises à jour toutes les 10 s</span></div>
          <table className="tt">
            <thead><tr><th>Token</th><th className="num">Quantité</th><th className="num">Valeur</th><th className="num">MC</th><th className="num">24h</th><th></th></tr></thead>
            <tbody>
              {!h.data && <tr><td colSpan={6} className="empty"><span className="spin" /></td></tr>}
              {h.data && holdings.length === 0 && <tr><td colSpan={6} className="empty">Aucune position. <Link className="accent" to="/">Ouvrir le Pulse</Link></td></tr>}
              {holdings.map((t) => (
                <tr key={t.address}>
                  <td><Link to={`/t/${t.address}`} className="tok"><TokenImg token={asImg(t)} size={26} /><b>{t.symbol}</b></Link></td>
                  <td className="num mono">{fmtNum(wei(t.balance))}</td>
                  <td className="num mono">{fmtUsd(t.valueUsd)}</td>
                  <td className="num mono">{fmtUsd(t.marketCapUsd)}</td>
                  <td className={`num mono ${t.change24hPct >= 0 ? "up" : "down"}`}>{fmtPct(t.change24hPct ?? 0)}</td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>
                    {s.sellPresets.map((p) => <button key={p} className="chip" style={{ marginLeft: 4 }} onClick={() => quickSell(t.address, t.symbol, p)}>{p}%</button>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel">
          <div className="panel-title">Mes derniers trades</div>
          <div className="scroll" style={{ maxHeight: 560 }}>
            {!tr.data && <div className="empty"><span className="spin" /></div>}
            {tr.data?.trades?.length === 0 && <div className="empty">Aucun trade.</div>}
            {tr.data?.trades?.slice(0, 60).map((r) => (
              <div key={r.id ?? r.txHash} className="feed-item" style={{ padding: "8px 12px", cursor: "pointer" }} onClick={() => nav(`/t/${r.token}`)}>
                <span className={r.isBuy ? "up" : "down"}>{r.isBuy ? "A" : "V"}</span>
                <span><b>{r.symbol}</b> <span className="dim">il y a {ago(r.t / 1000)}</span></span>
                <span className="mono">{fmtUsd(wei(r.quoteAmount, r.quote?.decimals ?? 18) * (r.quote?.usd ?? 0))}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
