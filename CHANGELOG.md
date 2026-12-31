# 更新日志 / Changelog

本文件会在每次通过 GitHub Actions 打包发布新版本时自动更新。

<!-- AUTO_CHANGELOG_START -->
## [v1.1.1] - 2026-12-31

- feat(release): migrate macOS release pipeline from PKG to DMG installer

## [v1.0.0] - 2026-12-30

- 新增四步首次启动欢迎引导向导（选择辅助语言、使用方法、实时检测辅助功能权限、配置大模型 Key / Ollama）
- 新增「英文辅助版（学英语）」与「中文辅助版（Learn Chinese）」二选一开关，支持顶部菜单栏 `⌘L` 随时切换
- 支持 Intel (`x86_64`) 与 Apple Silicon (`arm64`) 通用 `.dmg` 拖拽安装，并内置自定义 macOS 应用图标
- 默认开启无思考极速模式（`enable_thinking: false` / `think: false`）与可折叠 AI 生成过程实时窗口
- 三阶段渐进生成：毫秒极速保底 → 优先流式输出「地道口语」→ 后台补充「简洁直接 / 职场专业」
