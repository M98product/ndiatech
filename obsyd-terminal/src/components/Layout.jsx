import { NavLink, Link, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { Brand, Toasts } from "./ui.jsx";
import { WalletModal, openWalletModal } from "./WalletModal.jsx";
import { useWallet, disconnect } from "../lib/wallet.js";
import { getVault } from "../lib/vault.js";
import { montra, usePoll, onTrade, useStreamStatus, wei } from "../lib/api.js";
import { useSettings, setTrading } from "../lib/settings.js";
import BottomBar from "./BottomBar.jsx";
import { publicClient } from "../lib/client.js";
import { short, fmtNum, fmtUsd, useTick } from "../lib/format.js";
import { X_URL } from "../config.js";

const NAV = [
  ["/markets", "Découvrir"],
  ["/", "Pulse"],
  ["/track", "Trackers"],
  ["/portfolio", "Portfolio"],
  ["/wallet", "Wallet"],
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
  const st = usePoll(() => montra.stats(), [], 30_000).data;
  const status = useStreamStatus();
  const [last, setLast] = useState(null);
  useTick(5000);
  useEffect(() => onTrade((t) => setLast(t)), []);
  const qUsd = last?.quote?.usd ?? last?.quoteUsd;
  return (
    <div className="ticker-bar">
      <span className={`dot ${status}`} title={status === "live" ? "Flux temps réel connecté" : "Rafraîchissement régulier"} />
      <span className="tag">{status === "live" ? "Live" : "Auto"}</span>
      {last ? (
        <Link to={`/t/${last.token || last.address}`}>
          <span className={last.isBuy ? "up" : "down"}>{last.isBuy ? "achat" : "vente"}</span>{" "}
          <span className="tag">{last.symbol || short(last.token || "")}</span>{" "}
          {qUsd ? fmtUsd(wei(last.quoteAmount) * qUsd) : ""} <span className="mono dim">{short(last.sender || "")}</span>
        </Link>
      ) : (
        <span>Montra sur Elysium</span>
      )}
      <span className="right">
        {st ? <>Vol 24h {fmtUsd(st.volume24hUsd)} · {fmtNum(st.swaps24h, 0)} swaps · {fmtNum(st.launched24h, 0)} lancements 24h</> : "…"}
      </span>
    </div>
  );
}

function QuickAmount() {
  const s = useSettings();
  return (
    <label className="qb" title="Montant de l'achat rapide ⚡">
      <span className="lbl">⚡ Achat rapide</span>
      <input value={s.quickBuy} inputMode="decimal" onChange={(e) => setTrading({ quickBuy: e.target.value.replace(/[^0-9.,]/g, "").replace(",", ".") })} />
      <span className="lbl">HYPE</span>
    </label>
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
            <QuickAmount />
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
      <BottomBar />
      <WalletModal />
      <Toasts />
    </>
  );
}

function Footer() {
  return (
    <footer className="footer" style={{ marginTop: 48, paddingTop: 28 }}>
      <div className="wide">
        <div className="footer-bottom" style={{ marginTop: 0, borderTop: 0, paddingTop: 0 }}>
          <span style={{ display: "flex", gap: 10, alignItems: "center" }}><Brand /> Terminal de trading pour les tokens Montra sur Elysium. Obsyd ne détient jamais tes fonds.</span>
          <span>Données : API publique Montra · Trades : routeur officiel Montra</span>
        </div>
      </div>
    </footer>
  );
}
