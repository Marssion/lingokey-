<p align="center">
  <img src="macos/Assets/AppIcon.png" alt="LingoKey App Icon" width="112" />
</p>

<h1 align="center">LingoKey</h1>

<p align="center">
  <strong>macOS 全局双语实时写作与口语助手 · Bilingual Real-Time Writing &amp; Learning Assistant for macOS</strong>
</p>

<p align="center">
  英文辅助版（学英语） / 中文辅助版（Learn Chinese）一键切换 · 极速机翻保底 + 大模型流式润色 · 支持本地 Ollama 离线运行
</p>

---

## 核心特性 / Highlights

- **双语学习模式二选一（Bilingual Learning Modes）**
  - **英文辅助版（学英语，默认）**：在任意输入框打中文即给出「简洁直接 / 地道口语 / 职场专业」英文建议与中文表达要点；打英文自动做克制的语法纠错与地道润色。
  - **中文辅助版（Learn Chinese）**：专为英文母语者学习中文设计——打英文实时生成「Direct / Colloquial / Formal」自然中文与英文 + 拼音要点；打中文自动检查语序、量词与翻译腔，并提供全英文卡片界面。
  - 在偏好设置顶部或菜单栏按 `⌘L` 随时一键切换。
- **零卡顿三阶段渐进生成（Progressive 3-Stage Pipeline）**
  1. **极速保底（~150ms）**：并发机器翻译 / 本地规则先给出可用下限，网络波动或模型超时也能稳稳兜底。
  2. **优先出「地道口语」**：大模型优先流式生成 1 条最自然的口语表达，首字即呈现。
  3. **后台异步补充**：随后慢慢补齐「简洁直接 / 职场专业」其余风格，不阻塞打字节奏。
- **可折叠「AI 思考 / 生成过程」实时流（Live AI Process Drawer）**
  - 实时透出模型耗时、思考字数与流式输出，支持折叠/展开，随时掌握生成进度。
- **默认关闭深度思考，提速 3 倍省 Token（Fast No-Thinking Mode）**
  - 默认对星辰 TeleAI、通义 Qwen、本地 Ollama 等混合思考模型发送 `enable_thinking: false` / `think: false`（不支持的接口自动兼容回退），显著缩短等待时间并节省 Token；需要深度推理时可在设置中随时开启。
- **Grammarly 风格无打扰角标（Unobtrusive Corner Badge）**
  - 打字时仅在输入框角落亮起轻巧角标，悬停/点击或按 `⌥Space` 展开卡片；支持微信、飞书、Slack、浏览器、邮件、IDE 等绝大多数 macOS 应用。
- **多模型与本地 Ollama 离线支持**
  - 内置星辰 TeleAI、DeepSeek、通义千问、OpenAI、自定义 OpenAI 兼容接口，以及本机 **Ollama** 一键扫描已安装模型（零 API Key 离线运行）。

---

## 安装与使用 / Installation (macOS)

支持 **Apple Silicon (arm64)** 与 **Intel (x86_64)** 通用二进制（macOS 13+）。

1. 前往本仓库右侧 **Releases** 页面下载最新的 `LingoKey-x.x.x-macOS-Universal.pkg`。
2. 双击安装至 `/Applications/LingoKey.app`。
   > 若未配置 Apple 开发者签名，首次打开 `.pkg` 时请 **右键 `.pkg` → 选择「打开」**，或在「系统设置 → 隐私与安全性」点击「仍要打开」。
3. 启动 `LingoKey.app`，前往 **系统设置 → 隐私与安全性 → 辅助功能** 勾选 **LingoKey**（覆盖升级后建议先取消再重新勾选一次）。
4. 点击顶部菜单栏 **`LK`** → **偏好设置与模型 / Ollama 配置…**，选择辅助语言模式并配置云端模型或本机 Ollama。

### 常用快捷键 / Shortcuts

| 快捷键 | 功能 |
| --- | --- |
| `⌥ Space` | 立即触发翻译 / 语法检查，或展开当前建议卡片 |
| `Tab` | 采纳当前高亮建议并一键替换输入框文字 |
| `←` / `→` | 在「简洁直接 / 地道口语 / 职场专业」卡片间切换 |
| `Esc` | 关闭当前悬浮卡片 |
| `⌘ L` | 在菜单栏快速切换「英文辅助版 / 中文辅助版」 |

---

## 本地构建与自动发布 `.pkg` / Build & Release

### 1. 本地源码构建（macOS）

```bash
# 从源码模板同步生成 macos/ 目录（修改 src/data/presets.ts 后执行）
npm run export:macos

# 打包 Universal LingoKey.app 与 .pkg 安装包（产物位于 macos/dist/）
VERSION=1.0.0 bash macos/build_pkg.sh
```

### 2. GitHub Actions 自动打包并发布 Release

项目已配置 `.github/workflows/release-macos-pkg.yml`，支持两种触发方式：

- **方式 A（推送版本号标签，推荐）**：
  ```bash
  git tag v1.0.0
  git push origin v1.0.0
  ```
- **方式 B（手动触发）**：打开 GitHub 仓库 → **Actions** → **Build & Release macOS PKG** → 点击 **Run workflow** 并输入版本号（如 `v1.0.0`）。

构建完成后会自动在 **Releases** 发布 `LingoKey-<version>-macOS-Universal.pkg`、`LingoKey-<version>-macOS-Universal.zip` 及 `SHA256SUMS.txt`。

<details>
<summary>可选：配置 Apple Developer 签名与公证（GitHub Secrets）</summary>

如需消除首次安装时的 Gatekeeper 提示，可在仓库 **Settings → Secrets and variables → Actions** 中添加以下 Secrets（不配置则自动使用 ad-hoc 签名）：

- `APPLE_CERTIFICATE_BASE64`（`.p12` 证书的 Base64 编码）
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_DEVELOPER_ID_APP`（如 `Developer ID Application: Your Name (TEAMID)`）
- `APPLE_DEVELOPER_ID_INSTALLER`（如 `Developer ID Installer: Your Name (TEAMID)`）
- `APPLE_ID` / `APPLE_APP_SPECIFIC_PASSWORD` / `APPLE_TEAM_ID`（用于自动公证）

</details>

---

## 目录结构 / Project Structure

```text
.
├── macos/                       # 原生 macOS SwiftPM 工程与打包脚本
│   ├── Package.swift
│   ├── Assets/AppIcon.png       # 1024x1024 macOS 应用图标源图
│   ├── Sources/                 # Swift 源码（输入监听、悬浮卡、流式 LLM、设置页）
│   └── build_pkg.sh             # Universal .app & .pkg 一键构建脚本
├── .github/workflows/
│   └── release-macos-pkg.yml    # GitHub Actions 自动构建与 Release 工作流
├── scripts/export-macos.ts      # 将模板源码同步导出到 macos/
└── src/                         # Web 演示与 macOS 源码工作台
```

## License

MIT
