import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isAddress } from "viem";
import { montra, wei } from "../lib/api.js";
import { useSettings, setSettings, beep } from "../lib/settings.js";
import { quickBuy } from "../lib/quick.js";
import { fmtUsd, ago, short, useTick } from "../lib/format.js";

const lc = (a) => a.toLowerCase();

/** Suivi de wallets : chaque achat / vente des adresses suivies, en direct. */
export default function Track() {
  const s = useSettings();
  const nav = useNavigate();
  useTick(5000);
  const [addr, setAddr] = useState("");
  const [label, setLabel] = useState("");
  const [feed, setFeed] = useState([]);
  const [err, setErr] = useState("");
  const seen = useRef(new Set());
  const primed = useRef(new Set());

  useEffect(() => {
    let on = true;
    let i = 0;
    const tick = async () => {
      const list = s.tracked;
      if (!list.length) return;
      const w = list[i++ % list.length]; // une adresse par tour pour ménager l'API
      try {
        const d = await montra.walletTrades(w.address);
        if (!on) return;
        const rows = (d?.trades ?? []).map((r) => ({ ...r, wallet: w.address, label: w.label }));
        const fresh = rows.filter((r) => !seen.current.has(`${r.txHash}:${r.token}`));
        rows.forEach((r) => seen.current.add(`${r.txHash}:${r.token}`));
        if (fresh.length) {
          if (primed.current.has(lc(w.address))) beep(fresh[0].isBuy ? "buy" : "sell");
          setFeed((f) => [...fresh.map((r) => ({ ...r, isNew: primed.current.has(lc(w.address)) })), ...f].sort((a, b) => b.t - a.t).slice(0, 200));
        }
        primed.current.add(lc(w.address));
        setErr("");
      } catch (e) {
        if (on) setErr(e.message);
      }
    };
    tick();
    const t = setInterval(tick, Math.max(1500, 6000 / Math.max(1, s.tracked.length)));
    return () => { on = false; clearInterval(t); };
  }, [s.tracked]);

  function add(e) {
    e.preventDefault();
    if (!isAddress(addr.trim())) return setErr("Adresse invalide.");
    if (s.tracked.some((t) => lc(t.address) === lc(addr.trim()))) return setErr("Déjà suivie.");
    setSettings((st) => ({ tracked: [...st.tracked, { address: addr.trim(), label: label.trim() || short(addr.trim()) }] }));
    setAddr(""); setLabel(""); setErr("");
  }

  return (
    <div className="wide">
      <div className="pulse-head">
        <div>
          <h1>Suivi de wallets</h1>
          <div className="dim" style={{ marginTop: 6 }}>Ajoute des adresses : chaque trade Montra qu'elles font apparaît ici, avec une alerte sonore.</div>
        </div>
        <label className="chip" style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
          <input type="checkbox" checked={s.sound} onChange={(e) => setSettings({ sound: e.target.checked })} /> Son
        </label>
      </div>
      <div className="term" style={{ gridTemplateColumns: "340px 1fr" }}>
        <div className="panel panel-pad">
          <form onSubmit={add}>
            <div className="field"><label>Adresse</label><input className="input mono" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x…" /></div>
            <div className="field"><label>Nom (optionnel)</label><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="whale 1" /></div>
            {err && <div className="alert alert-err" style={{ marginBottom: 10 }}>{err}</div>}
            <button className="btn btn-metal btn-block">Suivre</button>
          </form>
          <div style={{ marginTop: 18 }}>
            {s.tracked.length === 0 && <div className="dim">Aucune adresse suivie.</div>}
            {s.tracked.map((t) => (
              <div key={t.address} className="kv">
                <span><b>{t.label}</b> <span className="mono dim">{short(t.address)}</span></span>
                <button className="btn btn-ghost btn-sm" onClick={() => setSettings((st) => ({ tracked: st.tracked.filter((x) => x.address !== t.address) }))}>Retirer</button>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-title">Activité <span>{s.tracked.length} wallet(s)</span></div>
          <div className="scroll" style={{ maxHeight: "calc(100vh - 230px)" }}>
            <table className="tt">
              <thead><tr><th>Âge</th><th>Wallet</th><th>Type</th><th>Token</th><th className="num">Montant</th><th></th></tr></thead>
              <tbody>
                {feed.length === 0 && <tr><td colSpan={6} className="empty">{s.tracked.length ? "En attente d'activité…" : "Ajoute une adresse pour commencer."}</td></tr>}
                {feed.map((r) => (
                  <tr key={`${r.txHash}:${r.token}`} className={r.isNew && Date.now() - r.t < 15000 ? "fresh" : ""} style={{ cursor: "pointer" }} onClick={() => nav(`/t/${r.token}`)}>
                    <td className="dim">{ago(r.t / 1000)}</td>
                    <td><b>{r.label}</b></td>
                    <td className={r.isBuy ? "up" : "down"}>{r.isBuy ? "Achat" : "Vente"}</td>
                    <td><b>{r.symbol}</b></td>
                    <td className="num mono">{fmtUsd(wei(r.quoteAmount, r.quote?.decimals ?? 18) * (r.quote?.usd ?? 0))}</td>
                    <td className="num">
                      {r.isBuy && r.quote?.native && (
                        <button className="btn-qb" onClick={(e) => { e.stopPropagation(); quickBuy(r.token, r.symbol); }}>⚡ {s.quickBuy}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
