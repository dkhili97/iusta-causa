import { useMemo, useState, type ReactNode } from 'react';
import type { Block, Doc } from '../app/document.ts';
import type { Lang } from '../app/format.ts';
import { normalizeNumber, type Draft, type SavedDoc } from '../app/questions.ts';
import { caseReport } from '../app/report.ts';
import { GROUPS, IDENTITY, mentionsOf, newDoc, render, TEMPLATES, type Template, type TemplateField } from '../app/templates.ts';
import { resolveRule } from '../engine/rules.ts';
import { articles, book, localToday } from './data.ts';
import { Icon } from './icons.tsx';
import { DateText, Segmented, useText } from './parts.tsx';
import { useUndo } from './undo.ts';

type Format = 'docx' | 'pdf' | 'share';
type Message = { ok: boolean; name?: string } | null;

/** Enregistre un document ; `null` si l'utilisateur annule. */
export function useExport(): { message: Message; busy: boolean; run: (doc: Doc, format: Format) => Promise<boolean> } {
  const [message, setMessage] = useState<Message>(null);
  const [busy, setBusy] = useState(false);
  const run = async (doc: Doc, format: Format): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      const name = await window.desk.exportDoc(doc, format);
      if (name) setMessage({ ok: true, name });
      return name !== null;
    } catch {
      setMessage({ ok: false });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { message, busy, run };
}
export function Result({ message }: { message: Message }): ReactNode {
  const { t, colon } = useText();
  if (!message) return null;
  return <p role="status" className={message.ok ? 'ok' : 'bad'}>{message.ok ? <>{t('docDone')}{colon}<bdi>{message.name}</bdi></> : t('docFailed')}</p>;
}

/** Sur le téléphone, envoie le fichier Word vers l'application choisie. */
export function Share({ disabled, onShare }: { disabled: boolean; onShare: () => void }): ReactNode {
  const { t } = useText();
  return window.desk.phone ? <button type="button" disabled={disabled} onClick={onShare}><Icon name="share" />{t('docShare')}</button> : null;
}

function Paper({ doc }: { doc: Doc }): ReactNode {
  const one = (b: Block, i: number): ReactNode => {
    switch (b.kind) {
      case 'title': return <h3 key={i} className="paper-title" dir="auto">{b.text}</h3>;
      case 'heading': return <h4 key={i} dir="auto">{b.text}</h4>;
      case 'p': case 'note': return <p key={i} dir="auto">{b.text}</p>;
      case 'list': return <ul key={i}>{b.items.map((x, k) => <li key={k} dir="auto">{x}</li>)}</ul>;
      case 'sign': return <div key={i} className="paper-sign">{b.items.map((x, k) => <span key={k}>{x}</span>)}</div>;
      case 'table': return null;
    }
  };
  return <div className="paper" lang={doc.lang} dir={doc.lang === 'ar' ? 'rtl' : 'ltr'}>{doc.blocks.map(one)}</div>;
}

function basisText(x: TemplateField, d: Draft, today: string, lang: Lang): string {
  const list = [
    ...(x.basis?.topics ?? []).map((topic) => resolveRule(book, topic, d.agreement, today, d.decisions)?.article[lang]),
    ...(x.basis?.rules ?? []).map((id) => (book.rules.find((r) => r.id === id)?.article ?? articles.find((a) => a.id === id)?.article)?.[lang]),
  ].filter((s) => s !== undefined);
  return [...new Set(list)].join(lang === 'ar' ? '، ' : ', ');
}

