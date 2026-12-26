/** Registre unique des erreurs détectées et des suggestions. Jamais de donnée personnelle : ni nom, ni titre de dossier, ni montant. */
import type { RuleBook, Text2 } from '../engine/types.ts';
import { STAGES, VERDICTS } from './court.ts';
import { factsOf } from './facts.ts';
import { UNKNOWN, visibleQuestions, type Draft } from './questions.ts';
import { usedRules } from './summary.ts';
import { parseMoney } from '../engine/money.ts';

export const NOTE_KINDS = ['idea', 'bug', 'legal', 'error', 'gap', 'unknown', 'rule', 'override', 'verdict'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
/** Écrites par l'utilisateur ; les autres sont détectées par l'application. */
export const USER_KINDS = ['idea', 'bug', 'legal'] as const satisfies readonly NoteKind[];
export const NOTE_STATUSES = ['new', 'planned', 'done', 'rejected'] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];
export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Note {
  id: string;
  kind: NoteKind;
  status: NoteStatus;
  priority: Priority;
  /** Écran concerné : `files`, `case/chances`, `poste`... */
  area: string;
  text: Text2;
  /** Détail technique nettoyé, pour le développement. */
  detail?: string;
  count: number;
  firstOn: string;
  lastOn: string;
  version: string;
  /** Revenue après avoir été marquée comme traitée. */
  again?: boolean;
  /** Réponse du développement, affichée dans l'application. */
  answer?: string;
}
export interface Signal { key: string; kind: NoteKind; priority: Priority; area: string; text: Text2; count: number }
export interface Crash { name: string; message: string; stack: string; area: string }

const MAX_NOTES = 500;
const t = (ar: string, fr: string): Text2 => ({ ar, fr });
const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T => list.includes(x as T);

export function isNote(x: unknown): x is Note {
  return isObject(x) && isText(x['id'], 120) && oneOf(NOTE_KINDS, x['kind']) && oneOf(NOTE_STATUSES, x['status']) && oneOf(PRIORITIES, x['priority'])
    && isText(x['area'], 60) && isObject(x['text']) && isText(x['text']['ar'], 4000) && isText(x['text']['fr'], 4000)
    && Number.isSafeInteger(x['count']) && isText(x['firstOn'], 10) && isText(x['lastOn'], 10) && isText(x['version'], 30)
    && (x['detail'] === undefined || isText(x['detail'], 4000)) && (x['answer'] === undefined || isText(x['answer'], 4000));
}

/** Retire adresses, chemins, longs numéros et noms connus du dossier. */
export function scrub(text: string, names: string[] = []): string {
  let s = text;
  for (const n of [...new Set(names.map((x) => x.trim()))].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length)) s = s.replaceAll(n, '[…]');
  return s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[…]').replace(/[A-Za-z]:[\\/][^\s"')]+|\/(?:home|Users)\/[^\s"')]+/g, '[…]').replace(/\d(?:[\s.-]?\d){6,}/g, '[…]');
}

/** Noms saisis dans les dossiers : à masquer s'ils apparaissent dans une suggestion. */
export function knownNames(drafts: Draft[]): string[] {
  const id = ['company', 'companyAddress', 'signer', 'worker', 'workerAddress'];
  return drafts.flatMap((d) => [d.title, ...id.map((k) => d.identity?.[k] ?? '')]);
}

