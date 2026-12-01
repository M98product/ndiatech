import { useEffect, useState } from "react";
import { formatEther } from "viem";
import { publicClient, launchpadAbi } from "../lib/client.js";
import { sendContract, toast, errorText } from "../lib/tx.js";
import { useWallet } from "../lib/wallet.js";
import { fmtNum, fmtUsd, short, useHypeUsd } from "../lib/format.js";
import { LAUNCHPAD, CONFIGURED } from "../config.js";

const FIELDS = ["feeBps", "creatorShareBps", "creationFee", "virtualHype", "treasury", "owner", "protocolFees", "totalVolumeHype", "totalTrades", "tokenCount"];

export default function Fees() {
  const w = useWallet();
  const usd = useHypeUsd();
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!CONFIGURED) return;
    const f = () => Promise.all(FIELDS.map((fn) => publicClient.readContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: fn })))
      .then((r) => setD(Object.fromEntries(FIELDS.map((k, i) => [k, r[i]])))).catch(() => {});
    f();
    const i = setInterval(f, 10_000);
    return () => clearInterval(i);
  }, []);
  const h = (v) => (v === undefined ? "—" : `${fmtNum(Number(formatEther(v)), 4)} HYPE${usd ? ` · ${fmtUsd(Number(formatEther(v)) * usd)}` : ""}`);

  return (
    <div className="wrap">
      <div className="page-head">
        <h1>Frais</h1>
        <p>Chaque trade paie un seul frais, en HYPE. Une part va au créateur du token, le reste au protocole. Tout est lu en direct dans le contrat.</p>
      </div>
      <div className="stats" style={{ marginTop: 0 }}>
        <div className="stat"><div className="k">Frais par trade</div><div className="v">{d ? `${Number(d.feeBps) / 100} %` : "—"}</div></div>
        <div className="stat"><div className="k">Part du créateur</div><div className="v">{d ? `${Number(d.creatorShareBps) / 100} %` : "—"}</div></div>
        <div className="stat"><div className="k">Volume total</div><div className="v">{d ? `${fmtNum(Number(formatEther(d.totalVolumeHype)))} HYPE` : "—"}</div></div>
        <div className="stat"><div className="k">Trades</div><div className="v">{d ? fmtNum(Number(d.totalTrades), 0) : "—"}</div></div>
      </div>
      <div className="two-col" style={{ marginTop: 40 }}>
        <div className="card card-pad">
          <div className="side-title">Contrat</div>
          <div className="kv"><span className="k">Launchpad</span><span className="mono">{LAUNCHPAD}</span></div>
          <div className="kv"><span className="k">Trésor</span><span className="mono">{d ? d.treasury : "—"}</span></div>
          <div className="kv"><span className="k">Owner</span><span className="mono">{d ? d.owner : "—"}</span></div>
          <div className="kv"><span className="k">Frais de création</span><span className="mono">{d ? `${formatEther(d.creationFee)} HYPE` : "—"}</span></div>
          <div className="kv"><span className="k">Réserve HYPE virtuelle de départ</span><span className="mono">{d ? `${formatEther(d.virtualHype)} HYPE` : "—"}</span></div>
          <div className="kv"><span className="k">Tokens lancés</span><span className="mono">{d ? d.tokenCount.toString() : "—"}</span></div>
          <div className="kv"><span className="k">Frais maximum possibles</span><span className="mono">3 % (plafond codé dans le contrat)</span></div>
        </div>
        <div className="card card-pad">
          <div className="side-title">Frais du protocole à verser</div>
          <div className="display" style={{ fontSize: 30 }}>{d ? h(d.protocolFees) : "—"}</div>
          <p className="dim" style={{ fontSize: 12 }}>N'importe qui peut déclencher le versement : les fonds partent toujours vers le trésor <span className="mono">{d ? short(d.treasury) : ""}</span>, jamais vers l'appelant.</p>
          <button
            className="btn btn-block" disabled={!w.address || !d || d.protocolFees === 0n}
            onClick={async () => {
              try { await sendContract({ address: LAUNCHPAD, abi: launchpadAbi, functionName: "claimProtocolFees", args: [], label: "Versement au trésor" }); }
              catch (e) { toast("error", errorText(e)); }
            }}
          >
            Verser au trésor
          </button>
        </div>
      </div>
    </div>
  );
}
