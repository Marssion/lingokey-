import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  CornerDownLeft,
  RefreshCw,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActiveSegment,
  GrammarIssue,
  GrammarResult,
  ImeAnalysisResult,
  ImePreferences,
  TranslateResult,
  TranslationCandidate,
} from '../types/ime';
import { getShortcutPrefix } from '../utils/imeDetection';
import { speakEnglish } from '../utils/speech';

interface ImeCandidateBarProps {
  activeSegment: ActiveSegment | null;
  result: ImeAnalysisResult | null;
  loading: boolean;
  error: string | null;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  preferences: ImePreferences;
  savedEnglishSet: Set<string>;
  onCommitTranslation: (candidate: TranslationCandidate) => void;
  onCommitGrammarFull: (replacement: string, label: string, note: string) => void;
  onCommitGrammarIssue: (issue: GrammarIssue) => void;
  onSaveTranslation: (candidate: TranslationCandidate, source: string) => void;
  onSaveGrammar: (source: string, english: string, note: string) => void;
  onRetry: () => void;
  onDismiss: () => void;
}

export function ImeCandidateBar({
  activeSegment,
  result,
  loading,
  error,
  selectedIndex,
  onSelectIndex,
  preferences,
  savedEnglishSet,
  onCommitTranslation,
  onCommitGrammarFull,
  onCommitGrammarIssue,
  onSaveTranslation,
  onSaveGrammar,
  onRetry,
  onDismiss,
}: ImeCandidateBarProps) {
  const prefix = getShortcutPrefix(preferences.shortcutScheme);

  if (!activeSegment && !loading && !result && !error) {
    return null;
  }

  return (
    <div
      className="mac-candidate-panel rounded-xl bg-white/95 backdrop-blur-md overflow-hidden transition-opacity duration-150"
      role="region"
      aria-label="LingoKey 候选框"
    >
      {/* Candidate Header Bar */}
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-slate-200/80 bg-slate-50/70">
        <div className="flex items-center gap-2.5 min-w-0 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0">
            {activeSegment?.detectedLang === 'en' || result?.kind === 'grammar'
              ? '英文语法检查'
              : '中文地道翻译候选'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="truncate text-slate-500" title={activeSegment?.text}>
            {activeSegment ? `「${activeSegment.text}」` : '分析当前输入'}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500">
          <span className="hidden sm:inline whitespace-nowrap">
            <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[11px] text-slate-700">
              Tab
            </kbd>{' '}
            采纳首项
          </span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline whitespace-nowrap">
            <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[11px] text-slate-700">
              {prefix}1–4
            </kbd>{' '}
            一键上屏
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-200/60 transition-colors"
            title="关闭候选框 (Esc)"
            aria-label="关闭候选框"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="p-3 space-y-2" aria-busy="true" aria-label="正在生成英文建议">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-slate-50/80 animate-pulse"
            >
              <div className="w-8 h-5 rounded bg-slate-200/80 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 bg-slate-200/80 rounded w-3/4" />
                <div className="h-2.5 bg-slate-200/60 rounded w-2/5" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm text-red-700 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重试
          </button>
        </div>
      )}

      {/* Chinese -> English Candidates */}
      {!loading && !error && result?.kind === 'translate' && (
        <TranslateCandidateList
          result={result}
          prefix={prefix}
          selectedIndex={selectedIndex}
          onSelectIndex={onSelectIndex}
          accentVoice={preferences.accentVoice}
          savedEnglishSet={savedEnglishSet}
          onCommit={onCommitTranslation}
          onSave={onSaveTranslation}
        />
      )}

      {/* English Grammar Check Candidates */}
      {!loading && !error && result?.kind === 'grammar' && (
        <GrammarCandidateList
          result={result}
          prefix={prefix}
          selectedIndex={selectedIndex}
          onSelectIndex={onSelectIndex}
          accentVoice={preferences.accentVoice}
          savedEnglishSet={savedEnglishSet}
          onCommitFull={onCommitGrammarFull}
          onCommitIssue={onCommitGrammarIssue}
          onSaveGrammar={onSaveGrammar}
        />
      )}
    </div>
  );
}

