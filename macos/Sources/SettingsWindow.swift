import Cocoa
import SwiftUI
import ApplicationServices

enum AssistantLanguageMode: String, CaseIterable, Identifiable, Codable, Sendable {
    case learnEnglish
    case learnChinese

    var id: String { rawValue }

    var title: String {
        switch self {
        case .learnEnglish: return "英文辅助版（学英语）"
        case .learnChinese: return "中文辅助版 (Learn Chinese)"
        }
    }

    var subtitle: String {
        switch self {
        case .learnEnglish: return "输入中文 → 地道英文 · 输入英文 → 语法纠错"
        case .learnChinese: return "Type English → Natural Chinese · Chinese Polish"
        }
    }

    var badge: String {
        switch self {
        case .learnEnglish: return "中 → EN"
        case .learnChinese: return "EN → 中"
        }
    }
}

enum LLMProviderKind: String, CaseIterable, Identifiable, Codable, Sendable {
    case ollama
    case teleai
    case deepseek
    case qwen
    case openai
    case custom

    var id: String { rawValue }

    var shortName: String {
        switch self {
        case .ollama: return "Ollama 本地"
        case .teleai: return "星辰 TeleAI"
        case .deepseek: return "DeepSeek"
        case .qwen: return "通义千问"
        case .openai: return "OpenAI"
        case .custom: return "自定义兼容"
        }
    }

    var defaultBaseURL: String {
        switch self {
        case .ollama: return "http://127.0.0.1:11434"
        case .teleai: return "https://api-maas.teleai.com.cn/v1"
        case .deepseek: return "https://api.deepseek.com/v1"
        case .qwen: return "https://dashscope.aliyuncs.com/compatible-mode/v1"
        case .openai: return "https://api.openai.com/v1"
        case .custom: return ""
        }
    }

    var defaultModel: String {
        switch self {
        case .ollama: return "qwen2.5:7b"
        case .teleai: return "Xing4.1-Preview"
        case .deepseek: return "deepseek-chat"
        case .qwen: return "qwen-turbo"
        case .openai: return "gpt-4o-mini"
        case .custom: return ""
        }
    }

    var presetModels: [String] {
        switch self {
        case .ollama: return ["qwen2.5:7b", "qwen2.5:3b", "llama3.2", "gemma3:4b"]
        case .teleai: return ["Xing4.1-Preview", "Xing4.0-29B-A4B", "TeleChat3-438B-A24B"]
        case .deepseek: return ["deepseek-chat", "deepseek-reasoner"]
        case .qwen: return ["qwen-turbo", "qwen-plus", "qwen-max"]
        case .openai: return ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"]
        case .custom: return []
        }
    }

    var requiresApiKey: Bool {
        self != .ollama && self != .custom
    }
}

struct LingoKeyConfig: Codable, Sendable, Equatable {
    var hasCompletedOnboarding: Bool = false
    var languageMode: AssistantLanguageMode = .learnEnglish
    var enableFastBaseline: Bool = true
    var enableLLMRefine: Bool = true
    var disableThinking: Bool = true
    var grammarlyBadgeMode: Bool = true
    var wechatAutoPopup: Bool = true
    var provider: LLMProviderKind = .teleai
    var baseURL: String = "https://api-maas.teleai.com.cn/v1"
    var model: String = "Xing4.1-Preview"
    var apiKey: String = ""
    var ollamaURL: String = "http://127.0.0.1:11434"
    var ollamaModel: String = "qwen2.5:7b"

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        hasCompletedOnboarding = try c.decodeIfPresent(Bool.self, forKey: .hasCompletedOnboarding) ?? false
        languageMode = try c.decodeIfPresent(AssistantLanguageMode.self, forKey: .languageMode) ?? .learnEnglish
        enableFastBaseline = try c.decodeIfPresent(Bool.self, forKey: .enableFastBaseline) ?? true
        enableLLMRefine = try c.decodeIfPresent(Bool.self, forKey: .enableLLMRefine) ?? true
        disableThinking = try c.decodeIfPresent(Bool.self, forKey: .disableThinking) ?? true
        grammarlyBadgeMode = try c.decodeIfPresent(Bool.self, forKey: .grammarlyBadgeMode) ?? true
        wechatAutoPopup = try c.decodeIfPresent(Bool.self, forKey: .wechatAutoPopup) ?? true
        provider = try c.decodeIfPresent(LLMProviderKind.self, forKey: .provider) ?? .teleai
        baseURL = try c.decodeIfPresent(String.self, forKey: .baseURL) ?? "https://api-maas.teleai.com.cn/v1"
        model = try c.decodeIfPresent(String.self, forKey: .model) ?? "Xing4.1-Preview"
        apiKey = try c.decodeIfPresent(String.self, forKey: .apiKey) ?? ""
        ollamaURL = try c.decodeIfPresent(String.self, forKey: .ollamaURL) ?? "http://127.0.0.1:11434"
        ollamaModel = try c.decodeIfPresent(String.self, forKey: .ollamaModel) ?? "qwen2.5:7b"
    }
}

