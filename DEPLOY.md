# 云端服务器部署指南

本文档提供将 **万物皆可故事 · 公众号全流程创作工作台** 部署到 Linux 云服务器（阿里云 / 腾讯云 / 华为云 / AWS / 轻量应用服务器等）的完整方案。

> **架构说明**：项目为前后端一体化服务（生产环境由 Express 同时提供 `/api/*`、`/local-images/*` 与静态 `dist/` 前端页面），只需开放 **1 个端口（默认 3001）**，无需额外配置 MySQL/Redis 数据库。所有 AI 能力均支持访客在网页右上角「接口」自填 API Key，开箱即可对外分享使用。

---

## 环境要求

- **推荐配置**：1 核 2G 及以上 Linux 服务器（Ubuntu 22.04+ / Debian 12+ / CentOS Stream 9+）
- **方式一（推荐）**：Docker 24+ 与 Docker Compose v2
- **方式二（裸机）**：Node.js 20+（推荐 22 LTS）、Git、PM2

---

## 方式一：Docker Compose 一键部署（推荐）

容器镜像已内置 `git` 与 `openssh-client`，并自动挂载 `.local-data` 目录持久化账号、草稿、配图与 Git 同步仓库。

### 1. 拉取代码到服务器

```bash
git clone https://github.com/wing0605/everything-has-a-story.git
cd everything-has-a-story
```

### 2. （可选）配置默认环境变量

由于前端已支持自填 API Key，**不创建 `.env` 也能直接启动**。若希望为团队配置默认密钥或公众号草稿箱参数，可复制模板：

```bash
cp .env.example .env
nano .env
```

### 3. 一键构建并后台启动

```bash
docker compose up -d --build
```

### 4. 检查运行状态与健康接口

```bash
docker compose ps
curl http://127.0.0.1:3001/api/health
# 预期返回：{"status":"ok","env":"production","uptimeSec":...}
```

### 5. 日常更新与日志查看

```bash
# 查看实时日志
docker compose logs -f

# 拉取最新代码并重建更新（.local-data 数据不会丢失）
git pull && docker compose up -d --build
```

---

## 方式二：Linux 裸机部署（Node.js + PM2）

适合不使用 Docker 的轻量服务器。

### 1. 安装 Node.js 22 与 PM2

```bash
# Ubuntu / Debian 示例
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
sudo npm install -g pm2
```

### 2. 安装依赖并构建前端

```bash
git clone https://github.com/wing0605/everything-has-a-story.git
cd everything-has-a-story
npm install
npm run build
```

### 3. 使用 PM2 启动并设置开机自启

```bash
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup
```

常用运维命令：

```bash
pm2 status                         # 查看进程状态
pm2 logs everything-has-a-story    # 查看实时日志
pm2 restart everything-has-a-story # 重启服务
```

---

## 三、Nginx 反向代理与 HTTPS 配置（推荐）

生产环境强烈建议通过 Nginx 绑定域名并开启 HTTPS（浏览器剪贴板富文本复制 `ClipboardItem` 在非 `localhost` 环境下需要 HTTPS 才能正常工作）。

### 1. 安装 Nginx 与 Certbot

```bash
sudo apt-get update
sudo apt-get install -y nginx certbot python3-certbot-nginx
```

### 2. 应用项目内置的 Nginx 配置模板

项目已提供 [deploy/nginx.conf.example](./deploy/nginx.conf.example)，**已针对 SSE 流式写作（`/api/write-story-stream`）关闭代理缓冲并放大上传体积限制至 30MB**：

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/story-workbench.conf
sudo sed -i 's/your-domain.com/你的实际域名/g' /etc/nginx/sites-available/story-workbench.conf
sudo ln -s /etc/nginx/sites-available/story-workbench.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 3. 一键申请并自动续期 HTTPS 证书

```bash
sudo certbot --nginx -d 你的实际域名
```

---

## 四、云端进阶功能配置清单

### 1. 云端使用「微信公众号草稿箱直推」
微信公众平台对调用 `draft/add` 的服务器强制校验 **IP 白名单**：
1. 查询云服务器公网出口 IP：`curl ifconfig.me`
2. 登录微信公众平台 →「设置与开发」→「基本配置」→ 将服务器公网 IP 添加到 **IP 白名单**。
3. 在 `.env` 中填入 `WECHAT_APP_ID` 与 `WECHAT_APP_SECRET`（或在网页模块 05 弹窗中临时填写）。

