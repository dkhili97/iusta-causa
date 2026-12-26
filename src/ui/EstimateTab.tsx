import type { ReactNode } from 'react';
import type { Draft } from '../app/questions.ts';
import { exposure } from '../app/summary.ts';
import type { UiKey } from '../app/strings.ts';
import { evaluateCase, type Evaluation } from '../engine/index.ts';
import type { AmountItem, CaseFile, Criterion, Reading, Scenario } from '../engine/types.ts';
import { book } from './data.ts';
import { Basis, Both, Money, RangeBar, Rich, Segmented, Span, useText } from './parts.tsx';

const MATCH: Record<Scenario['match'], UiKey> = { yes: 'matchYes', possible: 'matchPossible', no: 'matchNo' };
const ORDER: Scenario['match'][] = ['yes', 'possible', 'no'];
const CRITERIA: [Criterion, UiKey][] = [
  ['qualification', 'cQualification'], ['seniority', 'cSeniority'], ['age', 'cAge'], ['wage', 'cWage'],
  ['family', 'cFamily'], ['pension', 'cPension'], ['procedure', 'cProcedure'], ['circumstances', 'cCircumstances'],
];

function Item({ i }: { i: AmountItem }): ReactNode {
  const { t, v } = useText();
  return (
    <div className="item">
      <h4><Both value={i.label} /> <span className="item-total"><Span min={i.min} max={i.max} /> {t('dinar')}</span></h4>
      <ol>{i.steps.map((s) => <li key={s.fr}><Rich text={v(s)} /></li>)}</ol>
      {i.rules.length > 0 && <Basis rules={i.rules} />}
    </div>
  );
}

function ReadingRow({ r, scale, faded, midKey, onRules }: { r: Reading; midKey: UiKey; scale: bigint; faded: boolean; onRules: () => void }): ReactNode {
  const { t, v, colon } = useText();
  const x = r.indicative;
  return (
    <div className="reading">
      <h3>{v(r.title)}</h3>
      <RangeBar {...x} scale={scale} faded={faded} midKey={midKey} />
      <dl>
        <div><dt>{t('min')}</dt><dd><Money value={x.min} /></dd></div>
        <div><dt>{t(midKey)}</dt><dd><Money value={x.likely} /></dd></div>
        <div><dt>{t('max')}</dt><dd><Money value={x.max} /></dd></div>
      </dl>
      <details>
        <summary>{t('whyAmount')}</summary>
        {r.items.map((i) => <Item key={i.id} i={i} />)}
        {r.excluded.length > 0 && <div className="item"><h4>{t('notCounted')}</h4><ul>{r.excluded.map((e) => <li key={e.label.fr}>{v(e.label)}{colon}<Rich text={v(e.reason)} /></li>)}</ul></div>}
      </details>
      {!faded && (r.final
        ? <p className="ok small">{t('finalOk')}</p>
        : <p className="warn small">{r.pending.length > 0 ? `${t('finalPending')} (${r.pending.length})` : t('finalBlocked')}. <button type="button" className="link" onClick={onRules}>{t('reviewRules')}</button></p>)}
    </div>
  );
}

function Options({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }): ReactNode {
  const { t } = useText();
  const { options } = draft;
  const set = (patch: Draft['options'], drop?: keyof Draft['options']): void => {
    const next = { ...options, ...patch };
    if (drop) delete next[drop];
    onChange({ ...draft, options: next });
  };
  const criterion = (k: Criterion, x: string): void => {
    const criteria = { ...options.criteria };
    if (x === '') delete criteria[k];
    else criteria[k] = Number(x);
    set({ criteria });
  };
  return (
    <section className="options">
      <h2>{t('settings')}</h2>
      <fieldset><legend>{t('dayDivisor')}</legend>
        <Segmented name="divisor" value={String(options.dayDivisor ?? 'both')}
          options={[{ value: 'both', label: t('bothReadings') }, { value: '26', label: `${t('divBy')} 26` }, { value: '30', label: `${t('divBy')} 30` }]}
          onChange={(x) => (x === 'both' ? set({}, 'dayDivisor') : set({ dayDivisor: x === '26' ? 26 : 30 }))} />
      </fieldset>
      <fieldset><legend>{t('yearFraction')}</legend>
        <Segmented name="fraction" value={options.yearFraction ?? 'both'}
          options={[{ value: 'both', label: t('bothReadings') }, { value: 'complete', label: t('yearComplete') }, { value: 'prorata', label: t('yearProrata') }]}
          onChange={(x) => (x === 'both' ? set({}, 'yearFraction') : set({ yearFraction: x as 'complete' | 'prorata' }))} />
      </fieldset>
      <details>
        <summary>{t('criteria')}</summary>
        <p className="muted small">{t('criteriaNote')}</p>
        <div className="criteria">
          {CRITERIA.map(([k, key]) => (
            <label key={k}>{t(key)}
              <select value={options.criteria?.[k] ?? ''} onChange={(e) => criterion(k, e.target.value)}>
                <option value="">{t('notSet')}</option><option value="0">{t('favEmployer')}</option><option value="0.5">{t('neutral')}</option><option value="1">{t('favWorker')}</option>
              </select>
            </label>
          ))}
        </div>
      </details>
    </section>
  );
}

function Compare({ file, today }: { file: CaseFile; today: string }): ReactNode {
  const { t, v } = useText();
  const rows = [...book.packs.values()].filter((p) => p.selectable).map((p) => ({ p, x: exposure(evaluateCase({ ...file, agreement: p.id }, today, book).estimate) }));
  return (
    <section>
      <h2>{t('compare')}</h2>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col">{t('agreement')}</th><th scope="col">{t('min')}</th><th scope="col">{t('max')}</th></tr></thead>
          <tbody>
            {rows.map(({ p, x }) => (
              <tr key={p.id} className={p.id === file.agreement ? 'current' : ''}>
                <th scope="row">{v(p.name)}{p.id === file.agreement && <span className="muted"> ({t('chosen')})</span>}</th>
                <td>{x && <Money value={x.min} />}</td><td>{x && <Money value={x.max} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function EstimateTab({ ev, file, draft, today, onChange, onRules }: {
  ev: Evaluation; file: CaseFile; draft: Draft; today: string; onChange: (d: Draft) => void; onRules: () => void;
}): ReactNode {
  const { t, v } = useText();
  const scenarios = [...ev.estimate.scenarios].sort((a, b) => ORDER.indexOf(a.match) - ORDER.indexOf(b.match));
  const scale = scenarios.flatMap((s) => s.readings.map((r) => r.indicative.max)).reduce((a, b) => (a > b ? a : b), 0n);
  const midKey = Object.keys(draft.options.criteria ?? {}).length > 0 ? 'likely' : 'middle';
  return (
    <div className="stack">
      {ev.estimate.alerts.length > 0 && <ul className="alerts">{ev.estimate.alerts.map((a) => <li key={a.fr}><Rich text={v(a)} /></li>)}</ul>}
      <section>
        <h2>{t('scenarios')}</h2>
        <p className="muted small">{t('scenariosNote')}</p>
        {scenarios.map((s) => (
          <article key={s.id} className={`scenario ${s.match}`}>
            <h3 className="scenario-title">{v(s.title)} <span className="match">{t(MATCH[s.match])}</span></h3>
            {s.readings.map((r) => <ReadingRow key={r.id} r={r} scale={scale} faded={s.match === 'no'} midKey={midKey} onRules={onRules} />)}
          </article>
        ))}
      </section>
      <Options draft={draft} onChange={onChange} />
      <Compare file={file} today={today} />
    </div>
  );
}
