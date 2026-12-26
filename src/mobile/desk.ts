/** Même service que la version Windows, rendu par le téléphone : fichiers privés de l'application, aucun réseau. */
import type { Backup } from '../../electron/backup.ts';
import { isDoc, stamp, escapeXml, toHtml, type Doc } from '../app/document.ts';
import { toDocx } from '../app/docx.ts';
import { isCaseId, KEEP, MAX_CASE, readExchange, recorded, writeExchange, type BackupKind } from '../app/exchange.ts';
import { addCrash, addIdea, isNote, syncSignals, type Note } from '../app/feedback.ts';
import type { Entry } from '../app/history.ts';
import { isDraft } from '../app/questions.ts';
import type { Desk } from '../ui/data.ts';

/** Opérations offertes par l'enveloppe Android. Les quatre dernières répondent plus tard par `window.phoneReply`. */
export interface Phone {
  info(): string;
  /** Premier écran affiché : retire l'écran de démarrage. */
  ready(): void;
  list(prefix: string): string;
  /** Tous les fichiers d'un préfixe en un seul appel : `{ nom: contenu }`. */
  readAll(prefix: string): string;
  /** Fichier absent : `null` en Java, que le pont Android rend `undefined`. */
  read(name: string): string | null | undefined;
  /** Écriture entière ou rien. `false` en cas d'échec. */
  write(name: string, text: string): boolean;
  remove(name: string): boolean;
  save(call: string, name: string, mime: string, base64: string): void;
  share(call: string, name: string, mime: string, base64: string): void;
  print(call: string, name: string, html: string): void;
  pick(call: string): void;
}

const NAME = /^(auto|manual|update|restore)-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})$/;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const SETTINGS = new Set(['lang', 'theme', 'equivalents', 'bounds', 'autocheck', 'legacy']);

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32_768) s += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(s);
}

