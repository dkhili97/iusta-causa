/**
 * Parcours guidé : de la première infraction à la fin du contrat, une étape après l'autre.
 * Le même parcours sert à préparer un licenciement et à auditer un licenciement déjà prononcé.
 * Les règles viennent de `rules/` ; les conseils pratiques, sans texte à l'appui, sont signalés comme tels à l'écran.
 */
import articlesJson from '../../rules/articles.json' with { type: 'json' };
import { auditProcedure } from '../engine/audit.ts';
import { addDays, addMonths } from '../engine/dates.ts';
import { buildPlan } from '../engine/deadlines.ts';
import { deemedIndefinite } from '../engine/index.ts';
import { numParam, resolveRule, suggestPack } from '../engine/rules.ts';
import type { CaseFile, CheckStatus, Rule, RuleBook, RuleStatus, Severity, Text2 } from '../engine/types.ts';
import { evidenceFor, PROOF_OF } from './chances.ts';
import { toCase, UNKNOWN, visibleQuestions, type Answers, type Draft, type Question } from './questions.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });

export type StepId =
  | 'start' | 'facts' | 'frame' | 'explain' | 'qualify' | 'sanction' | 'close' | 'resume' | 'suspend' | 'inspector' | 'council' | 'summons' | 'defence' | 'session'
  | 'commission' | 'decision' | 'notice' | 'exit' | 'trial';
/** `now` : première étape à traiter. `later` : attend les précédentes. */
export type StepState = 'done' | 'breach' | 'check' | 'todo';

export interface Law { id: string; article: Text2; text: Text2; status: RuleStatus; source: string }
export interface Point { id: string; title: Text2; status: CheckStatus; severity: Severity; detail: Text2; fix: Text2; law: Law | null }
export interface Step {
  id: StepId;
  title: Text2;
  /** À quoi sert l'étape. */
  aim: Text2;
  who: Text2;
  /** Gestes concrets, conseils pratiques. */
  todo: Text2[];
  questions: Question[];
  templates: string[];
  law: Law[];
  points: Point[];
  earliest: string | null;
  latest: string | null;
  state: StepState;
}
export interface Path { mode: 'prepare' | 'audit'; steps: Step[]; current: StepId | null; conflicts: Text2[]; done: number }

interface Def { id: StepId; title: Text2; aim: Text2; who: Text2; todo: Text2[]; questions: string[]; checks?: string[]; topics?: string[]; articles?: string[]; templates?: string[]; plan?: string }

const HR = t('الموارد البشرية', 'Ressources humaines');
const HR_LEGAL = t('الموارد البشرية والشؤون القانونية', 'Ressources humaines et juridique');
const BOSS = t('المؤجر أو من ينوبه', "L'employeur ou son représentant");

