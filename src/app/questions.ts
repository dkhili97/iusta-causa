/** Questionnaire de constitution du dossier, décrit en données : chaque question dit pourquoi elle est posée. */
import { isDate } from '../engine/dates.ts';
import { parseMoney } from '../engine/money.ts';
import type { CaseFile, Decision, Motive, Text2, Tri, WageLine } from '../engine/types.ts';

export type Answer = string | boolean | WageLine[];
export type Answers = Record<string, Answer>;
/** Réponse explicite « je ne sais pas » : elle devient une lacune signalée. */
export const UNKNOWN = 'unknown';

export interface Task { id: string; text: string; due?: string; done: boolean }

export type Proof = 'have' | 'weak' | 'missing';
export type CourtStage = 'conciliation' | 'first' | 'appeal' | 'cassation';
export interface Hearing { id: string; date: string; time?: string; stage: CourtStage; court?: string; note?: string; result?: string }
export type Verdict = 'rejected' | 'limited' | 'abusive' | 'settled' | 'other';
export interface Ruling {
  id: string;
  stage: 'first' | 'appeal' | 'cassation';
  date: string;
  /** Fait courir le délai de recours. */
  notifiedOn?: string;
  verdict: Verdict;
  amount?: string;
  /** Recours formé, ou décision de ne pas en former : l'échéance disparaît de l'agenda. */
  settled?: boolean;
  /** Estimation au moment de l'enregistrement, pour comparer après coup. */
  estimate?: { min: string; max: string; goal?: { low: number; high: number } };
}
export interface SavedDoc {
  id: string;
  template: string;
  lang: 'ar' | 'fr';
  values: Record<string, string>;
  /** Texte remanié par l'utilisateur, avec ses {repères}. */
  text?: string;
  createdAt: string;
  exports?: { on: string; format: 'docx' | 'pdf' | 'share'; draft: boolean }[];
}

export type SanctionKind = 'verbal' | 'warning' | 'blame' | 'short' | 'long' | 'demotion';
/** Sanction déjà prononcée contre le salarié, pour la faute du dossier ou pour une faute antérieure. */
export interface Sanction { id: string; kind: SanctionKind; factDate?: string; date: string; facts?: string }

export interface Draft {
  id: string;
  title: string;
  agreement: string;
  answers: Answers;
  decisions: Record<string, Decision>;
  options: NonNullable<CaseFile['options']>;
  createdAt: string;
  updatedAt: string;
  /** Propriétés définies par l'utilisateur, par identifiant. */
  props?: Record<string, string | number | boolean | string[]>;
  notes?: string;
  tasks?: Task[];
  evidence?: Record<string, Proof>;
  settlement?: { offer?: string; costs?: string };
  hearings?: Hearing[];
  rulings?: Ruling[];
  sanctions?: Sanction[];
  /** Noms et adresses repris dans les documents. */
  identity?: Record<string, string>;
  documents?: SavedDoc[];
  /** Exemple fictif : ignoré par le registre des erreurs et suggestions. */
  sample?: boolean;
}

export type SectionId = 'situation' | 'establishment' | 'worker' | 'contract' | 'wage' | 'event' | 'procedure';

export interface Question {
  id: string;
  section: SectionId;
  kind: 'tri' | 'choice' | 'date' | 'int' | 'money' | 'wages';
  label: Text2;
  why: Text2;
  /** Entrée du glossaire dont l'équivalent est affiché à côté de la question. */
  term?: string;
  options?: { value: string; label: Text2; term?: string }[];
  required?: boolean;
  when?: (a: Answers) => boolean;
}

const t = (ar: string, fr: string): Text2 => ({ ar, fr });

export const SECTIONS: { id: SectionId; title: Text2 }[] = [
  { id: 'situation', title: t('الوضعية', 'Situation') },
  { id: 'establishment', title: t('المؤسسة', 'Établissement') },
  { id: 'worker', title: t('العامل', 'Salarié') },
  { id: 'contract', title: t('العقد', 'Contrat') },
  { id: 'wage', title: t('الأجر', 'Salaire') },
  { id: 'event', title: t('الواقعة', 'Faits') },
  { id: 'procedure', title: t('الإجراءات', 'Procédure') },
];

