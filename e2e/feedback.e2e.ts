/** Registre des erreurs et suggestions, et confort de navigation, dans l'application réelle. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import type { Note } from '../src/app/feedback.ts';

const root = join(import.meta.dirname, '..');
const data = mkdtempSync(join(tmpdir(), 'desk-fb-'));
const file = join(data, 'feedback', 'feedback.json');
const shots = process.env['SHOTS'];
let app: ElectronApplication;
let page: Page;

async function launch(): Promise<void> {
  app = await _electron.launch({ args: [root], env: { ...process.env, DISMISSAL_DATA_DIR: data } as Record<string, string> });
  page = await app.firstWindow();
  page.setDefaultTimeout(4000);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
const shot = async (name: string): Promise<void> => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`) });
};
const menu = (name: string) => page.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('button', { name, exact: true }).click();
const tab = (name: string) => page.getByRole('tab', { name, exact: true });
const notes = (): Note[] => (JSON.parse(readFileSync(file, 'utf8')) as { notes: Note[] }).notes;
async function until<T>(read: () => T | undefined | false, what: string): Promise<T> {
  for (let i = 0; i < 40; i++) {
    try {
      const x = read();
      if (x) return x;
    } catch { /* fichier pas encore écrit */ }
    await page.waitForTimeout(100);
  }
  throw new Error(`attendu: ${what}`);
}
const back = () => page.getByRole('button', { name: 'رجوع', exact: true });
const forward = () => page.getByRole('button', { name: 'تقدم', exact: true });

before(launch);
after(async () => {
  await app.close();
  rmSync(data, { recursive: true, force: true });
});

test('سهما الرجوع والتقدم يعيدان الصفحة والقسم وموضع القراءة', async () => {
  assert.ok(await back().isDisabled());
  await page.getByRole('button', { name: 'ملف جديد' }).click();
  await page.getByLabel('عنوان الملف').fill('ملف سري الياس');
  await tab('الوثائق').click();
  await page.locator('.doc-list button').first().click();
  await page.locator('.paper').waitFor();
  // Le texte d'un bouton coché doit rester lisible sur son fond.
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.segmented label > span span')].filter((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)').length), 0);
  await shot('30-doc-back');
  await back().click();
  await page.locator('.doc-list').first().waitFor();
  await forward().click();
  await page.locator('.paper').waitFor();
  await page.keyboard.press('Alt+ArrowLeft');
  await page.locator('.doc-list').first().waitFor();
  await page.evaluate(() => window.scrollTo(0, 500));
  const y = await page.evaluate(() => window.scrollY);
  assert.ok(y > 100);
  await menu('المكتبة القانونية');
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await back().click();
  assert.equal(await tab('الوثائق').getAttribute('aria-selected'), 'true');
  assert.equal(await page.evaluate(() => window.scrollY), y);
  // Bouton latéral de la souris, puis fil d'Ariane.
  await page.evaluate(() => window.dispatchEvent(new MouseEvent('mouseup', { button: 3 })));
  await page.waitForFunction(() => document.querySelector('[role=tab][aria-selected=true]')?.id === 'tab-questions');
  await page.locator('.topbar').getByRole('button', { name: 'ملف سري الياس' }).click();
  assert.equal(await tab('نظرة عامة').getAttribute('aria-selected'), 'true');
  await page.locator('.topbar').getByRole('button', { name: 'كل الملفات' }).click();
  await page.getByRole('heading', { level: 1, name: 'الملفات' }).waitFor();
});

test('كل حذف داخل الملف يمكن إرجاعه', async () => {
  await page.locator('table.db').getByRole('button', { name: 'ملف سري الياس' }).click();
  await tab('نظرة عامة').click();
  await page.getByRole('textbox', { name: 'مهمة جديدة' }).fill('الاتصال بالشاهد');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /حذف.*الاتصال بالشاهد/ }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'الاتصال بالشاهد' }).count(), 0);
  await shot('31-undo');
  await page.getByRole('button', { name: 'إرجاع', exact: true }).click();
  await page.getByRole('checkbox', { name: 'الاتصال بالشاهد' }).waitFor();
});

test('اقتراح من أي شاشة يصل إلى الملف، دون أسماء', async () => {
  await tab('الحظوظ').click();
  await page.getByRole('button', { name: 'اقتراح أو مشكلة' }).click();
  await page.getByLabel('ماذا تقترح أو ماذا حدث؟').fill('أضف مقارنة بين حكمين كما في ملف سري الياس، هاتف 98123456');
  await page.getByLabel('الأولوية').selectOption('high');
  await shot('32-suggest');
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await page.getByText('حُفظ الاقتراح').waitFor();
  const [n] = notes();
  assert.deepEqual([n?.kind, n?.priority, n?.status, n?.area], ['idea', 'high', 'new', 'case/chances']);
  assert.match(n?.text.ar ?? '', /أضف مقارنة/);
  assert.doesNotMatch(readFileSync(file, 'utf8') + readFileSync(join(data, 'feedback', 'feedback.md'), 'utf8'), /الياس|98123456/);
});

test('خلل في البرنامج يُسجَّل وحده، ونفسه لا يتكرر', async () => {
  await page.evaluate(() => { setTimeout(() => { throw new TypeError("Cannot read properties of undefined (reading 'title')"); }); });
  await page.getByText('حدث خلل وسُجل آليا').waitFor();
  const n = await until(() => notes().find((x) => x.kind === 'error'), 'خلل');
  assert.match(n.detail ?? '', /reading title/);
  // Échec côté poste, signalé une seule fois.
  await page.evaluate(() => window.desk.save({ id: 5 } as never).catch(() => undefined));
  await until(() => notes().find((x) => x.area === 'poste/cases:save'), 'خلل المحطة');
  assert.equal(notes().filter((x) => x.kind === 'error').length, 2);
});

