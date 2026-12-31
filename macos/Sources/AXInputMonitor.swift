import Cocoa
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
        let sentinel = "__LINGOKEY_EMPTY_\(UUID().uuidString)__"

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

        if let regex = try? NSRegularExpression(pattern: "[\\u4e00-\\u9fff][\\u4e00-\\u9fff\\u3000-\\u303f\\uff00-\\uffef0-9a-zA-Z\\s,.!?;:'\"\\-—/()（）]*[\\u4e00-\\u9fff\\u3000-\\u303f\\uff00-\\uffef?!。！？]?|[\\u4e00-\\u9fff]") {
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
