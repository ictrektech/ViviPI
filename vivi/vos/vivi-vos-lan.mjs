import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { randomUUID, X509Certificate } from 'node:crypto';
import { isIPv4 } from 'node:net';
import { connect } from 'node:tls';

const group = '224.0.0.167';
const port = 53317;
const fingerprint = randomUUID();
const privateIP = ip => isIPv4(ip) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip);

// Announcements are hints only. Never take a URL, credentials or a trusted pin from UDP.
export function sameSubnet(nic, address) {
  if (!isIPv4(address) || !isIPv4(nic.netmask)) return false;
  const target = address.split('.');
  const local = nic.address.split('.');
  return nic.netmask.split('.').every((mask, i) => (target[i] & mask) === (local[i] & mask));
}

export function parseDevice(packet, address) {
  if (!privateIP(address) || packet.length > 4096) return;
  try {
    const d = JSON.parse(packet.toString());
    if (typeof d.alias !== 'string' || !/^vos-[a-z0-9_.:-]{1,128}$/i.test(d.alias) ||
        typeof d.fingerprint !== 'string' || !d.fingerprint || d.fingerprint.length > 256 ||
        d.fingerprint === fingerprint || d.deviceModel !== 'headless') return;
    return { device: d.alias, address };
  } catch { return; }
}

export function discover(duration = 3500) {
  return new Promise(resolve => {
    const interfaces = Object.entries(networkInterfaces())
      .filter(([name]) => !/^(docker|br-|veth|virbr|vmnet|vboxnet)/.test(name))
      .flatMap(([, list]) => list)
      .filter(nic => nic && !nic.internal && privateIP(nic.address));
    const seen = new Map();
    const socket = createSocket({type:'udp4', reuseAddr:true});
    const finish = () => {
      clearTimeout(timer);
      try { socket.close(); } catch { /* binding failed */ }
      resolve([...seen.values()]);
    };
    const timer = setTimeout(finish, duration);
    socket.on('error', finish);
    socket.on('message', (packet, source) => {
      if (!interfaces.some(nic => sameSubnet(nic, source.address))) return;
      const result = parseDevice(packet, source.address);
      if (result && seen.size < 128) seen.set(result.device + '/' + result.address, result);
    });
    socket.bind(port, () => {
      const body = Buffer.from(JSON.stringify({
        alias:'ViviAgent', version:'2.1', deviceModel:'desktop', deviceType:'desktop',
        fingerprint, port, protocol:'https', download:false, announcement:true, announce:true,
      }));
      try { socket.setMulticastTTL(1); } catch { finish(); return; }
      for (const nic of interfaces) {
        try {
          socket.addMembership(group, nic.address);
          socket.setMulticastInterface(nic.address);
          socket.send(body, port, group, () => {});
        } catch { /* An unavailable interface does not disable the others. */ }
      }
    });
  });
}

// A raw TLS handshake checks the saved certificate before any session or login is used.
// VOS reissues the server certificate when an interface address changes.
// Only the device's own TLS CA may authorize a replacement.
export function validRenewal(data, hostname, rootPem, now = Date.now()) {
  if (!rootPem) return false;
  try {
    const root = new X509Certificate(rootPem);
    const leaf = new X509Certificate(data);
    const current = cert => Date.parse(cert.validFrom) <= now && now < Date.parse(cert.validTo);
    return root.ca && !leaf.ca && current(root) && current(leaf) &&
      /^CN=ICTREK VOS TLS Root CA \([a-zA-Z0-9_-]+\)$/m.test(root.subject) &&
      root.checkIssued(root) && root.verify(root.publicKey) &&
      leaf.checkIssued(root) && leaf.verify(root.publicKey) &&
      !!leaf.keyUsage?.includes('1.3.6.1.5.5.7.3.1') &&
      !!(isIPv4(hostname) ? leaf.checkIP(hostname) : leaf.checkHost(hostname, {subject:'never', wildcards:false}));
  } catch { return false; }
}