const after = (a: Answers): boolean => a['stage'] === 'after';
/** Depuis la loi de 2025, un CDD hors des cas admis est un CDI : le préavis redevient pertinent. */
const indefinite = (a: Answers): boolean => a['contractType'] !== 'CDD' || a['cddException'] === false;
const disciplinary = (a: Answers): boolean => a['motive'] === 'fault' || a['motive'] === 'abandonment';
/** Les détails du conseil n'ont de sens que s'il a siégé, pourrait avoir siégé ou reste à réunir. */
const council = (a: Answers): boolean => disciplinary(a) && (a['councilHeld'] !== false || !after(a));

export const QUESTIONS: Question[] = [
  { id: 'stage', section: 'situation', kind: 'choice', required: true,
    label: t('هل حصل الطرد؟', 'Le licenciement a-t-il eu lieu ?'),
    why: t('قبل الطرد نضبط ما يجب فعله وآجاله. بعده نفحص ما وقع ونقدّر الخطر.', "Avant, on planifie les étapes et délais. Après, on contrôle ce qui a été fait et on chiffre le risque."),
    options: [{ value: 'before', label: t('لا، لم يحصل بعد', 'Non, pas encore') }, { value: 'after', label: t('نعم، حصل', 'Oui') }] },
  { id: 'motive', section: 'situation', kind: 'choice', required: true,
    label: t('ما سبب الإنهاء؟', 'Quel est le motif ?'),
    why: t('لكل سبب إجراءات مختلفة.', 'Chaque motif a sa propre procédure.'),
    options: [
      { value: 'fault', label: t('خطأ منسوب إلى العامل', 'Faute reprochée au salarié') },
      { value: 'abandonment', label: t('ترك المركز', 'Abandon de poste'), term: 'abandonment' },
      { value: 'economic', label: t('سبب اقتصادي أو فني', 'Motif économique ou technologique'), term: 'economic' },
      { value: 'other', label: t('سبب آخر', 'Autre motif') },
    ] },

  { id: 'activity', section: 'establishment', kind: 'choice', required: true,
    label: t('ما نشاط الوحدة التي يعمل بها؟', "Quelle est l'activité de l'unité où il travaille ?"),
    why: t('الاتفاقية تُحدَّد حسب نشاط الوحدة، لا حسب المجموعة كلها.', "La convention dépend de l'activité de l'unité, pas de celle du groupe."),
    options: [
      { value: 'processing', label: t('ذبح أو تحويل صناعي', 'Abattage ou transformation industrielle') },
      { value: 'raising', label: t('تربية الدواجن', 'Élevage avicole') },
      { value: 'wholesale', label: t('بيع بالجملة أو نصف الجملة', 'Commerce de gros ou demi-gros') },
      { value: 'retail', label: t('بيع بالتفصيل', 'Commerce de détail') },
      { value: 'other', label: t('نشاط آخر غير فلاحي', 'Autre activité non agricole') },
    ] },
  { id: 'employees', section: 'establishment', kind: 'int',
    label: t('كم عدد الأجراء القارين بالمؤسسة؟', "Quel est l'effectif permanent ?"),
    why: t('العدد يحدد وجوب اللجنة، وانطباق اتفاقية التجارة على التفصيل.', "L'effectif détermine l'obligation de commission et l'application de la convention du commerce au détail.") },
  { id: 'hasCouncil', section: 'establishment', kind: 'tri', term: 'commission', when: disciplinary,
    label: t('هل توجد لجنة متناصفة قائمة؟', 'Une commission paritaire est-elle en place ?'),
    why: t('هي التي تنعقد كمجلس تأديب.', "C'est elle qui siège en conseil de discipline.") },

  { id: 'hireDate', section: 'worker', kind: 'date', required: true,
    label: t('تاريخ الانتداب', "Date d'embauche"),
    why: t('منه تُحسب الأقدمية، وعليها تُبنى المبالغ.', "L'ancienneté en découle, et les montants avec elle.") },
  { id: 'category', section: 'worker', kind: 'choice', required: true,
    label: t('ما صنف الأجير؟', 'Quelle est sa catégorie ?'),
    why: t('اتفاقية التجارة تمنح الإداري شهرا عن كل سنة، والعامل 15 يوما.', "Le commerce accorde un mois par an à l'administratif, 15 jours à l'ouvrier."),
    options: [{ value: 'worker', label: t('عامل', 'Ouvrier') }, { value: 'admin', label: t('عون إداري', 'Agent administratif') }] },
  { id: 'protectedRep', section: 'worker', kind: 'tri', term: 'representative',
    label: t('هل هو ممثل للعمال أو نقابي؟', 'Est-il représentant du personnel ou syndical ?'),
    why: t('طرده يستوجب رأيا مسبقا من المدير العام لتفقدية الشغل والمصالحة.', "Son licenciement exige l'avis préalable du directeur général de l'inspection du travail.") },
  { id: 'absence', section: 'worker', kind: 'choice',
    label: t('هل هو في مرض أو حمل أو ولادة؟', 'Est-il en maladie, ou en congé lié à une grossesse ou une naissance ?'),
    why: t('المرض يوقف العقد ولا ينهيه، والولادة لا تكون سببا للطرد (الفصل 20 م.ش.).', "La maladie suspend le contrat et la maternité ne peut motiver la rupture (art. 20 C. trav.)."),
    options: [{ value: 'none', label: t('لا', 'Non') }, { value: 'sickness', label: t('مرض', 'Maladie') }, { value: 'maternity', label: t('حمل أو ولادة', 'Grossesse ou naissance') }] },

  { id: 'contractType', section: 'contract', kind: 'choice', required: true,
    label: t('ما نوع العقد؟', 'Quel est le type de contrat ?'),
    why: t('طريقة التعويض مختلفة تماما بين النوعين.', "L'indemnisation diffère entièrement entre les deux."),
    options: [{ value: 'CDI', label: t('غير محدد المدة', 'Durée indéterminée'), term: 'cdi' }, { value: 'CDD', label: t('محدد المدة', 'Durée déterminée'), term: 'cdd' }] },
  { id: 'endDate', section: 'contract', kind: 'date', required: true, when: (a) => a['contractType'] === 'CDD',
    label: t('تاريخ نهاية العقد', 'Terme du contrat'),
    why: t('عند القطع المبكر يُحسب أجر المدة المتبقية.', 'En cas de rupture anticipée, les salaires restants sont dus.') },
  { id: 'cddException', section: 'contract', kind: 'tri', when: (a) => a['contractType'] === 'CDD',
    label: t('هل يدخل العقد في حالة استثنائية يسمح بها القانون؟', 'Le contrat relève-t-il d’un cas admis par la loi ?'),
    why: t('زيادة غير عادية في العمل، تعويض قار متغيب، عمل موسمي أو نشاط مماثل. خارجها يصير العقد غير محدد المدة منذ قانون 2025.', 'Surcroît inhabituel, remplacement d’un permanent, travail saisonnier ou assimilé. Hors de ces cas, la loi de 2025 en fait un CDI.') },
  { id: 'cddWritten', section: 'contract', kind: 'tri', when: (a) => a['contractType'] === 'CDD',
    label: t('هل العقد كتابي وينص على المدة وعلى الحالة الاستثنائية؟', 'Le contrat est-il écrit, avec sa durée et le cas invoqué ?'),
    why: t('دون ذلك يعتبره الفصل 6-4 الجديد غير محدد المدة.', 'À défaut, le nouvel article 6-4 le répute à durée indéterminée.') },
  { id: 'inTrial', section: 'contract', kind: 'tri', term: 'trial',
    label: t('هل وقع الإنهاء خلال فترة التجربة؟', "La rupture intervient-elle pendant l'essai ?"),
    why: t('لها نظام خاص غير مبرمج بعد، فيمتنع المحرك عن التقدير.', "Régime spécial non encore programmé : aucun chiffrage n'est donné.") },

  { id: 'wages', section: 'wage', kind: 'wages', required: true,
    label: t('عناصر أجر آخر شهر', 'Éléments du salaire du dernier mois'),
    why: t('المنح والامتيازات تدخل في الأساس، واسترجاع المصاريف لا يدخل.', "Primes et avantages entrent dans l'assiette, pas les remboursements de frais.") },
  { id: 'average12', section: 'wage', kind: 'money',
    label: t('معدل أجور 12 شهرا السابقة', 'Moyenne des 12 mois précédents'),
    why: t('مكافأة نهاية الخدمة لا تُحسب على أقل منه في الإطارية والتجارة.', "Plancher de l'assiette de la gratification (cadre et commerce).") },
  { id: 'paidNotice', section: 'wage', kind: 'money', when: after, term: 'notice',
    label: t('مبلغ دُفع بعنوان الإعلام المسبق', 'Montant versé au titre du préavis'),
    why: t('يُطرح مما بقي مستحقا.', 'Il est déduit du solde dû.') },
  { id: 'paidGratuity', section: 'wage', kind: 'money', when: after, term: 'gratuity',
    label: t('مبلغ دُفع بعنوان مكافأة نهاية الخدمة', 'Montant versé au titre de la gratification'),
    why: t('يُطرح مما بقي مستحقا.', 'Il est déduit du solde dû.') },

  { id: 'terminationDate', section: 'event', kind: 'date', required: true, when: after, term: 'dismissal',
    label: t('تاريخ الطرد', 'Date du licenciement'),
    why: t('منه يبدأ أجل السنة لرفع الدعوى.', "Point de départ du délai d'un an pour agir.") },
  { id: 'factDate', section: 'event', kind: 'date', when: disciplinary,
    label: t('تاريخ الخطأ أو الغياب', "Date de la faute ou de l'absence"),
    why: t('في القطاع الفلاحي يسقط التتبع بعد شهرين.', "En agriculture, l'action disciplinaire se prescrit par deux mois.") },
  { id: 'faultKind', section: 'event', kind: 'choice', when: (a) => a['motive'] === 'fault',
    label: t('ما نوع الخطأ؟', 'De quel type de faute s’agit-il ?'),
    why: t('هذه أمثلة الفصل 14 رابعا م.ش. القائمة غير حصرية، والفداحة تُقدّر حسب الظروف.', "Exemples de l'article 14 quater C. trav. : la liste n'est pas limitative et la gravité dépend des circonstances."),
    options: [
      { value: 'damage', label: t('عرقلة أو إضرار متعمد', 'Entrave ou dommage volontaire') }, { value: 'output', label: t('تخفيض متعمد في الإنتاج', 'Baisse volontaire de rendement') },
      { value: 'safety', label: t('خرق قواعد الصحة والسلامة', 'Manquement à l’hygiène ou la sécurité') }, { value: 'orders', label: t('رفض أوامر دون مبرر', "Refus injustifié d'ordres") },
      { value: 'benefits', label: t('منافع غير شرعية', 'Avantages illicites') }, { value: 'theft', label: t('سرقة أو استعمال ما اؤتمن عليه', 'Vol ou usage de biens confiés') },
      { value: 'alcohol', label: t('سكر أثناء العمل', 'Ivresse au travail') }, { value: 'absent', label: t('غياب دون ترخيص', 'Absence non autorisée') },
      { value: 'violence', label: t('عنف أو تهديد', 'Violences ou menaces') }, { value: 'secret', label: t('إفشاء سر مهني', 'Divulgation d’un secret') },
      { value: 'danger', label: t('رفض المساعدة عند الخطر', 'Refus d’aide en cas de péril') }, { value: 'other', label: t('خطأ آخر', 'Autre faute') },
    ] },
  { id: 'causeProven', section: 'event', kind: 'tri', term: 'realCause',
    label: t('هل لديك أدلة تثبت السبب؟', 'Disposez-vous de preuves du motif ?'),
    why: t('وثيقة أو شهادة أو معاينة. القاضي يقدّر من أدلة الطرفين.', 'Écrit, témoignage ou constat : le juge apprécie les preuves des deux parties.') },
  { id: 'graveFault', section: 'event', kind: 'tri', term: 'graveFault', when: (a) => disciplinary(a) || a['motive'] === 'other',
    label: t('هل الخطأ فادح؟', 'La faute est-elle grave ?'),
    why: t('الخطأ الفادح يُسقط الإعلام المسبق والمكافأة.', 'La faute grave exclut préavis et gratification.') },
  { id: 'response', section: 'event', kind: 'choice', when: (a) => a['motive'] === 'fault' && !after(a),
    label: t('ما الرد الذي تراه مناسبا؟', 'Quelle suite envisagez-vous ?'),
    why: t('الدرجة الأولى دون مجلس تأديب. الدرجة الثانية، ومنها الطرد، لا تُتخذ إلا بعد رأيه.', "Le 1er degré se passe du conseil de discipline ; le 2e degré, dont le licenciement, exige son avis."),
    options: [
      { value: 'none', label: t('حفظ الملف', 'Classer sans suite') }, { value: 'first', label: t('عقوبة درجة أولى', 'Sanction du 1er degré') },
      { value: 'second', label: t('عقوبة درجة ثانية دون طرد', 'Sanction du 2e degré, sans licenciement') }, { value: 'dismissal', label: t('الطرد', 'Licenciement') },
    ] },
  { id: 'lawsuitFiled', section: 'event', kind: 'tri', when: after,
    label: t('هل رُفعت قضية؟', 'Une action a-t-elle été introduite ?'),
    why: t('للتثبت من احترام أجل السنة.', "Pour vérifier le délai d'un an.") },
  { id: 'lawsuitDate', section: 'event', kind: 'date', when: (a) => after(a) && a['lawsuitFiled'] === true,
    label: t('تاريخ رفع القضية', "Date d'introduction de l'action"),
    why: t('إن تجاوز السنة سقط الحق.', "Au-delà d'un an, le droit est perdu.") },

  { id: 'resumeCallMade', section: 'procedure', kind: 'tri', term: 'resumeCall', when: (a) => a['motive'] === 'abandonment',
    label: t('هل وُجه إليه تنبيه رسمي بالرجوع؟', 'A-t-il été mis en demeure de reprendre ?'),
    why: t('دونه لا يثبت ترك المركز.', "Sans elle, l'abandon n'est pas établi.") },
  { id: 'economicOpinion', section: 'procedure', kind: 'tri', when: (a) => a['motive'] === 'economic',
    label: t('هل صدر رأي لجنة مراقبة الطرد؟', "L'avis de la commission de contrôle a-t-il été rendu ?"),
    why: t('الطرد الاقتصادي دون رأي مسبق تعسفي.', 'Sans avis préalable, le licenciement est abusif.') },
  { id: 'inspectorOpinion', section: 'procedure', kind: 'tri', term: 'inspector', when: (a) => a['protectedRep'] === true,
    label: t('هل أبدت تفقدية الشغل (المدير العام) رأيها؟', "Le directeur général de l'inspection du travail a-t-il rendu son avis ?"),
    why: t('وجوبي قبل طرد ممثل العمال.', "Obligatoire avant le licenciement d'un représentant.") },
  { id: 'explanationsGiven', section: 'procedure', kind: 'tri', when: disciplinary,
    label: t('هل مُكّن العامل من تقديم شروحه؟', "Le salarié a-t-il pu s'expliquer ?"),
    why: t('حق الرد سابق لكل عقوبة.', 'Le droit de réponse précède toute sanction.') },
  { id: 'explanationsWritten', section: 'procedure', kind: 'tri', term: 'questionnaire', when: (a) => disciplinary(a) && a['explanationsGiven'] === true,
    label: t('هل كان ذلك باستجواب كتابي؟', 'Par questionnaire écrit ?'),
    why: t('الكتابة وجوبية في التجارة، وموصى بها في الإطارية.', "L'écrit est imposé dans le commerce, recommandé par la convention cadre.") },
  { id: 'suspended', section: 'procedure', kind: 'tri', term: 'suspension', when: disciplinary,
    label: t('هل أُوقف عن العمل تحفظيا؟', 'A-t-il été suspendu à titre conservatoire ?'),
    why: t('الإيقاف يفتح آجالا قصيرة لدعوة المجلس وإبداء رأيه.', 'La suspension ouvre des délais courts pour le conseil.') },
  { id: 'suspensionDate', section: 'procedure', kind: 'date', when: (a) => disciplinary(a) && a['suspended'] === true,
    label: t('تاريخ الإيقاف', 'Date de la suspension'),
    why: t('منه تُحسب آجال المجلس.', 'Point de départ des délais du conseil.') },
  { id: 'councilConvenedDate', section: 'procedure', kind: 'date', when: (a) => council(a) && a['suspended'] === true,
    label: t('تاريخ دعوة أعضاء المجلس', 'Date de convocation des membres du conseil'),
    why: t('3 أيام من الإيقاف في الإطارية.', '3 jours après la suspension (convention cadre).') },
  { id: 'councilHeld', section: 'procedure', kind: 'tri', term: 'council', when: disciplinary,
    label: t('هل انعقد مجلس التأديب؟', "Le conseil de discipline s'est-il réuni ?"),
    why: t('غيابه أخطر إخلال: قد يضاعف الغرامة عدة مرات.', "Son absence est le manquement le plus lourd : elle peut multiplier l'indemnité.") },
  { id: 'exemption', section: 'procedure', kind: 'choice', term: 'flagrante', when: (a) => disciplinary(a) && after(a) && a['councilHeld'] === false,
    label: t('هل يوجد استثناء من المجلس؟', 'Une exception au conseil est-elle établie ?'),
    why: t('حالتان فقط، ويجب إثباتهما بدقة.', 'Deux cas seulement, à établir strictement.'),
    options: [
      { value: 'none', label: t('لا يوجد', 'Aucune') },
      { value: 'final-conviction', label: t('حكم بات بالسجن', 'Condamnation définitive à la prison') },
      { value: 'flagrante-delicto', label: t('تلبس ثابت', 'Flagrant délit établi') },
    ] },
  { id: 'councilDate', section: 'procedure', kind: 'date', when: council,
    label: t('تاريخ جلسة المجلس', 'Date de la séance du conseil'),
    why: t('لمقارنته بتاريخ الاستدعاء.', 'À comparer à la date de convocation.') },
  { id: 'summonsSentDate', section: 'procedure', kind: 'date', when: council,
    label: t('تاريخ إرسال الاستدعاء إلى العامل', "Date d'envoi de la convocation"),
    why: t('يُعتمد احتياطيا إن غاب تاريخ التسلّم.', 'Retenue à défaut de date de réception.') },
  { id: 'summonsReceivedDate', section: 'procedure', kind: 'date', when: council,
    label: t('تاريخ تسلّم العامل للاستدعاء', 'Date de réception de la convocation'),
    why: t('منه يُحسب الأجل: 3 أو 5 أو 8 أيام حسب الاتفاقية.', 'Le délai en dépend : 3, 5 ou 8 jours selon la convention.') },
  { id: 'summonsRegistered', section: 'procedure', kind: 'tri', term: 'registered', when: council,
    label: t('هل أُرسل برسالة مضمونة الوصول؟', 'Envoyée en recommandé ?'),
    why: t('لإثبات التاريخ والتسلّم.', 'Pour prouver la date et la réception.') },
  { id: 'fileRequested', section: 'procedure', kind: 'tri', when: council,
    label: t('هل طلب العامل الاطلاع على ملفه؟', 'Le salarié a-t-il demandé son dossier ?'),
    why: t('عند الطلب يجب تسليمه حالا.', 'Sur demande, la remise est immédiate.') },
  { id: 'fileGiven', section: 'procedure', kind: 'tri', when: (a) => council(a) && a['fileRequested'] !== false,
    label: t('هل سُلمت إليه نسخة من الملف والتقرير؟', 'A-t-il reçu copie du dossier et du rapport ?'),
    why: t('شرط من شروط حق الدفاع.', 'Condition des droits de la défense.') },
  { id: 'defenceAllowed', section: 'procedure', kind: 'tri', when: council,
    label: t('هل مُكّن من الدفاع والاستعانة بمن يختار؟', "A-t-il pu se défendre et se faire assister ?"),
    why: t('زميل أو ممثل نقابي أو محام.', 'Collègue, représentant syndical ou avocat.') },
  { id: 'rapporteurNeutral', section: 'procedure', kind: 'tri', term: 'rapporteur', when: council,
    label: t('هل المقرر دون علاقة مباشرة بالقضية؟', "Le rapporteur est-il sans lien direct avec l'affaire ?"),
    why: t('الحياد شرط لسلامة الرأي.', "La neutralité conditionne la validité de l'avis.") },
  { id: 'minutesSigned', section: 'procedure', kind: 'tri', term: 'minutes', when: council,
    label: t('هل أمضى الأعضاء محضر الجلسة؟', 'Le procès-verbal est-il signé par les membres ?'),
    why: t('هو الدليل على انعقاد المجلس وما دار فيه.', 'Il prouve la tenue et le contenu de la séance.') },
  { id: 'decisionDate', section: 'procedure', kind: 'date', when: (a) => disciplinary(a) && after(a),
    label: t('تاريخ قرار الطرد', 'Date de la décision'),
    why: t('الإيقاف التحفظي لا يتجاوز شهرا قبل القرار.', 'La suspension ne dépasse pas un mois avant la décision.') },
  { id: 'decisionWritten', section: 'procedure', kind: 'tri', when: (a) => disciplinary(a) && after(a),
    label: t('هل بُلّغ القرار كتابيا؟', 'La décision a-t-elle été notifiée par écrit ?'),
    why: t('المؤجر يبلّغ قراره كتابيا.', "L'employeur notifie sa décision par écrit.") },
  { id: 'reasonsStated', section: 'procedure', kind: 'tri', when: after,
    label: t('هل ذُكرت الأسباب في الرسالة؟', 'Les motifs figurent-ils dans la lettre ?'),
    why: t('الرسالة غير المعللة تُضعف الدفاع.', 'Une lettre non motivée fragilise la défense.') },
  { id: 'noticeGiven', section: 'procedure', kind: 'tri', term: 'notice',
    when: (a) => after(a) && indefinite(a) && (a['graveFault'] !== true || a['motive'] === 'economic'),
    label: t('هل وُجه إعلام مسبق؟', 'Un préavis a-t-il été donné ?'),
    why: t('المدة غير المحترمة تُعوَّض.', 'La durée non respectée est indemnisée.') },
  { id: 'noticeLetterDate', section: 'procedure', kind: 'date',
    when: (a) => after(a) && indefinite(a) && (a['graveFault'] !== true || a['motive'] === 'economic') && a['noticeGiven'] === true,
    label: t('تاريخ رسالة الإعلام المسبق', 'Date de la lettre de préavis'),
    why: t('منه تُحسب مدة الشهر.', "Le délai d'un mois court à partir d'elle.") },
  { id: 'noticeRegistered', section: 'procedure', kind: 'tri', term: 'registered',
    when: (a) => after(a) && indefinite(a) && (a['graveFault'] !== true || a['motive'] === 'economic') && a['noticeGiven'] === true,
    label: t('هل كانت الرسالة مضمونة الوصول؟', 'Était-elle recommandée ?'),
    why: t('الشكل مطلوب بالفصل 14 مكرر.', "Forme exigée par l'article 14 bis.") },
  { id: 'certificateGiven', section: 'procedure', kind: 'tri', when: after,
    label: t('هل سُلمت شهادة العمل؟', 'Le certificat de travail a-t-il été remis ?'),
    why: t('للعامل أن يطالب بها عند انتهاء شغله (الفصل 27 م.ش.).', "Le salarié peut l'exiger à la fin du contrat (art. 27 C. trav.).") },
];

