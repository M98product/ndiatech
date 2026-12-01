import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { formatEther, getAbiItem, isAddress } from "viem";
import { useIndex, computeMarkets } from "../lib/indexer.js";
import { publicClient, launchpadAbi, tokenAbi } from "../lib/client.js";
import { fmtUsd, fmtNum, fmtPct, fmtPrice, ago, short, useHypeUsd, useTick } from "../lib/format.js";
import { TokenImg, Copy, Lock } from "../components/ui.jsx";
import TradePanel from "../components/TradePanel.jsx";
import PriceChart from "../components/PriceChart.jsx";
import { LiveTrades } from "./Explore.jsx";
import { LAUNCHPAD, addressUrl, txUrl } from "../config.js";
import { useWallet } from "../lib/wallet.js";
import { sendContract, toast, errorText } from "../lib/tx.js";

const TRANSFER = getAbiItem({ abi: tokenAbi, name: "Transfer" });

function useHolders(token) {
  const [h, setH] = useState(null);
  useEffect(() => {
    if (!token) return;
    let on = true;
    let cursor = token.block - 1n;
    const bal = new Map();
    let chunk = 500_000n;
    async function run() {
      try {
        const head = await publicClient.getBlockNumber();
        while (cursor < head) {
          const to = cursor + chunk > head ? head : cursor + chunk;
          let logs;
          try {
            logs = await publicClient.getLogs({ address: token.address, event: TRANSFER, fromBlock: cursor + 1n, toBlock: to, strict: true });
          } catch (e) {
            if (chunk > 1000n) { chunk /= 4n; continue; }
            throw e;
          }
          for (const l of logs) {
            const { from, to: dst, value } = l.args;
            if (from !== "0x0000000000000000000000000000000000000000") bal.set(from, (bal.get(from) ?? 0n) - value);
            bal.set(dst, (bal.get(dst) ?? 0n) + value);
          }
          cursor = to;
        }
        const list = [...bal.entries()].filter(([, v]) => v > 0n).sort((a, b) => (b[1] > a[1] ? 1 : -1));
        if (on) setH(list);
      } catch {
        // nouvel essai au prochain tick
      }
    }
    run();
    const i = setInterval(run, 8000);
    return () => { on = false; clearInterval(i); };
  }, [token?.address]); // eslint-disable-line
  return h;
}

