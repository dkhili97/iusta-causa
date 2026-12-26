import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatMoney, mulDiv, parseMoney } from '../src/engine/money.ts';
import { addDays, addMonths, diffDays, fullMonths, isDate } from '../src/engine/dates.ts';
import { resolveRule, suggestPack } from '../src/engine/rules.ts';
import { DEFAULT_RULES_DIR, loadRuleBook } from '../src/engine/node.ts';

describe('المبالغ بالمليم', () => {
  test('قراءة وكتابة دون أعداد عائمة', () => {
    assert.equal(parseMoney('1000.000'), 1_000_000n);
    assert.equal(parseMoney('0.5'), 500n);
    assert.equal(parseMoney('12'), 12_000n);
    assert.equal(formatMoney(1_234_567n), '1234.567');
    assert.equal(formatMoney(5n), '0.005');
  });
  test('رفض الصيغ المبهمة', () => {
    for (const bad of ['1.000,000', '-5', '1,5', 'abc', '', '1.2345']) {
      assert.throws(() => parseMoney(bad), RangeError, bad);
    }
  });
  test('التقريب إلى أقرب مليم', () => {
    assert.equal(mulDiv(10n, 1n, 3n), 3n);
    assert.equal(mulDiv(5n, 1n, 2n), 3n);
    assert.throws(() => mulDiv(1n, 1n, 0n), RangeError);
  });
});

describe('التواريخ', () => {
  test('جمع الأشهر في آخر الشهر', () => {
    assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
    assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
    assert.equal(addMonths('2025-11-30', 3), '2026-02-28');
  });
  test('الأيام والأشهر الكاملة', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(diffDays('2026-03-01', '2026-03-04'), 3);
    assert.equal(fullMonths('2018-01-01', '2026-01-01'), 96);
    assert.equal(fullMonths('2018-01-02', '2026-01-01'), 95);
  });
  test('رفض تاريخ غير موجود', () => {
    assert.equal(isDate('2026-02-30'), false);
    assert.equal(isDate('2026-02-28'), true);
    assert.throws(() => addDays('30/02/2026', 1), RangeError);
  });
});

describe('ملفات القواعد', () => {
  const book = loadRuleBook();

  test('كل قاعدة لها سند باللغتين ومصدر معروف', () => {
    assert.ok(book.rules.length > 40);
    for (const r of book.rules) {
      assert.ok(r.text.ar && r.text.fr && r.article.ar && r.article.fr, r.id);
      assert.ok(book.sources[r.source], r.id);
    }
  });
  test('لا قاعدة رسمية إلا من صورة مقروءة من الرائد الرسمي (S1 وS9)', () => {
    for (const r of book.rules) if (r.status === 'official') assert.ok(['S1', 'S9'].includes(r.source), r.id);
  });
  test('كل فحص يستند إلى قاعدة موجودة', () => {
    const topics = new Set(book.rules.map((r) => r.topic));
    for (const c of book.checks) assert.ok(topics.has(c.topic), c.id);
  });

  test('أجل الاستدعاء يتغير بحسب الاتفاقية', () => {
    const days = (p: string) => resolveRule(book, 'council.summons', p, '2026-06-01')?.params['days'];
    assert.equal(days('cadre'), 3);
    assert.equal(days('agricole'), 5);
    assert.equal(days('commerce'), 8);
    assert.equal(days('code'), undefined);
  });
  test('التجارة تكمّلها الإطارية، والفلاحية لا تأخذ منها', () => {
    assert.equal(resolveRule(book, 'council.convene', 'commerce', '2026-06-01')?.id, 'CC-37-CONVENE');
    assert.equal(resolveRule(book, 'council.convene', 'agricole', '2026-06-01'), null);
  });
  test('القانون يُطبق بحسب تاريخ الواقعة', () => {
    assert.equal(resolveRule(book, 'gratuity.amount', 'agricole', '2015-10-12')?.id, 'CT-22');
    assert.equal(resolveRule(book, 'gratuity.amount', 'agricole', '2015-10-13')?.id, 'AG-38');
    assert.equal(resolveRule(book, 'trial.max', 'cadre', '2025-05-22'), null);
  });
  test('القاعدة المرفوضة تترك مكانها للموالية', () => {
    const d = { 'CO-16': { decision: 'reject' as const, date: '2026-12-26' } };
    assert.equal(resolveRule(book, 'gratuity.amount', 'commerce', '2026-06-01', d)?.id, 'CC-18');
  });
  test('اتفاقية مجهولة تُرفض', () => {
    assert.throws(() => resolveRule(book, 'x', 'inconnue', '2026-06-01'), /inconnue/);
  });

  test('اقتراح الاتفاقية: الإطارية أولا مع تنبيه عند نشاط آخر', () => {
    const p = suggestPack(book, { activity: 'processing', employees: 100 });
    assert.equal(p.initial, 'cadre');
    assert.deepEqual(p.suggested.map((s) => s.pack), ['cadre']);
    assert.equal(p.warning, null);
    const r = suggestPack(book, { activity: 'raising', employees: 100 });
    assert.equal(r.initial, 'cadre');
    assert.equal(r.suggested[0]?.pack, 'agricole');
    assert.ok(r.warning);
  });
  test('التفصيل: 4 أجراء خارج اتفاقية التجارة، و5 داخلها', () => {
    assert.deepEqual(suggestPack(book, { activity: 'retail', employees: 4 }).suggested, []);
    assert.equal(suggestPack(book, { activity: 'retail', employees: 5 }).suggested[0]?.pack, 'commerce');
    assert.ok(suggestPack(book, { activity: 'retail' }).warning);
  });

  test('إضافة اتفاقية تجريبية بملف واحد دون تعديل الشيفرة', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rules-'));
    try {
      cpSync(DEFAULT_RULES_DIR, dir, { recursive: true });
      const pack = JSON.parse(readFileSync(join(dir, 'packs', 'cadre.json'), 'utf8'));
      pack.pack = { ...pack.pack, id: 'essai', default: false, fallback: 'cadre', matches: [] };
      pack.rules = [{ ...pack.rules.find((r: { topic: string }) => r.topic === 'council.summons'), id: 'ES-1', params: { days: 10 } }];
      writeFileSync(join(dir, 'packs', 'essai.json'), JSON.stringify(pack));
      const b = loadRuleBook(dir);
      assert.equal(resolveRule(b, 'council.summons', 'essai', '2026-06-01')?.params['days'], 10);
      assert.equal(resolveRule(b, 'council.minutes', 'essai', '2026-06-01')?.id, 'CC-37-MINUTES');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  test('ملف قواعد فاسد يُرفض برسالة واضحة', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rules-'));
    try {
      cpSync(DEFAULT_RULES_DIR, dir, { recursive: true });
      const file = join(dir, 'packs', 'code.json');
      const pack = JSON.parse(readFileSync(file, 'utf8'));
      const write = (patch: object) =>
        writeFileSync(file, JSON.stringify({ ...pack, rules: [{ ...pack.rules[0], ...patch }, ...pack.rules.slice(1)] }));
      for (const patch of [{ status: 'sûr' }, { source: 'S99' }, { validFrom: '2026-02-30' }, { id: 'CT-22' }, { text: { ar: 'x' } }]) {
        write(patch);
        assert.throws(() => loadRuleBook(dir), /code\.json|CT-/, JSON.stringify(patch));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
