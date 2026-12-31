import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  formatLlmError,
  generateStructuredJson,
  isValidProviderId,
  listLlmProviders,
  testLlmProviderConnection,
} from './server/llmProviders';
import type { LlmProviderId } from './src/types/ime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const APP_CONTEXT_HINTS: Record<string, string> = {
  mail: 'Email writing in Apple Mail (clear, courteous, professional communication).',
  slack: 'Team chat in Slack (natural, direct, conversational workplace English).',
  notes: 'General writing in Apple Notes (versatile, clear, everyday idiomatic English).',
};

const TONE_HINTS: Record<string, string> = {
  natural: 'Prioritize everyday native conversational fluency as the #1 candidate.',
  professional: 'Prioritize polished, courteous workplace/business English as the #1 candidate.',
  concise: 'Prioritize crisp, ultra-short direct English as the #1 candidate.',
  academic: 'Prioritize articulate, precise, well-structured formal English as the #1 candidate.',
};

const TRANSLATE_GEMINI_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          english: { type: 'string', description: 'Idiomatic English text ready to insert directly' },
          styleLabel: { type: 'string', description: 'Short 4-char Chinese register label' },
          nuance: { type: 'string', description: 'Concise Chinese usage nuance under 24 chars' },
          keyHighlight: { type: 'string', description: 'Standout idiomatic phrase inside english' },
        },
        required: ['english', 'styleLabel', 'nuance', 'keyHighlight'],
      },
    },
    keyPhrases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          phrase: { type: 'string' },
          ipa: { type: 'string' },
          meaning: { type: 'string' },
          example: { type: 'string' },
        },
        required: ['phrase', 'ipa', 'meaning', 'example'],
      },
    },
    pitfallTip: { type: 'string', description: 'Concise Chinese tip avoiding Chinglish' },
  },
  required: ['candidates', 'keyPhrases', 'pitfallTip'],
};

const TRANSLATE_OPENAI_SCHEMA_HINT = `{
  "candidates": [
    {
      "english": "Idiomatic English ready to insert",
      "styleLabel": "地道口语 | 职场专业 | 简洁高效 | 高阶表达",
      "nuance": "24字以内的中文语境说明",
      "keyHighlight": "core idiomatic phrase"
    }
  ],
  "keyPhrases": [
    { "phrase": "idiom", "ipa": "/.../", "meaning": "中文释义", "example": "Short natural example." }
  ],
  "pitfallTip": "一句简短中文提醒，避开常见中式直译"
}`;

const GRAMMAR_GEMINI_SCHEMA = {
  type: 'object',
  properties: {
    hasIssues: { type: 'boolean' },
    isNatural: { type: 'boolean' },
    correctedText: { type: 'string' },
    nativeUpgrade: { type: 'string' },
    nativeUpgradeNote: { type: 'string' },
    summary: { type: 'string' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          original: { type: 'string' },
          suggestion: { type: 'string' },
          category: { type: 'string', enum: ['grammar', 'chinglish', 'word_choice', 'spelling'] },
          categoryLabel: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['original', 'suggestion', 'category', 'categoryLabel', 'explanation'],
      },
    },
    keyTakeaway: { type: 'string' },
  },
  required: [
    'hasIssues',
    'isNatural',
    'correctedText',
    'nativeUpgrade',
    'nativeUpgradeNote',
    'summary',
    'issues',
    'keyTakeaway',
  ],
};

