/** Dates civiles « AAAA-MM-JJ », sans heure ni fuseau. L'ordre alphabétique est l'ordre chronologique. */

const DAY = 86_400_000;

export function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function time(s: string): number {
  if (!isDate(s)) throw new RangeError(`date invalide : « ${s} »`);
  return Date.parse(`${s}T00:00:00Z`);
}

const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);

export const addDays = (s: string, n: number): string => iso(time(s) + n * DAY);

export const diffDays = (from: string, to: string): number => (time(to) - time(from)) / DAY;

/** Même quantième, ramené au dernier jour du mois s'il n'existe pas. */
export function addMonths(s: string, n: number): string {
  const d = new Date(time(s));
  const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1);
  const f = new Date(first);
  const last = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(first + (Math.min(d.getUTCDate(), last) - 1) * DAY);
}

/** Nombre de mois entiers écoulés. */
export function fullMonths(from: string, to: string): number {
  const a = new Date(time(from));
  const b = new Date(time(to));
  const m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return addMonths(from, m) <= to ? m : m - 1;
}

/** 0 = dimanche … 6 = samedi. */
export const weekday = (s: string): number => new Date(time(s)).getUTCDay();
