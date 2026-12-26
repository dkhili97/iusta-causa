import { addDays, addMonths, diffDays } from './dates.ts';
import { numParam, resolveRule } from './rules.ts';
import type { CaseFile, CheckResult, CheckStatus, Rule, RuleBook, Text2, Tri } from './types.ts';

type Outcome = [CheckStatus, Text2];
const t = (ar: string, fr: string): Text2 => ({ ar, fr });

const NA: Outcome = ['na', t('لا ينطبق على هذا الملف.', 'Sans objet dans ce dossier.')];
const UNKNOWN: Outcome = ['unknown', t('معطى ناقص: يجب التثبت منه.', 'Information manquante : à vérifier.')];

function tri(v: Tri, ok: Text2, no: Text2): Outcome {
  if (v === undefined) return UNKNOWN;
  return v ? ['ok', ok] : ['breach', no];
}
const simple = (v: Tri): Outcome => tri(v, t('أُنجز.', 'Accompli.'), t('لم يُحترم.', 'Non respecté.'));

/** Compare une date d'acte à une date limite incluse. */
function byDeadline(act: string | undefined, limit: string, asOf: string): Outcome {
  if (act !== undefined) {
    return act <= limit
      ? ['ok', t(`تم في ${act}، والأجل ${limit}.`, `Fait le ${act}, échéance ${limit}.`)]
      : ['breach', t(`تم في ${act} بعد انقضاء الأجل في ${limit}.`, `Fait le ${act}, après l'échéance du ${limit}.`)];
  }
  return asOf > limit
    ? ['breach', t(`انقضى الأجل في ${limit} دون إنجاز.`, `Échéance du ${limit} dépassée sans exécution.`)]
    : ['unknown', t(`يجب إنجازه قبل ${limit} أو فيه.`, `À accomplir au plus tard le ${limit}.`)];
}

function summonsDelay(f: CaseFile, rule: Rule): Outcome {
  const { councilDate, summonsReceivedDate: received, summonsSentDate: sent } = f.procedure;
  const from = received ?? sent;
  if (!councilDate || !from) return UNKNOWN;
  const need = numParam(rule, 'days');
  const gap = diffDays(from, councilDate);
  const facts = (ar: string, fr: string): Text2 =>
    t(`بين ${from} و${councilDate}: الفارق بالأيام ${gap} والمطلوب ${need}. ${ar}`, `Du ${from} au ${councilDate} : ${gap} jours, requis ${need}. ${fr}`);
  if (gap < need) return ['breach', facts('الأجل غير محترم.', 'Délai non respecté.')];
  if (!received) return ['open', facts('الحساب من تاريخ الإرسال، ويلزم إثبات تاريخ التسلّم.', "Compté de l'envoi : la date de réception reste à prouver.")];
  if (gap === need) return ['open', facts('على الحد تماما، ولم يحسم النص هل يُحتسب يوم التسلّم.', "Juste à la limite ; le texte ne dit pas si le jour de réception compte.")];
  return ['ok', facts('الأجل محترم.', 'Délai respecté.')];
}

function councilBody(f: CaseFile, rule: Rule): Outcome {
  const { employees, hasCouncil } = f.establishment;
  if (hasCouncil) return ['ok', t('الهيكل موجود.', "L'organe existe.")];
  if (employees === undefined) return UNKNOWN;
  const min = numParam(rule, 'minEmployees');
  if (employees < min) {
    return ['open', t(
      employees >= 20 && rule.id === 'CT-160' ? `${employees} أجيرا: نائب العملة يقوم مقام اللجنة (الفصلان 163 و164). تثبّت من انتخابه ومن اجتماع محرر معه.` : `${employees} أجيرا، والهيكل وجوبي ابتداء من ${min}. لا حل صريح في النص المقروء: وثّق حق الدفاع وابحث عن هيكل بديل.`,
      employees >= 20 && rule.id === 'CT-160' ? `${employees} salariés : le délégué du personnel tient lieu de commission (art. 163 et 164). Vérifier son élection et une réunion écrite avec lui.` : `${employees} salariés, organe obligatoire dès ${min}. Pas de solution expresse dans le texte lu : documenter les droits de la défense et chercher un organe de substitution.`,
    )];
  }
  return tri(hasCouncil, t('الهيكل موجود.', "L'organe existe."), t(`الهيكل وجوبي ابتداء من ${min} أجيرا وهو غير موجود.`, `Organe obligatoire dès ${min} salariés, inexistant.`));
}

