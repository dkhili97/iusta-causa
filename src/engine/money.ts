/** Montants en millimes (bigint). Aucun nombre flottant n'intervient dans un calcul. */

const FORMAT = /^\d+(\.\d{1,3})?$/;

/** « 1000.500 » → 1000500n. Toute écriture ambiguë (virgule, signe) est refusée. */
export function parseMoney(text: string): bigint {
  if (!FORMAT.test(text)) throw new RangeError(`montant invalide : « ${text} »`);
  const [dinars = '0', millimes = ''] = text.split('.');
  return BigInt(dinars) * 1000n + BigInt(millimes.padEnd(3, '0'));
}

export function formatMoney(amount: bigint): string {
  return `${amount / 1000n}.${String(amount % 1000n).padStart(3, '0')}`;
}

/** a × n ÷ d, arrondi au millime le plus proche. Une seule division, donc un seul arrondi. */
export function mulDiv(a: bigint, n: bigint, d: bigint): bigint {
  if (d <= 0n || a < 0n || n < 0n) throw new RangeError('opération invalide');
  return (2n * a * n + d) / (2n * d);
}

export const minOf = (a: bigint, b: bigint): bigint => (a < b ? a : b);
export const maxOf = (a: bigint, b: bigint): bigint => (a > b ? a : b);
