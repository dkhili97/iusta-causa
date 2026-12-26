import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRuleBook } from '../src/engine/node.ts';
import { isDraft, newDraft, UNKNOWN, type Answers, type Draft } from '../src/app/questions.ts';
import { sampleDrafts } from '../src/app/samples.ts';
import { addCrash, addIdea, cleanCrash, isNote, knownNames, scrub, signalsOf, sortNotes, syncSignals, toMarkdown, type Note } from '../src/app/feedback.ts';
import { back, forget, forward, go, start } from '../src/app/nav.ts';
import { FeedbackFile } from '../electron/feedback.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const answers: Answers = { stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, hireDate: '2018-12-01', category: 'worker', protectedRep: false, contractType: 'CDI', wages: [{ label: '', amount: '1000' }], terminationDate: '2026-12-01', causeProven: true, graveFault: true, councilHeld: false, exemption: 'none' };
const draft = (p: Partial<Draft> = {}): Draft => ({ ...newDraft('x', TODAY), title: 'ملف سري للعامل فلان', identity: { worker: 'محمد التجريبي', company: 'شركة وهمية' }, answers, ...p });
const crash = { name: 'TypeError', message: "Cannot read properties of undefined (reading 'title')", stack: 'at f (file:///C:/Users/someone/app/index-abc.js:10:20)', area: 'case/chances' };
const idea = { id: 'n-1', kind: 'idea' as const, priority: 'high' as const, area: 'files', text: 'أضف طباعة' };

describe('سجل الأخطاء والاقتراحات', () => {
  test('خلل البرنامج: مفيد للإصلاح، دون مسار ولا معطى', () => {
    const c = cleanCrash(crash);
    assert.match(c.message, /reading title/);
    assert.equal(c.stack, 'index-abc.js:10:20');
    const leak = cleanCrash({ ...crash, message: `Unexpected token in JSON "محمد التجريبي" at C:\\Users\\someone\\x.db, «Dupont» 12345678 a@b.tn` });
    assert.doesNotMatch(leak.message, /محمد|someone|Dupont|12345678|a@b/);
  });
  test('الخلل نفسه يُعد ولا يتكرر، ويعود إن ظهر بعد إصلاحه', () => {
    let n = addCrash([], crash, TODAY, '1');
    n = addCrash(n, crash, '2026-12-27', '1');
    assert.equal(n.length, 1);
    assert.deepEqual([n[0]?.count, n[0]?.firstOn, n[0]?.lastOn], [2, TODAY, '2026-12-27']);
    n = addCrash(n.map((x) => ({ ...x, status: 'done' as const })), crash, '2026-12-28', '2');
    assert.deepEqual([n[0]?.status, n[0]?.again], ['new', true]);
  });
  test('اقتراح المستعمل: الأسماء المعروفة والأرقام تُحجب', () => {
    const s = scrub('ملف محمد التجريبي في شركة وهمية، هاتف 98 123 456، x@y.tn، الأجر 1200', knownNames([draft()]));
    assert.doesNotMatch(s, /محمد|وهمية|98 123|x@y/);
    assert.match(s, /1200/);
    assert.throws(() => addIdea([], { ...idea, text: '  ' }, TODAY, '1'), TypeError);
    assert.throws(() => addIdea([], { ...idea, kind: 'error' }, TODAY, '1'), TypeError);
  });
  test('الملفات تكشف النقائص بالعدد فقط، دون أي معطى من الملف', () => {
    const d = draft({ answers: { ...answers, explanationsGiven: UNKNOWN }, decisions: { 'CT-22': { decision: 'reject', date: TODAY } },
      rulings: [{ id: 'r', stage: 'first', date: TODAY, verdict: 'abusive', amount: '99000', estimate: { min: '1000', max: '20000' } }] });
    const one = signalsOf([d], TODAY, book), two = signalsOf([d, { ...d, id: 'y' }], TODAY, book);
    const kinds = new Set(two.map((s) => s.kind));
    for (const k of ['unknown', 'rule', 'override', 'verdict']) assert.ok(kinds.has(k as never), k);
    assert.ok(!one.some((s) => s.kind === 'unknown'), 'جواب مجهول واحد أمر عادي');
    assert.ok(two.every((s) => s.count === 2));
    assert.doesNotMatch(JSON.stringify(two), /سري|محمد|وهمية|99000|20000/);
    assert.ok(signalsOf([draft({ answers: { ...answers, inTrial: true } })], TODAY, book).some((s) => s.key === 'gap:trial'));
  });
  test('الأمثلة الوهمية لا تلوث السجل', () => {
    const s = sampleDrafts('ar', TODAY, TODAY, () => crypto.randomUUID());
    assert.ok(s.every(isDraft));
    assert.deepEqual(signalsOf([...s, ...s], TODAY, book), []);
  });
  test('التحيين: ما زال سببه يختفي، وما عولج يبقى', () => {
    const s = signalsOf([draft()], TODAY, book);
    assert.ok(s.length > 0);
    let n = syncSignals(addIdea([], idea, TODAY, '1'), s, TODAY, '1');
    assert.equal(n.length, s.length + 1);
    assert.deepEqual(syncSignals(n, s, '2026-12-30', '1'), n, 'لا تغيير دون جديد');
    n = n.map((x, i) => (i === 1 ? { ...x, status: 'planned' as const } : x));
    assert.deepEqual(syncSignals(n, [], TODAY, '1').map((x) => x.status), ['new', 'planned']);
    assert.ok(n.every(isNote));
  });
  test('الترتيب والنسخة المقروءة', () => {
    const n = addCrash(addIdea([], idea, TODAY, '1'), crash, TODAY, '1');
    assert.deepEqual(sortNotes(n).map((x) => x.kind), ['idea', 'error']);
    const m = toMarkdown(n);
    assert.ok(m.includes('أضف طباعة') && m.includes('index-abc.js:10:20') && m.includes('À traiter (2)'));
  });
});

