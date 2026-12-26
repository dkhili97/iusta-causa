import { isDate } from './dates.ts';
import type { CheckDef, Confidence, Decision, Pack, Rule, RuleBook, RuleStatus, Source, Text2 } from './types.ts';

const STATUSES: readonly RuleStatus[] = ['official', 'official-old', 'secondary', 'unverified'];

const isText = (t: unknown): t is Text2 => {
  const x = t as Text2 | undefined;
  return typeof x?.ar === 'string' && x.ar !== '' && typeof x.fr === 'string' && x.fr !== '';
};
const isBound = (d: unknown): boolean => d === null || (typeof d === 'string' && isDate(d));

function ruleError(r: Rule, sources: Record<string, Source>, seen: Set<string>): string | null {
  if (!r.id || seen.has(r.id)) return 'identifiant absent ou en double';
  if (!r.topic) return 'sujet absent';
  if (!STATUSES.includes(r.status)) return `degré de vérification inconnu « ${r.status} »`;
  if (!sources[r.source]) return `source inconnue « ${r.source} »`;
  if (!isBound(r.validFrom) || !isBound(r.validTo)) return 'période de validité invalide';
  if (!isText(r.text) || !isText(r.article)) return 'texte ou article absent dans une des deux langues';
  if (typeof r.params !== 'object' || r.params === null) return 'paramètres absents';
  return null;
}

export interface RawPack {
  pack: Pack;
  rules: Omit<Rule, 'pack'>[];
}
export interface RawRules {
  sources: Record<string, Source>;
  checks: { checks: CheckDef[] };
  /** Nom de fichier → contenu. */
  packs: Record<string, RawPack>;
}

/** Contrôle et assemble les règles, sans accès au disque : utilisable dans la fenêtre comme dans les tests. */
export function buildRuleBook(raw: RawRules): RuleBook {
  const { sources, checks: { checks } } = raw;
  const packs = new Map<string, Pack>();
  const rules: Rule[] = [];
  const seen = new Set<string>();

  for (const file of Object.keys(raw.packs).sort()) {
    const { pack, rules: list } = raw.packs[file] as RawPack;
    if (!pack?.id || packs.has(pack.id) || !isText(pack.name)) throw new Error(`${file} : convention invalide`);
    packs.set(pack.id, pack);
    for (const entry of list) {
      const rule: Rule = { ...entry, pack: pack.id };
      const error = ruleError(rule, sources, seen);
      if (error) throw new Error(`${file} / ${rule.id} : ${error}`);
      seen.add(rule.id);
      rules.push(rule);
    }
  }
  for (const p of packs.values()) {
    if (p.fallback && !packs.has(p.fallback)) throw new Error(`${p.id} : convention de repli inconnue`);
  }
  return { packs, rules, checks, sources };
}

/** Convention choisie, puis ses replis, puis la jurisprudence. */
function chain(book: RuleBook, packId: string): string[] {
  const out: string[] = [];
  for (let id: string | null = packId; id && !out.includes(id); ) {
    const p: Pack | undefined = book.packs.get(id);
    if (!p) throw new Error(`convention inconnue : ${id}`);
    out.push(id);
    id = p.fallback;
  }
  for (const p of book.packs.values()) if (!p.selectable && !out.includes(p.id)) out.push(p.id);
  return out;
}

/** Règle applicable à une date donnée, ou `null`. Une règle rejetée par l'utilisateur est ignorée. */
export function resolveRule(
  book: RuleBook,
  topic: string,
  packId: string,
  date: string,
  decisions: Record<string, Decision> = {},
): Rule | null {
  for (const id of chain(book, packId)) {
    const found = book.rules.find(
      (r) =>
        r.pack === id &&
        r.topic === topic &&
        (r.validFrom === null || r.validFrom <= date) &&
        (r.validTo === null || r.validTo >= date) &&
        decisions[r.id]?.decision !== 'reject',
    );
    if (found) return found;
  }
  return null;
}

export function numParam(rule: Rule, key: string): number {
  const v = rule.params[key];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw new Error(`${rule.id} : paramètre « ${key} » invalide`);
  return v;
}

export interface Suggestion {
  /** Convention présélectionnée (décision D-06). */
  initial: string;
  suggested: { pack: string; confidence: Confidence; reason: Text2 }[];
  warning: Text2 | null;
}

/** `chosen` : convention retenue dans le dossier ; l'avertissement compare la suggestion à ce choix. */
export function suggestPack(
  book: RuleBook,
  est: { activity: string; employees?: number | undefined },
  chosen?: string,
): Suggestion {
  const initial = [...book.packs.values()].find((p) => p.default)?.id ?? 'code';
  const suggested: Suggestion['suggested'] = [];
  let unknownSize = false;
  for (const p of book.packs.values()) {
    for (const m of p.matches) {
      if (m.activity !== est.activity) continue;
      if (m.minEmployees !== undefined && est.employees === undefined) unknownSize = true;
      else if ((est.employees ?? 0) >= (m.minEmployees ?? 0)) {
        suggested.push({ pack: p.id, confidence: m.confidence, reason: m.reason });
      }
    }
  }
  let warning: Text2 | null = null;
  if (unknownSize) {
    warning = { ar: 'أدخل عدد الأجراء: اختيار الاتفاقية يتوقف عليه.', fr: "Indiquez l'effectif : le choix de la convention en dépend." };
  } else if (suggested.length === 0) {
    warning = {
      ar: 'لا توجد اتفاقية قطاعية مبرمجة لهذا النشاط وهذا العدد. تثبّت من النظام المنطبق.',
      fr: 'Aucune convention sectorielle programmée pour cette activité et cet effectif. Vérifiez le régime applicable.',
    };
  } else if (!suggested.some((s) => s.pack === (chosen ?? initial))) {
    const name = book.packs.get(suggested[0]?.pack ?? '')?.name;
    warning = {
      ar: `قد تنطبق اتفاقية أخرى على هذا النشاط: ${name?.ar}.`,
      fr: `Une autre convention peut s'appliquer à cette activité : ${name?.fr}.`,
    };
  }
  return { initial, suggested, warning };
}