/** Un « when » peut dépendre d'une question elle-même masquée : on résout dans l'ordre d'affichage. */
export function visibleQuestions(answers: Answers): Question[] {
  const seen: Answers = {};
  // Les dépendances vers l'avant (ex. protectedRep) sont toutes posées avant leur usage.
  return QUESTIONS.filter((q) => {
    if (q.when && !q.when(seen)) return false;
    const v = answers[q.id];
    if (v !== undefined) seen[q.id] = v;
    return true;
  });
}

/** Erreur de saisie, ou `null`. Une valeur invalide n'entre jamais dans le calcul. */
export function answerError(q: Question, v: Answer | undefined): Text2 | null {
  if (v === undefined || v === UNKNOWN || v === '') return null;
  const money = (x: string): boolean => {
    try {
      parseMoney(x);
      return true;
    } catch {
      return false;
    }
  };
  if (q.kind === 'date' && (typeof v !== 'string' || !isDate(v) || v < '1940-01-01' || v > '2100-12-31')) return t('تاريخ غير صحيح.', 'Date invalide.');
  if (q.kind === 'int' && !/^\d{1,6}$/.test(String(v))) return t('أدخل عددا صحيحا.', 'Saisissez un nombre entier.');
  const amount = t('الصيغة المقبولة: 1000.500', 'Format attendu : 1000.500');
  if (q.kind === 'money' && !money(String(v))) return amount;
  if (q.kind === 'wages' && Array.isArray(v) && v.some((l) => l.amount !== '' && !money(l.amount))) return amount;
  return null;
}

