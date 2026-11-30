import { ethers } from 'ethers';
import LOCKER from '../build/ObsydLocker.json';
import { mountScene } from './scene.js';

/* ═══════════════════════════ CONFIG ═══════════════════════════
   Après avoir déployé ObsydLocker (écran #/deploy), colle l'adresse ici
   pour que tous les visiteurs l'utilisent, puis relance le build.     */
const CONFIG = {
  lockers: {
    99901: '', // Elysium mainnet
    999: '',   // HyperEVM
  },
};

const DEAD = '0x000000000000000000000000000000000000dEaD';
const NATIVE = 'native';

const CHAINS = {
  99901: {
    id: 99901, name: 'Elysium', rpc: 'https://rpc.elysium.kinetiq.xyz', explorer: 'https://elysium.kinetiq.xyz',
    native: { symbol: 'HYPE', name: 'HYPE', decimals: 18 },
    tokenApis: [
      (a) => `https://elysium.kinetiq.xyz/api/explorer/mainnet/etherscan?module=account&action=tokenlist&address=${a}`,
      (a) => `https://elysium.kinetiq.xyz/api?module=account&action=tokenlist&address=${a}`,
    ],
    defaultTokens: [],
  },
  999: {
    id: 999, name: 'HyperEVM', rpc: 'https://rpc.hyperliquid.xyz/evm', explorer: 'https://hyperevmscan.io',
    native: { symbol: 'HYPE', name: 'HYPE', decimals: 18 }, tokenApis: [],
    defaultTokens: ['0x5555555555555555555555555555555555555555'], // WHYPE
  },
};
const DEV = new URLSearchParams(location.search).has('dev');
if (DEV) CHAINS[1337] = { id: 1337, name: 'Localhost', rpc: 'http://127.0.0.1:8545', explorer: '', native: { symbol: 'ETH', name: 'ETH', decimals: 18 }, tokenApis: [], defaultTokens: [] };

const ERC20 = [
  'function name() view returns (string)', 'function symbol() view returns (string)', 'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)', 'function transfer(address,uint256) returns (bool)', 'function totalSupply() view returns (uint256)',
];

/* ── durées ── */
const UNITS = { min: 60, h: 3600, j: 86400, sem: 604800, mois: 2592000, an: 31536000 };
const UNIT_LABEL = { min: 'minutes', h: 'heures', j: 'jours', sem: 'semaines', mois: 'mois', an: 'ans' };
const PRESETS = [['1 J', 1, 'j'], ['7 J', 7, 'j'], ['1 mois', 1, 'mois'], ['3 mois', 3, 'mois'], ['6 mois', 6, 'mois'], ['1 an', 1, 'an'], ['2 ans', 2, 'an'], ['Perso', 0, '']];

