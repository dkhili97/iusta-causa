/**
 * Construit l'APK dans `release/`, avec les seuls outils du SDK Android : ni Gradle, ni dépendance.
 *   npm run package:android               APK signé avec la clé de publication
 *   options : --test (autre nom, clé jetable, inspectable)  --new-key (crée la clé de publication)  --out dossier
 * La clé est hors du projet (ANDROID_KEY_DIR, sinon ~/.iusta-causa). Perdue, les téléphones refusent les mises à jour.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'vite';

const root = join(import.meta.dirname, '..');
const { values: arg } = parseArgs({ options: { test: { type: 'boolean' }, 'new-key': { type: 'boolean' }, out: { type: 'string' } } });
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
const exe = process.platform === 'win32' ? '.exe' : '';
const run = (cmd: string, args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 50_000_000, windowsHide: true });

const sdk = process.env['ANDROID_HOME'] ?? process.env['ANDROID_SDK_ROOT'] ?? join(process.env['LOCALAPPDATA'] ?? '', 'Android', 'Sdk');
const newest = (dir: string, ok: (n: string) => boolean): string => {
  const n = existsSync(join(sdk, dir)) ? readdirSync(join(sdk, dir)).filter(ok).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1) : undefined;
  if (!n) throw new Error(`SDK Android incomplet: ${dir} (${sdk})`);
  return join(sdk, dir, n);
};
const tools = newest('build-tools', (n) => /^\d+\.\d+\.\d+$/.test(n));
const platform = join(newest('platforms', (n) => /^android-3[56]$/.test(n)), 'android.jar');
const jdk = (name: string): string => (process.env['JAVA_HOME'] ? join(process.env['JAVA_HOME'], 'bin', name + exe) : name);

// 1. Clé
const keys = resolve(process.env['ANDROID_KEY_DIR'] ?? join(homedir(), '.iusta-causa'));
const stage = join(root, 'build', arg.test ? 'android-test' : 'android');
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'classes'), { recursive: true });
const store = join(arg.test ? stage : keys, 'android.p12'), passFile = join(arg.test ? stage : keys, 'android.pass');
if (!existsSync(store)) {
  if (!arg.test && !arg['new-key']) throw new Error(`clé de publication absente: ${store}\nUne nouvelle clé (--new-key) empêche de mettre à jour les APK déjà installés.`);
  mkdirSync(arg.test ? stage : keys, { recursive: true });
  writeFileSync(passFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  run(jdk('keytool'), ['-genkeypair', '-keystore', store, '-storetype', 'PKCS12', '-storepass:file', passFile, '-alias', 'app', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '12000', '-dname', 'CN=Iusta Causa']);
}

// 2. Écrans, les mêmes que sous Windows
const assets = join(stage, 'assets');
await build({ root, logLevel: 'warn', build: { outDir: join(assets, 'www'), emptyOutDir: true, target: 'chrome120' } });
// Adresses écrites comme le navigateur les écrit, pour que l'enveloppe les compare telles quelles.
const links = JSON.parse(readFileSync(join(root, 'rules', 'sources.json'), 'utf8')) as Record<string, { url: string }>;
writeFileSync(join(assets, 'sources.json'), JSON.stringify(Object.fromEntries(Object.entries(links).map(([k, x]) => [k, { url: new URL(x.url).href }]))));
const repository = process.env['UPDATE_REPOSITORY'] || process.env['GITHUB_REPOSITORY'] || /github\.com[/:]([^/]+\/[^/\s]+?)(?:\.git)?\s*$/.exec(run('git', ['-C', root, 'remote', 'get-url', 'origin']))?.[1];
if (!repository) throw new Error('dépôt GitHub inconnu');
writeFileSync(join(assets, 'app.json'), JSON.stringify({ version, releases: `https://github.com/${repository}/releases/latest` }));

// 3. Ressources et programme
const src = join(root, 'packaging', 'android'), res = join(stage, 'res');
cpSync(join(src, 'res'), res, { recursive: true });
mkdirSync(join(res, 'drawable-nodpi'), { recursive: true });
copyFileSync(join(root, 'packaging', 'icon.png'), join(res, 'drawable-nodpi', 'logo.png'));
if (arg.test) writeFileSync(join(res, 'values', 'values.xml'), readFileSync(join(res, 'values', 'values.xml'), 'utf8').replace('>Iusta Causa<', '>Iusta Causa Essai<'));
// Deux applications installées côte à côte ne peuvent pas partager la même adresse.
const manifest = join(stage, 'AndroidManifest.xml');
writeFileSync(manifest, readFileSync(join(src, 'AndroidManifest.xml'), 'utf8').replace('tn.iustacausa.mobile.partage', arg.test ? 'tn.iustacausa.essai.partage' : 'tn.iustacausa.mobile.partage'));
const aapt2 = join(tools, `aapt2${exe}`), raw = join(stage, 'raw.apk');
run(aapt2, ['compile', '--dir', res, '-o', join(stage, 'res.zip')]);
run(aapt2, ['link', '-I', platform, '--manifest', manifest, '-A', assets, '-o', raw, '--min-sdk-version', '26', '--target-sdk-version', '35',
  '--version-code', String(major * 10_000 + minor * 100 + patch), '--version-name', version, '-0', 'woff2', ...(arg.test ? ['--rename-manifest-package', 'tn.iustacausa.essai', '--debug-mode'] : []), join(stage, 'res.zip')]);
const java = join(src, 'java', 'tn', 'iustacausa', 'mobile');
run(jdk('javac'), ['--release', '17', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', platform, '-d', join(stage, 'classes'), ...readdirSync(java).map((f) => join(java, f))]);
const classes = readdirSync(join(stage, 'classes'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.class')).map((f) => join(stage, 'classes', f));
run(jdk('java'), ['-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '26', '--lib', platform, '--output', stage, ...classes]);
execFileSync(join(tools, `aapt${exe}`), ['add', 'raw.apk', 'classes.dex'], { cwd: stage, stdio: ['ignore', 'ignore', 'inherit'] });

// 4. Alignement, signature, contrôle
const out = resolve(arg.out ?? (arg.test ? stage : join(root, 'release'))), made = join(stage, 'signed.apk');
run(join(tools, `zipalign${exe}`), ['-f', '-P', '16', '4', raw, join(stage, 'aligned.apk')]);
const signer = ['-jar', join(tools, 'lib', 'apksigner.jar')];
run(jdk('java'), [...signer, 'sign', '--ks', store, '--ks-pass', `file:${passFile}`, '--ks-key-alias', 'app', '--out', made, join(stage, 'aligned.apk')]);
const check = run(jdk('java'), [...signer, 'verify', '--print-certs', made]);
mkdirSync(out, { recursive: true });
const target = join(out, arg.test ? 'essai.apk' : `Iusta-Causa-${version}.apk`);
renameSync(made, target);
console.log(`${target}\n${/SHA-256 digest: .+/.exec(check)?.[0] ?? ''}`);
