/**
 * Force du dossier de l'employeur : indicateur 0-100 en fourchette, tiré du seul dossier.
 * Ce n'est ni une probabilité ni une statistique. Les pondérations ci-dessous sont une convention de
 * l'application, affichée à l'utilisateur ; seuls les textes cités ont valeur de droit.
 */
import { effectiveCause } from '../engine/audit.ts';
import { addDays } from '../engine/dates.ts';
import type { Evaluation } from '../engine/index.ts';
import { parseMoney } from '../engine/money.ts';
import { resolveRule } from '../engine/rules.ts';
import type { CaseFile, CheckResult, Motive, RuleBook, Text2 } from '../engine/types.ts';
import { factsOf } from './facts.ts';
import { QUESTIONS, visibleQuestions, type Answers, type Draft, type Proof, type Question } from './questions.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });
const clamp = (x: number, lo = 0, hi = 100): number => Math.min(hi, Math.max(lo, x));

// ───────────────────────── Preuves ─────────────────────────

export interface EvidenceDef {
  id: string;
  group: 'cause' | 'procedure' | 'amount';
  motives: Motive[];
  label: Text2;
  /** Fait déclaré dans le questionnaire que cette pièce sert à prouver. */
  proves?: string;
}
const ALL: Motive[] = ['fault', 'abandonment', 'economic', 'other'];
const DISC: Motive[] = ['fault', 'abandonment'];
/** Liste pratique, non tirée d'un texte : le juge apprécie toutes les preuves (art. 14 quinquies). */
export const EVIDENCE: EvidenceDef[] = [
  { id: 'report', group: 'cause', motives: ['fault', 'other'], label: t('تقرير في الواقعة محرر في وقته', 'Rapport des faits rédigé sur le moment') },
  { id: 'witness', group: 'cause', motives: ['fault', 'abandonment', 'other'], label: t('شهادات كتابية ممضاة', 'Témoignages écrits et signés') },
  { id: 'finding', group: 'cause', motives: ['fault', 'other'], label: t('محضر معاينة أو تسجيل أو وثيقة مادية', 'Constat, enregistrement ou pièce matérielle') },
  { id: 'attendance', group: 'cause', motives: ['abandonment'], label: t('سجل الحضور في فترة الغياب', "Relevé de présence pendant l'absence") },
  { id: 'resumeCall', group: 'cause', motives: ['abandonment'], proves: 'resumeCallMade', label: t('نسخة التنبيه بالرجوع ووصل بلوغه', "Mise en demeure et accusé de réception") },
  { id: 'difficulty', group: 'cause', motives: ['economic'], label: t('مؤيدات الصعوبات الاقتصادية أو الفنية', 'Justificatifs des difficultés économiques ou techniques') },
  { id: 'questionnaire', group: 'procedure', motives: DISC, proves: 'explanationsGiven', label: t('الاستجواب ورد العامل', 'Questionnaire et réponse du salarié') },
  { id: 'summons', group: 'procedure', motives: DISC, proves: 'councilHeld', label: t('الاستدعاء ووصل بلوغه', 'Convocation et accusé de réception') },
  { id: 'fileReceipt', group: 'procedure', motives: DISC, proves: 'fileGiven', label: t('وصل تسليم الملف', 'Récépissé de remise du dossier') },
  { id: 'minutes', group: 'procedure', motives: DISC, proves: 'minutesSigned', label: t('محضر المجلس ممضى ورأيه', 'Procès-verbal signé et avis du conseil') },
  { id: 'commission', group: 'procedure', motives: ['economic'], proves: 'economicOpinion', label: t('رأي لجنة مراقبة الطرد', 'Avis de la commission de contrôle') },
  { id: 'decision', group: 'procedure', motives: ALL, proves: 'reasonsStated', label: t('رسالة الطرد المعللة ووصل بلوغها', 'Lettre motivée et accusé de réception') },
  { id: 'contract', group: 'amount', motives: ALL, label: t('عقد الشغل', 'Contrat de travail') },
  { id: 'payslips', group: 'amount', motives: ALL, label: t('بطاقات الخلاص لآخر 12 شهرا', 'Bulletins de paie des 12 derniers mois') },
];
export function evidenceFor(d: Draft): EvidenceDef[] {
  const motive = d.answers['motive'] as Motive | undefined;
  const noCouncil = d.answers['councilHeld'] === false;
  return EVIDENCE.filter((e) => motive !== undefined && e.motives.includes(motive) && !(noCouncil && ['summons', 'fileReceipt', 'minutes'].includes(e.id)));
}

