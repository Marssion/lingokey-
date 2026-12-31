import type { AccentVoice } from '../types/ime';

export function speakEnglish(text: string, accent: AccentVoice = 'en-US'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const cleaned = text.trim();
  if (!cleaned) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(cleaned);
  utterance.lang = accent;
  utterance.rate = 0.96;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang === accent && /Samantha|Daniel|Alex|Karen|Google/i.test(v.name)) ||
    voices.find((v) => v.lang === accent) ||
    voices.find((v) => v.lang.startsWith('en'));

  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  window.speechSynthesis.speak(utterance);
}
