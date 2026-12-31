import Cocoa
import SwiftUI
import Combine
import ApplicationServices

@MainActor
final class OnboardingWindowController {
    static let shared = OnboardingWindowController()
    private var window: NSWindow?

    func show(initialConfig: LingoKeyConfig, onComplete: @escaping @MainActor (LingoKeyConfig) -> Void) {
        let rootView = LingoKeyOnboardingView(
            initialConfig: initialConfig,
            onFinish: { [weak self] finalConfig in
                onComplete(finalConfig)
                self?.close()
            }
        )
        let hosting = NSHostingView(rootView: rootView)

        if let existing = window {
            existing.contentView = hosting
            NSApp.activate(ignoringOtherApps: true)
            existing.makeKeyAndOrderFront(nil)
            return
        }

        let win = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 580, height: 590),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false
        )
        win.title = "Welcome to LingoKey"
        win.isReleasedWhenClosed = false
        win.center()
        win.contentView = hosting
        window = win

        NSApp.activate(ignoringOtherApps: true)
        win.makeKeyAndOrderFront(nil)
    }

    func close() {
        window?.close()
    }
}

struct LingoKeyOnboardingView: View {
    @State private var step: Int = 0
    @State private var draft: LingoKeyConfig
    @State private var axTrusted: Bool = AXIsProcessTrusted()
    @State private var showApiKey = false
    @State private var discoveredOllamaModels: [String] = []
    @State private var ollamaScanStatus = ""
    @State private var isScanningOllama = false
    @State private var isTesting = false
    @State private var testMessage = ""
    @State private var testSucceeded: Bool? = nil

    let onFinish: @MainActor (LingoKeyConfig) -> Void

    private let brandGreen = Color(red: 0.067, green: 0.651, blue: 0.514)
    private let axPollTimer = Timer.publish(every: 1.0, on: .main, in: .common).autoconnect()

    init(initialConfig: LingoKeyConfig, onFinish: @escaping @MainActor (LingoKeyConfig) -> Void) {
        _draft = State(initialValue: initialConfig)
        self.onFinish = onFinish
    }

    /// 选「中文辅助版 (Learn Chinese)」时，后续步骤自动切换为英文引导界面，方便英文母语者上手
    private var isEN: Bool {
        draft.languageMode == .learnChinese
    }

    private var stepTitles: [String] {
        if isEN {
            return ["Language", "How to Use", "Permission", "AI Setup"]
        }
        return ["选择模式", "使用方法", "开启权限", "配置模型"]
    }

    var body: some View {
        VStack(spacing: 0) {
            // 顶部品牌区 + 四步进度条
            VStack(spacing: 14) {
                HStack(spacing: 12) {
                    Image(nsImage: NSApp.applicationIconImage)
                        .resizable()
                        .interpolation(.high)
                        .frame(width: 44, height: 44)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("LingoKey")
                            .font(.system(size: 18, weight: .bold))
                        Text(isEN
                             ? "Real-time bilingual writing & learning assistant for macOS"
                             : "macOS 全局双语实时写作与口语助手")
                            .font(.system(size: 12))
                            .foregroundColor(.secondary)
                    }
                    Spacer()
                    Text("\(step + 1) / 4")
                        .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                        .foregroundColor(brandGreen)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(brandGreen.opacity(0.12)))
                }

                // 步骤条
                HStack(spacing: 8) {
                    ForEach(0..<4, id: \.self) { idx in
                        let active = idx == step
                        let done = idx < step
                        Button(action: {
                            withAnimation(.easeInOut(duration: 0.18)) { step = idx }
                        }) {
                            VStack(spacing: 5) {
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(active || done ? brandGreen : Color.primary.opacity(0.12))
                                    .frame(height: 3.5)
                                HStack(spacing: 4) {
                                    if done {
                                        Image(systemName: "checkmark.circle.fill")
                                            .font(.system(size: 10))
                                            .foregroundColor(brandGreen)
                                    }
                                    Text(stepTitles[idx])
                                        .font(.system(size: 11, weight: active ? .semibold : .medium))
                                        .foregroundColor(active ? .primary : .secondary)
                                        .lineLimit(1)
                                }
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 24)
            .padding(.top, 20)
            .padding(.bottom, 14)

            Divider()

            // 主内容区
            ScrollView {
                Group {
                    switch step {
                    case 0:
                        stepLanguageView
                    case 1:
                        stepUsageView
                    case 2:
                        stepPermissionView
                    default:
                        stepModelSetupView
                    }
                }
                .padding(24)
            }

            Divider()

            // 底部导航栏
            HStack(spacing: 10) {
                if step > 0 {
                    Button(action: {
                        withAnimation(.easeInOut(duration: 0.18)) { step -= 1 }
                    }) {
                        Text(isEN ? "Back" : "上一步")
                            .font(.system(size: 12.5, weight: .medium))
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7.5)
                            .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(0.07)))
                    }
                    .buttonStyle(.plain)
                }

                if step == 3 {
                    Button(action: runConnectionTest) {
                        HStack(spacing: 5) {
                            if isTesting {
                                ProgressView().controlSize(.small)
                            } else {
                                Image(systemName: "bolt.horizontal.fill")
                                    .font(.system(size: 11))
                            }
                            Text(isTesting
                                 ? (isEN ? "Testing…" : "测速中…")
                                 : (isEN ? "Test Connection" : "测试连接"))
                                .font(.system(size: 12.5, weight: .medium))
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 7.5)
                        .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(0.07)))
                    }
                    .buttonStyle(.plain)
                    .disabled(isTesting)
                }