### 2. 云端使用「本地 Git 命令同步」
若在云服务器上通过 SSH 地址（如 `git@github.com:user/repo.git`）同步私有仓库：
1. 在宿主机生成 SSH 密钥：`ssh-keygen -t ed25519 -C "story-workbench"`
2. 将 `~/.ssh/id_ed25519.pub` 添加到 GitHub/Gitee 的 Deploy Keys（勾选 Write 权限）或账号 SSH Keys。
3. 首次连接写入 known_hosts：`ssh -T git@github.com`
4. **若使用 Docker 部署**：取消 `docker-compose.yml` 中 `# - ~/.ssh:/root/.ssh:ro` 的注释后执行 `docker compose up -d`。

### 3. 数据持久化与定期备份
所有本地账号、故事草稿、落盘配图与 Git 同步目录均集中在项目根目录的 `.local-data/`：
- `.local-data/workbench-db.json`：账号与故事数据
- `.local-data/sessions.json`：登录会话
- `.local-data/images/`：AI 生成与本地上传的配图
- `.local-data/git-sync-repo/`：Git 同步工作区

建议通过 crontab 定期打包备份 `.local-data/`：

```bash
# 每天凌晨 3 点自动备份并保留最近 7 天
0 3 * * * tar -czf /backup/story-data-$(date +\%F).tar.gz -C /path/to/everything-has-a-story .local-data && find /backup -name "story-data-*.tar.gz" -mtime +7 -delete
```

### 4. 安全组与防火墙
- 若使用 Nginx 反向代理：云服务器安全组只需放行 **80 / 443** 端口，无需对外暴露 3001 端口。
- 若直接 IP 访问：安全组放行 **3001** 端口（注意：非 HTTPS 下部分浏览器会限制富文本一键复制，建议仍绑定域名开启 HTTPS）。

---

## 五、Windows 打包为 `.exe` 可执行客户端（双方案）

项目同时内置 **绿色便携单文件版** 与 **Electron 独立桌面软件版** 两套 Windows 打包方案，均无需目标电脑安装 Node.js：

| 方案 | 产物路径 | 特点 | 数据保存位置 |
| --- | --- | --- | --- |
| **方案 1：绿色便携版** (`@yao-pkg/pkg`) | `release/portable/万物皆可故事-绿色便携版.exe` | 约 40–60MB 单文件，双击启动本地服务并自动弹出默认浏览器，支持端口冲突自动顺延 | 与 `.exe` 同级的 `.local-data/` 与 `.env` |
| **方案 2：Electron 桌面版** (`electron-builder`) | `release/electron/万物皆可故事-桌面安装版-*.exe`<br>`release/electron/万物皆可故事-桌面便携版-*.exe` | 独立原生窗口软件（无命令行黑框），内置「打开数据目录 / 配置目录」菜单，支持桌面快捷方式 | 便携版存放在 `.exe` 同级目录；安装版存放在 `%APPDATA%\万物皆可故事\` |

### 方式 A：在 Windows 本机一键打包（需要本机已安装 Node.js 20+）

```powershell
# 1. 安装依赖
npm install

# 2. 单独打包绿色便携版 .exe
npm run build:exe:portable

# 3. 单独打包 Electron 桌面安装版 + 桌面便携版 .exe
npm run build:exe:electron

# 4. 或一次性同时打包两套方案
npm run build:exe:all
```

### 方式 B：使用 GitHub Actions 云端自动打包（无需本机配环境）

项目已内置 [.github/workflows/build-windows-exe.yml](./.github/workflows/build-windows-exe.yml)：
1. 将代码推送到你的 GitHub 仓库。
2. 进入仓库 **Actions → Build Windows Executables (.exe) → Run workflow**，选择 `all`（或仅选 `portable` / `electron`）。
3. 等待构建完成后，在页面底部 **Artifacts** 区域直接下载：
   - `windows-portable-exe`（绿色便携单文件版 + 使用说明 + `.env.example`）
   - `windows-electron-desktop-exe`（Electron 桌面安装版 + 桌面便携版）
4. 推送形如 `v1.0.0` 的 Git Tag 也会自动触发双版本 Windows `.exe` 构建。