function notice(f: CaseFile, rule: Rule): Outcome {
  if (f.contract.type === 'CDD') return NA;
  const { graveFault, terminationDate, motive } = f.event;
  if (graveFault && motive !== 'economic') return ['na', t('لا إعلام مسبق عند الخطأ الفادح.', 'Pas de préavis en cas de faute grave.')];
  if (graveFault === undefined && motive !== 'economic') return UNKNOWN;
  const { noticeLetterDate: letter, noticeRegistered: registered } = f.procedure;
  if (!terminationDate) return UNKNOWN;
  if (!letter && f.procedure.noticeGiven !== false) return UNKNOWN;
  if (!letter) return ['breach', t('لا توجد رسالة إعلام.', 'Aucune lettre de préavis.')];
  const end = addMonths(letter, numParam(rule, 'months'));
  if (terminationDate < end) {
    return ['breach', t(`تنتهي مدة الإعلام في ${end} والإنهاء في ${terminationDate}.`, `Le préavis court jusqu'au ${end}, rupture le ${terminationDate}.`)];
  }
  return tri(registered, t('المدة والشكل محترمان.', 'Durée et forme respectées.'), t('الرسالة ليست مضمونة الوصول.', "La lettre n'est pas recommandée."));
}

function explanations(f: CaseFile, rule: Rule): Outcome {
  const { explanationsGiven: given, explanationsWritten: written } = f.procedure;
  if (given && rule.params['written'] === true) {
    return tri(written, t('استجواب كتابي.', 'Questionnaire écrit.'), t('الاستجواب الكتابي وجوبي في هذه الاتفاقية.', 'Cette convention impose un questionnaire écrit.'));
  }
  if (given && written === false) {
    return ['ok', t('قدّم العامل شروحه. الكتابة غير مفروضة لكنها أقوى في الإثبات.', "Le salarié s'est expliqué. L'écrit n'est pas imposé mais prouve mieux.")];
  }
  return simple(given);
}

