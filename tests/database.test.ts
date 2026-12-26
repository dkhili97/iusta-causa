import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { loadRuleBook } from '../src/engine/node.ts';
import { isDraft, newDraft, type Draft } from '../src/app/questions.ts';
import {
  addProperty, agenda, applyView, buildRow, computedColumns, defaultWorkspace, groupRows, parseWorkspace, removeProperty,
  type Column, type Filter, type Property, type View, type Workspace,
} from '../src/app/database.ts';
import { Store } from '../electron/store.ts';

const book = loadRuleBook();
const TODAY = '2026-12-26';
const props: Property[] = [
  ...defaultWorkspace().properties,
  { id: 'p_n', name: 'عدد', type: 'number' }, { id: 'p_d', name: 'جلسة', type: 'date' }, { id: 'p_c', name: 'أصلي', type: 'check' },
  { id: 'p_m', name: 'وسوم', type: 'multi', options: [{ id: 'a', label: 'أ', color: 'red' }, { id: 'b', label: 'ب', color: 'blue' }] },
];
const columns: Column[] = [...computedColumns(book), ...props];
const view = (extra: Partial<View>): View => ({ ...(defaultWorkspace().views[0] as View), sorts: [], ...extra });
let n = 0;
const make = (title: string, p: Draft['props'], extra: Partial<Draft> = {}): Draft => ({
  ...newDraft(`00000000-0000-4000-8000-00000000000${++n}`, `2026-12-0${n}T00:00:00.000Z`), title, props: p, ...extra,
});
const full = { stage: 'after', motive: 'fault', activity: 'processing', hireDate: '2018-12-01', category: 'worker', contractType: 'CDI', wages: [{ label: '', amount: '1000' }], terminationDate: '2026-12-01', causeProven: false, graveFault: false, councilHeld: false, exemption: 'none', noticeGiven: false };
const drafts = [
  make('قضية أحمد', { p_status: 'active', p_n: 5, p_d: '2027-01-10', p_c: true, p_m: ['a', 'b'] }, { answers: full }),
  make('Été 2', { p_status: 'closed', p_n: 20, p_m: ['b'] }, { tasks: [{ id: 't', text: 'x', due: '2026-12-27', done: false }] }),
  make('ثالث', { p_status: 'supprimé', p_n: 'texte', p_d: '2026-12-01' }, { notes: 'مراسلة البريد', tasks: [{ id: 'u', text: 'اتصال', due: '2026-12-28', done: false }, { id: 'v', text: 'قديم', due: '2026-01-01', done: true }] }),
];
const rows = drafts.map((d) => buildRow(d, props, TODAY, book));
const run = (extra: Partial<View>, search = ''): string[] => applyView(rows, view(extra), columns, TODAY, search).map((r) => r.draft.title);
const by = (prop: string, op: Filter['op'], value = ''): string[] => run({ filters: [{ prop, op, value }], sorts: [{ prop: 'created', desc: false }] });

describe('التصفية', () => {
  test('حسب كل نوع', () => {
    assert.deepEqual(by('title', 'contains', 'احمد'), ['قضية أحمد'], 'الهمزة لا تمنع البحث');
    assert.deepEqual(by('title', 'contains', 'ete'), ['Été 2'], 'ولا العلامات الفرنسية');
    assert.deepEqual(by('p_n', 'gt', '10'), ['Été 2']);
    assert.deepEqual(by('p_n', 'lt', '10'), ['قضية أحمد']);
    assert.deepEqual(by('p_n', 'empty'), ['ثالث'], 'قيمة من نوع خاطئ تُعامل كفارغة');
    assert.deepEqual(by('p_d', 'within', '30'), ['قضية أحمد', 'ثالث'], 'يشمل ما فات');
    assert.deepEqual(by('p_d', 'before', '2027-01-01'), ['ثالث']);
    assert.deepEqual(by('p_status', 'is', 'active'), ['قضية أحمد']);
    assert.deepEqual(by('p_status', 'empty'), ['ثالث'], 'اختيار محذوف يصبح فارغا');
    assert.deepEqual(by('p_m', 'is', 'b'), ['قضية أحمد', 'Été 2']);
    assert.deepEqual(by('p_m', 'not', 'a'), ['Été 2', 'ثالث']);
    assert.deepEqual(by('p_c', 'is', 'yes'), ['قضية أحمد']);
    assert.deepEqual(by('riskMax', 'gt', '19999'), ['قضية أحمد']);
    assert.equal(by('p_n', 'gt', '').length, 3, 'شرط غير مكتمل لا يخفي شيئا');
  });
  test('كل الشروط أو أحدها، والبحث في الملاحظات', () => {
    const filters: Filter[] = [{ prop: 'p_status', op: 'is', value: 'closed' }, { prop: 'p_c', op: 'is', value: 'yes' }];
    assert.equal(run({ filters, match: 'all' }).length, 0);
    assert.equal(run({ filters, match: 'any' }).length, 2);
    assert.deepEqual(run({}, 'البريد'), ['ثالث']);
  });
});

