/** Essai de l'application réelle : fenêtre Electron, base locale temporaire, parcours complet. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';

const root = join(import.meta.dirname, '..');
const data = mkdtempSync(join(tmpdir(), 'desk-'));
const shots = process.env['SHOTS'];
let app: ElectronApplication;
let page: Page;
const errors: string[] = [];

async function launch(): Promise<void> {
  app = await _electron.launch({ args: [root], env: { ...process.env, DISMISSAL_DATA_DIR: data } as Record<string, string> });
  page = await app.firstWindow();
  page.setDefaultTimeout(5000);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.getByRole('heading', { level: 1 }).waitFor();
  // Parcours sans animation ; un essai séparé vérifie les animations.
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
const shot = async (name: string): Promise<void> => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`) });
};
const pick = (id: string, label: string) => page.locator(`#f-${id}`).getByRole('radio', { name: label, exact: true }).check();
const fill = (id: string, value: string) => page.locator(`#q-${id}`).fill(value);
const section = (name: string) => page.locator('.questions nav').getByRole('button', { name }).click();
const menu = (name: string) => page.getByRole('navigation', { name: /القائمة|Menu/ }).getByRole('button', { name, exact: true }).click();
const openRow = (name: string) => page.locator('table.db').getByRole('button', { name, exact: true }).click();
const risk = () => page.locator('aside .figure').first().innerText();
/** Aucun bloc ne déborde de son cadre, même si la page entière ne défile pas. */
const spills = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.panel, .form, .scenario, #panel, .add, aside, .rule, .axes, .lib-tools, .doc-list button, .tabs')]
  .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.id));
const digits = (s: string): string => s.replace(/[^\d.]+/g, ' ').trim();

before(launch);
after(async () => {
  await app.close();
  rmSync(data, { recursive: true, force: true });
});

test('ملف كامل بالعربية: من الأسئلة إلى التقدير', async () => {
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  await shot('01-empty');
  await page.getByRole('button', { name: 'ملف جديد' }).click();
  await page.getByLabel('عنوان الملف').fill('ملف تجريبي 1');
  await pick('stage', 'نعم، حصل');
  await pick('motive', 'خطأ منسوب إلى العامل');
  await section('المؤسسة');
  await pick('activity', 'ذبح أو تحويل صناعي');
  await fill('employees', '١٢٠');
  await pick('hasCouncil', 'نعم');
  await section('العامل');
  await fill('hireDate', '2018-12-01');
  await pick('category', 'عامل');
  await pick('protectedRep', 'لا');
  await section('العقد');
  await pick('contractType', 'غير محدد المدة');
  await section('الأجر');
  await page.getByLabel('المبلغ (د)').fill('1000');
  await section('الواقعة');
  await fill('terminationDate', '2026-12-01');
  await pick('causeProven', 'نعم');
  await pick('graveFault', 'نعم');
  await shot('02-questions');
  await section('الإجراءات');
  await pick('councilHeld', 'لا');
  await pick('exemption', 'لا يوجد');
  assert.equal(digits(await risk()), '1 000.000 20 000.000');

  await page.getByRole('tab', { name: 'التقدير' }).click();
  await page.getByText('قراءة ب', { exact: false }).waitFor();
  await page.locator('.scenario.yes details').nth(1).locator('summary').click();
  await page.getByText('52499', { exact: false }).first().waitFor();
  await shot('03-estimate');
  await page.getByRole('tab', { name: 'الإجراءات' }).click();
  await page.getByRole('row', { name: /انعقاد مجلس التأديب/ }).getByText('إخلال').waitFor();
  await page.locator('aside').getByText('لم يُعرض العامل على مجلس التأديب').waitFor();
  assert.equal(await page.getByText('ما يجب فعله').count(), 0, 'لا تعليمات متأخرة بعد الطرد');
  await shot('04-procedure');
});

