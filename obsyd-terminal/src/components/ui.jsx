import { useState } from "react";
import { Link } from "react-router-dom";
import { ipfs, short } from "../lib/format.js";
import { useToasts, dismiss } from "../lib/tx.js";
import { txUrl } from "../config.js";

export function Lock({ size = 20, color = "currentColor" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 10V7.5a5 5 0 0 1 10 0V10" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <rect x="4" y="10" width="16" height="11.5" rx="2.2" fill={color} />
      <circle cx="12" cy="15.2" r="1.7" fill="#050506" />
      <rect x="11.15" y="15.6" width="1.7" height="3.4" rx=".85" fill="#050506" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link to="/" className="brand">
      <Lock size={22} color="var(--accent)" />
      <span>obsyd</span>
    </Link>
  );
}

/** Image de token, avec initiales en repli (comme sur l'original). */
export function TokenImg({ token, size = 32 }) {
  // 0 = lien direct, 1 = via le relais /api/montra, 2 = initiales
  const [step, setStep] = useState(0);
  const direct = ipfs(token?.meta?.image);
  const src = step === 0 ? direct : `/api/montra?img=${encodeURIComponent(direct)}`;
  const err = step >= 2;
  const style = { width: size, height: size, flex: "none", border: "1px solid var(--line-2)", background: "var(--bg-3)", objectFit: "cover" };
  if (!src || err) {
    const initials = (token?.symbol || "?").slice(0, 2);
    return (
      <div
        style={{
          ...style, display: "grid", placeItems: "center",
          background: "linear-gradient(140deg,#3a3d3c,#161717)",
          fontFamily: "var(--font-display)", fontSize: typeof size === "number" ? size * 0.5 : 64, color: "#ddd",
          ...(typeof size === "string" ? { aspectRatio: "1", height: "100%" } : {}),
        }}
      >
        {initials.charAt(0).toUpperCase() + initials.slice(1).toLowerCase()}
      </div>
    );
  }
  return <img key={src} src={src} alt="" style={style} onError={() => setStep((x) => x + 1)} loading="lazy" referrerPolicy="no-referrer" />;
}

export function Sparkline({ data, width = 64, height = 22 }) {
  if (!data || data.length < 2) return <svg width={width} height={height} />;
  const min = Math.min(...data), max = Math.max(...data);
  const r = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * width},${height - ((v - min) / r) * (height - 2) - 1}`).join(" ");
  const up = data[data.length - 1] >= data[0];
  return (
    <svg width={width} height={height}>
      <polyline points={pts} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeOpacity=".8" strokeWidth="1.2" />
    </svg>
  );
}

export function Addr({ a }) {
  return <span className="mono" title={a}>{short(a)}</span>;
}

export function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
          {t.kind === "pending" && <span className="spin" style={{ marginRight: 8 }} />}
          {t.text}
          {t.hash && txUrl(t.hash) && (
            <div style={{ marginTop: 4 }}>
              <a href={txUrl(t.hash)} target="_blank" rel="noreferrer">Voir la transaction</a>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function Copy({ text, children }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className="btn btn-sm"
      onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1200); }}
    >
      {ok ? "Copié" : children || "Copier"}
    </button>
  );
}

export const Arrow = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6.5 2.5 10 6l-3.5 3.5" stroke="currentColor" strokeWidth="1.4" /></svg>
);