function outcome(id: string, f: CaseFile, rule: Rule, asOf: string): Outcome {
  const p = f.procedure;
  if (id.startsWith('council.')) {
    if (p.councilExemption) {
      if (id !== 'council.held') return NA;
      return ['open', t(
        'استثناء ضيق: يجب إثبات شرطه بدقة (حكم بات أو تلبس ثابت).',
        'Exception étroite : sa condition doit être strictement établie (condamnation définitive ou flagrant délit).',
      )];
    }
    if (p.councilHeld === false && id !== 'council.held' && id !== 'council.body') return NA;
  }
  switch (id) {
    case 'explanations': return explanations(f, rule);
    case 'prescription':
      if (!f.event.factDate) return UNKNOWN;
      return byDeadline(
        p.summonsSentDate ?? p.summonsReceivedDate ?? p.councilDate,
        addMonths(f.event.factDate, numParam(rule, 'months')), asOf);
    case 'council.body': return councilBody(f, rule);
    case 'council.held':
      // L'avis précède la décision : un conseil réuni après coup ne répare rien.
      if (p.councilHeld && p.councilDate) {
        const decided = [p.decisionDate, f.event.terminationDate].filter((x) => x !== undefined).sort()[0];
        if (decided && p.councilDate > decided) {
          return ['breach', t(`انعقد المجلس في ${p.councilDate} بعد القرار أو الطرد في ${decided}.`, `Conseil réuni le ${p.councilDate}, après la décision ou la rupture du ${decided}.`)];
        }
      }
      return tri(p.councilHeld, t('انعقد المجلس.', 'Le conseil a siégé.'), t('لم يُعرض العامل على مجلس التأديب.', "Le salarié n'a pas comparu devant le conseil."));
    case 'council.convene': return p.suspensionDate ? byDeadline(p.councilConvenedDate, addDays(p.suspensionDate, numParam(rule, 'days')), asOf) : NA;
    case 'council.summons.delay': return summonsDelay(f, rule);
    case 'council.summons.form': return simple(p.summonsRegistered);
    case 'council.file': return p.fileRequested === false ? NA : simple(p.fileGiven);
    case 'council.defence': return simple(p.defenceAllowed);
    case 'council.rapporteur': return simple(p.rapporteurNeutral);
    case 'council.minutes': return simple(p.minutesSigned);
    case 'council.opinion': return p.suspensionDate ? byDeadline(p.councilDate, addMonths(p.suspensionDate, numParam(rule, 'months')), asOf) : NA;
    case 'suspension.max': return p.suspensionDate ? byDeadline(p.decisionDate ?? f.event.terminationDate, addMonths(p.suspensionDate, numParam(rule, 'months')), asOf) : NA;
    case 'abandonment.call': return simple(p.resumeCallMade);
    case 'protected.opinion':
      if (f.worker.protectedRep === undefined) return UNKNOWN;
      return f.worker.protectedRep ? simple(p.inspectorOpinion) : NA;
    case 'economic.opinion': return simple(p.economicOpinion);
    case 'decision.written': return simple(p.decisionWritten);
    case 'decision.reasons': return simple(p.reasonsStated);
    case 'notice.observed': return notice(f, rule);
    default: throw new Error(`contrôle inconnu : ${id}`);
  }
}

/** Compare ce qui a été fait à ce qui était requis. Un contrôle sans règle applicable n'apparaît pas. */
export function auditProcedure(book: RuleBook, f: CaseFile, asOf: string): CheckResult[] {
  const date = f.event.terminationDate ?? asOf;
  const out: CheckResult[] = [];
  for (const c of book.checks) {
    if (!c.motives.includes(f.event.motive)) continue;
    const rule = resolveRule(book, c.topic, f.agreement, date, f.decisions);
    if (!rule) continue;
    const [status, detail] = outcome(c.id, f, rule, asOf);
    out.push({ id: c.id, status, severity: c.severity, phase: c.phase, title: c.title, detail, fix: c.fix, rule });
  }
  return out;
}

/**
 * Cause retenue après application des textes : elle peut contredire la déclaration de l'utilisateur.
 * Sans avis de la commission, le motif économique est abusif ; sans mise en demeure, l'abandon n'est pas établi.
 */
export function effectiveCause(f: CaseFile): Tri {
  const { motive, causeProven } = f.event;
  const condition = motive === 'economic' ? f.procedure.economicOpinion : motive === 'abandonment' ? f.procedure.resumeCallMade : true;
  if (causeProven === false || condition === false) return false;
  return causeProven && condition ? true : undefined;
}

export interface Readiness {
  ready: boolean;
  blocking: CheckResult[];
  causeMissing: boolean;
}

/** Garde-fou avant licenciement : toute condition essentielle non établie bloque. */
export function readiness(book: RuleBook, f: CaseFile, asOf: string): Readiness {
  const blocking = auditProcedure(book, f, asOf).filter(
    (c) => c.phase === 'before' && c.severity === 'essential' && c.status !== 'ok' && c.status !== 'na',
  );
  const causeMissing = effectiveCause(f) !== true;
  return { ready: blocking.length === 0 && !causeMissing, blocking, causeMissing };
}

/** État global des procédures. Le préavis est exclu : il est réparé par sa propre indemnité. */
export function procedureState(checks: CheckResult[]): 'sound' | 'breach' | 'unknown' {
  const relevant = checks.filter((c) => c.id !== 'notice.observed' && c.severity !== 'formal');
  if (relevant.some((c) => c.status === 'breach')) return 'breach';
  return relevant.some((c) => c.status === 'unknown' || c.status === 'open') ? 'unknown' : 'sound';
}
