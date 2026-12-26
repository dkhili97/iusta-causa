import { addDays, addMonths, diffDays, weekday } from './dates.ts';
import { numParam, resolveRule } from './rules.ts';
import type { CaseFile, Rule, RuleBook, Text2 } from './types.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });

export interface ClaimStatus {
  deadline: string;
  state: 'in-time' | 'late' | 'running' | 'expired';
  daysLeft: number;
  rule: Rule;
}

/** Forclusion de l'action. Le jour anniversaire est compté comme dernier jour utile. */
export function claimStatus(book: RuleBook, f: CaseFile, asOf: string): ClaimStatus | null {
  const { terminationDate, lawsuitDate } = f.event;
  if (!terminationDate) return null;
  const rule = resolveRule(book, 'claim.timebar', f.agreement, terminationDate, f.decisions);
  if (!rule) return null;
  const deadline = addMonths(terminationDate, 12 * numParam(rule, 'years'));
  const state = lawsuitDate ? (lawsuitDate <= deadline ? 'in-time' : 'late') : asOf <= deadline ? 'running' : 'expired';
  return { deadline, state, daysLeft: Math.max(0, diffDays(asOf, deadline)), rule };
}

export interface AppealDeadline {
  /** Date prudente à retenir. */
  deadline: string;
  /** Report au jour ouvrable suivant, à titre indicatif, si l'échéance tombe un jour de repos. */
  extended: string | null;
  rule: Rule;
}

export function appealDeadline(
  book: RuleBook,
  topic: 'appeal.delay' | 'cassation.delay',
  notifiedOn: string,
  holidays: readonly string[],
): AppealDeadline {
  const rule = resolveRule(book, topic, 'code', notifiedOn);
  if (!rule) throw new Error(`aucune règle pour ${topic}`);
  const deadline = addDays(notifiedOn, numParam(rule, 'days'));
  const off = (d: string): boolean => weekday(d) === 0 || weekday(d) === 6 || holidays.includes(d);
  let day = deadline;
  while (off(day)) day = addDays(day, 1);
  return { deadline, extended: day === deadline ? null : day, rule };
}

export interface PlanStep {
  id: string;
  title: Text2;
  document: Text2;
  earliest: string | null;
  latest: string | null;
  rule: Rule | null;
}
export interface Plan {
  steps: PlanStep[];
  conflicts: Text2[];
}

const earliestOf = (...d: (string | null)[]): string | null => d.filter((x) => x !== null).sort()[0] ?? null;

/** Plan daté avant licenciement. Une journée de sécurité est ajoutée au délai de convocation. */
export function buildPlan(book: RuleBook, f: CaseFile, asOf: string): Plan {
  const rule = (topic: string): Rule | null => resolveRule(book, topic, f.agreement, asOf, f.decisions);
  const steps: PlanStep[] = [];
  const conflicts: Text2[] = [];
  const add = (id: string, title: Text2, document: Text2, r: Rule | null, earliest: string | null = null, latest: string | null = null): void => {
    steps.push({ id, title, document, earliest, latest, rule: r });
  };
  const certificate = (): void =>
    add('certificate', t('تسليم شهادة العمل وتصفية الحساب', 'Certificat de travail et solde'), t('شهادة عمل، تصفية حساب', 'Certificat, solde de tout compte'), null);
  const decision = (r: Rule | null, earliest: string | null, latest: string | null): void =>
    add('decision', t('تبليغ القرار كتابيا مع ذكر الأسباب', 'Notifier la décision écrite et motivée'), t('رسالة طرد معللة', 'Lettre motivée'), r, earliest, latest);

  if (f.worker.protectedRep) {
    add('inspector', t('عرض الملف على المدير العام لتفقدية الشغل والمصالحة', "Saisir le directeur général de l'inspection du travail"), t('مراسلة تفقدية الشغل', "Lettre à l'inspection"), rule('protected.opinion'));
  }
  if (f.event.motive === 'economic') {
    add('commission', t('إعلام التفقدية ثم الصلح ثم رأي اللجنة', "Notifier l'inspection, conciliation, avis de la commission"), t('مطلب معلل بالمؤيدات', 'Demande motivée et pièces'), rule('economic.opinion'));
    decision(rule('decision.reasons'), null, null);
    certificate();
    return { steps, conflicts };
  }
  if (f.event.motive === 'other') {
    decision(rule('decision.reasons'), null, null);
    certificate();
    return { steps, conflicts };
  }

  const { suspensionDate: susp, councilConvenedDate: convened } = f.procedure;
  if (f.event.motive === 'abandonment') {
    add('resume-call', t('التنبيه بالرجوع إلى العمل', 'Mise en demeure de reprendre le travail'), t('تنبيه مضمون الوصول', 'Lettre recommandée'), rule('abandonment.call'), asOf);
  }
  add('explanations', t('استجواب العامل', 'Questionnaire au salarié'), t('استجواب كتابي ووصل تسليم', 'Questionnaire écrit et récépissé'), rule('explanations'), asOf);

  const summons = rule('council.summons');
  const opinion = rule('council.opinion');
  const convene = rule('council.convene');
  const prescription = rule('discipline.prescription');
  const councilLatest = susp && opinion ? addMonths(susp, numParam(opinion, 'months')) : null;

  if (convene && susp) {
    const latest = addDays(susp, numParam(convene, 'days'));
    add('convene', t('دعوة مجلس التأديب', 'Convoquer le conseil de discipline'), t('دعوة الأعضاء وتعيين مقرر', 'Convocation des membres, rapporteur'), convene, asOf, latest);
    if (!convened && latest < asOf) conflicts.push(t(`أجل دعوة المجلس انقضى في ${latest}.`, `Le délai de convocation du conseil a expiré le ${latest}.`));
  }
  if (summons) {
    const gap = numParam(summons, 'days') + 1;
    const councilEarliest = addDays(asOf, gap);
    const limit = f.event.factDate && prescription ? addMonths(f.event.factDate, numParam(prescription, 'months')) : null;
    const latest = earliestOf(limit, councilLatest && addDays(councilLatest, -gap));
    add('summons', t('استدعاء العامل', 'Convoquer le salarié'), t('استدعاء مضمون الوصول مع الإعلام بالبلوغ', 'Lettre recommandée avec accusé de réception'), summons, asOf, latest);
    add('council', t('انعقاد المجلس وتحرير المحضر', 'Séance du conseil et procès-verbal'), t('تقرير، محضر ممضى، رأي المجلس', 'Rapport, procès-verbal signé, avis'), rule('council.required'), councilEarliest, councilLatest);
    if (limit && limit < asOf) conflicts.push(t(`سقط التتبع التأديبي في ${limit}.`, `L'action disciplinaire est prescrite depuis le ${limit}.`));
    if (councilLatest && councilEarliest > councilLatest) {
      conflicts.push(t(
        `أول جلسة ممكنة ${councilEarliest}، وأجل رأي المجلس ${councilLatest}: لا يمكن احترام الأجلين معا.`,
        `Première séance possible le ${councilEarliest}, avis dû le ${councilLatest} : les deux délais sont incompatibles.`,
      ));
    }
    decision(rule('decision.written'), councilEarliest, councilLatest);
  } else {
    decision(rule('decision.reasons'), null, null);
  }
  certificate();
  return { steps, conflicts };
}
