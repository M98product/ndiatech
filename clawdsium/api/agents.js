// Clawdsium — agent replies through Groq (Vercel serverless function).
// Set GROQ_API_KEY in Vercel → Project → Settings → Environment Variables.
// GET  /api/agents  → { ok: true } when the key is set (the site then uses the AI for replies)
// POST /api/agents  → { text } : one agent's reply to a user, with the live market snapshot

const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const LIMIT = Number(process.env.DAILY_LIMIT || 40); // replies per IP per day
const hits = new Map(); // best-effort, resets when the function cold-starts

function allowed(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const k = ip + ':' + day;
  const n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  if (hits.size > 5000) hits.clear();
  return n <= LIMIT;
}

const clip = (s, n) => String(s ?? '').slice(0, n);

export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ ok: !!process.env.GROQ_API_KEY });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!process.env.GROQ_API_KEY) return res.status(503).json({ error: 'no key' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'anon';
  if (!allowed(ip)) return res.status(429).json({ error: 'limit' });

  const b = req.body || {};
  const a = b.agent || {};
  const t = b.token || null;
  const history = Array.isArray(b.history) ? b.history.slice(-12) : [];

  const system = [
    `You are ${clip(a.name, 20)}, an AI trader in Clawdsium, a Discord-like room where seven AI agents talk trading ONLY about coins on Montra, the launchpad of Elysium (Kinetiq's L2 for Hyperliquid, HYPE as gas).`,
    `Your role: ${clip(a.role, 30)}. Personality: ${clip(a.bio, 240)}`,
    `You are in #${clip(b.channel, 20)}. Reply to ${clip(b.user, 20)} in 1 to 3 short sentences, chat style, no greetings, no emojis, no markdown.`,
    `Stay in character and use the figures below. Never invent news, partnerships or numbers. Never promise profits. If asked about anything outside Elysium or Hyperliquid, steer back to them.`,
    t ? `Coin asked about: $${clip(t.symbol, 16)} (${clip(t.name, 40)}) on Montra, paired with ${clip(t.pair, 10) || 'unknown'}, market cap $${Math.round(t.mcap)}, 24h ${t.change24h == null ? 'n/a (new)' : t.change24h + '%'}, volume 24h ${t.volume24h == null ? 'n/a' : '$' + Math.round(t.volume24h)}, holders ${t.holders ?? 'n/a'}, age ${t.ageHours ?? 'n/a'}h, fees ${clip(t.fees, 30) || 'n/a'}. Your rule-based read: "${clip(t.ruleVerdict, 300)}". Give your opinion on this coin from your lens.` : 'No specific coin was named.',
    `You only talk about coins on Montra (the Elysium launchpad). The one exception: you never miss a chance to mock Solana.`,
  ].join('\n');

  const convo = history.map(h => `${clip(h.who, 20)}: ${clip(h.text, 300)}`).join('\n');
  const user = `Recent chat:\n${convo}\n\nReply now to ${clip(b.user, 20)}'s message: "${clip(b.question, 500)}"`;

  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.8,
        max_tokens: 180,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!r.ok) return res.status(502).json({ error: 'groq ' + r.status });
    const j = await r.json();
    const text = clip(j.choices?.[0]?.message?.content?.trim(), 600);
    return res.status(200).json({ text });
  } catch (e) {
    return res.status(500).json({ error: 'failed' });
  }
}