test('الترتيب: أرقام لا نصوص، والفارغ دائما في الأسفل', () => {
  assert.deepEqual(run({ sorts: [{ prop: 'p_n', desc: false }] }), ['قضية أحمد', 'Été 2', 'ثالث']);
  assert.deepEqual(run({ sorts: [{ prop: 'p_n', desc: true }] }), ['Été 2', 'قضية أحمد', 'ثالث']);
  assert.deepEqual(run({ sorts: [{ prop: 'p_status', desc: true }] }), ['Été 2', 'قضية أحمد', 'ثالث']);
});

test('اللوحة لا تضيع أي ملف', () => {
  const groups = groupRows(rows, columns.find((c) => c.id === 'p_status') as Column);
  assert.equal(groups.reduce((s, g) => s + g.rows.length, 0), 3);
  assert.equal(groups.at(-1)?.rows[0]?.draft.title, 'ثالث');
});

test('الأجندة: قانونية ومهام، دون المغلق والمنجز', () => {
  assert.deepEqual(agenda(rows).map((a) => [a.date, a.kind]), [['2026-12-28', 'task'], ['2027-12-01', 'legal']]);
});

describe('الخصائص والعروض', () => {
  test('حذف خاصية ينظف العروض', () => {
    let w: Workspace = defaultWorkspace();
    w = addProperty(w, { id: 'p_x', name: 'x', type: 'text' }, 'v_all');
    assert.ok(w.views[0]?.columns.includes('p_x'));
    w = removeProperty(w, 'p_status');
    assert.ok(!JSON.stringify(w.views).includes('p_status'));
    assert.equal(w.views[1]?.group, 'stage');
  });
  test('إعداد تالف لا يعطل القاعدة ولا يضيع السليم', () => {
    assert.deepEqual(parseWorkspace(null), defaultWorkspace());
    assert.deepEqual(parseWorkspace(JSON.parse(JSON.stringify(defaultWorkspace()))), defaultWorkspace());
    const w = parseWorkspace({ properties: [{ id: 'p_ok', name: 'ok', type: 'text' }, { id: 'title', name: 'x', type: 'text' }, { id: 'p_bad', name: 'x', type: 'select' }], views: [{ id: 'v', name: 'v', columns: ['p_ok', 'absent'], filters: [{ prop: 'absent', op: 'is', value: '' }, { prop: 'p_ok', op: 'gt', value: '1' }], group: 'absent' }] });
    assert.deepEqual(w.properties.map((p) => p.id), ['p_ok']);
    assert.deepEqual(w.views[0], { id: 'v', name: 'v', kind: 'table', match: 'all', filters: [], sorts: [], columns: ['title', 'p_ok'], group: 'stage' });
  });
  test('الملفات القديمة مقبولة، والمعطيات الجديدة مراقبة', () => {
    assert.ok(isDraft(newDraft('x', TODAY)));
    assert.equal(isDraft({ ...newDraft('x', TODAY), tasks: [{ id: 1 }] }), false);
  });
  test('حفظ الإعداد في القاعدة', () => {
    const s = new Store(':memory:');
    assert.equal(s.workspace(), null);
    s.setWorkspace(defaultWorkspace());
    assert.deepEqual(parseWorkspace(s.workspace()), defaultWorkspace());
    assert.deepEqual(s.settings(), {}, 'لا يختلط بالإعدادات');
    assert.throws(() => s.setWorkspace('x'), TypeError);
    s.close();
  });
});
