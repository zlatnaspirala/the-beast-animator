import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const cacheConfigPath = path.join(rootDir, 'app-cache.config.json');
const pkgPath = path.join(rootDir, 'package.json');
const publicSwPath = path.join(rootDir, 'public', 'sw.js');

const cacheConfig = JSON.parse(fs.readFileSync(cacheConfigPath, 'utf8'));
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const prevVersion = Number(cacheConfig.cacheVersion) || 1;
const nextVersion = prevVersion + 1;

const [major = 1, minor = 0, patch = 0] = String(cacheConfig.semver || '1.0.0')
  .split('.')
  .map((n) => Number.parseInt(n, 10) || 0);
const nextSemver = `${major}.${minor}.${patch + 1}`;

cacheConfig.cacheVersion = nextVersion;
cacheConfig.semver = nextSemver;

pkg.version = nextSemver;

fs.writeFileSync(cacheConfigPath, JSON.stringify(cacheConfig, null, 2) + '\n', 'utf8');
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

if (fs.existsSync(publicSwPath)) {
  let swText = fs.readFileSync(publicSwPath, 'utf8');
  swText = swText.replace(
    /const CACHE_BASE_VERSION = \d+;/,
    `const CACHE_BASE_VERSION = ${nextVersion};`,
  );
  swText = swText.replace(
    /const APP_SEMVER = '[^']*';/,
    `const APP_SEMVER = '${nextSemver}';`,
  );
  fs.writeFileSync(publicSwPath, swText, 'utf8');
}

console.log(
  `[app-cache] Bumped cache version: v${prevVersion} -> v${nextVersion} (semver ${nextSemver})`,
);
