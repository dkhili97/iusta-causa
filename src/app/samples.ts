/** Dossiers entièrement fictifs, pour essayer l'application. */
import { addDays } from '../engine/dates.ts';
import { STATUS_ID } from './database.ts';
import { newDraft, type Answers, type Draft } from './questions.ts';

export function sampleDrafts(lang: 'ar' | 'fr', today: string, now: string, id: () => string): Draft[] {
  const pick = (ar: string, fr: string): string => (lang === 'ar' ? ar : fr);
  const wages = (amount: string): Answers['wages'] => [{ label: pick('الأجر الأساسي', 'Salaire de base'), amount }];
  const common: Answers = { motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, category: 'worker', protectedRep: false, absence: 'none', contractType: 'CDI', inTrial: false };
  const make = (title: string, status: string, priority: string, answers: Answers, tasks: Draft['tasks'] = []): Draft =>
    ({ ...newDraft(id(), now), title, answers, tasks, sample: true, props: { [STATUS_ID]: status, p_priority: priority } });
  return [
    make(pick('مثال 1: إيقاف قبل المجلس', 'Exemple 1 : suspension avant conseil'), 'active', 'high',
      { ...common, stage: 'before', hireDate: '2019-03-01', wages: wages('950'), causeProven: true, graveFault: true, explanationsGiven: true, explanationsWritten: true, suspended: true, suspensionDate: addDays(today, -1) },
      [{ id: id(), text: pick('جمع شهادات الحاضرين', 'Recueillir les témoignages'), due: addDays(today, 1), done: false }]),
    make(pick('مثال 2: طرد دون مجلس تأديب', 'Exemple 2 : licenciement sans conseil'), 'court', 'high',
      { ...common, stage: 'after', hireDate: '2015-06-15', wages: wages('1200'), average12: '1250', terminationDate: addDays(today, -60), causeProven: true, graveFault: false, councilHeld: false, exemption: 'none', noticeGiven: false, reasonsStated: true, decisionWritten: true },
      [{ id: id(), text: pick('إرسال الملف إلى المحامي', "Transmettre le dossier à l'avocat"), due: addDays(today, 5), done: false }]),
    make(pick('مثال 3: ترك مركز، ملف ناقص', 'Exemple 3 : abandon de poste, incomplet'), 'new', 'normal',
      { stage: 'before', motive: 'abandonment', activity: 'wholesale', employees: '35' }),
  ];
}
