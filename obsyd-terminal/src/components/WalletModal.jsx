import { useEffect, useState } from "react";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { listInjected, connectInjected, connectLocal, useWallet } from "../lib/wallet.js";
import { getVault, saveVault, deleteVault, normalizeKey } from "../lib/vault.js";
import { Lock, Copy } from "./ui.jsx";
import { short } from "../lib/format.js";

let openFn = () => {};
export const openWalletModal = (view) => openFn(view);

export function WalletModal() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("choose");
  useWallet(); // re-render sur annonce EIP-6963
  useEffect(() => {
    openFn = (v) => { setView(v || "choose"); setOpen(true); };
  }, []);
  if (!open) return null;
  const close = () => setOpen(false);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal">
        <button className="modal-x" onClick={close} aria-label="Fermer">×</button>
        {view === "choose" && <Choose setView={setView} close={close} />}
        {view === "unlock" && <Unlock setView={setView} close={close} />}
        {view === "import" && <ImportForm onDone={close} onBack={() => setView("choose")} />}
        {view === "create" && <CreateForm onDone={close} onBack={() => setView("choose")} />}
      </div>
    </div>
  );
}

function Choose({ setView, close }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(null);
  const injected = listInjected();
  const vault = getVault();
  return (
    <>
      <h3>Connecter un wallet</h3>
      <p className="muted" style={{ marginTop: 0 }}>Sur Elysium. Obsyd ne détient jamais tes fonds.</p>

      <div className="dim" style={{ fontSize: 12, margin: "14px 0 8px" }}>Wallet Obsyd (clé privée)</div>
      {vault ? (
        <button className="wallet-opt" onClick={() => setView("unlock")}>
          <span className="ph"><Lock size={16} color="var(--accent)" /></span>
          <span style={{ flex: 1 }}>Déverrouiller <span className="mono dim">{short(vault.address)}</span></span>
        </button>
      ) : null}
      <button className="wallet-opt" onClick={() => setView("import")}>
        <span className="ph">🔑</span>
        <span style={{ flex: 1 }}>Importer avec une clé privée</span>
      </button>
      <button className="wallet-opt" onClick={() => setView("create")}>
        <span className="ph">＋</span>
        <span style={{ flex: 1 }}>Créer un nouveau wallet</span>
      </button>

      <div className="dim" style={{ fontSize: 12, margin: "14px 0 8px" }}>Extension de navigateur</div>
      {injected.length === 0 && <div className="alert">Aucune extension détectée (MetaMask, Rabby…).</div>}
      {injected.map((w) => (
        <button
          key={w.id}
          className="wallet-opt"
          disabled={!!busy}
          onClick={async () => {
            setErr(""); setBusy(w.id);
            try { await connectInjected(w); close(); }
            catch (e) { setErr(e?.shortMessage || e?.message || "Connexion refusée."); }
            finally { setBusy(null); }
          }}
        >
          {w.icon ? <img src={w.icon} alt="" /> : <span className="ph">◎</span>}
          <span style={{ flex: 1 }}>{w.name}</span>
          {busy === w.id && <span className="spin" />}
        </button>
      ))}
      {err && <div className="alert alert-err" style={{ marginTop: 10 }}>{err}</div>}
    </>
  );
}

function Unlock({ setView, close }) {
  const vault = getVault();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr("");
        try { await connectLocal(pw); close(); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
      }}
    >
      <h3>Déverrouiller</h3>
      <p className="muted" style={{ marginTop: 0 }}>Wallet <span className="mono">{short(vault?.address)}</span></p>
      <div className="field">
        <label>Mot de passe</label>
        <input className="input" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
      </div>
      {err && <div className="alert alert-err" style={{ marginBottom: 12 }}>{err}</div>}
      <button className="btn btn-metal btn-block" disabled={busy || !pw}>{busy ? <span className="spin" /> : "Déverrouiller"}</button>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView("choose")}>Retour</button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            if (confirm("Supprimer ce wallet de cet appareil ? Sans ta clé privée sauvegardée ailleurs, les fonds seront inaccessibles.")) {
              deleteVault(); setView("choose");
            }
          }}
        >
          Oublier ce wallet
        </button>
      </div>
    </form>
  );
}

