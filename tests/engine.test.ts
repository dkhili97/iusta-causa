import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCase, parseMoney } from '../src/engine/index.ts';
import { loadRuleBook } from '../src/engine/node.ts';
import type { AmountItem, CaseFile, Estimate, Reading } from '../src/engine/types.ts';
import { appealDeadline, buildPlan, claimStatus } from '../src/engine/deadlines.ts';
import { auditProcedure, readiness } from '../src/engine/audit.ts';
import { estimate } from '../src/engine/damages.ts';

const book = loadRuleBook();
const TODAY = '2026-06-15';
const d = (s: string) => parseMoney(s);

type Patch = { [K in keyof CaseFile]?: CaseFile[K] extends object | undefined ? Partial<CaseFile[K]> : CaseFile[K] };

/** ملف وهمي: 8 سنوات، 1000 د، إجراءات سليمة حسب الإطارية. */
function make(patch: Patch = {}): CaseFile {
  const base: CaseFile = {
    id: 'T',
    agreement: 'cadre',
    establishment: { activity: 'processing', employees: 100, hasCouncil: true },
    worker: { hireDate: '2018-06-01', category: 'worker', protectedRep: false },
    contract: { type: 'CDI' },
    wage: { lastMonth: [{ label: 'أجر', amount: '1000.000' }] },
    event: { motive: 'fault', factDate: '2026-05-04', terminationDate: '2026-06-01', causeProven: true, graveFault: true },
    procedure: {
      explanationsGiven: true, explanationsWritten: true,
      suspensionDate: '2026-05-05', councilConvenedDate: '2026-05-07',
      councilHeld: true, councilDate: '2026-05-20',
      summonsSentDate: '2026-05-08', summonsReceivedDate: '2026-05-10', summonsRegistered: true,
      fileRequested: true, fileGiven: true, defenceAllowed: true, rapporteurNeutral: true, minutesSigned: true,
      decisionDate: '2026-06-01', decisionWritten: true, reasonsStated: true, noticeGiven: false,
    },
  };
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    const cur = (base as unknown as Record<string, unknown>)[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(cur as object), ...v } : v;
  }
  return out as unknown as CaseFile;
}

function reading(e: Estimate, scenario: string, id?: string): Reading {
  const s = e.scenarios.find((x) => x.id === scenario);
  assert.ok(s, `السيناريو ${scenario} غير موجود`);
  const r = id ? s.readings.find((x) => x.id === id) : s.readings[0];
  assert.ok(r, `القراءة ${id} غير موجودة`);
  return r;
}
function item(r: Reading, id: string): AmountItem {
  const i = r.items.find((x) => x.id === id);
  assert.ok(i, `العنصر ${id} غير موجود`);
  return i;
}
const est = (p: Patch = {}) => estimate(book, make(p), TODAY);
const status = (p: Patch, id: string) => auditProcedure(book, make(p), TODAY).find((c) => c.id === id)?.status;
const acceptAll = Object.fromEntries(book.rules.map((r) => [r.id, { decision: 'accept' as const, date: TODAY }]));

describe('أمثلة القسم 8 من البرومبت', () => {
  test('8 سنوات، سبب غير ثابت، دون إعلام: 12.000 إلى 20.000 د', () => {
    const r = reading(est({ event: { causeProven: false, graveFault: false } }), 'unproven');
    assert.equal(item(r, 'damages').min, d('8000'));
    assert.equal(item(r, 'damages').max, d('16000'));
    assert.equal(item(r, 'gratuity').min, d('3000'));
    assert.equal(item(r, 'gratuity').max, d('3000'));
    assert.equal(item(r, 'notice').min, d('1000'));
    assert.deepEqual([r.indicative.min, r.indicative.max], [d('12000'), d('20000')]);
  });
  test('8 سنوات، خطأ فادح ثابت وإجراءات مخروقة: 1.000 إلى 4.000 د', () => {
    const r = reading(est({ procedure: { councilHeld: false } }), 'breach', 'procedural');
    assert.deepEqual([r.indicative.min, r.indicative.max], [d('1000'), d('4000')]);
    assert.deepEqual(r.items.map((i) => i.id), ['damages']);
  });
  test('40 سنة: الغرامة محدودة بـ36.000 د في الحدين', () => {
    const r = reading(est({ worker: { hireDate: '1986-06-01' }, event: { causeProven: false } }), 'unproven');
    assert.equal(item(r, 'damages').min, d('36000'));
    assert.equal(item(r, 'damages').max, d('36000'));
  });
});

