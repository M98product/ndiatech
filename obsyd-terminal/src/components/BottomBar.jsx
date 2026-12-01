import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { formatEther, formatGwei } from "viem";
import { useWallet } from "../lib/wallet.js";
import { useSettings, applyPreset, setTrading, setSettings } from "../lib/settings.js";
import { useStreamStatus, montra, usePoll } from "../lib/api.js";
import { publicClient } from "../lib/client.js";
import { useBalance } from "./Layout.jsx";
import { openWalletModal } from "./WalletModal.jsx";
import { fmtNum, fmtUsd, useMids } from "../lib/format.js";
import { X_URL } from "../config.js";

function useGas() {
  const [g, setG] = useState(null);
  useEffect(() => {
    let on = true;
    const f = () => publicClient.getGasPrice().then((v) => on && setG(v)).catch(() => {});
    f();
    const i = setInterval(f, 15_000);
    return () => { on = false; clearInterval(i); };
  }, []);
  return g;
}

const Icon = ({ to, title, children, href }) =>
  href ? (
    <a className="bb-icon" href={href} target="_blank" rel="noreferrer" title={title}>{children}</a>
  ) : (
    <NavLink className={({ isActive }) => `bb-icon ${isActive ? "on" : ""}`} to={to} end title={title}>{children}</NavLink>
  );

/** Barre d'état en bas d'écran, façon terminal. */
export default function BottomBar() {
  const s = useSettings();
  const w = useWallet();
  const bal = useBalance(w.address);
  const mids = useMids();
  const gas = useGas();
  const status = useStreamStatus();
  const st = usePoll(() => montra.stats(), [], 30_000).data;
  const [menu, setMenu] = useState(false);
  const presets = s.presets ?? [];

  return (
    <div className="bottombar">
      <div className="bb-left">
        <div style={{ position: "relative" }}>
          <button className="bb-preset" onClick={() => setMenu((m) => !m)}>☰ PRESET {(s.preset ?? 0) + 1}</button>
          {menu && (
            <div className="bb-menu" onMouseLeave={() => setMenu(false)}>
              {presets.map((p, i) => (
                <button key={i} className={`bb-menu-item ${i === s.preset ? "on" : ""}`} onClick={() => { applyPreset(i); setMenu(false); }}>
                  <b>Preset {i + 1}</b>
                  <span className="mono">⚡ {p.quickBuy} HYPE · {p.slippage}%</span>
                </button>
              ))}
              <div className="bb-menu-edit">
                <label>Montant<input value={s.quickBuy} inputMode="decimal" onChange={(e) => setTrading({ quickBuy: e.target.value.replace(/[^0-9.,]/g, "").replace(",", ".") })} /></label>
                <label>Slippage %<input value={s.slippage} inputMode="numeric" onChange={(e) => setTrading({ slippage: Math.min(50, Number(e.target.value.replace(/\D/g, "")) || 1) })} /></label>
              </div>
            </div>
          )}
        </div>

        <button className="bb-pill" onClick={() => !w.address && openWalletModal()} title={w.address || "Connecter un wallet"}>
          <span>👛 {w.address ? 1 : 0}</span>
          <span className="bb-sep">≡</span>
          <span className="mono">{bal !== null ? fmtNum(Number(formatEther(bal)), 3) : "0"}</span>
        </button>

        <button className="bb-icon" title={s.sound ? "Son activé" : "Son coupé"} onClick={() => setSettings({ sound: !s.sound })}>{s.sound ? "🔊" : "🔇"}</button>
        <span className="bb-div" />
        <Icon to="/wallet" title="Wallet">▣</Icon>
        <Icon href={X_URL} title="X">𝕏</Icon>
        <Icon to="/markets" title="Découvrir">◎</Icon>
        <Icon to="/" title="Pulse">∿</Icon>
        <Icon to="/track" title="Trackers">◉</Icon>
        <Icon to="/portfolio" title="Portfolio">▤</Icon>
        <span className="bb-div" />
        <span className="bb-price" style={{ color: "#f7931a" }} title="Bitcoin">₿ {mids.BTC ? fmtUsd(mids.BTC) : "—"}</span>
        <span className="bb-price" style={{ color: "#8ea2ff" }} title="Ethereum">Ξ {mids.ETH ? fmtUsd(mids.ETH) : "—"}</span>
        <span className="bb-price" style={{ color: "var(--accent)" }} title="HYPE">◆ {mids.HYPE ? fmtUsd(mids.HYPE) : "—"}</span>
      </div>

      <div className="bb-right">
        <span className="bb-stat" title="Lancements Montra sur 24 h">🚀 {st ? fmtNum(st.launched24h, 0) : "—"}</span>
        <span className="bb-stat" title="Volume Montra sur 24 h">📊 {st ? fmtUsd(st.volume24hUsd) : "—"}</span>
        <span className="bb-stat" title="Prix du gas sur Elysium">⛽ {gas !== null ? `${Number(formatGwei(gas)).toPrecision(2)} gwei` : "—"}</span>
        <span className={`bb-status ${status}`} title={status === "live" ? "Flux temps réel connecté" : "Rafraîchissement automatique"}>
          ● {status === "live" ? "LIVE" : "AUTO"}
        </span>
        <span className="bb-div" />
        <Icon href={X_URL} title="X">𝕏</Icon>
        <Link className="bb-icon" to="/wallet" title="Wallet et sécurité">⚙</Link>
      </div>
    </div>
  );
}