function PasswordFields({ pw, setPw, pw2, setPw2 }) {
  return (
    <>
      <div className="field">
        <label>Mot de passe de chiffrement (8 caractères min.)</label>
        <input className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
      </div>
      <div className="field">
        <label>Confirmer le mot de passe</label>
        <input className="input" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
      </div>
    </>
  );
}

export function ImportForm({ onDone, onBack }) {
  const [pk, setPk] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  let preview = null;
  try { preview = pk ? privateKeyToAccount(normalizeKey(pk)).address : null; } catch { preview = null; }
  const existing = getVault();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault(); setErr("");
        if (pw !== pw2) return setErr("Les mots de passe ne correspondent pas.");
        if (existing && !confirm(`Remplacer le wallet ${short(existing.address)} déjà enregistré sur cet appareil ?`)) return;
        setBusy(true);
        try { await saveVault(pk, pw); await connectLocal(pw); setPk(""); onDone?.(); }
        catch (e2) { setErr(e2.message); }
        finally { setBusy(false); }
      }}
    >
      <h3>Importer un wallet</h3>
      <div className="alert alert-warn" style={{ marginBottom: 14 }}>
        Ta clé est chiffrée avec ton mot de passe et reste dans ce navigateur. Elle n'est jamais envoyée à un serveur.
        N'importe jamais ta clé sur un site en qui tu n'as pas confiance.
      </div>
      <div className="field">
        <label>Clé privée</label>
        <input
          className="input mono" type="password" value={pk} onChange={(e) => setPk(e.target.value)}
          placeholder="0x…" autoComplete="off" spellCheck={false}
        />
        {pk && <span className="hint">{preview ? <>Adresse : <span className="mono">{preview}</span></> : "Clé invalide (64 caractères hexadécimaux)."}</span>}
      </div>
      <PasswordFields {...{ pw, setPw, pw2, setPw2 }} />
      {err && <div className="alert alert-err" style={{ marginBottom: 12 }}>{err}</div>}
      <button className="btn btn-metal btn-block" disabled={busy || !preview || pw.length < 8}>
        {busy ? <span className="spin" /> : "Importer et se connecter"}
      </button>
      {onBack && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={onBack}>Retour</button>}
    </form>
  );
}

export function CreateForm({ onDone, onBack }) {
  const [pk] = useState(() => generatePrivateKey());
  const addr = privateKeyToAccount(pk).address;
  const [saved, setSaved] = useState(false);
  const [show, setShow] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const existing = getVault();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault(); setErr("");
        if (pw !== pw2) return setErr("Les mots de passe ne correspondent pas.");
        if (existing && !confirm(`Remplacer le wallet ${short(existing.address)} déjà enregistré sur cet appareil ?`)) return;
        setBusy(true);
        try { await saveVault(pk, pw); await connectLocal(pw); onDone?.(); }
        catch (e2) { setErr(e2.message); }
        finally { setBusy(false); }
      }}
    >
      <h3>Nouveau wallet</h3>
      <div className="kv"><span className="k">Adresse</span><span className="mono">{short(addr)}</span></div>
      <div className="field" style={{ marginTop: 12 }}>
        <label>Clé privée : sauvegarde-la maintenant, hors ligne</label>
        <div className="input mono" style={{ wordBreak: "break-all", fontSize: 12, filter: show ? "none" : "blur(5px)", userSelect: show ? "text" : "none" }}>{pk}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => setShow((s) => !s)}>{show ? "Masquer" : "Afficher"}</button>
          <Copy text={pk}>Copier la clé</Copy>
        </div>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, marginBottom: 14 }}>
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        J'ai sauvegardé ma clé privée. Sans elle, personne (pas même Obsyd) ne peut récupérer ce wallet.
      </label>
      <PasswordFields {...{ pw, setPw, pw2, setPw2 }} />
      {err && <div className="alert alert-err" style={{ marginBottom: 12 }}>{err}</div>}
      <button className="btn btn-metal btn-block" disabled={busy || !saved || pw.length < 8}>
        {busy ? <span className="spin" /> : "Créer et se connecter"}
      </button>
      {onBack && <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={onBack}>Retour</button>}
    </form>
  );
}