test('قبول القواعد يجعل الحصيلة نهائية', async () => {
  await page.getByRole('tab', { name: 'القواعد' }).click();
  await shot('05-rules');
  const inEstimate = page.locator('section', { has: page.getByRole('heading', { name: 'تدخل في الحساب' }) });
  const accept = inEstimate.getByRole('button', { name: 'أقبلها' });
  for (let n = await accept.count(); n > 0; n--) await accept.first().click();
  await page.getByRole('tab', { name: 'التقدير' }).click();
  assert.equal(await page.getByText('حصيلة نهائية: كل القواعد').count(), 2);
});

test('تبديل اللغة يحفظ المعطيات ويقلب الاتجاه', async () => {
  const beforeSwitch = digits(await risk());
  await page.getByRole('button', { name: 'Français' }).click();
  assert.equal(await page.locator('html').getAttribute('dir'), 'ltr');
  assert.equal(digits(await risk()), beforeSwitch);
  assert.equal(await page.getByLabel('Titre du dossier').inputValue(), 'ملف تجريبي 1');
  await shot('06-estimate-fr');
  for (const name of ["Vue d'ensemble", 'Parcours', 'Questions', 'Procédure', 'Estimation', 'Chances', 'Documents', 'Contentieux', 'Règles']) {
    await page.getByRole('tab', { name }).click();
    const text = await page.evaluate(() => {
      const c = document.body.cloneNode(true) as HTMLElement;
      c.querySelectorAll('[lang="ar"], [hidden], .recent, .finder, .topbar [dir="auto"]').forEach((e) => e.remove());
      return c.innerText;
    });
    assert.doesNotMatch(text, /[\u0600-\u06FF]{2,}/, `نص عربي غير مترجم في ${name}`);
  }
});

test('المصدر يفتح في المتصفح، والروابط الأخرى مرفوضة', async () => {
  await app.evaluate(({ shell }) => {
    const seen: string[] = [];
    (globalThis as unknown as { seen: string[] }).seen = seen;
    shell.openExternal = async (url: string) => void seen.push(url);
  });
  const link = page.locator('.rule a').first();
  const href = await link.getAttribute('href');
  await link.click();
  await page.evaluate(() => window.open('https://example.com/'));
  await page.waitForTimeout(200);
  assert.deepEqual(await app.evaluate(() => (globalThis as unknown as { seen: string[] }).seen), [href]);
  assert.equal(app.windows().length, 1);
});

test('إخفاء المقابل القانوني', async () => {
  await page.getByRole('tab', { name: 'Questions' }).click();
  await section('Procédure');
  assert.ok(await page.locator('.term').count() > 0);
  await page.getByRole('button', { name: 'Équivalents en arabe' }).click();
  assert.equal(await page.locator('.term').count(), 0);
  await page.getByRole('button', { name: 'Équivalents en arabe' }).click();
});

test('إغلاق التطبيقة وفتحها لا يضيع شيئا', async () => {
  await page.getByLabel('Titre du dossier').fill('Dossier 1 bis');
  // Fermeture par la croix, juste après la frappe : la dernière modification doit survivre.
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
  await closed;
  await launch();
  assert.equal(await page.locator('html').getAttribute('lang'), 'fr', 'اللغة محفوظة');
  await shot('07-home');
  await menu('Dossiers');
  await page.getByRole('row', { name: /Dossier 1 bis/ }).getByText('20', { exact: false }).first().waitFor();
  await openRow('Dossier 1 bis');
  await page.getByRole('tab', { name: 'Estimation' }).click();
  assert.equal(await page.getByText('Total définitif', { exact: false }).count(), 2);
});

test('قبل الطرد: خطة وحاجز أمان، بلوحة المفاتيح والوضع الداكن', async () => {
  await page.getByRole('tab', { name: 'Questions' }).click();
  await section('Situation');
  await pick('stage', 'Non, pas encore');
  await section('Procédure');
  await pick('suspended', 'Oui');
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await fill('suspensionDate', today);
  await page.getByRole('tab', { name: 'Questions' }).focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByRole('tab', { name: 'Procédure' }).getAttribute('aria-selected'), 'true');
  await page.getByText('Ne prononcez pas le licenciement maintenant').waitFor();
  await page.getByRole('heading', { name: "Plan d'action" }).waitFor();
  await page.getByRole('button', { name: 'Mode sombre' }).click();
  await shot('08-plan-dark');
  await page.getByRole('button', { name: 'Mode sombre' }).click();
});

