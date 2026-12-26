/** Audiences, jugements et délais de recours d'un dossier. */
import { addDays, diffDays } from '../engine/dates.ts';
import { appealDeadline } from '../engine/deadlines.ts';
import type { RuleBook, Text2 } from '../engine/types.ts';
import type { CourtStage, Draft, Ruling, Verdict } from './questions.ts';

const t = (ar: string, fr: string): Text2 => ({ ar, fr });
export const STAGES: Record<CourtStage, Text2> = {
  conciliation: t('محاولة الصلح', 'Conciliation'), first: t('الطور الابتدائي', 'Première instance'), appeal: t('الاستئناف', 'Appel'), cassation: t('التعقيب', 'Cassation'),
};
export const VERDICTS: Record<Verdict, Text2> = {
  rejected: t('رفض دعوى الغرامة', 'Dommages-intérêts rejetés'), limited: t('غرامة خرق الإجراءات فقط', 'Indemnité pour vice de procédure seul'),
  abusive: t('طرد تعسفي وغرامة كاملة', 'Licenciement abusif, réparation entière'), settled: t('صلح مسجل', 'Conciliation actée'), other: t('حكم آخر', 'Autre décision'),
};

export interface CourtEvent {
  id: string;
  kind: 'hearing' | 'ruling' | 'appeal';
  date: string;
  label: Text2;
  note?: string;
  /** Encore à traiter : figure à l'agenda. */
  open: boolean;
}

/** Échéance de recours contre une décision notifiée, ou `null` s'il n'y en a pas. */
export function recourse(r: Ruling, book: RuleBook): ReturnType<typeof appealDeadline> | null {
  if (!r.notifiedOn || r.stage === 'cassation' || r.verdict === 'settled') return null;
  return appealDeadline(book, r.stage === 'first' ? 'appeal.delay' : 'cassation.delay', r.notifiedOn, []);
}

/** Toutes les dates judiciaires du dossier, dans l'ordre. */
export function courtEvents(d: Draft, _today: string, book: RuleBook): CourtEvent[] {
  const out: CourtEvent[] = [];
  for (const h of d.hearings ?? []) {
    const note = [h.time, h.court, h.result ?? h.note].filter(Boolean).join(' - ');
    out.push({ id: h.id, kind: 'hearing', date: h.date, label: { ar: `جلسة: ${STAGES[h.stage].ar}`, fr: `Audience : ${STAGES[h.stage].fr}` }, ...(note ? { note } : {}), open: !h.result });
  }
  for (const r of d.rulings ?? []) {
    out.push({ id: r.id, kind: 'ruling', date: r.date, label: { ar: `حكم: ${VERDICTS[r.verdict].ar}`, fr: `Décision : ${VERDICTS[r.verdict].fr}` }, open: false });
    const limit = recourse(r, book);
    if (limit) {
      out.push({ id: `${r.id}-limit`, kind: 'appeal', date: limit.deadline, open: !r.settled,
        label: r.stage === 'first' ? t('آخر أجل للاستئناف', "Dernier jour pour faire appel") : t('آخر أجل للتعقيب', 'Dernier jour pour se pourvoir en cassation') });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Points de procédure à surveiller (art. 202 et 207 C. trav.). */
export function courtWarnings(d: Draft): Text2[] {
  const out: Text2[] = [];
  const talks = (d.hearings ?? []).filter((h) => h.stage === 'conciliation').map((h) => h.date).sort();
  if (talks.length > 3) out.push(t('أكثر من تأخيرين للتصالح: الفصل 207 يسمح باثنين فقط.', "Plus de deux renvois pour conciliation : l'article 207 n'en admet que deux."));
  if (talks.some((x, i) => i > 0 && diffDays(talks[i - 1] as string, x) > 15)) out.push(t('بين جلستي صلح أكثر من 15 يوما، وهو الحد في الفصل 207.', "Plus de 15 jours entre deux séances de conciliation, limite de l'article 207."));
  return out;
}

/** Jours affichés par le calendrier d'un mois, semaines complètes à partir du lundi. */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const back = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: Math.ceil((back + days) / 7) * 7 }, (_, i) => addDays(first, i - back));
}
export function shiftMonth(month: string, by: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
