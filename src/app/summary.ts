/** Synthèses affichées dans la liste et le volet latéral. Aucune règle de droit ici. */
import type { Evaluation } from '../engine/index.ts';
import type { CheckResult, Estimate, Rule, Scenario, Text2, Totals } from '../engine/types.ts';

/** Scénarios conformes aux faits ; à défaut, tous ceux qui restent possibles. */
export function relevantScenarios(e: Estimate): Scenario[] {
  const yes = e.scenarios.filter((s) => s.match === 'yes');
  return yes.length > 0 ? yes : e.scenarios.filter((s) => s.match === 'possible');
}

/** Fourchette globale du risque sur les scénarios pertinents, toutes lectures confondues. */
export function exposure(e: Estimate): Omit<Totals, 'likely'> | null {
  const totals = relevantScenarios(e).flatMap((s) => s.readings.map((r) => r.indicative));
  if (totals.length === 0) return null;
  return {
    min: totals.map((x) => x.min).reduce((a, b) => (a < b ? a : b)),
    max: totals.map((x) => x.max).reduce((a, b) => (a > b ? a : b)),
  };
}

export const issues = (checks: CheckResult[]): CheckResult[] => checks.filter((c) => c.status !== 'ok' && c.status !== 'na');

export interface NextDeadline {
  date: string;
  label: Text2;
  overdue: boolean;
}

export function nextDeadline(ev: Evaluation, today: string): NextDeadline | null {
  const step = ev.plan?.steps
    .filter((s) => s.latest !== null)
    .sort((a, b) => ((a.latest as string) < (b.latest as string) ? -1 : 1))[0];
  if (step?.latest) return { date: step.latest, label: step.title, overdue: step.latest < today };
  if (ev.claim?.state === 'running') {
    return { date: ev.claim.deadline, label: { ar: 'آخر يوم لقيام العامل', fr: "Dernier jour d'action du salarié" }, overdue: false };
  }
  return null;
}

/** Règles réellement mobilisées par le dossier, sans doublon : d'abord celles du calcul. */
export function usedRules(ev: Evaluation): { rule: Rule; inEstimate: boolean }[] {
  const out = new Map<string, { rule: Rule; inEstimate: boolean }>();
  for (const s of relevantScenarios(ev.estimate)) {
    for (const r of s.readings) for (const i of r.items) for (const rule of i.rules) out.set(rule.id, { rule, inEstimate: true });
  }
  for (const c of ev.checks) if (c.rule && c.status !== 'na' && !out.has(c.rule.id)) out.set(c.rule.id, { rule: c.rule, inEstimate: false });
  return [...out.values()];
}
