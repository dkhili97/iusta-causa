import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { searchLibrary, type CourtCase, type EntryKind } from '../app/library.ts';
import type { UiKey } from '../app/strings.ts';
import type { RuleStatus } from '../engine/types.ts';
import { Trends } from './ChancesTab.tsx';
import { book, library } from './data.ts';
import { Icon } from './icons.tsx';
import { Both, RULE_STATUS, Segmented, useText } from './parts.tsx';

const READ: Record<CourtCase['read'], UiKey> = { summary: 'readSummary', headline: 'readHeadline', secondhand: 'readSecondhand' };

export function SourceLink({ id }: { id: string }): ReactNode {
  const { v } = useText();
  const s = book.sources[id];
  return s ? <a href={new URL(s.url).href} target="_blank" rel="noreferrer">{v(s)}</a> : null;
}

/** Un arrêt : son numéro ouvre la source, et l'on dit toujours ce qui a réellement été lu. */
export function CaseLine({ c }: { c: CourtCase }): ReactNode {
  const { t, v } = useText();
  const url = book.sources[c.source]?.url;
  return (
    <li title={v(c.text)}>
      {url && <a href={new URL(url).href} target="_blank" rel="noreferrer"><bdi dir="ltr" className="num">{c.number}</bdi></a>} <bdi dir="ltr" className="num">{c.date.split('-').reverse().join('/')}</bdi> <span className={c.status === 'unverified' ? 'warn' : 'muted'}>{t(READ[c.read])}</span>
    </li>
  );
}

export function LibraryPage(): ReactNode {
  const { t, colon } = useText();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<EntryKind | 'all'>('all');
  const [status, setStatus] = useState<RuleStatus | 'all'>('all');
  const text = useDeferredValue(query);
  const found = useMemo(() => searchLibrary(library, text, kind, status), [text, kind, status]);
  return (
    <main className="page library">
      <div className="page-head"><div><h1>{t('library')}</h1><p className="muted">{t('hintLibrary')}</p></div></div>
      <div className="lib-tools">
        <label className="search"><Icon name="search" /><input type="search" aria-label={t('libSearch')} placeholder={t('libSearch')} value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <Segmented<EntryKind | 'all'> name="kind" value={kind} onChange={setKind}
          options={[{ value: 'all', label: t('libAll') }, { value: 'rule', label: t('libRules') }, { value: 'case', label: t('libCases') }, { value: 'term', label: t('libTerms') }, { value: 'open', label: t('libOpen') }]} />
        <label className="inline-label">{t('libStatus')}
          <select value={status} onChange={(e) => setStatus(e.target.value as RuleStatus | 'all')}>
            <option value="all">{t('libAll')}</option>{(Object.keys(RULE_STATUS) as RuleStatus[]).map((s) => <option key={s} value={s}>{t(RULE_STATUS[s])}</option>)}
          </select>
        </label>
        <p className="muted count" role="status">{t('libCount')}{colon}<b className="num">{found.length}</b></p>
      </div>
      {found.length === 0 ? <p className="empty">{t('libNone')}</p> : (
        <ul className="rules entries">
          {found.map((e) => (
            <li key={e.id} className="rule">
              <h2><Both value={e.title} /></h2>
              <p className="small entry-meta">{e.status && <span className={e.status === 'official' ? 'ok' : e.status === 'unverified' ? 'bad' : 'warn'}>{t(RULE_STATUS[e.status])}</span>}{e.read && <span className="muted">{t(READ[e.read])}</span>}</p>
              <Both value={e.text} />
              {e.source && <p className="muted small">{t('source')}{colon}<SourceLink id={e.source} /></p>}
            </li>
          ))}
        </ul>
      )}
      {(kind === 'case' || kind === 'all') && text === '' && <div className="stack"><Trends /></div>}
    </main>
  );
}
