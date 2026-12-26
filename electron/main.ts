import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, screen, session, shell, type IpcMainInvokeEvent } from 'electron';
import { isDoc, stamp, toHtml, escapeXml, type Doc } from '../src/app/document.ts';
import { toDocx } from '../src/app/docx.ts';
import { addCrash, addIdea, NOTE_STATUSES, PRIORITIES, syncSignals, type Crash, type Note, type NoteKind, type NoteStatus, type Priority, type Signal } from '../src/app/feedback.ts';
import { writeExchange } from '../src/app/exchange.ts';
import { Backups, checkBackup } from './backup.ts';
import { FeedbackFile } from './feedback.ts';
import { startUpdates, type UpdateState } from './updates.ts';
import { Store } from './store.ts';

const ROOT = join(import.meta.dirname, '..');
const PAGE = join(ROOT, 'dist', 'index.html');
const PAGE_URL = pathToFileURL(PAGE).href;

// Version installée : tout tient dans son dossier, qui peut être copié ou déplacé. Dossier distinct pour les essais automatiques.
// Ne pas demander `userData` dans la version installée : Electron créerait un dossier dans AppData.
const dataDir = process.env['DISMISSAL_DATA_DIR'] ?? (app.isPackaged ? join(dirname(process.execPath), 'data') : app.getPath('userData'));
/** Dossiers saisis avec la version d'essai, avant l'installateur. */
const earlierDb = join(process.env['DISMISSAL_EARLIER_DIR'] ?? join(app.getPath('appData'), 'dismissal-control'), 'dossiers.db');
app.setPath('userData', dataDir);

/** Seules les sources citées par les règles peuvent s'ouvrir dans le navigateur. */
const sources = JSON.parse(readFileSync(join(ROOT, 'rules', 'sources.json'), 'utf8')) as Record<string, { url: string }>;
const allowedLinks = new Set(Object.values(sources).map((s) => new URL(s.url).href));

const localDay = (): string => new Date().toLocaleDateString('en-CA');

// Depuis le dossier du projet, le registre est écrit là où le développement le lit.
const feedback = new FeedbackFile(join(process.env['DISMISSAL_DATA_DIR'] || app.isPackaged ? dataDir : ROOT, 'feedback'));
const isKey = <T extends string>(list: readonly T[], x: unknown): x is T => list.includes(x as T);

/** Note un défaut survenu sur le poste, sans jamais en provoquer un autre. */
function report(e: unknown, area: string): void {
  const x = e instanceof Error ? e : new Error(String(e));
  try {
    feedback.change((n) => addCrash(n, { name: x.name, message: x.message, stack: x.stack ?? '', area }, localDay(), app.getVersion()));
  } catch {
    // Disque plein ou dossier protégé : l'erreur d'origine reste celle qui compte.
  }
}
process.on('uncaughtException', (e) => {
  report(e, 'poste');
  dialog.showErrorBox('خلل في التطبيقة | Défaut de l\'application', e.message);
});
process.on('unhandledRejection', (e) => report(e, 'poste'));

function noteUpdate(id: unknown, p: unknown): Note[] {
  const { status, priority } = (p ?? {}) as { status?: unknown; priority?: unknown };
  if ((status !== undefined && !isKey<NoteStatus>(NOTE_STATUSES, status)) || (priority !== undefined && !isKey<Priority>(PRIORITIES, priority))) throw new TypeError('valeur invalide');
  return feedback.change((notes) => notes.map((n) => (n.id === id ? { ...n, ...(status ? { status } : {}), ...(priority ? { priority } : {}) } : n)));
}
function noteAdd(x: unknown): Note[] {
  const { id, kind, priority, area, text } = (x ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !/^n-[\w-]{1,60}$/.test(id) || typeof area !== 'string' || typeof text !== 'string') throw new TypeError('suggestion invalide');
  return feedback.change((n) => addIdea(n.filter((y) => y.id !== id), { id, kind: kind as NoteKind, priority: priority as Priority, area, text }, localDay(), app.getVersion()));
}
function noteCrash(x: unknown): Note[] {
  const c = (x ?? {}) as Record<keyof Crash, unknown>;
  const text = (v: unknown): string => String(v ?? '').slice(0, 5000);
  return feedback.change((n) => addCrash(n, { name: text(c.name), message: text(c.message), stack: text(c.stack), area: text(c.area) }, localDay(), app.getVersion()));
}
function noteSync(x: unknown): Note[] {
  const ok = Array.isArray(x) && x.length <= 300 && x.every((s: Partial<Signal> | null) => typeof s?.key === 'string' && s.key.length <= 100 && typeof s.text?.ar === 'string' && typeof s.text.fr === 'string' && Number.isSafeInteger(s.count) && isKey(PRIORITIES, s.priority) && isKey(['gap', 'unknown', 'rule', 'override', 'verdict'], s.kind) && typeof s.area === 'string');
  if (!ok) throw new TypeError('constats invalides');
  return feedback.change((n) => syncSignals(n, x as Signal[], localDay(), app.getVersion()));
}

