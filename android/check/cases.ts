/** Fabrique des dossiers fictifs et la réponse du moteur Windows, pour contrôler le moteur Android. Même graine, mêmes dossiers. */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { appealDeadline, evaluateCase } from '../../src/engine/index.ts';
import { loadRuleBook } from '../../src/engine/node.ts';
import type { CaseFile } from '../../src/engine/types.ts';
import articles from '../../rules/articles.json' with { type: 'json' };
import caselaw from '../../rules/caselaw.json' with { type: 'json' };
import glossary from '../../rules/glossary.json' with { type: 'json' };
import openPoints from '../../rules/open.json' with { type: 'json' };
import { chancesOf, compareSettlement, evidenceFor, opponentArguments, whatIf } from '../../src/app/chances.ts';
import { courtWarnings, monthGrid, shiftMonth } from '../../src/app/court.ts';
import { agenda, applyView, buildRow, computedColumns, defaultWorkspace, groupRows, parseWorkspace, type View } from '../../src/app/database.ts';
import { toDocx } from '../../src/app/docx.ts';
import { readExchange, recorded } from '../../src/app/exchange.ts';
import { factsOf } from '../../src/app/facts.ts';
import { signalsOf, syncSignals } from '../../src/app/feedback.ts';
import { describe } from '../../src/app/history.ts';
import { buildLibrary, searchLibrary, type Article, type CaseLaw, type Glossary } from '../../src/app/library.ts';
import { buildPath, opinionOf } from '../../src/app/path.ts';
import { isDraft, newDraft, QUESTIONS, type Answers, type Draft } from '../../src/app/questions.ts';
import { auditReport, caseReport } from '../../src/app/report.ts';
import { sampleDrafts } from '../../src/app/samples.ts';
import { erasedOn, SANCTIONS } from '../../src/app/sanctions.ts';
import { mentionsOf, newDoc, render, TEMPLATES } from '../../src/app/templates.ts';
import { resolveRule, numParam } from '../../src/engine/rules.ts';
import { writeData } from '../data.ts';

const out = process.argv[2] ?? join(import.meta.dirname, '..', '..', 'build', 'parity');
const count = Number(process.argv[3] ?? 6000);
mkdirSync(out, { recursive: true });
const book = loadRuleBook();
writeData(join(out, 'data.json'));

let seed = 20261226;
const rnd = (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T>(x: readonly T[]): T => x[Math.floor(rnd() * x.length)] as T;
const maybe = <T>(p: number, f: () => T): T | undefined => (rnd() < p ? f() : undefined);
const tri = (): boolean | undefined => pick([true, true, false, undefined]);
const int = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1));
const day = (from: string, a: number, b: number): string => new Date(Date.parse(`${from}T00:00:00Z`) + int(a, b) * 86_400_000).toISOString().slice(0, 10);
const money = (): string => pick([`${int(300, 6000)}`, `${int(300, 6000)}.${int(0, 9)}`, `${int(300, 6000)}.${String(int(0, 999)).padStart(3, '0')}`]);
const clean = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? String(v) : v)));

/** Un refus fait partie du résultat : les deux moteurs doivent refuser les mêmes dossiers. */
const attempt = (f: () => unknown): unknown => { try { return clean(f()); } catch { return { refused: true }; } };