/** Un message d'erreur peut citer une donnée : seuls les identifiants du code sont conservés. */
export function cleanCrash(c: Crash): Crash {
  const message = c.message
    .replace(/((?:reading|setting|property) )(['"«])([\w$]{1,40})\2/g, '$1$3')
    .replace(/(['"`«]).*?(['"`»])/gs, '[…]').replace(/[\u0600-\u06ff]+/g, '[…]');
  // Uniquement « fichier:ligne:colonne », sans dossier.
  const stack = [...c.stack.matchAll(/([\w.-]+\.(?:tsx?|[cm]?js)):(\d+)(?::(\d+))?/g)].slice(0, 6).map((m) => m[0]).join(' < ');
  return { name: c.name.replace(/\W/g, '').slice(0, 40) || 'Error', message: scrub(message).slice(0, 300), stack, area: c.area.replace(/[^\w/:-]/g, '').slice(0, 60) };
}

const bump = (n: Note, today: string, version: string): Note =>
  ({ ...n, count: n.count + 1, lastOn: today, version, ...(n.status === 'done' ? { status: 'new' as const, again: true } : {}) });

export function addCrash(notes: Note[], raw: Crash, today: string, version: string): Note[] {
  const c = cleanCrash(raw);
  // Même défaut = même message au même endroit, quels que soient les numéros cités.
  const id = `auto:error:${`${c.name}:${c.message.replace(/\d+/g, '#')}:${c.area}`.replace(/\s+/g, '_').slice(0, 100)}`;
  if (notes.some((n) => n.id === id)) return notes.map((n) => (n.id === id ? bump(n, today, version) : n));
  if (notes.length >= MAX_NOTES) return notes;
  return [...notes, { id, kind: 'error', status: 'new', priority: 'high', area: c.area, text: t(`خلل في البرنامج: ${c.name}`, `Défaut du programme : ${c.name}`), detail: [c.message, c.stack].filter(Boolean).join('\n'), count: 1, firstOn: today, lastOn: today, version }];
}

export function addIdea(notes: Note[], input: { id: string; kind: NoteKind; priority: Priority; area: string; text: string }, today: string, version: string): Note[] {
  const text = scrub(input.text).trim();
  if (!oneOf(USER_KINDS, input.kind) || !oneOf(PRIORITIES, input.priority) || text === '' || text.length > 4000) throw new TypeError('suggestion invalide');
  if (notes.length >= MAX_NOTES) throw new RangeError('registre plein');
  return [...notes, { id: input.id, kind: input.kind, status: 'new', priority: input.priority, area: input.area.replace(/[^\w/:-]/g, '').slice(0, 60), text: t(text, text), count: 1, firstOn: today, lastOn: today, version }];
}

/** Remplace le constat précédent. Un constat disparu s'efface, sauf si quelqu'un l'a déjà traité. */
export function syncSignals(notes: Note[], signals: Signal[], today: string, version: string): Note[] {
  const now = new Map(signals.map((s) => [`auto:${s.key}`, s]));
  const derived = (n: Note): boolean => n.id.startsWith('auto:') && n.kind !== 'error';
  const kept = notes.filter((n) => !derived(n) || now.has(n.id) || n.status !== 'new').map((n) => {
    const s = now.get(n.id);
    return s && (n.count !== s.count || n.text.fr !== s.text.fr || n.text.ar !== s.text.ar) ? { ...n, text: s.text, count: s.count, lastOn: today } : n;
  });
  const known = new Set(kept.map((n) => n.id));
  const added = [...now].filter(([id]) => !known.has(id)).map(([id, s]): Note => ({ id, kind: s.kind, status: 'new', priority: s.priority, area: s.area, text: s.text, count: s.count, firstOn: today, lastOn: today, version }));
  return [...kept, ...added].slice(0, Math.max(MAX_NOTES, kept.length));
}

/** Ce que les dossiers révèlent sur l'application elle-même. Compte des dossiers, jamais leur identité. */
export function signalsOf(drafts: Draft[], today: string, book: RuleBook): Signal[] {
  const out = new Map<string, Signal>();
  const add = (s: Omit<Signal, 'count'>): void => {
    const old = out.get(s.key);
    out.set(s.key, { ...s, count: (old?.count ?? 0) + 1 });
  };
  for (const d of drafts) {
    if (d.sample) continue;
    const { raw, ev } = factsOf(d, today, book);
    for (const q of visibleQuestions(d.answers)) {
      if (d.answers[q.id] === UNKNOWN) add({ key: `unknown:${q.id}`, kind: 'unknown', priority: 'low', area: 'case/questions', text: t(`جواب «لا أعرف» متكرر: ${q.label.ar}`, `Réponse « Inconnu » répétée : ${q.label.fr}`) });
    }
    // Les autres erreurs d'estimation viennent d'une saisie à corriger, pas d'une lacune de l'application.
    if (raw?.estimate.errors.some((e) => e.fr.includes('non programmé'))) add({ key: 'gap:trial', kind: 'gap', priority: 'medium', area: 'case/estimate', text: t('وضعية غير مبرمجة: الإنهاء خلال فترة التجربة', "Situation non programmée : rupture pendant l'essai") });
    if (ev) {
      for (const c of ev.checks) if (c.status === 'open') add({ key: `gap:${c.id}`, kind: 'gap', priority: 'medium', area: 'case/procedure', text: t(`نقطة غير محسومة: ${c.title.ar}`, `Point non tranché : ${c.title.fr}`) });
      const sources = new Set(usedRules(ev).filter((u) => u.inEstimate && u.rule.status !== 'official').map((u) => u.rule.source));
      for (const id of sources) add({ key: `rule:${id}`, kind: 'rule', priority: 'medium', area: 'case/rules', text: t(`مبلغ محسوب بقواعد غير رسمية: ${book.sources[id]?.ar ?? id}`, `Montant calculé avec des règles non officielles : ${book.sources[id]?.fr ?? id}`) });
    }
    for (const [id, x] of Object.entries(d.decisions)) {
      const rule = book.rules.find((r) => r.id === id);
      if (rule && x.decision === 'reject') add({ key: `override:${id}`, kind: 'override', priority: 'medium', area: 'case/rules', text: t(`قاعدة رفضها المستعمل: ${rule.article.ar}`, `Règle rejetée par l'utilisateur : ${rule.article.fr}`) });
    }
    for (const r of d.rulings ?? []) {
      if (!r.amount || !r.estimate) continue;
      const got = parseMoney(r.amount);
      const side = got > parseMoney(r.estimate.max) ? 'above' : got < parseMoney(r.estimate.min) ? 'below' : null;
      if (!side) continue;
      add({ key: `verdict:${r.stage}:${r.verdict}:${side}`, kind: 'verdict', priority: 'high', area: 'case/court', text: side === 'above'
        ? t(`حكم فوق التقدير: ${STAGES[r.stage].ar}، ${VERDICTS[r.verdict].ar}`, `Décision au-dessus de l'estimation : ${STAGES[r.stage].fr}, ${VERDICTS[r.verdict].fr}`)
        : t(`حكم دون التقدير: ${STAGES[r.stage].ar}، ${VERDICTS[r.verdict].ar}`, `Décision sous l'estimation : ${STAGES[r.stage].fr}, ${VERDICTS[r.verdict].fr}`) });
    }
  }
  // Un « Inconnu » isolé est normal ; répété, il signale une question mal posée.
  return [...out.values()].filter((s) => s.kind !== 'unknown' || s.count >= 2);
}

const RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
const STEP: Record<NoteStatus, number> = { new: 0, planned: 1, rejected: 2, done: 3 };
const fromUser = (n: Note): boolean => oneOf(USER_KINDS, n.kind);
/** À traiter d'abord ; à égalité, ce qu'a écrit l'utilisateur, puis les défauts du programme. */
export const sortNotes = (notes: Note[]): Note[] => [...notes].sort((a, b) =>
  STEP[a.status] - STEP[b.status] || RANK[a.priority] - RANK[b.priority] || Number(fromUser(b)) - Number(fromUser(a)) || Number(b.kind === 'error') - Number(a.kind === 'error') || b.count - a.count);

const KIND_FR: Record<NoteKind, string> = {
  idea: 'Suggestion', bug: 'Problème signalé', legal: 'Correction juridique', error: 'Défaut détecté', gap: 'Situation non couverte',
  unknown: 'Question souvent sans réponse', rule: 'Règle non officielle utilisée', override: 'Règle rejetée', verdict: 'Écart avec un jugement',
};
/** Copie lisible du registre. */
export function toMarkdown(notes: Note[]): string {
  const line = (n: Note): string => [
    `### ${n.id}`, '', `- ${KIND_FR[n.kind]} | priorité ${n.priority} | écran \`${n.area}\` | vu ${n.count} fois, du ${n.firstOn} au ${n.lastOn} | version ${n.version}${n.again ? ' | **revenu après correction**' : ''}`, '',
    ...n.text.fr.split('\n').map((x) => `> ${x}`), ...(n.detail ? ['', '```text', n.detail.replaceAll('```', "'''"), '```'] : []), ...(n.answer ? ['', `Réponse : ${n.answer}`] : []), '',
  ].join('\n');
  const part = (title: string, s: NoteStatus): string => {
    const list = sortNotes(notes).filter((n) => n.status === s);
    return `## ${title} (${list.length})\n\n${list.map(line).join('\n')}`;
  };
  return ['# Erreurs et suggestions', '', 'Écrit automatiquement par l\'application. Ne pas modifier ici : la source est `feedback.json`.', '', part('À traiter', 'new'), part('Prévu', 'planned'), part('Refusé', 'rejected'), part('Fait', 'done')].join('\n');
}
