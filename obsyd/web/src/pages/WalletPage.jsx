import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { formatEther, parseEther, isAddress } from "viem";
import { useWallet, disconnect } from "../lib/wallet.js";
import { getVault, unlockVault, deleteVault } from "../lib/vault.js";
import { useBalance } from "../components/Layout.jsx";
import { ImportForm, CreateForm, openWalletModal } from "../components/WalletModal.jsx";
import { Copy, TokenImg } from "../components/ui.jsx";
import { useIndex, computeMarkets } from "../lib/indexer.js";
import { readMany, tokenAbi } from "../lib/client.js";
import { sendContract, sendNative, toast, errorText } from "../lib/tx.js";
import { fmtNum, short } from "../lib/format.js";
import { elysium } from "../config.js";

export default function WalletPage() {
  const w = useWallet();
  const [mode, setMode] = useState("import");

  if (!w.address) {
    return (
      <div className="wrap">
        <div className="page-head">
          <h1>Wallet Obsyd</h1>
          <p>Importe un wallet avec ta clé privée ou crée-en un nouveau. La clé est chiffrée avec ton mot de passe et ne quitte jamais ce navigateur.</p>
        </div>
        <div className="two-col">
          <div className="card card-pad">
            <div className="seg">
              <button className={mode === "import" ? "on-buy" : ""} onClick={() => setMode("import")}>Importer une clé privée</button>
              <button className={mode === "create" ? "on-buy" : ""} onClick={() => setMode("create")}>Créer un wallet</button>
            </div>
            {mode === "import" ? <ImportForm /> : <CreateForm />}
          </div>
          <div className="card card-pad">
            <h3 className="display" style={{ fontSize: 26, margin: "0 0 8px" }}>Déjà un wallet ?</h3>
            <p className="muted">Déverrouille le wallet Obsyd enregistré sur cet appareil, ou connecte une extension (MetaMask, Rabby…).</p>
            <button className="btn btn-metal btn-block" onClick={() => openWalletModal()}>Connecter</button>
          </div>
        </div>
      </div>
    );
  }

  return <Connected />;
}