export const DEFS: Record<StepId, Def> = {
  start: { id: 'start', title: t('الانطلاق', 'Point de départ'), who: HR_LEGAL,
    aim: t('تحديد هل نُعدّ لقرار لم يُتخذ بعد أم نراجع طردا وقع، لأن الإجراءات تختلف حسب السبب.', "Savoir s'il s'agit de préparer une décision ou de contrôler un licenciement déjà prononcé ; la procédure dépend du motif."),
    todo: [t('لا تتخذ أي قرار قبل إتمام المراحل.', 'Ne prenez aucune décision avant la fin du parcours.')],
    questions: ['stage', 'motive'], topics: ['decision.reasons'] },
  facts: { id: 'facts', title: t('إثبات الوقائع', 'Établir les faits'), who: t('المسؤول المباشر ثم الموارد البشرية', 'Responsable direct, puis ressources humaines'),
    aim: t('جمع أدلة حقيقية في وقتها. القاضي يقدّر السبب من أدلة الطرفين.', "Réunir de vraies preuves sur le moment : le juge apprécie la cause d'après les preuves des deux parties."),
    todo: [t('حرّر تقريرا يوم الواقعة: ماذا حصل، متى، أين، ومن حضر.', 'Rédiger le jour même un rapport : quoi, quand, où, en présence de qui.'), t('اجمع شهادات ممضاة ووثائق مادية.', 'Recueillir témoignages signés et pièces matérielles.'), t('لا تكتب وثيقة بتاريخ سابق.', "N'antidatez aucun document.")],
    questions: ['factDate', 'causeProven'], checks: ['cause'], articles: ['A-14QQ'], topics: ['discipline.prescription'], templates: ['incident', 'witness', 'finding'] },
  frame: { id: 'frame', title: t('ضبط النظام المنطبق', 'Déterminer le régime applicable'), who: HR_LEGAL,
    aim: t('معرفة الاتفاقية المنطبقة ونوع العقد وكل حماية خاصة، لأن الآجال تتغير معها.', 'Identifier la convention, le type de contrat et toute protection particulière : les délais en dépendent.'),
    todo: [t('راجع بطاقة الخلاص: قد تذكر الاتفاقية المطبقة فعلا.', 'Consulter le bulletin de paie : il peut mentionner la convention appliquée.'), t('راجع العقد وتاريخ الانتداب وصفة التمثيل.', "Vérifier le contrat, l'embauche et un éventuel mandat.")],
    questions: ['activity', 'employees', 'contractType', 'endDate', 'cddException', 'cddWritten', 'inTrial', 'protectedRep', 'absence'], checks: ['agreement', 'cdd', 'absence'], topics: ['absence.protected'] },
  explain: { id: 'explain', title: t('الاستجواب وحق الرد', 'Demander des explications'), who: HR,
    aim: t('تمكين العامل من الرد قبل أي عقوبة، مهما كانت درجتها.', "Permettre au salarié de répondre avant toute sanction, quel qu'en soit le degré."),
    todo: [t('سلّم استجوابا كتابيا مقابل وصل. عند رفض التسلّم، حرّر محضرا بحضور شاهدين.', 'Remettre un questionnaire écrit contre récépissé ; en cas de refus, le constater devant deux témoins.'), t('اطرح أسئلة محددة دون حكم مسبق، واحتفظ بالرد.', 'Poser des questions précises, sans préjuger, et conserver la réponse.')],
    questions: ['explanationsGiven', 'explanationsWritten'], checks: ['explanations'], topics: ['explanations'], templates: ['questionnaire'], plan: 'explanations' },
  qualify: { id: 'qualify', title: t('تقدير الخطأ واختيار الرد', 'Apprécier la faute et choisir la suite'), who: HR_LEGAL,
    aim: t('التناسب بين الخطأ والعقوبة. الخطأ البسيط يعالج بعقوبة من الدرجة الأولى، والطرد يحتاج سببا حقيقيا وجديا.', 'Proportionner la suite à la faute. Une faute légère relève du 1er degré ; le licenciement suppose une cause réelle et sérieuse.'),
    todo: [t('اقرأ رد العامل قبل الاختيار.', 'Lire la réponse du salarié avant de choisir.'), t('راجع العقوبات السابقة: ما مُحي منها لا يُعتمد.', 'Revoir les sanctions antérieures : une sanction effacée ne compte plus.'), t('لا تعاقب الفعل نفسه مرتين.', 'Ne sanctionnez pas deux fois les mêmes faits.')],
    questions: ['faultKind', 'graveFault', 'response'], checks: ['gravity', 'once'], topics: ['sanction.first', 'sanction.second', 'sanction.once', 'sanction.erase'], articles: ['A-14Q'] },
  sanction: { id: 'sanction', title: t('تبليغ العقوبة وتسجيلها', 'Notifier et enregistrer la sanction'), who: BOSS,
    aim: t('إغلاق هذه المخالفة بعقوبة متناسبة، وحفظ أثرها إن تكرر الخطأ.', 'Clore cette infraction par une sanction proportionnée et en garder trace.'),
    todo: [t('بلّغ العقوبة كتابيا مقابل وصل، ثم سجّلها في قائمة العقوبات أسفله.', 'Notifier par écrit contre récépissé, puis inscrire la sanction dans la liste ci-dessous.'), t('إن ارتكب العامل خطأ جديدا، افتح ملفا جديدا يبدأ من الوقائع.', 'En cas de nouvelle faute, ouvrir un nouveau dossier à partir des faits.')],
    questions: [], checks: ['recorded'], topics: ['sanction.first', 'sanction.prescription', 'sanction.erase'], templates: ['warning'] },
  close: { id: 'close', title: t('حفظ الملف', 'Classement sans suite'), who: HR, aim: t('لا عقوبة. يبقى الملف شاهدا على أن الواقعة دُرست.', 'Aucune sanction. Le dossier montre que les faits ont été examinés.'),
    todo: [t('أعلم العامل بحفظ الملف، واحفظ الوثائق في مكان مغلق.', "Informer le salarié et conserver les pièces en lieu sûr.")], questions: [] },
  resume: { id: 'resume', title: t('التنبيه بالرجوع إلى العمل', 'Mettre en demeure de reprendre'), who: HR,
    aim: t('دون تنبيه رسمي لا يثبت ترك المركز.', "Sans mise en demeure, l'abandon de poste n'est pas établi."),
    todo: [t('أرسله إلى آخر عنوان معروف برسالة مضمونة الوصول مع الإعلام بالبلوغ.', "L'envoyer à la dernière adresse connue, en recommandé avec accusé de réception."), t('إن رد العامل بمبرر طبي أو غيره، ادرسه قبل المواصلة.', 'Si le salarié justifie son absence, examiner le justificatif avant de poursuivre.')],
    questions: ['resumeCallMade'], checks: ['abandonment.call'], topics: ['abandonment.call'], templates: ['resumeCall'], plan: 'resume-call' },
  suspend: { id: 'suspend', title: t('الإيقاف التحفظي، عند الحاجة', 'Mise à pied conservatoire, si nécessaire'), who: BOSS,
    aim: t('إبعاد العامل حالا إذا كان الخطأ فادحا. هذا اختياري وليس عقوبة، لكنه يفتح آجالا قصيرة.', "Écarter immédiatement le salarié en cas de faute grave. C'est facultatif et ce n'est pas une sanction, mais des délais courts commencent."),
    todo: [t('لا توقف العامل إلا إذا كان وجوده يعرقل العمل أو البحث.', "N'y recourir que si sa présence gêne le travail ou l'enquête."), t('سلّم قرارا كتابيا فيه التاريخ والأسباب.', 'Remettre une décision écrite, datée et motivée.')],
    questions: ['suspended', 'suspensionDate'], checks: ['suspension.max'], topics: ['suspension.max', 'council.opinion'], templates: ['suspension'] },
  inspector: { id: 'inspector', title: t('حماية ممثل العمال', 'Salarié protégé : avis préalable'), who: HR_LEGAL,
    aim: t('لا يُطرد ممثل العمال أو النقابي قبل عرض الملف على المدير العام لتفقدية الشغل والمصالحة.', "Le licenciement d'un représentant exige la saisine préalable du directeur général de l'inspection du travail."),
    todo: [t('اعرض الملف قبل القرار، وانتظر الرأي المعلل.', "Saisir avant toute décision et attendre l'avis motivé."), t('إن كان عضوا في اللجنة، يُعرض ملفه عليها أولا.', "S'il est membre de la commission, elle est consultée en premier.")],
    questions: ['inspectorOpinion'], checks: ['protected.opinion'], topics: ['protected.opinion'], articles: ['A-167'], templates: ['inspection'], plan: 'inspector' },
  council: { id: 'council', title: t('تكوين مجلس التأديب ودعوته', 'Constituer et saisir le conseil'), who: BOSS,
    aim: t('المجلس وجوبي قبل كل عقوبة من الدرجة الثانية، ومنها الطرد.', 'Le conseil est obligatoire avant toute sanction du 2e degré, dont le licenciement.'),
    todo: [t('تثبّت من تركيبة اللجنة ومدة عضويتها.', 'Vérifier la composition et le mandat de la commission.'), t('ادع الأعضاء كتابيا، وعيّن مقررا لا علاقة له بالقضية.', "Convoquer les membres par écrit et désigner un rapporteur étranger à l'affaire.")],
    questions: ['hasCouncil', 'councilConvenedDate', 'rapporteurNeutral'], checks: ['council.body', 'council.convene', 'council.rapporteur'], topics: ['council.body', 'council.convene', 'council.rapporteur'], templates: ['rapporteur'], plan: 'convene' },
  summons: { id: 'summons', title: t('استدعاء العامل', 'Convoquer le salarié'), who: HR,
    aim: t('أن يصله الاستدعاء قبل الجلسة بالأجل الذي تفرضه الاتفاقية.', 'Que la convocation lui parvienne dans le délai fixé par la convention.'),
    todo: [t('حدد تاريخ الجلسة مع يوم احتياط فوق الأجل.', 'Fixer la séance avec un jour de marge au-delà du délai.'), t('اذكر الأفعال، والتاريخ والمكان، وحق الاطلاع والاستعانة.', "Indiquer les faits, la date, le lieu, l'accès au dossier et le droit à l'assistance."), t('احتفظ بوصل الإرسال والإعلام بالبلوغ.', "Conserver la preuve d'envoi et l'accusé de réception.")],
    questions: ['councilDate', 'summonsSentDate', 'summonsReceivedDate', 'summonsRegistered'], checks: ['prescription', 'council.summons.delay', 'council.summons.form'], topics: ['council.summons', 'discipline.prescription'], templates: ['summons'], plan: 'summons' },
  defence: { id: 'defence', title: t('ضمان حق الدفاع', 'Garantir les droits de la défense'), who: HR,
    aim: t('تمكين العامل من ملفه ومن الاستعانة بمن يختار قبل الجلسة.', "Donner au salarié son dossier et la possibilité de se faire assister avant la séance."),
    todo: [t('سلّم نسخة من الملف والتقرير حالا عند الطلب، مقابل وصل يعدد الوثائق.', 'Remettre immédiatement copie du dossier et du rapport sur demande, contre un récépissé détaillé.'), t('اقبل مذكرته الكتابية وضمّها إلى الملف.', 'Accepter son mémoire écrit et le joindre au dossier.')],
    questions: ['fileRequested', 'fileGiven', 'defenceAllowed'], checks: ['council.file', 'council.defence'], topics: ['council.file', 'council.defence'], templates: ['fileReceipt'] },
  session: { id: 'session', title: t('جلسة المجلس ورأيه', 'Séance et avis du conseil'), who: t('مجلس التأديب', 'Conseil de discipline'),
    aim: t('الاستماع إلى العامل وإبداء رأي قبل قرار المؤجر.', "Entendre le salarié et rendre un avis avant la décision de l'employeur."),
    todo: [t('استمع إلى العامل ومن يساعده، ودوّن أقوالهما.', 'Entendre le salarié et son assistant, et consigner leurs propos.'), t('حرّر المحضر في الجلسة وأمضه من كل الأعضاء.', 'Rédiger le procès-verbal en séance et le faire signer par tous.')],
    questions: ['councilHeld', 'exemption', 'minutesSigned'], checks: ['council.held', 'council.minutes', 'council.opinion'], topics: ['council.required', 'council.minutes', 'council.exemption'], templates: ['minutes', 'opinion'], plan: 'council' },
  commission: { id: 'commission', title: t('التفقدية ولجنة مراقبة الطرد', 'Inspection et commission de contrôle'), who: HR_LEGAL,
    aim: t('الطرد الاقتصادي دون رأي مسبق من اللجنة تعسفي، ما عدا القوة القاهرة أو الاتفاق.', "Sans avis préalable de la commission, le licenciement économique est abusif, sauf force majeure ou accord."),
    todo: [t('أعلم تفقدية الشغل بمطلب معلل ومؤيداته.', "Notifier à l'inspection une demande motivée avec ses pièces."), t('شارك في الصلح، ثم انتظر رأي اللجنة.', "Participer à la conciliation, puis attendre l'avis."), t('رتّب المعنيين حسب معايير الاتفاقية.', "Établir l'ordre des départs selon la convention.")],
    questions: ['economicOpinion'], checks: ['economic.opinion'], topics: ['economic.opinion', 'economic.order'], articles: ['A-21-11'], templates: ['inspection'], plan: 'commission' },
  decision: { id: 'decision', title: t('القرار النهائي وتبليغه', 'Décision finale et notification'), who: BOSS,
    aim: t('المؤجر يقرر بعد الاطلاع على الرأي، ويبلّغ قرارا كتابيا يذكر الأسباب.', "L'employeur décide après l'avis et notifie une décision écrite et motivée."),
    todo: [t('اعرض الملف على المحامي قبل الإمضاء.', "Faire relire le dossier par l'avocat avant de signer."), t('اذكر الوقائع وتواريخها، ولا تذكر سببا لم يُعرض على المجلس.', 'Énoncer les faits et leurs dates, sans motif nouveau par rapport au conseil.'), t('بعد التبليغ، سجّل تاريخ الطرد هنا لمتابعة بقية المراحل.', 'Après notification, indiquer ici la date de rupture pour poursuivre.')],
    questions: ['stage', 'terminationDate', 'decisionDate', 'decisionWritten', 'reasonsStated'], checks: ['decision.written', 'decision.reasons'], topics: ['decision.reasons', 'decision.written', 'decision.review'], templates: ['dismissal'], plan: 'decision' },
  notice: { id: 'notice', title: t('الإعلام المسبق', 'Préavis'), who: HR, aim: t('احترام مدة الإعلام أو دفع أجرها، ما لم يثبت خطأ فادح.', 'Respecter le préavis ou en payer la durée, sauf faute grave établie.'),
    todo: [t('أرسل الرسالة مضمونة الوصول، واحسب المدة قبل تاريخ المغادرة.', 'Envoyer la lettre en recommandé et décompter la durée avant le départ.')],
    questions: ['noticeGiven', 'noticeLetterDate', 'noticeRegistered'], checks: ['notice.observed'], topics: ['notice.period', 'notice.indemnity'], templates: ['notice'] },
  exit: { id: 'exit', title: t('نهاية العلاقة والمستحقات', 'Fin du contrat et sommes dues'), who: HR,
    aim: t('دفع المستحقات وتسليم شهادة العمل، ثم حفظ الملف تحسبا لدعوى.', "Payer les sommes dues, remettre le certificat et conserver le dossier en vue d'une action."),
    todo: [t('سلّم الشهادة دون ذكر سبب الطرد.', 'Remettre le certificat sans mentionner le motif.'), t('احفظ كل الأصول: للعامل سنة لرفع الدعوى.', "Conserver tous les originaux : le salarié dispose d'un an pour agir.")],
    questions: ['certificateGiven', 'hireDate', 'category', 'wages', 'average12', 'paidNotice', 'paidGratuity', 'lawsuitFiled', 'lawsuitDate'], checks: ['certificate'], topics: ['gratuity.amount', 'claim.timebar'], articles: ['A-27'], templates: ['certificate', 'balance'] },
  trial: { id: 'trial', title: t('الإنهاء خلال فترة التجربة', "Rupture pendant l'essai"), who: HR, aim: t('نظام خاص: إعلام يترك أثرا كتابيا قبل 15 يوما.', 'Régime propre : avis laissant une trace écrite, 15 jours avant.'),
    todo: [t('تثبّت من أن مدة التجربة لم تنقض.', "Vérifier que l'essai n'est pas expiré."), t('إن كان السبب خطأ منسوبا إلى العامل، اعرض الحالة على المحامي قبل القرار.', "Si le motif est une faute, soumettre le cas à l'avocat avant de décider.")],
    questions: ['terminationDate'], checks: ['trial'], topics: ['trial.max'] },
};

