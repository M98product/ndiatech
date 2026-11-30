// Compile les contrats et écrit build/*.json (abi + bytecode)
const fs = require('fs');
const path = require('path');
const solc = require('solc');

const dir = path.join(__dirname, '..', 'contracts');
const sources = {};
for (const f of fs.readdirSync(dir)) if (f.endsWith('.sol')) sources[f] = { content: fs.readFileSync(path.join(dir, f), 'utf8') };

const input = {
  language: 'Solidity',
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    viaIR: true,
    evmVersion: 'paris',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
  },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
let fail = false;
for (const e of out.errors || []) { console.error(e.formattedMessage); if (e.severity === 'error') fail = true; }
if (fail) process.exit(1);

const build = path.join(__dirname, '..', 'build');
fs.mkdirSync(build, { recursive: true });
for (const file in out.contracts) for (const name in out.contracts[file]) {
  const c = out.contracts[file][name];
  fs.writeFileSync(path.join(build, name + '.json'), JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }, null, 1));
  console.log('compiled', name, (c.evm.bytecode.object.length / 2) + ' bytes');
}
