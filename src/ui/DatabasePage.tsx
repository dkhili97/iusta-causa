import { useRef, useState, type ReactNode } from 'react';
import {
  addProperty, applyView, COLORS, groupRows, nameText, OPS, PROP_TYPES, removeProperty, replaceProperty, replaceView,
  type Cell, type Color, type Column, type Filter, type Op, type Property, type PropType, type Row, type View, type Workspace,
} from '../app/database.ts';
import type { UiKey } from '../app/strings.ts';
import { Icon } from './icons.tsx';
import { withMotion } from './motion.ts';
import { Commit, Menu, useText } from './parts.tsx';
import { CellView, PropertyInput } from './PropertyInput.tsx';

const TYPE: Record<PropType, UiKey> = { text: 'typeText', number: 'typeNumber', date: 'typeDate', select: 'typeSelect', multi: 'typeMulti', check: 'typeCheck' };
const COLOR: Record<Color, UiKey> = { gray: 'colorGray', blue: 'colorBlue', green: 'colorGreen', ochre: 'colorOchre', red: 'colorRed', teal: 'colorTeal' };
const OP: Record<Op, UiKey> = { contains: 'opContains', is: 'opIs', not: 'opNot', gt: 'opGt', lt: 'opLt', before: 'opBefore', after: 'opAfter', within: 'opWithin', empty: 'opEmpty', filled: 'opFilled' };
const newId = (prefix: string): string => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
const firstValue = (c: Column): string => (c.type === 'check' ? 'yes' : c.options?.[0]?.id ?? '');

/** Filtre posé depuis le tableau de bord, jamais enregistré dans la vue. */
export type Quick = Filter | null;

interface EditView { view: View; columns: Column[]; onView: (v: View) => void }

function FilterMenu({ view, columns, onView }: EditView): ReactNode {
  const { t, lang } = useText();
  const change = (i: number, f: Filter): void => onView({ ...view, filters: view.filters.map((x, j) => (j === i ? f : x)) });
  return (
    <Menu className={view.filters.length > 0 ? 'on' : ''} label={<><Icon name="filter" />{t('filter')}{view.filters.length > 0 && <span className="num">{view.filters.length}</span>}</>}>
      {view.filters.length > 1 && (
        <label className="inline">{t('filterMatch')}
          <select value={view.match} onChange={(e) => onView({ ...view, match: e.target.value === 'any' ? 'any' : 'all' })}><option value="all">{t('matchAll')}</option><option value="any">{t('matchAny')}</option></select>
        </label>
      )}
      {view.filters.map((f, i) => {
        const c = columns.find((x) => x.id === f.prop);
        if (!c) return null;
        const free = f.op !== 'empty' && f.op !== 'filled';
        return (
          <div key={i} className="rule-line">
            <select aria-label={t('filterProp')} value={f.prop} onChange={(e) => { const n = columns.find((x) => x.id === e.target.value) as Column; change(i, { prop: n.id, op: OPS[n.type][0] as Op, value: firstValue(n) }); }}>
              {columns.map((x) => <option key={x.id} value={x.id}>{nameText(x.name, lang)}</option>)}
            </select>
            <select aria-label={t('filterOp')} value={f.op} onChange={(e) => change(i, { ...f, op: e.target.value as Op, value: c.type === 'date' ? '' : f.value })}>
              {OPS[c.type].map((o) => <option key={o} value={o}>{t(OP[o])}</option>)}
            </select>
            {free && (c.type === 'check'
              ? <select aria-label={t('filterValue')} value={f.value} onChange={(e) => change(i, { ...f, value: e.target.value })}><option value="yes">{t('yes')}</option><option value="no">{t('no')}</option></select>
              : c.options
                ? <select aria-label={t('filterValue')} value={f.value} onChange={(e) => change(i, { ...f, value: e.target.value })}>{c.options.map((o) => <option key={o.id} value={o.id}>{nameText(o.label, lang)}</option>)}</select>
                : <input aria-label={t('filterValue')} type={c.type === 'date' && f.op !== 'within' ? 'date' : c.type === 'text' ? 'text' : 'number'} value={f.value} onChange={(e) => change(i, { ...f, value: e.target.value })} />)}
            <button type="button" className="plain square" aria-label={t('filterRemove')} title={t('filterRemove')} onClick={() => onView({ ...view, filters: view.filters.filter((_, j) => j !== i) })}><Icon name="close" /></button>
          </div>
        );
      })}
      <button type="button" onClick={() => onView({ ...view, filters: [...view.filters, { prop: 'title', op: 'contains', value: '' }] })}><Icon name="plus" />{t('filterAdd')}</button>
    </Menu>
  );
}

