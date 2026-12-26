import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { chancesOf, compareSettlement, evidenceFor, opponentArguments, whatIf, type Argument, type Chances, type Effect, type Goal } from '../app/chances.ts';
import type { Facts } from '../app/facts.ts';
import { normalizeNumber, type Draft, type Proof, type Question } from '../app/questions.ts';
import type { UiKey } from '../app/strings.ts';
import { articles, book, caselaw } from './data.ts';
import { Icon } from './icons.tsx';
import { Basis, Commit, Money, Rich, Segmented, Span, useText } from './parts.tsx';
import { CaseLine } from './LibraryPage.tsx';

const CONFIDENCE: Record<Chances['confidence'], UiKey> = { high: 'confHigh', medium: 'confMedium', low: 'confLow' };
const WEIGHT: Record<Argument['weight'], UiKey> = { strong: 'weightStrong', medium: 'weightMedium', weak: 'weightWeak' };
const GROUPS: { id: 'cause' | 'procedure' | 'amount'; key: UiKey }[] = [{ id: 'cause', key: 'evCause' }, { id: 'procedure', key: 'evProcedure' }, { id: 'amount', key: 'evAmount' }];

const Numbers = ({ low, high }: { low: number; high: number }): ReactNode => <bdi dir="ltr" className="num">{low === high ? low : `${low} – ${high}`}</bdi>;
/** Fourchette sur une règle de 0 à 100. Les nombres sont toujours écrits à côté. */
function Band({ low, high }: { low: number; high: number }): ReactNode {
  return <span className="range band" aria-hidden="true" style={{ '--from': `${low}%`, '--size': `${high - low}%` } as CSSProperties}><span className="bar" /></span>;
}

