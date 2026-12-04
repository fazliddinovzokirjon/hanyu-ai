import { useEffect, useState } from 'react';
import { Icon } from './Icon';

/**
 * Device Chinese voice (Web Speech API). This is the documented client-side TTS fallback;
 * no recorded audio is bundled yet. `undefined` while voices load, `null` when the device has none.
 */
export function useChineseVoice(): SpeechSynthesisVoice | null | undefined {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoice(null);
      return;
    }
    const pick = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length === 0) return;
      setVoice(voices.find((v) => /^zh[-_]CN/i.test(v.lang)) ?? voices.find((v) => /^zh/i.test(v.lang)) ?? null);
    };
    pick();
    window.speechSynthesis.addEventListener('voiceschanged', pick);
    const fallback = setTimeout(() => setVoice((v) => (v === undefined ? null : v)), 1500);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', pick);
      clearTimeout(fallback);
    };
  }, []);

  return voice;
}

export function speak(voice: SpeechSynthesisVoice, text: string, rate = 1) {
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice.lang;
  u.voice = voice;
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

/** If the device has no Chinese voice the button is disabled and says so — no silent failure. */
export function SpeakButton({ text, rate = 1, label, size = 'md' }: { text: string; rate?: number; label: string; size?: 'md' | 'lg' }) {
  const voice = useChineseVoice();
  const unavailable = voice === null;
  return (
    <button
      type="button"
      disabled={!voice}
      title={unavailable ? 'Qurilmada xitoycha ovoz topilmadi' : label}
      aria-label={label}
      onClick={() => voice && speak(voice, text, rate)}
      className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-full border border-border px-3 text-sm
                 text-fg transition hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-40
                 ${size === 'lg' ? 'h-16 min-w-16 px-5 text-base' : 'h-11 min-w-11'}`}
    >
      <Icon name="speaker" className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} />
      {rate < 1 && <span>{rate}×</span>}
    </button>
  );
}
