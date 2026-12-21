import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function numericVersion(upstream) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(upstream)) throw Error('Invalid upstream version');
  return upstream.split('-')[0];
}

export function nextVersion(upstream, previous = '') {
  const prefix = numericVersion(upstream) + '-vos.';
  const counter = previous.startsWith(prefix) ? previous.slice(prefix.length) : '00';
  if (!/^\d{2}$/.test(counter) || counter === '99') throw Error('Invalid or exhausted VOS counter');
  return prefix + String(Number(counter) + 1).padStart(2, '0');
}

function stage(upstream, previous) {
  const base = numericVersion(upstream);
  const version = previous.startsWith(base + '-vos.') ? previous : nextVersion(upstream);
  if (!/-vos\.(0[1-9]|[1-9]\d)$/.test(version) || version.slice(0,-7) !== base ||
      (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'vivipi-v' + version)) {
    throw Error('Release version does not match the imported source or trigger');
  }
  const file = 'apps/desktop/package.json';
  const pkg = JSON.parse(readFileSync(file, 'utf8'));
  if (pkg.version !== upstream) throw Error('Desktop upstream version mismatch');
  // Numeric SemVer identifiers cannot have leading zeros. Keep the public
  // two-digit counter in the UI, macOS bundle, filenames and signed manifest.
  pkg.version = version.replace(/-vos\.0([1-9])$/, '-vos.$1');
  pkg.build.mac.bundleShortVersion = version;
  for (const target of ['mac','nsis']) {
    pkg.build[target].artifactName = pkg.build[target].artifactName.replace('${version}',version);
  }
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
  const protocol = 'packages/shared/src/protocol.ts';
  const source = readFileSync(protocol, 'utf8');
  const original = 'export const APP_VERSION = "' + upstream + '";';
  if (!source.includes(original)) throw Error('Shared upstream version mismatch');
  writeFileSync(protocol, source.replace(original, 'export const APP_VERSION = "' + version + '";'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const upstream = JSON.parse(readFileSync('package.json','utf8')).version;
  const previous = existsSync('VERSION') ? readFileSync('VERSION','utf8').trim() : '';
  if (process.argv[2] === '--stage') stage(upstream, previous);
  else console.log(nextVersion(upstream, previous));
}
