import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadRuleBook } from '../src/engine/node.ts';
import { auditProcedure } from '../src/engine/audit.ts';
import { diffDraft } from '../src/app/history.ts';
import { evidenceFor } from '../src/app/chances.ts';
import { buildPath, opinionOf, stepIds } from '../src/app/path.ts';
import { isDraft, newDraft, toCase, visibleQuestions, type Answers, type Draft, type Sanction } from '../src/app/questions.ts';
import { auditReport } from '../src/app/report.ts';
import { erasedOn } from '../src/app/sanctions.ts';
import { resolveRule } from '../src/engine/rules.ts';
import { toDocx } from '../src/app/docx.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const sound: Answers = {
  stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, hireDate: '2016-12-01', category: 'worker', protectedRep: false, absence: 'none',
  contractType: 'CDI', inTrial: false, wages: [{ label: 'أجر', amount: '1000' }], terminationDate: '2026-12-01', factDate: '2026-11-03', faultKind: 'theft', causeProven: true, graveFault: true,
  explanationsGiven: true, explanationsWritten: true, suspended: false, councilConvenedDate: '2026-11-08', councilHeld: true, councilDate: '2026-11-25', summonsSentDate: '2026-11-10', summonsReceivedDate: '2026-11-12',
  summonsRegistered: true, fileRequested: true, fileGiven: true, defenceAllowed: true, rapporteurNeutral: true, minutesSigned: true, decisionDate: '2026-12-01',
  decisionWritten: true, reasonsStated: true, certificateGiven: true, lawsuitFiled: false,
};
const draft = (a: Answers = {}, extra: Partial<Draft> = {}): Draft => ({ ...newDraft('x', TODAY), answers: { ...sound, ...a }, ...extra });
const only = (answers: Answers, extra: Partial<Draft> = {}): Draft => ({ ...newDraft('x', TODAY), answers, ...extra });
const path = (d: Draft) => buildPath(d, TODAY, book);
const opinion = (d: Draft) => opinionOf(d, path(d), TODAY, book);
const step = (d: Draft, id: string) => { const s = path(d).steps.find((x) => x.id === id); assert.ok(s, id); return s; };
const point = (d: Draft, id: string) => path(d).steps.flatMap((s) => s.points).find((p) => p.id === id);
const proven = (d: Draft): Draft => ({ ...d, evidence: Object.fromEntries(evidenceFor(d).map((e) => [e.id, 'have' as const])) });

describe('المسار', () => {
  test('المراحل تتبع السبب والرد والعقد', () => {
    assert.deepEqual(stepIds({}), ['start']);
    assert.deepEqual(stepIds({ stage: 'before', motive: 'unknown' }), ['start']);
    const before = { stage: 'before', motive: 'fault' };
    assert.ok(stepIds({ ...before, response: 'dismissal' }).includes('decision'));
    assert.ok(!stepIds({ ...before, response: 'first' }).includes('council'), 'الدرجة الأولى دون مجلس');
    assert.ok(stepIds({ ...before, response: 'second' }).includes('council'), 'الدرجة الثانية بمجلس');
    assert.ok(!stepIds({ ...before, response: 'second' }).includes('decision'));
    assert.equal(stepIds({ ...before, response: 'none' }).at(-1), 'close');
    assert.ok(stepIds({ stage: 'after', motive: 'fault', response: 'first' }).includes('decision'), 'التدقيق يتجاهل رد ما قبل الطرد');
    assert.ok(stepIds({ ...before, protectedRep: true }).includes('inspector'));
    assert.ok(stepIds({ stage: 'before', motive: 'abandonment' }).includes('resume'));
    assert.ok(stepIds({ stage: 'before', motive: 'economic' }).includes('commission'));
    assert.ok(!stepIds({ stage: 'before', motive: 'economic' }).includes('council'));
    assert.deepEqual(stepIds({ ...before, inTrial: true }), ['start', 'frame', 'trial', 'exit']);
  });

  test('لا يتعطل أبدا، ولو أُجيب عن سؤال واحد فقط أو كان كل شيء مجهولا', () => {
    for (const stage of ['before', 'after']) for (const motive of ['fault', 'abandonment', 'economic', 'other', 'unknown']) for (const agreement of ['cadre', 'commerce', 'agricole']) {
      let a: Answers = { stage, motive };
      for (let i = 0; i < 6; i++) {
        const d = only(a, { agreement });
        assert.doesNotThrow(() => opinionOf(d, buildPath(d, TODAY, book), TODAY, book));
        a = { ...a, ...Object.fromEntries(visibleQuestions(a).filter((q) => !(q.id in a) && q.kind !== 'wages').map((q) => [q.id, 'unknown'])) };
      }
    }
  });

  test('كل سؤال وكل وثيقة وكل فحص في مرحلة له وجود، وكل فحص مطبق يظهر مرة واحدة', () => {
    for (const a of [sound, { ...sound, graveFault: false, noticeGiven: false }, { ...sound, motive: 'abandonment', resumeCallMade: true }, { ...sound, motive: 'economic', economicOpinion: true }, { ...sound, protectedRep: true, inspectorOpinion: true }]) {
      const d = only(a as Answers), { file } = toCase(d);
      assert.ok(file);
      const shown = path(d).steps.flatMap((s) => s.points.map((p) => p.id));
      assert.equal(new Set(shown).size, shown.length);
      for (const c of auditProcedure(book, file, TODAY)) if (c.status !== 'na') assert.ok(shown.includes(c.id), c.id);
    }
  });

  test('كل مرحلة لها سند باللغتين حيث يوجد نص', () => {
    for (const agreement of ['cadre', 'commerce', 'agricole']) for (const s of path(draft({ stage: 'before' }, { agreement })).steps) {
      assert.ok(s.title.ar && s.title.fr && s.aim.ar && s.who.fr, s.id);
      assert.ok(s.law.length > 0, `${agreement} ${s.id}`);
      for (const l of s.law) assert.ok(l.text.ar && l.text.fr && book.sources[l.source], l.id);
    }
  });

  test('قاعدة السكر تظهر في التجارة عند اختيار هذا الخطأ فقط', () => {
    const has = (a: Answers, agreement: string) => step(draft(a, { agreement }), 'qualify').law.some((l) => l.id === 'CO-34-ALCOHOL');
    assert.ok(has({ faultKind: 'alcohol' }, 'commerce'));
    assert.ok(!has({}, 'commerce') && !has({ faultKind: 'alcohol' }, 'cadre'));
  });

  test('قبل الطرد: المرحلة الحالية هي الأولى التي لم تُنجز', () => {
    assert.equal(path(only({ stage: 'before' })).current, 'start');
    assert.equal(path(only({ stage: 'before', motive: 'fault' })).current, 'facts');
    assert.equal(path(only({ stage: 'before', motive: 'fault', factDate: '2026-12-20', causeProven: false })).current, 'facts', 'دون أدلة لا ننتقل');
    assert.equal(path(only({ stage: 'before', motive: 'fault', factDate: '2026-12-20', causeProven: true })).current, 'frame');
  });

  test('القرار لا يُعتبر منجزا قبل تسجيله', () => {
    const { terminationDate: _t, decisionDate: _d, ...rest } = sound;
    const s = step(only({ ...rest, stage: 'before', response: 'dismissal' }), 'decision');
    assert.equal(s.state, 'todo');
  });

  test('آجال مؤرخة قبل الطرد', () => {
    const d = only({ stage: 'before', motive: 'fault', factDate: '2026-12-20', suspended: true, suspensionDate: '2026-12-21' }, { agreement: 'cadre' });
    assert.ok(step(d, 'council').latest);
    assert.ok(step(d, 'session').latest);
  });
});

