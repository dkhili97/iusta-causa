import type { ReactNode } from 'react';
import type { Draft } from '../app/questions.ts';
import { usedRules } from '../app/summary.ts';
import type { Evaluation } from '../engine/index.ts';
import type { Rule } from '../engine/types.ts';
import { book } from './data.ts';
import { DateText, RULE_STATUS, useText } from './parts.tsx';

function RuleRow({ rule, draft, today, onChange }: { rule: Rule; draft: Draft; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v, colon } = useText();
  const made = draft.decisions[rule.id];
  const source = book.sources[rule.source];
  const decide = (decision: 'accept' | 'reject' | null): void => {
    const decisions = { ...draft.decisions };
    if (decision) decisions[rule.id] = { decision, date: today };
    else delete decisions[rule.id];
    onChange({ ...draft, decisions });
  };
  return (
    <li className="rule">
      <h3>{v(rule.article)} <span className={rule.status === 'official' ? 'ok small' : 'warn small'}>{t(RULE_STATUS[rule.status])}</span></h3>
      <p>{v(rule.text)}</p>
      {source && <p className="muted small">{t('source')}{colon}<a href={new URL(source.url).href} target="_blank" rel="noreferrer">{v(source)}</a></p>}
      {rule.status !== 'official' && (
        <div className="actions">
          {made
            ? <><span>{t(made.decision === 'accept' ? 'accepted' : 'rejected')} <DateText value={made.date} /></span><button type="button" onClick={() => decide(null)}>{t('undo')}</button></>
            : <><button type="button" onClick={() => decide('accept')}>{t('accept')}</button><button type="button" onClick={() => decide('reject')}>{t('reject')}</button></>}
        </div>
      )}
    </li>
  );
}

export function RulesTab({ ev, draft, today, onChange }: { ev: Evaluation; draft: Draft; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t } = useText();
  const used = usedRules(ev);
  const list = (rules: Rule[]): ReactNode => <ul className="rules">{rules.map((r) => <RuleRow key={r.id} rule={r} draft={draft} today={today} onChange={onChange} />)}</ul>;
  const rejected = book.rules.filter((r) => draft.decisions[r.id]?.decision === 'reject');
  const group = (key: 'rulesInEstimate' | 'rulesInChecks' | 'rulesRejected', rules: Rule[]): ReactNode => rules.length > 0 && <section><h2>{t(key)}</h2>{list(rules)}</section>;
  return (
    <div className="stack">
      <p>{t('rulesIntro')}</p>
      {group('rulesRejected', rejected)}
      {group('rulesInEstimate', used.filter((u) => u.inEstimate).map((u) => u.rule))}
      {group('rulesInChecks', used.filter((u) => !u.inEstimate).map((u) => u.rule))}
    </div>
  );
}