function Effects({ title, note, list }: { title: UiKey; note?: UiKey; list: Effect[] }): ReactNode {
  const { t, v } = useText();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 5);
  return (
    <div className="effects">
      <h3>{t(title)}</h3>
      {note && <p className="muted small">{t(note)}</p>}
      {list.length === 0 ? <p className="muted">{t('noLever')}</p> : (
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">{t('element')}</th><th scope="col">{t('change')}</th><th scope="col">{t('after')}</th><th scope="col">{t('amountAfter')}</th></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id}>
                  <th scope="row"><span className="effect"><Icon name={e.kind === 'proof' ? 'documents' : 'procedure'} size={16} />{v(e.label)}</span></th>
                  <td className={e.gain > 0 ? 'ok' : e.gain < 0 ? 'bad' : 'muted'}><bdi dir="ltr" className="num">{e.gain > 0 ? '+' : e.gain < 0 ? '−' : ''}{Math.abs(e.gain)}</bdi></td>
                  <td><Numbers {...e.range} /></td>
                  <td>{e.risk && <Span min={e.risk.min} max={e.risk.max} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.length > 5 && !all && <button type="button" className="link" onClick={() => setAll(true)}>{t('showAll')} ({list.length})</button>}
    </div>
  );
}

function Evidence({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }): ReactNode {
  const { t, v } = useText();
  const list = evidenceFor(draft);
  if (list.length === 0) return null;
  return (
    <section className="panel">
      <h2>{t('evidence')}</h2>
      <p className="muted small">{t('evidenceNote')}</p>
      {GROUPS.map((g) => {
        const items = list.filter((e) => e.group === g.id);
        return items.length > 0 && (
          <div key={g.id} className="proofs">
            <h3>{t(g.key)}</h3>
            {items.map((e) => (
              <fieldset key={e.id} className="proof"><legend>{v(e.label)}</legend>
                <Segmented<Proof> name={`proof-${e.id}`} value={draft.evidence?.[e.id]} onChange={(x) => onChange({ ...draft, evidence: { ...draft.evidence, [e.id]: x } })}
                  options={[{ value: 'have', label: t('proofHave') }, { value: 'weak', label: t('proofWeak') }, { value: 'missing', label: t('proofMissing') }]} />
              </fieldset>
            ))}
          </div>
        );
      })}
    </section>
  );
}

function Opponent({ list }: { list: Argument[] }): ReactNode {
  const { t, v } = useText();
  if (list.length === 0) return null;
  return (
    <section>
      <h2>{t('arguments')}</h2>
      <ul className="rules">
        {list.map((a) => (
          <li key={a.id} className="rule argument">
            <p className={`small weight ${a.weight}`}>{t(WEIGHT[a.weight])}</p>
            <h3><q>{v(a.claim)}</q></h3>
            <p><strong>{t('reply')}</strong> {v(a.reply)}</p>
            <Basis rules={book.rules.filter((r) => a.rules.includes(r.id))} />
            {a.articles.length > 0 && <ul className="basis">{articles.filter((x) => a.articles.includes(x.id)).map((x) => <li key={x.id} title={v(x.text)}>{v(x.article)}</li>)}</ul>}
            {a.cases.length > 0 && <ul className="basis">{caselaw.cases.filter((c) => a.cases.includes(c.id)).map((c) => <CaseLine key={c.id} c={c} />)}</ul>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Trends({ ids }: { ids?: string[] }): ReactNode {
  const { t, v } = useText();
  const list = caselaw.trends.filter((x) => !ids || ids.includes(x.id));
  if (list.length === 0) return null;
  return (
    <section>
      <h2>{t('trends')}</h2>
      <p className="muted small">{t('trendsNote')}</p>
      {list.map((x) => (
        <article key={x.id} className="panel trend">
          <h3>{v(x.title)}</h3>
          <div className="sides">
            {x.sides.map((s) => (
              <div key={s.label.fr}>
                <h4>{v(s.label)}</h4>
                <p>{v(s.effect)}</p>
                <ul className="basis">{s.cases.length === 0 ? <li className="muted">{t('noCase')}</li> : caselaw.cases.filter((c) => s.cases.includes(c.id)).map((c) => <CaseLine key={c.id} c={c} />)}</ul>
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}

function Settlement({ draft, facts, onChange }: { draft: Draft; facts: Facts; onChange: (d: Draft) => void }): ReactNode {
  const { t } = useText();
  const { offer = '', costs = '' } = draft.settlement ?? {};
  const view = compareSettlement(facts.risk, offer, costs);
  const text: Record<'below' | 'inside' | 'above', UiKey> = { below: 'offerBelow', inside: 'offerInside', above: 'offerAbove' };
  const set = (patch: { offer?: string; costs?: string }): void => onChange({ ...draft, settlement: { ...draft.settlement, ...patch } });
  return (
    <section className="panel">
      <h2>{t('settlement')}</h2>
      <p className="muted small">{t('settlementNote')}</p>
      <div className="fields">
        <label>{t('offer')}<Commit className="num" dir="ltr" inputMode="decimal" placeholder="1000.000" value={offer} onCommit={(x) => set({ offer: normalizeNumber(x) })} /></label>
        <label>{t('costs')}<Commit className="num" dir="ltr" inputMode="decimal" placeholder="1000.000" value={costs} onCommit={(x) => set({ costs: normalizeNumber(x) })} /></label>
      </div>
      {view && <div aria-live="polite"><p>{t('goingOn')} <strong><Money value={view.min} /> – <Money value={view.max} /> {t('dinar')}</strong></p><p className="verdict">{t(text[view.verdict])}</p></div>}
    </section>
  );
}

export function ChancesTab({ draft, facts, today, onChange, onGo }: { draft: Draft; facts: Facts; today: string; onChange: (d: Draft) => void; onGo: (q: Question) => void }): ReactNode {
  const { t, v, colon } = useText();
  const [picked, setPicked] = useState<Goal>('reject');
  const c = useMemo(() => chancesOf(draft, today, book), [draft, today]);
  const goal = c.goals.find((g) => g.id === picked)?.range ? picked : 'reject';
  const effects = useMemo(() => whatIf(draft, goal, today, book), [draft, goal, today]);
  const args = useMemo(() => opponentArguments(draft, today, book), [draft, today]);

  return (
    <div className="stack">
      {c.state === 'blocked' ? (
        <section className="gate">
          <h2>{t('chancesBlocked')}</h2>
          <p>{t('chancesBlockedNote')}</p>
          <ul className="go">{c.missing.map((q) => <li key={q.id}><button type="button" className="link" onClick={() => onGo(q)}>{v(q.label)}</button></li>)}</ul>
          {c.errors.map((e) => <p key={e.fr}>{v(e)}</p>)}
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="goal-head"><h2>{t('goal')}</h2><p>{t('confidence')}{colon}<strong className={c.confidence === 'low' ? 'warn' : ''}>{t(CONFIDENCE[c.confidence])}</strong></p></div>
            <p className="notice">{t('chancesNote')}{c.simulated && <> {t('chancesSimulated')}</>}</p>
            <div className="goals">
              {c.goals.map((g) => (
                <label key={g.id} className={g.range ? '' : 'off'}>
                  <input type="radio" name="goal" checked={goal === g.id} disabled={!g.range} onChange={() => setPicked(g.id)} />
                  <span className="goal-text"><strong>{v(g.title)}</strong><span className="small muted">{v(g.meaning)}</span></span>
                  {g.range ? <><Band {...g.range} /><span className="goal-value"><Numbers {...g.range} /></span></> : <span className="muted goal-value">{t('statusNa')}</span>}
                </label>
              ))}
            </div>
          </section>
          <section>
            <h2>{t('axes')}</h2>
            <p className="muted small">{t('axesNote')}</p>
            <ul className="axes">
              {c.axes.map((a) => (
                <li key={a.id}>
                  <h3>{v(a.title)}</h3>
                  {a.range ? <><Band {...a.range} /><Numbers low={Math.round(a.range.low)} high={Math.round(a.range.high)} /></> : <span className="muted off-axis">{t('noEffect')}</span>}
                  <p className="small muted"><Rich text={v(a.why)} /></p>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>{t('whatIf')}</h2>
            <p className="muted small">{t('whatIfNote')}</p>
            <Effects title="improves" list={effects.improve} />
            {effects.protect.length > 0 && <Effects title="protects" note="protectsNote" list={effects.protect} />}
          </section>
        </>
      )}
      <Evidence draft={draft} onChange={onChange} />
      <Opponent list={args} />
      {c.trends.length > 0 && <Trends ids={c.trends} />}
      {facts.risk && <Settlement draft={draft} facts={facts} onChange={onChange} />}
    </div>
  );
}
