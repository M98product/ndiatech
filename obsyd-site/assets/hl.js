/* Obsyd — Hyperliquid public data helpers (no API key needed) */
window.HL = (() => {
  const INFO = 'https://api.hyperliquid.xyz/info';
  const WS_URL = 'wss://api.hyperliquid.xyz/ws';
  const DEXES = ['', 'xyz']; // '' = main crypto perps, 'xyz' = stocks / indices / commodities (HIP-3)

  const post = (body) =>
    fetch(INFO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });

  const xyzGroup = (n) => {
    const s = n.replace('xyz:', '');
    if (/^(GOLD|SILVER|CL|BRENTOIL|COPPER|NATGAS|PLATINUM|PALLADIUM|ALUMINIUM|URANIUM|WHEAT|CORN)$/.test(s)) return 'Commodities';
    if (/^(XYZ100|SP500|JP225|KR200|SOXL|SOXS|EWY|EWZ|KORU|DJI|NDX|HSI|DAX)$/.test(s)) return 'Indices';
    if (/^(EUR|JPY|GBP|CHF|CNH|AUD|CAD|MXN)$/.test(s)) return 'FX';
    return 'Stocks';
  };

  async function loadMarkets() {
    const res = await Promise.all(DEXES.map((d) => post(d ? { type: 'metaAndAssetCtxs', dex: d } : { type: 'metaAndAssetCtxs' }).catch(() => null)));
    const out = [];
    res.forEach((r, i) => {
      if (!r) return;
      const [meta, ctxs] = r;
      meta.universe.forEach((u, k) => {
        if (u.isDelisted) return;
        const c = ctxs[k] || {};
        const mark = +c.markPx || +c.midPx || 0;
        const prev = +c.prevDayPx || mark;
        out.push({
          coin: u.name,
          sym: u.name.replace(/^xyz:/, ''),
          dex: DEXES[i],
          group: DEXES[i] ? xyzGroup(u.name) : 'Crypto',
          szDec: u.szDecimals,
          maxLev: u.maxLeverage,
          mark,
          oracle: +c.oraclePx || mark,
          prev,
          chg: prev ? (mark - prev) / prev : 0,
          vol: +c.dayNtlVlm || 0,
          oi: (+c.openInterest || 0) * mark,
          funding: +c.funding || 0,
        });
      });
    });
    return out;
  }

  const loadMids = () => Promise.all(DEXES.map((d) => post(d ? { type: 'allMids', dex: d } : { type: 'allMids' }).catch(() => ({}))))
    .then((a) => Object.assign({}, ...a));

  const IV = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 86400e3 };
  const candles = (coin, interval, n = 600) => {
    const end = Date.now();
    return post({ type: 'candleSnapshot', req: { coin, interval, startTime: end - IV[interval] * n, endTime: end } });
  };

  /* Small reconnecting websocket with resubscribe */
  function socket() {
    let ws, subs = new Map(), handlers = new Set(), timer;
    const open = () => {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => { subs.forEach((s) => ws.send(JSON.stringify({ method: 'subscribe', subscription: s }))); clearInterval(timer); timer = setInterval(() => ws.readyState === 1 && ws.send('{"method":"ping"}'), 30e3); };
      ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } handlers.forEach((h) => h(m)); };
      ws.onclose = () => { clearInterval(timer); setTimeout(open, 1500); };
    };
    open();
    return {
      on: (h) => handlers.add(h),
      sub(key, s) { subs.set(key, s); if (ws.readyState === 1) ws.send(JSON.stringify({ method: 'subscribe', subscription: s })); },
      unsub(key) { const s = subs.get(key); if (!s) return; subs.delete(key); if (ws.readyState === 1) ws.send(JSON.stringify({ method: 'unsubscribe', subscription: s })); },
    };
  }

  /* Formatting — Hyperliquid style: 5 significant figures, max (6 - szDecimals) decimals */
  const pxDec = (p, szDec = 2) => (!p ? 2 : Math.max(0, Math.min(6 - szDec, 4 - Math.floor(Math.log10(Math.abs(p))))));
  const fmtPx = (p, szDec) => (p == null || !isFinite(p) ? '—' : (+p).toLocaleString('en-US', { minimumFractionDigits: pxDec(p, szDec), maximumFractionDigits: pxDec(p, szDec) }));
  const fmtUsd = (v, d = 2) => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtBig = (v) => { const a = Math.abs(v); return '$' + (a >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0)); };
  const fmtPct = (v, d = 2) => (v > 0 ? '+' : '') + (v * 100).toFixed(d) + '%';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (m) => `<span class="coin-ic"><img src="https://app.hyperliquid.xyz/coins/${esc(m.coin)}.svg" alt="" loading="lazy" onerror="this.remove()"><b>${esc(m.sym.slice(0, 1))}</b></span>`;

  return { post, loadMarkets, loadMids, candles, socket, fmtPx, fmtUsd, fmtBig, fmtPct, pxDec, esc, icon, IV };
})();