const VALUE: Record<Proof, [number, number]> = { have: [1, 1], weak: [0.4, 0.6], missing: [0, 0] };
const UNSET: [number, number] = [0.35, 0.75];
function ratio(d: Draft, group?: EvidenceDef['group']): [number, number] {
  const list = evidenceFor(d).filter((e) => e.group !== 'amount' && (!group || e.group === group));
  if (list.length === 0) return UNSET;
  const v = list.map((e) => (d.evidence?.[e.id] ? VALUE[d.evidence[e.id] as Proof] : UNSET));
  return [v.reduce((s, x) => s + x[0], 0) / v.length, v.reduce((s, x) => s + x[1], 0) / v.length];
}

// ───────────────────────── Indicateur ─────────────────────────

export type Goal = 'reject' | 'limited' | 'reduced';
export const GOALS: { id: Goal; title: Text2; meaning: Text2 }[] = [
  { id: 'reject', title: t('رفض دعوى الغرامة', 'Rejet des dommages-intérêts'), meaning: t('المحكمة ترى الطرد مبررا والإجراءات سليمة. قد يبقى الإعلام المسبق والمكافأة مستحقين إن لم يكن الخطأ فادحا.', 'Le juge admet la cause et la procédure. Préavis et gratification peuvent rester dus sans faute grave.') },
  { id: 'limited', title: t('حصر الغرامة في خرق الإجراءات', 'Indemnité limitée au vice de procédure'), meaning: t('السبب ثابت، والغرامة لا تتجاوز أجر 4 أشهر (الفصل 23 مكرر، الفقرة 2) أو تُرفض كليا.', "Cause établie : au plus 4 mois de salaire (art. 23 bis, al. 2), ou rejet total.") },
  { id: 'reduced', title: t('مبلغ في النصف الأدنى', 'Montant dans la moitié basse'), meaning: t('الحكم بمبلغ دون وسط المجال المحسوب في «التقدير»، أو بأقل من ذلك.', "Condamnation sous le milieu de la fourchette calculée dans « Estimation », ou moins.") },
];

export type AxisId = 'admissibility' | 'cause' | 'procedure' | 'evidence' | 'proportion' | 'caselaw';
export interface Axis {
  id: AxisId;
  title: Text2;
  /** `null` : l'axe ne joue pas dans ce dossier. */
  range: { low: number; high: number } | null;
  why: Text2;
}
export interface GoalResult { id: Goal; title: Text2; meaning: Text2; range: { low: number; high: number } | null; score: number }
export interface Chances {
  state: 'ready' | 'blocked';
  missing: Question[];
  errors: Text2[];
  /** Licenciement non prononcé : évalué comme s'il l'était aujourd'hui. */
  simulated: boolean;
  axes: Axis[];
  goals: GoalResult[];
  confidence: 'high' | 'medium' | 'low';
  /** Divergences de jurisprudence qui touchent ce dossier. */
  trends: string[];
}

/** Avant licenciement, on évalue le dossier tel qu'il serait jugé si la rupture intervenait aujourd'hui. */
function simulate(d: Draft, today: string): { draft: Draft; simulated: boolean } {
  if (d.answers['stage'] !== 'before') return { draft: d, simulated: false };
  const answers: Answers = { exemption: 'none', decisionWritten: true, reasonsStated: true, ...d.answers, stage: 'after', terminationDate: today };
  return { draft: { ...d, answers }, simulated: true };
}

const question = (id: string): Question => QUESTIONS.find((q) => q.id === id) as Question;

function decisiveGaps(d: Draft, f: CaseFile): Question[] {
  const visible = new Set(visibleQuestions(d.answers).map((q) => q.id));
  const p = f.procedure;
  const gaps: string[] = [];
  if (f.event.causeProven === undefined) gaps.push('causeProven');
  if (visible.has('councilHeld') && p.councilHeld === undefined) gaps.push('councilHeld');
  if (visible.has('resumeCallMade') && p.resumeCallMade === undefined) gaps.push('resumeCallMade');
  if (visible.has('economicOpinion') && p.economicOpinion === undefined) gaps.push('economicOpinion');
  if (f.worker.protectedRep && p.inspectorOpinion === undefined) gaps.push('inspectorOpinion');
  return gaps.map(question);
}

