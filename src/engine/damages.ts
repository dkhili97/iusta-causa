import { auditProcedure, effectiveCause, procedureState } from './audit.ts';
import { addMonths, diffDays, fullMonths, isDate } from './dates.ts';
import { claimStatus } from './deadlines.ts';
import { formatMoney, maxOf, minOf, mulDiv, parseMoney } from './money.ts';
import { numParam, resolveRule, suggestPack } from './rules.ts';
import type { AmountItem, CaseFile, Estimate, Reading, Rule, RuleBook, Scenario, Text2, Totals, Variant } from './types.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });
const L = {
  damages: t('غرامة الطرد التعسفي', 'Dommages-intérêts'),
  procedural: t('غرامة خرق الإجراءات', 'Réparation du vice de procédure'),
  gratuity: t('مكافأة نهاية الخدمة', 'Gratification de fin de service'),
  notice: t('تعويض الإعلام المسبق', 'Indemnité de préavis'),
  remaining: t('أجر المدة المتبقية من العقد', 'Salaires de la période restante'),
};

/** Erreurs qui interdisent tout chiffrage. Mieux vaut s'abstenir que chiffrer sur une donnée douteuse. */
export function validateCase(book: RuleBook, f: CaseFile, asOf: string): Text2[] {
  const errors: Text2[] = [];
  const err = (ar: string, fr: string): void => void errors.push(t(ar, fr));
  if (!book.packs.get(f.agreement)?.selectable) err(`اتفاقية غير معروفة: ${f.agreement}`, `Convention inconnue : ${f.agreement}`);

  const dates: [string, unknown][] = [['asOf', asOf]];
  for (const part of [f.worker, f.contract, f.event, f.procedure]) {
    for (const [k, v] of Object.entries(part)) if (k.endsWith('Date') && v !== undefined) dates.push([k, v]);
  }
  let datesOk = true;
  for (const [k, v] of dates) {
    if (typeof v !== 'string' || !isDate(v)) {
      datesOk = false;
      err(`تاريخ غير صحيح (${k}): ${String(v)}`, `Date invalide (${k}) : ${String(v)}`);
    }
  }
  if (datesOk && f.worker.hireDate >= (f.event.terminationDate ?? asOf)) {
    err('تاريخ الانتداب يجب أن يسبق تاريخ الإنهاء.', "La date d'embauche doit précéder la rupture.");
  }
  if (f.contract.type === 'CDD' && !f.contract.endDate) err('أدخل تاريخ نهاية العقد محدد المدة.', 'Indiquez le terme du CDD.');
  if (f.contract.inTrial) {
    err('الإنهاء خلال فترة التجربة يخضع لنظام خاص غير مبرمج بعد: لا تقدير آلي.', "Rupture pendant l'essai : régime spécial non programmé, pas d'estimation automatique.");
  }

  const amounts = [
    ...f.wage.lastMonth.map((l) => l.amount),
    ...(f.otherClaims ?? []).map((l) => l.amount),
    ...[f.wage.average12, f.paid?.notice, f.paid?.gratuity].filter((x) => x !== undefined),
  ];
  let amountsOk = true;
  for (const a of amounts) {
    try {
      parseMoney(a);
    } catch {
      amountsOk = false;
      err(`مبلغ غير صحيح: «${a}». الصيغة المقبولة: 1000.500`, `Montant invalide : « ${a} ». Format attendu : 1000.500`);
    }
  }
  if (amountsOk && monthlyWage(f) === 0n) err('أدخل أجر الشهر الأخير.', 'Indiquez le salaire du dernier mois.');

  const { criteria = {}, weights = {} } = f.options ?? {};
  const badScore = Object.values(criteria).some((v) => !(v >= 0 && v <= 1));
  const badWeight = Object.values(weights).some((v) => !(v >= 0 && Number.isFinite(v)));
  if (badScore || badWeight) err('المعيار بين 0 و1، والوزن موجب.', 'Critère entre 0 et 1, poids positif.');
  return errors;
}

function monthlyWage(f: CaseFile): bigint {
  return f.wage.lastMonth.filter((l) => !l.expense).reduce((s, l) => s + parseMoney(l.amount), 0n);
}

/** Position dans la fourchette (en dix-millièmes) selon les critères de l'art. 23 bis ; milieu par défaut. */
function position(f: CaseFile): bigint {
  let sum = 0;
  let total = 0;
  for (const [k, score] of Object.entries(f.options?.criteria ?? {})) {
    const w = f.options?.weights?.[k as keyof NonNullable<CaseFile['options']>['weights']] ?? 1;
    sum += score * w;
    total += w;
  }
  return BigInt(Math.round((total > 0 ? sum / total : 0.5) * 10_000));
}