describe('الغرامة: القراءتان عند غياب المجلس', () => {
  const e = est({ procedure: { councilHeld: false } });
  test('القراءة الثانية تعرض الغرامة الكاملة والعناصر غير المحسومة من صفر', () => {
    const r = reading(e, 'breach', 'abusive');
    assert.equal(item(r, 'damages').min, d('8000'));
    assert.equal(item(r, 'damages').max, d('16000'));
    assert.equal(item(r, 'gratuity').min, 0n);
    assert.equal(item(r, 'gratuity').max, d('3000'));
    assert.ok(item(r, 'damages').rules.some((x) => x.id === 'JUR-52499'));
  });
  test('لا قراءة ثانية إن انعقد المجلس أو وُجد استثناء', () => {
    const s = est().scenarios.find((x) => x.id === 'breach');
    assert.equal(s?.readings.length, 1);
    const x = est({ procedure: { councilHeld: false, councilExemption: 'flagrante-delicto' } });
    assert.equal(x.scenarios.find((q) => q.id === 'breach')?.readings.length, 1);
  });
});

describe('مطابقة السيناريو للوقائع', () => {
  const match = (p: Patch) => Object.fromEntries(est(p).scenarios.map((s) => [s.id, s.match]));
  test('سبب ثابت وإجراءات سليمة', () => {
    assert.deepEqual(match({}), { sound: 'yes', breach: 'no', unproven: 'no' });
    assert.deepEqual(reading(est(), 'sound').items, []);
  });
  test('سبب ثابت وإجراء مجهول: السيناريوهان ممكنان', () => {
    assert.deepEqual(match({ procedure: { minutesSigned: undefined } }), { sound: 'possible', breach: 'possible', unproven: 'no' });
  });
  test('سبب مجهول: كل شيء ممكن', () => {
    assert.deepEqual(match({ event: { causeProven: undefined } }), { sound: 'possible', breach: 'no', unproven: 'possible' });
  });
  test('طرد اقتصادي دون رأي اللجنة: تعسفي', () => {
    const p: Patch = { event: { motive: 'economic', graveFault: false }, procedure: { economicOpinion: false } };
    assert.equal(match(p)['unproven'], 'yes');
    assert.equal(match(p)['sound'], 'no');
    assert.equal(match(p)['breach'], 'no');
  });
});

describe('مكافأة نهاية الخدمة', () => {
  const g = (p: Patch) => item(reading(est({ ...p, event: { causeProven: false, ...p.event } }), 'unproven'), 'gratuity');
  test('قاسم 26 و30 يُعرضان ما لم يختر المستعمل', () => {
    const p: Patch = { worker: { hireDate: '2022-06-01' } }; // 48 شهرا
    const i = g(p);
    assert.equal(i.min, d('1600'));
    assert.equal(i.max, d('1846.154'));
    assert.equal(i.variants.length, 2);
    const f = g({ ...p, options: { dayDivisor: 26 } });
    assert.deepEqual([f.min, f.max, f.variants.length], [d('1846.154'), d('1846.154'), 1]);
  });
  test('الفلاحية: سقف 4 أشهر من قاعدة رسمية', () => {
    const i = g({ agreement: 'agricole' , worker: { hireDate: '2006-06-01' } });
    assert.deepEqual([i.min, i.max], [d('4000'), d('4000')]);
    assert.deepEqual(i.pending, []);
  });
  test('التجارة: شهر للإداري و15 يوما للعامل، بسقف 6 أشهر', () => {
    assert.equal(g({ agreement: 'commerce', worker: { category: 'admin', hireDate: '2022-06-01' } }).min, d('4000'));
    assert.equal(g({ agreement: 'commerce', worker: { category: 'admin' } }).max, d('6000'));
    const w = g({ agreement: 'commerce' }); // 8 سنوات: 120 يوما
    assert.deepEqual([w.min, w.max], [d('4000'), d('4615.385')]);
  });
  test('التجارة لا تنزل تحت مقدار المجلة', () => {
    // 11 شهرا: لا سنة كاملة في الاتفاقية، لكن المجلة تعطي 11 يوما
    const i = g({ agreement: 'commerce', worker: { hireDate: '2025-07-01' }, options: { dayDivisor: 30, yearFraction: 'complete' } });
    assert.equal(i.min, d('366.667'));
    assert.ok(i.rules.some((r) => r.id === 'CT-22'));
  });
  test('معدل 12 شهرا يرفع الأساس في الإطارية فقط إن كان أعلى', () => {
    const w = { lastMonth: [{ label: 'أجر', amount: '1000' }], average12: '1200' };
    assert.equal(g({ wage: w }).max, d('3600'));
    assert.equal(g({ wage: { ...w, average12: '900' } }).max, d('3000'));
    assert.equal(g({ wage: w, agreement: 'agricole' }).variants.every((v) => v.max <= d('4000')), true);
  });
  test('خطأ فادح مجهول: المجال يبدأ من صفر', () => {
    const r = reading(est({ event: { graveFault: undefined } }), 'sound');
    assert.equal(item(r, 'gratuity').min, 0n);
    assert.equal(item(r, 'gratuity').max, d('3000'));
  });
});

