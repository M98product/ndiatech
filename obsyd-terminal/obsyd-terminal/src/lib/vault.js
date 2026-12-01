// Coffre local pour les wallets importés par clé privée.
// La clé est chiffrée dans le navigateur (PBKDF2 + AES-GCM) avec le mot de passe
// de l'utilisateur. Elle n'est jamais envoyée à un serveur. Déchiffrée, elle ne
// vit qu'en mémoire, le temps de la session de l'onglet.
import { privateKeyToAccount } from "viem/accounts";

const KEY = "obsyd:vault:v1";
const ITER = 310_000;

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(password, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function normalizeKey(input) {
  const k = String(input || "").trim().replace(/\s+/g, "");
  const hex = k.startsWith("0x") ? k : `0x${k}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new Error("Clé privée invalide : 64 caractères hexadécimaux attendus.");
  return hex.toLowerCase();
}

export function getVault() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    return v && v.address ? v : null;
  } catch {
    return null;
  }
}

export async function saveVault(privateKey, password, label = "") {
  if (!password || password.length < 8) throw new Error("Mot de passe : 8 caractères minimum.");
  const pk = normalizeKey(privateKey);
  const account = privateKeyToAccount(pk);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(pk));
  const v = { address: account.address, label, salt: b64(salt), iv: b64(iv), ct: b64(ct), createdAt: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(v));
  return account;
}

export async function unlockVault(password) {
  const v = getVault();
  if (!v) throw new Error("Aucun wallet importé sur cet appareil.");
  try {
    const key = await derive(password, unb64(v.salt));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(v.iv) }, key, unb64(v.ct));
    const pk = dec.decode(pt);
    return { account: privateKeyToAccount(pk), privateKey: pk };
  } catch {
    throw new Error("Mot de passe incorrect.");
  }
}

export function deleteVault() {
  localStorage.removeItem(KEY);
}
