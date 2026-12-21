import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installer } from '../vivi/vos/vivi-vos-update.mjs';

// The bundled Electron version is a SemVer. GitHub tags and asset names retain
// their zero-padded public revision. Only index final, signed-manifest assets.
const [version, directory = 'dist'] = process.argv.slice(2);
assert.match(version, /^\d+\.\d+\.\d+-vos\.(0[1-9]|[1-9]\d)$/);
const normalized = version.replace(/-vos\.0([1-9])$/, '-vos.$1');
const envelope = JSON.parse(await readFile(join(directory,'ViviPI-update.json'),'utf8'));
const when = new Date().toISOString();
async function entry(asset) {
  assert.equal(asset.version,version);
  const sha256 = createHash('sha256');
  const sha512 = createHash('sha512');
  let size = 0;
  for await (const chunk of createReadStream(join(directory,asset.name))) {
    sha256.update(chunk);
    sha512.update(chunk);
    size += chunk.length;
  }
  assert(size > 0);
  assert.equal(sha256.digest('hex'),asset.digest);
  return {url:asset.name,sha512:sha512.digest('base64'),size};
}
const mac = await Promise.all(['x64','arm64'].map(arch =>
  entry(installer(envelope,'darwin',arch).zip)));
const win = [await entry(installer(envelope,'win32','x64'))];
for (const [name, files] of [['latest-mac.yml',mac],['latest.yml',win]]) {
  const lines = ['version: '+normalized,'files:'];
  for (const file of files) {
    lines.push('  - url: '+file.url,'    sha512: '+file.sha512,'    size: '+file.size);
  }
  lines.push('path: '+files[0].url,'sha512: '+files[0].sha512,"releaseDate: '"+when+"'");
  await writeFile(join(directory,name),lines.join('\n')+'\n');
}
