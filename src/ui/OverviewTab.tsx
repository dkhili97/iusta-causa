import { useState, type ReactNode } from 'react';
import { nameText, ownCell, type Cell, type Property } from '../app/database.ts';
import type { Facts } from '../app/facts.ts';
import type { Draft, Task } from '../app/questions.ts';
import { evidenceFor } from '../app/chances.ts';
import { buildPath } from '../app/path.ts';
import { usedRules } from '../app/summary.ts';
import type { UiKey } from '../app/strings.ts';
import type { Tab } from './places.ts';
import { book } from './data.ts';
import { useUndo } from './undo.ts';
import { Icon, type IconName } from './icons.tsx';
import { DateText, Span, useText } from './parts.tsx';
import { PropertyInput } from './PropertyInput.tsx';

function Tasks({ caseId, tasks, onChange }: { caseId: string; tasks: Task[]; onChange: (t: Task[]) => void }): ReactNode {
  const { t } = useText();
  const undo = useUndo();
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const add = (): void => {
    if (!text.trim()) return;
    onChange([...tasks, { id: crypto.randomUUID(), text: text.trim(), done: false, ...(due ? { due } : {}) }]);
    setText('');
    setDue('');
  };
  return (
    <section className="panel">
      <h2>{t('tasks')}</h2>
      <ul className="tasks">
        {tasks.map((k) => (
          <li key={k.id} className={k.done ? 'done' : ''}>
            <label className="check"><input type="checkbox" checked={k.done} onChange={(e) => onChange(tasks.map((x) => (x.id === k.id ? { ...x, done: e.target.checked } : x)))} /><span>{k.text}</span></label>
            {k.due && <DateText value={k.due} />}
            <button type="button" className="plain square" aria-label={`${t('taskRemove')} ${k.text}`} title={t('taskRemove')} onClick={() => { onChange(tasks.filter((x) => x.id !== k.id)); undo(t('removedTask'), caseId, (d) => ({ ...d, tasks: [...(d.tasks ?? []), k] })); }}><Icon name="close" /></button>
          </li>
        ))}
      </ul>
      <form className="rule-line" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input aria-label={t('taskNew')} placeholder={t('taskNew')} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        <input type="date" aria-label={t('taskDue')} title={t('taskDue')} min="1940-01-01" max="2100-12-31" value={due} onChange={(e) => setDue(e.target.value)} />
        <button type="submit" className="square" aria-label={t('taskAdd')} title={t('taskAdd')} disabled={!text.trim()}><Icon name="plus" /></button>
      </form>
    </section>
  );
}

export function OverviewTab({ draft, facts, today, properties, onChange, onTab }: {
  draft: Draft; facts: Facts; today: string; properties: Property[]; onChange: (d: Draft) => void; onTab: (t: Tab) => void;
}): ReactNode {
  const { t, lang, colon } = useText();
  const { ev, risk } = facts;
  const pending = ev ? usedRules(ev).filter((u) => u.inEstimate && u.rule.status !== 'official' && !draft.decisions[u.rule.id]).length : 0;
  const steps: { tab: Tab; icon: IconName; title: UiKey; done: boolean; text: ReactNode }[] = [
    { tab: 'questions', icon: 'questions', title: 'stepAnswer', done: ev !== null,
      text: <><progress max={facts.questions} value={facts.answered} aria-label={t('answered')} /> <bdi dir="ltr" className="num">{facts.answered}/{facts.questions}</bdi> {t('answered')}</> },
    { tab: 'procedure', icon: 'procedure', title: 'stepProcedure', done: ev !== null && facts.breaches + facts.toCheck === 0,
      text: ev ? <>{t('breaches')}{colon}<b className="num">{facts.breaches}</b> · {t('toCheck')}{colon}<b className="num">{facts.toCheck}</b></> : t('stepLocked') },
    { tab: 'rules', icon: 'rules', title: 'stepRules', done: ev !== null && pending === 0,
      text: ev ? (pending === 0 ? t('rulesDecided') : <><b className="num">{pending}</b> {t('rulesPending')}</>) : t('stepLocked') },
    { tab: 'estimate', icon: 'estimate', title: 'stepEstimate', done: false,
      text: risk ? <><Span min={risk.min} max={risk.max} /> {t('dinar')}</> : t('stepLocked') },
  ];
  const path = buildPath(draft, today, book);
  steps.unshift({ tab: 'path', icon: 'path', title: 'stepPath', done: path.steps.length > 1 && path.current === null, text: <><bdi dir="ltr" className="num">{path.done}/{path.steps.length}</bdi> {t('pathDone')}</> });
  const proofs = evidenceFor(draft), set = proofs.filter((e) => draft.evidence?.[e.id]).length;
  steps.push({ tab: 'chances', icon: 'chances', title: 'stepChances', done: ev !== null && set === proofs.length,
    text: ev ? <><b className="num"><bdi dir="ltr">{set}/{proofs.length}</bdi></b> {t('proofsSet')}</> : t('stepLocked') });
  const next = steps.find((s) => !s.done);
  const setProp = (id: string, x: Cell | undefined): void => {
    const props = { ...draft.props };
    if (x === undefined) delete props[id];
    else props[id] = x;
    onChange({ ...draft, props });
  };
  return (
    <div className="stack">
      <section>
        <h2>{t('path')}</h2>
        <ol className="steps">
          {steps.map((s) => (
            <li key={s.tab} className={s.done ? 'done' : s === next ? 'next' : ''}>
              <button type="button" onClick={() => onTab(s.tab)}>
                <span className="step-icon"><Icon name={s.done ? 'check' : s.icon} size={22} /></span>
                <span><strong>{t(s.title)}</strong><span className="small muted">{s.text}</span></span>
                <span className="small state">{s.done ? t('stepDone') : s === next ? t('stepNext') : ''}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      <div className="two">
        <section className="panel">
          <h2>{t('properties')}</h2>
          <dl className="props">
            {properties.map((p) => <div key={p.id}><dt>{nameText(p.name, lang)}</dt><dd><PropertyInput column={p} cell={ownCell(p, draft.props?.[p.id])} label={nameText(p.name, lang)} onChange={(x) => setProp(p.id, x)} /></dd></div>)}
          </dl>
        </section>
        <Tasks caseId={draft.id} tasks={draft.tasks ?? []} onChange={(tasks) => onChange({ ...draft, tasks })} />
      </div>
      <section className="panel">
        <label htmlFor="notes"><h2>{t('notes')}</h2></label>
        <textarea id="notes" rows={5} maxLength={20000} placeholder={t('notesPlaceholder')} value={draft.notes ?? ''} onChange={(e) => onChange({ ...draft, notes: e.target.value })} />
      </section>
    </div>
  );
}