describe('الإعلام المسبق والأقدمية والأجر', () => {
  const n = (p: Patch) => reading(est({ ...p, event: { causeProven: false, ...p.event } }), 'unproven').items.find((i) => i.id === 'notice');
  test('إعلام كامل: لا تعويض', () => {
    assert.equal(n({ procedure: { noticeLetterDate: '2026-05-01' } }), undefined);
  });
  test('إعلام ناقص: ما بقي من المدة فقط', () => {
    // من 17 ماي إلى 17 جوان 31 يوما، احتُرم منها 15 وبقي 16
    assert.equal(n({ procedure: { noticeLetterDate: '2026-05-17' } })?.min, d('516.129'));
  });
  test('كسور السنة: قراءتان', () => {
    const e = est({ worker: { hireDate: '2017-12-01' }, event: { causeProven: false } }); // 8 سنوات و6 أشهر
    const i = item(reading(e, 'unproven'), 'damages');
    assert.deepEqual([i.min, i.max], [d('8000'), d('17000')]);
    const f = est({ worker: { hireDate: '2017-12-01' }, event: { causeProven: false }, options: { yearFraction: 'prorata' } });
    assert.equal(item(reading(f, 'unproven'), 'damages').min, d('8500'));
  });
  test('استرجاع المصاريف خارج الأساس', () => {
    const e = est({ wage: { lastMonth: [{ label: 'أجر', amount: '900' }, { label: 'منحة', amount: '100.500' }, { label: 'مصاريف', amount: '300', expense: true }] } });
    assert.equal(e.monthlyWage, d('1000.500'));
  });
  test('المبلغ المدفوع يُطرح دون أن ينزل تحت الصفر', () => {
    const r = reading(est({ event: { causeProven: false }, paid: { gratuity: '5000', notice: '400' } }), 'unproven');
    assert.deepEqual([item(r, 'gratuity').min, item(r, 'gratuity').max], [0n, 0n]);
    assert.equal(item(r, 'notice').min, d('600'));
  });
  test('مستحقات أخرى تضاف إلى كل السيناريوهات', () => {
    const r = reading(est({ otherClaims: [{ label: 'رخصة خالصة', amount: '250' }] }), 'sound');
    assert.equal(r.indicative.max, d('250'));
    assert.equal(r.final?.max, d('250'));
  });
});

describe('التقدير الأرجح', () => {
  const l = (options: CaseFile['options']) => item(reading(est({ event: { causeProven: false }, options }), 'unproven'), 'damages').likely;
  test('الوسط دون معايير، ويتحرك بالأوزان', () => {
    assert.equal(l({}), d('12000'));
    assert.equal(l({ criteria: { age: 1 } }), d('16000'));
    assert.equal(l({ criteria: { age: 1, family: 0 }, weights: { age: 3, family: 1 } }), d('14000'));
  });
  test('قيمة خارج المجال تُرفض', () => {
    assert.equal(est({ options: { criteria: { age: 2 } } }).ok, false);
  });
});