const COUNCIL: StepId[] = ['suspend', 'council', 'summons', 'defence', 'session'];
export function stepIds(a: Answers): StepId[] {
  const motive = a['motive'];
  if (typeof motive !== 'string' || motive === UNKNOWN) return ['start'];
  if (a['inTrial'] === true) return ['start', 'frame', 'trial', 'exit'];
  const after = a['stage'] === 'after';
  const response = after ? undefined : a['response'];
  const protect: StepId[] = a['protectedRep'] === true ? ['inspector'] : [];
  const notice: StepId[] = visibleQuestions({ ...a, stage: 'after' }).some((q) => q.id === 'noticeGiven') ? ['notice'] : [];
  const end: StepId[] = [...protect, 'decision', ...notice, 'exit'];
  switch (motive) {
    case 'fault':
      if (response === 'none') return ['start', 'facts', 'frame', 'explain', 'qualify', 'close'];
      if (response === 'first') return ['start', 'facts', 'frame', 'explain', 'qualify', 'sanction'];
      if (response === 'second') return ['start', 'facts', 'frame', 'explain', 'qualify', ...COUNCIL, 'sanction'];
      return ['start', 'facts', 'frame', 'explain', 'qualify', ...COUNCIL, ...end];
    case 'abandonment': return ['start', 'facts', 'frame', 'resume', 'explain', 'qualify', ...COUNCIL, ...end];
    case 'economic': return ['start', 'facts', 'frame', 'commission', ...end];
    default: return ['start', 'facts', 'frame', ...end];
  }
}

