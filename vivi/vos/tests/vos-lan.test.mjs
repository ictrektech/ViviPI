import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDevice, relocation, sameSubnet } from '../vivi-vos-lan.mjs';

const host = {origin:'https://192.168.1.2:1180', pin:'trusted', password:'encrypted', lanDevice:'vos-a'};
const device = {device:'vos-a', address:'192.168.1.3'};
test('discovery only accepts private VOS sources and ignores embedded URLs', () => {
  const packet = Buffer.from(JSON.stringify({alias:'vos-a', fingerprint:'ephemeral', deviceModel:'headless', url:'https://example.org'}));
  assert.deepEqual(parseDevice(packet,device.address), device);
  assert.equal(parseDevice(packet,'8.8.8.8'), undefined);
  assert.equal(parseDevice(Buffer.from('{'), device.address), undefined);
  assert.equal(parseDevice(Buffer.alloc(4097), device.address), undefined);
});
test('movement requires the saved certificate, preserves the port and rejects ambiguity', async () => {
  const verify = async (url, pin) => url.hostname === device.address && pin === host.pin;
  const other = {...device,address:'192.168.1.4'};
  assert.deepEqual(await relocation(host,[other,device],verify), {origin:'https://192.168.1.3:1180',lanDevice:'vos-a'});
  assert.deepEqual(await relocation(host,[other],verify), {conflict:true});
  assert.equal(await relocation(host,[other,device],async () => true), undefined);
  assert.equal(await relocation({...host,pin:''},[device],verify), undefined);
  assert.equal(await relocation({...host,lanDevice:undefined},[device],verify), undefined);
  assert.equal(await relocation(host,[{...device,device:'vos-b'}],verify), undefined);
});

test('ignore broadcasts from unrelated bridge networks', () => {
  const lan = {address:'192.168.1.9', netmask:'255.255.255.0'};
  assert.equal(sameSubnet(lan, '192.168.1.42'), true);
  assert.equal(sameSubnet(lan, '172.17.0.1'), false);
  assert.equal(sameSubnet(lan, '169.254.2.3'), false);
});

test('VOS renewal requires the original device CA, server usage, address and valid dates', async t => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { validRenewal } = await import('../vivi-vos-lan.mjs');
  try { execFileSync('openssl', ['version']); } catch { return t.skip('OpenSSL unavailable'); }
  const cwd = mkdtempSync(join(tmpdir(), 'vos-ca-'));
  t.after(() => rmSync(cwd, {recursive:true, force:true}));
  const run = (...args) => execFileSync('openssl', args, {cwd, stdio:'pipe'});
  const read = name => readFileSync(join(cwd, name));
  for (const name of ['device', 'other']) {
    run('req', '-new', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
      '-subj', '/CN=ICTREK VOS TLS Root CA (abc123)', '-addext', 'basicConstraints=critical,CA:TRUE',
      '-keyout', name+'.key', '-out', name+'.crt');
  }
  const root = read('device.crt');
  for (const [serial, ip, usage] of [[1,'192.168.1.2','serverAuth'],[2,'192.168.1.3','serverAuth'],[3,'192.168.1.3','clientAuth']]) {
    run('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=VOS', '-keyout', 'leaf.key', '-out', 'leaf.csr');
    writeFileSync(join(cwd,'ext'), 'subjectAltName=IP:'+ip+'\nextendedKeyUsage='+usage+'\n');
    run('x509','-req','-days','1','-in','leaf.csr','-CA','device.crt','-CAkey','device.key',
      '-set_serial',String(serial),'-extfile','ext','-out','leaf.crt');
    const leaf = read('leaf.crt');
    assert.equal(validRenewal(leaf, ip, root), usage === 'serverAuth');
    assert.equal(validRenewal(leaf, '192.168.1.9', root), false);
    assert.equal(validRenewal(leaf, ip, read('other.crt')), false);
    assert.equal(validRenewal(leaf, ip, root, Date.now()+36*3600000), false);
    assert.equal(validRenewal(leaf, ip, undefined), false);
  }
});

test('switching sidebar accounts requires new credentials and verifies the web identity', async () => {
  const { vosAccount, sidebarSignIn } = await import('../vivi-vos-client.mjs');
  const { runInNewContext } = await import('node:vm');
  const origin = 'https://lab.test:1180';
  const saved = { id:'device', origin, username:'alice', password:'sealed' };
  assert.throws(() => vosAccount([saved], origin, 'bob', '', saved.id));
  assert.throws(() => vosAccount([saved], origin, 'bob', 'new', 'missing'));
  assert.throws(() => vosAccount([saved], 'https://other.test', 'bob', 'new', saved.id));
  assert.equal(vosAccount([saved], origin, 'bob', 'new', saved.id), saved);
  const script = sidebarSignIn(origin, 'bob', {access_token:'session', password:'sealed'});
  assert.ok(!script.includes('sealed'));
  const window = {};
  const location = {origin, pathname:'/', search:'', hash:'#/auth/login'};
  const userInfo = {username:'alice'};
  const stores = new Map([
    ['core-access', {setTokenSet(token) { assert.equal(token, 'session'); }}],
    ['core-user', {userInfo}],
  ]);
  const globals = {$pinia:{_s:stores}, $router:{isReady() {}, replace() { location.hash = '#/dashboard'; }}};
  const document = {querySelector:() => ({__vue_app__:{config:{globalProperties:globals}}})};
  const run = () => runInNewContext(script, {window, top:window, document, location, setTimeout:fn => fn()});
  assert.equal(await run(), false);
  location.hash = '#/auth/login';
  userInfo.username = 'bob';
  assert.equal(await run(), true);
  location.hash = '#/auth/login';
  location.origin = 'https://other.test';
  assert.equal(await run(), false);
  assert.equal(location.hash, '#/auth/login');
});
