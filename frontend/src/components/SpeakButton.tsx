import { useEffect, useState } from 'react';
import { Icon } from './Icon';

const VOICE_KEY = 'hanyu.voice';
const VOICE_EVENT = 'hanyu-voice-change';

/** The voice the learner picked (per device, localStorage); null = automatic. */
export function preferredVoiceURI(): string | null {
  try {
    return window.localStorage.getItem(VOICE_KEY);
  } catch {
    return null;
  }
}

export function setPreferredVoice(uri: string | null) {
  try {
    if (uri) window.localStorage.setItem(VOICE_KEY, uri);
    else window.localStorage.removeItem(VOICE_KEY);
  } catch {
    /* storage blocked — the choice lasts for this page only */
  }
  window.dispatchEvent(new Event(VOICE_EVENT));
}

/**
 * All Chinese voices on this device (Web Speech API). `undefined` while voices load, `[]` when the
 * device has none. No recorded audio is bundled; this is the documented client-side TTS.
 */
export function useChineseVoices(): SpeechSynthesisVoice[] | undefined {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setVoices([]);
      return;
    }
    const synth = window.speechSynthesis;
    const pick = () => {
      const all = synth.getVoices();
      if (all.length === 0) return;
      setVoices(all.filter((v) => /^zh/i.test(v.lang) || /^cmn/i.test(v.lang)));
    };
    pick();
    synth.addEventListener('voiceschanged', pick);
    const fallback = setTimeout(() => setVoices((v) => (v === undefined ? [] : v)), 1500);
    return () => {
      synth.removeEventListener('voiceschanged', pick);
      clearTimeout(fallback);
    };
  }, []);

  return voices;
}

/** Mainland voice first (zh-CN), unless the learner chose another one. */
export function chooseVoice(voices: SpeechSynthesisVoice[], preferred: string | null): SpeechSynthesisVoice | null {
  return (
    (preferred ? voices.find((v) => v.voiceURI === preferred) : undefined) ??
    voices.find((v) => /^(zh|cmn)[-_](CN|Hans)/i.test(v.lang)) ??
    voices[0] ??
    null
  );
}

/** The voice to read Chinese with. `undefined` while voices load, `null` when the device has none. */
export function useChineseVoice(): SpeechSynthesisVoice | null | undefined {
  const voices = useChineseVoices();
  const [preferred, setPreferred] = useState<string | null>(() => (typeof window === 'undefined' ? null : preferredVoiceURI()));
  useEffect(() => {
    const onChange = () => setPreferred(preferredVoiceURI());
    window.addEventListener(VOICE_EVENT, onChange);
    return () => window.removeEventListener(VOICE_EVENT, onChange);
  }, []);
  if (voices === undefined) return undefined;
  return chooseVoice(voices, preferred);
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
