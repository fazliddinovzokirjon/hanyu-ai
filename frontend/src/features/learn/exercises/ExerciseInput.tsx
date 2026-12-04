import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { speak, useChineseVoice } from '../../../components/SpeakButton';
import { uz } from '../../../i18n/uz';
import type { Answer, Exercise, Solution } from '../../../lib/types';

export interface InputProps {
  exercise: Exercise;
  /** Called with a complete answer, or null while the answer is incomplete. */
  onChange: (answer: Answer | null) => void;
  /** After grading: the stored solution; inputs become read-only and show what was right. */
  solution?: Solution;
  /** Called by listening exercises when the device cannot play Chinese audio. */
  onSkip?: () => void;
  slowRate?: number;
}

/** Renders the right interaction for each of the seven exercise types. */
export function ExerciseInput(props: InputProps) {
  const { exercise } = props;
  if (exercise.type === 'MATCHING') return <MatchingInput {...props} />;
  if (exercise.type === 'SENTENCE_ORDER' || (exercise.type === 'TRANSLATION' && exercise.prompt.direction === 'UZ_ZH')) {
    return <TilesInput {...props} />;
  }
  return <ChoiceInput {...props} />;
}

// ---- choice: multiple choice, pinyin recognition, listening, fill blank, ZH→UZ translation ----------