@MainActor
final class LingoKeyConfigStore {
    static let shared = LingoKeyConfigStore()
    private let defaultsKey = "com.lingokey.mac.config.v2"

    func load() -> LingoKeyConfig {
        if let data = UserDefaults.standard.data(forKey: defaultsKey),
           let decoded = try? JSONDecoder().decode(LingoKeyConfig.self, from: data) {
            return decoded
        }

        // 首次升级自动迁移旧版 ~/.lingokey.env 或环境变量，无需用户重复填写 API Key
        var cfg = LingoKeyConfig()
        let fileEnv = loadLegacyDotEnv()
        let env = ProcessInfo.processInfo.environment
        func pick(_ keys: [String]) -> String? {
            for k in keys {
                if let v = env[k]?.trimmingCharacters(in: .whitespacesAndNewlines), !v.isEmpty { return v }
                if let v = fileEnv[k]?.trimmingCharacters(in: .whitespacesAndNewlines), !v.isEmpty { return v }
            }
            return nil
        }

        if let base = pick(["LINGOKEY_BASE_URL", "TELEAI_BASE_URL"]) {
            cfg.baseURL = base
            if base.contains("11434") { cfg.provider = .ollama; cfg.ollamaURL = base }
            else if base.contains("deepseek") { cfg.provider = .deepseek }
            else if base.contains("dashscope") { cfg.provider = .qwen }
            else if base.contains("openai.com") { cfg.provider = .openai }
            else if base.contains("teleai") { cfg.provider = .teleai }
            else { cfg.provider = .custom }
        }
        if let model = pick(["LINGOKEY_MODEL", "TELEAI_MODEL"]) {
            if cfg.provider == .ollama { cfg.ollamaModel = model } else { cfg.model = model }
        }
        if let key = pick(["LINGOKEY_API_KEY", "TELEAI_API_KEY"]) {
            cfg.apiKey = key
        }
        save(cfg)
        return cfg
    }

    func save(_ config: LingoKeyConfig) {
        if let data = try? JSONEncoder().encode(config) {
            UserDefaults.standard.set(data, forKey: defaultsKey)
        }
    }

    private func loadLegacyDotEnv() -> [String: String] {
        let url = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".lingokey.env")
        guard let content = try? String(contentsOf: url, encoding: .utf8) else { return [:] }
        var result: [String: String] = [:]
        for rawLine in content.components(separatedBy: .newlines) {
            let line = rawLine.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line.hasPrefix("#") { continue }
            guard let eq = line.firstIndex(of: "=") else { continue }
            let key = String(line[..<eq]).trimmingCharacters(in: .whitespaces)
            var val = String(line[line.index(after: eq)...]).trimmingCharacters(in: .whitespaces)
            if (val.hasPrefix("\"") && val.hasSuffix("\"")) || (val.hasPrefix("'") && val.hasSuffix("'")) {
                val = String(val.dropFirst().dropLast())
            }
            if !key.isEmpty { result[key] = val }
        }
        return result
    }
}

@MainActor
final class SettingsWindowController {
    static let shared = SettingsWindowController()
    private var window: NSWindow?

    func show(initialConfig: LingoKeyConfig, onSave: @escaping @MainActor (LingoKeyConfig) -> Void) {
        let rootView = LingoKeySettingsView(initialConfig: initialConfig, onSave: onSave)
        let hosting = NSHostingView(rootView: rootView)

        if let existing = window {
            existing.contentView = hosting
            NSApp.activate(ignoringOtherApps: true)
            existing.makeKeyAndOrderFront(nil)
            return
        }

        let win = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 560, height: 705),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "LingoKey 偏好设置与双语模式"
        win.isReleasedWhenClosed = false
        win.center()
        win.contentView = hosting
        window = win

