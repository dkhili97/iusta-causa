/** Ce que la liste, le tableau de bord et la fiche savent d'un dossier. Calculé une fois par version du dossier. */
import { evaluateCase, type Evaluation } from '../engine/index.ts';
import type { RuleBook } from '../engine/types.ts';
import { courtEvents, type CourtEvent } from './court.ts';
import { toCase, visibleQuestions, type Converted, type Draft } from './questions.ts';
import { exposure, issues, nextDeadline, type NextDeadline } from './summary.ts';

export interface Facts {
  converted: Converted;
  /** Évaluation brute, même en erreur. */
  raw: Evaluation | null;
  /** Évaluation exploitable, sinon `null`. */
  ev: Evaluation | null;
  risk: { min: bigint; max: bigint } | null;
  next: NextDeadline | null;
  court: CourtEvent[];
  breaches: number;
  toCheck: number;
  answered: number;
  questions: number;
}

const cache = new WeakMap<Draft, { today: string; facts: Facts }>();

export function factsOf(d: Draft, today: string, book: RuleBook): Facts {
  const hit = cache.get(d);
  if (hit?.today === today) return hit.facts;
  const converted = toCase(d);
  const raw = converted.file && evaluateCase(converted.file, today, book);
  const ev = raw?.estimate.ok ? raw : null;
  const open = ev ? issues(ev.checks) : [];
  const breaches = open.filter((c) => c.status === 'breach').length;
  const visible = visibleQuestions(d.answers);
  const facts: Facts = {
    converted, raw, ev,
    risk: ev && exposure(ev.estimate),
    next: ev && nextDeadline(ev, today),
    court: courtEvents(d, today, book),
    breaches,
    toCheck: open.length - breaches,
    answered: visible.filter((q) => d.answers[q.id] !== undefined).length,
    questions: visible.length,
  };
  cache.set(d, { today, facts });
  return facts;
}