/* ═══════════════════════════ ÉTAT ═══════════════════════════ */
const ls = {
  get(k, d) { try { const v = localStorage.getItem('obsyd:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('obsyd:' + k, JSON.stringify(v)); } catch {} },
};
const S = {
  chainId: ls.get('chain', DEV ? 1337 : 99901),
  wallets: new Map(), eip: null, walletInfo: null, browser: null, signer: null, account: null, walletChain: null,
  reads: {}, tokenCache: ls.get('tokens', {}),
  burnToken: NATIVE, lockToken: null,
  dur: { mode: 'preset', n: 1, unit: 'mois', date: '' },
};
if (!CHAINS[S.chainId]) S.chainId = 99901;
const chain = () => CHAINS[S.chainId];
const lockerAddr = (id = S.chainId) => CONFIG.lockers[id] || ls.get('locker:' + id, '') || '';
function readProvider(id = S.chainId) {
  if (S.browser && S.walletChain === id) return S.browser;
  if (!S.reads[id]) S.reads[id] = new ethers.JsonRpcProvider(CHAINS[id].rpc, id, { staticNetwork: true, batchMaxCount: 20 });
  return S.reads[id];
}
const locker = (runner) => new ethers.Contract(lockerAddr(), LOCKER.abi, runner || readProvider());
const erc20 = (a, runner) => new ethers.Contract(a, ERC20, runner || readProvider());

/* ═══════════════════════════ OUTILS ═══════════════════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const isAddr = (a) => ethers.isAddress(a);
const nowS = () => Math.floor(Date.now() / 1000);
function fmt(v, dec = 18, max = 4) {
  if (v == null) return '·';
  const s = ethers.formatUnits(v, dec);
  const [i, f = ''] = s.split('.');
  const n = Number(s);
  if (n !== 0 && Math.abs(n) < 10 ** -max) return '<0.' + '0'.repeat(max - 1) + '1';
  const fi = BigInt(i).toLocaleString('en-US');
  const ff = f.slice(0, n >= 1e6 ? 0 : max).replace(/0+$/, '');
  return ff ? fi + '.' + ff : fi;
}
const compact = (v, dec = 18) => Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(Number(ethers.formatUnits(v ?? 0n, dec)));
const dt = (s) => new Date(Number(s) * 1000).toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const pad = (n) => String(n).padStart(2, '0');
function human(sec) {
  sec = Math.max(0, Math.round(Number(sec)));
  // arrondi : les quelques secondes entre la signature et le bloc ne comptent pas
  if (sec > 86400) sec = Math.round(sec / 3600) * 3600; else if (sec > 3600) sec = Math.round(sec / 60) * 60;
  for (const u of [31536000, 2592000, 86400]) if (sec > u && Math.abs(sec - Math.round(sec / u) * u) <= 3600) { sec = Math.round(sec / u) * u; break; }
  if (sec >= 31536000 && sec % 31536000 === 0) { const n = sec / 31536000; return `${n} an${n > 1 ? 's' : ''}`; }
  if (sec >= 2592000 && sec % 2592000 === 0) return `${sec / 2592000} mois`;
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d >= 365) { const y = Math.floor(d / 365), r = d % 365; return `${y} an${y > 1 ? 's' : ''}${r ? ` ${r} j` : ''}`; }
  if (d > 0) return `${d} jour${d > 1 ? 's' : ''}${h ? ` ${h} h` : ''}`;
  if (h > 0) return `${h} h${m ? ` ${m} min` : ''}`;
  return `${m} min`;
}
function timer(unlockAt) {
  let d = Number(unlockAt) - Date.now() / 1000;
  if (d <= 0) return `<span class="timer done">DÉVERROUILLÉ</span>`;
  const D = Math.floor(d / 86400); d -= D * 86400;
  const H = Math.floor(d / 3600); d -= H * 3600;
  const M = Math.floor(d / 60); const Sx = Math.floor(d - M * 60);
  return `<span class="timer">${D}<small>J</small>${pad(H)}<small>H</small>${pad(M)}<small>M</small>${pad(Sx)}<small>S</small></span>`;
}
function leftShort(s) {
  let d = Number(s) - Date.now() / 1000;
  if (d <= 0) return 'déverrouillé';
  const D = Math.floor(d / 86400); d -= D * 86400; const H = Math.floor(d / 3600); d -= H * 3600; const M = Math.floor(d / 60);
  return D > 0 ? `${D}j ${H}h` : H > 0 ? `${H}h ${M}m` : `${M}m ${Math.floor(d % 60)}s`;
}
const gauge = (pct, n = 24, cls = 'lit') => `<div class="gauge">${Array.from({ length: n }, (_, i) => `<i class="${(i + 0.5) / n * 100 <= pct ? cls : ''}"></i>`).join('')}</div>`;
const txUrl = (h) => (chain().explorer ? `${chain().explorer}/tx/${h}` : '');
const addrUrl = (a) => (chain().explorer ? `${chain().explorer}/address/${a}` : '');
const tokUrl = (a) => (chain().explorer ? `${chain().explorer}/token/${a}` : '');
function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function ticon(t, size = 22) {
  const st = `width:${size}px;height:${size}px;font-size:${Math.max(6, size * 0.32)}px`;
  if (!t) return `<span class="tico" style="${st};background:var(--deep);color:var(--metal)">?</span>`;
  if (t.address === NATIVE) return `<span class="tico" style="${st};background:var(--patina-lit);box-shadow:inset -3px -3px 0 var(--patina)">H</span>`;
  const h = hue(t.address);
  return `<span class="tico" style="${st};background:hsl(${h} 30% 72%);box-shadow:inset -3px -3px 0 hsl(${h} 25% 45%)">${esc((t.symbol || '?').slice(0, 2).toUpperCase())}</span>`;
}
function errMsg(e) {
  if (!e) return 'Erreur inconnue';
  if (e.code === 'ACTION_REJECTED' || e.code === 4001 || e?.info?.error?.code === 4001) return 'Transaction refusée dans le wallet';
  if (e.revert?.name) {
    const m = { StillLocked: 'Encore verrouillé', NotOwner: "Tu n'es pas propriétaire de ce lock", BadUnlock: 'Date de déverrouillage invalide', AlreadyWithdrawn: 'Déjà retiré', TransferFailed: 'Transfert du token échoué', ZeroAmount: 'Montant nul' };
    return m[e.revert.name] || e.revert.name;
  }
  return e.shortMessage || e.reason || e.message || String(e);
}

/* ── icônes pixel (grille 12×12) ── */
function pxIcon(rows, colors) {
  let r = '';
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (colors[ch]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${colors[ch]}"/>`; }));
  return `<svg class="px" viewBox="0 0 12 12">${r}</svg>`;
}
const C = { a: '#fdf7ee', b: '#e7dbca', c: '#91867a', d: '#45453f', g: '#d8f2d9', p: '#487161', e: '#f6b26b', f: '#e0703a', r: '#7a3418' };
const ICONS = {
  vault: pxIcon(['............', '.bbbbbbbbbb.', '.bccccccccd.', '.bcbbbbbbcd.', '.bcb.pp.bcd.', '.bcb.gg.bcd.', '.bcb.p..bcd.', '.bcbbbbbbcd.', '.bccccccccd.', '.bdddddddd d', '..d......d..', '............'], C),
  burn: pxIcon(['.....e......', '....ee......', '....efe.....', '...effe..e..', '...effee.e..', '..effaaffe..', '..efaaaafe..', '..efaaaafe..', '...ffaaff...', '....rffr....', '..cccccccc..', '...dddddd...'], C),
  lock: pxIcon(['............', '....bbbb....', '...b....b...', '...b....c...', '...b....c...', '..gggggggg..', '..gppppppp..', '..gpp..ppp..', '..gppp.ppp..', '..gppppppp..', '..pppppppp..', '............'], C),
  locks: pxIcon(['............', '.bbbbbbbbbb.', '.b.......c..', '.b.gg.bbb.c.', '.b.gp......', '.b....ccc.c.', '.b.gg......', '.b.gp.bbb.c.', '.b........c.', '.b....ccc.c.', '.cccccccccc.', '............'], C),
  explorer: pxIcon(['............', '...bbbb.....', '..b....c....', '.b..aa..c...', '.b.a....c...', '.b......c...', '..c....d....', '...cccdd....', '.......dd...', '........dd..', '.........dd.', '............'], C),
};

/* ═══════════════════════════ TOASTS / FENÊTRES ═══════════════════════════ */
function toast(msg, kind = 'ok', ms = 6500) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span class="ic"></span><span class="t">${msg}</span>`;
  $('#toasts').appendChild(el);
  const api = { set(m, k) { el.className = 'toast ' + k; el.querySelector('.t').innerHTML = m; if (k !== 'pend') setTimeout(() => el.remove(), ms); }, close() { el.remove(); } };
  if (kind !== 'pend') setTimeout(() => el.remove(), ms);
  return api;
}
async function sendTx(label, fn) {
  const t = toast(`${label} · confirme dans ton wallet…`, 'pend');
  try {
    const tx = await fn();
    const link = txUrl(tx.hash) ? ` <a href="${txUrl(tx.hash)}" target="_blank" rel="noopener">voir</a>` : '';
    t.set(`${label} · en attente…${link}`, 'pend');
    const rc = await tx.wait();
    if (rc.status !== 1) throw new Error('Transaction échouée');
    t.set(`${label} · confirmé${link}`, 'ok');
    return rc;
  } catch (e) { console.error(e); t.set(`${label} · ${esc(errMsg(e))}`, 'err'); throw e; }
}
function modal(title, body, onMount) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="ov"><div class="modal"><div class="card"><div class="mh"><span>${title}</span><button class="x" data-close>X</button></div><div class="mb">${body}</div></div></div></div>`;
  const close = () => (root.innerHTML = '');
  root.querySelector('.ov').addEventListener('mousedown', (e) => { if (e.target.classList.contains('ov')) close(); });
  root.querySelector('[data-close]').onclick = close;
  onMount?.(root, close);
  return close;
}

/* ═══════════════════════════ WALLET ═══════════════════════════ */
window.addEventListener('eip6963:announceProvider', (e) => { const { info, provider } = e.detail || {}; if (info?.rdns && provider) S.wallets.set(info.rdns, { info, provider }); });
window.dispatchEvent(new Event('eip6963:requestProvider'));
function walletList() {
  const list = [...S.wallets.values()];
  if (!list.length && window.ethereum) list.push({ info: { rdns: 'injected', name: 'Wallet du navigateur', icon: '' }, provider: window.ethereum });
  return list;
}
function openConnect() {
  const list = walletList();
  const body = list.length
    ? list.map((w, i) => `<button class="li" data-i="${i}">${w.info.icon ? `<img src="${esc(w.info.icon)}" alt="">` : ticon(null, 30)}<div><div class="n">${esc(w.info.name)}</div><div class="s">détecté</div></div></button>`).join('')
    : `<p class="muted" style="margin:0;font-size:14px">Aucun wallet EVM détecté. Installe <a class="lnk" href="https://rabby.io" target="_blank" rel="noopener">Rabby</a> ou <a class="lnk" href="https://metamask.io" target="_blank" rel="noopener">MetaMask</a>, puis recharge la page. Sur mobile, ouvre obsyd.online dans le navigateur intégré de ton wallet.</p>`;
  modal('Connecter un wallet', body, (root, close) => { $$('.li', root).forEach((b) => (b.onclick = async () => { close(); await connect(list[+b.dataset.i]); })); });
}
async function connect(w, silent = false) {
  try {
    const p = w.provider;
    const accs = await p.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' });
    if (!accs?.length) return;
    S.eip = p; S.walletInfo = w.info;
    S.browser = new ethers.BrowserProvider(p, 'any');
    S.account = ethers.getAddress(accs[0]);
    S.walletChain = Number(await p.request({ method: 'eth_chainId' }));
    S.signer = await S.browser.getSigner(S.account);
    ls.set('wallet', w.info.rdns);
    if (!p.__obsyd) {
      p.__obsyd = true;
      p.on?.('accountsChanged', (a) => { if (!a.length) disconnect(); else { S.account = ethers.getAddress(a[0]); S.browser.getSigner(S.account).then((s) => { S.signer = s; refresh(); }); } });
      p.on?.('chainChanged', (c) => { S.walletChain = Number(c); S.browser = new ethers.BrowserProvider(p, 'any'); S.browser.getSigner(S.account).then((s) => { S.signer = s; if (CHAINS[S.walletChain]) setChain(S.walletChain, false); else refresh(); }); });
    }
    if (!silent) toast(`Connecté · ${short(S.account)}`);
    if (CHAINS[S.walletChain] && S.walletChain !== S.chainId && !silent) return setChain(S.walletChain, false);
    refresh();
  } catch (e) { if (!silent) toast(esc(errMsg(e)), 'err'); }
}
function disconnect() { S.eip = S.browser = S.signer = S.account = S.walletInfo = null; S.walletChain = null; ls.set('wallet', null); refresh(); }
async function ensureChain() {
  if (!S.account) { openConnect(); throw new Error('Wallet non connecté'); }
  if (S.walletChain === S.chainId) return;
  await switchWallet(S.chainId);
  if (S.walletChain !== S.chainId) throw new Error(`Passe sur ${chain().name}`);
}
async function switchWallet(id) {
  try { await S.eip.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x' + id.toString(16) }] }); }
  catch (e) {
    if (e.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized|not added|unknown chain/i.test(e.message || '')) await addChain(id);
    else throw e;
  }
  S.walletChain = Number(await S.eip.request({ method: 'eth_chainId' }));
  S.browser = new ethers.BrowserProvider(S.eip, 'any');
  S.signer = await S.browser.getSigner(S.account);
}
async function addChain(id) {
  const c = CHAINS[id]; const prov = S.eip || window.ethereum;
  if (!prov) return openConnect();
  await prov.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x' + id.toString(16), chainName: c.name, nativeCurrency: c.native, rpcUrls: [c.rpc], blockExplorerUrls: c.explorer ? [c.explorer] : [] }] });
}
async function guard(btn) {
  if (!S.account) { openConnect(); return false; }
  if (S.walletChain !== S.chainId) { try { await switchWallet(S.chainId); } catch (e) { toast(esc(errMsg(e)), 'err'); } refresh(); return false; }
  return true;
}

/* ═══════════════════════════ TOKENS ═══════════════════════════ */
async function tokenMeta(address, id = S.chainId) {
  if (address === NATIVE) return { address: NATIVE, ...CHAINS[id].native };
  const a = ethers.getAddress(address);
  const k = `${id}:${a}`;
  if (S.tokenCache[k]) return S.tokenCache[k];
  const c = erc20(a, readProvider(id));
  const [symbol, name, decimals] = await Promise.all([c.symbol().catch(() => '???'), c.name().catch(() => 'Unknown'), c.decimals()]);
  const t = { address: a, symbol: String(symbol), name: String(name), decimals: Number(decimals) };
  S.tokenCache[k] = t; ls.set('tokens', S.tokenCache);
  return t;
}
const savedTokens = (id = S.chainId) => Object.entries(S.tokenCache).filter(([k]) => k.startsWith(id + ':')).map(([, v]) => v);
async function balanceOf(t) {
  if (!S.account || !t) return null;
  try { return t.address === NATIVE ? await readProvider().getBalance(S.account) : await erc20(t.address).balanceOf(S.account); } catch { return null; }
}
async function discoverTokens() {
  if (!S.account) return [];
  const found = [];
  for (const api of chain().tokenApis) {
    try {
      const j = await (await fetch(api(S.account), { signal: AbortSignal.timeout(6000) })).json();
      const rows = Array.isArray(j.result) ? j.result : [];
      for (const x of rows) {
        if (!x.contractAddress || (x.type && !/20/.test(x.type))) continue;
        const t = { address: ethers.getAddress(x.contractAddress), symbol: x.symbol || '???', name: x.name || '', decimals: Number(x.decimals ?? 18) };
        S.tokenCache[`${S.chainId}:${t.address}`] = t; found.push(t);
      }
      if (rows.length) { ls.set('tokens', S.tokenCache); break; }
    } catch {}
  }
  for (const a of chain().defaultTokens) try { found.push(await tokenMeta(a)); } catch {}
  return found;
}
function openTokenPicker(allowNative, onPick) {
  const body = `<div class="inp sm"><input id="tq" placeholder="adresse du contrat 0x… ou symbole" autocomplete="off" spellcheck="false"></div>
    <div id="tl" style="margin-top:10px"></div>
    <p class="muted" style="font-size:12.5px;margin:12px 0 0">Ton token n'apparaît pas ? Colle son adresse de contrat ${esc(chain().name)}.</p>`;
  modal('Choisir un token', body, async (root, close) => {
    const q = $('#tq', root), tl = $('#tl', root);
    let all = [];
    const draw = async () => {
      const v = q.value.trim().toLowerCase();
      let list = all.filter((t) => !v || t.symbol.toLowerCase().includes(v) || t.name.toLowerCase().includes(v) || t.address.toLowerCase() === v);
      if (isAddr(v) && !list.length) {
        tl.innerHTML = `<div class="empty">lecture du contrat…</div>`;
        try { const t = await tokenMeta(v); list = [t]; all.push(t); } catch { tl.innerHTML = `<div class="empty">Adresse invalide ou pas un ERC-20 sur ${esc(chain().name)}.</div>`; return; }
      }
      tl.innerHTML = list.length ? list.map((t) => `<button class="li" data-a="${t.address}">${ticon(t, 30)}<div><div class="n">${esc(t.symbol)}</div><div class="s">${t.address === NATIVE ? 'natif' : esc(t.name) + ' · ' + short(t.address)}</div></div><div class="r" data-b="${t.address}">${S.account ? '·' : ''}</div></button>`).join('') : `<div class="empty">Aucun token. Colle une adresse de contrat.</div>`;
      $$('.li', tl).forEach((b) => (b.onclick = () => { close(); onPick(all.find((t) => t.address === b.dataset.a)); }));
      for (const t of list) balanceOf(t).then((b) => { const el = tl.querySelector(`[data-b="${t.address}"]`); if (el) el.textContent = b == null ? '' : fmt(b, t.decimals); });
    };
    all = [...(allowNative ? [await tokenMeta(NATIVE)] : []), ...savedTokens()];
    draw(); q.focus(); q.oninput = draw;
    discoverTokens().then((ts) => { for (const t of ts) if (!all.find((x) => x.address === t.address)) all.push(t); if (document.body.contains(tl)) draw(); });
  });
}

/* ═══════════════════════════ CHROME ═══════════════════════════ */
function setChain(id, user = true) {
  if (!CHAINS[id]) return;
  S.chainId = id; ls.set('chain', id);
  if (user && S.account && S.walletChain !== id) switchWallet(id).then(refresh).catch((e) => toast(esc(errMsg(e)), 'err'));
  S.burnToken = NATIVE; S.lockToken = null;
  refresh();
}
const NAV = [['vault', 'Coffre'], ['burn', 'Burn'], ['lock', 'Lock'], ['locks', 'Mes locks'], ['explorer', 'Explorer']];
function renderChrome() {
  const c = chain(), r = route().name;
  $('#netName').textContent = c.name; $('#netId').textContent = c.id;
  $('#netMenu').innerHTML = Object.values(CHAINS).map((x) => `<button data-c="${x.id}" class="${x.id === S.chainId ? 'on' : ''}">${esc(x.name)} <span style="margin-left:auto">${x.id}</span></button>`).join('') + `<button data-add="1">+ Ajouter ${esc(c.name)} au wallet</button>`;
  $$('#netMenu [data-c]').forEach((b) => (b.onclick = () => { $('#netMenu').classList.add('hide'); setChain(+b.dataset.c); }));
  $('#netMenu [data-add]').onclick = () => { $('#netMenu').classList.add('hide'); addChain(S.chainId).then(() => toast(`${chain().name} ajouté au wallet`)).catch((e) => toast(esc(errMsg(e)), 'err')); };
  const cb = $('#connectBtn');
  if (S.account) {
    const wrong = S.walletChain !== S.chainId;
    cb.className = 'btn ' + (wrong ? '' : 'ghost acct');
    cb.textContent = wrong ? `Passer sur ${c.name}` : short(S.account);
    $('#acctMenu').innerHTML = `<button data-a="copy">Copier l'adresse</button>${addrUrl(S.account) ? `<button data-a="exp">Voir sur l'explorer</button>` : ''}<button data-a="locks">Mes locks</button><button data-a="off">Déconnecter</button>`;
  } else { cb.className = 'btn ghost'; cb.textContent = 'Connect'; }
  $('#nav').innerHTML = NAV.map(([k, l]) => `<a href="#/${k}" class="${r === k ? 'on' : ''}">${ICONS[k]}<span>${l}</span></a>`).join('');
}
$('#connectBtn').onclick = (e) => {
  e.stopPropagation();
  if (!S.account) return openConnect();
  if (S.walletChain !== S.chainId) return switchWallet(S.chainId).then(refresh).catch((er) => toast(esc(errMsg(er)), 'err'));
  $('#acctMenu').classList.toggle('hide'); $('#netMenu').classList.add('hide');
};
$('#acctMenu').onclick = (e) => {
  const a = e.target.closest('button')?.dataset.a; if (!a) return;
  $('#acctMenu').classList.add('hide');
  if (a === 'copy') navigator.clipboard.writeText(S.account).then(() => toast('Adresse copiée'));
  if (a === 'exp') window.open(addrUrl(S.account), '_blank');
  if (a === 'locks') location.hash = '#/locks';
  if (a === 'off') disconnect();
};
$('#netBtn').onclick = (e) => { e.stopPropagation(); $('#netMenu').classList.toggle('hide'); $('#acctMenu').classList.add('hide'); };
document.addEventListener('click', () => { $('#netMenu').classList.add('hide'); $('#acctMenu').classList.add('hide'); });

/* ═══════════════════════════ ROUTEUR ═══════════════════════════ */
function route() { const [, name = 'vault', arg] = (location.hash || '#/vault').split('/'); return { name: name || 'vault', arg }; }
let timers = [];
let gen = 0;
function refresh() {
  timers.forEach(clearInterval); timers = []; gen++;
  renderChrome();
  const r = route();
  const views = { vault: viewVault, burn: viewBurn, lock: viewLock, locks: viewMyLocks, explorer: viewExplorer, deploy: viewDeploy, docs: viewDocs };
  (views[r.name] || viewVault)(r);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', refresh);
const screen = (html) => { $('#app').innerHTML = `<section class="screen"><div class="wrap">${html}</div></section>`; };
const foot = () => `<div class="foot"><a href="#/deploy">Contrat</a><a href="#/docs">Docs</a><a href="#" data-addchain>Ajouter ${esc(chain().name)} au wallet</a><span>© 2026 Obsyd</span></div>`;
function bindFoot() { const a = $('[data-addchain]'); if (a) a.onclick = (e) => { e.preventDefault(); addChain(S.chainId).then(() => toast(`${chain().name} ajouté`)).catch((er) => toast(esc(errMsg(er)), 'err')); }; }
const noLocker = () => `<div class="card lit"><h2>Contrat <em>non configuré</em></h2><p>Le contrat ObsydLocker n'est pas encore déployé sur ${esc(chain().name)}.</p><a class="btn" href="#/deploy">Déployer / configurer</a></div>`;
const rowsHTML = (rows) => rows.map(([k, v, id]) => `<div class="row"><span class="k">${k}</span><span class="v"${id ? ` id="${id}"` : ''}>${v}</span></div>`).join('');

/* ─────────────────────────── COFFRE (accueil) ─────────────────────────── */
async function viewVault() {
  const g = gen;
  screen(`
    <div class="card hero">
      <h2>Ce qui dort sous Obsyd <span class="r lamp ${lockerAddr() ? 'on' : 'off'}"><i></i>${lockerAddr() ? 'contrat actif' : 'contrat non déployé'}</span></h2>
      <div class="duo">
        <div><div class="big fire" id="vBurn">·</div><div class="unit">${esc(chain().native.symbol)} brûlé · à jamais à 0x…dEaD</div></div>
        <div><div class="big lit" id="vActive">·</div><div class="unit">locks actifs · le temps les garde</div></div>
      </div>
      <div id="vGauge">${gauge(0)}</div>
      <div class="legend"><span>verrouillé</span><span>déverrouillé</span></div>
    </div>
    <div class="cols3">
      <div class="card"><div class="stat"><span class="k">Locks créés</span><span class="v" id="vCount">·</span><span class="k">depuis le déploiement</span></div></div>
      <div class="card"><div class="stat"><span class="k">Tokens</span><span class="v" id="vTokens">·</span><span class="k">verrouillés au moins une fois</span></div></div>
      <div class="card"><div class="stat"><span class="k">Prochain déverrouillage</span><span class="v lit" id="vNext">·</span><span class="k" id="vNextTok">&nbsp;</span></div></div>
    </div>
    <div class="cols">
      <div class="card">
        <h2>La règle</h2>
        <p>Un token brûlé ne revient pas. Il part à <code>0x…dEaD</code>, une adresse dont personne n'a la clé, et chacun peut le vérifier sur l'explorer.</p>
        <p>Un token verrouillé ne bouge pas avant la date. Ni toi, ni l'équipe, ni Obsyd : le contrat n'a pas de propriétaire, pas de bouton d'urgence, pas de frais.</p>
        <p>Deux portes, et c'est tout. <em>Il n'y en a pas de troisième.</em></p>
        <div class="acts"><a class="btn fire" href="#/burn">Brûler</a><a class="btn lit" href="#/lock">Verrouiller</a></div>
      </div>
      <div class="card">
        <h2>Ton coffre</h2>
        <div id="vMine">${rowsHTML([['Wallet', S.account ? short(S.account) : 'non connecté'], ['Solde ' + esc(chain().native.symbol), '·', 'vBal'], ['Tes locks actifs', '·', 'vMineN'], ['Ton prochain unlock', '·', 'vMineNext']])}</div>
        ${S.account ? '' : '<button class="btn full" id="vConnect" style="margin-top:14px">Connect</button>'}
      </div>
    </div>
    <div class="card">
      <h2>Par construction</h2>
      <div class="spec">
        <p><em>Aucun admin</em>, aucun proxy. Le code déployé est le code final : personne ne peut le changer.</p>
        <p><em>Le temps ne recule pas.</em> Un lock peut être prolongé, jamais avancé.</p>
        <p><em>0 % de frais</em> sur les locks comme sur les burns. Seul le gas du réseau est payé.</p>
        <p><em>Tokens à taxe supportés</em> : le montant réellement reçu est celui enregistré.</p>
      </div>
    </div>
    ${foot()}`);
  bindFoot();
  $('#vConnect') && ($('#vConnect').onclick = openConnect);
  const p = readProvider();
  p.getBalance(DEAD).then((b) => { if (g === gen) $('#vBurn').textContent = fmt(b, 18, 2); }).catch(() => {});
  if (S.account) p.getBalance(S.account).then((b) => { if (g === gen) $('#vBal').textContent = fmt(b, 18); }).catch(() => {});
  if (!lockerAddr()) { ['vActive', 'vCount', 'vTokens', 'vNext', 'vMineN', 'vMineNext'].forEach((i) => $('#' + i) && ($('#' + i).textContent = '·')); return; }
  try {
    const L = locker();
    const n = Number(await L.locksCount());
    const [, locks] = n ? await L.getRecentLocks(0, 500) : [[], []];
    if (g !== gen) return;
    const now = nowS();
    const act = locks.filter((l) => !l.withdrawn && Number(l.unlockAt) > now);
    const open = locks.filter((l) => !l.withdrawn);
    $('#vActive').textContent = act.length; $('#vCount').textContent = n;
    $('#vTokens').textContent = new Set(locks.map((l) => l.token)).size;
    $('#vGauge').innerHTML = gauge(open.length ? (act.length / open.length) * 100 : 0);
    const next = act.sort((a, b) => Number(a.unlockAt) - Number(b.unlockAt))[0];
    if (next) { const t = await tokenMeta(next.token).catch(() => null); $('#vNext').textContent = leftShort(next.unlockAt); $('#vNextTok').textContent = `${fmt(next.amount, t?.decimals ?? 18)} ${t?.symbol || ''}`; }
    else $('#vNext').textContent = '·';
    if (S.account) {
      const mine = act.filter((l) => l.owner.toLowerCase() === S.account.toLowerCase());
      $('#vMineN').textContent = mine.length;
      $('#vMineNext').textContent = mine.length ? leftShort(mine[0].unlockAt) : '·';
    }
  } catch (e) { console.warn(e); }
}

/* ─────────────────────────── BURN ─────────────────────────── */
function amountField(label, tok, bal) {
  return `<div class="field"><label>${label}</label>
    <div class="frow">
      <div class="inp"><input id="amt" inputmode="decimal" placeholder="0.0" autocomplete="off">${S.account && tok ? '<button id="maxBtn">Max</button>' : ''}</div>
      <button class="tok" id="tokBtn">${tok ? ticon(tok) + esc(tok.symbol) : ticon(null) + 'Choisir'} <span class="car">▼</span></button>
    </div>
    <div class="legend"><span>${esc(chain().name)}</span><span>solde · <span id="bal">${S.account ? (bal == null ? '·' : fmt(bal, tok?.decimals)) : 'non connecté'}</span></span></div></div>`;
}
function parseAmt(tok) {
  const v = ($('#amt')?.value || '').replace(',', '.').trim();
  if (!v || !tok) return null;
  try { const x = ethers.parseUnits(v, tok.decimals); return x > 0n ? x : null; } catch { return null; }
}
function bindAmount(tok, bal, update) {
  const amt = $('#amt');
  amt.oninput = () => { amt.value = amt.value.replace(/[^0-9.,]/g, '').replace(/([.,].*)[.,]/, '$1'); update(); };
  const m = $('#maxBtn');
  if (m) m.onclick = () => {
    if (bal == null) return;
    let b = bal;
    if (tok.address === NATIVE) b = b > ethers.parseEther('0.002') ? b - ethers.parseEther('0.002') : 0n;
    amt.value = ethers.formatUnits(b, tok.decimals); update();
  };
}

async function viewBurn() {
  const g = gen;
  const tok = await tokenMeta(S.burnToken).catch(() => tokenMeta(NATIVE));
  const bal = await balanceOf(tok);
  if (g !== gen) return;
  const via = tok.address !== NATIVE && !!lockerAddr();
  screen(`<div class="cols">
    <div class="card hot">
      <h2>Burn <span class="r lamp fire"><i></i>irréversible</span></h2>
      <p>Donne les tokens au feu. Ils partent à une adresse sans clé et sortent de la circulation pour toujours.</p>
      ${amountField('Montant à brûler', tok, bal)}
      ${rowsHTML([['Tu brûles', '0', 'sumAmt'], ['Destination', `<a href="${addrUrl(DEAD)}" target="_blank" rel="noopener">0x…dEaD</a>`], ['Méthode', tok.address === NATIVE ? 'transfert natif' : via ? 'ObsydLocker.burn()' : 'transfer() direct'], ['Réseau', esc(chain().name)]])}
      <label class="check"><input type="checkbox" id="ack"> Je comprends que les tokens brûlés sont perdus définitivement et ne pourront jamais être récupérés.</label>
      <button class="btn full fire" id="go"></button>
      <div class="msg" id="msg"></div>
    </div>
    <div class="card">
      <h2>Pourquoi c'est définitif</h2>
      <p>L'adresse <code>${DEAD}</code> n'a pas de clé privée connue. Personne ne peut signer depuis elle, donc rien n'en ressort.</p>
      <p>Pour les ERC-20, le burn passe par le contrat Obsyd : il mesure ce qui arrive réellement à <code>0x…dEaD</code> et l'ajoute au compteur public du token.</p>
      <p>Le HYPE natif part en transfert direct. <em>Un seul clic, aucune marche arrière.</em></p>
    </div>
  </div>${foot()}`);
  bindFoot();
  $('#tokBtn').onclick = () => openTokenPicker(true, (t) => { S.burnToken = t.address; viewBurn(); });
  const go = $('#go');
  const update = () => {
    const a = parseAmt(tok);
    $('#sumAmt').textContent = `${a ? fmt(a, tok.decimals, 6) : '0'} ${tok.symbol}`;
    if (!S.account) { go.disabled = false; go.textContent = 'Connect'; return; }
    if (S.walletChain !== S.chainId) { go.disabled = false; go.textContent = `Passer sur ${chain().name}`; return; }
    if (!a) { go.disabled = true; go.textContent = 'Entre un montant'; return; }
    if (bal != null && a > bal) { go.disabled = true; go.textContent = `Solde ${tok.symbol} insuffisant`; return; }
    if (!$('#ack').checked) { go.disabled = true; go.textContent = 'Coche la confirmation'; return; }
    go.disabled = false; go.textContent = `Brûler ${fmt(a, tok.decimals)} ${tok.symbol}`;
  };
  bindAmount(tok, bal, update);
  $('#ack').onchange = update;
  update();
  go.onclick = async () => {
    if (!(await guard())) return;
    const a = parseAmt(tok); if (!a) return;
    go.disabled = true; go.textContent = 'En cours…';
    try {
      await ensureChain();
      if (tok.address === NATIVE) await sendTx(`Burn ${fmt(a, 18)} ${tok.symbol}`, () => S.signer.sendTransaction({ to: DEAD, value: a }));
      else if (via) {
        const t = erc20(tok.address, S.signer);
        if ((await t.allowance(S.account, lockerAddr())) < a) await sendTx(`Approve ${tok.symbol}`, () => t.approve(lockerAddr(), a));
        await sendTx(`Burn ${fmt(a, tok.decimals)} ${tok.symbol}`, () => locker(S.signer).burn(tok.address, a));
      } else await sendTx(`Burn ${fmt(a, tok.decimals)} ${tok.symbol}`, () => erc20(tok.address, S.signer).transfer(DEAD, a));
      viewBurn();
    } catch (e) { $('#msg').className = 'msg bad'; $('#msg').textContent = errMsg(e); update(); }
  };
}

/* ─────────────────────────── LOCK + DURÉE ─────────────────────────── */
const toLocal = (s) => { const d = new Date(s * 1000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
function durSeconds() {
  const d = S.dur;
  if (d.mode === 'date') { const s = Math.floor(new Date(d.date).getTime() / 1000); return s ? s - nowS() : 0; }
  return Math.round((Number(d.n) || 0) * (UNITS[d.unit] || 0));
}
const unlockAt = () => (S.dur.mode === 'date' ? Math.floor(new Date(S.dur.date).getTime() / 1000) || 0 : nowS() + durSeconds());

async function viewLock() {
  const g = gen;
  if (!lockerAddr()) { screen(noLocker() + foot()); bindFoot(); return; }
  const tok = S.lockToken ? await tokenMeta(S.lockToken).catch(() => null) : null;
  const bal = tok ? await balanceOf(tok) : null;
  if (g !== gen) return;
  const d = S.dur;
  const isPreset = (p) => d.mode === 'preset' && p[2] === d.unit && p[1] === Number(d.n);
  screen(`<div class="cols">
    <div class="card lit">
      <h2>Lock <span class="r lamp on"><i></i>coffre à temps</span></h2>
      <p>Dépose tes tokens dans le coffre. Ils dorment jusqu'à la date choisie, puis toi seul peux les reprendre.</p>
      ${amountField('Montant à verrouiller', tok, bal)}
      <div class="field">
        <label>Durée du lock</label>
        <div class="durs" id="durs">${PRESETS.map((p, i) => `<button data-p="${i}" class="${(p[1] === 0 ? d.mode === 'custom' : isPreset(p)) ? 'on' : ''}">${p[0]}</button>`).join('')}</div>
        <div class="or">durée exacte</div>
        <div class="inp"><input id="durN" type="number" min="1" step="1" value="${d.mode === 'date' ? '' : esc(d.n)}" placeholder="30"><select id="durU">${Object.keys(UNITS).map((u) => `<option value="${u}" ${u === d.unit ? 'selected' : ''}>${UNIT_LABEL[u]}</option>`).join('')}</select></div>
        <div class="or">ou date précise</div>
        <div class="inp"><input id="durD" type="datetime-local" value="${d.mode === 'date' ? esc(d.date) : ''}"></div>
      </div>
      <div class="field"><label>Libellé (optionnel)</label><div class="inp sm"><input id="label" maxlength="64" placeholder="Liquidité, Team, Vesting…"></div></div>
      ${rowsHTML([['Tu verrouilles', '·', 'sumAmt'], ['Durée', '·', 'sumDur'], ['Déverrouillage', '·', 'sumDate'], ['Contrat', `<a href="${addrUrl(lockerAddr())}" target="_blank" rel="noopener">${short(lockerAddr())}</a>`], ['Frais Obsyd', '0']])}
      <button class="btn full lit" id="go" style="margin-top:14px"></button>
      <div class="msg" id="msg"></div>
    </div>
    <div class="wrap" style="gap:14px">
      <div class="card">
        <h2>Le temps restant</h2>
        <div id="pvTimer">·</div>
        <div id="pvGauge">${gauge(0, 24, 'lit')}</div>
        <div class="legend"><span>aujourd'hui</span><span id="pvEnd">·</span></div>
      </div>
      <div class="card">
        <h2>Les règles du coffre</h2>
        <p><em>Avant la date</em>, personne ne peut retirer. Pas toi, pas Obsyd. La transaction est simplement refusée.</p>
        <p><em>Après la date</em>, seul le wallet propriétaire du lock peut retirer, quand il veut.</p>
        <p>Tu peux <em>prolonger</em> un lock ou y <em>ajouter</em> des tokens, mais jamais avancer la date. Tu peux aussi transférer le lock à un autre wallet (un multisig, par exemple).</p>
      </div>
    </div>
  </div>${foot()}`);
  bindFoot();
  $('#tokBtn').onclick = () => openTokenPicker(false, (t) => { S.lockToken = t.address; viewLock(); });
  const go = $('#go'), N = $('#durN'), U = $('#durU'), Dd = $('#durD');
  let allowance = null;
  const refreshAllowance = async () => { allowance = tok && S.account ? await erc20(tok.address).allowance(S.account, lockerAddr()).catch(() => 0n) : null; update(); };
  const update = () => {
    const sec = durSeconds(), un = unlockAt();
    const valid = sec >= 60;
    $('#sumDur').textContent = valid ? human(sec) : '·';
    $('#sumDate').textContent = valid ? dt(un) : '·';
    $('#pvTimer').innerHTML = valid ? timer(un) : '<span class="timer" style="color:var(--deep)">0<small>J</small>00<small>H</small>00<small>M</small>00<small>S</small></span>';
    $('#pvEnd').textContent = valid ? dt(un) : '·';
    // jauge : position de la date sur une échelle de 2 ans
    $('#pvGauge').innerHTML = gauge(valid ? Math.min(100, (sec / (2 * 31536000)) * 100) : 0, 24, 'lit');
    const a = parseAmt(tok);
    $('#sumAmt').textContent = tok ? `${a ? fmt(a, tok.decimals, 6) : '0'} ${tok.symbol}` : '·';
    if (!S.account) { go.disabled = false; go.textContent = 'Connect'; return; }
    if (S.walletChain !== S.chainId) { go.disabled = false; go.textContent = `Passer sur ${chain().name}`; return; }
    if (!tok) { go.disabled = true; go.textContent = 'Choisis un token'; return; }
    if (!a) { go.disabled = true; go.textContent = 'Entre un montant'; return; }
    if (bal != null && a > bal) { go.disabled = true; go.textContent = `Solde ${tok.symbol} insuffisant`; return; }
    if (!valid) { go.disabled = true; go.textContent = 'Choisis une durée'; return; }
    go.disabled = false;
    go.textContent = allowance != null && allowance < a ? `Approuver puis verrouiller ${human(sec)}` : `Verrouiller ${human(sec)}`;
  };
  const markPresets = () => $$('#durs button').forEach((b) => { const p = PRESETS[+b.dataset.p]; b.classList.toggle('on', p[1] === 0 ? S.dur.mode === 'custom' : S.dur.mode === 'preset' && p[2] === S.dur.unit && p[1] === Number(S.dur.n)); });
  $$('#durs button').forEach((b) => (b.onclick = () => {
    const p = PRESETS[+b.dataset.p];
    if (p[1] === 0) { S.dur.mode = 'custom'; N.focus(); }
    else { S.dur = { mode: 'preset', n: p[1], unit: p[2], date: '' }; N.value = p[1]; U.value = p[2]; Dd.value = ''; }
    markPresets(); update();
  }));
  const custom = () => { S.dur = { mode: 'custom', n: Number(N.value) || 0, unit: U.value, date: '' }; Dd.value = ''; markPresets(); update(); };
  N.oninput = custom; U.onchange = custom;
  Dd.oninput = () => { S.dur = { mode: 'date', n: 0, unit: S.dur.unit, date: Dd.value }; N.value = ''; markPresets(); update(); };
  if (tok) bindAmount(tok, bal, update); else $('#amt').oninput = update;
  update(); refreshAllowance();
  timers.push(setInterval(() => { if ($('#pvTimer') && durSeconds() >= 60) $('#pvTimer').innerHTML = timer(unlockAt()); }, 1000));
  go.onclick = async () => {
    if (!(await guard())) return;
    const a = parseAmt(tok); if (!a || !tok) return;
    const un = unlockAt();
    if (un <= nowS() + 30) return toast('La date de déverrouillage doit être dans le futur', 'err');
    go.disabled = true; go.textContent = 'En cours…';
    try {
      await ensureChain();
      const t = erc20(tok.address, S.signer);
      if ((await t.allowance(S.account, lockerAddr())) < a) await sendTx(`Approve ${tok.symbol}`, () => t.approve(lockerAddr(), a));
      const label = $('#label').value.trim().slice(0, 64);
      const finalUnlock = S.dur.mode === 'date' ? un : nowS() + durSeconds(); // recalculé au moment de signer
      await sendTx(`Lock ${fmt(a, tok.decimals)} ${tok.symbol} · ${human(finalUnlock - nowS())}`, () => locker(S.signer).lock(tok.address, a, BigInt(finalUnlock), label));
      location.hash = '#/locks';
    } catch (e) { $('#msg').className = 'msg bad'; $('#msg').textContent = errMsg(e); refreshAllowance(); }
  };
}

/* ─────────────────────────── MES LOCKS ─────────────────────────── */
async function metasFor(locks) {
  const m = {};
  await Promise.all([...new Set(locks.map((l) => l.token))].map(async (a) => { m[a] = await tokenMeta(a).catch(() => ({ address: a, symbol: '???', decimals: 18 })); }));
  return m;
}
function lockCard(id, l, t) {
  const now = Date.now() / 1000, total = Number(l.unlockAt) - Number(l.lockedAt);
  const pct = l.withdrawn ? 100 : Math.min(100, Math.max(0, ((now - Number(l.lockedAt)) / total) * 100));
  const unlocked = Number(l.unlockAt) <= now;
  const status = l.withdrawn ? '<span class="r lamp off"><i></i>retiré</span>' : unlocked ? '<span class="r lamp on"><i></i>déverrouillé</span>' : '<span class="r lamp on"><i></i>verrouillé</span>';
  return `<div class="card ${l.withdrawn ? '' : 'lit'}">
    <h2>${ticon(t, 18)} ${esc(t.symbol)} · #${id} ${status}</h2>
    <div class="lbl" style="margin-bottom:8px">${l.withdrawn ? 'lock clôturé' : 'temps restant'}</div>
    <div data-timer="${l.unlockAt}" data-wd="${l.withdrawn ? 1 : ''}">${l.withdrawn ? '<span class="timer" style="color:var(--deep)">RETIRÉ</span>' : timer(l.unlockAt)}</div>
    <div data-gauge="${l.lockedAt}:${l.unlockAt}:${l.withdrawn ? 1 : 0}">${gauge(pct, 20, 'lit')}</div>
    <div class="legend"><span>${dt(l.lockedAt)}</span><span>${dt(l.unlockAt)}</span></div>
    <div style="margin-top:10px">${rowsHTML([['Montant', `${fmt(l.amount, t.decimals)} ${esc(t.symbol)}`], ['Durée totale', human(total)], ['Libellé', l.label ? esc(l.label) : '·']])}</div>
    ${l.withdrawn ? '' : `<div class="acts">${unlocked ? `<button class="btn lit" data-w="${id}">Retirer</button>` : ''}<button class="btn ghost" data-e="${id}" data-u="${l.unlockAt}">Prolonger</button><button class="btn ghost" data-t="${id}">Transférer</button></div>`}
  </div>`;
}
function tickLocks() {
  timers.push(setInterval(() => {
    $$('[data-timer]').forEach((el) => { if (!el.dataset.wd) el.innerHTML = timer(el.dataset.timer); });
    $$('[data-gauge]').forEach((el) => { const [a, b, w] = el.dataset.gauge.split(':').map(Number); el.innerHTML = gauge(w ? 100 : Math.min(100, Math.max(0, ((Date.now() / 1000 - a) / (b - a)) * 100)), 20, 'lit'); });
    $$('[data-left]').forEach((el) => (el.textContent = leftShort(el.dataset.left)));
  }, 1000));
}
function bindLockActions(reload) {
  $$('[data-w]').forEach((b) => (b.onclick = async () => { try { await ensureChain(); await sendTx(`Retrait du lock #${b.dataset.w}`, () => locker(S.signer).withdraw(BigInt(b.dataset.w))); reload(); } catch {} }));
  $$('[data-e]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.e, cur = Number(b.dataset.u);
    const opts = [['+7 J', 7 * 86400], ['+1 mois', 2592000], ['+3 mois', 7776000], ['+6 mois', 15552000], ['+1 an', 31536000], ['+2 ans', 63072000]];
    modal(`Prolonger le lock #${id}`, `
      ${rowsHTML([['Déverrouillage actuel', dt(cur)], ['Nouveau', '·', 'nd2']])}
      <div class="field"><label>Ajouter</label><div class="durs">${opts.map(([l, s]) => `<button data-s="${s}">${l}</button>`).join('')}</div>
      <div class="or">ou date précise</div><div class="inp"><input type="datetime-local" id="nd"></div></div>
      <button class="btn full lit" id="ok">Prolonger</button><p class="muted" style="font-size:12.5px;margin:10px 0 0">La nouvelle date doit être après l'actuelle.</p>`, (r, close) => {
      let target = 0;
      const base = Math.max(cur, nowS());
      const show = () => ($('#nd2', r).textContent = target ? `${dt(target)} (${human(target - cur)} de plus)` : '·');
      $$('.durs button', r).forEach((x) => (x.onclick = () => { $$('.durs button', r).forEach((y) => y.classList.remove('on')); x.classList.add('on'); target = base + Number(x.dataset.s); $('#nd', r).value = toLocal(target); show(); }));
      $('#nd', r).oninput = () => { $$('.durs button', r).forEach((y) => y.classList.remove('on')); target = Math.floor(new Date($('#nd', r).value).getTime() / 1000) || 0; show(); };
      $('#ok', r).onclick = async () => {
        if (!target || target <= cur) return toast('Choisis une date après le déverrouillage actuel', 'err');
        close();
        try { await ensureChain(); await sendTx(`Prolongation du lock #${id}`, () => locker(S.signer).extend(BigInt(id), BigInt(target))); reload(); } catch {}
      };
    });
  }));
  $$('[data-t]').forEach((b) => (b.onclick = () => {
    const id = b.dataset.t;
    modal(`Transférer le lock #${id}`, `<p style="margin:0 0 12px;font-size:14px">Le nouveau propriétaire sera <em>le seul</em> à pouvoir retirer ces tokens. Vérifie l'adresse deux fois.</p><div class="inp sm"><input id="to" placeholder="0x…"></div><button class="btn full" id="ok" style="margin-top:12px">Transférer</button>`, (r, close) => {
      $('#ok', r).onclick = async () => {
        const to = $('#to', r).value.trim();
        if (!isAddr(to)) return toast('Adresse invalide', 'err');
        close();
        try { await ensureChain(); await sendTx(`Transfert du lock #${id}`, () => locker(S.signer).transferLock(BigInt(id), ethers.getAddress(to))); reload(); } catch {}
      };
    });
  }));
}
async function viewMyLocks() {
  const g = gen;
  if (!lockerAddr()) { screen(noLocker() + foot()); bindFoot(); return; }
  if (!S.account) { screen(`<div class="card"><h2>Mes locks</h2><p>Connecte ton wallet pour voir tes locks et leur temps restant.</p><button class="btn full" id="c">Connect</button></div>${foot()}`); $('#c').onclick = openConnect; bindFoot(); return; }
  screen(`<div class="card"><h2>Mes locks <a class="r btn sm lit" href="#/lock">+ Nouveau lock</a></h2><div class="empty">lecture du coffre…</div></div>`);
  try {
    const L = locker();
    const ids = [...new Set((await L.getLockIdsByOwner(S.account)).map(Number))].reverse();
    const locks = ids.length ? await L.getLocks(ids) : [];
    if (g !== gen) return;
    const own = ids.map((id, i) => [id, locks[i]]).filter(([, l]) => l.owner.toLowerCase() === S.account.toLowerCase());
    own.sort((a, b) => (a[1].withdrawn - b[1].withdrawn) || Number(a[1].unlockAt) - Number(b[1].unlockAt));
    const m = await metasFor(own.map((x) => x[1]));
    if (g !== gen) return;
    const active = own.filter(([, l]) => !l.withdrawn);
    screen(`<div class="card"><h2>Mes locks <a class="r btn sm lit" href="#/lock">+ Nouveau lock</a></h2>
        <div class="duo" style="margin:0"><div class="stat"><span class="k">Locks actifs</span><span class="v lit">${active.length}</span></div><div class="stat"><span class="k">Prochain déverrouillage</span><span class="v">${active.length ? `<span data-left="${active[0][1].unlockAt}">${leftShort(active[0][1].unlockAt)}</span>` : '·'}</span></div></div></div>
      ${own.length ? `<div class="locks">${own.map(([id, l]) => lockCard(id, l, m[l.token])).join('')}</div>` : `<div class="card"><div class="empty">Aucun lock pour ${short(S.account)} sur ${esc(chain().name)}.</div></div>`}
      ${foot()}`);
    bindFoot(); bindLockActions(refresh); tickLocks();
  } catch (e) { screen(`<div class="card"><h2>Mes locks</h2><div class="msg bad">Erreur de lecture : ${esc(errMsg(e))}</div></div>`); }
}

/* ─────────────────────────── EXPLORER ─────────────────────────── */
async function tableHTML(ids, locks) {
  const m = await metasFor(locks);
  const now = Date.now() / 1000;
  return `<div class="scroll"><table><thead><tr><th>#</th><th>Token</th><th>Montant</th><th>Propriétaire</th><th>Durée</th><th>Restant</th><th>Progression</th><th>Statut</th></tr></thead><tbody>${locks.map((l, i) => {
    const t = m[l.token], total = Number(l.unlockAt) - Number(l.lockedAt);
    const pct = l.withdrawn ? 100 : Math.min(100, Math.max(0, ((now - Number(l.lockedAt)) / total) * 100));
    const st = l.withdrawn ? ['wd', 'retiré'] : Number(l.unlockAt) <= now ? ['un', 'libre'] : ['lk', 'verrouillé'];
    return `<tr><td class="muted">${Number(ids[i])}</td><td><a href="#/explorer/${l.token}" style="display:flex;align-items:center;gap:8px">${ticon(t, 16)}${esc(t.symbol)}</a></td><td>${fmt(l.amount, t.decimals)}</td><td><a class="lnk" href="${addrUrl(l.owner)}" target="_blank" rel="noopener">${short(l.owner)}</a></td><td>${human(total)}</td><td data-left="${l.unlockAt}">${l.withdrawn ? '·' : leftShort(l.unlockAt)}</td><td><div class="mini">${Array.from({ length: 10 }, (_, k) => `<i class="${(k + 0.5) * 10 <= pct ? 'on' : ''}"></i>`).join('')}</div></td><td class="kind ${st[0]}">${st[1]}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
async function viewExplorer(r) {
  const g = gen;
  const q = r.arg && isAddr(r.arg) ? ethers.getAddress(r.arg) : '';
  screen(`<div class="card"><h2>Explorer</h2>
      <form id="sf" style="display:flex;gap:8px"><div class="inp sm" style="flex:1"><input id="sq" placeholder="adresse d'un token 0x…" value="${q}"></div><button class="btn ghost">Chercher</button></form></div>
    <div id="tokInfo"></div><div class="card" id="tbl"><h2>${q ? 'Locks de ce token' : 'Locks récents'}</h2><div class="empty">lecture…</div></div>${foot()}`);
  bindFoot();
  $('#sf').onsubmit = (e) => { e.preventDefault(); const v = $('#sq').value.trim(); location.hash = isAddr(v) ? '#/explorer/' + v : '#/explorer'; };
  if (!lockerAddr()) { $('#tbl').outerHTML = noLocker(); return; }
  try {
    const L = locker();
    let ids, locks;
    if (q) {
      const t = await tokenMeta(q);
      const [tl, tb, dead, sup] = await Promise.all([L.totalLocked(q), L.totalBurned(q), erc20(q).balanceOf(DEAD).catch(() => 0n), erc20(q).totalSupply().catch(() => 0n)]);
      const pc = (x) => (sup > 0n ? Number((x * 10000n) / sup) / 100 : 0);
      if (g !== gen) return;
      $('#tokInfo').innerHTML = `<div class="card hero"><h2>${ticon(t, 18)} ${esc(t.name)} · ${esc(t.symbol)} <a class="r lnk" style="font-family:var(--mono);font-size:11px;text-transform:none" href="${tokUrl(q)}" target="_blank" rel="noopener">${short(q)}</a></h2>
        <div class="duo"><div><div class="big lit">${compact(tl, t.decimals)}</div><div class="unit">verrouillé · ${pc(tl).toFixed(2)} % du supply</div></div><div><div class="big fire">${compact(dead, t.decimals)}</div><div class="unit">à 0x…dEaD · ${pc(dead).toFixed(2)} % du supply</div></div></div>
        ${gauge(pc(tl) + pc(dead), 24, 'lit')}
        <div class="legend"><span>verrouillé + brûlé</span><span>supply ${compact(sup, t.decimals)} · brûlé via obsyd ${compact(tb, t.decimals)}</span></div></div>`;
      ids = (await L.getLockIdsByToken(q)).map(Number).reverse().slice(0, 200);
      locks = ids.length ? await L.getLocks(ids) : [];
    } else [ids, locks] = await L.getRecentLocks(0, 50);
    if (g !== gen) return;
    $('#tbl').innerHTML = `<h2>${q ? 'Locks de ce token' : 'Locks récents'}</h2>` + (ids.length ? await tableHTML(ids, locks) : `<div class="empty">Aucun lock pour l'instant. <a class="lnk" href="#/lock">Créer le premier</a></div>`);
    tickLocks();
  } catch (e) { $('#tbl').innerHTML = `<h2>Erreur</h2><div class="msg bad">${esc(errMsg(e))}</div>`; }
}

/* ─────────────────────────── CONTRAT ─────────────────────────── */
function viewDeploy() {
  const rows = Object.values(CHAINS).map((c) => [esc(c.name), lockerAddr(c.id) ? (c.explorer ? `<a target="_blank" rel="noopener" href="${c.explorer}/address/${lockerAddr(c.id)}">${short(lockerAddr(c.id))}</a>` : short(lockerAddr(c.id))) + (CONFIG.lockers[c.id] ? '' : ' (local)') : 'non configuré']);
  screen(`<div class="cols"><div class="card lit">
      <h2>Contrat ObsydLocker</h2>
      <p>Immuable : pas de propriétaire, pas de frais, pas de fonction d'urgence. Les tokens verrouillés ne sortent qu'au propriétaire du lock, après la date.</p>
      ${rowsHTML(rows)}
      <div class="field"><label>Déployer sur ${esc(chain().name)}</label><button class="btn full" id="dep">${S.account ? `Déployer sur ${esc(chain().name)}` : 'Connect'}</button></div>
      <div class="field"><label>…ou utiliser une adresse existante</label><div style="display:flex;gap:8px"><div class="inp sm" style="flex:1"><input id="ex" placeholder="0x…"></div><button class="btn ghost" id="use">Utiliser</button></div></div>
      <div id="out"></div></div>
    <div class="card"><h2>Mettre en ligne</h2>
      <p>1 · Déploie le contrat ici avec ton wallet (un peu de HYPE pour le gas).</p>
      <p>2 · Colle l'adresse dans <code>CONFIG.lockers</code> en haut de <code>src/app.js</code>.</p>
      <p>3 · Lance <code>npm run build</code> et pousse sur GitHub. Vercel republie le site.</p>
      <p><small>Sans l'étape 2, l'adresse n'est connue que de ton navigateur.</small></p></div></div>${foot()}`);
  bindFoot();
  const out = (addr) => ($('#out').innerHTML = `<div class="msg ok">Contrat actif dans ce navigateur. Ligne à coller dans CONFIG.lockers :<br><code>${S.chainId}: '${addr}',</code></div>`);
  $('#dep').onclick = async () => {
    if (!(await guard())) return;
    try {
      await ensureChain();
      const f = new ethers.ContractFactory(LOCKER.abi, LOCKER.bytecode, S.signer);
      let c;
      const rc = await sendTx('Déploiement ObsydLocker', async () => { c = await f.deploy(); return c.deploymentTransaction(); });
      const addr = rc.contractAddress || (await c.getAddress());
      ls.set('locker:' + S.chainId, addr);
      viewDeploy(); out(addr);
    } catch {}
  };
  $('#use').onclick = async () => {
    const v = $('#ex').value.trim();
    if (!isAddr(v)) return toast('Adresse invalide', 'err');
    try {
      if ((await readProvider().getCode(v)) === '0x') return toast(`Aucun contrat à cette adresse sur ${esc(chain().name)}`, 'err');
      await new ethers.Contract(v, LOCKER.abi, readProvider()).locksCount();
      ls.set('locker:' + S.chainId, ethers.getAddress(v));
      toast('Contrat configuré'); viewDeploy(); out(ethers.getAddress(v));
    } catch { toast("Ce contrat n'est pas un ObsydLocker", 'err'); }
  };
}

function viewDocs() {
  screen(`<div class="card hero"><h2>Comment marche Obsyd</h2><div class="spec">
    <p><em>Burn.</em> Les tokens partent à <code>0x…dEaD</code>, une adresse sans clé. Pour les ERC-20 le burn passe par le contrat (approve puis burn) pour être compté. Le HYPE natif part en transfert direct.</p>
    <p><em>Lock.</em> Tu choisis une durée (1 jour à 2 ans, durée exacte en minutes/heures/jours/semaines/mois/ans, ou une date précise). Avant la date, personne ne peut retirer. Après, seul le propriétaire du lock le peut.</p>
    <p><em>Prolonger, ajouter, transférer.</em> Un lock peut être prolongé, recevoir plus de tokens, ou changer de propriétaire. Jamais être avancé.</p>
    <p><em>Réseaux.</em> Elysium (99901) et HyperEVM (999). Change de réseau avec la puce en haut à gauche.</p>
    <p><em>Sécurité.</em> Pas d'admin, pas de proxy, pas de frais. Obsyd ne demande jamais ta seed phrase.</p>
  </div></div>${foot()}`);
  bindFoot();
}

/* ── la police pixel n'a pas les majuscules accentuées : on les retire dans les labels ── */
const PIXEL_SEL = '.k,.lbl,.field>label,h2,.unit,.legend,.btn:not(.acct),.chip,.lamp,.nav span,th,td.kind,.durs button,.or,.mh,.ddm button,.li .s,.timer,.foot,.tok .car';
const strip = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function stripTexts(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { const v = strip(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
}
function deaccent(root) {
  if (!root || root.nodeType !== 1) return;
  if (root.closest(PIXEL_SEL)) return stripTexts(root);
  root.querySelectorAll(PIXEL_SEL).forEach(stripTexts);
}
new MutationObserver((ms) => { for (const m of ms) deaccent(m.type === 'characterData' ? m.target.parentElement : m.target); })
  .observe(document.body, { childList: true, subtree: true, characterData: true });
deaccent(document.body);

/* ═══════════════════════════ DÉMARRAGE ═══════════════════════════ */
async function pollBlock() { try { $('#blockNo').textContent = (await readProvider().getBlockNumber()).toLocaleString('en-US'); } catch { $('#blockNo').textContent = '·'; } }
try { mountScene($('#stage')); } catch (e) { console.warn('scene', e); }
setInterval(pollBlock, 4000);
refresh(); pollBlock();
setTimeout(() => {
  const last = ls.get('wallet', null); if (!last) return;
  const w = walletList().find((x) => x.info.rdns === last) || walletList()[0];
  if (w) connect(w, true);
}, 350);