interface Ctx {
  book: RuleBook;
  f: CaseFile;
  end: string;
  wage: bigint;
  months: number;
}

const resolve = (c: Ctx, topic: string, pack = c.f.agreement): Rule | null => resolveRule(c.book, topic, pack, c.end, c.f.decisions);

interface Build {
  id: string;
  label: Text2;
  rules: Rule[];
  steps: Text2[];
  variants: Variant[];
  paid?: string | undefined;
  /** Droit discuté : la borne basse est zéro. */
  uncertain?: boolean;
  position?: bigint;
}

function makeItem(c: Ctx, b: Build): AmountItem {
  const paid = b.paid === undefined ? 0n : parseMoney(b.paid);
  const net = (x: bigint): bigint => (x > paid ? x - paid : 0n);
  const min = b.uncertain ? 0n : net(b.variants.map((v) => v.min).reduce(minOf));
  const max = net(b.variants.map((v) => v.max).reduce(maxOf));
  const steps = [...b.steps];
  if (b.uncertain) steps.push(t('الاستحقاق نفسه غير محسوم: الحد الأدنى صفر.', 'Le droit lui-même est discuté : borne basse à zéro.'));
  if (paid > 0n) steps.push(t(`طُرح المبلغ المدفوع: ${formatMoney(paid)} د.`, `Déduction du montant versé : ${formatMoney(paid)} D.`));
  return {
    id: b.id, label: b.label, rules: b.rules, steps, variants: b.variants, paid, min, max,
    likely: min + mulDiv(max - min, b.position ?? 5000n, 10_000n),
    pending: b.rules.filter((r) => r.status !== 'official' && c.f.decisions?.[r.id]?.decision !== 'accept').map((r) => r.id),
  };
}

/** Lectures possibles des années d'ancienneté, exprimées en mois. */
function yearReadings(c: Ctx): { label: Text2; months: bigint }[] {
  const complete = { label: t('سنوات كاملة فقط', 'Années entières seulement'), months: BigInt(c.months - (c.months % 12)) };
  const prorata = { label: t('كسور السنة بالنسبة', "Fractions d'année au prorata"), months: BigInt(c.months) };
  const choice = c.f.options?.yearFraction;
  if (choice === 'prorata') return [prorata];
  return choice === 'complete' || c.months % 12 === 0 ? [complete] : [complete, prorata];
}

function dayReadings(c: Ctx): { label: Text2; divisor: bigint }[] {
  const choice = c.f.options?.dayDivisor;
  return (choice ? [choice] : [30, 26]).map((n) => ({ label: t(`أجر اليوم = الأجر ÷ ${n}`, `Salaire journalier = salaire ÷ ${n}`), divisor: BigInt(n) }));
}

function damagesItem(c: Ctx, extra: Rule[] = []): AmountItem | null {
  const rule = resolve(c, 'damages.abusive');
  if (!rule) return null;
  const [lo, hi, capMonths] = ['minMonthsPerYear', 'maxMonthsPerYear', 'capMonths'].map((k) => BigInt(numParam(rule, k))) as [bigint, bigint, bigint];
  const cap = c.wage * capMonths;
  const w = formatMoney(c.wage);
  const steps = [t(`الأجر الشهري ${w} د، والأقدمية ${c.months} شهرا.`, `Salaire mensuel ${w} D, ancienneté ${c.months} mois.`)];
  const variants = yearReadings(c).map(({ label, months }) => {
    const raw = (n: bigint): bigint => mulDiv(c.wage, n * months, 12n);
    const v = { label, min: minOf(raw(lo), cap), max: minOf(raw(hi), cap) };
    steps.push(t(
      `${label.ar}: ${w} × ${lo} × ${months} ÷ 12 = ${formatMoney(raw(lo))} د، و${w} × ${hi} × ${months} ÷ 12 = ${formatMoney(raw(hi))} د.`,
      `${label.fr} : ${w} × ${lo} × ${months} ÷ 12 = ${formatMoney(raw(lo))} D ; ${w} × ${hi} × ${months} ÷ 12 = ${formatMoney(raw(hi))} D.`,
    ));
    return v;
  });
  const capped = variants.some((v) => v.max === cap);
  steps.push(t(`السقف ${capMonths} شهرا = ${formatMoney(cap)} د: ${capped ? 'طُبّق' : 'لم يُبلغ'}.`, `Plafond ${capMonths} mois = ${formatMoney(cap)} D : ${capped ? 'appliqué' : 'non atteint'}.`));
  return makeItem(c, { id: 'damages', label: L.damages, rules: [rule, ...extra], steps, variants, position: position(c.f) });
}

