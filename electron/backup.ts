/** Copies de sécurité de la base, dans le dossier de données. Non chiffrées, comme la base elle-même. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { KEEP, readExchange, type BackupKind } from '../src/app/exchange.ts';
import { SCHEMA, type Store } from './store.ts';

export type { BackupKind };
export interface Backup { name: string; kind: BackupKind; at: string; size: number; cases: number }
/** Copie venue du téléphone, ou faite pour lui. */
export const isExchange = (path: string): boolean => path.toLowerCase().endsWith('.json');
const MAX_EXCHANGE = 200_000_000;
const exchange = (path: string): ReturnType<typeof readExchange> => {
  if (statSync(path).size > MAX_EXCHANGE) throw new RangeError('copie illisible: fichier trop grand');
  return readExchange(readFileSync(path, 'utf8'));
};
const NAME = /^(auto|manual|update|restore)-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})\.db$/;

/** Contrôle une copie avant de s'en servir ; renvoie son nombre de dossiers. */
export function checkBackup(path: string): number {
  if (isExchange(path)) return exchange(path).cases.length;
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    const ok = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check === 'ok';
    const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (!ok || v < 1 || v > SCHEMA) throw new Error('version ou contenu refusé');
    db.prepare('SELECT id, json, updated_at FROM cases LIMIT 1').get();
    db.prepare('SELECT key, value FROM settings LIMIT 1').get();
    return (db.prepare('SELECT count(*) AS n FROM cases').get() as { n: number }).n;
  } catch (e) {
    throw new Error(`copie illisible: ${e instanceof Error ? e.message : String(e)}`, { cause: e });
  } finally {
    db?.close();
  }
}

export class Backups {
  readonly dir: string;
  constructor(dataDir: string) {
    this.dir = join(dataDir, 'backups');
  }

  list(): Backup[] {
    mkdirSync(this.dir, { recursive: true });
    return readdirSync(this.dir).flatMap((name): Backup[] => {
      const m = NAME.exec(name);
      if (!m) return [];
      const path = join(this.dir, name);
      let cases = -1;
      try {
        cases = checkBackup(path);
      } catch {
        // Affichée comme illisible plutôt que cachée.
      }
      return [{ name, kind: m[1] as BackupKind, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}`, size: statSync(path).size, cases }];
    }).sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  /** Crée la copie, la relit, puis seulement efface les plus anciennes du même type. */
  make(store: Store, kind: BackupKind, now = new Date()): string {
    mkdirSync(this.dir, { recursive: true });
    const p = (n: number): string => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
    const path = join(this.dir, `${kind}-${stamp}.db`);
    // Jamais d'écrasement : la copie déjà prise à cette seconde peut être celle qu'on restaure.
    if (existsSync(path)) return this.make(store, kind, new Date(now.getTime() + 1000));
    store.copyTo(path);
    if (checkBackup(path) !== store.count()) throw new Error('copie incomplète');
    const mine = readdirSync(this.dir).filter((n) => NAME.exec(n)?.[1] === kind).sort().reverse();
    for (const n of mine.slice(KEEP[kind])) rmSync(join(this.dir, n), { force: true });
    return path;
  }

  /** Une fois par jour, au lancement ; rien à copier dans une base vide. */
  daily(store: Store, now = new Date()): void {
    const day = now.toLocaleDateString('en-CA');
    if (store.count() > 0 && !this.list().some((b) => b.kind === 'auto' && b.at.startsWith(day))) this.make(store, 'auto', now);
  }

  path(name: unknown): string {
    if (typeof name !== 'string' || basename(name) !== name || !NAME.test(name)) throw new TypeError('copie inconnue');
    return join(this.dir, name);
  }

  /** L'état actuel est toujours copié avant d'être remplacé. */
  restore(store: Store, path: string): void {
    const phone = isExchange(path) ? exchange(path) : null;
    if (!phone) checkBackup(path);
    this.make(store, 'restore');
    if (phone) store.load(phone);
    else store.readFrom(path, 'replace');
  }
}
