import type { AppContextId } from '../types/ime';

export interface QuickScenario {
  id: string;
  label: string;
  kind: 'zh' | 'en';
  appContext: AppContextId;
  text: string;
  hint: string;
}

export const QUICK_SCENARIOS: QuickScenario[] = [
  {
    id: 'zh-slack-delay',
    label: '中译英 · Slack 同步延期',
    kind: 'zh',
    appContext: 'slack',
    text: 'Hi team, 这个需求比预期复杂一些，我们可能需要多一天时间来做测试。',
    hint: '不切换输入法，光标旁气泡仅替换中文子句',
  },
  {
    id: 'zh-mail-reschedule',
    label: '中译英 · 邮件改约会议',
    kind: 'zh',
    appContext: 'mail',
    text: '不好意思临时有事，方便把今天下午三点的评审改到明天上午吗？',
    hint: '查看 4 种地道礼貌的改约表达并一键替换',
  },
  {
    id: 'en-chinglish-check',
    label: '英文纠错 · 消除中式英语',
    kind: 'en',
    appContext: 'slack',
    text: 'I very like your new proposal, but I think we need discuss about the timeline more detail before we start.',
    hint: '输入框旁实时弹出语法与搭配修正气泡',
  },
  {
    id: 'en-mail-grammar',
    label: '英文纠错 · 职场邮件体检',
    kind: 'en',
    appContext: 'mail',
    text: 'Thanks for your reply. I have already send the report to you yesterday, please kindly check it and let me know if have any question.',
    hint: '自动识别时态冲突、缺主语与生硬客套语',
  },
];

export const APP_CONTEXT_META: Record<
  AppContextId,
  {
    name: string;
    windowTitle: string;
    inputLabel: string;
    placeholder: string;
    subtitle: string;
  }
> = {
  slack: {
    name: 'Slack',
    windowTitle: '# product-design — Slack',
    inputLabel: '发送到 #product-design',
    placeholder: '用你习惯的拼音直接输入中文，或输入英文句子——气泡框会在输入框下方自动弹出...',
    subtitle: '团队即时沟通 · 自然直接语气',
  },
  mail: {
    name: '邮件 Mail',
    windowTitle: '新邮件 — Re: Q1 Roadmap Review',
    inputLabel: '收件人：sarah@acme.com',
    placeholder: '输入中文起草邮件，按 Tab / ⌘1~4 原位替换为地道英文；输入英文自动语法纠错...',
    subtitle: '职场邮件 · 礼貌专业语气',
  },
  notes: {
    name: '微信 / 飞书 / 任意输入框',
    windowTitle: '跨应用通用输入框模拟',
    inputLabel: '当前聚焦的任意 Mac 输入框',
    placeholder: '任意 Mac 应用输入框内打字停顿 0.5 秒，自动在光标旁弹出英语学习气泡...',
    subtitle: '全局通用 · 不替代原有中文输入法',
  },
};

export interface MacSourceFile {
  filename: string;
  path: string;
  language: string;
  description: string;
  content: string;
}