describe('العقد محدد المدة', () => {
  const p: Patch = { contract: { type: 'CDD', endDate: '2026-09-16' }, worker: { hireDate: '2025-06-01' }, event: { causeProven: false, graveFault: false } };
  test('أجر المدة الباقية، مع قراءة إعادة التكييف', () => {
    const e = est(p);
    // 3 أشهر كاملة ثم 15 يوما من 30
    assert.equal(item(reading(e, 'cdd', 'remaining'), 'remaining').min, d('3500'));
    assert.ok(item(reading(e, 'cdd', 'requalified'), 'damages').max > 0n);
  });
  test('لا شيء إن انتهى أجل العقد', () => {
    const e = est({ ...p, contract: { type: 'CDD', endDate: '2026-06-01' } });
    assert.deepEqual(reading(e, 'cdd', 'remaining').items, []);
  });
  test('أجل العقد ضروري', () => {
    assert.equal(est({ ...p, contract: { type: 'CDD' } }).ok, false);
  });
});

describe('الامتناع عند نقص المعطيات', () => {
  test('أجر غائب، تاريخ خاطئ، فترة تجربة', () => {
    assert.equal(est({ wage: { lastMonth: [] } }).ok, false);
    assert.equal(est({ wage: { lastMonth: [{ label: 'x', amount: '1,5' }] } }).ok, false);
    assert.equal(est({ worker: { hireDate: '2027-01-01' } }).ok, false);
    assert.equal(est({ worker: { hireDate: '2026-02-30' } }).ok, false);
    assert.equal(est({ procedure: { councilDate: '2026-02-30' } }).ok, false);
    const t = est({ contract: { inTrial: true } });
    assert.equal(t.ok, false);
    assert.deepEqual(t.scenarios, []);
  });
});

describe('قبول القواعد غير الرسمية', () => {
  test('لا حصيلة نهائية قبل القبول الصريح', () => {
    const r = reading(est({ event: { causeProven: false } }), 'unproven');
    assert.equal(r.final, null);
    assert.deepEqual([...r.pending].sort(), ['CC-16', 'CC-18', 'CC-18-BASE', 'CT-14BIS', 'CT-22', 'CT-23BIS-1']);
    assert.ok(r.indicative.max > 0n);
  });
  test('بعد القبول تصبح الحصيلة نهائية', () => {
    const r = reading(est({ event: { causeProven: false }, decisions: acceptAll }), 'unproven');
    assert.deepEqual(r.final, r.indicative);
    assert.deepEqual(r.pending, []);
  });
  test('رفض قاعدة لا بديل لها يمنع الحصيلة النهائية', () => {
    const r = reading(est({ event: { causeProven: false }, decisions: { ...acceptAll, 'CT-23BIS-1': { decision: 'reject', date: TODAY } } }), 'unproven');
    assert.equal(r.final, null);
    assert.ok(r.excluded.length > 0);
  });
});