function Editor({ draft, saved, tpl, today, onChange, onBack }: { draft: Draft; saved: SavedDoc; tpl: Template; today: string; onChange: (d: Draft) => void; onBack: () => void }): ReactNode {
  const { t, v, lang: ui } = useText();
  const undo = useUndo();
  const { message, busy, run } = useExport();
  const { lang, values, text } = saved;
  const mentions = mentionsOf(tpl, values, text, lang);
  const missing = mentions.filter((m) => !m.ok);
  const patch = (p: Partial<SavedDoc>, identity?: Record<string, string>): void => {
    const next = { ...saved, ...p };
    onChange({ ...draft, ...(identity ? { identity } : {}), documents: (draft.documents ?? []).map((x) => (x.id === saved.id ? next : x)) });
  };
  const setValue = (x: TemplateField, value: string): void =>
    patch({ values: { ...values, [x.id]: value } }, IDENTITY.includes(x.id) ? { ...draft.identity, [x.id]: value } : undefined);
  const setText = (value: string | undefined): void => {
    const { text: _old, ...rest } = saved;
    const next: SavedDoc = value === undefined ? rest : { ...rest, text: value };
    onChange({ ...draft, documents: (draft.documents ?? []).map((x) => (x.id === saved.id ? next : x)) });
  };
  const save = async (format: Format, asDraft: boolean): Promise<void> => {
    const day = localToday();
    const doc = render(tpl, values, lang, day, asDraft, text);
    // Le rapport du dossier accompagne toujours le courrier à l'avocat.
    if (tpl.id === 'lawyer') doc.blocks.push(...caseReport(draft, lang, day, book).blocks);
    if (await run(doc, format)) patch({ exports: [...(saved.exports ?? []), { on: day, format, draft: asDraft }] });
  };
  const late = draft.answers['stage'] === 'after' && ['questionnaire', 'suspension', 'summons', 'rapporteur', 'minutes', 'opinion', 'dismissal', 'notice', 'resumeCall'].includes(tpl.id);
  return (
    <div className="stack">
      <div className="doc-head">
        <button type="button" className="plain flip" onClick={onBack}><Icon name="prev" />{t('docBack')}</button>
        <h2>{v(tpl.title)}</h2>
        <button type="button" className="plain square" aria-label={t('docRemove')} title={t('docRemove')} onClick={() => { onChange({ ...draft, documents: (draft.documents ?? []).filter((x) => x.id !== saved.id) }); undo(t('removedDoc'), draft.id, (d) => ({ ...d, documents: [...(d.documents ?? []), saved] })); onBack(); }}><Icon name="remove" /></button>
      </div>
      {late && <p className="notice bad">{t('docLate')}</p>}
      <div className="doc-body">
        <div className="panel">
          <fieldset><legend>{t('docLang')}</legend>
            <Segmented<Lang> name="doc-lang" value={lang} onChange={(x) => { const { text: _t, ...rest } = saved; onChange({ ...draft, documents: (draft.documents ?? []).map((d) => (d.id === saved.id ? { ...rest, lang: x } : d)) }); }}
              options={[{ value: 'ar', label: <span lang="ar">العربية</span> }, { value: 'fr', label: <span lang="fr">Français</span> }]} />
          </fieldset>
          <dl className="advice">
            <div><dt>{t('docWhen')}</dt><dd>{v(tpl.when)}</dd></div>
            <div><dt>{t('docMistakes')}</dt><dd><ul>{tpl.mistakes.map((m) => <li key={m.fr}>{v(m)}</li>)}</ul></dd></div>
          </dl>
          <h3>{t('docFields')}</h3>
          <div className="doc-fields">
            {tpl.fields.map((x) => {
              const basis = basisText(x, draft, today, ui);
              const props = { id: `doc-${x.id}`, value: values[x.id] ?? '', 'aria-describedby': x.required ? `basis-${x.id}` : undefined, maxLength: x.kind === 'long' ? 8000 : 300 };
              return (
                <div key={x.id}>
                  <label htmlFor={`doc-${x.id}`}>{v(x.label)}{' '}{x.required && !mentions.find((m) => m.field === x)?.ok && <span className="needed">{t('docAbsent')}</span>}</label>
                  {x.kind === 'long' ? <textarea {...props} rows={3} dir="auto" onChange={(e) => setValue(x, e.target.value)} />
                    : x.kind === 'date' ? <input {...props} type="date" min="1940-01-01" max="2100-12-31" onChange={(e) => setValue(x, e.target.value)} />
                      : <input {...props} dir={x.kind === 'money' ? 'ltr' : 'auto'} className={x.kind === 'money' ? 'num' : ''} onChange={(e) => setValue(x, x.kind === 'money' ? normalizeNumber(e.target.value) : e.target.value)} />}
                  {x.required && <p id={`basis-${x.id}`} className="small muted">{basis ? `${t('basis')}: ${basis}` : t('docPractical')}</p>}
                </div>
              );
            })}
          </div>
          <details>
            <summary>{t('docText')}</summary>
            <p className="small muted">{t('docTextNote')}</p>
            <textarea aria-label={t('docText')} rows={14} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'} maxLength={30000} value={text ?? tpl.body[lang]} onChange={(e) => setText(e.target.value)} />
            {text !== undefined && <button type="button" onClick={() => setText(undefined)}>{t('docReset')}</button>}
          </details>
        </div>
        <div className="doc-side">
          <section className="panel">
            <h3>{t('docCheck')} <bdi dir="ltr" className="num">{mentions.length - missing.length}/{mentions.length}</bdi></h3>
            {missing.length > 0 ? <><p className="warn">{t('docBlocked')}</p><ul className="missing">{missing.map((m) => <li key={m.field.id}><button type="button" className="link" onClick={() => document.getElementById(`doc-${m.field.id}`)?.focus()}>{v(m.field.label)}</button></li>)}</ul></> : <p className="ok">{t('docPresent')}</p>}
            <div className="actions">
              <button type="button" className="primary" disabled={busy || missing.length > 0} onClick={() => void save('docx', false)}><Icon name="download" />{t('docWord')}</button>
              <button type="button" className="primary" disabled={busy || missing.length > 0} onClick={() => void save('pdf', false)}><Icon name="download" />{t('docPdf')}</button>
              <Share disabled={busy || missing.length > 0} onShare={() => void save('share', false)} />
              <button type="button" disabled={busy} onClick={() => void save('docx', true)}>{t('docDraftWord')}</button>
              <button type="button" disabled={busy} onClick={() => void save('pdf', true)}>{t('docDraftPdf')}</button>
            </div>
            <Result message={message} />
            <p className="small muted">{t('docDate')}</p>
          </section>
          <section aria-label={t('docPreview')}><h3>{t('docPreview')}</h3><Paper doc={render(tpl, values, lang, today, false, text)} /></section>
        </div>
      </div>
    </div>
  );
}