/** Chiffres arabes orientaux et espaces ramenés à la forme attendue par le moteur. */
export const normalizeNumber = (s: string): string =>
  s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '');

const isAnswered = (q: Question, v: Answer | undefined): boolean => {
  if (v === undefined || v === '' || v === UNKNOWN || answerError(q, v)) return false;
  if (!Array.isArray(v)) return true;
  return v.some((l) => l.amount !== '' && !l.expense && parseMoney(l.amount) > 0n);
};

export interface Converted {
  /** `null` tant qu'une réponse indispensable manque. */
  file: CaseFile | null;
  missing: Question[];
  /** Questions non indispensables répondues par « je ne sais pas ». */
  gaps: Question[];
  invalid: Question[];
}

/** Traduit les réponses visibles en dossier calculable. Les réponses masquées sont ignorées. */
export function toCase(d: Draft): Converted {
  const visible = visibleQuestions(d.answers);
  const missing = visible.filter((q) => q.required && !isAnswered(q, d.answers[q.id]));
  const gaps = visible.filter((q) => !q.required && d.answers[q.id] === UNKNOWN);
  const invalid = visible.filter((q) => answerError(q, d.answers[q.id]) !== null);
  if (missing.length > 0) return { file: null, missing, gaps, invalid };

  const known = new Map(visible.filter((q) => isAnswered(q, d.answers[q.id])).map((q) => [q.id, d.answers[q.id] as Answer]));
  const str = (id: string): string | undefined => known.get(id) as string | undefined;
  const tri = (id: string): Tri => {
    const v = known.get(id);
    return typeof v === 'boolean' ? v : undefined;
  };
  const before = str('stage') === 'before';
  const exemption = str('exemption');
  const paid = { notice: str('paidNotice'), gratuity: str('paidGratuity') };
  const employees = str('employees');
  const pick = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

  const file = {
    id: d.id,
    agreement: d.agreement,
    decisions: d.decisions,
    options: d.options,
    establishment: pick({ activity: str('activity') as string, employees: employees === undefined ? undefined : Number(employees), hasCouncil: tri('hasCouncil') }),
    worker: pick({ hireDate: str('hireDate') as string, category: str('category') as 'worker' | 'admin', protectedRep: tri('protectedRep') }),
    contract: pick({ type: str('contractType') as 'CDI' | 'CDD', endDate: str('endDate'), inTrial: tri('inTrial'), exceptional: tri('cddException'), written: tri('cddWritten') }),
    wage: pick({ lastMonth: (known.get('wages') as WageLine[]).filter((l) => l.amount !== ''), average12: str('average12') }),
    event: pick({
      motive: str('motive') as Motive, factDate: str('factDate'), terminationDate: str('terminationDate'),
      causeProven: tri('causeProven'), graveFault: tri('graveFault'), lawsuitDate: str('lawsuitDate'),
    }),
    procedure: pick({
      explanationsGiven: tri('explanationsGiven'), explanationsWritten: tri('explanationsWritten'),
      suspensionDate: str('suspensionDate'), councilConvenedDate: str('councilConvenedDate'),
      // Avant le licenciement, « non » veut dire « pas encore » : ce n'est pas un manquement.
      councilHeld: before && tri('councilHeld') === false ? undefined : tri('councilHeld'),
      councilExemption: exemption === 'none' ? undefined : exemption,
      councilDate: str('councilDate'), summonsSentDate: str('summonsSentDate'), summonsReceivedDate: str('summonsReceivedDate'),
      summonsRegistered: tri('summonsRegistered'), fileRequested: tri('fileRequested'), fileGiven: tri('fileGiven'),
      defenceAllowed: tri('defenceAllowed'), rapporteurNeutral: tri('rapporteurNeutral'), minutesSigned: tri('minutesSigned'),
      decisionDate: str('decisionDate'), decisionWritten: tri('decisionWritten'), reasonsStated: tri('reasonsStated'),
      noticeGiven: tri('noticeGiven'), noticeLetterDate: str('noticeLetterDate'), noticeRegistered: tri('noticeRegistered'),
      resumeCallMade: tri('resumeCallMade'), inspectorOpinion: tri('inspectorOpinion'), economicOpinion: tri('economicOpinion'),
    }),
    paid: pick(paid),
  } as CaseFile;
  return { file, missing, gaps, invalid };
}

