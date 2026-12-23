const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Menu, shell, dialog, screen, net } = require('electron');

const APP_TITLE = '万物皆可故事 · 公众号全流程创作工作台';
let mainWindow = null;
let serverHandle = null;
let boundUrl = '';

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getDesktopDataRoot() {
  // Portable Electron .exe stores .env and .local-data right next to the .exe
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return process.env.PORTABLE_EXECUTABLE_DIR;
  }
  return app.getPath('userData');
}

// In portable mode, keep Chromium localStorage & profile inside .local-data/desktop-profile
// right beside the .exe so moving the folder carries 100% of settings, drafts, and .env
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  try {
    const portableProfileDir = path.join(
      process.env.PORTABLE_EXECUTABLE_DIR,
      '.local-data',
      'desktop-profile'
    );
    fs.mkdirSync(portableProfileDir, { recursive: true });
    app.setPath('userData', portableProfileDir);
  } catch (err) {
    console.warn('[electron] Could not redirect portable userData:', err);
  }
}

function compareSemverBasic(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function resolveActiveHotUpdate(dataRoot, shellVersion) {
  const hotRoot = path.resolve(dataRoot, '.local-data', 'hot-update');
  const activeFile = path.join(hotRoot, 'active.json');
  if (!fs.existsSync(activeFile)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(activeFile, 'utf-8'));
    if (!meta || !meta.version || !meta.dir) return null;
    if (compareSemverBasic(meta.version, shellVersion) <= 0) {
      // Built-in installer version is same or newer than cached hot-update -> use built-in bundle
      return null;
    }
    const targetDir = path.resolve(meta.dir);
    if (!targetDir.startsWith(hotRoot + path.sep)) return null;
    const distDir = path.join(targetDir, 'dist');
    const serverPath = path.join(targetDir, 'dist-server', 'server.cjs');
    if (fs.existsSync(path.join(distDir, 'index.html')) && fs.existsSync(serverPath)) {
      return { version: String(meta.version), dir: targetDir, distDir, serverPath, activeFile };
    }
  } catch (err) {
    console.warn('[electron] Ignoring invalid hot-update pointer:', err?.message || err);
  }
  return null;
}

async function startFromBundle({ dataRoot, bundleRoot, distDir, assetsDir, serverModulePath, shellVersion, hotVersion }) {
  process.env.NODE_ENV = 'production';
  process.env.APP_DESKTOP_MODE = 'electron';
  process.env.STORY_SERVER_NO_AUTOSTART = '1';
  process.env.APP_DATA_ROOT = dataRoot;
  process.env.APP_BUNDLE_ROOT = bundleRoot;
  process.env.APP_DIST_DIR = distDir;
  process.env.APP_ASSETS_DIR = assetsDir;
  process.env.APP_SHELL_VERSION = shellVersion;
  if (hotVersion) {
    process.env.APP_HOT_UPDATE_VERSION = hotVersion;
  } else {
    delete process.env.APP_HOT_UPDATE_VERSION;
  }

  if (!fs.existsSync(serverModulePath)) {
    throw new Error(`未找到打包后的服务端文件：${serverModulePath}，请先执行 npm run build:server`);
  }

  const serverBundle = require(serverModulePath);
  const startServer = serverBundle.startServer || (serverBundle.default && serverBundle.default.startServer);
  if (typeof startServer !== 'function') {
    throw new Error('服务端模块缺少 startServer 导出入口');
  }

  const registerRestart =
    serverBundle.registerDesktopRestartHandler ||
    (serverBundle.default && serverBundle.default.registerDesktopRestartHandler);
  if (typeof registerRestart === 'function') {
    registerRestart(() => {
      if (serverHandle) {
        try {
          serverHandle.close();
        } catch {
          // ignore
        }
        serverHandle = null;
      }
      app.relaunch();
      app.exit(0);
    });
  }

  const registerQuit =
    serverBundle.registerDesktopQuitHandler ||
    (serverBundle.default && serverBundle.default.registerDesktopQuitHandler);
  if (typeof registerQuit === 'function') {
    registerQuit(() => {
      if (serverHandle) {
        try {
          serverHandle.close();
        } catch {
          // ignore
        }
        serverHandle = null;
      }
      app.quit();
    });
  }

  const started = await startServer({
    host: '127.0.0.1',
    port: Number(process.env.PORT) || 3000,
    autoPort: true,
    openBrowser: false,
  });

  serverHandle = started.server;
  boundUrl = started.url;
  return started;
}