const BREACH = { essential: 60, medium: 15, formal: 5 };
const DOUBT = { essential: 25, medium: 8, formal: 3 };
/** Contrôle → pièce qui le prouve. */
export const PROOF_OF: Record<string, string> = { explanations: 'questionnaire', 'council.held': 'minutes', 'council.summons.delay': 'summons', 'council.file': 'fileReceipt', 'decision.reasons': 'decision', 'economic.opinion': 'commission', 'abandonment.call': 'resumeCall' };

function procedureAxis(d: Draft, checks: CheckResult[]): { low: number; high: number } {
  let low = 95, high = 95;
  for (const c of checks) {
    if (c.id === 'notice.observed') continue; // réparé par sa propre indemnité
    if (c.status === 'breach') { low -= BREACH[c.severity]; high -= BREACH[c.severity]; }
    else if (c.status === 'unknown' || c.status === 'open') low -= DOUBT[c.severity];
    else if (c.status === 'ok' && d.evidence?.[PROOF_OF[c.id] ?? ''] === 'missing') low -= DOUBT[c.severity];
  }
  return { low: clamp(low, 5), high: clamp(high, 5) };
}

/** Arrondi à 5, jamais moins de 10 points d'écart : la précision affichée ne dépasse pas ce que l'on sait. */
function band(low: number, high: number): { low: number; high: number } {
  const lo = clamp(Math.floor(low / 5) * 5, 5, 85);
  return { low: lo, high: clamp(Math.max(Math.ceil(high / 5) * 5, lo + 10), 15, 95) };
}

export function chancesOf(input: Draft, today: string, book: RuleBook): Chances {
  const { draft: d, simulated } = simulate(input, today);
  const { converted, raw, ev } = factsOf(d, today, book);
  const file = converted.file;
  const gaps = file && ev ? decisiveGaps(d, file) : converted.missing;
  const none = GOALS.map((g): GoalResult => ({ ...g, range: null, score: 0 }));
  if (!file || !ev || gaps.length > 0) {
    return { state: 'blocked', missing: gaps, errors: raw?.estimate.errors ?? [], simulated, axes: [], goals: none, confidence: 'low', trends: [] };
  }
  return { ...score(d, file, ev), simulated };
}

