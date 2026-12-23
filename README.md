# 万物皆可故事 · 公众号全流程创作工作台

集成 **联网热点检索、7 大体裁改编、SSE 流式写作、已有文档一键导入、2.35:1 封面配图工坊、所见即所得微信排版、公众号草稿箱直推与定时推送、AI 费用统计与免卸载在线热更新** 的个人本地优先全流程创作工作台。

---

## 核心功能

1. **免登录直连本地硬盘持久化**
   - 无需注册账号，所有故事草稿、专属写作人设与配图自动实时保存至本机 `.local-data/`（`workbench-db.json` 与 `images/`），并支持在草稿箱内一键整库 JSON 导出与恢复。
2. **全面开放 AI 接口与实时用量账本**
   - 界面右上角即可配置任意 OpenAI 兼容接口（DeepSeek / 通义千问 / 硅基流动 / Kimi / 智谱 GLM / OpenAI / OpenRouter / 第三方中转站 / 本地 Ollama）与 Google Gemini，并自动统计每次写作/生图的 Token 消耗与预估费用。
3. **5 步全流程创作流水线**
   - **01 选题定调**：实时热点检索（内置免费源 + 博查 / Tavily / Serper / SearXNG 可选），一键提炼 3 套差异化故事切角。
   - **02 标题与成稿**：SSE 流式全篇起稿、四幕细纲编辑、手机端呼吸感诊断、黄金前三行、标题 5 大公式、划词精准改写与撤销/重做历史栈。
   - **03 封面与配图**：AI 生图（兼容中转站 Chat/Images/Gemini 多协议回退）与本地图片上传落盘，内置 `2.35:1` 头条封面安全区裁切与 `1:1` 次条方图导出。
   - **04 微信所见即所得排版**：6 种结构版式 × 8 款配色主题 × 4 种配图相框 + 6 套一键预设，支持表格、代码窗、外链转脚注与正文插图位。
   - **05 推草稿箱与定时推送**：零延迟本地违禁词扫描 + 微信字数红线校验，支持**在页面内安全保存微信 AppID/AppSecret**、一键直推微信草稿箱与**预约定时推送**。
4. **已有文档快速导入**
   - 支持直接导入 `.docx`（Word，自动提取内嵌图片）、`.md`、`.txt`、`.html` 以及富文本粘贴，无缝进入排版与微信草稿箱推送。
5. **Windows `.exe` 客户端与免卸载在线热更新**
   - 内置 Electron 桌面安装版与单文件便携版打包脚本，并通过 GitHub Releases + SHA-256 校验实现客户端内一键在线热更新，自动保留 `.env` 与 `.local-data`。

---

## 本地快速启动

```bash
# 1. 安装依赖
npm install

# 2. 启动本地服务（默认 http://localhost:3000）
npm run dev
```

启动后访问 `http://localhost:3000`，点击右上角 **「填 AI 密钥」** 配置模型接口即可开始创作。

---

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动本地前后端一体化开发服务 |
| `npm run build` | 构建前端生产产物到 `dist/` |
| `npm run build:server` | 打包独立服务端到 `dist-server/server.cjs` |
| `npm run build:exe:portable` | 打包 Windows 绿色便携版 `.exe` |
| `npm run build:exe:electron` | 打包 Windows 桌面安装版 `.exe` |
| `npm run build:exe:all` | 一次性打包全部 Windows `.exe` 产物 |
| `npm run lint` | 运行 TypeScript 类型检查 |
| `npm test` | 运行核心单元测试 |

---

## 云端部署与 Windows 打包

详见 [DEPLOY.md](./DEPLOY.md)（包含 Docker Compose、Linux PM2、Nginx + HTTPS 与 GitHub Actions 自动打包说明）。
