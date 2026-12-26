import type { ReactNode } from 'react';
import { cellText, nameText, type Cell, type Column, type Option } from '../app/database.ts';
import { normalizeNumber } from '../app/questions.ts';
import { amount, Commit, DateText, Menu, useText } from './parts.tsx';

export const Chip = ({ option }: { option: Option }): ReactNode => {
  const { lang } = useText();
  return <span className="chip" data-color={option.color}>{nameText(option.label, lang)}</span>;
};

/** Valeur en lecture seule. */
export function CellView({ cell, column }: { cell: Cell | undefined; column: Column }): ReactNode {
  const { lang, t } = useText();
  if (column.type === 'check') return cell === true ? t('yes') : t('no');
  if (cell === undefined) return null;
  if (column.options) return <>{[cell].flat().map((id) => { const o = column.options?.find((x) => x.id === id); return o && <Chip key={o.id} option={o} />; })}</>;
  if (column.type === 'date') return <DateText value={String(cell)} />;
  if (column.type === 'number') return <bdi dir="ltr" className="num">{column.money ? amount(BigInt(Math.round(Number(cell) * 1000))) : String(cell)}</bdi>;
  return cellText(cell, column, lang);
}

/** Saisie d'une propriété, identique dans le tableau et dans la fiche. */
export function PropertyInput({ column, cell, onChange, label }: { column: Column; cell: Cell | undefined; onChange: (c: Cell | undefined) => void; label: string }): ReactNode {
  const { lang } = useText();
  const options = column.options ?? [];
  if (column.type === 'check') return <input type="checkbox" aria-label={label} checked={cell === true} onChange={(e) => onChange(e.target.checked)} />;
  if (column.type === 'select') {
    const current = options.find((o) => o.id === cell);
    return (
      <select className="chip-select" aria-label={label} data-color={current?.color} value={current?.id ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">—</option>
        {options.map((o) => <option key={o.id} value={o.id} data-color={o.color}>{nameText(o.label, lang)}</option>)}
      </select>
    );
  }
  if (column.type === 'multi') {
    const ids = Array.isArray(cell) ? cell : [];
    return (
      <Menu className="plain chips" name={label} label={ids.length > 0 ? <CellView cell={ids} column={column} /> : '—'}>
        {options.map((o) => (
          <label key={o.id} className="check">
            <input type="checkbox" checked={ids.includes(o.id)} onChange={(e) => {
              const next = options.map((x) => x.id).filter((id) => (id === o.id ? e.target.checked : ids.includes(id)));
              onChange(next.length > 0 ? next : undefined);
            }} />
            <Chip option={o} />
          </label>
        ))}
      </Menu>
    );
  }
  const commit = (s: string): void => {
    if (column.type !== 'number') return onChange(s.trim() || undefined);
    const n = Number(normalizeNumber(s).replace(',', '.'));
    onChange(s.trim() === '' || !Number.isFinite(n) ? undefined : n);
  };
  return <Commit className="ghost" aria-label={label} type={column.type === 'date' ? 'date' : 'text'} maxLength={300}
    dir={column.type === 'number' ? 'ltr' : undefined} inputMode={column.type === 'number' ? 'decimal' : undefined}
    value={cell === undefined ? '' : String(cell)} onCommit={commit} />;
}
