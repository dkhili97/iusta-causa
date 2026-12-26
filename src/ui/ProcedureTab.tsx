import type { ReactNode } from 'react';
import type { Evaluation } from '../engine/index.ts';
import type { CheckResult, CheckStatus } from '../engine/types.ts';
import { Basis, Both, DateText, Rich, SEVERITY, StatusMark, useText } from './parts.tsx';

const ORDER: CheckStatus[] = ['breach', 'unknown', 'open', 'ok', 'na'];

function Check({ c, after }: { c: CheckResult; after: boolean }): ReactNode {
  const { t, v, colon } = useText();
  const act = c.status !== 'ok' && c.status !== 'na';
  return (
    <tr>
      <th scope="row"><Both value={c.title} /></th>
      <td><StatusMark status={c.status} />{act && <span className="muted small block">{t(SEVERITY[c.severity])}</span>}</td>
      <td><Rich text={v(c.detail)} />{act && <span className="muted small block">{t(after ? 'fixAfter' : 'fixBefore')}{colon}{v(c.fix)}</span>}</td>
      <td>{c.rule && <Basis rules={[c.rule]} />}</td>
    </tr>
  );
}

export function ProcedureTab({ ev }: { ev: Evaluation }): ReactNode {
  const { t, v } = useText();
  const { plan, readiness } = ev;
  const checks = [...ev.checks].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  return (
    <div className="stack">
      {readiness && (
        <section className={readiness.ready ? 'gate open' : 'gate'} role="status">
          <h2>{t(readiness.ready ? 'gateOpen' : 'gateClosed')}</h2>
          {readiness.ready
            ? <p>{t('gateOpenNote')}</p>
            : <><p>{t('gateMissing')}</p><ul>{readiness.causeMissing && <li>{t('gateCause')}</li>}{readiness.blocking.map((c) => <li key={c.id}>{v(c.title)}</li>)}</ul></>}
        </section>
      )}
      {plan && (
        <section>
          <h2>{t('plan')}</h2>
          {plan.conflicts.map((c) => <p key={c.fr} className="notice bad"><Rich text={v(c)} /></p>)}
          <div className="scroll">
            <table>
              <thead><tr><th scope="col">{t('planStep')}</th><th scope="col">{t('planFrom')}</th><th scope="col">{t('planUntil')}</th><th scope="col">{t('planDoc')}</th><th scope="col">{t('basis')}</th></tr></thead>
              <tbody>
                {plan.steps.map((s) => (
                  <tr key={s.id}>
                    <th scope="row"><Both value={s.title} /></th>
                    <td>{s.earliest && <DateText value={s.earliest} />}</td>
                    <td>{s.latest && <strong><DateText value={s.latest} /></strong>}</td>
                    <td>{v(s.document)}</td>
                    <td>{s.rule && <Basis rules={[s.rule]} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {ev.estimate.alerts.length > 0 && <ul className="alerts">{ev.estimate.alerts.map((a) => <li key={a.fr}><Rich text={v(a)} /></li>)}</ul>}
      <section>
        <h2>{t('checks')}</h2>
        {!plan && <p className="muted">{t('integrity')}</p>}
        <div className="scroll">
          <table>
            <thead><tr><th scope="col">{t('checkName')}</th><th scope="col">{t('checkState')}</th><th scope="col">{t('checkDetail')}</th><th scope="col">{t('basis')}</th></tr></thead>
            <tbody>{checks.map((c) => <Check key={c.id} c={c} after={!plan} />)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