export const MAC_SWIFT_FILES: MacSourceFile[] = [
  {
    filename: 'Package.swift',
    path: 'Package.swift',
    language: 'swift',
    description: 'Swift Package Manager 工程定义文件，终端一行 swift build 即可编译，无需手建 Xcode 工程。',
    content: `// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "LingoKeyMac",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(
            name: "LingoKeyMac",
            path: "Sources",
            linkerSettings: [
                .linkedFramework("Cocoa"),
                .linkedFramework("ApplicationServices"),
                .linkedFramework("Carbon")
            ]
        )
    ]
)
`,
  },
  {
    filename: 'LingoKeyApp.swift',
    path: 'Sources/LingoKeyApp.swift',
    language: 'swift',
    description: 'Grammarly 两段式入口：毫秒级机器保底 + 并行大模型深度润色 + 可视化设置窗口（含本地 Ollama 扫描）+ 微信自动角标。',
    content: `import Cocoa
import ApplicationServices

@main
@MainActor
final class LingoKeyAppDelegate: NSObject, NSApplicationDelegate {
    private static var retainedDelegate: LingoKeyAppDelegate?

    private var statusItem: NSStatusItem!
    private var languageModeMenuItem: NSMenuItem?
    private var badgeModeMenuItem: NSMenuItem?
    private var wechatAutoMenuItem: NSMenuItem?
    private var engineMenuItem: NSMenuItem?
    private var permMenuItem: NSMenuItem?
    private var statusMenuItem: NSMenuItem?
    private let monitor = AXInputMonitor()
    private let baselineEngine = FastBaselineEngine()
    private var config: LingoKeyConfig = LingoKeyConfigStore.shared.load()
    private var llmClient: LLMClient = LLMClient(config: LingoKeyConfigStore.shared.load())
    private var activeCandidates: [BubbleCandidate] = []
    private var selectedIndex = 0
    private var activeContext: FocusedInputSnapshot?
    private var activeSourceText = ""
    private var activeIsGrammar = false
    private var activeRefining = false
    private var activeEngineBadge = "极速保底"
    private var debounceTask: Task<Void, Never>?
    private var baselineTask: Task<Void, Never>?
    private var refineTask: Task<Void, Never>?
    private var stage2Task: Task<Void, Never>?
    private var manualAutoCaptureTask: Task<Void, Never>?
    private var currentRunId = UUID()
    private var baselineDisplayedForCurrentRun = false
    private var baselineConciseForCurrentRun: BubbleCandidate?
    private var colloquialForCurrentRun: BubbleCandidate?
    private var aiFinishedForCurrentRun = false
    private var stage2FinishedForCurrentRun = false
    private var aiFailedForCurrentRun = false
    private var permissionTimer: Timer?
    private var isEnabled = true
    private var activeManualPid: pid_t = 0
    private var suppressedManualPid: pid_t = 0
    private var lastManualAnchorRect: NSRect?
    private var lastAutoCapturedManualText = ""
    private var ignoreManualTypingUntil: Date = .distantPast
    private var eventTap: CFMachPort?
    private var globalKeyMonitor: Any?
    private var localKeyMonitor: Any?
    private var globalMouseMonitor: Any?

    static func main() {
        let app = NSApplication.shared
        let delegate = LingoKeyAppDelegate()
        retainedDelegate = delegate
        app.delegate = delegate
        app.setActivationPolicy(.accessory)
        app.run()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupEditMenuForSettings()
        setupMenuBar()
        if config.hasCompletedOnboarding {
            requestAccessibilityPermissionIfNeeded()
        }
        setupGlobalShortcuts()
        setupFallbackMonitors()
        startPermissionWatcherIfNeeded()

        monitor.onInputPause = { [weak self] snapshot in
            self?.handleInputChanged(snapshot, immediate: false)
        }
        monitor.onFocusCleared = { [weak self] in
            self?.dismissBubble()
        }
        monitor.onManualAppFocused = { [weak self] pid, inputRect in
            self?.handleManualAppFocused(pid: pid, inputRect: inputRect)
        }
        monitor.onManualAppBlurred = { [weak self] in
            self?.handleManualAppBlurred()
        }
        monitor.start()
        refreshMenuDiagnostics()
        let warmEngine = baselineEngine
        Task { await warmEngine.prewarm() }

        if !config.hasCompletedOnboarding {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
                self?.openOnboardingWindow()
            }
        }
    }

    /// 让菜单栏应用打开可视化设置窗口时，输入框原生支持 ⌘C / ⌘V / ⌘X / ⌘A 快捷键
    private func setupEditMenuForSettings() {
        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)

        let editMenuItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edit")
        editMenu.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu
        mainMenu.addItem(editMenuItem)

        NSApplication.shared.mainMenu = mainMenu
    }

    private func setupMenuBar() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.title = "LK"

        let menu = NSMenu()
        let toggleItem = NSMenuItem(title: "启用输入框双语助手（⌥Space 随时展开）", action: #selector(toggleEnabled(_:)), keyEquivalent: "e")
        toggleItem.target = self
        toggleItem.state = .on
        menu.addItem(toggleItem)

        let langItem = NSMenuItem(title: languageModeMenuTitle(), action: #selector(toggleLanguageMode(_:)), keyEquivalent: "l")
        langItem.target = self
        languageModeMenuItem = langItem
        menu.addItem(langItem)

        let modeItem = NSMenuItem(title: "Grammarly 角标模式（先显小角标，悬停/点击展开）", action: #selector(toggleBadgeMode(_:)), keyEquivalent: "g")
        modeItem.target = self
        modeItem.state = config.grammarlyBadgeMode ? .on : .off
        badgeModeMenuItem = modeItem
        menu.addItem(modeItem)

        let wechatAutoItem = NSMenuItem(title: "微信 / 飞书打字停顿自动弹窗（实验性）", action: #selector(toggleWechatAutoPopup(_:)), keyEquivalent: "")
        wechatAutoItem.target = self
        wechatAutoItem.state = config.wechatAutoPopup ? .on : .off
        wechatAutoMenuItem = wechatAutoItem
        menu.addItem(wechatAutoItem)

        let testItem = NSMenuItem(title: "一键测试卡片（极速保底 + AI 润色）", action: #selector(runSelfTest), keyEquivalent: "t")
        testItem.target = self
        menu.addItem(testItem)

        menu.addItem(.separator())

        let mItem = NSMenuItem(title: engineSummaryText(), action: nil, keyEquivalent: "")
        engineMenuItem = mItem
        menu.addItem(mItem)

        let pItem = NSMenuItem(title: "辅助功能权限：检测中...", action: nil, keyEquivalent: "")
        permMenuItem = pItem
        menu.addItem(pItem)

        let sItem = NSMenuItem(title: "状态：初始化中...", action: nil, keyEquivalent: "")
        statusMenuItem = sItem
        menu.addItem(sItem)

        menu.addItem(.separator())

        let openSettings = NSMenuItem(title: "偏好设置与模型 / Ollama 配置...", action: #selector(openSettingsWindow), keyEquivalent: ",")
        openSettings.target = self
        menu.addItem(openSettings)

        let welcomeItem = NSMenuItem(title: "打开欢迎引导（语言 / 权限 / 配置向导）...", action: #selector(openOnboardingWindow), keyEquivalent: "")
        welcomeItem.target = self
        menu.addItem(welcomeItem)

        let axItem = NSMenuItem(title: "打开辅助功能权限设置", action: #selector(openAccessibilitySettings), keyEquivalent: "")
        axItem.target = self
        menu.addItem(axItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "退出 LingoKey", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
    }

    private func languageModeMenuTitle() -> String {
        config.languageMode == .learnChinese
            ? "当前模式：中文辅助版 (Learn Chinese) ⇄ 点此切换"
            : "当前模式：英文辅助版（学英语）⇄ 点此切换"
    }

    private func engineSummaryText() -> String {
        let basePart = config.enableFastBaseline ? "极速保底" : "纯AI"
        if config.enableLLMRefine && llmClient.isConfigured {
            return "引擎：\\(basePart) + \\(config.provider.shortName) (\\(llmClient.currentModelName))"
        }
        return "引擎：\\(basePart)（未启用/未配置大模型）"
    }

    private func applyNewConfig(_ newConfig: LingoKeyConfig) {
        config = newConfig
        LingoKeyConfigStore.shared.save(newConfig)
        llmClient = LLMClient(config: newConfig)
        languageModeMenuItem?.title = languageModeMenuTitle()
        badgeModeMenuItem?.state = newConfig.grammarlyBadgeMode ? .on : .off
        wechatAutoMenuItem?.state = newConfig.wechatAutoPopup ? .on : .off
        engineMenuItem?.title = engineSummaryText()
        if !newConfig.wechatAutoPopup {
            manualAutoCaptureTask?.cancel()
        }
        if eventTap == nil && AXIsProcessTrusted() {
            setupGlobalShortcuts()
        }
        refreshMenuDiagnostics()
    }

    private func startPermissionWatcherIfNeeded() {
        guard eventTap == nil else { return }
        permissionTimer?.invalidate()
        permissionTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self else { return }
                if self.eventTap != nil {
                    self.permissionTimer?.invalidate()
                    self.permissionTimer = nil
                    return
                }
                if AXIsProcessTrusted() {
                    self.setupGlobalShortcuts()
                    if self.eventTap != nil {
                        self.permissionTimer?.invalidate()
                        self.permissionTimer = nil
                    }
                }
            }
        }
    }

    private func refreshMenuDiagnostics() {
        let axTrusted = AXIsProcessTrusted()
        let tapActive = eventTap != nil
        engineMenuItem?.title = engineSummaryText()
        permMenuItem?.title = axTrusted
            ? (tapActive ? "权限：✓ 辅助功能与快捷键正常" : "权限：✓ 已授权（正在激活快捷键...）")
            : "权限：✗ 未授予辅助功能（请先在系统设置勾选）"

        if !axTrusted {
            statusMenuItem?.title = "状态：等待授予辅助功能权限"
        } else if config.enableFastBaseline {
            statusMenuItem?.title = (config.enableLLMRefine && llmClient.isConfigured)
                ? "状态：就绪（毫秒极速保底 + AI 同步优化）"
                : "状态：就绪（极速保底模式 · 可在设置配 AI/Ollama）"
        } else if !llmClient.isConfigured {
            statusMenuItem?.title = "状态：请在偏好设置配置大模型或 Ollama"
        } else {
            statusMenuItem?.title = "状态：就绪（\\(llmClient.currentModelName)）"
        }
    }

    @objc private func toggleEnabled(_ sender: NSMenuItem) {
        isEnabled.toggle()
        sender.state = isEnabled ? .on : .off
        if !isEnabled {
            dismissBubble()
        }
    }

    @objc private func toggleLanguageMode(_ sender: NSMenuItem) {
        config.languageMode = (config.languageMode == .learnEnglish) ? .learnChinese : .learnEnglish
        applyNewConfig(config)
        dismissBubble()
    }

    @objc private func toggleBadgeMode(_ sender: NSMenuItem) {
        config.grammarlyBadgeMode.toggle()
        sender.state = config.grammarlyBadgeMode ? .on : .off
        LingoKeyConfigStore.shared.save(config)
    }

    @objc private func toggleWechatAutoPopup(_ sender: NSMenuItem) {
        config.wechatAutoPopup.toggle()
        sender.state = config.wechatAutoPopup ? .on : .off
        if !config.wechatAutoPopup {
            manualAutoCaptureTask?.cancel()
        }
        LingoKeyConfigStore.shared.save(config)
    }

    @objc private func runSelfTest() {
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let anchor = NSRect(x: screen.midX - 200, y: screen.minY + 120, width: 420, height: 48)
        let sample = config.languageMode == .learnChinese
            ? "This new version feels super fast and clean, just like Grammarly!"
            : "这个新版本反应特别快，界面也很像 Grammarly"
        let fakeSnapshot = FocusedInputSnapshot(
            element: nil,
            fullText: sample,
            activeClause: sample,
            clauseRange: NSRange(location: 0, length: (sample as NSString).length),
            prefixBeforeClause: "",
            inputBoxRect: anchor,
            captureMode: .clipboardAll
        )
        handleInputChanged(fakeSnapshot, immediate: true)
    }

    @objc private func openSettingsWindow() {
        SettingsWindowController.shared.show(
            initialConfig: config,
            onSave: { [weak self] updated in
                self?.applyNewConfig(updated)
            }
        )
    }

    @objc private func openOnboardingWindow() {
        OnboardingWindowController.shared.show(
            initialConfig: config,
            onComplete: { [weak self] updated in
                guard let self else { return }
                var finalConfig = updated
                finalConfig.hasCompletedOnboarding = true
                self.applyNewConfig(finalConfig)
                self.setupGlobalShortcuts()
                self.startPermissionWatcherIfNeeded()
                self.refreshMenuDiagnostics()
            }
        )
    }

    @objc private func openAccessibilitySettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func quitApp() {
        NSApplication.shared.terminate(nil)
    }

    private func requestAccessibilityPermissionIfNeeded() {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        _ = AXIsProcessTrustedWithOptions(options)
    }

    private func dismissBubble(suppressManualTrigger: Bool = false) {
        currentRunId = UUID()
        debounceTask?.cancel()
        baselineTask?.cancel()
        refineTask?.cancel()
        stage2Task?.cancel()
        manualAutoCaptureTask?.cancel()
        if suppressManualTrigger && FloatingBubbleController.shared.isManualTriggerVisible {
            suppressedManualPid = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? 0
        }
        activeCandidates = []
        activeContext = nil
        activeSourceText = ""
        activeRefining = false
        selectedIndex = 0
        baselineConciseForCurrentRun = nil
        colloquialForCurrentRun = nil
        FloatingBubbleController.shared.resetStreamProgress()
        FloatingBubbleController.shared.hide()
    }

    private func handleManualAppFocused(pid: pid_t, inputRect: NSRect) {
        activeManualPid = pid
        lastManualAnchorRect = inputRect
        guard isEnabled, pid != suppressedManualPid else { return }
        if FloatingBubbleController.shared.isCardVisible || FloatingBubbleController.shared.isBusyOrReadyBadge {
            return
        }
        FloatingBubbleController.shared.showManualTriggerBadge(
            near: inputRect,
            onTrigger: { [weak self] in
                self?.triggerManualCapture(preferredAnchor: inputRect)
            }
        )
    }

    private func handleManualAppBlurred() {
        manualAutoCaptureTask?.cancel()
        activeManualPid = 0
        suppressedManualPid = 0
        lastManualAnchorRect = nil
        lastAutoCapturedManualText = ""
        if FloatingBubbleController.shared.isManualTriggerVisible {
            FloatingBubbleController.shared.hide()
        }
    }

    private func triggerManualCapture(preferredAnchor: NSRect? = nil) {
        guard isEnabled else { return }
        manualAutoCaptureTask?.cancel()
        suppressedManualPid = 0
        ignoreManualTypingUntil = Date().addingTimeInterval(0.75)

        if FloatingBubbleController.shared.isReadyBadgeVisible && !activeCandidates.isEmpty {
            expandGrammarlyCard()
            return
        }

        let mouse = NSEvent.mouseLocation
        let anchor = preferredAnchor
            ?? lastManualAnchorRect
            ?? NSRect(x: mouse.x - 120, y: mouse.y - 20, width: 240, height: 36)

        FloatingBubbleController.shared.showLoadingBadge(
            near: anchor,
            onClose: { [weak self] in self?.dismissBubble() }
        )

        Task { @MainActor [weak self] in
            guard let self else { return }
            if let snapshot = await self.monitor.captureCurrentInputForHotkey(preferredAnchor: anchor, quietAuto: false) {
                self.lastAutoCapturedManualText = snapshot.activeClause.trimmingCharacters(in: .whitespacesAndNewlines)
                self.handleInputChanged(snapshot, immediate: true)
            } else {
                FloatingBubbleController.shared.showCompactError(
                    text: "未读取到文本，请先点击输入框打字后再试",
                    near: anchor,
                    onClose: { [weak self] in self?.dismissBubble() }
                )
            }
        }
    }

    /// 微信 4.x / 飞书等自绘聊天框打字停顿自动识别（受偏好设置与菜单栏开关控制，手感不适可一键关闭）
    private func noteUserKeyDownForManualChat(keyCode: Int64, hasModifier: Bool) {
        guard isEnabled, config.wechatAutoPopup, activeManualPid != 0 else { return }
        guard Date() >= ignoreManualTypingUntil else { return }
        if hasModifier { return }

        // 回车发送消息：立刻取消待抓取任务并重置状态
        if keyCode == 36 || keyCode == 76 {
            manualAutoCaptureTask?.cancel()
            lastAutoCapturedManualText = ""
            if FloatingBubbleController.shared.isCardVisible || FloatingBubbleController.shared.isReadyBadgeVisible {
                dismissBubble()
            }
            return
        }

        // Esc / Tab / 方向键不触发自动抓取
        if keyCode == 53 || keyCode == 48 || (123...126).contains(keyCode) {
            manualAutoCaptureTask?.cancel()
            return
        }

        let targetPid = activeManualPid
        manualAutoCaptureTask?.cancel()
        manualAutoCaptureTask = Task { @MainActor [weak self] in
            do {
                // 等待 850ms，避免在拼音选词中途打断输入
                try await Task.sleep(for: .milliseconds(850))
            } catch {
                return
            }
            guard let self, !Task.isCancelled else { return }
            guard self.isEnabled, self.config.wechatAutoPopup, self.activeManualPid == targetPid else { return }
            guard NSWorkspace.shared.frontmostApplication?.processIdentifier == targetPid else { return }
            guard NSEvent.pressedMouseButtons == 0 else { return }

            let liveFlags = CGEventSource.flagsState(.combinedSessionState)
            guard liveFlags.intersection([.maskCommand, .maskControl, .maskAlternate, .maskShift]).isEmpty else {
                return
            }

            let anchor = self.lastManualAnchorRect
            self.ignoreManualTypingUntil = Date().addingTimeInterval(0.75)
            guard let snapshot = await self.monitor.captureCurrentInputForHotkey(preferredAnchor: anchor, quietAuto: true) else {
                return
            }
            guard !Task.isCancelled else { return }
            let clause = snapshot.activeClause.trimmingCharacters(in: .whitespacesAndNewlines)
            guard clause.count >= 2,
                  clause != self.lastAutoCapturedManualText,
                  clause != self.activeSourceText else {
                return
            }
            self.lastAutoCapturedManualText = clause
            self.handleInputChanged(snapshot, immediate: false, alreadyDebounced: true)
        }
    }

    /// 渐进式双引擎流式管道：
    /// - 通道 A（~150ms）：机翻保底立刻作为第 1 标签「简洁直接」弹出，保证下限和速度；
    /// - 通道 B 阶段 1（流式优先）：只生成「地道口语」单条结果，思考/生成过程实时显示在折叠窗，出结果立刻上屏第 2 标签；
    /// - 通道 B 阶段 2（后台懒加载）：「地道口语」已出后再慢慢优化「简洁直接」与补充第 3 标签「职场专业」，绝不因一次生成 3 条拖慢首屏。
    private func handleInputChanged(_ snapshot: FocusedInputSnapshot, immediate: Bool, alreadyDebounced: Bool = false) {
        guard isEnabled else { return }
        debounceTask?.cancel()
        baselineTask?.cancel()
        refineTask?.cancel()
        stage2Task?.cancel()

        let trimmed = snapshot.activeClause.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 2 else {
            dismissBubble()
            return
        }

        let currentConfig = config
        let client = llmClient
        let baseline = baselineEngine
        let prefix = snapshot.prefixBeforeClause

        debounceTask = Task { @MainActor [weak self] in
            if !immediate && !alreadyDebounced {
                do {
                    try await Task.sleep(for: .milliseconds(180))
                } catch {
                    return
                }
            }
            guard let self, !Task.isCancelled else { return }

            let hasChinese = trimmed.range(of: "\\\\p{Han}", options: .regularExpression) != nil
            let learningChinese = currentConfig.languageMode == .learnChinese
            // 英文辅助版：输入中文→翻译英文，输入英文→语法纠错；中文辅助版：输入英文→翻译中文，输入中文→中文语法与地道润色
            let needsTranslation = learningChinese ? !hasChinese : hasChinese
            let isGrammarMode = !needsTranslation
            let shouldUseAI = currentConfig.enableLLMRefine && client.isConfigured
            let shouldUseBaseline = currentConfig.enableFastBaseline

            FloatingBubbleController.shared.resetStreamProgress()

            // 若大模型缓存已直接命中，0ms 秒出
            if shouldUseAI, let cachedAI = client.getCachedResult(for: trimmed, isChinese: hasChinese) {
                if cachedAI.isEmpty {
                    if immediate {
                        FloatingBubbleController.shared.showCompactSuccess(
                            text: learningChinese ? "Your Chinese looks natural!" : "英文表达很自然，无需修改",
                            near: snapshot.inputBoxRect,
                            onClose: { [weak self] in self?.dismissBubble() }
                        )
                    } else {
                        FloatingBubbleController.shared.hide()
                    }
                    return
                }
                self.presentResults(
                    cachedAI,
                    snapshot: snapshot,
                    trimmed: trimmed,
                    isGrammar: isGrammarMode,
                    immediate: immediate,
                    isRefining: false,
                    engineBadge: learningChinese ? "AI Cached" : "AI 缓存秒出"
                )
                return
            }

            let runId = UUID()
            let runStartedAt = Date()
            self.currentRunId = runId
            self.baselineDisplayedForCurrentRun = false
            self.baselineConciseForCurrentRun = nil
            self.colloquialForCurrentRun = nil
            self.aiFinishedForCurrentRun = false
            self.stage2FinishedForCurrentRun = false
            self.aiFailedForCurrentRun = false

            // 翻译任务或用户手动 ⌥Space 时先显轻量加载角标；自动语法检查保持静默以免误闪
            if (needsTranslation || immediate) && (shouldUseBaseline || shouldUseAI) {
                FloatingBubbleController.shared.showLoadingBadge(
                    near: snapshot.inputBoxRect,
                    onClose: { [weak self] in self?.dismissBubble() }
                )
            }

            // 通道 A：极速保底引擎（中文/英文翻译竞速 ~150ms 作为第 1 项；英文语法走本地规则+LanguageTool；中文语法直接由 AI 负责）
            var activeBaselineTask: Task<Void, Never>?
            if shouldUseBaseline && (needsTranslation || !learningChinese) {
                let bTask = Task { @MainActor [weak self] in
                    let fastItems: [BubbleCandidate]
                    if needsTranslation {
                        if learningChinese {
                            fastItems = await baseline.translateEnglishToChineseBaseline(trimmed)
                        } else {
                            fastItems = await baseline.translateChineseBaseline(trimmed)
                        }
                    } else {
                        fastItems = await baseline.checkEnglishBaseline(trimmed)
                    }
                    guard let self, !Task.isCancelled, self.currentRunId == runId else { return }

                    if isGrammarMode && self.aiFinishedForCurrentRun { return }
                    if needsTranslation && self.stage2FinishedForCurrentRun { return }

                    if fastItems.isEmpty {
                        if !shouldUseAI && immediate {
                            if needsTranslation {
                                FloatingBubbleController.shared.showCompactError(
                                    text: learningChinese
                                        ? "Fast translation unavailable. Check network or enable AI/Ollama."
                                        : "机翻保底暂不可用，请检查网络或在设置启用 Ollama/大模型",
                                    near: snapshot.inputBoxRect,
                                    onClose: { [weak self] in self?.dismissBubble() }
                                )
                            } else {
                                FloatingBubbleController.shared.showCompactSuccess(
                                    text: learningChinese ? "No basic issues found." : "基础语法与拼写无误",
                                    near: snapshot.inputBoxRect,
                                    onClose: { [weak self] in self?.dismissBubble() }
                                )
                            }
                        } else if !shouldUseAI {
                            FloatingBubbleController.shared.hide()
                        }
                        return
                    }

                    self.baselineDisplayedForCurrentRun = true
                    if needsTranslation {
                        self.baselineConciseForCurrentRun = fastItems.first
                        if let existingColloquial = self.colloquialForCurrentRun, let baseConcise = fastItems.first {
                            let merged = [baseConcise, existingColloquial]
                            let firstLabel = self.activeCandidates.first?.styleLabel ?? ""
                            let wasViewingColloquial = (firstLabel == "地道口语" || firstLabel == "Colloquial") && self.selectedIndex == 0
                            self.activeCandidates = merged
                            if wasViewingColloquial { self.selectedIndex = 1 }
                            FloatingBubbleController.shared.upgradeWithAI(
                                candidates: merged,
                                isGrammar: false,
                                isRefining: !self.stage2FinishedForCurrentRun,
                                engineBadge: self.activeEngineBadge,
                                keepSelection: false,
                                near: snapshot.inputBoxRect,
                                onExpand: { [weak self] in self?.expandGrammarlyCard() },
                                onClose: { [weak self] in self?.dismissBubble() }
                            )
                            if wasViewingColloquial {
                                FloatingBubbleController.shared.updateSelection(1)
                            }
                            return
                        }
                    }

                    let stillWaitingAI = shouldUseAI && !self.aiFailedForCurrentRun && !self.aiFinishedForCurrentRun
                    let baseBadge: String
                    if learningChinese {
                        baseBadge = stillWaitingAI ? "Fast Baseline · AI Refining" : "Fast Baseline"
                    } else {
                        baseBadge = stillWaitingAI
                            ? (needsTranslation ? "极速保底 · 优先生成口语中" : "极速保底 · AI 分析中")
                            : "极速保底"
                    }
                    self.presentResults(
                        fastItems,
                        snapshot: snapshot,
                        trimmed: trimmed,
                        isGrammar: isGrammarMode,
                        immediate: immediate,
                        isRefining: stillWaitingAI,
                        engineBadge: baseBadge
                    )
                }
                self.baselineTask = bTask
                activeBaselineTask = bTask
            }

            // 通道 B：流式大模型管道
            guard shouldUseAI else { return }
            let waitBaseline = activeBaselineTask
            let badgeLabel = currentConfig.provider == .ollama
                ? "Ollama · \\(client.currentModelName)"
                : "AI · \\(client.currentModelName)"

            let forwardProgress: @Sendable (AIStreamProgress) -> Void = { [weak self] progress in
                Task { @MainActor [weak self] in
                    guard let self, self.currentRunId == runId else { return }
                    FloatingBubbleController.shared.updateStreamProgress(
                        phase: progress.phase,
                        log: progress.liveText,
                        isStreaming: progress.isStreaming,
                        isThinking: progress.isThinking
                    )
                }
            }

            if needsTranslation {
                // 阶段 1：优先流式生成单条「地道口语 / Colloquial」
                let stage1AI = Task<BubbleCandidate, Error> {
                    try await client.streamColloquialTranslation(
                        trimmed,
                        contextBefore: prefix,
                        targetChinese: learningChinese,
                        onProgress: forwardProgress
                    )
                }

                self.refineTask = Task { @MainActor [weak self] in
                    do {
                        let colloquial = try await withTaskCancellationHandler {
                            try await stage1AI.value
                        } onCancel: {
                            stage1AI.cancel()
                        }
                        guard let self, !Task.isCancelled, self.currentRunId == runId else { return }

                        self.aiFinishedForCurrentRun = true
                        self.colloquialForCurrentRun = colloquial
                        self.statusMenuItem?.title = "状态：正常运行（\\(client.currentModelName)）"

                        let stage1Elapsed = String(format: "%.1fs", Date().timeIntervalSince(runStartedAt))
                        let stage1Candidates: [BubbleCandidate]
                        if let baseConcise = self.baselineConciseForCurrentRun {
                            stage1Candidates = [baseConcise, colloquial]
                        } else {
                            stage1Candidates = [colloquial]
                        }

                        let midBadge = learningChinese
                            ? "Colloquial ready (\\(stage1Elapsed)) · Adding styles"
                            : "地道口语已出 (\\(stage1Elapsed)) · 补充其余中"
                        self.activeContext = snapshot
                        self.activeCandidates = stage1Candidates
                        self.activeSourceText = trimmed
                        self.activeIsGrammar = false
                        self.activeRefining = true
                        self.activeEngineBadge = midBadge

                        if self.baselineDisplayedForCurrentRun && FloatingBubbleController.shared.isVisible {
                            FloatingBubbleController.shared.upgradeWithAI(
                                candidates: stage1Candidates,
                                isGrammar: false,
                                isRefining: true,
                                engineBadge: midBadge,
                                keepSelection: true,
                                near: snapshot.inputBoxRect,
                                onExpand: { [weak self] in self?.expandGrammarlyCard() },
                                onClose: { [weak self] in self?.dismissBubble() }
                            )
                        } else {
                            self.presentResults(
                                stage1Candidates,
                                snapshot: snapshot,
                                trimmed: trimmed,
                                isGrammar: false,
                                immediate: immediate,
                                isRefining: true,
                                engineBadge: midBadge
                            )
                        }

                        FloatingBubbleController.shared.updateStreamProgress(
                            phase: learningChinese
                                ? "Colloquial ready (\\(stage1Elapsed)) · Generating Direct & Formal…"
                                : "「地道口语」已出 (\\(stage1Elapsed)) · 后台补充「简洁/职场」…",
                            log: "",
                            isStreaming: true,
                            isThinking: false
                        )

                        // 阶段 2：后台慢慢补充「简洁直接 / Direct」与「职场专业 / Formal」
                        let stage2AI = Task<(concise: BubbleCandidate?, pro: BubbleCandidate?), Error> {
                            try await client.streamConciseAndProTranslations(
                                trimmed,
                                colloquial: colloquial.english,
                                contextBefore: prefix,
                                targetChinese: learningChinese,
                                onProgress: forwardProgress
                            )
                        }

                        self.stage2Task = Task { @MainActor [weak self] in
                            do {
                                let extras = try await withTaskCancellationHandler {
                                    try await stage2AI.value
                                } onCancel: {
                                    stage2AI.cancel()
                                }
                                guard let self, !Task.isCancelled, self.currentRunId == runId else { return }
                                self.stage2FinishedForCurrentRun = true
                                self.baselineTask?.cancel()

                                var finalList: [BubbleCandidate] = []
                                if let conciseItem = extras.concise ?? self.baselineConciseForCurrentRun {
                                    finalList.append(conciseItem)
                                }
                                finalList.append(colloquial)
                                if let proItem = extras.pro {
                                    finalList.append(proItem)
                                }

                                let firstLabel = self.activeCandidates.first?.styleLabel ?? ""
                                let hadOnlyColloquial = self.activeCandidates.count == 1 && (firstLabel == "地道口语" || firstLabel == "Colloquial")
                                client.storeCachedResult(finalList, for: trimmed, isChinese: hasChinese)
                                self.activeCandidates = finalList
                                self.activeRefining = false
                                self.activeEngineBadge = badgeLabel
                                if hadOnlyColloquial && finalList.count >= 2 && self.selectedIndex == 0 {
                                    self.selectedIndex = 1
                                }

                                let totalElapsed = String(format: "%.1fs", Date().timeIntervalSince(runStartedAt))
                                FloatingBubbleController.shared.upgradeWithAI(
                                    candidates: finalList,
                                    isGrammar: false,
                                    isRefining: false,
                                    engineBadge: badgeLabel,
                                    keepSelection: !hadOnlyColloquial,
                                    near: snapshot.inputBoxRect,
                                    onExpand: { [weak self] in self?.expandGrammarlyCard() },
                                    onClose: { [weak self] in self?.dismissBubble() }
                                )
                                if hadOnlyColloquial && finalList.count >= 2 {
                                    FloatingBubbleController.shared.updateSelection(1)
                                }
                                FloatingBubbleController.shared.markRefineFinished(
                                    engineBadge: badgeLabel,
                                    finalPhase: learningChinese
                                        ? "All 3 AI styles ready (\\(totalElapsed))"
                                        : "AI 全部 3 种风格已就绪（共 \\(totalElapsed)）"
                                )
                            } catch is CancellationError {
                                return
                            } catch let urlErr as URLError where urlErr.code == .cancelled {
                                return
                            } catch {
                                guard let self, self.currentRunId == runId, !Task.isCancelled else { return }
                                self.stage2FinishedForCurrentRun = true
                                self.activeRefining = false
                                self.activeEngineBadge = badgeLabel
                                if !self.activeCandidates.isEmpty {
                                    client.storeCachedResult(self.activeCandidates, for: trimmed, isChinese: hasChinese)
                                }
                                FloatingBubbleController.shared.markRefineFinished(
                                    engineBadge: badgeLabel,
                                    finalPhase: learningChinese
                                        ? "Colloquial ready (extra styles skipped)"
                                        : "地道口语已就绪（其余风格暂跳过）"
                                )
                            }
                        }
                    } catch is CancellationError {
                        return
                    } catch let urlErr as URLError where urlErr.code == .cancelled {
                        return
                    } catch {
                        guard let self, self.currentRunId == runId else { return }
                        if Task.isCancelled || (error as NSError).code == NSURLErrorCancelled {
                            return
                        }
                        self.aiFailedForCurrentRun = true
                        let msg = error.localizedDescription
                        self.statusMenuItem?.title = "状态：AI 暂不可用（已由极速保底承接）"

                        if !self.baselineDisplayedForCurrentRun, let waitBaseline {
                            await waitBaseline.value
                        }
                        guard !Task.isCancelled, self.currentRunId == runId else { return }

                        if self.baselineDisplayedForCurrentRun {
                            self.activeRefining = false
                            self.activeEngineBadge = learningChinese ? "Fast Baseline" : "极速保底"
                            FloatingBubbleController.shared.markRefineFinished(
                                engineBadge: self.activeEngineBadge,
                                finalPhase: learningChinese
                                    ? "AI unavailable, kept fast baseline (\\(msg.prefix(24)))"
                                    : "AI 暂不可用，已由极速保底承接（\\(msg.prefix(24))）"
                            )
                        } else if immediate {
                            FloatingBubbleController.shared.showCompactError(
                                text: learningChinese ? "Error: \\(msg.prefix(52))" : "调用失败：\\(msg.prefix(52))",
                                near: snapshot.inputBoxRect,
                                onClose: { [weak self] in self?.dismissBubble() }
                            )
                        } else {
                            FloatingBubbleController.shared.hide()
                        }
                    }
                }
            } else {
                // 语法检查与润色：英文辅助版检查英文，中文辅助版检查中文
                let runningGrammar = Task<[BubbleCandidate], Error> {
                    if learningChinese {
                        return try await client.streamChineseGrammar(trimmed, onProgress: forwardProgress)
                    } else {
                        return try await client.streamEnglishGrammar(trimmed, onProgress: forwardProgress)
                    }
                }

                self.refineTask = Task { @MainActor [weak self] in
                    do {
                        let aiItems = try await withTaskCancellationHandler {
                            try await runningGrammar.value
                        } onCancel: {
                            runningGrammar.cancel()
                        }
                        guard let self, !Task.isCancelled, self.currentRunId == runId else { return }
                        self.aiFinishedForCurrentRun = true
                        self.baselineTask?.cancel()

                        let totalElapsed = String(format: "%.1fs", Date().timeIntervalSince(runStartedAt))
                        guard !aiItems.isEmpty else {
                            if self.baselineDisplayedForCurrentRun {
                                self.activeRefining = false
                                self.activeEngineBadge = learningChinese ? "Fast Baseline" : "极速保底"
                                FloatingBubbleController.shared.markRefineFinished(
                                    engineBadge: self.activeEngineBadge,
                                    finalPhase: learningChinese
                                        ? "AI found no extra issues (\\(totalElapsed))"
                                        : "AI 复核无额外语法问题（\\(totalElapsed)）"
                                )
                            } else if immediate {
                                FloatingBubbleController.shared.showCompactSuccess(
                                    text: learningChinese ? "Your Chinese looks natural!" : "英文表达很自然，无需修改",
                                    near: snapshot.inputBoxRect,
                                    onClose: { [weak self] in self?.dismissBubble() }
                                )
                            } else {
                                FloatingBubbleController.shared.hide()
                            }
                            return
                        }

                        self.activeContext = snapshot
                        self.activeCandidates = aiItems
                        self.activeSourceText = trimmed
                        self.activeIsGrammar = true
                        self.activeRefining = false
                        self.activeEngineBadge = badgeLabel
                        self.selectedIndex = 0
                        self.statusMenuItem?.title = "状态：正常运行（\\(client.currentModelName)）"

                        if self.baselineDisplayedForCurrentRun && FloatingBubbleController.shared.isVisible {
                            FloatingBubbleController.shared.upgradeWithAI(
                                candidates: aiItems,
                                isGrammar: true,
                                isRefining: false,
                                engineBadge: badgeLabel,
                                keepSelection: false,
                                near: snapshot.inputBoxRect,
                                onExpand: { [weak self] in self?.expandGrammarlyCard() },
                                onClose: { [weak self] in self?.dismissBubble() }
                            )
                            FloatingBubbleController.shared.markRefineFinished(
                                engineBadge: badgeLabel,
                                finalPhase: learningChinese ? "AI check complete (\\(totalElapsed))" : "AI 语法分析完成（\\(totalElapsed)）"
                            )
                        } else {
                            self.presentResults(
                                aiItems,
                                snapshot: snapshot,
                                trimmed: trimmed,
                                isGrammar: true,
                                immediate: immediate,
                                isRefining: false,
                                engineBadge: badgeLabel
                            )
                            FloatingBubbleController.shared.markRefineFinished(
                                engineBadge: badgeLabel,
                                finalPhase: learningChinese ? "AI check complete (\\(totalElapsed))" : "AI 语法分析完成（\\(totalElapsed)）"
                            )
                        }
                    } catch is CancellationError {
                        return
                    } catch let urlErr as URLError where urlErr.code == .cancelled {
                        return
                    } catch {
                        guard let self, self.currentRunId == runId else { return }
                        if Task.isCancelled || (error as NSError).code == NSURLErrorCancelled {
                            return
                        }
                        self.aiFailedForCurrentRun = true
                        let msg = error.localizedDescription
                        self.statusMenuItem?.title = "状态：AI 暂不可用（已由极速保底承接）"

                        if !self.baselineDisplayedForCurrentRun, let waitBaseline {
                            await waitBaseline.value
                        }
                        guard !Task.isCancelled, self.currentRunId == runId else { return }

                        if self.baselineDisplayedForCurrentRun {
                            self.activeRefining = false
                            self.activeEngineBadge = learningChinese ? "Fast Baseline" : "极速保底"
                            FloatingBubbleController.shared.markRefineFinished(
                                engineBadge: self.activeEngineBadge,
                                finalPhase: learningChinese
                                    ? "AI unavailable, kept fast baseline (\\(msg.prefix(24)))"
                                    : "AI 暂不可用，已由极速保底承接（\\(msg.prefix(24))）"
                            )
                        } else if immediate {
                            FloatingBubbleController.shared.showCompactError(
                                text: learningChinese ? "Error: \\(msg.prefix(52))" : "调用失败：\\(msg.prefix(52))",
                                near: snapshot.inputBoxRect,
                                onClose: { [weak self] in self?.dismissBubble() }
                            )
                        } else {
                            FloatingBubbleController.shared.hide()
                        }
                    }
                }
            }
        }
    }

    private func presentResults(
        _ results: [BubbleCandidate],
        snapshot: FocusedInputSnapshot,
        trimmed: String,
        isGrammar: Bool,
        immediate: Bool,
        isRefining: Bool,
        engineBadge: String
    ) {
        activeContext = snapshot
        activeCandidates = results
        activeSourceText = trimmed
        activeIsGrammar = isGrammar
        activeRefining = isRefining
        activeEngineBadge = engineBadge
        selectedIndex = 0

        if config.grammarlyBadgeMode && !immediate {
            FloatingBubbleController.shared.showReadyBadge(
                count: results.count,
                isGrammar: isGrammar,
                isRefining: isRefining,
                near: snapshot.inputBoxRect,
                onExpand: { [weak self] in
                    self?.expandGrammarlyCard()
                },
                onClose: { [weak self] in
                    self?.dismissBubble()
                }
            )
        } else {
            expandGrammarlyCard()
        }
    }

    private func expandGrammarlyCard() {
        guard let snapshot = activeContext, !activeCandidates.isEmpty else { return }
        FloatingBubbleController.shared.showCard(
            sourceText: activeSourceText,
            candidates: activeCandidates,
            selectedIndex: selectedIndex,
            isGrammar: activeIsGrammar,
            isRefining: activeRefining,
            engineBadge: activeEngineBadge,
            uiInEnglish: config.languageMode == .learnChinese,
            near: snapshot.inputBoxRect,
            onSelectTab: { [weak self] idx in
                guard let self, self.selectedIndex != idx else { return }
                self.selectedIndex = idx
                FloatingBubbleController.shared.updateSelection(idx)
            },
            onAccept: { [weak self] index in
                self?.commitCandidate(at: index)
            },
            onClose: { [weak self] in
                self?.dismissBubble()
            }
        )
    }

    /// 双保险监听：即使 CGEventTap 尚未就绪，Esc / 点击外部 / ⌥Space / ⌥1–3 依然可靠生效
    private func setupFallbackMonitors() {
        globalKeyMonitor = NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { [weak self] event in
            let keyCode = Int64(event.keyCode)
            let isOption = event.modifierFlags.contains(.option)
            let isCmdOrCtrl = event.modifierFlags.contains(.command) || event.modifierFlags.contains(.control)
            Task { @MainActor [weak self] in
                guard let self else { return }
                if keyCode == 53 && FloatingBubbleController.shared.isVisible {
                    self.dismissBubble(suppressManualTrigger: true)
                    return
                }
                guard self.eventTap == nil else { return }
                if keyCode == 49 && isOption && !isCmdOrCtrl {
                    self.triggerManualCapture()
                    return
                }
                if !FloatingBubbleController.shared.isCardVisible {
                    self.noteUserKeyDownForManualChat(keyCode: keyCode, hasModifier: isOption || isCmdOrCtrl)
                }
                guard FloatingBubbleController.shared.isCardVisible, !self.activeCandidates.isEmpty else { return }
                if isOption && (keyCode == 124 || keyCode == 125) {
                    self.selectedIndex = (self.selectedIndex + 1) % self.activeCandidates.count
                    FloatingBubbleController.shared.updateSelection(self.selectedIndex)
                } else if isOption && (keyCode == 123 || keyCode == 126) {
                    self.selectedIndex = (self.selectedIndex - 1 + self.activeCandidates.count) % self.activeCandidates.count
                    FloatingBubbleController.shared.updateSelection(self.selectedIndex)
                } else if isOption {
                    let digitMap: [Int64: Int] = [18: 0, 19: 1, 20: 2, 21: 3]
                    if let idx = digitMap[keyCode], idx < self.activeCandidates.count {
                        self.commitCandidate(at: idx)
                    }
                }
            }
        }

        localKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            if event.keyCode == 53 {
                MainActor.assumeIsolated {
                    self?.dismissBubble(suppressManualTrigger: true)
                }
                return nil
            }
            return event
        }

        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, FloatingBubbleController.shared.isVisible else { return }
                // 微信/飞书角标常驻提示按钮不因点击聊天框而消失，只有切换应用或按 Esc 隐藏
                if FloatingBubbleController.shared.isManualTriggerVisible {
                    return
                }
                let loc = NSEvent.mouseLocation
                if FloatingBubbleController.shared.containsScreenPoint(loc) {
                    return
                }
                if let inputRect = self.activeContext?.inputBoxRect,
                   inputRect.insetBy(dx: -10, dy: -10).contains(loc) {
                    return
                }
                self.dismissBubble()
            }
        }
    }

    private func setupGlobalShortcuts() {
        let mask = CGEventMask(1 << CGEventType.keyDown.rawValue)
        let refcon = UnsafeMutableRawPointer(Unmanaged.passUnretained(self).toOpaque())

        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: { _, type, event, userInfo in
                guard let userInfo else {
                    return Unmanaged.passUnretained(event)
                }
                if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
                    MainActor.assumeIsolated {
                        let delegate = Unmanaged<LingoKeyAppDelegate>.fromOpaque(userInfo).takeUnretainedValue()
                        if let tap = delegate.eventTap {
                            CGEvent.tapEnable(tap: tap, enable: true)
                        }
                    }
                    return Unmanaged.passUnretained(event)
                }
                guard type == .keyDown else {
                    return Unmanaged.passUnretained(event)
                }
                return MainActor.assumeIsolated {
                    let delegate = Unmanaged<LingoKeyAppDelegate>.fromOpaque(userInfo).takeUnretainedValue()
                    if delegate.interceptGlobalKeyEvent(event: event) {
                        return nil
                    }
                    return Unmanaged.passUnretained(event)
                }
            },
            userInfo: refcon
        ) else {
            refreshMenuDiagnostics()
            return
        }

        eventTap = tap
        let runLoopSource = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), runLoopSource, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        refreshMenuDiagnostics()
    }

    private func interceptGlobalKeyEvent(event: CGEvent) -> Bool {
        let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
        let flags = event.flags

        // 全局呼出 / 展开：Option + Space
        if keyCode == 49 && flags.contains(.maskAlternate) && !flags.contains(.maskCommand) && !flags.contains(.maskControl) {
            triggerManualCapture()
            return true
        }

        let hasMod = flags.contains(.maskCommand) || flags.contains(.maskControl) || flags.contains(.maskAlternate)

        guard FloatingBubbleController.shared.isVisible else {
            noteUserKeyDownForManualChat(keyCode: keyCode, hasModifier: hasMod)
            return false
        }

        // Esc 关闭角标或卡片
        if keyCode == 53 {
            dismissBubble(suppressManualTrigger: true)
            return true
        }

        // 在微信/飞书按回车发送消息时，自动收起卡片并清空上次记录（不拦截回车键）
        if activeManualPid != 0 && (keyCode == 36 || keyCode == 76) {
            manualAutoCaptureTask?.cancel()
            lastAutoCapturedManualText = ""
            if FloatingBubbleController.shared.isCardVisible || FloatingBubbleController.shared.isReadyBadgeVisible {
                dismissBubble()
            }
            return false
        }

        // 仅在 Grammarly 卡片展开时拦截 Tab / ⌥1–3 / ⌥←→，角标状态下绝不干扰正常打字与表单 Tab
        guard FloatingBubbleController.shared.isCardVisible, !activeCandidates.isEmpty else {
            noteUserKeyDownForManualChat(keyCode: keyCode, hasModifier: hasMod)
            return false
        }

        // Tab 采纳当前卡片里的建议
        if keyCode == 48 && !flags.contains(.maskShift) {
            commitCandidate(at: selectedIndex)
            return true
        }

        // Option + ←/→ 或 ↑/↓ 切换风格标签页（不重置卡片位置）
        if flags.contains(.maskAlternate) && (keyCode == 124 || keyCode == 125) {
            selectedIndex = (selectedIndex + 1) % activeCandidates.count
            FloatingBubbleController.shared.updateSelection(selectedIndex)
            return true
        }
        if flags.contains(.maskAlternate) && (keyCode == 123 || keyCode == 126) {
            selectedIndex = (selectedIndex - 1 + activeCandidates.count) % activeCandidates.count
            FloatingBubbleController.shared.updateSelection(selectedIndex)
            return true
        }

        // Option + 1~3 直接采纳对应风格上屏
        let digitMap: [Int64: Int] = [18: 0, 19: 1, 20: 2, 21: 3]
        if flags.contains(.maskAlternate), let idx = digitMap[keyCode], idx < activeCandidates.count {
            commitCandidate(at: idx)
            return true
        }

        return false
    }

    private func commitCandidate(at index: Int) {
        guard index < activeCandidates.count, let snapshot = activeContext else { return }
        let replacement = activeCandidates[index].english
        ignoreManualTypingUntil = Date().addingTimeInterval(0.85)
        lastAutoCapturedManualText = replacement
        dismissBubble()
        monitor.replaceActiveClause(in: snapshot, with: replacement)
    }
}
`,
  },
  {
    filename: 'AXInputMonitor.swift',
    path: 'Sources/AXInputMonitor.swift',
    language: 'swift',
    description: '高响应输入框监听器（150ms 采样），精确测量整个输入框的屏幕包围盒（inputBoxRect）以便气泡智能避让输入框与 Dock。',
    content: `import Cocoa
import ApplicationServices

enum InputCaptureMode {
    case axDirect
    case clipboardSelection
    case clipboardAll
}

struct FocusedInputSnapshot {
    let element: AXUIElement?
    let fullText: String
    let activeClause: String
    let clauseRange: NSRange
    let prefixBeforeClause: String
    let inputBoxRect: NSRect
    let captureMode: InputCaptureMode
}

@MainActor
final class AXInputMonitor {
    var onInputPause: ((FocusedInputSnapshot) -> Void)?
    var onFocusCleared: (() -> Void)?
    var onManualAppFocused: ((pid_t, NSRect) -> Void)?
    var onManualAppBlurred: (() -> Void)?

    private static let manualChatBundleIds: Set<String> = [
        "com.tencent.xinWeChat",
        "com.tencent.WeWorkMac",
        "com.electron.lark",
        "com.bytedance.lark",
        "com.alibaba.DingTalkMac"
    ]

    private var pollTimer: Timer?
    private var lastFocusedElement: AXUIElement?
    private var lastObservedText = ""
    private var lastObservedPid: pid_t = 0
    private var enhancedPids: Set<pid_t> = []
    private var activeManualPid: pid_t = 0
    private var lastManualRect: NSRect = .zero

    func start() {
        pollTimer?.invalidate()
        pollTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.sampleFocusedElement()
            }
        }
    }

    private func enableEnhancedAccessibilityIfNeeded(pid: pid_t) {
        guard pid > 0, !enhancedPids.contains(pid) else { return }
        enhancedPids.insert(pid)
        let appEl = AXUIElementCreateApplication(pid)
        AXUIElementSetAttributeValue(appEl, "AXManualAccessibility" as CFString, kCFBooleanTrue)
        AXUIElementSetAttributeValue(appEl, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
    }

    private func readFocusedAXElement() -> (element: AXUIElement, pid: pid_t)? {
        guard AXIsProcessTrusted() else { return nil }
        if let frontPid = NSWorkspace.shared.frontmostApplication?.processIdentifier {
            enableEnhancedAccessibilityIfNeeded(pid: frontPid)
        }
        let systemWide = AXUIElementCreateSystemWide()
        var focusedRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(systemWide, kAXFocusedUIElementAttribute as CFString, &focusedRef) == .success,
              let focusedElement = focusedRef else {
            return nil
        }
        let axElement = focusedElement as! AXUIElement
        var pid: pid_t = 0
        AXUIElementGetPid(axElement, &pid)
        return (axElement, pid)
    }

    private func readAXText(from element: AXUIElement) -> String? {
        // 仅读取真正可编辑的输入控件，避免误读静态标签或按钮文案
        var roleRef: CFTypeRef?
        let role = (AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &roleRef) == .success)
            ? (roleRef as? String ?? "")
            : ""
        var valueSettable = DarwinBoolean(false)
        AXUIElementIsAttributeSettable(element, kAXValueAttribute as CFString, &valueSettable)
        let allowedRoles: Set<String> = ["AXTextField", "AXTextArea", "AXComboBox", "AXWebArea", "AXGroup"]
        if !valueSettable.boolValue && !allowedRoles.contains(role) {
            return nil
        }

        // 读取占位符（Placeholder），防止空输入框里的提示词（如 "Make changes, add new features..."）被当成用户输入去纠错
        var placeholderStr: String?
        var phRef: CFTypeRef?
        if AXUIElementCopyAttributeValue(element, kAXPlaceholderValueAttribute as CFString, &phRef) == .success,
           let ph = phRef as? String, !ph.isEmpty {
            placeholderStr = ph.trimmingCharacters(in: .whitespacesAndNewlines)
        }

        var rawText: String?
        var valueRef: CFTypeRef?
        if AXUIElementCopyAttributeValue(element, kAXValueAttribute as CFString, &valueRef) == .success,
           let str = valueRef as? String {
            rawText = str
        } else {
            var countRef: CFTypeRef?
            if AXUIElementCopyAttributeValue(element, kAXNumberOfCharactersAttribute as CFString, &countRef) == .success,
               let count = countRef as? Int, count > 0, count < 6000 {
                var range = CFRange(location: 0, length: count)
                if let axRange = AXValueCreate(.cfRange, &range) {
                    var strRef: CFTypeRef?
                    if AXUIElementCopyParameterizedAttributeValue(
                        element,
                        kAXStringForRangeParameterizedAttribute as CFString,
                        axRange,
                        &strRef
                    ) == .success, let str = strRef as? String {
                        rawText = str
                    }
                }
            }
        }

        guard let text = rawText else { return nil }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if let ph = placeholderStr, !trimmed.isEmpty, trimmed == ph {
            return ""
        }
        return text
    }

    /// 针对微信 4.x / 企微 / 飞书等 Qt/自绘窗口，读取窗口坐标并精准定位右下角输入区
    private func readManualChatInputRect(for pid: pid_t) -> NSRect? {
        guard AXIsProcessTrusted(), pid > 0 else { return nil }
        let appEl = AXUIElementCreateApplication(pid)
        var winRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(appEl, kAXFocusedWindowAttribute as CFString, &winRef) == .success,
              let winObj = winRef else {
            return nil
        }
        let winEl = winObj as! AXUIElement
        var posRef: CFTypeRef?
        var sizeRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(winEl, kAXPositionAttribute as CFString, &posRef) == .success,
              AXUIElementCopyAttributeValue(winEl, kAXSizeAttribute as CFString, &sizeRef) == .success,
              let pVal = posRef, let sVal = sizeRef else {
            return nil
        }
        var pos = CGPoint.zero
        var size = CGSize.zero
        guard AXValueGetValue(pVal as! AXValue, .cgPoint, &pos),
              AXValueGetValue(sVal as! AXValue, .cgSize, &size),
              size.width > 260, size.height > 260 else {
            return nil
        }
        let primaryHeight = NSScreen.screens.first?.frame.height ?? (NSScreen.main?.frame.height ?? 900)
        let cocoaWinY = primaryHeight - pos.y - size.height
        let sidebarWidth: CGFloat = size.width > 680 ? 305 : 0
        let inputHeight = min(148, max(110, size.height * 0.22))
        return NSRect(
            x: pos.x + sidebarWidth + 10,
            y: cocoaWinY + 12,
            width: max(220, size.width - sidebarWidth - 22),
            height: inputHeight
        )
    }

    private func sampleFocusedElement() {
        let frontApp = NSWorkspace.shared.frontmostApplication
        let frontPid = frontApp?.processIdentifier ?? 0
        let bundleId = frontApp?.bundleIdentifier ?? ""
        let isKnownManualChat = Self.manualChatBundleIds.contains(bundleId)

        if let (axElement, pid) = readFocusedAXElement(),
           let fullText = readAXText(from: axElement) {
            if activeManualPid != 0 {
                activeManualPid = 0
                lastManualRect = .zero
                onManualAppBlurred?()
            }

            let elementChanged: Bool
            if let prev = lastFocusedElement {
                elementChanged = !CFEqual(prev, axElement) || pid != lastObservedPid
            } else {
                elementChanged = true
            }

            // 刚点击/切换进一个新输入框时，先记录其初始内容（可能是网页自定义 Placeholder 或原有正文），绝不自动对未编辑文字乱弹纠错！
            if elementChanged {
                lastFocusedElement = axElement
                lastObservedPid = pid
                lastObservedText = fullText
                if fullText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    onFocusCleared?()
                }
                return
            }

            if fullText == lastObservedText && pid == lastObservedPid {
                return
            }
            lastObservedText = fullText
            lastObservedPid = pid

            if fullText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                onFocusCleared?()
                return
            }

            let caretLocation = readCaretLocation(from: axElement) ?? fullText.utf16.count
            guard let extracted = extractActiveClause(from: fullText, caretLocation: caretLocation) else {
                return
            }

            let boxRect = readInputBoxScreenRect(from: axElement, caretLocation: caretLocation)
            let prefix = (fullText as NSString).substring(to: extracted.range.location)

            let snapshot = FocusedInputSnapshot(
                element: axElement,
                fullText: fullText,
                activeClause: extracted.clause,
                clauseRange: extracted.range,
                prefixBeforeClause: prefix,
                inputBoxRect: boxRect,
                captureMode: .axDirect
            )
            onInputPause?(snapshot)
            return
        }

        // 微信 4.x 等自绘输入框无法直接暴露 AXValue：自动在输入框角落挂起 Grammarly 风格触发角标
        if isKnownManualChat, let chatRect = readManualChatInputRect(for: frontPid) {
            let moved = abs(chatRect.origin.x - lastManualRect.origin.x) > 12
                || abs(chatRect.origin.y - lastManualRect.origin.y) > 12
                || abs(chatRect.width - lastManualRect.width) > 12
            if activeManualPid != frontPid || moved {
                activeManualPid = frontPid
                lastManualRect = chatRect
                onManualAppFocused?(frontPid, chatRect)
            }
        } else if activeManualPid != 0 {
            activeManualPid = 0
            lastManualRect = .zero
            onManualAppBlurred?()
        }
    }

    func captureCurrentInputForHotkey(preferredAnchor: NSRect? = nil, quietAuto: Bool = false) async -> FocusedInputSnapshot? {
        if let (axElement, _) = readFocusedAXElement(),
           let fullText = readAXText(from: axElement),
           !fullText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            let caretLocation = readCaretLocation(from: axElement) ?? fullText.utf16.count
            if let extracted = extractActiveClause(from: fullText, caretLocation: caretLocation) {
                let boxRect = readInputBoxScreenRect(from: axElement, caretLocation: caretLocation)
                let prefix = (fullText as NSString).substring(to: extracted.range.location)
                return FocusedInputSnapshot(
                    element: axElement,
                    fullText: fullText,
                    activeClause: extracted.clause,
                    clauseRange: extracted.range,
                    prefixBeforeClause: prefix,
                    inputBoxRect: boxRect,
                    captureMode: .axDirect
                )
            }
        }

        if !quietAuto {
            // 等待用户松开物理 Option 键（最多 350ms），避免 Cmd+A/Cmd+C 被系统误判成 Option+Cmd+A/C
            var waited = 0
            while CGEventSource.flagsState(.combinedSessionState).contains(.maskAlternate) && waited < 350 {
                try? await Task.sleep(for: .milliseconds(25))
                waited += 25
            }
        }

        // 微信 4.x / 飞书 / 钉钉通用通道：隔离修饰键的无损剪贴板抓取
        let pb = NSPasteboard.general
        let backup = pb.string(forType: .string)
        let sentinel = "__LINGOKEY_EMPTY_\\(UUID().uuidString)__"

        var captured = sentinel
        var mode: InputCaptureMode = .clipboardAll

        if !quietAuto {
            pb.clearContents()
            pb.setString(sentinel, forType: .string)
            postKeyCombo(virtualKey: 8, flags: .maskCommand) // Cmd + C
            try? await Task.sleep(for: .milliseconds(90))
            captured = pb.string(forType: .string) ?? sentinel
            mode = .clipboardSelection
        }

        if captured == sentinel || captured.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            pb.clearContents()
            pb.setString(sentinel, forType: .string)
            postKeyCombo(virtualKey: 0, flags: .maskCommand) // Cmd + A
            try? await Task.sleep(for: .milliseconds(quietAuto ? 45 : 70))
            postKeyCombo(virtualKey: 8, flags: .maskCommand) // Cmd + C
            try? await Task.sleep(for: .milliseconds(quietAuto ? 85 : 105))
            // 发送右方向键取消全选蓝色高亮，让光标回到句尾
            postKeyCombo(virtualKey: 124, flags: [])
            captured = pb.string(forType: .string) ?? sentinel
            mode = .clipboardAll
        }

        pb.clearContents()
        if let backup {
            pb.setString(backup, forType: .string)
        }

        guard captured != sentinel else { return nil }
        let trimmed = captured.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        // 自动停顿模式下忽略超长文本（防止焦点误在聊天记录列表时弹出）
        if quietAuto && trimmed.count > 260 { return nil }

        guard let extracted = extractActiveClause(from: captured, caretLocation: (captured as NSString).length) else {
            return nil
        }

        let anchorRect: NSRect
        if let preferred = preferredAnchor {
            anchorRect = preferred
        } else if let frontPid = NSWorkspace.shared.frontmostApplication?.processIdentifier,
                  let chatRect = readManualChatInputRect(for: frontPid) {
            anchorRect = chatRect
        } else if let (axEl, _) = readFocusedAXElement() {
            anchorRect = readInputBoxScreenRect(from: axEl, caretLocation: (captured as NSString).length)
        } else {
            let mouse = NSEvent.mouseLocation
            anchorRect = NSRect(x: mouse.x, y: mouse.y - 12, width: 280, height: 36)
        }

        let prefix = (captured as NSString).substring(to: extracted.range.location)
        return FocusedInputSnapshot(
            element: nil,
            fullText: captured,
            activeClause: extracted.clause,
            clauseRange: extracted.range,
            prefixBeforeClause: prefix,
            inputBoxRect: anchorRect,
            captureMode: mode
        )
    }

    func replaceActiveClause(in snapshot: FocusedInputSnapshot, with english: String) {
        let nsText = snapshot.fullText as NSString
        guard snapshot.clauseRange.location + snapshot.clauseRange.length <= nsText.length else { return }

        let updated = nsText.replacingCharacters(in: snapshot.clauseRange, with: english)

        if snapshot.captureMode == .axDirect, let el = snapshot.element {
            let status = AXUIElementSetAttributeValue(el, kAXValueAttribute as CFString, updated as CFTypeRef)
            if status == .success {
                var newRange = CFRange(location: snapshot.clauseRange.location + (english as NSString).length, length: 0)
                if let axRange = AXValueCreate(.cfRange, &newRange) {
                    AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, axRange)
                }
                lastObservedText = updated
                return
            }
        }

        let textToPaste = (snapshot.captureMode == .clipboardSelection) ? english : updated
        let pb = NSPasteboard.general
        let backup = pb.string(forType: .string)
        pb.clearContents()
        pb.setString(textToPaste, forType: .string)

        if snapshot.captureMode == .axDirect, let el = snapshot.element {
            var targetRange = CFRange(location: snapshot.clauseRange.location, length: snapshot.clauseRange.length)
            if let axRange = AXValueCreate(.cfRange, &targetRange) {
                AXUIElementSetAttributeValue(el, kAXSelectedTextRangeAttribute as CFString, axRange)
            }
            pb.clearContents()
            pb.setString(english, forType: .string)
        } else if snapshot.captureMode == .clipboardAll {
            postKeyCombo(virtualKey: 0, flags: .maskCommand)
        }

        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(55))
            self.postKeyCombo(virtualKey: 9, flags: .maskCommand)
            try? await Task.sleep(for: .milliseconds(180))
            NSPasteboard.general.clearContents()
            if let backup {
                NSPasteboard.general.setString(backup, forType: .string)
            }
        }
    }

    private func postKeyCombo(virtualKey: CGKeyCode, flags: CGEventFlags) {
        // 使用 privateState 避免物理按键残留修饰键（如刚松开的 Option）污染 Cmd+A / Cmd+C / Cmd+V
        let src = CGEventSource(stateID: .privateState)
        let down = CGEvent(keyboardEventSource: src, virtualKey: virtualKey, keyDown: true)
        down?.flags = flags
        let up = CGEvent(keyboardEventSource: src, virtualKey: virtualKey, keyDown: false)
        up?.flags = flags
        down?.post(tap: .cghidEventTap)
        up?.post(tap: .cghidEventTap)
    }

    private func readCaretLocation(from element: AXUIElement) -> Int? {
        var rangeRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, &rangeRef) == .success,
              let axValue = rangeRef else {
            return nil
        }
        var cfRange = CFRange(location: 0, length: 0)
        if AXValueGetValue(axValue as! AXValue, .cfRange, &cfRange) {
            return cfRange.location + cfRange.length
        }
        return nil
    }

    /// 返回整个输入框（或光标行）在 Cocoa 坐标系（左下角原点）下的精准矩形，确保气泡紧贴输入框上方或下方、绝不遮挡文字与 Dock。
    private func readInputBoxScreenRect(from element: AXUIElement, caretLocation: Int) -> NSRect {
        let primaryHeight = NSScreen.screens.first?.frame.height ?? (NSScreen.main?.frame.height ?? 900)

        var posRef: CFTypeRef?
        var sizeRef: CFTypeRef?
        var elementRect: NSRect?
        if AXUIElementCopyAttributeValue(element, kAXPositionAttribute as CFString, &posRef) == .success,
           AXUIElementCopyAttributeValue(element, kAXSizeAttribute as CFString, &sizeRef) == .success,
           let pVal = posRef, let sVal = sizeRef {
            var pos = CGPoint.zero
            var size = CGSize.zero
            if AXValueGetValue(pVal as! AXValue, .cgPoint, &pos),
               AXValueGetValue(sVal as! AXValue, .cgSize, &size),
               size.width > 20, size.height > 12 {
                let cocoaY = primaryHeight - pos.y - size.height
                elementRect = NSRect(x: pos.x, y: cocoaY, width: size.width, height: size.height)
            }
        }

        // 同时尝试读取光标 x 坐标，让气泡水平对齐到正在输入的区域
        var caretX: CGFloat?
        var caretRectCocoa: NSRect?
        var cfRange = CFRange(location: max(0, caretLocation - 1), length: 1)
        if let rangeVal = AXValueCreate(.cfRange, &cfRange) {
            var boundsRef: CFTypeRef?
            if AXUIElementCopyParameterizedAttributeValue(
                element,
                kAXBoundsForRangeParameterizedAttribute as CFString,
                rangeVal,
                &boundsRef
            ) == .success, let boundsVal = boundsRef {
                var rect = CGRect.zero
                if AXValueGetValue(boundsVal as! AXValue, .cgRect, &rect), rect.height > 0 {
                    caretX = rect.origin.x
                    caretRectCocoa = NSRect(
                        x: rect.origin.x,
                        y: primaryHeight - rect.origin.y - rect.height,
                        width: max(2, rect.width),
                        height: rect.height
                    )
                }
            }
        }

        // 如果输入框高度适中（如聊天框/搜索框 <= 240px），直接以整个输入框上下边界作为避让区，气泡贴在输入框正上方绝不挡字
        if let box = elementRect, box.height <= 240 {
            return NSRect(x: box.origin.x, y: box.origin.y, width: box.width, height: box.height)
        }
        // 如果是超大文本编辑器（如整页文档），以光标所在行作为避让区
        if let caret = caretRectCocoa {
            return caret
        }
        if let box = elementRect {
            let x = caretX ?? box.origin.x
            return NSRect(x: x, y: box.origin.y, width: box.width, height: min(box.height, 44))
        }

        let mouse = NSEvent.mouseLocation
        return NSRect(x: mouse.x, y: mouse.y - 16, width: 240, height: 32)
    }

    private func extractActiveClause(from text: String, caretLocation: Int) -> (clause: String, range: NSRange)? {
        let nsText = text as NSString
        guard nsText.length > 0 else { return nil }
        let safeCaret = min(max(0, caretLocation), nsText.length)

        let paraRange = nsText.paragraphRange(for: NSRange(location: max(0, safeCaret - 1), length: 0))
        let paragraph = nsText.substring(with: paraRange)

        if let regex = try? NSRegularExpression(pattern: "[\\\\u4e00-\\\\u9fff][\\\\u4e00-\\\\u9fff\\\\u3000-\\\\u303f\\\\uff00-\\\\uffef0-9a-zA-Z\\\\s,.!?;:'\\\"\\\\-—/()（）]*[\\\\u4e00-\\\\u9fff\\\\u3000-\\\\u303f\\\\uff00-\\\\uffef?!。！？]?|[\\\\u4e00-\\\\u9fff]") {
            let matches = regex.matches(in: paragraph, range: NSRange(location: 0, length: (paragraph as NSString).length))
            let relCaret = safeCaret - paraRange.location
            if let hit = matches.last(where: { $0.range.location <= relCaret }) ?? matches.last {
                let globalRange = NSRange(location: paraRange.location + hit.range.location, length: hit.range.length)
                return (nsText.substring(with: globalRange), globalRange)
            }
        }

        let trimmed = paragraph.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 4 else { return nil }
        return (trimmed, paraRange)
    }
}
`,
  },
  {
    filename: 'FloatingBubblePanel.swift',
    path: 'Sources/FloatingBubblePanel.swift',
    language: 'swift',
    description: 'Grammarly Desktop 风格悬浮角标 + 精致白色建议卡片：打字零遮挡、悬停/点击展开、单条完整展示绝不截断、翡翠绿一键替换、原生拖拽与 ✕/Esc 关闭。',
    content: `import Cocoa
import SwiftUI

struct BubbleCandidate: Identifiable, Decodable, Sendable {
    let id: UUID
    let english: String
    let styleLabel: String
    let nuance: String
    let whyPoints: [String]

    enum CodingKeys: String, CodingKey {
        case english, styleLabel, nuance, whyPoints
    }

    init(english: String, styleLabel: String, nuance: String, whyPoints: [String] = []) {
        self.id = UUID()
        self.english = english
        self.styleLabel = styleLabel
        self.nuance = nuance
        self.whyPoints = whyPoints
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.id = UUID()
        self.english = try container.decode(String.self, forKey: .english)
        self.styleLabel = try container.decodeIfPresent(String.self, forKey: .styleLabel) ?? "地道"
        self.nuance = try container.decodeIfPresent(String.self, forKey: .nuance) ?? ""
        self.whyPoints = try container.decodeIfPresent([String].self, forKey: .whyPoints) ?? []
    }
}

private enum PanelPresentationKind {
    case hidden
    case badgeManualTrigger
    case badgeLoading
    case badgeReady
    case card
    case error
}

private extension Color {
    static let grammarlyGreen = Color(red: 0.067, green: 0.651, blue: 0.514)       // #11A683
    static let grammarlyGreenHover = Color(red: 0.055, green: 0.557, blue: 0.439)  // #0E8E70
    static let grammarlyCoral = Color(red: 0.882, green: 0.286, blue: 0.259)       // #E14942
    static let cardSurface = Color(nsColor: NSColor(name: nil) { appearance in
        appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            ? NSColor(calibratedRed: 0.13, green: 0.14, blue: 0.16, alpha: 0.98)
            : NSColor(calibratedWhite: 1.0, alpha: 0.99)
    })
    static let subtleSurface = Color(nsColor: NSColor(name: nil) { appearance in
        appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
            ? NSColor(calibratedWhite: 1.0, alpha: 0.06)
            : NSColor(calibratedRed: 0.96, green: 0.97, blue: 0.98, alpha: 1.0)
    })
}

/// 永不抢夺原输入框焦点的悬浮面板
final class DraggableFloatingPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// 确保非激活态悬浮面板里第一次点击（采纳 / 切换风格 / 点 ✕ / 拖拽）立刻响应
final class FirstMouseHostingView<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

/// 原生 AppKit 拖拽区：悬停变抓手光标，按下直接调用系统 performDrag 丝滑拖动
final class DragHandleNSView: NSView {
    var onDragEnded: (@MainActor (NSPoint) -> Void)?

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { true }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: .openHand)
    }

    override func mouseDown(with event: NSEvent) {
        guard let window else { return }
        NSCursor.closedHand.push()
        window.performDrag(with: event)
        NSCursor.pop()
        onDragEnded?(window.frame.origin)
    }
}

private struct WindowDragArea: NSViewRepresentable {
    let onDragEnded: @MainActor (NSPoint) -> Void

    func makeNSView(context: Context) -> DragHandleNSView {
        let v = DragHandleNSView()
        v.onDragEnded = onDragEnded
        return v
    }

    func updateNSView(_ nsView: DragHandleNSView, context: Context) {
        nsView.onDragEnded = onDragEnded
    }
}

@MainActor
final class GrammarlyCardModel: ObservableObject {
    @Published var sourceText: String = ""
    @Published var candidates: [BubbleCandidate] = []
    @Published var selectedIndex: Int = 0
    @Published var isGrammar: Bool = false
    @Published var isRefiningWithAI: Bool = false
    @Published var uiInEnglish: Bool = false
    @Published var engineBadge: String = "极速保底"
    @Published var width: CGFloat = 416
    @Published var streamPhase: String = ""
    @Published var streamLog: String = ""
    @Published var isStreamingAI: Bool = false
    @Published var isThinkingAI: Bool = false
    @Published var isProcessExpanded: Bool = false

    var onSelectTab: (@MainActor (Int) -> Void)?
    var onAccept: (@MainActor (Int) -> Void)?
    var onClose: (@MainActor () -> Void)?
    var onDragEnded: (@MainActor (NSPoint) -> Void)?
    var onToggleProcess: (@MainActor () -> Void)?
}

@MainActor
final class FloatingBubbleController {
    static let shared = FloatingBubbleController()
    private var panel: DraggableFloatingPanel?
    private let cardModel = GrammarlyCardModel()
    private var cardHostingView: FirstMouseHostingView<GrammarlyPopoverCardView>?
    private var presentationKind: PanelPresentationKind = .hidden
    private var autoHideTask: Task<Void, Never>?
    private var userDraggedOrigin: NSPoint?

    var isVisible: Bool {
        (panel?.isVisible ?? false) && presentationKind != .hidden
    }

    var isManualTriggerVisible: Bool {
        isVisible && presentationKind == .badgeManualTrigger
    }

    var isReadyBadgeVisible: Bool {
        isVisible && presentationKind == .badgeReady
    }

    var isBusyOrReadyBadge: Bool {
        isVisible && (presentationKind == .badgeReady || presentationKind == .badgeLoading)
    }

    var isCardVisible: Bool {
        isVisible && presentationKind == .card
    }

    func containsScreenPoint(_ point: NSPoint) -> Bool {
        guard let panel, panel.isVisible else { return false }
        return panel.frame.contains(point)
    }

    private func ensurePanel() -> DraggableFloatingPanel {
        if let existing = panel {
            return existing
        }
        let p = DraggableFloatingPanel(
            contentRect: NSRect(x: 0, y: 0, width: 390, height: 180),
            styleMask: [.nonactivatingPanel, .borderless],
            backing: .buffered,
            defer: false
        )
        p.level = .statusBar
        p.isFloatingPanel = true
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.backgroundColor = .clear
        p.isOpaque = false
        p.hasShadow = true
        panel = p
        return p
    }

    private func screenContaining(_ rect: NSRect) -> NSScreen {
        let center = NSPoint(x: rect.midX, y: rect.midY)
        return NSScreen.screens.first(where: { $0.frame.contains(center) }) ?? NSScreen.main ?? NSScreen.screens[0]
    }

    /// Grammarly 风格迷你角标定位：高多行输入框（如微信）贴右上空隙避开底部发送键；普通输入框贴右下或右上方，绝不遮挡正文与 Dock
    private func positionCornerBadge(_ p: NSPanel, size: NSSize, near inputBox: NSRect) {
        let visible = screenContaining(inputBox).visibleFrame
        var x = inputBox.maxX - size.width - 12
        var y: CGFloat
        if inputBox.height >= 96 {
            y = inputBox.maxY - size.height - 10
        } else if inputBox.height >= 44 {
            y = inputBox.minY + 8
        } else {
            y = inputBox.maxY + 6
        }
        x = max(visible.minX + 12, min(visible.maxX - size.width - 12, x))
        y = max(visible.minY + 12, min(visible.maxY - size.height - 12, y))
        p.setContentSize(size)
        p.setFrameOrigin(NSPoint(x: x, y: y))
    }

    /// Grammarly 建议卡片定位：若已手动拖拽则保持位置不回弹；否则紧贴输入框正上方避开文字与 Dock
    private func positionCard(_ p: NSPanel, size: NSSize, near inputBox: NSRect) {
        let visible = screenContaining(inputBox).visibleFrame

        if let dragged = userDraggedOrigin {
            let clampedX = max(visible.minX + 12, min(visible.maxX - size.width - 12, dragged.x))
            let clampedY = max(visible.minY + 12, min(visible.maxY - size.height - 12, dragged.y))
            p.setContentSize(size)
            p.setFrameOrigin(NSPoint(x: clampedX, y: clampedY))
            return
        }

        let gap: CGFloat = 10
        let spaceAbove = visible.maxY - inputBox.maxY
        let spaceBelow = inputBox.minY - visible.minY

        let preferAbove = (inputBox.midY < visible.midY) || (spaceBelow < size.height + gap + 12)
        var y: CGFloat
        if preferAbove && spaceAbove >= size.height + gap {
            y = inputBox.maxY + gap
        } else if spaceBelow >= size.height + gap {
            y = inputBox.minY - size.height - gap
        } else {
            y = spaceAbove >= spaceBelow
                ? min(visible.maxY - size.height - 12, inputBox.maxY + gap)
                : max(visible.minY + 12, inputBox.minY - size.height - gap)
        }

        var x = inputBox.maxX - size.width
        if x < visible.minX + 14 {
            x = inputBox.origin.x
        }
        x = max(visible.minX + 14, min(visible.maxX - size.width - 14, x))
        y = max(visible.minY + 12, min(visible.maxY - size.height - 12, y))

        p.setContentSize(size)
        p.setFrameOrigin(NSPoint(x: x, y: y))
    }

    func showManualTriggerBadge(near inputBox: NSRect, onTrigger: @escaping @MainActor () -> Void) {
        autoHideTask?.cancel()
        presentationKind = .badgeManualTrigger
        let view = GrammarlyManualTriggerBadgeView(onTrigger: onTrigger)
        let hosting = FirstMouseHostingView(rootView: view)
        let fitting = hosting.fittingSize
        let size = NSSize(width: max(fitting.width, 58), height: max(fitting.height, 30))
        hosting.frame = NSRect(origin: .zero, size: size)

        let p = ensurePanel()
        p.contentView = hosting
        positionCornerBadge(p, size: size, near: inputBox)
        p.orderFrontRegardless()
    }

    func showLoadingBadge(near inputBox: NSRect, onClose: @escaping @MainActor () -> Void) {
        autoHideTask?.cancel()
        presentationKind = .badgeLoading
        let view = GrammarlyLoadingBadgeView(onClose: onClose)
        let hosting = FirstMouseHostingView(rootView: view)
        let size = NSSize(width: 34, height: 34)
        hosting.frame = NSRect(origin: .zero, size: size)

        let p = ensurePanel()
        p.contentView = hosting
        positionCornerBadge(p, size: size, near: inputBox)
        p.orderFrontRegardless()
    }

    func showReadyBadge(
        count: Int,
        isGrammar: Bool,
        isRefining: Bool,
        near inputBox: NSRect,
        onExpand: @escaping @MainActor () -> Void,
        onClose: @escaping @MainActor () -> Void
    ) {
        autoHideTask?.cancel()
        presentationKind = .badgeReady
        let view = GrammarlyReadyBadgeView(
            count: count,
            isGrammar: isGrammar,
            isRefining: isRefining,
            onExpand: onExpand,
            onClose: onClose
        )
        let hosting = FirstMouseHostingView(rootView: view)
        let fitting = hosting.fittingSize
        let size = NSSize(width: max(fitting.width, 62), height: max(fitting.height, 32))
        hosting.frame = NSRect(origin: .zero, size: size)

        let p = ensurePanel()
        p.contentView = hosting
        positionCornerBadge(p, size: size, near: inputBox)
        p.orderFrontRegardless()
    }

    func showCompactError(
        text: String,
        near inputBox: NSRect,
        onClose: @escaping @MainActor () -> Void
    ) {
        showCompactStatus(text: text, isSuccess: false, duration: 3.5, near: inputBox, onClose: onClose)
    }

    func showCompactSuccess(
        text: String,
        near inputBox: NSRect,
        onClose: @escaping @MainActor () -> Void
    ) {
        showCompactStatus(text: text, isSuccess: true, duration: 2.0, near: inputBox, onClose: onClose)
    }

    private func showCompactStatus(
        text: String,
        isSuccess: Bool,
        duration: Double,
        near inputBox: NSRect,
        onClose: @escaping @MainActor () -> Void
    ) {
        autoHideTask?.cancel()
        presentationKind = .error
        let view = GrammarlyErrorPillView(
            text: text,
            isSuccess: isSuccess,
            onClose: onClose,
            onDragEnded: { [weak self] origin in self?.userDraggedOrigin = origin }
        )
        let hosting = FirstMouseHostingView(rootView: view)
        let fitting = hosting.fittingSize
        let size = NSSize(width: min(max(fitting.width, 190), 390), height: max(fitting.height, 36))
        hosting.frame = NSRect(origin: .zero, size: size)

        let p = ensurePanel()
        p.contentView = hosting
        positionCard(p, size: size, near: inputBox)
        p.orderFrontRegardless()

        autoHideTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(duration))
            self?.hide()
        }
    }

    private func adjustCardHeightInPlace() {
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(20))
            guard let self, self.presentationKind == .card, let p = self.panel, let hosting = self.cardHostingView else { return }
            hosting.invalidateIntrinsicContentSize()
            hosting.layoutSubtreeIfNeeded()
            let newHeight = max(hosting.fittingSize.height, 156)
            let oldFrame = p.frame
            if abs(newHeight - oldFrame.height) > 2 {
                let visible = self.screenContaining(oldFrame).visibleFrame
                var newOriginY = oldFrame.origin.y
                if newOriginY + newHeight > visible.maxY - 12 {
                    newOriginY = visible.maxY - newHeight - 12
                }
                newOriginY = max(visible.minY + 12, newOriginY)
                p.setFrame(NSRect(x: oldFrame.origin.x, y: newOriginY, width: oldFrame.width, height: newHeight), display: true)
            }
        }
    }

    func updateSelection(_ index: Int) {
        guard index >= 0, index < cardModel.candidates.count else { return }
        cardModel.selectedIndex = index
        adjustCardHeightInPlace()
    }

    /// 实时刷新卡片内「AI 生成/思考过程」折叠栏内容（流式输出时不会重置窗口位置）
    func updateStreamProgress(phase: String, log: String, isStreaming: Bool, isThinking: Bool) {
        let wasEmpty = cardModel.streamPhase.isEmpty && cardModel.streamLog.isEmpty
        cardModel.streamPhase = phase
        if !log.isEmpty {
            cardModel.streamLog = log
        }
        cardModel.isStreamingAI = isStreaming
        cardModel.isThinkingAI = isThinking
        if wasEmpty && (!phase.isEmpty || !log.isEmpty) && presentationKind == .card {
            adjustCardHeightInPlace()
        }
    }

    func resetStreamProgress() {
        cardModel.streamPhase = ""
        cardModel.streamLog = ""
        cardModel.isStreamingAI = false
        cardModel.isThinkingAI = false
    }

    /// 并行大模型阶段性返回后（先出「地道口语」，再补充优化「简洁直接」与「职场专业」），原地平滑升级卡片而不打断用户当前选中项
    func upgradeWithAI(
        candidates: [BubbleCandidate],
        isGrammar: Bool,
        isRefining: Bool = false,
        engineBadge: String,
        keepSelection: Bool = false,
        near inputBox: NSRect,
        onExpand: @escaping @MainActor () -> Void,
        onClose: @escaping @MainActor () -> Void
    ) {
        if presentationKind == .card {
            cardModel.candidates = candidates
            if keepSelection {
                cardModel.selectedIndex = min(cardModel.selectedIndex, max(0, candidates.count - 1))
            } else {
                cardModel.selectedIndex = 0
            }
            cardModel.isGrammar = isGrammar
            cardModel.isRefiningWithAI = isRefining
            cardModel.engineBadge = engineBadge
            adjustCardHeightInPlace()
        } else if presentationKind == .badgeReady || presentationKind == .badgeLoading {
            showReadyBadge(
                count: candidates.count,
                isGrammar: isGrammar,
                isRefining: isRefining,
                near: inputBox,
                onExpand: onExpand,
                onClose: onClose
            )
        }
    }

    func markRefineFinished(engineBadge: String, finalPhase: String? = nil) {
        cardModel.isRefiningWithAI = false
        cardModel.isStreamingAI = false
        cardModel.isThinkingAI = false
        cardModel.engineBadge = engineBadge
        if let finalPhase {
            cardModel.streamPhase = finalPhase
        }
    }

    func showCard(
        sourceText: String,
        candidates: [BubbleCandidate],
        selectedIndex: Int,
        isGrammar: Bool,
        isRefining: Bool,
        engineBadge: String,
        uiInEnglish: Bool = false,
        near inputBox: NSRect,
        onSelectTab: @escaping @MainActor (Int) -> Void,
        onAccept: @escaping @MainActor (Int) -> Void,
        onClose: @escaping @MainActor () -> Void
    ) {
        autoHideTask?.cancel()
        presentationKind = .card

        let maxChars = candidates.map { $0.english.count }.max() ?? 30
        let targetWidth: CGFloat = maxChars > 85 ? 436 : 416

        cardModel.sourceText = sourceText
        cardModel.candidates = candidates
        cardModel.selectedIndex = selectedIndex
        cardModel.isGrammar = isGrammar
        cardModel.isRefiningWithAI = isRefining
        cardModel.uiInEnglish = uiInEnglish
        cardModel.engineBadge = engineBadge
        cardModel.width = targetWidth
        cardModel.onSelectTab = onSelectTab
        cardModel.onAccept = onAccept
        cardModel.onClose = onClose
        cardModel.onDragEnded = { [weak self] origin in
            self?.userDraggedOrigin = origin
        }
        cardModel.onToggleProcess = { [weak self] in
            guard let self else { return }
            self.cardModel.isProcessExpanded.toggle()
            self.adjustCardHeightInPlace()
        }

        let hosting = FirstMouseHostingView(rootView: GrammarlyPopoverCardView(model: cardModel))
        cardHostingView = hosting
        hosting.layoutSubtreeIfNeeded()
        let fitting = hosting.fittingSize
        let size = NSSize(width: targetWidth, height: max(fitting.height, 156))
        hosting.frame = NSRect(origin: .zero, size: size)

        let p = ensurePanel()
        p.contentView = hosting
        positionCard(p, size: size, near: inputBox)
        p.orderFrontRegardless()
    }

    func hide() {
        autoHideTask?.cancel()
        presentationKind = .hidden
        userDraggedOrigin = nil
        panel?.orderOut(nil)
    }
}

/// 微信 / 飞书 / 钉钉专用角落常驻角标：打完字点一下（或按 ⌥Space）立刻翻译/纠错，不抢焦点
struct GrammarlyManualTriggerBadgeView: View {
    let onTrigger: () -> Void
    @State private var isHovering = false

    var body: some View {
        Button(action: onTrigger) {
            HStack(spacing: 5) {
                ZStack {
                    Circle()
                        .fill(Color.grammarlyGreen)
                        .frame(width: 18, height: 18)
                    Image(systemName: "sparkles")
                        .font(.system(size: 9.5, weight: .bold))
                        .foregroundColor(.white)
                }
                Text("译")
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundColor(isHovering ? .grammarlyGreen : .primary)
            }
            .padding(.leading, 5)
            .padding(.trailing, 9)
            .padding(.vertical, 5)
            .background(
                Capsule()
                    .fill(Color.cardSurface)
                    .overlay(
                        Capsule()
                            .stroke(isHovering ? Color.grammarlyGreen.opacity(0.75) : Color.primary.opacity(0.14), lineWidth: 1)
                    )
            )
        }
        .buttonStyle(.plain)
        .onHover { hovering in isHovering = hovering }
        .help("点击翻译/检查当前输入框内容（快捷键 ⌥Space）")
    }
}

/// 阶段 1A：极简圆形加载角标（34×34），静默待在输入框角落，绝不打扰打字
struct GrammarlyLoadingBadgeView: View {
    let onClose: () -> Void
    @State private var pulse = false

    var body: some View {
        Button(action: onClose) {
            ZStack {
                Circle()
                    .fill(Color.cardSurface)
                    .overlay(
                        Circle().stroke(Color.grammarlyGreen.opacity(0.45), lineWidth: 1.5)
                    )
                Circle()
                    .fill(Color.grammarlyGreen)
                    .frame(width: 9, height: 9)
                    .scaleEffect(pulse ? 1.15 : 0.72)
                    .opacity(pulse ? 1.0 : 0.55)
            }
            .frame(width: 30, height: 30)
            .padding(2)
        }
        .buttonStyle(.plain)
        .help("LingoKey 正在生成地道英文（点击或 Esc 取消）")
        .onAppear {
            withAnimation(.easeInOut(duration: 0.75).repeatForever(autoreverses: true)) {
                pulse = true
            }
        }
    }
}

/// 阶段 1B：Grammarly 标志性迷你悬浮角标（绿标/红标 + 建议数），悬停 0.18s 或点击即展开精致卡片
struct GrammarlyReadyBadgeView: View {
    let count: Int
    let isGrammar: Bool
    let isRefining: Bool
    let onExpand: () -> Void
    let onClose: () -> Void

    @State private var isHovering = false
    @State private var hoverTask: Task<Void, Never>?

    private var accentColor: Color {
        isGrammar ? .grammarlyCoral : .grammarlyGreen
    }

    var body: some View {
        Button(action: {
            hoverTask?.cancel()
            onExpand()
        }) {
            HStack(spacing: 6) {
                ZStack {
                    Circle()
                        .fill(accentColor)
                        .frame(width: 20, height: 20)
                    Image(systemName: isGrammar ? "wand.and.stars" : "sparkles")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(.white)
                }
                Text(isRefining ? "\\(count)+" : "\\(count)")
                    .font(.system(size: 12, weight: .bold, design: .rounded))
                    .foregroundColor(accentColor)
            }
            .padding(.leading, 5)
            .padding(.trailing, 10)
            .padding(.vertical, 5)
            .background(
                Capsule()
                    .fill(Color.cardSurface)
                    .overlay(
                        Capsule()
                            .stroke(isHovering ? accentColor.opacity(0.65) : Color.primary.opacity(0.12), lineWidth: 1)
                    )
            )
        }
        .buttonStyle(.plain)
        .onHover { hovering in
            isHovering = hovering
            hoverTask?.cancel()
            if hovering {
                hoverTask = Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(180))
                    guard !Task.isCancelled else { return }
                    onExpand()
                }
            }
        }
        .onDisappear { hoverTask?.cancel() }
        .help(isRefining ? "已有极速直译（AI 正在后台润色），悬停或点击展开" : "悬停或点击展开英文建议（Esc 关闭）")
    }
}

/// 极简状态提示条（支持错误红标 / 通过绿标，带 ✕ 关闭与拖拽）
struct GrammarlyErrorPillView: View {
    let text: String
    var isSuccess: Bool = false
    let onClose: () -> Void
    let onDragEnded: @MainActor (NSPoint) -> Void

    private var tint: Color { isSuccess ? .grammarlyGreen : .grammarlyCoral }

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 7) {
                Image(systemName: isSuccess ? "checkmark.circle.fill" : "exclamationmark.circle.fill")
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundColor(tint)
                Text(text)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundColor(tint)
                    .lineLimit(1)
            }
            .overlay(WindowDragArea(onDragEnded: onDragEnded))

            Button(action: onClose) {
                Image(systemName: "xmark")
                    .font(.system(size: 9.5, weight: .bold))
                    .foregroundColor(.secondary)
                    .frame(width: 20, height: 20)
                    .background(Circle().fill(Color.primary.opacity(0.06)))
            }
            .buttonStyle(.plain)
            .help("关闭 (Esc)")
        }
        .padding(.leading, 12)
        .padding(.trailing, 8)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 11)
                .fill(Color.cardSurface)
                .overlay(
                    RoundedRectangle(cornerRadius: 11)
                        .stroke(tint.opacity(0.35), lineWidth: 1)
                )
        )
    }
}

/// 阶段 2：Grammarly Desktop 风格精致白色建议卡片
struct GrammarlyPopoverCardView: View {
    @ObservedObject var model: GrammarlyCardModel
    @State private var isHoveringAccept = false
    @State private var isHoveringClose = false
    @State private var copiedJustNow = false

    private var accentColor: Color {
        model.isGrammar ? .grammarlyCoral : .grammarlyGreen
    }

    private var currentCandidate: BubbleCandidate? {
        guard !model.candidates.isEmpty else { return nil }
        let idx = min(max(0, model.selectedIndex), model.candidates.count - 1)
        return model.candidates[idx]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // 顶部拖拽栏 + 引擎状态标签 + 独立 ✕ 关闭按钮
            HStack(spacing: 8) {
                HStack(spacing: 7) {
                    Circle()
                        .fill(accentColor)
                        .frame(width: 8, height: 8)
                    Text(model.uiInEnglish
                         ? (model.isGrammar ? "Chinese Polish" : "Natural Chinese")
                         : (model.isGrammar ? "语法与地道润色" : "地道英文建议"))
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(.primary)
                    if !model.engineBadge.isEmpty {
                        Text(model.engineBadge)
                            .font(.system(size: 10, weight: .medium))
                            .foregroundColor(model.isRefiningWithAI ? .grammarlyGreen : .secondary)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(
                                RoundedRectangle(cornerRadius: 4)
                                    .fill(model.isRefiningWithAI ? Color.grammarlyGreen.opacity(0.12) : Color.subtleSurface)
                            )
                            .lineLimit(1)
                    }
                    Spacer(minLength: 6)
                    Image(systemName: "line.3.horizontal")
                        .font(.system(size: 10, weight: .medium))
                        .foregroundColor(.secondary.opacity(0.45))
                }
                .padding(.vertical, 10)
                .contentShape(Rectangle())
                .overlay(
                    WindowDragArea(onDragEnded: { origin in
                        model.onDragEnded?(origin)
                    })
                )

                Button(action: { model.onClose?() }) {
                    Image(systemName: "xmark")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(isHoveringClose ? .primary : .secondary)
                        .frame(width: 22, height: 22)
                        .background(
                            Circle()
                                .fill(isHoveringClose ? Color.primary.opacity(0.10) : Color.clear)
                        )
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .onHover { hovering in isHoveringClose = hovering }
                .help("关闭 (Esc)")
            }
            .padding(.leading, 14)
            .padding(.trailing, 10)

            Divider().opacity(0.45)

            // 风格切换标签条（默认第1个「简洁直接」，第2个「地道口语」优先流式生成，第3个「职场专业」后台补充）
            if model.candidates.count > 1 || (!model.isGrammar && model.isRefiningWithAI) {
                HStack(spacing: 6) {
                    ForEach(Array(model.candidates.enumerated()), id: \\.element.id) { index, item in
                        let active = index == model.selectedIndex
                        Button(action: { model.onSelectTab?(index) }) {
                            HStack(spacing: 4) {
                                Text("⌥\\(index + 1)")
                                    .font(.system(size: 10, weight: .semibold, design: .monospaced))
                                    .foregroundColor(active ? .grammarlyGreen : .secondary.opacity(0.75))
                                Text(item.styleLabel)
                                    .font(.system(size: 11.5, weight: active ? .semibold : .medium))
                                    .foregroundColor(active ? .grammarlyGreen : .secondary)
                                    .lineLimit(1)
                            }
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(
                                RoundedRectangle(cornerRadius: 7)
                                    .fill(active ? Color.grammarlyGreen.opacity(0.11) : Color.subtleSurface)
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 7)
                                            .stroke(active ? Color.grammarlyGreen.opacity(0.35) : Color.clear, lineWidth: 0.8)
                                    )
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    if !model.isGrammar && model.isRefiningWithAI {
                        if model.candidates.count == 1 {
                            let firstLabel = model.candidates.first?.styleLabel ?? ""
                            let hasColloquial = firstLabel == "地道口语" || firstLabel == "Colloquial"
                            let ghostLabel = model.uiInEnglish
                                ? (hasColloquial ? "Direct/Formal…" : "Colloquial…")
                                : (hasColloquial ? "简洁/职场…" : "地道口语…")
                            HStack(spacing: 4) {
                                ProgressView().controlSize(.mini).scaleEffect(0.62)
                                Text(ghostLabel)
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundColor(.secondary)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 5)
                            .background(RoundedRectangle(cornerRadius: 7).fill(Color.subtleSurface))
                        } else if model.candidates.count == 2 {
                            HStack(spacing: 4) {
                                ProgressView().controlSize(.mini).scaleEffect(0.62)
                                Text(model.uiInEnglish ? "Formal…" : "职场专业…")
                                    .font(.system(size: 11, weight: .medium))
                                    .foregroundColor(.secondary)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 5)
                            .background(RoundedRectangle(cornerRadius: 7).fill(Color.subtleSurface))
                        }
                    }

                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 14)
                .padding(.top, 10)
            }

            // 核心建议主体：原句对照 + 完整英文推荐 + 「为什么这么改」学习要点
            if let item = currentCandidate {
                let actuallyChanged = model.sourceText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                    != item.english.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                let learnBullets: [String] = !item.whyPoints.isEmpty
                    ? item.whyPoints
                    : (item.nuance.isEmpty ? [] : [item.nuance])

                VStack(alignment: .leading, spacing: 9) {
                    if !model.sourceText.isEmpty && (!model.isGrammar || actuallyChanged) {
                        Text(model.sourceText)
                            .font(.system(size: 12))
                            .foregroundColor(.secondary)
                            .strikethrough(model.isGrammar && actuallyChanged, color: .grammarlyCoral.opacity(0.75))
                            .lineLimit(2)
                    }

                    HStack(alignment: .top, spacing: 0) {
                        RoundedRectangle(cornerRadius: 2)
                            .fill(Color.grammarlyGreen)
                            .frame(width: 3)

                        Text(item.english)
                            .font(.system(size: 14, weight: .medium))
                            .foregroundColor(.primary)
                            .fixedSize(horizontal: false, vertical: true)
                            .multilineTextAlignment(.leading)
                            .padding(.leading, 10)
                            .padding(.vertical, 2)
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 9)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(
                        RoundedRectangle(cornerRadius: 8)
                            .fill(Color.grammarlyGreen.opacity(0.07))
                    )

                    if !learnBullets.isEmpty {
                        VStack(alignment: .leading, spacing: 4.5) {
                            HStack(spacing: 4.5) {
                                Image(systemName: "lightbulb.fill")
                                    .font(.system(size: 10))
                                    .foregroundColor(.orange)
                                Text(model.uiInEnglish
                                     ? (model.isGrammar ? "Why this fix" : "Key takeaway")
                                     : (model.isGrammar ? "为什么这么改" : "地道表达要点"))
                                    .font(.system(size: 11, weight: .semibold))
                                    .foregroundColor(.secondary)
                            }
                            ForEach(Array(learnBullets.prefix(2).enumerated()), id: \\.offset) { _, point in
                                HStack(alignment: .top, spacing: 5) {
                                    Text("•")
                                        .font(.system(size: 11.5, weight: .bold))
                                        .foregroundColor(.grammarlyGreen)
                                    Text(point)
                                        .font(.system(size: 11.5))
                                        .foregroundColor(.primary.opacity(0.82))
                                        .fixedSize(horizontal: false, vertical: true)
                                }
                            }
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7.5)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            RoundedRectangle(cornerRadius: 7)
                                .fill(Color.subtleSurface)
                        )
                    }

                    // 可折叠「AI 思考 / 生成过程」状态条：一眼判断 AI 是否在思考或卡住，点开可实时查看思考流
                    if !model.streamPhase.isEmpty || !model.streamLog.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Button(action: { model.onToggleProcess?() }) {
                                HStack(spacing: 6) {
                                    if model.isStreamingAI {
                                        ProgressView()
                                            .controlSize(.mini)
                                            .scaleEffect(0.65)
                                    } else if model.streamPhase.contains("暂不可用") || model.streamPhase.contains("跳过") || model.streamPhase.contains("unavailable") || model.streamPhase.contains("skipped") {
                                        Image(systemName: "exclamationmark.triangle.fill")
                                            .font(.system(size: 10))
                                            .foregroundColor(.orange)
                                    } else {
                                        Image(systemName: "checkmark.circle.fill")
                                            .font(.system(size: 10))
                                            .foregroundColor(.grammarlyGreen)
                                    }
                                    Text(model.streamPhase.isEmpty ? (model.uiInEnglish ? "AI Process" : "AI 生成过程") : model.streamPhase)
                                        .font(.system(size: 11, weight: .medium))
                                        .foregroundColor(model.isThinkingAI ? .orange : .secondary)
                                        .lineLimit(1)
                                    Spacer(minLength: 4)
                                    HStack(spacing: 3) {
                                        Text(model.uiInEnglish
                                             ? (model.isProcessExpanded ? "Hide" : "Details")
                                             : (model.isProcessExpanded ? "收起过程" : "查看过程"))
                                            .font(.system(size: 10.5))
                                        Image(systemName: model.isProcessExpanded ? "chevron.up" : "chevron.down")
                                            .font(.system(size: 9, weight: .semibold))
                                    }
                                    .foregroundColor(.secondary.opacity(0.85))
                                }
                                .padding(.horizontal, 9)
                                .padding(.vertical, 5.5)
                                .background(
                                    RoundedRectangle(cornerRadius: 6)
                                        .fill(model.isThinkingAI ? Color.orange.opacity(0.08) : Color.subtleSurface)
                                )
                            }
                            .buttonStyle(.plain)

                            if model.isProcessExpanded {
                                ScrollView {
                                    Text(model.streamLog.isEmpty ? "正在等待模型首字响应…" : String(model.streamLog.suffix(1200)))
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundColor(.secondary)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .fixedSize(horizontal: false, vertical: true)
                                        .padding(8)
                                }
                                .frame(maxHeight: 92)
                                .background(
                                    RoundedRectangle(cornerRadius: 6)
                                        .fill(Color.primary.opacity(0.04))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 6)
                                                .stroke(Color.primary.opacity(0.08), lineWidth: 0.6)
                                        )
                                )
                            }
                        }
                    }
                }
                .padding(.horizontal, 14)
                .padding(.top, 10)
                .padding(.bottom, 12)
            }

            Divider().opacity(0.45)

            // Grammarly 经典底部操作栏：翡翠绿主按钮「采纳替换 / Accept」+「忽略 / Dismiss」+ 快捷复制
            HStack(spacing: 8) {
                Button(action: { model.onAccept?(model.selectedIndex) }) {
                    HStack(spacing: 6) {
                        Text(model.uiInEnglish ? "Accept" : "采纳替换")
                            .font(.system(size: 12.5, weight: .semibold))
                        Text("Tab")
                            .font(.system(size: 10, weight: .medium, design: .monospaced))
                            .padding(.horizontal, 5)
                            .padding(.vertical, 1.5)
                            .background(RoundedRectangle(cornerRadius: 4).fill(Color.white.opacity(0.22)))
                    }
                    .foregroundColor(.white)
                    .padding(.horizontal, 13)
                    .padding(.vertical, 6.5)
                    .background(
                        RoundedRectangle(cornerRadius: 7)
                            .fill(isHoveringAccept ? Color.grammarlyGreenHover : Color.grammarlyGreen)
                    )
                }
                .buttonStyle(.plain)
                .onHover { hovering in isHoveringAccept = hovering }

                Button(action: { model.onClose?() }) {
                    Text(model.uiInEnglish ? "Dismiss" : "忽略")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundColor(.secondary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6.5)
                        .background(
                            RoundedRectangle(cornerRadius: 7)
                                .fill(Color.subtleSurface)
                        )
                }
                .buttonStyle(.plain)
                .help(model.uiInEnglish ? "Dismiss (Esc)" : "忽略并关闭 (Esc)")

                Spacer()

                if let item = currentCandidate {
                    Button(action: {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(item.english, forType: .string)
                        copiedJustNow = true
                        Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(1200))
                            copiedJustNow = false
                        }
                    }) {
                        HStack(spacing: 4) {
                            Image(systemName: copiedJustNow ? "checkmark" : "doc.on.doc")
                                .font(.system(size: 11, weight: .medium))
                            if copiedJustNow {
                                Text(model.uiInEnglish ? "Copied" : "已复制")
                                    .font(.system(size: 11, weight: .medium))
                            }
                        }
                        .foregroundColor(copiedJustNow ? .grammarlyGreen : .secondary)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 5)
                        .background(RoundedRectangle(cornerRadius: 6).fill(Color.subtleSurface))
                    }
                    .buttonStyle(.plain)
                    .help(model.uiInEnglish ? "Copy suggestion" : "复制此句建议")
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
        }
        .frame(width: model.width)
        .background(
            RoundedRectangle(cornerRadius: 12)
                .fill(Color.cardSurface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.primary.opacity(0.11), lineWidth: 0.8)
        )
    }
}
`,
  },
  {
    filename: 'FastBaselineEngine.swift',
    path: 'Sources/FastBaselineEngine.swift',
    language: 'swift',
    description: '极速保底引擎：中文并发竞速机器翻译（有道/MyMemory/Google，~120ms 秒出），英文调用 macOS 原生 NSSpellChecker + 本地常见中式英语规则 0ms 离线初检。',
    content: `import Cocoa
import Foundation

final class FastBaselineEngine: @unchecked Sendable {
    private let cacheLock = NSLock()
    private var cache: [String: String] = [:]
    private var grammarCache: [String: [BubbleCandidate]] = [:]

    private static let fastSession: URLSession = {
        let cfg = URLSessionConfiguration.default
        cfg.httpMaximumConnectionsPerHost = 6
        cfg.waitsForConnectivity = false
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.timeoutIntervalForRequest = 2.6
        return URLSession(configuration: cfg)
    }()

    /// 启动时后台预热有道移动翻译 TLS 长连接，让首次中译英也能 ~150ms 秒出
    func prewarm() async {
        guard let url = URL(string: "https://m.youdao.com/translate") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "HEAD"
        req.timeoutInterval = 2.0
        _ = try? await Self.fastSession.data(for: req)
    }

    private func getCached(_ key: String) -> String? {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        return cache[key]
    }

    private func setCached(_ key: String, value: String) {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        if cache.count > 120 { cache.removeAll() }
        cache[key] = value
    }

    private func getCachedGrammar(_ key: String) -> [BubbleCandidate]? {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        return grammarCache[key]
    }

    private func setCachedGrammar(_ key: String, value: [BubbleCandidate]) {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        if grammarCache.count > 100 { grammarCache.removeAll() }
        grammarCache[key] = value
    }

    /// 极速英文保底纠错：0ms 本地常见中式英语规则 + macOS 拼写检查 + ~200ms LanguageTool 工业级英语语法引擎；若无真实错误返回空数组，绝不假弹窗
    func checkEnglishBaseline(_ text: String) async -> [BubbleCandidate] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 4 else { return [] }
        if let hit = getCachedGrammar(trimmed) { return hit }

        let local = await runLocalEnglishRules(trimmed)
        var fixed = local.fixed
        var reasons = local.reasons

        // 若本地规则尚未检出或仍有进阶语法问题，并发借助 LanguageTool 轻量语法接口（~200ms）抓取真实语法错误
        if let lt = await Self.fetchLanguageToolFix(fixed) {
            fixed = lt.fixed
            reasons.append(contentsOf: lt.reasons)
        }

        let changed = fixed.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != trimmed.lowercased()
        guard changed else {
            setCachedGrammar(trimmed, value: [])
            return []
        }

        let dedupReasons = Array(NSOrderedSet(array: reasons).compactMap { $0 as? String }.prefix(2))
        let result = [
            BubbleCandidate(
                english: fixed,
                styleLabel: "极速初检",
                nuance: dedupReasons.first ?? "已修正拼写或常见语法错误",
                whyPoints: dedupReasons.isEmpty ? ["修正了基础拼写或中式语法搭配"] : dedupReasons
            )
        ]
        setCachedGrammar(trimmed, value: result)
        return result
    }

    @MainActor
    private func runLocalEnglishRules(_ text: String) -> (fixed: String, reasons: [String]) {
        var fixed = text
        var reasons: [String] = []

        // 1. 高频中式英语与实用语法规则（附带清晰学习原因）
        let rules: [(pattern: String, replacement: String, note: String)] = [
            ("\\\\bnow\\\\s+still\\\\s+(so\\\\s+many|many|a\\\\s+lot\\\\s+of)\\\\b", "there are still $1", "now still → there are still：表达\\"现在还有很多\\"用 There be 句型，不逐字直译 now still"),
            ("\\\\bnow\\\\s+still\\\\s+have\\\\b", "still have", "now still have → still have：still 已包含\\"至今仍\\"之意，不与 now 叠加"),
            ("\\\\bthe\\\\s+one\\\\s+in\\\\s+(?:the\\\\s+)?internet\\\\s+versions\\\\b", "the online versions", "the one in internet versions → the online versions：\\"网上的版本\\"直接用 online versions，去掉多余的 the one in"),
            ("\\\\bin\\\\s+(?:the\\\\s+)?internet\\\\b", "online", "in internet → online：表示\\"在网上\\"直接用 online，不说 in internet"),
            ("\\\\bthere\\\\s+have\\\\b", "there are", "there have → there are：英文表达\\"有/存在\\"用 There be，不能用 there have"),
            ("\\\\bvery\\\\s+like\\\\b", "really like", "very like → really like：very 不能直接修饰动词 like，需用 really"),
            ("\\\\bdiscuss\\\\s+about\\\\b", "discuss", "discuss about → discuss：discuss 是及物动词，直接接宾语不加 about"),
            ("\\\\breturn\\\\s+back\\\\b", "return", "return back → return：return 本身已含\\"回来\\"，不加 back"),
            ("\\\\bmore\\\\s+detail\\\\b", "in more detail", "more detail → in more detail：作状语修饰动作时需补介词 in"),
            ("\\\\bif\\\\s+have\\\\b", "if you have", "if have → if you have：英文条件从句不能省略主语 you"),
            ("\\\\balready\\\\s+send\\\\b", "already sent", "already send → already sent：已完成动作需用过去式/过去分词 sent"),
            ("\\\\blook\\\\s+forward\\\\s+to\\\\s+hear\\\\b", "look forward to hearing", "to hear → to hearing：look forward to 的 to 是介词，后接动词 -ing"),
            ("\\\\bcan\\\\s+not\\\\b", "cannot", "can not → cannot：表示\\"不能\\"习惯连写为 cannot"),
            ("\\\\bin\\\\s+yesterday\\\\b", "yesterday", "in yesterday → yesterday：yesterday 前不加介词 in"),
            ("\\\\bopen\\\\s+the\\\\s+light\\\\b", "turn on the light", "open the light → turn on the light：开关电器用 turn on/off，不用 open"),
            ("\\\\bhow\\\\s+to\\\\s+say\\\\b", "how do you say", "how to say → how do you say：独立问句需补全助动词 do 和主语"),
            ("\\\\baccording\\\\s+to\\\\s+my\\\\s+opinion\\\\b", "in my opinion", "according to my opinion → in my opinion：\\"在我看来\\"固定用 in my opinion"),
            ("\\\\bdo\\\\s+a\\\\s+decision\\\\b", "make a decision", "do a decision → make a decision：\\"做决定\\"固定搭配动词 make")
        ]
        for rule in rules {
            if let regex = try? NSRegularExpression(pattern: rule.pattern, options: [.caseInsensitive]) {
                let ns = fixed as NSString
                let range = NSRange(location: 0, length: ns.length)
                if regex.firstMatch(in: fixed, range: range) != nil {
                    fixed = regex.stringByReplacingMatches(in: fixed, range: range, withTemplate: rule.replacement)
                    reasons.append(rule.note)
                }
            }
        }

        // 2. macOS 原生 NSSpellChecker 拼写检查
        let checker = NSSpellChecker.shared
        var offset = 0
        var spellFixes = 0
        while spellFixes < 4 {
            let ns = fixed as NSString
            guard offset < ns.length else { break }
            let bad = checker.checkSpelling(of: fixed, startingAt: offset, language: "en", wrap: false, inSpellDocumentWithTag: 0, wordCount: nil)
            if bad.location == NSNotFound || bad.length == 0 { break }
            let badWord = ns.substring(with: bad)
            if let guess = checker.guesses(forWordRange: bad, in: fixed, language: "en", inSpellDocumentWithTag: 0)?.first {
                fixed = ns.replacingCharacters(in: bad, with: guess)
                reasons.append("\\(badWord) → \\(guess)：修正英文单词拼写")
                offset = bad.location + (guess as NSString).length
                spellFixes += 1
            } else {
                offset = bad.location + bad.length
            }
        }

        return (fixed, reasons)
    }

    /// LanguageTool 开源英语语法引擎（~200ms），弥补系统拼写检查抓不到主谓一致/冠词/介词/时态错误的短板
    private static func fetchLanguageToolFix(_ text: String) async -> (fixed: String, reasons: [String])? {
        guard let url = URL(string: "https://api.languagetool.org/v2/check") else { return nil }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 1.4
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&+=?")
        let encoded = text.addingPercentEncoding(withAllowedCharacters: allowed) ?? text
        req.httpBody = "text=\\(encoded)&language=en-US&disabledRules=WHITESPACE_RULE,UPPERCASE_SENTENCE_START".data(using: .utf8)

        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            return nil
        }

        struct LTResp: Decodable {
            struct Match: Decodable {
                struct Repl: Decodable { let value: String }
                struct Rule: Decodable {
                    struct Cat: Decodable { let id: String? }
                    let id: String?
                    let category: Cat?
                }
                let offset: Int
                let length: Int
                let shortMessage: String?
                let message: String?
                let replacements: [Repl]?
                let rule: Rule?
            }
            let matches: [Match]?
        }

        guard let decoded = try? JSONDecoder().decode(LTResp.self, from: data),
              let matches = decoded.matches, !matches.isEmpty else {
            return nil
        }

        let allowedCats: Set<String> = ["GRAMMAR", "TYPOS", "CONFUSED_WORDS", "COLLOCATIONS", "REDUNDANCY", "MISC"]
        let filtered = matches.filter { m in
            guard let first = m.replacements?.first?.value, !first.isEmpty else { return false }
            let catId = m.rule?.category?.id ?? ""
            return allowedCats.contains(catId)
        }
        guard !filtered.isEmpty else { return nil }

        var mutable = text as NSString
        var reasons: [String] = []
        var lastEditedStart = mutable.length
        // 从后往前替换避免 offset 偏移，同时跳过重叠区间
        for m in filtered.sorted(by: { $0.offset > $1.offset }) {
            guard m.offset >= 0, m.offset + m.length <= lastEditedStart,
                  let best = m.replacements?.first?.value else { continue }
            let orig = mutable.substring(with: NSRange(location: m.offset, length: m.length))
            guard orig.lowercased() != best.lowercased() else { continue }
            mutable = mutable.replacingCharacters(in: NSRange(location: m.offset, length: m.length), with: best) as NSString
            lastEditedStart = m.offset
            let hint = (m.shortMessage?.isEmpty == false ? m.shortMessage : m.message) ?? "语法与搭配修正"
            reasons.insert("\\(orig) → \\(best)：\\(hint)", at: 0)
        }

        let resultStr = mutable as String
        guard resultStr.lowercased() != text.lowercased() else { return nil }
        return (resultStr, Array(reasons.prefix(2)))
    }

    /// 极速中文→英文机翻保底（实测国内直连可用）：并发竞速 有道移动翻译 / Google clients5 / Google gtx / MyMemory
    func translateChineseBaseline(_ text: String) async -> [BubbleCandidate] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let cacheKey = "zh2en:\\(trimmed)"
        if let hit = getCached(cacheKey) {
            return [BubbleCandidate(english: hit, styleLabel: "简洁直接", nuance: "极速机翻保底", whyPoints: ["极速直译保底，可直接采纳或切换到右侧 AI 地道表达"])]
        }

        let translated: String? = await withTaskGroup(of: String?.self) { group in
            group.addTask { await Self.fetchYoudaoMobile(trimmed, toChinese: false) }
            group.addTask { await Self.fetchGoogleClients5(trimmed, toChinese: false) }
            group.addTask { await Self.fetchGoogleGtx(trimmed, toChinese: false) }
            group.addTask { await Self.fetchMyMemory(trimmed, toChinese: false) }

            var partialFallback: String?
            for await result in group {
                guard let valid = result?.trimmingCharacters(in: .whitespacesAndNewlines),
                      !valid.isEmpty,
                      valid != trimmed,
                      valid.range(of: "[A-Za-z]", options: .regularExpression) != nil else {
                    continue
                }
                let stillHasHan = valid.range(of: "\\\\p{Han}", options: .regularExpression) != nil
                if !stillHasHan {
                    group.cancelAll()
                    return valid
                } else if partialFallback == nil {
                    partialFallback = valid
                }
            }
            return partialFallback
        }

        guard let eng = translated else { return [] }
        setCached(cacheKey, value: eng)
        return [BubbleCandidate(english: eng, styleLabel: "简洁直接", nuance: "机器翻译保底 · 可直接采纳", whyPoints: ["极速直译保底，可直接采纳或切换到右侧 AI 地道表达"])]
    }

    /// 极速英文→中文机翻保底（中文辅助版 / Learn Chinese）：并发竞速 有道移动翻译 / Google / MyMemory，~150ms 秒出
    func translateEnglishToChineseBaseline(_ text: String) async -> [BubbleCandidate] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let cacheKey = "en2zh:\\(trimmed)"
        if let hit = getCached(cacheKey) {
            return [BubbleCandidate(english: hit, styleLabel: "Direct", nuance: "Fast machine baseline", whyPoints: ["Instant baseline translation — switch to Colloquial for natural spoken Chinese."])]
        }

        let translated: String? = await withTaskGroup(of: String?.self) { group in
            group.addTask { await Self.fetchYoudaoMobile(trimmed, toChinese: true) }
            group.addTask { await Self.fetchGoogleClients5(trimmed, toChinese: true) }
            group.addTask { await Self.fetchGoogleGtx(trimmed, toChinese: true) }
            group.addTask { await Self.fetchMyMemory(trimmed, toChinese: true) }

            for await result in group {
                guard let valid = result?.trimmingCharacters(in: .whitespacesAndNewlines),
                      !valid.isEmpty,
                      valid != trimmed,
                      valid.range(of: "\\\\p{Han}", options: .regularExpression) != nil else {
                    continue
                }
                group.cancelAll()
                return valid
            }
            return nil
        }

        guard let zh = translated else { return [] }
        setCached(cacheKey, value: zh)
        return [BubbleCandidate(english: zh, styleLabel: "Direct", nuance: "Fast machine baseline", whyPoints: ["Instant baseline translation — switch to Colloquial for natural spoken Chinese."])]
    }

    private static func urlEncodeQuery(_ text: String) -> String? {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&+=?#/")
        return text.addingPercentEncoding(withAllowedCharacters: allowed)
    }

    private static func decodeHTMLEntities(_ input: String) -> String {
        var s = input
        if let tagRegex = try? NSRegularExpression(pattern: "<[^>]+>") {
            s = tagRegex.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: "")
        }
        return s
            .replacingOccurrences(of: "&quot;", with: "\\"")
            .replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "&apos;", with: "'")
            .replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// 有道移动版翻译（国内机房直连 ~150ms，免 Key 免 Token，支持中英互译）
    private static func fetchYoudaoMobile(_ text: String, toChinese: Bool) async -> String? {
        guard let encoded = urlEncodeQuery(text),
              let url = URL(string: "https://m.youdao.com/translate") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 2.4
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", forHTTPHeaderField: "User-Agent")
        req.setValue("https://m.youdao.com/translate", forHTTPHeaderField: "Referer")
        let typeParam = toChinese ? "EN2ZH_CN" : "AUTO"
        req.httpBody = "inputtext=\\(encoded)&type=\\(typeParam)".data(using: .utf8)

        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode),
              let html = String(data: data, encoding: .utf8) else {
            return nil
        }

        guard let ulRegex = try? NSRegularExpression(pattern: "<ul\\\\s+id=\\"translateResult\\">([\\\\s\\\\S]*?)</ul>", options: [.caseInsensitive]),
              let ulMatch = ulRegex.firstMatch(in: html, range: NSRange(location: 0, length: (html as NSString).length)) else {
            return nil
        }
        let ulInner = (html as NSString).substring(with: ulMatch.range(at: 1))
        guard let liRegex = try? NSRegularExpression(pattern: "<li>([\\\\s\\\\S]*?)</li>", options: [.caseInsensitive]) else {
            return nil
        }
        let liMatches = liRegex.matches(in: ulInner, range: NSRange(location: 0, length: (ulInner as NSString).length))
        let parts = liMatches
            .map { decodeHTMLEntities((ulInner as NSString).substring(with: $0.range(at: 1))) }
            .filter { !$0.isEmpty }
        let joined = parts.joined(separator: toChinese ? "" : " ").trimmingCharacters(in: .whitespacesAndNewlines)
        return joined.isEmpty ? nil : joined
    }

    /// Google Chrome 扩展轻量通道（海外/代理环境下极快）
    private static func fetchGoogleClients5(_ text: String, toChinese: Bool) async -> String? {
        let tl = toChinese ? "zh-CN" : "en"
        guard let encoded = urlEncodeQuery(text),
              let url = URL(string: "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=\\(tl)&q=\\(encoded)") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.8
        req.setValue("Mozilla/5.0", forHTTPHeaderField: "User-Agent")
        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any] else {
            return nil
        }
        if let firstArr = arr.first as? [Any], let firstStr = firstArr.first as? String {
            let trimmed = firstStr.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        if let firstStr = arr.first as? String {
            let trimmed = firstStr.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        return nil
    }

    private static func fetchMyMemory(_ text: String, toChinese: Bool) async -> String? {
        let pair = toChinese ? "en|zh-CN" : "zh-CN|en"
        guard let encoded = urlEncodeQuery(text),
              let url = URL(string: "https://api.mymemory.translated.net/get?q=\\(encoded)&langpair=\\(pair)") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 2.6
        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            return nil
        }
        struct MMResp: Decodable {
            struct RD: Decodable { let translatedText: String? }
            let responseData: RD?
        }
        guard let decoded = try? JSONDecoder().decode(MMResp.self, from: data),
              let out = decoded.responseData?.translatedText?.trimmingCharacters(in: .whitespacesAndNewlines),
              !out.isEmpty,
              !out.uppercased().contains("MYMEMORY WARNING") else {
            return nil
        }
        return out
    }

    private static func fetchGoogleGtx(_ text: String, toChinese: Bool) async -> String? {
        let tl = toChinese ? "zh-CN" : "en"
        guard let encoded = urlEncodeQuery(text),
              let url = URL(string: "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=\\(tl)&dt=t&q=\\(encoded)") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 1.8
        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode),
              let arr = try? JSONSerialization.jsonObject(with: data) as? [Any],
              let sentences = arr.first as? [[Any]] else {
            return nil
        }
        let joined = sentences.compactMap { $0.first as? String }.joined().trimmingCharacters(in: .whitespacesAndNewlines)
        return joined.isEmpty ? nil : joined
    }
}
`,
  },
  {
    filename: 'LLMClient.swift',
    path: 'Sources/LLMClient.swift',
    language: 'swift',
    description: '多引擎流式大模型客户端：支持 SSE/Ollama 实时思考与生成过程透出、优先单条生成「地道口语」再异步补充其余风格、本地 Ollama 零 Key 接入及主流兼容接口。',
    content: `import Foundation

struct AIStreamProgress: Sendable {
    let phase: String
    let liveText: String
    let isThinking: Bool
    let isStreaming: Bool
}

final class LLMClient: @unchecked Sendable {
    private let config: LingoKeyConfig
    private let cacheLock = NSLock()
    private var cache: [String: [BubbleCandidate]] = [:]
    private var unsupportedNoThinkKeys = Set<String>()

    /// 复用 HTTP/2 长连接池，避免每次请求重新 TLS 握手（可节省 ~250ms）
    private static let fastSession: URLSession = {
        let cfg = URLSessionConfiguration.default
        cfg.httpMaximumConnectionsPerHost = 6
        cfg.waitsForConnectivity = false
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.timeoutIntervalForRequest = 24
        return URLSession(configuration: cfg)
    }()

    var currentModelName: String {
        config.provider == .ollama ? config.ollamaModel : config.model
    }

    var isConfigured: Bool {
        if config.provider == .ollama {
            return !config.ollamaURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                && !config.ollamaModel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        let baseOk = !config.baseURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let modelOk = !config.model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if config.provider == .custom {
            return baseOk && modelOk
        }
        return baseOk && modelOk && !config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    init(config: LingoKeyConfig) {
        self.config = config
    }

    func getCachedResult(for text: String, isChinese: Bool) -> [BubbleCandidate]? {
        let key = "\\(config.languageMode.rawValue):\\(isChinese ? "zh" : "en"):\\(currentModelName):\\(text)"
        cacheLock.lock()
        defer { cacheLock.unlock() }
        return cache[key]
    }

    func storeCachedResult(_ items: [BubbleCandidate], for text: String, isChinese: Bool) {
        let key = "\\(config.languageMode.rawValue):\\(isChinese ? "zh" : "en"):\\(currentModelName):\\(text)"
        setCached(key, value: items)
    }

    private func setCached(_ key: String, value: [BubbleCandidate]) {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        if cache.count > 80 { cache.removeAll() }
        cache[key] = value
    }

    private func shouldSendNoThink(for key: String) -> Bool {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        return !unsupportedNoThinkKeys.contains(key)
    }

    private func markNoThinkUnsupported(for key: String) {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        unsupportedNoThinkKeys.insert(key)
    }

    /// 扫描本机运行中的 Ollama 已安装模型列表（GET /api/tags）
    static func fetchOllamaModels(baseURL: String) async throws -> [String] {
        let trimmed = baseURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\\(trimmed)/api/tags") else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "Ollama 地址格式无效"])
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 4
        let (data, resp) = try await fastSession.data(for: req)
        if let http = resp as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "Ollama 返回 HTTP \\(http.statusCode)"])
        }
        struct TagsResp: Decodable {
            struct ModelItem: Decodable { let name: String }
            let models: [ModelItem]?
        }
        let decoded = try JSONDecoder().decode(TagsResp.self, from: data)
        return (decoded.models ?? []).map { $0.name }
    }

    /// 阶段 1 极速单条流式请求：只生成「地道口语 / Colloquial」+ 1 条简短学习要点；预留充足 max_tokens 防止思考型模型被截断，并支持从思考流兜底捞取译文
    func streamColloquialTranslation(
        _ text: String,
        contextBefore: String,
        targetChinese: Bool = false,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> BubbleCandidate {
        let prompt: String
        let stageLabel: String
        if targetChinese {
            prompt = """
            Translate the English (or mixed) text into 1 natural everyday spoken Simplified Chinese expression (Colloquial).
            Give 1 short English learning note with Pinyin in whyPoints (10-24 words, use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief and output ONLY compact valid JSON immediately:
            {"translation":"...","whyPoints":["Pinyin & why native Chinese speakers say it this way"]}
            Context: "\\(contextBefore.suffix(50))"
            Text: "\\(text)"
            """
            stageLabel = "Generating Colloquial Chinese"
        } else {
            prompt = """
            Translate the text (including Chinese-English mixed text) into 1 natural everyday spoken English expression (地道口语).
            Give 1 short Chinese teaching point in whyPoints (12-26 chars, use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief (at most 1-2 short sentences) and output ONLY compact valid JSON immediately:
            {"english":"...","whyPoints":["核心地道短语或语法为什么这样用"]}
            Context: "\\(contextBefore.suffix(50))"
            Text: "\\(text)"
            """
            stageLabel = "优先生成「地道口语」"
        }

        let res = try await streamChatCompletion(
            prompt: prompt,
            maxTokens: 1800,
            stageLabel: stageLabel,
            onProgress: onProgress
        )
        let raw = res.content
        let primaryKey = targetChinese ? "translation" : "english"
        let cleaned = Self.extractJsonObject(from: raw, expectedKey: raw.contains(primaryKey) ? primaryKey : "english")
        struct SingleResp: Decodable {
            let translation: String?
            let english: String?
            let whyPoints: [String]?
            let nuance: String?
        }

        let styleTag = targetChinese ? "Colloquial" : "地道口语"
        if let data = cleaned.data(using: .utf8),
           let decoded = try? JSONDecoder().decode(SingleResp.self, from: data),
           let out = (decoded.translation ?? decoded.english)?.trimmingCharacters(in: .whitespacesAndNewlines),
           !out.isEmpty {
            let pts = (decoded.whyPoints ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let defaultNote = targetChinese ? "Natural everyday spoken Chinese" : "自然地道口语表达"
            let note = pts.first ?? (decoded.nuance?.trimmingCharacters(in: .whitespacesAndNewlines) ?? defaultNote)
            return BubbleCandidate(english: out, styleLabel: styleTag, nuance: note, whyPoints: pts.isEmpty ? [note] : pts)
        }

        if let first = Self.fallbackParseCandidates(from: raw, targetChinese: targetChinese).first {
            let defaultNote = targetChinese ? "AI natural Chinese phrasing" : "AI 地道口语表达"
            return BubbleCandidate(
                english: first.english,
                styleLabel: styleTag,
                nuance: first.nuance.isEmpty ? defaultNote : first.nuance,
                whyPoints: first.whyPoints.isEmpty ? [defaultNote] : first.whyPoints
            )
        }

        // 若思考型模型把 token 全耗在 reasoning_content 导致 content 为空，自动从思考流尾部捞取成型的目标语言译文
        let rescuedList = targetChinese
            ? Self.rescueQuotedChinese(from: res.reasoning)
            : Self.rescueQuotedEnglish(from: res.reasoning)
        if let rescued = rescuedList.first {
            return BubbleCandidate(
                english: rescued,
                styleLabel: styleTag,
                nuance: targetChinese ? "Extracted from AI draft · Colloquial" : "AI 思考草稿提取 · 地道口语",
                whyPoints: [targetChinese ? "Extracted the most natural spoken Chinese candidate" : "模型思考过程较长，已自动提取最自然的口语表达"]
            )
        }

        let combined = (raw + " " + res.reasoning).lowercased()
        if raw.contains("抱歉") || raw.contains("无法") || raw.contains("敏感") || combined.contains("cannot assist") || combined.contains("i'm sorry") {
            throw NSError(domain: "LingoKey", code: 451, userInfo: [NSLocalizedDescriptionKey: targetChinese ? "Blocked by model safety filter; try local Ollama" : "触发模型安全过滤，可改用本地 Ollama"])
        }
        throw NSError(domain: "LingoKey", code: 422, userInfo: [NSLocalizedDescriptionKey: targetChinese ? "Unexpected model format, please retry" : "模型返回格式异常，请重试或换轻量模型"])
    }

    /// 阶段 2 后台异步补充：在地道口语已展示后，慢慢补充优化「简洁直接 / Direct」与「职场专业 / Formal」
    func streamConciseAndProTranslations(
        _ text: String,
        colloquial: String,
        contextBefore: String,
        targetChinese: Bool = false,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> (concise: BubbleCandidate?, pro: BubbleCandidate?) {
        let prompt: String
        let stageLabel: String
        if targetChinese {
            prompt = """
            Spoken Chinese version already generated: "\\(colloquial)"
            Now translate the original text into 2 distinct Simplified Chinese styles (do not repeat the spoken version verbatim):
            1) concise (Direct): short, clear, direct everyday Chinese
            2) pro (Formal): polite, polished, workplace-ready Chinese
            Give 1 short English note with Pinyin for each (use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief and output ONLY compact valid JSON immediately:
            {"concise":{"translation":"...","whyPoints":["Pinyin & nuance"]},"pro":{"translation":"...","whyPoints":["Pinyin & nuance"]}}
            Context: "\\(contextBefore.suffix(50))"
            Text: "\\(text)"
            """
            stageLabel = "Adding Direct & Formal"
        } else {
            prompt = """
            Spoken version already generated: "\\(colloquial)"
            Now translate the original text into 2 distinct English styles (do not repeat the spoken version verbatim):
            1) concise (简洁直接): ultra-short, punchy, direct
            2) pro (职场专业): polite, polished, workplace-ready
            Give 1 short Chinese note for each (use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief and output ONLY compact valid JSON immediately:
            {"concise":{"english":"...","whyPoints":["..."]},"pro":{"english":"...","whyPoints":["..."]}}
            Context: "\\(contextBefore.suffix(50))"
            Text: "\\(text)"
            """
            stageLabel = "后台补充「简洁/职场」"
        }

        let res = try await streamChatCompletion(
            prompt: prompt,
            maxTokens: 2200,
            stageLabel: stageLabel,
            onProgress: onProgress
        )
        let raw = res.content
        let cleaned = Self.extractJsonObject(from: raw, expectedKey: "concise")
        struct Item: Decodable {
            let translation: String?
            let english: String?
            let whyPoints: [String]?
            let nuance: String?
        }
        struct PairResp: Decodable {
            let concise: Item?
            let pro: Item?
        }

        let conciseTag = targetChinese ? "Direct" : "简洁直接"
        let proTag = targetChinese ? "Formal" : "职场专业"
        let colNorm = Self.normalizedForDiff(colloquial)
        var conciseCand: BubbleCandidate?
        var proCand: BubbleCandidate?

        if let data = cleaned.data(using: .utf8),
           let decoded = try? JSONDecoder().decode(PairResp.self, from: data) {
            if let c = decoded.concise,
               let out = (c.translation ?? c.english)?.trimmingCharacters(in: .whitespacesAndNewlines),
               !out.isEmpty {
                let pts = (c.whyPoints ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
                let fallbackNote = targetChinese ? "Short, clear, direct Chinese" : "更简短直接的表达"
                let note = pts.first ?? (c.nuance ?? fallbackNote)
                conciseCand = BubbleCandidate(english: out, styleLabel: conciseTag, nuance: note, whyPoints: pts.isEmpty ? [note] : pts)
            }
            if let p = decoded.pro,
               let out = (p.translation ?? p.english)?.trimmingCharacters(in: .whitespacesAndNewlines),
               !out.isEmpty,
               Self.normalizedForDiff(out) != colNorm {
                let pts = (p.whyPoints ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
                let fallbackNote = targetChinese ? "Polite, workplace-ready Chinese" : "更得体专业的职场表达"
                let note = pts.first ?? (p.nuance ?? fallbackNote)
                proCand = BubbleCandidate(english: out, styleLabel: proTag, nuance: note, whyPoints: pts.isEmpty ? [note] : pts)
            }
        } else {
            let rescued = Self.fallbackParseCandidates(from: raw, targetChinese: targetChinese)
            if let first = rescued.first {
                conciseCand = BubbleCandidate(
                    english: first.english,
                    styleLabel: conciseTag,
                    nuance: targetChinese ? "Short & direct phrasing" : "简洁直接表达",
                    whyPoints: [targetChinese ? "Concise and straight to the point" : "精简表达，直达重点"]
                )
            }
            if rescued.count >= 2 && Self.normalizedForDiff(rescued[1].english) != colNorm {
                proCand = BubbleCandidate(
                    english: rescued[1].english,
                    styleLabel: proTag,
                    nuance: targetChinese ? "Polite formal phrasing" : "得体职场表达",
                    whyPoints: [targetChinese ? "Polished tone for work or emails" : "更适合正式沟通或邮件"]
                )
            }
            if conciseCand == nil && proCand == nil && !res.reasoning.isEmpty {
                let rawThink = targetChinese
                    ? Self.rescueQuotedChinese(from: res.reasoning)
                    : Self.rescueQuotedEnglish(from: res.reasoning)
                let fromThink = rawThink.filter { Self.normalizedForDiff($0) != colNorm }
                if let first = fromThink.first {
                    conciseCand = BubbleCandidate(
                        english: first,
                        styleLabel: conciseTag,
                        nuance: targetChinese ? "Short & direct phrasing" : "精简直接表达",
                        whyPoints: [targetChinese ? "Concise and direct expression" : "更简短直接的表达"]
                    )
                }
                if fromThink.count >= 2 {
                    proCand = BubbleCandidate(
                        english: fromThink[1],
                        styleLabel: proTag,
                        nuance: targetChinese ? "Polite formal phrasing" : "得体职场表达",
                        whyPoints: [targetChinese ? "Better suited for formal messages" : "更适合正式沟通"]
                    )
                }
            }
        }
        return (concise: conciseCand, pro: proCand)
    }

    /// 兼容设置页「测速」调用的单次测试接口（英文辅助版）
    func translateChinese(_ text: String, contextBefore: String) async throws -> [BubbleCandidate] {
        if let hit = getCachedResult(for: text, isChinese: true) { return hit }
        let single = try await streamColloquialTranslation(text, contextBefore: contextBefore, targetChinese: false) { _ in }
        return [single]
    }

    /// 设置页「测速」调用接口（中文辅助版：英文 → 地道中文）
    func translateEnglishToChinese(_ text: String, contextBefore: String) async throws -> [BubbleCandidate] {
        if let hit = getCachedResult(for: text, isChinese: false) { return hit }
        let single = try await streamColloquialTranslation(text, contextBefore: contextBefore, targetChinese: true) { _ in }
        return [single]
    }

    /// 流式英文语法检查与地道润色（英文辅助版：克制防过度纠错 + 实时透出思考/生成过程）
    func streamEnglishGrammar(
        _ text: String,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> [BubbleCandidate] {
        if let hit = getCachedResult(for: text, isChinese: false) { return hit }

        let prompt = """
        Act as a restrained, practical English tutor.
        STRICT RULE: Check ONLY genuine grammar mistakes, typos, broken syntax, or obvious Chinglish.
        If the text is ALREADY grammatically correct and natural (including casual chat, short imperatives, or UI prompts), you MUST return {"hasError":false} and DO NOT rewrite or nitpick style!
        Keep reasoning ultra-brief and return valid JSON only (use 「」 instead of ASCII quotes inside Chinese strings):
        {"hasError":true,"correctedText":"minimal accurate fix keeping user intent","nativeUpgrade":"optional more natural version if clearly needed","whyPoints":["原表达→改后：简明说明语法/搭配原因(14-28字)","第二条核心学习点(可选)"]}
        Text: "\\(text)"
        """
        let res = try await streamChatCompletion(
            prompt: prompt,
            maxTokens: 1800,
            stageLabel: "AI 语法与地道分析",
            onProgress: onProgress
        )
        let raw = res.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? res.reasoning : res.content
        let cleaned = Self.extractJsonObject(from: raw, expectedKey: "hasError")
        struct Resp: Decodable {
            let hasError: Bool?
            let correctedText: String?
            let nativeUpgrade: String?
            let whyPoints: [String]?
            let summary: String?
            let nativeUpgradeNote: String?
        }

        var items: [BubbleCandidate] = []
        if let data = cleaned.data(using: .utf8),
           let decoded = try? JSONDecoder().decode(Resp.self, from: data) {
            if decoded.hasError == false {
                storeCachedResult([], for: text, isChinese: false)
                return []
            }
            let fixed = (decoded.correctedText ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let upgrade = (decoded.nativeUpgrade ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let points = (decoded.whyPoints ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let fallbackWhy = (decoded.summary ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let effectiveWhy = !points.isEmpty ? points : (fallbackWhy.isEmpty ? ["修正了语法结构或中式搭配"] : [fallbackWhy])

            let origNorm = Self.normalizedForDiff(text)
            if !fixed.isEmpty && Self.normalizedForDiff(fixed) != origNorm {
                items.append(BubbleCandidate(english: fixed, styleLabel: "语法修正", nuance: effectiveWhy.first ?? "", whyPoints: effectiveWhy))
            }
            if !upgrade.isEmpty && Self.normalizedForDiff(upgrade) != origNorm && Self.normalizedForDiff(upgrade) != Self.normalizedForDiff(fixed) {
                let upNote = (decoded.nativeUpgradeNote ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                let upWhy = !upNote.isEmpty ? [upNote] : effectiveWhy
                items.append(BubbleCandidate(english: upgrade, styleLabel: "更地道表达", nuance: upWhy.first ?? "", whyPoints: upWhy))
            }
            if items.isEmpty {
                storeCachedResult([], for: text, isChinese: false)
                return []
            }
        } else {
            if raw.contains("\\"hasError\\":false") || raw.contains("\\"hasError\\": false") {
                storeCachedResult([], for: text, isChinese: false)
                return []
            }
            items = Self.fallbackParseGrammar(from: raw, original: text, targetChinese: false)
            if items.isEmpty {
                storeCachedResult([], for: text, isChinese: false)
                return []
            }
        }

        storeCachedResult(items, for: text, isChinese: false)
        return items
    }

    /// 流式中文语法与地道润色（中文辅助版：帮助英文母语者把中文写自然，要点用英文 + 拼音解释）
    func streamChineseGrammar(
        _ text: String,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> [BubbleCandidate] {
        if let hit = getCachedResult(for: text, isChinese: true) { return hit }

        let prompt = """
        Act as a restrained, practical Mandarin Chinese tutor for English speakers.
        STRICT RULE: Check ONLY genuine Chinese grammar mistakes, wrong measure words/particles (的/得/地/了/过), awkward word order, or obvious English-to-Chinese translationese.
        If the Chinese text is ALREADY natural and idiomatic (including casual chat), you MUST return {"hasError":false} and DO NOT rewrite or nitpick!
        Keep reasoning ultra-brief and return valid JSON only (use 「」 instead of ASCII quotes inside notes):
        {"hasError":true,"correctedText":"minimal natural Simplified Chinese fix","nativeUpgrade":"optional more idiomatic Chinese if clearly better","whyPoints":["Short English explanation with Pinyin (10-24 words)"]}
        Text: "\\(text)"
        """
        let res = try await streamChatCompletion(
            prompt: prompt,
            maxTokens: 1800,
            stageLabel: "Checking Chinese naturalness",
            onProgress: onProgress
        )
        let raw = res.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? res.reasoning : res.content
        let cleaned = Self.extractJsonObject(from: raw, expectedKey: "hasError")
        struct Resp: Decodable {
            let hasError: Bool?
            let correctedText: String?
            let nativeUpgrade: String?
            let whyPoints: [String]?
            let summary: String?
            let nativeUpgradeNote: String?
        }

        var items: [BubbleCandidate] = []
        if let data = cleaned.data(using: .utf8),
           let decoded = try? JSONDecoder().decode(Resp.self, from: data) {
            if decoded.hasError == false {
                storeCachedResult([], for: text, isChinese: true)
                return []
            }
            let fixed = (decoded.correctedText ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let upgrade = (decoded.nativeUpgrade ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let points = (decoded.whyPoints ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let fallbackWhy = (decoded.summary ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let effectiveWhy = !points.isEmpty ? points : (fallbackWhy.isEmpty ? ["Fixed grammar or unnatural word order"] : [fallbackWhy])

            let origNorm = Self.normalizedForDiff(text)
            if !fixed.isEmpty && Self.normalizedForDiff(fixed) != origNorm {
                items.append(BubbleCandidate(english: fixed, styleLabel: "Grammar Fix", nuance: effectiveWhy.first ?? "", whyPoints: effectiveWhy))
            }
            if !upgrade.isEmpty && Self.normalizedForDiff(upgrade) != origNorm && Self.normalizedForDiff(upgrade) != Self.normalizedForDiff(fixed) {
                let upNote = (decoded.nativeUpgradeNote ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                let upWhy = !upNote.isEmpty ? [upNote] : effectiveWhy
                items.append(BubbleCandidate(english: upgrade, styleLabel: "More Native", nuance: upWhy.first ?? "", whyPoints: upWhy))
            }
            if items.isEmpty {
                storeCachedResult([], for: text, isChinese: true)
                return []
            }
        } else {
            if raw.contains("\\"hasError\\":false") || raw.contains("\\"hasError\\": false") {
                storeCachedResult([], for: text, isChinese: true)
                return []
            }
            items = Self.fallbackParseGrammar(from: raw, original: text, targetChinese: true)
            if items.isEmpty {
                storeCachedResult([], for: text, isChinese: true)
                return []
            }
        }

        storeCachedResult(items, for: text, isChinese: true)
        return items
    }

    func checkEnglishGrammar(_ text: String) async throws -> [BubbleCandidate] {
        try await streamEnglishGrammar(text) { _ in }
    }

    private static func normalizedForDiff(_ s: String) -> String {
        s.lowercased()
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: ".!?。！？"))
    }

    private struct StreamResult: Sendable {
        let content: String
        let reasoning: String
    }

    /// 统一流式对话入口：实时解析 reasoning_content / <think> / content，并同时返回正文与思考流以支持极限截断兜底
    private func streamChatCompletion(
        prompt: String,
        maxTokens: Int,
        stageLabel: String,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> StreamResult {
        if config.provider == .ollama {
            return try await streamOllamaChat(prompt: prompt, maxTokens: maxTokens, stageLabel: stageLabel, onProgress: onProgress)
        }
        return try await streamOpenAIChat(prompt: prompt, maxTokens: maxTokens, stageLabel: stageLabel, onProgress: onProgress)
    }

    private static func buildProgress(
        stageLabel: String,
        startedAt: Date,
        reasoningBuf: String,
        contentBuf: String,
        isStreaming: Bool
    ) -> AIStreamProgress {
        let elapsed = String(format: "%.1fs", Date().timeIntervalSince(startedAt))
        let lowerContent = contentBuf.lowercased()
        let inInlineThink = lowerContent.contains("<think>") && !lowerContent.contains("</think>")
        let hasReasoning = !reasoningBuf.isEmpty
        let isThinking = inInlineThink || (hasReasoning && contentBuf.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)

        var logParts: [String] = []
        if !reasoningBuf.isEmpty {
            logParts.append("【模型思考过程】\\n" + String(reasoningBuf.suffix(1200)))
        }
        if !contentBuf.isEmpty {
            if !reasoningBuf.isEmpty {
                logParts.append("【正在输出】\\n" + String(contentBuf.suffix(700)))
            } else {
                logParts.append(String(contentBuf.suffix(1400)))
            }
        }
        let liveText = logParts.joined(separator: "\\n\\n")

        let phase: String
        if !isStreaming {
            phase = "\\(stageLabel) · 已完成 (\\(elapsed))"
        } else if isThinking {
            let thinkChars = reasoningBuf.isEmpty ? contentBuf.count : reasoningBuf.count
            phase = "\\(stageLabel) · 模型思考中 (\\(elapsed)，已思考 \\(thinkChars) 字)"
        } else if !contentBuf.isEmpty {
            phase = "\\(stageLabel) · 正在流式输出 (\\(elapsed))"
        } else {
            phase = "\\(stageLabel) · 连接模型等待首字 (\\(elapsed))…"
        }

        return AIStreamProgress(phase: phase, liveText: liveText, isThinking: isThinking, isStreaming: isStreaming)
    }

    private func streamOpenAIChat(
        prompt: String,
        maxTokens: Int,
        stageLabel: String,
        allowNoThinkParam: Bool = true,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> StreamResult {
        let trimmedBase = config.baseURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let base = URL(string: trimmedBase) else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "模型接口地址无效，请在偏好设置检查"])
        }
        let apiKey = config.apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
        if config.provider.requiresApiKey && apiKey.isEmpty {
            throw NSError(domain: "LingoKey", code: 401, userInfo: [NSLocalizedDescriptionKey: "请在偏好设置填入 API Key"])
        }

        let endpoint = base.absoluteString.hasSuffix("/chat/completions")
            ? base
            : base.appendingPathComponent("chat/completions")
        let modelName = config.model.trimmingCharacters(in: .whitespacesAndNewlines)
        let noThinkKey = "openai:\\(endpoint.absoluteString):\\(modelName)"
        let attachDisableThinking = config.disableThinking
            && allowNoThinkParam
            && config.provider != .openai
            && shouldSendNoThink(for: noThinkKey)

        var bodyObj: [String: Any] = [
            "model": modelName,
            "temperature": 0.2,
            "max_tokens": maxTokens,
            "stream": true,
            "messages": [
                ["role": "system", "content": "Fast, restrained macOS bilingual tutor (English & Simplified Chinese). Output compact valid JSON immediately. No thinking steps, no markdown, never over-correct already-natural text."],
                ["role": "user", "content": prompt]
            ]
        ]
        if attachDisableThinking {
            bodyObj["enable_thinking"] = false
        }

        var req = URLRequest(url: endpoint)
        req.httpMethod = "POST"
        req.timeoutInterval = 30
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        if !apiKey.isEmpty {
            req.setValue("Bearer \\(apiKey)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: bodyObj)

        let startedAt = Date()
        onProgress(AIStreamProgress(phase: "\\(stageLabel) · 连接模型中…", liveText: "", isThinking: false, isStreaming: true))

        let (bytes, response) = try await Self.fastSession.bytes(for: req)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            var errLines: [String] = []
            for try await line in bytes.lines {
                errLines.append(line)
                if errLines.count >= 4 { break }
            }
            if attachDisableThinking && (http.statusCode == 400 || http.statusCode == 422) {
                markNoThinkUnsupported(for: noThinkKey)
                return try await streamOpenAIChat(
                    prompt: prompt,
                    maxTokens: maxTokens,
                    stageLabel: stageLabel,
                    allowNoThinkParam: false,
                    onProgress: onProgress
                )
            }
            let snippet = errLines.joined(separator: " ").prefix(120)
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "HTTP \\(http.statusCode) \\(snippet)"])
        }

        let contentType = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Type")?.lowercased() ?? ""
        // 兼容个别不支持 SSE、直接返回整包 JSON 的代理网关
        if contentType.contains("application/json") && !contentType.contains("text/event-stream") {
            var body = ""
            for try await line in bytes.lines {
                body += line
            }
            struct NonStreamResp: Decodable {
                struct Choice: Decodable {
                    struct Msg: Decodable {
                        let content: String?
                        let reasoning_content: String?
                        let reasoning: String?
                    }
                    let message: Msg
                }
                let choices: [Choice]
            }
            if let data = body.data(using: .utf8),
               let parsed = try? JSONDecoder().decode(NonStreamResp.self, from: data) {
                let reasoning = parsed.choices.first?.message.reasoning_content ?? parsed.choices.first?.message.reasoning ?? ""
                let content = parsed.choices.first?.message.content ?? ""
                onProgress(Self.buildProgress(stageLabel: stageLabel, startedAt: startedAt, reasoningBuf: reasoning, contentBuf: content, isStreaming: false))
                return StreamResult(content: content, reasoning: reasoning)
            }
            return StreamResult(content: body, reasoning: "")
        }

        struct StreamChunk: Decodable {
            struct Choice: Decodable {
                struct Delta: Decodable {
                    let content: String?
                    let reasoning_content: String?
                    let reasoning: String?
                }
                let delta: Delta?
            }
            let choices: [Choice]?
        }

        var reasoningBuf = ""
        var contentBuf = ""
        var lastEmit = Date.distantPast
        let decoder = JSONDecoder()

        for try await rawLine in bytes.lines {
            try Task.checkCancellation()
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }
            guard line.hasPrefix("data:") else { continue }
            let payload = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
            if payload == "[DONE]" { break }
            guard let data = payload.data(using: .utf8),
                  let chunk = try? decoder.decode(StreamChunk.self, from: data),
                  let delta = chunk.choices?.first?.delta else {
                continue
            }

            var updated = false
            if let r = delta.reasoning_content ?? delta.reasoning, !r.isEmpty {
                reasoningBuf += r
                updated = true
            }
            if let c = delta.content, !c.isEmpty {
                contentBuf += c
                updated = true
            }
            if updated && Date().timeIntervalSince(lastEmit) >= 0.085 {
                lastEmit = Date()
                onProgress(Self.buildProgress(stageLabel: stageLabel, startedAt: startedAt, reasoningBuf: reasoningBuf, contentBuf: contentBuf, isStreaming: true))
            }
        }

        onProgress(Self.buildProgress(stageLabel: stageLabel, startedAt: startedAt, reasoningBuf: reasoningBuf, contentBuf: contentBuf, isStreaming: false))
        return StreamResult(content: contentBuf, reasoning: reasoningBuf)
    }

    /// 本地 Ollama 原生流式 /api/chat 协议（支持 think: false 关闭思考 + 自动兼容非思考模型，零外网延迟）
    private func streamOllamaChat(
        prompt: String,
        maxTokens: Int,
        stageLabel: String,
        allowNoThinkParam: Bool = true,
        onProgress: @escaping @Sendable (AIStreamProgress) -> Void
    ) async throws -> StreamResult {
        let trimmedBase = config.ollamaURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\\(trimmedBase)/api/chat") else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "Ollama 地址格式无效"])
        }
        let modelName = config.ollamaModel.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !modelName.isEmpty else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "请先在偏好设置选择或填写本地 Ollama 模型"])
        }

        let noThinkKey = "ollama:\\(modelName)"
        let attachDisableThinking = config.disableThinking
            && allowNoThinkParam
            && shouldSendNoThink(for: noThinkKey)

        var bodyObj: [String: Any] = [
            "model": modelName,
            "stream": true,
            "format": "json",
            "options": [
                "temperature": 0.2,
                "num_predict": maxTokens
            ],
            "messages": [
                ["role": "system", "content": "Fast, restrained macOS bilingual tutor (English & Simplified Chinese). Output compact valid JSON immediately. Never over-correct already-natural text."],
                ["role": "user", "content": prompt]
            ]
        ]
        if attachDisableThinking {
            bodyObj["think"] = false
        }

        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 36
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: bodyObj)

        let startedAt = Date()
        onProgress(AIStreamProgress(phase: "\\(stageLabel) · 本地 Ollama 推理中…", liveText: "", isThinking: false, isStreaming: true))

        let (bytes, response) = try await Self.fastSession.bytes(for: req)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            var errLines: [String] = []
            for try await line in bytes.lines {
                errLines.append(line)
                if errLines.count >= 4 { break }
            }
            if attachDisableThinking && (http.statusCode == 400 || http.statusCode == 422) {
                markNoThinkUnsupported(for: noThinkKey)
                return try await streamOllamaChat(
                    prompt: prompt,
                    maxTokens: maxTokens,
                    stageLabel: stageLabel,
                    allowNoThinkParam: false,
                    onProgress: onProgress
                )
            }
            let snippet = errLines.joined(separator: " ").prefix(120)
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "Ollama HTTP \\(http.statusCode) \\(snippet)"])
        }

        struct OllamaChunk: Decodable {
            struct Msg: Decodable {
                let content: String?
                let thinking: String?
            }
            let message: Msg?
            let done: Bool?
        }

        var thinkingBuf = ""
        var contentBuf = ""
        var lastEmit = Date.distantPast
        let decoder = JSONDecoder()

        for try await rawLine in bytes.lines {
            try Task.checkCancellation()
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            if line.isEmpty { continue }
            guard let data = line.data(using: .utf8),
                  let chunk = try? decoder.decode(OllamaChunk.self, from: data) else {
                continue
            }
            var updated = false
            if let t = chunk.message?.thinking, !t.isEmpty {
                thinkingBuf += t
                updated = true
            }
            if let c = chunk.message?.content, !c.isEmpty {
                contentBuf += c
                updated = true
            }
            if updated && Date().timeIntervalSince(lastEmit) >= 0.085 {
                lastEmit = Date()
                onProgress(Self.buildProgress(stageLabel: stageLabel, startedAt: startedAt, reasoningBuf: thinkingBuf, contentBuf: contentBuf, isStreaming: true))
            }
            if chunk.done == true { break }
        }

        onProgress(Self.buildProgress(stageLabel: stageLabel, startedAt: startedAt, reasoningBuf: thinkingBuf, contentBuf: contentBuf, isStreaming: false))
        return StreamResult(content: contentBuf, reasoning: thinkingBuf)
    }

    /// 思考流截断兜底：当思考模型耗尽 token 未及输出 JSON 时，从 reasoning_content 尾部逆向提取成型英文译文（如 "Big bets lose, small bets win — every single time."）
    private static func rescueQuotedEnglish(from reasoning: String) -> [String] {
        guard !reasoning.isEmpty else { return [] }
        // 优先尝试若思考流里已写出 JSON 的 english 字段
        let jsonRescued = fallbackParseCandidates(from: reasoning).map { $0.english }
        if !jsonRescued.isEmpty { return jsonRescued }

        guard let quoteRegex = try? NSRegularExpression(pattern: "\\"([A-Za-z][^\\"\\\\n]{6,220})\\"") else {
            return []
        }
        let ns = reasoning as NSString
        let matches = quoteRegex.matches(in: reasoning, range: NSRange(location: 0, length: ns.length))
        var seen = Set<String>()
        var results: [String] = []

        for m in matches.reversed() {
            let candidate = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let lower = candidate.lowercased()
            let hasHan = candidate.range(of: "\\\\p{Han}", options: .regularExpression) != nil
            let wordCount = candidate.split(whereSeparator: { $0.isWhitespace }).count
            let isMeta = lower == "english" || lower == "whypoints" || lower == "concise" || lower == "pro"
                || lower.contains("json") || lower.contains("cannot assist") || lower.contains("i'm sorry")
            if !hasHan && wordCount >= 3 && !isMeta {
                let norm = normalizedForDiff(candidate)
                if !seen.contains(norm) {
                    seen.insert(norm)
                    results.append(candidate)
                    if results.count >= 3 { break }
                }
            }
        }
        return results
    }

    /// 思考流截断兜底（中文辅助版）：从 reasoning 尾部逆向提取带引号的成型中文译文
    private static func rescueQuotedChinese(from reasoning: String) -> [String] {
        guard !reasoning.isEmpty else { return [] }
        let jsonRescued = fallbackParseCandidates(from: reasoning, targetChinese: true).map { $0.english }
        if !jsonRescued.isEmpty { return jsonRescued }

        guard let quoteRegex = try? NSRegularExpression(pattern: "[\\"「“]([^\\"」”\\\\n]{2,120})[\\"」”]") else {
            return []
        }
        let ns = reasoning as NSString
        let matches = quoteRegex.matches(in: reasoning, range: NSRange(location: 0, length: ns.length))
        var seen = Set<String>()
        var results: [String] = []

        for m in matches.reversed() {
            let candidate = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let hasHan = candidate.range(of: "\\\\p{Han}", options: .regularExpression) != nil
            if hasHan && candidate.count >= 2 && !candidate.contains("JSON") {
                let norm = normalizedForDiff(candidate)
                if !seen.contains(norm) {
                    seen.insert(norm)
                    results.append(candidate)
                    if results.count >= 3 { break }
                }
            }
        }
        return results
    }

    private static func extractJsonObject(from raw: String, expectedKey: String) -> String {
        var text = raw
        if let regex = try? NSRegularExpression(pattern: "<think>[\\\\s\\\\S]*?</think>", options: [.caseInsensitive]) {
            text = regex.stringByReplacingMatches(in: text, range: NSRange(location: 0, length: (text as NSString).length), withTemplate: "")
        }
        if let thinkStart = text.range(of: "<think>", options: .caseInsensitive),
           let keyPos = text.range(of: "\\"\\(expectedKey)\\"") {
            if thinkStart.lowerBound < keyPos.lowerBound {
                text = "{" + String(text[keyPos.lowerBound...])
            }
        }
        text = text
            .replacingOccurrences(of: "\`\`\`json", with: "")
            .replacingOccurrences(of: "\`\`\`", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let chars = Array(text)
        var best: String?
        var i = 0
        while i < chars.count {
            if chars[i] == "{" {
                var depth = 0
                var inStr = false
                var escaped = false
                var j = i
                while j < chars.count {
                    let c = chars[j]
                    if inStr {
                        if escaped { escaped = false }
                        else if c == "\\\\" { escaped = true }
                        else if c == "\\"" { inStr = false }
                    } else {
                        if c == "\\"" { inStr = true }
                        else if c == "{" { depth += 1 }
                        else if c == "}" {
                            depth -= 1
                            if depth == 0 {
                                let candidate = String(chars[i...j])
                                if candidate.contains(expectedKey) {
                                    best = candidate
                                }
                                break
                            }
                        }
                    }
                    j += 1
                }
            }
            i += 1
        }
        if let best { return best }
        if let start = text.firstIndex(of: "{"), let end = text.lastIndex(of: "}"), start <= end {
            return String(text[start...end])
        }
        return text
    }

    private static func fallbackParseCandidates(from raw: String, targetChinese: Bool = false) -> [BubbleCandidate] {
        let defaultLabels = targetChinese ? ["Colloquial", "Direct", "Formal"] : ["地道口语", "简洁直接", "职场专业"]
        let defaultNuance = targetChinese ? "Natural Chinese expression" : "地道自然表达"
        var out: [BubbleCandidate] = []

        // 兜底 1：从破损/截断 JSON 中正则捞出 translation / english 字段
        if let valRegex = try? NSRegularExpression(pattern: "\\"(?:translation|english)\\"\\\\s*:\\\\s*\\"((?:\\\\\\\\.|[^\\"\\\\\\\\])*)\\"") {
            let ns = raw as NSString
            let matches = valRegex.matches(in: raw, range: NSRange(location: 0, length: ns.length))
            for (idx, m) in matches.prefix(3).enumerated() {
                let val = ns.substring(with: m.range(at: 1))
                    .replacingOccurrences(of: "\\\\\\"", with: "\\"")
                    .replacingOccurrences(of: "\\\\n", with: " ")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if !val.isEmpty {
                    out.append(BubbleCandidate(english: val, styleLabel: defaultLabels[min(idx, defaultLabels.count - 1)], nuance: defaultNuance))
                }
            }
        }
        if !out.isEmpty { return out }

        // 兜底 2：若模型无视 JSON 要求直接输出了编号列表或纯译文，剥离 <think> 后按行挽救
        var stripped = raw
        if let regex = try? NSRegularExpression(pattern: "<think>[\\\\s\\\\S]*?</think>", options: [.caseInsensitive]) {
            stripped = regex.stringByReplacingMatches(in: stripped, range: NSRange(location: 0, length: (stripped as NSString).length), withTemplate: "")
        }
        if let openThink = stripped.range(of: "<think>", options: .caseInsensitive) {
            stripped = String(stripped[..<openThink.lowerBound])
        }
        let lines = stripped.components(separatedBy: .newlines)
        for line in lines {
            var s = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if s.isEmpty || s.hasPrefix("{") || s.hasPrefix("}") || s.hasPrefix("\`\`\`") { continue }
            if let numRegex = try? NSRegularExpression(pattern: "^(?:\\\\d+[\\\\.、\\\\)]|[-*•])\\\\s*") {
                s = numRegex.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: "")
            }
            s = s.trimmingCharacters(in: CharacterSet(charactersIn: "\\"' "))
            let hasEnglish = s.range(of: "[A-Za-z]{2,}", options: .regularExpression) != nil
            let hasHan = s.range(of: "\\\\p{Han}", options: .regularExpression) != nil
            let lower = s.lowercased()
            let looksRefusal = lower.contains("i'm sorry") || lower.contains("cannot assist") || lower.contains("can't assist") || lower.contains("inappropriate")
            if targetChinese {
                if hasHan && !looksRefusal && s.count >= 2 && s.count <= 200 {
                    out.append(BubbleCandidate(english: s, styleLabel: defaultLabels[min(out.count, defaultLabels.count - 1)], nuance: "AI natural Chinese"))
                    if out.count >= 3 { break }
                }
            } else {
                if hasEnglish && !hasHan && !looksRefusal && s.count >= 4 && s.count <= 260 {
                    out.append(BubbleCandidate(english: s, styleLabel: defaultLabels[min(out.count, defaultLabels.count - 1)], nuance: "AI 自然译文"))
                    if out.count >= 3 { break }
                }
            }
        }
        return out
    }

    private static func fallbackParseGrammar(from raw: String, original: String, targetChinese: Bool = false) -> [BubbleCandidate] {
        func extractField(_ name: String) -> String? {
            guard let regex = try? NSRegularExpression(pattern: "\\"\\(name)\\"\\\\s*:\\\\s*\\"((?:\\\\\\\\.|[^\\"\\\\\\\\])*)\\"") else {
                return nil
            }
            let ns = raw as NSString
            guard let m = regex.firstMatch(in: raw, range: NSRange(location: 0, length: ns.length)) else { return nil }
            let val = ns.substring(with: m.range(at: 1))
                .replacingOccurrences(of: "\\\\\\"", with: "\\"")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            return val.isEmpty ? nil : val
        }
        let origNorm = normalizedForDiff(original)
        var items: [BubbleCandidate] = []
        if let fixed = extractField("correctedText"), normalizedForDiff(fixed) != origNorm {
            let note = extractField("summary") ?? (targetChinese ? "Fixed grammar & word order" : "修正语法与中式表达")
            items.append(BubbleCandidate(english: fixed, styleLabel: targetChinese ? "Grammar Fix" : "语法修正", nuance: note, whyPoints: [note]))
        }
        if let up = extractField("nativeUpgrade"), normalizedForDiff(up) != origNorm, up != items.first?.english {
            let note = extractField("nativeUpgradeNote") ?? (targetChinese ? "More idiomatic Chinese" : "更自然的母语表达")
            items.append(BubbleCandidate(english: up, styleLabel: targetChinese ? "More Native" : "更地道表达", nuance: note, whyPoints: [note]))
        }
        return items
    }
}
`,
  },
  {
    filename: 'SettingsWindow.swift',
    path: 'Sources/SettingsWindow.swift',
    language: 'swift',
    description: 'macOS 原生 SwiftUI 可视化设置窗口：无需手改文本配置文件，支持切换极速保底/大模型策略、本地 Ollama 一键扫描模型、各大云端大模型与实时连接测速。',
    content: `import Cocoa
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
            if (val.hasPrefix("\\"") && val.hasSuffix("\\"")) || (val.hasPrefix("'") && val.hasSuffix("'")) {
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
                            ForEach(discoveredOllamaModels, id: \\.self) { name in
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
                        ForEach(draft.provider.presetModels, id: \\.self) { preset in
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
                    ollamaScanStatus = "✓ 已发现 \\(models.count) 个本地模型"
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
            let baseSummary = baseItems.first.map { "极速保底 \\(baseMs)ms（\\($0.english)）" } ?? "极速保底未连通"

            let t1 = Date()
            do {
                let items = isZhMode
                    ? try await client.translateEnglishToChinese("That's awesome!", contextBefore: "")
                    : try await client.translateChinese("太厉害了", contextBefore: "")
                let ms = Int(Date().timeIntervalSince(t1) * 1000)
                let sample = items.first?.english ?? "OK"
                testSucceeded = true
                testMessage = "\\(baseSummary) | 大模型 \\(ms)ms（\\(sample)）"
            } catch {
                testSucceeded = !baseItems.isEmpty
                testMessage = "\\(baseSummary) | 大模型失败：\\(error.localizedDescription)"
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
`,
  },
  {
    filename: 'OnboardingWindow.swift',
    path: 'Sources/OnboardingWindow.swift',
    language: 'swift',
    description: '首次启动四步欢迎引导向导：1) 选择英文/中文辅助版（后续引导界面自动适配所选语言） 2) 交互与快捷键介绍 3) 实时检测并引导开启辅助功能权限 4) 配置云端大模型 API Key 或本地 Ollama 并一键测速完成。',
    content: `import Cocoa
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
                    Text("\\(step + 1) / 4")
                        .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                        .foregroundColor(brandGreen)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(brandGreen.opacity(0.12)))
                }

                // 步骤条
                HStack(spacing: 8) {
                    ForEach(0..<4, id: \\.self) { idx in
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
                    ForEach(bullets, id: \\.self) { line in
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
                    ForEach(keys, id: \\.self) { key in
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
                                ForEach(discoveredOllamaModels, id: \\.self) { name in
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
                                ForEach(draft.provider.presetModels, id: \\.self) { preset in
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
                        ? "✓ Found \\(models.count) local model(s)"
                        : "✓ 已发现 \\(models.count) 个本地模型"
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
                isZhMode ? "Baseline \\(baseMs)ms (\\($0.english))" : "极速保底 \\(baseMs)ms（\\($0.english)）"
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
                    ? "\\(baseSummary) | AI \\(ms)ms (\\(sample))"
                    : "\\(baseSummary) | 大模型 \\(ms)ms（\\(sample)）"
            } catch {
                testSucceeded = !baseItems.isEmpty
                testMessage = isZhMode
                    ? "\\(baseSummary) | AI failed: \\(error.localizedDescription)"
                    : "\\(baseSummary) | 大模型失败：\\(error.localizedDescription)"
            }
            isTesting = false
        }
    }

    private func finishOnboarding() {
        draft.hasCompletedOnboarding = true
        onFinish(draft)
    }
}
`,
  },
  {
    filename: 'build_mac_app.sh',
    path: 'build_mac_app.sh',
    language: 'bash',
    description: '一键在 Mac 终端编译 SwiftPM 工程、配置本地 Ollama 网络白名单、签名并打包成 LingoKey.app。',
    content: `#!/bin/bash
set -e

echo "正在使用 Swift 编译 LingoKeyMac..."
swift build -c release

APP_BUNDLE="LingoKey.app"
pkill -x LingoKeyMac 2>/dev/null || true
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

cp ".build/release/LingoKeyMac" "$APP_BUNDLE/Contents/MacOS/LingoKeyMac"

if [ -f "Assets/AppIcon.png" ]; then
  ICONSET_DIR=".build/AppIcon.iconset"
  rm -rf "$ICONSET_DIR"
  mkdir -p "$ICONSET_DIR"
  sips -z 16 16     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_16x16.png"      >/dev/null
  sips -z 32 32     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_16x16@2x.png"   >/dev/null
  sips -z 32 32     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_32x32.png"      >/dev/null
  sips -z 64 64     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_32x32@2x.png"   >/dev/null
  sips -z 128 128   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_128x128.png"    >/dev/null
  sips -z 256 256   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_256x256.png"    >/dev/null
  sips -z 512 512   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_512x512.png"    >/dev/null
  sips -z 1024 1024 "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  rm -rf "$ICONSET_DIR"
fi

cat <<'PLIST' > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>com.lingokey.mac.overlay</string>
    <key>CFBundleName</key>
    <string>LingoKey</string>
    <key>CFBundleDisplayName</key>
    <string>LingoKey</string>
    <key>CFBundleExecutable</key>
    <string>LingoKeyMac</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIconName</key>
    <string>AppIcon</string>
    <key>CFBundleVersion</key>
    <string>1.6</string>
    <key>LSUIElement</key>
    <true/>
    <key>NSAppTransportSecurity</key>
    <dict>
        <key>NSAllowsLocalNetworking</key>
        <true/>
        <key>NSAllowsArbitraryLoads</key>
        <true/>
    </dict>
</dict>
</plist>
PLIST

touch "$APP_BUNDLE"
codesign --force --deep --sign - "$APP_BUNDLE" 2>/dev/null || true

echo ""
echo "打包完成：$PWD/$APP_BUNDLE"
echo "提示：重编译后请在「系统设置 > 隐私与安全性 > 辅助功能」中先关闭再重新勾选 LingoKey。"
echo "启动：open ./LingoKey.app"
`,
  },
];