test('النقص يُذكر ويعيد إلى سؤاله', async () => {
  await page.getByRole('button', { name: 'Tous les dossiers' }).click();
  await page.getByRole('button', { name: 'Nouveau dossier' }).click();
  await page.locator('aside').getByRole('button', { name: "Date d'embauche" }).click();
  await page.locator('#q-hireDate').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'q-hireDate');
  await shot('09-missing');
  await page.getByRole('tab', { name: 'Règles' }).click();
  await page.getByRole('tab', { name: 'Questions' }).click();
  await page.locator('#q-hireDate').waitFor();
});

test('حذف ملف يطلب تأكيدا', async () => {
  const removal = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Autres actions' }).click();
    await page.locator('.menu').getByRole('button', { name: 'Supprimer le dossier' }).click();
  };
  await removal();
  await page.getByRole('dialog').getByRole('button', { name: 'Annuler' }).click();
  await page.getByLabel('Titre du dossier').waitFor();
  await removal();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer le dossier' }).click();
  await page.getByRole('heading', { level: 1, name: 'Dossiers' }).waitFor();
  assert.equal(await page.locator('tbody tr').count(), 1);
});

test('نافذة ضيقة دون تجاوز أفقي، ودون أخطاء', async () => {
  await openRow('Dossier 1 bis');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(900, 700));
  await page.waitForFunction(() => window.innerWidth < 920);
  for (const name of ["Vue d'ensemble", 'Parcours', 'Questions', 'Procédure', 'Estimation', 'Chances', 'Documents', 'Contentieux', 'Règles']) {
    await page.getByRole('tab', { name }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name);
    assert.deepEqual(await spills(), [], name);
  }
  await page.getByRole('tab', { name: 'Estimation' }).click();
  await shot('10-narrow');
  for (const name of ['Tableau de bord', 'Dossiers', 'Calendrier', 'Bibliothèque juridique', 'Erreurs et suggestions', 'Copies et mises à jour', 'Guide des modules']) {
    await menu(name);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name);
    assert.deepEqual(await spills(), [], name);
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1360, 860));
  await page.waitForFunction(() => window.innerWidth > 1300);
});