        NSApp.activate(ignoringOtherApps: true)
        win.makeKeyAndOrderFront(nil)
    }
}

struct LingoKeySettingsView: View {
    @State private var draft: LingoKeyConfig
    @State private var showApiKey = false
    @State private var discoveredOllamaModels: [String] = []
    @State private var ollamaScanStatus = ""
    @State private var isScanningOllama = false
    @State private var isTesting = false
    @State private var testMessage = ""
    @State private var testSucceeded: Bool? = nil
    @State private var savedBanner = false

    let onSave: @MainActor (LingoKeyConfig) -> Void

    init(initialConfig: LingoKeyConfig, onSave: @escaping @MainActor (LingoKeyConfig) -> Void) {
        _draft = State(initialValue: initialConfig)
        self.onSave = onSave
    }

    private let brandGreen = Color(red: 0.067, green: 0.651, blue: 0.514)

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // 顶部标题与权限状态
                    HStack(spacing: 12) {
                        Image(nsImage: NSApp.applicationIconImage)
                            .resizable()
                            .interpolation(.high)
                            .frame(width: 42, height: 42)
                            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                        VStack(alignment: .leading, spacing: 3) {
                            Text("LingoKey 双语助手设置")
                                .font(.system(size: 18, weight: .semibold))
                            Text("支持英文辅助版 / 中文辅助版一键切换，极速保底 + 大模型深度润色")
                                .font(.system(size: 12))
                                .foregroundColor(.secondary)
                        }
                        Spacer()
                        let axOK = AXIsProcessTrusted()
                        HStack(spacing: 5) {
                            Circle()
                                .fill(axOK ? brandGreen : Color.orange)
                                .frame(width: 7, height: 7)
                            Text(axOK ? "辅助功能已授权" : "未授权辅助功能")
                                .font(.system(size: 11.5, weight: .medium))
                                .foregroundColor(axOK ? brandGreen : .orange)
                        }
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(RoundedRectangle(cornerRadius: 7).fill(Color.primary.opacity(0.05)))
                    }

