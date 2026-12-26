import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCase } from '../src/engine/index.ts';
import { loadRuleBook } from '../src/engine/node.ts';
import { newDraft, toCase, visibleQuestions, type Answers } from '../src/app/questions.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const cdd: Answers = {
  stage: 'after', motive: 'other', activity: 'processing', employees: '30', hireDate: '2025-09-01', category: 'worker', protectedRep: false,
  contractType: 'CDD', endDate: '2027-02-28', inTrial: false, wages: [{ label: 'أجر', amount: '1000' }],
  terminationDate: '2026-12-01', causeProven: false, graveFault: false, reasonsStated: true,
};
const run = (extra: Answers) => {
  const { file } = toCase({ ...newDraft('x', TODAY), answers: { ...cdd, ...extra } });
  assert.ok(file);
  return evaluateCase(file, TODAY, book).estimate;
};
const ids = (e: ReturnType<typeof run>) => e.scenarios.map((s) => s.id);

describe('القانون عدد 9 لسنة 2025 والعقد محدد المدة', () => {
  test('حالة استثنائية وعقد كتابي: يبقى العقد محدد المدة', () => {
    assert.ok(ids(run({ cddException: true, cddWritten: true })).includes('cdd'));
  });
  test('خارج الحالات الاستثنائية: يُحسب كعقد غير محدد المدة، مع ذكر السبب', () => {
    const e = run({ cddException: false, cddWritten: true });
    assert.deepEqual(ids(e), ['sound', 'breach', 'unproven']);
    assert.ok(e.alerts.some((a) => a.ar.includes('غير محدد المدة') && a.fr.includes('2025-9')));
  });
  test('عقد غير كتابي أُبرم بعد نفاذ القانون: غير محدد المدة', () => {
    assert.ok(ids(run({ cddWritten: false })).includes('unproven'));
  });
  test('عقد أقدم غير كتابي: لا جزم، تبقى القراءتان', () => {
    assert.ok(ids(run({ hireDate: '2024-01-01', cddWritten: false })).includes('cdd'));
  });
  test('قطع سابق لـ14 مارس 2025 لا يشمله الانتقال', () => {
    assert.ok(ids(run({ hireDate: '2024-01-01', terminationDate: '2025-03-14', endDate: '2025-06-01', cddException: false })).includes('cdd'));
    assert.ok(ids(run({ hireDate: '2024-01-01', terminationDate: '2025-03-15', endDate: '2025-06-01', cddException: false })).includes('unproven'));
  });
  test('جواب مجهول: القراءتان معا', () => {
    const e = run({});
    assert.equal(e.scenarios.find((s) => s.id === 'cdd')?.readings.length, 2);
  });
  test('إذا انقلب العقد يُسأل عن الإعلام المسبق', () => {
    const asked = (a: Answers) => visibleQuestions(a).some((q) => q.id === 'noticeGiven');
    assert.equal(asked({ ...cdd, cddException: false }), true);
    assert.equal(asked({ ...cdd, cddException: true }), false);
  });
  test('القاعدة من الرائد الرسمي', () => {
    for (const id of ['L2025-9-CDD', 'L2025-9-TRIAL']) assert.equal(book.rules.find((r) => r.id === id)?.status, 'official');
  });
});