function SortMenu({ view, columns, onView }: EditView): ReactNode {
  const { t, lang } = useText();
  const free = columns.find((c) => !view.sorts.some((s) => s.prop === c.id));
  return (
    <Menu className={view.sorts.length > 0 ? 'on' : ''} label={<><Icon name="sort" />{t('sort')}{view.sorts.length > 0 && <span className="num">{view.sorts.length}</span>}</>}>
      {view.sorts.map((s, i) => (
        <div key={s.prop} className="rule-line">
          <select aria-label={t('filterProp')} value={s.prop} onChange={(e) => onView({ ...view, sorts: view.sorts.map((x, j) => (j === i ? { ...x, prop: e.target.value } : x)) })}>
            {columns.filter((c) => c.id === s.prop || !view.sorts.some((x) => x.prop === c.id)).map((c) => <option key={c.id} value={c.id}>{nameText(c.name, lang)}</option>)}
          </select>
          <select aria-label={t('sort')} value={s.desc ? 'desc' : 'asc'} onChange={(e) => onView({ ...view, sorts: view.sorts.map((x, j) => (j === i ? { ...x, desc: e.target.value === 'desc' } : x)) })}>
            <option value="asc">{t('sortUp')}</option><option value="desc">{t('sortDown')}</option>
          </select>
          <button type="button" className="plain square" aria-label={t('sortRemove')} title={t('sortRemove')} onClick={() => onView({ ...view, sorts: view.sorts.filter((_, j) => j !== i) })}><Icon name="close" /></button>
        </div>
      ))}
      {free && <button type="button" onClick={() => onView({ ...view, sorts: [...view.sorts, { prop: free.id, desc: false }] })}><Icon name="plus" />{t('sortAdd')}</button>}
    </Menu>
  );
}

