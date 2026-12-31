export type AppContextId = 'mail' | 'slack' | 'notes';

export type ImeMode = 'auto' | 'zh-to-en' | 'en-grammar';

export type PreferredTone = 'natural' | 'professional' | 'concise' | 'academic';

export type ShortcutScheme = 'cmd-num' | 'opt-num';

export type GrammarSensitivity = 'grammar_only' | 'grammar_and_style';

export type AccentVoice = 'en-US' | 'en-GB';

export interface TranslationCandidate {
  english: string;
  styleLabel: string;
  nuance: string;
  keyHighlight: string;
}

export interface KeyPhraseItem {
  phrase: string;
  ipa: string;
  meaning: string;
  example: string;
}

export interface TranslateResult {
  kind: 'translate';
  sourceText: string;
  candidates: TranslationCandidate[];
  keyPhrases: KeyPhraseItem[];
  pitfallTip: string;
}

export type GrammarIssueCategory = 'grammar' | 'chinglish' | 'word_choice' | 'spelling';

export interface GrammarIssue {
  original: string;
  suggestion: string;
  category: GrammarIssueCategory;
  categoryLabel: string;
  explanation: string;
}

export interface GrammarResult {
  kind: 'grammar';
  sourceText: string;
  hasIssues: boolean;
  isNatural: boolean;
  correctedText: string;
  nativeUpgrade: string;
  nativeUpgradeNote: string;
  summary: string;
  issues: GrammarIssue[];
  keyTakeaway: string;
}

export type ImeAnalysisResult = TranslateResult | GrammarResult;

export interface ActiveSegment {
  text: string;
  start: number;
  end: number;
  detectedLang: 'zh' | 'en';
}

export interface SavedPhrase {
  id: string;
  source: string;
  english: string;
  styleLabel: string;
  note: string;
  keyHighlight?: string;
  type: 'translation' | 'grammar' | 'phrase';
  mastered: boolean;
  createdAt: number;
}

export type LlmProviderId =
  | 'gemini'
  | 'teleai'
  | 'deepseek'
  | 'openai'
  | 'qwen'
  | 'zhipu'
  | 'custom';

export interface LlmProviderInfo {
  id: LlmProviderId;
  name: string;
  vendor: string;
  protocol: 'gemini' | 'openai-compatible';
  baseUrlDisplay: string;
  defaultModel: string;
  presetModels: string[];
  configured: boolean;
  envKeys: string[];
  docUrl?: string;
  notes: string;
}

export interface ImePreferences {
  autoTriggerDelayMs: number; // 0 means manual only
  shortcutScheme: ShortcutScheme;
  preferredTone: PreferredTone;
  accentVoice: AccentVoice;
  autoSpeakOnCommit: boolean;
  grammarSensitivity: GrammarSensitivity;
  llmProvider: LlmProviderId;
  llmModel: string;
}
