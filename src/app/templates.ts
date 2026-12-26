/** Modèles de documents, décrits en données. Chaque mention obligatoire dit d'où vient l'obligation. */
import type { Text2 } from '../engine/types.ts';
import type { Block, Doc } from './document.ts';
import { showDate, type Lang } from './format.ts';
import { UNKNOWN, type Draft, type SavedDoc } from './questions.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });

/** `topics` : règle de la convention du dossier. `rules` : règle ou article précis. Aucun : usage pratique, pas de texte lu. */
export interface Basis { topics?: string[]; rules?: string[] }
export interface TemplateField {
  id: string;
  label: Text2;
  kind: 'text' | 'long' | 'date' | 'money';
  required?: boolean;
  basis?: Basis;
  /** Réponse du questionnaire reprise au départ. */
  from?: string;
}
export type TemplateGroup = 'facts' | 'council' | 'decision' | 'end' | 'defence';
export interface Template {
  id: string;
  group: TemplateGroup;
  title: Text2;
  when: Text2;
  mistakes: Text2[];
  fields: TemplateField[];
  body: Record<Lang, string>;
}

export const GROUPS: { id: TemplateGroup; title: Text2 }[] = [
  { id: 'facts', title: t('الوقائع والإثبات', 'Faits et preuves') },
  { id: 'council', title: t('مجلس التأديب', 'Conseil de discipline') },
  { id: 'decision', title: t('القرارات والمراسلات', 'Décisions et courriers') },
  { id: 'end', title: t('نهاية العلاقة', 'Fin de la relation') },
  { id: 'defence', title: t('الدفاع', 'Défense') },
];

type Extra = Omit<TemplateField, 'id' | 'label' | 'kind'>;
const f = (id: string, ar: string, fr: string, kind: TemplateField['kind'] = 'text', extra: Extra = {}): TemplateField => ({ id, label: t(ar, fr), kind, ...extra });
const must = (basis?: Basis, from?: string): Extra => ({ required: true, ...(basis ? { basis } : {}), ...(from ? { from } : {}) });

/** Champs d'identité : saisis une fois, repris dans tous les documents du dossier. */
export const IDENTITY = ['company', 'companyAddress', 'signer', 'city', 'worker', 'workerAddress', 'job'];
const company = f('company', 'اسم المؤسسة', "Nom de l'entreprise", 'text', must());
const signer = f('signer', 'الممضي وصفته', 'Signataire et qualité', 'text', must());
const city = f('city', 'مكان التحرير', 'Fait à', 'text', must());
const worker = f('worker', 'اسم العامل', 'Nom du salarié', 'text', must());
const address = f('workerAddress', 'عنوان العامل', 'Adresse du salarié', 'text', must());
const job = f('job', 'خطة العامل', 'Emploi occupé');
const factDate = (extra: Extra = {}): TemplateField => f('factDate', 'تاريخ الواقعة', 'Date des faits', 'date', { from: 'factDate', ...extra });

const letter = (ar: string, fr: string): Record<Lang, string> => ({
  ar: `{company}\nإلى السيد(ة) {worker}\n${ar}\n\nحُرر في {city} بتاريخ {today}\n|| {signer}`,
  fr: `{company}\nÀ l'attention de {worker}\n${fr}\n\nFait à {city}, le {today}\n|| {signer}`,
});

