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
/** Moteur trop ancien : l'application demande la mise à jour, et le reste ne s'applique pas. */
let old = false;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function open(): Promise<void> {
  console.log((await sh(`am start -W -n ${ACTIVITY}`)).match(/TotalTime: \d+/)?.[0]);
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

/** Touche un élément d'une fenêtre du système, trouvé par son texte ou son identifiant. */
async function tap(re: RegExp): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const xml = await sh('uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1; cat /sdcard/ecran.xml');
    const node = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => re.test(/ text="([^"]*)"/.exec(n)?.[1] ?? '') || re.test(/ resource-id="([^"]*)"/.exec(n)?.[1] ?? ''));
    const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node ?? '')?.slice(1).map(Number) as [number, number, number, number] | undefined;
    if (b) { await sh(`input tap ${Math.round((b[0] + b[2]) / 2)} ${Math.round((b[1] + b[3]) / 2)}`); return; }
    await pause(700);
  }
  await shot('device-tap-failed');
  assert.fail(`introuvable : ${re}`);
}

before(async () => {
  const [d] = await _android.devices();
  assert.ok(d, 'aucun téléphone');
  device = d;
  device.setDefaultTimeout(60_000);
  // Les messages d'erreur de l'émulateur lui-même ne doivent pas couvrir l'application.
  await sh('settings put global hide_error_dialogs 1');
  await sh('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS').catch(() => '');
  await sh(`pm uninstall ${PKG}`).catch(() => '');
  await device.installApk(join(import.meta.dirname, '..', 'build', 'android-test', 'essai.apk'));
  const engine = Number(/com\.google\.android\.webview, (\d+)|com\.android\.webview, (\d+)/.exec(await sh('dumpsys webviewupdate | grep "Current WebView package"'))?.slice(1).find(Boolean));
  assert.ok(engine > 0, 'version de WebView illisible');
  console.log(`WebView ${engine}`);
  old = engine < 120;
  if (!old) await open();
});
after(async () => device?.close());

test('un moteur trop ancien est annoncé clairement', async (t) => {
  if (!old) return t.skip('moteur récent');
  await sh(`am start -W -n ${ACTIVITY}`);
  await pause(2000);
  await shot('device-0-old');
  assert.match(await sh('uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1; cat /sdcard/ecran.xml'), /Android System WebView/);
});

test('ouverture, sans aucune permission réseau', async (t) => {
  if (old) return t.skip();
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  assert.doesNotMatch(await sh(`dumpsys package ${PKG} | grep "android.permission"`).catch(() => ''), /INTERNET/);
  assert.equal(await page.evaluate(() => fetch('https://example.com').then(() => 'ok', () => 'refusé')), 'refusé');
  await shot('device-1-home');
});

test('un dossier reste après la fermeture complète', async (t) => {
  if (old) return t.skip();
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

test('la touche retour revient, puis quitte sans perdre', async (t) => {
  if (old) return t.skip();
  await sh('input keyevent KEYCODE_BACK');
  await page.locator('[role=tab][aria-selected=true]').filter({ hasText: 'نظرة عامة' }).waitFor();
  for (let i = 0; i < 4; i++) { await sh('input keyevent KEYCODE_BACK'); await pause(600); }
  assert.doesNotMatch(await sh('dumpsys activity activities | grep -E "topResumedActivity"'), new RegExp(PKG));
  await sh(`am start -W -n ${ACTIVITY}`);
  await page.getByRole('heading', { level: 1 }).waitFor();
});

test('enregistrer une copie, puis la relire ; impression en A4', async (t) => {
  if (old) return t.skip();
  await page.locator('.burger').click();
  await page.locator('#menu').getByRole('button', { name: 'النسخ والتحديث', exact: true }).click();
  await page.getByRole('button', { name: 'حفظ نسخة خارج التطبيقة' }).click();
  await front(/documentsui/i);
  await pause(1500);
  await shot('device-3-save');
  await tap(/^android:id\/button1$/);
  await page.locator('.toast').filter({ hasText: /Iusta Causa .*json/ }).waitFor();
  await page.getByRole('button', { name: 'استرجاع من ملف' }).click();
  await front(/documentsui/i);
  await pause(1500);
  await shot('device-4-pick');
  await tap(/^Iusta Causa .*json$/);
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
  await page.getByRole('button', { name: 'مشاركة' }).click();
  await front(/chooser|resolver/i);
  await pause(1500);
  await shot('device-5-share');
  await sh('input keyevent KEYCODE_BACK');
  await front(new RegExp(PKG));
  await page.getByRole('button', { name: 'تصدير PDF' }).click();
  await front(/printspooler/i);
  await pause(4000);
  await shot('device-6-pdf');
  assert.match(await sh('uiautomator dump /sdcard/ecran.xml >/dev/null 2>&1; cat /sdcard/ecran.xml'), /ISO A4[\s\S]*1\/[1-9]/);
  await sh('input keyevent KEYCODE_BACK');
});
