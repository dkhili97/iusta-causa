import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { Draft } from '../app/questions.ts';
import type { UiKey } from '../app/strings.ts';
import { PAGES, TABS, type Page, type Tab } from './places.ts';
import { Icon, type IconName } from './icons.tsx';
import { Menu, useText, type Prefs } from './parts.tsx';

export function Sidebar({ page, openId, recent, prefs, onPrefs, onPage, onOpen, onCreate, onFind, waiting, open }: {
  /** Menu déplié sur un petit écran. */
  open: boolean;
  page: Page; openId: string | null; recent: Draft[]; waiting: number; prefs: Prefs; onPrefs: (p: Partial<Prefs>) => void;
  onPage: (p: Page) => void; onOpen: (id: string) => void; onCreate: () => void; onFind: () => void;
}): ReactNode {
  const { t } = useText();
  const other = prefs.lang === 'ar' ? 'fr' : 'ar';
  const dark = prefs.theme === 'dark';
  return (
    <header id="menu" className={open ? 'sidebar open' : 'sidebar'}>
      <div className="brand">
        <span className="logo"><Icon name="brand" size={24} /></span>
        <span className="wide"><strong lang="la">{t('appName')}</strong><small>{t('appTagline')}</small></span>
      </div>
      <button type="button" className="primary create" title={t('newFile')} onClick={onCreate}><Icon name="plus" /><span className="wide">{t('newFile')}</span></button>
      <button type="button" className="find" title={t('find')} onClick={onFind}><Icon name="search" /><span className="wide">{t('find')}</span><kbd className="wide" dir="ltr">Ctrl K</kbd></button>
      <nav aria-label={t('menu')}>
        {PAGES.map((p) => (
          <button key={p.id} type="button" title={t(p.key)} aria-label={t(p.key)} aria-current={!openId && page === p.id ? 'page' : undefined} onClick={() => onPage(p.id)}>
            <Icon name={p.icon} /><span className="wide">{t(p.key)}</span>{p.id === 'feedback' && waiting > 0 && <span className="badge num" aria-hidden="true">{waiting}</span>}
          </button>
        ))}
      </nav>
      {recent.length > 0 && (
        <section className="recent wide" aria-label={t('recent')}>
          <h2>{t('recent')}</h2>
          {recent.map((d) => <button key={d.id} type="button" dir="auto" title={d.title || t('untitled')} aria-current={openId === d.id ? 'page' : undefined} onClick={() => onOpen(d.id)}>{d.title || t('untitled')}</button>)}
        </section>
      )}
      <div className="side-foot">
        <button type="button" lang={other} title={t('langSwitch')} onClick={() => onPrefs({ lang: other })}><Icon name="language" /><span className="wide">{t('langSwitch')}</span></button>
        <button type="button" title={t('theme')} aria-pressed={dark} onClick={() => onPrefs({ theme: dark ? 'light' : 'dark' })}><Icon key={prefs.theme} name={dark ? 'sun' : 'moon'} /><span className="wide">{t('theme')}</span></button>
        <button type="button" title={t('equivalents')} aria-pressed={prefs.equivalents} onClick={() => onPrefs({ equivalents: !prefs.equivalents })}><Icon name={prefs.equivalents ? 'show' : 'hide'} /><span className="wide">{t('equivalents')}</span></button>
      </div>
    </header>
  );
}

export interface Crumb { label: string; run?: () => void }

