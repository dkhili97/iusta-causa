/** Base des dossiers : propriétés libres, filtres, tris et vues. Aucune règle de droit ici. */
import { isDate, addDays } from '../engine/dates.ts';
import type { RuleBook, Text2 } from '../engine/types.ts';
import { factsOf, type Facts } from './facts.ts';
import { QUESTIONS, type Draft } from './questions.ts';

export type Name = string | Text2;
export type PropType = 'text' | 'number' | 'date' | 'select' | 'multi' | 'check';
export const PROP_TYPES: readonly PropType[] = ['text', 'number', 'date', 'select', 'multi', 'check'];
export const COLORS = ['gray', 'blue', 'green', 'ochre', 'red', 'teal'] as const;
export type Color = (typeof COLORS)[number];
export type Cell = string | number | boolean | string[];

export interface Option { id: string; label: Name; color: Color }
export interface Property { id: string; name: Name; type: PropType; options?: Option[] }
/** Colonne calculée par l'application (lecture seule) ou propriété de l'utilisateur. */
export interface Column extends Property { computed?: boolean; money?: boolean }

export type Op = 'contains' | 'is' | 'not' | 'gt' | 'lt' | 'before' | 'after' | 'within' | 'empty' | 'filled';
export const OPS: Record<PropType, readonly Op[]> = {
  text: ['contains', 'is', 'empty', 'filled'],
  number: ['is', 'gt', 'lt', 'empty', 'filled'],
  date: ['within', 'before', 'after', 'is', 'empty', 'filled'],
  select: ['is', 'not', 'empty', 'filled'],
  multi: ['is', 'not', 'empty', 'filled'],
  check: ['is'],
};
export interface Filter { prop: string; op: Op; value: string }
export interface Sort { prop: string; desc: boolean }
export interface View {
  id: string; name: Name; kind: 'table' | 'board'; match: 'all' | 'any';
  filters: Filter[]; sorts: Sort[]; columns: string[]; group: string;
}
export interface Workspace { properties: Property[]; views: View[] }

const t = (ar: string, fr: string): Text2 => ({ ar, fr });
export const nameText = (n: Name, lang: 'ar' | 'fr'): string => (typeof n === 'string' ? n : n[lang]);

/** Statut livré par défaut ; « closed » retire le dossier du tableau de bord. */
export const STATUS_ID = 'p_status';
export const CLOSED = 'closed';

const questionOptions = (id: string, colors: Color[]): Option[] =>
  (QUESTIONS.find((q) => q.id === id)?.options ?? []).map((o, i) => ({ id: o.value, label: o.label, color: colors[i] ?? 'gray' }));

export function computedColumns(book: RuleBook): Column[] {
  return [
    { id: 'title', name: t('الملف', 'Dossier'), type: 'text', computed: true },
    { id: 'stage', name: t('المرحلة', 'Étape'), type: 'select', computed: true,
      options: [{ id: 'before', label: t('قبل الطرد', 'Avant licenciement'), color: 'teal' }, { id: 'after', label: t('بعد الطرد', 'Après licenciement'), color: 'blue' }] },
    { id: 'motive', name: t('السبب', 'Motif'), type: 'select', computed: true, options: questionOptions('motive', ['ochre', 'gray', 'blue', 'gray']) },
    { id: 'activity', name: t('نشاط الوحدة', "Activité de l'unité"), type: 'select', computed: true, options: questionOptions('activity', []) },
    { id: 'agreement', name: t('الاتفاقية', 'Convention'), type: 'select', computed: true,
      options: [...book.packs.values()].filter((p) => p.selectable).map((p) => ({ id: p.id, label: p.name, color: 'gray' })) },
    { id: 'progress', name: t('الأسئلة المجابة %', 'Réponses %'), type: 'number', computed: true },
    { id: 'breaches', name: t('الإخلالات', 'Manquements'), type: 'number', computed: true },
    { id: 'toCheck', name: t('نقاط للتثبت', 'Points à vérifier'), type: 'number', computed: true },
    { id: 'riskMin', name: t('أدنى مبلغ (د)', 'Montant minimum (D)'), type: 'number', computed: true, money: true },
    { id: 'riskMax', name: t('أقصى مبلغ (د)', 'Montant maximum (D)'), type: 'number', computed: true, money: true },
    { id: 'deadline', name: t('أقرب أجل قانوني', 'Prochaine échéance légale'), type: 'date', computed: true },
    { id: 'task', name: t('أقرب مهمة', 'Prochaine tâche'), type: 'date', computed: true },
    { id: 'hireDate', name: t('تاريخ الانتداب', "Date d'embauche"), type: 'date', computed: true },
    { id: 'terminationDate', name: t('تاريخ الطرد', 'Date du licenciement'), type: 'date', computed: true },
    { id: 'created', name: t('تاريخ الفتح', 'Créé le'), type: 'date', computed: true },
    { id: 'updated', name: t('آخر تعديل', 'Modifié le'), type: 'date', computed: true },
  ];
}
const COMPUTED_IDS = ['title', 'stage', 'motive', 'activity', 'agreement', 'progress', 'breaches', 'toCheck', 'riskMin', 'riskMax', 'deadline', 'task', 'hireDate', 'terminationDate', 'created', 'updated'];

