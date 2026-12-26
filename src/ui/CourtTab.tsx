import { useState, type ReactNode } from 'react';
import { chancesOf } from '../app/chances.ts';
import { courtWarnings, recourse, STAGES, VERDICTS } from '../app/court.ts';
import type { Facts } from '../app/facts.ts';
import { normalizeNumber, type CourtStage, type Draft, type Hearing, type Ruling, type Verdict } from '../app/questions.ts';
import type { UiKey } from '../app/strings.ts';
import { formatMoney, parseMoney } from '../engine/money.ts';
import { articles, book } from './data.ts';
import { relativeDay } from './HomePage.tsx';
import { Icon } from './icons.tsx';
import { Commit, DateText, Money, useText } from './parts.tsx';
import { useUndo } from './undo.ts';

const money = (s: string | undefined): bigint | null => {
  try {
    return s ? parseMoney(s) : null;
  } catch {
    return null;
  }
};
const DATE = { min: '1990-01-01', max: '2100-12-31' };

function Hearings({ draft, today, onChange }: { draft: Draft; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v, lang } = useText();
  const undo = useUndo();
  const blank = { date: '', time: '', stage: 'conciliation' as CourtStage, court: '' };
  const [form, setForm] = useState(blank);
  const list = [...(draft.hearings ?? [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const patch = (id: string, p: Partial<Hearing>): void => onChange({ ...draft, hearings: (draft.hearings ?? []).map((h) => (h.id === id ? { ...h, ...p } : h)) });
  const add = (): void => {
    if (!form.date) return;
    const { date, time, stage, court } = form;
    onChange({ ...draft, hearings: [...(draft.hearings ?? []), { id: crypto.randomUUID(), date, stage, ...(time ? { time } : {}), ...(court.trim() ? { court: court.trim() } : {}) }] });
    setForm({ ...blank, stage, court });
  };
  return (
    <section className="panel">
      <h2>{t('hearings')}</h2>
      {list.length === 0 && <p className="muted">{t('hearingNone')}</p>}
      <ol className="timeline">
        {list.map((h) => (
          <li key={h.id} className={h.result ? 'past' : h.date < today ? 'late' : 'coming'}>
            <div className="when-line"><strong><DateText value={h.date} /></strong>{h.time && <bdi dir="ltr" className="num">{h.time}</bdi>}<span className="muted small">{relativeDay(today, h.date, lang)}</span></div>
            <p>{v(STAGES[h.stage])}{h.court && ` · ${h.court}`}</p>
            <div className="rule-line"><Commit aria-label={`${t('hearingResult')} ${h.date}`} placeholder={t('hearingResult')} maxLength={300} value={h.result ?? ''} onCommit={(x) => patch(h.id, { result: x.trim() })} />
              <button type="button" className="plain square" aria-label={`${t('hearingRemove')} ${h.date}`} title={t('hearingRemove')} onClick={() => { onChange({ ...draft, hearings: (draft.hearings ?? []).filter((x) => x.id !== h.id) }); undo(t('removedHearing'), draft.id, (d) => ({ ...d, hearings: [...(d.hearings ?? []), h] })); }}><Icon name="close" /></button></div>
          </li>
        ))}
      </ol>
      {courtWarnings(draft).map((w) => <p key={w.fr} className="warn small">{v(w)}</p>)}
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label>{t('hearingDate')}<input type="date" required {...DATE} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <label>{t('hearingTime')}<input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
        <label>{t('hearingStage')}<select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as CourtStage })}>{Object.entries(STAGES).map(([k, x]) => <option key={k} value={k}>{v(x)}</option>)}</select></label>
        <label>{t('hearingCourt')}<input maxLength={120} value={form.court} onChange={(e) => setForm({ ...form, court: e.target.value })} /></label>
        <button type="submit" className="primary" disabled={!form.date}><Icon name="plus" />{t('hearingAdd')}</button>
      </form>
    </section>
  );
}

