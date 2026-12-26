import type { ReactNode } from 'react';
import { agenda, isClosed, nameText, type AgendaItem, type Row } from '../app/database.ts';
import { monthGrid, shiftMonth } from '../app/court.ts';
import { KIND } from './HomePage.tsx';
import { Icon } from './icons.tsx';
import { useText } from './parts.tsx';

interface Item { key: string; date: string; label: string; kind: AgendaItem['kind']; done: boolean; draftId: string; title: string }

export function CalendarPage({ rows, today, month, onMonth: setMonth, onOpen }: { month: string; onMonth: (m: string) => void; rows: Row[]; today: string; onOpen: (id: string) => void }): ReactNode {
  const { t, v, lang } = useText();
  const locale = lang === 'ar' ? 'ar-TN-u-nu-latn' : 'fr';
  const items: Item[] = [
    ...agenda(rows).map((a) => ({ key: a.key, date: a.date, label: nameText(a.label, lang), kind: a.kind, done: false, draftId: a.draft.id, title: a.draft.title || t('untitled') })),
    // Les audiences tenues et les décisions restent lisibles dans les mois passés.
    ...rows.filter((r) => !isClosed(r.draft)).flatMap((r) => r.facts.court.filter((e) => !e.open).map((e) => ({ key: `${r.draft.id}-${e.id}`, date: e.date, label: v(e.label), kind: 'hearing' as const, done: true, draftId: r.draft.id, title: r.draft.title || t('untitled') }))),
  ];
  const days = monthGrid(month);
  const inMonth = items.filter((i) => i.date.startsWith(month));
  const name = (iso: string, o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <main className="page calendar">
      <div className="page-head">
        <div><h1>{t('calendar')}</h1><p className="muted">{t('hintCalendar')}</p></div>
        <div className="month-nav">
          <button type="button" className="square flip" aria-label={t('monthPrev')} title={t('monthPrev')} onClick={() => setMonth(shiftMonth(month, -1))}><Icon name="back" /></button>
          <h2 aria-live="polite">{name(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
          <button type="button" className="square flip" aria-label={t('monthNext')} title={t('monthNext')} onClick={() => setMonth(shiftMonth(month, 1))}><Icon name="forward" /></button>
          <button type="button" onClick={() => setMonth(today.slice(0, 7))}>{t('monthToday')}</button>
        </div>
      </div>
      <ul className="legend small">{(['hearing', 'legal', 'task'] as const).map((k) => <li key={k} className={`event ${k}`}>{t(KIND[k])}</li>)}</ul>
      {inMonth.length === 0 && <p className="muted">{t('monthEmpty')}</p>}
      <div className="scroll">
        <table className="month" key={month}>
          <thead><tr>{days.slice(0, 7).map((d) => <th key={d} scope="col">{name(d, { weekday: 'long' })}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: days.length / 7 }, (_, w) => (
              <tr key={w}>
                {days.slice(w * 7, w * 7 + 7).map((d) => (
                  <td key={d} className={`${d.startsWith(month) ? '' : 'other'} ${d === today ? 'today' : ''}`} aria-current={d === today ? 'date' : undefined}>
                    <time dateTime={d} className="num">{Number(d.slice(8))}</time>
                    {items.filter((i) => i.date === d).map((i) => (
                      <button key={i.key} type="button" className={`event ${i.kind} ${i.done ? 'done' : i.date < today ? 'late' : ''}`} title={`${t(KIND[i.kind])}: ${i.label} (${i.title})`} onClick={() => onOpen(i.draftId)}>
                        <span>{i.label}</span><small>{i.title}</small>
                      </button>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
