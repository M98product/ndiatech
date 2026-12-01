// Fonction serverless Vercel : relais vers l'API publique Montra.
// Appel : /api/montra?path=/tokens?sort=new&limit=40
// - n'autorise que les routes de lecture utilisées par le terminal ;
// - cache partagé de 2 s seulement : données fraîches, mais tous les visiteurs
//   partagent la même réponse, ce qui ménage la limite de requêtes de Montra.
const UPSTREAM = "https://api.montramarkets.xyz/api";
const ALLOWED = /^\/(stats|tokens(\/0x[0-9a-fA-F]{40}(\/(trades|candles|holders|position\/0x[0-9a-fA-F]{40}))?)?|wallets\/0x[0-9a-fA-F]{40}\/(holdings|trades|launches))$/;

// Images des tokens : relayées seulement depuis ces hôtes (Montra et passerelles IPFS).
const IMG_HOSTS = /(^|\.)(montramarkets\.xyz|ipfs\.io|pinata\.cloud|mypinata\.cloud|quicknode-ipfs\.com|filebase\.io|nftstorage\.link|w3s\.link|dweb\.link|cloudflare-ipfs\.com|4everland\.io)$/i;
const MAX_IMG = 5 * 1024 * 1024;

async function image(raw, res) {
  let u;
  try { u = new URL(raw); } catch { u = null; }
  if (!u || u.protocol !== "https:" || !IMG_HOSTS.test(u.hostname)) {
    res.statusCode = 400;
    return res.end("image refusée");
  }
  const up = await fetch(u, { signal: AbortSignal.timeout(10_000) });
  const type = up.headers.get("content-type") || "";
  if (!up.ok || !/^image\//.test(type)) {
    res.statusCode = 404;
    return res.end("pas une image");
  }
  const buf = Buffer.from(await up.arrayBuffer());
  if (buf.length > MAX_IMG) {
    res.statusCode = 413;
    return res.end("image trop lourde");
  }
  res.statusCode = 200;
  res.setHeader("content-type", type);
  res.setHeader("cache-control", "public, max-age=86400, s-maxage=604800, immutable");
  return res.end(buf);
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url, "http://local");
    if (url.searchParams.get("img")) return await image(url.searchParams.get("img"), res);
    const raw = url.searchParams.get("path") || "";
    const target = new URL(raw, "http://x");
    if (!ALLOWED.test(target.pathname)) {
      res.statusCode = 400;
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ error: "Route non autorisée" }));
    }
    const up = await fetch(`${UPSTREAM}${target.pathname}${target.search}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await up.text();
    res.statusCode = up.status;
    res.setHeader("content-type", "application/json");
    const isWallet = target.pathname.startsWith("/wallets") || target.pathname.includes("/position/");
    res.setHeader("cache-control", isWallet ? "no-store" : "public, s-maxage=2, stale-while-revalidate=2");
    const ra = up.headers.get("retry-after");
    if (ra) res.setHeader("retry-after", ra);
    return res.end(body);
  } catch (e) {
    res.statusCode = 502;
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ error: "API Montra injoignable" }));
  }
}
