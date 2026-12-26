/** Mise à jour par GitHub : on cherche, on montre, et rien n'est téléchargé ni installé sans un clic. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { app } from 'electron';

export type UpdateState =
  /** `off` : pas de dépôt relié. `copy` : dossier copié à la main, à côté d'une installation. */
  | { state: 'off' | 'copy' | 'idle' | 'checking' | 'latest' | 'error' }
  | { state: 'available' | 'ready'; version: string; notes: string }
  | { state: 'downloading'; version: string; notes: string; percent: number };

/** Dossier de l'installation connue de Windows. L'installateur la retirerait si on mettait à jour une copie voisine. */
function installedElsewhere(here: string): boolean {
  try {
    const { installKey } = JSON.parse(readFileSync(join(process.resourcesPath, 'install.json'), 'utf8')) as { installKey: string };
    const out = execFileSync(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'reg.exe'), ['query', `HKCU\\Software\\${installKey}`, '/v', 'InstallLocation'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const dir = /REG_SZ\s+(.+)/.exec(out)?.[1]?.trim();
    return dir !== undefined && resolve(dir).toLowerCase() !== resolve(here).toLowerCase() && existsSync(join(dir, 'resources', 'app.asar'));
  } catch {
    return false;
  }
}

export async function startUpdates(send: (s: UpdateState) => void): Promise<{ get(): UpdateState; check(): Promise<void>; download(): Promise<void>; install(): void }> {
  let now: UpdateState = { state: 'off' };
  const set = (s: UpdateState): void => {
    now = s;
    send(s);
  };
  const none = { get: () => now, check: async () => undefined, download: async () => undefined, install: () => undefined };
  const here = dirname(process.execPath);
  if (!app.isPackaged || !existsSync(join(process.resourcesPath, 'app-update.yml'))) return none;
  if (installedElsewhere(here)) {
    now = { state: 'copy' };
    return none;
  }
  const { NsisUpdater } = (await import('electron-updater')).default;
  const updater = new NsisUpdater();
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.logger = null;
  updater.installDirectory = here;
  now = { state: 'idle' };
  const info = (i: { version: string; releaseNotes?: unknown }): { version: string; notes: string } =>
    ({ version: i.version, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes.replace(/<[^>]+>/g, '').slice(0, 5000) : '' });
  let found = { version: '', notes: '' };
  updater.on('update-available', (i) => { found = info(i); set({ state: 'available', ...found }); });
  updater.on('update-not-available', () => set({ state: 'latest' }));
  updater.on('download-progress', (p) => set({ state: 'downloading', ...found, percent: Math.round(p.percent) }));
  updater.on('update-downloaded', () => set({ state: 'ready', ...found }));
  // Sans connexion, l'application continue normalement.
  updater.on('error', () => set({ state: 'error' }));
  return {
    get: () => now,
    check: async () => {
      if (now.state === 'checking' || now.state === 'downloading' || now.state === 'ready') return;
      set({ state: 'checking' });
      await updater.checkForUpdates().catch(() => undefined);
    },
    download: async () => {
      if (now.state !== 'available') return;
      set({ state: 'downloading', ...found, percent: 0 });
      await updater.downloadUpdate().catch(() => undefined);
    },
    install: () => {
      if (now.state === 'ready') updater.quitAndInstall(true, true);
    },
  };
}