export const newDraft = (id: string, now: string): Draft => ({
  id, title: '', agreement: 'cadre', answers: {}, decisions: {}, options: {}, createdAt: now, updatedAt: now,
});

const isTexts = (v: unknown): boolean => v === undefined || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string'));
const isDated = <T extends { id: string }>(v: T[] | undefined, ok: (x: T) => boolean): boolean =>
  v === undefined || (Array.isArray(v) && v.every((x) => typeof x === 'object' && x !== null && typeof x.id === 'string' && ok(x)));

/** Contrôle minimal d'un dossier relu depuis le disque. */
export function isDraft(x: unknown): x is Draft {
  const d = x as Draft | null;
  const isObject = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v);
  return isObject(d) && typeof d?.id === 'string' && typeof d.title === 'string' && typeof d.agreement === 'string'
    && isObject(d.answers) && isObject(d.decisions) && isObject(d.options) && typeof d.updatedAt === 'string' && typeof d.createdAt === 'string'
    && (d.props === undefined || isObject(d.props)) && (d.notes === undefined || typeof d.notes === 'string')
    && isTexts(d.evidence) && isTexts(d.settlement) && isTexts(d.identity)
    && isDated(d.sanctions, (s) => isDate(s.date) && (s.factDate === undefined || isDate(s.factDate)))
    && isDated(d.hearings, (h) => isDate(h.date)) && isDated(d.rulings, (r) => isDate(r.date))
    && isDated(d.documents, (x) => typeof x.template === 'string' && (x.lang === 'ar' || x.lang === 'fr') && isObject(x.values) && isTexts(x.values))
    && (d.tasks === undefined || (Array.isArray(d.tasks) && d.tasks.every((k) => isObject(k) && typeof k.id === 'string' && typeof k.text === 'string' && typeof k.done === 'boolean')));
}
