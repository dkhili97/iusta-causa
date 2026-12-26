import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Property } from '../app/database.ts';
import { describe, type Entry } from '../app/history.ts';
import type { Draft } from '../app/questions.ts';
import { book } from './data.ts';
import { Icon } from './icons.tsx';
import { useText } from './parts.tsx';

export function HistoryDialog({ draft, properties, onClose }: { draft: Draft; properties: Property[]; onClose: () => void }): ReactNode {
  const { t, lang, colon } = useText();
  const box = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
    // Laisse d'abord s'écrire la dernière frappe.
    const wait = window.setTimeout(() => void window.desk.history(draft.id).then(setEntries, () => setFailed(true)), 350);
    return () => window.clearTimeout(wait);
  }, [draft.id]);
  const when = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-TN-u-nu-latn' : 'fr', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <dialog ref={box} className="sheet" aria-labelledby="history-title" onClose={onClose}>
      <div>
        <div className="sheet-head"><h2 id="history-title">{t('history')}</h2><button type="button" className="plain square" aria-label={t('close')} title={t('close')} onClick={() => box.current?.close()}><Icon name="close" /></button></div>
        <p className="muted small">{t('historyNote')}</p>
        {failed && <p className="bad" role="alert">{t('loadError')}</p>}
        {entries?.length === 0 && <p>{t('historyNone')}</p>}
        <ol className="timeline history">
          {entries?.map((e, i) => (
            <li key={i} className="past">
              <strong>{when.format(new Date(e.at))}</strong>
              {e.changes.length === 0 ? <p>{t('historyCreated')}</p> : (
                <dl>{e.changes.map((c) => {
                  const l = describe(c, lang, book, properties);
                  return <div key={c.path}><dt>{l.label}</dt><dd dir="auto"><span className="muted">{t('historyFrom')}{colon}{l.from || t('historyEmpty')}</span><br />{t('historyTo')}{colon}{l.to || t('historyEmpty')}</dd></div>;
                })}</dl>
              )}
            </li>
          ))}
        </ol>
      </div>
    </dialog>
  );
}