                    // 区块 0：辅助语言模式（英文辅助版 / 中文辅助版二选一）
                    settingsCard(title: "辅助语言模式（二选一 · 菜单栏 ⌘L 也可随时切换）") {
                        HStack(spacing: 10) {
                            ForEach(AssistantLanguageMode.allCases) { mode in
                                let selected = draft.languageMode == mode
                                Button(action: { draft.languageMode = mode }) {
                                    VStack(alignment: .leading, spacing: 6) {
                                        HStack(spacing: 6) {
                                            Text(mode.badge)
                                                .font(.system(size: 10.5, weight: .bold, design: .rounded))
                                                .foregroundColor(selected ? .white : brandGreen)
                                                .padding(.horizontal, 6.5)
                                                .padding(.vertical, 2.5)
                                                .background(
                                                    RoundedRectangle(cornerRadius: 5)
                                                        .fill(selected ? brandGreen : brandGreen.opacity(0.12))
                                                )
                                            Spacer()
                                            Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                                                .font(.system(size: 14))
                                                .foregroundColor(selected ? brandGreen : .secondary.opacity(0.45))
                                        }
                                        Text(mode.title)
                                            .font(.system(size: 13, weight: .semibold))
                                            .foregroundColor(.primary)
                                            .lineLimit(1)
                                        Text(mode.subtitle)
                                            .font(.system(size: 11))
                                            .foregroundColor(.secondary)
                                            .fixedSize(horizontal: false, vertical: true)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(11)
                                    .background(
                                        RoundedRectangle(cornerRadius: 9)
                                            .fill(selected ? brandGreen.opacity(0.09) : Color.primary.opacity(0.03))
                                            .overlay(
                                                RoundedRectangle(cornerRadius: 9)
                                                    .stroke(selected ? brandGreen : Color.primary.opacity(0.1), lineWidth: selected ? 1.5 : 0.8)
                                            )
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    // 区块 1：速度与交互策略
                    settingsCard(title: "运行策略与交互模式") {
                        VStack(alignment: .leading, spacing: 11) {
                            Toggle(isOn: $draft.enableFastBaseline) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("启用极速机器翻译 / 本地语法保底（推荐）")
                                        .font(.system(size: 13, weight: .medium))
                                    Text("输入停顿 ~150ms 即刻显示保底结果，无需苦等大模型响应；AI 超时时自动承接。")
                                        .font(.system(size: 11))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .toggleStyle(.switch)

                            Divider().opacity(0.5)

                            Toggle(isOn: $draft.enableLLMRefine) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("同步调用大模型深度润色")
                                        .font(.system(size: 13, weight: .medium))
                                    Text("后台并发请求下方所选大模型或本地 Ollama，优先流式输出「地道口语」，再异步补充其余风格。")
                                        .font(.system(size: 11))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .toggleStyle(.switch)

                            Divider().opacity(0.5)

                            Toggle(isOn: $draft.disableThinking) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("关闭模型深度思考（极速省 Token，推荐）")
                                        .font(.system(size: 13, weight: .medium))
                                    Text("对星辰 Xing4.1 / 通义 Qwen3 / Ollama 等混合思考模型发送关闭思考参数（enable_thinking: false / think: false），直接出结果并大幅省 Token；不支持该参数的接口会自动兼容回退。")
                                        .font(.system(size: 11))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .toggleStyle(.switch)

                            Divider().opacity(0.5)

                            Toggle(isOn: $draft.grammarlyBadgeMode) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Grammarly 角标模式")
                                        .font(.system(size: 13, weight: .medium))
                                    Text("开启后打字时仅在输入框角落亮起小角标，悬停/点击或按 ⌥Space 展开卡片，绝不遮挡文字。")
                                        .font(.system(size: 11))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .toggleStyle(.switch)

                            Divider().opacity(0.5)

                            Toggle(isOn: $draft.wechatAutoPopup) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("微信 / 飞书打字停顿自动弹窗（实验性）")
                                        .font(.system(size: 13, weight: .medium))
                                    Text("在微信 4.x 等自绘聊天框打字停顿约 0.85 秒后自动抓取并弹出建议；若觉得影响打字手感可随时关闭（关闭后仍可点「✨ 译」或按 ⌥Space）。")
                                        .font(.system(size: 11))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .toggleStyle(.switch)
                        }
                    }

                    // 区块 2：大模型与本地 Ollama 可视化配置
                    settingsCard(title: "大模型与本地 Ollama 配置") {
                        VStack(alignment: .leading, spacing: 14) {
                            // 提供方切换网格
                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                                ForEach(LLMProviderKind.allCases) { item in
                                    let selected = draft.provider == item
                                    Button(action: { selectProvider(item) }) {
                                        HStack(spacing: 5) {
                                            Image(systemName: item == .ollama ? "desktopcomputer" : "cloud")
                                                .font(.system(size: 11))
                                            Text(item.shortName)
                                                .font(.system(size: 12, weight: selected ? .semibold : .medium))
                                                .lineLimit(1)
                                        }
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 7)
                                        .foregroundColor(selected ? .white : .primary)
                                        .background(
                                            RoundedRectangle(cornerRadius: 8)
                                                .fill(selected ? brandGreen : Color.primary.opacity(0.06))
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }

                            if draft.provider == .ollama {
                                ollamaConfigSection
                            } else {
                                cloudConfigSection
                            }
                        }
                    }

                    // 测试连接反馈条
                    if !testMessage.isEmpty {
                        HStack(spacing: 8) {
                            Image(systemName: testSucceeded == true ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                                .foregroundColor(testSucceeded == true ? brandGreen : .red)
                            Text(testMessage)
                                .font(.system(size: 12))
                                .foregroundColor(testSucceeded == true ? .primary : .red)
                                .fixedSize(horizontal: false, vertical: true)
                            Spacer()
                        }
                        .padding(10)
                        .background(
                            RoundedRectangle(cornerRadius: 8)
                                .fill((testSucceeded == true ? brandGreen : Color.red).opacity(0.09))
                        )
                    }
                }
                .padding(20)
            }

            Divider()

            // 底部保存与测速操作栏
            HStack(spacing: 10) {
                Button(action: runConnectionTest) {
                    HStack(spacing: 6) {
                        if isTesting {
                            ProgressView().controlSize(.small)
                        } else {
                            Image(systemName: "bolt.horizontal.fill")
                                .font(.system(size: 11))
                        }
                        Text(isTesting ? "测速中..." : "测试当前连接")
                            .font(.system(size: 12.5, weight: .medium))
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 7)
                    .background(RoundedRectangle(cornerRadius: 7).fill(Color.primary.opacity(0.07)))
                }
                .buttonStyle(.plain)
                .disabled(isTesting)

                if savedBanner {
                    Text("✓ 已保存并立即生效")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(brandGreen)
                }

                Spacer()

                Button(action: saveSettings) {
                    Text("保存并生效")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 7.5)
                        .background(RoundedRectangle(cornerRadius: 8).fill(brandGreen))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .frame(width: 560, height: 705)
        .onAppear {
            if draft.provider == .ollama {
                scanOllamaModels()
            }
        }
    }

    private var ollamaConfigSection: some View {
        VStack(alignment: .leading, spacing: 11) {
            VStack(alignment: .leading, spacing: 5) {
                Text("Ollama 本地服务地址")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(.secondary)
                HStack(spacing: 8) {
                    TextField("http://127.0.0.1:11434", text: $draft.ollamaURL)
                        .textFieldStyle(.roundedBorder)
                    Button(action: scanOllamaModels) {
                        HStack(spacing: 4) {
                            if isScanningOllama {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "arrow.clockwise")
                                    .font(.system(size: 11))
                            }
                            Text("扫描本地模型")
                                .font(.system(size: 12, weight: .medium))
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5.5)
                        .background(RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.07)))
                    }
                    .buttonStyle(.plain)
                    .disabled(isScanningOllama)
                }
            }

            if !ollamaScanStatus.isEmpty {
                Text(ollamaScanStatus)
                    .font(.system(size: 11))
                    .foregroundColor(discoveredOllamaModels.isEmpty ? .orange : brandGreen)
            }

            if !discoveredOllamaModels.isEmpty {
                VStack(alignment: .leading, spacing: 5) {
                    Text("已发现的本机 Ollama 模型（点击选用）")
                        .font(.system(size: 11.5, weight: .medium))
                        .foregroundColor(.secondary)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(discoveredOllamaModels, id: \.self) { name in
                                let active = draft.ollamaModel == name
                                Button(action: { draft.ollamaModel = name }) {
                                    Text(name)
                                        .font(.system(size: 11.5, weight: active ? .semibold : .regular, design: .monospaced))
                                        .foregroundColor(active ? .white : .primary)
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 5)
                                        .background(
                                            RoundedRectangle(cornerRadius: 6)
                                                .fill(active ? brandGreen : Color.primary.opacity(0.07))
                                        )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }

            VStack(alignment: .leading, spacing: 5) {
                Text("当前使用的本地模型名称")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(.secondary)
                TextField("如 qwen2.5:7b / llama3.2 / gemma3:4b", text: $draft.ollamaModel)
                    .textFieldStyle(.roundedBorder)
                Text("无需 API Key，完全在本机离线推理；推荐 3B~8B 模型兼顾毫秒速度与地道质量。")
                    .font(.system(size: 11))
                    .foregroundColor(.secondary)
            }
        }
    }

    private var cloudConfigSection: some View {
        VStack(alignment: .leading, spacing: 11) {
            VStack(alignment: .leading, spacing: 5) {
                Text("API 接口地址（Base URL）")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(.secondary)
                TextField("https://api-maas.teleai.com.cn/v1", text: $draft.baseURL)
                    .textFieldStyle(.roundedBorder)
            }

            VStack(alignment: .leading, spacing: 5) {
                Text("模型名称（Model）")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(.secondary)
                TextField("Xing4.1-Preview", text: $draft.model)
                    .textFieldStyle(.roundedBorder)

                if !draft.provider.presetModels.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(draft.provider.presetModels, id: \.self) { preset in
                            let active = draft.model == preset
                            Button(action: { draft.model = preset }) {
                                Text(preset)
                                    .font(.system(size: 11, design: .monospaced))
                                    .foregroundColor(active ? .white : .secondary)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3.5)
                                    .background(
                                        RoundedRectangle(cornerRadius: 5)
                                            .fill(active ? brandGreen : Color.primary.opacity(0.06))
                                    )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.top, 2)
                }
            }

            VStack(alignment: .leading, spacing: 5) {
                Text("API Key（支持 ⌘V 粘贴）")
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundColor(.secondary)
                HStack(spacing: 6) {
                    if showApiKey {
                        TextField("sk-...", text: $draft.apiKey)
                            .textFieldStyle(.roundedBorder)
                    } else {
                        SecureField("sk-...", text: $draft.apiKey)
                            .textFieldStyle(.roundedBorder)
                    }
                    Button(action: { showApiKey.toggle() }) {
                        Image(systemName: showApiKey ? "eye.slash" : "eye")
                            .font(.system(size: 12))
                            .frame(width: 28, height: 24)
                            .background(RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.06)))
                    }
                    .buttonStyle(.plain)
                    .help(showApiKey ? "隐藏 Key" : "显示 Key")

                    Button(action: {
                        if let clip = NSPasteboard.general.string(forType: .string)?.trimmingCharacters(in: .whitespacesAndNewlines),
                           !clip.isEmpty {
                            draft.apiKey = clip
                        }
                    }) {
                        Text("粘贴")
                            .font(.system(size: 11.5, weight: .medium))
                            .padding(.horizontal, 9)
                            .padding(.vertical, 4.5)
                            .background(RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.06)))
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func settingsCard<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title)
                .font(.system(size: 12.5, weight: .semibold))
                .foregroundColor(.secondary)
            content()
                .padding(14)
                .background(
                    RoundedRectangle(cornerRadius: 10)
                        .fill(Color(nsColor: .controlBackgroundColor))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10)
                                .stroke(Color.primary.opacity(0.08), lineWidth: 0.8)
                        )
                )
        }
    }

