import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Backups, checkBackup } from '../electron/backup.ts';
import { Store } from '../electron/store.ts';
import { readExchange, recorded, writeExchange } from '../src/app/exchange.ts';
import { newDraft, type Draft } from '../src/app/questions.ts';
import { phoneDesk, toBase64, type Phone } from '../src/mobile/desk.ts';

const id = (n: number): string => `00000000-0000-4000-8000-00000000000${n}`;
const draft = (n: number, title: string, updatedAt = '2026-12-26T10:00:00.000Z', extra: Partial<Draft> = {}): Draft => ({ ...newDraft(id(n), updatedAt), title, updatedAt, ...extra });

/** Téléphone de mémoire. */
function fake(files = new Map<string, string>()) {
  const out: { name: string; text: string }[] = [];
  const answers: { save: string | null; pick: string | null } = { save: 'ok', pick: null };
  let reply: (c: string, v: string | null) => void = () => undefined;
  let full = false;
  const phone: Phone = {
    info: () => JSON.stringify({ version: '9.9.9', releases: 'https://example.test/' }),
    list: (p) => JSON.stringify([...files.keys()].filter((k) => k.startsWith(p))),
    // Comme le vrai pont Android : `undefined`, jamais `null`.
    ready: () => undefined,
    readAll: (p) => JSON.stringify(Object.fromEntries([...files].filter(([k]) => k.startsWith(p)))),
    read: (n) => files.get(n),
    write: (n, t) => { if (full) return false; assert.match(n, /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/); files.set(n, t); return true; },
    remove: (n) => files.delete(n),
    save: (c, name, _m, b) => { out.push({ name, text: Buffer.from(b, 'base64').toString('utf8') }); queueMicrotask(() => reply(c, answers.save)); },
    share: (c, name) => { out.push({ name: `share:${name}`, text: '' }); queueMicrotask(() => reply(c, null)); },
    print: (c, name, html) => { out.push({ name, text: html }); queueMicrotask(() => reply(c, null)); },
    pick: (c) => queueMicrotask(() => reply(c, answers.pick)),
  };
  let clock = new Date(2026, 11, 26, 10, 0, 0);
  const start = () => { const x = phoneDesk(phone, () => clock); reply = x.reply; x.daily(); return x.desk; };
  return { files, out, answers, start, at: (d: Date) => { clock = d; }, fill: (x: boolean) => { full = x; } };
}

