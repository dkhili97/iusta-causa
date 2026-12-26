import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NOTE_STATUSES, PRIORITIES, sortNotes, USER_KINDS, type Note, type NoteKind, type NoteStatus, type Priority } from '../app/feedback.ts';
import type { UiKey } from '../app/strings.ts';
import { Icon, type IconName } from './icons.tsx';
import { DateText, Segmented, useText } from './parts.tsx';
import { areaKey } from './places.ts';

const KIND: Record<NoteKind, { key: UiKey; icon: IconName }> = {
  idea: { key: 'noteIdea', icon: 'feedback' }, bug: { key: 'noteBug', icon: 'bug' }, legal: { key: 'noteLegal', icon: 'rules' },
  error: { key: 'noteError', icon: 'bug' }, gap: { key: 'noteGap', icon: 'questions' }, unknown: { key: 'noteUnknown', icon: 'questions' },
  rule: { key: 'noteRule', icon: 'rules' }, override: { key: 'noteOverride', icon: 'rules' }, verdict: { key: 'noteVerdict', icon: 'court' },
};
const STATUS: Record<NoteStatus, { key: UiKey; color: string }> = {
  new: { key: 'noteNew', color: 'ochre' }, planned: { key: 'notePlanned', color: 'blue' }, done: { key: 'noteDone', color: 'green' }, rejected: { key: 'noteRejected', color: 'gray' },
};
const PRIORITY: Record<Priority, UiKey> = { high: 'prioHigh', medium: 'prioMedium', low: 'prioLow' };
const mine = (n: Note): boolean => (USER_KINDS as readonly NoteKind[]).includes(n.kind);

function Where({ area }: { area: string }): ReactNode {
  const { t } = useText();
  const key = areaKey(area);
  return <>{key ? t(key) : t('areaApp')}</>;
}

export type NewIdea = { kind: NoteKind; priority: Priority; text: string };

/** Fenêtre ouverte depuis n'importe quel écran ; l'écran concerné est noté tout seul. */
export function SuggestDialog({ open, area, onClose, onSend }: { open: boolean; area: string; onClose: () => void; onSend: (x: NewIdea) => Promise<boolean> }): ReactNode {
  const { t, colon } = useText();
  const box = useRef<HTMLDialogElement>(null);
  const blank: NewIdea = { kind: 'idea', priority: 'medium', text: '' };
  const [form, setForm] = useState(blank);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (open && !box.current?.open) {
      setFailed(false);
      box.current?.showModal();
    }
  }, [open]);
  const send = async (): Promise<void> => {
    if (!form.text.trim()) return;
    if (await onSend(form)) {
      setForm(blank);
      box.current?.close();
    } else setFailed(true);
  };
  return (
    <dialog ref={box} className="confirm suggest" aria-labelledby="suggest-title" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <h2 id="suggest-title">{t('suggest')}</h2>
        <p className="muted small">{t('suggestArea')}{colon}<Where area={area} /></p>
        <Segmented<NoteKind> name="note-kind" value={form.kind} onChange={(kind) => setForm({ ...form, kind })} options={USER_KINDS.map((k) => ({ value: k, label: t(KIND[k].key) }))} />
        <label>{t('suggestText')}<textarea autoFocus rows={5} maxLength={3000} placeholder={t('suggestPlaceholder')} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></label>
        <label>{t('priority')}<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(PRIORITY[p])}</option>)}</select></label>
        <p className="muted small">{t('suggestPrivacy')}</p>
        {failed && <p className="bad" role="alert">{t('feedbackError')}</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={!form.text.trim()}>{t('suggestSend')}</button>
          <button type="button" onClick={() => box.current?.close()}>{t('cancel')}</button>
        </div>
      </form>
    </dialog>
  );
}

