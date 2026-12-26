import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { type Converted, type Draft, type Question, type SectionId } from '../app/questions.ts';
import type { Property } from '../app/database.ts';
import { factsOf, type Facts } from '../app/facts.ts';
import { issues } from '../app/summary.ts';
import type { SaveState } from './App.tsx';
import { book, localToday } from './data.ts';
import { ChancesTab } from './ChancesTab.tsx';
import { CourtTab } from './CourtTab.tsx';
import { DocumentsTab } from './DocumentsTab.tsx';
import { EstimateTab } from './EstimateTab.tsx';
import { Icon } from './icons.tsx';
import { OverviewTab } from './OverviewTab.tsx';
import { DateText, Menu, Rich, Span, useText } from './parts.tsx';
import { TABS, type Tab } from './places.ts';
import { HistoryDialog } from './HistoryDialog.tsx';
import { ProcedureTab } from './ProcedureTab.tsx';
import { PathTab } from './PathTab.tsx';
import { QuestionsTab } from './QuestionsTab.tsx';
import { RulesTab } from './RulesTab.tsx';

/** Dernière section lue de chaque dossier, pour y revenir. */
const lastSection = new Map<string, SectionId>();

/** Ce qui manque pour calculer ; chaque entrée ramène à sa question. */
export function Missing({ converted, onGo }: { converted: Converted; onGo: (q: Question) => void }): ReactNode {
  const { t, v } = useText();
  if (converted.missing.length === 0) return null;
  return (
    <section>
      <h3>{t('missing')}</h3>
      <ul className="go">{converted.missing.map((q) => <li key={q.id}><button type="button" className="link" onClick={() => onGo(q)}>{v(q.label)}</button></li>)}</ul>
    </section>
  );
}

function Outcome({ draft, facts, onChange, onGo, onTab }: {
  draft: Draft; facts: Facts;
  onChange: (d: Draft) => void; onGo: (q: Question) => void; onTab: (x: Tab) => void;
}): ReactNode {
  const { t, v, colon } = useText();
  const { converted, raw: ev, ev: ok, risk, next } = facts;
  const open = ok ? issues(ok.checks) : [];
  const breaches = open.filter((c) => c.status === 'breach');
  const toCheck = open.length - breaches.length;
  const suggestion = ev?.suggestion;
  const today = localToday();
  const date = facts.court.find((e) => e.open);
  return (
    <aside aria-label={t('outcome')}>
      <section aria-live="polite">
        <h2>{t('risk')}</h2>
        {risk
          ? <><p className="figure"><Span min={risk.min} max={risk.max} /> <span className="unit">{t('dinar')}</span></p><p className="muted small">{t('riskNote')}</p></>
          : <p className="figure muted">{t('incomplete')}</p>}
        {ev && !ev.estimate.ok && <ul className="bad">{ev.estimate.errors.map((e) => <li key={e.fr}>{v(e)}</li>)}</ul>}
      </section>
      <Missing converted={converted} onGo={onGo} />
      {ok && (
        <section>
          <h3>{t('breaches')}</h3>
          {breaches.length === 0
            ? <p className="muted">{t('none')}</p>
            : <ul className="marks">{breaches.map((c) => <li key={c.id} className="bad"><Rich text={v(c.detail)} /></li>)}</ul>}
          {toCheck > 0 && <button type="button" className="link" onClick={() => onTab('procedure')}>{t('toCheck')}{colon}{toCheck}</button>}
        </section>
      )}
      {next && (
        <section>
          <h3>{t('colDeadline')}</h3>
          <p className={next.overdue ? 'bad' : ''}><DateText value={next.date} /> {v(next.label)}</p>
        </section>
      )}
      {date && (
        <section>
          <h3>{t('nextCourt')}</h3>
          <p className={date.date < today ? 'bad' : ''}><DateText value={date.date} /> {v(date.label)}</p>
        </section>
      )}
      <section>
        <label htmlFor="agreement"><h3>{t('agreement')}</h3></label>
        <select id="agreement" value={draft.agreement} onChange={(e) => onChange({ ...draft, agreement: e.target.value })}>
          {[...book.packs.values()].filter((p) => p.selectable).map((p) => <option key={p.id} value={p.id}>{v(p.name)}</option>)}
        </select>
        {suggestion?.warning && <p className="warn small">{v(suggestion.warning)}</p>}
        {suggestion?.suggested.map((s) => <p key={s.pack} className="muted small">{v(s.reason)}</p>)}
      </section>
      {converted.gaps.length > 0 && (
        <section>
          <h3>{t('gaps')}</h3>
          <ul className="go">{converted.gaps.map((q) => <li key={q.id}><button type="button" className="link" onClick={() => onGo(q)}>{v(q.label)}</button></li>)}</ul>
        </section>
      )}
    </aside>
  );
}

