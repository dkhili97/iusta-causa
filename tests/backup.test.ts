import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Backups, checkBackup } from '../electron/backup.ts';
import { NewerData, SCHEMA, Store } from '../electron/store.ts';
import { defaultWorkspace } from '../src/app/database.ts';
import { describe as say, diffDraft, mergeChanges } from '../src/app/history.ts';
import { newDraft, type Draft } from '../src/app/questions.ts';
import { loadRuleBook } from '../src/engine/node.ts';
import { notesOf } from '../scripts/changelog.ts';
import { problems } from '../scripts/scan.ts';

const book = loadRuleBook();
const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (min: number): string => new Date(Date.UTC(2026, 11, 26, 10, min)).toISOString();
const make = (n: number, title: string, min = 0): Draft => ({ ...newDraft(id(n), at(0)), title, updatedAt: at(min) });
const inDir = (fn: (dir: string) => void): void => {
  const dir = mkdtempSync(join(tmpdir(), 'bk-'));
  try { fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const titles = (s: Store): string[] => (s.list() as Draft[]).map((d) => d.title).sort();

describe('النسخ الاحتياطي', () => {
  test('نسخة ثم استرجاع: تعود الملفات، والحالة السابقة محفوظة أيضا', () => inDir((dir) => {
    const s = new Store(join(dir, 'a.db')), b = new Backups(dir);
    s.save(make(1, 'أ'));
    s.setSetting('lang', 'fr');
    const copy = b.make(s, 'manual');
    s.save(make(1, 'أ معدل', 1));
    s.save(make(2, 'ب'));
    b.restore(s, copy);
    assert.deepEqual([titles(s), s.settings()['lang']], [['أ'], 'fr']);
    const safety = b.list().find((x) => x.kind === 'restore');
    assert.equal(safety?.cases, 2);
    b.restore(s, b.path(safety?.name));
    assert.deepEqual(titles(s), ['أ معدل', 'ب']);
    assert.ok(s.history(id(1)).length > 0);
    s.close();
  }));
  test('ملف معطوب أو غريب يُرفض ولا يمس الملفات', () => inDir((dir) => {
    const s = new Store(join(dir, 'a.db')), b = new Backups(dir);
    s.save(make(1, 'أ'));
    const bad = join(dir, 'bad.db');
    writeFileSync(bad, 'pas une base');
    assert.throws(() => b.restore(s, bad), /copie illisible/);
    const other = new DatabaseSync(join(dir, 'other.db'));
    other.exec('CREATE TABLE x (y); PRAGMA user_version = 1;');
    other.close();
    assert.throws(() => checkBackup(join(dir, 'other.db')), /copie illisible/);
    assert.throws(() => b.path('../a.db'), TypeError);
    assert.deepEqual(titles(s), ['أ']);
    s.close();
  }));
  test('نسخة آلية واحدة في اليوم، والقديمة تُحذف، واليدوية تبقى', () => inDir((dir) => {
    const s = new Store(join(dir, 'a.db')), b = new Backups(dir);
    b.daily(s);
    assert.equal(b.list().length, 0, 'لا نسخة من قاعدة فارغة');
    s.save(make(1, 'أ'));
    for (let d = 1; d <= 20; d++) {
      b.daily(s, new Date(2026, 0, d, 9));
      b.daily(s, new Date(2026, 0, d, 15));
      b.make(s, 'manual', new Date(2026, 0, d, 10));
    }
    const list = b.list();
    assert.deepEqual([list.filter((x) => x.kind === 'auto').length, list.filter((x) => x.kind === 'manual').length], [14, 20]);
    assert.ok(list.some((x) => x.at.startsWith('2026-01-20')) && !list.some((x) => x.kind === 'auto' && x.at.startsWith('2026-01-06')));
    s.close();
  }));
  test('ضم ملفات نسخة سابقة لا يكتب فوق الموجود', () => inDir((dir) => {
    const old = new Store(join(dir, 'old.db'));
    old.save(make(1, 'قديم'));
    old.save(make(2, 'ب'));
    old.close();
    const s = new Store(join(dir, 'a.db'));
    s.save(make(1, 'جديد'));
    s.readFrom(join(dir, 'old.db'), 'merge');
    assert.deepEqual(titles(s), ['ب', 'جديد']);
    assert.equal(s.history(id(1)).length, 1);
    s.close();
  }));
});

describe('ترحيل القاعدة', () => {
  const v1 = (path: string): void => {
    const db = new DatabaseSync(path);
    db.exec('CREATE TABLE cases (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT; CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT; PRAGMA user_version = 1;');
    db.prepare('INSERT INTO cases VALUES (?, ?, ?)').run(id(1), JSON.stringify(make(1, 'من نسخة قديمة')), at(0));
    db.close();
  };
  test('قاعدة قديمة تُنسخ ثم تُرحّل دون ضياع', () => inDir((dir) => {
    const path = join(dir, 'a.db'), b = new Backups(dir);
    v1(path);
    const s = new Store(path, (x) => void b.make(x, 'update'));
    assert.deepEqual(titles(s), ['من نسخة قديمة']);
    const [copy] = b.list();
    assert.deepEqual([copy?.kind, copy?.cases], ['update', 1]);
    const raw = new DatabaseSync(b.path(copy?.name), { readOnly: true });
    assert.equal((raw.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, 1);
    raw.close();
    b.restore(s, b.path(copy?.name));
    assert.deepEqual(titles(s), ['من نسخة قديمة']);
    s.close();
  }));
  test('قاعدة من نسخة أحدث لا تُفتح ولا تُغيَّر', () => inDir((dir) => {
    const path = join(dir, 'a.db');
    const db = new DatabaseSync(path);
    db.exec(`PRAGMA user_version = ${SCHEMA + 1}`);
    db.close();
    assert.throws(() => new Store(path), NewerData);
    assert.deepEqual(readdirSync(dir), ['a.db']);
  }));
});

describe('سجل تعديلات الملف', () => {
  test('التعديلات المتقاربة سطر واحد، والبعيدة سطر جديد، والحذف يمحو السجل', () => {
    const s = new Store(':memory:');
    s.save(make(1, ''));
    for (const [i, t] of ['م', 'مل', 'ملف'].entries()) s.save(make(1, t, 1 + i));
    let h = s.history(id(1));
    assert.equal(h.length, 2);
    assert.deepEqual(h[0]?.changes, [{ path: 'title', from: '', to: 'ملف' }]);
    s.save(make(1, 'ملف آخر', 30));
    h = s.history(id(1));
    assert.deepEqual([h.length, h[0]?.changes[0]?.from], [3, 'ملف']);
    s.save(make(1, 'ملف آخر', 31));
    assert.equal(s.history(id(1)).length, 3, 'حفظ دون تغيير لا يُسجل');
    s.save(make(1, 'ملف', 32));
    assert.equal(s.history(id(1)).length, 2, 'تعديل أُلغي في الحين لا يترك أثرا');
    s.remove(id(1));
    assert.deepEqual(s.history(id(1)), []);
    s.close();
  });
  test('كل نوع من التغييرات يُقرأ باللغتين', () => {
    const a = make(1, 'أ');
    const b: Draft = {
      ...a, agreement: 'code', notes: 'x', answers: { stage: 'after', employees: '120', causeProven: true, wages: [{ label: 'أجر', amount: '1000' }] }, decisions: { 'CT-22': { decision: 'reject', date: '2026-12-26' } },
      options: { criteria: {} } as Draft['options'], props: { p_status: 'court', gone: 'x' }, evidence: { x: 'have' }, settlement: { offer: '500' }, identity: { worker: 'فلان' },
      tasks: [{ id: 't', text: 'اتصال', due: '2026-12-27', done: true }], hearings: [{ id: 'h', date: '2026-12-27', stage: 'first' }],
      rulings: [{ id: 'r', stage: 'first', date: '2026-12-27', verdict: 'abusive', amount: '9000' }], documents: [{ id: 'd', template: 'questionnaire', lang: 'ar', values: {}, createdAt: '2026-12-26' }],
    };
    const changes = diffDraft(a, b);
    assert.equal(changes.length, 17);
    for (const lang of ['ar', 'fr'] as const) {
      const lines = changes.map((c) => say(c, lang, book, defaultWorkspace().properties));
      assert.ok(lines.every((l) => l.label && !/undefined|\[object/.test(l.label + l.from + l.to)), JSON.stringify(lines));
      if (lang === 'fr') assert.doesNotMatch(lines.map((l) => l.label).join(), /[\u0600-\u06ff]/);
    }
    const doc = { path: 'documents.d', from: b.documents?.[0], to: { ...b.documents?.[0], text: 'y' } };
    assert.match(say(doc, 'fr', book, []).to, /contenu modifié/);
    assert.deepEqual(mergeChanges(changes, diffDraft(b, a)), []);
  });
});

describe('إعداد النسخ المنشورة', () => {
  const root = join(import.meta.dirname, '..');
  test('سجل النسخ يصف النسخة الحالية ويفصل القانون عن البرنامج', () => {
    const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
    assert.match(notesOf(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version), /القانون[\s\S]*البرنامج/);
    assert.throws(() => notesOf('## 1.0.0\n\nx', '1.0.0'));
    assert.throws(() => notesOf('## 1.0.0\n', '2.0.0'));
  });
  test('الفحص يمنع المفاتيح والقواعد والمسارات الشخصية', () => {
    assert.equal(problems('src/a.ts', `const x = 'ghp_${'a'.repeat(36)}'`).length, 1);
    assert.equal(problems('src/a.ts', ['C:', 'Users', 'quelquun', 'x'].join('\\')).length, 1);
    for (const f of ['x/dossiers.db', 'feedback/feedback.json', '.env.local']) assert.equal(problems(f, '').length, 1, f);
    assert.deepEqual(problems('src/a.ts', 'const token = read();'), []);
  });
});