describe('فحص الإجراءات', () => {
  test('ملف سليم: لا إخلال', () => {
    const bad = auditProcedure(book, make(), TODAY).filter((c) => c.status !== 'ok' && c.status !== 'na');
    assert.deepEqual(bad.map((c) => c.id), []);
  });
  test('أجل الاستدعاء: قبل الحد، عليه، بعده', () => {
    const s = (received: string, agreement = 'cadre') =>
      status({ agreement, procedure: { summonsReceivedDate: received, councilDate: '2026-05-20' } }, 'council.summons.delay');
    assert.equal(s('2026-05-18'), 'breach'); // يومان
    assert.equal(s('2026-05-17'), 'open'); // 3 أيام: طريقة الاحتساب غير محسومة
    assert.equal(s('2026-05-16'), 'ok'); // 3 أيام كاملة بين التاريخين
    assert.equal(s('2026-05-16', 'agricole'), 'breach');
    assert.equal(s('2026-05-11', 'commerce'), 'ok');
    assert.equal(s('2026-05-12', 'commerce'), 'open');
  });
  test('تاريخ الإرسال وحده لا يكفي لإثبات الأجل', () => {
    assert.equal(status({ procedure: { summonsReceivedDate: undefined } }, 'council.summons.delay'), 'open');
    assert.equal(status({ procedure: { summonsReceivedDate: undefined, summonsSentDate: '2026-05-19' } }, 'council.summons.delay'), 'breach');
    assert.equal(status({ procedure: { summonsReceivedDate: undefined, summonsSentDate: undefined } }, 'council.summons.delay'), 'unknown');
  });
  test('«لا أعرف» ليست مخالفة ولا سلامة', () => {
    assert.equal(status({ procedure: { councilHeld: undefined } }, 'council.held'), 'unknown');
  });
  test('استثناء المجلس يُعرض كنقطة مفتوحة لا كسلامة', () => {
    assert.equal(status({ procedure: { councilHeld: false, councilExemption: 'final-conviction' } }, 'council.held'), 'open');
  });
  test('هيكل المجلس حسب العدد', () => {
    const s = (employees: number | undefined, hasCouncil: boolean | undefined, agreement = 'cadre') =>
      status({ agreement, establishment: { employees, hasCouncil } }, 'council.body');
    assert.equal(s(20, false), 'breach');
    assert.equal(s(19, false), 'open');
    assert.equal(s(20, false, 'agricole'), 'open');
    assert.equal(s(40, false, 'agricole'), 'breach');
    assert.equal(s(undefined, false), 'unknown');
    assert.equal(s(5, true), 'ok');
  });
  test('الآجال المرتبطة بالإيقاف', () => {
    assert.equal(status({ procedure: { councilConvenedDate: '2026-05-08' } }, 'council.convene'), 'ok');
    assert.equal(status({ procedure: { councilConvenedDate: '2026-05-09' } }, 'council.convene'), 'breach');
    assert.equal(status({ procedure: { councilDate: '2026-06-05' } }, 'council.opinion'), 'ok');
    assert.equal(status({ procedure: { councilDate: '2026-06-06' } }, 'council.opinion'), 'breach');
    assert.equal(status({ procedure: { suspensionDate: undefined } }, 'suspension.max'), 'na');
    assert.equal(status({ procedure: { decisionDate: '2026-06-06' } }, 'suspension.max'), 'breach');
  });
  test('سقوط التتبع في الفلاحية: شهران', () => {
    const s = (sent: string) => status({ agreement: 'agricole', event: { factDate: '2026-03-10' }, procedure: { summonsSentDate: sent } }, 'prescription');
    assert.equal(s('2026-05-10'), 'ok');
    assert.equal(s('2026-05-11'), 'breach');
    assert.equal(status({}, 'prescription'), undefined);
  });
  test('الاستجواب الكتابي: وجوبي في التجارة، موصى به في الإطارية', () => {
    assert.equal(status({ procedure: { explanationsWritten: false } }, 'explanations'), 'ok');
    assert.equal(status({ agreement: 'commerce', procedure: { explanationsWritten: false } }, 'explanations'), 'breach');
    assert.equal(status({ procedure: { explanationsGiven: false } }, 'explanations'), 'breach');
  });
  test('ترك المركز يحتاج تنبيها، حتى في الإطارية بسند قضائي', () => {
    const c = auditProcedure(book, make({ event: { motive: 'abandonment' }, procedure: { resumeCallMade: false } }), TODAY).find((x) => x.id === 'abandonment.call');
    assert.equal(c?.status, 'breach');
    assert.equal(c?.rule?.id, 'JUR-44170');
  });
  test('ممثل العمال: رأي متفقد الشغل', () => {
    assert.equal(status({ worker: { protectedRep: true }, procedure: { inspectorOpinion: false } }, 'protected.opinion'), 'breach');
    assert.equal(status({}, 'protected.opinion'), 'na');
    assert.equal(status({ worker: { protectedRep: undefined } }, 'protected.opinion'), 'unknown');
  });
  test('الإعلام المسبق غير مطلوب عند الخطأ الفادح', () => {
    assert.equal(status({}, 'notice.observed'), 'na');
    assert.equal(status({ event: { graveFault: false } }, 'notice.observed'), 'breach');
    assert.equal(status({ event: { graveFault: false }, procedure: { noticeLetterDate: '2026-05-01', noticeRegistered: true } }, 'notice.observed'), 'ok');
    assert.equal(status({ event: { graveFault: false }, procedure: { noticeLetterDate: '2026-05-01', noticeRegistered: false } }, 'notice.observed'), 'breach');
  });
});

describe('حاجز الأمان قبل الطرد', () => {
  const before = { event: { terminationDate: undefined }, procedure: { decisionDate: undefined, decisionWritten: undefined, reasonsStated: undefined } };
  test('جاهز فقط عند اكتمال الشروط', () => {
    assert.deepEqual(readiness(book, make(before), TODAY), { ready: true, blocking: [], causeMissing: false });
  });
  test('شرط ناقص أو مجهول أو سبب غير ثابت يغلق الحاجز', () => {
    const r = readiness(book, make({ ...before, procedure: { ...before.procedure, councilHeld: undefined } }), TODAY);
    assert.equal(r.ready, false);
    assert.ok(r.blocking.some((c) => c.id === 'council.held'));
    assert.equal(readiness(book, make({ ...before, event: { ...before.event, causeProven: undefined } }), TODAY).ready, false);
  });
});

