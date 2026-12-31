import Cocoa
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
                Text(isRefining ? "\(count)+" : "\(count)")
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
                    ForEach(Array(model.candidates.enumerated()), id: \.element.id) { index, item in
                        let active = index == model.selectedIndex
                        Button(action: { model.onSelectTab?(index) }) {
                            HStack(spacing: 4) {
                                Text("⌥\(index + 1)")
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
                            ForEach(Array(learnBullets.prefix(2).enumerated()), id: \.offset) { _, point in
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
