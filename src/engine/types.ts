/** Texte bilingue : toute chaîne montrée à l'utilisateur existe dans les deux langues. */
export interface Text2 {
  ar: string;
  fr: string;
}

/** `undefined` signifie « je ne sais pas » : ce n'est jamais traité comme un « non ». */
export type Tri = boolean | undefined;

export type RuleStatus = 'official' | 'official-old' | 'secondary' | 'unverified';
export type Confidence = 'high' | 'medium' | 'low';
export type Severity = 'essential' | 'medium' | 'formal';
export type Motive = 'fault' | 'abandonment' | 'economic' | 'other';

export interface Rule {
  id: string;
  pack: string;
  topic: string;
  article: Text2;
  source: string;
  status: RuleStatus;
  validFrom: string | null;
  validTo: string | null;
  params: Record<string, unknown>;
  text: Text2;
}

export interface PackMatch {
  activity: string;
  minEmployees?: number;
  confidence: Confidence;
  reason: Text2;
}

export interface Pack {
  id: string;
  name: Text2;
  selectable: boolean;
  default?: boolean;
  fallback: string | null;
  matches: PackMatch[];
}

export interface CheckDef {
  id: string;
  topic: string;
  motives: Motive[];
  phase: 'before' | 'decision';
  severity: Severity;
  title: Text2;
  fix: Text2;
}

export interface Source extends Text2 {
  url: string;
  consulted: string;
}

export interface RuleBook {
  packs: Map<string, Pack>;
  rules: Rule[];
  checks: CheckDef[];
  sources: Record<string, Source>;
}

/** Acceptation ou rejet explicite d'une règle non officielle, daté et conservé dans le dossier. */
export interface Decision {
  decision: 'accept' | 'reject';
  date: string;
  note?: string;
}

export interface WageLine {
  label: string;
  amount: string;
  /** Remboursement de frais : exclu de l'assiette. */
  expense?: boolean;
}

export type Criterion =
  | 'qualification'
  | 'seniority'
  | 'age'
  | 'wage'
  | 'family'
  | 'pension'
  | 'procedure'
  | 'circumstances';

export interface CaseFile {
  id: string;
  agreement: string;
  decisions?: Record<string, Decision>;
  options?: {
    dayDivisor?: 26 | 30;
    yearFraction?: 'complete' | 'prorata';
    /** Notes de 0 (favorable à l'employeur) à 1 (favorable au salarié). */
    criteria?: Partial<Record<Criterion, number>>;
    weights?: Partial<Record<Criterion, number>>;
  };
  establishment: { activity: string; employees?: number; hasCouncil?: Tri };
  worker: { hireDate: string; category: 'worker' | 'admin'; protectedRep?: Tri };
  contract: { type: 'CDI' | 'CDD'; endDate?: string; inTrial?: boolean; exceptional?: Tri; written?: Tri };
  wage: { lastMonth: WageLine[]; average12?: string };
  event: {
    motive: Motive;
    factDate?: string;
    terminationDate?: string;
    causeProven?: Tri;
    graveFault?: Tri;
    lawsuitDate?: string;
  };
  procedure: {
    explanationsGiven?: Tri;
    explanationsWritten?: Tri;
    suspensionDate?: string;
    councilConvenedDate?: string;
    councilHeld?: Tri;
    councilExemption?: 'final-conviction' | 'flagrante-delicto';
    councilDate?: string;
    summonsSentDate?: string;
    summonsReceivedDate?: string;
    summonsRegistered?: Tri;
    fileRequested?: Tri;
    fileGiven?: Tri;
    defenceAllowed?: Tri;
    rapporteurNeutral?: Tri;
    minutesSigned?: Tri;
    decisionDate?: string;
    decisionWritten?: Tri;
    reasonsStated?: Tri;
    noticeGiven?: Tri;
    noticeLetterDate?: string;
    noticeRegistered?: Tri;
    resumeCallMade?: Tri;
    inspectorOpinion?: Tri;
    economicOpinion?: Tri;
  };
  paid?: { notice?: string; gratuity?: string };
  otherClaims?: { label: string; amount: string }[];
}

export type CheckStatus = 'ok' | 'breach' | 'unknown' | 'open' | 'na';

export interface CheckResult {
  id: string;
  status: CheckStatus;
  severity: Severity;
  phase: 'before' | 'decision';
  title: Text2;
  detail: Text2;
  fix: Text2;
  rule: Rule | null;
}

export interface Variant {
  label: Text2;
  min: bigint;
  max: bigint;
}

export interface AmountItem {
  id: string;
  label: Text2;
  rules: Rule[];
  /** Étapes de calcul, dans l'ordre : données, formule, résultat, plafond. */
  steps: Text2[];
  /** Lectures possibles quand le texte est muet (diviseur, fraction d'année…). */
  variants: Variant[];
  min: bigint;
  likely: bigint;
  max: bigint;
  paid: bigint;
  /** Règles non officielles que l'utilisateur n'a pas encore acceptées. */
  pending: string[];
}

export interface Totals {
  min: bigint;
  likely: bigint;
  max: bigint;
}

export interface Reading {
  id: string;
  title: Text2;
  items: AmountItem[];
  excluded: { label: Text2; reason: Text2 }[];
  indicative: Totals;
  /** `null` tant qu'une règle non officielle utilisée n'est pas acceptée. */
  final: Totals | null;
  pending: string[];
}

export interface Scenario {
  id: string;
  title: Text2;
  match: 'yes' | 'possible' | 'no';
  readings: Reading[];
}

export interface Estimate {
  ok: boolean;
  errors: Text2[];
  alerts: Text2[];
  seniorityMonths: number;
  monthlyWage: bigint;
  scenarios: Scenario[];
}
