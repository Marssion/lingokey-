import Foundation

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
        let key = "\(config.languageMode.rawValue):\(isChinese ? "zh" : "en"):\(currentModelName):\(text)"
        cacheLock.lock()
        defer { cacheLock.unlock() }
        return cache[key]
    }

    func storeCachedResult(_ items: [BubbleCandidate], for text: String, isChinese: Bool) {
        let key = "\(config.languageMode.rawValue):\(isChinese ? "zh" : "en"):\(currentModelName):\(text)"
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
        guard let url = URL(string: "\(trimmed)/api/tags") else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "Ollama 地址格式无效"])
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 4
        let (data, resp) = try await fastSession.data(for: req)
        if let http = resp as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "Ollama 返回 HTTP \(http.statusCode)"])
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
            Context: "\(contextBefore.suffix(50))"
            Text: "\(text)"
            """
            stageLabel = "Generating Colloquial Chinese"
        } else {
            prompt = """
            Translate the text (including Chinese-English mixed text) into 1 natural everyday spoken English expression (地道口语).
            Give 1 short Chinese teaching point in whyPoints (12-26 chars, use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief (at most 1-2 short sentences) and output ONLY compact valid JSON immediately:
            {"english":"...","whyPoints":["核心地道短语或语法为什么这样用"]}
            Context: "\(contextBefore.suffix(50))"
            Text: "\(text)"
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
            Spoken Chinese version already generated: "\(colloquial)"
            Now translate the original text into 2 distinct Simplified Chinese styles (do not repeat the spoken version verbatim):
            1) concise (Direct): short, clear, direct everyday Chinese
            2) pro (Formal): polite, polished, workplace-ready Chinese
            Give 1 short English note with Pinyin for each (use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief and output ONLY compact valid JSON immediately:
            {"concise":{"translation":"...","whyPoints":["Pinyin & nuance"]},"pro":{"translation":"...","whyPoints":["Pinyin & nuance"]}}
            Context: "\(contextBefore.suffix(50))"
            Text: "\(text)"
            """
            stageLabel = "Adding Direct & Formal"
        } else {
            prompt = """
            Spoken version already generated: "\(colloquial)"
            Now translate the original text into 2 distinct English styles (do not repeat the spoken version verbatim):
            1) concise (简洁直接): ultra-short, punchy, direct
            2) pro (职场专业): polite, polished, workplace-ready
            Give 1 short Chinese note for each (use 「」 instead of ASCII quotes).
            Keep reasoning ultra-brief and output ONLY compact valid JSON immediately:
            {"concise":{"english":"...","whyPoints":["..."]},"pro":{"english":"...","whyPoints":["..."]}}
            Context: "\(contextBefore.suffix(50))"
            Text: "\(text)"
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
        Text: "\(text)"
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
            if raw.contains("\"hasError\":false") || raw.contains("\"hasError\": false") {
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
        Text: "\(text)"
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
            if raw.contains("\"hasError\":false") || raw.contains("\"hasError\": false") {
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
            logParts.append("【模型思考过程】\n" + String(reasoningBuf.suffix(1200)))
        }
        if !contentBuf.isEmpty {
            if !reasoningBuf.isEmpty {
                logParts.append("【正在输出】\n" + String(contentBuf.suffix(700)))
            } else {
                logParts.append(String(contentBuf.suffix(1400)))
            }
        }
        let liveText = logParts.joined(separator: "\n\n")

        let phase: String
        if !isStreaming {
            phase = "\(stageLabel) · 已完成 (\(elapsed))"
        } else if isThinking {
            let thinkChars = reasoningBuf.isEmpty ? contentBuf.count : reasoningBuf.count
            phase = "\(stageLabel) · 模型思考中 (\(elapsed)，已思考 \(thinkChars) 字)"
        } else if !contentBuf.isEmpty {
            phase = "\(stageLabel) · 正在流式输出 (\(elapsed))"
        } else {
            phase = "\(stageLabel) · 连接模型等待首字 (\(elapsed))…"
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
        let noThinkKey = "openai:\(endpoint.absoluteString):\(modelName)"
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
            req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: bodyObj)

        let startedAt = Date()
        onProgress(AIStreamProgress(phase: "\(stageLabel) · 连接模型中…", liveText: "", isThinking: false, isStreaming: true))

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
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "HTTP \(http.statusCode) \(snippet)"])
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
        guard let url = URL(string: "\(trimmedBase)/api/chat") else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "Ollama 地址格式无效"])
        }
        let modelName = config.ollamaModel.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !modelName.isEmpty else {
            throw NSError(domain: "LingoKey", code: 400, userInfo: [NSLocalizedDescriptionKey: "请先在偏好设置选择或填写本地 Ollama 模型"])
        }

        let noThinkKey = "ollama:\(modelName)"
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
        onProgress(AIStreamProgress(phase: "\(stageLabel) · 本地 Ollama 推理中…", liveText: "", isThinking: false, isStreaming: true))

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
            throw NSError(domain: "LingoKey", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: "Ollama HTTP \(http.statusCode) \(snippet)"])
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

        guard let quoteRegex = try? NSRegularExpression(pattern: "\"([A-Za-z][^\"\\n]{6,220})\"") else {
            return []
        }
        let ns = reasoning as NSString
        let matches = quoteRegex.matches(in: reasoning, range: NSRange(location: 0, length: ns.length))
        var seen = Set<String>()
        var results: [String] = []

        for m in matches.reversed() {
            let candidate = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let lower = candidate.lowercased()
            let hasHan = candidate.range(of: "\\p{Han}", options: .regularExpression) != nil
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

        guard let quoteRegex = try? NSRegularExpression(pattern: "[\"「“]([^\"」”\\n]{2,120})[\"」”]") else {
            return []
        }
        let ns = reasoning as NSString
        let matches = quoteRegex.matches(in: reasoning, range: NSRange(location: 0, length: ns.length))
        var seen = Set<String>()
        var results: [String] = []

        for m in matches.reversed() {
            let candidate = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let hasHan = candidate.range(of: "\\p{Han}", options: .regularExpression) != nil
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
        if let regex = try? NSRegularExpression(pattern: "<think>[\\s\\S]*?</think>", options: [.caseInsensitive]) {
            text = regex.stringByReplacingMatches(in: text, range: NSRange(location: 0, length: (text as NSString).length), withTemplate: "")
        }
        if let thinkStart = text.range(of: "<think>", options: .caseInsensitive),
           let keyPos = text.range(of: "\"\(expectedKey)\"") {
            if thinkStart.lowerBound < keyPos.lowerBound {
                text = "{" + String(text[keyPos.lowerBound...])
            }
        }
        text = text
            .replacingOccurrences(of: "```json", with: "")
            .replacingOccurrences(of: "```", with: "")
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
                        else if c == "\\" { escaped = true }
                        else if c == "\"" { inStr = false }
                    } else {
                        if c == "\"" { inStr = true }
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
        if let valRegex = try? NSRegularExpression(pattern: "\"(?:translation|english)\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"") {
            let ns = raw as NSString
            let matches = valRegex.matches(in: raw, range: NSRange(location: 0, length: ns.length))
            for (idx, m) in matches.prefix(3).enumerated() {
                let val = ns.substring(with: m.range(at: 1))
                    .replacingOccurrences(of: "\\\"", with: "\"")
                    .replacingOccurrences(of: "\\n", with: " ")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if !val.isEmpty {
                    out.append(BubbleCandidate(english: val, styleLabel: defaultLabels[min(idx, defaultLabels.count - 1)], nuance: defaultNuance))
                }
            }
        }
        if !out.isEmpty { return out }

        // 兜底 2：若模型无视 JSON 要求直接输出了编号列表或纯译文，剥离 <think> 后按行挽救
        var stripped = raw
        if let regex = try? NSRegularExpression(pattern: "<think>[\\s\\S]*?</think>", options: [.caseInsensitive]) {
            stripped = regex.stringByReplacingMatches(in: stripped, range: NSRange(location: 0, length: (stripped as NSString).length), withTemplate: "")
        }
        if let openThink = stripped.range(of: "<think>", options: .caseInsensitive) {
            stripped = String(stripped[..<openThink.lowerBound])
        }
        let lines = stripped.components(separatedBy: .newlines)
        for line in lines {
            var s = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if s.isEmpty || s.hasPrefix("{") || s.hasPrefix("}") || s.hasPrefix("```") { continue }
            if let numRegex = try? NSRegularExpression(pattern: "^(?:\\d+[\\.、\\)]|[-*•])\\s*") {
                s = numRegex.stringByReplacingMatches(in: s, range: NSRange(location: 0, length: (s as NSString).length), withTemplate: "")
            }
            s = s.trimmingCharacters(in: CharacterSet(charactersIn: "\"' "))
            let hasEnglish = s.range(of: "[A-Za-z]{2,}", options: .regularExpression) != nil
            let hasHan = s.range(of: "\\p{Han}", options: .regularExpression) != nil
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
            guard let regex = try? NSRegularExpression(pattern: "\"\(name)\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"") else {
                return nil
            }
            let ns = raw as NSString
            guard let m = regex.firstMatch(in: raw, range: NSRange(location: 0, length: ns.length)) else { return nil }
            let val = ns.substring(with: m.range(at: 1))
                .replacingOccurrences(of: "\\\"", with: "\"")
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
