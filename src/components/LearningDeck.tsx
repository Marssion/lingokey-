import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Lightbulb,
  Volume2,
} from 'lucide-react';
import { QUICK_SCENARIOS, type QuickScenario } from '../data/presets';
import type { ImeAnalysisResult, ImePreferences, KeyPhraseItem } from '../types/ime';
import { getShortcutPrefix } from '../utils/imeDetection';
import { speakEnglish } from '../utils/speech';

interface LearningDeckProps {
  result: ImeAnalysisResult | null;
  preferences: ImePreferences;
  savedEnglishSet: Set<string>;
  onSaveKeyPhrase: (item: KeyPhraseItem) => void;
  onApplyScenario: (scenario: QuickScenario) => void;
  todayCommits: number;
  savedCount: number;
}

export function LearningDeck({
  result,
  preferences,
  savedEnglishSet,
  onSaveKeyPhrase,
  onApplyScenario,
  todayCommits,
  savedCount,
}: LearningDeckProps) {
  const prefix = getShortcutPrefix(preferences.shortcutScheme);

  return (
    <aside className="space-y-6">
      {/* Contextual Learning Breakdown */}
      <section className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {result?.kind === 'translate'
              ? '地道词块拆解'
              : result?.kind === 'grammar'
                ? '语法与表达要点'
                : '实时英语学习笔记'}
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            今日上屏 {todayCommits} 次 · 短语本 {savedCount} 条
          </span>
        </div>

        <div className="p-5">
          {!result && (
            <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
              <p>
                在左侧 Mac 编辑器中输入中文或英文，LingoKey 会自动识别语种并在光标下方弹出候选框。
              </p>
              <div className="pt-2 space-y-2 text-xs text-slate-500 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <span>输入中文短语 / 句子</span>
                  <span className="text-slate-800 font-medium">4 档地道英文 + 词块解析</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>输入英文草稿</span>
                  <span className="text-slate-800 font-medium">语法纠错 + 去中式润色</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>中英混输（如 Hi team, 晚点聊）</span>
                  <span className="text-slate-800 font-medium">仅精准替换中文部分</span>
                </div>
              </div>
            </div>
          )}

          {result?.kind === 'translate' && (
            <div className="space-y-4">
              {result.keyPhrases.length > 0 && (
                <div className="divide-y divide-slate-100">
                  {result.keyPhrases.map((item, idx) => {
                    const isSaved = savedEnglishSet.has(item.phrase);
                    return (
                      <div
                        key={`${item.phrase}-${idx}`}
                        className={idx === 0 ? 'pb-3.5' : 'py-3.5'}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {item.phrase}
                              </span>
                              <span className="font-mono text-xs text-slate-400">
                                {item.ipa}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-600">{item.meaning}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => speakEnglish(item.phrase, preferences.accentVoice)}
                              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors"
                              title="朗读词块"
                              aria-label={`朗读 ${item.phrase}`}
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSaveKeyPhrase(item)}
                              className={`p-1.5 rounded-md transition-colors ${
                                isSaved
                                  ? 'text-[#0071E3] bg-[#0071E3]/10'
                                  : 'text-slate-400 hover:text-slate-800 hover:bg-slate-100'
                              }`}
                              title={isSaved ? '已收藏' : '加入短语本'}
                              aria-label={isSaved ? '已收藏' : '加入短语本'}
                            >
                              {isSaved ? (
                                <BookmarkCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                          例句：{item.example}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {result.pitfallTip && (
                <div className="pt-3.5 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">避开中式直译：</span>
                    {result.pitfallTip}
                  </div>
                </div>
              )}
            </div>
          )}

          {result?.kind === 'grammar' && (
            <div className="space-y-4">
              {result.keyTakeaway && (
                <div className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                  <BookOpen className="w-4 h-4 text-[#0071E3] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">核心语法要点：</span>
                    {result.keyTakeaway}
                  </div>
                </div>
              )}

              {result.nativeUpgradeNote && (
                <div className="pt-3.5 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                  <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-slate-900">地道进阶提示：</span>
                    {result.nativeUpgradeNote}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* One-Click Realistic Scenarios */}
      <section className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">真实场景一键试用</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {QUICK_SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onApplyScenario(item)}
              className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 group-hover:text-[#0071E3] transition-colors">
                  {item.label}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0071E3] group-hover:translate-x-0.5 transition-transform" />
              </div>
              <p className="mt-1 text-xs text-slate-500 line-clamp-1">{item.text}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Mac Shortcut Reference */}
      <section className="rounded-xl bg-white border border-slate-200/90 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Mac 快捷键速查</h2>
        <dl className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">一键采纳第 1~4 项候选上屏</dt>
            <dd className="font-mono text-slate-900 whitespace-nowrap shrink-0">
              <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50">
                {prefix} 1–4
              </kbd>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">快速上屏当前高亮候选</dt>
            <dd className="font-mono text-slate-900 whitespace-nowrap shrink-0">
              <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50">
                Tab
              </kbd>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">立即触发翻译 / 语法体检</dt>
            <dd className="font-mono text-slate-900 whitespace-nowrap shrink-0">
              <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50">
                ⌘ ↩
              </kbd>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-600">切换候选高亮 / 收起浮窗</dt>
            <dd className="font-mono text-slate-900 whitespace-nowrap shrink-0">
              <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50">
                ↑ ↓
              </kbd>{' '}
              /{' '}
              <kbd className="mac-kbd px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50">
                Esc
              </kbd>
            </dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}