export function DocumentsTab({ draft, today, openId, onOpen, onChange }: { draft: Draft; openId: string | null; onOpen: (id: string | null) => void; today: string; onChange: (d: Draft) => void }): ReactNode {
  const { t, v, lang } = useText();
  const [reportLang, setReportLang] = useState<Lang>(lang);
  const { message, busy, run } = useExport();
  const docs = draft.documents ?? [];
  const current = docs.find((d) => d.id === openId);
  const template = useMemo(() => new Map(TEMPLATES.map((x) => [x.id, x])), []);
  const tpl = current && template.get(current.template);
  if (current && tpl) return <Editor draft={draft} saved={current} tpl={tpl} today={today} onChange={onChange} onBack={() => onOpen(null)} />;

  const create = (x: Template): void => {
    const id = crypto.randomUUID();
    onChange({ ...draft, documents: [...docs, newDoc(id, x, draft, lang, today)] });
    onOpen(id);
  };
  const report = (format: Format): void => void run(caseReport(draft, reportLang, localToday(), book), format);
  return (
    <div className="stack">
      <section className="panel report">
        <div><h2>{t('docReport')}</h2><p className="muted">{t('docReportNote')}</p></div>
        <div className="actions">
          <select aria-label={t('docLang')} value={reportLang} onChange={(e) => setReportLang(e.target.value as Lang)}><option value="ar" lang="ar">العربية</option><option value="fr" lang="fr">Français</option></select>
          <button type="button" disabled={busy} onClick={() => report('docx')}><Icon name="download" />{t('docWord')}</button>
          <button type="button" disabled={busy} onClick={() => report('pdf')}><Icon name="download" />{t('docPdf')}</button>
          <Share disabled={busy} onShare={() => report('share')} />
        </div>
        <Result message={message} />
      </section>
      {docs.length > 0 && (
        <section>
          <h2>{t('docSaved')}</h2>
          <ul className="doc-list">
            {docs.flatMap((d) => {
              const x = template.get(d.template);
              return x ? [<li key={d.id}><button type="button" onClick={() => onOpen(d.id)}><Icon name="documents" /><span>{v(x.title)}</span><span className="small muted">{t('docCreated')} <DateText value={d.createdAt} /></span></button></li>] : [];
            })}
          </ul>
        </section>
      )}
      <section>
        <h2>{t('docNew')}</h2>
        <p className="muted small">{t('docReview')}</p>
        {GROUPS.map((g) => (
          <div key={g.id} className="doc-group">
            <h3>{v(g.title)}</h3>
            <ul className="doc-list">
              {TEMPLATES.filter((x) => x.group === g.id).map((x) => <li key={x.id}><button type="button" onClick={() => create(x)}><Icon name="plus" /><span>{v(x.title)}</span><span className="small muted">{v(x.when)}</span></button></li>)}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
