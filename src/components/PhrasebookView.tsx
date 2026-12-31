import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Eye,
  EyeOff,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AccentVoice, SavedPhrase } from '../types/ime';
import { speakEnglish } from '../utils/speech';

interface PhrasebookViewProps {
  phrases: SavedPhrase[];
  accentVoice: AccentVoice;
  onToggleMastered: (id: string) => void;
  onDeletePhrase: (id: string) => void;
  onGoToWorkbench: () => void;
}

type PhraseFilter = 'all' | 'learning' | 'mastered' | 'translation' | 'grammar';

export function PhrasebookView({
  phrases,
  accentVoice,
  onToggleMastered,
  onDeletePhrase,
  onGoToWorkbench,
}: PhrasebookViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PhraseFilter>('all');
  const [recallMode, setRecallMode] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredPhrases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return phrases.filter((item) => {
      if (filter === 'learning' && item.mastered) return false;
      if (filter === 'mastered' && !item.mastered) return false;
      if (filter === 'translation' && item.type !== 'translation' && item.type !== 'phrase')
        return false;
      if (filter === 'grammar' && item.type !== 'grammar') return false;
      if (!q) return true;
      return (
        item.english.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q)
      );
    });
  }, [phrases, query, filter]);

  const masteredCount = useMemo(
    () => phrases.filter((item) => item.mastered).length,
    [phrases],
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            地道表达与纠错本
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            共收录 {phrases.length} 条表达 · 已掌握 {masteredCount} 条 · 待巩固{' '}
            {phrases.length - masteredCount} 条
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRecallMode((prev) => !prev);
            setRevealedIds({});
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            recallMode
              ? 'bg-[#0071E3] text-white border-[#0071E3]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {recallMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          {recallMode ? '退出遮罩抽查' : '开启英文遮罩自测'}
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: '全部' },
              { id: 'learning', label: '学习中' },
              { id: 'mastered', label: '已掌握' },
              { id: 'translation', label: '中译英' },
              { id: 'grammar', label: '语法纠错' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索中文、英文或解析..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0071E3]/25 focus:border-[#0071E3]"
          />
        </div>
      </div>

      {/* Phrase List */}
      <div className="rounded-xl bg-white border border-slate-200/90 overflow-hidden">
        {filteredPhrases.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {phrases.length === 0 ? '短语本目前为空' : '没有匹配的表达记录'}
            </p>
            <p className="text-xs text-slate-500">
              在输入工作台采纳地道英文或收藏词块后，系统会自动整理到这里方便每日复盘。
            </p>
            <button
              type="button"
              onClick={onGoToWorkbench}
              className="mt-2 px-4 py-2 text-xs font-medium text-white bg-[#0071E3] hover:bg-[#0062C4] rounded-lg transition-colors whitespace-nowrap"
            >
              前往输入工作台练习
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredPhrases.map((item) => {
              const isHidden = recallMode && !revealedIds[item.id];

              return (
                <div
                  key={item.id}
                  className="px-5 py-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{item.styleLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.type === 'grammar' ? '原句纠错' : '中文原意'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(item.createdAt).toLocaleDateString('zh-CN')}
                      </span>
                    </div>

                    <p className="text-sm text-slate-600">{item.source}</p>

                    <div className="pt-0.5">
                      {isHidden ? (
                        <button
                          type="button"
                          onClick={() => toggleReveal(item.id)}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200/80 text-xs font-medium text-slate-700 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          尝试口述英文，点击显示地道答案
                        </button>
                      ) : (
                        <div className="text-[15px] font-semibold text-slate-900 leading-snug">
                          {item.english}
                        </div>
                      )}
                    </div>

                    {item.note && !isHidden && (
                      <p className="text-xs text-slate-500 leading-relaxed">{item.note}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakEnglish(item.english, accentVoice)}
                      className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                      title="朗读英文"
                      aria-label="朗读英文"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, item.english)}
                      className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                      title="复制英文"
                      aria-label="复制英文"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleMastered(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        item.mastered
                          ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                          : 'text-slate-600 bg-slate-100 hover:bg-slate-200'
                      }`}
                    >
                      {item.mastered ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Circle className="w-3.5 h-3.5" />
                      )}
                      {item.mastered ? '已掌握' : '标记掌握'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeletePhrase(item.id)}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="删除此条"
                      aria-label="删除此条"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