function score(d: Draft, f: CaseFile, ev: Evaluation): Omit<Chances, 'simulated'> {
  const cause = effectiveCause(f) === true;
  const { motive, graveFault } = f.event;
  const barred = ev.claim?.state === 'late' || ev.claim?.state === 'expired';
  const breaches = ev.checks.filter((c) => c.status === 'breach' && c.id !== 'notice.observed');
  const essential = breaches.some((c) => c.severity === 'essential');
  const noCouncil = ev.checks.some((c) => c.id === 'council.held' && c.status === 'breach');
  const doubts = ev.checks.filter((c) => (c.status === 'unknown' || c.status === 'open') && c.severity === 'essential').length;
  const [causeLow, causeHigh] = ratio(d, 'cause');
  const [proofLow, proofHigh] = ratio(d);
  const unset = evidenceFor(d).filter((e) => e.group !== 'amount' && !d.evidence?.[e.id]).length;
  const trends = [...(noCouncil ? ['council'] : []), ...(motive === 'abandonment' ? ['burden'] : [])];

  const axes: Axis[] = [
    { id: 'admissibility', title: t('القبول شكلا', 'Recevabilité'), range: barred ? { low: 85, high: 95 } : null,
      why: barred ? t('تجاوزت الدعوى أجل السنة (الفصل 23): دفع قوي يثار أولا.', "Action hors du délai d'un an (art. 23) : moyen fort, à soulever d'abord.") : t('الدعوى في أجلها أو ما زال الأجل مفتوحا: لا أثر على المؤشر.', "Action dans le délai, ou délai ouvert : sans effet sur l'indicateur.") },
    { id: 'cause', title: t('ثبوت السبب', 'Preuve de la cause'), range: cause ? { low: 35 + 60 * causeLow, high: 35 + 60 * causeHigh } : { low: 5, high: 10 },
      why: cause ? t('صرحت بأن السبب ثابت. قوته مرتبطة بالأدلة التي سجلتها.', 'Cause déclarée établie ; sa force dépend des preuves enregistrées.') : t('السبب غير ثابت، أو ينقصه شرط قانوني (تنبيه بالرجوع أو رأي اللجنة).', "Cause non établie, ou privée d'une condition légale (mise en demeure, avis de la commission).") },
    { id: 'procedure', title: t('سلامة الإجراءات', 'Régularité de la procédure'), range: procedureAxis(d, ev.checks),
      why: t(`إخلالات ثابتة: ${breaches.length}. نقاط جوهرية غير محسومة: ${doubts}.`, `Manquements établis : ${breaches.length}. Points essentiels incertains : ${doubts}.`) },
    { id: 'evidence', title: t('قوة الأدلة', 'Force des preuves'), range: { low: 5 + 90 * proofLow, high: 5 + 90 * proofHigh },
      why: unset > 0 ? t(`${unset} من الأدلة لم تحدد حالتها بعد: المجال أوسع.`, `${unset} preuve(s) sans état renseigné : la fourchette s'élargit.`) : t('حددت حالة كل الأدلة المقترحة.', 'Toutes les preuves proposées ont un état.') },
    { id: 'proportion', title: t('تناسب العقوبة', 'Proportionnalité'), range: motive === 'economic' ? null : graveFault === true ? { low: 60, high: 85 } : graveFault === false ? { low: 35, high: 60 } : { low: 30, high: 70 },
      why: motive === 'economic' ? t('لا ينطبق على الطرد الاقتصادي.', 'Sans objet pour un motif économique.') : graveFault === true ? t('صرحت بأن الخطأ فادح. القاضي يقدّره حسب الظروف (الفصل 14 رابعا).', 'Faute déclarée grave ; le juge apprécie selon les circonstances (art. 14 quater).') : t('الخطأ غير فادح أو غير محدد: قد يرى القاضي الطرد عقوبة مبالغا فيها.', 'Faute non grave ou non qualifiée : la sanction peut paraître excessive.') },
    { id: 'caselaw', title: t('وضوح فقه القضاء', 'Clarté de la jurisprudence'), range: noCouncil ? { low: 30, high: 60 } : motive === 'abandonment' ? { low: 45, high: 70 } : { low: 65, high: 80 },
      why: trends.length > 0 ? t('توجد اتجاهات مختلفة تمس هذا الملف. انظرها كاملة أسفله.', 'Des courants divergents touchent ce dossier ; ils sont exposés plus bas.') : t('لم نجد تضاربا في ما قرأناه يمس هذا الملف.', "Aucune divergence repérée dans ce qui a été lu.") },
  ];
  const played = axes.filter((a) => a.id !== 'admissibility' && a.range).map((a) => a.range as { low: number; high: number });
  const avg = { low: played.reduce((s, x) => s + x.low, 0) / played.length, high: played.reduce((s, x) => s + x.high, 0) / played.length };
  const at = (id: AxisId): { low: number; high: number } => axes.find((a) => a.id === id)?.range as { low: number; high: number };
  const mix = (core: number, mean: number): number => 0.65 * core + 0.35 * mean;

  const raw: Record<Goal, { low: number; high: number }> = {
    reject: { low: mix(Math.min(at('cause').low, at('procedure').low), avg.low), high: mix(Math.min(at('cause').high, at('procedure').high), avg.high) },
    limited: { low: mix(at('cause').low, avg.low), high: mix(at('cause').high, avg.high) },
    reduced: { low: 0, high: 0 },
  };
  const cap = (g: Goal, max: number): void => { raw[g] = { low: Math.min(raw[g].low, max - 8), high: Math.min(raw[g].high, max) }; };
  if (essential) cap('reject', 20); // art. 14 ter : procédure violée, licenciement abusif
  if (!cause) { cap('reject', 10); cap('limited', 15); }
  if (noCouncil) raw.limited.low *= 0.45; // la lecture B exclut toute limitation
  raw.reject = { low: Math.min(raw.reject.low, raw.limited.low), high: Math.min(raw.reject.high, raw.limited.high) };
  const criteria = Object.values(d.options.criteria ?? {});
  const lean = criteria.length > 0 ? (0.5 - criteria.reduce((a, b) => a + b, 0) / criteria.length) * 20 : 0;
  raw.reduced = {
    low: Math.max(raw.limited.low, 0.5 * raw.limited.low + 0.5 * avg.low + 5 + lean),
    high: Math.max(raw.limited.high, 0.5 * raw.limited.high + 0.5 * avg.high + 5 + lean),
  };
  if (barred) for (const g of ['reject', 'limited', 'reduced'] as const) raw[g] = { low: 80, high: 95 };

  const fixedTerm = ev.estimate.scenarios.some((s) => s.id === 'cdd');
  const goals = GOALS.map((g): GoalResult => {
    const r = raw[g.id];
    if (g.id === 'limited' && fixedTerm) {
      return { ...g, range: null, score: 0, meaning: t('لا ينطبق على العقد محدد المدة: الغرامة هي أجر المدة المتبقية (الفصل 24).', 'Sans objet pour un CDD : l’indemnité est le salaire restant à courir (art. 24).') };
    }
    return { ...g, range: band(r.low, r.high), score: (r.low + r.high) / 2 };
  });
  const width = Math.max(...goals.map((g) => (g.range ? g.range.high - g.range.low : 0)));
  const confidence = unset === 0 && doubts === 0 && width <= 20 ? 'high' : width <= 35 && doubts <= 1 ? 'medium' : 'low';
  return { state: 'ready', missing: [], errors: [], axes, goals, confidence, trends };
}

