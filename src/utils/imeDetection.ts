import type { ActiveSegment, ImeMode } from '../types/ime';

const CJK_REGEX = /[\u4e00-\u9fff]/;
const ENGLISH_WORD_REGEX = /[A-Za-z]{2,}/g;

/**
 * Extracts the active clause or selection around the cursor for bilingual IME analysis.
 * - If text is selected, analyzes the selected range.
 * - Otherwise inspects the paragraph containing the cursor.
 * - If the clause immediately touching/preceding the cursor contains Chinese characters,
 *   isolates that contiguous Chinese clause so one-key commit replaces ONLY the Chinese part.
 * - Otherwise treats the active paragraph as English for grammar & Chinglish checking.
 */
export function detectActiveSegment(
  fullText: string,
  selectionStart: number,
  selectionEnd: number,
  mode: ImeMode,
): ActiveSegment | null {
  if (!fullText.trim()) return null;

  // 1. Explicit selection takes priority
  if (selectionEnd > selectionStart) {
    const selected = fullText.slice(selectionStart, selectionEnd);
    const trimmed = selected.trim();
    if (!trimmed) return null;
    const leadingSpaces = selected.length - selected.trimStart().length;
    const trailingSpaces = selected.length - selected.trimEnd().length;
    const start = selectionStart + leadingSpaces;
    const end = selectionEnd - trailingSpaces;
    const hasCjk = CJK_REGEX.test(trimmed);
    const detectedLang: 'zh' | 'en' =
      mode === 'zh-to-en' ? 'zh' : mode === 'en-grammar' ? 'en' : hasCjk ? 'zh' : 'en';
    return { text: trimmed, start, end, detectedLang };
  }

  const cursor = Math.min(Math.max(0, selectionStart), fullText.length);

  // Find paragraph boundaries around cursor
  const prevNewline = fullText.lastIndexOf('\n', Math.max(0, cursor - 1));
  const paraStart = prevNewline === -1 ? 0 : prevNewline + 1;
  const nextNewline = fullText.indexOf('\n', cursor);
  const paraEnd = nextNewline === -1 ? fullText.length : nextNewline;
  const paragraph = fullText.slice(paraStart, paraEnd);

  if (!paragraph.trim()) return null;

  const relCursor = cursor - paraStart;

  // Check if there is a Chinese segment in this paragraph (preferring the one at/before cursor)
  const hasCjkInPara = CJK_REGEX.test(paragraph);

  if (mode === 'zh-to-en' || (mode === 'auto' && hasCjkInPara)) {
    // Match contiguous Chinese-containing spans (allowing CJK punctuation, numbers, short inline terms like "PR" or "3点")
    const cjkClauseRegex =
      /[\u4e00-\u9fff][\u4e00-\u9fff\u3000-\u303f\uff00-\uffef0-9a-zA-Z\s,.!?;:'"\-—/()（）]*[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef?!。！？]?|[\u4e00-\u9fff]/g;

    let bestMatch: { text: string; start: number; end: number } | null = null;
    let match: RegExpExecArray | null;
    while ((match = cjkClauseRegex.exec(paragraph)) !== null) {
      const mStart = match.index;
      const mEnd = mStart + match[0].length;
      // Pick the clause that contains the cursor, or the latest clause before cursor
      if (mStart <= relCursor && relCursor <= mEnd) {
        bestMatch = { text: match[0], start: mStart, end: mEnd };
        break;
      }
      if (mEnd <= relCursor) {
        bestMatch = { text: match[0], start: mStart, end: mEnd };
      } else if (!bestMatch) {
        bestMatch = { text: match[0], start: mStart, end: mEnd };
      }
    }

    if (bestMatch) {
      const raw = bestMatch.text;
      const trimmed = raw.trim();
      if (trimmed.length >= 1) {
        const lead = raw.length - raw.trimStart().length;
        const trail = raw.length - raw.trimEnd().length;
        return {
          text: trimmed,
          start: paraStart + bestMatch.start + lead,
          end: paraStart + bestMatch.end - trail,
          detectedLang: 'zh',
        };
      }
    }

    // Fallback when forced zh-to-en mode even without CJK characters
    if (mode === 'zh-to-en') {
      const trimmed = paragraph.trim();
      const lead = paragraph.length - paragraph.trimStart().length;
      const trail = paragraph.length - paragraph.trimEnd().length;
      return {
        text: trimmed,
        start: paraStart + lead,
        end: paraEnd - trail,
        detectedLang: 'zh',
      };
    }
  }

  // English grammar check segment: active paragraph (must have at least 2 English words or >= 8 chars)
  const trimmedPara = paragraph.trim();
  const englishWords = trimmedPara.match(ENGLISH_WORD_REGEX) ?? [];
  if (mode === 'en-grammar' || englishWords.length >= 2 || trimmedPara.length >= 8) {
    const lead = paragraph.length - paragraph.trimStart().length;
    const trail = paragraph.length - paragraph.trimEnd().length;
    return {
      text: trimmedPara,
      start: paraStart + lead,
      end: paraEnd - trail,
      detectedLang: 'en',
    };
  }

  return null;
}

export function getShortcutPrefix(scheme: 'cmd-num' | 'opt-num'): string {
  return scheme === 'cmd-num' ? '⌘' : '⌥';
}
