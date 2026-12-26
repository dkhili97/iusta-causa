import { useEffect, useState, type ReactNode } from 'react';
import type { Facts } from '../app/facts.ts';
import { buildPath, opinionOf, type Law, type Opinion, type Path, type Point, type Step, type StepId, type StepState } from '../app/path.ts';
import type { Answer, Draft, Question, Sanction, SanctionKind } from '../app/questions.ts';
import { auditReport } from '../app/report.ts';
import { erasedOn, SANCTIONS } from '../app/sanctions.ts';
import type { UiKey } from '../app/strings.ts';
import { newDoc, TEMPLATES } from '../app/templates.ts';
import { resolveRule } from '../engine/rules.ts';
import { book, localToday } from './data.ts';
import { Result, Share, useExport } from './DocumentsTab.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Both, DateText, Rich, RULE_STATUS, Segmented, SEVERITY, Span, StatusMark, useText } from './parts.tsx';
import type { Tab } from './places.ts';
import { Field } from './QuestionsTab.tsx';
import { useUndo } from './undo.ts';

const STATE: Record<StepState, { key: UiKey; icon: IconName | null }> = {
  done: { key: 'pathStateDone', icon: 'check' }, breach: { key: 'pathStateBreach', icon: 'close' },
  check: { key: 'pathStateCheck', icon: 'questions' }, todo: { key: 'pathStateTodo', icon: null },
};
type View = 'steps' | 'opinion';
/** Étape et vue ouvertes de chaque dossier, pour y revenir après un document. */
const last = new Map<string, { step: StepId | null; view: View }>();

function Laws({ list }: { list: Law[] }): ReactNode {
  const { t, v } = useText();
  if (list.length === 0) return <p className="muted">{t('pathNoLaw')}</p>;
  return (
    <ul className="laws">
      {list.map((l) => (
        <li key={l.id}>
          <p><strong>{v(l.article)}</strong>{' '}<span className={l.status === 'official' ? 'small ok' : 'small warn'}>{t(RULE_STATUS[l.status])}</span></p>
          <p>{v(l.text)}</p>
          {book.sources[l.source] && <p className="small muted">{v(book.sources[l.source] as { ar: string; fr: string })}</p>}
        </li>
      ))}
    </ul>
  );
}