// ───────────────────────── Et si ? ─────────────────────────

interface Lever { id: string; label: Text2; when: (a: Answers) => boolean; holds: (a: Answers) => boolean; good: (a: Answers) => Answers; bad: (a: Answers) => Answers }
const disc = (a: Answers): boolean => a['motive'] === 'fault' || a['motive'] === 'abandonment';
const met = (a: Answers): boolean => disc(a) && a['councilHeld'] === true;
const flag = (id: string, label: Text2, when: Lever['when'] = met): Lever =>
  ({ id, label, when, holds: (a) => a[id] === true, good: () => ({ [id]: true }), bad: () => ({ [id]: false }) });
const councilPatch = (a: Answers): Answers => {
  const end = String(a['terminationDate']);
  return {
    councilHeld: true, hasCouncil: true, councilDate: addDays(end, -3), summonsSentDate: addDays(end, -20), summonsReceivedDate: addDays(end, -18), summonsRegistered: true,
    fileRequested: true, fileGiven: true, defenceAllowed: true, rapporteurNeutral: true, minutesSigned: true,
    ...(a['suspended'] === true ? { suspensionDate: addDays(end, -21), councilConvenedDate: addDays(end, -20) } : {}),
  };
};
const LEVERS: Lever[] = [
  flag('causeProven', t('دليل كاف على السبب', 'Preuve suffisante de la cause'), () => true),
  flag('graveFault', t('ثبوت فداحة الخطأ', 'Gravité de la faute établie'), (a) => a['motive'] !== 'economic'),
  { id: 'council', label: t('انعقاد مجلس التأديب بكل ضماناته', 'Conseil de discipline tenu avec ses garanties'), when: disc, holds: (a) => a['councilHeld'] === true, good: councilPatch, bad: () => ({ councilHeld: false, exemption: 'none' }) },
  { id: 'summonsDelay', label: t('استدعاء بلغ العامل في أجله', 'Convocation reçue dans le délai'), when: (a) => met(a) && typeof a['councilDate'] === 'string' && a['councilDate'] !== 'unknown', holds: () => false,
    good: (a) => ({ summonsReceivedDate: addDays(String(a['councilDate']), -15), summonsSentDate: addDays(String(a['councilDate']), -17) }), bad: (a) => ({ summonsReceivedDate: String(a['councilDate']) }) },
  flag('defenceAllowed', t('حق الدفاع والاستعانة', 'Défense et assistance')),
  { ...flag('fileGiven', t('تسليم الملف إلى العامل', 'Remise du dossier au salarié')), when: (a) => met(a) && a['fileRequested'] !== false },
  flag('minutesSigned', t('محضر مجلس ممضى', 'Procès-verbal signé')),
  flag('summonsRegistered', t('استدعاء مضمون الوصول', 'Convocation recommandée')),
  { id: 'explanations', label: t('استجواب كتابي ورد العامل', 'Questionnaire écrit et réponse'), when: disc, holds: (a) => a['explanationsGiven'] === true && a['explanationsWritten'] !== false,
    good: () => ({ explanationsGiven: true, explanationsWritten: true }), bad: () => ({ explanationsGiven: false }) },
  flag('resumeCallMade', t('تنبيه رسمي بالرجوع إلى العمل', 'Mise en demeure de reprendre'), (a) => a['motive'] === 'abandonment'),
  flag('economicOpinion', t('رأي لجنة مراقبة الطرد', 'Avis de la commission de contrôle'), (a) => a['motive'] === 'economic'),
  flag('inspectorOpinion', t('رأي المدير العام لتفقدية الشغل', "Avis du directeur général de l'inspection"), (a) => a['protectedRep'] === true),
  flag('decisionWritten', t('تبليغ القرار كتابيا', 'Décision notifiée par écrit'), disc),
  flag('reasonsStated', t('ذكر الأسباب في رسالة الطرد', 'Motifs indiqués dans la lettre'), () => true),
];

