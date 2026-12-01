import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { formatEther } from "viem";
import { useIndex, computeMarkets, platformStats, priceFromReserves } from "../lib/indexer.js";
import { fmtUsd, fmtNum, fmtPct, ago, short, useHypeUsd, useTick } from "../lib/format.js";
import { TokenImg, Sparkline, Arrow, Lock } from "../components/ui.jsx";
import { CONFIGURED } from "../config.js";

const PAGE = 24;

export default function Explore() {
  const idx = useIndex();
  const usd = useHypeUsd();
  useTick(10_000);
  const markets = useMemo(() => computeMarkets(idx), [idx.version]); // eslint-disable-line
  const stats = useMemo(() => platformStats(idx, markets), [idx.version]); // eslint-disable-line
  const v = (h) => (usd ? fmtUsd(h * usd) : `${fmtNum(h, 2)} HYPE`);

  return (
    <>
      <section className="hero">
        <div className="wrap" style={{ position: "relative" }}>
          <h1 className="display">La maison de tous les <em>lancements</em> sur Elysium</h1>
          <p className="lead">Un projet, un mème, une idée : on lui donne les rails on-chain pour devenir un marché, et l'endroit où Elysium vient le trouver.</p>
          <div className="hero-cta">
            <Link to="/launch" className="btn btn-metal btn-lg">Lancer un token</Link>
            <a href="#markets" className="btn btn-ghost">Voir ce qui trade</a>
            <Link to="/docs" className="btn btn-ghost">Comment marche Obsyd</Link>
            <span className="note">Achète ce qui trade, ou lance le tien en une transaction. Le token trade dans son propre pool dès son premier bloc, et sa liquidité est verrouillée pour toujours.</span>
          </div>
          {!CONFIGURED && (
            <div className="alert alert-warn" style={{ marginTop: 32 }}>
              Le contrat du launchpad n'est pas encore configuré. Déploie-le puis renseigne <span className="mono">VITE_LAUNCHPAD</span> (voir le README).
            </div>
          )}
          {idx.error && <div className="alert alert-err" style={{ marginTop: 24 }}>Lecture de la chaîne impossible pour l'instant : {idx.error}. Nouvel essai automatique.</div>}
          <div className="stats">
            <Stat k="Volume 24h" v={idx.ready ? v(stats.vol24) : null} />
            <Stat k="Frais générés (créateurs + protocole)" v={idx.ready ? v(stats.fees) : null} />
            <Stat k="Tokens lancés" v={idx.ready ? fmtNum(stats.tokens, 0) : null} />
            <Stat k="Trades" v={idx.ready ? fmtNum(stats.trades, 0) : null} />
          </div>
        </div>
      </section>

      <Trending markets={markets} usd={usd} ready={idx.ready} />
      <Markets markets={markets} idx={idx} usd={usd} />
      <McapChart markets={markets} idx={idx} usd={usd} />
      <Products />
    </>
  );
}

function Stat({ k, v }) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{v ?? <span className="skel" style={{ display: "inline-block", width: 90, height: 28 }} />}</div>
    </div>
  );
}