const law = (r: Rule): Law => ({ id: r.id, article: r.article, text: r.text, status: r.status, source: r.source });
const articles = articlesJson as Law[];
const text = (d: Draft, id: string): string | undefined => {
  const v = d.answers[id];
  return typeof v === 'string' && v !== '' && v !== UNKNOWN ? v : undefined;
};

/** Dossier contrôlable avant d'être chiffrable : seuls des champs sans effet sur les contrôles sont complétés. */
function auditable(d: Draft, today: string): CaseFile | null {
  if (!text(d, 'motive')) return null;
  const after = d.answers['stage'] === 'after', ended = text(d, 'terminationDate');
  const fill: Answers = { stage: 'before', activity: 'other', category: 'worker', hireDate: '2000-01-01', contractType: 'CDI', endDate: today, wages: [{ label: '-', amount: '1' }], ...(after && !ended ? { terminationDate: today } : {}) };
  const kept = Object.fromEntries(Object.entries(d.answers).filter(([k, v]) => !(k in fill) || (v !== '' && v !== UNKNOWN && !(k === 'wages'))));
  const { file } = toCase({ ...d, answers: { ...fill, ...kept } });
  if (file && after && !ended) delete file.event.terminationDate;
  return file;
}

const UNSET = t('معطى ناقص: يجب التثبت منه.', 'Information manquante : à vérifier.');

