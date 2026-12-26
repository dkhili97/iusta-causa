import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadRuleBook } from '../src/engine/node.ts';
import { newDraft, type Answers, type Draft } from '../src/app/questions.ts';
import { render, startValues, TEMPLATES, mentionsOf, type Template } from '../src/app/templates.ts';
import { caseReport } from '../src/app/report.ts';
import { isDoc, toHtml, type Doc } from '../src/app/document.ts';
import { toDocx } from '../src/app/docx.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const answers: Answers = {
  stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, hireDate: '2016-12-01', category: 'worker', contractType: 'CDI', inTrial: false,
  wages: [{ label: 'أجر', amount: '1000' }], terminationDate: '2026-12-01', causeProven: true, graveFault: true, factDate: '2026-11-03', councilHeld: true, councilDate: '2026-11-25', exemption: 'none',
};
const draft: Draft = { ...newDraft('x', TODAY), title: 'ملف 1', answers, identity: { company: 'المؤسسة س', worker: 'العامل ع', signer: 'الممثل القانوني', city: 'تونس' } };
const full = (tpl: Template, lang: 'ar' | 'fr') => {
  const v = startValues(tpl, draft, lang);
  for (const f of tpl.fields) if (!v[f.id]) v[f.id] = f.kind === 'date' ? '2026-12-30' : f.kind === 'money' ? '1500' : lang === 'ar' ? 'قيمة' : 'valeur';
  return v;
};
const flat = (d: Doc) => JSON.stringify(d.blocks);