function PropertyEditor({ property, onChange, onRemove }: { property: Property; onChange: (p: Property) => void; onRemove: () => void }): ReactNode {
  const { t, lang } = useText();
  const { options } = property;
  return (
    <details>
      <summary>{t('propertyEdit')}</summary>
      <div className="edit">
        <label>{t('propertyName')}<Commit maxLength={60} value={nameText(property.name, lang)} onCommit={(x) => x.trim() && onChange({ ...property, name: x.trim() })} /></label>
        {options && (
          <ul>
            {options.map((o) => (
              <li key={o.id} className="rule-line">
                <Commit aria-label={t('optionLabel')} maxLength={60} value={nameText(o.label, lang)} onCommit={(x) => x.trim() && onChange({ ...property, options: options.map((y) => (y.id === o.id ? { ...y, label: x.trim() } : y)) })} />
                <select className="chip-select" aria-label={t('optionColor')} data-color={o.color} value={o.color} onChange={(e) => onChange({ ...property, options: options.map((y) => (y.id === o.id ? { ...y, color: e.target.value as Color } : y)) })}>
                  {COLORS.map((c) => <option key={c} value={c} data-color={c}>{t(COLOR[c])}</option>)}
                </select>
                <button type="button" className="plain square" aria-label={t('optionRemove')} title={t('optionRemove')} onClick={() => onChange({ ...property, options: options.filter((y) => y.id !== o.id) })}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="actions">
          {options && <button type="button" onClick={() => onChange({ ...property, options: [...options, { id: newId('o'), label: t('optionNew'), color: COLORS[options.length % COLORS.length] as Color }] })}><Icon name="plus" />{t('optionAdd')}</button>}
          <button type="button" className="plain bad" onClick={onRemove}><Icon name="remove" />{t('propertyRemove')}</button>
        </div>
      </div>
    </details>
  );
}

function PropertiesSheet({ box, workspace, view, columns, onWorkspace, onView, onDropValues }: {
  box: React.RefObject<HTMLDialogElement | null>; workspace: Workspace; onWorkspace: (w: Workspace) => void; onDropValues: (id: string) => void;
} & EditView): ReactNode {
  const { t, lang } = useText();
  const confirm = useRef<HTMLDialogElement>(null);
  const [doomed, setDoomed] = useState<Property | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<PropType>('text');
  const ordered = [...view.columns.flatMap((id) => columns.find((c) => c.id === id) ?? []), ...columns.filter((c) => !view.columns.includes(c.id))];
  const move = (id: string, by: number): void => {
    const list = [...view.columns];
    const i = list.indexOf(id);
    [list[i], list[i + by]] = [list[i + by] as string, list[i] as string];
    withMotion(() => onView({ ...view, columns: list }));
  };
  const add = (): void => {
    if (!name.trim()) return;
    const options = type === 'select' || type === 'multi' ? { options: [{ id: newId('o'), label: t('optionNew'), color: 'blue' as const }] } : {};
    onWorkspace(addProperty(workspace, { id: newId('p'), name: name.trim(), type, ...options }, view.id));
    setName('');
  };
  return (
    <dialog ref={box} className="sheet" aria-labelledby="props-title" onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <div className="sheet-head"><h2 id="props-title">{t('properties')}</h2><button type="button" className="plain square" aria-label={t('close')} title={t('close')} onClick={() => box.current?.close()}><Icon name="close" /></button></div>
        <p className="muted small">{t('propertiesNote')}</p>
        <form className="add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <h3>{t('propertyNew')}</h3>
          <div className="rule-line">
            <input aria-label={t('propertyName')} placeholder={t('propertyName')} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            <select aria-label={t('propertyType')} value={type} onChange={(e) => setType(e.target.value as PropType)}>{PROP_TYPES.map((x) => <option key={x} value={x}>{t(TYPE[x])}</option>)}</select>
          </div>
          <button type="submit" className="primary" disabled={!name.trim()}><Icon name="plus" />{t('propertyAdd')}</button>
        </form>
        <ul className="columns">
          {ordered.map((c) => {
            const at = view.columns.indexOf(c.id);
            const own = workspace.properties.find((p) => p.id === c.id);
            return (
              <li key={c.id} style={{ viewTransitionName: `col-${c.id}` }}>
                <div className="column-line">
                  <label className="check"><input type="checkbox" checked={at >= 0} disabled={c.id === 'title'} onChange={(e) => onView({ ...view, columns: e.target.checked ? [...view.columns, c.id] : view.columns.filter((x) => x !== c.id) })} />{nameText(c.name, lang)}</label>
                  <span className="muted small">{own ? t(TYPE[c.type]) : t('computed')}</span>
                  {at > 0 && <>
                    <button type="button" className="plain square" disabled={at === 1} aria-label={`${t('moveUp')} ${nameText(c.name, lang)}`} title={t('moveUp')} onClick={() => move(c.id, -1)}><Icon name="up" /></button>
                    <button type="button" className="plain square" disabled={at === view.columns.length - 1} aria-label={`${t('moveDown')} ${nameText(c.name, lang)}`} title={t('moveDown')} onClick={() => move(c.id, 1)}><Icon name="down" /></button>
                  </>}
                </div>
                {own && <PropertyEditor property={own} onChange={(p) => onWorkspace(replaceProperty(workspace, p))} onRemove={() => { setDoomed(own); confirm.current?.showModal(); }} />}
              </li>
            );
          })}
        </ul>
      </div>
      <dialog ref={confirm} className="confirm" aria-labelledby="drop-title">
        <h2 id="drop-title">{t('propertyRemove')}{doomed && ` « ${nameText(doomed.name, lang)} »`}</h2>
        <p>{t('propertyRemoveConfirm')}</p>
        <div className="actions">
          <button type="button" autoFocus onClick={() => confirm.current?.close()}>{t('cancel')}</button>
          <button type="button" className="danger" onClick={() => { confirm.current?.close(); if (doomed) { onWorkspace(removeProperty(workspace, doomed.id)); onDropValues(doomed.id); } }}>{t('propertyRemove')}</button>
        </div>
      </dialog>
    </dialog>
  );
}

interface BodyProps { rows: Row[]; view: View; columns: Column[]; onOpen: (id: string) => void; onCell: (r: Row, c: Column, x: Cell | undefined) => void }

function Table({ rows, view, columns, onOpen, onCell, onView }: BodyProps & { onView: (v: View) => void }): ReactNode {
  const { t, lang } = useText();
  const shown = view.columns.flatMap((id) => columns.find((c) => c.id === id) ?? []);
  const sorted = (c: Column): boolean | undefined => view.sorts.find((s) => s.prop === c.id)?.desc;
  return (
    <div className="scroll">
      <table className="db">
        <thead><tr>
          {shown.map((c) => (
            <th key={c.id} scope="col" aria-sort={sorted(c) === undefined ? undefined : sorted(c) ? 'descending' : 'ascending'}>
              <Menu className="plain column-head" label={<>{nameText(c.name, lang)}{sorted(c) !== undefined && <Icon name={sorted(c) ? 'down' : 'up'} size={14} />}</>}>
                <button type="button" className="plain" onClick={() => withMotion(() => onView({ ...view, sorts: [{ prop: c.id, desc: false }] }))}><Icon name="up" />{t('sortUp')}</button>
                <button type="button" className="plain" onClick={() => withMotion(() => onView({ ...view, sorts: [{ prop: c.id, desc: true }] }))}><Icon name="down" />{t('sortDown')}</button>
                {c.id !== 'title' && <button type="button" className="plain" onClick={() => onView({ ...view, columns: view.columns.filter((x) => x !== c.id) })}><Icon name="hide" />{t('hide')}</button>}
              </Menu>
            </th>
          ))}
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.draft.id} style={{ viewTransitionName: `case-${r.draft.id}` }}>
              {shown.map((c) => (c.id === 'title'
                ? <th key={c.id} scope="row"><button type="button" className="link" onClick={() => onOpen(r.draft.id)}>{r.draft.title || t('untitled')}</button></th>
                : <td key={c.id} data-label={nameText(c.name, lang)} className={r.cells[c.id] === undefined ? 'blank' : undefined}>{c.computed ? <CellView cell={r.cells[c.id]} column={c} /> : <PropertyInput column={c} cell={r.cells[c.id]} label={`${nameText(c.name, lang)}, ${r.draft.title || t('untitled')}`} onChange={(x) => onCell(r, c, x)} />}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Board({ rows, view, columns, onOpen, onCell }: BodyProps): ReactNode {
  const { t, lang } = useText();
  const [over, setOver] = useState<string | null>(null);
  const group = columns.find((c) => c.id === view.group && c.type === 'select') ?? (columns.find((c) => c.id === 'stage') as Column);
  const shown = view.columns.flatMap((id) => columns.find((c) => c.id === id && id !== 'title' && id !== group.id) ?? []);
  const move = (id: string, to: string | undefined): void => {
    const row = rows.find((r) => r.draft.id === id);
    if (row && row.cells[group.id] !== to) withMotion(() => onCell(row, group, to));
  };
  return (
    <div className="board">
      {groupRows(rows, group).filter((g) => g.option || g.rows.length > 0).map((g) => {
        const key = g.option?.id ?? '';
        return (
          <section key={key} className={over === key ? 'over' : ''} data-color={g.option?.color ?? 'none'} aria-label={g.option ? nameText(g.option.label, lang) : t('noValue')}
            onDragOver={(e) => { if (!group.computed) { e.preventDefault(); setOver(key); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
            onDrop={(e) => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/plain'), g.option?.id); }}>
            <h2>{g.option ? nameText(g.option.label, lang) : t('noValue')}<span className="num muted">{g.rows.length}</span></h2>
            {g.rows.map((r) => (
              <article key={r.draft.id} draggable={!group.computed} style={{ viewTransitionName: `case-${r.draft.id}` }}
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.draft.id); e.dataTransfer.effectAllowed = 'move'; }}>
                <h3><button type="button" className="link" onClick={() => onOpen(r.draft.id)}>{r.draft.title || t('untitled')}</button></h3>
                <dl>{shown.filter((c) => r.cells[c.id] !== undefined && r.cells[c.id] !== false).map((c) => <div key={c.id}><dt>{nameText(c.name, lang)}</dt><dd><CellView cell={r.cells[c.id]} column={c} /></dd></div>)}</dl>
                {!group.computed && (
                  <label className="small muted">{t('moveTo')}
                    <select value={key} aria-label={`${t('moveTo')}, ${r.draft.title || t('untitled')}`} onChange={(e) => move(r.draft.id, e.target.value || undefined)}>
                      <option value="">{t('noValue')}</option>{group.options?.map((o) => <option key={o.id} value={o.id}>{nameText(o.label, lang)}</option>)}
                    </select>
                  </label>
                )}
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}

export function DatabasePage({ rows, columns, workspace, today, viewId, quick, search, onSearch: setSearch, onViewId, onQuick, onWorkspace, onOpen, onCell, onDropValues, onViewRemoved, onSamples }: {
  onViewRemoved: (v: View) => void;
  rows: Row[]; columns: Column[]; workspace: Workspace; today: string; viewId: string; quick: Quick; search: string; onSearch: (x: string) => void;
  onViewId: (id: string) => void; onQuick: (q: Quick) => void; onWorkspace: (w: Workspace) => void; onOpen: (id: string) => void;
  onCell: (r: Row, c: Column, x: Cell | undefined) => void; onDropValues: (id: string) => void; onSamples: () => void;
}): ReactNode {
  const { t, lang, colon } = useText();
  const sheet = useRef<HTMLDialogElement>(null);
  const view = workspace.views.find((v) => v.id === viewId) ?? (workspace.views[0] as View);
  const onView = (v: View): void => onWorkspace(replaceView(workspace, v));
  const base = quick ? applyView(rows, { ...view, match: 'all', filters: [quick] }, columns, today, '', lang) : rows;
  const shown = applyView(base, view, columns, today, search, lang);
  const quickColumn = quick && columns.find((c) => c.id === quick.prop);
  const quickOption = quickColumn?.options?.find((o) => o.id === quick?.value);
  const addView = (): void => {
    const v: View = { ...view, id: newId('v'), name: t('viewNew'), filters: [], sorts: [] };
    onWorkspace({ ...workspace, views: [...workspace.views, v] });
    onViewId(v.id);
  };
  const body: BodyProps = { rows: shown, view, columns, onOpen, onCell };
  return (
    <main className="page files">
      <div className="page-head"><div><h1>{t('files')}</h1><p className="muted">{t('hintFiles')}</p></div></div>
      <div className="views" role="group" aria-label={t('views')}>
        {workspace.views.map((v) => <button key={v.id} type="button" aria-pressed={v.id === view.id} onClick={() => withMotion(() => onViewId(v.id))}><Icon name={v.kind} />{nameText(v.name, lang)}</button>)}
        <button type="button" className="plain square" aria-label={t('viewNew')} title={t('viewNew')} onClick={addView}><Icon name="plus" /></button>
      </div>
      <div className="db-tools">
        <label className="search"><Icon name="search" /><input type="search" aria-label={t('search')} placeholder={t('search')} value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <FilterMenu view={view} columns={columns} onView={onView} />
        <SortMenu view={view} columns={columns} onView={onView} />
        <button type="button" onClick={() => sheet.current?.showModal()}><Icon name="properties" />{t('properties')}</button>
        <Menu label={<><Icon name="settings" />{t('viewSettings')}</>}>
          <label>{t('viewName')}<Commit maxLength={60} value={nameText(view.name, lang)} onCommit={(x) => x.trim() && onView({ ...view, name: x.trim() })} /></label>
          <label>{t('viewKind')}<select value={view.kind} onChange={(e) => withMotion(() => onView({ ...view, kind: e.target.value === 'board' ? 'board' : 'table' }))}><option value="table">{t('viewTable')}</option><option value="board">{t('viewBoard')}</option></select></label>
          {view.kind === 'board' && <label>{t('viewGroup')}<select value={view.group} onChange={(e) => withMotion(() => onView({ ...view, group: e.target.value }))}>{columns.filter((c) => c.type === 'select').map((c) => <option key={c.id} value={c.id}>{nameText(c.name, lang)}</option>)}</select></label>}
          {workspace.views.length > 1 && <button type="button" className="plain bad" onClick={() => { const views = workspace.views.filter((v) => v.id !== view.id); onWorkspace({ ...workspace, views }); onViewId((views[0] as View).id); onViewRemoved(view); }}><Icon name="remove" />{t('viewRemove')}</button>}
        </Menu>
        {quick && quickColumn && <button type="button" className="on" title={t('filterRemove')} onClick={() => onQuick(null)}>{nameText(quickColumn.name, lang)}{colon}{quickOption ? nameText(quickOption.label, lang) : t('noValue')}<Icon name="close" size={14} /></button>}
        <span className="muted small count">{t('count')}{colon}<bdi className="num">{shown.length}/{rows.length}</bdi></span>
      </div>
      {rows.length === 0 ? (
        <div className="empty"><Icon name="files" size={40} /><h2>{t('noFiles')}</h2><p>{t('emptyHome')}</p><button type="button" onClick={onSamples}>{t('samples')}</button></div>
      ) : shown.length === 0 ? (
        <div className="empty"><h2>{t('noMatch')}</h2><button type="button" onClick={() => { setSearch(''); onQuick(null); onView({ ...view, filters: [] }); }}>{t('clear')}</button></div>
      ) : view.kind === 'board' ? <Board {...body} /> : <Table {...body} onView={onView} />}
      <PropertiesSheet box={sheet} workspace={workspace} view={view} columns={columns} onWorkspace={onWorkspace} onView={onView} onDropValues={onDropValues} />
    </main>
  );
}
