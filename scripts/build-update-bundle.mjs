import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

const rootDir = process.cwd();
const pkgPath = path.resolve(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));

const rawVersion = (process.env.RELEASE_VERSION || pkg.version || '1.0.0').trim().replace(/^v/i, '');
const version = /^\d+\.\d+\.\d+/.test(rawVersion) ? rawVersion.split('-')[0] : '1.0.0';
const repoSlug = (process.env.GITHUB_REPOSITORY || process.env.UPDATE_GITHUB_REPO || '').trim();

const distDir = path.resolve(rootDir, 'dist');
const serverCjsPath = path.resolve(rootDir, 'dist-server', 'server.cjs');
const outDir = path.resolve(rootDir, 'release', 'update');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('[build-update-bundle] Missing dist/index.html. Run `npm run build` first.');
  process.exit(1);
}
if (!fs.existsSync(serverCjsPath)) {
  console.error('[build-update-bundle] Missing dist-server/server.cjs. Run `npm run build:server` first.');
  process.exit(1);
}

const versionMeta = {
  version,
  ...(repoSlug ? { repo: repoSlug } : {}),
  builtAt: new Date().toISOString(),
};

// Write version.json at root (bundled inside Electron app so it knows its own version & GitHub repo)
fs.writeFileSync(
  path.resolve(rootDir, 'version.json'),
  JSON.stringify(versionMeta, null, 2) + '\n',
  'utf-8'
);

const zip = new JSZip();

function addDirToZip(dirPath, zipPrefix) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    const rel = `${zipPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      addDirToZip(full, rel);
    } else if (entry.isFile()) {
      zip.file(rel, fs.readFileSync(full));
    }
  }
}

addDirToZip(distDir, 'dist');
zip.file('dist-server/server.cjs', fs.readFileSync(serverCjsPath));
zip.file('version.json', JSON.stringify(versionMeta, null, 2) + '\n');

fs.mkdirSync(outDir, { recursive: true });
const bundleName = `everything-has-a-story-update-${version}.zip`;
const bundlePath = path.join(outDir, bundleName);

const zipBuf = await zip.generateAsync({
  type: 'nodebuffer',
  compression: 'DEFLATE',
  compressionOptions: { level: 6 },
});
fs.writeFileSync(bundlePath, zipBuf);

// Compute SHA256SUMS.txt covering the hot-update bundle and any built .exe installers
function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

const checksumLines = [`${sha256File(bundlePath)}  ${bundleName}`];

for (const subDir of ['electron', 'portable']) {
  const dir = path.resolve(rootDir, 'release', subDir);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    if (!name.toLowerCase().endsWith('.exe')) continue;
    if (name.startsWith('__uninstaller')) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isFile()) {
      checksumLines.push(`${sha256File(full)}  ${name}`);
    }
  }
}

const checksumPath = path.join(outDir, 'SHA256SUMS.txt');
fs.writeFileSync(checksumPath, checksumLines.join('\n') + '\n', 'utf-8');

const sizeKb = (zipBuf.byteLength / 1024).toFixed(1);
console.log(`[build-update-bundle] Generated ${bundlePath} (${sizeKb} KB)`);
console.log(`[build-update-bundle] Generated ${checksumPath} (${checksumLines.length} entries)`);