describe('ملف السجل', () => {
  const inDir = (fn: (dir: string, f: FeedbackFile) => void): void => {
    const dir = mkdtempSync(join(tmpdir(), 'fb-'));
    try { fn(dir, new FeedbackFile(dir)); } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  test('الكتابة والقراءة، والرد من سطر الأوامر يصل إلى التطبيقة', () => inDir((dir, f) => {
    assert.deepEqual(f.read(), []);
    f.change((n) => addIdea(n, idea, TODAY, '1'));
    const run = (...a: string[]) => execFileSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'feedback.ts'), ...a], { env: { ...process.env, FEEDBACK_DIR: dir }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    assert.match(run(), /n-1/);
    run('done', 'n-1', 'أُضيفت في النسخة 0.2');
    assert.deepEqual([f.read()[0]?.status, f.read()[0]?.answer], ['done', 'أُضيفت في النسخة 0.2']);
    assert.match(readFileSync(join(dir, 'feedback.md'), 'utf8'), /Fait \(1\)/);
    assert.match(run(), /Rien/);
    assert.throws(() => run('done', 'absent'));
  }));
  test('ملف معطوب يُحفظ جانبا ولا يضيع', () => inDir((dir, f) => {
    writeFileSync(f.path, '{ pas du json');
    assert.deepEqual(f.read(), []);
    assert.ok(readdirSync(dir).some((x) => x.startsWith('feedback.illisible-')));
    const good = addIdea([], idea, TODAY, '1')[0] as Note;
    writeFileSync(f.path, JSON.stringify({ notes: [good, { ...good, id: 'n-2', status: 'fini' }] }));
    assert.deepEqual(f.read().map((n) => n.id), ['n-1']);
  }));
});

describe('سهما الرجوع والتقدم', () => {
  type P = { page: string; caseId?: string; tab?: string; doc?: string; y?: number };
  test('رجوع ثم تقدم مع موضع القراءة', () => {
    let n = start<P>({ page: 'home' });
    n = go(n, { page: 'files' }, 300);
    n = go(n, { page: 'files', caseId: 'a', tab: 'overview' }, 40);
    assert.equal(go(n, { page: 'files', caseId: 'a', tab: 'overview' }, 9), n, 'المكان نفسه لا يُسجل مرتين');
    n = back(n, 700);
    assert.deepEqual(n.now, { page: 'files', y: 40 });
    n = back(n, 0);
    assert.deepEqual([n.now.page, n.now.y, back(n, 0) === n], ['home', 300, true]);
    n = forward(forward(n, 0), 0);
    assert.deepEqual([n.now.caseId, n.now.y, n.future.length], ['a', 700, 0]);
  });
  test('مكان جديد يمحو التقدم، والملف المحذوف يخرج من السجل', () => {
    let n = go(go(go(start<P>({ page: 'home' }), { page: 'files' }, 0), { page: 'files', caseId: 'a' }, 0), { page: 'library' }, 0);
    n = back(n, 0);
    assert.equal(go(n, { page: 'guide' }, 0).future.length, 0);
    n = forget(n, (p) => p.caseId === 'a', { page: 'files' });
    assert.deepEqual([n.past.map((p) => p.page), n.now.page, n.future.map((p) => p.page)], [['home'], 'files', ['library']]);
  });
});
