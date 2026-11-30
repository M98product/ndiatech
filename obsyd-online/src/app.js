import { ethers } from 'ethers';
import LOCKER from '../build/ObsydLocker.json';

/* ═══════════════════════════ CONFIG ═══════════════════════════
   Après avoir déployé ObsydLocker (page #/deploy), colle l'adresse ici
   pour que tous les visiteurs l'utilisent.                          */
const CONFIG = {
  lockers: {
    99901: '', // Elysium mainnet
    999: '',   // HyperEVM
  },
  deployBlocks: { 99901: 0, 999: 0 },
};

const DEAD = '0x000000000000000000000000000000000000dEaD';
const NATIVE = 'native';

const CHAINS = {
  99901: {
    id: 99901, key: 'elysium', name: 'Elysium', short: 'ELY', color: '#ff6a2b',
    rpc: 'https://rpc.elysium.kinetiq.xyz', explorer: 'https://elysium.kinetiq.xyz',
    native: { symbol: 'HYPE', name: 'HYPE', decimals: 18 },
    tokenApis: [
      (a) => `https://elysium.kinetiq.xyz/api/explorer/mainnet/etherscan?module=account&action=tokenlist&address=${a}`,
      (a) => `https://elysium.kinetiq.xyz/api?module=account&action=tokenlist&address=${a}`,
    ],
    defaultTokens: [],
  },
  999: {
    id: 999, key: 'hyperevm', name: 'HyperEVM', short: 'HEVM', color: '#3fe0c5',
    rpc: 'https://rpc.hyperliquid.xyz/evm', explorer: 'https://hyperevmscan.io',
    native: { symbol: 'HYPE', name: 'HYPE', decimals: 18 },
    tokenApis: [],
    defaultTokens: ['0x5555555555555555555555555555555555555555'], // WHYPE
  },
};
const DEV = new URLSearchParams(location.search).has('dev');
if (DEV) {
  CHAINS[1337] = {
    id: 1337, key: 'local', name: 'Localhost', short: 'LOC', color: '#8b6cff',
    rpc: 'http://127.0.0.1:8545', explorer: '', native: { symbol: 'ETH', name: 'ETH', decimals: 18 }, tokenApis: [], defaultTokens: [],
  };
}

const ERC20 = [
  'function name() view returns (string)', 'function symbol() view returns (string)', 'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)', 'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)', 'function transfer(address,uint256) returns (bool)', 'function totalSupply() view returns (uint256)',
];