function extraPoints(d: Draft, f: CaseFile, book: RuleBook, today: string): Point[] {
  const rule = (topic: string): Law | null => {
    const r = resolveRule(book, topic, d.agreement, f.event.terminationDate ?? today, d.decisions);
    return r && law(r);
  };
  const out: Point[] = [];
  const add = (id: string, title: Text2, severity: Severity, l: Law | null, [status, detail]: [CheckStatus, Text2], fix: Text2): void => void out.push({ id, title, severity, law: l, status, detail, fix });

  const { causeProven, motive, graveFault, factDate } = f.event;
  add('cause', t('سبب حقيقي وجدي ثابت', 'Cause réelle et sérieuse établie'), 'essential', rule('decision.reasons'),
    causeProven === undefined ? ['unknown', UNSET] : causeProven ? ['ok', t('صرحتم بوجود أدلة.', 'Vous déclarez disposer de preuves.')] : ['breach', t('لا أدلة كافية على السبب.', 'Preuves insuffisantes du motif.')],
    t('اجمع الأدلة قبل مواصلة الإجراءات، أو احفظ الملف.', "Réunir les preuves avant de poursuivre, ou classer le dossier."));

  const activity = text(d, 'activity');
  const suggestion = activity ? suggestPack(book, { activity, employees: f.establishment.employees }, d.agreement) : null;
  add('agreement', t('الاتفاقية المختارة تناسب النشاط', "Convention cohérente avec l'activité"), 'medium', null,
    !suggestion ? ['unknown', UNSET] : suggestion.warning ? ['open', suggestion.warning] : ['ok', t('الاختيار يوافق نشاط الوحدة.', "Le choix correspond à l'activité.")],
    t('راجع اختيار الاتفاقية في العمود الجانبي.', 'Revoir la convention choisie dans le volet latéral.'));

  if (f.contract.type === 'CDD' && !deemedIndefinite(book, f, today)) {
    add('cdd', t('قطع عقد محدد المدة قبل أجله', "Rupture d'un CDD avant son terme"), 'medium', rule('cdd.remaining'),
      ['open', t('قطعه قبل أجله دون موجب يوجب دفع أجر المدة المتبقية. تثبّت من خطورة السبب.', 'Une rupture injustifiée avant le terme impose de payer les salaires restants. Vérifier la gravité du motif.')],
      t('قارن بانتظار نهاية العقد.', "Comparer avec l'attente du terme."));
  }

  const absence = text(d, 'absence');
  if (absence !== 'none') {
    add('absence', t('المرض أو الولادة ليسا سبب الطرد', 'Maladie ou maternité étrangère au motif'), 'essential', rule('absence.protected'),
      absence === undefined ? ['unknown', UNSET]
        : motive === 'abandonment' ? ['breach', t('غياب بسبب المرض أو الولادة لا يُعامل كترك للمركز.', "Une absence pour maladie ou maternité ne se traite pas comme un abandon de poste.")]
          : ['open', t('لا يمكن أن يكون الغياب لهذا السبب مبررا للطرد. يجب أن يكون السبب مستقلا وثابتا.', "Cette absence ne peut motiver la rupture : le motif doit être distinct et établi.")],
      t('اطلب الشهادة الطبية، واعرض الحالة على المحامي قبل المواصلة.', "Demander le certificat médical et consulter l'avocat avant de poursuivre."));
  }

  if (motive === 'fault' || motive === 'abandonment') {
    const kind = text(d, 'faultKind');
    add('gravity', t('درجة الخطأ محددة', 'Gravité de la faute déterminée'), 'medium', articles.find((x) => x.id === 'A-14Q') ?? null,
      graveFault === undefined ? ['unknown', UNSET]
        : graveFault && kind === 'other' ? ['open', t('الخطأ خارج أمثلة الفصل 14 رابعا: علّل فداحته بالظروف والضرر.', "Faute hors des exemples de l'article 14 quater : justifier sa gravité par les circonstances et le préjudice.")]
          : graveFault ? ['ok', t('خطأ فادح حسب تقديركم. القاضي يراجع هذا التقدير.', 'Faute grave selon vous ; le juge contrôle cette appréciation.')]
            : ['open', t('خطأ غير فادح: يبقى الإعلام المسبق والمكافأة مستحقين، ويجب أن يكون السبب حقيقيا وجديا.', "Faute non grave : préavis et gratification restent dus, et la cause doit être réelle et sérieuse.")],
      t('قارن الخطأ بأمثلة القانون وبالضرر الحاصل.', 'Comparer la faute aux exemples légaux et au préjudice subi.'));
    const twice = factDate !== undefined && d.answers['response'] !== 'first' && d.answers['response'] !== 'second' ? (d.sanctions ?? []).filter((s) => s.factDate === factDate) : [];
    if (twice.length > 0) {
      const once = rule('sanction.once');
      add('once', t('عدم معاقبة الخطأ نفسه مرتين', 'Pas de double sanction pour la même faute'), 'essential', once,
        [once ? 'breach' : 'open', t('سُجلت عقوبة سابقة لواقعة بالتاريخ نفسه.', 'Une sanction est déjà enregistrée pour des faits de la même date.')],
        t('لا تطرد من أجل خطأ عوقب عليه. الطرد يحتاج وقائع جديدة ثابتة.', 'Ne pas licencier pour une faute déjà sanctionnée : il faut des faits nouveaux et établis.'));
    }
    if (d.answers['stage'] !== 'after' && (d.answers['response'] === 'first' || d.answers['response'] === 'second')) {
      const first = d.answers['response'] === 'first';
      const r = first ? resolveRule(book, 'sanction.first', d.agreement, today, d.decisions) : null;
      const made = (d.sanctions ?? []).find((s) => factDate !== undefined && s.factDate === factDate && s.date >= factDate);
      const limit = r && factDate && 'notifyDays' in r.params ? addDays(factDate, numParam(r, 'notifyDays')) : null;
      add('recorded', t('تبليغ العقوبة وتسجيلها', 'Sanction notifiée et enregistrée'), 'medium', rule(first ? 'sanction.first' : 'sanction.second'),
        made && limit && made.date > limit ? ['breach', t(`بُلغت في ${made.date} بعد الأجل في ${limit}.`, `Notifiée le ${made.date}, après l'échéance du ${limit}.`)]
          : made ? ['ok', t(`سُجلت بتاريخ ${made.date}.`, `Enregistrée le ${made.date}.`)]
            : limit && today > limit ? ['breach', t(`انقضى أجل التبليغ في ${limit}.`, `Délai de notification expiré le ${limit}.`)] : ['unknown', t('لم تُسجل بعد عقوبة لهذه الواقعة.', 'Aucune sanction enregistrée pour ces faits.')],
        t('أضف العقوبة إلى القائمة بتاريخ تبليغها الحقيقي.', 'Ajouter la sanction à la liste, avec sa vraie date de notification.'));
    }
  }

  if (f.contract.inTrial) {
    add('trial', t('الإنهاء خلال التجربة', "Rupture pendant l'essai"), 'essential', rule('trial.max'),
      ['open', t('هذا النظام غير مبرمج بالكامل: يلزم رأي المحامي.', "Régime non entièrement programmé : l'avis de l'avocat est nécessaire.")], t('وجّه الإعلام كتابيا قبل 15 يوما.', "Donner l'avis par écrit 15 jours avant."));
  }

  if (d.answers['stage'] === 'after') {
    const given = d.answers['certificateGiven'];
    add('certificate', t('تسليم شهادة العمل', 'Certificat de travail remis'), 'formal', articles.find((x) => x.id === 'A-27') ?? null,
      given === true ? ['ok', t('سُلمت.', 'Remis.')] : given === false ? ['breach', t('لم تُسلم بعد.', 'Pas encore remis.')] : ['unknown', UNSET], t('سلّمها الآن بتاريخها الحقيقي.', 'Le remettre maintenant, à sa vraie date.'));
  }
  return out;
}

