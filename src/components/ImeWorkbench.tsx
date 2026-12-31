import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eraser,
  Sparkles,
  Undo2,
  Volume2,
} from 'lucide-react';
import { APP_CONTEXT_META, type QuickScenario } from '../data/presets';
import type {
  ActiveSegment,
  AppContextId,
  GrammarIssue,
  ImeAnalysisResult,
  ImeMode,
  ImePreferences,
  KeyPhraseItem,
  SavedPhrase,
  TranslationCandidate,
} from '../types/ime';
import { detectActiveSegment, getShortcutPrefix } from '../utils/imeDetection';
import { speakEnglish } from '../utils/speech';
import { ImeCandidateBar } from './ImeCandidateBar';
import { LearningDeck } from './LearningDeck';

interface ImeWorkbenchProps {
  preferences: ImePreferences;
  savedPhrases: SavedPhrase[];
  onSavePhrase: (phrase: Omit<SavedPhrase, 'id' | 'createdAt' | 'mastered'>) => void;
  onOpenModelSettings: () => void;
}

const INITIAL_EDITOR_TEXT =
  'Hi Sarah, 这个方案整体很棒，但我们可能需要多两天时间来补齐边界测试。';

export function ImeWorkbench({
  preferences,
  savedPhrases,
  onSavePhrase,
  onOpenModelSettings,
}: ImeWorkbenchProps) {
  const [appContext, setAppContext] = useState<AppContextId>('slack');
  const [imeMode, setImeMode] = useState<ImeMode>('auto');
  const [text, setText] = useState(INITIAL_EDITOR_TEXT);
  const [selection, setSelection] = useState<{ start: number; end: number }>({
    start: INITIAL_EDITOR_TEXT.length,
    end: INITIAL_EDITOR_TEXT.length,
  });

  const [activeSegment, setActiveSegment] = useState<ActiveSegment | null>(null);
  const [result, setResult] = useState<ImeAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [lastUndoSnapshot, setLastUndoSnapshot] = useState<string | null>(null);
  const [commitBanner, setCommitBanner] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);
  const [todayCommits, setTodayCommits] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isComposingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastAnalyzedKeyRef = useRef<string>('');
  const suppressNextAutoRef = useRef(false);

  const savedEnglishSet = useMemo(
    () => new Set(savedPhrases.map((p) => p.english)),
    [savedPhrases],
  );

  const wordCount = useMemo(() => {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    const enWords = trimmed.match(/[A-Za-z0-9'-]+/g)?.length ?? 0;
    const zhChars = trimmed.match(/[\u4e00-\u9fff]/g)?.length ?? 0;
    return enWords + zhChars;
  }, [text]);

  const showToast = useCallback((msg: string) => {
    setCommitBanner(msg);
    window.setTimeout(() => {
      setCommitBanner((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const runAnalysis = useCallback(
    async (
      segment: ActiveSegment,
      fullTextSnapshot: string,
      currentContext: AppContextId,
      prefs: ImePreferences,
      force = false,
    ) => {
      const requestKey = `${prefs.llmProvider}:${prefs.llmModel}:${segment.detectedLang}:${currentContext}:${prefs.preferredTone}:${prefs.grammarSensitivity}:${segment.text}`;
      if (!force && requestKey === lastAnalyzedKeyRef.current) {
        return;
      }
      lastAnalyzedKeyRef.current = requestKey;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      setDismissed(false);
      setSelectedIndex(0);

      try {
        const endpoint =
          segment.detectedLang === 'zh' ? '/api/ime/translate' : '/api/ime/grammar';
        const payload =
          segment.detectedLang === 'zh'
            ? {
                text: segment.text,
                contextBefore: fullTextSnapshot.slice(0, segment.start),
                appContext: currentContext,
                preferredTone: prefs.preferredTone,
                providerId: prefs.llmProvider,
                modelId: prefs.llmModel,
              }
            : {
                text: segment.text,
                appContext: currentContext,
                sensitivity: prefs.grammarSensitivity,
                providerId: prefs.llmProvider,
                modelId: prefs.llmModel,
              };

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || '请求语言引擎失败，请稍后重试。');
        }

        if (!controller.signal.aborted) {
          setResult(data as ImeAnalysisResult);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error ? err.message : '无法连接 LingoKey 引擎，请检查网络或配置。';
        setError(message);
        setResult(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  // Detect active segment and schedule debounced IME analysis
  useEffect(() => {
    if (isComposingRef.current) return;

    const segment = detectActiveSegment(text, selection.start, selection.end, imeMode);
    setActiveSegment(segment);

    if (!segment) {
      setResult(null);
      setError(null);
      setLoading(false);
      lastAnalyzedKeyRef.current = '';
      return;
    }

    if (suppressNextAutoRef.current) {
      suppressNextAutoRef.current = false;
      return;
    }

    if (preferences.autoTriggerDelayMs <= 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!isComposingRef.current) {
        void runAnalysis(segment, text, appContext, preferences, false);
      }
    }, preferences.autoTriggerDelayMs);

    return () => window.clearTimeout(timer);
  }, [text, selection.start, selection.end, imeMode, appContext, preferences, runAnalysis]);

  const replaceSegmentInEditor = useCallback(
    (replacement: string, seg: ActiveSegment) => {
      setLastUndoSnapshot(text);
      const before = text.slice(0, seg.start);
      const after = text.slice(seg.end);

      // Ensure clean spacing when inserting English after a Latin word/punctuation without space
      const needsLeadingSpace =
        before.length > 0 &&
        /[A-Za-z0-9,.;:!?]$/.test(before) &&
        !/^[\s,.;:!?]/.test(replacement);
      const normalized = needsLeadingSpace ? ` ${replacement}` : replacement;

      const nextText = `${before}${normalized}${after}`;
      const nextCaret = before.length + normalized.length;

      suppressNextAutoRef.current = true;
      lastAnalyzedKeyRef.current = '';
      setText(nextText);
      setSelection({ start: nextCaret, end: nextCaret });
      setResult(null);
      setDismissed(true);
      setTodayCommits((c) => c + 1);

      if (preferences.autoSpeakOnCommit) {
        speakEnglish(replacement, preferences.accentVoice);
      }

      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [text, preferences.autoSpeakOnCommit, preferences.accentVoice],
  );

  const handleCommitTranslation = useCallback(
    (candidate: TranslationCandidate) => {
      if (!activeSegment) return;
      replaceSegmentInEditor(candidate.english, activeSegment);
      showToast(`已上屏：${candidate.styleLabel}表达`);
    },
    [activeSegment, replaceSegmentInEditor, showToast],
  );

  const handleCommitGrammarFull = useCallback(
    (replacement: string, label: string, _note: string) => {
      if (!activeSegment) return;
      replaceSegmentInEditor(replacement, activeSegment);
      showToast(`已应用：${label}`);
    },
    [activeSegment, replaceSegmentInEditor, showToast],
  );

  const handleCommitGrammarIssue = useCallback(
    (issue: GrammarIssue) => {
      if (!activeSegment) return;
      const segText = text.slice(activeSegment.start, activeSegment.end);
      const idx = segText.indexOf(issue.original);
      if (idx === -1) {
        showToast('未在当前段落中找到该片段，可点击下方一键替换整句');
        return;
      }

      setLastUndoSnapshot(text);
      const patchStart = activeSegment.start + idx;
      const patchEnd = patchStart + issue.original.length;
      const nextText = `${text.slice(0, patchStart)}${issue.suggestion}${text.slice(patchEnd)}`;
      const nextCaret = patchStart + issue.suggestion.length;

      lastAnalyzedKeyRef.current = '';
      setText(nextText);
      setSelection({ start: nextCaret, end: nextCaret });
      setTodayCommits((c) => c + 1);
      showToast(`已修正：${issue.original} → ${issue.suggestion}`);

      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(nextCaret, nextCaret);
        }
      });
    },
    [activeSegment, text, showToast],
  );

  const getActiveCandidateCount = useCallback((): number => {
    if (!result || dismissed) return 0;
    if (result.kind === 'translate') return result.candidates.length;
    const hasUpgrade =
      result.nativeUpgrade.trim() &&
      result.nativeUpgrade.trim() !== result.correctedText.trim();
    if (result.hasIssues && hasUpgrade) return 2;
    return 1;
  }, [result, dismissed]);

  const commitByIndex = useCallback(
    (idx: number) => {
      if (!result || dismissed || !activeSegment) return;
      if (result.kind === 'translate') {
        const cand = result.candidates[idx];
        if (cand) handleCommitTranslation(cand);
        return;
      }
      // Grammar result rows
      const rows: Array<{ text: string; label: string; note: string }> = [];
      const showUpgradeSeparately =
        result.nativeUpgrade.trim() &&
        result.nativeUpgrade.trim() !== result.correctedText.trim();
      if (result.hasIssues) {
        rows.push({
          text: result.correctedText,
          label: '语法修正版',
          note: result.summary,
        });
      }
      if (showUpgradeSeparately || !result.hasIssues) {
        rows.push({
          text: result.nativeUpgrade,
          label: '母语地道润色',
          note: result.nativeUpgradeNote,
        });
      }
      const chosen = rows[idx];
      if (chosen) {
        handleCommitGrammarFull(chosen.text, chosen.label, chosen.note);
      }
    },
    [result, dismissed, activeSegment, handleCommitTranslation, handleCommitGrammarFull],
  );

  const handleManualAnalyze = useCallback(() => {
    const seg = detectActiveSegment(text, selection.start, selection.end, imeMode);
    if (!seg) {
      showToast('请先输入一段中文或英文内容');
      return;
    }
    setActiveSegment(seg);
    setDismissed(false);
    void runAnalysis(seg, text, appContext, preferences, true);
  }, [text, selection.start, selection.end, imeMode, appContext, preferences, runAnalysis, showToast]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isComposingRef.current) return;

    // ⌘ + Enter or Ctrl + Enter: immediate analyze
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleManualAnalyze();
      return;
    }

    const candidateCount = getActiveCandidateCount();
    if (candidateCount === 0) return;

    // Shortcut ⌘1~4 or ⌥1~4 (support e.code Digit1-4 so macOS Option special chars work reliably)
    const isModifierMatch =
      preferences.shortcutScheme === 'cmd-num'
        ? (e.metaKey || e.ctrlKey) && !e.altKey
        : e.altKey && !e.metaKey && !e.ctrlKey;

    if (isModifierMatch && /^Digit[1-4]$/.test(e.code)) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (idx < candidateCount) {
        e.preventDefault();
        commitByIndex(idx);
        return;
      }
    }

    // Tab commits currently highlighted candidate
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      commitByIndex(selectedIndex);
      return;
    }

    // Escape dismisses candidate panel
    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissed(true);
      return;
    }

    // Arrow navigation inside candidates when single line or Alt held
    const isSingleLine = !text.includes('\n');
    if ((isSingleLine || e.altKey) && e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % candidateCount);
      return;
    }
    if ((isSingleLine || e.altKey) && e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + candidateCount) % candidateCount);
    }
  };

  const handleApplyScenario = (scenario: QuickScenario) => {
    setAppContext(scenario.appContext);
    setImeMode('auto');
    setText(scenario.text);
    const end = scenario.text.length;
    setSelection({ start: end, end });
    setDismissed(false);
    lastAnalyzedKeyRef.current = '';
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(end, end);
      }
    });
  };

  const handleUndoCommit = () => {
    if (lastUndoSnapshot === null) return;
    suppressNextAutoRef.current = true;
    setText(lastUndoSnapshot);
    const end = lastUndoSnapshot.length;
    setSelection({ start: end, end });
    setLastUndoSnapshot(null);
    showToast('已撤销上次上屏替换');
  };

  const handleCopyDocument = async () => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDoc(true);
      window.setTimeout(() => setCopiedDoc(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveTranslation = (cand: TranslationCandidate, source: string) => {
    onSavePhrase({
      source,
      english: cand.english,
      styleLabel: cand.styleLabel,
      note: cand.nuance,
      keyHighlight: cand.keyHighlight,
      type: 'translation',
    });
    showToast('已收藏到短语本');
  };

  const handleSaveGrammar = (source: string, english: string, note: string) => {
    onSavePhrase({
      source,
      english,
      styleLabel: '语法纠错',
      note,
      type: 'grammar',
    });
    showToast('已收录到纠错本');
  };

  const handleSaveKeyPhrase = (item: KeyPhraseItem) => {
    onSavePhrase({
      source: item.meaning,
      english: item.phrase,
      styleLabel: '地道词块',
      note: `${item.ipa} · 例句：${item.example}`,
      keyHighlight: item.phrase,
      type: 'phrase',
    });
    showToast(`已收藏词块：${item.phrase}`);
  };

  const currentAppMeta = APP_CONTEXT_META[appContext];
  const prefix = getShortcutPrefix(preferences.shortcutScheme);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Interactive Mac IME Stage (8 columns on 1440px desktop) */}
      <div className="lg:col-span-8 space-y-4">
        {/* Workspace Toolbar: Target Mac App & IME Mode */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(['slack', 'mail', 'notes'] as AppContextId[]).map((ctx) => (
              <button
                key={ctx}
                type="button"
                onClick={() => setAppContext(ctx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  appContext === ctx
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {APP_CONTEXT_META[ctx].name}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'auto', label: '智能中英双语' },
                { id: 'zh-to-en', label: '强制中译英' },
                { id: 'en-grammar', label: '强制英文纠错' },
              ] as Array<{ id: ImeMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setImeMode(m.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  imeMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Simulated macOS Application Window + Menu Bar Indicator */}
        <div className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
          {/* Simulated macOS Top Menu Bar Strip */}
          <div className="px-4 py-1.5 border-b border-slate-200/70 bg-slate-100/80 flex items-center justify-between gap-3 text-[11px] text-slate-600">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0">
                {currentAppMeta.name}
              </span>
              <span className="hidden sm:inline text-slate-400 truncate">
                保持原系统拼音输入法不变 · 光标旁自动弹出英文学习气泡
              </span>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="font-mono text-slate-500 whitespace-nowrap">简体拼音</span>
              <span className="text-slate-300" aria-hidden="true">
                |
              </span>
              <button
                type="button"
                onClick={onOpenModelSettings}
                className="font-mono font-semibold text-[#0071E3] hover:underline whitespace-nowrap shrink-0"
                title="LingoKey 菜单栏气泡助手 · 点击切换大模型"
              >
                LK · {preferences.llmModel}
              </button>
            </div>
          </div>

          {/* macOS Window Titlebar */}
          <div className="px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-black/10" />
                <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-black/10" />
                <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-black/10" />
              </div>
              <span className="text-xs font-medium text-slate-700 truncate">
                {currentAppMeta.windowTitle}
              </span>
            </div>

            <div className="text-xs text-slate-500 whitespace-nowrap shrink-0">
              {currentAppMeta.subtitle}
            </div>
          </div>

          {/* Active App Input Box */}
          <div className="p-5">
            <div className="mb-2 text-xs font-medium text-slate-400">
              {currentAppMeta.inputLabel}
            </div>
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setSelection({
                  start: e.target.selectionStart,
                  end: e.target.selectionEnd,
                });
                setDismissed(false);
              }}
              onSelect={(e) => {
                const target = e.currentTarget;
                setSelection({
                  start: target.selectionStart,
                  end: target.selectionEnd,
                });
              }}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={(e) => {
                isComposingRef.current = false;
                const target = e.currentTarget;
                setText(target.value);
                setSelection({
                  start: target.selectionStart,
                  end: target.selectionEnd,
                });
              }}
              onKeyDown={handleKeyDown}
              rows={6}
              placeholder={currentAppMeta.placeholder}
              aria-label="LingoKey 英语学习输入区"
              className="w-full resize-y min-h-[156px] text-[16px] leading-[1.7] text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
            />
          </div>

          {/* Editor Footer Action Bar */}
          <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-slate-500 min-w-0">
              <span className="tabular-nums whitespace-nowrap shrink-0">{wordCount} 词/字</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              {commitBanner ? (
                <span className="text-emerald-700 font-medium truncate">{commitBanner}</span>
              ) : activeSegment ? (
                <span className="truncate">
                  {activeSegment.detectedLang === 'zh'
                    ? `已识别中文子句，按 Tab 或 ${prefix}1–4 一键替换`
                    : `已识别英文段落，按 Tab 一键应用修改建议`}
                </span>
              ) : (
                <span className="truncate">输入中文翻译地道英文，输入英文自动检查语法</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {lastUndoSnapshot !== null && (
                <button
                  type="button"
                  onClick={handleUndoCommit}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  撤销替换
                </button>
              )}

              <button
                type="button"
                onClick={() => speakEnglish(text, preferences.accentVoice)}
                disabled={!text.trim()}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 rounded-lg transition-colors"
                title="朗读全文"
                aria-label="朗读全文"
              >
                <Volume2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleCopyDocument}
                disabled={!text.trim()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copiedDoc ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedDoc ? '已复制' : '复制全文'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setText('');
                  setSelection({ start: 0, end: 0 });
                  setResult(null);
                  setError(null);
                  setActiveSegment(null);
                  lastAnalyzedKeyRef.current = '';
                  textareaRef.current?.focus();
                }}
                disabled={!text}
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 disabled:opacity-40 rounded-lg transition-colors"
                title="清空输入"
                aria-label="清空输入"
              >
                <Eraser className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleManualAnalyze}
                disabled={loading || !text.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0062C4] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                立即分析 ⌘↩
              </button>
            </div>
          </div>
        </div>

        {/* Floating macOS IME Candidate Window */}
        {!dismissed && (
          <ImeCandidateBar
            activeSegment={activeSegment}
            result={result}
            loading={loading}
            error={error}
            selectedIndex={selectedIndex}
            onSelectIndex={setSelectedIndex}
            preferences={preferences}
            savedEnglishSet={savedEnglishSet}
            onCommitTranslation={handleCommitTranslation}
            onCommitGrammarFull={handleCommitGrammarFull}
            onCommitGrammarIssue={handleCommitGrammarIssue}
            onSaveTranslation={handleSaveTranslation}
            onSaveGrammar={handleSaveGrammar}
            onRetry={handleManualAnalyze}
            onDismiss={() => setDismissed(true)}
          />
        )}
      </div>

      {/* Right-Side Learning Companion Deck (4 columns) */}
      <div className="lg:col-span-4">
        <LearningDeck
          result={dismissed ? null : result}
          preferences={preferences}
          savedEnglishSet={savedEnglishSet}
          onSaveKeyPhrase={handleSaveKeyPhrase}
          onApplyScenario={handleApplyScenario}
          todayCommits={todayCommits}
          savedCount={savedPhrases.length}
        />
      </div>
    </div>
  );
}