/* ═══════════════════════════ STATE ═══════════════════════════ */
const ls = {
  get(k, d) { try { const v = localStorage.getItem('obsyd:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('obsyd:' + k, JSON.stringify(v)); } catch {} },
};
const S = {
  chainId: ls.get('chain', DEV ? 1337 : 99901),
  wallets: new Map(), // rdns -> {info, provider}
  eip: null, walletInfo: null, browser: null, signer: null, account: null, walletChain: null,
  reads: {},
  tokenCache: ls.get('tokens', {}), // `${chain}:${addr}` -> {address,symbol,name,decimals}
  burnToken: NATIVE, lockToken: null,
  balances: {},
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

/* ═══════════════════════════ UTILS ═══════════════════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = (a) => (a ? a.slice(0, 6) + '…' + a.slice(-4) : '');
const isAddr = (a) => ethers.isAddress(a);
function fmt(v, dec = 18, max = 4) {
  if (v == null) return '—';
  const s = ethers.formatUnits(v, dec);
  const [i, f = ''] = s.split('.');
  const n = Number(s);
  if (n !== 0 && Math.abs(n) < 10 ** -max) return '<0.' + '0'.repeat(max - 1) + '1';
  const fi = BigInt(i).toLocaleString('en-US');
  const ff = f.slice(0, n >= 1e6 ? 0 : max).replace(/0+$/, '');
  return ff ? fi + '.' + ff : fi;
}
function compact(v, dec = 18) {
  const n = Number(ethers.formatUnits(v ?? 0n, dec));
  return Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
}
const dt = (s) => new Date(Number(s) * 1000).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
function left(s) {
  let d = Number(s) - Date.now() / 1000;
  if (d <= 0) return 'Déverrouillé';
  const D = Math.floor(d / 86400); d -= D * 86400; const H = Math.floor(d / 3600); d -= H * 3600; const M = Math.floor(d / 60);
  return D > 0 ? `${D}j ${H}h` : H > 0 ? `${H}h ${M}m` : `${M}m ${Math.floor(d % 60)}s`;
}
const txUrl = (h) => (chain().explorer ? `${chain().explorer}/tx/${h}` : '');
const addrUrl = (a) => (chain().explorer ? `${chain().explorer}/address/${a}` : '');
const tokUrl = (a) => (chain().explorer ? `${chain().explorer}/token/${a}` : '');
function hue(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function ticon(t, size = 26) {
  if (!t) return `<span class="ticon" style="width:${size}px;height:${size}px;background:#2a2a36">?</span>`;
  if (t.address === NATIVE) return `<span class="ticon" style="width:${size}px;height:${size}px;background:linear-gradient(135deg,#3fe0c5,#118a77);color:#04231d">H</span>`;
  const h = hue(t.address);
  return `<span class="ticon" style="width:${size}px;height:${size}px;background:linear-gradient(135deg,hsl(${h} 70% 55%),hsl(${(h + 40) % 360} 70% 35%))">${esc((t.symbol || '?').slice(0, 2).toUpperCase())}</span>`;
}
function chainIcon(c, size = 18) {
  return `<span class="ticon" style="width:${size}px;height:${size}px;font-size:${size * 0.42}px;background:${c.color};color:#0a0a0f">${c.short[0]}</span>`;
}
function errMsg(e) {
  if (!e) return 'Erreur inconnue';
  if (e.code === 'ACTION_REJECTED' || e.code === 4001 || e?.info?.error?.code === 4001) return 'Transaction refusée dans le wallet';
  if (e.revert?.name) {
    const m = { StillLocked: 'Encore verrouillé', NotOwner: "Vous n'êtes pas propriétaire de ce lock", BadUnlock: 'Date de déverrouillage invalide', AlreadyWithdrawn: 'Déjà retiré', TransferFailed: 'Transfert du token échoué', ZeroAmount: 'Montant nul' };
    return m[e.revert.name] || e.revert.name;
  }
  return e.shortMessage || e.reason || e.message || String(e);
}

/* ═══════════════════════════ TOASTS / MODAL ═══════════════════════════ */
function toast(msg, kind = 'ok', ms = 6000) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span class="ic">${kind === 'ok' ? '✓' : kind === 'err' ? '!' : ''}</span><span class="t">${msg}</span>`;
  $('#toasts').appendChild(el);
  const api = {
    set(m, k) { el.className = 'toast ' + k; el.querySelector('.ic').textContent = k === 'ok' ? '✓' : k === 'err' ? '!' : ''; el.querySelector('.t').innerHTML = m; if (k !== 'pend') setTimeout(() => el.remove(), ms); },
    close() { el.remove(); },
  };
  if (kind !== 'pend') setTimeout(() => el.remove(), ms);
  return api;
}
async function sendTx(label, fn) {
  const t = toast(`${label} — confirmez dans votre wallet…`, 'pend');
  try {
    const tx = await fn();
    const link = txUrl(tx.hash) ? ` <a href="${txUrl(tx.hash)}" target="_blank" rel="noopener">Voir</a>` : '';
    t.set(`${label} — en attente de confirmation…${link}`, 'pend');
    const rc = await tx.wait();
    if (rc.status !== 1) throw new Error('Transaction échouée');
    t.set(`${label} — confirmé ✓${link}`, 'ok');
    return rc;
  } catch (e) {
    console.error(e);
    t.set(`${label} — ${esc(errMsg(e))}`, 'err');
    throw e;
  }
}
function modal(title, body, onMount) {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="ov"><div class="modal"><div class="mh"><span>${title}</span><button class="x" data-close>✕</button></div><div class="mb">${body}</div></div></div>`;
  const close = () => (root.innerHTML = '');
  root.querySelector('.ov').addEventListener('mousedown', (e) => { if (e.target.classList.contains('ov')) close(); });
  root.querySelector('[data-close]').onclick = close;
  onMount?.(root, close);
  return close;
}

/* ═══════════════════════════ WALLET ═══════════════════════════ */
window.addEventListener('eip6963:announceProvider', (e) => {
  const { info, provider } = e.detail || {};
  if (info?.rdns && provider) S.wallets.set(info.rdns, { info, provider });
});
window.dispatchEvent(new Event('eip6963:requestProvider'));

function walletList() {
  const list = [...S.wallets.values()];
  if (!list.length && window.ethereum) list.push({ info: { rdns: 'injected', name: 'Wallet du navigateur', icon: '' }, provider: window.ethereum });
  return list;
}

function openConnect() {
  const list = walletList();
  const body = list.length
    ? list.map((w, i) => `<button class="li" data-i="${i}">${w.info.icon ? `<img src="${esc(w.info.icon)}" alt="">` : `<span class="ticon" style="width:34px;height:34px;border-radius:9px;background:#2a2a36">W</span>`}<div><div class="n">${esc(w.info.name)}</div><div class="s">Détecté</div></div></button>`).join('')
    : `<div class="note" style="text-align:left;margin:0">Aucun wallet EVM détecté. Installez <a class="lnk" href="https://rabby.io" target="_blank" rel="noopener">Rabby</a>, <a class="lnk" href="https://metamask.io" target="_blank" rel="noopener">MetaMask</a> ou un autre wallet compatible, puis rechargez la page.<br><br>Sur mobile, ouvrez obsyd.online depuis le navigateur intégré de votre wallet.</div>`;
  modal('Connecter un wallet', body + `<p class="note">En vous connectant, vous acceptez que toutes les opérations soient exécutées on-chain et soient irréversibles (burn).</p>`, (root, close) => {
    $$('.li', root).forEach((b) => (b.onclick = async () => { close(); await connect(list[+b.dataset.i]); }));
  });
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
    if (!silent) toast(`Connecté : ${short(S.account)}`);
    if (CHAINS[S.walletChain] && S.walletChain !== S.chainId && !silent) setChain(S.walletChain, false);
    refresh();
  } catch (e) {
    if (!silent) toast(esc(errMsg(e)), 'err');
  }
}
function disconnect() {
  S.eip = S.browser = S.signer = S.account = S.walletInfo = null; S.walletChain = null;
  ls.set('wallet', null);
  refresh();
}
async function ensureChain() {
  if (!S.account) { openConnect(); throw new Error('Wallet non connecté'); }
  if (S.walletChain === S.chainId) return;
  await switchWallet(S.chainId);
  if (S.walletChain !== S.chainId) throw new Error(`Passez sur ${chain().name}`);
}
async function switchWallet(id) {
  const c = CHAINS[id];
  const hex = '0x' + id.toString(16);
  try {
    await S.eip.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  } catch (e) {
    if (e.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized|not added|unknown chain/i.test(e.message || '')) {
      await addChain(id);
    } else throw e;
  }
  S.walletChain = Number(await S.eip.request({ method: 'eth_chainId' }));
  S.browser = new ethers.BrowserProvider(S.eip, 'any');
  S.signer = await S.browser.getSigner(S.account);
}
async function addChain(id) {
  const c = CHAINS[id];
  const prov = S.eip || window.ethereum;
  if (!prov) { openConnect(); return; }
  await prov.request({
    method: 'wallet_addEthereumChain',
    params: [{ chainId: '0x' + id.toString(16), chainName: c.name, nativeCurrency: c.native, rpcUrls: [c.rpc], blockExplorerUrls: c.explorer ? [c.explorer] : [] }],
  });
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
function savedTokens(id = S.chainId) {
  return Object.entries(S.tokenCache).filter(([k]) => k.startsWith(id + ':')).map(([, v]) => v);
}
async function balanceOf(t) {
  if (!S.account || !t) return null;
  try {
    return t.address === NATIVE ? await readProvider().getBalance(S.account) : await erc20(t.address).balanceOf(S.account);
  } catch { return null; }
}
async function discoverTokens() {
  if (!S.account) return [];
  const found = [];
  for (const api of chain().tokenApis) {
    try {
      const r = await fetch(api(S.account), { signal: AbortSignal.timeout(6000) });
      const j = await r.json();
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
  const body = `
    <input class="field mono" id="tq" placeholder="Coller l'adresse du contrat (0x…) ou rechercher" autocomplete="off" spellcheck="false">
    <div id="tl" style="margin-top:10px"></div>
    <p class="note">Le token n'apparaît pas ? Collez son adresse de contrat ${esc(chain().name)} ci-dessus.</p>`;
  modal('Choisir un token', body, async (root, close) => {
    const q = $('#tq', root), tl = $('#tl', root);
    let all = [];
    const draw = async () => {
      const v = q.value.trim().toLowerCase();
      let list = all.filter((t) => !v || t.symbol.toLowerCase().includes(v) || t.name.toLowerCase().includes(v) || t.address.toLowerCase() === v);
      if (isAddr(v) && !list.length) {
        tl.innerHTML = `<div class="muted" style="padding:10px">Lecture du contrat…</div>`;
        try { const t = await tokenMeta(v); list = [t]; all.push(t); } catch { tl.innerHTML = `<div class="muted" style="padding:10px">Adresse invalide ou pas un ERC-20 sur ${esc(chain().name)}.</div>`; return; }
      }
      tl.innerHTML = list.length ? list.map((t, i) => `<button class="li" data-a="${t.address}">${ticon(t, 34)}<div><div class="n">${esc(t.symbol)}</div><div class="s">${t.address === NATIVE ? 'Natif' : esc(t.name) + ' · ' + short(t.address)}</div></div><div class="r" data-b="${t.address}">${S.account ? '…' : ''}</div></button>`).join('') : `<div class="muted" style="padding:10px">Aucun token. Collez une adresse de contrat.</div>`;
      $$('.li', tl).forEach((b) => (b.onclick = () => { close(); onPick(all.find((t) => t.address === b.dataset.a)); }));
      for (const t of list) balanceOf(t).then((b) => { const el = tl.querySelector(`[data-b="${t.address}"]`); if (el) el.textContent = b == null ? '' : fmt(b, t.decimals); });
    };
    all = [...(allowNative ? [await tokenMeta(NATIVE)] : []), ...savedTokens()];
    draw();
    q.focus();
    q.oninput = draw;
    discoverTokens().then((ts) => { for (const t of ts) if (!all.find((x) => x.address === t.address)) all.push(t); if (document.body.contains(tl)) draw(); });
  });
}

/* ═══════════════════════════ HEADER ═══════════════════════════ */
function setChain(id, user = true) {
  if (!CHAINS[id]) return;
  S.chainId = id; ls.set('chain', id);
  if (user && S.account && S.walletChain !== id) switchWallet(id).then(refresh).catch((e) => toast(esc(errMsg(e)), 'err'));
  S.burnToken = NATIVE; S.lockToken = null;
  refresh();
}
function renderHeader() {
  const c = chain();
  $('#netIcon').innerHTML = chainIcon(c);
  $('#netName').textContent = c.name;
  $('#netFoot').textContent = c.name;
  $('#addChainLink').textContent = `Ajouter ${c.name} au wallet`;
  $('#netMenu').innerHTML = Object.values(CHAINS).map((x) => `<button data-c="${x.id}">${chainIcon(x, 20)} ${esc(x.name)} <span class="muted mono" style="margin-left:auto;font-size:11px">${x.id}</span></button>`).join('');
  $$('#netMenu button').forEach((b) => (b.onclick = () => { $('#netMenu').classList.add('hide'); setChain(+b.dataset.c); }));
  const cb = $('#connectBtn');
  if (S.account) {
    const wrong = S.walletChain !== S.chainId;
    cb.className = 'btn ' + (wrong ? 'btn-p' : 'btn-s');
    cb.innerHTML = wrong ? `Passer sur ${esc(c.name)}` : `${S.walletInfo?.icon ? `<img src="${esc(S.walletInfo.icon)}" width="18" height="18" style="border-radius:5px">` : ''}<span class="mono">${short(S.account)}</span>`;
    $('#acctMenu').innerHTML = `
      <button data-a="copy">Copier l'adresse</button>
      ${addrUrl(S.account) ? `<button data-a="exp">Voir sur l'explorer</button>` : ''}
      <button data-a="locks">Mes locks</button>
      <button data-a="off" style="color:var(--err)">Déconnecter</button>`;
  } else {
    cb.className = 'btn btn-p'; cb.textContent = 'Connect';
  }
  $$('nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === route().name));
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
document.addEventListener('click', () => { $('#netMenu').classList.add('hide'); $('#acctMenu').classList.add('hide'); $('#nav').classList.remove('open'); });
$('#burger').onclick = (e) => { e.stopPropagation(); $('#nav').classList.toggle('open'); };
$('#addChainLink').onclick = (e) => { e.preventDefault(); addChain(S.chainId).then(() => toast(`${chain().name} ajouté au wallet`)).catch((er) => toast(esc(errMsg(er)), 'err')); };

/* ═══════════════════════════ ROUTER ═══════════════════════════ */
function route() {
  const [, name = 'burn', arg] = (location.hash || '#/burn').split('/');
  return { name: name || 'burn', arg };
}
let timers = [];
function refresh() {
  timers.forEach(clearInterval); timers = [];
  renderHeader();
  const r = route();
  const views = { burn: viewSwap, lock: viewSwap, locks: viewMyLocks, explorer: viewExplorer, stats: viewStats, deploy: viewDeploy, docs: viewDocs };
  (views[r.name] || viewSwap)(r);
}
window.addEventListener('hashchange', refresh);

const noLocker = () => `<div class="warn v">Le contrat ObsydLocker n'est pas encore configuré sur ${esc(chain().name)}. <a class="lnk" href="#/deploy">Déployer / configurer →</a></div>`;
const ICON_FIRE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2s5 4.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 1-3.5S8 11 10 12c0-4 2-10 2-10Zm0 20a7 7 0 0 0 7-7c0-2-1-4-1-4s-.5 2-2 2.5A6.9 6.9 0 0 1 12 22Z"/></svg>`;
const ICON_LOCK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;

/* ─────────────────────── BURN / LOCK card ─────────────────────── */
async function viewSwap(r) {
  const mode = r.name === 'lock' ? 'lock' : 'burn';
  const app = $('#app');
  app.innerHTML = `
    <div class="hero"><h1>${mode === 'burn' ? 'Brûlez vos tokens <em>pour toujours</em>' : 'Verrouillez vos tokens <em>en toute confiance</em>'}</h1>
    <p>${mode === 'burn' ? `Envoi définitif vers <span class="mono">0x…dEaD</span>, vérifiable on-chain sur ${esc(chain().name)}.` : `Lock à durée fixe via un contrat immuable, sans admin et sans frais.`}</p></div>
    <div class="card">
      <div class="tabs"><button data-t="burn" class="${mode === 'burn' ? 'on' : ''}">${ICON_FIRE} Burn</button><button data-t="lock" class="${mode === 'lock' ? 'on' : ''}">${ICON_LOCK} Lock</button></div>
      <div id="cardBody"></div>
    </div>`;
  $$('.tabs button', app).forEach((b) => (b.onclick = () => (location.hash = '#/' + b.dataset.t)));
  mode === 'burn' ? burnCard() : lockCard();
}

function amountBox(label, tok, bal, extraRight = '') {
  return `<div class="box">
    <div class="boxh"><span>${label}</span><span class="row" style="gap:6px">${chainIcon(chain(), 16)} ${esc(chain().name)}</span></div>
    <div class="row"><input class="amt" id="amt" inputmode="decimal" placeholder="0" autocomplete="off">
      <button class="tokbtn" id="tokBtn">${tok ? ticon(tok) + esc(tok.symbol) : '<span class="ticon" style="background:#2a2a36">?</span>Choisir'} <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg></button></div>
    <div class="sub"><span class="mono" id="usd">${extraRight}</span><span>Solde : <span class="mono" id="bal">${S.account ? (bal == null ? '…' : fmt(bal, tok?.decimals)) : '—'}</span>${S.account && tok ? '<button class="max" id="maxBtn">MAX</button>' : ''}</span></div>
  </div>`;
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
    if (tok.address === NATIVE) b = b > ethers.parseEther('0.002') ? b - ethers.parseEther('0.002') : 0n; // garde du gas
    amt.value = ethers.formatUnits(b, tok.decimals); update();
  };
}

async function burnCard() {
  const tok = await tokenMeta(S.burnToken === NATIVE ? NATIVE : S.burnToken).catch(() => tokenMeta(NATIVE));
  const bal = await balanceOf(tok);
  const viaContract = tok.address !== NATIVE && !!lockerAddr();
  $('#cardBody').innerHTML = `
    ${amountBox('Montant à brûler', tok, bal)}
    <div class="arrow">${ICON_FIRE}</div>
    <div class="box">
      <div class="boxh"><span>Destination</span><span>Irréversible</span></div>
      <div class="row"><span class="ticon" style="width:32px;height:32px;background:linear-gradient(135deg,#ff6a2b,#7a1f00)">${ICON_FIRE}</span>
        <div><div style="font-weight:600">Adresse de burn</div><div class="addr muted">${DEAD}</div></div></div>
    </div>
    <div class="sum">
      <div class="kv"><span>Méthode</span><b>${tok.address === NATIVE ? `Transfert natif ${esc(tok.symbol)}` : viaContract ? 'ObsydLocker.burn() — comptabilisé' : 'transfer() direct'}</b></div>
      <div class="kv"><span>Vous brûlez</span><b class="mono" id="sumAmt">0 ${esc(tok.symbol)}</b></div>
      <div class="kv"><span>Réseau</span><b>${esc(chain().name)}</b></div>
    </div>
    <label class="check"><input type="checkbox" id="ack"> Je comprends que les tokens brûlés sont perdus définitivement et ne pourront jamais être récupérés.</label>
    <button class="btn btn-p btn-xl" id="go"></button>`;
  $('#tokBtn').onclick = () => openTokenPicker(true, (t) => { S.burnToken = t.address; burnCard(); });
  const go = $('#go');
  const update = () => {
    const a = parseAmt(tok);
    $('#sumAmt').textContent = `${a ? fmt(a, tok.decimals, 6) : '0'} ${tok.symbol}`;
    if (!S.account) { go.disabled = false; go.textContent = 'Connect'; return; }
    if (S.walletChain !== S.chainId) { go.disabled = false; go.textContent = `Passer sur ${chain().name}`; return; }
    if (!a) { go.disabled = true; go.textContent = 'Entrez un montant'; return; }
    if (bal != null && a > bal) { go.disabled = true; go.textContent = `Solde ${tok.symbol} insuffisant`; return; }
    if (!$('#ack').checked) { go.disabled = true; go.textContent = 'Cochez la confirmation'; return; }
    go.disabled = false; go.innerHTML = `${ICON_FIRE} Brûler ${fmt(a, tok.decimals)} ${esc(tok.symbol)}`;
  };
  bindAmount(tok, bal, update);
  $('#ack').onchange = update;
  update();
  go.onclick = async () => {
    if (!S.account) return openConnect();
    if (S.walletChain !== S.chainId) { try { await switchWallet(S.chainId); } catch (e) { toast(esc(errMsg(e)), 'err'); } return refresh(); }
    const a = parseAmt(tok); if (!a) return;
    go.disabled = true; go.innerHTML = '<span class="spin"></span> En cours…';
    try {
      await ensureChain();
      if (tok.address === NATIVE) {
        await sendTx(`Burn ${fmt(a, 18)} ${tok.symbol}`, () => S.signer.sendTransaction({ to: DEAD, value: a }));
      } else if (viaContract) {
        const t = erc20(tok.address, S.signer);
        const allowance = await t.allowance(S.account, lockerAddr());
        if (allowance < a) await sendTx(`Approve ${tok.symbol}`, () => t.approve(lockerAddr(), a));
        await sendTx(`Burn ${fmt(a, tok.decimals)} ${tok.symbol}`, () => locker(S.signer).burn(tok.address, a));
      } else {
        await sendTx(`Burn ${fmt(a, tok.decimals)} ${tok.symbol}`, () => erc20(tok.address, S.signer).transfer(DEAD, a));
      }
      burnCard();
    } catch { update(); }
  };
}

async function lockCard() {
  if (!lockerAddr()) { $('#cardBody').innerHTML = noLocker(); return; }
  const tok = S.lockToken ? await tokenMeta(S.lockToken).catch(() => null) : null;
  const bal = tok ? await balanceOf(tok) : null;
  const presets = [['1 sem.', 7], ['1 mois', 30], ['3 mois', 90], ['6 mois', 180], ['1 an', 365], ['2 ans', 730]];
  let unlock = Math.floor(Date.now() / 1000) + 30 * 86400;
  const toLocal = (s) => { const d = new Date(s * 1000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  $('#cardBody').innerHTML = `
    ${amountBox('Montant à verrouiller', tok, bal)}
    <div class="arrow">${ICON_LOCK}</div>
    <div class="box">
      <div class="boxh"><span>Déverrouillage</span><span id="leftLbl" class="mono"></span></div>
      <input type="datetime-local" class="field mono" id="unlock" value="${toLocal(unlock)}">
      <div class="presets">${presets.map(([l, d]) => `<button data-d="${d}" class="${d === 30 ? 'on' : ''}">${l}</button>`).join('')}</div>
      <input class="field" id="label" maxlength="64" placeholder="Libellé (optionnel) : ex. Liquidité, Team, Vesting…" style="margin-top:10px">
    </div>
    <div class="sum">
      <div class="kv"><span>Vous verrouillez</span><b class="mono" id="sumAmt">—</b></div>
      <div class="kv"><span>Jusqu'au</span><b id="sumDate"></b></div>
      <div class="kv"><span>Contrat</span><b><a class="lnk mono" href="${addrUrl(lockerAddr())}" target="_blank" rel="noopener">${short(lockerAddr())}</a></b></div>
      <div class="kv"><span>Frais Obsyd</span><b>0</b></div>
    </div>
    <button class="btn btn-v btn-xl" id="go"></button>
    <p class="note">Seul votre wallet pourra retirer les tokens, uniquement après la date choisie. La date peut être prolongée mais jamais avancée.</p>`;
  $('#tokBtn').onclick = () => openTokenPicker(false, (t) => { S.lockToken = t.address; lockCard(); });
  const go = $('#go'), un = $('#unlock');
  const update = async () => {
    unlock = Math.floor(new Date(un.value).getTime() / 1000) || 0;
    $('#sumDate').textContent = unlock ? dt(unlock) : '—';
    $('#leftLbl').textContent = unlock ? left(unlock) : '';
    const a = parseAmt(tok);
    $('#sumAmt').textContent = tok ? `${a ? fmt(a, tok.decimals, 6) : '0'} ${tok.symbol}` : '—';
    if (!S.account) { go.disabled = false; go.textContent = 'Connect'; return; }
    if (S.walletChain !== S.chainId) { go.disabled = false; go.textContent = `Passer sur ${chain().name}`; return; }
    if (!tok) { go.disabled = true; go.textContent = 'Choisissez un token'; return; }
    if (!a) { go.disabled = true; go.textContent = 'Entrez un montant'; return; }
    if (bal != null && a > bal) { go.disabled = true; go.textContent = `Solde ${tok.symbol} insuffisant`; return; }
    if (unlock <= Date.now() / 1000 + 60) { go.disabled = true; go.textContent = 'Date de déverrouillage dans le futur'; return; }
    const al = await erc20(tok.address).allowance(S.account, lockerAddr()).catch(() => 0n);
    go.disabled = false;
    go.dataset.approve = al < a ? '1' : '';
    go.innerHTML = al < a ? `Approuver ${esc(tok.symbol)} puis verrouiller` : `${ICON_LOCK} Verrouiller ${fmt(a, tok.decimals)} ${esc(tok.symbol)}`;
  };
  $$('.presets button').forEach((b) => (b.onclick = () => {
    $$('.presets button').forEach((x) => x.classList.remove('on')); b.classList.add('on');
    un.value = toLocal(Math.floor(Date.now() / 1000) + +b.dataset.d * 86400); update();
  }));
  un.oninput = () => { $$('.presets button').forEach((x) => x.classList.remove('on')); update(); };
  if (tok) bindAmount(tok, bal, update); else $('#amt').oninput = update;
  update();
  timers.push(setInterval(() => { if ($('#leftLbl') && unlock) $('#leftLbl').textContent = left(unlock); }, 1000));
  go.onclick = async () => {
    if (!S.account) return openConnect();
    if (S.walletChain !== S.chainId) { try { await switchWallet(S.chainId); } catch (e) { toast(esc(errMsg(e)), 'err'); } return refresh(); }
    const a = parseAmt(tok); if (!a || !tok) return;
    go.disabled = true; go.innerHTML = '<span class="spin"></span> En cours…';
    try {
      await ensureChain();
      const t = erc20(tok.address, S.signer);
      if ((await t.allowance(S.account, lockerAddr())) < a) await sendTx(`Approve ${tok.symbol}`, () => t.approve(lockerAddr(), a));
      const label = $('#label').value.trim().slice(0, 64);
      await sendTx(`Lock ${fmt(a, tok.decimals)} ${tok.symbol}`, () => locker(S.signer).lock(tok.address, a, BigInt(unlock), label));
      location.hash = '#/locks';
    } catch { update(); }
  };
}

/* ─────────────────────── LOCK TABLES ─────────────────────── */
async function lockRows(ids, locks, opts = {}) {
  const metas = {};
  await Promise.all([...new Set(locks.map((l) => l.token))].map(async (a) => { metas[a] = await tokenMeta(a).catch(() => ({ address: a, symbol: '???', decimals: 18 })); }));
  const now = Date.now() / 1000;
  return locks.map((l, i) => {
    const t = metas[l.token];
    const id = Number(ids[i]);
    const unlocked = Number(l.unlockAt) <= now;
    const pct = Math.min(100, Math.max(0, ((now - Number(l.lockedAt)) / (Number(l.unlockAt) - Number(l.lockedAt))) * 100));
    const status = l.withdrawn ? '<span class="tag wd">Retiré</span>' : unlocked ? '<span class="tag un">Déverrouillé</span>' : `<span class="tag lk">${ICON_LOCK.replace(/16/g, '11')} Verrouillé</span>`;
    const mine = S.account && l.owner.toLowerCase() === S.account.toLowerCase();
    const actions = opts.actions && mine && !l.withdrawn
      ? `<div class="row" style="gap:6px;justify-content:flex-end">${unlocked ? `<button class="btn btn-p btn-sm" data-w="${id}">Retirer</button>` : ''}<button class="btn btn-s btn-sm" data-e="${id}">Prolonger</button><button class="btn btn-s btn-sm" data-t="${id}">Transférer</button></div>`
      : '';
    return `<tr>
      <td class="mono muted">#${id}</td>
      <td><a class="row" style="gap:8px" href="#/explorer/${l.token}">${ticon(t, 22)}<b>${esc(t.symbol)}</b></a>${l.label ? `<div class="muted" style="font-size:12px;margin-top:3px">${esc(l.label)}</div>` : ''}</td>
      <td class="mono">${fmt(l.amount, t.decimals)}</td>
      ${opts.owner ? `<td><a class="mono lnk" href="${addrUrl(l.owner)}" target="_blank" rel="noopener">${short(l.owner)}</a></td>` : ''}
      <td><div style="font-size:13px">${dt(l.unlockAt)}</div><div class="bar"><i style="width:${l.withdrawn ? 100 : pct}%"></i></div><div class="muted mono" style="font-size:11.5px;margin-top:4px" data-left="${l.unlockAt}">${l.withdrawn ? '' : left(l.unlockAt)}</div></td>
      <td>${status}</td>
      ${opts.actions ? `<td>${actions}</td>` : ''}
    </tr>`;
  }).join('');
}
function bindLockActions(root, reload) {
  $$('[data-w]', root).forEach((b) => (b.onclick = async () => {
    try { await ensureChain(); await sendTx(`Retrait du lock #${b.dataset.w}`, () => locker(S.signer).withdraw(BigInt(b.dataset.w))); reload(); } catch {}
  }));
  $$('[data-e]', root).forEach((b) => (b.onclick = () => {
    const id = b.dataset.e;
    modal(`Prolonger le lock #${id}`, `<input type="datetime-local" class="field mono" id="nd"><button class="btn btn-v btn-xl" id="ok" style="margin-top:12px">Prolonger</button><p class="note">La nouvelle date doit être postérieure à l'actuelle.</p>`, (r, close) => {
      $('#ok', r).onclick = async () => {
        const s = Math.floor(new Date($('#nd', r).value).getTime() / 1000);
        if (!s) return toast('Choisissez une date', 'err');
        close();
        try { await ensureChain(); await sendTx(`Prolongation du lock #${id}`, () => locker(S.signer).extend(BigInt(id), BigInt(s))); reload(); } catch {}
      };
    });
  }));
  $$('[data-t]', root).forEach((b) => (b.onclick = () => {
    const id = b.dataset.t;
    modal(`Transférer le lock #${id}`, `<div class="warn">Le nouveau propriétaire sera le seul à pouvoir retirer ces tokens. Vérifiez l'adresse.</div><input class="field mono" id="to" placeholder="0x…"><button class="btn btn-p btn-xl" id="ok" style="margin-top:12px">Transférer</button>`, (r, close) => {
      $('#ok', r).onclick = async () => {
        const to = $('#to', r).value.trim();
        if (!isAddr(to)) return toast('Adresse invalide', 'err');
        close();
        try { await ensureChain(); await sendTx(`Transfert du lock #${id}`, () => locker(S.signer).transferLock(BigInt(id), ethers.getAddress(to))); reload(); } catch {}
      };
    });
  }));
}
function tickLeft() { timers.push(setInterval(() => $$('[data-left]').forEach((el) => { if (el.textContent) el.textContent = left(el.dataset.left); }), 1000)); }

async function viewMyLocks() {
  const app = $('#app');
  app.innerHTML = `<div class="sec"><div class="sech"><h2>Mes locks</h2><span class="grow"></span><a class="btn btn-v" href="#/lock">${ICON_LOCK} Nouveau lock</a></div><div id="body"><div class="empty">Chargement…</div></div></div>`;
  const body = $('#body');
  if (!lockerAddr()) return (body.innerHTML = noLocker());
  if (!S.account) { body.innerHTML = `<div class="empty">Connectez votre wallet pour voir vos locks.<br><br><button class="btn btn-p" id="c">Connect</button></div>`; $('#c').onclick = openConnect; return; }
  try {
    const L = locker();
    const ids = [...new Set((await L.getLockIdsByOwner(S.account)).map(Number))].reverse();
    const locks = ids.length ? await L.getLocks(ids) : [];
    const own = ids.map((id, i) => [id, locks[i]]).filter(([, l]) => l.owner.toLowerCase() === S.account.toLowerCase());
    if (!own.length) { body.innerHTML = `<div class="empty">Aucun lock pour ${short(S.account)} sur ${esc(chain().name)}.</div>`; return; }
    body.innerHTML = `<div class="tblwrap"><table class="tbl"><thead><tr><th>ID</th><th>Token</th><th>Montant</th><th>Déverrouillage</th><th>Statut</th><th></th></tr></thead><tbody>${await lockRows(own.map((x) => x[0]), own.map((x) => x[1]), { actions: true })}</tbody></table></div>`;
    bindLockActions(body, viewMyLocks); tickLeft();
  } catch (e) { body.innerHTML = `<div class="empty">Erreur de lecture : ${esc(errMsg(e))}</div>`; }
}

async function viewExplorer(r) {
  const app = $('#app');
  const q = r.arg && isAddr(r.arg) ? ethers.getAddress(r.arg) : '';
  app.innerHTML = `<div class="sec">
    <div class="sech"><h2>Explorer</h2><span class="grow"></span>
      <form class="search" id="sf" style="flex:1"><input class="field mono" id="sq" placeholder="Adresse d'un token (0x…)" value="${q}"><button class="btn btn-s">Rechercher</button></form></div>
    <div id="tokInfo"></div><div id="body" style="margin-top:14px"><div class="empty">Chargement…</div></div></div>`;
  $('#sf').onsubmit = (e) => { e.preventDefault(); const v = $('#sq').value.trim(); location.hash = isAddr(v) ? '#/explorer/' + v : '#/explorer'; };
  const body = $('#body');
  if (!lockerAddr()) return (body.innerHTML = noLocker());
  try {
    const L = locker();
    if (q) {
      const t = await tokenMeta(q);
      const [tl, tb, dead, sup] = await Promise.all([L.totalLocked(q), L.totalBurned(q), erc20(q).balanceOf(DEAD).catch(() => 0n), erc20(q).totalSupply().catch(() => 0n)]);
      const pct = (x) => (sup > 0n ? (Number((x * 10000n) / sup) / 100).toFixed(2) + ' %' : '—');
      $('#tokInfo').innerHTML = `<div class="row" style="margin-bottom:12px">${ticon(t, 34)}<div><div style="font-weight:700;font-size:18px">${esc(t.name)} <span class="muted">${esc(t.symbol)}</span></div><a class="mono lnk" style="font-size:12px" href="${tokUrl(q)}" target="_blank" rel="noopener">${q}</a></div></div>
        <div class="grid">
          <div class="stat"><div class="l">Verrouillé (Obsyd)</div><div class="v p">${compact(tl, t.decimals)}</div><div class="l">${pct(tl)} du supply</div></div>
          <div class="stat"><div class="l">Brûlé via Obsyd</div><div class="v e">${compact(tb, t.decimals)}</div><div class="l">${pct(tb)} du supply</div></div>
          <div class="stat"><div class="l">Total à 0x…dEaD</div><div class="v e">${compact(dead, t.decimals)}</div><div class="l">${pct(dead)} du supply</div></div>
          <div class="stat"><div class="l">Supply total</div><div class="v">${compact(sup, t.decimals)}</div><div class="l">&nbsp;</div></div>
        </div>`;
      const ids = (await L.getLockIdsByToken(q)).map(Number).reverse().slice(0, 200);
      const locks = ids.length ? await L.getLocks(ids) : [];
      body.innerHTML = ids.length ? `<div class="tblwrap"><table class="tbl"><thead><tr><th>ID</th><th>Token</th><th>Montant</th><th>Propriétaire</th><th>Déverrouillage</th><th>Statut</th></tr></thead><tbody>${await lockRows(ids, locks, { owner: true })}</tbody></table></div>` : `<div class="empty">Aucun lock pour ce token.</div>`;
    } else {
      const [ids, locks] = await L.getRecentLocks(0, 50);
      body.innerHTML = ids.length ? `<h3 style="margin:4px 0 12px;font-size:15px" class="muted">Locks récents</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>ID</th><th>Token</th><th>Montant</th><th>Propriétaire</th><th>Déverrouillage</th><th>Statut</th></tr></thead><tbody>${await lockRows(ids, locks, { owner: true })}</tbody></table></div>` : `<div class="empty">Aucun lock pour l'instant. <a class="lnk" href="#/lock">Créer le premier →</a></div>`;
    }
    tickLeft();
  } catch (e) { body.innerHTML = `<div class="empty">Erreur de lecture : ${esc(errMsg(e))}</div>`; }
}

async function viewStats() {
  const app = $('#app');
  app.innerHTML = `<div class="sec"><div class="sech"><h2>Stats · ${esc(chain().name)}</h2></div><div class="grid" id="g"><div class="stat"><div class="l">Chargement…</div><div class="v">—</div></div></div><div id="body" style="margin-top:22px"></div></div>`;
  const p = readProvider();
  const cards = [];
  try {
    const deadNative = await p.getBalance(DEAD);
    cards.push(`<div class="stat"><div class="l">${esc(chain().native.symbol)} brûlé (0x…dEaD)</div><div class="v e">${fmt(deadNative, 18, 2)}</div></div>`);
  } catch {}
  if (lockerAddr()) {
    try {
      const L = locker();
      const n = Number(await L.locksCount());
      const [ids, locks] = n ? await L.getRecentLocks(0, 500) : [[], []];
      const now = Date.now() / 1000;
      const active = locks.filter((l) => !l.withdrawn && Number(l.unlockAt) > now).length;
      const tokens = new Set(locks.map((l) => l.token));
      const owners = new Set(locks.map((l) => l.owner));
      cards.push(`<div class="stat"><div class="l">Locks créés</div><div class="v p">${n}</div></div>`,
        `<div class="stat"><div class="l">Locks actifs</div><div class="v p">${active}</div></div>`,
        `<div class="stat"><div class="l">Tokens verrouillés</div><div class="v">${tokens.size}</div></div>`,
        `<div class="stat"><div class="l">Wallets uniques</div><div class="v">${owners.size}</div></div>`);
      // Top tokens par nombre de locks actifs
      const agg = {};
      locks.forEach((l) => { if (l.withdrawn) return; (agg[l.token] ||= { n: 0, amt: 0n }); agg[l.token].n++; agg[l.token].amt += l.amount; });
      const top = Object.entries(agg).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
      if (top.length) {
        const rows = await Promise.all(top.map(async ([a, v]) => { const t = await tokenMeta(a).catch(() => ({ address: a, symbol: '???', decimals: 18 })); return `<tr><td><a class="row" style="gap:8px" href="#/explorer/${a}">${ticon(t, 22)}<b>${esc(t.symbol)}</b></a></td><td class="mono">${v.n}</td><td class="mono">${fmt(v.amt, t.decimals)}</td></tr>`; }));
        $('#body').innerHTML = `<h3 style="margin-bottom:12px;font-size:15px" class="muted">Top tokens verrouillés</h3><div class="tblwrap"><table class="tbl"><thead><tr><th>Token</th><th>Locks actifs</th><th>Montant verrouillé</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
      }
    } catch (e) { $('#body').innerHTML = `<div class="empty">Erreur : ${esc(errMsg(e))}</div>`; }
  } else $('#body').innerHTML = noLocker();
  $('#g').innerHTML = cards.join('') || `<div class="stat"><div class="l">RPC indisponible</div><div class="v">—</div></div>`;
}

async function viewDeploy() {
  const app = $('#app');
  const rows = Object.values(CHAINS).map((c) => `<div class="kv"><span>${chainIcon(c, 16)} ${esc(c.name)}</span><b class="mono">${lockerAddr(c.id) ? (c.explorer ? `<a class="lnk" target="_blank" rel="noopener" href="${c.explorer}/address/${lockerAddr(c.id)}">${lockerAddr(c.id)}</a>` : lockerAddr(c.id)) + (CONFIG.lockers[c.id] ? '' : ' <span class="muted">(local)</span>') : '<span class="muted">non configuré</span>'}</b></div>`).join('');
  app.innerHTML = `<div class="card" style="max-width:640px">
    <h2 style="font-size:20px;margin-bottom:6px">Contrat ObsydLocker</h2>
    <p class="muted" style="font-size:13.5px;line-height:1.55;margin-bottom:14px">Contrat immuable : pas de propriétaire, pas de frais, pas de fonction d'urgence. Les tokens verrouillés ne peuvent être retirés que par le propriétaire du lock, après la date de déverrouillage. Le burn envoie à <span class="mono">0x…dEaD</span>.</p>
    <div class="box">${rows}</div>
    <div class="box" style="margin-top:12px">
      <div class="boxh"><span>Déployer sur ${esc(chain().name)}</span></div>
      <button class="btn btn-p btn-xl" id="dep">${S.account ? `Déployer ObsydLocker sur ${esc(chain().name)}` : 'Connect'}</button>
      <div style="margin-top:12px"><div class="boxh"><span>…ou utiliser une adresse existante</span></div>
      <div class="row"><input class="field mono" id="ex" placeholder="0x…"><button class="btn btn-s" id="use">Utiliser</button></div></div>
      <div id="out"></div>
    </div></div>`;
  const out = (addr) => {
    $('#out').innerHTML = `<div class="warn v" style="margin-top:12px">Contrat actif dans ce navigateur. Pour que <b>tous les visiteurs</b> l'utilisent, collez cette ligne dans <span class="mono">CONFIG.lockers</span> (haut du script) puis redéployez le site :<br><code class="mono" style="display:block;margin-top:8px;color:#fff">${S.chainId}: '${addr}',</code></div>`;
  };
  $('#dep').onclick = async () => {
    if (!S.account) return openConnect();
    try {
      await ensureChain();
      const f = new ethers.ContractFactory(LOCKER.abi, LOCKER.bytecode, S.signer);
      let c;
      const rc = await sendTx('Déploiement ObsydLocker', async () => { c = await f.deploy(); return c.deploymentTransaction(); });
      const addr = rc.contractAddress || (await c.getAddress());
      ls.set('locker:' + S.chainId, addr);
      renderHeader(); viewDeploy().then(() => out(addr));
    } catch {}
  };
  $('#use').onclick = async () => {
    const v = $('#ex').value.trim();
    if (!isAddr(v)) return toast('Adresse invalide', 'err');
    try {
      const code = await readProvider().getCode(v);
      if (code === '0x') return toast(`Aucun contrat à cette adresse sur ${esc(chain().name)}`, 'err');
      await new ethers.Contract(v, LOCKER.abi, readProvider()).locksCount();
      ls.set('locker:' + S.chainId, ethers.getAddress(v));
      toast('Contrat configuré'); viewDeploy().then(() => out(ethers.getAddress(v)));
    } catch (e) { toast("Ce contrat n'est pas un ObsydLocker", 'err'); }
  };
}

function viewDocs() {
  $('#app').innerHTML = `<div class="card" style="max-width:720px;line-height:1.65;font-size:14.5px">
    <h2 style="font-size:22px;margin-bottom:10px">Comment fonctionne Obsyd</h2>
    <h3 style="margin:16px 0 6px">${ICON_FIRE} Burn</h3>
    <p class="muted">Les tokens sont envoyés à l'adresse <span class="mono">${DEAD}</span>, dont personne ne détient la clé privée. Ils sortent définitivement de la circulation. Pour les ERC-20, le burn passe par <span class="mono">ObsydLocker.burn()</span> (une approbation puis le burn) afin d'être comptabilisé dans les stats. Pour le HYPE natif, c'est un simple transfert.</p>
    <h3 style="margin:16px 0 6px">${ICON_LOCK} Lock</h3>
    <p class="muted">Vous déposez des tokens dans le contrat avec une date de déverrouillage. Avant cette date, personne, ni vous ni Obsyd, ne peut les retirer. Après, seul le propriétaire du lock peut appeler <span class="mono">withdraw</span>. Vous pouvez prolonger un lock, en ajouter, ou le transférer à un autre wallet (ex. un multisig).</p>
    <h3 style="margin:16px 0 6px">Réseaux</h3>
    <p class="muted">Elysium (chainId 99901), et HyperEVM (chainId 999). Changez de réseau via le sélecteur en haut à droite. Le lien « Ajouter au wallet » en bas de page ajoute le réseau à votre wallet.</p>
    <h3 style="margin:16px 0 6px">Sécurité</h3>
    <p class="muted">Contrat sans admin, sans proxy, sans frais. Les tokens à taxe de transfert sont supportés (le montant réellement reçu est enregistré). Obsyd ne demande jamais votre seed phrase.</p>
  </div>`;
}

/* ═══════════════════════════ BOOT ═══════════════════════════ */
async function pollBlock() {
  try { $('#blockNo').textContent = '#' + (await readProvider().getBlockNumber()).toLocaleString('en-US'); } catch { $('#blockNo').textContent = '#—'; }
}
setInterval(pollBlock, 4000);
refresh();
pollBlock();
setTimeout(() => {
  const last = ls.get('wallet', null);
  if (!last) return;
  const w = walletList().find((x) => x.info.rdns === last) || walletList()[0];
  if (w) connect(w, true);
}, 350);