function proceduralItem(c: Ctx): AmountItem | null {
  const rule = resolve(c, 'damages.procedural');
  if (!rule) return null;
  const [lo, hi] = [BigInt(numParam(rule, 'minMonths')), BigInt(numParam(rule, 'maxMonths'))];
  const w = formatMoney(c.wage);
  return makeItem(c, {
    id: 'damages', label: L.procedural, rules: [rule],
    steps: [t(`${w} × ${lo} = ${formatMoney(c.wage * lo)} د، و${w} × ${hi} = ${formatMoney(c.wage * hi)} د.`, `${w} × ${lo} = ${formatMoney(c.wage * lo)} D ; ${w} × ${hi} = ${formatMoney(c.wage * hi)} D.`)],
    variants: [{ label: t('المجال القانوني', 'Fourchette légale'), min: c.wage * lo, max: c.wage * hi }],
    position: position(c.f),
  });
}

/** Montant d'une règle de gratification pour un couple (diviseur, lecture des années). */
function gratuityAmount(c: Ctx, rule: Rule, base: bigint, divisor: bigint, yearMonths: bigint): { amount: bigint; formula: string } {
  const cap = base * BigInt(numParam(rule, 'capMonths'));
  const b = formatMoney(base);
  let raw: bigint;
  let formula: string;
  if (rule.params['mode'] === 'perMonth') {
    const days = BigInt(numParam(rule, 'days')) * BigInt(c.months);
    raw = mulDiv(base, days, divisor);
    formula = `${b} × ${days} ÷ ${divisor}`;
  } else if (rule.params['mode'] === 'perYear') {
    const p = rule.params[c.f.worker.category] as { months?: number; days?: number };
    if (p.months !== undefined) {
      raw = mulDiv(base, BigInt(p.months) * yearMonths, 12n);
      formula = `${b} × ${p.months} × ${yearMonths} ÷ 12`;
    } else {
      raw = mulDiv(base, BigInt(p.days ?? 0) * yearMonths, 12n * divisor);
      formula = `${b} × ${p.days} × ${yearMonths} ÷ (12 × ${divisor})`;
    }
  } else throw new Error(`${rule.id} : mode de calcul inconnu`);
  return { amount: minOf(raw, cap), formula: `${formula} = ${formatMoney(raw)}${raw > cap ? ` → ${formatMoney(cap)}` : ''}` };
}

function gratuityItem(c: Ctx, uncertain: boolean): AmountItem | null {
  const own = resolve(c, 'gratuity.amount');
  if (!own) return null;
  const referred = own.params['mode'] === 'refer';
  const legal = resolve(c, 'gratuity.amount', referred ? String(own.params['to']) : 'code');
  const main = referred ? legal : own;
  if (!main) return null;

  const rules = new Set<Rule>(referred ? [own] : []);
  const baseRule = resolve(c, 'gratuity.base');
  let base = c.wage;
  if (baseRule?.params['atLeastAverage12']) {
    rules.add(baseRule);
    if (c.f.wage.average12 !== undefined) base = maxOf(base, parseMoney(c.f.wage.average12));
  }
  const candidates = legal && legal !== main ? [main, legal] : [main];
  const steps = [t(`الأساس ${formatMoney(base)} د، و${c.months} شهرا كاملا.`, `Assiette ${formatMoney(base)} D, ${c.months} mois entiers.`)];
  const variants: Variant[] = [];
  const years = main.params['mode'] === 'perYear' ? yearReadings(c) : [{ label: null, months: BigInt(c.months) }];
  for (const y of years) {
    for (const d of dayReadings(c)) {
      const results = candidates.map((rule) => ({ rule, ...gratuityAmount(c, rule, base, d.divisor, y.months) }));
      const best = results.reduce((a, b) => (b.amount > a.amount ? b : a));
      rules.add(best.rule);
      const label = y.label ? t(`${d.label.ar}، ${y.label.ar}`, `${d.label.fr}, ${y.label.fr}`) : d.label;
      const how = (lang: 'ar' | 'fr'): string => results.map((r) => `${r.rule.article[lang]}: ${r.formula}`).join(' | ');
      steps.push(t(`${label.ar}: ${how('ar')}. يُعتمد الأنفع للعامل.`, `${label.fr} : ${how('fr')}. Le plus favorable est retenu.`));
      variants.push({ label, min: best.amount, max: best.amount });
    }
  }
  return makeItem(c, { id: 'gratuity', label: L.gratuity, rules: [...rules], steps, variants, uncertain, paid: c.f.paid?.gratuity });
}