                Spacer()

                if step < 3 {
                    Button(action: {
                        withAnimation(.easeInOut(duration: 0.18)) {
                            step += 1
                            if step == 3 && draft.provider == .ollama {
                                scanOllamaModels()
                            }
                        }
                    }) {
                        HStack(spacing: 5) {
                            Text(isEN ? "Continue" : "下一步")
                                .font(.system(size: 13, weight: .semibold))
                            Image(systemName: "arrow.right")
                                .font(.system(size: 11, weight: .semibold))
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(brandGreen))
                    }
                    .buttonStyle(.plain)
                } else {
                    let hasKeyOrLocal = draft.provider == .ollama
                        || draft.provider == .custom
                        || !draft.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty

                    if !hasKeyOrLocal {
                        Button(action: finishOnboarding) {
                            Text(isEN ? "Skip for Now" : "暂不配置，先用保底")
                                .font(.system(size: 12.5, weight: .medium))
                                .foregroundColor(.secondary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 7.5)
                        }
                        .buttonStyle(.plain)
                    }

                    Button(action: finishOnboarding) {
                        HStack(spacing: 5) {
                            Image(systemName: "checkmark")
                                .font(.system(size: 11, weight: .bold))
                            Text(isEN ? "Finish & Start" : "完成并开始使用")
                                .font(.system(size: 13, weight: .semibold))
                        }
                        .foregroundColor(.white)
                        .padding(.horizontal, 18)
                        .padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 8).fill(brandGreen))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 13)
        }
        .frame(width: 580, height: 590)
        .onReceive(axPollTimer) { _ in
            let current = AXIsProcessTrusted()
            if current != axTrusted {
                axTrusted = current
            }
        }
    }

    // MARK: - Step 1: Choose Language Mode
    private var stepLanguageView: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text("选择你的辅助版本 · Choose Your Mode")
                    .font(.system(size: 20, weight: .bold))
                Text("选择你要学习的目标语言，之后随时可在顶部菜单栏按 ⌘L 一键切换。")
                    .font(.system(size: 12.5))
                    .foregroundColor(.secondary)
                Text("Pick the language you want LingoKey to help you write. You can switch anytime via ⌘L.")
                    .font(.system(size: 12))
                    .foregroundColor(.secondary.opacity(0.85))
            }

            HStack(spacing: 14) {
                modeChoiceCard(
                    mode: .learnEnglish,
                    heading: "英文辅助版",
                    subheading: "适合中文母语者学英语",
                    bullets: [
                        "打中文 → 即时生成地道英文",
                        "打英文 → 克制纠错与润色",
                        "卡片界面与学习要点为中文"
                    ]
                )
                modeChoiceCard(
                    mode: .learnChinese,
                    heading: "中文辅助版",
                    subheading: "For English speakers learning Chinese",
                    bullets: [
                        "Type English → Natural Chinese",
                        "Type Chinese → Grammar & tone polish",
                        "English UI with Pinyin notes"
                    ]
                )
            }
            .padding(.top, 4)

            HStack(spacing: 8) {
                Image(systemName: "info.circle")
                    .foregroundColor(brandGreen)
                    .font(.system(size: 13))
                Text(isEN
                     ? "Selected Learn Chinese mode — the next steps will guide you in English."
                     : "已选择「英文辅助版」，接下来的引导步骤将以中文为你介绍。")
                    .font(.system(size: 12))
                    .foregroundColor(.secondary)
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 9).fill(brandGreen.opacity(0.08)))
        }
    }

    private func modeChoiceCard(mode: AssistantLanguageMode, heading: String, subheading: String, bullets: [String]) -> some View {
        let selected = draft.languageMode == mode
        return Button(action: {
            withAnimation(.easeInOut(duration: 0.16)) {
                draft.languageMode = mode
            }
        }) {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(mode.badge)
                        .font(.system(size: 11, weight: .bold, design: .rounded))
                        .foregroundColor(selected ? .white : brandGreen)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3.5)
                        .background(
                            RoundedRectangle(cornerRadius: 6)
                                .fill(selected ? brandGreen : brandGreen.opacity(0.13))
                        )
                    Spacer()
                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 18))
                        .foregroundColor(selected ? brandGreen : .secondary.opacity(0.4))
                }

                VStack(alignment: .leading, spacing: 3) {
                    Text(heading)
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(.primary)
                    Text(subheading)
                        .font(.system(size: 11.5))
                        .foregroundColor(.secondary)
                }

                Divider().opacity(0.5)

                VStack(alignment: .leading, spacing: 7) {
                    ForEach(bullets, id: \.self) { line in
                        HStack(alignment: .top, spacing: 6) {
                            Image(systemName: "checkmark")
                                .font(.system(size: 9.5, weight: .bold))
                                .foregroundColor(brandGreen)
                                .padding(.top, 3)
                            Text(line)
                                .font(.system(size: 12))
                                .foregroundColor(.primary.opacity(0.88))
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 220, alignment: .topLeading)
            .background(
                RoundedRectangle(cornerRadius: 12)
                    .fill(selected ? brandGreen.opacity(0.08) : Color(nsColor: .controlBackgroundColor))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(selected ? brandGreen : Color.primary.opacity(0.1), lineWidth: selected ? 1.8 : 0.9)
                    )
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Step 2: How to Use
    private var stepUsageView: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 5) {
                Text(isEN ? "How LingoKey Works" : "三步上手，随打随润色")
                    .font(.system(size: 20, weight: .bold))
                Text(isEN
                     ? "Works quietly across Slack, Mail, WeChat, browsers, and editors without interrupting your typing."
                     : "在微信、飞书、Slack、邮件、浏览器等任意输入框中静默工作，绝不打断输入节奏。")
                    .font(.system(size: 12.5))
                    .foregroundColor(.secondary)
            }

            VStack(spacing: 11) {
                usageRow(
                    icon: "sparkles",
                    title: isEN ? "1. Type naturally & pause briefly" : "1. 正常打字，停顿瞬间亮起角标",
                    desc: isEN
                        ? "A tiny emerald badge appears at the corner of your input box. Hover, click, or press ⌥Space to open suggestions."
                        : "输入停顿后，输入框角落会亮起小巧的绿色角标（不遮挡文字）；鼠标悬停、点击或按 ⌥Space 展开卡片。",
                    keys: ["⌥ Space"]
                )
                usageRow(
                    icon: "arrow.left.arrow.right",
                    title: isEN ? "2. Pick a style & replace in one tap" : "2. 切换风格，按 Tab 一键替换",
                    desc: isEN
                        ? "Instant fast baseline appears first, then AI streams Colloquial, Direct & Formal Chinese with Pinyin notes."
                        : "先由极速机翻毫秒给出保底，随后大模型优先流式生成「地道口语」并补充「简洁直接 / 职场专业」。",
                    keys: ["← / →", "Tab", "Esc"]
                )
                usageRow(
                    icon: "menubar.rectangle",
                    title: isEN ? "3. Always handy in your menu bar (LK)" : "3. 常驻顶部菜单栏「LK」",
                    desc: isEN
                        ? "Click LK in the top-right menu bar anytime to switch modes (⌘L), toggle badge mode, or open Settings."
                        : "随时点击屏幕右上角「LK」图标即可按 ⌘L 切换中英文辅助版、测试卡片或修改模型配置。",
                    keys: ["⌘ L", "⌘ ,"]
                )
            }
        }
    }

    private func usageRow(icon: String, title: String, desc: String, keys: [String]) -> some View {
        HStack(alignment: .top, spacing: 13) {
            ZStack {
                RoundedRectangle(cornerRadius: 9)
                    .fill(brandGreen.opacity(0.12))
                    .frame(width: 38, height: 38)
                Image(systemName: icon)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundColor(brandGreen)
            }

            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Text(title)
                        .font(.system(size: 13.5, weight: .semibold))
                    Spacer()
                    ForEach(keys, id: \.self) { key in
                        Text(key)
                            .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                            .foregroundColor(.primary.opacity(0.8))
                            .padding(.horizontal, 6.5)
                            .padding(.vertical, 2.5)
                            .background(
                                RoundedRectangle(cornerRadius: 5)
                                    .fill(Color.primary.opacity(0.07))
                                    .overlay(RoundedRectangle(cornerRadius: 5).stroke(Color.primary.opacity(0.12), lineWidth: 0.6))
                            )
                    }
                }
                Text(desc)
                    .font(.system(size: 12))
                    .foregroundColor(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 11)
                .fill(Color(nsColor: .controlBackgroundColor))
                .overlay(RoundedRectangle(cornerRadius: 11).stroke(Color.primary.opacity(0.08), lineWidth: 0.8))
        )
    }

    // MARK: - Step 3: Accessibility Permission
    private var stepPermissionView: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 5) {
                Text(isEN ? "Grant Accessibility Permission" : "开启 macOS 辅助功能权限")
                    .font(.system(size: 20, weight: .bold))
                Text(isEN
                     ? "macOS requires Accessibility permission so LingoKey can read the active text box and replace text when you press Tab."
                     : "LingoKey 需要「辅助功能」权限来感知当前输入框位置，并在你按下 Tab 时一键替换建议文本。")
                    .font(.system(size: 12.5))
                    .foregroundColor(.secondary)
            }

            // 实时状态卡片
            HStack(spacing: 12) {
                Image(systemName: axTrusted ? "checkmark.shield.fill" : "exclamationmark.shield.fill")
                    .font(.system(size: 26))
                    .foregroundColor(axTrusted ? brandGreen : .orange)
                VStack(alignment: .leading, spacing: 3) {
                    Text(axTrusted
                         ? (isEN ? "Permission Granted" : "辅助功能权限已开启")
                         : (isEN ? "Waiting for Permission…" : "尚未开启辅助功能权限"))
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(axTrusted ? brandGreen : .primary)
                    Text(axTrusted
                         ? (isEN ? "LingoKey is ready to read input boxes and listen to ⌥Space / Tab." : "已检测到授权成功，点击下方「下一步」即可配置模型。")
                         : (isEN ? "Click the button below, then turn on LingoKey in System Settings → Accessibility." : "点击下方按钮打开系统设置，勾选「LingoKey」后此处会自动变绿。"))
                        .font(.system(size: 12))
                        .foregroundColor(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
            }
            .padding(14)
            .background(
                RoundedRectangle(cornerRadius: 11)
                    .fill((axTrusted ? brandGreen : Color.orange).opacity(0.09))
                    .overlay(
                        RoundedRectangle(cornerRadius: 11)
                            .stroke((axTrusted ? brandGreen : Color.orange).opacity(0.32), lineWidth: 1)
                    )
            )

            // 操作按钮
            HStack(spacing: 10) {
                Button(action: requestAndOpenAccessibility) {
                    HStack(spacing: 6) {
                        Image(systemName: "gearshape.fill")
                            .font(.system(size: 12))
                        Text(isEN ? "Open Accessibility Settings" : "前往系统设置开启权限")
                            .font(.system(size: 13, weight: .semibold))
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 9)
                    .background(RoundedRectangle(cornerRadius: 8).fill(axTrusted ? Color.secondary.opacity(0.6) : brandGreen))
                }
                .buttonStyle(.plain)

                Button(action: { axTrusted = AXIsProcessTrusted() }) {
                    HStack(spacing: 5) {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 11))
                        Text(isEN ? "Refresh Status" : "刷新状态")
                            .font(.system(size: 12.5, weight: .medium))
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(0.07)))
                }
                .buttonStyle(.plain)
            }

            // 隐私与升级提示
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "lock.shield")
                        .font(.system(size: 12.5))
                        .foregroundColor(brandGreen)
                        .padding(.top, 1)
                    Text(isEN
                         ? "Privacy first: LingoKey never reads password fields, never logs keystrokes, and supports 100% offline local Ollama."
                         : "隐私说明：仅在你输入停顿或按 ⌥Space 时读取当前文本框，绝不记录密码框或上传无关按键日志。")
                        .font(.system(size: 11.5))
                        .foregroundColor(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "arrow.triangle.2.circlepath")
                        .font(.system(size: 12.5))
                        .foregroundColor(.secondary)
                        .padding(.top, 1)
                    Text(isEN
                         ? "Tip: After installing an app update, toggle LingoKey off and back on once in Accessibility if shortcuts stop responding."
                         : "小贴士：日后覆盖安装新版后，如果快捷键无反应，在辅助功能列表里先取消勾选 LingoKey 再重新勾选一次即可。")
                        .font(.system(size: 11.5))
                        .foregroundColor(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(13)
            .background(RoundedRectangle(cornerRadius: 10).fill(Color(nsColor: .controlBackgroundColor)))
        }
    }

    // MARK: - Step 4: Configure LLM / API Key / Ollama
    private var stepModelSetupView: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text(isEN ? "Connect Your AI Model (Optional)" : "配置大模型 API Key 或本地 Ollama")
                    .font(.system(size: 20, weight: .bold))
                Text(isEN
                     ? "Fast baseline works out of the box. Add a cloud API key or local Ollama for natural phrasing & grammar coaching."
                     : "不填 Key 也可先用极速机翻保底；配置云端大模型 Key 或本机 Ollama 即可解锁地道口语与语法精讲。")
                    .font(.system(size: 12))
                    .foregroundColor(.secondary)
            }

            // 提供方网格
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

            VStack(alignment: .leading, spacing: 10) {
                if draft.provider == .ollama {
                    VStack(alignment: .leading, spacing: 5) {
                        Text(isEN ? "Local Ollama URL" : "Ollama 本地地址")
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
                                        Image(systemName: "arrow.clockwise").font(.system(size: 11))
                                    }
                                    Text(isEN ? "Scan Models" : "扫描本地模型")
                                        .font(.system(size: 11.5, weight: .medium))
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
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                ForEach(discoveredOllamaModels, id: \.self) { name in
                                    let active = draft.ollamaModel == name
                                    Button(action: { draft.ollamaModel = name }) {
                                        Text(name)
                                            .font(.system(size: 11, weight: active ? .semibold : .regular, design: .monospaced))
                                            .foregroundColor(active ? .white : .primary)
                                            .padding(.horizontal, 8)
                                            .padding(.vertical, 4)
                                            .background(RoundedRectangle(cornerRadius: 5).fill(active ? brandGreen : Color.primary.opacity(0.07)))
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    VStack(alignment: .leading, spacing: 5) {
                        Text(isEN ? "Model Name" : "本地模型名称")
                            .font(.system(size: 11.5, weight: .medium))
                            .foregroundColor(.secondary)
                        TextField("qwen2.5:7b", text: $draft.ollamaModel)
                            .textFieldStyle(.roundedBorder)
                    }
                } else {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Base URL")
                            .font(.system(size: 11.5, weight: .medium))
                            .foregroundColor(.secondary)
                        TextField("https://api-maas.teleai.com.cn/v1", text: $draft.baseURL)
                            .textFieldStyle(.roundedBorder)
                    }

                    VStack(alignment: .leading, spacing: 5) {
                        Text(isEN ? "Model" : "模型名称（Model）")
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
                                            .font(.system(size: 10.5, design: .monospaced))
                                            .foregroundColor(active ? .white : .secondary)
                                            .padding(.horizontal, 7.5)
                                            .padding(.vertical, 3)
                                            .background(RoundedRectangle(cornerRadius: 5).fill(active ? brandGreen : Color.primary.opacity(0.06)))
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    VStack(alignment: .leading, spacing: 5) {
                        Text(isEN ? "API Key (⌘V supported)" : "API Key（支持 ⌘V 粘贴）")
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

                            Button(action: {
                                if let clip = NSPasteboard.general.string(forType: .string)?.trimmingCharacters(in: .whitespacesAndNewlines),
                                   !clip.isEmpty {
                                    draft.apiKey = clip
                                }
                            }) {
                                Text(isEN ? "Paste" : "粘贴")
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
            .padding(14)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(Color(nsColor: .controlBackgroundColor))
                    .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.primary.opacity(0.08), lineWidth: 0.8))
            )

            if !testMessage.isEmpty {
                HStack(spacing: 8) {
                    Image(systemName: testSucceeded == true ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                        .foregroundColor(testSucceeded == true ? brandGreen : .red)
                    Text(testMessage)
                        .font(.system(size: 11.5))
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
    }

    // MARK: - Actions
    private func requestAndOpenAccessibility() {
        let promptKey = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        let options = [promptKey: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
        axTrusted = AXIsProcessTrusted()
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
        ollamaScanStatus = isEN ? "Connecting to local Ollama…" : "正在连接本地 Ollama…"
        let url = draft.ollamaURL
        let en = isEN
        Task { @MainActor in
            do {
                let models = try await LLMClient.fetchOllamaModels(baseURL: url)
                discoveredOllamaModels = models
                if models.isEmpty {
                    ollamaScanStatus = en
                        ? "Connected, but no models installed (run: ollama pull qwen2.5:7b)"
                        : "已连上 Ollama，但尚未拉取模型（可执行 ollama pull qwen2.5:7b）"
                } else {
                    ollamaScanStatus = en
                        ? "✓ Found \(models.count) local model(s)"
                        : "✓ 已发现 \(models.count) 个本地模型"
                    if !models.contains(draft.ollamaModel), let first = models.first {
                        draft.ollamaModel = first
                    }
                }
            } catch {
                discoveredOllamaModels = []
                ollamaScanStatus = en
                    ? "Local Ollama not detected (make sure Ollama is running)"
                    : "未检测到运行中的 Ollama（请确认已启动 Ollama App）"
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
            let baseSummary = baseItems.first.map {
                isZhMode ? "Baseline \(baseMs)ms (\($0.english))" : "极速保底 \(baseMs)ms（\($0.english)）"
            } ?? (isZhMode ? "Baseline unavailable" : "极速保底未连通")

            let t1 = Date()
            do {
                let items = isZhMode
                    ? try await client.translateEnglishToChinese("That's awesome!", contextBefore: "")
                    : try await client.translateChinese("太厉害了", contextBefore: "")
                let ms = Int(Date().timeIntervalSince(t1) * 1000)
                let sample = items.first?.english ?? "OK"
                testSucceeded = true
                testMessage = isZhMode
                    ? "\(baseSummary) | AI \(ms)ms (\(sample))"
                    : "\(baseSummary) | 大模型 \(ms)ms（\(sample)）"
            } catch {
                testSucceeded = !baseItems.isEmpty
                testMessage = isZhMode
                    ? "\(baseSummary) | AI failed: \(error.localizedDescription)"
                    : "\(baseSummary) | 大模型失败：\(error.localizedDescription)"
            }
            isTesting = false
        }
    }

    private func finishOnboarding() {
        draft.hasCompletedOnboarding = true
        onFinish(draft)
    }
}