function Connected() {
  const w = useWallet();
  const idx = useIndex();
  const hype = useBalance(w.address);
  const [qr, setQr] = useState("");
  const markets = useMemo(() => computeMarkets(idx), [idx.version]); // eslint-disable-line
  const [holdings, setHoldings] = useState([]);

  useEffect(() => {
    QRCode.toDataURL(w.address, { margin: 1, width: 220, color: { dark: "#f2f2f2", light: "#0a0a0b" } }).then(setQr);
  }, [w.address]);

  useEffect(() => {
    if (!markets.length) return;
    let on = true;
    const f = async () => {
      const r = await readMany(markets.map((m) => ({ address: m.address, abi: tokenAbi, functionName: "balanceOf", args: [w.address] })));
      if (on) setHoldings(markets.map((m, i) => ({ m, b: r[i] ?? 0n })).filter((x) => x.b > 0n));
    };
    f();
    const i = setInterval(f, 8000);
    return () => { on = false; clearInterval(i); };
  }, [w.address, markets.length]); // eslint-disable-line

  return (
    <div className="wrap">
      <div className="page-head">
        <h1>Wallet</h1>
        <p>{w.providerName} sur {elysium.name}</p>
      </div>
      <div className="two-col">
        <div>
          <Send hype={hype} holdings={holdings} />
          <div className="card card-pad" style={{ marginTop: 16 }}>
            <div className="side-title">Actifs</div>
            <div className="kv"><span className="k">HYPE</span><span className="mono">{hype !== null ? fmtNum(Number(formatEther(hype)), 6) : "—"}</span></div>
            {holdings.map(({ m, b }) => (
              <div className="kv" key={m.address}>
                <span className="k tok"><TokenImg token={m} size={20} /> {m.symbol}</span>
                <span className="mono">{fmtNum(Number(formatEther(b)))}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="card card-pad" style={{ textAlign: "center" }}>
            <div className="side-title" style={{ textAlign: "left" }}>Recevoir</div>
            {qr && <img src={qr} alt="QR de l'adresse" style={{ margin: "8px auto 12px", width: 200, height: 200 }} />}
            <div className="mono" style={{ wordBreak: "break-all", fontSize: 12, marginBottom: 10 }}>{w.address}</div>
            <Copy text={w.address}>Copier l'adresse</Copy>
            <p className="dim" style={{ fontSize: 11, marginBottom: 0 }}>N'envoie que des actifs sur le réseau {elysium.name}.</p>
          </div>
          {w.kind === "local" && <Manage />}
          <button className="btn btn-block" style={{ marginTop: 16 }} onClick={disconnect}>Se déconnecter</button>
        </div>
      </div>
    </div>
  );
}

function Send({ hype, holdings }) {
  const [asset, setAsset] = useState("HYPE");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const h = holdings.find((x) => x.m.address === asset);
  const balance = asset === "HYPE" ? hype : h?.b ?? 0n;
  let wei = 0n;
  try { wei = amount ? parseEther(amount.replace(",", ".")) : 0n; } catch { wei = -1n; }
  const bad = !isAddress(to) || wei <= 0n || (balance !== null && wei > balance);

  async function submit(e) {
    e.preventDefault();
    if (bad) return;
    const label = `Envoi de ${amount} ${asset === "HYPE" ? "HYPE" : h.m.symbol} à ${short(to)}`;
    if (!confirm(`${label} ?\n\nUne transaction envoyée ne peut pas être annulée.`)) return;
    setBusy(true);
    try {
      if (asset === "HYPE") await sendNative({ to, value: wei, label: "Envoi HYPE" });
      else await sendContract({ address: asset, abi: tokenAbi, functionName: "transfer", args: [to, wei], label: `Envoi ${h.m.symbol}` });
      setAmount(""); setTo("");
    } catch (e2) { toast("error", errorText(e2)); }
    finally { setBusy(false); }
  }

  return (
    <form className="card card-pad" onSubmit={submit}>
      <div className="side-title">Envoyer</div>
      <div className="field">
        <label>Actif</label>
        <select className="input" value={asset} onChange={(e) => { setAsset(e.target.value); setAmount(""); }}>
          <option value="HYPE">HYPE</option>
          {holdings.map(({ m }) => <option key={m.address} value={m.address}>{m.symbol} · {m.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label>Adresse du destinataire</label>
        <input className="input mono" value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
        {to && !isAddress(to) && <span className="hint down">Adresse invalide.</span>}
      </div>
      <div className="field">
        <label style={{ display: "flex", justifyContent: "space-between" }}>
          <span>Montant</span>
          <span className="dim">Solde : {balance !== null ? fmtNum(Number(formatEther(balance)), 6) : "—"}</span>
        </label>
        <div className="input-row">
          <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {asset !== "HYPE" && balance > 0n && <button type="button" className="chip" style={{ marginRight: 8 }} onClick={() => setAmount(formatEther(balance))}>Max</button>}
        </div>
        {asset === "HYPE" && <span className="hint">Garde un peu de HYPE pour le gas.</span>}
      </div>
      <button className="btn btn-metal btn-block" disabled={busy || bad}>{busy ? <span className="spin" /> : "Envoyer"}</button>
    </form>
  );
}

function Manage() {
  const [pw, setPw] = useState("");
  const [shown, setShown] = useState("");
  const [err, setErr] = useState("");
  const v = getVault();
  return (
    <div className="card card-pad" style={{ marginTop: 16 }}>
      <div className="side-title">Sécurité du wallet</div>
      {!shown ? (
        <form onSubmit={async (e) => { e.preventDefault(); setErr(""); try { const { privateKey } = await unlockVault(pw); setShown(privateKey); setPw(""); } catch (e2) { setErr(e2.message); } }}>
          <div className="field">
            <label>Exporter la clé privée (mot de passe requis)</label>
            <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </div>
          {err && <div className="alert alert-err" style={{ marginBottom: 10 }}>{err}</div>}
          <button className="btn btn-block" disabled={!pw}>Afficher la clé</button>
        </form>
      ) : (
        <>
          <div className="alert alert-warn" style={{ marginBottom: 10 }}>Quiconque a cette clé contrôle tes fonds. Ne la partage jamais.</div>
          <div className="input mono" style={{ wordBreak: "break-all", fontSize: 12 }}>{shown}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Copy text={shown}>Copier</Copy>
            <button className="btn btn-sm" onClick={() => setShown("")}>Masquer</button>
          </div>
        </>
      )}
      <button
        className="btn btn-ghost btn-sm" style={{ marginTop: 14 }}
        onClick={() => {
          if (confirm(`Supprimer le wallet ${short(v?.address)} de cet appareil ?\n\nSans ta clé privée sauvegardée ailleurs, les fonds seront perdus.`)) {
            deleteVault(); disconnect();
          }
        }}
      >
        Supprimer ce wallet de l'appareil
      </button>
    </div>
  );
}
