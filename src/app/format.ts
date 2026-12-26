import { formatMoney } from '../engine/money.ts';
import { UNKNOWN, type Answer, type Question } from './questions.ts';

export type Lang = 'ar' | 'fr';

export function amount(x: bigint): string {
  const [d = '0', m = '000'] = formatMoney(x).split('.');
  return `${d.replace(/\B(?=(\d{3})+$)/g, '\u202f')}.${m}`;
}
export const showDate = (iso: string): string => iso.split('-').reverse().join('/');
/** Dates ISO présentes dans un texte du moteur, ramenées à la forme jour/mois/année. */
export const showDates = (text: string): string => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, showDate);

export function answerText(q: Question, a: Answer | undefined, lang: Lang): string {
  const say = (ar: string, fr: string): string => (lang === 'ar' ? ar : fr);
  if (a === undefined || a === '') return '';
  if (a === UNKNOWN) return say('لا أعرف', 'Inconnu');
  if (typeof a === 'boolean') return a ? say('نعم', 'Oui') : say('لا', 'Non');
  if (Array.isArray(a)) return a.filter((l) => l.amount).map((l) => `${l.label || say('عنصر', 'Élément')}${say(': ', '\u00a0: ')}${l.amount}`).join(say('، ', ', '));
  if (q.kind === 'date') return showDate(a);
  return q.options?.find((o) => o.value === a)?.label[lang] ?? a;
}