const GRAMMAR_OPENAI_SCHEMA_HINT = `{
  "hasIssues": true,
  "isNatural": false,
  "correctedText": "Full corrected English text",
  "nativeUpgrade": "Even more natural native-speaker rewrite",
  "nativeUpgradeNote": "简短中文说明为何母语版更地道",
  "summary": "一句中文总评",
  "issues": [
    {
      "original": "exact substring from user input",
      "suggestion": "replacement substring",
      "category": "grammar | chinglish | word_choice | spelling",
      "categoryLabel": "语法错误 | 中式英语 | 用词搭配 | 拼写标点",
      "explanation": "清晰简短的中文解析"
    }
  ],
  "keyTakeaway": "一条可复用的英文语法或表达要点（中文）"
}`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/llm/providers', (_req, res) => {
    res.json({ providers: listLlmProviders() });
  });

  app.post('/api/llm/test', async (req, res) => {
    const rawProvider = req.body?.providerId;
    const providerId: LlmProviderId = isValidProviderId(rawProvider) ? rawProvider : 'gemini';
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;

    try {
      const testResult = await testLlmProviderConnection(providerId, modelId);
      return res.json(testResult);
    } catch (err: unknown) {
      const formatted = formatLlmError(err, providerId);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ime/translate', async (req, res) => {
    const rawProvider = req.body?.providerId;
    const providerId: LlmProviderId = isValidProviderId(rawProvider) ? rawProvider : 'gemini';
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;

    try {
      const { text, contextBefore = '', appContext = 'notes', preferredTone = 'natural' } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: '请输入需要翻译的中文内容。' });
      }
      const trimmedText = text.trim().slice(0, 600);
      const contextHint = APP_CONTEXT_HINTS[appContext] ?? APP_CONTEXT_HINTS.notes;
      const toneHint = TONE_HINTS[preferredTone] ?? TONE_HINTS.natural;

      const systemInstruction = `You are LingoKey, an ultra-fast, native-level macOS English-learning Input Method Engine (IME) for Chinese speakers.
Your job is to translate a Chinese input segment into 4 distinct, authentic, idiomatic English candidates that sound genuinely like an educated native English speaker (NEVER literal Chinglish).

Context: ${contextHint}
Tone preference: ${toneHint}

Rules:
- If preceding English context is provided, ensure seamless grammatical flow and capitalization (e.g., lowercase start if mid-sentence, appropriate punctuation) so inserting the candidate directly replaces the Chinese clause cleanly.
- Provide exactly 4 candidates with distinct registers:
  1. Match the user's preferred tone first (e.g. "地道口语" or "职场专业" or "简洁高效" or "学术严谨").
  2. Cover complementary registers across the remaining 3 slots (e.g. "地道口语", "职场专业", "简洁高效", "高阶表达").
- Every Chinese nuance explanation must be concise (under 24 Chinese characters) and practical.
- Extract 2 to 3 high-value English collocations/phrases from the candidates with IPA phonetic transcription, concise Chinese meaning, and one short natural example sentence.
- Write one practical pitfallTip in Chinese explaining what literal Chinglish mistake to avoid for this expression.`;

      const userPrompt =
        typeof contextBefore === 'string' && contextBefore.trim()
          ? `Preceding text in editor: "${contextBefore.trim().slice(-200)}"\nChinese segment to translate into English candidates: "${trimmedText}"`
          : `Chinese text to translate into English candidates: "${trimmedText}"`;

      const { data: parsed, usedProvider, usedModel } = await generateStructuredJson<{
        candidates: Array<{ english: string; styleLabel: string; nuance: string; keyHighlight: string }>;
        keyPhrases: Array<{ phrase: string; ipa: string; meaning: string; example: string }>;
        pitfallTip: string;
      }>({
        providerId,
        modelId,
        systemInstruction,
        userPrompt,
        geminiSchema: TRANSLATE_GEMINI_SCHEMA,
        openAiSchemaHint: TRANSLATE_OPENAI_SCHEMA_HINT,
      });

      return res.json({
        kind: 'translate',
        sourceText: trimmedText,
        candidates: (parsed.candidates ?? []).slice(0, 4),
        keyPhrases: (parsed.keyPhrases ?? []).slice(0, 3),
        pitfallTip: parsed.pitfallTip ?? '',
        usedProvider,
        usedModel,
      });
    } catch (err: unknown) {
      const formatted = formatLlmError(err, providerId);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ime/grammar', async (req, res) => {
    const rawProvider = req.body?.providerId;
    const providerId: LlmProviderId = isValidProviderId(rawProvider) ? rawProvider : 'gemini';
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;

    try {
      const { text, appContext = 'notes', sensitivity = 'grammar_and_style' } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: '请输入需要检查的英文内容。' });
      }
      const trimmedText = text.trim().slice(0, 1200);
      const contextHint = APP_CONTEXT_HINTS[appContext] ?? APP_CONTEXT_HINTS.notes;
      const sensitivityHint =
        sensitivity === 'grammar_only'
          ? 'Focus strictly on concrete grammar, tense, article, preposition, and spelling mistakes. Do not nitpick already grammatical sentences.'
          : 'Check both concrete grammar/spelling mistakes AND awkward Chinglish phrasing or unnatural collocations.';

      const systemInstruction = `You are LingoKey, a macOS English-learning Input Method Engine (IME) specialized in helping Chinese speakers write natural, error-free English.

Context: ${contextHint}
Mode: ${sensitivityHint}

Rules:
- Carefully check the English input for grammar errors, tense/agreement mistakes, missing articles, wrong prepositions, spelling mistakes, and Chinglish phrasing.
- For each issue, "original" MUST be an exact case-sensitive substring copied verbatim from the user's input so the UI can highlight and replace it inline.
- "category" must be one of: "grammar", "chinglish", "word_choice", "spelling".
- "categoryLabel" must be the corresponding Chinese label: "语法错误", "中式英语", "用词搭配", or "拼写标点".
- "explanation" must be clear, helpful Chinese explaining WHY and the rule behind it.
- "correctedText" is the clean corrected version preserving the user's intent.
- "nativeUpgrade" is an even smoother, more idiomatic native-speaker phrasing suitable for the context (even if the user's text already has zero errors).
- "nativeUpgradeNote" explains in concise Chinese what makes the native upgrade sound more authentic.
- "summary" is a crisp 1-line Chinese summary (e.g., "发现 2 处语法与中式搭配问题" or "语法完全正确，表达清晰自然").
- "keyTakeaway" is one concise reusable grammar/usage learning takeaway in Chinese.`;

      const { data: parsed, usedProvider, usedModel } = await generateStructuredJson<{
        hasIssues: boolean;
        isNatural: boolean;
        correctedText: string;
        nativeUpgrade: string;
        nativeUpgradeNote: string;
        summary: string;
        issues: Array<{
          original: string;
          suggestion: string;
          category: 'grammar' | 'chinglish' | 'word_choice' | 'spelling';
          categoryLabel: string;
          explanation: string;
        }>;
        keyTakeaway: string;
      }>({
        providerId,
        modelId,
        systemInstruction,
        userPrompt: `Check this English text:\n"${trimmedText}"`,
        geminiSchema: GRAMMAR_GEMINI_SCHEMA,
        openAiSchemaHint: GRAMMAR_OPENAI_SCHEMA_HINT,
      });

      return res.json({
        kind: 'grammar',
        sourceText: trimmedText,
        hasIssues: Boolean(parsed.hasIssues && (parsed.issues?.length ?? 0) > 0),
        isNatural: Boolean(parsed.isNatural),
        correctedText: parsed.correctedText || trimmedText,
        nativeUpgrade: parsed.nativeUpgrade || parsed.correctedText || trimmedText,
        nativeUpgradeNote: parsed.nativeUpgradeNote || '',
        summary: parsed.summary || '检查完成',
        issues: parsed.issues ?? [],
        keyTakeaway: parsed.keyTakeaway || '',
        usedProvider,
        usedModel,
      });
    } catch (err: unknown) {
      const formatted = formatLlmError(err, providerId);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LingoKey server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
