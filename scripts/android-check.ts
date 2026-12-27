/**
 * Contrôle la version Android sur ce poste, sans téléphone : mêmes réponses que Windows, stockage, Android 8, et tous les écrans.
 *   npm run check:android            contrôle complet en plusieurs parts (~2 min)
 *   npm run check:android -- --shots dessine seulement les écrans dans build/android-check/shots
 * Il faut le SDK Android et un JDK 25. L'essai sur un vrai Android reste `npm run test:android`.
 */
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { delimiter, join } from 'node:path';
import { UI } from '../src/app/strings.ts';
import { writeResources } from '../android/resources.ts';

const root = join(import.meta.dirname, '..'), android = join(root, 'android'), out = join(root, 'build', 'android-check');
const sdk = process.env['ANDROID_HOME'] ?? join(process.env['LOCALAPPDATA'] ?? '', 'Android', 'Sdk');
const platform = join(sdk, 'platforms', 'android-36'), exe = process.platform === 'win32' ? '.exe' : '';
const tools = join(sdk, 'build-tools', readdirSync(join(sdk, 'build-tools')).filter((n) => /^[\d.]+$/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1) ?? '');
const at = (...p: string[]): string => join(out, ...p);
for (const d of ['core', 'app', 'mock', 'fake', 'screens', 'gen', 'assets', 'res/drawable-nodpi', 'shots', 'parity']) mkdirSync(at(d), { recursive: true });
const files = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.java')).map((f) => join(dir, f));
const run = (cmd: string, args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 50_000_000 });
const javac = (to: string, cp: string[], sources: string[], ...more: string[]): void => { run('javac', [...more, '-Xlint:-options', '-nowarn', '-encoding', 'UTF-8', ...(cp.length ? ['-cp', cp.join(delimiter)] : []), '-d', at(to), ...sources]); };
let failed = false;
const start = (name: string, cmd: string, args: string[]): Promise<void> => new Promise((done) => {
  const p = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '';
  p.stdout.on('data', (b: Buffer) => { text += b.toString('utf8'); });
  p.stderr.on('data', (b: Buffer) => { text += b.toString('utf8'); });
  p.on('close', (code) => { if (code !== 0) failed = true; console.log(`${code === 0 ? 'ok   ' : 'ÉCHEC'} ${name}\n      ${text.trim().split('\n').slice(-24).join('\n      ')}`); done(); });
});
const java = (cp: string[], ...args: string[]): string[] => ['-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-Djava.awt.headless=true', '-Xmx700m', '-cp', cp.join(delimiter), ...args];

// 1. Compilation. Le moteur se compile sans Android : il n'en dépend pas.
const core = files(join(android, 'core')), app = files(join(android, 'app'));
javac('core', [], [...core, join(android, 'check', 'Parity.java')], '--release', '17');
javac('screens', [at('core')], [join(android, 'check', 'StoreTest.java')], '--release', '17');
cpSync(join(android, 'res'), at('res'), { recursive: true });
copyFileSync(join(root, 'packaging', 'icon.png'), at('res/drawable-nodpi/logo.png'));
writeResources(at('res'), at('assets'));
run(join(tools, `aapt2${exe}`), ['compile', '--dir', at('res'), '-o', at('res.zip')]);
run(join(tools, `aapt2${exe}`), ['link', '-I', join(platform, 'android.jar'), '--manifest', join(android, 'AndroidManifest.xml'), '--java', at('gen'), '-o', at('raw.apk'), '--min-sdk-version', '26', '--target-sdk-version', '35', at('res.zip')]);
javac('app', [join(platform, 'android.jar')], [...core, ...app, ...files(at('gen'))], '--release', '17');
if (!existsSync(at('mock', 'android.jar'))) run('java', [join(android, 'check', 'screens', 'Mock.java'), join(platform, 'android.jar'), at('mock', 'android.jar')]);
javac('fake', [at('mock', 'android.jar')], files(join(android, 'check', 'screens', 'fake')));
javac('screens', [at('fake'), at('mock', 'android.jar'), at('app')], [join(android, 'check', 'screens', 'Screens.java')]);

// 2. Tout texte demandé par un écran existe dans les deux langues.
const absent = app.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bt\("([A-Za-z0-9]+)"\)/g)].map((m) => m[1] as string)).filter((k) => !(k in UI));
if (absent.length) { failed = true; console.log(`ÉCHEC textes absents : ${absent.join(', ')}`); }

// 3. Dossiers fictifs et réponses de la version Windows.
run('node', [join(android, 'check', 'cases.ts'), at('parity'), '3000', '900']);
copyFileSync(at('parity', 'data.json'), at('assets', 'data.json'));
writeFileSync(at('assets', 'app.json'), JSON.stringify({ version: '0.0.0', releases: 'https://example.org' }));
const cases = at('parity', 'cases.jsonl'), look = [at('fake'), at('mock', 'android.jar'), at('app'), at('screens')];
const screen = (lang: string, theme: string, mode: string, props: string[], ...more: string[]): Promise<void> => start(`écrans ${lang} ${theme} ${props.join(' ')}`, 'java', [...props, `-Dassets=${at('assets')}`, `-Dres=${at('res')}`, ...java(look, 'tn.iustacausa.mobile.Screens', lang, theme, mode, at('shots'), cases, ...more)]);
const only = process.argv.includes('--shots');
const jobs: (() => Promise<void>)[] = [
  () => screen('ar', 'light', 'shots', []), () => screen('fr', 'dark', 'shots', []),
  () => screen('ar', 'light', 'shots', ['-Dsdk=26']), () => screen('fr', 'light', 'shots', ['-Dwidth=945', '-Dheight=1680', '-Dfont=1.3']), () => screen('ar', 'dark', 'shots', ['-Dwidth=945', '-Dheight=1680']),
];
if (!only) {
  jobs.unshift(() => start('mêmes réponses que Windows', 'java', java([at('core')], 'Parity', at('parity', 'data.json'), cases)), () => start('stockage', 'java', java([at('core'), at('screens')], 'StoreTest', cases)),
    () => start('Android 8', 'java', ['-Dstdout.encoding=UTF-8', join(android, 'check', 'Api.java'), join(platform, 'data', 'api-versions.xml'), at('app')]));
  const parts = 8;
  for (let i = 0; i < parts; i++) for (const lang of ['ar', 'fr']) jobs.push(() => screen(lang, i % 2 ? 'dark' : 'light', 'taps', [`-Dshard=${i}/${parts}`, ...(i % 4 > 1 ? ['-Dwidth=945', '-Dheight=1680'] : [])], '6', String(20 + i * 6)));
}
// Une part par cœur disponible, en laissant de la place au reste du poste.
await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() >> 1)) }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
console.log(failed ? 'Version Android : des défauts restent.' : 'Version Android : tous les contrôles passent.');
process.exitCode = failed ? 1 : 0;