const backups = new Backups(dataDir);

async function exportBackup(store: Store, phone: boolean): Promise<string | null> {
  const [win] = BrowserWindow.getAllWindows();
  const options = { defaultPath: join(app.getPath('documents'), `Iusta Causa ${localDay()}.${phone ? 'json' : 'db'}`), filters: [{ name: 'Iusta Causa', extensions: [phone ? 'json' : 'db'] }] };
  const { canceled, filePath } = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  if (canceled || !filePath) return null;
  if (phone) writeFileSync(filePath, writeExchange(store.dump(), new Date().toISOString()));
  else copyFileSync(backups.make(store, 'manual'), filePath);
  checkBackup(filePath);
  return basename(filePath);
}

/** Choisit un fichier et le contrôle ; la restauration n'a lieu qu'après confirmation dans la fenêtre. */
async function pickBackup(): Promise<{ name: string; cases: number } | null> {
  const [win] = BrowserWindow.getAllWindows();
  const options = { properties: ['openFile' as const], filters: [{ name: 'Iusta Causa', extensions: ['db', 'json'] }] };
  const { canceled, filePaths } = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const [path] = filePaths;
  if (canceled || !path) return null;
  const cases = checkBackup(path);
  picked = path;
  return { name: basename(path), cases };
}
let picked: string | null = null;

function earlierCases(store: Store): number {
  if (!app.isPackaged && !process.env['DISMISSAL_EARLIER_DIR']) return 0;
  if (store.settings()['legacy'] === 'done' || !existsSync(earlierDb)) return 0;
  try {
    return checkBackup(earlierDb);
  } catch {
    return 0;
  }
}

function handle(channel: string, fn: (...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (event.senderFrame?.url.split('#')[0] !== PAGE_URL) throw new Error('origine refusée');
    try {
      return await fn(...args);
    } catch (e) {
      report(e, `poste/${channel}`);
      throw e;
    }
  });
}

