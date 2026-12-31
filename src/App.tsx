import { useEffect, useState } from 'react';
import { ImeWorkbench } from './components/ImeWorkbench';
import { MacSourceView, downloadMacSourceBundle } from './components/MacSourceView';
import { PhrasebookView } from './components/PhrasebookView';
import { PreferencesView } from './components/PreferencesView';
import type { ImePreferences, SavedPhrase } from './types/ime';
import {
  loadPhrases,
  loadPreferences,
  savePhrases,
  savePreferences,
} from './utils/storage';

type ActiveTab = 'workbench' | 'phrasebook' | 'preferences' | 'mac-source';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('mac-source');
  const [preferences, setPreferences] = useState<ImePreferences>(() => loadPreferences());
  const [phrases, setPhrases] = useState<SavedPhrase[]>(() => loadPhrases());

  useEffect(() => {
    savePreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    savePhrases(phrases);
  }, [phrases]);

  const handleSavePhrase = (
    incoming: Omit<SavedPhrase, 'id' | 'createdAt' | 'mastered'>,
  ) => {
    setPhrases((prev) => {
      if (prev.some((p) => p.english === incoming.english)) {
        return prev;
      }
      const nextItem: SavedPhrase = {
        ...incoming,
        id: `phrase-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        mastered: false,
        createdAt: Date.now(),
      };
      return [nextItem, ...prev];
    });
  };

  const handleToggleMastered = (id: string) => {
    setPhrases((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, mastered: !item.mastered } : item,
      ),
    );
  };

  const handleDeletePhrase = (id: string) => {
    setPhrases((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F8] text-[#111827]">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-[1320px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('workbench')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            LingoKey
          </button>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
            aria-label="主导航"
          >
            {(
              [
                { id: 'mac-source', label: 'Mac 客户端' },
                { id: 'workbench', label: '气泡效果演示' },
                { id: 'preferences', label: '模型与偏好' },
                { id: 'phrasebook', label: '短语本' },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-4 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-slate-900 font-semibold'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0071E3]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={downloadMacSourceBundle}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              下载 Mac 编译包
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-7">
        {activeTab === 'workbench' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
                不替换原输入法：在任意 Mac 输入框光标旁弹出英语学习气泡
              </h1>
              <p className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                实时体验气泡交互 · 点击顶部「Mac 客户端」获取本地可编译 .app
              </p>
            </div>

            <ImeWorkbench
              preferences={preferences}
              savedPhrases={phrases}
              onSavePhrase={handleSavePhrase}
              onOpenModelSettings={() => setActiveTab('preferences')}
            />
          </div>
        )}

        {activeTab === 'phrasebook' && (
          <PhrasebookView
            phrases={phrases}
            accentVoice={preferences.accentVoice}
            onToggleMastered={handleToggleMastered}
            onDeletePhrase={handleDeletePhrase}
            onGoToWorkbench={() => setActiveTab('workbench')}
          />
        )}

        {activeTab === 'preferences' && (
          <PreferencesView preferences={preferences} onChange={setPreferences} />
        )}

        {activeTab === 'mac-source' && <MacSourceView />}
      </main>
    </div>
  );
}