    private func selectProvider(_ next: LLMProviderKind) {
        draft.provider = next
        if next != .ollama && next != .custom {
            draft.baseURL = next.defaultBaseURL
            draft.model = next.defaultModel
        }
        testMessage = ""
        testSucceeded = nil
        if next == .ollama {
            scanOllamaModels()
        }
    }

    private func scanOllamaModels() {
        isScanningOllama = true
        ollamaScanStatus = "正在连接本地 Ollama..."
        let url = draft.ollamaURL
        Task { @MainActor in
            do {
                let models = try await LLMClient.fetchOllamaModels(baseURL: url)
                discoveredOllamaModels = models
                if models.isEmpty {
                    ollamaScanStatus = "已连上 Ollama，但尚未拉取模型（可在终端执行 ollama pull qwen2.5:7b）"
                } else {
                    ollamaScanStatus = "✓ 已发现 \(models.count) 个本地模型"
                    if !models.contains(draft.ollamaModel), let first = models.first {
                        draft.ollamaModel = first
                    }
                }
            } catch {
                discoveredOllamaModels = []
                ollamaScanStatus = "未检测到运行中的 Ollama（请确认已启动 Ollama App 或运行 ollama serve）"
            }
            isScanningOllama = false
        }
    }

    private func runConnectionTest() {
        isTesting = true
        testMessage = ""
        testSucceeded = nil
        let snapshotCfg = draft
        let client = LLMClient(config: snapshotCfg)
        let baseline = FastBaselineEngine()
        let isZhMode = snapshotCfg.languageMode == .learnChinese
        Task { @MainActor in
            let t0 = Date()
            let baseItems = isZhMode
                ? await baseline.translateEnglishToChineseBaseline("This new version responds super fast")
                : await baseline.translateChineseBaseline("这个新版本反应特别快")
            let baseMs = Int(Date().timeIntervalSince(t0) * 1000)
            let baseSummary = baseItems.first.map { "极速保底 \(baseMs)ms（\($0.english)）" } ?? "极速保底未连通"

            let t1 = Date()
            do {
                let items = isZhMode
                    ? try await client.translateEnglishToChinese("That's awesome!", contextBefore: "")
                    : try await client.translateChinese("太厉害了", contextBefore: "")
                let ms = Int(Date().timeIntervalSince(t1) * 1000)
                let sample = items.first?.english ?? "OK"
                testSucceeded = true
                testMessage = "\(baseSummary) | 大模型 \(ms)ms（\(sample)）"
            } catch {
                testSucceeded = !baseItems.isEmpty
                testMessage = "\(baseSummary) | 大模型失败：\(error.localizedDescription)"
            }
            isTesting = false
        }
    }

    private func saveSettings() {
        onSave(draft)
        savedBanner = true
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(2.2))
            savedBanner = false
        }
    }
}
