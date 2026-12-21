import { installer } from '../vivi/vos/vivi-vos-update.mjs';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const manifest = JSON.parse(await readFile('dist/ViviPI-update.json','utf8'));
const version = process.argv[2];
const files = [];
for (const [os, arch] of [['darwin','arm64'],['darwin','x64'],['win32','x64']]) {
  const release = installer(manifest,os,arch);
  assert.equal(release.version,version);
  files.push(release.name);
  if (os === 'darwin') files.push(release.name.replace(/\.dmg$/,'.zip'));
}
for (const file of files) {
  const hash = createHash('sha256');
  const path = 'dist/' + file;
  assert.ok((await stat(path)).size > 0);
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  assert.equal(hash.digest('hex'), JSON.parse(manifest.payload).hashes[file]);
}