export interface Effect { id: string; label: Text2; kind: 'fact' | 'proof'; gain: number; range: { low: number; high: number }; risk: { min: bigint; max: bigint } | null }

/** Rejoue le dossier en changeant un seul élément. Le dossier d'origine n'est jamais modifié. */
export function whatIf(input: Draft, goal: Goal, today: string, book: RuleBook): { improve: Effect[]; protect: Effect[] } {
  const now = chancesOf(input, today, book);
  const improve: Effect[] = [], protect: Effect[] = [];
  const current = now.goals.find((g) => g.id === goal) as GoalResult;
  if (now.state === 'blocked' || !current.range) return { improve, protect };
  const { draft: d } = simulate(input, today);
  const risk = factsOf(d, today, book).risk;
  const replay = (id: string, label: Text2, kind: Effect['kind'], changed: Draft, good: boolean): void => {
    const next = chancesOf(changed, today, book).goals.find((g) => g.id === goal);
    if (!next?.range) return;
    const gain = Math.round(next.score - current.score);
    const after = factsOf(changed, today, book).risk;
    const sameRisk = after?.min === risk?.min && after?.max === risk?.max;
    if (gain === 0 && sameRisk) return;
    (good ? improve : protect).push({ id, label, kind, gain, range: next.range, risk: after });
  };
  const checks = factsOf(d, today, book).ev?.checks ?? [];
  for (const l of LEVERS) {
    if (!l.when(d.answers)) continue;
    const holds = l.id === 'summonsDelay' ? checks.some((c) => c.id === 'council.summons.delay' && c.status === 'ok') : l.holds(d.answers);
    const patch = holds ? l.bad(d.answers) : l.good(d.answers);
    replay(l.id, l.label, 'fact', { ...d, answers: { ...d.answers, ...patch } }, !holds);
  }
  for (const e of evidenceFor(d)) {
    const held = d.evidence?.[e.id] === 'have';
    replay(`proof-${e.id}`, e.label, 'proof', { ...d, evidence: { ...d.evidence, [e.id]: held ? 'missing' : 'have' } }, !held);
  }
  improve.sort((a, b) => b.gain - a.gain);
  protect.sort((a, b) => a.gain - b.gain);
  return { improve, protect };
}

// ───────────────────────── Arguments adverses ─────────────────────────

export interface Argument {
  id: string;
  /** Poids de l'argument contre l'employeur. */
  weight: 'strong' | 'medium' | 'weak';
  claim: Text2;
  reply: Text2;
  rules: string[];
  cases: string[];
  articles: string[];
}