export function buildPath(d: Draft, today: string, book: RuleBook): Path {
  const file = auditable(d, today);
  const f = file && deemedIndefinite(book, file, today) ? { ...file, contract: { ...file.contract, type: 'CDI' as const } } : file;
  const points = new Map<string, Point>();
  if (f) {
    for (const c of auditProcedure(book, f, today)) if (c.status !== 'na') points.set(c.id, { id: c.id, title: c.title, status: c.status, severity: c.severity, detail: c.detail, fix: c.fix, law: c.rule && law(c.rule) });
    for (const p of extraPoints(d, f, book, today)) points.set(p.id, p);
  }
  const audit = d.answers['stage'] === 'after';
  const plan = f && !audit ? buildPlan(book, f, today) : null;
  const visible = new Map(visibleQuestions(d.answers).map((q) => [q.id, q]));
  const day = text(d, 'terminationDate') ?? today;
  const factDate = text(d, 'factDate');

  const steps = stepIds(d.answers).map((id): Step => {
    const def = DEFS[id];
    const questions = def.questions.flatMap((q) => visible.get(q) ?? []);
    const mine = (def.checks ?? []).flatMap((c) => points.get(c) ?? []);
    const open = questions.some((q) => d.answers[q.id] === undefined || d.answers[q.id] === '');
    const doubt = mine.some((p) => p.status === 'unknown' || p.status === 'open') || questions.some((q) => d.answers[q.id] === UNKNOWN);
    // Avant la décision, « non » à la question du départ veut dire que l'étape reste à faire.
    const waiting = (!audit && (id === 'decision' || id === 'notice' || id === 'exit')) || (id === 'sanction' && mine.some((p) => p.id === 'recorded' && p.status === 'unknown'));
    // Règle propre à l'ivresse, montrée seulement dans ce cas.
    const topics = [...(def.topics ?? []), ...(id === 'qualify' && text(d, 'faultKind') === 'alcohol' ? ['fault.alcohol'] : [])];
    const rules = topics.flatMap((topic) => resolveRule(book, topic, d.agreement, day, d.decisions) ?? []).map(law);
    const when = plan?.steps.find((s) => s.id === def.plan);
    let latest = when?.latest ?? null;
    if (id === 'sanction' && d.answers['response'] === 'first' && factDate) {
      const r = resolveRule(book, 'sanction.first', d.agreement, today, d.decisions), p = resolveRule(book, 'sanction.prescription', d.agreement, today, d.decisions);
      latest = r && 'notifyDays' in r.params ? addDays(factDate, numParam(r, 'notifyDays')) : p ? addMonths(factDate, numParam(p, 'months')) : null;
    }
    return {
      id, title: def.title, aim: def.aim, who: def.who, todo: def.todo, questions, templates: def.templates ?? [],
      law: [...rules, ...(def.articles ?? []).flatMap((a) => articles.find((x) => x.id === a) ?? [])],
      points: mine, earliest: when?.earliest ?? null, latest,
      state: mine.some((p) => p.status === 'breach') ? 'breach' : open || waiting ? 'todo' : doubt ? 'check' : 'done',
    };
  });
  const current = steps.find((s) => s.state === 'todo' || (!audit && s.state === 'breach'))?.id ?? null;
  return { mode: audit ? 'audit' : 'prepare', steps, current, conflicts: plan?.conflicts ?? [], done: steps.filter((s) => s.state === 'done' || s.state === 'check').length };
}