function Trending({ markets, usd, ready }) {
  const row = useRef(null);
  const list = [...markets]
    .sort((a, b) => b.vol1h - a.vol1h || b.vol24 - a.vol24 || b.createdAt - a.createdAt)
    .slice(0, 10);
  const scroll = (d) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <h2>Tendances</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="icon-btn" onClick={() => scroll(-1)} aria-label="Précédent">‹</button>
            <button className="icon-btn" onClick={() => scroll(1)} aria-label="Suivant">›</button>
          </div>
        </div>
        {!ready ? (
          <div className="trend-row">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skel" style={{ aspectRatio: 1 }} />)}</div>
        ) : list.length === 0 ? (
          <div className="empty card">Aucun token lancé pour l'instant. <Link to="/launch" className="accent">Sois le premier.</Link></div>
        ) : (
          <div className="trend-row" ref={row}>
            {list.map((m, i) => (
              <Link key={m.address} to={`/t/${m.address}`} className="trend-card">
                <div className="img"><TokenImg token={m} size="100%" /></div>
                <div className="meta">
                  <span className="rank">{i + 1}</span>
                  <span className="name">{m.name}</span>
                  <span className="sym">{m.symbol}</span>
                </div>
                <div className="mc">{usd ? fmtUsd(m.mcap * usd) : `${fmtNum(m.mcap)} HYPE`}</div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

const TABS = [
  ["top", "Top"],
  ["new", "Nouveaux"],
  ["active", "Plus actifs"],
  ["gainers", "En hausse"],
];

function Markets({ markets, idx, usd }) {
  const [tab, setTab] = useState("top");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const nav = useNavigate();
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let l = markets.filter((m) => !s || m.name.toLowerCase().includes(s) || m.symbol.toLowerCase().includes(s) || m.address.toLowerCase() === s);
    if (tab === "top") l.sort((a, b) => b.mcap - a.mcap);
    if (tab === "new") l.sort((a, b) => b.createdAt - a.createdAt);
    if (tab === "active") l.sort((a, b) => b.vol24 - a.vol24);
    if (tab === "gainers") l = l.filter((m) => m.trades24 > 0).sort((a, b) => b.change24 - a.change24);
    return l;
  }, [markets, tab, q]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const rows = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const money = (h) => (usd ? fmtUsd(h * usd) : `${fmtNum(h)} HYPE`);

  return (
    <section className="section" id="markets">
      <div className="wrap markets-grid">
        <div>
          <div className="section-head">
            <h2>Marchés</h2>
            <div className="search">
              <span className="dim">⌕</span>
              <input placeholder="Chercher un marché" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </div>
          </div>
          <div className="tabs">
            {TABS.map(([k, l]) => (
              <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); setPage(0); }}>{l}</button>
            ))}
          </div>
          <div className="dim" style={{ margin: "6px 0 4px" }}>{fmtNum(filtered.length, 0)} marchés</div>
          <div style={{ overflowX: "auto" }}>
            <table className="mk">
              <thead>
                <tr>
                  <th>#</th><th>Token</th><th className="hide-sm">Paire</th><th className="hide-sm">24h</th>
                  <th className="num">Market cap</th><th className="num">Volume 24h</th><th className="num hide-sm">Trades</th><th className="hide-sm">Liquidité</th>
                </tr>
              </thead>
              <tbody>
                {!idx.ready && Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}><td colSpan={8}><div className="skel" style={{ height: 34 }} /></td></tr>
                ))}
                {idx.ready && rows.length === 0 && (
                  <tr><td colSpan={8} className="empty">{q ? "Aucun marché ne correspond." : "Aucun marché pour l'instant."}</td></tr>
                )}
                {rows.map((m, i) => (
                  <tr key={m.address} className="row" onClick={() => nav(`/t/${m.address}`)}>
                    <td className="dim">{page * PAGE + i + 1}</td>
                    <td>
                      <div className="tok">
                        <TokenImg token={m} size={32} />
                        <div style={{ minWidth: 0 }}>
                          <div className="t-name">{m.name} <span className="dim" style={{ fontWeight: 400, fontSize: 12 }}>{m.symbol}</span></div>
                          <div className="t-sub">il y a {ago(m.createdAt)} · par {short(m.creator)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="hide-sm"><span className="pill">HYPE</span></td>
                    <td className="hide-sm"><Sparkline data={m.spark} /></td>
                    <td className="num">
                      <div>{money(m.mcap)}</div>
                      <div className={m.change24 >= 0 ? "up" : "down"} style={{ fontSize: 12 }}>{fmtPct(m.change24)}</div>
                    </td>
                    <td className="num">{money(m.vol24)}</td>
                    <td className="num hide-sm">{fmtNum(m.trades, 0)}</td>
                    <td className="hide-sm"><span className="pill pill-accent"><Lock size={11} color="var(--accent)" /> verrouillée</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</button>
            <span>Page {page + 1} sur {pages}</span>
            <button className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Suivant</button>
          </div>
        </div>

        <aside>
          <MovingNow markets={markets} usd={usd} />
          <div style={{ height: 32 }} />
          <LiveTrades idx={idx} usd={usd} />
        </aside>
      </div>
    </section>
  );
}

function MovingNow({ markets, usd }) {
  const list = markets.filter((m) => m.vol1h > 0).sort((a, b) => b.vol1h - a.vol1h).slice(0, 6);
  return (
    <div>
      <div className="side-title">En mouvement <span>Dernière heure</span></div>
      {list.length === 0 && <div className="dim" style={{ fontSize: 13 }}>Rien n'a bougé dans la dernière heure.</div>}
      {list.map((m, i) => (
        <Link key={m.address} to={`/t/${m.address}`} className="feed-item">
          <span className="dim">{i + 1}</span>
          <span className="tok"><TokenImg token={m} size={22} /> <b>{m.symbol}</b></span>
          <span className="mono">{usd ? fmtUsd(m.vol1h * usd) : `${fmtNum(m.vol1h)} H`} <span className="dim">vol</span></span>
        </Link>
      ))}
    </div>
  );
}

export function LiveTrades({ idx, usd, token, limit = 14, title = true }) {
  const list = (token ? idx.trades.filter((t) => t.token === token.toLowerCase()) : idx.trades).slice(-limit).reverse();
  const now = Date.now() / 1000;
  return (
    <div>
      {title && <div className="side-title">Trades en direct <span>Tous les marchés</span></div>}
      {list.length === 0 && <div className="dim" style={{ fontSize: 13 }}>En attente du prochain trade.</div>}
      <div className="feed">
        {list.map((t) => {
          const tok = idx.tokens.get(t.token);
          const h = Number(formatEther(t.hype));
          return (
            <Link key={t.id} to={`/t/${tok?.address ?? t.token}`} className={`feed-item ${now - t.ts < 8 ? "fresh" : ""}`}>
              <TokenImg token={tok} size={24} />
              <span>
                <span className={t.isBuy ? "up" : "down"}>{t.isBuy ? "Achat" : "Vente"}</span> <b>{tok?.symbol}</b>
                <div className="dim mono" style={{ fontSize: 11 }}>{short(t.trader)} · {ago(t.ts)}</div>
              </span>
              <span className="mono" style={{ textAlign: "right" }}>
                {usd ? fmtUsd(h * usd) : `${fmtNum(h, 3)} H`}
                <div className="dim" style={{ fontSize: 11 }}>{fmtNum(Number(formatEther(t.amount)))}</div>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function McapChart({ markets, idx, usd }) {
  const nav = useNavigate();
  const [hover, setHover] = useState(null);
  const top = [...markets].sort((a, b) => b.mcap - a.mcap).slice(0, 12);
  const now = Date.now() / 1000;
  const firstLaunch = top.length ? Math.min(...top.map((m) => m.createdAt)) : now;
  const from = Math.max(now - 86400, firstLaunch - Math.max(60, (now - firstLaunch) * 0.05));
  const W = 760, H = 300, P = 8;
  const series = top.map((m) => {
    const tr = idx.trades.filter((t) => t.token === m.address.toLowerCase());
    let start = m.price24hAgo ?? (idx.virtualHype ? priceFromReserves(idx.virtualHype, 10n ** 27n) : 0);
    const pts = [[Math.max(from, m.createdAt), start * 1e9]];
    for (const t of tr) if (t.ts > from) pts.push([t.ts, priceFromReserves(t.reserveHype, t.reserveToken) * 1e9]);
    pts.push([now, m.mcap]);
    return { m, pts, launched: m.createdAt > from ? m.createdAt : null };
  });
  const all = series.flatMap((s) => s.pts.map((p) => p[1])).filter((v) => v > 0);
  const rawLo = all.length ? Math.log10(Math.min(...all)) : 0;
  const rawHi = all.length ? Math.log10(Math.max(...all)) : 1;
  const pad = Math.max((rawHi - rawLo) * 0.12, 0.02);
  const lo = rawLo - pad, hi = rawHi + pad;
  const x = (t) => P + ((t - from) / (now - from)) * (W - 2 * P);
  const y = (v) => H - P - ((Math.log10(Math.max(v, 1e-9)) - lo) / (hi - lo || 1)) * (H - 2 * P);
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <h2>Market caps</h2>
          <span className="dim" style={{ fontSize: 12 }}>Les 12 plus gros marchés sur 24h, échelle log. Un carré marque un lancement. Clique une ligne pour ouvrir le marché.</span>
        </div>
        {series.length === 0 ? (
          <div className="empty card">Le graphique apparaîtra dès les premiers lancements.</div>
        ) : (
          <div className="markets-grid">
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", background: "var(--bg-1)", border: "1px solid var(--line)" }}>
              {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="var(--line)" />)}
              {series.map((s, i) => (
                <g key={s.m.address} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => nav(`/t/${s.m.address}`)} style={{ cursor: "pointer" }}>
                  <path d={path(s.pts)} fill="none" stroke="transparent" strokeWidth="10" />
                  <path
                    d={path(s.pts)} fill="none"
                    stroke={hover === i ? "var(--accent)" : i === 0 ? "#fff" : "#8a8a8a"}
                    strokeOpacity={hover === null || hover === i ? 0.9 : 0.25}
                    strokeWidth={hover === i ? 2 : 1.1}
                  />
                  {s.launched && <rect x={x(s.launched) - 3} y={y(s.pts[0][1]) - 3} width="6" height="6" fill="none" stroke="#aaa" />}
                </g>
              ))}
            </svg>
            <div>
              {series.map((s, i) => (
                <Link key={s.m.address} to={`/t/${s.m.address}`} className="feed-item" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ color: hover === i ? "var(--accent)" : undefined }}>
                  <span className="dim">{i + 1}</span>
                  <span className="tok"><TokenImg token={s.m} size={20} /> {s.m.symbol}</span>
                  <span className="mono">{usd ? fmtUsd(s.m.mcap * usd) : fmtNum(s.m.mcap)}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Products() {
  return (
    <section className="section">
      <div className="wrap">
        <h2 className="display" style={{ fontSize: 44, margin: 0 }}>Un Obsyd, <em>trois</em> produits</h2>
        <p className="muted" style={{ fontSize: 16, maxWidth: 620 }}>
          Lancer un token, pour tout le monde. Un wallet intégré pour envoyer et recevoir sur Elysium. Et un verrou : la liquidité de chaque token est bloquée pour toujours.
        </p>
        <div className="products">
          <div className="product main">
            <h3>Obsyd tokens</h3>
            <div className="for">Pour tous ceux qui lancent un token</div>
            <p>Un token en une transaction : son propre pool, toute la supply dedans comme liquidité, tradable dès son premier bloc.</p>
            <Link to="/launch">Lancer un token <Arrow /></Link>
          </div>
          <div className="product">
            <h3>Obsyd Wallet</h3>
            <div className="for">Pour garder la main sur ses fonds</div>
            <p>Importe une clé privée ou crée un wallet, chiffré dans ton navigateur. Envoie et reçois des HYPE et tes tokens.</p>
            <Link to="/wallet">Ouvrir le wallet <Arrow /></Link>
          </div>
          <div className="product">
            <h3>Obsyd Lock</h3>
            <div className="for">Pour la confiance</div>
            <p>Aucune fonction ne permet de retirer la liquidité d'un pool, ni au créateur, ni à Obsyd. Vérifiable dans le contrat.</p>
            <Link to="/docs#securite">Voir comment <Arrow /></Link>
          </div>
        </div>
      </div>
    </section>
  );
}
