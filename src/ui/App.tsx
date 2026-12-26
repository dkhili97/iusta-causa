import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildRow, computedColumns, defaultWorkspace, parseWorkspace, STATUS_ID, type Cell, type Column, type Row, type View, type Workspace } from '../app/database.ts';
import { knownNames, scrub, signalsOf, type Note } from '../app/feedback.ts';
import { back, forget, forward, go, start, type Nav } from '../app/nav.ts';
import { isDraft, newDraft, type Draft } from '../app/questions.ts';
import { sampleDrafts } from '../app/samples.ts';
import { UI } from '../app/strings.ts';
import { TEMPLATES } from '../app/templates.ts';
import { Boundary } from './Boundary.tsx';
import { CalendarPage } from './CalendarPage.tsx';
import { CasePage } from './CasePage.tsx';
import { book, localToday } from './data.ts';
import { DatabasePage, type Quick } from './DatabasePage.tsx';
import { FeedbackPage, SuggestDialog, type NewIdea } from './FeedbackPage.tsx';
import { GuidePage } from './GuidePage.tsx';
import { HomePage } from './HomePage.tsx';
import { Icon } from './icons.tsx';
import { LibraryPage } from './LibraryPage.tsx';
import { withMotion } from './motion.ts';
import { PrefsContext, type Prefs } from './parts.tsx';
import { areaOf, PAGES, TABS, type Page, type Place, type Tab } from './places.ts';
import { BottomBar, Finder, Shortcuts, Sidebar, Toast, TopBar, ToTop, type Crumb, type ToastData } from './Shell.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { UndoContext, type Undo } from './undo.ts';

export type SaveState = 'saved' | 'saving' | 'error';
const SAVE_DELAY = 250;
const COMPUTED = computedColumns(book);
/** Une erreur répétée en boucle ne doit pas écrire le registre en boucle. */
const CRASH_LIMIT = 30;

