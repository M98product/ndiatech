// Tests du contrat ObsydLocker sur une chaîne Ganache en mémoire
const ganache = require('ganache');
const { ethers } = require('ethers');
const L = require('../build/ObsydLocker.json');
const T = require('../build/TestToken.json');
const assert = require('assert');

(async () => {
  const g = ganache.provider({ logging: { quiet: true }, chain: { hardfork: 'shanghai' }, wallet: { totalAccounts: 3 } });
  const provider = new ethers.BrowserProvider(g);
  const [a, b] = [await provider.getSigner(0), await provider.getSigner(1)];
  const A = await a.getAddress(), B = await b.getAddress();
  const DEAD = '0x000000000000000000000000000000000000dEaD';
  const e = (n) => ethers.parseEther(String(n));

  const locker = await (await new ethers.ContractFactory(L.abi, L.bytecode, a).deploy()).waitForDeployment();
  const tok = await (await new ethers.ContractFactory(T.abi, T.bytecode, a).deploy('Test', 'TST', e(1_000_000))).waitForDeployment();
  const LA = await locker.getAddress();
  const now = async () => (await provider.getBlock('latest')).timestamp;
  const mine = (s) => g.request({ method: 'evm_mine', params: [{ timestamp: s }] });
  const reverts = async (p, name) => { try { await (await p).wait?.(); } catch (err) { assert(err.code === 'CALL_EXCEPTION', 'expected revert ' + name + ' got ' + err.message); if (err.revert?.name) assert.equal(err.revert.name, name); return; } throw new Error('no revert, expected ' + name); };

  // Burn
  await (await tok.approve(LA, e(100))).wait();
  await (await locker.burn(await tok.getAddress(), e(100))).wait();
  assert.equal(await tok.balanceOf(DEAD), e(100));
  assert.equal(await locker.totalBurned(await tok.getAddress()), e(100));
  console.log('✓ burn');

  // Lock
  const t0 = await now();
  await (await tok.approve(LA, e(500))).wait();
  await (await locker.lock(await tok.getAddress(), e(500), t0 + 3600, 'Team')).wait();
  assert.equal(await locker.locksCount(), 1n);
  assert.equal(await locker.totalLocked(await tok.getAddress()), e(500));
  const lk = await locker.getLock(0);
  assert.equal(lk.owner, A); assert.equal(lk.label, 'Team');
  console.log('✓ lock');

  await reverts(locker.withdraw(0), 'StillLocked'); console.log('✓ withdraw avant échéance refusé');
  await reverts(locker.connect(b).withdraw(0), 'NotOwner'); console.log('✓ withdraw par un tiers refusé');
  await reverts(locker.extend(0, t0 + 10), 'BadUnlock');
  await (await locker.extend(0, t0 + 7200)).wait(); console.log('✓ extend');
  await (await tok.approve(LA, e(50))).wait();
  await (await locker.increase(0, e(50))).wait();
  assert.equal((await locker.getLock(0)).amount, e(550)); console.log('✓ increase');

  const [ids, locks] = await locker.getRecentLocks(0, 10);
  assert.equal(ids.length, 1); assert.equal(locks[0].amount, e(550));
  assert.deepEqual((await locker.getLockIdsByOwner(A)).map(Number), [0]);
  console.log('✓ views');

  await (await locker.transferLock(0, B)).wait();
  await reverts(locker.withdraw(0), 'NotOwner');
  await mine((await now()) + 7300);
  const before = await tok.balanceOf(B);
  await (await locker.connect(b).withdraw(0)).wait();
  assert.equal((await tok.balanceOf(B)) - before, e(550));
  assert.equal(await locker.totalLocked(await tok.getAddress()), 0n);
  await reverts(locker.connect(b).withdraw(0), 'AlreadyWithdrawn');
  console.log('✓ transfer + withdraw après échéance');
  console.log('ALL TESTS PASSED');
})().catch((e) => { console.error(e); process.exit(1); });