async function bootEmbeddedServer() {
  const dataRoot = getDesktopDataRoot();
  const builtInBundleRoot = app.getAppPath();
  const builtInAssetsDir = path.join(builtInBundleRoot, 'src', 'assets');
  const shellVersion = app.getVersion() || '1.0.0';
  fs.mkdirSync(dataRoot, { recursive: true });

  // Prefer newer hot-update bundle if installed; automatically fall back to built-in bundle on any error
  const hotUpdate = resolveActiveHotUpdate(dataRoot, shellVersion);
  if (hotUpdate) {
    try {
      console.log(`[electron] Booting hot-update bundle v${hotUpdate.version}`);
      return await startFromBundle({
        dataRoot,
        bundleRoot: hotUpdate.dir,
        distDir: hotUpdate.distDir,
        assetsDir: builtInAssetsDir,
        serverModulePath: hotUpdate.serverPath,
        shellVersion,
        hotVersion: hotUpdate.version,
      });
    } catch (hotErr) {
      console.error('[electron] Hot-update bundle failed to boot, rolling back to built-in version:', hotErr);
      try {
        fs.unlinkSync(hotUpdate.activeFile);
      } catch {
        // ignore
      }
    }
  }

  return startFromBundle({
    dataRoot,
    bundleRoot: builtInBundleRoot,
    distDir: path.join(builtInBundleRoot, 'dist'),
    assetsDir: builtInAssetsDir,
    serverModulePath: path.join(builtInBundleRoot, 'dist-server', 'server.cjs'),
    shellVersion,
    hotVersion: '',
  });
}

function setupAppMenu(dataRoot) {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '打开本地数据目录 (.local-data)',
          click: () => {
            const localDataDir = path.join(dataRoot, '.local-data');
            fs.mkdirSync(localDataDir, { recursive: true });
            shell.openPath(localDataDir);
          },
        },
        {
          label: '打开配置目录 (.env 所在位置)',
          click: () => {
            shell.openPath(dataRoot);
          },
        },
        { type: 'separator' },
        { role: 'quit', label: '退出' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '刷新页面' },
        { role: 'forceReload', label: '强制刷新' },
        { type: 'separator' },
        { role: 'resetZoom', label: '重置缩放' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' },
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '检查软件在线更新...',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.executeJavaScript(
                "window.dispatchEvent(new CustomEvent('open-online-update'));"
              ).catch(() => {});
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(url) {
  const localOrigin = new URL(url).origin;
  const windowIconPath = path.join(__dirname, 'icons', 'icon.png');
  const workArea = screen.getPrimaryDisplay()?.workAreaSize || { width: 1380, height: 880 };
  const initialWidth = Math.min(1380, Math.max(480, workArea.width - 40));
  const initialHeight = Math.min(880, Math.max(460, workArea.height - 40));

  mainWindow = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    minWidth: 480,
    minHeight: 460,
    title: APP_TITLE,
    icon: fs.existsSync(windowIconPath) ? windowIconPath : undefined,
    backgroundColor: '#fafaf9',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });

  // External outbound links (e.g. mp.weixin.qq.com) open safely when clicked
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isSafeExternalUrl(targetUrl)) {
      shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const targetOrigin = new URL(targetUrl).origin;
      if (targetOrigin !== localOrigin) {
        event.preventDefault();
        if (isSafeExternalUrl(targetUrl)) {
          shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Clear HTTP disk cache only (preserves localStorage, cookies & .local-data) so upgrades/hot-updates never show stale UI
  mainWindow.webContents.session
    .clearCache()
    .catch(() => {})
    .finally(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(url);
      }
    });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      // Share Chromium's native net.fetch with the embedded Node Express server so
      // Windows System Proxy (Clash/v2rayN/PAC), system root certs, and TLS work automatically.
      if (net && typeof net.fetch === 'function') {
        global.__ELECTRON_NET_FETCH__ = net.fetch.bind(net);
      }
      if (net && typeof net.request === 'function') {
        global.__ELECTRON_NET_REQUEST__ = net.request.bind(net);
      }
      const dataRoot = getDesktopDataRoot();
      setupAppMenu(dataRoot);
      const { url } = await bootEmbeddedServer();
      createMainWindow(url);
    } catch (err) {
      console.error('[electron] Startup error:', err);
      dialog.showErrorBox('启动失败', String(err?.message || err));
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (serverHandle) {
      try {
        serverHandle.close();
      } catch {
        // ignore
      }
      serverHandle = null;
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && boundUrl) {
      createMainWindow(boundUrl);
    }
  });
}