function ChoiceInput({ exercise, onChange, solution, onSkip, slowRate = 0.7 }: InputProps) {
  const { prompt, type } = exercise;
  const [selected, setSelected] = useState<string | null>(null);
  const locked = solution !== undefined;
  const zhOptions = prompt.optionsKind === 'hanzi' || type === 'FILL_BLANK' || /[一-鿿]/.test(prompt.options?.[0]?.text ?? '');

  useEffect(() => {
    if (!locked) setSelected(null);
  }, [exercise.id, locked]);

  return (
    <div>
      {type === 'LISTENING' && <ListeningPrompt text={prompt.speak ?? ''} slowRate={slowRate} onSkip={locked ? undefined : onSkip} />}
      {prompt.hanzi && type !== 'LISTENING' && (
        <div className="mb-4 text-center" lang="zh-CN">
          <p className="font-han text-5xl leading-tight">{prompt.hanzi}</p>
          {prompt.pinyin && <p className="mt-1 text-lg text-muted">{prompt.pinyin}</p>}
        </div>
      )}
      {type === 'FILL_BLANK' && (
        <div className="mb-4 rounded-xl2 bg-surface-2 p-4 text-center">
          <p lang="zh-CN" className="font-han text-2xl">
            {prompt.hanziBefore}
            <span className="mx-1 inline-block min-w-12 border-b-2 border-brand align-baseline" aria-label="boʻsh joy">
              {' '}
            </span>
            {prompt.hanziAfter}
          </p>
          <p className="mt-1 text-muted">
            {prompt.pinyinBefore} ___ {prompt.pinyinAfter}
          </p>
          <p className="mt-2 text-sm">{prompt.translationUz}</p>
        </div>
      )}
      <div role="radiogroup" aria-label={prompt.questionUz} className="grid gap-2 sm:grid-cols-2">
        {prompt.options?.map((o) => {
          const isSelected = selected === o.id;
          const isCorrect = locked && solution?.optionId === o.id;
          const isWrongPick = locked && isSelected && !isCorrect;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={locked}
              onClick={() => {
                setSelected(o.id);
                onChange({ optionId: o.id });
              }}
              className={`min-h-[52px] rounded-xl2 border-2 px-4 py-3 text-left transition
                ${zhOptions ? 'font-han text-xl' : ''}
                ${isCorrect ? 'border-jade bg-jade/10' : isWrongPick ? 'border-brand bg-brand/10' : isSelected ? 'border-brand' : 'border-border bg-surface hover:border-brand/60'}`}
              lang={zhOptions ? 'zh-CN' : undefined}
            >
              <span className="flex items-center justify-between gap-2">
                <span>{o.text}</span>
                {isCorrect && <Icon name="check" className="h-5 w-5 shrink-0 text-jade" />}
                {isWrongPick && <Icon name="close" className="h-5 w-5 shrink-0 text-brand" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ListeningPrompt({ text, slowRate, onSkip }: { text: string; slowRate: number; onSkip?: () => void }) {
  const voice = useChineseVoice();
  return (
    <div className="mb-5 flex flex-col items-center gap-3">
      <div className="flex gap-3">
        <button
          type="button"
          disabled={!voice}
          onClick={() => voice && speak(voice, text)}
          className="flex h-20 w-20 items-center justify-center rounded-full bg-brand text-brand-fg shadow-card disabled:opacity-40"
          aria-label={uz.exercise.playAudio}
        >
          <Icon name="speaker" className="h-9 w-9" />
        </button>
        <button
          type="button"
          disabled={!voice}
          onClick={() => voice && speak(voice, text, slowRate)}
          className="flex h-20 items-center justify-center rounded-full border border-border px-5 disabled:opacity-40"
          aria-label={uz.exercise.playSlow}
        >
          {uz.exercise.playSlow}
        </button>
      </div>
      {voice === null && (
        <div role="note" className="max-w-md text-center text-sm">
          <p>{uz.exercise.noVoiceListening}</p>
          {onSkip && (
            <button type="button" onClick={onSkip} className="mt-2 min-h-[44px] font-semibold text-brand">
              {uz.exercise.skipNoVoice}
            </button>
          )}
          <p className="text-muted">{uz.exercise.skipNote}</p>
        </div>
      )}
    </div>
  );
}

// ---- matching ----------------------------------------------------------------------------------

function MatchingInput({ exercise, onChange, solution }: InputProps) {
  const { left = [], right = [], rightKind } = exercise.prompt;
  const [pairs, setPairs] = useState<Record<string, string>>({});
  const [active, setActive] = useState<string | null>(left[0]?.id ?? null);
  const locked = solution !== undefined;

  useEffect(() => {
    if (!locked) {
      setPairs({});
      setActive(left[0]?.id ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.id, locked]);

  const numberOf = (leftId: string) => left.findIndex((l) => l.id === leftId) + 1;
  const leftFor = (rightId: string) => Object.keys(pairs).find((k) => pairs[k] === rightId);

  const assign = (rightId: string) => {
    if (!active) return;
    const next = { ...pairs };
    for (const k of Object.keys(next)) if (next[k] === rightId) delete next[k];
    next[active] = rightId;
    setPairs(next);
    const firstFree = left.find((l) => !next[l.id]);
    setActive(firstFree?.id ?? null);
    onChange(Object.keys(next).length === left.length ? { pairs: next } : null);
  };

  return (
    <div>
      <p className="mb-2 text-sm text-muted" aria-live="polite">
        {uz.exercise.matched(Object.keys(pairs).length, left.length)}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2" role="group" aria-label={uz.exercise.leftColumn}>
          {left.map((l, i) => {
            const ok = locked && solution?.pairs?.[l.id] === pairs[l.id];
            return (
              <button
                key={l.id}
                type="button"
                disabled={locked}
                aria-pressed={active === l.id}
                onClick={() => setActive(l.id)}
                className={`flex min-h-[52px] w-full items-center gap-2 rounded-xl2 border-2 px-3 py-2 text-left
                  ${locked ? (ok ? 'border-jade bg-jade/10' : 'border-brand bg-brand/10') : active === l.id ? 'border-brand bg-brand/5' : pairs[l.id] ? 'border-jade/60' : 'border-border bg-surface'}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">
                  {i + 1}
                </span>
                <span lang="zh-CN" className="font-han text-xl">{l.text}</span>
              </button>
            );
          })}
        </div>
        <div className="space-y-2" role="group" aria-label={uz.exercise.rightColumn}>
          {right.map((r) => {
            const owner = leftFor(r.id);
            return (
              <button
                key={r.id}
                type="button"
                disabled={locked || !active}
                onClick={() => assign(r.id)}
                className={`flex min-h-[52px] w-full items-center gap-2 rounded-xl2 border-2 px-3 py-2 text-left disabled:cursor-default
                  ${owner ? 'border-jade/60' : 'border-border bg-surface'}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">
                  {owner ? numberOf(owner) : ''}
                </span>
                <span className={rightKind === 'pinyin' ? 'text-lg' : ''}>{r.text}</span>
              </button>
            );
          })}
        </div>
      </div>
      {!locked && Object.keys(pairs).length > 0 && (
        <button
          type="button"
          onClick={() => {
            setPairs({});
            setActive(left[0]?.id ?? null);
            onChange(null);
          }}
          className="mt-3 min-h-[44px] text-sm font-semibold text-brand"
        >
          {uz.exercise.clear}
        </button>
      )}
    </div>
  );
}

// ---- tiles: sentence order and UZ→ZH translation --------------------------------------------------

function TilesInput({ exercise, onChange, solution }: InputProps) {
  const { tokens = [], translationUz, direction } = exercise.prompt;
  const [chosen, setChosen] = useState<string[]>([]);
  const locked = solution !== undefined;
  const byId = useMemo(() => new Map(tokens.map((t) => [t.id, t])), [tokens]);
  const requireAll = exercise.type === 'SENTENCE_ORDER';

  useEffect(() => {
    if (!locked) setChosen([]);
  }, [exercise.id, locked]);

  const update = (next: string[]) => {
    setChosen(next);
    const complete = requireAll ? next.length === tokens.length : next.length > 0;
    onChange(complete ? { tokenIds: next } : null);
  };

  return (
    <div>
      <div className="mb-4 rounded-xl2 bg-surface-2 p-4">
        <p className={direction === 'UZ_ZH' ? 'text-lg font-medium' : ''}>{translationUz}</p>
      </div>
      <p className="mb-1 text-sm font-semibold">{uz.exercise.yourAnswer}</p>
      <div
        className="flex min-h-[64px] flex-wrap gap-2 rounded-xl2 border-2 border-dashed border-border p-2"
        aria-label={uz.exercise.yourAnswer}
        role="group"
      >
        {chosen.length === 0 && <span className="self-center px-2 text-sm text-muted">{uz.exercise.tapToBuild}</span>}
        {chosen.map((id) => {
          const t = byId.get(id)!;
          return (
            <button
              key={id}
              type="button"
              disabled={locked}
              aria-label={uz.exercise.removeTile(t.text)}
              onClick={() => update(chosen.filter((c) => c !== id))}
              className="rounded-xl border border-brand/50 bg-surface px-3 py-1.5 text-center"
            >
              <span lang="zh-CN" className="block font-han text-xl">{t.text}</span>
              <span className="block text-xs text-muted">{t.pinyin}</span>
            </button>
          );
        })}
      </div>
      <p className="mb-1 mt-4 text-sm font-semibold">{uz.exercise.tileBank}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={uz.exercise.tileBank}>
        {tokens.map((t) => {
          const used = chosen.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              disabled={locked || used}
              aria-label={uz.exercise.addTile(t.text)}
              onClick={() => update([...chosen, t.id])}
              className={`rounded-xl border px-3 py-1.5 text-center transition ${used ? 'border-border opacity-30' : 'border-border bg-surface hover:border-brand'}`}
            >
              <span lang="zh-CN" className="block font-han text-xl">{t.text}</span>
              <span className="block text-xs text-muted">{t.pinyin}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Human-readable correct answer for the feedback panel. */
export function correctAnswerText(exercise: Exercise, solution: Solution): string {
  const p = exercise.prompt;
  if (solution.optionId) return p.options?.find((o) => o.id === solution.optionId)?.text ?? '';
  if (solution.pairs) {
    return Object.entries(solution.pairs)
      .map(([l, r]) => `${p.left?.find((x) => x.id === l)?.text} — ${p.right?.find((x) => x.id === r)?.text}`)
      .join('; ');
  }
  if (solution.sequences?.[0]) return solution.sequences[0].join('') + (solution.pinyin ? ` (${solution.pinyin})` : '');
  return '';
}
