import test from 'node:test';
import assert from 'node:assert/strict';
import { nextVersion } from '../scripts/vivipi-version.mjs';
import { newer } from './vos/vivi-vos-update.mjs';

test('the counter starts at 01 and resets when upstream changes', () => {
  assert.equal(nextVersion('0.25.1-beta.1'), '0.25.1-vos.01');
  assert.equal(nextVersion('0.25.1', '0.25.1-beta.1-vos.07'), '0.25.1-vos.01');
  assert.equal(nextVersion('0.25.1-beta.2', '0.25.1-vos.01'), '0.25.1-vos.02');
  assert.equal(nextVersion('0.25.2-rc.1', '0.25.1-vos.09'), '0.25.2-vos.01');
  assert.equal(nextVersion('0.25.1', '0.25.1-vos.09'), '0.25.1-vos.10');
  assert.throws(() => nextVersion('0.25.1', '0.25.1-vos.99'));
});

test('compare the numeric upstream version then the VOS counter', () => {
  const versions = ['0.1.3','0.25.1-vos.01','0.25.1-vos.02','0.25.1-vos.10','0.26.0-vos.01'];
  for (const [i, x] of versions.entries()) for (const [j, y] of versions.entries()) {
    assert.equal(newer(x,y), i > j);
  }
  assert.equal(newer('0.25.1-vos.01','0.25.1-vos.1'),false);
  assert.throws(() => newer('0.25.1-vos.00','0.1.3'));
  assert.throws(() => newer('0.25.1-beta.1-vos.01','0.1.3'));
});
