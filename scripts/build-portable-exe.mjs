import fs from 'fs';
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
    console.error(`[build-portable-exe] Failed at step: ${label}`);
    process.exit(result.status || 1);
  }
}

runStep('1/3 构建前端静态资源 (vite build)', npmCmd, ['run', 'build']);
runStep('2/3 打包独立服务端引擎 (esbuild -> dist-server/server.cjs)', process.execPath, [
  'scripts/build-server-bundle.mjs',
]);

const outDir = path.resolve(rootDir, 'release', 'portable');
fs.mkdirSync(outDir, { recursive: true });

runStep('3/3 打包 Windows 独立窗口单文件便携版 .exe (Electron Portable)', npxCmd, [
  '--yes',
  'electron-builder@25.1.8',
  '--config',
  'electron-builder-portable.yml',
  '--win',
  'portable',
  '--x64',
  '--publish',
  'never',
]);

// Copy .env.example and write quick-start instructions next to the portable executable
const envExampleSrc = path.resolve(rootDir, '.env.example');
if (fs.existsSync(envExampleSrc)) {
  fs.copyFileSync(envExampleSrc, path.join(outDir, '.env.example'));
}

fs.writeFileSync(
  path.join(outDir, '使用说明.txt'),
  [
    '万物皆可故事 · 公众号全流程创作工作台（Windows 独立窗口便携版）',
    '============================================================',
    '',
    '1. 免安装：直接双击「万物皆可故事-绿色便携版.exe」即可打开独立桌面应用窗口，无需外部浏览器、无黑色命令行窗口。',
    '2. 全便携数据：所有文章草稿、本地账号、离线图片、接口设置与「.env」配置文件（含 Git 临时 Token、公众号凭证等）均保存在 .exe 同级目录与「.local-data」文件夹中，拷贝整个文件夹即可跨电脑迁移。',
    '3. 如需在应用内打开数据目录或 .env 所在目录，按一下键盘 Alt 键即可呼出顶部「文件」菜单。',
    '4. 端口自动避让：若本地 3000 端口被占用，内置服务会自动切换至空闲端口，无需手工干预。',
    '',
  ].join('\r\n'),
  'utf-8'
);

console.log(`\n✅ 独立窗口绿色便携版打包完成：${path.join(outDir, '万物皆可故事-绿色便携版.exe')}`);