const packs = [...book.packs.values()].filter((p) => p.selectable).map((p) => p.id);
const activities = [...new Set([...book.packs.values()].flatMap((p) => p.matches.map((m) => m.activity))), 'inconnue'];
const lines: string[] = [];
for (let i = 0; i < count; i++) {
  const today = day('2026-06-15', -400, 400), fact = day(today, -150, 0), susp = day(fact, 0, 10);
  const bad = rnd() < 0.03;
  const input: CaseFile = {
    id: `T${i}`, agreement: bad && rnd() < 0.2 ? 'absente' : pick(packs),
    decisions: Object.fromEntries(book.rules.filter(() => rnd() < 0.3).map((r) => [r.id, { decision: rnd() < 0.85 ? 'accept' : 'reject', date: today }])),
    options: {
      dayDivisor: pick([26, 30, undefined, undefined]), yearFraction: pick(['complete', 'prorata', undefined, undefined]),
      criteria: Object.fromEntries((['qualification', 'seniority', 'age', 'wage', 'family', 'pension', 'procedure', 'circumstances'] as const).filter(() => rnd() < 0.3).map((k) => [k, bad && rnd() < 0.2 ? 1.5 : pick([0, 0.25, 0.3, 0.5, 0.7, 1])])),
      weights: maybe(0.3, () => ({ age: pick([0, 0.5, 2]), wage: 3 })),
    } as CaseFile['options'],
    establishment: { activity: pick(activities), employees: maybe(0.85, () => pick([5, 19, 20, 39, 40, 100, 400])), hasCouncil: tri() },
    worker: { hireDate: bad && rnd() < 0.3 ? pick(['2026-02-30', '2030-01-01']) : pick([day(fact, -15000, -30), day('2025-06-01', -60, 200) < fact ? day('2025-06-01', -60, 0) : day(fact, -900, -40)]), category: pick(['worker', 'admin']), protectedRep: pick([true, false, false, undefined]) },
    contract: { type: pick(['CDI', 'CDI', 'CDD']), endDate: maybe(0.93, () => day(today, -60, 900)), inTrial: bad && rnd() < 0.2 ? true : undefined, exceptional: tri(), written: tri() },
    wage: { lastMonth: Array.from({ length: int(1, 3) }, (_, k) => ({ label: `l${k}`, amount: bad && rnd() < 0.2 ? pick(['1,5', '-3', '0']) : money(), expense: k > 0 && rnd() < 0.3 ? true : undefined })), average12: maybe(0.4, money) },
    event: { motive: pick(['fault', 'fault', 'abandonment', 'economic', 'other']), factDate: maybe(0.9, () => fact), terminationDate: maybe(0.65, () => day(fact, 1, 140)), causeProven: tri(), graveFault: tri(), lawsuitDate: maybe(0.25, () => day(fact, 30, 600)) },
    procedure: {
      explanationsGiven: tri(), explanationsWritten: tri(), suspensionDate: maybe(0.5, () => susp), councilConvenedDate: maybe(0.6, () => day(susp, 0, 8)), councilHeld: tri(),
      councilExemption: rnd() < 0.05 ? pick(['final-conviction', 'flagrante-delicto']) : undefined, councilDate: maybe(0.7, () => day(susp, 3, 45)), summonsSentDate: maybe(0.6, () => day(susp, 0, 25)), summonsReceivedDate: maybe(0.6, () => day(susp, 1, 30)),
      summonsRegistered: tri(), fileRequested: tri(), fileGiven: tri(), defenceAllowed: tri(), rapporteurNeutral: tri(), minutesSigned: tri(), decisionDate: maybe(0.6, () => day(susp, 5, 60)), decisionWritten: tri(), reasonsStated: tri(),
      noticeGiven: tri(), noticeLetterDate: maybe(0.4, () => day(fact, -20, 60)), noticeRegistered: tri(), resumeCallMade: tri(), inspectorOpinion: tri(), economicOpinion: tri(),
    } as CaseFile['procedure'],
    paid: maybe(0.3, () => ({ notice: money(), gratuity: maybe(0.5, money) })) as CaseFile['paid'],
    otherClaims: maybe(0.2, () => [{ label: 'congés / عطل', amount: money() }]) as CaseFile['otherClaims'],
  } as CaseFile;
  // Un aller-retour JSON retire les valeurs absentes : les deux moteurs lisent exactement le même texte.
  const same = JSON.parse(JSON.stringify(input)) as CaseFile;
  lines.push(JSON.stringify({ kind: 'engine', today, input: same, expected: attempt(() => evaluateCase(same, today, book)) }));
}
for (let i = 0; i < 400; i++) {
  const date = day('2026-01-01', -900, 900), topic = pick(['appeal.delay', 'cassation.delay'] as const), holidays = [day(date, 5, 30), day(date, 15, 70)];
  lines.push(JSON.stringify({ kind: 'appeal', input: { topic, date, holidays }, expected: clean(appealDeadline(book, topic, date, holidays)) }));
}

