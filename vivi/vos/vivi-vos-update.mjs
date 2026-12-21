import { createHash, verify } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

const releases = 'https://github.com/ictrektech/ViviPI/releases/';
const publicKey = `
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA1mlMKuBgdPTcOpi7+UZu
PpM5YYytbdFvD8td5KpaXo+vREu3K35uTvtI7Ij78QXGq3/CxPnMCsGtSTky9ERY
FCHOnvzHBWgTIEjEEY3iIpEqiretL45qWhiPc/K8i0xP7h46RsiHuhg3/quY54hf
t/s9ZXL2TBCM1lvcVw0jDePkwiIEKsm+W6OTp/doQnnlrOmFooi8RWM1TW3LPqWB
Ay2lmfjdocoPAQ9DzvhRjD08h8PaZxWA0YscYb+qCJyCiEfu0Xdg8cO4a/GN1piL
CDBFshF1nyVvL9oeKPetUljDAUiP4X0xayuJIS5G1AEKgnK+GFvSfJvGxL9SjCII
tDqetCjxFS/dY4IQw0kPHK6Fo7PkR5OAE7iEuoss6HlsEuxy8qycZ6H5wcgHLjBq
QdXgb8R4lRHpH6Bthon1fY25A7+0lp4i8INT3YB/Y4Nco2jjZCAqUtGCYCObLvA+
uYBQ1V5Qow7/tIGYbdC82hOOAQJJvr4s3SIdHkHck5ZDAgMBAAE=
-----END PUBLIC KEY-----
`.trim();

function revision(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-vos\.(0?[1-9]|[1-9]\d))?$/.exec(version);
  if (!match) throw new Error('Invalid ViviPI version');
  return match.slice(1).map(value => Number(value ?? 0));
}

export function newer(version, current) {
  const installed = revision(current);
  const delta = revision(version).map((n, i) => n - installed[i]);
  return (delta.find(Boolean) ?? 0) > 0;
}

export function installer({ payload, signature }, platform, arch, key = publicKey) {
  if (!verify('sha256', Buffer.from(payload), key, Buffer.from(signature, 'base64'))) {
    throw new Error('Invalid update signature');
  }
  const { version, hashes } = JSON.parse(payload);
  revision(version);
  const suffix = platform === 'win32' ? 'win-x64.exe'
    : platform === 'darwin' && ['x64', 'arm64'].includes(arch) ? 'mac-' + arch + '.dmg' : null;
  if (!suffix) throw new Error('Unsupported platform');
  const name = 'ViviPI-' + version + '-' + suffix;
  const digest = hashes[name];
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Missing installer checksum');
  const zipName = name.replace(/\.dmg$/,'.zip');
  const zip = platform === 'darwin' && /^[a-f0-9]{64}$/.test(hashes[zipName])
    ? {version,name:zipName,digest:hashes[zipName]} : undefined;
  return { version, name, digest, zip };
}

async function retrieve(fetch, path, timeout, consume) {
  const routes = ['', 'https://ghfast.top/', 'https://gh-proxy.com/'];
  for (const prefix of routes) {
    const controller = new AbortController();
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(), timeout);
    };
    try {
      reset();
      const r = await fetch(prefix + releases + path, {
        credentials: 'omit', cache: 'no-store', signal: controller.signal,
      });
      if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
      return await consume(r.body, reset);
    } catch (error) {
      if (prefix === routes.at(-1)) throw error;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
}

export function latest(fetch, platform, arch, key = publicKey) {
  return retrieve(fetch, 'latest/download/ViviPI-update.json', 12000, async body => {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of body) {
      if ((bytes += chunk.length) > 16384) throw new Error('Invalid manifest size');
      chunks.push(chunk);
    }
    return installer(JSON.parse(Buffer.concat(chunks).toString()), platform, arch, key);
  });
}

// Destination is inside a fresh private directory. Never overwrite an existing download.
export function download(fetch, { version, name, digest }, file, progress) {
  return retrieve(fetch, 'download/v' + version + '/' + name, 30000, async (body, reset) => {
    const hash = createHash('sha256');
    let bytes = 0;
    try {
      await pipeline(body, async function* (source) {
        for await (const chunk of source) {
          reset();
          if ((bytes += chunk.length) > 2 ** 31) throw new Error('Installer too large');
          hash.update(chunk);
          progress?.(bytes);
          yield chunk;
        }
      }, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
      if (hash.digest('hex') !== digest) throw new Error('Installer checksum mismatch');
    } catch (error) {
      if (error.code !== 'EEXIST') await rm(file, { force: true });
      throw error;
    }
  });
}

// Squirrel.Mac verifies the installed application's designated signing requirement.
// Serve only the signed release's verified ZIP, over a single-use private feed.
export async function stageMacUpdate(updater, file, release) {
  const {createServer} = await import('node:http');
  const {randomUUID} = await import('node:crypto');
  const {readFile} = await import('node:fs/promises');
  const bytes = await readFile(file);
  if (createHash('sha256').update(bytes).digest('hex') !== release.digest) throw new Error('Update changed');
  const route = '/' + randomUUID();
  await new Promise((resolve,reject) => {
    const server = createServer((req,res) => {
      const host = '127.0.0.1:' + server.address().port;
      if (req.headers.host !== host || !['GET','HEAD'].includes(req.method)) return res.writeHead(403).end();
      if (req.url === route) {
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({url:'http://'+host+route+'/app.zip',name:release.version}));
      } else if (req.url === route+'/app.zip') {
        res.writeHead(200,{'Content-Type':'application/zip','Content-Length':bytes.length});
        res.end(bytes);
      } else res.writeHead(404).end();
    });
    const fail = error => finish(error instanceof Error ? error : new Error('Update unavailable'));
    const ready = () => finish();
    const timer = setTimeout(()=>fail(new Error('Update staging timed out')),180000);
    function finish(error) {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
      updater.off('error',fail);
      updater.off('update-not-available',fail);
      updater.off('update-downloaded',ready);
      if (error) reject(error);
      else resolve();
    }
    server.once('error',fail);
    updater.once('error',fail);
    updater.once('update-not-available',fail);
    updater.once('update-downloaded',ready);
    server.listen(0,'127.0.0.1',()=>{
      try {
        updater.setFeedURL({url:'http://127.0.0.1:'+server.address().port+route});
        updater.checkForUpdates();
      } catch (error) { fail(error); }
    });
  });
}