/** Barre fixe de chaque écran : retour, avancer, emplacement et suggestion. */
export function TopBar({ onBack, onForward, crumbs, onSuggest, onHelp }: {
  onBack: (() => void) | null; onForward: (() => void) | null; crumbs: Crumb[]; onSuggest: () => void; onHelp: () => void;
}): ReactNode {
  const { t } = useText();
  return (
    <div className="topbar">
      <button type="button" className="plain square flip" aria-label={t('goBack')} title={`${t('goBack')} (Alt+←)`} disabled={!onBack} onClick={() => onBack?.()}><Icon name="prev" /></button>
      <button type="button" className="plain square flip" aria-label={t('goForward')} title={`${t('goForward')} (Alt+→)`} data-wide disabled={!onForward} onClick={() => onForward?.()}><Icon name="next" /></button>
      <nav aria-label={t('location')}>
        <ol>
          {crumbs.map((c, i) => <li key={i}>{c.run ? <button type="button" className="link" dir="auto" onClick={c.run}>{c.label}</button> : <span aria-current="page" dir="auto">{c.label}</span>}</li>)}
        </ol>
      </nav>
      <button type="button" className="plain" aria-label={t('suggest')} onClick={onSuggest}><Icon name="feedback" /><span className="wide">{t('suggest')}</span></button>
      <button type="button" className="plain square" data-wide aria-label={t('shortcuts')} title={`${t('shortcuts')} (F1)`} onClick={onHelp}><Icon name="keyboard" /></button>
    </div>
  );
}

/** Barre du bas d'un petit écran, à portée du pouce. Masquée sur ordinateur. */
export function BottomBar({ page, inCase, waiting, menuOpen, onPage, onMenu, onStart, onCreate }: {
  page: Page; inCase: boolean; waiting: number; menuOpen: boolean; onPage: (p: Page) => void; onMenu: () => void; onStart: (stage: 'before' | 'after') => void; onCreate: () => void;
}): ReactNode {
  const { t } = useText();
  const place = (id: Page, key: UiKey, icon: IconName): ReactNode => (
    <button type="button" className="plain" aria-current={!menuOpen && (id === 'files' ? inCase || page === id : !inCase && page === id) ? 'page' : undefined} onClick={() => onPage(id)}><Icon name={icon} size={24} />{t(key)}</button>
  );
  /** Ferme la feuille avant d'ouvrir le dossier. */
  const pick = (run: () => void) => (e: MouseEvent<HTMLElement>): void => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); run(); };
  return (
    <nav className="bottom" aria-label={t('quickBar')}>
      {place('home', 'homeShort', 'home')}
      {place('files', 'files', 'files')}
      <Menu className="primary fab" name={t('newFile')} label={<Icon name="plus" size={26} />}>
        <button type="button" className="plain choice" onClick={pick(() => onStart('before'))}><Icon name="path" size={24} /><span><strong>{t('startPath')}</strong><span className="muted small">{t('startPathNote')}</span></span></button>
        <button type="button" className="plain choice" onClick={pick(() => onStart('after'))}><Icon name="audit" size={24} /><span><strong>{t('startAudit')}</strong><span className="muted small">{t('startAuditNote')}</span></span></button>
        <button type="button" className="plain choice" onClick={pick(onCreate)}><Icon name="files" size={24} /><span><strong>{t('newBlank')}</strong></span></button>
      </Menu>
      {place('calendar', 'calendar', 'calendar')}
      <button type="button" className="plain burger" aria-controls="menu" aria-expanded={menuOpen} onClick={onMenu}><Icon name="menu" size={24} />{t('openMenu')}{waiting > 0 && <span className="dot" />}</button>
    </nav>
  );
}

const KEYS: { keys: string[]; key: UiKey }[] = [
  { keys: ['Ctrl K'], key: 'keyFind' }, { keys: ['Ctrl N'], key: 'keyNew' }, { keys: ['Alt ←', 'Alt →'], key: 'keyMove' }, { keys: ['←', '→'], key: 'keyTabs' },
  { keys: ['Ctrl +', 'Ctrl -', 'Ctrl 0'], key: 'keyZoom' }, { keys: ['Esc'], key: 'keyClose' }, { keys: ['F1'], key: 'keyHelp' },
];
export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }): ReactNode {
  const { t } = useText();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !box.current?.open) box.current?.showModal();
  }, [open]);
  return (
    <dialog ref={box} className="confirm" aria-labelledby="keys-title" onClose={onClose}>
      <h2 id="keys-title">{t('shortcuts')}</h2>
      <dl className="keys">{KEYS.map((k) => <div key={k.key}><dt>{k.keys.map((x) => <kbd key={x} dir="ltr">{x}</kbd>)}</dt><dd>{t(k.key)}</dd></div>)}</dl>
      <div className="actions"><button type="button" autoFocus onClick={() => box.current?.close()}>{t('close')}</button></div>
    </dialog>
  );
}