// ── Dossiers complets : réponses, preuves, audiences, sanctions, documents ──
const uuid = (): string => 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(rnd() * 16).toString(16));
const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
function draft(today: string): Draft {
  const fact = day(today, -200, 0), at = `${day(today, -300, 0)}T10:${int(10, 59)}:00.000Z`, answers: Answers = {}, full = rnd() < 0.75;
  const near: Record<string, () => string> = { hireDate: () => day(fact, -12000, -30), endDate: () => day(today, -30, 700), terminationDate: () => day(fact, 5, 160), factDate: () => fact, lawsuitDate: () => day(fact, 40, 600), councilDate: () => day(fact, 5, 40), summonsSentDate: () => day(fact, 1, 25), summonsReceivedDate: () => day(fact, 2, 30) };
  for (const q of QUESTIONS) {
    const p = rnd();
    if (p < (full && q.required ? 0 : full ? 0.12 : 0.4)) continue;
    if (p > 0.97) { answers[q.id] = pick(['unknown', '', q.kind === 'date' ? '2026-02-31' : 'unknown']); continue; }
    if (q.kind === 'tri') answers[q.id] = q.id === 'inTrial' ? rnd() < 0.05 : rnd() < 0.68;
    else if (q.kind === 'choice') answers[q.id] = q.id === 'contractType' ? pick(['CDI', 'CDI', 'CDI', 'CDD']) : q.id === 'motive' ? pick(['fault', 'fault', 'fault', 'abandonment', 'economic', 'other']) : pick(q.options as { value: string }[]).value;
    else if (q.kind === 'date') answers[q.id] = (near[q.id] ?? (() => day(fact, 0, 45)))();
    else if (q.kind === 'int') answers[q.id] = pick(['8', '19', '35', '120', '0040']);
    else if (q.kind === 'money') answers[q.id] = rnd() < 0.05 ? '12,5' : money();
    else answers[q.id] = [{ label: pick(['', 'Base', 'أجر']), amount: money() }, ...(rnd() < 0.4 ? [{ label: 'Prime', amount: pick(['', money()]) }] : []), ...(rnd() < 0.2 ? [{ label: 'Frais', amount: money(), expense: true }] : [])];
  }
  const d: Draft = { ...newDraft(uuid(), at), title: pick(['', 'Dossier A 10', 'ملف التجربة', 'Été <b> & "c"', 'dossier a 2']), agreement: pick(packs), answers, updatedAt: at.replace('.000', '.500') };
  d.decisions = Object.fromEntries(book.rules.filter(() => rnd() < 0.15).map((r) => [r.id, { decision: rnd() < 0.8 ? 'accept' as const : 'reject' as const, date: today }]));
  if (rnd() < 0.4) d.options = { dayDivisor: pick([26, 30] as const), criteria: { age: pick([0, 0.3, 1]), wage: 0.7 } };
  if (rnd() < 0.6) d.evidence = Object.fromEntries(evidenceFor(d).filter(() => rnd() < 0.7).map((e) => [e.id, pick(['have', 'have', 'weak', 'missing'] as const)]));
  if (rnd() < 0.5) d.props = { p_status: pick(['new', 'active', 'court', 'closed', 'absent']), p_priority: 'high' };
  if (rnd() < 0.3) d.notes = 'Voir تقرير  du 12';
  if (rnd() < 0.4) d.tasks = [{ id: 't1', text: 'Relire le dossier', due: day(today, -10, 40), done: rnd() < 0.3 }, { id: 't2', text: 'sans date', done: false }];
  if (rnd() < 0.3) d.settlement = { offer: money(), costs: pick(['', '250']) };
  if (rnd() < 0.4) d.hearings = Array.from({ length: int(1, 5) }, (_, i) => ({ id: `h${i}`, date: day(today, -60, 90), stage: pick(['conciliation', 'conciliation', 'first', 'appeal'] as const), ...(rnd() < 0.5 ? { time: '09:30', court: 'Tunis' } : {}), ...(rnd() < 0.3 ? { result: pick(['', 'renvoi']) } : {}), ...(rnd() < 0.3 ? { note: 'salle 2' } : {}) }));
  if (rnd() < 0.3) d.rulings = [{ id: 'r1', stage: pick(['first', 'appeal', 'cassation'] as const), date: day(today, -90, 0), verdict: pick(['rejected', 'limited', 'abusive', 'settled', 'other'] as const), ...(rnd() < 0.7 ? { notifiedOn: day(today, -20, 0) } : {}), ...(rnd() < 0.7 ? { amount: money(), estimate: { min: '2000', max: '4000' } } : {}), ...(rnd() < 0.3 ? { settled: true } : {}) }];
  if (rnd() < 0.5) d.sanctions = Array.from({ length: int(1, 3) }, (_, i) => ({ id: `s${i}`, kind: pick(Object.keys(SANCTIONS)) as keyof typeof SANCTIONS, date: day(fact, -900, 20), ...(rnd() < 0.6 ? { factDate: rnd() < 0.5 && typeof answers['factDate'] === 'string' && answers['factDate'] === fact ? fact : day(fact, -900, -1) } : {}), ...(rnd() < 0.5 ? { facts: 'retard' } : {}) }));
  if (rnd() < 0.6) d.identity = { company: 'Société fictive', signer: 'La direction', city: 'Sfax', worker: 'Salarié fictif', job: 'Agent' };
  return JSON.parse(JSON.stringify(d)) as Draft;
}

