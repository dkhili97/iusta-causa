import { createContext, Fragment, useContext, useId, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react';
import { UI, type UiKey } from '../app/strings.ts';
import type { CheckStatus, Rule, RuleStatus, Severity, Text2 } from '../engine/types.ts';
import { amount } from '../app/format.ts';
import { glossary } from './data.ts';

export type Lang = 'ar' | 'fr';
export interface Prefs {
  lang: Lang;
  theme: 'light' | 'dark';
  equivalents: boolean;
}
export const PrefsContext = createContext<Prefs>({ lang: 'ar', theme: 'light', equivalents: true });

export function useText(): { lang: Lang; t: (k: UiKey) => string; v: (x: Text2) => string; colon: string } {
  const { lang } = useContext(PrefsContext);
  return { lang, t: (k) => UI[k][lang], v: (x) => x[lang], colon: lang === 'fr' ? ' : ' : ': ' };
}

/** Terme juridique suivi de son équivalent dans l'autre langue, avec sa définition au survol. */
export function Term({ id }: { id: string }): ReactNode {
  const { lang, equivalents } = useContext(PrefsContext);
  const g = glossary[id];
  if (!g || !equivalents) return null;
  const other: Lang = lang === 'ar' ? 'fr' : 'ar';
  return (
    <span className="term" title={g.def[lang]}>
      {g[lang]} <bdi lang={other}>({g[other]})</bdi>
    </span>
  );
}

/** Texte bilingue : la langue choisie, puis l'équivalent en plus discret. */
export function Both({ value }: { value: Text2 }): ReactNode {
  const { lang, equivalents } = useContext(PrefsContext);
  const other: Lang = lang === 'ar' ? 'fr' : 'ar';
  return (
    <>
      {value[lang]}
      {equivalents && value.ar !== value.fr && <bdi className="equivalent" lang={other}>{value[other]}</bdi>}
    </>
  );
}

const FORMULA = /(\d{4}-\d{2}-\d{2}|\(?\d[\d.]*\)?(?:\s*[×÷=→+]\s*\(?\d[\d.]*\)?)+)/;

/** Formules et dates se lisent de gauche à droite, même dans une phrase arabe. */
export function Rich({ text }: { text: string }): ReactNode {
  return text.split(FORMULA).map((part, i) => (i % 2 ? <bdi key={i} dir="ltr" className="num">{/^\d{4}-\d{2}-\d{2}$/.test(part) ? part.split('-').reverse().join('/') : part}</bdi> : <Fragment key={i}>{part}</Fragment>));
}

export { amount };
export const Money = ({ value }: { value: bigint }): ReactNode => <bdi dir="ltr" className="num">{amount(value)}</bdi>;

export function Span({ min, max }: { min: bigint; max: bigint }): ReactNode {
  const { lang } = useText();
  if (min === max) return <Money value={min} />;
  return <>{lang === 'ar' ? 'من ' : 'de '}<Money value={min} />{lang === 'ar' ? ' إلى ' : ' à '}<Money value={max} /></>;
}

export const DateText = ({ value }: { value: string }): ReactNode => (
  <bdi dir="ltr" className="num">{value.split('-').reverse().join('/')}</bdi>
);

const STATUS: Record<CheckStatus, { key: UiKey; path: string }> = {
  ok: { key: 'statusOk', path: 'M3 8.5 6.5 12 13 4.5' },
  breach: { key: 'statusBreach', path: 'M4 4l8 8M12 4l-8 8' },
  unknown: { key: 'statusUnknown', path: 'M5.5 6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.4M8 12.4v.2' },
  open: { key: 'statusOpen', path: 'M8 3v6.5M8 12.4v.2' },
  na: { key: 'statusNa', path: 'M4 8h8' },
};
export function StatusMark({ status }: { status: CheckStatus }): ReactNode {
  const { t } = useText();
  const s = STATUS[status];
  return (
    <span className={`status ${status}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d={s.path} /></svg>
      {t(s.key)}
    </span>
  );
}

export const SEVERITY: Record<Severity, UiKey> = { essential: 'sevEssential', medium: 'sevMedium', formal: 'sevFormal' };
export const RULE_STATUS: Record<RuleStatus, UiKey> = { official: 'official', 'official-old': 'officialOld', secondary: 'secondary', unverified: 'unverified' };

export function Basis({ rules }: { rules: Rule[] }): ReactNode {
  const { v, t } = useText();
  const seen = new Set<string>();
  const list = rules.filter((r) => !seen.has(v(r.article)) && seen.add(v(r.article)));
  return (
    <ul className="basis">
      {list.map((r) => <li key={r.id} title={v(r.text)}>{v(r.article)} <span className="muted">{t(RULE_STATUS[r.status])}</span></li>)}
    </ul>
  );
}

/** Fourchette sur une échelle commune partant de zéro. Les valeurs sont écrites : la barre ne porte rien seule. */
export function RangeBar({ min, likely, max, scale, faded, midKey }: { min: bigint; likely?: bigint; max: bigint; scale: bigint; faded: boolean; midKey?: UiKey }): ReactNode {
  const { t } = useText();
  const pct = (x: bigint): number => (scale === 0n ? 0 : Number((x * 10_000n) / scale) / 100);
  const label = `${t('min')} ${amount(min)}, ${likely !== undefined && midKey ? `${t(midKey)} ${amount(likely)}, ` : ''}${t('max')} ${amount(max)}`;
  const vars = { '--from': `${pct(min)}%`, '--size': `${pct(max - min)}%`, '--mark': `${pct(likely ?? 0n)}%` } as CSSProperties;
  return (
    <div className={faded ? 'range faded' : 'range'} role="img" aria-label={label} title={label} style={vars}>
      <span className="bar" />{likely !== undefined && <span className="mark" />}
    </div>
  );
}

export function Segmented<T extends string>({ name, value, options, onChange }: {
  name: string;
  value: T | undefined;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}): ReactNode {
  return (
    <div className="segmented">
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

/** Bouton qui ouvre un panneau : Échap, clic extérieur et retour du focus sont gérés par le navigateur. */
export function Menu({ label, name, className = '', children }: { label: ReactNode; name?: string; className?: string; children: ReactNode }): ReactNode {
  const id = useId();
  return (
    <>
      <button type="button" className={className} popoverTarget={id} aria-label={name} title={name}>{label}</button>
      <div id={id} popover="auto" className="menu">{children}</div>
    </>
  );
}

/** Champ enregistré à la sortie ou avec Entrée, pour ne pas trier la liste sous les doigts. */
export function Commit({ value, onCommit, ...rest }: {
  value: string; onCommit: (v: string) => void;
} & Pick<ComponentProps<'input'>, 'type' | 'className' | 'dir' | 'placeholder' | 'maxLength' | 'inputMode' | 'aria-label' | 'id'>): ReactNode {
  const [text, setText] = useState<string | null>(null);
  const done = (): void => {
    if (text !== null && text !== value) onCommit(text);
    setText(null);
  };
  return (
    <input {...rest} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setText(null); }} />
  );
}