describe('العقوبات', () => {
  const s = (id: string, date: string, kind: Sanction['kind'] = 'warning', factDate?: string): Sanction => ({ id, date, kind, ...(factDate ? { factDate } : {}) });
  const rule = (a: string) => resolveRule(book, 'sanction.erase', a, TODAY, {});

  test('المحو حسب الاتفاقية والدرجة', () => {
    const one = s('a', '2024-01-10'), two = s('b', '2021-01-10', 'long');
    assert.equal(erasedOn(one, [one], rule('cadre')), '2026-01-10');
    assert.equal(erasedOn(two, [two], rule('cadre')), '2026-01-10');
    assert.equal(erasedOn(two, [two], rule('commerce')), '2024-01-10');
    assert.equal(erasedOn(two, [two], rule('agricole')), '2026-01-10');
    assert.equal(erasedOn(one, [one], null), null);
  });
  test('عقوبة جديدة في الأثناء تمنع المحو', () => {
    const one = s('a', '2024-01-10'), next = s('b', '2025-06-01');
    assert.equal(erasedOn(one, [one, next], rule('cadre')), null);
    assert.equal(erasedOn(next, [one, next], rule('cadre')), '2027-06-01');
    assert.equal(erasedOn(one, [one, s('c', '2026-02-01')], rule('cadre')), '2026-01-10', 'بعد انقضاء الأجل لا أثر لها');
  });

  test('تبليغ العقوبة في الفلاحية خلال 7 أيام من الخطأ', () => {
    const base = { stage: 'before', motive: 'fault', response: 'first', factDate: '2026-12-10' };
    assert.equal(step(only(base, { agreement: 'agricole' }), 'sanction').latest, '2026-12-17');
    assert.equal(point(only(base, { agreement: 'agricole' }), 'recorded')?.status, 'breach');
    assert.equal(point(only(base, { agreement: 'agricole', sanctions: [s('a', '2026-12-17', 'warning', '2026-12-10')] }), 'recorded')?.status, 'ok');
    assert.equal(point(only(base, { agreement: 'agricole', sanctions: [s('a', '2026-12-18', 'warning', '2026-12-10')] }), 'recorded')?.status, 'breach');
    assert.equal(point(only(base, { agreement: 'agricole', sanctions: [s('a', '2026-12-01', 'warning', '2026-12-10')] }), 'recorded')?.status, 'breach', 'عقوبة قبل الخطأ لا تُحتسب');
    assert.equal(step(only(base), 'sanction').latest, null, 'لا أجل مذكور في الإطارية');
    assert.equal(step(only(base), 'sanction').state, 'todo');
    assert.equal(step(only(base, { sanctions: [s('a', '2026-12-20', 'blame', '2026-12-10')] }), 'sanction').state, 'done');
  });

  test('لا طرد من أجل خطأ عوقب عليه: خرق في الفلاحية، ومسألة مفتوحة حيث لا نص', () => {
    const extra = { sanctions: [s('a', '2026-11-06', 'warning', '2026-11-03')] };
    assert.equal(point(draft({}, { ...extra, agreement: 'agricole' }), 'once')?.status, 'breach');
    assert.equal(point(draft({}, extra), 'once')?.status, 'open');
    assert.equal(point(draft({}, { sanctions: [s('a', '2025-11-06', 'warning', '2025-11-03')] }), 'once'), undefined);
  });

  test('محفوظة في الملف وفي سجل التغييرات، وتاريخ خاطئ مرفوض', () => {
    const d = draft({}, { sanctions: [s('a', '2025-01-10')] });
    assert.ok(isDraft(d));
    assert.ok(!isDraft({ ...d, sanctions: [{ id: 'a', kind: 'warning', date: 'x' }] }));
    assert.equal(diffDraft(draft(), d).length, 1);
  });
});

