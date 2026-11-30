// Obsyd — Elysium JSON-RPC relay.
// Keeps the Alchemy key on the server (env ALCHEMY_KEY) and forwards only the calls a wallet needs.
// Set on Vercel: ALCHEMY_KEY = your Alchemy key   (optional: ELYSIUM_RPC = a full RPC URL that overrides Alchemy)

const ALLOWED = new Set([
  'eth_chainId', 'net_version', 'web3_clientVersion', 'eth_blockNumber', 'eth_syncing',
  'eth_getBalance', 'eth_getCode', 'eth_getStorageAt', 'eth_getTransactionCount', 'eth_call', 'eth_estimateGas',
  'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory',
  'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getTransactionByHash', 'eth_getTransactionReceipt',
  'eth_sendRawTransaction', 'eth_getLogs',
  'alchemy_getAssetTransfers', 'alchemy_getTokenBalances', 'alchemy_getTokenMetadata',
]);
const MAX_BATCH = 25, MAX_BODY = 64 * 1024, MAX_LOG_RANGE = 2000;

// light per-IP rate limit (per warm instance)
const hits = new Map();
function limited(ip) {
  const now = Date.now(), w = hits.get(ip) || [];
  const recent = w.filter(t => now - t < 10_000); recent.push(now); hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 120; // 120 calls / 10 s
}
const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

function check(call) {
  if (!call || call.jsonrpc !== '2.0' || typeof call.method !== 'string') return err(call && call.id, -32600, 'Invalid request');
  if (!ALLOWED.has(call.method)) return err(call.id, -32601, `Method not allowed: ${call.method}`);
  if (call.method === 'eth_getLogs') {
    const f = (call.params || [])[0] || {};
    const from = parseInt(f.fromBlock, 16), to = parseInt(f.toBlock, 16);
    if (!f.blockHash && (!Number.isFinite(from) || !Number.isFinite(to) || to - from > MAX_LOG_RANGE))
      return err(call.id, -32602, `eth_getLogs needs a numeric range of at most ${MAX_LOG_RANGE} blocks`);
  }
  return null;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json(err(null, -32600, 'POST only'));

  const upstream = process.env.ELYSIUM_RPC || (process.env.ALCHEMY_KEY ? `https://elysium-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_KEY}` : '');
  if (!upstream) return res.status(503).json(err(null, -32000, 'RPC not configured: set ALCHEMY_KEY on the server'));

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon';
  if (limited(ip)) return res.status(429).json(err(null, -32005, 'Too many requests, slow down'));

  let body = req.body;
  try { if (typeof body === 'string') { if (body.length > MAX_BODY) throw 0; body = JSON.parse(body); } }
  catch { return res.status(400).json(err(null, -32700, 'Parse error')); }

  const batch = Array.isArray(body), calls = batch ? body : [body];
  if (!calls.length || calls.length > MAX_BATCH) return res.status(400).json(err(null, -32600, `Batch size 1–${MAX_BATCH}`));

  const rejected = calls.map(check);
  const toSend = calls.filter((_, i) => !rejected[i]);
  let answers = [];
  if (toSend.length) {
    try {
      const r = await fetch(upstream, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(toSend) });
      const j = await r.json(); answers = Array.isArray(j) ? j : [j];
    } catch (e) {
      answers = toSend.map(c => err(c.id, -32603, 'Upstream RPC unreachable'));
    }
  }
  const byId = new Map(answers.map(a => [JSON.stringify(a.id), a]));
  const out = calls.map((c, i) => rejected[i] || byId.get(JSON.stringify(c.id)) || err(c.id, -32603, 'No response'));
  return res.status(200).json(batch ? out : out[0]);
};
