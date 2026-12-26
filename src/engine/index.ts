import { auditProcedure, readiness, type Readiness } from './audit.ts';
import { estimate } from './damages.ts';
import { buildPlan, claimStatus, type ClaimStatus, type Plan } from './deadlines.ts';
import { numParam, resolveRule, suggestPack, type Suggestion } from './rules.ts';
import type { CaseFile, CheckResult, Estimate, RuleBook } from './types.ts';

export * from './types.ts';
export { appealDeadline } from './deadlines.ts';
export { formatMoney, parseMoney } from './money.ts';
export { buildRuleBook, resolveRule, suggestPack } from './rules.ts';

export interface Evaluation {
  suggestion: Suggestion;
  estimate: Estimate;
  checks: CheckResult[];
  claim: ClaimStatus | null;
  /** Avant licenciement seulement. */
  readiness: Readiness | null;
  plan: Plan | null;
}

/** Loi n° 2025-9 : hors des cas admis, ou sans écrit pour un contrat conclu depuis, le CDD est un CDI. */
export function deemedIndefinite(book: RuleBook, f: CaseFile, asOf: string): boolean {
  if (f.contract.type !== 'CDD') return false;
  const rule = resolveRule(book, 'cdd.validity', f.agreement, f.event.terminationDate ?? asOf, f.decisions);
  if (!rule) return false;
  const writtenFrom = numParam(rule, 'writtenFrom');
  return f.contract.exceptional === false || (f.contract.written === false && Number(f.worker.hireDate.replaceAll('-', '')) >= writtenFrom);
}

/** Point d'entrée unique. Déterministe : la date du jour est toujours fournie par l'appelant. */
export function evaluateCase(input: CaseFile, asOf: string, book: RuleBook): Evaluation {
  const converted = deemedIndefinite(book, input, asOf);
  const f: CaseFile = converted ? { ...input, contract: { ...input.contract, type: 'CDI' } } : input;
  const suggestion = suggestPack(book, f.establishment, f.agreement);
  const result = estimate(book, f, asOf);
  if (!result.ok) return { suggestion, estimate: result, checks: [], claim: null, readiness: null, plan: null };
  if (converted) {
    result.alerts.unshift({
      ar: 'العقد مكتوب كمحدد المدة، لكن القانون عدد 9 لسنة 2025 يعتبره غير محدد المدة: حُسب على هذا الأساس.',
      fr: 'Contrat présenté comme CDD, mais réputé à durée indéterminée par la loi n° 2025-9 : calcul fait sur cette base.',
    });
  }
  const before = f.event.terminationDate === undefined;
  return {
    suggestion,
    estimate: result,
    checks: auditProcedure(book, f, asOf),
    claim: claimStatus(book, f, asOf),
    readiness: before ? readiness(book, f, asOf) : null,
    plan: before ? buildPlan(book, f, asOf) : null,
  };
}
