import path from 'path';
import { spawnSync } from 'child_process';

const rootDir = process.cwd();
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function runStep(label, cmd, args) {
  console.log(`\n==> ${label}`);
  const needsShell = isWin && cmd.toLowerCase().endsWith('.cmd');
  const result = spawnSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: needsShell,
  });
  if (result.status !== 0) {
    console.error(`[build-electron-exe] Failed at step: ${label}`);
    process.exit(result.status || 1);
  }
}

runStep('1/3 构建前端静态资源 (vite build)', npmCmd, ['run', 'build']);
runStep('2/3 打包独立服务端引擎 (esbuild -> dist-server/server.cjs)', process.execPath, [
  'scripts/build-server-bundle.mjs',
]);
runStep('3/3 打包 Windows Electron 桌面安装版 .exe (NSIS)', npxCmd, [
  '--yes',
  'electron-builder@25.1.8',
  '--config',
  'electron-builder.yml',
  '--win',
  'nsis',
  '--x64',
  '--publish',
  'never',
]);

console.log(`\n✅ Electron 桌面安装版打包完成，产物位于：${path.resolve(rootDir, 'release', 'electron')}`);
