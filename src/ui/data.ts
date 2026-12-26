/** Règles et glossaire intégrés à la fenêtre, et pont vers le stockage du poste. */
import checks from '../../rules/checks.json' with { type: 'json' };
import glossaryJson from '../../rules/glossary.json' with { type: 'json' };
import articlesJson from '../../rules/articles.json' with { type: 'json' };
import caselawJson from '../../rules/caselaw.json' with { type: 'json' };
import openJson from '../../rules/open.json' with { type: 'json' };
import sources from '../../rules/sources.json' with { type: 'json' };
import { buildRuleBook, type RawPack, type RawRules } from '../engine/rules.ts';
import type { Backup } from '../../electron/backup.ts';
import type { UpdateState } from '../../electron/updates.ts';
import type { Doc } from '../app/document.ts';
import type { Phone } from '../mobile/desk.ts';
import type { Entry } from '../app/history.ts';
import type { Crash, Note, NoteKind, NoteStatus, Priority, Signal } from '../app/feedback.ts';
import { buildLibrary, type Article, type CaseLaw, type Glossary } from '../app/library.ts';

const files = import.meta.glob<RawPack>('../../rules/packs/*.json', { eager: true, import: 'default' });

export const book = buildRuleBook({ sources, checks: checks as RawRules['checks'], packs: files });
export const glossary: Glossary = glossaryJson;
export const articles = articlesJson as Article[];
export const caselaw = caselawJson as CaseLaw;
export const library = buildLibrary(book, articles, caselaw, glossary, openJson);

export interface Desk {
  /** Présent sur le téléphone seulement : page des nouvelles versions. */
  phone?: { releases: string };
  list(): Promise<unknown[]>;
  save(draft: unknown): Promise<void>;
  remove(id: string): Promise<void>;
  workspace(): Promise<unknown>;
  setWorkspace(w: unknown): Promise<void>;
  settings(): Promise<Record<string, string>>;
  setSetting(key: string, value: string): Promise<void>;
  /** Demande où enregistrer, puis écrit le fichier. Renvoie son nom, ou `null` si l'utilisateur annule. */
  /** `share` : téléphone seulement, ouvre le choix d'application d'Android. */
  exportDoc(doc: Doc, format: 'docx' | 'pdf' | 'share'): Promise<string | null>;
  /** Modifications d'un dossier, la plus récente d'abord. */
  history(id: string): Promise<Entry[]>;
  backup: {
    list(): Promise<Backup[]>;
    make(): Promise<Backup[]>;
    /** `phone` : copie lisible par la version Android. */
    export(phone?: boolean): Promise<string | null>;
    pick(): Promise<{ name: string; cases: number } | null>;
    /** `null` : le fichier choisi par `pick`. */
    restore(name: string | null): Promise<void>;
  };
  data: {
    info(): Promise<{ dir: string; version: string; portable: boolean; earlier: number }>;
    show(): Promise<string>;
    earlier(): Promise<void>;
  };
  updates: {
    get(): Promise<UpdateState>;
    check(): Promise<void>;
    download(): Promise<void>;
    install(): Promise<void>;
    onState(fn: (s: UpdateState) => void): () => void;
  };
  /** Registre des erreurs et suggestions. Chaque écriture renvoie le registre à jour. */
  feedback: {
    list(): Promise<Note[]>;
    add(x: { id: string; kind: NoteKind; priority: Priority; area: string; text: string }): Promise<Note[]>;
    update(id: string, p: { status?: NoteStatus; priority?: Priority }): Promise<Note[]>;
    remove(id: string): Promise<Note[]>;
    sync(signals: Signal[]): Promise<Note[]>;
    crash(c: Crash): Promise<Note[]>;
    path(): Promise<string>;
    show(): Promise<void>;
  };
}

declare global {
  interface Window {
    desk: Desk;
    /** Enveloppe Android. */
    phone?: Phone;
    phoneReply?: (call: string, value: string | null) => void;
    /** Touche « retour » d'Android. `false` : rien à fermer. */
    phoneBack?: () => boolean;
  }
}

/** Date civile locale : un dossier ouvert à minuit passé doit compter le bon jour. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
