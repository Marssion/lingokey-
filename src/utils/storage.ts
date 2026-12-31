import type { ImePreferences, SavedPhrase } from '../types/ime';

const PHRASES_KEY = 'lingokey_saved_phrases_v1';
const PREFS_KEY = 'lingokey_preferences_v1';

export const DEFAULT_PREFERENCES: ImePreferences = {
  autoTriggerDelayMs: 500,
  shortcutScheme: 'cmd-num',
  preferredTone: 'natural',
  accentVoice: 'en-US',
  autoSpeakOnCommit: false,
  grammarSensitivity: 'grammar_and_style',
  llmProvider: 'gemini',
  llmModel: 'gemini-helium',
};

export const INITIAL_PHRASES: SavedPhrase[] = [
  {
    id: 'seed-1',
    source: '我今天可能要晚点到办公室，路上有点堵车',
    english: "I'm running a bit behind this morning—traffic is pretty backed up.",
    styleLabel: '地道口语',
    note: '用 running a bit behind 替代直译 will be late，自然地道且不显生硬',
    keyHighlight: 'running a bit behind',
    type: 'translation',
    mastered: false,
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'seed-2',
    source: '这个问题我先记下来，晚点查清楚再同步给你',
    english: "Let me look into this and circle back to you once I have an update.",
    styleLabel: '职场专业',
    note: 'circle back to you 是北美科技公司高频职场表达',
    keyHighlight: 'circle back to you',
    type: 'translation',
    mastered: false,
    createdAt: Date.now() - 86400000,
  },
  {
    id: 'seed-3',
    source: 'I very like this design, it help me save many time.',
    english: 'I really like this design—it saves me a lot of time.',
    styleLabel: '语法纠错',
    note: 'very 不能直接修饰动词 like，应使用 really；不可数名词 time 搭配 a lot of',
    keyHighlight: 'really like / a lot of time',
    type: 'grammar',
    mastered: true,
    createdAt: Date.now() - 3600000 * 5,
  },
];

export function loadPreferences(): ImePreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<ImePreferences>) };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: ImePreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPhrases(): SavedPhrase[] {
  try {
    const raw = localStorage.getItem(PHRASES_KEY);
    if (!raw) return INITIAL_PHRASES;
    const parsed = JSON.parse(raw) as SavedPhrase[];
    return Array.isArray(parsed) ? parsed : INITIAL_PHRASES;
  } catch {
    return INITIAL_PHRASES;
  }
}

export function savePhrases(phrases: SavedPhrase[]): void {
  try {
    localStorage.setItem(PHRASES_KEY, JSON.stringify(phrases));
  } catch {
    // ignore storage quota errors
  }
}
