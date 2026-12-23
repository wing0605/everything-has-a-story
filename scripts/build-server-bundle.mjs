import fs from 'fs';
import path from 'path';
import { build } from 'esbuild';

const rootDir = process.cwd();
const outFile = path.resolve(rootDir, 'dist-server', 'server.cjs');

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.resolve(rootDir, 'server.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['vite', 'tsx', 'esbuild', 'electron'],
  sourcemap: false,
  minify: false,
  logLevel: 'info',
  banner: {
    js: '/* Standalone bundled server for Portable .exe & Electron Desktop */',
  },
});

const stat = fs.statSync(outFile);
console.log(`[build-server] Generated ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`);