function peerAt(url) {
  return new Promise(resolve => {
    const socket = connect({host:url.hostname, port:Number(url.port || 443), rejectUnauthorized:false,
      servername:isIPv4(url.hostname) ? undefined : url.hostname});
    const finish = peer => { socket.destroy(); resolve(peer); };
    socket.setTimeout(3000, () => finish(null));
    socket.once('error', () => finish(null));
    socket.once('close', () => resolve(null));
    socket.once('secureConnect', () => finish(socket.getPeerCertificate(true)));
  });
}

function exact(peer, pin) {
  return !!pin && peer?.fingerprint256?.replaceAll(':','').toLowerCase() === pin;
}

export async function deviceRoot(host) {
  if (!host.pin) return;
  const url = new URL(host.origin);
  if (url.protocol !== 'https:' || !privateIP(url.hostname)) return;
  const peer = await peerAt(url);
  if (!exact(peer, host.pin) || !peer.issuerCertificate?.raw) return;
  const root = peer.issuerCertificate.raw;
  if (validRenewal(peer.raw, url.hostname, root)) return new X509Certificate(root).toString();
}

async function matchesPin(url, pin, root) {
  const peer = await peerAt(url);
  return root ? validRenewal(peer?.raw, url.hostname, root) : exact(peer, pin);
}

export async function relocation(host, devices, verify = matchesPin) {
  if (!host.pin || !host.password) return;
  const url = new URL(host.origin);
  if (!privateIP(url.hostname) || url.protocol !== 'https:') return;
  const matches = devices.filter(d => host.lanDevice ? d.device === host.lanDevice : d.address === url.hostname);
  if (!matches.length || matches.length > 8) return;
  if (host.lanDevice && matches.some(d => d.address === url.hostname)) return { unchanged:true };
  const verified = await Promise.all(matches.map(async ({device, address}) => {
    if (!privateIP(address)) return;
    const target = new URL(url);
    target.hostname = address;
    if (await verify(target, host.pin, host.tlsRoot)) return { lanDevice:device, origin:target.origin };
  }));
  const valid = verified.filter(Boolean);
  if (!valid.length) return { conflict:true };
  if (valid.length === 1) return valid[0];
}

export function lanMonitor({load, commit, allowed, onMove, onEnroll}) {
  let pending, last = 0, devices = [];
  const conflicts = new Set();
  function candidates() {
    const unique = new Map();
    for (const item of devices) {
      if (!unique.has(item.device)) unique.set(item.device, item);
    }
    return [...unique.values()];
  }
  async function update() {
    devices = await discover();
    if (!allowed()) return [];
    const hosts = await load();
    for (const host of hosts) {
      if (host.pin && !host.tlsRoot && allowed()) {
        const tlsRoot = await deviceRoot(host);
        if (tlsRoot && allowed()) {
          const saved = await commit(items => items.map(item => item.id === host.id && item.pin === host.pin &&
            item.origin === host.origin && !item.tlsRoot ? {...item, tlsRoot} : item));
          const enrolled = saved.find(item => item.id === host.id && item.pin === host.pin && item.tlsRoot === tlsRoot);
          if (enrolled && allowed()) onEnroll(enrolled);
        }
      }
      const move = await relocation(host, devices);
      if (!allowed()) return [];
      if (move?.conflict) { conflicts.add(host.id); continue; }
      if (!move) continue;
      if (move.unchanged) { conflicts.delete(host.id); continue; }
      conflicts.delete(host.id);
      let moved;
      await commit(items => items.map(item => {
        if (item.id !== host.id || item.pin !== host.pin || item.origin !== host.origin ||
            items.some(other => other.id !== item.id && other.origin === move.origin && other.username === item.username)) return item;
        const next = {...item, ...move};
        if (next.origin !== item.origin) moved = next;
        return next;
      }));
      if (moved) await onMove(moved);
    }
    return candidates();
  }
  return {
    conflicts,
    deviceAt(origin) {
      const found = devices.filter(d => d.address === new URL(origin).hostname);
      return found.length === 1 ? found[0].device : undefined;
    },
    scan() {
      if (!allowed()) return Promise.resolve([]);
      if (pending) return pending;
      if (Date.now() - last < 5000) return Promise.resolve(candidates());
      last = Date.now();
      pending = update().finally(() => { pending = undefined; });
      return pending;
    },
  };
}
