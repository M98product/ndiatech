import { NavLink, Link, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { Brand, Toasts } from "./ui.jsx";
import { WalletModal, openWalletModal } from "./WalletModal.jsx";
import { useWallet, disconnect } from "../lib/wallet.js";
import { getVault } from "../lib/vault.js";
import { useIndex } from "../lib/indexer.js";
import { publicClient } from "../lib/client.js";
import { short, fmtNum, ago, useTick } from "../lib/format.js";
import { CONFIGURED, X_URL } from "../config.js";

const NAV = [
  ["/", "Explorer"],
  ["/launch", "Lancer"],
  ["/swap", "Swap"],
  ["/portfolio", "Portfolio"],
  ["/wallet", "Wallet"],
  ["/fees", "Frais"],
  ["/docs", "Docs"],
];

export function useBalance(address) {
  const [b, setB] = useState(null);
  useEffect(() => {
    if (!address) return setB(null);
    let on = true;
    const f = () => publicClient.getBalance({ address }).then((v) => on && setB(v)).catch(() => {});
    f();
    const i = setInterval(f, 6000);
    return () => { on = false; clearInterval(i); };
  }, [address]);
  return b;
}

function WalletButton() {
  const w = useWallet();
  const bal = useBalance(w.address);
  const [menu, setMenu] = useState(false);
  if (!w.address) return <button className="btn btn-metal" onClick={() => openWalletModal()}>Connecter un wallet</button>;
  return (
    <div style={{ position: "relative" }}>
      <button className="btn" onClick={() => setMenu((m) => !m)}>
        <span className="mono dim">{bal !== null ? `${fmtNum(Number(formatEther(bal)), 3)} HYPE` : "…"}</span>
        <span className="mono">{short(w.address)}</span>
      </button>
      {menu && (
        <div className="card" style={{ position: "absolute", right: 0, top: 42, width: 220, padding: 6, zIndex: 50 }} onMouseLeave={() => setMenu(false)}>
          <div className="dim" style={{ fontSize: 11, padding: "6px 8px" }}>{w.providerName}</div>
          <Link className="wallet-opt" style={{ marginBottom: 4 }} to="/wallet" onClick={() => setMenu(false)}>Wallet · envoyer / recevoir</Link>
          <Link className="wallet-opt" style={{ marginBottom: 4 }} to="/portfolio" onClick={() => setMenu(false)}>Portfolio</Link>
          <button className="wallet-opt" style={{ marginBottom: 0 }} onClick={() => { disconnect(); setMenu(false); }}>Se déconnecter</button>
        </div>
      )}
    </div>
  );
}

function TickerBar() {
  const idx = useIndex();
  useTick(5000);
  const last = idx.trades[idx.trades.length - 1];
  const tok = last ? idx.tokens.get(last.token) : null;
  const now = Date.now() / 1000;
  const lastHour = idx.trades.filter((t) => t.ts > now - 3600).length;
  return (
    <div className="ticker-bar">
      <span className="tag">Live</span>
      {!CONFIGURED ? (
        <span>Launchpad non configuré : renseigne VITE_LAUNCHPAD dans .env</span>
      ) : last && tok ? (
        <Link to={`/t/${tok.address}`}>
          <span className={last.isBuy ? "up" : "down"}>{last.isBuy ? "achat" : "vente"}</span>{" "}
          {fmtNum(Number(formatEther(last.hype)), 3)} HYPE de <span className="tag">{tok.symbol}</span>{" "}
          <span className="mono dim">{short(last.trader)}</span> · il y a {ago(last.ts)}
        </Link>
      ) : (
        <span>{idx.syncing && !idx.ready ? "Synchronisation avec Elysium…" : "En attente du premier trade."}</span>
      )}
      <span className="right">{lastHour} trades dans la dernière heure</span>
    </div>
  );
}

export default function Layout() {
  // Wallet Obsyd : la clé déchiffrée ne vit qu'en mémoire, donc après un
  // rechargement on propose directement de le déverrouiller.
  useEffect(() => {
    try {
      const last = JSON.parse(localStorage.getItem("obsyd:last-connector") || "null");
      if (last?.kind === "local" && getVault()) setTimeout(() => openWalletModal("unlock"), 400);
    } catch { /* rien */ }
  }, []);
  return (
    <>
      <header className="header">
        <div className="header-in">
          <Brand />
          <nav className="nav">
            {NAV.map(([to, label]) => (
              <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>{label}</NavLink>
            ))}
          </nav>
          <div className="header-right">
            <a href={X_URL} target="_blank" rel="noreferrer" className="dim" aria-label="X" style={{ fontSize: 16 }}>𝕏</a>
            <WalletButton />
          </div>
        </div>
        <nav className="mobile-nav">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "active" : "")}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <TickerBar />
      <main><Outlet /></main>
      <Footer />
      <WalletModal />
      <Toasts />
    </>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <Brand />
            <p className="muted" style={{ maxWidth: 260, marginTop: 16 }}>
              La maison des lancements sur Elysium. Chaque token trade dans son propre pool, liquidité verrouillée dès le premier bloc.
              Obsyd ne détient jamais tes fonds.
            </p>
            <a href={X_URL} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>Obsyd sur X</a>
          </div>
          <div>
            <h4>Obsyd</h4>
            <ul>
              <li><Link to="/">Explorer</Link></li>
              <li><Link to="/launch">Lancer un token</Link></li>
              <li><Link to="/swap">Swap</Link></li>
              <li><Link to="/portfolio">Portfolio</Link></li>
              <li><Link to="/fees">Frais</Link></li>
            </ul>
          </div>
          <div>
            <h4>Wallet</h4>
            <ul>
              <li><Link to="/wallet">Envoyer / recevoir</Link></li>
              <li><Link to="/wallet">Importer une clé privée</Link></li>
              <li><Link to="/wallet">Créer un wallet</Link></li>
            </ul>
          </div>
          <div>
            <h4>Comprendre</h4>
            <ul>
              <li><Link to="/docs">Comment marche Obsyd</Link></li>
              <li><Link to="/docs#frais">Les frais, expliqués</Link></li>
              <li><Link to="/docs#securite">Sécurité</Link></li>
              <li><Link to="/docs#contrats">Contrats</Link></li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>Obsyd · Elysium · liquidité verrouillée dès le premier bloc</span>
          <span>© {new Date().getFullYear()} Obsyd</span>
        </div>
      </div>
    </footer>
  );
}
