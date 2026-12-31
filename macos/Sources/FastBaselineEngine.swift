import Cocoa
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
            ("\\bnow\\s+still\\s+(so\\s+many|many|a\\s+lot\\s+of)\\b", "there are still $1", "now still → there are still：表达\"现在还有很多\"用 There be 句型，不逐字直译 now still"),
            ("\\bnow\\s+still\\s+have\\b", "still have", "now still have → still have：still 已包含\"至今仍\"之意，不与 now 叠加"),
            ("\\bthe\\s+one\\s+in\\s+(?:the\\s+)?internet\\s+versions\\b", "the online versions", "the one in internet versions → the online versions：\"网上的版本\"直接用 online versions，去掉多余的 the one in"),
            ("\\bin\\s+(?:the\\s+)?internet\\b", "online", "in internet → online：表示\"在网上\"直接用 online，不说 in internet"),
            ("\\bthere\\s+have\\b", "there are", "there have → there are：英文表达\"有/存在\"用 There be，不能用 there have"),
            ("\\bvery\\s+like\\b", "really like", "very like → really like：very 不能直接修饰动词 like，需用 really"),
            ("\\bdiscuss\\s+about\\b", "discuss", "discuss about → discuss：discuss 是及物动词，直接接宾语不加 about"),
            ("\\breturn\\s+back\\b", "return", "return back → return：return 本身已含\"回来\"，不加 back"),
            ("\\bmore\\s+detail\\b", "in more detail", "more detail → in more detail：作状语修饰动作时需补介词 in"),
            ("\\bif\\s+have\\b", "if you have", "if have → if you have：英文条件从句不能省略主语 you"),
            ("\\balready\\s+send\\b", "already sent", "already send → already sent：已完成动作需用过去式/过去分词 sent"),
            ("\\blook\\s+forward\\s+to\\s+hear\\b", "look forward to hearing", "to hear → to hearing：look forward to 的 to 是介词，后接动词 -ing"),
            ("\\bcan\\s+not\\b", "cannot", "can not → cannot：表示\"不能\"习惯连写为 cannot"),
            ("\\bin\\s+yesterday\\b", "yesterday", "in yesterday → yesterday：yesterday 前不加介词 in"),
            ("\\bopen\\s+the\\s+light\\b", "turn on the light", "open the light → turn on the light：开关电器用 turn on/off，不用 open"),
            ("\\bhow\\s+to\\s+say\\b", "how do you say", "how to say → how do you say：独立问句需补全助动词 do 和主语"),
            ("\\baccording\\s+to\\s+my\\s+opinion\\b", "in my opinion", "according to my opinion → in my opinion：\"在我看来\"固定用 in my opinion"),
            ("\\bdo\\s+a\\s+decision\\b", "make a decision", "do a decision → make a decision：\"做决定\"固定搭配动词 make")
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
                reasons.append("\(badWord) → \(guess)：修正英文单词拼写")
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
        req.httpBody = "text=\(encoded)&language=en-US&disabledRules=WHITESPACE_RULE,UPPERCASE_SENTENCE_START".data(using: .utf8)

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
            reasons.insert("\(orig) → \(best)：\(hint)", at: 0)
        }

        let resultStr = mutable as String
        guard resultStr.lowercased() != text.lowercased() else { return nil }
        return (resultStr, Array(reasons.prefix(2)))
    }

    /// 极速中文→英文机翻保底（实测国内直连可用）：并发竞速 有道移动翻译 / Google clients5 / Google gtx / MyMemory
    func translateChineseBaseline(_ text: String) async -> [BubbleCandidate] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let cacheKey = "zh2en:\(trimmed)"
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
                let stillHasHan = valid.range(of: "\\p{Han}", options: .regularExpression) != nil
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
        let cacheKey = "en2zh:\(trimmed)"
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
                      valid.range(of: "\\p{Han}", options: .regularExpression) != nil else {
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
            .replacingOccurrences(of: "&quot;", with: "\"")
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
        req.httpBody = "inputtext=\(encoded)&type=\(typeParam)".data(using: .utf8)

        guard let (data, resp) = try? await fastSession.data(for: req),
              let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode),
              let html = String(data: data, encoding: .utf8) else {
            return nil
        }

        guard let ulRegex = try? NSRegularExpression(pattern: "<ul\\s+id=\"translateResult\">([\\s\\S]*?)</ul>", options: [.caseInsensitive]),
              let ulMatch = ulRegex.firstMatch(in: html, range: NSRange(location: 0, length: (html as NSString).length)) else {
            return nil
        }
        let ulInner = (html as NSString).substring(with: ulMatch.range(at: 1))
        guard let liRegex = try? NSRegularExpression(pattern: "<li>([\\s\\S]*?)</li>", options: [.caseInsensitive]) else {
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
              let url = URL(string: "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=\(tl)&q=\(encoded)") else {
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
              let url = URL(string: "https://api.mymemory.translated.net/get?q=\(encoded)&langpair=\(pair)") else {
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
              let url = URL(string: "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=\(tl)&dt=t&q=\(encoded)") else {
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