export const TEMPLATES: Template[] = [
  { id: 'questionnaire', group: 'facts', title: t('استجواب كتابي', 'Questionnaire écrit'),
    when: t('قبل كل عقوبة، حال العلم بالواقعة.', 'Avant toute sanction, dès la connaissance des faits.'),
    mistakes: [t('كتابة حكم مسبق بدل سؤال محدد.', 'Affirmer la faute au lieu de poser une question précise.'), t('عدم الاحتفاظ بوصل تسليم أو برفض ممضى من شاهدين.', "Ne pas conserver de récépissé, ni de constat de refus signé par deux témoins.")],
    fields: [company, worker, job, factDate(must()), f('facts', 'الوقائع المنسوبة', 'Faits reprochés', 'long', must({ topics: ['explanations'] })), f('replyBy', 'آخر أجل للرد', 'Réponse attendue au plus tard le', 'date', { basis: { topics: ['explanations'] } }), signer, city],
    body: letter(
      'الخطة: {job}\n# استجواب كتابي\nنُسبت إليكم الوقائع التالية بتاريخ {factDate}:\n{facts}\nندعوكم إلى تقديم شروحكم كتابيا، في أجل أقصاه {replyBy}، وإرفاقها بكل وثيقة ترونها مفيدة.\nهذا الاستجواب ليس عقوبة، وغايته تمكينكم من حق الرد.\n## جواب العامل\n……………………………………………………………………………………\n……………………………………………………………………………………\nتاريخ التسلّم وإمضاء العامل: ……………………',
      'Emploi : {job}\n# Questionnaire écrit\nLes faits suivants vous sont reprochés, à la date du {factDate} :\n{facts}\nNous vous invitons à fournir vos explications par écrit, au plus tard le {replyBy}, avec toute pièce que vous jugez utile.\nCe questionnaire n\'est pas une sanction ; il vous permet d\'exercer votre droit de réponse.\n## Réponse du salarié\n……………………………………………………………………………………\n……………………………………………………………………………………\nDate de remise et signature du salarié : ……………………') },
  { id: 'incident', group: 'facts', title: t('تقرير في الواقعة', 'Rapport sur les faits'),
    when: t('يحرره من عاين الواقعة أو المسؤول المباشر، في يومها.', "Rédigé le jour même par le témoin direct ou le responsable."),
    mistakes: [t('الخلط بين ما شوهد وما قيل.', 'Mêler ce qui a été vu et ce qui a été rapporté.'), t('تحرير التقرير بعد أشهر أو بتاريخ سابق.', 'Rédiger des mois après, ou antidater.')],
    fields: [company, f('author', 'محرر التقرير وصفته', 'Rédacteur et fonction', 'text', must()), worker, factDate(must()), f('place', 'المكان والساعة', 'Lieu et heure', 'text', must()), f('facts', 'ما وقع، بالتسلسل', 'Déroulement des faits', 'long', must()), f('harm', 'الضرر أو الأثر على العمل', 'Préjudice ou effet sur le travail', 'long'), f('witnesses', 'الحاضرون', 'Personnes présentes', 'long'), city],
    body: { ar: '{company}\n# تقرير في واقعة\nالمحرر: {author}\nالعامل المعني: {worker}\nتاريخ الواقعة: {factDate}. المكان والساعة: {place}\n## الوقائع كما عاينتها\n{facts}\n## الأثر\n{harm}\n## الحاضرون\n{witnesses}\n\nحُرر في {city} بتاريخ {today}\n|| {author}', fr: "{company}\n# Rapport sur les faits\nRédacteur : {author}\nSalarié concerné : {worker}\nDate des faits : {factDate}. Lieu et heure : {place}\n## Faits constatés personnellement\n{facts}\n## Conséquences\n{harm}\n## Personnes présentes\n{witnesses}\n\nFait à {city}, le {today}\n|| {author}" } },
  { id: 'finding', group: 'facts', title: t('محضر معاينة', 'Procès-verbal de constat'),
    when: t('لتثبيت حالة مادية: نقص، إتلاف، أثر، باب مكسور.', 'Pour fixer un état matériel : manquant, dégradation, trace.'),
    mistakes: [t('استنتاج المسؤول بدل وصف ما يُرى.', "Désigner un responsable au lieu de décrire."), t('عدم إرفاق الصور أو أرقام القطع.', 'Oublier photos et références.')],
    fields: [company, f('author', 'المعاينون وصفاتهم', 'Auteurs du constat et fonctions', 'long', must()), f('findingDate', 'تاريخ المعاينة', 'Date du constat', 'date', must()), f('place', 'المكان والساعة', 'Lieu et heure', 'text', must()), f('observations', 'ما عوين', 'Constatations', 'long', must()), f('attachments', 'المرفقات', 'Pièces jointes', 'long'), city],
    body: { ar: '{company}\n# محضر معاينة\nالمعاينون:\n{author}\nبتاريخ {findingDate}، المكان والساعة: {place}\n## المعاينات\n{observations}\n## المرفقات\n{attachments}\n\nحُرر في {city} بتاريخ {today}\n|| إمضاء المعاينين', fr: '{company}\n# Procès-verbal de constat\nAuteurs :\n{author}\nLe {findingDate}, lieu et heure : {place}\n## Constatations\n{observations}\n## Pièces jointes\n{attachments}\n\nFait à {city}, le {today}\n|| Signature des auteurs' } },
  { id: 'witness', group: 'facts', title: t('شهادة شاهد', 'Attestation de témoin'),
    when: t('يحررها الشاهد بنفسه وباختياره عن وقائع حضرها.', 'Rédigée librement par le témoin sur ce qu’il a vu.'),
    mistakes: [t('إملاء الشهادة أو توحيد صياغتها بين الشهود.', 'Dicter le texte ou utiliser la même rédaction pour tous.'), t('نقل كلام الغير.', 'Rapporter des propos entendus.')],
    fields: [f('witness', 'اسم الشاهد', 'Nom du témoin', 'text', must()), f('witnessId', 'رقم بطاقة التعريف', "N° de carte d'identité", 'text', must()), f('witnessJob', 'خطته وعلاقته بالطرفين', 'Fonction et lien avec les parties', 'text', must()), factDate(must()), f('facts', 'ما شاهده الشاهد بنفسه', 'Faits vus personnellement', 'long', must()), city],
    body: { ar: '# شهادة\nأنا الممضي أسفله {witness}، صاحب بطاقة التعريف عدد {witnessId}، {witnessJob}، أشهد بما يلي:\nبتاريخ {factDate}:\n{facts}\nحررت هذه الشهادة باختياري، وأعلم أنها قد تُقدم إلى المحكمة.\n\nحُرر في {city} بتاريخ {today}\n|| إمضاء الشاهد', fr: "# Attestation\nJe soussigné(e) {witness}, carte d'identité n° {witnessId}, {witnessJob}, atteste ce qui suit :\nLe {factDate} :\n{facts}\nJ'établis cette attestation librement et sais qu'elle peut être produite en justice.\n\nFait à {city}, le {today}\n|| Signature du témoin" } },

  { id: 'suspension', group: 'council', title: t('قرار إيقاف تحفظي', 'Mise à pied conservatoire'),
    when: t('عند خطأ جسيم يستوجب إبعاد العامل في انتظار المجلس.', "En cas de faute grave imposant l'éloignement avant le conseil."),
    mistakes: [t('تقديمه كعقوبة.', 'La présenter comme une sanction.'), t('ترك أجل دعوة المجلس أو أجل الشهر يمر.', 'Laisser passer le délai de convocation du conseil ou le mois.'), t('ممثل العمال: نسيان إعلامه خلال 3 أيام برسالة مضمونة الوصول (الفصل 167).', "Représentant du personnel : oublier de l'aviser sous 3 jours par recommandé (art. 167).")],
    fields: [company, worker, f('suspensionDate', 'تاريخ بداية الإيقاف', 'Début de la suspension', 'date', must({ topics: ['suspension.max'] }, 'suspensionDate')), f('reasons', 'أسباب الإيقاف', 'Motifs', 'long', must()), signer, city],
    body: letter('# قرار إيقاف تحفظي عن العمل\nنعلمكم بإيقافكم تحفظيا عن العمل ابتداء من {suspensionDate} للأسباب التالية:\n{reasons}\nهذا الإجراء مؤقت وليس عقوبة. يُعرض ملفكم على مجلس التأديب في الآجال، ويُبلّغ إليكم القرار النهائي.', "# Mise à pied conservatoire\nNous vous informons de votre suspension provisoire à compter du {suspensionDate}, pour les motifs suivants :\n{reasons}\nCette mesure est provisoire et ne constitue pas une sanction. Votre dossier sera soumis au conseil de discipline dans les délais et la décision définitive vous sera notifiée.") },
  { id: 'rapporteur', group: 'council', title: t('تعيين مقرر', 'Désignation du rapporteur'),
    when: t('قبل جلسة المجلس، من بين أعضائه.', 'Avant la séance, parmi les membres du conseil.'),
    mistakes: [t('تعيين من عاين الواقعة أو كان طرفا فيها.', 'Désigner un témoin ou une personne impliquée.')],
    fields: [company, f('rapporteur', 'اسم المقرر وصفته', 'Nom et qualité du rapporteur', 'text', must({ topics: ['council.rapporteur'] })), worker, f('councilDate', 'تاريخ الجلسة', 'Date de la séance', 'date', must(undefined, 'councilDate')), signer, city],
    body: { ar: '{company}\n# تعيين مقرر لمجلس التأديب\nعُين السيد(ة) {rapporteur} مقررا في ملف السيد(ة) {worker}، المعروض على جلسة {councilDate}.\nيصرح المقرر بأن لا علاقة مباشرة له بالقضية. ويتولى دراسة الملف وتحرير التقرير والمحضر.\n\nحُرر في {city} بتاريخ {today}\n|| {signer} || المقرر', fr: "{company}\n# Désignation du rapporteur\n{rapporteur} est désigné(e) rapporteur dans le dossier de {worker}, soumis à la séance du {councilDate}.\nLe rapporteur déclare n'avoir aucun lien direct avec l'affaire. Il étudie le dossier et rédige le rapport et le procès-verbal.\n\nFait à {city}, le {today}\n|| {signer} || Le rapporteur" } },
  { id: 'summons', group: 'council', title: t('استدعاء أمام مجلس التأديب', 'Convocation devant le conseil de discipline'),
    when: t('برسالة مضمونة الوصول مع الإعلام بالبلوغ، مع يوم احتياط فوق الأجل.', "Par recommandé avec accusé de réception, avec un jour de marge au-delà du délai."),
    mistakes: [t('احتساب الأجل من الإرسال لا من التسلّم.', "Compter le délai depuis l'envoi et non la réception."), t('السهو عن ذكر حق الاطلاع والاستعانة.', "Omettre l'accès au dossier et l'assistance.")],
    fields: [company, worker, address, f('councilDate', 'تاريخ الجلسة', 'Date de la séance', 'date', must({ topics: ['council.summons'] }, 'councilDate')), f('place', 'الساعة والمكان', 'Heure et lieu', 'text', must({ topics: ['council.summons'] })), f('facts', 'الأفعال المنسوبة', 'Faits reprochés', 'long', must()), signer, city],
    body: letter('العنوان: {workerAddress}\nرسالة مضمونة الوصول مع الإعلام بالبلوغ\n# استدعاء للحضور أمام مجلس التأديب\nندعوكم إلى الحضور أمام مجلس التأديب يوم {councilDate}، {place}، للنظر في الأفعال التالية:\n{facts}\nلكم:\n- الاطلاع على ملفكم والحصول على نسخة منه ومن تقرير المقرر حال طلبها.\n- تقديم دفاعكم كتابيا أو شفويا.\n- الاستعانة بزميل أو بممثل نقابي أو بمحام.', "Adresse : {workerAddress}\nLettre recommandée avec accusé de réception\n# Convocation devant le conseil de discipline\nVous êtes convoqué(e) devant le conseil de discipline le {councilDate}, {place}, pour les faits suivants :\n{facts}\nVous pouvez :\n- consulter votre dossier et en obtenir copie, ainsi que du rapport, sur simple demande ;\n- présenter votre défense par écrit ou oralement ;\n- vous faire assister par un collègue, un représentant syndical ou un avocat.") },
  { id: 'fileReceipt', group: 'council', title: t('وصل تسليم ملف', 'Récépissé de remise du dossier'),
    when: t('عند تسليم العامل نسخة من ملفه.', 'Lors de la remise de la copie du dossier.'),
    mistakes: [t('كتابة «الملف كاملا» دون تعداد الوثائق.', '« Dossier complet » sans énumérer les pièces.')],
    fields: [company, worker, f('items', 'الوثائق المسلمة', 'Pièces remises', 'long', must({ topics: ['council.file'] })), signer, city],
    body: { ar: '{company}\n# وصل تسليم ملف\nتسلّم السيد(ة) {worker} نسخة من الوثائق التالية:\n{items}\n\nحُرر في {city} بتاريخ {today}\n|| {signer} || إمضاء العامل', fr: '{company}\n# Récépissé de remise du dossier\n{worker} reconnaît avoir reçu copie des pièces suivantes :\n{items}\n\nFait à {city}, le {today}\n|| {signer} || Signature du salarié' } },
  { id: 'minutes', group: 'council', title: t('محضر مجلس التأديب', 'Procès-verbal du conseil de discipline'),
    when: t('أثناء الجلسة، ويمضيه كل الأعضاء في نهايتها.', 'Pendant la séance, signé par tous les membres à la fin.'),
    mistakes: [t('إمضاء ناقص أو لاحق.', 'Signatures manquantes ou tardives.'), t('إغفال أقوال العامل أو من يساعده.', "Omettre les déclarations du salarié ou de son assistant.")],
    fields: [company, f('councilDate', 'تاريخ الجلسة', 'Date de la séance', 'date', must({ topics: ['council.minutes'] }, 'councilDate')), f('place', 'الساعة والمكان', 'Heure et lieu', 'text', must()), f('members', 'الأعضاء الحاضرون وصفاتهم', 'Membres présents et qualités', 'long', must({ topics: ['council.minutes', 'council.body'] })), worker, f('presence', 'حضور العامل ومن يساعده', 'Présence du salarié et assistance', 'text', must({ topics: ['council.defence'] })), f('facts', 'الأفعال المعروضة', 'Faits examinés', 'long', must()), f('debates', 'المداولات وأقوال العامل', 'Débats et déclarations', 'long', must({ topics: ['council.minutes'] })), f('conclusion', 'ما انتهى إليه المجلس', 'Conclusion du conseil', 'long', must({ topics: ['council.minutes'] })), city],
    body: { ar: '{company}\n# محضر مجلس التأديب\nانعقد المجلس يوم {councilDate}، {place}، في ملف السيد(ة) {worker}.\n## الحاضرون\n{members}\nالعامل: {presence}\n## الأفعال\n{facts}\n## المداولات\n{debates}\n## رأي المجلس\n{conclusion}\n\nحُرر في {city} بتاريخ {today}\n|| ممثلو المؤجر || ممثلو العملة', fr: "{company}\n# Procès-verbal du conseil de discipline\nLe conseil s'est réuni le {councilDate}, {place}, dans le dossier de {worker}.\n## Présents\n{members}\nSalarié : {presence}\n## Faits\n{facts}\n## Débats\n{debates}\n## Avis du conseil\n{conclusion}\n\nFait à {city}, le {today}\n|| Représentants de l'employeur || Représentants du personnel" } },
  { id: 'opinion', group: 'council', title: t('رأي مجلس التأديب', 'Avis du conseil de discipline'),
    when: t('بعد الجلسة، قبل قرار المؤجر.', "Après la séance, avant la décision de l'employeur."),
    mistakes: [t('تقديم الرأي كأنه قرار: القرار للمؤجر.', "Présenter l'avis comme une décision : elle revient à l'employeur.")],
    fields: [company, worker, f('councilDate', 'تاريخ الجلسة', 'Date de la séance', 'date', must({ topics: ['council.opinion'] }, 'councilDate')), f('opinion', 'الرأي وتعليله', 'Avis et motifs', 'long', must({ topics: ['council.opinion'] })), f('votes', 'نتيجة التصويت', 'Résultat du vote'), city],
    body: { ar: '{company}\n# رأي مجلس التأديب\nبعد جلسة {councilDate} في ملف السيد(ة) {worker}، أبدى المجلس الرأي التالي:\n{opinion}\nالتصويت: {votes}\nهذا رأي، والقرار للمؤجر.\n\nحُرر في {city} بتاريخ {today}\n|| أعضاء المجلس', fr: "{company}\n# Avis du conseil de discipline\nAprès la séance du {councilDate} dans le dossier de {worker}, le conseil émet l'avis suivant :\n{opinion}\nVote : {votes}\nIl s'agit d'un avis ; la décision appartient à l'employeur.\n\nFait à {city}, le {today}\n|| Les membres du conseil" } },

  { id: 'warning', group: 'decision', title: t('إنذار كتابي', 'Avertissement écrit'),
    when: t('خطأ لا يبرر الطرد. وهو أساس مهم إن تكرر الخطأ.', 'Faute ne justifiant pas un licenciement ; utile en cas de récidive.'),
    mistakes: [t('معاقبة الفعل نفسه مرة ثانية لاحقا.', 'Sanctionner de nouveau les mêmes faits plus tard.'), t('وقائع غامضة أو دون تاريخ.', 'Faits vagues ou non datés.')],
    fields: [company, worker, factDate(must()), f('facts', 'الوقائع', 'Faits', 'long', must()), f('expected', 'المطلوب مستقبلا', 'Comportement attendu', 'long'), signer, city],
    body: letter('# إنذار كتابي\nبتاريخ {factDate} صدرت عنكم الأفعال التالية:\n{facts}\nبعد الاطلاع على شروحكم، نوجه إليكم هذا الإنذار، وندعوكم إلى:\n{expected}', '# Avertissement\nLe {factDate}, les faits suivants ont été relevés :\n{facts}\nAprès examen de vos explications, nous vous adressons cet avertissement et vous demandons :\n{expected}') },
  { id: 'resumeCall', group: 'decision', title: t('تنبيه بالرجوع إلى العمل', 'Mise en demeure de reprendre le travail'),
    when: t('حال غياب دون ترخيص، قبل اعتباره تركا للمركز.', "Dès l'absence non autorisée, avant de conclure à l'abandon."),
    mistakes: [t('إرساله إلى عنوان قديم أو دون إعلام بالبلوغ.', 'Envoi à une ancienne adresse ou sans accusé de réception.'), t('اعتبار الغياب استقالة مباشرة.', "Assimiler d'emblée l'absence à une démission.")],
    fields: [company, worker, address, f('absentSince', 'متغيب منذ', 'Absent depuis le', 'date', must({ topics: ['abandonment.call'] }, 'factDate')), f('returnBy', 'الالتحاق قبل', 'Reprise au plus tard le', 'date', must({ topics: ['abandonment.call'] })), signer, city],
    body: letter('العنوان: {workerAddress}\nرسالة مضمونة الوصول مع الإعلام بالبلوغ\n# تنبيه بالرجوع إلى العمل\nلاحظنا تغيبكم عن العمل منذ {absentSince} دون ترخيص ودون تبرير بلغنا.\nندعوكم إلى استئناف عملكم في أجل أقصاه {returnBy}، أو إلى تقديم ما يبرر غيابكم كتابيا في الأجل نفسه.\nإن لم تلتحقوا ولم تجيبوا، تُتخذ في شأنكم الإجراءات القانونية.', "Adresse : {workerAddress}\nLettre recommandée avec accusé de réception\n# Mise en demeure de reprendre le travail\nNous constatons votre absence depuis le {absentSince}, sans autorisation ni justification reçue.\nNous vous demandons de reprendre votre poste au plus tard le {returnBy}, ou de justifier votre absence par écrit dans le même délai.\nÀ défaut de reprise ou de réponse, la procédure légale sera engagée.") },
  { id: 'notice', group: 'decision', title: t('إعلام مسبق بإنهاء العقد', 'Lettre de préavis'),
    when: t('إنهاء عقد غير محدد المدة دون خطأ فادح.', 'Rupture d’un CDI sans faute grave.'),
    mistakes: [t('مدة أقل من شهر.', "Durée inférieure à un mois."), t('رسالة دون أسباب.', 'Lettre sans motifs.')],
    fields: [company, worker, address, f('endDate', 'تاريخ انتهاء العقد', 'Fin du contrat', 'date', must({ topics: ['notice.period'] }, 'terminationDate')), f('reasons', 'أسباب الإنهاء', 'Motifs', 'long', must({ rules: ['CT-14TER'] })), signer, city],
    body: letter('العنوان: {workerAddress}\nرسالة مضمونة الوصول\n# إعلام مسبق بإنهاء عقد الشغل\nنعلمكم بإنهاء عقد شغلكم، وينتهي العمل به في {endDate}، للأسباب التالية:\n{reasons}\nيرخص لكم في التغيب كامل النصف الثاني من مدة الإعلام للبحث عن شغل آخر، دون تخفيض في الأجر.', "Adresse : {workerAddress}\nLettre recommandée\n# Préavis de rupture du contrat\nNous vous notifions la rupture de votre contrat de travail, qui prendra fin le {endDate}, pour les motifs suivants :\n{reasons}\nVous êtes autorisé(e) à vous absenter pendant toute la seconde moitié du préavis pour rechercher un emploi, sans réduction de salaire.") },
  { id: 'dismissal', group: 'decision', title: t('رسالة طرد معللة', 'Lettre de licenciement motivée'),
    when: t('بعد استكمال الإجراءات فقط، ومراجعة المحامي.', "Une fois la procédure achevée et le dossier relu par l'avocat."),
    mistakes: [t('أسباب عامة مثل «سوء السلوك» دون وقائع وتواريخ.', 'Motifs généraux sans faits ni dates.'), t('ذكر سبب لم يُعرض على المجلس.', "Invoquer un motif non soumis au conseil."), t('إضافة أسباب بعد الرسالة.', 'Ajouter des motifs après la lettre.')],
    fields: [company, worker, address, f('reasons', 'أسباب الطرد: وقائع وتواريخ', 'Motifs : faits et dates', 'long', must({ rules: ['CT-14TER'] })), f('steps', 'الإجراءات المتبعة وتواريخها', 'Procédure suivie et dates', 'long', must()), f('endDate', 'تاريخ مفعول القرار', "Date d'effet", 'date', must(undefined, 'terminationDate')), f('dues', 'المستحقات والوثائق المسلمة', 'Sommes et documents remis', 'long'), signer, city],
    body: letter('العنوان: {workerAddress}\nرسالة مضمونة الوصول مع الإعلام بالبلوغ\n# إعلام بقرار الطرد\nقررنا إنهاء عقد شغلكم ابتداء من {endDate}، للأسباب التالية:\n{reasons}\n## الإجراءات المتبعة\n{steps}\n## المستحقات\n{dues}', "Adresse : {workerAddress}\nLettre recommandée avec accusé de réception\n# Notification de licenciement\nNous avons décidé de mettre fin à votre contrat à compter du {endDate}, pour les motifs suivants :\n{reasons}\n## Procédure suivie\n{steps}\n## Sommes dues\n{dues}") },
  { id: 'inspection', group: 'decision', title: t('مراسلة تفقدية الشغل', "Lettre à l'inspection du travail"),
    when: t('قبل طرد ممثل للعمال، أو قبل طرد اقتصادي.', "Avant de licencier un représentant du personnel ou pour motif économique."),
    mistakes: [t('توجيه ملف الممثل إلى التفقدية المحلية بدل المدير العام.', "Adresser le dossier d'un représentant à l'inspection locale au lieu du directeur général."), t('اتخاذ القرار قبل الرأي.', "Décider avant l'avis.")],
    fields: [company, f('recipient', 'المرسل إليه', 'Destinataire', 'text', must({ topics: ['protected.opinion', 'economic.opinion'] })), worker, f('request', 'الموضوع والوقائع والأسباب', 'Objet, faits et motifs', 'long', must({ topics: ['protected.opinion', 'economic.opinion'] })), f('attachments', 'المؤيدات', 'Pièces jointes', 'long'), signer, city],
    body: { ar: '{company}\nإلى: {recipient}\n# طلب رأي مسبق\nالموضوع: مشروع إنهاء عقد السيد(ة) {worker}\n{request}\nنطلب منكم إبداء رأيكم في الأجل القانوني، ونضع أنفسنا على ذمتكم لكل بيان.\n## المؤيدات\n{attachments}\n\nحُرر في {city} بتاريخ {today}\n|| {signer}', fr: "{company}\nÀ : {recipient}\n# Demande d'avis préalable\nObjet : projet de rupture du contrat de {worker}\n{request}\nNous sollicitons votre avis dans le délai légal et restons à votre disposition pour toute précision.\n## Pièces jointes\n{attachments}\n\nFait à {city}, le {today}\n|| {signer}" } },

  { id: 'certificate', group: 'end', title: t('شهادة عمل', 'Certificat de travail'),
    when: t('عند انتهاء العقد، مهما كان سببه.', 'À la fin du contrat, quel qu’en soit le motif.'),
    mistakes: [t('ذكر سبب الطرد أو تقييم سلبي.', 'Indiquer le motif de rupture ou une appréciation négative.'), t('ربط تسليمها بإمضاء وصل.', "Subordonner la remise à la signature d'un reçu.")],
    fields: [company, worker, f('hireDate', 'تاريخ الدخول', "Date d'entrée", 'date', must({ rules: ['A-27'] }, 'hireDate')), f('endDate', 'تاريخ الخروج', 'Date de sortie', 'date', must({ rules: ['A-27'] }, 'terminationDate')), { ...job, required: true, basis: { rules: ['A-27'] } }, f('jobs', 'الأعمال المتداولة ومدة كل منها', 'Emplois successifs et périodes', 'long', { basis: { rules: ['A-27'] } }), signer, city],
    body: { ar: '{company}\n# شهادة عمل\nنشهد بأن السيد(ة) {worker} عمل لدينا من {hireDate} إلى {endDate}، بصفة {job}.\nالأعمال المتداولة ومدتها:\n{jobs}\nسُلمت هذه الشهادة لاستعمالها عند الحاجة.\n\nحُرر في {city} بتاريخ {today}\n|| {signer}', fr: "{company}\n# Certificat de travail\nNous certifions que {worker} a travaillé dans notre entreprise du {hireDate} au {endDate}, en qualité de {job}.\nEmplois successifs et périodes :\n{jobs}\nCertificat délivré pour servir et valoir ce que de droit.\n\nFait à {city}, le {today}\n|| {signer}" } },
  { id: 'balance', group: 'end', title: t('تصفية حساب', 'Solde de tout compte'),
    when: t('عند دفع المستحقات النهائية.', 'Lors du paiement des sommes finales.'),
    mistakes: [t('الظن بأنها تُسقط حق العامل في الغرامة: لم نجد نصا مقروءا يقر ذلك.', "Croire qu'il éteint l'action du salarié : aucun texte lu ne le dit."), t('مبلغ جملي دون تفصيل.', 'Montant global sans détail.')],
    fields: [company, worker, f('endDate', 'تاريخ انتهاء العقد', 'Fin du contrat', 'date', must(undefined, 'terminationDate')), f('items', 'العناصر ومبالغها (سطر لكل عنصر)', 'Éléments et montants (un par ligne)', 'long', must()), f('total', 'المجموع (د)', 'Total (D)', 'money', must()), f('payment', 'طريقة الدفع', 'Mode de paiement'), signer, city],
    body: { ar: '{company}\n# تصفية حساب\nالعامل: {worker}. انتهاء العقد: {endDate}\n## العناصر\n{items}\nالمجموع: {total} د. طريقة الدفع: {payment}\nيشهد العامل بتسلّم المبلغ المذكور مقابل العناصر المفصلة أعلاه دون غيرها.\n\nحُرر في {city} بتاريخ {today}\n|| {signer} || إمضاء العامل', fr: "{company}\n# Solde de tout compte\nSalarié : {worker}. Fin du contrat : {endDate}\n## Éléments\n{items}\nTotal : {total} D. Mode de paiement : {payment}\nLe salarié reconnaît avoir reçu cette somme pour les seuls éléments détaillés ci-dessus.\n\nFait à {city}, le {today}\n|| {signer} || Signature du salarié" } },
  { id: 'settlement', group: 'end', title: t('اتفاق صلح', 'Accord transactionnel'),
    when: t('بعد وقوع الإنهاء والنزاع، لا قبله.', 'Après la rupture et la naissance du litige, jamais avant.'),
    mistakes: [t('تنازل مسبق عن حق المطالبة: ممنوع بالفصل 23.', "Renonciation anticipée : interdite par l'article 23."), t('إهمال الصلح أمام تفقدية الشغل في الطرد الاقتصادي: محضره له قوة تنفيذية (الفصل 21-11).', "Négliger l'accord devant l'inspection en cas de motif économique : son procès-verbal a force exécutoire (art. 21-11)."), t('الاكتفاء بهذا النموذج: لم نجد نصا مقروءا يضبط بيانات الصلح المباشر أو أثره. يراجعه المحامي وجوبا.', "S'en tenir à ce modèle : aucun texte lu ne fixe les mentions ni l'effet d'une transaction directe. Relecture par l'avocat indispensable.")],
    fields: [company, worker, f('endDate', 'تاريخ إنهاء العقد', 'Date de rupture', 'date', must({ rules: ['CT-23'] }, 'terminationDate')), f('dispute', 'موضوع النزاع', 'Objet du litige', 'long', must()), f('amount', 'مبلغ الصلح (د)', 'Montant (D)', 'money', must()), f('payment', 'أجل وطريقة الدفع', 'Échéance et mode de paiement', 'text', must()), f('concessions', 'تنازلات كل طرف', 'Concessions de chaque partie', 'long', must()), signer, city],
    body: { ar: '# اتفاق صلح\nبين {company}، يمثلها {signer}، والسيد(ة) {worker}.\nانتهت علاقة الشغل في {endDate}، ونشأ بين الطرفين النزاع التالي:\n{dispute}\nاتفق الطرفان، بعد مهلة للتفكير وبحرية، على ما يلي:\n- تدفع المؤسسة مبلغا قدره {amount} د. {payment}\n- تنازلات الطرفين:\n{concessions}\nلا يشمل هذا الاتفاق إلا النزاع المذكور أعلاه.\n\nحُرر في {city} بتاريخ {today}، في نظيرين\n|| {signer} || إمضاء العامل', fr: "# Accord transactionnel\nEntre {company}, représentée par {signer}, et {worker}.\nLa relation de travail a pris fin le {endDate} et le litige suivant est né :\n{dispute}\nLes parties conviennent librement, après réflexion :\n- l'entreprise verse la somme de {amount} D. {payment}\n- concessions réciproques :\n{concessions}\nCet accord ne porte que sur le litige décrit ci-dessus.\n\nFait à {city}, le {today}, en deux exemplaires\n|| {signer} || Signature du salarié" } },

  { id: 'lawyer', group: 'defence', title: t('تقرير للمحامي', "Rapport à l'avocat"),
    when: t('عند رفع القضية أو قبل قرار مهم. يُلحق به التقرير الكامل للملف آليا.', "Dès l'action en justice ou avant une décision importante. Le rapport complet du dossier y est joint automatiquement."),
    mistakes: [t('إخفاء نقاط الضعف.', 'Taire les points faibles.'), t('إرسال معطيات لا يحتاجها.', 'Transmettre des données inutiles.')],
    fields: [company, f('recipient', 'المحامي', 'Avocat', 'text', must()), worker, f('summary', 'ملخص النزاع', 'Résumé du litige', 'long', must()), f('questions', 'الأسئلة المطروحة', 'Questions posées', 'long', must()), f('attachments', 'الوثائق المرفقة', 'Pièces jointes', 'long'), signer, city],
    body: { ar: '{company}\nإلى الأستاذ(ة) {recipient}\n# تقرير في ملف {worker}\n## ملخص\n{summary}\n## الأسئلة\n{questions}\n## المرفقات\n{attachments}\n\nحُرر في {city} بتاريخ {today}\n|| {signer}', fr: '{company}\nÀ Maître {recipient}\n# Rapport - dossier {worker}\n## Résumé\n{summary}\n## Questions\n{questions}\n## Pièces jointes\n{attachments}\n\nFait à {city}, le {today}\n|| {signer}' } },
];

