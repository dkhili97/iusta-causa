/** Bibliothèque : règles, articles, arrêts, termes et points ouverts, cherchables dans les deux langues. */
import type { RuleBook, RuleStatus, Text2 } from '../engine/types.ts';

export interface Article { id: string; article: Text2; source: string; status: RuleStatus; text: Text2 }
export interface CourtCase {
  id: string; source: string; number: string; date: string; topic: string;
  side: 'worker' | 'employer' | 'neutral';
  /** Ce qui a réellement été lu : sommaire, mots-clés, ou citation d'un tiers. */
  read: 'summary' | 'headline' | 'secondhand';
  status: RuleStatus; text: Text2;
}
export interface Trend { id: string; title: Text2; sides: { label: Text2; cases: string[]; effect: Text2 }[] }
export interface CaseLaw { cases: CourtCase[]; trends: Trend[] }
export interface OpenPoint { id: string; text: Text2 }
export type Glossary = Record<string, Text2 & { source: string; status: string; def: Text2 }>;

export type EntryKind = 'rule' | 'case' | 'term' | 'open';
export interface Entry { id: string; kind: EntryKind; title: Text2; text: Text2; status?: RuleStatus; source?: string; pack?: string; read?: CourtCase['read']; words: string }

const day = (iso: string): string => iso.split('-').reverse().join('/');
/** Minuscules, sans accents ni signes de vocalisation, lettres arabes proches confondues. */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function buildLibrary(book: RuleBook, articles: Article[], law: CaseLaw, glossary: Glossary, open: OpenPoint[]): Entry[] {
  const list: Omit<Entry, 'words'>[] = [
    ...book.rules.filter((r) => r.pack !== 'jurisprudence').map((r) => ({ id: r.id, kind: 'rule' as const, title: r.article, text: r.text, status: r.status, source: r.source, pack: r.pack })),
    ...articles.map((a) => ({ id: a.id, kind: 'rule' as const, title: a.article, text: a.text, status: a.status, source: a.source, pack: 'code' })),
    ...law.cases.map((c) => ({ id: `C-${c.id}`, kind: 'case' as const, title: { ar: `قرار تعقيبي عدد ${c.number} بتاريخ ${day(c.date)}`, fr: `Cass. n° ${c.number}, ${day(c.date)}` }, text: c.text, status: c.status, source: c.source, read: c.read })),
    ...Object.entries(glossary).map(([id, g]) => ({ id: `T-${id}`, kind: 'term' as const, title: { ar: g.ar, fr: g.fr }, text: g.def, status: g.status as RuleStatus, source: g.source })),
    ...open.map((o) => ({ id: o.id, kind: 'open' as const, title: { ar: `نقطة مفتوحة ${o.id}`, fr: `Point ouvert ${o.id}` }, text: o.text })),
  ];
  return list.map((e) => ({ ...e, words: fold([e.id, e.title.ar, e.title.fr, e.text.ar, e.text.fr].join(' ')) }));
}

/** Tous les mots doivent être présents, dans l'une ou l'autre langue ; les titres passent d'abord. */
export function searchLibrary(entries: Entry[], query: string, kind: EntryKind | 'all', status: RuleStatus | 'all'): Entry[] {
  const words = fold(query).split(' ').filter((w) => w !== '');
  const hit = entries.filter((e) => (kind === 'all' || e.kind === kind) && (status === 'all' || e.status === status) && words.every((w) => e.words.includes(w)));
  if (words.length === 0) return hit;
  const inTitle = (e: Entry): boolean => { const s = fold(`${e.id} ${e.title.ar} ${e.title.fr}`); return words.every((w) => s.includes(w)); };
  return [...hit.filter(inTitle), ...hit.filter((e) => !inTitle(e))];
}
