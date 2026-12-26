/**
 * Construit l'installateur dans `release/`.
 *   npm run package                         installateur local
 *   options d'essai : --version x.y.z  --feed http://127.0.0.1:port  --test (rapide, pilotable)  --out dossier
 * Dans GitHub Actions, le dépôt des versions vient de UPDATE_REPOSITORY, sinon de GITHUB_REPOSITORY.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build as pack, Platform, type Configuration } from 'electron-builder';
import { build } from 'vite';
import { notesOf } from './changelog.ts';

const root = join(import.meta.dirname, '..');
const { values: arg } = parseArgs({ options: { version: { type: 'string' }, feed: { type: 'string' }, test: { type: 'boolean' }, out: { type: 'string' } } });
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string; description: string; devDependencies: Record<string, string> };
const version = arg.version ?? manifest.version;
const notes = arg.test ? 'نسخة تجربة' : notesOf(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version);
const out = resolve(arg.out ?? join(root, 'release'));
const stage = join(root, 'build', arg.test ? `test-${version}` : 'app');
// Un essai ne touche jamais une vraie installation : autre nom, autre clé.
const name = arg.test ? 'Iusta Causa Essai' : 'Iusta Causa';
const installKey = name.replaceAll(' ', '');
const installer = `${stage}.nsh`;

// 1. Programme prêt à lancer, sans sources ni outils de développement.
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, 'rules'), { recursive: true });
await build({ root, logLevel: 'warn', build: { outDir: join(stage, 'dist'), emptyOutDir: true } });
await build({
  root, configFile: false, logLevel: 'warn',
  build: { ssr: join(root, 'electron', 'main.ts'), outDir: join(stage, 'electron'), target: 'node24', minify: false, rolldownOptions: { external: ['electron', 'original-fs'], output: { entryFileNames: 'main.js' } } },
  ssr: { noExternal: true, target: 'node' },
});
cpSync(join(root, 'electron', 'preload.cjs'), join(stage, 'electron', 'preload.cjs'));
cpSync(join(root, 'rules', 'sources.json'), join(stage, 'rules', 'sources.json'));
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: installKey.toLowerCase(), productName: name, version, description: manifest.description, author: 'Iusta Causa', type: 'module', main: 'electron/main.js' }, null, 2));

/** Licences des composants livrés, exigées par leurs auteurs. */
const shipped = ['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource/ibm-plex-sans-arabic', 'electron-updater', 'builder-util-runtime', 'fs-extra', 'js-yaml', 'semver', 'sax', 'debug', 'ms', 'argparse', 'graceful-fs', 'jsonfile', 'universalify', 'lazy-val', 'lodash.escaperegexp', 'lodash.isequal', 'tiny-typed-emitter'];
const licences = shipped.map((name) => {
  const dir = join(root, 'node_modules', name);
  if (!existsSync(dir)) throw new Error(`composant livré introuvable: ${name}`);
  const { version: v, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string };
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  return `${name} ${v} (${license ?? ''})\n\n${file ? readFileSync(join(dir, file), 'utf8') : ''}`;
});
const extra = `${stage}-extra`, made = `${stage}-out`;
mkdirSync(extra, { recursive: true });
writeFileSync(join(extra, 'LICENSES.txt'), licences.join(`\n\n${'-'.repeat(70)}\n\n`));
writeFileSync(join(extra, 'install.json'), JSON.stringify({ installKey }));

// 2. Où chercher les nouvelles versions. Aucun jeton n'est jamais écrit dans l'application.
const repository = process.env['UPDATE_REPOSITORY'] || process.env['GITHUB_REPOSITORY'];
const [owner, repo] = repository?.split('/') ?? [];
const publish: Configuration['publish'] = arg.feed ? { provider: 'generic', url: arg.feed } : owner && repo ? { provider: 'github', owner, repo, releaseType: 'draft' } : null;

// Refaite à chaque essai : electron-builder modifie celle qu'il reçoit.
const config = (): Configuration => ({
  appId: `tn.${installKey.toLowerCase()}.desktop`, productName: name, copyright: 'Iusta Causa',
  directories: { app: stage, output: made, buildResources: join(root, 'packaging') },
  electronVersion: manifest.devDependencies['electron'] as string, electronDist: join(root, 'node_modules', 'electron', 'dist'),
  npmRebuild: false, nodeGypRebuild: false, asar: true, compression: arg.test ? 'store' : 'normal',
  electronLanguages: ['ar', 'fr', 'en-US'],
  files: ['**/*', '!node_modules{,/**/*}'], extraResources: [{ from: join(extra, 'install.json'), to: 'install.json' }], extraFiles: [{ from: join(extra, 'LICENSES.txt'), to: 'LICENSES.txt' }],
  // L'exécutable ne peut pas servir à lancer un autre programme.
  electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: arg.test === true, onlyLoadAppFromAsar: true, enableEmbeddedAsarIntegrityValidation: true },
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: join(root, 'packaging', 'icon.png') },
  nsis: {
    guid: installKey, oneClick: false, perMachine: false, allowElevation: false, allowToChangeInstallationDirectory: true,
    include: installer, installerLanguages: ['ar_SA', 'fr_FR'], deleteAppDataOnUninstall: false,
    artifactName: 'Iusta-Causa-Setup-${version}.${ext}', shortcutName: name, uninstallDisplayName: name,
  },
  releaseInfo: { releaseNotes: notes },
  publish,
  afterPack: ({ appOutDir }) => {
    // La désinstallation n'efface que ce qui figure ici : jamais « data », ni un fichier ajouté par l'utilisateur.
    const lines = readdirSync(appOutDir).map((n) => {
      if (n.toLowerCase() === 'data') throw new Error('nom réservé aux données');
      return statSync(join(appOutDir, n)).isDirectory() ? `  RMDir /r "$INSTDIR\\${n}"` : `  Delete "$INSTDIR\\${n}"`;
    });
    writeFileSync(installer, `\ufeff!macro removeInstalledFiles\n${lines.join('\n')}\n  Delete "$INSTDIR\\uninstallerIcon.ico"\n  Delete "$INSTDIR\\\${UNINSTALL_FILENAME}"\n!macroend\n${readFileSync(join(root, 'packaging', 'installer.nsh'), 'utf8')}`);
  },
});
writeFileSync(installer, '');
const run = (): Promise<string[]> => pack({ targets: Platform.WINDOWS.createTarget(), config: config(), publish: 'never' });
// L'antivirus verrouille parfois l'exécutable tout juste écrit : un second essai suffit.
await run().catch(async (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EBUSY') throw e;
  await new Promise((r) => setTimeout(r, 3000));
  return run();
});
// Seuls les fichiers à distribuer quittent le dossier de construction.
mkdirSync(out, { recursive: true });
for (const f of readdirSync(made).filter((n) => /\.exe(?:\.blockmap)?$/.test(n) || n === 'latest.yml')) {
  cpSync(join(made, f), join(out, f));
  console.log(join(out, f));
}
