import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRuleBook } from '../src/engine/node.ts';
import { isDraft, newDraft, type Draft } from '../src/app/questions.ts';
import { courtEvents, courtWarnings, monthGrid, recourse, shiftMonth, STAGES, VERDICTS } from '../src/app/court.ts';
import { buildLibrary, fold, searchLibrary, type Article, type CaseLaw, type Glossary, type OpenPoint } from '../src/app/library.ts';
import { agenda, buildRow, defaultWorkspace } from '../src/app/database.ts';
import { opponentArguments } from '../src/app/chances.ts';

const book = loadRuleBook();
const read = <T>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'rules', f), 'utf8')) as T;
const law = read<CaseLaw>('caselaw.json'), articles = read<Article[]>('articles.json'), open = read<OpenPoint[]>('open.json'), glossary = read<Glossary>('glossary.json');
const TODAY = '2026-12-26';
const draft: Draft = {
  ...newDraft('x', TODAY), title: 'م',
  hearings: [{ id: 'h2', date: '2027-01-20', stage: 'first', time: '09:00', court: 'دائرة الشغل' }, { id: 'h1', date: '2026-12-20', stage: 'conciliation', result: 'تأخير' }],
  rulings: [{ id: 'r1', stage: 'first', date: '2026-12-01', notifiedOn: '2026-12-10', verdict: 'limited', amount: '4000' }],
};

describe('الجلسات والطعون', () => {
  test('الأحداث مرتبة، وأجل الاستئناف 20 يوما من الإعلام', () => {
    const e = courtEvents(draft, TODAY, book);
    assert.deepEqual(e.map((x) => [x.date, x.kind, x.open]), [['2026-12-01', 'ruling', false], ['2026-12-20', 'hearing', false], ['2026-12-30', 'appeal', true], ['2027-01-20', 'hearing', true]]);
  });
  test('دون إعلام بالحكم، أو بعد التعقيب، أو بعد الصلح: لا أجل', () => {
    const r = draft.rulings![0]!;
    const { notifiedOn: _n, ...silent } = r;
    assert.equal(recourse(silent, book), null);
    assert.equal(recourse({ ...r, stage: 'cassation' }, book), null);
    assert.equal(recourse({ ...r, verdict: 'settled' }, book), null);
    assert.equal(recourse({ ...r, stage: 'appeal' }, book)?.rule.id, 'CPCC-195');
  });
  test('لوحة القيادة: الجلسات القادمة والآجال المفتوحة فقط', () => {
    const items = (d: Draft) => agenda([buildRow(d, defaultWorkspace().properties, TODAY, book)]).map((a) => [a.date, a.kind]);
    assert.deepEqual(items(draft), [['2026-12-30', 'legal'], ['2027-01-20', 'hearing']]);
    assert.deepEqual(items({ ...draft, rulings: [{ ...draft.rulings![0]!, settled: true }] }), [['2027-01-20', 'hearing']]);
  });
  test('حدود محاولة الصلح (الفصل 207)', () => {
    const at = (...dates: string[]): Draft => ({ ...draft, hearings: dates.map((date, i) => ({ id: `${i}`, date, stage: 'conciliation' as const })) });
    assert.equal(courtWarnings(at('2026-01-01', '2026-01-16', '2026-01-31')).length, 0);
    assert.equal(courtWarnings(at('2026-01-01', '2026-01-17')).length, 1);
    assert.equal(courtWarnings(at('2026-01-01', '2026-01-10', '2026-01-20', '2026-01-30')).length, 1);
  });
  test('شبكة الشهر تبدأ بالاثنين وتشمل كل الأيام', () => {
    const g = monthGrid('2027-02');
    assert.equal(g.length % 7, 0);
    assert.equal(g[0], '2027-02-01');
    assert.equal(monthGrid('2026-12')[0], '2026-11-30');
    assert.ok(monthGrid('2028-02').includes('2028-02-29'));
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2027-01', -1), '2026-12');
  });
  test('الملفات القديمة والجديدة مقبولة، والمعطوبة مرفوضة', () => {
    assert.ok(isDraft(newDraft('x', TODAY)));
    assert.ok(isDraft({ ...draft, evidence: { report: 'have' }, identity: { company: 'س' }, documents: [{ id: 'd', template: 'summons', lang: 'ar', values: {}, createdAt: TODAY }] }));
    assert.ok(!isDraft({ ...draft, hearings: [{ id: 'h', date: '2026-02-30', stage: 'first' }] }));
    assert.ok(!isDraft({ ...draft, documents: [{ id: 'd', template: 'summons', lang: 'xx', values: {} }] }));
    assert.ok(!isDraft({ ...draft, identity: { company: 3 } }));
    for (const x of [...Object.values(STAGES), ...Object.values(VERDICTS)]) assert.ok(x.ar && x.fr);
  });
});

describe('المكتبة القانونية', () => {
  const lib = buildLibrary(book, articles, law, glossary, open);
  test('كل قرار وكل فصل له مصدر يمكن فتحه، ولا مرجع مكرر', () => {
    for (const x of [...law.cases, ...articles]) {
      assert.match(book.sources[x.source]?.url ?? '', /^https?:\/\//, x.id);
      assert.ok(x.text.ar && x.text.fr, x.id);
    }
    for (const c of law.cases) {
      assert.match(c.date, /^\d{4}-\d{2}-\d{2}$/);
      if (c.read === 'secondhand') assert.equal(c.status, 'unverified', c.id);
      else assert.ok(book.sources[c.source]?.fr.includes(c.number), `${c.id}: المصدر لا يحمل رقم القرار`);
    }
    assert.equal(new Set(lib.map((e) => e.id)).size, lib.length);
  });
  test('تضارب فقه القضاء معروض بجانبيه', () => {
    const known = new Set(law.cases.map((c) => c.id));
    for (const tr of law.trends) {
      assert.ok(tr.sides.length >= 2, tr.id);
      for (const s of tr.sides) { assert.ok(s.effect.ar && s.effect.fr); for (const c of s.cases) assert.ok(known.has(c), c); }
    }
    for (const motive of ['fault', 'abandonment', 'economic', 'other']) {
      const args = opponentArguments({ ...draft, answers: { stage: 'after', motive, activity: 'processing', hireDate: '2018-01-01', category: 'worker', contractType: 'CDI', protectedRep: true, wages: [{ label: '', amount: '900' }], terminationDate: '2026-11-01', councilHeld: false, exemption: 'none', causeProven: true, graveFault: false, defenceAllowed: false } }, TODAY, book);
      for (const a of args) { for (const c of a.cases) assert.ok(known.has(c), c); for (const x of a.articles) assert.ok(articles.some((y) => y.id === x), x); }
    }
  });
  test('البحث باللغتين، دون اعتبار الهمزات والحركات', () => {
    assert.equal(fold('الإعلامُ المُسبق'), fold('الاعلام المسبق'));
    const ids = (q: string) => searchLibrary(lib, q, 'all', 'all').map((e) => e.id);
    assert.ok(ids('preavis').includes('T-notice'));
    assert.ok(ids('الاعلام المسبق').includes('T-notice'));
    assert.equal(ids('52499')[0], 'C-52499');
    assert.ok(ids('certificat').includes('A-27'));
    assert.deepEqual(ids('كلمة لا وجود لها'), []);
    assert.ok(searchLibrary(lib, '', 'case', 'all').every((e) => e.kind === 'case'));
    assert.ok(searchLibrary(lib, '', 'all', 'official').every((e) => e.status === 'official'));
  });
});
