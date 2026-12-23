import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const rawArg = (process.argv[2] || process.env.RELEASE_VERSION || '').trim();

const pkgPath = path.resolve(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

const candidate = rawArg || String(pkg.version || '1.0.0');
const match = /^v?(\d+\.\d+\.\d+)/i.exec(candidate);
const version = match && match[1] !== '0.0.0' ? match[1] : '1.0.0';
const repo = (
  process.env.GITHUB_REPOSITORY ||
  process.env.UPDATE_GITHUB_REPO ||
  'wing0605/everything-has-a-story'
).trim();

// 1. Update package.json
pkg.version = version;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');

// 2. Update electron-builder configs cleanly without shell escaping hazards
for (const ymlName of ['electron-builder.yml', 'electron-builder-portable.yml']) {
  const ymlPath = path.resolve(rootDir, ymlName);
  if (!fs.existsSync(ymlPath)) continue;
  const raw = fs.readFileSync(ymlPath, 'utf-8');
  const updated = raw.replace(/^(\s*version:\s*).+$/m, (_full, prefix) => `${prefix}${version}`);
  fs.writeFileSync(ymlPath, updated, 'utf-8');
}

// 3. Write version.json embedded into Electron builds and hot-update bundles
const versionMeta = {
  version,
  ...(repo ? { repo } : {}),
  builtAt: new Date().toISOString(),
};
fs.writeFileSync(
  path.resolve(rootDir, 'version.json'),
  JSON.stringify(versionMeta, null, 2) + '\n',
  'utf-8'
);

console.log(`[sync-release-version] Synced version=${version}${repo ? ` repo=${repo}` : ''}`);
