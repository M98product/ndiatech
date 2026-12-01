// Déploie ObsydLaunchpad sur Elysium (ou une autre chaîne EVM).
//
//   DEPLOYER_PRIVATE_KEY=0x... TREASURY=0x... node scripts/deploy.mjs
//
// Variables optionnelles :
//   RPC_URL        (défaut : https://rpc.elysium.kinetiq.xyz)
//   VIRTUAL_HYPE   réserve HYPE virtuelle de départ (défaut : 100)
//   FEE_BPS        frais par trade en points de base (défaut : 100 = 1 %)
//   CREATOR_BPS    part du frais pour le créateur (défaut : 5000 = 50 %)
//   CREATION_FEE   frais fixe de création en HYPE (défaut : 0)
import fs from "node:fs";
import { createPublicClient, createWalletClient, http, parseEther, defineChain } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC_URL = process.env.RPC_URL ?? "https://rpc.elysium.kinetiq.xyz";
const pk = process.env.DEPLOYER_PRIVATE_KEY;
if (!pk) throw new Error("DEPLOYER_PRIVATE_KEY manquant");
const account = privateKeyToAccount(pk.startsWith("0x") ? pk : `0x${pk}`);
const treasury = process.env.TREASURY ?? account.address;

const probe = createPublicClient({ transport: http(RPC_URL) });
const chainId = await probe.getChainId();
const chain = defineChain({
  id: chainId,
  name: chainId === 99901 ? "Elysium" : `Chain ${chainId}`,
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});
const pub = createPublicClient({ chain, transport: http(RPC_URL) });
const wallet = createWalletClient({ account, chain, transport: http(RPC_URL) });

const LP = JSON.parse(fs.readFileSync(new URL("../out/ObsydLaunchpad.json", import.meta.url)));
const args = [
  treasury,
  parseEther(process.env.VIRTUAL_HYPE ?? "100"),
  BigInt(process.env.FEE_BPS ?? "100"),
  BigInt(process.env.CREATOR_BPS ?? "5000"),
  parseEther(process.env.CREATION_FEE ?? "0"),
];

console.log(`Chaîne ${chainId} · déployeur ${account.address} · trésor ${treasury}`);
const bal = await pub.getBalance({ address: account.address });
console.log(`Solde déployeur : ${Number(bal) / 1e18} HYPE`);

const hash = await wallet.deployContract({ abi: LP.abi, bytecode: LP.bytecode, args });
console.log("Transaction :", hash);
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("Déploiement échoué");

const info = {
  chainId,
  launchpad: r.contractAddress,
  deployBlock: Number(r.blockNumber),
  treasury,
  rpcUrl: RPC_URL,
};
fs.writeFileSync(new URL("../deployment.json", import.meta.url), JSON.stringify(info, null, 2));
console.log("\nLaunchpad déployé :", info.launchpad, "au bloc", info.deployBlock);
console.log("\nÀ mettre dans web/.env :");
console.log(`VITE_CHAIN_ID=${chainId}`);
console.log(`VITE_RPC_URL=${RPC_URL}`);
console.log(`VITE_LAUNCHPAD=${info.launchpad}`);
console.log(`VITE_DEPLOY_BLOCK=${info.deployBlock}`);
