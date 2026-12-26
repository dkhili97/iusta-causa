/** Historique de navigation de la fenêtre : pages, dossiers, onglets et documents. */
export interface Place<P extends string = string, T extends string = string> {
  page: P;
  caseId?: string;
  tab?: T;
  doc?: string;
  /** Position de défilement à retrouver. */
  y?: number;
}
export interface Nav<X extends Place> { past: X[]; now: X; future: X[] }

const LIMIT = 50;
export const start = <X extends Place>(now: X): Nav<X> => ({ past: [], now, future: [] });
const same = (a: Place, b: Place): boolean => a.page === b.page && a.caseId === b.caseId && a.tab === b.tab && a.doc === b.doc;

export function go<X extends Place>(n: Nav<X>, to: X, y: number): Nav<X> {
  if (same(n.now, to)) return n;
  return { past: [...n.past, { ...n.now, y }].slice(-LIMIT), now: to, future: [] };
}
export function back<X extends Place>(n: Nav<X>, y: number): Nav<X> {
  const last = n.past.at(-1);
  return last ? { past: n.past.slice(0, -1), now: last, future: [{ ...n.now, y }, ...n.future] } : n;
}
export function forward<X extends Place>(n: Nav<X>, y: number): Nav<X> {
  const [first, ...rest] = n.future;
  return first ? { past: [...n.past, { ...n.now, y }], now: first, future: rest } : n;
}
/** Oublie les lieux supprimés, pour que les flèches ne mènent jamais dans le vide. */
export function forget<X extends Place>(n: Nav<X>, gone: (p: X) => boolean, fallback: X): Nav<X> {
  const clean = (list: X[]): X[] => list.filter((p, i, all) => !gone(p) && !(i > 0 && same(all[i - 1] as X, p)));
  const now = gone(n.now) ? fallback : n.now;
  const past = clean(n.past), future = clean(n.future);
  while (past.length > 0 && same(past.at(-1) as X, now)) past.pop();
  while (future.length > 0 && same(future[0] as X, now)) future.shift();
  return { past, now, future };
}