/** `undefined` : préavis entièrement respecté, rien n'est dû. */
function noticeItem(c: Ctx, uncertain: boolean): AmountItem | null | undefined {
  const indemnity = resolve(c, 'notice.indemnity');
  const period = resolve(c, 'notice.period');
  if (!indemnity || !period) return null;
  const letter = c.f.procedure.noticeLetterDate;
  const start = letter && letter < c.end ? letter : c.end;
  const total = diffDays(start, addMonths(start, numParam(period, 'months')));
  const missing = Math.max(0, total - diffDays(start, c.end));
  if (missing === 0) return undefined;
  const amount = mulDiv(c.wage * BigInt(numParam(period, 'months')), BigInt(missing), BigInt(total));
  return makeItem(c, {
    id: 'notice', label: L.notice, rules: [indemnity, period],
    steps: [t(
      `بقي ${missing} يوما من ${total}: ${formatMoney(c.wage)} × ${missing} ÷ ${total} = ${formatMoney(amount)} د.`,
      `Reste ${missing} jours sur ${total} : ${formatMoney(c.wage)} × ${missing} ÷ ${total} = ${formatMoney(amount)} D.`,
    )],
    variants: [{ label: t('المدة غير المحترمة', 'Durée non respectée'), min: amount, max: amount }],
    uncertain, paid: c.f.paid?.notice,
  });
}

function remainingItem(c: Ctx): AmountItem | null | undefined {
  const rule = resolve(c, 'cdd.remaining');
  if (!rule) return null;
  const end = c.f.contract.endDate as string;
  if (end <= c.end) return undefined;
  const months = fullMonths(c.end, end);
  const from = addMonths(c.end, months);
  const days = diffDays(from, end);
  const span = diffDays(from, addMonths(c.end, months + 1));
  const amount = c.wage * BigInt(months) + mulDiv(c.wage, BigInt(days), BigInt(span));
  return makeItem(c, {
    id: 'remaining', label: L.remaining, rules: [rule],
    steps: [t(
      `من ${c.end} إلى ${end}: ${months} شهرا و${days} يوما من ${span} = ${formatMoney(amount)} د.`,
      `Du ${c.end} au ${end} : ${months} mois et ${days} jours sur ${span} = ${formatMoney(amount)} D.`,
    )],
    variants: [{ label: t('المدة المتبقية', 'Période restante'), min: amount, max: amount }],
  });
}

const GRAVE = t('الخطأ الفادح الثابت يسقط هذا العنصر.', 'La faute grave établie exclut cet élément.');
const NO_RULE = t('لا توجد قاعدة مقبولة لحسابه: الحصيلة ناقصة.', 'Aucune règle acceptée pour le calculer : total incomplet.');

class Composer {
  private items: AmountItem[] = [];
  private excluded: Reading['excluded'] = [];
  private incomplete = false;
  private readonly c: Ctx;

  constructor(c: Ctx) {
    this.c = c;
    for (const [i, o] of (c.f.otherClaims ?? []).entries()) {
      const amount = parseMoney(o.amount);
      const label = t(o.label, o.label);
      this.items.push(makeItem(c, {
        id: `other-${i + 1}`, label, rules: [],
        steps: [t('مبلغ أدخله المستعمل.', "Montant saisi par l'utilisateur.")],
        variants: [{ label, min: amount, max: amount }],
      }));
    }
  }

  add(item: AmountItem | null | undefined, label: Text2, nothingDue: Text2 = t('لا شيء مستحق.', 'Rien n’est dû.')): this {
    if (item) this.items.push(item);
    else {
      if (item === null) this.incomplete = true;
      this.excluded.push({ label, reason: item === null ? NO_RULE : nothingDue });
    }
    return this;
  }

