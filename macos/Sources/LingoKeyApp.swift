import Cocoa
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
            return "引擎：\(basePart) + \(config.provider.shortName) (\(llmClient.currentModelName))"
        }
        return "引擎：\(basePart)（未启用/未配置大模型）"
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
            statusMenuItem?.title = "状态：就绪（\(llmClient.currentModelName)）"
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

            let hasChinese = trimmed.range(of: "\\p{Han}", options: .regularExpression) != nil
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
                ? "Ollama · \(client.currentModelName)"
                : "AI · \(client.currentModelName)"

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
                        self.statusMenuItem?.title = "状态：正常运行（\(client.currentModelName)）"

                        let stage1Elapsed = String(format: "%.1fs", Date().timeIntervalSince(runStartedAt))
                        let stage1Candidates: [BubbleCandidate]
                        if let baseConcise = self.baselineConciseForCurrentRun {
                            stage1Candidates = [baseConcise, colloquial]
                        } else {
                            stage1Candidates = [colloquial]
                        }

                        let midBadge = learningChinese
                            ? "Colloquial ready (\(stage1Elapsed)) · Adding styles"
                            : "地道口语已出 (\(stage1Elapsed)) · 补充其余中"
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
                                ? "Colloquial ready (\(stage1Elapsed)) · Generating Direct & Formal…"
                                : "「地道口语」已出 (\(stage1Elapsed)) · 后台补充「简洁/职场」…",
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
                                        ? "All 3 AI styles ready (\(totalElapsed))"
                                        : "AI 全部 3 种风格已就绪（共 \(totalElapsed)）"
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
                                    ? "AI unavailable, kept fast baseline (\(msg.prefix(24)))"
                                    : "AI 暂不可用，已由极速保底承接（\(msg.prefix(24))）"
                            )
                        } else if immediate {
                            FloatingBubbleController.shared.showCompactError(
                                text: learningChinese ? "Error: \(msg.prefix(52))" : "调用失败：\(msg.prefix(52))",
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
                                        ? "AI found no extra issues (\(totalElapsed))"
                                        : "AI 复核无额外语法问题（\(totalElapsed)）"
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
                        self.statusMenuItem?.title = "状态：正常运行（\(client.currentModelName)）"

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
                                finalPhase: learningChinese ? "AI check complete (\(totalElapsed))" : "AI 语法分析完成（\(totalElapsed)）"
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
                                finalPhase: learningChinese ? "AI check complete (\(totalElapsed))" : "AI 语法分析完成（\(totalElapsed)）"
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
                                    ? "AI unavailable, kept fast baseline (\(msg.prefix(24)))"
                                    : "AI 暂不可用，已由极速保底承接（\(msg.prefix(24))）"
                            )
                        } else if immediate {
                            FloatingBubbleController.shared.showCompactError(
                                text: learningChinese ? "Error: \(msg.prefix(52))" : "调用失败：\(msg.prefix(52))",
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
