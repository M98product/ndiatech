import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatEther, parseEther, decodeEventLog } from "viem";
import { publicClient, launchpadAbi } from "../lib/client.js";
import { useWallet } from "../lib/wallet.js";
import { sendContract, toast, errorText } from "../lib/tx.js";
import { openWalletModal } from "../components/WalletModal.jsx";
import { TokenImg, Lock } from "../components/ui.jsx";
import { useBalance } from "../components/Layout.jsx";
import { fmtNum, fmtUsd, useHypeUsd } from "../lib/format.js";
import { LAUNCHPAD, CONFIGURED, TOTAL_SUPPLY } from "../config.js";

function useConfig() {
  const [c, setC] = useState(null);
  useEffect(() => {
    if (!CONFIGURED) return;
    Promise.all(["virtualHype", "feeBps", "creationFee", "creatorShareBps"].map((f) =>
      publicClient.readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: f }),
    )).then(([virtualHype, feeBps, creationFee, creatorShareBps]) => setC({ virtualHype, feeBps, creationFee, creatorShareBps })).catch(() => {});
  }, []);
  return c;
}

const okUrl = (u) => !u || /^https?:\/\/\S+$/i.test(u);

export default function Launch() {
  const nav = useNavigate();
  const w = useWallet();
  const cfg = useConfig();
  const usd = useHypeUsd();
  const bal = useBalance(w.address);
  const [f, setF] = useState({ name: "", symbol: "", description: "", image: "", website: "", x: "", telegram: "", buy: "" });
  const [uploadOn, setUploadOn] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    fetch("/api/upload").then((r) => (r.ok ? r.json() : null)).then((d) => setUploadOn(!!d?.enabled)).catch(() => {});
  }, []);

  async function upload(file) {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return setErr("Image trop lourde (4 Mo max).");
    setUploading(true); setErr("");
    try {
      const r = await fetch("/api/upload", { method: "POST", headers: { "content-type": file.type }, body: file });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Échec de l'envoi");
      setF((x) => ({ ...x, image: d.url }));
    } catch (e) { setErr(e.message); } finally { setUploading(false); }
  }

  let buyWei = 0n;
  try { buyWei = f.buy ? parseEther(f.buy.replace(",", ".")) : 0n; } catch { buyWei = -1n; }
  let estTokens = 0n;
  if (cfg && buyWei > 0n) {
    const net = buyWei - (buyWei * cfg.feeBps) / 10000n;
    estTokens = (TOTAL_SUPPLY * net) / (cfg.virtualHype + net);
  }
  const total = cfg ? cfg.creationFee + (buyWei > 0n ? buyWei : 0n) : 0n;
  const startMcap = cfg ? Number(formatEther(cfg.virtualHype)) : null;

  const invalid =
    !f.name.trim() || f.name.length > 32 || !f.symbol.trim() || f.symbol.length > 12 || buyWei < 0n ||
    !okUrl(f.website) || !okUrl(f.x) || !okUrl(f.telegram) || (f.image && !/^(https?:\/\/|ipfs:\/\/)\S+$/i.test(f.image));

  async function submit(e) {
    e.preventDefault();
    if (!w.address) return openWalletModal();
    setErr("");
    if (bal !== null && total > bal) return setErr("Solde HYPE insuffisant pour ce lancement.");
    const metadata = JSON.stringify({
      image: f.image.trim(), description: f.description.trim().slice(0, 600),
      website: f.website.trim(), x: f.x.trim(), telegram: f.telegram.trim(),
    });
    const minOut = (estTokens * 95n) / 100n;
    setBusy(true);
    try {
      const r = await sendContract({
        address: LAUNCHPAD, abi: launchpadAbi, functionName: "createToken",
        args: [f.name.trim(), f.symbol.trim().toUpperCase(), metadata, minOut, BigInt(Math.floor(Date.now() / 1000) + 600)],
        value: total,
        label: `Lancement de ${f.symbol.toUpperCase()}`,
      });
      for (const l of r.logs) {
        if (l.address.toLowerCase() !== LAUNCHPAD.toLowerCase()) continue;
        try {
          const ev = decodeEventLog({ abi: launchpadAbi, data: l.data, topics: l.topics });
          if (ev.eventName === "TokenCreated") return nav(`/t/${ev.args.token}`);
        } catch { /* autre événement */ }
      }
      nav("/");
    } catch (e2) {
      const m = errorText(e2);
      setErr(m); toast("error", m);
    } finally { setBusy(false); }
  }

  const preview = { name: f.name || "Nom du token", symbol: (f.symbol || "TICKER").toUpperCase(), meta: { image: f.image } };

  return (
    <div className="wrap">
      <div className="page-head">
        <h1>Lancer un <em className="display">token</em></h1>
        <p>Une transaction. Ton token naît avec son propre pool, toute la supply dedans, et trade dès son premier bloc. La liquidité est verrouillée pour toujours.</p>
      </div>

      {!CONFIGURED && <div className="alert alert-warn" style={{ marginBottom: 24 }}>Launchpad non configuré : renseigne VITE_LAUNCHPAD.</div>}

      <form className="launch-grid" onSubmit={submit}>
        <div className="card card-pad">
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
            <div className="field"><label>Nom (32 max)</label><input className="input" maxLength={32} value={f.name} onChange={set("name")} placeholder="Obsyd Cat" /></div>
            <div className="field"><label>Ticker (12 max)</label><input className="input mono" maxLength={12} value={f.symbol} onChange={(e) => setF({ ...f, symbol: e.target.value.replace(/\s/g, "").toUpperCase() })} placeholder="OCAT" /></div>
          </div>

          <div className="field">
            <label>Image</label>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <TokenImg token={preview} size={56} />
              <div style={{ flex: 1 }}>
                {uploadOn && (
                  <label className="btn btn-sm" style={{ marginBottom: 6 }}>
                    {uploading ? <span className="spin" /> : "Envoyer une image"}
                    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
                  </label>
                )}
                <input className="input" value={f.image} onChange={set("image")} placeholder={uploadOn ? "…ou colle un lien https:// / ipfs://" : "Lien de l'image : https://… ou ipfs://…"} />
              </div>
            </div>
          </div>

          <div className="field"><label>Description</label><textarea className="textarea" maxLength={600} value={f.description} onChange={set("description")} placeholder="De quoi parle ton token ?" /></div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
            <div className="field"><label>Site</label><input className="input" value={f.website} onChange={set("website")} placeholder="https://" /></div>
            <div className="field"><label>X</label><input className="input" value={f.x} onChange={set("x")} placeholder="https://x.com/…" /></div>
            <div className="field"><label>Telegram</label><input className="input" value={f.telegram} onChange={set("telegram")} placeholder="https://t.me/…" /></div>
          </div>

          <div className="field">
            <label>Achat initial (optionnel) : tu achètes en premier, dans la même transaction</label>
            <div className="input-row"><input inputMode="decimal" placeholder="0" value={f.buy} onChange={set("buy")} /><span className="unit">HYPE</span></div>
            <div className="chips">{["0.5", "1", "2", "5"].map((v) => <button type="button" key={v} className="chip" onClick={() => setF({ ...f, buy: v })}>{v} HYPE</button>)}</div>
            {estTokens > 0n && <span className="hint">≈ {fmtNum(Number(formatEther(estTokens)))} {preview.symbol} ({(Number((estTokens * 10000n) / TOTAL_SUPPLY) / 100).toFixed(2)} % de la supply)</span>}
          </div>
        </div>

        <div className="trade-box">
          <div className="card card-pad">
            <div className="tok" style={{ marginBottom: 14 }}>
              <TokenImg token={preview} size={44} />
              <div><div style={{ fontWeight: 500 }}>{preview.name}</div><div className="dim mono">{preview.symbol}</div></div>
            </div>
            <div className="kv"><span className="k">Supply</span><span className="mono">1 000 000 000</span></div>
            <div className="kv"><span className="k">Market cap de départ</span><span className="mono">{startMcap !== null ? (usd ? fmtUsd(startMcap * usd) : `${startMcap} HYPE`) : "—"}</span></div>
            <div className="kv"><span className="k">Frais par trade</span><span className="mono">{cfg ? `${Number(cfg.feeBps) / 100} %` : "—"}</span></div>
            <div className="kv"><span className="k">Ta part des frais</span><span className="mono">{cfg ? `${Number(cfg.creatorShareBps) / 100} %` : "—"}</span></div>
            <div className="kv"><span className="k">Frais de création</span><span className="mono">{cfg ? `${formatEther(cfg.creationFee)} HYPE` : "—"}</span></div>
            <div className="kv"><span className="k">Total à payer</span><span className="mono">{cfg ? `${formatEther(total)} HYPE` : "—"} <span className="dim">+ gas</span></span></div>
            <div className="kv"><span className="k">Liquidité</span><span className="pill pill-accent"><Lock size={11} color="var(--accent)" /> verrouillée à vie</span></div>
            {err && <div className="alert alert-err" style={{ marginTop: 12 }}>{err}</div>}
            <button className="btn btn-metal btn-lg btn-block" style={{ marginTop: 16 }} disabled={busy || !CONFIGURED || (w.address && invalid)}>
              {busy ? <span className="spin" /> : !w.address ? "Connecter un wallet" : "Lancer le token"}
            </button>
            <p className="dim" style={{ fontSize: 11, marginBottom: 0 }}>Nom, ticker et infos sont écrits on-chain et ne pourront plus être modifiés.</p>
          </div>
        </div>
      </form>
    </div>
  );
}
