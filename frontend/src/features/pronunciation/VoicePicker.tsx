import { useEffect, useState } from 'react';
import { chooseVoice, preferredVoiceURI, setPreferredVoice, useChineseVoices } from '../../components/SpeakButton';
import { uz } from '../../i18n/uz';

/** Lets the learner pick one of the device's Chinese voices; says plainly when there is none. */
export function VoicePicker() {
  const voices = useChineseVoices();
  const [preferred, setPreferred] = useState<string | null>(null);
  useEffect(() => setPreferred(preferredVoiceURI()), []);

  if (voices === undefined) return <p className="text-sm text-muted">{uz.pron.loadingVoice}</p>;
  if (voices.length === 0) {
    return (
      <p role="alert" className="rounded-xl2 bg-warn/10 p-3 text-sm">
        {uz.pron.noVoice}
      </p>
    );
  }
  const active = chooseVoice(voices, preferred);
  return (
    <label className="block text-sm">
      <span className="font-semibold">{uz.pron.voiceTitle}</span>
      <select
        className="mt-1 block min-h-[44px] w-full rounded-xl2 border border-border bg-surface px-3"
        value={preferred && voices.some((v) => v.voiceURI === preferred) ? preferred : ''}
        onChange={(e) => {
          const uri = e.target.value || null;
          setPreferredVoice(uri);
          setPreferred(uri);
        }}
      >
        <option value="">
          {uz.pron.voiceAuto}
          {active ? ` (${active.name})` : ''}
        </option>
        {voices.map((v) => (
          <option key={v.voiceURI} value={v.voiceURI}>
            {v.name} · {v.lang}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-xs text-muted">{uz.pron.voiceHint}</span>
    </label>
  );
}
