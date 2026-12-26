/** Copie de tous les dossiers dans un fichier texte lisible par la version Windows et par la version Android. */
import { mergeChanges, MERGE_MINUTES, diffDraft, type Entry } from './history.ts';
import { isDraft, type Draft } from './questions.ts';

/** `auto` chaque jour, `manual` à la demande, `update` avant une nouvelle version, `restore` avant une restauration. */
export const KINDS = ['auto', 'manual', 'update', 'restore'] as const;
export type BackupKind = (typeof KINDS)[number];
/** Les copies manuelles ne sont jamais effacées. */
export const KEEP: Record<BackupKind, number> = { auto: 14, manual: Infinity, update: 5, restore: 5 };

export interface Exchange { cases: unknown[]; history: Record<string, Entry[]>; workspace: unknown }
const FORMAT = 'iusta-causa';
const VERSION = 1;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const MAX_CASE = 1_000_000;
export const isCaseId = (x: unknown): x is string => typeof x === 'string' && ID.test(x);

export const writeExchange = (x: Exchange, at: string): string => JSON.stringify({ format: FORMAT, version: VERSION, at, ...x });

const isEntry = (x: unknown): x is Entry => {
  const e = x as Partial<Entry> | null;
  return typeof e?.at === 'string' && Array.isArray(e.changes) && e.changes.every((c: unknown) => typeof (c as { path?: unknown } | null)?.path === 'string');
};

/** Refuse tout le fichier au premier dossier illisible : une copie incomplète ne doit pas passer pour entière. */
export function readExchange(text: string): { cases: Draft[]; history: Record<string, Entry[]>; workspace: unknown } {
  const x = JSON.parse(text.replace(/^\ufeff/, '')) as { format?: unknown; version?: unknown; cases?: unknown; history?: unknown; workspace?: unknown } | null;
  if (x?.format !== FORMAT || typeof x.version !== 'number' || x.version < 1 || x.version > VERSION || !Array.isArray(x.cases)) throw new Error('copie illisible: format refusé');
  const cases = x.cases.map((c: unknown) => {
    if (!isDraft(c) || !isCaseId(c.id) || typeof c.updatedAt !== 'string' || JSON.stringify(c).length > MAX_CASE) throw new Error('copie illisible: dossier refusé');
    return c;
  });
  const ids = new Set(cases.map((c) => c.id));
  if (ids.size !== cases.length) throw new Error('copie illisible: dossier en double');
  const history = Object.fromEntries(Object.entries((x.history ?? {}) as Record<string, unknown>).filter((e): e is [string, Entry[]] => ids.has(e[0]) && Array.isArray(e[1]) && e[1].every(isEntry)));
  return { cases, history, workspace: x.workspace ?? null };
}

const MAX_ENTRIES = 500;
/** Journal d'un dossier après un enregistrement, la plus récente d'abord. */
export function recorded(entries: Entry[], before: Draft | undefined, after: Draft): Entry[] {
  const at = after.updatedAt;
  if (!before) return [{ at, changes: [] }, ...entries];
  const changes = diffDraft(before, after);
  if (changes.length === 0) return entries;
  const [last, ...rest] = entries;
  if (!last || last.changes.length === 0 || Date.parse(at) - Date.parse(last.at) >= MERGE_MINUTES * 60_000) return [{ at, changes }, ...entries].slice(0, MAX_ENTRIES);
  const merged = mergeChanges(last.changes, changes);
  return merged.length > 0 ? [{ at: last.at, changes: merged }, ...rest] : rest;
}