export function App(): ReactNode {
  const [prefs, setPrefs] = useState<Prefs>({ lang: 'ar', theme: 'light', equivalents: true });
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>(defaultWorkspace);
  const [nav, setNav] = useState<Nav<Place>>(() => start<Place>({ page: 'home' }));
  const [notes, setNotes] = useState<Note[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [helping, setHelping] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [search, setSearch] = useState('');
  const [viewId, setViewId] = useState('v_all');
  const [quick, setQuick] = useState<Quick>(null);
  const [finding, setFinding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const pending = useRef(new Map<string, Draft>());
  const pendingWorkspace = useRef<Workspace | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const today = localToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { page } = nav.now;
  const openId = nav.now.caseId ?? null;
  const tr = useCallback((k: keyof typeof UI): string => UI[k][prefs.lang], [prefs.lang]);
  const say = useCallback((message: string, action?: ToastData['action']) => setToast({ id: Date.now(), message, ...(action ? { action } : {}) }), []);
  const visit = useCallback((to: Place) => { setMenuOpen(false); setNav((n) => go(n, to, window.scrollY)); }, []);
  const goBack = useCallback(() => setNav((n) => back(n, window.scrollY)), []);
  const goForward = useCallback(() => setNav((n) => forward(n, window.scrollY)), []);
  const closeToast = useCallback(() => setToast(null), []);
  // Accolades obligatoires : `scrollTo` renvoie une promesse, que React prendrait pour un nettoyage.
  useLayoutEffect(() => { window.scrollTo(0, nav.now.y ?? 0); }, [nav.now]);
  // Le bouton cliqué a disparu avec l'écran précédent : le clavier repart du nouveau contenu.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    const main = document.querySelector<HTMLElement>('main');
    main?.setAttribute('tabindex', '-1');
    main?.focus({ preventScroll: true });
  }, [nav.now]);

  // Défauts de la fenêtre : notés une fois par message, avec l'écran concerné.
  const seen = useRef(new Set<string>());
  const area = areaOf(nav.now);
  const crash = useCallback((e: unknown) => {
    const x = e instanceof Error ? e : new Error(String(e));
    // Déjà noté par le poste, ou simple avertissement du navigateur.
    if (x.message.includes('Error invoking remote method') || x.message.startsWith('ResizeObserver')) return;
    const key = `${area}:${x.message}`;
    if (seen.current.has(key) || seen.current.size >= CRASH_LIMIT) return;
    seen.current.add(key);
    window.desk.feedback.crash({ name: x.name, message: x.message, stack: x.stack ?? '', area }).then(setNotes, () => undefined);
    say(tr('crashNoted'), { label: tr('details'), run: () => visit({ page: 'feedback' }) });
  }, [area, say, tr, visit]);
  useEffect(() => {
    const onError = (e: ErrorEvent): void => crash(e.error ?? e.message);
    const onReject = (e: PromiseRejectionEvent): void => crash(e.reason);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onReject);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onReject);
    };
  }, [crash]);

  // Le registre peut être complété pendant que la fenêtre est en arrière-plan.
  useEffect(() => {
    const load = (): void => void window.desk.feedback.list().then(setNotes, () => undefined);
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [list, s, w] = await Promise.all([window.desk.list(), window.desk.settings(), window.desk.workspace()]);
        setPrefs({ lang: s['lang'] === 'fr' ? 'fr' : 'ar', theme: s['theme'] === 'dark' ? 'dark' : 'light', equivalents: s['equivalents'] !== 'no' });
        setWorkspace(parseWorkspace(w));
        const good = list.filter(isDraft);
        setDrafts(good);
        // L'écran de démarrage d'Android reste jusqu'au premier affichage complet.
        // Pas de requestAnimationFrame : rien n'est dessiné tant que cet écran est là.
        window.setTimeout(() => window.phone?.ready(), 30);
        if (good.length < list.length) {
          const n = list.length - good.length;
          say(`${UI.unreadable[s['lang'] === 'fr' ? 'fr' : 'ar']} (${n})`);
          void window.desk.feedback.crash({ name: 'UnreadableDraft', message: 'saved draft rejected by isDraft', stack: '', area: 'files' }).then(setNotes, () => undefined);
        }
      } catch {
        window.phone?.ready();
        setLoadFailed(true);
      }
    })();
  }, [say]);

  // Ce que les dossiers révèlent sur l'application, une fois la saisie calmée.
  const lastSync = useRef('');
  useEffect(() => {
    if (!drafts) return;
    const wait = window.setTimeout(() => {
      const signals = signalsOf(drafts, today, book), text = JSON.stringify(signals);
      if (text === lastSync.current) return;
      window.desk.feedback.sync(signals).then((n) => { lastSync.current = text; setNotes(n); }, () => undefined);
    }, 1200);
    return () => window.clearTimeout(wait);
  }, [drafts, today]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = prefs.lang;
    root.dir = prefs.lang === 'ar' ? 'rtl' : 'ltr';
    root.dataset['theme'] = prefs.theme;
    document.title = `${UI.appName[prefs.lang]} | ${UI.appTagline[prefs.lang]}`;
  }, [prefs]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const batch = [...pending.current.values()];
    const config = pendingWorkspace.current;
    if (batch.length === 0 && !config) return;
    pending.current.clear();
    pendingWorkspace.current = null;
    try {
      await Promise.all([...batch.map((d) => window.desk.save(d)), ...(config ? [window.desk.setWorkspace(config)] : [])]);
      if (pending.current.size === 0 && !pendingWorkspace.current) setSaveState('saved');
    } catch {
      // On garde ce qui n'a pas été écrit, sauf si une version plus récente attend déjà.
      for (const d of batch) if (!pending.current.has(d.id)) pending.current.set(d.id, d);
      pendingWorkspace.current ??= config;
      setSaveState('error');
    }
  }, []);

  useEffect(() => {
    const onHide = (): void => void flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flush]);

  const schedule = useCallback(() => {
    setSaveState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush]);

  /** Écrit des dossiers tels quels ; les nouveaux passent en tête. */
  const put = useCallback((list: Draft[]) => {
    const changed = new Map(list.map((d) => [d.id, d]));
    setDrafts((all) => {
      const old = all ?? [];
      const known = new Set(old.map((d) => d.id));
      return [...list.filter((d) => !known.has(d.id)), ...old.map((d) => changed.get(d.id) ?? d)];
    });
    for (const d of list) pending.current.set(d.id, d);
    schedule();
  }, [schedule]);
  const update = useCallback((d: Draft) => put([{ ...d, updatedAt: new Date().toISOString() }]), [put]);

  const changeWorkspace = useCallback((w: Workspace) => {
    setWorkspace(w);
    pendingWorkspace.current = w;
    schedule();
  }, [schedule]);

  const set = (p: Partial<Prefs>): void => {
    setPrefs((old) => ({ ...old, ...p }));
    for (const [k, v] of Object.entries(p)) {
      window.desk.setSetting(k, typeof v === 'boolean' ? (v ? 'yes' : 'no') : v).catch(() => setSaveState('error'));
    }
  };

  const goTo = useCallback((p: Page) => {
    visit({ page: p });
    setQuick(null);
  }, [visit]);
  const latest = useRef<Draft[]>([]);
  latest.current = drafts ?? [];
  const openCase = useCallback((id: string) => {
    const d = latest.current.find((x) => x.id === id);
    visit({ page: 'files', caseId: id, tab: d && Object.keys(d.answers).length > 0 ? 'overview' : 'questions' });
  }, [visit]);
  const undo = useCallback<Undo>((message, caseId, restore) => say(message, { label: tr('undoRemove'), run: () => {
    const d = latest.current.find((x) => x.id === caseId);
    if (d) update(restore(d));
  } }), [say, tr, update]);
  const create = useCallback(() => {
    const d: Draft = { ...newDraft(crypto.randomUUID(), new Date().toISOString()), props: { [STATUS_ID]: 'new' } };
    update(d);
    openCase(d.id);
  }, [update, openCase]);
  /** Parcours guidé (`before`) ou audit (`after`) : le dossier s'ouvre directement sur l'étape. */
  const startPath = useCallback((stage: 'before' | 'after') => {
    const d: Draft = { ...newDraft(crypto.randomUUID(), new Date().toISOString()), answers: { stage }, props: { [STATUS_ID]: 'new' } };
    update(d);
    visit({ page: 'files', caseId: d.id, tab: 'path' });
  }, [update, visit]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (document.querySelector('dialog[open]')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const run = ctrl && e.code === 'KeyK' ? () => setFinding(true)
        : ctrl && e.code === 'KeyN' ? create
          : e.key === 'F1' ? () => setHelping(true)
            : e.altKey && !ctrl && e.key === 'ArrowLeft' ? goBack
              : e.altKey && !ctrl && e.key === 'ArrowRight' ? goForward : null;
      if (!run) return;
      e.preventDefault();
      run();
    };
    // Boutons latéraux de la souris.
    const onMouse = (e: MouseEvent): void => {
      if ((e.button !== 3 && e.button !== 4) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      (e.button === 3 ? goBack : goForward)();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, [create, goBack, goForward]);

  // Sur un petit écran, le menu se referme dès qu'on a choisi.
  useEffect(() => setMenuOpen(false), [nav.now, finding, suggesting]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: globalThis.KeyboardEvent): void => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);
  const canGoBack = nav.past.length > 0;
  useEffect(() => {
    window.phoneBack = () => {
      const box = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1), float = document.querySelector<HTMLElement>('[popover]:popover-open');
      if (box) box.close();
      else if (float) float.hidePopover();
      else if (menuOpen) setMenuOpen(false);
      else if (canGoBack) goBack();
      else return false;
      return true;
    };
    return () => { delete window.phoneBack; };
  }, [menuOpen, canGoBack, goBack]);

  const sendIdea = async (x: NewIdea): Promise<boolean> => {
    try {
      setNotes(await window.desk.feedback.add({ ...x, id: `n-${crypto.randomUUID().slice(0, 8)}`, area, text: scrub(x.text, knownNames(drafts ?? [])) }));
      say(tr('suggestSaved'), page === 'feedback' && !openId ? undefined : { label: tr('details'), run: () => goTo('feedback') });
      return true;
    } catch {
      return false;
    }
  };
  const removeNote = (n: Note): void => {
    window.desk.feedback.remove(n.id).then((list) => {
      setNotes(list);
      say(tr('noteRemoved'), { label: tr('undoRemove'), run: () => void window.desk.feedback.add({ id: n.id, kind: n.kind, priority: n.priority, area: n.area, text: n.text.ar })
        .then(() => window.desk.feedback.update(n.id, { status: n.status })).then(setNotes, () => say(tr('feedbackError'))) });
    }, () => say(tr('feedbackError')));
  };

  const latestWorkspace = useRef(workspace);
  latestWorkspace.current = workspace;
  const undoView = (v: View): void => say(tr('viewRemoved'), { label: tr('undoRemove'), run: () => {
    const w = latestWorkspace.current;
    changeWorkspace({ ...w, views: [...w.views, v] });
    setViewId(v.id);
  } });

  const addSamples = (): void => {
    put(sampleDrafts(prefs.lang, today, new Date().toISOString(), () => crypto.randomUUID()));
    goTo('home');
  };

  const remove = async (id: string): Promise<void> => {
    pending.current.delete(id);
    try {
      await window.desk.remove(id);
      setDrafts((all) => (all ?? []).filter((x) => x.id !== id));
      setNav((n) => forget(n, (p) => p.caseId === id, { page: 'files' }));
    } catch {
      setSaveState('error');
    }
  };

  const setCell = (r: Row, c: Column, x: Cell | undefined): void => {
    const props = { ...r.draft.props };
    if (x === undefined) delete props[c.id];
    else props[c.id] = x;
    update({ ...r.draft, props });
  };
  const dropValues = (id: string): void => {
    const touched = (drafts ?? []).filter((d) => d.props && id in d.props).map((d) => ({ ...d, props: Object.fromEntries(Object.entries(d.props ?? {}).filter(([k]) => k !== id)) }));
    if (touched.length > 0) put(touched);
  };
  const finishTask = (d: Draft, taskId: string): void => {
    const mark = (x: Draft, done: boolean): Draft => ({ ...x, tasks: (x.tasks ?? []).map((k) => (k.id === taskId ? { ...k, done } : k)) });
    withMotion(() => update(mark(d, true)));
    undo(tr('finishedTask'), d.id, (x) => mark(x, false));
  };

  const all = drafts ?? [];
  const columns = useMemo((): Column[] => [...COMPUTED, ...workspace.properties], [workspace.properties]);
  const rows = useMemo(() => (drafts ?? []).map((d) => buildRow(d, workspace.properties, today, book)), [drafts, workspace.properties, today]);
  const recent = useMemo(() => [...(drafts ?? [])].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, 3), [drafts]);
  const open = all.find((d) => d.id === openId);
  const status = workspace.properties.find((p) => p.id === STATUS_ID);
  const tab = nav.now.tab ?? 'overview', doc = nav.now.doc ?? null;
  const onPlace = (x: Tab, d?: string): void => { if (open) visit({ page: 'files', caseId: open.id, tab: x, ...(d ? { doc: d } : {}) }); };
  const template = TEMPLATES.find((x) => x.id === open?.documents?.find((d) => d.id === doc)?.template);
  const crumbs: Crumb[] = open
    ? [{ label: tr('back'), run: () => goTo('files') }, { label: open.title || tr('untitled'), run: () => onPlace('overview') },
      { label: tr((TABS.find((x) => x.id === tab) as (typeof TABS)[number]).key), ...(doc ? { run: () => onPlace(tab) } : {}) },
      ...(template ? [{ label: template.title[prefs.lang] }] : [])]
    : [{ label: tr((PAGES.find((x) => x.id === page) as (typeof PAGES)[number]).key) }];
  const waiting = notes.filter((n) => n.status === 'new' && (n.kind === 'error' || n.priority === 'high')).length;

  return (
    <PrefsContext value={prefs}>
      <UndoContext value={undo}>
      <div className="app">
        {menuOpen && <div className="veil" onClick={() => setMenuOpen(false)} />}
        <Sidebar open={menuOpen} page={page} openId={open?.id ?? null} recent={recent} waiting={waiting} prefs={prefs} onPrefs={set} onPage={goTo} onOpen={openCase} onCreate={create} onFind={() => setFinding(true)} />
        <div className="content">
          <TopBar onBack={nav.past.length > 0 ? goBack : null} onForward={nav.future.length > 0 ? goForward : null} crumbs={crumbs} onSuggest={() => setSuggesting(true)} onHelp={() => setHelping(true)} />
          {loadFailed && <p className="notice bad" role="alert">{UI.loadError[prefs.lang]}</p>}
          {saveState === 'error' && (
            <p className="notice bad" role="alert">{UI.saveError[prefs.lang]} <button type="button" onClick={() => void flush()}>{UI.retry[prefs.lang]}</button></p>
          )}
          <Boundary key={`${page}:${openId ?? ''}:${tab}`} onError={crash} fallback={(retry) => (
            <main className="page"><div className="empty" role="alert"><Icon name="bug" size={40} /><h1>{tr('crashTitle')}</h1><p>{tr('crashText')}</p>
              <div className="actions"><button type="button" className="primary" onClick={retry}>{tr('retry')}</button><button type="button" onClick={() => goTo('home')}>{tr('home')}</button></div></div></main>
          )}>
          {drafts && (open
            ? <CasePage key={open.id} draft={open} properties={workspace.properties} saveState={saveState} tab={tab} doc={doc} onPlace={onPlace} onChange={update} onRemove={() => void remove(open.id)} />
            : page === 'home'
              ? <HomePage rows={rows} status={status} today={today} onOpen={openCase} onTask={finishTask} onSamples={addSamples} onStart={startPath}
                  onStatus={(id) => { goTo('files'); setViewId('v_all'); setQuick(id ? { prop: STATUS_ID, op: 'is', value: id } : { prop: STATUS_ID, op: 'empty', value: '' }); }} />
              : page === 'files'
                ? <DatabasePage rows={rows} columns={columns} workspace={workspace} today={today} viewId={viewId} quick={quick} search={search} onSearch={setSearch} onViewId={setViewId} onQuick={setQuick}
                    onWorkspace={changeWorkspace} onOpen={openCase} onCell={setCell} onDropValues={dropValues} onViewRemoved={undoView} onSamples={addSamples} />
                : page === 'calendar'
                  ? <CalendarPage rows={rows} today={today} month={month} onMonth={setMonth} onOpen={openCase} />
                  : page === 'library'
                    ? <LibraryPage />
                    : page === 'feedback'
                      ? <FeedbackPage notes={notes} onSuggest={() => setSuggesting(true)} onRemove={removeNote}
                          onUpdate={(id, p) => void window.desk.feedback.update(id, p).then(setNotes, () => say(tr('feedbackError')))} />
                    : page === 'settings'
                      ? <SettingsPage onFlush={flush} onSay={say} />
                      : <GuidePage onPage={goTo} onSamples={addSamples} />)}
          </Boundary>
          <ToTop />
        </div>
        <BottomBar page={page} inCase={open !== undefined} waiting={waiting} menuOpen={menuOpen} onPage={goTo} onMenu={() => setMenuOpen((x) => !x)} onStart={startPath} onCreate={create} />
      </div>
      <Finder open={finding} onClose={() => setFinding(false)} drafts={all} onPage={goTo} onOpen={openCase} onCreate={create} onSuggest={() => setSuggesting(true)} onTab={open ? onPlace : null} />
      <SuggestDialog open={suggesting} area={area} onClose={() => setSuggesting(false)} onSend={sendIdea} />
      <Shortcuts open={helping} onClose={() => setHelping(false)} />
      <Toast data={toast} onClose={closeToast} />
      </UndoContext>
    </PrefsContext>
  );
}
