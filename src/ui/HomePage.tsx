import { useContext, type ReactNode } from 'react';
import { agenda, isClosed, nameText, STATUS_ID, type AgendaItem, type Property, type Row } from '../app/database.ts';
import type { Draft } from '../app/questions.ts';
import type { UiKey } from '../app/strings.ts';
import { addDays, diffDays } from '../engine/dates.ts';
import { Icon } from './icons.tsx';
import { DateText, Money, PrefsContext, RangeBar, Span, useText } from './parts.tsx';

export const KIND: Record<AgendaItem['kind'], UiKey> = { legal: 'kindLegal', hearing: 'kindHearing', task: 'kindTask' };

export function relativeDay(today: string, date: string, lang: 'ar' | 'fr'): string {
  return new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'fr', { numeric: 'auto' }).format(diffDays(today, date), 'day');
}

function Agenda({ items, today, onOpen, onTask }: { items: AgendaItem[]; today: string; onOpen: (id: string) => void; onTask: (d: Draft, taskId: string) => void }): ReactNode {
  const { t } = useText();
  const { lang } = useContext(PrefsContext);
  const week = addDays(today, 7), month = addDays(today, 30);
  const groups: { key: UiKey; items: AgendaItem[] }[] = [
    { key: 'groupLate', items: items.filter((i) => i.date < today) },
    { key: 'groupWeek', items: items.filter((i) => i.date >= today && i.date <= week) },
    { key: 'groupMonth', items: items.filter((i) => i.date > week && i.date <= month) },
    { key: 'groupLater', items: items.filter((i) => i.date > month) },
  ];
  return (
    <section className="panel agenda">
      <h2>{t('waiting')}</h2>
      {items.length === 0 && <p className="muted">{t('waitingNone')}</p>}
      {groups.filter((g) => g.items.length > 0).map((g) => (
        <div key={g.key} className={g.key === 'groupLate' ? 'when late' : 'when'}>
          <h3>{t(g.key)}</h3>
          <ul>
            {g.items.map((i) => (
              <li key={i.key}>
                {i.taskId
                  ? <input type="checkbox" checked={false} aria-label={`${t('taskDone')} ${nameText(i.label, lang)}`} onChange={() => onTask(i.draft, i.taskId as string)} />
                  : <span title={t(KIND[i.kind])}><Icon name={i.kind === 'hearing' ? 'court' : 'legal'} /></span>}
                <div>
                  <p>{nameText(i.label, lang)}</p>
                  <p className="small muted">{t(KIND[i.kind])} · <button type="button" className="link" onClick={() => onOpen(i.draft.id)}>{i.draft.title || t('untitled')}</button></p>
                </div>
                <p className="due"><DateText value={i.date} /><span className="small muted">{relativeDay(today, i.date, lang)}</span></p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Exposure({ rows, onOpen }: { rows: Row[]; onOpen: (id: string) => void }): ReactNode {
  const { t, colon } = useText();
  const known = rows.flatMap((r) => (r.facts.risk ? [{ ...r, risk: r.facts.risk }] : [])).sort((a, b) => (a.risk.max < b.risk.max ? 1 : a.risk.max > b.risk.max ? -1 : 0));
  const scale = known[0]?.risk.max ?? 0n;
  const total = known.reduce((s, r) => ({ min: s.min + r.risk.min, max: s.max + r.risk.max }), { min: 0n, max: 0n });
  return (
    <section className="panel exposure">
      <h2>{t('exposure')}</h2>
      {known.length === 0 ? <p className="muted">{t('exposureNone')}</p> : (
        <>
          <ul>
            {known.slice(0, 6).map((r) => (
              <li key={r.draft.id}>
                <p><button type="button" className="link" onClick={() => onOpen(r.draft.id)}>{r.draft.title || t('untitled')}</button><span className="small"><Span min={r.risk.min} max={r.risk.max} /></span></p>
                <RangeBar min={r.risk.min} max={r.risk.max} scale={scale} faded={false} />
                {r.facts.breaches > 0 && <p className="small bad">{t('colIssues')}{colon}{r.facts.breaches}</p>}
              </li>
            ))}
          </ul>
          <p className="total">{t('exposureTotal')}<strong><Money value={total.min} /> – <Money value={total.max} /> {t('dinar')}</strong></p>
        </>
      )}
    </section>
  );
}

export function HomePage({ rows, status, today, onOpen, onTask, onStatus, onSamples, onStart }: {
  rows: Row[]; status: Property | undefined; today: string; onOpen: (id: string) => void;
  onTask: (d: Draft, taskId: string) => void; onStatus: (id: string | null) => void; onSamples: () => void; onStart: (stage: 'before' | 'after') => void;
}): ReactNode {
  const { t, lang } = useText();
  const open = rows.filter((r) => !isClosed(r.draft));
  const items = agenda(rows);
  const soon = items.filter((i) => i.date <= addDays(today, 7)).length;
  const incomplete = open.filter((r) => !r.facts.ev);
  const groups = [...(status?.options ?? []).map((o) => ({ id: o.id as string | null, label: nameText(o.label, lang), color: o.color as string })), { id: null, label: t('noValue'), color: 'none' }]
    .map((g) => ({ ...g, count: rows.filter((r) => (r.cells[STATUS_ID] ?? null) === g.id).length })).filter((g) => g.count > 0);

  return (
    <main className="page home">
      <div className="page-head">
        <div>
          <h1>{t('home')}</h1>
          <p className="muted">{t('hintHome')}</p>
        </div>
        {rows.length > 0 && <p className="headline"><strong className="num">{open.length}</strong> {t('openFiles')} <strong className={`num ${soon > 0 ? 'warn' : ''}`}>{soon}</strong> {t('dueWeek')}</p>}
      </div>
      <div className="starts">
        <button type="button" onClick={() => onStart('before')}><span className="step-icon"><Icon name="path" size={24} /></span><span><strong>{t('startPath')}</strong><span className="muted">{t('startPathNote')}</span></span></button>
        <button type="button" onClick={() => onStart('after')}><span className="step-icon"><Icon name="audit" size={24} /></span><span><strong>{t('startAudit')}</strong><span className="muted">{t('startAuditNote')}</span></span></button>
      </div>
      <p className="notice">{t('localOnly')}</p>
      {rows.length === 0 ? (
        <div className="empty"><Icon name="files" size={40} /><h2>{t('noFiles')}</h2><p>{t('emptyHome')}</p><button type="button" onClick={onSamples}>{t('samples')}</button></div>
      ) : (
        <div className="home-grid">
          <Agenda items={items} today={today} onOpen={onOpen} onTask={onTask} />
          <div className="stack">
            <Exposure rows={open} onOpen={onOpen} />
            {status && (
              <section className="panel">
                <h2>{t('byStatus')}</h2>
                <div className="pipeline">
                  {groups.map((g) => (
                    <button key={g.id ?? 'none'} type="button" data-color={g.color} style={{ flexGrow: g.count }} onClick={() => onStatus(g.id)}>
                      <strong className="num">{g.count}</strong><span>{g.label}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {incomplete.length > 0 && (
              <section className="panel">
                <h2>{t('toComplete')}</h2>
                <ul className="incomplete">
                  {incomplete.slice(0, 5).map((r) => (
                    <li key={r.draft.id}>
                      <button type="button" className="link" onClick={() => onOpen(r.draft.id)}>{r.draft.title || t('untitled')}</button>
                      <progress max={r.facts.questions} value={r.facts.answered} aria-label={t('answered')} /><bdi dir="ltr" className="num small muted">{r.facts.answered}/{r.facts.questions}</bdi>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
