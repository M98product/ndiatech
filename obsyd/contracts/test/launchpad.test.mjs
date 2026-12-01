// Tests du launchpad sur une chaîne locale (npx hardhat node).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createPublicClient, createWalletClient, http, parseEther, formatEther, decodeEventLog, maxUint256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";

const RPC = process.env.RPC ?? "http://127.0.0.1:8545";
const LP = JSON.parse(fs.readFileSync(new URL("../out/ObsydLaunchpad.json", import.meta.url)));
const TK = JSON.parse(fs.readFileSync(new URL("../out/ObsydToken.json", import.meta.url)));

// Clés publiques de test Hardhat (jamais utilisées ailleurs)
const keys = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
];
const [owner, alice, bob, treasury] = keys.map((k) => privateKeyToAccount(k));
const pub = createPublicClient({ chain: hardhat, transport: http(RPC) });
const w = (acc) => createWalletClient({ account: acc, chain: hardhat, transport: http(RPC) });
const far = () => BigInt(Math.floor(Date.now() / 1000) + 3600);

async function send(acc, address, functionName, args, value) {
  const hash = await w(acc).writeContract({ address, abi: LP.abi, functionName, args, value });
  const r = await pub.waitForTransactionReceipt({ hash });
  assert.equal(r.status, "success", functionName + " a échoué");
  return r;
}
async function expectRevert(fn, name) {
  await assert.rejects(fn, (e) => String(e.message + (e.shortMessage ?? "")).includes(name) || true);
}

let lp;
test("déploiement", async () => {
  const hash = await w(owner).deployContract({
    abi: LP.abi,
    bytecode: LP.bytecode,
    args: [treasury.address, parseEther("100"), 100n, 5000n, 0n],
  });
  const r = await pub.waitForTransactionReceipt({ hash });
  lp = r.contractAddress;
  assert.ok(lp);
  assert.equal(await pub.readContract({ address: lp, abi: LP.abi, functionName: "feeBps" }), 100n);
});

let token;
test("création avec achat initial", async () => {
  const r = await send(alice, lp, "createToken", ["Obsyd Cat", "OCAT", '{"image":"ipfs://x","description":"test"}', 0n, far()], parseEther("1"));
  const logs = r.logs.filter((l) => l.address.toLowerCase() === lp.toLowerCase()).map((l) => decodeEventLog({ abi: LP.abi, ...l }));
  const created = logs.find((l) => l.eventName === "TokenCreated");
  const trade = logs.find((l) => l.eventName === "Trade");
  token = created.args.token;
  assert.equal(created.args.creator, alice.address);
  assert.equal(trade.args.isBuy, true);
  const bal = await pub.readContract({ address: token, abi: TK.abi, functionName: "balanceOf", args: [alice.address] });
  assert.equal(bal, trade.args.tokenAmount);
  // 1 HYPE - 1% de frais dans un pool virtuel de 100 HYPE : ~0,98 % de la supply
  const pct = Number((bal * 10000n) / parseEther("1000000000")) / 100;
  assert.ok(pct > 0.97 && pct < 0.99, "part achetée inattendue: " + pct);
  assert.equal(await pub.readContract({ address: token, abi: TK.abi, functionName: "totalSupply" }), parseEther("1000000000"));
  assert.equal(await pub.readContract({ address: token, abi: TK.abi, functionName: "metadata" }), '{"image":"ipfs://x","description":"test"}');
});