/** Valeurs de départ : identité du dossier et réponses déjà données. Rien n'est inventé. */
export function startValues(tpl: Template, d: Draft, lang: Lang): Record<string, string> {
  const out: Record<string, string> = {};
  for (const x of tpl.fields) {
    const a = x.from ? d.answers[x.from] : d.identity?.[x.id];
    if (typeof a === 'string' && a !== '' && a !== UNKNOWN) out[x.id] = a;
  }
  if (tpl.id === 'dismissal' && d.answers['councilHeld'] === true && typeof d.answers['councilDate'] === 'string' && d.answers['councilDate'] !== UNKNOWN) {
    const on = showDate(d.answers['councilDate']);
    out['steps'] = lang === 'ar' ? `انعقد مجلس التأديب بتاريخ ${on}.` : `Le conseil de discipline s'est réuni le ${on}.`;
  }
  return out;
}

export const newDoc = (id: string, tpl: Template, d: Draft, lang: Lang, today: string): SavedDoc => ({ id, template: tpl.id, lang, values: startValues(tpl, d, lang), createdAt: today });

export interface Mention { field: TemplateField; ok: boolean }
/** Une mention est présente si le champ est rempli et si son repère figure encore dans le texte. */
export function mentionsOf(tpl: Template, values: Record<string, string>, text: string | undefined, lang: Lang): Mention[] {
  const body = text ?? tpl.body[lang];
  return tpl.fields.filter((x) => x.required).map((x) => ({ field: x, ok: Boolean(values[x.id]?.trim()) && body.includes(`{${x.id}}`) }));
}