function RulingRow({ r, today, onPatch, onRemove }: { r: Ruling; today: string; onPatch: (p: Partial<Ruling>) => void; onRemove: () => void }): ReactNode {
  const { t, v, lang } = useText();
  const limit = recourse(r, book);
  const amount = money(r.amount), min = money(r.estimate?.min), max = money(r.estimate?.max);
  const verdict: UiKey | null = amount === null || min === null || max === null ? null : amount < min ? 'compareBelow' : amount > max ? 'compareAbove' : 'compareInside';
  return (
    <li className="ruling">
      <div className="when-line"><strong>{v(STAGES[r.stage])}</strong> <DateText value={r.date} /><button type="button" className="plain square" aria-label={`${t('rulingRemove')} ${r.date}`} title={t('rulingRemove')} onClick={onRemove}><Icon name="close" /></button></div>
      <p>{v(VERDICTS[r.verdict])}{amount !== null && <> · <Money value={amount} /> {t('dinar')}</>}</p>
      {r.verdict !== 'settled' && r.stage !== 'cassation' && (
        <div className="fields">
          <label>{t('rulingNotified')}<input type="date" min={r.date} max={DATE.max} value={r.notifiedOn ?? ''} onChange={(e) => onPatch({ notifiedOn: e.target.value })} /></label>
          {limit ? (
            <div className={`limit ${!r.settled && limit.deadline < today ? 'bad' : ''}`}>
              <span className="small muted">{t('rulingLimit')}</span>
              <strong><DateText value={limit.deadline} /></strong> <span className="small muted">{relativeDay(today, limit.deadline, lang)}</span>
              {limit.extended && <p className="small muted">{t('rulingExtended')} <DateText value={limit.extended} /></p>}
              <p className="small muted">{t('rulingRule')}</p>
              <label className="check"><input type="checkbox" checked={r.settled ?? false} onChange={(e) => onPatch({ settled: e.target.checked })} />{t('rulingSettled')}</label>
            </div>
          ) : <p className="warn small">{t('rulingNoDate')}</p>}
        </div>
      )}
      {r.estimate && min !== null && max !== null && (
        <div className="compare"><h4>{t('compareRuling')}</h4>
          <p>{t('estimatedThen')} <Money value={min} /> – <Money value={max} /> {t('dinar')}{r.estimate.goal && <> · {t('indicator')} <bdi dir="ltr" className="num">{r.estimate.goal.low} – {r.estimate.goal.high}</bdi></>}</p>
          {verdict && <p className={verdict === 'compareAbove' ? 'warn' : ''}>{t(verdict)}</p>}</div>
      )}
    </li>
  );
}

function Rulings({ draft, facts, today, onChange }: { draft: Draft; facts: Facts; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v } = useText();
  const undo = useUndo();
  const blank = { stage: 'first' as Ruling['stage'], date: '', verdict: 'rejected' as Verdict, amount: '' };
  const [form, setForm] = useState(blank);
  const list = [...(draft.rulings ?? [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const valid = form.date !== '' && (form.amount === '' || money(normalizeNumber(form.amount)) !== null);
  const add = (): void => {
    if (!valid) return;
    const goal = chancesOf(draft, today, book).goals.find((g) => g.id === 'reject')?.range;
    const estimate = facts.risk ? { min: formatMoney(facts.risk.min), max: formatMoney(facts.risk.max), ...(goal ? { goal } : {}) } : undefined;
    onChange({ ...draft, rulings: [...(draft.rulings ?? []), { id: crypto.randomUUID(), stage: form.stage, date: form.date, verdict: form.verdict, ...(form.amount ? { amount: normalizeNumber(form.amount) } : {}), ...(estimate ? { estimate } : {}) }] });
    setForm(blank);
  };
  const patch = (id: string, p: Partial<Ruling>): void => onChange({ ...draft, rulings: (draft.rulings ?? []).map((r) => (r.id === id ? { ...r, ...p } : r)) });
  return (
    <section className="panel">
      <h2>{t('rulings')}</h2>
      {list.length === 0 && <p className="muted">{t('rulingNone')}</p>}
      <ul className="rulings">{list.map((r) => <RulingRow key={r.id} r={r} today={today} onPatch={(p) => patch(r.id, p)} onRemove={() => { onChange({ ...draft, rulings: (draft.rulings ?? []).filter((x) => x.id !== r.id) }); undo(t('removedRuling'), draft.id, (d) => ({ ...d, rulings: [...(d.rulings ?? []), r] })); }} />)}</ul>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label>{t('hearingStage')}<select aria-label={t('rulings')} value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value as Ruling['stage'] })}>{(['first', 'appeal', 'cassation'] as const).map((k) => <option key={k} value={k}>{v(STAGES[k])}</option>)}</select></label>
        <label>{t('rulingDate')}<input type="date" required {...DATE} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <label>{t('rulingVerdict')}<select value={form.verdict} onChange={(e) => setForm({ ...form, verdict: e.target.value as Verdict })}>{Object.entries(VERDICTS).map(([k, x]) => <option key={k} value={k}>{v(x)}</option>)}</select></label>
        <label>{t('rulingAmount')}<input className="num" dir="ltr" inputMode="decimal" placeholder="1000.000" value={form.amount} aria-invalid={form.amount !== '' && money(normalizeNumber(form.amount)) === null} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
        <button type="submit" className="primary" disabled={!valid}><Icon name="plus" />{t('rulingAdd')}</button>
      </form>
    </section>
  );
}

export function CourtTab({ draft, facts, today, onChange }: { draft: Draft; facts: Facts; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v } = useText();
  return (
    <div className="stack">
      <Hearings draft={draft} today={today} onChange={onChange} />
      <Rulings draft={draft} facts={facts} today={today} onChange={onChange} />
      <section>
        <h2>{t('courtBasics')}</h2>
        <ul className="rules">{articles.filter((a) => ['A-183', 'A-202', 'A-204', 'A-205', 'A-207'].includes(a.id)).map((a) => <li key={a.id} className="rule"><h3>{v(a.article)}</h3><p>{v(a.text)}</p></li>)}</ul>
      </section>
    </div>
  );
}
