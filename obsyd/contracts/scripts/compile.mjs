// Compile les contrats avec solc-js (aucun téléchargement de compilateur).
import solc from "solc";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const srcDir = path.join(root, "src");
const sources = {};
for (const f of fs.readdirSync(srcDir)) {
  if (f.endsWith(".sol")) sources[`src/${f}`] = { content: fs.readFileSync(path.join(srcDir, f), "utf8") };
}

function findImports(p) {
  const candidates = [path.join(root, "node_modules", p), path.join(root, p)];
  for (const c of candidates) if (fs.existsSync(c)) return { contents: fs.readFileSync(c, "utf8") };
  return { error: "not found: " + p };
}

const input = {
  language: "Solidity",
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "cancun",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
let failed = false;
for (const e of out.errors ?? []) {
  console[e.severity === "error" ? "error" : "warn"](e.formattedMessage);
  if (e.severity === "error") failed = true;
}
if (failed) process.exit(1);

const outDir = path.join(root, "out");
fs.mkdirSync(outDir, { recursive: true });
for (const [file, contracts] of Object.entries(out.contracts)) {
  if (!file.startsWith("src/")) continue;
  for (const [name, c] of Object.entries(contracts)) {
    const artifact = { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(artifact, null, 2));
    console.log(`${name}: runtime ${c.evm.deployedBytecode.object.length / 2} bytes`);
  }
}