export function phoneDesk(phone: Phone, now: () => Date = () => new Date()): { desk: Desk; reply: (call: string, value: string | null) => void; daily: () => void } {
  const { version, releases } = JSON.parse(phone.info()) as { version: string; releases: string };
  const day = (): string => now().toLocaleDateString('en-CA');
  const read = (name: string): string | null => phone.read(name) ?? null;
  const put = (name: string, value: unknown): void => {
    if (!phone.write(name, typeof value === 'string' ? value : JSON.stringify(value))) throw new Error(`écriture impossible: ${name}`);
  };
  /** Contenu lu, ou `undefined` s'il manque ou s'il est illisible. L'original n'est jamais effacé. */
  const get = (name: string): unknown => {
    try {
      const s = read(name);
      return s === null ? undefined : JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  const names = (prefix: string): string[] => JSON.parse(phone.list(prefix)) as string[];
  const parse = (s: string): unknown[] => { try { return [JSON.parse(s) as unknown]; } catch { return []; } };
  const cases = (): unknown[] => Object.values(JSON.parse(phone.readAll('case.')) as Record<string, string>).flatMap(parse);
  const entries = (id: string): Entry[] => { const x = get(`history.${id}`); return Array.isArray(x) ? (x as Entry[]) : []; };
  const newest = (a: unknown, b: unknown): number => (String((a as { updatedAt?: unknown }).updatedAt) < String((b as { updatedAt?: unknown }).updatedAt) ? 1 : -1);

  // ── Appels qui attendent un choix de l'utilisateur ──
  const waiting = new Map<string, (v: string | null) => void>();
  let calls = 0;
  const ask = (start: (call: string) => void): Promise<string | null> => new Promise((done, fail) => {
    const call = `c${++calls}`;
    waiting.set(call, (v) => (v === '!' ? fail(new Error('enregistrement impossible')) : done(v)));
    start(call);
  });
  const reply = (call: string, value: string | null): void => {
    waiting.get(call)?.(value);
    waiting.delete(call);
  };

  // ── Copies ──
  const dump = (): string => {
    const all = cases().filter(isDraft);
    return writeExchange({ cases: all, history: Object.fromEntries(all.map((d) => [d.id, entries(d.id)])), workspace: get('workspace') ?? null }, now().toISOString());
  };
  const backups = (): Backup[] => names('backup.').flatMap((file): Backup[] => {
    const name = file.slice('backup.'.length), m = NAME.exec(name);
    if (!m) return [];
    const text = read(file) ?? '';
    let count = -1;
    try {
      count = readExchange(text).cases.length;
    } catch {
      // Affichée comme illisible plutôt que cachée.
    }
    return [{ name, kind: m[1] as BackupKind, at: `${m[2]}T${m[3]}:${m[4]}:${m[5]}`, size: text.length, cases: count }];
  }).sort((a, b) => (a.at < b.at ? 1 : -1));
  const make = (kind: BackupKind, at = now()): void => {
    const p = (n: number): string => String(n).padStart(2, '0');
    const name = `${kind}-${at.toLocaleDateString('en-CA')}T${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
    if (read(`backup.${name}`) !== null) return make(kind, new Date(at.getTime() + 1000));
    const text = dump();
    put(`backup.${name}`, text);
    if (read(`backup.${name}`) !== text) throw new Error('copie incomplète');
    for (const old of names('backup.').filter((n) => n.startsWith(`backup.${kind}-`)).sort().reverse().slice(KEEP[kind])) phone.remove(old);
  };
  /** Écrit d'abord les dossiers de la copie, puis retire les autres : une coupure ne perd rien. */
  const load = (text: string): void => {
    const x = readExchange(text);
    make('restore');
    for (const d of x.cases) {
      put(`case.${d.id}`, d);
      put(`history.${d.id}`, x.history[d.id] ?? []);
    }
    if (x.workspace) put('workspace', x.workspace);
    const kept = new Set(x.cases.map((d) => d.id));
    for (const n of [...names('case.'), ...names('history.')]) if (!kept.has(n.slice(n.indexOf('.') + 1))) phone.remove(n);
  };
  let picked: string | null = null;

  // ── Registre ──
  const notes = (): Note[] => { const x = get('feedback'); return Array.isArray(x) ? x.filter(isNote) : []; };
  const change = (fn: (n: Note[]) => Note[]): Note[] => {
    const after = fn(notes());
    put('feedback', after);
    return after;
  };

  const desk: Desk = {
    phone: { releases },
    list: async () => cases().sort(newest),
    save: async (draft) => {
      const text = JSON.stringify(draft);
      if (!isDraft(draft) || !isCaseId(draft.id)) throw new TypeError('dossier invalide');
      if (text.length > MAX_CASE) throw new RangeError('dossier trop volumineux');
      const before = get(`case.${draft.id}`), log = entries(draft.id);
      const next = before !== undefined && !isDraft(before) ? log : recorded(log, before as typeof draft | undefined, draft);
      put(`case.${draft.id}`, text);
      if (next !== log) put(`history.${draft.id}`, next);
    },
    remove: async (id) => {
      if (!isCaseId(id)) throw new TypeError('identifiant invalide');
      phone.remove(`history.${id}`);
      phone.remove(`case.${id}`);
    },
    workspace: async () => get('workspace') ?? null,
    setWorkspace: async (w) => put('workspace', w),
    settings: async () => (get('settings') ?? {}) as Record<string, string>,
    setSetting: async (k, v) => {
      if (!SETTINGS.has(k)) throw new TypeError('réglage invalide');
      put('settings', { ...(get('settings') as object | undefined), [k]: v });
    },
    history: async (id) => entries(id),
    exportDoc: async (doc: Doc, format) => {
      if (!isDoc(doc)) throw new TypeError('document invalide');
      // Un document porte toujours sa vraie date de création.
      if (doc.createdOn !== day()) throw new RangeError('date de création refusée');
      const name = `${doc.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80)} ${doc.createdOn}${doc.draft ? (doc.lang === 'ar' ? ' مسودة' : ' brouillon') : ''}`;
      if (format === 'docx') return ask((c) => phone.save(c, `${name}.docx`, DOCX, toBase64(toDocx(doc))));
      if (format === 'share') return ask((c) => phone.share(c, `${name}.docx`, DOCX, toBase64(toDocx(doc))));
      const page = toHtml(doc).replace('</body>', `<p class="note" style="text-align:center;margin-top:24pt">${escapeXml(stamp(doc))}</p></body>`);
      // Android ouvre sa propre fenêtre d'impression, où l'on choisit « PDF ».
      return ask((c) => phone.print(c, name, page));
    },
    backup: {
      list: async () => backups(),
      make: async () => { make('manual'); return backups(); },
      export: async () => {
        make('manual');
        const text = dump();
        return ask((c) => phone.save(c, `Iusta Causa ${day()}.json`, 'application/json', toBase64(new TextEncoder().encode(text))));
      },
      pick: async () => {
        const x = await ask((c) => phone.pick(c));
        if (x === null) return null;
        const { name, text } = JSON.parse(x) as { name: string; text: string };
        const count = readExchange(text).cases.length;
        picked = text;
        return { name, cases: count };
      },
      restore: async (name) => {
        const text = name === null ? picked : NAME.test(name) ? read(`backup.${name}`) : null;
        if (text === null) throw new TypeError('aucune copie choisie');
        load(text);
        picked = null;
      },
    },
    data: { info: async () => ({ dir: '', version, portable: true, earlier: 0 }), show: async () => '', earlier: async () => undefined },
    updates: { get: async () => ({ state: 'off' }), check: async () => undefined, download: async () => undefined, install: async () => undefined, onState: () => () => undefined },
    feedback: {
      list: async () => notes(),
      add: async (x) => change((n) => addIdea(n.filter((y) => y.id !== x.id), x, day(), version)),
      update: async (id, p) => change((all) => all.map((n) => (n.id === id ? { ...n, ...p } : n))),
      remove: async (id) => change((all) => all.filter((n) => n.id !== id)),
      sync: async (s) => change((n) => syncSignals(n, s, day(), version)),
      crash: async (c) => change((n) => addCrash(n, c, day(), version)),
      path: async () => 'feedback.json',
      show: async () => { await ask((c) => phone.save(c, 'feedback.json', 'application/json', toBase64(new TextEncoder().encode(`${JSON.stringify({ notes: notes() }, null, 2)}\n`)))); },
    },
  };

  // Une fois par jour. Un échec ne doit pas empêcher de travailler, mais il est noté.
  const daily = (): void => { try {
    if (names('case.').length > 0 && !names('backup.').some((n) => n.startsWith(`backup.auto-${day()}`))) make('auto');
  } catch (e) {
    void desk.feedback.crash({ name: 'BackupError', message: String(e), stack: '', area: 'settings' }).catch(() => undefined);
  } };
  return { desk, reply, daily };
}

