// Clawdsium — reads the coins listed on montramarkets.xyz (Elysium) so the agents can react to pumps.
// GET /api/montra → { ok, at, tokens:[{sym,name,ca,pair,mc,ch,vol,hold,age}] }
// Montra has no documented public list endpoint, so this reads its explore page (server-rendered) and parses the rows.

const SRC = process.env.MONTRA_URL || 'https://montramarkets.xyz/';

const num = s => {
  if (!s) return null;
  const m = String(s).replace(/,/g, '').match(/([-−+]?)\$?([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  const v = parseFloat(m[2]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[3] || '').toUpperCase()] || 1);
  return m[1] === '−' || m[1] === '-' ? -v : v;
};
const hours = s => {
  const m = String(s).match(/(\d+)\s*([mhdw])\s*ago/);
  if (!m) return null;
  return +m[1] * ({ m: 1 / 60, h: 1, d: 24, w: 168 }[m[2]]);
};
const decode = s => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");

export function parse(html) {
  html = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const parts = html.split(/(?=<a[^>]*href="\/token\/0x[0-9a-fA-F]{40})/);
  const out = new Map();
  for (const p of parts.slice(1)) {
    const ca = p.match(/href="\/token\/(0x[0-9a-fA-F]{40})/)[1].toLowerCase();
    const toks = decode(p.slice(0, 6000).replace(/<[^>]+>/g, '|')).split('|').map(x => x.trim()).filter(Boolean);
    const i = toks.indexOf('Paired with');
    if (i < 0) continue; // trending cards carry too little data
    const t = toks.slice(i);
    const pair = t[1], name = t[2], sym = t[3];
    const ageTok = t.find(x => /\d+\s*[mhdw]\s*ago/.test(x));
    const dollars = t.filter(x => /^\$[\d.,]+[KMB]?$/.test(x));
    const chTok = t.find(x => /^[+−-][\d.]+%$/.test(x));
    const after = t.slice(t.indexOf(dollars[1] || dollars[0]) + 1);
    const holdTok = after.find(x => /^[\d,]+$/.test(x));
    const route = t.find(x => /^(pays holders|pays its creator|pays a wallet|split fees)$/.test(x)) || null;
    const img = (p.slice(0, 6000).match(/src="(https:\/\/api\.montramarkets\.xyz\/metadata\/[^"]+)"/) || [])[1] || null;
    if (!out.has(ca) && name && sym) out.set(ca, {
      ca, sym, name, pair,
      mc: num(dollars[0]), vol: num(dollars[1]), ch: chTok ? num(chTok) : null,
      hold: holdTok ? +holdTok.replace(/,/g, '') : null, age: hours(ageTok), route, img,
    });
  }
  return [...out.values()];
}

export default async function handler(req, res) {
  try {
    const r = await fetch(SRC, { headers: { 'User-Agent': 'Mozilla/5.0 (Clawdsium agents)', Accept: 'text/html' } });
    if (!r.ok) return res.status(502).json({ ok: false, error: 'montra ' + r.status });
    const tokens = parse(await r.text());
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
    return res.status(200).json({ ok: tokens.length > 0, at: Date.now(), tokens });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'failed' });
  }
}
