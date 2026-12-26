/** Essai de l'APK réel sur un téléphone ou un émulateur : npm run package:android -- --test, puis npm run test:android. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { _android, type AndroidDevice, type Page } from 'playwright-core';

const PKG = 'tn.iustacausa.essai';
const ACTIVITY = `${PKG}/tn.iustacausa.mobile.MainActivity`;
const shots = process.env['SHOTS'];
let device: AndroidDevice, page: Page;
const sh = async (cmd: string): Promise<string> => (await device.shell(cmd)).toString('utf8').trim();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(): Promise<void> {
  await sh(`am start -W -n ${ACTIVITY}`);
  page = await (await device.webView({ pkg: PKG })).page();
  page.setDefaultTimeout(20_000);
  await page.getByRole('heading', { level: 1 }).waitFor();
}
const shot = async (name: string): Promise<void> => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await device.screenshot({ path: join(shots, `${name}.png`) });
};
/** Attend qu'une fenêtre du système passe devant l'application. */
async function front(re: RegExp): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (re.test(await sh('dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity"'))) return;
    await pause(500);
  }
  await shot('device-front-failed');
  assert.fail(`${re} : ${await sh('dumpsys activity activities | grep -E "ResumedActivity"')}`);
}

before(async () => {
  const [d] = await _android.devices();
  assert.ok(d, 'aucun téléphone');
  device = d;
  device.setDefaultTimeout(60_000);
  await sh(`pm uninstall ${PKG}`).catch(() => '');
  await device.installApk(join(import.meta.dirname, '..', 'build', 'android-test', 'essai.apk'));
  await open();
});
after(async () => device?.close());

test('ouverture, sans aucune permission réseau', async () => {
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  assert.doesNotMatch(await sh(`dumpsys package ${PKG} | grep "android.permission"`).catch(() => ''), /INTERNET/);
  assert.equal(await page.evaluate(() => fetch('https://example.com').then(() => 'ok', () => 'refusé')), 'refusé');
  await shot('device-1-home');
});

test('un dossier reste après la fermeture complète', async () => {
  await page.getByRole('button', { name: /إجراء جديد خطوة بخطوة/ }).click();
  await page.getByLabel('عنوان الملف').fill('ملف الهاتف');
  await page.locator('#f-motive').getByRole('radio', { name: 'خطأ منسوب إلى العامل' }).check();
  assert.ok(await page.locator('.path-steps > li').count() > 10);
  await shot('device-2-path');
  // Fermeture brutale juste après la mise en arrière-plan : la dernière saisie doit être écrite.
  await sh('input keyevent KEYCODE_HOME');
  await pause(1500);
  await sh(`am force-stop ${PKG}`);
  await open();
  await page.locator('.burger').click();
  await page.locator('#menu').getByRole('button', { name: 'الملفات', exact: true }).click();
  await page.locator('table.db').getByRole('button', { name: 'ملف الهاتف', exact: true }).click();
  await page.getByRole('tab', { name: 'المسار والتدقيق' }).click();
  assert.ok(await page.locator('.path-steps > li').count() > 10);
});

test('la touche retour revient, puis quitte sans perdre', async () => {
  await sh('input keyevent KEYCODE_BACK');
  await page.locator('[role=tab][aria-selected=true]').filter({ hasText: 'نظرة عامة' }).waitFor();
  for (let i = 0; i < 4; i++) { await sh('input keyevent KEYCODE_BACK'); await pause(600); }
  assert.doesNotMatch(await sh('dumpsys activity activities | grep -E "topResumedActivity"'), new RegExp(PKG));
  await sh(`am start -W -n ${ACTIVITY}`);
  await page.getByRole('heading', { level: 1 }).waitFor();
});

test('enregistrer une copie, puis la relire ; impression en PDF', async () => {
  await page.locator('.burger').click();
  await page.locator('#menu').getByRole('button', { name: 'النسخ والتحديث', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ نسخة خارج التطبيقة' }).click();
  await front(/documentsui/i);
  await pause(1500);
  await shot('device-3-save');
  await device.tap({ res: 'android:id/button1' });
  await page.locator('.toast').filter({ hasText: /Iusta Causa .*json/ }).waitFor();
  await page.getByRole('button', { name: 'استرجاع من ملف' }).click();
  await front(/documentsui/i);
  await pause(1500);
  await shot('device-4-pick');
  await device.tap({ text: /Iusta Causa .*json/ });
  const box = page.getByRole('dialog');
  await box.waitFor();
  assert.match(await box.innerText(), /Iusta Causa/);
  await sh('input keyevent KEYCODE_BACK');
  await box.waitFor({ state: 'hidden' });

  await page.locator('.burger').click();
  await page.locator('#menu').getByRole('button', { name: 'الملفات', exact: true }).click();
  await page.locator('table.db').getByRole('button', { name: 'ملف الهاتف', exact: true }).click();
  await page.getByRole('tab', { name: 'المسار والتدقيق' }).click();
  await page.locator('.path-head').getByRole('radio', { name: 'الرأي' }).check();
  await page.getByRole('button', { name: 'تصدير PDF' }).click();
  await front(/printspooler/i);
  await pause(4000);
  await shot('device-5-pdf');
  await sh('input keyevent KEYCODE_BACK');
});