export default function Token() {
  const { address } = useParams();
  const idx = useIndex();
  const usd = useHypeUsd();
  const w = useWallet();
  useTick(10_000);
  const [tab, setTab] = useState("trades");
  const key = address?.toLowerCase();
  const markets = useMemo(() => computeMarkets(idx), [idx.version]); // eslint-disable-line
  const m = markets.find((x) => x.address.toLowerCase() === key);
  const trades = useMemo(() => idx.trades.filter((t) => t.token === key), [idx.version, key]); // eslint-disable-line
  const holders = useHolders(m);
  const [claimable, setClaimable] = useState(null);

  useEffect(() => {
    if (!m) return;
    const f = () => publicClient.readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "creatorFees", args: [m.creator] }).then(setClaimable).catch(() => {});
    f();
    const i = setInterval(f, 10_000);
    return () => clearInterval(i);
  }, [m?.creator]); // eslint-disable-line

  if (!isAddress(address || "")) return <div className="wrap page-head"><h1>Adresse invalide</h1></div>;
  if (!m) {
    return (
      <div className="wrap page-head">
        {idx.ready ? (
          <>
            <h1>Marché introuvable</h1>
            <p>Ce token n'a pas été lancé sur Obsyd, ou la synchronisation n'a pas encore atteint son bloc.</p>
            <Link to="/" className="btn">Retour aux marchés</Link>
          </>
        ) : <p className="muted"><span className="spin" /> Synchronisation avec Elysium…</p>}
      </div>
    );
  }

  const money = (h) => (usd ? fmtUsd(h * usd) : `${fmtNum(h)} HYPE`);
  const isCreator = w.address && w.address.toLowerCase() === m.creator.toLowerCase();

  return (
    <div className="wrap">
      <div className="token-head">
        <TokenImg token={m} size={64} />
        <div>
          <h1>{m.name}</h1>
          <div className="muted" style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span>{m.symbol}</span>
            <span className="pill">HYPE</span>
            <span className="pill pill-accent"><Lock size={11} color="var(--accent)" /> liquidité verrouillée</span>
            <span className="dim">lancé il y a {ago(m.createdAt)}</span>
          </div>
        </div>
        <div className="figs">
          <div className="fig"><div className="k">Market cap</div><div className="v">{money(m.mcap)}</div></div>
          <div className="fig"><div className="k">Prix</div><div className="v">{usd ? `$${fmtPrice(m.price * usd)}` : fmtPrice(m.price)}</div></div>
          <div className="fig"><div className="k">24h</div><div className={`v ${m.change24 >= 0 ? "up" : "down"}`}>{fmtPct(m.change24)}</div></div>
          <div className="fig"><div className="k">Volume 24h</div><div className="v">{money(m.vol24)}</div></div>
        </div>
      </div>

      <div className="two-col">
        <div>
          <PriceChart token={m} trades={trades} virtualHype={idx.virtualHype} usd={usd} />

          <div className="sub-tabs">
            <button className={tab === "trades" ? "on" : ""} onClick={() => setTab("trades")}>Trades ({trades.length})</button>
            <button className={tab === "holders" ? "on" : ""} onClick={() => setTab("holders")}>Holders {holders ? `(${holders.filter(([a]) => a.toLowerCase() !== LAUNCHPAD.toLowerCase()).length})` : ""}</button>
          </div>

          {tab === "trades" && (
            <table className="mk">
              <thead><tr><th>Quand</th><th>Type</th><th className="num">HYPE</th><th className="num">{m.symbol}</th><th className="num hide-sm">Prix</th><th>Trader</th><th className="hide-sm">Tx</th></tr></thead>
              <tbody>
                {trades.length === 0 && <tr><td colSpan={7} className="empty">Aucun trade pour l'instant.</td></tr>}
                {trades.slice(-100).reverse().map((t) => {
                  const p = Number(formatEther((t.reserveHype * 10n ** 18n) / t.reserveToken));
                  return (
                    <tr key={t.id}>
                      <td className="dim">{ago(t.ts)}</td>
                      <td className={t.isBuy ? "up" : "down"}>{t.isBuy ? "Achat" : "Vente"}</td>
                      <td className="num mono">{fmtNum(Number(formatEther(t.hype)), 4)}</td>
                      <td className="num mono">{fmtNum(Number(formatEther(t.amount)))}</td>
                      <td className="num mono hide-sm">{usd ? `$${fmtPrice(p * usd)}` : fmtPrice(p)}</td>
                      <td className="mono">{short(t.trader)}</td>
                      <td className="hide-sm">{txUrl(t.hash) ? <a className="dim" href={txUrl(t.hash)} target="_blank" rel="noreferrer">↗</a> : <span className="dim mono">{t.hash.slice(0, 8)}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === "holders" && (
            <table className="mk">
              <thead><tr><th>#</th><th>Adresse</th><th className="num">Quantité</th><th className="num">Part</th></tr></thead>
              <tbody>
                {!holders && <tr><td colSpan={4} className="empty"><span className="spin" /> Lecture des transferts…</td></tr>}
                {holders?.slice(0, 50).map(([a, v], i) => {
                  const pool = a.toLowerCase() === LAUNCHPAD.toLowerCase();
                  return (
                    <tr key={a}>
                      <td className="dim">{i + 1}</td>
                      <td className="mono">{short(a)} {pool && <span className="pill pill-accent">pool verrouillé</span>} {a.toLowerCase() === m.creator.toLowerCase() && <span className="pill">créateur</span>}</td>
                      <td className="num mono">{fmtNum(Number(formatEther(v)))}</td>
                      <td className="num mono">{(Number((v * 10000n) / 10n ** 27n) / 100).toFixed(2)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="trade-box">
          <TradePanel token={m} />

          <div className="card card-pad" style={{ marginTop: 16 }}>
            {m.meta.description && <p className="muted" style={{ marginTop: 0, whiteSpace: "pre-wrap" }}>{m.meta.description}</p>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {m.meta.website && <a className="chip" href={m.meta.website} target="_blank" rel="noreferrer nofollow">Site</a>}
              {m.meta.x && <a className="chip" href={m.meta.x} target="_blank" rel="noreferrer nofollow">X</a>}
              {m.meta.telegram && <a className="chip" href={m.meta.telegram} target="_blank" rel="noreferrer nofollow">Telegram</a>}
            </div>
            <div className="kv"><span className="k">Contrat</span><span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="mono">{short(m.address)}</span><Copy text={m.address} /></span></div>
            <div className="kv"><span className="k">Créateur</span>{addressUrl(m.creator) ? <a className="mono" href={addressUrl(m.creator)} target="_blank" rel="noreferrer">{short(m.creator)}</a> : <span className="mono">{short(m.creator)}</span>}</div>
            <div className="kv"><span className="k">Supply</span><span className="mono">1 000 000 000</span></div>
            <div className="kv"><span className="k">HYPE dans le pool</span><span className="mono">{fmtNum(m.liquidity, 4)}</span></div>
            <div className="kv"><span className="k">Trades</span><span className="mono">{m.trades}</span></div>
            <div className="kv"><span className="k">Frais à réclamer (créateur)</span><span className="mono">{claimable !== null ? `${fmtNum(Number(formatEther(claimable)), 5)} HYPE` : "—"}</span></div>
            {isCreator && claimable > 0n && (
              <button
                className="btn btn-accent btn-block"
                style={{ marginTop: 12 }}
                onClick={async () => {
                  try { await sendContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "claimCreatorFees", args: [], label: "Réclamation des frais" }); }
                  catch (e) { toast("error", errorText(e)); }
                }}
              >
                Réclamer mes frais de créateur
              </button>
            )}
          </div>

          <div className="card card-pad" style={{ marginTop: 16 }}>
            <LiveTrades idx={idx} usd={usd} token={m.address} limit={8} title={false} />
          </div>
        </div>
      </div>
    </div>
  );
}