const BLANK = '……………';

export function render(tpl: Template, values: Record<string, string>, lang: Lang, today: string, draft: boolean, text?: string): Doc {
  const dates = new Set(tpl.fields.filter((x) => x.kind === 'date').map((x) => x.id));
  // {today} est toujours la date réelle : une valeur saisie sous ce nom est ignorée.
  const value = (id: string): string => {
    if (id === 'today') return showDate(today);
    const v = values[id]?.trim() ?? '';
    return v === '' ? BLANK : dates.has(id) ? showDate(v) : v;
  };
  const blocks: Block[] = [];
  for (const raw of (text ?? tpl.body[lang]).split('\n')) {
    for (const line of raw.replace(/\{(\w+)\}/g, (_, id: string) => value(id)).split('\n')) {
      const s = line.trim();
      const last = blocks.at(-1);
      if (s === '') continue;
      if (s.startsWith('## ')) blocks.push({ kind: 'heading', text: s.slice(3) });
      else if (s.startsWith('# ')) blocks.push({ kind: 'title', text: s.slice(2) });
      else if (s.startsWith('||')) blocks.push({ kind: 'sign', items: s.split('||').map((x) => x.trim()).filter((x) => x !== '') });
      else if (s.startsWith('- ')) {
        if (last?.kind === 'list') last.items.push(s.slice(2));
        else blocks.push({ kind: 'list', items: [s.slice(2)] });
      } else blocks.push({ kind: 'p', text: s });
    }
  }
  return { title: tpl.title[lang], lang, createdOn: today, draft, blocks };
}
