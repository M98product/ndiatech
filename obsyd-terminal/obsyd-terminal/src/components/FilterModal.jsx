import { useState } from "react";
import { FILTER_FIELDS } from "../lib/enrich.js";

const GROUPS = ["Token", "Marché", "Dev"];

export default function FilterModal({ title, value, onApply, onClose }) {
  const [f, setF] = useState({ ...value });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value.replace(/[^0-9.]/g, "") });
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 520 }}>
        <button className="modal-x" onClick={onClose} aria-label="Fermer">×</button>
        <h3>Filtres</h3>
        <p className="muted" style={{ marginTop: 0 }}>{title}. Laisse vide pour ne pas filtrer.</p>
        {GROUPS.map((g) => (
          <div key={g} style={{ marginTop: 14 }}>
            <div className="dim" style={{ fontSize: 12, marginBottom: 8 }}>{g}</div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "4px 12px" }}>
              {FILTER_FIELDS.filter((x) => x.group === g).map((x) => (
                <div className="field" key={x.key} style={{ marginBottom: 8 }}>
                  <label>{x.label}</label>
                  <div className="input-row">
                    <input inputMode="decimal" style={{ fontSize: 14, padding: "8px 10px" }} value={f[x.key] ?? ""} onChange={set(x.key)} placeholder="—" />
                    {x.unit && <span className="unit">{x.unit}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        <p className="dim" style={{ fontSize: 11 }}>
          Les filtres « Dev » et « Liquidité » demandent une lecture en plus par token : les tokens apparaissent dès que leurs données sont vérifiées.
          La liquidité est estimée par la valeur des tokens encore dans le pool.
        </p>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button className="btn" style={{ flex: 1 }} onClick={() => setF({})}>Tout effacer</button>
          <button className="btn btn-metal" style={{ flex: 2 }} onClick={() => { onApply(f); onClose(); }}>Appliquer</button>
        </div>
      </div>
    </div>
  );
}