export const defaultWorkspace = (): Workspace => ({
  properties: [
    { id: STATUS_ID, name: t('الحالة', 'Statut'), type: 'select', options: [
      { id: 'new', label: t('جديد', 'Nouveau'), color: 'gray' },
      { id: 'active', label: t('قيد المتابعة', 'En cours'), color: 'blue' },
      { id: 'court', label: t('لدى المحكمة', 'Au tribunal'), color: 'ochre' },
      { id: CLOSED, label: t('مغلق', 'Clos'), color: 'green' },
    ] },
    { id: 'p_priority', name: t('الأولوية', 'Priorité'), type: 'select', options: [
      { id: 'high', label: t('عالية', 'Haute'), color: 'red' },
      { id: 'normal', label: t('عادية', 'Normale'), color: 'gray' },
    ] },
  ],
  views: [
    { id: 'v_all', name: t('كل الملفات', 'Tous les dossiers'), kind: 'table', match: 'all', filters: [], sorts: [{ prop: 'updated', desc: true }], columns: ['title', STATUS_ID, 'stage', 'breaches', 'riskMax', 'deadline', 'p_priority'], group: STATUS_ID },
    { id: 'v_board', name: t('لوحة المتابعة', 'Suivi'), kind: 'board', match: 'all', filters: [], sorts: [{ prop: 'deadline', desc: false }], columns: ['title', 'stage', 'riskMax', 'deadline', 'p_priority'], group: STATUS_ID },
    { id: 'v_soon', name: t('آجال قريبة', 'Échéances proches'), kind: 'table', match: 'all', filters: [{ prop: 'deadline', op: 'within', value: '30' }], sorts: [{ prop: 'deadline', desc: false }], columns: ['title', 'deadline', STATUS_ID, 'stage', 'breaches'], group: STATUS_ID },
    { id: 'v_incomplete', name: t('غير مكتملة', 'Incomplets'), kind: 'table', match: 'all', filters: [{ prop: 'riskMax', op: 'empty', value: '' }], sorts: [{ prop: 'updated', desc: true }], columns: ['title', 'progress', STATUS_ID, 'updated'], group: STATUS_ID },
  ],
});

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isName = (x: unknown): x is Name => (typeof x === 'string' && x !== '') || (isObject(x) && typeof x['ar'] === 'string' && typeof x['fr'] === 'string');

/** Relit la configuration enregistrée. Une partie abîmée est écartée, le reste est gardé. */
export function parseWorkspace(x: unknown): Workspace {
  const base = defaultWorkspace();
  if (!isObject(x) || !Array.isArray(x['properties']) || !Array.isArray(x['views'])) return base;
  const seen = new Set(COMPUTED_IDS);
  const properties = (x['properties'] as unknown[]).filter((p): p is Property => {
    if (!isObject(p) || typeof p['id'] !== 'string' || seen.has(p['id']) || !isName(p['name']) || !PROP_TYPES.includes(p['type'] as PropType)) return false;
    if (p['type'] === 'select' || p['type'] === 'multi') {
      const ok = Array.isArray(p['options']) && p['options'].every((o) => isObject(o) && typeof o['id'] === 'string' && isName(o['label']) && COLORS.includes(o['color'] as Color));
      if (!ok) return false;
    }
    seen.add(p['id']);
    return true;
  });
  const type = (id: string): PropType | undefined => properties.find((p) => p.id === id)?.type;
  const views = (x['views'] as unknown[]).flatMap((v): View[] => {
    if (!isObject(v) || typeof v['id'] !== 'string' || !isName(v['name'])) return [];
    const list = (k: string): unknown[] => (Array.isArray(v[k]) ? (v[k] as unknown[]) : []);
    const known = (id: unknown): id is string => typeof id === 'string' && seen.has(id);
    return [{
      id: v['id'], name: v['name'], kind: v['kind'] === 'board' ? 'board' : 'table', match: v['match'] === 'any' ? 'any' : 'all',
      filters: list('filters').filter((f): f is Filter => {
        if (!isObject(f) || !known(f['prop']) || typeof f['value'] !== 'string') return false;
        const own = type(f['prop']);
        return own ? OPS[own].includes(f['op'] as Op) : Object.values(OPS).some((ops) => ops.includes(f['op'] as Op));
      }),
      sorts: list('sorts').filter((s): s is Sort => isObject(s) && known(s['prop']) && typeof s['desc'] === 'boolean'),
      columns: ['title', ...new Set(list('columns').filter(known).filter((c) => c !== 'title'))],
      group: known(v['group']) ? v['group'] : 'stage',
    }];
  });
  return { properties, views: views.length > 0 ? views : base.views };
}