// ───────────────────────── Avis motivé ─────────────────────────

export type Verdict = 'compliant' | 'reserved' | 'breach' | 'incomplete';
export interface Opinion {
  verdict: Verdict;
  title: Text2;
  summary: Text2;
  /** Manquements, du plus grave au moins grave. */
  breaches: Point[];
  /** Points non établis ou discutés. */
  doubts: Point[];
  respected: Point[];
  /** Points déclarés respectés dont la pièce n'est pas marquée comme disponible. */
  unproven: Text2[];
  effects: Law[];
  /** Textes non officiels utilisés, sans accord de l'utilisateur. */
  unofficial: number;
}
const RANK: Record<Severity, number> = { essential: 0, medium: 1, formal: 2 };

export function opinionOf(d: Draft, path: Path, today: string, book: RuleBook): Opinion {
  const points = path.steps.flatMap((s) => s.points).sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  const breaches = points.filter((p) => p.status === 'breach');
  const doubts = points.filter((p) => p.status === 'unknown' || p.status === 'open');
  const respected = points.filter((p) => p.status === 'ok');
  const proofs = evidenceFor(d), has = (id: string): boolean => d.evidence?.[id] === 'have';
  const unproven = respected.flatMap((p): Text2[] => {
    if (p.id === 'cause') return proofs.some((e) => e.group === 'cause' && has(e.id)) ? [] : [p.title];
    const id = PROOF_OF[p.id];
    return id && proofs.some((e) => e.id === id) && !has(id) ? [p.title] : [];
  });
  const essential = (list: Point[]): boolean => list.some((p) => p.severity === 'essential');
  const empty = points.length === 0;
  const verdict: Verdict = essential(breaches) ? 'breach'
    : empty || doubts.some((p) => p.severity === 'essential' && p.status === 'unknown') ? 'incomplete'
      : breaches.some((p) => p.severity === 'medium') || doubts.length > 0 || unproven.length > 0 ? 'reserved' : 'compliant';

  const audit = path.mode === 'audit';
  const [title, summary] = ({
    breach: audit
      ? [t('الطرد غير مطابق للإجراءات', 'Licenciement non conforme'), t('شرط جوهري واحد على الأقل لم يُحترم أو لم يثبت. يمكن للمحكمة أن تعتبر الطرد تعسفيا.', "Au moins une condition essentielle n'est pas respectée ou pas établie. Le tribunal peut juger le licenciement abusif.")]
      : [t('لا تطرد الآن', 'Ne licenciez pas maintenant'), t('شرط جوهري واحد على الأقل غير متوفر. عالجه قبل أي قرار.', "Au moins une condition essentielle manque. Régularisez-la avant toute décision.")],
    incomplete: [t('لا يمكن إبداء رأي بعد', 'Avis impossible à ce stade'), t('معطيات جوهرية ناقصة. أجب عن الأسئلة المذكورة أسفله ثم عد إلى هنا.', 'Des informations essentielles manquent. Complétez les points ci-dessous.')],
    reserved: audit
      ? [t('مطابق مع تحفظات', 'Conforme avec réserves'), t('لا خرق جوهري ظاهر، لكن نقاطا ثانوية أو أدلة ناقصة قد يستعملها الخصم.', "Aucun manquement essentiel apparent, mais des points secondaires ou des preuves absentes peuvent servir l'adversaire.")]
      : [t('الشروط الجوهرية متوفرة مع تحفظات', 'Conditions essentielles réunies, avec réserves'), t('عالج النقاط الباقية قبل إمضاء القرار.', 'Réglez les points restants avant de signer.')],
    compliant: audit
      ? [t('مطابق حسب المعطيات المدخلة', 'Conforme selon les données saisies'), t('كل نقاط الفحص محترمة ولها أدلة مسجلة.', 'Tous les points contrôlés sont respectés et leurs preuves enregistrées.')]
      : [t('الملف جاهز للقرار', 'Dossier prêt pour la décision'), t('اعرضه على المحامي قبل الإمضاء.', "Soumettez-le à l'avocat avant de signer.")],
  } satisfies Record<Verdict, [Text2, Text2]>)[verdict];

  const day = text(d, 'terminationDate') ?? today;
  const effect = (topic: string): Law[] => {
    const r = resolveRule(book, topic, d.agreement, day, d.decisions);
    return r ? [law(r)] : [];
  };
  const is = (id: string): boolean => breaches.some((p) => p.id === id);
  // Le motif économique sans avis et l'abandon sans mise en demeure touchent la cause elle-même.
  const noCause = ['cause', 'economic.opinion', 'abandonment.call', 'absence', 'once', 'protected.opinion'].some(is);
  const effects = [
    ...(noCause ? effect('damages.abusive') : essential(breaches) || breaches.some((p) => p.severity === 'medium' && p.id !== 'notice.observed') ? effect('damages.procedural') : []),
    ...(is('council.held') ? effect('council.omission') : []),
    ...(is('notice.observed') ? effect('notice.indemnity') : []),
  ];
  const used = new Set(points.flatMap((p) => (p.law && p.law.status !== 'official' && d.decisions[p.law.id]?.decision !== 'accept' ? [p.law.id] : [])));
  return { verdict, title, summary, breaches, doubts, respected, unproven, effects, unofficial: used.size };
}
