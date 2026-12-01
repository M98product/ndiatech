import { useMemo, useRef, useState } from "react";
import { montra, usePoll } from "../lib/api.js";
import TokenCard from "../components/TokenCard.jsx";
import { useTick } from "../lib/format.js";

const COLUMNS = [
  { id: "new", title: "Nouveaux", hint: "Les derniers lancements", params: { sort: "new", limit: 40 } },
  { id: "graduating", title: "Bientôt gradués", hint: "À mi-chemin ou plus de la graduation", params: { stage: "graduating", sort: "progress", limit: 40 } },
  { id: "graduated", title: "Gradués", hint: "Graduation atteinte, les plus récents", params: { stage: "graduated", sort: "graduated", limit: 40 } },
];

function Column({ col }) {
  const [hover, setHover] = useState(false);
  const [q, setQ] = useState("");
  const [minMc, setMinMc] = useState("");
  const [minH, setMinH] = useState("");
  const frozen = useRef(null);
  const seen = useRef(new Set());
  const first = useRef(true);
  // Rafraîchi toutes les 3 s ; mis en pause pendant le survol pour pouvoir cliquer (comme Axiom).
  const { data, error } = usePoll(() => montra.tokens({ ...col.params, search: q.trim() || undefined }), [q], 3000);
  const live = data?.tokens ?? [];
  if (!hover) frozen.current = live;
  const list = (hover ? frozen.current : live) ?? [];
  const filtered = useMemo(
    () => list.filter((t) => (!minMc || (t.marketCapUsd ?? 0) >= Number(minMc) * 1000) && (!minH || (t.holders ?? 0) >= Number(minH))),
    [list, minMc, minH],
  );
  const fresh = new Set();
  for (const t of filtered) {
    if (!seen.current.has(t.address)) {
      if (!first.current) fresh.add(t.address);
      seen.current.add(t.address);
    }
  }
  if (filtered.length) first.current = false;

  return (
    <section className="col" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="col-head">
        <h3>{col.title}</h3>
        {hover && <span className="paused-tag">en pause</span>}
        <span className="count">{filtered.length}</span>
      </div>
      <div className="col-filters">
        <input placeholder="Chercher" value={q} onChange={(e) => setQ(e.target.value)} />
        <input placeholder="MC min (k$)" inputMode="numeric" value={minMc} onChange={(e) => setMinMc(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 96 }} />
        <input placeholder="Holders min" inputMode="numeric" value={minH} onChange={(e) => setMinH(e.target.value.replace(/\D/g, ""))} style={{ maxWidth: 90 }} />
      </div>
      <div className="col-body">
        {!data && !error && Array.from({ length: 8 }).map((_, i) => <div key={i} className="skel" style={{ height: 70, margin: 10 }} />)}
        {error && !data && <div className="empty">{error}</div>}
        {data && filtered.length === 0 && <div className="empty">Aucun token ne correspond.</div>}
        {filtered.map((t) => <TokenCard key={t.address} t={t} fresh={fresh.has(t.address)} />)}
      </div>
    </section>
  );
}

export default function Pulse() {
  useTick(5000);
  return (
    <div className="wide">
      <div className="pulse-head">
        <div>
          <h1>Pulse</h1>
          <div className="dim" style={{ marginTop: 6 }}>Tous les lancements Montra sur Elysium, en direct. Survole une colonne pour la mettre en pause.</div>
        </div>
      </div>
      <div className="pulse">
        {COLUMNS.map((c) => <Column key={c.id} col={c} />)}
      </div>
    </div>
  );
}