/** Mise en page par une fenêtre invisible, sans script, sans pont et sans réseau. */
async function toPdf(doc: Doc): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false, partition: 'print' } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(toHtml(doc))}`);
    const footer = `<div dir="${doc.lang === 'ar' ? 'rtl' : 'ltr'}" style="width:100%;text-align:center;font:8pt Arial;color:#666">${escapeXml(stamp(doc))} - <span class="pageNumber"></span>/<span class="totalPages"></span></div>`;
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer, margins: { top: 0.75, bottom: 0.8, left: 0.85, right: 0.85 } });
  } finally {
    win.destroy();
  }
}

async function exportDoc(doc: unknown, format: unknown): Promise<string | null> {
  if (!isDoc(doc) || (format !== 'docx' && format !== 'pdf')) throw new TypeError('document invalide');
  // Un document porte toujours sa vraie date de création.
  if (doc.createdOn !== localDay()) throw new RangeError('date de création refusée');
  const name = `${doc.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80)} ${doc.createdOn}${doc.draft ? (doc.lang === 'ar' ? ' مسودة' : ' brouillon') : ''}.${format}`;
  const [parent] = BrowserWindow.getAllWindows();
  const options = { defaultPath: join(app.getPath('documents'), name), filters: [{ name: format === 'pdf' ? 'PDF' : 'Word', extensions: [format] }] };
  const { canceled, filePath } = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (canceled || !filePath) return null;
  writeFileSync(filePath, format === 'pdf' ? await toPdf(doc) : toDocx(doc));
  return basename(filePath);
}

/** Taille et place de la dernière fois, si l'écran existe toujours. */
function lastBounds(store: Store): { width: number; height: number; x?: number; y?: number; max: boolean } {
  const [x = NaN, y = NaN, width = NaN, height = NaN, max = 0] = (store.settings()['bounds'] ?? '').split(',').map(Number);
  const b = { x, y, width, height };
  if (![x, y, width, height].every(Number.isSafeInteger) || width < 900 || height < 600) return { width: 1360, height: 860, max: false };
  const area = screen.getDisplayMatching(b).workArea;
  const visible = x < area.x + area.width - 100 && x + width > area.x + 100 && y >= area.y - 10 && y < area.y + area.height - 100;
  return visible ? { ...b, max: max === 1 } : { width, height, max: max === 1 };
}

/** Clic droit : couper, copier, coller, absents d'Electron par défaut. */
function contextMenu(win: BrowserWindow, store: Store): void {
  win.webContents.on('context-menu', (_e, p) => {
    const ar = store.settings()['lang'] !== 'fr';
    const text = p.selectionText.trim() !== '';
    const items = [
      ...(p.isEditable ? [{ role: 'undo' as const, label: ar ? 'تراجع' : 'Annuler' }, { role: 'cut' as const, label: ar ? 'قص' : 'Couper', enabled: text }] : []),
      ...(text || p.isEditable ? [{ role: 'copy' as const, label: ar ? 'نسخ' : 'Copier', enabled: text }] : []),
      ...(p.isEditable ? [{ role: 'paste' as const, label: ar ? 'لصق' : 'Coller' }, { role: 'selectAll' as const, label: ar ? 'تحديد الكل' : 'Tout sélectionner' }] : []),
    ];
    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

/** Ctrl + / - / 0. Le menu d'Electron, qui les portait, est retiré. */
function zoomKeys(win: BrowserWindow): void {
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown' || !(k.control || k.meta) || k.alt) return;
    const step = k.key === '+' || k.key === '=' ? 0.5 : k.key === '-' ? -0.5 : k.code === 'Digit0' || k.code === 'Numpad0' ? 0 : null;
    if (step === null) return;
    e.preventDefault();
    win.webContents.setZoomLevel(step === 0 ? 0 : Math.max(-2, Math.min(3, win.webContents.getZoomLevel() + step)));
  });
}

function openWindow(store: Store): void {
  const { max, ...bounds } = lastBounds(store);
  const win = new BrowserWindow({
    ...bounds, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#f4f6f8',
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (allowedLinks.has(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // Seule la page de l'application peut se recharger elle-même.
  win.webContents.on('will-navigate', (e) => {
    if (e.url.split('#')[0] !== PAGE_URL) e.preventDefault();
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return;
    report(new Error(`fenêtre interrompue: ${d.reason}`), 'poste');
    if (!win.isDestroyed()) win.webContents.reload();
  });
  contextMenu(win, store);
  zoomKeys(win);
  win.on('close', () => {
    const b = win.getNormalBounds();
    store.setSetting('bounds', [b.x, b.y, b.width, b.height, win.isMaximized() ? 1 : 0].join(','));
  });
  win.once('ready-to-show', () => (max ? win.maximize() : win.show()));
  void win.loadFile(PAGE);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  void app.whenReady().then(async () => {
    let store: Store;
    try {
      mkdirSync(dataDir, { recursive: true });
      store = new Store(join(dataDir, 'dossiers.db'), (x) => void backups.make(x, 'update'));
    } catch (e) {
      report(e, 'poste');
      dialog.showErrorBox('تعذر فتح الملفات | Ouverture impossible', `${e instanceof Error ? e.message : String(e)}\n\n${dataDir}`);
      app.quit();
      return;
    }
    // Un disque plein ne doit pas empêcher de travailler, mais l'échec est noté.
    try {
      backups.daily(store);
    } catch (e) {
      report(e, 'settings');
    }
    const updates = await startUpdates((s: UpdateState) => {
      for (const w of BrowserWindow.getAllWindows()) w.webContents.send('updates:state', s);
    });
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
    handle('cases:list', () => store.list());
    handle('cases:save', (d) => store.save(d));
    handle('cases:remove', (id) => store.remove(id));
    handle('workspace:get', () => store.workspace());
    handle('workspace:set', (w) => store.setWorkspace(w));
    handle('doc:export', exportDoc);
    handle('feedback:list', () => feedback.read());
    handle('feedback:add', noteAdd);
    handle('feedback:update', noteUpdate);
    handle('feedback:remove', (id) => feedback.change((n) => n.filter((x) => x.id !== id)));
    handle('feedback:sync', noteSync);
    handle('feedback:crash', noteCrash);
    handle('feedback:path', () => feedback.path);
    handle('feedback:show', () => shell.showItemInFolder(feedback.path));
    handle('cases:history', (id) => store.history(id));
    handle('backup:list', () => backups.list());
    handle('backup:make', () => { backups.make(store, 'manual'); return backups.list(); });
    handle('backup:export', (phone) => exportBackup(store, phone === true));
    handle('backup:pick', pickBackup);
    handle('backup:restore', (name) => {
      if (name !== null) backups.restore(store, backups.path(name));
      else if (picked) backups.restore(store, picked);
      else throw new TypeError('aucune copie choisie');
      picked = null;
    });
    handle('data:info', () => ({ dir: dataDir, version: app.getVersion(), portable: app.isPackaged, earlier: earlierCases(store) }));
    handle('data:show', () => shell.openPath(dataDir));
    handle('data:earlier', () => {
      checkBackup(earlierDb);
      if (store.count() > 0) backups.make(store, 'restore');
      store.readFrom(earlierDb, 'merge');
      store.setSetting('legacy', 'done');
    });
    handle('updates:get', () => updates.get());
    handle('updates:check', () => updates.check());
    handle('updates:download', () => updates.download());
    handle('updates:install', () => {
      if (updates.get().state !== 'ready') return;
      // Pas de copie vérifiée, pas de mise à jour.
      if (store.count() > 0) backups.make(store, 'update');
      updates.install();
    });
    handle('settings:get', () => store.settings());
    handle('settings:set', (k, v) => store.setSetting(k, v));
    app.on('will-quit', () => store.close());
    openWindow(store);
    if (store.settings()['autocheck'] !== 'no') void updates.check();
  });
  app.on('window-all-closed', () => app.quit());
}