describe('النماذج', () => {
  test('كل النماذج المطلوبة موجودة، باللغتين، وبياناتها مرتبطة بالنص', () => {
    assert.deepEqual(TEMPLATES.map((x) => x.id).sort(), ['questionnaire', 'incident', 'finding', 'witness', 'suspension', 'summons', 'fileReceipt', 'rapporteur', 'minutes', 'opinion', 'dismissal', 'notice', 'resumeCall', 'warning', 'inspection', 'certificate', 'balance', 'settlement', 'lawyer'].sort());
    const rules = new Set(book.rules.map((r) => r.id));
    for (const x of TEMPLATES) {
      assert.equal(new Set(x.fields.map((f) => f.id)).size, x.fields.length, x.id);
      assert.ok(x.mistakes.length > 0 && x.when.ar && x.when.fr, x.id);
      for (const lang of ['ar', 'fr'] as const) {
        const used = new Set([...x.body[lang].matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
        for (const f of x.fields) assert.ok(used.has(f.id), `${x.id}/${lang}: ${f.id} غير مستعمل`);
        for (const u of used) assert.ok(u === 'today' || x.fields.some((f) => f.id === u), `${x.id}/${lang}: ${u} مجهول`);
      }
      for (const f of x.fields) for (const r of f.basis?.rules ?? []) assert.ok(rules.has(r) || /^(A|L25)-/.test(r), `${x.id}: ${r}`);
    }
  });
  test('بيان وجوبي ناقص يُذكر، والوثيقة الكاملة لا ينقصها شيء', () => {
    for (const x of TEMPLATES) for (const lang of ['ar', 'fr'] as const) {
      assert.deepEqual(mentionsOf(x, full(x, lang), undefined, lang).filter((m) => !m.ok), [], `${x.id}/${lang}`);
      const required = x.fields.find((f) => f.required);
      if (required) assert.ok(mentionsOf(x, { ...full(x, lang), [required.id]: ' ' }, undefined, lang).some((m) => !m.ok && m.field.id === required.id), x.id);
    }
  });
  test('حماية الممثلين (الفصل 167) لا تُقدَّم سندا لكل عامل', () => {
    for (const x of TEMPLATES) for (const f of x.fields) assert.ok(!f.basis?.rules?.includes('A-167'), x.id);
  });
  test('حذف البيان من النص المعدل يجعله ناقصا', () => {
    const x = TEMPLATES.find((y) => y.id === 'dismissal')!;
    const text = x.body.ar.replace('{reasons}', '');
    assert.ok(mentionsOf(x, full(x, 'ar'), text, 'ar').some((m) => m.field.id === 'reasons' && !m.ok));
  });
  test('تاريخ التحرير هو تاريخ اليوم دائما، ولا يمكن تغييره بقيمة مدخلة', () => {
    for (const x of TEMPLATES) {
      const d = render(x, { ...full(x, 'ar'), today: '2020-01-01' }, 'ar', TODAY, true);
      assert.equal(d.createdOn, TODAY);
      assert.ok(flat(d).includes('26/12/2026'), x.id);
      assert.ok(!flat(d).includes('2020'), x.id);
    }
  });
  test('المعطيات تأتي من الملف، والناقص يظهر فراغا لا قيمة مخترعة', () => {
    const x = TEMPLATES.find((y) => y.id === 'certificate')!;
    const v = startValues(x, draft, 'fr');
    assert.equal(v['worker'], 'العامل ع');
    assert.equal(v['hireDate'], '2016-12-01');
    const d = render(x, { ...v, job: '' }, 'fr', TODAY, true);
    assert.ok(flat(d).includes('……'));
    assert.doesNotMatch(flat(d), /\{\w+\}/);
  });
});

describe('الوثيقة: HTML وWord', () => {
  const x = TEMPLATES.find((y) => y.id === 'summons')!;
  const doc = render(x, { ...full(x, 'ar'), worker: '<b>& "ع"</b>' }, 'ar', TODAY, true);
  test('HTML آمن واتجاهه صحيح، والمسودة معلَّمة', () => {
    const h = toHtml(doc);
    assert.match(h, /<html lang="ar" dir="rtl">/);
    assert.ok(!h.includes('<b>&'));
    assert.ok(h.includes('&lt;b&gt;&amp;'));
    assert.ok(h.includes('مسودة'));
    assert.ok(!toHtml({ ...doc, draft: false }).includes('مسودة'));
  });
  test('ملف Word سليم البنية', () => {
    const z = Buffer.from(toDocx(doc));
    assert.equal(z.readUInt32LE(0), 0x04034b50);
    assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
    const s = z.toString('utf8');
    for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/header1.xml', 'word/footer1.xml']) assert.ok(s.includes(p), p);
    assert.ok(s.includes('<w:bidi/>') && s.includes('<w:rtl/>'));
    // النص العربي مقسم إلى مقاطع: يُجمع نصها قبل المقارنة.
    assert.ok(s.replace(/<\/w:t>.*?<w:t [^>]*>/g, '').includes('&lt;b&gt;&amp;'));
    assert.ok(!s.includes('<b>'));
  });
  test('رابط المصدر في وثيقة عربية يبقى من اليسار إلى اليمين', () => {
    const s = Buffer.from(toDocx({ ...doc, blocks: [{ kind: 'note', text: 'https://a.tn/%D9%85.pdf' }] })).toString('utf8');
    assert.ok(s.includes('>https://a.tn/%D9%85.pdf</w:t>'));
  });
  test('التحقق من وثيقة واردة من النافذة', () => {
    assert.ok(isDoc(doc));
    assert.ok(!isDoc({ ...doc, lang: 'en' }));
    assert.ok(!isDoc({ ...doc, blocks: [{ kind: 'p' }] }));
    assert.ok(!isDoc(null));
  });
});

describe('التقرير الكامل للملف', () => {
  for (const lang of ['ar', 'fr'] as const) test(`يضم الوقائع والإجراءات والمبالغ والحجج والمصادر (${lang})`, () => {
    const r = caseReport({ ...draft, answers: { ...answers, councilHeld: false } }, lang, TODAY, book);
    const s = flat(r);
    for (const w of ['52499', '01/12/2026', '20 000.000'.replace(' ', '\u202f')]) assert.ok(s.includes(w), w);
    assert.ok(s.includes(lang === 'ar' ? 'رسمي قديم' : 'Officiel ancien'));
    assert.ok(isDoc(r));
    if (lang === 'fr') {
      const own = s.replaceAll('المؤسسة س', '').replaceAll('العامل ع', '').replaceAll('الممثل القانوني', '').replaceAll('تونس', '').replaceAll('ملف 1', '').replaceAll('أجر', '');
      assert.doesNotMatch(own, /[\u0600-\u06FF]{2,}/);
    }
  });
  test('ملف ناقص: تقرير يذكر النقص دون مبالغ', () => {
    const r = caseReport({ ...newDraft('y', TODAY), title: 'ص' }, 'ar', TODAY, book);
    assert.ok(flat(r).includes('ما ينقص'));
  });
});
