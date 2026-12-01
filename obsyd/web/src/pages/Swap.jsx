import { useMemo, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useIndex, computeMarkets } from "../lib/indexer.js";
import { TokenImg } from "../components/ui.jsx";
import TradePanel from "../components/TradePanel.jsx";
import { fmtUsd, fmtNum, useHypeUsd } from "../lib/format.js";

export default function Swap() {
  const idx = useIndex();
  const usd = useHypeUsd();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const markets = useMemo(() => computeMarkets(idx).sort((a, b) => b.mcap - a.mcap), [idx.version]); // eslint-disable-line
  const selected = markets.find((m) => m.address.toLowerCase() === (params.get("t") || "").toLowerCase()) ?? markets[0];
  const list = markets.filter((m) => !q || `${m.name} ${m.symbol} ${m.address}`.toLowerCase().includes(q.toLowerCase())).slice(0, 30);

  return (
    <div className="wrap">
      <div className="page-head">
        <h1>Swap</h1>
        <p>Échange des HYPE contre n'importe quel token Obsyd, et inversement, directement dans son pool.</p>
      </div>
      <div className="two-col">
        <div className="card card-pad">
          <div className="search" style={{ marginBottom: 12 }}>
            <span className="dim">⌕</span>
            <input placeholder="Nom, ticker ou adresse" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {list.length === 0 && <div className="empty">{idx.ready ? "Aucun token." : "Synchronisation…"}</div>}
          {list.map((m) => (
            <button
              key={m.address}
              className="wallet-opt"
              style={{ borderColor: selected?.address === m.address ? "var(--accent)" : undefined }}
              onClick={() => setParams({ t: m.address })}
            >
              <TokenImg token={m} size={28} />
              <span style={{ flex: 1 }}>{m.name} <span className="dim">{m.symbol}</span></span>
              <span className="mono dim">{usd ? fmtUsd(m.mcap * usd) : `${fmtNum(m.mcap)} HYPE`}</span>
            </button>
          ))}
        </div>
        <div className="trade-box">
          {selected ? (
            <>
              <Link to={`/t/${selected.address}`} className="tok" style={{ marginBottom: 12 }}>
                <TokenImg token={selected} size={36} />
                <div><div style={{ fontWeight: 500 }}>{selected.name}</div><div className="dim">Voir le marché →</div></div>
              </Link>
              <TradePanel key={selected.address} token={selected} />
            </>
          ) : (
            <div className="card card-pad muted">Aucun token à échanger pour l'instant.</div>
          )}
        </div>
      </div>
    </div>
  );
}