export const addProperty = (w: Workspace, p: Property, viewId: string): Workspace => ({
  properties: [...w.properties, p],
  views: w.views.map((v) => (v.id === viewId ? { ...v, columns: [...v.columns, p.id] } : v)),
});
export const replaceProperty = (w: Workspace, p: Property): Workspace => ({ ...w, properties: w.properties.map((x) => (x.id === p.id ? p : x)) });
/** Retire la propriété et toute référence à elle dans les vues. */
export const removeProperty = (w: Workspace, id: string): Workspace => ({
  properties: w.properties.filter((p) => p.id !== id),
  views: w.views.map((v) => ({
    ...v, filters: v.filters.filter((f) => f.prop !== id), sorts: v.sorts.filter((s) => s.prop !== id),
    columns: v.columns.filter((c) => c !== id), group: v.group === id ? 'stage' : v.group,
  })),
});
export const replaceView = (w: Workspace, view: View): Workspace => ({ ...w, views: w.views.map((v) => (v.id === view.id ? view : v)) });

export interface Row { draft: Draft; facts: Facts; cells: Record<string, Cell | undefined> }

const dinars = (x: bigint | undefined): number | undefined => (x === undefined ? undefined : Number(x) / 1000);

/** Une valeur dont le type ne correspond plus à sa propriété est traitée comme vide. */
export function ownCell(p: Property, x: unknown): Cell | undefined {
  const known = (id: unknown): boolean => typeof id === 'string' && (p.options ?? []).some((o) => o.id === id);
  if (p.type === 'check') return x === true;
  if (p.type === 'number') return typeof x === 'number' && Number.isFinite(x) ? x : undefined;
  if (p.type === 'multi') {
    const ids = Array.isArray(x) ? x.filter(known) as string[] : [];
    return ids.length > 0 ? ids : undefined;
  }
  if (typeof x !== 'string' || x === '') return undefined;
  if (p.type === 'date') return isDate(x) ? x : undefined;
  if (p.type === 'select') return known(x) ? x : undefined;
  return x;
}

export function buildRow(draft: Draft, properties: Property[], today: string, book: RuleBook): Row {
  const facts = factsOf(draft, today, book);
  const answer = (id: string): string | undefined => {
    const x = draft.answers[id];
    return typeof x === 'string' && x !== '' && x !== 'unknown' ? x : undefined;
  };
  const due = (draft.tasks ?? []).filter((k) => !k.done && k.due).map((k) => k.due as string).sort()[0];
  const cells: Row['cells'] = {
    title: draft.title || undefined, stage: answer('stage'), motive: answer('motive'), activity: answer('activity'), agreement: draft.agreement,
    progress: facts.questions === 0 ? 0 : Math.round((facts.answered / facts.questions) * 100),
    breaches: facts.ev ? facts.breaches : undefined, toCheck: facts.ev ? facts.toCheck : undefined,
    riskMin: dinars(facts.risk?.min), riskMax: dinars(facts.risk?.max),
    deadline: [facts.next?.date, ...facts.court.filter((e) => e.open).map((e) => e.date)].filter((x) => x !== undefined).sort()[0], task: due, hireDate: answer('hireDate'),
    terminationDate: answer('stage') === 'after' ? answer('terminationDate') : undefined,
    created: draft.createdAt.slice(0, 10), updated: draft.updatedAt.slice(0, 10),
  };
  for (const p of properties) cells[p.id] = ownCell(p, draft.props?.[p.id]);
  return { draft, facts, cells };
}

const fold = (s: string): string => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

function matches(cell: Cell | undefined, c: Column, f: Filter, today: string): boolean {
  const blank = cell === undefined;
  if (f.op === 'empty') return blank;
  if (f.op === 'filled') return !blank;
  if (c.type === 'check') return (cell === true) === (f.value === 'yes');
  // Un critère pas encore rempli ne cache rien.
  if (f.value === '') return true;
  if (c.type === 'number') {
    const n = Number(f.value);
    if (!Number.isFinite(n)) return true;
    if (typeof cell !== 'number') return false;
    return f.op === 'gt' ? cell > n : f.op === 'lt' ? cell < n : cell === n;
  }
  if (c.type === 'multi') return (Array.isArray(cell) && cell.includes(f.value)) === (f.op === 'is');
  if (c.type === 'select') return (cell === f.value) === (f.op === 'is');
  if (blank) return false;
  const s = String(cell);
  if (c.type === 'date') {
    if (f.op === 'within') return /^\d{1,4}$/.test(f.value) ? s <= addDays(today, Number(f.value)) : true;
    return f.op === 'before' ? s < f.value : f.op === 'after' ? s > f.value : s === f.value;
  }
  return f.op === 'is' ? fold(s) === fold(f.value) : fold(s).includes(fold(f.value));
}