export function CasePage({ draft, properties, saveState, tab, doc, onPlace, onChange, onRemove }: {
  tab: Tab; doc: string | null; onPlace: (tab: Tab, doc?: string) => void; draft: Draft; properties: Property[]; saveState: SaveState; onChange: (d: Draft) => void; onRemove: () => void;
}): ReactNode {
  const { t, v } = useText();
  const [section, keepSection] = useState<SectionId>(lastSection.get(draft.id) ?? 'situation');
  const [target, setTarget] = useState<Question | null>(null);
  const [history, setHistory] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const today = localToday();
  const facts = factsOf(draft, today, book);
  const { converted, raw, ev: ok } = facts;

  const setSection = (s: SectionId): void => {
    lastSection.set(draft.id, s);
    keepSection(s);
  };
  const go = (q: Question): void => {
    onPlace('questions');
    setSection(q.section);
    setTarget(q);
  };
  const show = (x: Tab): void => onPlace(x);
  const at = TABS.findIndex((x) => x.id === tab), before = TABS[at - 1], after = TABS[at + 1];
  const onKey = (e: KeyboardEvent): void => {
    const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex((x) => x.id === tab) + (e.key === forward ? 1 : -1);
    const next = TABS[(i + TABS.length) % TABS.length] as (typeof TABS)[number];
    show(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  };
  // Sur un téléphone, les onglets défilent : montrer celui qui est ouvert.
  useEffect(() => {
    const e = document.getElementById(`tab-${tab}`), bar = e?.parentElement;
    if (!e || !bar) return;
    const a = e.getBoundingClientRect(), b = bar.getBoundingClientRect();
    bar.scrollLeft += (a.left + a.right - b.left - b.right) / 2;
  }, [tab]);
  const waiting = <div className="empty"><Missing converted={converted} onGo={go} />{raw?.estimate.errors.map((e) => <p key={e.fr} className="bad">{v(e)}</p>)}</div>;

  return (
    <main className="case">
      <div className="case-head">
        <input className="title" aria-label={t('titleLabel')} placeholder={t('titlePlaceholder')} maxLength={120} value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} />
        <span className="muted small" role="status">{saveState === 'saving' ? t('saving') : saveState === 'saved' ? t('saved') : ''}</span>
        <Menu className="plain square" name={t('moreActions')} label={<Icon name="more" />}>
          <button type="button" className="plain" onClick={() => setHistory(true)}><Icon name="history" />{t('history')}</button>
          <button type="button" className="plain bad" onClick={() => dialog.current?.showModal()}><Icon name="remove" />{t('remove')}</button>
        </Menu>
      </div>
      <div className="tabs" role="tablist" onKeyDown={onKey}>
        {TABS.map((x) => (
          <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={tab === x.id} aria-controls="panel" tabIndex={tab === x.id ? 0 : -1} onClick={() => show(x.id)}><Icon name={x.icon} />{t(x.key)}</button>
        ))}
      </div>
      <div className="case-body">
        <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab}>
          <p className="muted hint">{t((TABS.find((x) => x.id === tab) as (typeof TABS)[number]).hint)}</p>
          {tab === 'overview' && <OverviewTab draft={draft} facts={facts} today={today} properties={properties} onChange={onChange} onTab={show} />}
          {tab === 'path' && <PathTab draft={draft} facts={facts} today={today} onChange={onChange} onTab={show} onDoc={(id) => onPlace('documents', id)} />}
          {tab === 'questions' && <QuestionsTab draft={draft} section={section} target={target} onSection={setSection} onReached={() => setTarget(null)} onChange={onChange} onDone={() => show('overview')} />}
          {tab === 'procedure' && (ok ? <ProcedureTab ev={ok} /> : waiting)}
          {tab === 'estimate' && (ok && converted.file ? <EstimateTab ev={ok} file={converted.file} draft={draft} today={today} onChange={onChange} onRules={() => show('rules')} /> : waiting)}
          {tab === 'chances' && <ChancesTab draft={draft} facts={facts} today={today} onChange={onChange} onGo={go} />}
          {tab === 'documents' && <DocumentsTab draft={draft} today={today} openId={doc} onOpen={(id) => onPlace('documents', id ?? undefined)} onChange={onChange} />}
          {tab === 'court' && <CourtTab draft={draft} facts={facts} today={today} onChange={onChange} />}
          {tab === 'rules' && (ok ? <RulesTab ev={ok} draft={draft} today={today} onChange={onChange} /> : <p className="empty">{t('noRules')}</p>)}
          {tab !== 'questions' && !doc && (
            <div className="pager">
              {before && <button type="button" className="flip" onClick={() => show(before.id)}><Icon name="prev" />{t(before.key)}</button>}
              {after && <button type="button" className="flip after" onClick={() => show(after.id)}>{t(after.key)}<Icon name="next" /></button>}
            </div>
          )}
        </div>
        <Outcome draft={draft} facts={facts} onChange={onChange} onGo={go} onTab={show} />
      </div>
      {history && <HistoryDialog draft={draft} properties={properties} onClose={() => setHistory(false)} />}
      <dialog ref={dialog} className="confirm" aria-labelledby="remove-title">
        <h2 id="remove-title">{t('remove')}</h2>
        <p>{t('removeConfirm')}</p>
        <div className="actions">
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>{t('cancel')}</button>
          <button type="button" className="danger" onClick={() => { dialog.current?.close(); onRemove(); }}>{t('remove')}</button>
        </div>
      </dialog>
    </main>
  );
}