describe('الآجال', () => {
  const c = (lawsuitDate: string | undefined, asOf = '2027-01-01') =>
    claimStatus(book, make({ event: { terminationDate: '2026-06-01', lawsuitDate } }), asOf);
  test('سقوط الحق بعد سنة: اليوم نفسه ثم اليوم الموالي', () => {
    assert.equal(c('2027-06-01')?.state, 'in-time');
    assert.equal(c('2027-06-02')?.state, 'late');
    assert.equal(c(undefined)?.state, 'running');
    assert.equal(c(undefined)?.daysLeft, 151);
    assert.equal(c(undefined, '2027-06-02')?.state, 'expired');
    assert.equal(claimStatus(book, make({ event: { terminationDate: undefined } }), TODAY), null);
  });
  test('التنبيه بسقوط الحق يظهر قبل الأصل', () => {
    const e = est({ event: { terminationDate: '2025-01-01', lawsuitDate: '2026-02-01' } });
    assert.match(e.alerts[0]?.ar ?? '', /سنة/);
  });
  test('الاستئناف 20 يوما والامتداد عند العطلة', () => {
    const a = appealDeadline(book, 'appeal.delay', '2026-06-01', []);
    assert.equal(a.deadline, '2026-06-21'); // الأحد
    assert.equal(a.extended, '2026-06-22');
    const h = appealDeadline(book, 'cassation.delay', '2026-06-01', ['2026-06-22']);
    assert.equal(h.extended, '2026-06-23');
    assert.equal(appealDeadline(book, 'appeal.delay', '2026-06-03', []).extended, null);
  });
  test('خطة ما قبل الطرد حسب الاتفاقية', () => {
    const f = (agreement: string) =>
      buildPlan(book, make({ agreement, procedure: { suspensionDate: '2026-06-15', councilDate: undefined } }), '2026-06-15');
    const step = (a: string, id: string) => f(a).steps.find((s) => s.id === id);
    assert.equal(step('cadre', 'convene')?.latest, '2026-06-18');
    assert.equal(step('cadre', 'council')?.earliest, '2026-06-19');
    assert.equal(step('cadre', 'council')?.latest, '2026-07-15');
    assert.equal(step('commerce', 'council')?.earliest, '2026-06-24');
    assert.equal(step('agricole', 'convene'), undefined);
    assert.equal(step('agricole', 'summons')?.latest, '2026-07-04'); // شهران من 4 ماي
    assert.deepEqual(f('cadre').conflicts, []);
  });
  test('تعارض الآجال يُنبَّه إليه', () => {
    const p = buildPlan(book, make({ agreement: 'commerce', procedure: { suspensionDate: '2026-05-20' } }), '2026-06-15');
    assert.ok(p.conflicts.length > 0);
  });
});

describe('التقييم الكامل', () => {
  test('نفس المعطيات تعطي نفس النتيجة، ولا يتغير الملف', () => {
    const f = make({ event: { causeProven: false } });
    const copy = structuredClone(f);
    assert.deepEqual(evaluateCase(f, TODAY, book), evaluateCase(f, TODAY, book));
    assert.deepEqual(f, copy);
  });
  test('اتفاقية مجهولة تعطي خطأ واضحا', () => {
    assert.equal(est({ agreement: 'inconnue' }).ok, false);
  });
  test('الطرد المتوقع يُحسب بتاريخ اليوم', () => {
    const e = est({ event: { terminationDate: undefined } });
    assert.equal(e.seniorityMonths, 96);
    assert.ok(e.alerts.some((a) => a.ar.includes(TODAY)));
  });
  test('تغيير الاتفاقية يغير النتيجة', () => {
    const max = (agreement: string) => reading(est({ agreement, worker: { hireDate: '2006-06-01' }, event: { causeProven: false } }), 'unproven').indicative.max;
    assert.notEqual(max('cadre'), max('agricole'));
    assert.notEqual(max('cadre'), max('commerce'));
  });
});

