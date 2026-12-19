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
const exeName = '万物皆可故事-绿色便携版.exe';
const outExePath = path.join(outDir, exeName);

runStep('3/3 封装 Windows 单文件绿色便携版 .exe (@yao-pkg/pkg)', npxCmd, [
  '--yes',
  '@yao-pkg/pkg@5.16.1',
  'dist-server/server.cjs',
  '--config',
  'pkg.config.json',
  '--targets',
  'node20-win-x64',
  '--compress',
  'GZip',
  '--output',
  outExePath,
]);

// Copy custom icon alongside portable bundle (keep pkg binary untouched so snapshot offsets stay valid)
const iconPath = path.resolve(rootDir, 'electron', 'icons', 'icon.ico');
if (fs.existsSync(iconPath)) {
  fs.copyFileSync(iconPath, path.join(outDir, 'app-icon.ico'));
}

// Copy .env.example and write quick-start instructions next to the executable
const envExampleSrc = path.resolve(rootDir, '.env.example');
if (fs.existsSync(envExampleSrc)) {
  fs.copyFileSync(envExampleSrc, path.join(outDir, '.env.example'));
}

fs.writeFileSync(
  path.join(outDir, '使用说明.txt'),
  [
    '万物皆可故事 · 公众号全流程创作工作台（Windows 绿色便携版）',
    '============================================================',
    '',
    '1. 直接双击「万物皆可故事-绿色便携版.exe」即可启动，程序会自动打开系统默认浏览器。',
    '2. 运行期间请保持黑色命令行窗口开启；关闭窗口即停止本地服务。',
    '3. 所有文章草稿、本地账号、离线图片均保存在同级目录的「.local-data」文件夹中，拷贝整个文件夹即可跨电脑迁移。',
    '4. 如需一键推送微信公众号草稿箱或预设 AI 接口密钥，请将「.env.example」复制改名为「.env」，填入对应参数后保存即可（也可在网页右上角「接口」弹窗中配置 AI Key）。',
    '5. 若默认 3000 端口被占用，程序会自动递增顺延到可用端口并自动打开对应地址。',
    '',
  ].join('\r\n'),
  'utf-8'
);

console.log(`\n✅ 绿色便携版打包完成：${outExePath}`);