export function FeedbackPage({ notes, onSuggest, onUpdate, onRemove }: {
  notes: Note[]; onSuggest: () => void; onUpdate: (id: string, p: { status?: NoteStatus; priority?: Priority }) => void; onRemove: (n: Note) => void;
}): ReactNode {
  const { t, v, lang, colon } = useText();
  const [origin, setOrigin] = useState<'all' | 'mine' | 'auto'>('all');
  const [closed, setClosed] = useState(false);
  const [path, setPath] = useState('');
  const [copied, setCopied] = useState(false);
  const phrase = t('handoffPhrase').replace('{file}', path);
  useEffect(() => void window.desk.feedback.path().then(setPath, () => undefined), []);
  const { phone } = window.desk;
  const active = (n: Note): boolean => n.status === 'new' || n.status === 'planned';
  const list = sortNotes(notes).filter((n) => (origin === 'all' || (origin === 'mine') === mine(n)) && (closed || active(n)));
  const waiting = notes.filter(active);
  const hidden = notes.length - waiting.length;
  return (
    <main className="page feedback">
      <div className="page-head">
        <div><h1>{t('feedback')}</h1><p className="muted">{t('hintFeedback')}</p></div>
        <button type="button" className="primary" onClick={onSuggest}><Icon name="plus" />{t('suggest')}</button>
      </div>
      <section className="panel handoff">
        <h2>{t('handoff')}</h2>
        <p>{t(phone ? 'handoffPhone' : 'handoffText')}</p>
        <div className="actions">
          {!phone && <q className="phrase">{t('handoffPhrase').split('{file}')[0]}<bdi dir="ltr" className="path">{path}</bdi>{t('handoffPhrase').split('{file}')[1]}</q>}
          {!phone && <button type="button" onClick={() => void navigator.clipboard.writeText(phrase).then(() => setCopied(true), () => setCopied(false))}><Icon name={copied ? 'check' : 'copy'} />{t(copied ? 'copied' : 'copy')}</button>}
          <button type="button" onClick={() => void window.desk.feedback.show()}><Icon name="files" />{t(phone ? 'exportFile' : 'showFile')}</button>
        </div>
      </section>
      <div className="lib-tools">
        <Segmented<'all' | 'mine' | 'auto'> name="origin" value={origin} onChange={setOrigin} options={[
          { value: 'all', label: t('libAll') }, { value: 'mine', label: <>{t('noteMine')} <span className="num">{waiting.filter(mine).length}</span></> },
          { value: 'auto', label: <>{t('noteAuto')} <span className="num">{waiting.filter((n) => !mine(n)).length}</span></> }]} />
        {hidden > 0 && <label className="check"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />{t('noteClosed')} <span className="num">{hidden}</span></label>}
      </div>
      {list.length === 0 ? <div className="empty"><Icon name="feedback" size={40} /><h2>{t('noteNone')}</h2><p>{t('noteNoneText')}</p></div> : (
        <ul className="rules notes">
          {list.map((n) => (
            <li key={n.id} className="rule note">
              <span className="module-icon"><Icon name={KIND[n.kind].icon} size={20} /></span>
              <div>
                <p className="small muted">{t(KIND[n.kind].key)} · <Where area={n.area} /></p>
                <p className="note-text" dir="auto">{v(n.text)}</p>
                {n.again && <p className="warn small">{t('noteAgain')}</p>}
                {n.answer && <p className="answer" dir="auto"><strong>{t('noteAnswer')}</strong>{colon}{n.answer}</p>}
                {n.detail && <details><summary>{t('noteDetail')}</summary><pre dir="ltr">{n.detail}</pre></details>}
                <p className="small muted">{n.count > 1 && <>{t('noteCount')}{colon}<span className="num">{n.count}</span> · </>}{t('noteLast')} <DateText value={n.lastOn} /></p>
              </div>
              <div className="note-tools">
                <select className="chip-select" data-color={STATUS[n.status].color} aria-label={`${t('noteStatus')}, ${n.text[lang].slice(0, 60)}`} value={n.status} onChange={(e) => onUpdate(n.id, { status: e.target.value as NoteStatus })}>
                  {NOTE_STATUSES.map((s) => <option key={s} value={s} data-color={STATUS[s].color}>{t(STATUS[s].key)}</option>)}
                </select>
                <select aria-label={`${t('priority')}, ${n.text[lang].slice(0, 60)}`} value={n.priority} onChange={(e) => onUpdate(n.id, { priority: e.target.value as Priority })}>
                  {PRIORITIES.map((p) => <option key={p} value={p}>{t(PRIORITY[p])}</option>)}
                </select>
                {mine(n) && <button type="button" className="plain square" aria-label={t('noteRemove')} title={t('noteRemove')} onClick={() => onRemove(n)}><Icon name="remove" /></button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