/** Texte cherchable : titre, notes, tâches et propriétés de l'utilisateur. */
const haystack = (r: Row, columns: Column[], lang: 'ar' | 'fr'): string =>
  fold([r.draft.title, r.draft.notes ?? '', ...(r.draft.tasks ?? []).map((k) => k.text), ...columns.flatMap((c) => cellText(r.cells[c.id], c, lang))].join(' '));

export function cellText(cell: Cell | undefined, c: Column, lang: 'ar' | 'fr'): string {
  if (cell === undefined || typeof cell === 'boolean') return '';
  if (c.options) return [cell].flat().map((id) => c.options?.find((o) => o.id === id)).map((o) => (o ? nameText(o.label, lang) : '')).join(' ');
  return String(cell);
}

function compare(a: Cell | undefined, b: Cell | undefined, c: Column, lang: 'ar' | 'fr'): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  if (c.options) {
    // Ordre des options tel que l'utilisateur l'a défini.
    const rank = (x: Cell | undefined): number => c.options?.findIndex((o) => o.id === [x].flat()[0]) ?? -1;
    return rank(a) - rank(b);
  }
  return String(a).localeCompare(String(b), lang, { numeric: true });
}

export function applyView(rows: Row[], view: View, columns: Column[], today: string, search = '', lang: 'ar' | 'fr' = 'ar'): Row[] {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const words = fold(search).split(/\s+/).filter(Boolean);
  const kept = rows.filter((r) => {
    if (words.length > 0) {
      const text = haystack(r, columns, lang);
      if (!words.every((w) => text.includes(w))) return false;
    }
    const tests = view.filters.flatMap((f) => {
      const c = byId.get(f.prop);
      return c ? [matches(r.cells[f.prop], c, f, today)] : [];
    });
    return tests.length === 0 || (view.match === 'any' ? tests.some(Boolean) : tests.every(Boolean));
  });
  return kept.sort((a, b) => {
    for (const s of view.sorts) {
      const c = byId.get(s.prop);
      if (!c) continue;
      const x = a.cells[s.prop], y = b.cells[s.prop];
      // Les vides restent en bas, quel que soit le sens.
      if (x === undefined || y === undefined) {
        if (x === y) continue;
        return x === undefined ? 1 : -1;
      }
      const d = compare(x, y, c, lang);
      if (d !== 0) return s.desc ? -d : d;
    }
    // Départage stable : modifier un dossier ne le fait pas sauter de ligne.
    return a.draft.createdAt < b.draft.createdAt ? 1 : a.draft.createdAt > b.draft.createdAt ? -1 : 0;
  });
}

/** Colonnes du tableau Kanban, options d'abord puis « sans valeur ». */
export function groupRows(rows: Row[], column: Column): { option: Option | null; rows: Row[] }[] {
  const groups = (column.options ?? []).map((option): { option: Option | null; rows: Row[] } => ({ option, rows: rows.filter((r) => r.cells[column.id] === option.id) }));
  return [...groups, { option: null, rows: rows.filter((r) => r.cells[column.id] === undefined) }];
}

export const isClosed = (d: Draft): boolean => d.props?.[STATUS_ID] === CLOSED;

export interface AgendaItem { draft: Draft; date: string; label: Name; kind: 'legal' | 'hearing' | 'task'; taskId?: string; key: string }

/** Échéances légales et tâches datées des dossiers ouverts, de la plus proche à la plus lointaine. */
export function agenda(rows: Row[]): AgendaItem[] {
  return rows.filter((r) => !isClosed(r.draft)).flatMap(({ draft, facts }): AgendaItem[] => [
    ...(facts.next ? [{ draft, date: facts.next.date, label: facts.next.label, kind: 'legal' as const, key: `${draft.id}-legal` }] : []),
    ...facts.court.filter((e) => e.open).map((e) => ({ draft, date: e.date, label: e.label, kind: e.kind === 'hearing' ? 'hearing' as const : 'legal' as const, key: `${draft.id}-${e.id}` })),
    ...(draft.tasks ?? []).flatMap((k) => (k.done || !k.due ? [] : [{ draft, date: k.due, label: k.text, kind: 'task' as const, taskId: k.id, key: `${draft.id}-${k.id}` }])),
  ]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
