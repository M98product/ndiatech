/* Obsyd — demo perps trading engine on live Hyperliquid data */
{
  const $ = (id) => document.getElementById(id);
  const { fmtPx, fmtUsd, fmtBig, fmtPct, esc, icon } = HL;
  const TAKER = 0.00045;
  const START = 10000;
  const KEY = 'obsyd-demo-v1';

  /* ---------- account state (browser only) ---------- */
  const fresh = () => ({ bal: START, pos: [], ord: [], hist: [], fees: false, id: 1 });
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { S = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

  /* ---------- market state ---------- */
  let markets = [], mk = {}, px = {};
  let active = decodeURIComponent(location.hash.slice(1)) || 'BTC';
  let tf = (() => { try { return localStorage.getItem('obsyd-tf') || '15m'; } catch { return '15m'; } })();
  const T = { side: 'long', type: 'market', lev: 20 };
  const priceOf = (c) => px[c] || (mk[c] && mk[c].mark) || 0;
  const dir = (p) => (p.side === 'long' ? 1 : -1);
  const pnlOf = (p, at = priceOf(p.coin)) => dir(p) * (at - p.entry) * p.size;
  const mmr = (lev) => Math.min(0.005, 0.5 / lev);
  const liqOf = (side, entry, lev) => { const m = 1 / lev - mmr(lev); return side === 'long' ? entry * (1 - m) : entry * (1 + m); };
  const szDec = (c) => (mk[c] ? mk[c].szDec : 3);
  const fp = (v, c = active) => fmtPx(v, szDec(c));
  const num = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : NaN; };

  /* ---------- toast + modal ---------- */
  const toast = (msg, bad) => {
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    $('toasts').appendChild(t); setTimeout(() => t.remove(), 4200);
  };
  const modal = (html, bind) => { $('modal-body').innerHTML = html; $('modal').classList.add('open'); bind && bind($('modal-body')); };
  const closeModal = () => $('modal').classList.remove('open');
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal') || e.target.dataset.close != null) closeModal(); });

  /* ---------- chart (TradingView Lightweight Charts) ---------- */
  const chartEl = $('chart');
  const chart = LightweightCharts.createChart(chartEl, {
    autoSize: true,
    layout: { background: { type: 'solid', color: '#08080a' }, textColor: '#8e8e9a', fontFamily: 'IBM Plex Mono, monospace', fontSize: 11 },
    grid: { vertLines: { color: '#131318' }, horzLines: { color: '#131318' } },
    rightPriceScale: { borderColor: '#1d1d24' },
    timeScale: { borderColor: '#1d1d24', timeVisible: true, secondsVisible: false, rightOffset: 6 },
    crosshair: { mode: 0, vertLine: { color: '#45454f', labelBackgroundColor: '#2a2a33' }, horzLine: { color: '#45454f', labelBackgroundColor: '#2a2a33' } },
  });
  const candles = chart.addCandlestickSeries({ upColor: '#5aafc2', downColor: '#ff5c6c', wickUpColor: '#5aafc2', wickDownColor: '#ff5c6c', borderVisible: false });
  const vols = chart.addHistogramSeries({ priceScaleId: 'v', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
  chart.priceScale('v').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  const bar = (c) => ({ time: c.t / 1000, open: +c.o, high: +c.h, low: +c.l, close: +c.c });
  const vbar = (c) => ({ time: c.t / 1000, value: +c.v, color: +c.c >= +c.o ? 'rgba(90,175,194,.35)' : 'rgba(255,92,108,.35)' });
  chart.subscribeCrosshairMove((p) => {
    const d = p && p.seriesData && p.seriesData.get(candles);
    $('legend').textContent = d ? `O ${fp(d.open)}  H ${fp(d.high)}  L ${fp(d.low)}  C ${fp(d.close)}` : `${mk[active] ? mk[active].sym : ''} · ${tf}`;
  });
  let lines = [];
  const drawLines = () => {
    lines.forEach((l) => candles.removePriceLine(l)); lines = [];
    const add = (price, color, title, style = 2) => price && lines.push(candles.createPriceLine({ price, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true }));
    S.pos.filter((p) => p.coin === active).forEach((p) => {
      add(p.entry, '#a9d8e0', `${p.side.toUpperCase()} ${p.lev}x`, 0);
      add(p.liq, '#ff5c6c', 'LIQ');
      add(p.tp, '#5aafc2', 'TP'); add(p.sl, '#f5b942', 'SL');
    });
    S.ord.filter((o) => o.coin === active).forEach((o) => add(o.px, '#8e8e9a', `LIMIT ${o.side.toUpperCase()}`));
  };
  let loadSeq = 0;
  async function loadChart() {
    const seq = ++loadSeq;
    document.querySelectorAll('#tfs [data-tf]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tf === tf));
    try {
      const data = await HL.candles(active, tf, 700);
      if (seq !== loadSeq) return;
      const d = HL.pxDec(data.length ? +data[data.length - 1].c : priceOf(active), szDec(active));
      candles.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: 1 / 10 ** d } });
      candles.setData(data.map(bar)); vols.setData(data.map(vbar));
      chart.timeScale().scrollToRealTime();
      $('legend').textContent = `${mk[active] ? mk[active].sym : active} · ${tf}`;
    } catch { toast('Could not load candles. Retrying…', true); setTimeout(loadChart, 3000); }
    drawLines();
  }

  /* ---------- websocket: candles, book, trades for the active market ---------- */
  const ws = HL.socket();
  let tape = [];
  ws.on((m) => {
    if (m.channel === 'candle' && m.data.s === active && m.data.i === tf) {
      candles.update(bar(m.data)); vols.update(vbar(m.data));
    } else if (m.channel === 'l2Book' && m.data.coin === active) {
      drawBook(m.data.levels);
    } else if (m.channel === 'trades' && m.data.length && m.data[0].coin === active) {
      tape = m.data.slice().reverse().concat(tape).slice(0, 40);
      onPrice(active, +m.data[m.data.length - 1].px);
      drawTape();
    }
  });
  const subscribe = () => {
    ws.sub('candle', { type: 'candle', coin: active, interval: tf });
    ws.sub('book', { type: 'l2Book', coin: active });
    ws.sub('trades', { type: 'trades', coin: active });
  };
  const unsubscribe = () => ['candle', 'book', 'trades'].forEach((k) => ws.unsub(k));

  function drawBook(levels) {
    const [bids, asks] = levels; const N = 11;
    const side = (rows, cls) => { let cum = 0; return rows.slice(0, N).map((l) => { cum += +l.sz; return { px: +l.px, sz: +l.sz, cum, cls }; }); };
    const a = side(asks, 'ask'), b = side(bids, 'bid');
    const max = Math.max(a.length ? a[a.length - 1].cum : 0, b.length ? b[b.length - 1].cum : 0) || 1;
    const row = (r) => `<div class="book-row ${r.cls}" data-px="${r.px}"><i style="width:${(r.cum / max) * 100}%"></i><span class="${r.cls === 'ask' ? 'down' : 'up'}">${fp(r.px)}</span><span>${r.sz.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span><span>${r.cum.toLocaleString('en-US', { maximumFractionDigits: 2 })}</span></div>`;
    $('asks').innerHTML = a.slice().reverse().map(row).join('');
    $('bids').innerHTML = b.map(row).join('');
    if (a.length && b.length) {
      const mid = (a[0].px + b[0].px) / 2;
      $('b-mid').textContent = fp(mid);
      $('b-spr').textContent = 'Spread ' + ((a[0].px - b[0].px) / mid * 100).toFixed(3) + '%';
    }
  }
  function drawTape() {
    $('trade-rows').innerHTML = tape.map((t) => `<div class="trade-row"><span class="${t.side === 'B' ? 'up' : 'down'}">${fp(+t.px)}</span><span>${(+t.sz).toLocaleString('en-US', { maximumFractionDigits: 4 })}</span><span class="muted">${new Date(t.time).toLocaleTimeString('en-GB')}</span></div>`).join('');
  }
  ['asks', 'bids'].forEach((id) => $(id).addEventListener('click', (e) => {
    const r = e.target.closest('.book-row'); if (!r) return;
    setType('limit'); $('i-px').value = fp(+r.dataset.px).replace(/,/g, ''); calc();
  }));
  document.querySelectorAll('[data-bt]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-bt]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('book').hidden = b.dataset.bt !== 'book'; $('trades').hidden = b.dataset.bt !== 'trades';
  }));

  /* ---------- engine: fills, TP/SL, liquidations ---------- */
  function openPos(coin, side, entry, lev, margin, tp, sl, feePaid) {
    const p = { id: S.id++, coin, side, entry, lev, margin, size: (margin * lev) / entry, liq: liqOf(side, entry, lev), tp: tp || null, sl: sl || null, fee: feePaid || 0, t: Date.now() };
    S.pos.push(p); return p;
  }
  function closePos(p, at, reason, frac = 1) {
    const size = p.size * frac, margin = p.margin * frac;
    const liquidated = reason === 'Liquidated';
    const pnl = liquidated ? -margin : dir(p) * (at - p.entry) * size;
    const fee = S.fees && !liquidated ? at * size * TAKER : 0;
    S.bal += liquidated ? 0 : Math.max(0, margin + pnl - fee);
    S.hist.unshift({ coin: p.coin, side: p.side, lev: p.lev, entry: p.entry, exit: at, size, pnl: pnl - fee - (p.fee || 0) * frac, reason, t: Date.now() });
    S.hist = S.hist.slice(0, 200);
    if (frac >= 1) S.pos = S.pos.filter((x) => x !== p);
    else { p.size -= size; p.margin -= margin; p.fee = (p.fee || 0) * (1 - frac); }
    const m = mk[p.coin] ? mk[p.coin].sym : p.coin;
    toast(`${reason}: ${p.side} ${m} ${p.lev}x · PnL ${fmtUsd(pnl - fee)}`, pnl < 0);
  }
  function onPrice(coin, price) {
    if (!price) return;
    px[coin] = price;
    let changed = false;
    for (const p of S.pos.slice()) {
      if (p.coin !== coin) continue;
      const L = p.side === 'long';
      if (L ? price <= p.liq : price >= p.liq) { closePos(p, p.liq, 'Liquidated'); changed = true; }
      else if (p.tp && (L ? price >= p.tp : price <= p.tp)) { closePos(p, p.tp, 'Take profit'); changed = true; }
      else if (p.sl && (L ? price <= p.sl : price >= p.sl)) { closePos(p, p.sl, 'Stop loss'); changed = true; }
    }
    for (const o of S.ord.slice()) {
      if (o.coin !== coin) continue;
      if (o.side === 'long' ? price <= o.px : price >= o.px) {
        S.ord = S.ord.filter((x) => x !== o);
        openPos(o.coin, o.side, o.px, o.lev, o.margin, o.tp, o.sl, o.fee);
        toast(`Limit filled: ${o.side} ${mk[o.coin] ? mk[o.coin].sym : o.coin} at ${fp(o.px, o.coin)}`);
        changed = true;
      }
    }
    if (changed) { save(); drawLines(); }
    schedule();
  }

  /* ---------- rendering (throttled) ---------- */
  let pending = false, tab = 'pos';
  const schedule = () => { if (!pending) { pending = true; setTimeout(() => { pending = false; render(); }, 250); } };
  function render() {
    const m = mk[active];
    const mark = priceOf(active);
    if (m) {
      const chg = m.prev ? (mark - m.prev) / m.prev : 0;
      $('s-mark').textContent = fp(mark); $('s-mark').className = 'num ' + (chg >= 0 ? 'up' : 'down');
      $('s-chg').textContent = fmtPct(chg); $('s-chg').className = 'num ' + (chg >= 0 ? 'up' : 'down');
      $('s-orc').textContent = fp(m.oracle); $('s-vol').textContent = fmtBig(m.vol); $('s-oi').textContent = fmtBig(m.oi);
      $('s-fund').textContent = (m.funding * 100).toFixed(4) + '%'; $('s-fund').className = 'num ' + (m.funding >= 0 ? 'up' : 'down');
      document.title = `${fp(mark)} ${m.sym} · Obsyd`;
    }
    // account
    const upnl = S.pos.reduce((a, p) => a + pnlOf(p), 0);
    const locked = S.pos.reduce((a, p) => a + p.margin, 0) + S.ord.reduce((a, o) => a + o.margin + (o.fee || 0), 0);
    $('a-eq').textContent = fmtUsd(S.bal + locked + upnl);
    $('a-av').textContent = fmtUsd(S.bal); $('t-av').textContent = fmtUsd(S.bal);
    $('a-pnl').textContent = fmtUsd(upnl); $('a-pnl').className = 'num ' + (upnl >= 0 ? 'up' : 'down');
    $('n-pos').textContent = S.pos.length; $('n-ord').textContent = S.ord.length;
    $('close-all').hidden = tab === 'hist' || (tab === 'pos' ? !S.pos.length : !S.ord.length);
    $('close-all').textContent = tab === 'ord' ? 'Cancel all' : 'Close all';
    drawTable(); calc();
  }
  const sideTag = (s, lev) => `<span class="side-tag ${s}">${s === 'long' ? 'LONG' : 'SHORT'}${lev ? ' ' + lev + 'x' : ''}</span>`;
  const mName = (c) => esc(mk[c] ? mk[c].sym : c);
  function drawTable() {
    let h = '';
    if (tab === 'pos') {
      if (!S.pos.length) h = '<div class="empty">No open positions. Pick a side, set your leverage and place your first demo trade.</div>';
      else h = `<table class="tbl"><thead><tr><th>Market</th><th>Size</th><th>Value</th><th>Entry</th><th>Mark</th><th>Liq. price</th><th>Margin</th><th>PnL (ROE)</th><th>TP / SL</th><th></th></tr></thead><tbody>${S.pos.map((p) => {
        const mark = priceOf(p.coin), pnl = pnlOf(p, mark), roe = pnl / p.margin;
        return `<tr><td class="c-name"><a href="#${esc(p.coin)}">${mName(p.coin)}</a>${sideTag(p.side, p.lev)}</td>
          <td>${p.size.toLocaleString('en-US', { maximumFractionDigits: 5 })}</td><td>${fmtUsd(p.size * mark)}</td>
          <td>${fp(p.entry, p.coin)}</td><td>${fp(mark, p.coin)}</td><td class="down">${fp(p.liq, p.coin)}</td><td>${fmtUsd(p.margin)}</td>
          <td class="${pnl >= 0 ? 'up' : 'down'}">${fmtUsd(pnl)} (${fmtPct(roe)})</td>
          <td>${p.tp ? fp(p.tp, p.coin) : '—'} / ${p.sl ? fp(p.sl, p.coin) : '—'}</td>
          <td><button type="button" data-a="tpsl" data-id="${p.id}">TP/SL</button><button type="button" data-a="half" data-id="${p.id}">50%</button><button type="button" data-a="close" data-id="${p.id}">Close</button></td></tr>`;
      }).join('')}</tbody></table>`;
    } else if (tab === 'ord') {
      if (!S.ord.length) h = '<div class="empty">No open limit orders.</div>';
      else h = `<table class="tbl"><thead><tr><th>Market</th><th>Type</th><th>Price</th><th>Size</th><th>Margin</th><th>TP / SL</th><th>Placed</th><th></th></tr></thead><tbody>${S.ord.map((o) => `<tr>
        <td class="c-name">${mName(o.coin)}${sideTag(o.side, o.lev)}</td><td>Limit</td><td>${fp(o.px, o.coin)}</td>
        <td>${((o.margin * o.lev) / o.px).toLocaleString('en-US', { maximumFractionDigits: 5 })}</td><td>${fmtUsd(o.margin)}</td>
        <td>${o.tp ? fp(o.tp, o.coin) : '—'} / ${o.sl ? fp(o.sl, o.coin) : '—'}</td><td class="muted">${new Date(o.t).toLocaleTimeString('en-GB')}</td>
        <td><button type="button" data-a="cancel" data-id="${o.id}">Cancel</button></td></tr>`).join('')}</tbody></table>`;
    } else {
      if (!S.hist.length) h = '<div class="empty">Closed trades will show here.</div>';
      else h = `<table class="tbl"><thead><tr><th>Market</th><th>Entry</th><th>Exit</th><th>Size</th><th>Realized PnL</th><th>Reason</th><th>Time</th></tr></thead><tbody>${S.hist.map((x) => `<tr>
        <td class="c-name">${mName(x.coin)}${sideTag(x.side, x.lev)}</td><td>${fp(x.entry, x.coin)}</td><td>${fp(x.exit, x.coin)}</td>
        <td>${x.size.toLocaleString('en-US', { maximumFractionDigits: 5 })}</td><td class="${x.pnl >= 0 ? 'up' : 'down'}">${fmtUsd(x.pnl)}</td>
        <td>${esc(x.reason)}</td><td class="muted">${new Date(x.t).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td></tr>`).join('')}</tbody></table>`;
    }
    $('tbl').innerHTML = h;
  }
  $('tbl').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const id = +b.dataset.id, a = b.dataset.a;
    if (a === 'cancel') { const o = S.ord.find((x) => x.id === id); if (o) { S.bal += o.margin + (o.fee || 0); S.ord = S.ord.filter((x) => x !== o); toast('Order cancelled'); } }
    const p = S.pos.find((x) => x.id === id);
    if (p && (a === 'close' || a === 'half')) closePos(p, priceOf(p.coin), 'Closed', a === 'half' ? 0.5 : 1);
    if (p && a === 'tpsl') return editTpSl(p);
    save(); drawLines(); render();
  });
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab; document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', x === b)); render();
  }));
  $('close-all').addEventListener('click', () => {
    if (tab === 'pos') S.pos.slice().forEach((p) => closePos(p, priceOf(p.coin), 'Closed'));
    else { S.ord.forEach((o) => (S.bal += o.margin + (o.fee || 0))); S.ord = []; toast('All orders cancelled'); }
    save(); drawLines(); render();
  });
  function editTpSl(p) {
    modal(`<h3>TP / SL · ${mName(p.coin)}</h3>
      <p class="note">${p.side.toUpperCase()} ${p.lev}x from ${fp(p.entry, p.coin)} · liquidation ${fp(p.liq, p.coin)}</p>
      <div class="field"><label for="m-tp">Take profit price</label><div class="inp"><input id="m-tp" inputmode="decimal" value="${p.tp || ''}"></div></div>
      <div class="field"><label for="m-sl">Stop loss price</label><div class="inp"><input id="m-sl" inputmode="decimal" value="${p.sl || ''}"></div></div>
      <p class="warn" id="m-warn" hidden></p>
      <div class="acts"><button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="m-ok">Save</button></div>`, (el) => {
      el.querySelector('#m-ok').addEventListener('click', () => {
        const tp = num(el.querySelector('#m-tp').value), sl = num(el.querySelector('#m-sl').value);
        const err = tpslError(p.side, priceOf(p.coin), tp, sl);
        if (err) { const w = el.querySelector('#m-warn'); w.textContent = err; w.hidden = false; return; }
        p.tp = isNaN(tp) ? null : tp; p.sl = isNaN(sl) ? null : sl; save(); drawLines(); render(); closeModal(); toast('TP/SL updated');
      });
    });
  }
  const tpslError = (side, ref, tp, sl) => {
    const L = side === 'long';
    if (!isNaN(tp) && (L ? tp <= ref : tp >= ref)) return `Take profit must be ${L ? 'above' : 'below'} ${fp(ref)}.`;
    if (!isNaN(sl) && (L ? sl >= ref : sl <= ref)) return `Stop loss must be ${L ? 'below' : 'above'} ${fp(ref)}.`;
    return '';
  };

  /* ---------- order ticket ---------- */
  const levToSlider = (l) => Math.round((Math.log10(l) / 3) * 1000);
  const sliderToLev = (v) => Math.max(1, Math.min(1000, Math.round(10 ** ((v / 1000) * 3))));
  function setLev(l) { T.lev = l; $('i-lev').value = levToSlider(l); $('lev-out').textContent = l; calc(); }
  $('i-lev').addEventListener('input', (e) => { T.lev = sliderToLev(+e.target.value); $('lev-out').textContent = T.lev; calc(); });
  $('levs').addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (b) setLev(+b.dataset.l); });
  $('pct').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const feeMult = S.fees ? 1 + T.lev * TAKER : 1;
    $('i-margin').value = Math.floor((S.bal * +b.dataset.p / feeMult) * 100) / 100; calc();
  });
  const setSide = (s) => { T.side = s; document.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.side === s)); calc(); };
  const setType = (t) => { T.type = t; document.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.type === t)); $('f-px').hidden = t !== 'limit'; if (t === 'limit' && !$('i-px').value) $('i-px').value = fp(priceOf(active)).replace(/,/g, ''); calc(); };
  document.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => setSide(b.dataset.side)));
  document.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => setType(b.dataset.type)));
  const useMid = () => { $('i-px').value = fp(priceOf(active)).replace(/,/g, ''); calc(); };
  $('use-mid').addEventListener('click', useMid);
  $('use-mid').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); useMid(); } });
  ['i-margin', 'i-px', 'i-tp', 'i-sl'].forEach((id) => $(id).addEventListener('input', calc));
  $('i-fees').checked = !!S.fees;
  $('i-fees').addEventListener('change', (e) => { S.fees = e.target.checked; save(); calc(); });

  function quote() {
    const margin = num($('i-margin').value);
    const entry = T.type === 'limit' ? num($('i-px').value) : priceOf(active);
    const tp = num($('i-tp').value), sl = num($('i-sl').value);
    const notional = margin * T.lev;
    const fee = S.fees ? notional * TAKER : 0;
    let err = '';
    if (!(entry > 0)) err = T.type === 'limit' ? 'Enter a limit price.' : 'Waiting for price…';
    else if (!(margin > 0)) err = 'Enter a margin amount.';
    else if (margin + fee > S.bal + 1e-9) err = `Not enough demo balance (${fmtUsd(S.bal)} available).`;
    else err = tpslError(T.side, entry, tp, sl);
    return { margin, entry, tp, sl, notional, fee, err, liq: entry > 0 ? liqOf(T.side, entry, T.lev) : NaN };
  }
  function calc() {
    const m = mk[active]; const q = quote();
    const sym = m ? m.sym : active;
    $('o-size').textContent = q.entry > 0 && q.margin > 0 ? `${(q.notional / q.entry).toLocaleString('en-US', { maximumFractionDigits: 5 })} ${sym}` : '—';
    $('o-val').textContent = q.margin > 0 ? fmtUsd(q.notional) : '—';
    $('o-entry').textContent = q.entry > 0 ? fp(q.entry) : '—';
    $('o-liq').textContent = q.entry > 0 ? fp(q.liq) + ` (${T.side === 'long' ? '-' : '+'}${((1 / T.lev - mmr(T.lev)) * 100).toFixed(T.lev >= 100 ? 3 : 2)}%)` : '—';
    $('o-fee').textContent = S.fees ? (q.margin > 0 ? fmtUsd(q.fee) : '$0.00') : 'Off';
    const showErr = q.err && ($('i-margin').value || T.type === 'limit' || $('i-tp').value || $('i-sl').value);
    $('o-warn').textContent = q.err; $('o-warn').hidden = !showErr;
    $('lev-note').textContent = m && T.lev > m.maxLev ? `Above Hyperliquid max (${m.maxLev}x): demo only` : '';
    $('lev-note').className = 'warn';
    document.querySelectorAll('#levs [data-l]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.l === T.lev));
    const btn = $('place');
    btn.className = 'place ' + T.side;
    btn.textContent = `${T.type === 'limit' ? 'Limit ' : ''}${T.side === 'long' ? 'Long' : 'Short'} ${sym} ${T.lev}x`;
    btn.disabled = !!q.err;
  }
  $('ticket').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = quote(); if (q.err) return;
    const tp = isNaN(q.tp) ? null : q.tp, sl = isNaN(q.sl) ? null : q.sl;
    S.bal -= q.margin + q.fee;
    if (T.type === 'market') {
      openPos(active, T.side, q.entry, T.lev, q.margin, tp, sl, q.fee);
      toast(`Opened ${T.side} ${mk[active].sym} ${T.lev}x at ${fp(q.entry)}`);
    } else {
      S.ord.push({ id: S.id++, coin: active, side: T.side, px: q.entry, lev: T.lev, margin: q.margin, tp, sl, fee: q.fee, t: Date.now() });
      toast(`Limit ${T.side} placed at ${fp(q.entry)}`);
    }
    $('i-tp').value = ''; $('i-sl').value = '';
    save(); drawLines(); onPrice(active, priceOf(active)); render();
  });

  /* ---------- account buttons ---------- */
  $('b-add').addEventListener('click', () => { S.bal += 10000; save(); render(); toast('Added $10,000 demo funds'); });
  $('b-reset').addEventListener('click', () => modal(`<h3>Reset demo account?</h3><p class="note">Closes every position, cancels orders, clears history and sets your balance back to ${fmtUsd(START)}.</p>
    <div class="acts"><button class="btn" type="button" data-close>Keep account</button><button class="btn primary" type="button" id="m-reset">Reset</button></div>`, (el) => {
    el.querySelector('#m-reset').addEventListener('click', () => { const f = S.fees; S = fresh(); S.fees = f; save(); drawLines(); render(); closeModal(); toast('Demo account reset'); });
  }));

  /* ---------- market picker ---------- */
  let pg = 'All', pq = '';
  const GROUPS = ['All', 'Crypto', 'Stocks', 'Indices', 'Commodities', 'FX'];
  $('p-g').innerHTML = GROUPS.map((g) => `<button class="seg" type="button" data-g="${g}" aria-pressed="${g === pg}">${g}</button>`).join('');
  const plist = () => markets.filter((m) => (pg === 'All' || m.group === pg) && (!pq || m.sym.toLowerCase().includes(pq))).sort((a, b) => b.vol - a.vol).slice(0, 150);
  function drawPicker() {
    const list = plist();
    $('p-list').innerHTML = list.length ? list.map((m) => {
      const p = priceOf(m.coin), chg = m.prev ? (p - m.prev) / m.prev : 0;
      return `<button class="prow${m.coin === active ? ' on' : ''}" type="button" data-c="${esc(m.coin)}"><span class="n">${icon(m)}${esc(m.sym)} <small>${m.maxLev}x</small></span><span class="r">${fmtPx(p, m.szDec)}</span><span class="r ${chg >= 0 ? 'up' : 'down'}">${fmtPct(chg)}</span><span class="r muted">${fmtBig(m.vol)}</span></button>`;
    }).join('') : '<div class="empty">No market matches.</div>';
  }
  const openPicker = () => { $('picker').classList.add('open'); $('scrim').classList.add('open'); pq = ''; $('p-q').value = ''; drawPicker(); $('p-q').focus(); };
  const closePicker = () => { $('picker').classList.remove('open'); $('scrim').classList.remove('open'); };
  $('msel').addEventListener('click', openPicker);
  $('scrim').addEventListener('click', closePicker);
  $('p-q').addEventListener('input', (e) => { pq = e.target.value.trim().toLowerCase(); drawPicker(); });
  $('p-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const f = plist()[0]; if (f) select(f.coin); } if (e.key === 'Escape') closePicker(); });
  $('p-g').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; pg = b.dataset.g; $('p-g').querySelectorAll('[data-g]').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawPicker(); });
  $('p-list').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) select(b.dataset.c); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePicker(); closeModal(); } });

  function select(coin) {
    if (!mk[coin]) coin = 'BTC';
    closePicker();
    if (coin === active && $('m-sym').textContent !== '—') return;
    unsubscribe(); active = coin; tape = [];
    $('asks').innerHTML = ''; $('bids').innerHTML = ''; $('trade-rows').innerHTML = ''; $('b-mid').textContent = '—'; $('b-spr').textContent = '';
    const m = mk[coin];
    $('m-ic').innerHTML = icon(m); $('m-sym').textContent = m.sym + '-USD'; $('m-lev').textContent = 'up to 1000x demo';
    $('i-px').value = '';
    if (decodeURIComponent(location.hash.slice(1)) !== coin) history.replaceState(null, '', '#' + coin);
    subscribe(); loadChart(); render();
  }
  window.addEventListener('hashchange', () => { const c = decodeURIComponent(location.hash.slice(1)); if (c && mk[c] && c !== active) select(c); });
  document.querySelectorAll('#tfs [data-tf]').forEach((b) => b.addEventListener('click', () => {
    tf = b.dataset.tf; try { localStorage.setItem('obsyd-tf', tf); } catch {}
    ws.sub('candle', { type: 'candle', coin: active, interval: tf }); loadChart();
  }));

  /* ---------- data loops ---------- */
  async function loadMarkets() {
    try {
      markets = await HL.loadMarkets();
      mk = Object.fromEntries(markets.map((m) => [m.coin, m]));
      return true;
    } catch { return false; }
  }
  async function pollMids() {
    try {
      const mids = await HL.loadMids();
      const coins = new Set(S.pos.map((p) => p.coin).concat(S.ord.map((o) => o.coin)));
      for (const c in mids) { const v = +mids[c]; if (coins.has(c)) onPrice(c, v); else px[c] = v; }
      schedule();
      if ($('picker').classList.contains('open')) drawPicker();
    } catch {}
  }

  (async () => {
    setLev(T.lev); setSide('long'); render();
    let ok = await loadMarkets();
    while (!ok) { toast('Hyperliquid unreachable. Retrying…', true); await new Promise((r) => setTimeout(r, 3000)); ok = await loadMarkets(); }
    if (!mk[active]) active = 'BTC';
    $('m-sym').textContent = '—';
    select(active);
    pollMids(); setInterval(pollMids, 2000);
    setInterval(async () => { if (await loadMarkets()) schedule(); }, 20000);
  })();
}
