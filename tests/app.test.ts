import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateCase, parseMoney } from '../src/engine/index.ts';
import { loadRuleBook } from '../src/engine/node.ts';
import {
  answerError, isDraft, newDraft, normalizeNumber, QUESTIONS, SECTIONS, toCase, UNKNOWN, visibleQuestions,
  type Answers, type Draft,
} from '../src/app/questions.ts';
import { exposure, issues, nextDeadline, usedRules } from '../src/app/summary.ts';
import { UI } from '../src/app/strings.ts';
import { Store } from '../electron/store.ts';

const book = loadRuleBook();
const glossary = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'rules', 'glossary.json'), 'utf8')) as Record<string, { ar: string; fr: string; source: string; def: { ar: string; fr: string } }>;
const ID = '00000000-0000-4000-8000-000000000001';
const TODAY = '2026-12-26';

const base: Answers = {
  stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true,
  hireDate: '2018-12-01', category: 'worker', protectedRep: false, contractType: 'CDI', inTrial: false,
  wages: [{ label: '', amount: '1000' }], terminationDate: '2026-12-01', causeProven: false, graveFault: false,
  councilHeld: false, exemption: 'none', noticeGiven: false,
};
const draft = (answers: Answers = base, extra: Partial<Draft> = {}): Draft => ({ ...newDraft(ID, TODAY), answers, ...extra });
const ids = (a: Answers): string[] => visibleQuestions(a).map((q) => q.id);

describe('الأسئلة', () => {
  test('كل سؤال وكل اختيار باللغتين، مع سبب طرحه ومصطلح موجود', () => {
    const sections = new Set(SECTIONS.map((s) => s.id));
    assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length);
    for (const q of QUESTIONS) {
      assert.ok(sections.has(q.section), q.id);
      for (const x of [q.label, q.why, ...(q.options ?? []).map((o) => o.label)]) assert.ok(x.ar && x.fr, q.id);
      for (const term of [q.term, ...(q.options ?? []).map((o) => o.term)]) if (term) assert.ok(glossary[term], `${q.id}: ${term}`);
      if (q.kind === 'choice') assert.ok(q.options?.length, q.id);
    }
  });
  test('تظهر الأسئلة المناسبة فقط', () => {
    assert.deepEqual(ids({}).includes('terminationDate'), false);
    assert.ok(ids(base).includes('terminationDate'));
    assert.ok(!ids({ ...base, motive: 'economic' }).includes('councilHeld'));
    assert.ok(ids({ ...base, motive: 'economic' }).includes('economicOpinion'));
    assert.ok(!ids(base).includes('councilDate'), 'لا تفاصيل عن مجلس لم ينعقد');
    assert.ok(ids({ ...base, councilHeld: true }).includes('councilDate'));
    assert.ok(ids({ ...base, stage: 'before' }).includes('councilDate'), 'قبل الطرد، المجلس ما زال ممكنا');
    assert.ok(ids({ ...base, protectedRep: true }).includes('inspectorOpinion'));
  });
  test('سؤال مخفي لا يفتح أسئلة أخرى', () => {
    const a: Answers = { ...base, motive: 'economic', suspended: true, suspensionDate: '2026-11-01' };
    assert.ok(!ids(a).includes('suspensionDate'));
  });
  test('أخطاء الإدخال', () => {
    const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;
    assert.ok(answerError(q('hireDate'), '0002-01-01'));
    assert.ok(answerError(q('average12'), '1,5'));
    assert.ok(answerError(q('employees'), '12.5'));
    assert.equal(answerError(q('hireDate'), UNKNOWN), null);
    assert.equal(normalizeNumber('١٢٠٠٫٥٠٠'), '1200.500');
    assert.equal(normalizeNumber('1 200.5'), '1200.5');
  });
});