test('المسار خطوة بخطوة: مخالفة، ثم وثيقة، ثم رأي', async () => {
  await menu('Tableau de bord');
  await page.getByRole('button', { name: /Nouvelle procédure pas à pas/ }).click();
  await page.getByLabel('Titre du dossier').fill('Parcours 1');
  const head = (n: string) => page.locator('.step-head').filter({ hasText: n });
  assert.equal(await page.locator('.path-steps > li').count(), 1);
  await pick('motive', 'Faute reprochée au salarié');
  assert.equal(await page.locator('.path-steps > li').count(), 13);
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  assert.equal(await head('Établir les faits').getAttribute('aria-expanded'), 'true');
  await fill('factDate', '2026-12-21');
  await pick('causeProven', 'Oui');
  await shot('p1-facts');
  await head('Demander des explications').click();
  assert.match(await page.locator('.step-body').innerText(), /Terminez d'abord les étapes précédentes/);
  await page.locator('.step-body').getByRole('button', { name: 'Questionnaire écrit' }).click();
  await page.getByRole('tab', { name: 'Documents', selected: true }).waitFor();
  await page.getByRole('tab', { name: 'Parcours' }).click();
  assert.equal(await head('Demander des explications').getAttribute('aria-expanded'), 'true');
  await head('Apprécier la faute').click();
  await page.locator('.step-body form.fields').getByLabel('Notifiée le').fill('2025-03-01');
  await page.getByRole('button', { name: 'Ajouter une sanction' }).click();
  assert.match(await page.locator('.sanctions').innerText(), /S'efface le/);
  await pick('response', 'Sanction du 1er degré');
  await shot('p2-qualify');
  assert.equal(await head('Constituer et saisir le conseil').count(), 0);
  await head('Notifier et enregistrer la sanction').waitFor();
  await pick('response', 'Licenciement');
  await page.locator('.path-head').getByRole('radio', { name: 'Avis' }).check();
  assert.match(await page.locator('.verdict-card').innerText(), /Avis impossible|Ne licenciez pas/);
  await shot('p3-opinion');
  assert.deepEqual(await spills(), []);
  await page.getByRole('button', { name: 'Autres actions' }).click();
  await page.locator('.menu').getByRole('button', { name: 'Supprimer le dossier' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer le dossier' }).click();
  await page.getByRole('heading', { level: 1, name: 'Dossiers' }).waitFor();
});

test('الأمثلة الوهمية تملأ لوحة القيادة، وإنجاز مهمة يخرجها منها', async () => {
  await menu('Guide des modules');
  await shot('11-guide');
  await page.getByRole('button', { name: 'Ajouter 3 exemples fictifs' }).click();
  await page.getByRole('heading', { name: 'À traiter' }).waitFor();
  await page.getByRole('heading', { name: 'Dossiers à compléter' }).waitFor();
  const task = page.locator('.agenda li').filter({ hasText: 'Recueillir les témoignages' });
  await task.waitFor();
  await shot('12-home-fr');
  await task.getByRole('checkbox').click();
  await task.waitFor({ state: 'detached' });
});

test('خاصية جديدة: إضافة، تعبئة، تصفية، ترتيب، ثم حذف', async () => {
  await menu('Dossiers');
  assert.equal(await page.locator('table.db tbody tr').count(), 4);
  await page.getByRole('button', { name: 'Propriétés' }).click();
  await page.getByLabel('Nom de la propriété').first().fill("N° d'affaire");
  await page.getByRole('combobox', { name: 'Type' }).selectOption('number');
  await page.getByRole('button', { name: 'Ajouter la propriété' }).click();
  await shot('13-properties');
  await page.locator('.sheet').getByRole('button', { name: 'Fermer' }).click();
  const cell = (title: string) => page.getByRole('textbox', { name: `N° d'affaire, ${title}` });
  for (const [title, n] of [['Dossier 1 bis', '30'], ['Exemple 1 : suspension avant conseil', '٤']] as const) {
    await cell(title).fill(n);
    await cell(title).press('Enter');
  }
  assert.equal(await cell('Exemple 1 : suspension avant conseil').inputValue(), '4');

  await page.getByRole('columnheader', { name: "N° d'affaire" }).getByRole('button').click();
  await page.locator('.menu:popover-open').getByRole('button', { name: 'Croissant', exact: true }).click();
  assert.match(await page.locator('table.db tbody tr').first().innerText(), /Exemple 1/);
  await page.keyboard.press('Escape');

  await page.locator('.db-tools').getByRole('button', { name: 'Filtrer' }).click();
  await page.getByRole('button', { name: 'Ajouter une condition' }).click();
  await page.locator('.menu:popover-open').getByLabel('Propriété', { exact: true }).selectOption({ label: "N° d'affaire" });
  await page.locator('.menu:popover-open').getByLabel('Condition', { exact: true }).selectOption({ label: 'supérieur à' });
  await page.getByLabel('Valeur', { exact: true }).fill('10');
  assert.equal(await page.locator('table.db tbody tr').count(), 1);
  await shot('14-filter');
  await page.keyboard.press('Escape');

  // Tout doit survivre à un redémarrage : propriété, valeur, tri et filtre.
  await page.waitForTimeout(400);
  await app.close();
  await launch();
  await menu('Dossiers');
  assert.equal(await page.locator('table.db tbody tr').count(), 1);
  assert.equal(await cell('Dossier 1 bis').inputValue(), '30');

  await page.getByRole('button', { name: 'Propriétés' }).click();
  await page.locator('.columns li').filter({ hasText: "N° d'affaire" }).getByText('Modifier').click();
  await page.locator('.columns li').filter({ hasText: "N° d'affaire" }).getByRole('button', { name: 'Supprimer la propriété' }).click();
  await page.locator('dialog.confirm[open]').getByRole('button', { name: 'Supprimer la propriété' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Fermer' }).click();
  assert.equal(await page.locator('table.db tbody tr').count(), 4);
  assert.equal(await page.getByRole('columnheader', { name: "N° d'affaire" }).count(), 0);
  await page.waitForTimeout(400);
  const stored = await page.evaluate(() => window.desk.list()) as { props?: Record<string, unknown> }[];
  assert.ok(stored.every((d) => Object.keys(d.props ?? {}).every((k) => ['p_status', 'p_priority'].includes(k))), 'القيم المحذوفة لا تبقى مخفية');
});

test('اللوحة: نقل بطاقة بالسحب وبلوحة المفاتيح', async () => {
  await page.getByRole('button', { name: 'Suivi' }).click();
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  const card = (name: string, title: string) => column(name).locator('article').filter({ hasText: title });
  await card('Au tribunal', 'Exemple 2').dragTo(column('En cours'));
  await card('En cours', 'Exemple 2').waitFor();
  await card('En cours', 'Exemple 2').getByRole('combobox').selectOption({ label: 'Clos' });
  await card('Clos', 'Exemple 2').waitFor();
  await shot('15-board');
  await menu('Tableau de bord');
  assert.equal(await page.locator('.exposure li').filter({ hasText: 'Exemple 2' }).count(), 0, 'المغلق يخرج من اللوحة');
  await page.locator('.pipeline').getByRole('button', { name: /Clos/ }).click();
  assert.equal(await page.locator('table.db tbody tr').count(), 1);
});

test('البحث السريع بلوحة المفاتيح، والنظرة العامة', async () => {
  await page.keyboard.press('Control+k');
  await page.keyboard.type('exemple 1');
  await shot('16-finder');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Parcours du dossier' }).waitFor();
  await page.getByRole('textbox', { name: 'Nouvelle tâche' }).fill('Appeler le témoin');
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: 'Appeler le témoin' }).waitFor();
  await page.getByLabel('Notes').fill('Point à retenir');
  await page.getByRole('button', { name: 'العربية' }).click();
  await shot('17-overview');
  for (const name of ['الأسئلة', 'الإجراءات', 'القواعد', 'التقدير', 'الحظوظ', 'الوثائق', 'القضاء', 'نظرة عامة']) {
    await page.getByRole('tab', { name }).click();
    assert.deepEqual(await spills(), [], name);
  }
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await menu('لوحة القيادة');
  await shot('18-home-dark');
  await menu('الملفات');
  await shot('19-files-dark');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await shot('20-files-ar');
});

const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();

test('الحظوظ: مجال ومحاكاة وأدلة وحجج وصلح', async () => {
  await page.getByRole('button', { name: 'ملف جديد' }).click();
  await page.getByLabel('عنوان الملف').fill('ملف الوثائق');
  await tab('الحظوظ');
  await page.getByRole('heading', { name: 'لا تقييم قبل معرفة هذه المعطيات الحاسمة' }).waitFor();
  assert.equal(await page.locator('.goals').count(), 0, 'لا رقم دون معطيات حاسمة');
  await page.waitForTimeout(500); // l'enregistrement est différé
  await page.evaluate(async () => {
    const list = await window.desk.list() as { title: string; answers: Record<string, unknown> }[];
    const d = list.find((x) => x.title === 'ملف الوثائق');
    if (!d) throw new Error('الملف غير محفوظ');
    d.answers = { stage: 'after', motive: 'fault', activity: 'processing', employees: '120', hasCouncil: true, hireDate: '2018-12-01', category: 'worker', protectedRep: false, contractType: 'CDI', wages: [{ label: '', amount: '1000' }], terminationDate: '2026-12-01', factDate: '2026-11-10', causeProven: true, graveFault: true, councilHeld: false, exemption: 'none' };
    await window.desk.save(d as never);
  });
  await page.reload();
  await menu('الملفات');
  await page.getByRole('button', { name: 'كل الملفات' }).first().click();
  await openRow('ملف الوثائق');
  await tab('الحظوظ');
  // Sans conseil, le rejet total reste plafonné : c'est le deuxième résultat que les preuves font bouger.
  const value = () => page.locator('.goal-value').nth(1).innerText();
  const start = await value();
  assert.match(start, /\d+ – \d+/);
  await shot('21-chances');
  for (const label of ['مفقود', 'موجود']) for (const x of await page.locator('.proof').all()) await x.getByRole('radio', { name: label }).check();
  assert.notEqual(await value(), start, 'الأدلة تغير المؤشر');
  await page.getByLabel('مبلغ الصلح المقترح (د)').fill('5000');
  await page.getByLabel('مبلغ الصلح المقترح (د)').press('Enter');
  await page.getByText('العرض داخل المجال', { exact: false }).waitFor();
  await page.locator('.argument').first().waitFor();
  for (const [sel, name] of [['.axes', '22a-axes'], ['.effects', '22b-whatif'], ['.proofs', '22c-proofs']] as const) {
    await page.evaluate((x) => document.querySelector(x)?.scrollIntoView(), sel);
    await shot(name);
  }
  await page.evaluate(() => document.querySelector('.trend')?.scrollIntoView());
  await shot('22-trends');
});

test('الوثائق: التصدير النهائي مغلق عند النقص، ثم Word وPDF بالعربية والفرنسية', async () => {
  const out = shots ?? data;
  await app.evaluate(({ dialog }, dir) => {
    dialog.showSaveDialog = (async (...a: unknown[]) => {
      const o = a.at(-1) as { defaultPath: string };
      const n = ((globalThis as unknown as { n?: number }).n ?? 0) + 1;
      (globalThis as unknown as { n?: number }).n = n;
      (globalThis as unknown as { names?: string[] }).names = [...((globalThis as unknown as { names?: string[] }).names ?? []), o.defaultPath];
      return { canceled: false, filePath: `${dir}/export-${n}.${o.defaultPath.split('.').at(-1)}` };
    }) as never;
  }, out);
  let n = 0;
  const save = async (button: string): Promise<Buffer> => {
    await page.getByRole('button', { name: button, exact: true }).click();
    n++;
    await page.getByText(`export-${n}.`).waitFor({ timeout: 20000 });
    return readFileSync(join(out, `export-${n}.${button.includes('PDF') ? 'pdf' : 'docx'}`));
  };
  await tab('الوثائق');
  await shot('23-documents');
  await page.getByRole('button', { name: /استدعاء أمام مجلس التأديب/ }).click();
  assert.ok(await page.getByRole('button', { name: 'تصدير Word', exact: true }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'تصدير PDF', exact: true }).isDisabled());
  assert.equal((await save('مسودة Word')).subarray(0, 2).toString(), 'PK');
  for (const [label, value] of [['اسم المؤسسة', 'المؤسسة س'], ['اسم العامل', 'العامل ع'], ['عنوان العامل', 'تونس'], ['الساعة والمكان', 'الساعة 09:00 بمقر المؤسسة'], ['الأفعال المنسوبة', 'فعل أول\nفعل ثان'], ['الممضي وصفته', 'الممثل القانوني'], ['مكان التحرير', 'تونس']] as const) await page.getByLabel(label).fill(value);
  await page.getByLabel('تاريخ الجلسة').fill('2027-01-15');
  assert.ok(await page.getByRole('button', { name: 'تصدير Word', exact: true }).isEnabled());
  await shot('24-editor');
  await save('تصدير Word');
  assert.equal((await save('تصدير PDF')).subarray(0, 5).toString(), '%PDF-');
  await page.getByRole('radio', { name: 'Français' }).check();
  await save('تصدير PDF');
  await page.getByRole('button', { name: 'كل النماذج' }).click();
  // Rapport complet, dans les deux langues.
  await save('تصدير PDF');
  await save('تصدير Word');
  await page.getByLabel('لغة الوثيقة').selectOption('fr');
  await save('تصدير PDF');
  // Une date de création falsifiée est refusée par le poste.
  await assert.rejects(page.evaluate(() => window.desk.exportDoc({ title: 'x', lang: 'fr', createdOn: '2020-01-01', draft: false, blocks: [] }, 'pdf')));
  assert.ok(!existsSync(join(out, `export-${n + 1}.pdf`)));
});

test('القضاء والرزنامة: جلسة وحكم وأجل استئناف في كل مكان', async () => {
  await tab('القضاء');
  const day = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await page.getByLabel('تاريخ الجلسة', { exact: true }).fill(day);
  await page.getByLabel('المحكمة أو الدائرة').fill('دائرة الشغل');
  await page.getByRole('button', { name: 'إضافة جلسة' }).click();
  await page.locator('.timeline li').waitFor();
  await page.getByLabel('تاريخ الحكم', { exact: true }).fill(day);
  await page.getByLabel('منطوق الحكم').selectOption('abusive');
  await page.getByLabel('المبلغ المحكوم به (د)').fill('9000');
  await page.getByRole('button', { name: 'تسجيل الحكم' }).click();
  await page.getByText('المبلغ داخل المجال الذي قُدّر.').waitFor();
  await page.getByLabel('تاريخ الإعلام بالحكم').fill(day);
  await page.locator('.limit').waitFor();
  await shot('25-court');
  await menu('الرزنامة');
  await page.locator('.month .today .event.hearing').first().waitFor();
  await shot('26-calendar');
  await page.getByRole('button', { name: 'الشهر الموالي' }).click();
  await page.locator('.month .event.legal').first().click();
  await page.getByRole('heading', { name: 'مسار الملف' }).waitFor();
  await menu('لوحة القيادة');
  await page.locator('.agenda').getByText('آخر أجل للاستئناف').waitFor();
});

test('المكتبة: بحث باللغتين وتصفية حسب النوع ودرجة التحقق', async () => {
  await menu('المكتبة القانونية');
  const search = page.getByRole('searchbox', { name: 'ابحث بالعربية أو الفرنسية' });
  await search.fill('préavis');
  await page.waitForFunction(() => { const n = Number(document.querySelector('.count b')?.textContent); return n > 0 && n < 40; });
  await search.fill('52499');
  await page.waitForFunction(() => document.querySelector('.entries li')?.textContent?.includes('52499'));
  await shot('27-library');
  await search.fill('');
  await page.getByRole('radio', { name: 'القرارات' }).check();
  await page.locator('.trend').first().waitFor();
  await page.getByLabel('درجة التحقق').selectOption('unverified');
  await page.getByText('منقول عن مقال', { exact: false }).first().waitFor();
  await shot('28-cases');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await menu('الرزنامة');
  await shot('29-calendar-dark');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
});

test('تدقيق طرد: رأي معلل بالعربية وتقرير مصدّر', async () => {
  await menu('الملفات');
  await openRow('ملف الوثائق');
  await page.getByRole('tab', { name: 'المسار والتدقيق' }).click();
  await shot('p4-audit-steps');
  await page.locator('.path-head').getByRole('radio', { name: 'الرأي' }).check();
  await page.locator('.verdict-card h2').waitFor();
  await shot('p5-audit-opinion');
  await page.locator('.points').getByRole('button', { name: 'افتح المرحلة' }).first().click();
  await page.locator('.step-head[aria-expanded="true"]').waitFor();
  await page.locator('.path-head').getByRole('radio', { name: 'الرأي' }).check();
  assert.deepEqual(await spills(), []);
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
  await shot('p6-audit-dark');
  await page.getByRole('button', { name: 'الوضع الداكن' }).click();
});

test('الحركة تعمل ولا تعطل الاستعمال، ودون أخطاء', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await menu('لوحة القيادة');
  assert.ok(await page.evaluate(() => document.getAnimations().length) > 0);
  await menu('الملفات');
  for (const name of ['تنازلي', 'تصاعدي']) {
    await page.getByRole('columnheader', { name: 'الملف', exact: true }).getByRole('button').first().click();
    await page.locator('.menu:popover-open').getByRole('button', { name, exact: true }).click();
    await page.keyboard.press('Escape');
  }
  // Le tri est animé : attendre la fin du déplacement. Dans l'interface arabe, l'arabe vient en premier.
  await page.locator('table.db tbody tr').first().filter({ hasText: 'ملف الوثائق' }).waitFor();
  await page.getByRole('button', { name: 'لوحة المتابعة' }).click();
  await page.locator('.board').waitFor();
  await page.waitForTimeout(500);
  assert.deepEqual(errors, []);
});
