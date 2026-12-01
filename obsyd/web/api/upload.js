// Fonction serverless Vercel : envoie l'image d'un token sur IPFS via Pinata.
// Nécessite la variable d'environnement PINATA_JWT (Vercel > Settings > Environment Variables).
// La clé Pinata reste côté serveur, jamais dans le navigateur.
export const config = { api: { bodyParser: false } };

const MAX = 4 * 1024 * 1024;
const TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX) throw Object.assign(new Error("Image trop lourde (4 Mo max)."), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  if (req.method === "GET") return res.status(200).json({ enabled: !!process.env.PINATA_JWT });
  if (req.method !== "POST") return res.status(405).json({ error: "Méthode non autorisée" });
  if (!process.env.PINATA_JWT) return res.status(501).json({ error: "Upload non configuré (PINATA_JWT manquant)." });

  const type = String(req.headers["content-type"] || "").split(";")[0];
  if (!TYPES[type]) return res.status(415).json({ error: "Format accepté : PNG, JPG, GIF ou WEBP." });

  try {
    const body = await readBody(req);
    const form = new FormData();
    form.append("file", new Blob([body], { type }), `token.${TYPES[type]}`);
    form.append("pinataMetadata", JSON.stringify({ name: `obsyd-token-${Date.now()}` }));
    const r = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.PINATA_JWT}` },
      body: form,
    });
    const d = await r.json();
    if (!r.ok || !d.IpfsHash) return res.status(502).json({ error: "Échec de l'envoi sur IPFS." });
    return res.status(200).json({ url: `ipfs://${d.IpfsHash}` });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message || "Erreur serveur" });
  }
}
