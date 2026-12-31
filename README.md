<p align="center">
  <img src="macos/Assets/AppIcon.png" alt="LingoKey App Icon" width="112" />
</p>

<h1 align="center">LingoKey</h1>

<p align="center">
  <strong>macOS 全局双语实时写作与口语助手 · Real-Time Bilingual Writing Assistant for macOS</strong>
</p>

<p align="center">
  英文辅助版（学英语） / 中文辅助版（Learn Chinese）一键切换 · 极速保底 + 大模型流式润色 · 支持本地 Ollama 离线运行
</p>

---

## 这是什么？ / What is LingoKey?

**LingoKey** 是一款常驻 macOS 顶部菜单栏的轻量化双语写作助手。无论你在微信、飞书、Slack、邮件、浏览器还是代码编辑器里打字，它都能在不打断输入节奏的前提下，即时给出更地道自然的表达建议与简明学习要点，按一下 `Tab` 即可替换。

---

## 核心功能 / Features

- **双语辅助模式二选一（Bilingual Modes）**
  - **英文辅助版（学英语）**：输入中文，即时生成「简洁直接 / 地道口语 / 职场专业」三种风格英文与中文要点；输入英文，克制检查真实语法错误与中式表达，绝不过度改写。
  - **中文辅助版（Learn Chinese）**：面向英文母语者学习中文——输入英文，实时提供「Direct / Colloquial / Formal」自然中文与英文 + 拼音讲解；输入中文，温和修正语序、量词与翻译腔，并提供全英文卡片界面。
  - 可在偏好设置顶部或菜单栏快捷键 `⌘L` 随时切换。
- **毫秒级保底 + 渐进流式润色**
  - 停顿瞬间先由极速引擎给出保底译文，大模型优先流式输出最自然的「地道口语」，再异步补齐其余风格，告别干等转圈。
  - 内置可折叠的 **AI 生成过程** 实时窗口，随时查看耗时与进度。
  - 默认对支持关闭思考的模型（如星辰 TeleAI、Qwen、Ollama 等）开启极速无思考模式，响应更快、更省 Token，也可按需在设置中切换。
- **Grammarly 风格轻巧角标**
  - 打字时仅在输入框角落静默亮起角标，悬停、点击或按 `⌥Space` 展开卡片，不遮挡原文。
- **自由选择云端模型或本地 Ollama**
  - 支持本机 **Ollama** 零 API Key 离线运行（一键扫描本机模型），也支持星辰 TeleAI、DeepSeek、通义千问、OpenAI 及任意 OpenAI 兼容接口。

---

## 下载与安装 / Download & Install

支持 **macOS 13+**（Apple Silicon 与 Intel 通用安装包）。

1. 点击本页面右侧的 **Releases**，下载最新版本的 **`LingoKey-x.x.x-macOS-Universal.pkg`**。
2. 双击 `.pkg` 完成安装（应用会安装到 `/Applications/LingoKey.app`）。
   > 如果 macOS 提示“无法验证开发者”，请 **右键点击 `.pkg` → 选择「打开」**，或在 **系统设置 → 隐私与安全性** 底部点击 **「仍要打开」**。
3. 打开 **LingoKey**，按提示前往 **系统设置 → 隐私与安全性 → 辅助功能** 勾选 **LingoKey**（用于读取当前输入框并支持 `Tab` 一键替换；覆盖升级版本后建议先取消勾选再重新勾选一次）。
4. 点击顶部菜单栏 **`LK`** → **偏好设置与模型 / Ollama 配置…**：
   - 选择 **英文辅助版** 或 **中文辅助版**
   - 填入你的云端模型 API Key，或切换到 **Ollama 本地** 零 Key 离线使用
   - 点击 **测试当前连接** 确认连通后点击 **保存并生效**

---

## 常用快捷键 / Shortcuts

| 快捷键 | 说明 |
| --- | --- |
| `⌥ Space` | 立即触发翻译 / 润色，或展开当前建议卡片 |
| `Tab` | 采纳当前建议并直接替换输入框内容 |
| `←` / `→` | 切换不同风格建议（简洁直接 / 地道口语 / 职场专业） |
| `Esc` | 关闭当前悬浮卡片 |
| `⌘ L` | 快速切换「英文辅助版 / 中文辅助版」 |

---

## 隐私说明 / Privacy

- LingoKey 仅在你输入停顿或主动按下 `⌥Space` 时处理当前输入框文本，不收集、不上传任何无关隐私或按键日志。
- 若你选择 **Ollama 本地模式**，所有推理完全在你的 Mac 本机完成，数据不出设备。

## License

MIT
