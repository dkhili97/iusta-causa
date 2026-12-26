/** Essai réel sur ce poste : installer, travailler, mettre à jour, déplacer, désinstaller. Nom et clé distincts d'une vraie installation. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { _electron, type ElectronApplication, type Page } from 'playwright-core';
import { newDraft } from '../src/app/questions.ts';

const root = join(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'inst-'));
const NAME = 'Iusta Causa Essai', EXE = `${NAME}.exe`;
const home = join(work, 'poste', NAME), earlier = join(work, 'ancien');
/** Installateurs déjà construits, pour relancer l'essai sans attendre. */
const builds = process.env['INSTALL_BUILDS'] ?? work;
const PORT = 47811;
const requested: string[] = [];
const server = createServer((req, res) => {
  const name = basename(new URL(req.url ?? '/', 'http://x').pathname);
  requested.push(name);
  const path = join(builds, 'v2', name);
  if (!existsSync(path)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-length': statSync(path).size });
  createReadStream(path).pipe(res);
});
let app: ElectronApplication;
let page: Page;

async function launch(dir: string): Promise<void> {
  const env = { ...process.env, DISMISSAL_EARLIER_DIR: earlier } as Record<string, string>;
  delete env['DISMISSAL_DATA_DIR'];
  app = await _electron.launch({ executablePath: join(dir, EXE), env });
  page = await app.firstWindow();
  page.setDefaultTimeout(8000);
  await page.getByRole('heading', { level: 1 }).waitFor();
}
const settings = async (): Promise<void> => {
  await page.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('button', { name: 'النسخ والتحديث', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'النسخ والتحديث' }).waitFor();
};
const titles = async (): Promise<string[]> => ((await page.evaluate(() => window.desk.list())) as { title: string }[]).map((d) => d.title).sort();
/** Uniquement les processus lancés depuis le dossier d'essai. */
const running = (): number[] => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter "Name='${EXE}'" | Where-Object { $_.ExecutablePath -like '${work}*' } | ForEach-Object { $_.ProcessId })`], { encoding: 'utf8' })) as number[];
const wait = async (ok: () => boolean, what: string, seconds = 90): Promise<void> => {
  for (let i = 0; i < seconds * 2; i++) {
    if (ok()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`attendu: ${what}`);
};
const run = (exe: string, args: string): void => {
  const r = spawnSync(exe, [args], { windowsVerbatimArguments: true, argv0: `"${exe}"` });
  assert.equal(r.status, 0, `${basename(exe)} ${String(r.error ?? r.status)}`);
};

before(async () => {
  const node = promisify(execFile);
  await Promise.all(['1', '2'].filter((v) => !existsSync(join(builds, `v${v}`, `Iusta-Causa-Setup-0.0.${v}.exe`))).map((v) => node(process.execPath, [join(root, 'scripts', 'package.ts'), '--test', '--version', `0.0.${v}`, '--feed', `http://127.0.0.1:${PORT}`, '--out', join(builds, `v${v}`)], { cwd: root, maxBuffer: 1e8 })));
  await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r));
  // Base de la version d'essai, à l'ancien format.
  mkdirSync(earlier);
  const db = new DatabaseSync(join(earlier, 'dossiers.db'));
  db.exec('CREATE TABLE cases (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT; CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT; PRAGMA user_version = 1;');
  const d = { ...newDraft(crypto.randomUUID(), new Date().toISOString()), title: 'ملف من النسخة التجريبية' };
  db.prepare('INSERT INTO cases VALUES (?, ?, ?)').run(d.id, JSON.stringify(d), d.updatedAt);
  db.close();
}, { timeout: 200_000 });
after(async () => {
  await app?.close().catch(() => undefined);
  server.close();
  for (const pid of running()) process.kill(pid);
  await new Promise((r) => setTimeout(r, 1000));
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
});

test('تثبيت في مجلد مختار دون حقوق مدير', () => {
  run(join(builds, 'v1', 'Iusta-Causa-Setup-0.0.1.exe'), `/S /D=${home}`);
  assert.ok(existsSync(join(home, EXE)) && existsSync(join(home, 'LICENSES.txt')));
  assert.ok(!existsSync(join(home, 'data')));
});

