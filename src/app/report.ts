/** Rapport complet du dossier, pour l'avocat ou la direction : ce que l'application sait, avec ses sources et ses lacunes. */
import caselawJson from '../../rules/caselaw.json' with { type: 'json' };
import type { RuleBook, Text2 } from '../engine/types.ts';
import { chancesOf, evidenceFor, opponentArguments } from './chances.ts';
import { courtEvents } from './court.ts';
import type { Block, Doc } from './document.ts';
import { factsOf } from './facts.ts';
import { amount, answerText, showDate, showDates, type Lang } from './format.ts';
import { buildPath, opinionOf, type Point, type StepState } from './path.ts';
import { visibleQuestions, type Draft } from './questions.ts';
import type { CaseLaw } from './library.ts';
import { UI, type UiKey } from './strings.ts';
import { relevantScenarios, usedRules } from './summary.ts';

const caselaw = caselawJson as CaseLaw;
const CHECK: Record<string, UiKey> = { ok: 'statusOk', breach: 'statusBreach', unknown: 'statusUnknown', open: 'statusOpen' };
const RULE: Record<string, UiKey> = { official: 'official', 'official-old': 'officialOld', secondary: 'secondary', unverified: 'unverified' };
const STEP: Record<StepState, UiKey> = { done: 'pathStateDone', breach: 'pathStateBreach', check: 'pathStateCheck', todo: 'pathStateTodo' };
const PROOF: Record<string, UiKey> = { have: 'proofHave', weak: 'proofWeak', missing: 'proofMissing' };

export function caseReport(d: Draft, lang: Lang, today: string, book: RuleBook): Doc {
  const t = (k: UiKey): string => UI[k][lang];
  const v = (x: Text2): string => showDates(x[lang]);
  const say = (ar: string, fr: string): string => (lang === 'ar' ? ar : fr);
  const span = (min: bigint, max: bigint): string => (min === max ? amount(min) : say(`من ${amount(min)} إلى ${amount(max)}`, `de ${amount(min)} à ${amount(max)}`));
  const colon = lang === 'ar' ? ': ' : '\u00a0: ';
  /** Un arrêt connu par un tiers est toujours signalé comme non lu. */
  const cite = (ids: string[]): string => ids.map((id) => {
    const c = caselaw.cases.find((x) => x.id === id);
    return c ? `${c.number} (${showDate(c.date)}${c.read === 'secondhand' ? say('، لم يُقرأ', ', non lu') : ''})` : id;
  }).join(say('، ', ', '));
  const { converted, ev, risk } = factsOf(d, today, book);
  const blocks: Block[] = [{ kind: 'title', text: `${say('تقرير الملف', 'Rapport du dossier')}${colon}${d.title || t('untitled')}` }];
  const h = (text: string): void => void blocks.push({ kind: 'heading', text });
  const p = (text: string): void => void blocks.push({ kind: 'p', text });
  const table = (head: string[], rows: string[][]): void => { if (rows.length > 0) blocks.push({ kind: 'table', head, rows }); };

  blocks.push({ kind: 'note', text: say('وثيقة عمل داخلية مبنية على المعطيات المدخلة، لا تعوض رأي المحامي.', "Document de travail interne établi d'après les données saisies ; il ne remplace pas l'avis d'un avocat.") });
  p(`${t('agreement')}${colon}${book.packs.get(d.agreement)?.name[lang] ?? d.agreement}`);
  if (risk) p(`${t('risk')}${colon}${span(risk.min, risk.max)} ${t('dinar')}`);
  if (converted.missing.length > 0) {
    h(t('missing'));
    blocks.push({ kind: 'list', items: converted.missing.map((q) => v(q.label)) });
  }

  h(say('المعطيات', 'Données du dossier'));
  table([say('السؤال', 'Question'), say('الجواب', 'Réponse')], visibleQuestions(d.answers).map((q) => [v(q.label), answerText(q, d.answers[q.id], lang)]).filter((r) => r[1] !== ''));

  if (ev) {
    h(t('checks'));
    table([t('checkName'), t('checkState'), t('checkDetail'), t('basis')], ev.checks.filter((c) => c.status !== 'na').map((c) => [v(c.title), t(CHECK[c.status] as UiKey), v(c.detail), c.rule ? v(c.rule.article) : '']));

    h(t('scenarios'));
    for (const s of relevantScenarios(ev.estimate)) for (const r of s.readings) {
      p(`${v(s.title)} - ${v(r.title)}${colon}${span(r.indicative.min, r.indicative.max)} ${t('dinar')}`);
      table([t('detail'), `${t('total')} (${t('dinar')})`, t('basis')], r.items.map((i) => [v(i.label), span(i.min, i.max), [...new Set(i.rules.map((x) => v(x.article)))].join(' / ')]));
    }
    if (ev.estimate.alerts.length > 0) blocks.push({ kind: 'list', items: ev.estimate.alerts.map(v) });

    const c = chancesOf(d, today, book);
    if (c.state === 'ready') {
      h(t('tabChances'));
      blocks.push({ kind: 'note', text: `${t('chancesNote')}${c.simulated ? ` ${t('chancesSimulated')}` : ''}` });
      p(`${t('confidence')}${colon}${t(({ high: 'confHigh', medium: 'confMedium', low: 'confLow' } as const)[c.confidence])}`);
      table([t('goal'), t('indicator'), say('المعنى', 'Sens')], c.goals.map((g) => [v(g.title), g.range ? `${g.range.low}\u00a0-\u00a0${g.range.high}` : t('statusNa'), v(g.meaning)]));
      for (const x of caselaw.trends.filter((y) => c.trends.includes(y.id))) {
        p(`${t('trends')}${colon}${v(x.title)}`);
        table([say('الاتجاه', 'Courant'), say('أثره', 'Effet'), t('libCases')], x.sides.map((s) => [v(s.label), v(s.effect), s.cases.length > 0 ? cite(s.cases) : t('noCase')]));
      }
    }
    const args = opponentArguments(d, today, book);
    if (args.length > 0) {
      h(t('arguments'));
      table([t('claim'), t('reply')], args.map((a) => [v(a.claim), `${v(a.reply)}${a.cases.length > 0 ? ` ${say('القرارات', 'Arrêts')}${colon}${cite(a.cases)}.` : ''}`]));
    }
  }

  h(t('evidence'));
  table([t('proofName'), t('checkState')], evidenceFor(d).map((e) => [v(e.label), d.evidence?.[e.id] ? t(PROOF[d.evidence[e.id] as string] as UiKey) : t('proofUnset')]));

  const events = courtEvents(d, today, book);
  if (events.length > 0) {
    h(t('tabCourt'));
    table([say('التاريخ', 'Date'), say('البيان', 'Objet')], events.map((e) => [showDate(e.date), `${v(e.label)}${e.note ? ` - ${e.note}` : ''}`]));
  }

  if (ev) {
    h(say('القواعد والمصادر', 'Règles et sources'));
    const used = usedRules(ev).map((u) => u.rule);
    table([t('basis'), t('checkState'), say('النص المختصر', 'Résumé'), t('source')], used.map((r) => [v(r.article), t(RULE[r.status] as UiKey), v(r.text), book.sources[r.source]?.[lang] ?? r.source]));
    // Les adresses sont à part : trop longues pour une colonne.
    p(say('روابط المصادر', 'Adresses des sources'));
    for (const s of new Set(used.map((r) => book.sources[r.source]))) if (s) blocks.push({ kind: 'note', text: s[lang] }, { kind: 'note', text: s.url });
  }
  return { title: say('تقرير الملف', 'Rapport du dossier'), lang, createdOn: today, draft: false, blocks };
}