describe('الرأي المعلل', () => {
  test('مطابق فقط إذا كانت كل النقاط محترمة ومثبتة', () => {
    const o = opinion(proven(draft({}, { agreement: 'cadre' })));
    assert.deepEqual(o.breaches.map((p) => p.id), []);
    assert.deepEqual(o.doubts.map((p) => p.id), []);
    assert.equal(o.verdict, 'compliant');
    assert.ok(o.unofficial > 0, 'نص الإطارية ليس رسميا: يُذكر ذلك');
  });
  test('دون أدلة مسجلة: تحفظات', () => {
    const o = opinion(draft());
    assert.equal(o.verdict, 'reserved');
    assert.ok(o.unproven.length > 0);
  });
  test('خرق جوهري: غير مطابق مع الأثر', () => {
    const o = opinion(proven(draft({ councilHeld: false, exemption: 'none' })));
    assert.equal(o.verdict, 'breach');
    assert.ok(o.breaches.some((p) => p.id === 'council.held'));
    assert.ok(o.effects.length >= 2);
  });
  test('سبب غير ثابت: أثر الطرد التعسفي', () => {
    const o = opinion(draft({ causeProven: false }));
    assert.equal(o.verdict, 'breach');
    assert.ok(o.effects.some((l) => l.id === resolveRule(book, 'damages.abusive', 'cadre', '2026-12-01', {})?.id));
  });
  test('مجلس بعد القرار لا يُصلح شيئا', () => {
    const o = opinion(draft({ councilDate: '2026-12-05' }));
    assert.equal(o.breaches.find((p) => p.id === 'council.held')?.status, 'breach');
    assert.equal(o.verdict, 'breach');
  });
  test('معطيات جوهرية ناقصة: لا رأي', () => {
    const { councilHeld: _c, ...rest } = sound;
    assert.equal(opinion(only(rest)).verdict, 'incomplete');
    assert.equal(opinion(only({ stage: 'after' })).verdict, 'incomplete');
    assert.equal(opinion(draft({ causeProven: 'unknown' })).verdict, 'incomplete');
    assert.equal(opinion(only({ ...sound, absence: 'unknown' })).verdict, 'incomplete');
  });
  test('المرض والولادة', () => {
    assert.equal(opinion(proven(draft({ absence: 'maternity' }))).verdict, 'reserved');
    assert.equal(opinion(draft({ motive: 'abandonment', resumeCallMade: true, absence: 'sickness' })).verdict, 'breach');
  });
  test('التجربة وعقد محدد المدة: مسألة مفتوحة لا حكم', () => {
    assert.equal(point(draft({ inTrial: true }), 'trial')?.status, 'open');
    assert.equal(opinion(proven(draft({ inTrial: true }))).verdict, 'reserved');
    assert.equal(point(draft({ contractType: 'CDD', endDate: '2027-06-01', cddWritten: true, cddException: 'replacement' }), 'cdd')?.status, 'open');
  });
  test('قبل الطرد يتحدث عن الجاهزية لا عن المطابقة', () => {
    const o = opinion(draft({ stage: 'before', causeProven: false }));
    assert.match(o.title.fr, /Ne licenciez pas/);
  });
  test('التقرير باللغتين: Word صالح، ودون هوية العامل', () => {
    const d = draft({ councilHeld: false, exemption: 'none' }, { title: 'T-1', identity: { employee: 'NOM-SECRET' } });
    for (const lang of ['ar', 'fr'] as const) {
      const doc = auditReport(d, lang, TODAY, book), all = JSON.stringify(doc);
      assert.ok(all.includes('T-1') && !all.includes('NOM-SECRET') && !/undefined|\d{4}-\d{2}-\d{2}/.test(JSON.stringify(doc.blocks)));
      assert.ok(toDocx(doc).length > 1000);
    }
  });
});
