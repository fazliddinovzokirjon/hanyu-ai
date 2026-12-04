import { SpeakButton } from '../../components/SpeakButton';
import { uz } from '../../i18n/uz';
import type { DictionaryWord } from '../../lib/types';
import { TonedPinyin } from '../learn/content';

/**
 * Recognition card: the front shows only the characters. The answer (pinyin, meaning, example) is not
 * rendered at all until the learner reveals it — not merely hidden with CSS.
 */
export function Flashcard({ word, revealed, slowRate }: { word: DictionaryWord; revealed: boolean; slowRate: number }) {
  return (
    <div className="rounded-xl2 border border-border bg-surface p-6 text-center shadow-card">
      <p lang="zh-CN" className="font-han text-6xl leading-tight sm:text-7xl">{word.hanzi}</p>
      {revealed && (
        <div className="mt-4 border-t border-border pt-4" data-testid="card-back">
          <p className="text-2xl" lang="zh-CN">
            <TonedPinyin pinyin={word.pinyin} tones={word.tones} />
          </p>
          <div className="mt-3 flex justify-center gap-2">
            <SpeakButton text={word.hanzi} label={uz.lesson.listen(word.hanzi)} />
            <SpeakButton text={word.hanzi} rate={slowRate} label={uz.lesson.listenSlow(word.hanzi)} />
          </div>
          <p className="mt-3 text-xl font-semibold">{word.meaningUz}</p>
          <p className="mt-1 text-sm text-muted">
            {uz.lesson.pos[word.partOfSpeech] ?? word.partOfSpeech}
            {word.meaningEn ? ` · ${word.meaningEn}` : ''}
            {word.hsk3Level ? ` · ${uz.lesson.hsk(word.hsk3Level)}` : ''}
          </p>
          {word.usageNoteUz && <p className="mt-2 text-sm">{word.usageNoteUz}</p>}
          {word.examples[0] && (
            <div className="mt-4 rounded-xl2 bg-surface-2 p-3 text-left">
              <p lang="zh-CN" className="font-han text-lg">{word.examples[0].hanzi}</p>
              <p className="text-sm text-muted">{word.examples[0].pinyin}</p>
              <p className="text-sm">{word.examples[0].translationUz}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
