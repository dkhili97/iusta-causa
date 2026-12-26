import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadRuleBook } from '../src/engine/node.ts';
import { newDraft, type Answers, type Draft } from '../src/app/questions.ts';
import { factsOf } from '../src/app/facts.ts';
import { chancesOf, compareSettlement, EVIDENCE, evidenceFor, GOALS, opponentArguments, whatIf, type Goal } from '../src/app/chances.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const sound: Answers = {
  stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, hireDate: '2016-12-01', category: 'worker', protectedRep: false,
  contractType: 'CDI', inTrial: false, wages: [{ label: 'أجر', amount: '1000' }], terminationDate: '2026-12-01', causeProven: true, graveFault: true,
  explanationsGiven: true, explanationsWritten: true, suspended: false, councilHeld: true, councilDate: '2026-11-25', summonsSentDate: '2026-11-10', summonsReceivedDate: '2026-11-12',
  summonsRegistered: true, fileRequested: true, fileGiven: true, defenceAllowed: true, rapporteurNeutral: true, minutesSigned: true, decisionDate: '2026-12-01',
  decisionWritten: true, reasonsStated: true, lawsuitFiled: false,
};
const draft = (a: Answers = {}, extra: Partial<Draft> = {}): Draft => ({ ...newDraft('x', TODAY), answers: { ...sound, ...a }, ...extra });
const all = (d: Draft, v: 'have' | 'weak' | 'missing') => Object.fromEntries(evidenceFor(d).map((e) => [e.id, v]));
const get = (d: Draft) => chancesOf(d, TODAY, book);
const range = (d: Draft, g: Goal) => {
  const r = get(d).goals.find((x) => x.id === g)?.range;
  assert.ok(r, g);
  return r;
};

describe('الحظوظ', () => {
  test('مجال لا رقم، بين 5 و95، ومضاعفات 5، بعرض 10 على الأقل', () => {
    for (const d of [draft(), draft({ causeProven: false }), draft({ councilHeld: false, exemption: 'none' }), { ...draft(), evidence: all(draft(), 'have') }]) {
      for (const g of get(d).goals) if (g.range) {
        const { low, high } = g.range;
        assert.ok(low >= 5 && high <= 95 && high - low >= 10 && low % 5 === 0 && high % 5 === 0, JSON.stringify(g));
      }
    }
  });
  test('رفض الدعوى أصعب من حصرها، وحصرها أصعب من تخفيضها', () => {
    for (const d of [draft(), draft({ causeProven: false }), draft({ councilHeld: false, exemption: 'none' }), draft({ defenceAllowed: false })]) {
      const [a, b, c] = GOALS.map((g) => range(d, g.id));
      assert.ok(a!.low <= b!.low && b!.low <= c!.low && a!.high <= b!.high && b!.high <= c!.high);
    }
  });
  test('ملف سليم أقوى من ملف دون مجلس، وهذا أقوى من سبب غير ثابت', () => {
    const none = draft({ councilHeld: false, exemption: 'none' });
    assert.ok(range(draft(), 'reject').low > range(none, 'reject').high);
    assert.ok(range(none, 'limited').high > range(draft({ causeProven: false }), 'limited').high);
    assert.ok(range(draft({ causeProven: false }), 'reject').high <= 15);
  });
  test('غياب المجلس يوسّع مجال «الحصر»: القراءتان معا', () => {
    const r = range(draft({ councilHeld: false, exemption: 'none' }), 'limited');
    assert.ok(r.high - r.low >= 25);
    assert.ok(get(draft({ councilHeld: false, exemption: 'none' })).trends.includes('council'));
  });
  test('الأدلة ترفع وتضيّق، ونقصها يخفض', () => {
    const base = draft();
    const strong = range({ ...base, evidence: all(base, 'have') }, 'reject'), weak = range({ ...base, evidence: all(base, 'missing') }, 'reject');
    assert.ok(strong.low > weak.high);
    assert.ok(strong.high - strong.low < range(base, 'reject').high - range(base, 'reject').low);
  });
  test('معطى حاسم ناقص: لا مؤشر، بل قائمة النقص', () => {
    for (const [a, id] of [[{ causeProven: 'unknown' }, 'causeProven'], [{ councilHeld: 'unknown' }, 'councilHeld']] as [Answers, string][]) {
      const c = get(draft(a));
      assert.equal(c.state, 'blocked');
      assert.ok(c.missing.some((q) => q.id === id), id);
      assert.ok(c.goals.every((g) => g.range === null));
    }
    assert.equal(get({ ...newDraft('x', TODAY) }).state, 'blocked');
  });
  test('سقوط الدعوى بمرور السنة يقلب المؤشر', () => {
    const late = draft({ causeProven: false, terminationDate: '2025-06-01', decisionDate: '2025-06-01', lawsuitFiled: true, lawsuitDate: '2026-07-01' });
    assert.ok(range(late, 'reject').low >= 70);
  });
  test('درجة الثقة: عالية فقط مع أدلة مسجلة', () => {
    const base = draft();
    assert.notEqual(get(base).confidence, 'high');
    assert.equal(get({ ...base, evidence: all(base, 'have') }).confidence, 'high');
  });
  test('كل محور وكل عامل باللغتين', () => {
    const c = get(draft({ councilHeld: false, exemption: 'none' }));
    assert.equal(c.axes.length, 6);
    for (const x of [...c.axes.flatMap((a) => [a.title, a.why]), ...c.goals.flatMap((g) => [g.title, g.meaning])]) assert.ok(x.ar && x.fr);
  });
  test('عقد محدد المدة: لا يُعرض هدف الحصر الإجرائي', () => {
    const c = get(draft({ contractType: 'CDD', endDate: '2027-06-01', cddException: true, cddWritten: true }));
    assert.equal(c.goals.find((g) => g.id === 'limited')?.range, null);
    assert.ok(c.goals.find((g) => g.id === 'reject')?.range);
  });
});