function Points({ list, fix, onOpen }: { list: Point[]; fix: boolean; onOpen?: (point: string) => void }): ReactNode {
  const { t, v } = useText();
  return (
    <ul className="points">
      {list.map((p) => (
        <li key={p.id}>
          <StatusMark status={p.status} />
          <div>
            <p><strong>{v(p.title)}</strong>{' '}{p.status !== 'ok' && <span className="small muted">{t(SEVERITY[p.severity])}</span>}</p>
            <p><Rich text={v(p.detail)} /></p>
            {fix && p.status !== 'ok' && <p className="fix">{v(p.fix)}</p>}
            {p.law && <p className="small muted">{v(p.law.article)} · {t(RULE_STATUS[p.law.status])}</p>}
            {onOpen && <button type="button" className="link" onClick={() => onOpen(p.id)}>{t('pathOpen')}</button>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Sanctions({ draft, today, current, onChange }: { draft: Draft; /** Sanction de la faute du dossier, et non d'une faute antérieure. */ current: boolean; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v } = useText();
  const undo = useUndo();
  const list = draft.sanctions ?? [];
  const fact = typeof draft.answers['factDate'] === 'string' && draft.answers['factDate'] !== 'unknown' ? draft.answers['factDate'] : '';
  const [kind, setKind] = useState<SanctionKind>('warning');
  const [date, setDate] = useState('');
  const [factDate, setFactDate] = useState(current ? fact : '');
  const [facts, setFacts] = useState('');
  const rule = resolveRule(book, 'sanction.erase', draft.agreement, today, draft.decisions);
  const reversed = date !== '' && factDate !== '' && date < factDate;
  const add = (): void => {
    if (!date || reversed) return;
    const s: Sanction = { id: crypto.randomUUID(), kind, date, ...(factDate ? { factDate } : {}), ...(facts.trim() ? { facts: facts.trim() } : {}) };
    onChange({ ...draft, sanctions: [...list, s] });
    setDate(''); setFacts('');
  };
  return (
    <section className="block">
      <h4>{t('sanctions')}</h4>
      <p className="small muted">{t('sanctionsNote')}</p>
      {list.length === 0 ? <p className="muted">{t('sanctionsNone')}</p> : (
        <ul className="sanctions">
          {[...list].sort((a, b) => (a.date < b.date ? 1 : -1)).map((s) => {
            const end = erasedOn(s, list, rule);
            return (
              <li key={s.id} className={end && end <= today ? 'erased' : ''}>
                <div><p><strong>{v(SANCTIONS[s.kind].label)}</strong>{' '}<DateText value={s.date} />{s.facts && <>{' '}<span dir="auto">{s.facts}</span></>}</p>
                  <p className="small muted">{end ? <>{t(end <= today ? 'sanctionErased' : 'sanctionUntil')} <DateText value={end} /></> : t('sanctionKept')}</p></div>
                <button type="button" className="plain square" aria-label={`${t('sanctionRemove')} ${v(SANCTIONS[s.kind].label)}`} title={t('sanctionRemove')}
                  onClick={() => { onChange({ ...draft, sanctions: list.filter((x) => x.id !== s.id) }); undo(t('removedSanction'), draft.id, (d) => ({ ...d, sanctions: [...(d.sanctions ?? []), s] })); }}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>
      )}
      <form className="fields" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label>{t('sanctionKind')}<select value={kind} onChange={(e) => setKind(e.target.value as SanctionKind)}>{(Object.keys(SANCTIONS) as SanctionKind[]).map((k) => <option key={k} value={k}>{v(SANCTIONS[k].label)}</option>)}</select></label>
        <label>{t('sanctionFact')}<input type="date" min="1940-01-01" max="2100-12-31" value={factDate} onChange={(e) => setFactDate(e.target.value)} /></label>
        <label>{t('sanctionDate')}<input type="date" min="1940-01-01" max="2100-12-31" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>{t('sanctionFacts')}<input value={facts} maxLength={200} dir="auto" onChange={(e) => setFacts(e.target.value)} /></label>
        {reversed && <p className="bad small" role="alert">{t('sanctionReversed')}</p>}
        <button type="submit" disabled={!date || reversed}><Icon name="plus" />{t('sanctionAdd')}</button>
      </form>
    </section>
  );
}

function StepBody({ step, draft, today, early, audit, onAnswer, onChange, onTemplate, onNext, next }: {
  step: Step; draft: Draft; today: string; early: boolean; audit: boolean; next: boolean;
  onAnswer: (q: Question, x: Answer | undefined) => void; onChange: (d: Draft) => void; onTemplate: (id: string) => void; onNext: () => void;
}): ReactNode {
  const { t, v, colon } = useText();
  return (
    <div className="step-body">
      <p className="aim">{v(step.aim)}</p>
      {early && <p className="notice bad">{t('pathWait')}</p>}
      <dl className="meta">
        <div><dt>{t('pathWho')}</dt><dd>{v(step.who)}</dd></div>
        {!audit && <div><dt>{t('pathWhen')}</dt><dd>{step.earliest || step.latest
          ? <>{step.earliest && <>{t('pathFrom')} <DateText value={step.earliest} /> </>}{step.latest && <strong className={step.latest < today && step.state !== 'done' ? 'bad' : ''}>{t('pathUntil')} <DateText value={step.latest} /></strong>}</>
          : <span className="muted">{t('pathNoDate')}</span>}</dd></div>}
      </dl>
      {!audit && step.todo.length > 0 && <section className="block"><h4>{t('pathDo')}{' '}<span className="small muted">({t('pathDoNote')})</span></h4><ol className="todo">{step.todo.map((x) => <li key={x.fr}>{v(x)}</li>)}</ol></section>}
      <details className="block law" open={!audit}><summary>{t('pathLaw')}</summary><Laws list={step.law} /></details>
      {(step.id === 'qualify' || step.id === 'sanction') && <Sanctions draft={draft} today={today} current={step.id === 'sanction'} onChange={onChange} />}
      {!audit && step.templates.length > 0 && (
        <section className="block"><h4>{t('pathDocs')}</h4>
          <div className="actions">{step.templates.flatMap((id) => { const x = TEMPLATES.find((y) => y.id === id); return x ? [<button key={id} type="button" onClick={() => onTemplate(id)}><Icon name="documents" />{v(x.title)}</button>] : []; })}</div>
        </section>
      )}
      {step.questions.length > 0 && <section className="block answers"><h4>{t('pathAnswer')}</h4>{step.questions.map((q) => <Field key={q.id} q={q} value={draft.answers[q.id]} onChange={(x) => onAnswer(q, x)} />)}</section>}
      {step.points.length > 0 && <section className="block" aria-live="polite"><h4>{t('pathResult')}{colon}</h4><Points list={step.points} fix={!audit} /></section>}
      <div className="actions"><button type="button" className="primary flip" onClick={onNext}>{t(next ? 'pathNext' : 'pathSee')}<Icon name="next" /></button></div>
    </div>
  );
}

function OpinionView({ opinion, path, facts, draft, onTab, onOpen }: { onOpen: (point: string) => void; opinion: Opinion; path: Path; facts: Facts; draft: Draft; onTab: (x: Tab) => void }): ReactNode {
  const { t, v, lang } = useText();
  const { message, busy, run } = useExport();
  const audit = path.mode === 'audit';
  if (!audit && path.steps.length > 1 && !path.steps.some((s) => s.id === 'decision')) {
    return <section className="verdict-card reserved"><h2>{t('opinionSmall')}</h2><p>{t('opinionSmallNote')}</p></section>;
  }
  const save = (format: 'docx' | 'pdf' | 'share'): void => void run(auditReport(draft, lang, localToday(), book), format);
  const group = (key: UiKey, list: Point[], fix: boolean): ReactNode => list.length > 0 && <section className="panel"><h2>{t(key)} <bdi className="num muted">{list.length}</bdi></h2><Points list={list} fix={fix} {...(key === 'opinionOk' ? {} : { onOpen })} /></section>;
  return (
    <div className="stack">
      <section className={`verdict-card ${opinion.verdict}`} role="status">
        <p className="small">{t('opinionTitle')}</p>
        <h2>{v(opinion.title)}</h2>
        <p>{v(opinion.summary)}</p>
        <p className="small">{t('opinionLimit')}</p>
      </section>
      {(opinion.effects.length > 0 || (audit && facts.risk)) && (
        <section className="panel"><h2>{t('opinionEffects')}</h2>
          {opinion.effects.length > 0 && <Laws list={opinion.effects} />}
          {audit && facts.risk && <p>{t('opinionMoney')}{' '}<strong><Span min={facts.risk.min} max={facts.risk.max} /> {t('dinar')}</strong>{' '}<button type="button" className="link" onClick={() => onTab('estimate')}>{t('tabEstimate')}</button></p>}
        </section>
      )}
      {group('opinionBreaches', opinion.breaches, !audit)}
      {group('opinionDoubts', opinion.doubts, !audit)}
      {opinion.unproven.length > 0 && <section className="panel"><h2>{t('opinionUnproven')} <bdi className="num muted">{opinion.unproven.length}</bdi></h2><ul>{opinion.unproven.map((x) => <li key={x.fr}>{v(x)}</li>)}</ul><div className="actions"><button type="button" onClick={() => onTab('chances')}><Icon name="chances" />{t('opinionProofs')}</button></div></section>}
      {group('opinionOk', opinion.respected, false)}
      {opinion.unofficial > 0 && <p className="notice"><b className="num">{opinion.unofficial}</b> {t('opinionUnofficial')}. <button type="button" className="link" onClick={() => onTab('rules')}>{t('tabRules')}</button></p>}
      <section className="panel report">
        <div><h2>{t('opinionReport')}</h2><p className="muted">{t('opinionReportNote')}</p></div>
        <div className="actions">
          <button type="button" disabled={busy} onClick={() => save('docx')}><Icon name="download" />{t('docWord')}</button>
          <button type="button" disabled={busy} onClick={() => save('pdf')}><Icon name="download" />{t('docPdf')}</button>
          <Share disabled={busy} onShare={() => save('share')} />
        </div>
        <Result message={message} />
      </section>
    </div>
  );
}

export function PathTab({ draft, facts, today, onChange, onTab, onDoc }: {
  draft: Draft; facts: Facts; today: string; onChange: (d: Draft) => void; onTab: (x: Tab) => void; onDoc: (id: string) => void;
}): ReactNode {
  const { t, v, lang } = useText();
  const path = buildPath(draft, today, book);
  const kept = last.get(draft.id);
  const [view, setView] = useState<View>(kept?.view ?? 'steps');
  const [open, setOpen] = useState<StepId | null>(kept ? kept.step : path.current ?? 'start');
  useEffect(() => void last.set(draft.id, { step: open, view }), [draft.id, open, view]);
  const audit = path.mode === 'audit';
  const at = path.steps.findIndex((s) => s.id === path.current);

  const answer = (q: Question, x: Answer | undefined): void => {
    const answers = { ...draft.answers };
    if (x === undefined) delete answers[q.id];
    else answers[q.id] = x;
    onChange({ ...draft, answers });
  };
  const template = (id: string): void => {
    const tpl = TEMPLATES.find((x) => x.id === id);
    if (!tpl) return;
    const doc = newDoc(crypto.randomUUID(), tpl, draft, lang, today);
    onChange({ ...draft, documents: [...(draft.documents ?? []), doc] });
    onDoc(doc.id);
  };
  const reveal = (id: string): void => void requestAnimationFrame(() => {
    const e = document.getElementById(id);
    e?.scrollIntoView({ block: 'start' });
    e?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  });
  const openPoint = (id: string): void => {
    const s = path.steps.find((x) => x.points.some((p) => p.id === id));
    if (s) { setOpen(s.id); setView('steps'); reveal(`step-${s.id}`); }
  };
  const follow = (i: number): void => {
    const next = path.steps[i + 1];
    if (next) { setOpen(next.id); reveal(`step-${next.id}`); } else { setView('opinion'); reveal('panel'); }
  };
  return (
    <div className="stack">
      <div className="path-head">
        <Segmented<View> name="path-view" value={view} onChange={setView} options={[{ value: 'steps', label: t('pathSteps') }, { value: 'opinion', label: t('pathOpinion') }]} />
        <p className="muted"><progress max={path.steps.length} value={path.done} aria-label={t('pathDone')} />{' '}<bdi dir="ltr" className="num">{path.done}/{path.steps.length}</bdi> {t('pathDone')}</p>
      </div>
      {view === 'opinion' ? <OpinionView opinion={opinionOf(draft, path, today, book)} path={path} facts={facts} draft={draft} onTab={onTab} onOpen={openPoint} /> : (
        <>
          {path.conflicts.map((c) => <p key={c.fr} className="notice bad"><Rich text={v(c)} /></p>)}
          <ol className="path-steps">
            {path.steps.map((s, i) => {
              const now = s.id === path.current, shown = open === s.id, look = STATE[s.state];
              return (
                <li key={s.id} id={`step-${s.id}`} className={`${s.state}${now ? ' now' : ''}${shown ? ' open' : ''}`}>
                  <button type="button" className="step-head" aria-expanded={shown} onClick={() => setOpen(shown ? null : s.id)}>
                    <span className="step-icon">{look.icon ? <Icon name={look.icon} size={20} /> : <span className="num">{i + 1}</span>}</span>
                    <span className="step-name"><Both value={s.title} /></span>
                    <span className="small state">{t(now && s.state === 'todo' ? 'pathStateNow' : look.key)}{!audit && s.latest && s.state !== 'done' && <><br /><DateText value={s.latest} /></>}</span>
                    <Icon name={shown ? 'up' : 'down'} />
                  </button>
                  {shown && <StepBody step={s} draft={draft} today={today} audit={audit} early={!audit && at >= 0 && i > at} next={i < path.steps.length - 1} onAnswer={answer} onChange={onChange} onTemplate={template} onNext={() => follow(i)} />}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
