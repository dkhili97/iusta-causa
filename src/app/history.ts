/** Journal des modifications d'un dossier : quoi, avant, après, quand. */
import type { RuleBook, Text2 } from '../engine/types.ts';
import { EVIDENCE } from './chances.ts';
import { SANCTIONS } from './sanctions.ts';
import { STAGES, VERDICTS } from './court.ts';
import { cellText, nameText, ownCell, type Property } from './database.ts';
import { answerText, showDate, type Lang } from './format.ts';
import { QUESTIONS, type Answer, type Draft, type Hearing, type Ruling, type Sanction, type SavedDoc, type Task } from './questions.ts';
import { TEMPLATES } from './templates.ts';

export interface Change { path: string; from?: unknown; to?: unknown }
export interface Entry { at: string; changes: Change[] }

/** Une série de frappes rapprochées forme une seule entrée. */
export const MERGE_MINUTES = 10;
const FIELDS = ['title', 'agreement', 'notes'] as const;
const MAPS = ['answers', 'decisions', 'options', 'props', 'evidence', 'settlement', 'identity'] as const;
const LISTS = ['tasks', 'hearings', 'rulings', 'documents', 'sanctions'] as const;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const change = (path: string, from: unknown, to: unknown): Change[] =>
  (same(from, to) ? [] : [{ path, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) }]);

export function diffDraft(a: Draft, b: Draft): Change[] {
  const out: Change[] = FIELDS.flatMap((k) => change(k, a[k], b[k]));
  for (const k of MAPS) {
    const x = (a[k] ?? {}) as Record<string, unknown>, y = (b[k] ?? {}) as Record<string, unknown>;
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) out.push(...change(`${k}.${id}`, x[id], y[id]));
  }
  for (const k of LISTS) {
    const x = new Map((a[k] ?? []).map((i) => [i.id, i as unknown])), y = new Map((b[k] ?? []).map((i) => [i.id, i as unknown]));
    for (const id of new Set([...x.keys(), ...y.keys()])) out.push(...change(`${k}.${id}`, x.get(id), y.get(id)));
  }
  return out;
}

/** Réunit deux séries : on garde la première valeur d'avant et la dernière d'après. */
export function mergeChanges(old: Change[], next: Change[]): Change[] {
  const all = new Map(old.map((c) => [c.path, c]));
  for (const c of next) {
    const first = all.get(c.path);
    all.delete(c.path);
    for (const m of change(c.path, first ? first.from : c.from, c.to)) all.set(c.path, m);
  }
  return [...all.values()];
}

export interface Line { label: string; from: string; to: string }
export const LABEL: Record<string, Text2> = {
  title: { ar: 'عنوان الملف', fr: 'Titre' }, agreement: { ar: 'الاتفاقية المطبقة', fr: 'Convention appliquée' }, notes: { ar: 'الملاحظات', fr: 'Notes' },
  decisions: { ar: 'قاعدة', fr: 'Règle' }, options: { ar: 'خيارات التقدير', fr: "Options de l'estimation" }, props: { ar: 'خاصية', fr: 'Propriété' },
  evidence: { ar: 'دليل', fr: 'Preuve' }, settlement: { ar: 'الصلح', fr: 'Transaction' }, identity: { ar: 'بيانات الوثائق', fr: 'Données des documents' },
  tasks: { ar: 'مهمة', fr: 'Tâche' }, hearings: { ar: 'جلسة', fr: 'Audience' }, rulings: { ar: 'حكم', fr: 'Décision' }, documents: { ar: 'وثيقة', fr: 'Document' }, sanctions: { ar: 'عقوبة سابقة', fr: 'Sanction' },
};
export const WORD = {
  have: { ar: 'موجود', fr: 'Disponible' }, weak: { ar: 'ضعيف', fr: 'Fragile' }, missing: { ar: 'مفقود', fr: 'Absente' },
  accept: { ar: 'مقبولة', fr: 'Acceptée' }, reject: { ar: 'مرفوضة', fr: 'Rejetée' },
  offer: { ar: 'العرض', fr: 'Offre' }, costs: { ar: 'المصاريف', fr: 'Frais' }, done: { ar: 'منجزة', fr: 'terminée' }, edited: { ar: 'محتوى معدل', fr: 'contenu modifié' },
} satisfies Record<string, Text2>;
const word = (x: unknown, lang: Lang): string => (typeof x === 'string' && x in WORD ? WORD[x as keyof typeof WORD][lang] : String(x));

/** Traduit un changement en ligne lisible ; un identifiant inconnu garde un intitulé général. */
export function describe(c: Change, lang: Lang, book: RuleBook, properties: Property[]): Line {
  const [group = '', id = ''] = [c.path.split('.', 1)[0], c.path.slice(c.path.indexOf('.') + 1)];
  const general = LABEL[group]?.[lang] ?? group;
  const line = (label: string, show: (x: unknown) => string): Line => {
    const text = (x: unknown): string => (x === undefined || x === '' ? '' : show(x).replace(/\s+/g, ' ').slice(0, 160));
    return { label, from: text(c.from), to: text(c.to) };
  };
  if (group === 'answers') {
    const q = QUESTIONS.find((x) => x.id === id);
    return line(q?.label[lang] ?? id, (x) => (q ? answerText(q, x as Answer, lang) : String(x)));
  }
  if (group === 'agreement') return line(general, (x) => book.packs.get(String(x))?.name[lang] ?? String(x));
  if (group === 'decisions') return line(`${general} ${book.rules.find((r) => r.id === id)?.article[lang] ?? id}`, (x) => word((x as { decision?: string }).decision, lang));
  if (group === 'props') {
    const p = properties.find((x) => x.id === id);
    return line(p ? nameText(p.name, lang) : general, (x) => (p ? cellText(ownCell(p, x), p, lang) : ''));
  }
  if (group === 'evidence') return line(EVIDENCE.find((e) => e.id === id)?.label[lang] ?? general, (x) => word(x, lang));
  if (group === 'settlement') return line(`${general} (${word(id, lang)})`, String);
  if (group === 'identity') return line(TEMPLATES.flatMap((x) => x.fields).find((f) => f.id === id)?.label[lang] ?? general, String);
  if (group === 'options') return line(general, (x) => (typeof x === 'object' ? Object.values(x as object).join(' / ') : String(x)));
  if (group === 'tasks') return line(general, (x) => { const k = x as Task; return `${k.text}${k.due ? ` (${showDate(k.due)})` : ''}${k.done ? `, ${WORD.done[lang]}` : ''}`; });
  if (group === 'hearings') return line(general, (x) => { const h = x as Hearing; return [showDate(h.date), h.time, STAGES[h.stage]?.[lang], h.court, h.result].filter(Boolean).join(' · '); });
  if (group === 'rulings') return line(general, (x) => { const r = x as Ruling; return [showDate(r.date), STAGES[r.stage]?.[lang], VERDICTS[r.verdict]?.[lang], r.amount].filter(Boolean).join(' · '); });
  if (group === 'sanctions') return line(general, (x) => { const s = x as Sanction; return [showDate(s.date), SANCTIONS[s.kind]?.label[lang], s.facts].filter(Boolean).join(' · '); });
  if (group === 'documents') {
    const title = (x: unknown): string => TEMPLATES.find((y) => y.id === (x as SavedDoc).template)?.title[lang] ?? general;
    const l = line(general, title);
    return l.from === l.to ? { ...l, to: `${l.to} (${WORD.edited[lang]})` } : l;
  }
  return line(general, String);
}