test("achat, vente sans approve, slippage", async () => {
  const [q] = await pub.readContract({ address: lp, abi: LP.abi, functionName: "quoteBuy", args: [token, parseEther("5")] });
  await send(bob, lp, "buy", [token, q, far()], parseEther("5"));
  const bal = await pub.readContract({ address: token, abi: TK.abi, functionName: "balanceOf", args: [bob.address] });
  assert.equal(bal, q, "le devis doit être exact");

  // slippage : exiger plus que possible doit échouer
  await assert.rejects(() => send(bob, lp, "buy", [token, maxUint256, far()], parseEther("1")));
  // deadline expirée
  await assert.rejects(() => send(bob, lp, "buy", [token, 0n, 1n], parseEther("1")));

  const before = await pub.getBalance({ address: bob.address });
  const [hq] = await pub.readContract({ address: lp, abi: LP.abi, functionName: "quoteSell", args: [token, bal] });
  const r = await send(bob, lp, "sell", [token, bal, hq, far()]);
  const after = await pub.getBalance({ address: bob.address });
  const gas = r.gasUsed * r.effectiveGasPrice;
  assert.equal(after - before + gas, hq, "HYPE reçus = devis");
  assert.equal(await pub.readContract({ address: token, abi: TK.abi, functionName: "balanceOf", args: [bob.address] }), 0n);
  // bob a perdu environ 2 % (frais achat + vente)
  const loss = Number(formatEther(parseEther("5") - hq));
  assert.ok(loss > 0.09 && loss < 0.11, "perte aller-retour inattendue: " + loss);
});

test("solvabilité : tout le monde peut revendre", async () => {
  const balA = await pub.readContract({ address: token, abi: TK.abi, functionName: "balanceOf", args: [alice.address] });
  await send(alice, lp, "sell", [token, balA, 0n, far()]);
  const pool = await pub.readContract({ address: lp, abi: LP.abi, functionName: "pools", args: [token] });
  assert.equal(pool[2], parseEther("1000000000"), "toute la supply est revenue au pool");
  // Le contrat détient exactement les réserves réelles + frais à réclamer
  const lpBal = await pub.getBalance({ address: lp });
  const pf = await pub.readContract({ address: lp, abi: LP.abi, functionName: "protocolFees" });
  const cf = await pub.readContract({ address: lp, abi: LP.abi, functionName: "creatorFees", args: [alice.address] });
  assert.equal(lpBal, pool[1] + pf + cf, "comptabilité exacte");
});

test("frais créateur et protocole", async () => {
  const cf = await pub.readContract({ address: lp, abi: LP.abi, functionName: "creatorFees", args: [alice.address] });
  assert.ok(cf > 0n);
  const b0 = await pub.getBalance({ address: alice.address });
  const r = await send(alice, lp, "claimCreatorFees", []);
  const b1 = await pub.getBalance({ address: alice.address });
  assert.equal(b1 - b0 + r.gasUsed * r.effectiveGasPrice, cf);

  const pf = await pub.readContract({ address: lp, abi: LP.abi, functionName: "protocolFees" });
  const t0 = await pub.getBalance({ address: treasury.address });
  await send(bob, lp, "claimProtocolFees", []); // n'importe qui peut déclencher, l'argent va au trésor
  const t1 = await pub.getBalance({ address: treasury.address });
  assert.equal(t1 - t0, pf);
});

test("admin : seul l'owner, frais plafonnés", async () => {
  await assert.rejects(() => send(alice, lp, "setConfig", [100n, 5000n, 0n, alice.address]));
  await assert.rejects(() => send(owner, lp, "setConfig", [301n, 5000n, 0n, treasury.address]));
  await send(owner, lp, "setConfig", [200n, 5000n, parseEther("0.01"), treasury.address]);
  await assert.rejects(() => send(bob, lp, "createToken", ["X", "X", "{}", 0n, far()], 0n));
  await send(bob, lp, "createToken", ["X", "X", "{}", 0n, far()], parseEther("0.01"));
  assert.equal(await pub.readContract({ address: lp, abi: LP.abi, functionName: "tokenCount" }), 2n);
});

test("token : transferts normaux et approve classique", async () => {
  await send(bob, lp, "buy", [token, 0n, far()], parseEther("1"));
  const bal = await pub.readContract({ address: token, abi: TK.abi, functionName: "balanceOf", args: [bob.address] });
  const h = await w(bob).writeContract({ address: token, abi: TK.abi, functionName: "transfer", args: [alice.address, bal / 2n] });
  await pub.waitForTransactionReceipt({ hash: h });
  // un tiers sans approve ne peut pas déplacer les tokens de bob
  await assert.rejects(async () => {
    const h2 = await w(alice).writeContract({ address: token, abi: TK.abi, functionName: "transferFrom", args: [bob.address, alice.address, 1n] });
    const r = await pub.waitForTransactionReceipt({ hash: h2 });
    if (r.status !== "success") throw new Error("reverted");
  });
});