  /** Préavis et gratification, selon que la faute grave est établie, exclue ou incertaine. */
  severance(grave: boolean | undefined): this {
    if (grave) {
      this.excluded.push({ label: L.gratuity, reason: GRAVE }, { label: L.notice, reason: GRAVE });
      return this;
    }
    const uncertain = grave === undefined;
    return this
      .add(gratuityItem(this.c, uncertain), L.gratuity)
      .add(noticeItem(this.c, uncertain), L.notice, t('أجل الإعلام محترم.', 'Préavis respecté.'));
  }

  exclude(label: Text2, reason: Text2): this {
    this.excluded.push({ label, reason });
    return this;
  }

  done(id: string, title: Text2): Reading {
    const sum = (k: keyof Totals): bigint => this.items.reduce((s, i) => s + i[k], 0n);
    const indicative = { min: sum('min'), likely: sum('likely'), max: sum('max') };
    const pending = [...new Set(this.items.flatMap((i) => i.pending))];
    const final = pending.length === 0 && !this.incomplete ? indicative : null;
    return { id, title, items: this.items, excluded: this.excluded, indicative, final, pending };
  }
}

const NO_CUMUL = t('لا تُجمع غرامة خرق الإجراءات مع غرامة الطرد التعسفي: لكل واحدة شرط مختلف.', 'Les deux réparations ne se cumulent pas : leurs conditions diffèrent.');

function unproven(c: Ctx, id: string, title: Text2): Reading {
  return new Composer(c).add(damagesItem(c), L.damages).severance(false).exclude(L.procedural, NO_CUMUL).done(id, title);
}

function permanentScenarios(c: Ctx, state: ReturnType<typeof procedureState>): Scenario[] {
  const { motive } = c.f.event;
  const { councilHeld, councilExemption } = c.f.procedure;
  const economic = motive === 'economic';
  const grave = economic ? false : c.f.event.graveFault;
  const cause = effectiveCause(c.f);

  const breachReadings = [
    new Composer(c).add(proceduralItem(c), L.procedural).severance(grave).exclude(L.damages, NO_CUMUL)
      .done('procedural', t('قراءة أ: خرق إجرائي فقط', 'Lecture A : simple vice de procédure')),
  ];
  const omission = resolve(c, 'council.omission');
  const disciplinary = motive === 'fault' || motive === 'abandonment';
  if (disciplinary && councilHeld !== true && !councilExemption && omission && resolve(c, 'council.required')) {
    breachReadings.push(
      new Composer(c).add(damagesItem(c, [omission]), L.damages).severance(grave === false ? false : undefined).exclude(L.procedural, NO_CUMUL)
        .done('abusive', t('قراءة ب: غياب المجلس يجعل الطرد تعسفيا كاملا', "Lecture B : l'absence du conseil rend le licenciement pleinement abusif")),
    );
  }
  return [
    {
      id: 'sound', title: t('السبب ثابت والإجراءات سليمة', 'Cause établie, procédure régulière'),
      match: cause === false || state === 'breach' ? 'no' : cause && state === 'sound' ? 'yes' : 'possible',
      readings: [new Composer(c).severance(grave).done('sound', t('لا غرامة', 'Pas de dommages-intérêts'))],
    },
    {
      id: 'breach', title: t('السبب ثابت والإجراءات مخروقة', 'Cause établie, procédure violée'),
      match: cause === false || state === 'sound' ? 'no' : cause && state === 'breach' ? 'yes' : 'possible',
      readings: breachReadings,
    },
    {
      id: 'unproven', title: t('السبب غير ثابت', 'Cause non établie'),
      match: cause === false ? 'yes' : cause ? 'no' : 'possible',
      readings: [unproven(c, 'unproven', t('طرد تعسفي', 'Licenciement abusif'))],
    },
  ];
}

function fixedTermScenarios(c: Ctx): Scenario[] {
  const { graveFault } = c.f.event;
  const causeProven = effectiveCause(c.f);
  const justified = causeProven === false || graveFault === false ? false : causeProven && graveFault ? true : undefined;
  return [
    {
      id: 'cdd-justified', title: t('قطع العقد محدد المدة لخطأ فادح ثابت', 'CDD rompu pour faute grave établie'),
      match: justified ? 'yes' : justified === false ? 'no' : 'possible',
      readings: [new Composer(c).exclude(L.remaining, GRAVE).done('justified', t('لا أجر عن المدة المتبقية', 'Pas de salaires pour la période restante'))],
    },
    {
      id: 'cdd', title: t('قطع العقد محدد المدة دون موجب', 'Rupture injustifiée du CDD'),
      match: justified ? 'no' : justified === false ? 'yes' : 'possible',
      readings: [
        new Composer(c).add(remainingItem(c), L.remaining, t('انتهى أجل العقد.', 'Le contrat était échu.')).done('remaining', t('العقد محدد المدة فعلا', 'Le contrat est bien un CDD')),
        unproven(c, 'requalified', t('إعادة تكييف العقد إلى غير محدد المدة', 'Requalification en CDI')),
      ],
    },
  ];
}

