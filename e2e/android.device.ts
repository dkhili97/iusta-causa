/** Essai de l'APK réel sur un téléphone ou un émulateur : npm run package:android -- --test, puis npm run test:android. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const PKG = 'tn.iustacausa.essai', ACTIVITY = `${PKG}/tn.iustacausa.mobile.Main`;
const shots = process.env['SHOTS'];
const adb = (...args: string[]): Buffer => execFileSync(process.env['ADB'] ?? 'adb', args, { maxBuffer: 50_000_000, timeout: 90_000, stdio: ['ignore', 'pipe', 'pipe'] });
const sh = (cmd: string): string => { try { return adb('shell', cmd).toString('utf8').trim(); } catch (e) { return String((e as { stdout?: Buffer }).stdout ?? ''); } };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shot = (name: string): void => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  writeFileSync(join(shots, `${name}.png`), adb('exec-out', 'screencap', '-p'));
};

interface Node { kind: string; text: string; id: string; pkg: string; on: boolean; box: [number, number, number, number] }
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Texte sans les marques de sens de lecture. */
const plain = (s: string): string => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(\w+);/g, (_, n) => ENTITY[n as string] ?? '').replace(/[\u2066-\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');
function screen(): Node[] {
  sh('uiautomator dump /sdcard/ecran.xml');
  return [...sh('cat /sdcard/ecran.xml').matchAll(/<node [^>]*>/g)].map(([n]) => {
    const get = (k: string): string => plain(new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '');
    return { kind: get('class'), text: get('text') || get('content-desc'), id: get('resource-id'), pkg: get('package'), on: get('checked') === 'true' || get('selected') === 'true', box: (get('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number) as Node['box'] };
  });
}
/** Cherche un élément, en faisant défiler l'écran s'il le faut. */
async function find(re: RegExp, scroll = false): Promise<Node> {
  for (let i = 0; i < 14; i++) {
    const n = screen().find((x) => re.test(x.text) || re.test(x.id));
    if (n && n.box[3] > n.box[1] + 10) return n;
    if (scroll) sh('input swipe 540 1500 540 900 300');
    await pause(500);
  }
  shot(`absent-${re.source.replace(/[^\p{L}\d]+/gu, '_')}`);
  assert.fail(`introuvable : ${re}\n${screen().map((x) => x.text).filter(Boolean).join(' | ')}`);
}
async function tap(re: RegExp, scroll = false): Promise<void> {
  const { box: [l, t, r, b] } = await find(re, scroll);
  sh(`input tap ${Math.round((l + r) / 2)} ${Math.round((t + b) / 2)}`);
  await pause(700);
}
/** Attend qu'une fenêtre du système passe devant l'application. */
async function front(re: RegExp): Promise<void> {
  for (let i = 0; i < 30; i++) {
    if (re.test(sh('dumpsys activity activities | grep -E "topResumedActivity|ResumedActivity"'))) { await pause(1200); return; }
    await pause(500);
  }
  shot('premier-plan');
  assert.fail(`${re} : ${sh('dumpsys activity activities | grep ResumedActivity')}`);
}
const crashes = (): string => sh('logcat -b crash -d').split('\n').filter((l) => l.includes(PKG) || l.includes('iustacausa')).join('\n') + sh('logcat -d -s IustaCausa:E AndroidRuntime:E').split('\n').filter((l) => /iustacausa|IustaCausa/.test(l)).join('\n');
/** Une icône plus étroite que haute est coupée au bord. */
const whole = (): void => { for (const x of screen()) { const [l, t, r, b] = x.box; if (x.kind.endsWith('ImageView') && r > l) assert.ok(r - l >= b - t - 3, `icône coupée : ${x.box}`); } };
/** L'arabe se lit de droite à gauche, le français dans l'autre sens. */
async function reads(first: RegExp, last: RegExp, rtl: boolean): Promise<void> {
  const a = (await find(first)).box[0], b = (await find(last)).box[0];
  assert.equal(a > b, rtl, `sens de l'écran : ${a} et ${b}`);
}
async function open(): Promise<void> {
  console.log(/TotalTime: \d+/.exec(sh(`am start -W -n ${ACTIVITY}`))?.[0]);
  await find(/^الرئيسية$/);
}

before(async () => {
  // Les messages d'erreur de l'émulateur lui-même ne doivent pas couvrir l'application.
  sh('settings put global hide_error_dialogs 1');
  sh(`pm uninstall ${PKG}`);
  sh('logcat -b all -c');
  adb('install', '-r', join(import.meta.dirname, '..', 'build', 'android-test', 'essai.apk'));
  await open();
});
after(() => { const c = crashes(); assert.equal(c, '', c); });

test("ouverture : écrans natifs, sans page web ni permission réseau", async () => {
  assert.doesNotMatch(sh(`dumpsys package ${PKG}`), /android\.permission\.INTERNET/);
  assert.doesNotMatch(sh('uiautomator dump /sdcard/ecran.xml; cat /sdcard/ecran.xml'), /WebView/i);
  await find(/^إجراء جديد خطوة بخطوة$/);
  shot('1-accueil');
  whole();
  await reads(/^الرئيسية$/, /^القائمة$/, true);
});

test('un dossier reste après la fermeture complète', async () => {
  await tap(/^إجراء جديد خطوة بخطوة$/);
  await tap(/^نظرة عامة$/);
  // Champ vide : l'invite de saisie tient lieu de texte.
  await tap(/^عنوان الملف، مثل/);
  sh('input text Essai42');
  sh('input keyevent KEYCODE_BACK');
  await find(/^Essai42$/);
  shot('2-dossier');
  whole();
  // Arrêt brutal juste après la mise en arrière-plan : la dernière saisie doit être écrite.
  sh('input keyevent KEYCODE_HOME');
  await pause(1500);
  sh(`am force-stop ${PKG}`);
  await open();
  await tap(/^الملفات$/);
  await tap(/^Essai42$/);
  await find(/^المسار والتدقيق$/);
});

test('chaque onglet du dossier et chaque page s\'affichent', async () => {
  await tap(/^نظرة عامة$/).catch(() => undefined);
  const tabs = [/^المسار والتدقيق$/, /^الأسئلة$/, /^الإجراءات$/, /^القواعد$/, /^التقدير$/, /^الحظوظ$/, /^الوثائق$/, /^القضاء$/];
  for (const [i, re] of tabs.entries()) {
    await tap(re);
    assert.ok((await find(re)).on, `onglet ouvert : ${re}`);
    assert.ok(!screen().some((x) => /توقفت هذه الشاشة/.test(x.text)));
    shot(`3-onglet-${i + 1}`);
  }
  for (const [i, re] of [/^المكتبة القانونية$/, /^الأخطاء والاقتراحات$/, /^دليل الوحدات$/].entries()) { await tap(/^القائمة$/); await tap(re); shot(`4-page-${i + 1}`); }
  await tap(/^الرزنامة$/);
  shot('4-page-4');
});

test('français, mode sombre et rotation, sans perdre le dossier', async () => {
  await tap(/^القائمة$/);
  await tap(/^Français$/);
  await find(/^Accueil$/);
  await tap(/^Mode sombre$/);
  await find(/^Accueil$/);
  shot('5-sombre');
  whole();
  await reads(/^Accueil$/, /^Menu$/, false);
  sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
  await pause(2000);
  await find(/^Accueil$/);
  shot('5-paysage');
  sh('settings put system user_rotation 0');
  await pause(2000);
  await tap(/^Dossiers$/);
  await find(/^Essai42$/);
});

test('enregistrer une copie, puis la relire', async () => {
  await tap(/^Menu$/);
  await tap(/^Copies et mises à jour$/);
  await tap(/^Enregistrer une copie hors de l'application$/);
  await front(/documentsui/i);
  shot('6-enregistrer');
  await tap(/^android:id\/button1$/);
  await front(new RegExp(PKG));
  await tap(/^Restaurer depuis un fichier$/);
  await front(/documentsui/i);
  await tap(/^Iusta Causa .*json$/);
  await front(new RegExp(PKG));
  await find(/Dossiers ?: 1/i);
  shot('6-restaurer');
  sh('input keyevent KEYCODE_BACK');
});

test('rapport : PDF enregistré et fichier Word partagé', async () => {
  await tap(/^Dossiers$/);
  await tap(/^Essai42$/);
  for (const t of [/^Questions$/, /^Procédure$/, /^Règles$/, /^Estimation$/, /^Chances$/, /^Documents$/]) await tap(t);
  await tap(/^Exporter en PDF$/);
  await front(/documentsui/i);
  await tap(/^android:id\/button1$/);
  await front(new RegExp(PKG));
  await pause(1500);
  const pdf = sh('ls /sdcard/Download/*.pdf').split('\n')[0] ?? '';
  assert.match(pdf, /\.pdf$/);
  const bytes = adb('exec-out', `cat '${pdf}'`);
  assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(bytes.length > 8000, `${bytes.length} octets`);
  if (shots) writeFileSync(join(shots, 'rapport.pdf'), bytes);
  await tap(/^Partager$/);
  await front(/chooser|resolver|intentresolver/i);
  shot('7-partager');
  sh('input keyevent KEYCODE_BACK');
  await front(new RegExp(PKG));
});

test('la touche retour revient, puis quitte sans défaut', async () => {
  for (let i = 0; i < 8; i++) { sh('input keyevent KEYCODE_BACK'); await pause(500); }
  assert.doesNotMatch(sh('dumpsys activity activities | grep topResumedActivity'), new RegExp(PKG));
  sh(`am start -W -n ${ACTIVITY}`);
  await find(/^Accueil$/);
});
