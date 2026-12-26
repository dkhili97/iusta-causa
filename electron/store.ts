/** Stockage local des dossiers (SQLite intégré). Rien ne quitte le poste. */
import { DatabaseSync } from 'node:sqlite';
import { diffDraft, mergeChanges, MERGE_MINUTES, type Entry } from '../src/app/history.ts';
import { MAX_CASE, type Exchange, type readExchange } from '../src/app/exchange.ts';
import { isDraft } from '../src/app/questions.ts';

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_SIZE = MAX_CASE;
const SETTINGS = new Set(['lang', 'theme', 'equivalents', 'bounds', 'autocheck', 'legacy']);
/** Version de la structure. Toute évolution ajoute une étape dans `migrate`. */
export const SCHEMA = 2;
const MAX_ENTRIES = 500;

/** Base écrite par une version plus récente : l'ouvrir pourrait l'abîmer. */
export class NewerData extends Error {
  constructor() {
    super('هذه المعطيات كتبتها نسخة أحدث من التطبيقة. ثبّت آخر نسخة.\nDonnées écrites par une version plus récente. Installez la dernière version.');
  }
}

export class Store {
  private readonly db: DatabaseSync;

  /** `beforeMigrate` reçoit la base encore intacte, pour en garder une copie. */
  constructor(path: string, beforeMigrate?: (store: Store) => void) {
    this.db = new DatabaseSync(path);
    const version = this.version();
    if (version > SCHEMA) {
      this.db.close();
      throw new NewerData();
    }
    if (version > 0 && version < SCHEMA) beforeMigrate?.(this);
    // Un dossier supprimé est effacé du fichier, pas seulement masqué.
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA secure_delete = ON;
      BEGIN;
      CREATE TABLE IF NOT EXISTS cases (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, case_id TEXT NOT NULL, at TEXT NOT NULL, json TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS history_case ON history (case_id, id);
      PRAGMA user_version = ${SCHEMA};
      COMMIT;
    `);
  }

  private version(): number {
    return (this.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  }

  /** Tout ou rien. */
  private atomic(work: () => void): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      work();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  count(): number {
    return (this.db.prepare('SELECT count(*) AS n FROM cases').get() as { n: number }).n;
  }

  /** Copie complète et cohérente, même application ouverte. */
  copyTo(path: string): void {
    this.db.prepare('VACUUM INTO ?').run(path);
  }

  /** Ajoute (`merge`) ou remplace les dossiers par ceux d'une copie déjà contrôlée. Un dossier présent n'est jamais écrasé en mode `merge`. */
  readFrom(path: string, mode: 'replace' | 'merge'): void {
    this.db.prepare('ATTACH ? AS src').run(path);
    try {
      const history = this.db.prepare("SELECT 1 FROM src.sqlite_master WHERE type = 'table' AND name = 'history'").get() !== undefined;
      this.atomic(() => {
        if (mode === 'replace') this.db.exec('DELETE FROM history; DELETE FROM cases; DELETE FROM settings;');
        if (history) this.db.exec('INSERT INTO history (case_id, at, json) SELECT case_id, at, json FROM src.history WHERE case_id NOT IN (SELECT id FROM main.cases) ORDER BY id');
        this.db.exec('INSERT OR IGNORE INTO cases SELECT id, json, updated_at FROM src.cases; INSERT OR IGNORE INTO settings SELECT key, value FROM src.settings;');
      });
    } finally {
      this.db.exec('DETACH src');
    }
  }

  /** Contenu complet, pour la version Android. */
  dump(): Exchange {
    const cases = this.list().filter(isDraft);
    return { cases, history: Object.fromEntries(cases.map((d) => [d.id, this.history(d.id)])), workspace: this.workspace() };
  }

  /** Remplace les dossiers par ceux d'une copie du téléphone déjà contrôlée. Les réglages du poste restent. */
  load(x: ReturnType<typeof readExchange>): void {
    this.atomic(() => {
      this.db.exec('DELETE FROM history; DELETE FROM cases;');
      const add = this.db.prepare('INSERT INTO cases (id, json, updated_at) VALUES (?, ?, ?)');
      const note = this.db.prepare('INSERT INTO history (case_id, at, json) VALUES (?, ?, ?)');
      for (const d of x.cases) {
        add.run(d.id, JSON.stringify(d), d.updatedAt);
        for (const e of [...(x.history[d.id] ?? [])].reverse()) note.run(d.id, e.at, JSON.stringify(e.changes));
      }
      if (x.workspace) this.setWorkspace(x.workspace);
    });
  }

  history(id: unknown): Entry[] {
    if (typeof id !== 'string' || !ID.test(id)) throw new TypeError('identifiant invalide');
    const rows = this.db.prepare('SELECT at, json FROM history WHERE case_id = ? ORDER BY id DESC').all(id) as { at: string; json: string }[];
    return rows.map((r) => ({ at: r.at, changes: JSON.parse(r.json) as Entry['changes'] }));
  }

  private track(id: string, draft: unknown, at: string): void {
    const row = this.db.prepare('SELECT json FROM cases WHERE id = ?').get(id) as { json: string } | undefined;
    let old: unknown;
    try {
      old = row && JSON.parse(row.json);
    } catch {
      return;
    }
    if (!isDraft(draft) || (old !== undefined && !isDraft(old))) return;
    const add = (changes: Entry['changes']): void => void this.db.prepare('INSERT INTO history (case_id, at, json) VALUES (?, ?, ?)').run(id, at, JSON.stringify(changes));
    if (old === undefined) return add([]);
    const changes = diffDraft(old, draft);
    if (changes.length === 0) return;
    const last = this.db.prepare('SELECT id, at, json FROM history WHERE case_id = ? ORDER BY id DESC LIMIT 1').get(id) as { id: number; at: string; json: string } | undefined;
    const recent = last && last.json !== '[]' && Date.parse(at) - Date.parse(last.at) < MERGE_MINUTES * 60_000;
    if (!recent) add(changes);
    else {
      const merged = mergeChanges(JSON.parse(last.json) as Entry['changes'], changes);
      // `at` reste le début de la série : elle se ferme au bout de dix minutes.
      if (merged.length > 0) this.db.prepare('UPDATE history SET json = ? WHERE id = ?').run(JSON.stringify(merged), last.id);
      else this.db.prepare('DELETE FROM history WHERE id = ?').run(last.id);
    }
    this.db.prepare('DELETE FROM history WHERE case_id = ? AND id NOT IN (SELECT id FROM history WHERE case_id = ? ORDER BY id DESC LIMIT ?)').run(id, id, MAX_ENTRIES);
  }

  /** Une ligne illisible est ignorée ici mais jamais effacée. */
  list(): unknown[] {
    const rows = this.db.prepare('SELECT json FROM cases ORDER BY updated_at DESC').all() as { json: string }[];
    return rows.flatMap((r) => {
      try {
        return [JSON.parse(r.json)];
      } catch {
        return [];
      }
    });
  }

  save(draft: unknown): void {
    const d = draft as { id?: unknown; updatedAt?: unknown } | null;
    if (typeof d?.id !== 'string' || !ID.test(d.id) || typeof d.updatedAt !== 'string') throw new TypeError('dossier invalide');
    const json = JSON.stringify(draft);
    if (json.length > MAX_SIZE) throw new RangeError('dossier trop volumineux');
    const { id, updatedAt } = d as { id: string; updatedAt: string };
    this.atomic(() => {
      this.track(id, draft, updatedAt);
      this.db.prepare(
        'INSERT INTO cases (id, json, updated_at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at',
      ).run(id, json, updatedAt);
    });
  }

  remove(id: unknown): void {
    if (typeof id !== 'string' || !ID.test(id)) throw new TypeError('identifiant invalide');
    this.atomic(() => {
      this.db.prepare('DELETE FROM history WHERE case_id = ?').run(id);
      this.db.prepare('DELETE FROM cases WHERE id = ?').run(id);
    });
  }

  settings(): Record<string, string> {
    const rows = this.db.prepare("SELECT key, value FROM settings WHERE key <> 'workspace'").all() as { key: string; value: string }[];
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  setSetting(key: unknown, value: unknown): void {
    if (typeof key !== 'string' || !SETTINGS.has(key) || typeof value !== 'string' || value.length > 50) throw new TypeError('réglage invalide');
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  /** Propriétés et vues de la base, en JSON. `null` au premier lancement ou si le contenu est illisible. */
  workspace(): unknown {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'workspace'").get() as { value: string } | undefined;
    try {
      return row ? JSON.parse(row.value) : null;
    } catch {
      return null;
    }
  }

  setWorkspace(value: unknown): void {
    if (typeof value !== 'object' || value === null) throw new TypeError('configuration invalide');
    const json = JSON.stringify(value);
    if (json.length > MAX_SIZE) throw new RangeError('configuration trop volumineuse');
    this.db.prepare("INSERT INTO settings (key, value) VALUES ('workspace', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(json);
  }

  close(): void {
    this.db.close();
  }
}
