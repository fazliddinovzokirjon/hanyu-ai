import { SpeakButton } from '../../components/SpeakButton';
import { useCurrentUserOptional } from '../auth/AuthContext';
import { uz } from '../../i18n/uz';
import type { Section, Sentence, Word } from '../../lib/types';

/** Tone colour classes (tone 5 = neutral). Colour is never the only signal: pinyin marks remain. */
const TONE_CLASS = ['', 'text-tone1', 'text-tone2', 'text-tone3', 'text-tone4', 'text-muted'];

function useAudioPrefs() {
  const user = useCurrentUserOptional();
  return { slow: Math.min(user?.settings.audioSpeed ?? 1, 0.8), showPinyin: user?.settings.showPinyin ?? true };
}

/** Pinyin with each syllable coloured by its tone. */
export function TonedPinyin({ pinyin, tones }: { pinyin: string; tones: number[] }) {
  const syllables = pinyin.split(' ');
  if (syllables.length !== tones.length) return <span>{pinyin}</span>;
  return (
    <span>
      {syllables.map((s, i) => (
        <span key={i} className={TONE_CLASS[tones[i] ?? 5]}>
          {s}
          {i < syllables.length - 1 ? ' ' : ''}
        </span>
      ))}
    </span>
  );
}

export function WordCard({ word }: { word: Word }) {
  const { slow } = useAudioPrefs();
  return (
    <li className="rounded-xl2 border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1" lang="zh-CN">
          <p className="font-han text-3xl leading-tight">{word.hanzi}</p>
          <p className="mt-1 text-lg">
            <TonedPinyin pinyin={word.pinyin} tones={word.tones} />
          </p>
        </div>
        <div className="flex gap-1.5">
          <SpeakButton text={word.hanzi} label={uz.lesson.listen(word.hanzi)} />
          <SpeakButton text={word.hanzi} rate={slow} label={uz.lesson.listenSlow(word.hanzi)} />
        </div>
      </div>
      <p className="mt-2 font-medium">{word.meaningUz}</p>
      <p className="mt-0.5 text-sm text-muted">
        {uz.lesson.pos[word.partOfSpeech] ?? word.partOfSpeech}
        {word.meaningEn ? ` · ${word.meaningEn}` : ''}
        {word.hsk3Level ? ` · ${uz.lesson.hsk(word.hsk3Level)}` : ''}
      </p>
      {word.usageNoteUz && <p className="mt-2 text-sm">{word.usageNoteUz}</p>}
      {word.examples.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-border pt-3">
          {word.examples.slice(0, 1).map((s) => (
            <SentenceRow key={s.id} sentence={s} compact />
          ))}
        </ul>
      )}
    </li>
  );
}

export function SentenceRow({ sentence, compact = false }: { sentence: Sentence; compact?: boolean }) {
  const { showPinyin } = useAudioPrefs();
  return (
    <li className={`flex items-start gap-3 ${compact ? '' : 'rounded-xl2 border border-border bg-surface p-4'}`}>
      <div className="min-w-0 flex-1">
        <p lang="zh-CN" className={`font-han ${compact ? 'text-lg' : 'text-xl'}`}>
          {sentence.hanzi}
        </p>
        {showPinyin && <p className="text-muted">{sentence.pinyin}</p>}
        <p className={compact ? 'text-sm' : ''}>{sentence.translationUz}</p>
      </div>
      <SpeakButton text={sentence.hanzi} label={uz.lesson.listen(sentence.hanzi)} />
    </li>
  );
}

export function SectionView({ section }: { section: Section }) {
  const { body } = section;
  return (
    <div>
      <h3 className="text-lg font-semibold">{section.titleUz}</h3>
      {body.introUz && <p className="mt-2">{body.introUz}</p>}
      {section.kind === 'TEXT' && (
        <div className="mt-2 space-y-2 leading-relaxed">
          {body.paragraphs?.map((p, i) => <p key={i}>{p}</p>)}
          {body.bullets && (
            <ul className="list-disc space-y-1.5 pl-5">
              {body.bullets.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          )}
        </div>
      )}
      {section.kind === 'TIP' && (
        <p className="mt-2 rounded-xl2 border border-warn/40 bg-warn/10 p-4 leading-relaxed">{body.text}</p>
      )}
      {section.kind === 'TABLE' && (
        <div className="mt-3 -mx-1 overflow-x-auto px-1">
          <table className="w-full min-w-[20rem] border-collapse text-left text-sm">
            <thead>
              <tr>
                {body.columns?.map((c) => (
                  <th key={c} scope="col" className="border-b border-border px-2 py-2 font-semibold">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.rows?.map((r, i) => (
                <tr key={i} className="align-top">
                  {r.map((cell, j) => (
                    <td key={j} className={`border-b border-border px-2 py-2 ${j === 1 ? 'font-medium' : ''}`}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {body.captionUz && <p className="mt-2 text-sm text-muted">{body.captionUz}</p>}
        </div>
      )}
      {section.kind === 'WORDS' && (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {section.words.map((w) => <WordCard key={w.id} word={w} />)}
        </ul>
      )}
      {section.kind === 'EXAMPLES' && (
        <ul className="mt-3 space-y-3">
          {section.sentences.map((s) => <SentenceRow key={s.id} sentence={s} />)}
        </ul>
      )}
    </div>
  );
}