test('كل المعطيات داخل المجلد، وملفات النسخة التجريبية تُنسخ إليه', async () => {
  await launch(home);
  await page.getByRole('button', { name: 'ملف جديد' }).click();
  await page.getByLabel('عنوان الملف').fill('ملف قبل التحديث');
  await page.waitForTimeout(600);
  await settings();
  await page.getByRole('button', { name: 'نسخها إلى هنا' }).click();
  await page.waitForFunction(async () => (await window.desk.list()).length === 2);
  assert.deepEqual(await titles(), ['ملف قبل التحديث', 'ملف من النسخة التجريبية']);
  assert.ok(existsSync(join(home, 'data', 'dossiers.db')));
  assert.ok(!existsSync(join(process.env['APPDATA'] ?? '', NAME)) && !existsSync(join(process.env['APPDATA'] ?? '', 'iustacausaessai')), 'لا شيء خارج المجلد');
  writeFileSync(join(home, 'fichier-utilisateur.txt'), 'x');
});

test('التحديث لا يُنزَّل دون نقرة، ثم يُثبَّت دون ضياع', async () => {
  await page.getByRole('heading', { level: 1 }).waitFor();
  await settings();
  await page.getByRole('heading', { name: /نسخة جديدة\s+0\.0\.2/ }).waitFor();
  assert.ok(!requested.some((x) => x.endsWith('.exe')), 'لا تنزيل قبل الموافقة');
  await page.getByRole('button', { name: 'تنزيل', exact: true }).click();
  const install = page.getByRole('button', { name: 'تثبيت الآن' });
  await install.waitFor({ timeout: 60_000 });
  const closed = app.waitForEvent('close', { timeout: 30_000 });
  await install.click();
  await closed;
  const version = (): string => { try { return /"version": "(0\.0\.\d)"/.exec(readFileSync(join(home, 'resources', 'app.asar'), 'latin1'))?.[1] ?? ''; } catch { return ''; } };
  await wait(() => version() === '0.0.2' && running().length > 0, 'التطبيقة الجديدة تُفتح وحدها');
  for (const pid of running()) try { process.kill(pid); } catch { /* déjà fermé avec son parent */ }
  await wait(() => running().length === 0, 'إغلاق');
  await launch(home);
  assert.deepEqual(await titles(), ['ملف قبل التحديث', 'ملف من النسخة التجريبية']);
  assert.equal((await page.evaluate(() => window.desk.data.info())).version, '0.0.2');
  assert.ok(readdirSync(join(home, 'data', 'backups')).some((x) => x.startsWith('update-')));
  assert.ok(existsSync(join(home, 'fichier-utilisateur.txt')));
  await page.evaluate(() => window.desk.updates.check());
  await page.waitForFunction(async () => (await window.desk.updates.get()).state === 'latest');
  await app.close();
});

test('المجلد المنسوخ يعمل في مكان آخر بملفاته', async () => {
  const usb = join(work, 'usb', NAME);
  cpSync(home, usb, { recursive: true });
  await launch(usb);
  assert.equal((await titles()).length, 2);
  assert.equal((await page.evaluate(() => window.desk.data.info())).dir, join(usb, 'data'));
  assert.equal((await page.evaluate(() => window.desk.updates.get())).state, 'copy');
  await app.close();
});

test('إزالة البرنامج تُبقي الملفات والنسخ', async () => {
  const un = readdirSync(home).find((x) => /^Uninstall .*\.exe$/.test(x));
  assert.ok(un);
  run(join(home, un), `/S _?=${home}`);
  await wait(() => !existsSync(join(home, EXE)), 'حذف البرنامج', 30);
  assert.deepEqual(readdirSync(home).filter((x) => !/^Uninstall/.test(x)).sort(), ['data', 'fichier-utilisateur.txt']);
  const db = new DatabaseSync(join(home, 'data', 'dossiers.db'), { readOnly: true });
  assert.equal((db.prepare('SELECT count(*) AS n FROM cases').get() as { n: number }).n, 2);
  db.close();
});
