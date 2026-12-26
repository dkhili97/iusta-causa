/** Sanctions antérieures : degré et effacement selon la convention du dossier. */
import { addMonths } from '../engine/dates.ts';
import { numParam } from '../engine/rules.ts';
import type { Rule, Text2 } from '../engine/types.ts';
import type { Sanction, SanctionKind } from './questions.ts';

export const SANCTIONS: Record<SanctionKind, { label: Text2; degree: 1 | 2 }> = {
  verbal: { label: { ar: 'إنذار شفاهي', fr: 'Avertissement verbal' }, degree: 1 },
  warning: { label: { ar: 'إنذار كتابي', fr: 'Avertissement écrit' }, degree: 1 },
  blame: { label: { ar: 'توبيخ', fr: 'Blâme' }, degree: 1 },
  short: { label: { ar: 'إيقاف قصير (درجة أولى)', fr: 'Mise à pied courte (1er degré)' }, degree: 1 },
  long: { label: { ar: 'إيقاف (درجة ثانية)', fr: 'Mise à pied (2e degré)' }, degree: 2 },
  demotion: { label: { ar: 'حط من الدرجة أو الصنف', fr: 'Rétrogradation' }, degree: 2 },
};

/** Date d'effacement, ou `null` si une autre sanction est intervenue avant ou si aucun texte ne la fixe. */
export function erasedOn(s: Sanction, all: Sanction[], rule: Rule | null): string | null {
  if (!rule) return null;
  const end = addMonths(s.date, 12 * numParam(rule, SANCTIONS[s.kind].degree === 1 ? 'firstYears' : 'secondYears'));
  return all.some((x) => x.id !== s.id && x.date > s.date && x.date <= end) ? null : end;
}