export interface ToastData { id: number; message: string; action?: { label: string; run: () => void } }
/** Message bref en bas d'écran, avec son action éventuelle. */
export function Toast({ data, onClose }: { data: ToastData | null; onClose: () => void }): ReactNode {
  const { t } = useText();
  useEffect(() => {
    if (!data) return;
    const timer = window.setTimeout(onClose, data.action ? 10_000 : 4_000);
    return () => window.clearTimeout(timer);
  }, [data, onClose]);
  return (
    <div className="toasts" role="status">
      {data && (
        <div key={data.id} className="toast">
          <span>{data.message}</span>
          {data.action && <button type="button" onClick={() => { data.action?.run(); onClose(); }}>{data.action.label}</button>}
          <button type="button" className="square" aria-label={t('close')} title={t('close')} onClick={onClose}><Icon name="close" size={16} /></button>
        </div>
      )}
    </div>
  );
}

/** Apparaît après un long défilement. */
export function ToTop(): ReactNode {
  const { t } = useText();
  const [far, setFar] = useState(false);
  useEffect(() => {
    const onScroll = (): void => setFar(window.scrollY > 900);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return far ? <button type="button" className="to-top square" aria-label={t('toTop')} title={t('toTop')} onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}><Icon name="top" /></button> : null;
}

interface Command { id: string; label: string; icon: IconName; run: () => void }

/** Recherche rapide (Ctrl+K) : dossiers et actions, entièrement au clavier. */
export function Finder({ open, onClose, drafts, onPage, onOpen, onCreate, onSuggest, onTab }: {
  open: boolean; onSuggest: () => void; onTab: ((x: Tab) => void) | null; onClose: () => void; drafts: Draft[]; onPage: (p: Page) => void; onOpen: (id: string) => void; onCreate: () => void;
}): ReactNode {
  const { t } = useText();
  const box = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (open && !box.current?.open) {
      setQuery('');
      setAt(0);
      box.current?.showModal();
    }
  }, [open]);
  const results = useMemo((): Command[] => {
    const all: Command[] = [
      ...(onTab ? TABS.map((x): Command => ({ id: `tab-${x.id}`, label: t(x.key), icon: x.icon, run: () => onTab(x.id) })) : []),
      ...PAGES.map((p) => ({ id: p.id, label: t(p.key), icon: p.icon, run: () => onPage(p.id) })),
      { id: 'new', label: t('newFile'), icon: 'plus', run: onCreate },
      { id: 'suggest', label: t('suggest'), icon: 'feedback', run: onSuggest },
      ...drafts.map((d): Command => ({ id: d.id, label: d.title || t('untitled'), icon: 'files', run: () => onOpen(d.id) })),
    ];
    const q = query.trim().toLowerCase();
    return all.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 9);
  }, [query, drafts, t, onPage, onOpen, onCreate, onSuggest, onTab]);
  const run = (c: Command | undefined): void => {
    if (!c) return;
    box.current?.close();
    c.run();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(results[at]);
    }
  };
  return (
    <dialog ref={box} className="finder" aria-label={t('find')} onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <input autoFocus role="combobox" aria-expanded="true" aria-controls="find-list" aria-activedescendant={results[at] ? `find-${results[at].id}` : undefined}
          aria-label={t('find')} placeholder={t('findPlaceholder')} value={query} onKeyDown={onKey} onChange={(e) => { setQuery(e.target.value); setAt(0); }} />
        <ul id="find-list" role="listbox" aria-label={t('find')}>
          {results.map((c, i) => <li key={c.id} id={`find-${c.id}`} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => run(c)}><Icon name={c.icon} />{c.label}</li>)}
        </ul>
        {results.length === 0 && <p className="muted">{t('findNone')}</p>}
      </div>
    </dialog>
  );
}
