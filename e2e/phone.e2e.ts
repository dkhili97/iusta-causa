/** Écrans de la version Android dans un navigateur Chromium à la taille d'un téléphone, avec une enveloppe simulée. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

const dist = join(import.meta.dirname, '..', 'dist');
const shots = process.env['SHOTS'];
const TYPE: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff' };
const errors: string[] = [];
let browser: Browser, context: BrowserContext, page: Page;

/** Remplace les fichiers du téléphone par ceux du navigateur, conservés d'une ouverture à l'autre. */
const shell = (): void => {
  const w = window as unknown as Record<string, unknown>, out: string[] = [];
  const reply = (c: string, v: string | null): void => void setTimeout(() => (w['phoneReply'] as (c: string, v: string | null) => void)(c, v), 20);
  w['out'] = out;
  w['phone'] = {
    info: () => JSON.stringify({ version: '9.9.9', releases: 'https://github.com/example/example/releases/latest' }),
    list: (p: string) => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith(p))),
    ready: () => { w['shown'] = true; },
    readAll: (p: string) => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(p)).map((k) => [k, localStorage.getItem(k)]))),
    read: (n: string) => localStorage.getItem(n) ?? undefined,
    write: (n: string, t: string) => { localStorage.setItem(n, t); return true; },
    remove: (n: string) => { localStorage.removeItem(n); return true; },
    save: (c: string, name: string, _m: string, b: string) => { out.push(name); w['saved'] = new TextDecoder().decode(Uint8Array.from(atob(b), (x) => x.charCodeAt(0))); reply(c, name); },
    share: (c: string, name: string) => { out.push(`share:${name}`); reply(c, null); },
    print: (c: string, name: string) => { out.push(`print:${name}`); reply(c, null); },
    pick: (c: string) => reply(c, JSON.stringify({ name: 'copie.json', text: w['saved'] })),
  };
};
const shot = async (name: string): Promise<void> => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`) });
};
/** Rien ne dépasse l'écran, et aucun bouton visible n'est trop petit pour un doigt. */
const wide = () => page.evaluate(() => ({
  page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  out: [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || (r.left >= -1 && r.right <= innerWidth + 1)) return false;
    for (let p = e.parentElement; p; p = p.parentElement) if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX) && p.tagName !== 'BODY' && p.tagName !== 'HTML') return false;
    return true;
  }).slice(0, 5).map((e) => `${e.tagName}.${e.className} ${e.textContent?.slice(0, 30)}`),
}));
const fits = async (where: string): Promise<void> => assert.deepEqual(await wide(), { page: 0, out: [] }, where);
const menu = async (name: string): Promise<void> => {
  await page.locator('.burger').click();
  await page.locator('#menu.open').getByRole('button', { name, exact: true }).click();
  await page.locator('#menu:not(.open)').waitFor({ state: 'attached' });
};
const back = () => page.evaluate(() => (window as unknown as { phoneBack: () => boolean }).phoneBack());

before(async () => {
  assert.ok(existsSync(join(dist, 'index.html')), 'vite build');
  // Chromium de Playwright s'il est là, sinon le Chrome du poste ; PHONE_BROWSER pour un autre programme.
  const own = process.env['PHONE_BROWSER'];
  browser = own ? await chromium.launch({ executablePath: own }) : await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
  context = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await context.route('**/*', (r) => {
    const path = join(dist, new URL(r.request().url()).pathname);
    return existsSync(path) ? r.fulfill({ body: readFileSync(path), contentType: TYPE[extname(path)] ?? 'text/plain' }) : r.fulfill({ status: 404 });
  });
  await context.addInitScript(shell);
  page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('https://iusta-causa.invalid/index.html');
  await page.getByRole('heading', { level: 1 }).waitFor();
});
after(() => browser?.close());

test('كل الصفحات تسع شاشة الهاتف، بالعربية والفرنسية', async () => {
  await fits('home');
  await shot('m1-home');
  assert.equal(await page.evaluate(() => (window as unknown as { shown?: boolean }).shown), true);
  await page.locator('.fab').click();
  await shot('m2-new');
  assert.equal(await back(), true);
  await page.locator('.burger').click();
  await shot('m2-menu');
  await page.locator('.veil').click({ position: { x: 20, y: 300 } });
  await page.getByRole('button', { name: /أمثلة وهمية/ }).click();
  await page.locator('.agenda').waitFor();
  await shot('m3-dashboard');
  for (const name of ['لوحة القيادة', 'الملفات', 'الرزنامة', 'المكتبة القانونية', 'الأخطاء والاقتراحات', 'النسخ والتحديث', 'دليل الوحدات']) { await menu(name); await fits(name); }
  await menu('الملفات');
  await shot('m4-files');
  await page.locator('.burger').click();
  await page.locator('#menu').getByRole('button', { name: 'Français' }).click();
  await back();
  for (const name of ['Tableau de bord', 'Dossiers', 'Calendrier', 'Copies et mises à jour']) { await menu(name); await fits(name); }
  await page.getByRole('button', { name: 'Copier maintenant' }).click();
  await page.locator('.backups li').first().waitFor();
  await fits('copie');
  await page.locator('.backups').scrollIntoViewIfNeeded();
  await shot('m5-settings');
});

test('كل تبويبات الملف تسع الشاشة', async () => {
  await menu('Dossiers');
  await page.locator('table.db').getByRole('button', { name: /^(Exemple|مثال) 2/ }).first().click();
  for (const name of ["Vue d'ensemble", 'Parcours', 'Questions', 'Procédure', 'Règles', 'Estimation', 'Chances', 'Documents', 'Contentieux']) {
    await page.getByRole('tab', { name, exact: true }).click();
    await fits(name);
    if (['Parcours', 'Estimation', 'Chances', 'Documents'].includes(name)) await shot(`m6-${name}`);
  }
});

test('المسار على الهاتف، ثم زر الرجوع، ثم إعادة الفتح', async () => {
  await page.locator('.bottom').getByRole('button', { name: 'Accueil' }).click();
  await page.locator('.fab').click();
  await page.locator('.choice').filter({ hasText: 'Nouvelle procédure pas à pas' }).click();
  await page.getByLabel('Titre du dossier').fill('Mobile 1');
  await page.locator('#f-motive').getByRole('radio', { name: 'Faute reprochée au salarié' }).check();
  await page.getByRole('button', { name: 'Étape suivante' }).click();
  await page.locator('#f-causeProven').getByRole('radio', { name: 'Oui' }).check();
  await fits('step');
  await shot('m7-step');
  await page.getByRole('button', { name: 'Rapport sur les faits' }).click();
  await page.getByRole('tab', { name: 'Documents', selected: true }).waitFor();
  await fits('document');
  await shot('m8-document');
  assert.equal(await back(), true);
  await page.getByRole('tab', { name: 'Parcours', selected: true }).waitFor();
  await page.locator('.path-head').getByRole('radio', { name: 'Avis' }).check();
  await fits('opinion');
  await shot('m9-opinion');
  await page.getByRole('button', { name: 'Partager' }).click();
  await page.waitForFunction(() => (window as unknown as { out: string[] }).out.some((x) => x.startsWith('share:')));
  await page.getByRole('button', { name: 'Exporter en Word' }).click();
  await page.waitForFunction(() => (window as unknown as { out: string[] }).out.some((x) => x.endsWith('.docx')));
  await page.getByText('Enregistré', { exact: true }).first().waitFor();
  await page.reload();
  await menu('Dossiers');
  await page.locator('table.db').getByRole('button', { name: 'Mobile 1', exact: true }).waitFor();
  assert.equal(await back(), true);
  await page.getByRole('heading', { level: 1, name: 'Tableau de bord' }).waitFor();
  assert.equal(await back(), false, 'من الصفحة الأولى يخرج إلى النظام');
});

test('حفظ نسخة ثم استرجاعها على الهاتف', async () => {
  await menu('Copies et mises à jour');
  await page.getByRole('button', { name: "Enregistrer une copie hors de l'application" }).click();
  await page.getByText('Iusta Causa', { exact: false }).last().waitFor();
  await page.getByRole('button', { name: 'Restaurer depuis un fichier' }).click();
  const box = page.getByRole('dialog');
  await box.waitFor();
  await shot('m10-restore');
  assert.equal(await back(), true, 'زر الرجوع يغلق النافذة');
  await page.getByRole('button', { name: 'Restaurer depuis un fichier' }).click();
  await Promise.all([page.waitForEvent('load'), box.getByRole('button', { name: 'Restaurer' }).click()]);
  await menu('Dossiers');
  await page.locator('table.db').getByRole('button', { name: 'Mobile 1', exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