const every = Number(process.argv[4] ?? 900), columns = [...computedColumns(book), ...defaultWorkspace().properties];
const views: View[] = [...defaultWorkspace().views,
  { ...defaultWorkspace().views[0] as View, id: 'x1', match: 'any', filters: [{ prop: 'riskMax', op: 'gt', value: '9000' }, { prop: 'motive', op: 'not', value: 'fault' }], sorts: [{ prop: 'motive', desc: true }, { prop: 'riskMin', desc: false }] },
  { ...defaultWorkspace().views[0] as View, id: 'x2', filters: [{ prop: 'title', op: 'contains', value: 'dossier' }, { prop: 'hireDate', op: 'before', value: '2015-01-01' }], sorts: [{ prop: 'p_status', desc: false }] }];
let set: Draft[] = [];
for (let i = 0; i < every; i++) {
  const today = '2026-06-15', d = draft(today), id = (kind: string, input: unknown, f: () => unknown): void => void lines.push(JSON.stringify({ kind, today, input, expected: attempt(f) }));
  const goal = pick(['reject', 'limited', 'reduced'] as const), lang = pick(['ar', 'fr'] as const), tpl = pick(TEMPLATES), isDraftCopy = rnd() < 0.5;
  id('facts', d, () => factsOf(d, today, book));
  id('path', d, () => { const p = buildPath(d, today, book); return { path: p, opinion: opinionOf(d, p, today, book) }; });
  id('chances', d, () => ({ chances: chancesOf(d, today, book), arguments: opponentArguments(d, today, book), settlement: compareSettlement(factsOf(d, today, book).risk, d.settlement?.offer ?? '', d.settlement?.costs ?? '') }));
  id('whatIf', { d, goal }, () => whatIf(d, goal, today, book));
  id('report', { d, lang }, () => { const a = caseReport(d, lang, today, book), b = auditReport(d, lang, today, book); return { a, b, word: [sha(toDocx(a)), sha(toDocx(b))] }; });
  id('document', { d, lang, tpl: tpl.id, draft: isDraftCopy }, () => { const s = newDoc('x', tpl, d, lang, today), values = { ...s.values, facts: 'Ligne 1\n- a\n- b\n\n12/03 عربي 5', reasons: ' ' }, doc = render(tpl, values, lang, today, isDraftCopy); return { s, mentions: mentionsOf(tpl, values, undefined, lang), doc, word: sha(toDocx(doc)) }; });
  id('court', d, () => ({ warnings: courtWarnings(d), erased: (d.sanctions ?? []).map((s) => erasedOn(s, d.sanctions ?? [], resolveRule(book, 'sanction.erase', d.agreement, today, d.decisions)) ?? 'jamais') }));
  const before = draft(today), after = { ...d, id: before.id, updatedAt: before.updatedAt.replace(/T10:(\d\d)/, (_, m: string) => `T10:${String(Math.min(59, Number(m) + int(0, 20))).padStart(2, '0')}`) };
  const log = rnd() < 0.7 ? [{ at: before.updatedAt, changes: rnd() < 0.7 ? [{ path: 'title', from: 'ancien', to: before.title }, { path: 'answers.motive', to: 'fault' }] : [] }] : [];
  id('history', { before, after, log, lang }, () => { const entries = recorded(log, before, after); return { entries, lines: (entries[0]?.changes ?? []).map((c) => describe(c, lang, book, defaultWorkspace().properties)) }; });
  set.push(d);
  if (set.length === 30) {
    const drafts = set, search = pick(['', 'dossier', 'ملف', 'relire']);
    set = [];
    id('listing', { drafts, views, search, lang }, () => { const rows = drafts.map((x) => buildRow(x, defaultWorkspace().properties, today, book)); return { cells: rows.map((r) => r.cells), views: views.map((v) => applyView(rows, v, columns, today, search, lang).map((r) => r.draft.id)), groups: groupRows(rows, columns.find((c) => c.id === 'p_status')!).map((g) => g.rows.length), agenda: agenda(rows).map(({ draft: x, ...y }) => ({ ...y, label: typeof y.label === 'string' ? y.label : y.label[lang], id: x.id })) }; });
    id('feedback', { drafts }, () => { const s = signalsOf(drafts, today, book); return { signals: s, notes: syncSignals(syncSignals([], s.slice(3), '2026-01-01', '1'), s, today, '2') }; });
    id('exchange', { text: JSON.stringify({ format: 'iusta-causa', version: 1, at: today, cases: drafts, history: { [drafts[0]!.id]: log, autre: [] }, workspace: null }) }, () => readExchange(JSON.stringify({ format: 'iusta-causa', version: 1, at: today, cases: drafts, history: { [drafts[0]!.id]: log, autre: [] }, workspace: null })));
  }
}
const good = draft('2026-06-15');
for (const x of [good, { ...good, id: 5 }, { ...good, answers: [] }, { ...good, tasks: [{}] }, { ...good, hearings: [{ id: 'h', date: '2026-02-30' }] }, { ...good, evidence: { a: 1 } }, { ...good, documents: [{ id: 'd', template: 'x', lang: 'en', values: {} }] }, null, [], { ...good, notes: 3 }]) lines.push(JSON.stringify({ kind: 'valid', input: { x }, expected: { ok: isDraft(x) } }));
for (const text of ['', '{', '{"format":"autre"}', '{"format":"iusta-causa","version":2,"cases":[]}', JSON.stringify({ format: 'iusta-causa', version: 1, cases: [good, good] })]) lines.push(JSON.stringify({ kind: 'exchange', input: { text }, expected: attempt(() => readExchange(text)) }));
for (const x of [null, {}, { properties: [], views: [] }, { properties: [{ id: 'title', name: 'x', type: 'text' }, { id: 'p1', name: 'Mon champ', type: 'number' }, { id: 'p2', name: 'y', type: 'select' }], views: [{ id: 'v', name: 'V', kind: 'board', columns: ['p1', 'absent', 'p1'], filters: [{ prop: 'p1', op: 'contains', value: '' }, { prop: 'p1', op: 'gt', value: '3' }], sorts: [{ prop: 'p1' }], group: 'rien' }, 5] }]) lines.push(JSON.stringify({ kind: 'workspace', input: { x }, expected: clean(parseWorkspace(x)) }));
const entries = buildLibrary(book, articles as Article[], caselaw as CaseLaw, glossary as unknown as Glossary, openPoints);
for (const q of ['', 'preavis', 'الإعلام', 'faute grave', '23', 'مجلس تأديب', 'zzz', 'CT-14BIS']) for (const kind of ['all', 'rule', 'case', 'term', 'open'] as const) for (const status of ['all', 'official', 'secondary'] as const) lines.push(JSON.stringify({ kind: 'library', input: { q, kind, status }, expected: { ids: searchLibrary(entries, q, kind, status).map((e) => e.id) } }));
for (let y = 2024; y < 2029; y++) for (let m = 1; m <= 12; m++) { const month = `${y}-${String(m).padStart(2, '0')}`; lines.push(JSON.stringify({ kind: 'month', input: { month }, expected: { grid: monthGrid(month), next: shiftMonth(month, 1), back: shiftMonth(month, -13) } })); }
for (const lang of ['ar', 'fr'] as const) { let n = 0; lines.push(JSON.stringify({ kind: 'samples', today: '2026-06-15', input: { lang }, expected: { list: sampleDrafts(lang, '2026-06-15', '2026-06-15T10:00:00.000Z', () => String(n++)) } })); }
void numParam;
writeFileSync(join(out, 'cases.jsonl'), lines.join('\n') + '\n');
console.log(`${lines.length} dossiers`);