function TranslateCandidateList({
  result,
  prefix,
  selectedIndex,
  onSelectIndex,
  accentVoice,
  savedEnglishSet,
  onCommit,
  onSave,
}: {
  result: TranslateResult;
  prefix: string;
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  accentVoice: ImePreferences['accentVoice'];
  savedEnglishSet: Set<string>;
  onCommit: (candidate: TranslationCandidate) => void;
  onSave: (candidate: TranslationCandidate, source: string) => void;
}) {
  if (result.candidates.length === 0) {
    return (
      <div className="px-4 py-4 text-sm text-slate-500">
        暂未生成候选表达，请尝试输入完整的中文短语或句子。
      </div>
    );
  }

  return (
    <div className="p-2 divide-y divide-slate-100">
      {result.candidates.map((cand, index) => {
        const isActive = index === selectedIndex;
        const isSaved = savedEnglishSet.has(cand.english);

        return (
          <div
            key={`${cand.english}-${index}`}
            onMouseEnter={() => onSelectIndex(index)}
            className={`group flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg transition-colors duration-100 cursor-pointer ${
              isActive ? 'bg-[#0071E3]/[0.07]' : 'hover:bg-slate-50'
            }`}
            onClick={() => onCommit(cand)}
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <kbd
                className={`mac-kbd mt-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 border transition-colors ${
                  isActive
                    ? 'bg-[#0071E3] text-white border-[#0071E3]'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                {prefix}
                {index + 1}
              </kbd>

              <div className="min-w-0 flex-1">
                <div className="text-[15px] leading-snug font-medium text-slate-900 break-words">
                  {cand.english}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{cand.styleLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{cand.nuance}</span>
                  {cand.keyHighlight && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-[#0071E3]">
                        {cand.keyHighlight}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div
              className="flex items-center gap-1 shrink-0 pt-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => speakEnglish(cand.english, accentVoice)}
                className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 rounded-md transition-colors"
                title="朗读英文发音"
                aria-label={`朗读 ${cand.english}`}
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onSave(cand, result.sourceText)}
                className={`p-1.5 rounded-md transition-colors ${
                  isSaved
                    ? 'text-[#0071E3] bg-[#0071E3]/10'
                    : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200/70'
                }`}
                title={isSaved ? '已加入短语本' : '收藏到短语本'}
                aria-label={isSaved ? '已加入短语本' : '收藏到短语本'}
              >
                {isSaved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onCommit(cand)}
                className={`ml-0.5 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#0071E3] text-white hover:bg-[#0062C4]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                上屏
                <CornerDownLeft className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function GrammarCandidateList({
  result,
  prefix,
  selectedIndex,
  onSelectIndex,
  accentVoice,
  savedEnglishSet,
  onCommitFull,
  onCommitIssue,
  onSaveGrammar,
}: {
  result: GrammarResult;
  prefix: string;
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  accentVoice: ImePreferences['accentVoice'];
  savedEnglishSet: Set<string>;
  onCommitFull: (replacement: string, label: string, note: string) => void;
  onCommitIssue: (issue: GrammarIssue) => void;
  onSaveGrammar: (source: string, english: string, note: string) => void;
}) {
  const showUpgradeSeparately =
    result.nativeUpgrade.trim() &&
    result.nativeUpgrade.trim() !== result.correctedText.trim();

  const rows: Array<{
    text: string;
    label: string;
    note: string;
    badgeType: 'fix' | 'upgrade';
  }> = [];

  if (result.hasIssues) {
    rows.push({
      text: result.correctedText,
      label: '语法修正版',
      note: result.summary,
      badgeType: 'fix',
    });
  }

  if (showUpgradeSeparately || !result.hasIssues) {
    rows.push({
      text: result.nativeUpgrade,
      label: '母语地道润色',
      note: result.nativeUpgradeNote || '更贴近英文母语者的自然表达',
      badgeType: 'upgrade',
    });
  }

  return (
    <div className="divide-y divide-slate-100">
      {/* Status Summary Row */}
      <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-2 text-xs">
          {result.hasIssues ? (
            <>
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-semibold text-amber-800">{result.summary}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold text-emerald-800">{result.summary}</span>
            </>
          )}
        </div>
        {result.issues.length > 0 && (
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            共 {result.issues.length} 处修改点
          </span>
        )}
      </div>

      {/* Quick Individual Issue Patches */}
      {result.issues.length > 0 && (
        <div className="px-4 py-2.5 bg-slate-50/50 space-y-2">
          {result.issues.map((issue, idx) => (
            <div
              key={`${issue.original}-${idx}`}
              className="flex items-start justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-red-700">{issue.categoryLabel}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="line-through text-red-600/90 font-mono">
                    {issue.original}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className="font-semibold text-emerald-700 font-mono">
                    {issue.suggestion}
                  </span>
                </div>
                <p className="text-slate-600 leading-relaxed">{issue.explanation}</p>
              </div>
              <button
                type="button"
                onClick={() => onCommitIssue(issue)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-3 h-3" />
                修正此项
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Full Sentence One-Key Replacement Rows */}
      <div className="p-2 space-y-1">
        {rows.map((row, index) => {
          const isActive = index === selectedIndex;
          const isSaved = savedEnglishSet.has(row.text);

          return (
            <div
              key={`${row.label}-${index}`}
              onMouseEnter={() => onSelectIndex(index)}
              onClick={() => onCommitFull(row.text, row.label, row.note)}
              className={`flex items-start justify-between gap-3 px-3 py-2.5 rounded-lg transition-colors duration-100 cursor-pointer ${
                isActive ? 'bg-[#0071E3]/[0.07]' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <kbd
                  className={`mac-kbd mt-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 border ${
                    isActive
                      ? 'bg-[#0071E3] text-white border-[#0071E3]'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {prefix}
                  {index + 1}
                </kbd>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] leading-snug font-medium text-slate-900 break-words">
                    {row.text}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{row.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{row.note}</span>
                  </div>
                </div>
              </div>

              <div
                className="flex items-center gap-1 shrink-0 pt-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => speakEnglish(row.text, accentVoice)}
                  className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 rounded-md transition-colors"
                  title="朗读修改后句子"
                  aria-label="朗读修改后句子"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onSaveGrammar(result.sourceText, row.text, row.note)}
                  className={`p-1.5 rounded-md transition-colors ${
                    isSaved
                      ? 'text-[#0071E3] bg-[#0071E3]/10'
                      : 'text-slate-400 hover:text-slate-800 hover:bg-slate-200/70'
                  }`}
                  title={isSaved ? '已加入短语本' : '收藏到短语本'}
                  aria-label={isSaved ? '已加入短语本' : '收藏到短语本'}
                >
                  {isSaved ? (
                    <BookmarkCheck className="w-3.5 h-3.5" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onCommitFull(row.text, row.label, row.note)}
                  className={`ml-0.5 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#0071E3] text-white hover:bg-[#0062C4]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  一键替换
                  <CornerDownLeft className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
