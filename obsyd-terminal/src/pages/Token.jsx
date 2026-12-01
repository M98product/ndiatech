import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { isAddress } from "viem";
import { montra, usePoll, onTrade, wei } from "../lib/api.js";
import { TokenImg, Copy } from "../components/ui.jsx";
import { asImg } from "../components/TokenCard.jsx";
import Chart from "../components/Chart.jsx";
import TradeBox from "../components/TradeBox.jsx";
import { useWallet } from "../lib/wallet.js";
import { useSettings } from "../lib/settings.js";
import { quickSell } from "../lib/quick.js";
import { fmtUsd, fmtNum, fmtPct, fmtPrice, ago, short, useTick } from "../lib/format.js";
import { txUrl, addressUrl } from "../config.js";

const lc = (a) => (a || "").toLowerCase();

function useLiveTrades(address) {
  const { data } = usePoll(() => montra.trades(address, 80), [address], 4000);
  const [extra, setExtra] = useState([]);
  useEffect(() => {
    setExtra([]);
    return onTrade((f) => {
      const tok = lc(f.token || f.address);
      if (tok !== lc(address) || !f.txHash) return;
      setExtra((x) => [f, ...x].slice(0, 50));
    });
  }, [address]);
  return useMemo(() => {
    const seen = new Set();
    const all = [...extra, ...(data?.trades ?? [])].filter((r) => {
      const k = `${r.txHash}:${r.logIndex}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return r.quoteAmount !== undefined;
    });
    return all.sort((a, b) => (b.t ?? 0) - (a.t ?? 0)).slice(0, 120);
  }, [data, extra]);
}

export default function Token() {
  const { address } = useParams();
  const w = useWallet();
  const s = useSettings();
  useTick(5000);
  const [tab, setTab] = useState("trades");
  const valid = isAddress(address || "");
  const tk = usePoll(() => montra.token(address), [address], 5000, valid);
  const t = tk.data;
  const trades = useLiveTrades(address);
  const holders = usePoll(() => montra.holders(address, 50), [address], 15_000, valid && tab === "holders");
  const pos = usePoll(() => montra.position(address, w.address), [address, w.address], 8000, valid && !!w.address);

  if (!valid) return <div className="wrap page-head"><h1>Adresse invalide</h1></div>;
  if (!t) {
    return (
      <div className="wrap page-head">
        {tk.loading ? <p className="muted"><span className="spin" /> Chargement…</p> : (
          <>
            <h1>Token introuvable</h1>
            <p>{tk.error || "Ce token n'est pas un lancement Montra."}</p>
            <Link className="btn" to="/">Retour au Pulse</Link>
          </>
        )}
      </div>
    );
  }

  const qUsd = t.quote?.usd ?? 0;
  const circulating = wei(t.supply) - wei(t.burned);
  const p = pos.data;
  const qd = t.quote?.decimals ?? 18;
  let pnl = null;
  if (p && p.bought) {
    const value = wei(p.balance) * Number(t.price || 0);
    const pnlQ = wei(p.sold?.quote, qd) + value - wei(p.bought.quote, qd);
    const cost = wei(p.bought.quote, qd);
    pnl = { value, pnlQ, pct: cost ? (pnlQ / cost) * 100 : 0, bought: cost, sold: wei(p.sold?.quote, qd), bal: wei(p.balance) };
  }

  return (
    <div className="wide">
      <div className="term-top">
        <TokenImg token={asImg(t)} size={48} />
        <div>
          <h1>{t.symbol} <span className="dim" style={{ fontSize: 18, fontFamily: "var(--font-sans)" }}>{t.name}</span></h1>
          <div className="dim" style={{ fontSize: 12, marginTop: 4, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="pill">{t.quote?.symbol}</span>
            <span>lancé il y a {ago(t.launchedAt / 1000)}</span>
            <span className="mono">{short(t.address)}</span><Copy text={t.address} />
            {t.montra === "official" && <span className="pill pill-accent">officiel</span>}
            <a className="chip" href={`https://montramarkets.xyz/token/${t.address}`} target="_blank" rel="noreferrer">Montra ↗</a>
          </div>
        </div>
        <div className="term-figs">
          <div><div className="k">Market cap</div><div className="v">{fmtUsd(t.marketCapUsd)}</div></div>
          <div><div className="k">Prix</div><div className="v">${fmtPrice(t.priceUsd)}</div></div>
          <div><div className="k">24h</div><div className={`v ${t.change24hPct >= 0 ? "up" : "down"}`}>{fmtPct(t.change24hPct ?? 0)}</div></div>
          <div><div className="k">Volume 24h</div><div className="v">{fmtUsd(t.volume24hUsd)}</div></div>
          <div><div className="k">Holders</div><div className="v">{fmtNum(t.holders, 0)}</div></div>
        </div>
      </div>

      <div className="term">
        <div style={{ minWidth: 0 }}>
          <Chart token={t.address} circulating={circulating} />

          <div className="panel" style={{ marginTop: 12 }}>
            <div className="sub-tabs" style={{ margin: 0, padding: "0 12px" }}>
              <button className={tab === "trades" ? "on" : ""} onClick={() => setTab("trades")}>Trades</button>
              <button className={tab === "holders" ? "on" : ""} onClick={() => setTab("holders")}>Holders</button>
            </div>
            <div className="scroll" style={{ maxHeight: 460 }}>
              {tab === "trades" && (
                <table className="tt">
                  <thead><tr><th>Âge</th><th>Type</th><th className="num">MC</th><th className="num">{t.quote?.symbol}</th><th className="num">USD</th><th className="num">{t.symbol}</th><th>Trader</th><th>Tx</th></tr></thead>
                  <tbody>
                    {trades.length === 0 && <tr><td colSpan={8} className="empty">Aucun trade pour l'instant.</td></tr>}
                    {trades.map((r) => {
                      const qa = wei(r.quoteAmount, qd);
                      const mine = w.address && lc(r.sender) === lc(w.address);
                      return (
                        <tr key={`${r.txHash}:${r.logIndex}`} className={Date.now() - r.t < 6000 ? "fresh" : ""}>
                          <td className="dim">{ago(r.t / 1000)}</td>
                          <td className={r.isBuy ? "up" : "down"}>{r.isBuy ? "Achat" : "Vente"}</td>
                          <td className="num mono">{fmtUsd(Number(r.price) * circulating * qUsd)}</td>
                          <td className="num mono">{fmtNum(qa, 4)}</td>
                          <td className={`num mono ${r.isBuy ? "up" : "down"}`}>{fmtUsd(qa * qUsd)}</td>
                          <td className="num mono">{fmtNum(wei(r.tokenAmount))}</td>
                          <td className="mono">{short(r.sender)} {mine && <span className="pill pill-accent">toi</span>}</td>
                          <td>{txUrl(r.txHash) ? <a className="dim" href={txUrl(r.txHash)} target="_blank" rel="noreferrer">↗</a> : <span className="dim mono">{r.txHash?.slice(0, 8)}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {tab === "holders" && (
                <>
                  {holders.data && (
                    <div className="grid-3" style={{ borderTop: 0 }}>
                      <div><div className="k">Holders</div><div className="v">{fmtNum(holders.data.count, 0)}</div></div>
                      <div><div className="k">Top 10</div><div className="v">{holders.data.top10Pct?.toFixed(2)} %</div></div>
                      <div><div className="k">Créateur</div><div className="v">{holders.data.creatorPct?.toFixed(2)} %</div></div>
                    </div>
                  )}
                  <table className="tt">
                    <thead><tr><th>#</th><th>Adresse</th><th className="num">Quantité</th><th className="num">Part</th><th className="num">Valeur</th></tr></thead>
                    <tbody>
                      {!holders.data && <tr><td colSpan={5} className="empty"><span className="spin" /></td></tr>}
                      {holders.data?.holders?.map((h, i) => (
                        <tr key={h.address}>
                          <td className="dim">{i + 1}</td>
                          <td className="mono">
                            {addressUrl(h.address) ? <a href={addressUrl(h.address)} target="_blank" rel="noreferrer">{short(h.address)}</a> : short(h.address)}{" "}
                            {h.isCreator && <span className="pill">dev</span>}
                          </td>
                          <td className="num mono">{fmtNum(wei(h.balance))}</td>
                          <td className="num mono">{h.pct?.toFixed(2)} %</td>
                          <td className="num mono">{fmtUsd(wei(h.balance) * (t.priceUsd || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <TradeBox t={t} />

          {w.address && (
            <div className="panel">
              <div className="panel-title">Ma position <span>données Montra</span></div>
              {pnl ? (
                <>
                  <div className="grid-3" style={{ borderTop: 0 }}>
                    <div><div className="k">Investi</div><div className="v">{fmtUsd(pnl.bought * qUsd)}</div></div>
                    <div><div className="k">Vendu</div><div className="v">{fmtUsd(pnl.sold * qUsd)}</div></div>
                    <div><div className="k">Détenu</div><div className="v">{fmtUsd(pnl.value * qUsd)}</div></div>
                  </div>
                  <div className="panel-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="muted">PnL</span>
                    <span className={`mono ${pnl.pnlQ >= 0 ? "up" : "down"}`} style={{ fontSize: 16 }}>
                      {pnl.pnlQ >= 0 ? "+" : ""}{fmtUsd(pnl.pnlQ * qUsd)} ({fmtPct(pnl.pct)})
                    </span>
                  </div>
                  {pnl.bal > 0 && (
                    <div className="panel-pad" style={{ display: "flex", gap: 6, paddingTop: 0 }}>
                      {s.sellPresets.map((pc) => (
                        <button key={pc} className="btn btn-sm btn-sell" style={{ flex: 1 }} onClick={() => quickSell(t.address, t.symbol, pc)}>Vendre {pc}%</button>
                      ))}
                    </div>
                  )}
                </>
              ) : <div className="panel-pad dim">{pos.loading ? <span className="spin" /> : "Aucune position sur ce token."}</div>}
            </div>
          )}

          <div className="panel">
            <div className="panel-title">Infos</div>
            <div className="grid-3" style={{ borderTop: 0 }}>
              <div><div className="k">Traders 1h</div><div className="v">{t.traders1h ?? 0}</div></div>
              <div><div className="k">Volume 1h</div><div className="v">{fmtUsd(t.volume1hUsd)}</div></div>
              <div><div className="k">Swaps</div><div className="v">{fmtNum(t.swaps, 0)}</div></div>
              <div><div className="k">Frais pool</div><div className="v">{((t.totalFeePips ?? 0) / 10000).toFixed(2)} %</div></div>
              <div><div className="k">Graduation</div><div className="v">{t.graduation?.stage === "graduated" ? "atteinte" : `${((t.graduation?.progressBps ?? 0) / 100).toFixed(0)} %`}</div></div>
              <div><div className="k">Brûlé</div><div className="v">{((wei(t.burned) / wei(t.supply)) * 100).toFixed(2)} %</div></div>
            </div>
            <div className="panel-pad" style={{ fontSize: 12 }}>
              <div className="kv"><span className="k">Créateur</span><span className="mono">{short(t.creator)}</span></div>
              <div className="kv"><span className="k">Frais versés à</span><span className="mono">{short(t.recipient)} <span className="dim">({t.recipientKind})</span></span></div>
              <div className="kv"><span className="k">Liquidité scellée</span><span>{t.liquiditySealed ? "oui" : "non"}</span></div>
              {t.description && <p className="muted" style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}>{String(t.description).slice(0, 600)}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
