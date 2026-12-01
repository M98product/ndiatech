import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { TokenImg } from "./ui.jsx";
import { fmtUsd, fmtPct, ago, short } from "../lib/format.js";
import { quickBuy } from "../lib/quick.js";
import { useSettings } from "../lib/settings.js";
import { peekHolder, peekDev, useEnrichVersion } from "../lib/enrich.js";

/** Adapte un token de l'API Montra au format attendu par TokenImg. */
export const asImg = (t) => ({ symbol: t?.symbol, meta: { image: t?.imageUrl || "" } });

export default function TokenCard({ t, fresh }) {
  const nav = useNavigate();
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const prog = t.graduation?.progressBps ?? 0;
  const graduated = t.graduation?.stage === "graduated";
  const hypePair = t.quote?.native;
  useEnrichVersion();
  const h = peekHolder(t.address);
  const d = peekDev(t.creator);
  return (
    <div className={`tcard ${fresh ? "new" : ""}`} onClick={() => nav(`/t/${t.address}`)}>
      <TokenImg token={asImg(t)} size={56} />
      <div style={{ minWidth: 0 }}>
        <div className="nm"><b>{t.symbol}</b><span>{t.name}</span></div>
        <div className="meta">
          <span className="accent">{ago(t.launchedAt / 1000)}</span>
          <span>H <b>{t.holders ?? 0}</b></span>
          <span>Tx <b>{t.swaps ?? 0}</b></span>
          <span>Tr 1h <b>{t.traders1h ?? 0}</b></span>
          {!hypePair && t.quote?.symbol && <span className="pill">{t.quote.symbol}</span>}
        </div>
        <div className="meta">
          <span>V1h <b>{fmtUsd(t.volume1hUsd)}</b></span>
          <span className="mono" title={t.creator}>dev {short(t.creator)}</span>
          {h && <span title="Part détenue par le dev">dev <b className={h.devPct > 10 ? "down" : ""}>{h.devPct.toFixed(1)}%</b></span>}
          {h && <span title="Liquidité estimée">Liq <b>{fmtUsd(h.liqUsd)}</b></span>}
          {d && <span title="Lancements du dev (gradués)">Lanc. <b>{d.launches}</b>{d.graduated ? ` (${d.graduated}✓)` : ""}</span>}
        </div>
        {!graduated && <div className="prog" title={`Graduation ${(prog / 100).toFixed(0)}%`}><div style={{ width: `${Math.min(100, prog / 100)}%` }} /></div>}
      </div>
      <div className="right">
        <div className="mc"><span className="mc-lbl">MC</span>{fmtUsd(t.marketCapUsd)}</div>
        <div className={t.change24hPct >= 0 ? "up" : "down"} style={{ fontSize: 11 }}>{fmtPct(t.change24hPct ?? 0)}</div>
        {hypePair && (
          <button
            className="btn-qb"
            disabled={busy}
            onClick={async (e) => {
              e.stopPropagation();
              setBusy(true);
              await quickBuy(t.address, t.symbol);
              setBusy(false);
            }}
          >
            {busy ? <span className="spin" /> : <>⚡ {s.quickBuy}</>}
          </button>
        )}
      </div>
    </div>
  );
}