export function opponentArguments(input: Draft, today: string, book: RuleBook): Argument[] {
  const { draft: d } = simulate(input, today);
  const { converted: { file: f }, ev } = factsOf(d, today, book);
  if (!f || !ev) return [];
  const out: Argument[] = [];
  const date = f.event.terminationDate ?? today;
  const status = (id: string): string | undefined => ev.checks.find((c) => c.id === id)?.status;
  const add = (id: string, weight: Argument['weight'], claim: Text2, reply: Text2, topics: string[], cases: string[] = [], articles: string[] = []): void => {
    const rules = topics.map((x) => resolveRule(book, x, f.agreement, date, f.decisions)?.id).filter((x) => x !== undefined);
    out.push({ id, weight, claim, reply, rules, cases, articles });
  };
  const { motive } = f.event;

  if (status('council.held') === 'breach') add('no-council', 'strong',
    t('لم أُعرض على مجلس التأديب: الطرد تعسفي مهما كان الخطأ.', "Je n'ai pas comparu devant le conseil de discipline : le licenciement est abusif quelle que soit la faute."),
    t('ابحث أولا عن استثناء ثابت (حكم بات أو تلبس). وإلا اطلب احتياطيا تطبيق الفقرة 2 من الفصل 23 مكرر (من شهر إلى 4 أشهر) بعد إثبات السبب. المسألة غير محسومة في ما قرأناه.', "Rechercher d'abord une exception établie (condamnation définitive, flagrant délit). À défaut, demander subsidiairement l'alinéa 2 de l'article 23 bis (1 à 4 mois) en prouvant la cause. Point non tranché dans ce qui a été lu."),
    ['council.required', 'damages.procedural', 'council.exemption'], ['52499', '19492']);
  if (effectiveCause(f) !== true && motive !== 'abandonment' && motive !== 'economic') add('no-cause', 'strong',
    t('السبب المذكور غير صحيح أو غير ثابت.', "Le motif invoqué est inexact ou n'est pas prouvé."),
    t('قدّم الوثائق والشهادات المحررة في وقتها، واطلب سماع الشهود أو بحثا. القاضي يقدّر من أدلة الطرفين.', "Produire les écrits et témoignages établis sur le moment, demander l'audition des témoins ou une enquête. Le juge apprécie les preuves des deux parties."),
    ['decision.reasons', 'damages.abusive'], [], ['A-14QQ']);
  if (effectiveCause(f) === true && motive === 'fault') add('disproportion', 'medium',
    t('حتى إن ثبت الخطأ، فالطرد عقوبة مبالغ فيها.', 'Même établie, la faute ne justifiait pas un licenciement.'),
    t('اربط الخطأ بأمثلة الفصل 14 رابعا، وبيّن الظروف: الضرر، التكرار، الإنذارات السابقة، مسؤوليات العامل.', "Rattacher la faute aux exemples de l'article 14 quater et montrer les circonstances : préjudice, répétition, avertissements, responsabilités."),
    ['decision.reasons'], ['1701'], ['A-14Q']);
  if (motive === 'abandonment' && f.procedure.resumeCallMade !== true) add('no-call', 'strong',
    t('لم أترك عملي: مُنعت من الدخول، ولم يصلني أي تنبيه.', "Je n'ai pas abandonné mon poste : on m'a refusé l'accès, sans aucune mise en demeure."),
    t('إن وُجد تنبيه فقدّم وصل بلوغه. وإلا استعمل سجل الحضور والشهادات، وتمسك احتياطيا بأن على المدعي إثبات الطرد. الاتجاهان منشوران في المكتبة.', "Si une mise en demeure existe, produire l'accusé de réception. Sinon, relevés de présence et témoignages, et subsidiairement la charge de la preuve sur le demandeur. Les deux courants figurent dans la bibliothèque."),
    ['abandonment.call'], ['44170', '2129', '63052', '27960']);
  if (motive === 'abandonment' && f.procedure.resumeCallMade === true) add('burden', 'medium',
    t('المؤجر هو من يثبت أنني غادرت من تلقاء نفسي.', "C'est à l'employeur de prouver mon départ volontaire."),
    t('قدّم التنبيه ووصل بلوغه وسجل الحضور، وذكّر بالاتجاه الذي يحمّل المدعي عبء إثبات الطرد.', 'Produire la mise en demeure, son accusé de réception et le relevé de présence ; rappeler le courant mettant la preuve à la charge du demandeur.'),
    ['abandonment.call'], ['2129', '63052', '27960']);
  if (motive === 'economic' && f.procedure.economicOpinion !== true) add('no-commission', 'strong',
    t('طُردت لأسباب اقتصادية دون رأي مسبق من لجنة مراقبة الطرد.', "Licencié pour motif économique sans avis préalable de la commission."),
    t('لا ينفع إلا إثبات القوة القاهرة أو اتفاق محرر بين الطرفين. وعبء القوة القاهرة على المؤجر.', "Seule la force majeure, à la charge de l'employeur, ou un accord écrit des parties peut être opposé."),
    ['economic.opinion'], ['13406'], ['A-21-11']);
  if (f.worker.protectedRep && f.procedure.inspectorOpinion !== true) add('no-inspector', 'strong',
    t('أنا ممثل للعمال ولم يُطلب رأي المدير العام لتفقدية الشغل.', "Représentant du personnel, mon dossier n'a pas été soumis au directeur général de l'inspection du travail."),
    t('الطرد دون هذا العرض تعسفي بنص الفصل 166. ابحث عن مراسلة سابقة وتاريخ تعهد التفقدية.', "Sans cette saisine, l'article 166 qualifie le licenciement d'abusif. Rechercher un courrier antérieur et la date de saisine."),
    ['protected.opinion'], [], ['A-167']);
  if (status('council.summons.delay') === 'breach' || status('council.defence') === 'breach' || status('council.file') === 'breach' || status('council.rapporteur') === 'breach') add('defence', 'strong',
    t('لم تُحترم حقوق دفاعي أمام المجلس: الأجل أو الملف أو المساعدة أو الحياد.', "Mes droits de la défense devant le conseil n'ont pas été respectés : délai, dossier, assistance ou neutralité."),
    t('أثبت التبليغ الفعلي والتسليم، وبيّن أن العامل حضر ودافع عن نفسه دون تحفظ. واطلب احتياطيا الحصر في 4 أشهر.', "Prouver la notification et la remise, montrer que le salarié a comparu et s'est défendu sans réserve ; subsidiairement, plafond de 4 mois."),
    ['council.summons', 'council.defence', 'damages.procedural'], ['13921', '16484']);
  if (f.procedure.reasonsStated === false) add('no-reasons', 'strong',
    t('رسالة الطرد لا تذكر الأسباب.', "La lettre de licenciement n'indique aucun motif."),
    t('بيّن أن العامل علم بالأسباب كتابيا قبل ذلك (استجواب، استدعاء، محضر). لم نجد قرارا مقروءا يقبل أسبابا أضيفت بعد الرسالة.', "Montrer que le salarié connaissait les griefs par écrit (questionnaire, convocation, procès-verbal). Aucun arrêt lu n'admet des motifs ajoutés après la lettre."),
    ['decision.reasons']);
  if (f.event.graveFault !== true && f.contract.type === 'CDI') add('dues', 'medium',
    t('لم أتقاضَ الإعلام المسبق ولا مكافأة نهاية الخدمة.', "Je n'ai reçu ni préavis ni gratification de fin de service."),
    t('مستحقان ما دام الخطأ الفادح غير ثابت، مستقلان عن الغرامة. تثبّت مما دُفع، واعرض تسوية ما هو ثابت.', "Dus tant que la faute grave n'est pas établie, indépendamment des dommages-intérêts. Vérifier les paiements et proposer de régler ce qui est certain."),
    ['notice.period', 'gratuity.amount']);
  if (d.answers['contractType'] === 'CDD' && f.contract.exceptional !== true) add('requalify', 'strong',
    t('عقدي غير محدد المدة بحكم القانون عدد 9 لسنة 2025.', 'Mon contrat est à durée indéterminée en vertu de la loi n° 2025-9.'),
    t('قدّم عقدا كتابيا ينص على المدة وعلى الحالة الاستثنائية وما يثبتها. دون ذلك احسب على أساس عقد غير محدد المدة.', 'Produire un contrat écrit mentionnant la durée et le cas légal, avec ses justificatifs. À défaut, raisonner comme pour un CDI.'),
    ['cdd.validity'], [], ['L25-62', 'L25-T6']);
  add('criminal', 'weak',
    t('النيابة حفظت الشكاية أو برّأتني المحكمة الجزائية.', 'La plainte a été classée ou j’ai été relaxé.'),
    t('الحفظ لا يمنع المؤاخذة التأديبية حسب القرار 52499. أما الحكم البات بالبراءة فأثره لم نجده في ما قرأناه.', "Le classement n'empêche pas l'action disciplinaire (arrêt 52499). L'effet d'une relaxe définitive n'a pas été trouvé dans ce qui a été lu."),
    [], ['52499']);
  const order = { strong: 0, medium: 1, weak: 2 };
  return out.filter((x) => x.id !== 'criminal' || motive === 'fault').sort((a, b) => order[a.weight] - order[b.weight]);
}

// ───────────────────────── Transaction ─────────────────────────

export interface SettlementView { offer: bigint; costs: bigint; min: bigint; max: bigint; verdict: 'below' | 'inside' | 'above' }

/** Compare une offre au coût de la poursuite : montants possibles plus frais. Aucune probabilité. */
export function compareSettlement(risk: { min: bigint; max: bigint } | null, offerText: string, costsText: string): SettlementView | null {
  if (!risk || !offerText) return null;
  try {
    const offer = parseMoney(offerText);
    const costs = costsText ? parseMoney(costsText) : 0n;
    const min = risk.min + costs, max = risk.max + costs;
    return { offer, costs, min, max, verdict: offer <= min ? 'below' : offer > max ? 'above' : 'inside' };
  } catch {
    return null;
  }
}