describe('نسخة الهاتف', () => {
  test('الحفظ يبقى بعد إعادة الفتح، والأحدث أولا، والحذف يمحو السجل', async () => {
    const p = fake(), desk = p.start();
    await desk.save(draft(1, 'أ', '2026-12-26T10:00:00.000Z'));
    await desk.save(draft(2, 'ب', '2026-12-26T11:00:00.000Z'));
    await desk.setSetting('lang', 'fr');
    await desk.setWorkspace({ x: 1 });
    const again = p.start();
    assert.deepEqual((await again.list()).map((d) => (d as Draft).title), ['ب', 'أ']);
    assert.equal((await again.settings())['lang'], 'fr');
    assert.deepEqual(await again.workspace(), { x: 1 });
    await again.remove(id(1));
    assert.deepEqual([...p.files.keys()].filter((k) => k.includes(id(1)) && !k.startsWith('backup')), []);
  });

  test('الهاتف الممتلئ يعلن الفشل، ولا يضيع المحفوظ', async () => {
    const p = fake(), desk = p.start();
    await desk.save(draft(1, 'أ'));
    p.fill(true);
    await assert.rejects(desk.save(draft(1, 'ب')));
    p.fill(false);
    assert.equal(((await desk.list())[0] as Draft).title, 'أ');
  });

  test('رفض المعطيات غير الصالحة', async () => {
    const desk = fake().start();
    await assert.rejects(desk.save({ id: '../x' }));
    await assert.rejects(desk.save({ ...draft(1, 'x'), id: '../../x' }));
    await assert.rejects(desk.remove('../x'));
    await assert.rejects(desk.setSetting('other', 'x'));
    await assert.rejects(desk.backup.restore('../case'));
    await assert.rejects(desk.backup.restore(null));
  });

  test('سجل التعديلات مطابق لسجل Windows', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'phone-')), store = new Store(join(dir, 'a.db')), desk = fake().start();
    try {
      const steps = [draft(1, 'أ'), draft(1, 'ب', '2026-12-26T10:01:00.000Z'), draft(1, 'ج', '2026-12-26T10:02:00.000Z'), draft(1, 'ج', '2026-12-26T10:03:00.000Z'), draft(1, 'د', '2026-12-26T12:00:00.000Z'), draft(1, 'ج', '2026-12-26T12:01:00.000Z')];
      for (const d of steps) { store.save(d); await desk.save(d); assert.deepEqual(await desk.history(id(1)), store.history(id(1))); }
    } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  test('من الحاسوب إلى الهاتف ثم العودة دون نقص', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'phone-')), store = new Store(join(dir, 'a.db')), other = new Store(join(dir, 'b.db')), backups = new Backups(dir);
    try {
      store.save(draft(1, 'أ', '2026-12-26T10:00:00.000Z', { sanctions: [{ id: 's', kind: 'warning', date: '2026-01-01' }] }));
      store.save(draft(1, 'ب', '2026-12-26T10:01:00.000Z', { sanctions: [{ id: 's', kind: 'warning', date: '2026-01-01' }] }));
      store.setWorkspace({ properties: [], views: [] });
      const p = fake(), desk = p.start();
      await desk.save(draft(2, 'قديم'));
      p.answers.pick = JSON.stringify({ name: 'x.json', text: writeExchange(store.dump(), '2026-12-26T10:00:00.000Z') });
      assert.deepEqual(await desk.backup.pick(), { name: 'x.json', cases: 1 });
      await desk.backup.restore(null);
      assert.deepEqual((await desk.list()).map((d) => (d as Draft).title), ['ب']);
      assert.deepEqual(await desk.history(id(1)), store.history(id(1)));
      const before = (await desk.backup.list()).find((b) => b.kind === 'restore');
      assert.equal(before?.cases, 1, 'الحالة السابقة محفوظة');

      await desk.backup.export();
      const file = join(dir, 'Iusta Causa.json');
      writeFileSync(file, p.out.at(-1)?.text ?? '');
      assert.equal(checkBackup(file), 1);
      other.save(draft(3, 'يُعوض'));
      other.setSetting('lang', 'fr');
      backups.restore(other, file);
      assert.deepEqual(other.dump(), store.dump());
      assert.equal(other.settings()['lang'], 'fr');
      assert.ok(backups.list().some((b) => b.kind === 'restore' && b.cases === 1));

      await desk.backup.restore(before?.name ?? '');
      assert.deepEqual((await desk.list()).map((d) => (d as Draft).title), ['قديم']);
    } finally { store.close(); other.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  test('ملف ناقص أو معبوث به يُرفض كله، ولا يتغير شيء', async () => {
    const good = JSON.parse(writeExchange({ cases: [draft(1, 'أ')], history: {}, workspace: null }, 'x')) as { cases: object[] };
    for (const bad of ['', '{}', '[]', 'null', JSON.stringify({ ...good, version: 99 }), JSON.stringify({ ...good, cases: [...good.cases, {}] }), JSON.stringify({ ...good, cases: [...good.cases, ...good.cases] }), JSON.stringify({ ...good, cases: [{ ...good.cases[0], id: '../x' }] })]) {
      assert.throws(() => readExchange(bad));
      const p = fake(), desk = p.start();
      p.answers.pick = JSON.stringify({ name: 'x', text: bad });
      await assert.rejects(desk.backup.pick());
    }
    const dir = mkdtempSync(join(tmpdir(), 'phone-')), store = new Store(join(dir, 'a.db'));
    try {
      store.save(draft(1, 'أ'));
      writeFileSync(join(dir, 'x.json'), '{}');
      assert.throws(() => new Backups(dir).restore(store, join(dir, 'x.json')));
      assert.equal(store.count(), 1);
    } finally { store.close(); rmSync(dir, { recursive: true, force: true }); }
  });

  test('نسخة يومية واحدة، وآخر 14 فقط', async () => {
    const p = fake();
    await p.start().save(draft(1, 'أ'));
    for (let d = 1; d <= 20; d++) { p.at(new Date(2027, 0, d, 9)); p.start(); p.start(); }
    const list = await p.start().backup.list();
    assert.equal(list.length, 14);
    assert.equal(list[0]?.at.slice(0, 10), '2027-01-20');
  });

  test('التصدير: Word وPDF بتاريخ اليوم الحقيقي فقط، والإلغاء لا يُعلن كحفظ', async () => {
    const p = fake(), desk = p.start();
    const doc = { title: 'وثيقة / 1', lang: 'ar' as const, createdOn: '2026-12-26', draft: false, blocks: [{ kind: 'p' as const, text: 'نص' }] };
    assert.equal(await desk.exportDoc(doc, 'docx'), 'ok');
    assert.equal(p.out[0]?.name, 'وثيقة   1 2026-12-26.docx');
    assert.ok(p.out[0]?.text.startsWith('PK'));
    assert.equal(await desk.exportDoc(doc, 'pdf'), null);
    assert.match(p.out[1]?.text ?? '', /أُنشئت هذه الوثيقة في 26\/12\/2026/);
    await assert.rejects(desk.exportDoc({ ...doc, createdOn: '2026-12-01' }, 'docx'));
    assert.equal(await desk.exportDoc(doc, 'share'), null);
    assert.equal(p.out.at(-1)?.name, 'share:وثيقة   1 2026-12-26.docx');
    p.answers.save = '!';
    await assert.rejects(desk.exportDoc(doc, 'docx'));
  });

  test('سجل الاقتراحات يُحفظ ويُصدّر', async () => {
    const p = fake(), first = p.start();
    await first.feedback.add({ id: 'n-1', kind: 'idea', priority: 'medium', area: 'home', text: 'فكرة' });
    await first.feedback.update('n-1', { status: 'done' });
    await first.feedback.crash({ name: 'E', message: 'm', stack: '', area: 'x' });
    const desk = p.start();
    assert.equal((await desk.feedback.list()).length, 2);
    await desk.feedback.show();
    assert.ok(p.out.at(-1)?.text.includes('فكرة'));
    assert.equal((await desk.feedback.remove('n-1')).length, 1);
  });

  test('أدوات صغيرة', () => {
    const big = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
    assert.equal(toBase64(big), Buffer.from(big).toString('base64'));
    assert.deepEqual(recorded([], undefined, draft(1, 'أ')).length, 1);
  });
});