describe('ماذا لو؟', () => {
  test('انعقاد المجلس يرفع الحظوظ ويخفض المبلغ', () => {
    const w = whatIf(draft({ councilHeld: false, exemption: 'none' }), 'reject', TODAY, book);
    const council = w.improve.find((x) => x.id === 'council');
    assert.ok(council && council.gain > 0);
    assert.ok(council.risk && council.risk.max < factsOf(draft({ councilHeld: false, exemption: 'none' }), TODAY, book).risk!.max);
    assert.ok(w.improve.every((x, i, l) => i === 0 || l[i - 1]!.gain >= x.gain));
  });
  test('ما هو قائم يظهر كعامل رافع: خسارته تخفض المؤشر', () => {
    const w = whatIf(draft(), 'reject', TODAY, book);
    assert.ok(w.protect.some((x) => x.id === 'council' && x.gain < 0));
    assert.ok(!w.improve.some((x) => x.id === 'council'));
  });
  test('ملف غير قابل للتقييم: لا محاكاة', () => {
    assert.deepEqual(whatIf(draft({ causeProven: 'unknown' }), 'reject', TODAY, book), { improve: [], protect: [] });
  });
  test('المحاكاة لا تغير الملف', () => {
    const d = draft({ councilHeld: false, exemption: 'none' }), copy = structuredClone(d);
    whatIf(d, 'limited', TODAY, book);
    assert.deepEqual(d, copy);
  });
});

describe('الحجج والأدلة والصلح', () => {
  const args = (a: Answers) => opponentArguments(draft(a), TODAY, book).map((x) => x.id);
  test('الحجج تتبع الوقائع', () => {
    assert.ok(args({ councilHeld: false, exemption: 'none' }).includes('no-council'));
    assert.ok(!args({}).includes('no-council'));
    assert.ok(args({ reasonsStated: false }).includes('no-reasons'));
    assert.ok(args({ motive: 'abandonment', resumeCallMade: false }).includes('no-call'));
    assert.ok(args({ motive: 'economic', economicOpinion: false }).includes('no-commission'));
    assert.ok(args({ protectedRep: true, inspectorOpinion: false }).includes('no-inspector'));
    assert.ok(args({ graveFault: false, noticeGiven: false }).includes('dues'));
  });
  test('كل حجة لها رد وسند معروف', () => {
    const refs = new Set([...book.rules.map((r) => r.id)]);
    for (const m of ['fault', 'abandonment', 'economic', 'other'] as const) {
      for (const x of opponentArguments(draft({ motive: m, councilHeld: false, exemption: 'none', defenceAllowed: false, reasonsStated: false, protectedRep: true, resumeCallMade: false, economicOpinion: false }), TODAY, book)) {
        assert.ok(x.claim.ar && x.claim.fr && x.reply.ar && x.reply.fr, x.id);
        assert.ok(x.rules.length + x.cases.length + x.articles.length > 0, x.id);
        for (const r of x.rules) assert.ok(refs.has(r), r);
      }
    }
  });
  test('قائمة الأدلة تتبع السبب', () => {
    assert.ok(evidenceFor(draft({ motive: 'economic' })).some((e) => e.id === 'commission'));
    assert.ok(!evidenceFor(draft()).some((e) => e.id === 'commission'));
    assert.equal(new Set(EVIDENCE.map((e) => e.id)).size, EVIDENCE.length);
  });
  test('مقارنة الصلح بكلفة مواصلة القضية', () => {
    const risk = { min: 1_000_000n, max: 20_000_000n };
    assert.deepEqual(compareSettlement(risk, '500', '300'), { offer: 500_000n, costs: 300_000n, min: 1_300_000n, max: 20_300_000n, verdict: 'below' });
    assert.equal(compareSettlement(risk, '5000', '')?.verdict, 'inside');
    assert.equal(compareSettlement(risk, '30000', '')?.verdict, 'above');
    assert.equal(compareSettlement(risk, '', ''), null);
    assert.equal(compareSettlement(risk, 'x', ''), null);
  });
});