describe('من الأجوبة إلى الملف المحسوب', () => {
  test('ملف كامل يعطي نتيجة المحرك المعروفة', () => {
    const { file, missing } = toCase(draft());
    assert.deepEqual(missing, []);
    const e = exposure(evaluateCase(file!, TODAY, book).estimate);
    assert.deepEqual([e?.min, e?.max], [parseMoney('12000'), parseMoney('20000')]);
  });
  test('النقص يمنع الحساب ويُسمّى', () => {
    const r = toCase(draft({ stage: 'after', motive: 'fault' }));
    assert.equal(r.file, null);
    assert.deepEqual(r.missing.map((q) => q.id), ['activity', 'hireDate', 'category', 'contractType', 'wages', 'terminationDate']);
    assert.equal(toCase(draft({ ...base, hireDate: UNKNOWN })).file, null);
    assert.equal(toCase(draft({ ...base, wages: [{ label: '', amount: '50', expense: true }] })).file, null);
  });
  test('«لا أعرف» يصبح نقصا مرصودا لا جوابا سلبيا', () => {
    const r = toCase(draft({ ...base, councilHeld: UNKNOWN }));
    assert.deepEqual(r.gaps.map((q) => q.id), ['councilHeld']);
    assert.equal(r.file?.procedure.councilHeld, undefined);
  });
  test('إعلام مسبق غير معروف ليس مخالفة', () => {
    const s = (noticeGiven: boolean | string) =>
      evaluateCase(toCase(draft({ ...base, noticeGiven })).file!, TODAY, book).checks.find((c) => c.id === 'notice.observed')?.status;
    assert.equal(s(UNKNOWN), 'unknown');
    assert.equal(s(false), 'breach');
  });
  test('الأجوبة المخفية لا تدخل في الحساب', () => {
    const r = toCase(draft({ ...base, endDate: '2027-01-01', summonsReceivedDate: '2026-11-19' }));
    assert.equal(r.file?.contract.endDate, undefined);
    assert.equal(r.file?.procedure.summonsReceivedDate, undefined);
  });
  test('قبل الطرد: «لا» للمجلس تعني «ليس بعد»', () => {
    const { file } = toCase(draft({ ...base, stage: 'before' }));
    assert.equal(file?.event.terminationDate, undefined);
    assert.equal(file?.procedure.councilHeld, undefined);
    const ev = evaluateCase(file!, TODAY, book);
    assert.ok(ev.plan);
    assert.equal(ev.checks.find((c) => c.id === 'council.held')?.status, 'unknown');
  });
  test('قيمة غير صحيحة لا تدخل وتُذكر', () => {
    const r = toCase(draft({ ...base, average12: 'abc' }));
    assert.deepEqual(r.invalid.map((q) => q.id), ['average12']);
    assert.equal(r.file?.wage.average12, undefined);
  });
});

describe('الملخصات', () => {
  const ev = (a: Answers) => evaluateCase(toCase(draft(a)).file!, TODAY, book);
  test('أقرب أجل: من الخطة قبل الطرد، ومن السقوط بعده', () => {
    assert.equal(nextDeadline(ev(base), TODAY)?.date, '2027-12-01');
    const before = ev({ ...base, stage: 'before', suspended: true, suspensionDate: '2026-12-26' });
    assert.equal(nextDeadline(before, TODAY)?.date, '2026-12-29');
    assert.equal(nextDeadline(ev({ ...base, lawsuitFiled: true, lawsuitDate: '2026-12-20' }), TODAY), null);
  });
  test('القواعد المستعملة دون تكرار، وقواعد الحساب معلّمة', () => {
    const rules = usedRules(ev(base));
    assert.equal(new Set(rules.map((r) => r.rule.id)).size, rules.length);
    assert.equal(rules.find((r) => r.rule.id === 'CT-23BIS-1')?.inEstimate, true);
    assert.equal(rules.find((r) => r.rule.id === 'CC-37-COUNCIL')?.inEstimate, false);
  });
  test('الإخلالات دون السليم وما لا ينطبق', () => {
    assert.ok(issues(ev(base).checks).every((c) => c.status !== 'ok' && c.status !== 'na'));
  });
});

describe('النصوص والمعجم', () => {
  test('كل نص في الواجهة باللغتين', () => {
    for (const [k, v] of Object.entries(UI)) assert.ok(v.ar && v.fr, k);
  });
  test('كل مصطلح له تعريف ومصدر معروف', () => {
    for (const [k, g] of Object.entries(glossary)) assert.ok(g.ar && g.fr && g.def.ar && g.def.fr && book.sources[g.source], k);
  });
});

describe('التخزين المحلي', () => {
  test('حفظ ثم فتح من جديد، تعديل، حذف', () => {
    const dir = mkdtempSync(join(tmpdir(), 'store-'));
    try {
      const path = join(dir, 'd.db');
      let s = new Store(path);
      s.save(draft());
      s.save(draft(base, { title: 'ملف تجريبي' }));
      s.setSetting('lang', 'fr');
      s.close();
      s = new Store(path);
      const [d, ...rest] = s.list();
      assert.equal(rest.length, 0);
      assert.ok(isDraft(d));
      assert.deepEqual(d, draft(base, { title: 'ملف تجريبي' }));
      assert.deepEqual(s.settings(), { lang: 'fr' });
      s.remove(ID);
      assert.deepEqual(s.list(), []);
      s.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test('رفض المعطيات غير الصحيحة', () => {
    const s = new Store(':memory:');
    assert.throws(() => s.save({ id: "x'; DROP TABLE cases", updatedAt: '' }), TypeError);
    assert.throws(() => s.save(null), TypeError);
    assert.throws(() => s.save({ ...draft(), title: 'x'.repeat(1_100_000) }), RangeError);
    assert.throws(() => s.remove(42), TypeError);
    assert.throws(() => s.setSetting('autre', 'x'), TypeError);
    assert.equal(isDraft({ id: 1 }), false);
    assert.equal(isDraft(null), false);
    s.close();
  });
});