/** Rapport d'audit : l'avis, ses motifs et leurs fondements, sans les données étrangères au contrôle. */
export function auditReport(d: Draft, lang: Lang, today: string, book: RuleBook): Doc {
  const t = (k: UiKey): string => UI[k][lang];
  const v = (x: Text2): string => showDates(x[lang]);
  const colon = lang === 'ar' ? ': ' : '\u00a0: ';
  const path = buildPath(d, today, book), o = opinionOf(d, path, today, book), { risk } = factsOf(d, today, book);
  const audit = path.mode === 'audit';
  const blocks: Block[] = [
    { kind: 'title', text: `${t('opinionReport')}${colon}${d.title || t('untitled')}` },
    { kind: 'note', text: t('opinionLimit') },
    { kind: 'p', text: `${t('agreement')}${colon}${book.packs.get(d.agreement)?.name[lang] ?? d.agreement}` },
    { kind: 'heading', text: `${t('opinionTitle')}${colon}${v(o.title)}` }, { kind: 'p', text: v(o.summary) },
  ];
  const points = (key: UiKey, list: Point[], fix: boolean): void => {
    if (list.length === 0) return;
    blocks.push({ kind: 'heading', text: t(key) }, {
      kind: 'table', head: [t('checkName'), t('checkState'), t('checkDetail'), t('basis')],
      rows: list.map((p) => [v(p.title), t(CHECK[p.status] as UiKey), fix ? `${v(p.detail)} ${v(p.fix)}` : v(p.detail), p.law ? `${v(p.law.article)} (${t(RULE[p.law.status] as UiKey)})` : '']),
    });
  };
  if (o.effects.length > 0 || (audit && risk)) {
    blocks.push({ kind: 'heading', text: t('opinionEffects') });
    if (o.effects.length > 0) blocks.push({ kind: 'list', items: o.effects.map((l) => `${v(l.article)}${colon}${v(l.text)}`) });
    if (audit && risk) blocks.push({ kind: 'p', text: `${t('opinionMoney')}${colon}${amount(risk.min)} - ${amount(risk.max)} ${t('dinar')}` });
  }
  points('opinionBreaches', o.breaches, !audit);
  points('opinionDoubts', o.doubts, !audit);
  if (o.unproven.length > 0) blocks.push({ kind: 'heading', text: t('opinionUnproven') }, { kind: 'list', items: o.unproven.map(v) });
  points('opinionOk', o.respected, false);
  blocks.push({ kind: 'heading', text: t('pathSteps') }, { kind: 'table', head: [t('planStep'), t('checkState')], rows: path.steps.map((s) => [v(s.title), t(STEP[s.state])]) });
  if (o.unofficial > 0) blocks.push({ kind: 'note', text: `${o.unofficial} ${t('opinionUnofficial')}.` });
  const laws = new Map([...path.steps.flatMap((s) => s.law), ...o.effects].map((l) => [l.id, l]));
  blocks.push({ kind: 'heading', text: t('pathLaw') }, { kind: 'table', head: [t('basis'), t('detail'), t('source')], rows: [...laws.values()].map((l) => [`${v(l.article)} (${t(RULE[l.status] as UiKey)})`, v(l.text), book.sources[l.source]?.[lang] ?? l.source]) });
  return { title: t('opinionReport'), lang, createdOn: today, draft: false, blocks };
}
