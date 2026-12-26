import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { answerError, normalizeNumber, SECTIONS, UNKNOWN, visibleQuestions, type Answer, type Draft, type Question, type SectionId } from '../app/questions.ts';
import type { WageLine } from '../engine/types.ts';
import { Icon } from './icons.tsx';
import { Segmented, Term, useText } from './parts.tsx';

function Wages({ value, onChange }: { value: WageLine[]; onChange: (v: WageLine[]) => void }): ReactNode {
  const { t } = useText();
  const lines = value.length > 0 ? value : [{ label: t('wageDefault'), amount: '' }];
  const patch = (i: number, p: Partial<WageLine>): void => onChange(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <div className="wages">
      {lines.map((l, i) => (
        <div key={i} className="wage">
          <input aria-label={t('wageLabel')} value={l.label} maxLength={80} onChange={(e) => patch(i, { label: e.target.value })} />
          <input aria-label={t('wageAmount')} className="num" dir="ltr" inputMode="decimal" placeholder="1000.000" value={l.amount} onChange={(e) => patch(i, { amount: normalizeNumber(e.target.value) })} />
          <label className="check"><input type="checkbox" checked={l.expense ?? false} onChange={(e) => patch(i, { expense: e.target.checked })} />{t('wageExpense')}</label>
          {lines.length > 1 && <button type="button" className="plain" onClick={() => onChange(lines.filter((_, j) => j !== i))}>{t('wageRemove')}</button>}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...lines, { label: '', amount: '' }])}>{t('wageAdd')}</button>
    </div>
  );
}

export function Field({ q, value, onChange }: { q: Question; value: Answer | undefined; onChange: (v: Answer | undefined) => void }): ReactNode {
  const { t, v } = useText();
  const error = answerError(q, value);
  const describe = `why-${q.id}${error ? ` err-${q.id}` : ''}`;
  const group = q.kind === 'tri' || q.kind === 'choice' || q.kind === 'wages';
  const text = typeof value === 'string' && value !== UNKNOWN ? value : '';

  let control: ReactNode;
  if (q.kind === 'tri') {
    control = <Segmented name={q.id} value={value === true ? 'yes' : value === false ? 'no' : value === UNKNOWN ? UNKNOWN : undefined}
      options={[{ value: 'yes', label: t('yes') }, { value: 'no', label: t('no') }, { value: UNKNOWN, label: t('dontKnow') }]}
      onChange={(x) => onChange(x === 'yes' ? true : x === 'no' ? false : UNKNOWN)} />;
  } else if (q.kind === 'choice') {
    const options = (q.options ?? []).map((o) => ({ value: o.value, label: v(o.label) }));
    control = <Segmented name={q.id} value={text || (value === UNKNOWN ? UNKNOWN : undefined)}
      options={q.required ? options : [...options, { value: UNKNOWN, label: t('dontKnow') }]} onChange={onChange} />;
  } else if (q.kind === 'wages') {
    control = <Wages value={Array.isArray(value) ? value : []} onChange={onChange} />;
  } else {
    control = (
      <div className="inline">
        <input id={`q-${q.id}`} type={q.kind === 'date' ? 'date' : 'text'} dir={q.kind === 'date' ? undefined : 'ltr'} className="num"
          inputMode={q.kind === 'int' ? 'numeric' : q.kind === 'money' ? 'decimal' : undefined} min="1940-01-01" max="2100-12-31"
          placeholder={q.kind === 'money' ? '1000.000' : undefined}
          value={text} aria-describedby={describe} aria-invalid={error !== null}
          onChange={(e) => onChange(e.target.value === '' ? undefined : q.kind === 'date' ? e.target.value : normalizeNumber(e.target.value))} />
        {!q.required && <label className="check"><input type="checkbox" checked={value === UNKNOWN} onChange={(e) => onChange(e.target.checked ? UNKNOWN : undefined)} />{t('dontKnow')}</label>}
      </div>
    );
  }
  const unanswered = q.required && (value === undefined || value === '');
  const head = <>{v(q.label)}{' '}{unanswered && <span className="needed">{t('required')}</span>}</>;
  const body = (
    <>
      {q.term && <Term id={q.term} />}
      <p id={`why-${q.id}`} className="muted small">{v(q.why)}</p>
      {control}
      {error && <p id={`err-${q.id}`} className="bad small" role="alert">{v(error)}</p>}
    </>
  );
  return group
    ? <fieldset id={`f-${q.id}`} className="question" aria-describedby={describe}><legend>{head}</legend>{body}</fieldset>
    : <div id={`f-${q.id}`} className="question"><label htmlFor={`q-${q.id}`}>{head}</label>{body}</div>;
}

export function QuestionsTab({ draft, section, target, onSection, onReached, onChange, onDone }: {
  draft: Draft; section: SectionId; target: Question | null;
  onSection: (s: SectionId) => void; onReached: () => void; onChange: (d: Draft) => void; onDone: () => void;
}): ReactNode {
  const { t, v, colon } = useText();
  const visible = visibleQuestions(draft.answers);

  // Retour demandé depuis une liste : la section est déjà ouverte, on place le curseur sur la question.
  useEffect(() => {
    if (!target) return;
    const box = document.getElementById(`f-${target.id}`);
    box?.scrollIntoView({ block: 'center' });
    box?.querySelector<HTMLElement>('input')?.focus();
    onReached();
  }, [target, onReached]);

  const index = SECTIONS.findIndex((s) => s.id === section);
  const following = SECTIONS[index + 1];
  const previous = SECTIONS[index - 1];
  const answer = (q: Question, x: Answer | undefined): void => {
    const answers = { ...draft.answers };
    if (x === undefined) delete answers[q.id];
    else answers[q.id] = x;
    onChange({ ...draft, answers });
  };
  const move = (to: SectionId): void => {
    onSection(to);
    document.getElementById('panel')?.scrollIntoView();
  };
  return (
    <div className="questions">
      <nav aria-label={t('tabQuestions')}>
        <ol>
          {SECTIONS.map((s) => {
            const list = visible.filter((q) => q.section === s.id);
            const done = list.filter((q) => draft.answers[q.id] !== undefined).length;
            return (
              <li key={s.id}>
                <button type="button" aria-current={s.id === section ? 'step' : undefined} onClick={() => move(s.id)}>
                  <span>{v(s.title)} <bdi dir="ltr" className="num muted small">{done}/{list.length}</bdi></span>
                  <span className="fill" style={{ '--done': list.length === 0 ? 0 : done / list.length } as CSSProperties} />
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="form" key={section}>
        <h2>{v((SECTIONS[index] as (typeof SECTIONS)[number]).title)}</h2>
        {visible.filter((q) => q.section === section).map((q) => <Field key={q.id} q={q} value={draft.answers[q.id]} onChange={(x) => answer(q, x)} />)}
        <div className="actions">
        {previous && <button type="button" className="flip" onClick={() => move(previous.id)}><Icon name="prev" />{t('previous')}</button>}
        <button type="button" className="primary flip" onClick={() => (following ? move(following.id) : onDone())}>
          {following ? `${t('next')}${colon}${v(following.title)}` : t('toResult')}<Icon name={following ? 'next' : 'check'} />
        </button>
        </div>
      </div>
    </div>
  );
}