function buildAlerts(book: RuleBook, f: CaseFile, asOf: string, state: string): Text2[] {
  const alerts: Text2[] = [];
  const claim = claimStatus(book, f, asOf);
  if (claim?.state === 'late') alerts.push(t(`رُفعت الدعوى بعد انقضاء أجل السنة في ${claim.deadline}: أثر سقوط الحق قبل كل نقاش في الأصل.`, `Action introduite après le délai d'un an expiré le ${claim.deadline} : soulever la forclusion avant tout débat au fond.`));
  if (claim?.state === 'expired') alerts.push(t(`انقضى أجل السنة للقيام في ${claim.deadline}.`, `Le délai d'un an pour agir a expiré le ${claim.deadline}.`));
  if (claim?.state === 'running') alerts.push(t(`يمكن للعامل القيام إلى غاية ${claim.deadline} (بقي ${claim.daysLeft} يوما).`, `Le salarié peut agir jusqu'au ${claim.deadline} (${claim.daysLeft} jours).`));
  if (!f.event.terminationDate) alerts.push(t(`لم يحصل الطرد: حُسب التقدير كأنه وقع في ${asOf}.`, `Licenciement non prononcé : estimation simulée au ${asOf}.`));
  if (f.event.motive === 'abandonment' && f.procedure.resumeCallMade === false) {
    alerts.push(t('دون تنبيه بالرجوع إلى العمل لا يثبت ترك المركز: يُعامل السبب كغير ثابت.', "Sans mise en demeure de reprendre, l'abandon de poste n'est pas établi : la cause est traitée comme non prouvée."));
  }
  if (f.event.motive === 'economic' && f.procedure.economicOpinion === false) {
    alerts.push(t('الطرد الاقتصادي دون رأي اللجنة المسبق يُعد تعسفيا، ما عدا القوة القاهرة أو الاتفاق.', "Sans avis préalable de la commission, le licenciement économique est abusif, sauf force majeure ou accord."));
  }
  const { warning } = suggestPack(book, f.establishment, f.agreement);
  if (warning) alerts.push(warning);
  if (f.worker.protectedRep) alerts.push(t('ممثل للعمال: قد يضاف نظام خاص لم يُبرمج مقداره.', "Représentant du personnel : un régime spécial, non chiffré ici, peut s'ajouter."));
  if (f.wage.average12 === undefined && resolveRule(book, 'gratuity.base', f.agreement, f.event.terminationDate ?? asOf, f.decisions)) {
    alerts.push(t('أدخل معدل أجور 12 شهرا: قد يرفع مكافأة نهاية الخدمة.', 'Indiquez la moyenne des 12 mois : elle peut relever la gratification.'));
  }
  if (f.contract.type === 'CDD') {
    alerts.push(t('تثبّت من شروط العقد محدد المدة بعد قانون 2025: قد يعاد تكييفه.', 'Vérifiez les conditions du CDD depuis la loi de 2025 : requalification possible.'));
    if (state === 'breach') alerts.push(t('أثر خرق الإجراءات التأديبية في العقد محدد المدة غير محسوم في النصوص المقروءة.', "L'effet du vice de procédure sur un CDD n'est pas tranché par les textes lus."));
  }
  return alerts;
}

/** Chiffre tous les scénarios. Les scénarios contraires aux faits restent visibles, marqués « no ». */
export function estimate(book: RuleBook, f: CaseFile, asOf: string): Estimate {
  const errors = validateCase(book, f, asOf);
  if (errors.length > 0) return { ok: false, errors, alerts: [], seniorityMonths: 0, monthlyWage: 0n, scenarios: [] };
  const end = f.event.terminationDate ?? asOf;
  const c: Ctx = { book, f, end, wage: monthlyWage(f), months: fullMonths(f.worker.hireDate, end) };
  const state = procedureState(auditProcedure(book, f, asOf));
  return {
    ok: true, errors, alerts: buildAlerts(book, f, asOf, state), seniorityMonths: c.months, monthlyWage: c.wage,
    scenarios: f.contract.type === 'CDD' ? fixedTermScenarios(c) : permanentScenarios(c, state),
  };
}