describe('خطط بقية أسباب الإنهاء', () => {
  const steps = (p: Patch) => buildPlan(book, make({ ...p, event: { terminationDate: undefined, ...p.event } }), TODAY).steps.map((s) => s.id);
  test('الاقتصادي: رأي اللجنة قبل القرار، دون مجلس تأديب', () => {
    assert.deepEqual(steps({ event: { motive: 'economic' } }), ['commission', 'decision', 'certificate']);
  });
  test('سبب آخر، وممثل للعمال', () => {
    assert.deepEqual(steps({ event: { motive: 'other' }, worker: { protectedRep: true } }), ['inspector', 'decision', 'certificate']);
  });
  test('ترك المركز يبدأ بالتنبيه', () => {
    assert.equal(steps({ event: { motive: 'abandonment' } })[0], 'resume-call');
  });
  test('المجلة وحدها: لا خطوة مجلس مختلقة، والإعلام دون قاعدة مبلغ يمنع الحصيلة النهائية', () => {
    assert.ok(!steps({ agreement: 'code' }).includes('council'));
    const r = reading(est({ agreement: 'code', event: { causeProven: false }, decisions: acceptAll }), 'unproven');
    assert.equal(r.final, null);
  });
  test('سقوط التتبع قبل البدء يظهر كتعارض', () => {
    const p = buildPlan(book, make({ agreement: 'agricole', event: { factDate: '2026-01-10' } }), TODAY);
    assert.ok(p.conflicts.some((c) => c.ar.includes('2026-03-10')));
  });
  test('التقييم الكامل قبل الطرد يعطي الخطة والحاجز، وبعده لا', () => {
    const before = evaluateCase(make({ event: { terminationDate: undefined } }), TODAY, book);
    assert.ok(before.plan && before.readiness);
    const after = evaluateCase(make(), TODAY, book);
    assert.equal(after.plan, null);
    assert.equal(after.claim?.state, 'running');
    assert.deepEqual(evaluateCase(make({ wage: { lastMonth: [] } }), TODAY, book).checks, []);
  });
  test('إجراء سقط أجله دون إنجاز', () => {
    assert.equal(status({ procedure: { councilConvenedDate: undefined } }, 'council.convene'), 'breach');
    assert.equal(status({ procedure: { suspensionDate: '2026-06-14', councilConvenedDate: undefined } }, 'council.convene'), 'unknown');
  });
});

describe('عيوب كشفتها مراجعة الأمثلة', () => {
  const match = (p: Patch) => Object.fromEntries(est(p).scenarios.map((s) => [s.id, s.match]));
  test('ترك المركز دون تنبيه: السبب غير ثابت ولو صرّح المستعمل بثبوته', () => {
    const p: Patch = { event: { motive: 'abandonment' }, procedure: { resumeCallMade: false } };
    assert.deepEqual(match(p), { sound: 'no', breach: 'no', unproven: 'yes' });
    assert.ok(est(p).alerts.some((a) => a.ar.includes('ترك المركز')));
    assert.equal(match({ ...p, procedure: { resumeCallMade: undefined } })['unproven'], 'possible');
    assert.equal(match({ ...p, procedure: { resumeCallMade: true } })['unproven'], 'no');
    assert.equal(readiness(book, make(p), TODAY).causeMissing, true);
  });
  test('لا تنبيه إلى اتفاقية أخرى إن اختيرت الاتفاقية المقترحة', () => {
    const has = (agreement: string, activity: string) =>
      est({ agreement, establishment: { activity } }).alerts.some((a) => a.ar.includes('اتفاقية أخرى'));
    assert.equal(has('agricole', 'raising'), false);
    assert.equal(has('cadre', 'raising'), true);
    assert.equal(has('agricole', 'processing'), true);
  });
  test('لا إعلام مسبق في العقد محدد المدة', () => {
    assert.equal(status({ contract: { type: 'CDD', endDate: '2026-09-16' }, event: { graveFault: false } }, 'notice.observed'), 'na');
  });
  test('الطرد الاقتصادي دون رأي: يُشرح لماذا عُدّ تعسفيا', () => {
    const e = est({ event: { motive: 'economic', graveFault: false }, procedure: { economicOpinion: false } });
    assert.ok(e.alerts.some((a) => a.ar.includes('رأي اللجنة')));
  });
});
