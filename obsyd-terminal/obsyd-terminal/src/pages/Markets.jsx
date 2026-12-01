import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { montra, usePoll } from "../lib/api.js";
import { TokenImg } from "../components/ui.jsx";
import { asImg } from "../components/TokenCard.jsx";
import { quickBuy } from "../lib/quick.js";
import { useSettings } from "../lib/settings.js";
import { fmtUsd, fmtNum, fmtPct, ago, useTick } from "../lib/format.js";

const SORTS = [
  ["trending", "Tendance"],
  ["volume", "Volume"],
  ["mcap", "Market cap"],
  ["new", "Nouveaux"],
];

export default function Markets() {
  const [sort, setSort] = useState("trending");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const s = useSettings();
  const nav = useNavigate();
  useTick(10_000);
  const { data, error } = usePoll(() => montra.tokens({ sort, page, limit: 50, search: q.trim() || undefined }), [sort, page, q], 6000);
  const list = data?.tokens ?? [];

  return (
    <div className="wide">
      <div className="pulse-head">
        <h1>Découvrir</h1>
        <div className="search"><span className="dim">⌕</span><input placeholder="Nom, ticker ou adresse" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      </div>
      <div className="tabs">
        {SORTS.map(([k, l]) => <button key={k} className={sort === k ? "on" : ""} onClick={() => { setSort(k); setPage(1); }}>{l}</button>)}
      </div>
      {error && !data && <div className="alert alert-err">{error}</div>}
      <div className="panel scroll">
        <table className="tt">
          <thead>
            <tr><th>Token</th><th>Âge</th><th className="num">Market cap</th><th className="num">24h</th><th className="num">Vol 1h</th><th className="num">Vol 24h</th><th className="num">Holders</th><th className="num">Traders 1h</th><th className="num">Graduation</th><th></th></tr>
          </thead>
          <tbody>
            {!data && Array.from({ length: 10 }).map((_, i) => <tr key={i}><td colSpan={10}><div className="skel" style={{ height: 28 }} /></td></tr>)}
            {list.map((t) => (
              <tr key={t.address} className="row" style={{ cursor: "pointer" }} onClick={() => nav(`/t/${t.address}`)}>
                <td><div className="tok"><TokenImg token={asImg(t)} size={28} /><div><div style={{ fontWeight: 500 }}>{t.symbol}</div><div className="dim" style={{ fontSize: 11 }}>{t.name} · {t.quote?.symbol}</div></div></div></td>
                <td className="dim">{ago(t.launchedAt / 1000)}</td>
                <td className="num mono">{fmtUsd(t.marketCapUsd)}</td>
                <td className={`num mono ${t.change24hPct >= 0 ? "up" : "down"}`}>{fmtPct(t.change24hPct ?? 0)}</td>
                <td className="num mono">{fmtUsd(t.volume1hUsd)}</td>
                <td className="num mono">{fmtUsd(t.volume24hUsd)}</td>
                <td className="num mono">{fmtNum(t.holders, 0)}</td>
                <td className="num mono">{t.traders1h ?? 0}</td>
                <td className="num mono">{t.graduation?.stage === "graduated" ? "✓" : `${((t.graduation?.progressBps ?? 0) / 100).toFixed(0)}%`}</td>
                <td className="num">
                  {t.quote?.native && (
                    <button className="btn-qb" onClick={(e) => { e.stopPropagation(); quickBuy(t.address, t.symbol); }}>⚡ {s.quickBuy}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button className="btn btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Précédent</button>
        <span>Page {page}{data?.pages ? ` sur ${fmtNum(data.pages, 0)}` : ""}</span>
        <button className="btn btn-sm" disabled={data && page >= (data.pages ?? 1)} onClick={() => setPage(page + 1)}>Suivant</button>
      </div>
    </div>
  );
}