test('شاشة معطلة لا تُسقط التطبيقة', async () => {
  // Une donnée enregistrée valide en apparence mais inattendue fait échouer un écran.
  await page.evaluate(() => {
    const real = Intl.DateTimeFormat;
    (window as unknown as { real: unknown }).real = real;
    Object.defineProperty(Intl, 'DateTimeFormat', { configurable: true, writable: true, value: () => { throw new RangeError('panne'); } });
  });
  await menu('الرزنامة');
  await page.getByRole('heading', { name: 'توقفت هذه الشاشة' }).waitFor();
  await shot('33-crash');
  await page.evaluate(() => Object.defineProperty(Intl, 'DateTimeFormat', { configurable: true, writable: true, value: (window as unknown as { real: unknown }).real }));
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await page.locator('.month').waitFor();
  await until(() => notes().find((x) => x.area === 'calendar'), 'خلل الرزنامة');
});

test('الصفحة: تصفية وتغيير الحالة وحذف بإرجاع، والرد المكتوب خارج التطبيقة يظهر', async () => {
  await menu('الأخطاء والاقتراحات');
  const mine = page.locator('.note').filter({ hasText: 'أضف مقارنة' });
  await mine.waitFor();
  await shot('34-feedback');
  await page.getByRole('radio', { name: /اقتراحاتي/ }).check();
  assert.equal(await page.locator('.note').count(), 1);
  await mine.getByRole('combobox', { name: /الحالة/ }).selectOption('planned');
  await until(() => notes().find((x) => x.kind === 'idea')?.status === 'planned', 'الحالة');
  await mine.getByRole('button', { name: 'حذف الاقتراح' }).click();
  await mine.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'إرجاع', exact: true }).click();
  await mine.waitFor();
  await until(() => notes().find((x) => x.kind === 'idea')?.status === 'planned', 'الحالة بعد الإرجاع');
  // Ce que fait le développement : répondre dans le fichier.
  writeFileSync(file, JSON.stringify({ notes: notes().map((x) => (x.kind === 'idea' ? { ...x, status: 'done', answer: 'أُضيفت في النسخة الموالية' } : x)) }));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await mine.waitFor({ state: 'detached' });
  await page.getByRole('checkbox', { name: /إظهار المنجز/ }).check();
  await mine.getByText('أُضيفت في النسخة الموالية').waitFor();
  await page.getByRole('radio', { name: /^الكل/ }).check();
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await shot('35-feedback-dark');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await page.keyboard.press('F1');
  await page.getByRole('dialog').getByText('ملف جديد').waitFor();
  await shot('36-keys');
  await page.keyboard.press('Escape');
});

test('النسخ الاحتياطي: نسخة ثم استرجاع بتأكيد، وسجل تعديلات الملف', async () => {
  await menu('الملفات');
  await page.locator('table.db').getByRole('button', { name: 'ملف سري الياس' }).click();
  await page.getByRole('button', { name: 'إجراءات أخرى' }).click();
  await page.locator('.menu').getByRole('button', { name: 'سجل التعديلات' }).click();
  await page.locator('.history dl').first().waitFor();
  await page.locator('.history').getByText('إنشاء الملف').waitFor();
  await shot('37-history');
  await page.keyboard.press('Escape');
  await menu('النسخ والتحديث');
  await page.getByRole('button', { name: 'نسخة الآن' }).click();
  await page.getByText('أُنشئت النسخة وفُحصت').waitFor();
  await page.getByRole('button', { name: 'ملف جديد' }).click();
  await page.getByLabel('عنوان الملف').fill('ملف بعد النسخة');
  await page.waitForTimeout(500);
  await menu('النسخ والتحديث');
  await shot('38-settings');
  const row = page.locator('.backups li').filter({ hasText: 'يدوية' });
  await row.getByRole('button').click();
  await page.locator('dialog[open]').getByRole('button', { name: 'إلغاء' }).click();
  assert.equal((await page.evaluate(() => window.desk.list())).length, 2);
  await row.getByRole('button').click();
  await page.locator('dialog[open]').getByRole('button', { name: 'استرجاع' }).click();
  await page.waitForFunction(async () => (await window.desk.list()).length === 1);
  await page.getByRole('heading', { level: 1, name: 'لوحة القيادة' }).waitFor();
  await menu('النسخ والتحديث');
  await page.locator('.backups li').filter({ hasText: 'قبل استرجاع' }).waitFor();
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await shot('39-settings-dark');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
});

test('ملف محفوظ لا يُقرأ يُعلن ولا يُحذف', async () => {
  await page.waitForTimeout(400);
  await app.close();
  const base = new DatabaseSync(join(data, 'dossiers.db'));
  base.prepare("UPDATE cases SET json = json_set(json, '$.answers', 5)").run();
  base.close();
  await launch();
  await page.getByText('ملفات محفوظة تعذرت قراءتها', { exact: false }).waitFor();
  await until(() => notes().find((x) => x.text.ar.includes('UnreadableDraft')), 'ملف غير مقروء');
  assert.equal((await page.evaluate(() => window.desk.list())).length, 1);
});
