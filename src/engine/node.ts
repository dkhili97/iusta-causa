import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRuleBook, type RawPack, type RawRules } from './rules.ts';
import type { RuleBook } from './types.ts';

export const DEFAULT_RULES_DIR = join(import.meta.dirname, '..', '..', 'rules');

/** Charge les règles depuis le disque. Une convention s'ajoute en déposant un fichier dans `packs/`. */
export function loadRuleBook(dir: string = DEFAULT_RULES_DIR): RuleBook {
  const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(dir, ...p), 'utf8')) as T;
  const files = readdirSync(join(dir, 'packs')).filter((f) => f.endsWith('.json'));
  return buildRuleBook({
    sources: read<RawRules['sources']>('sources.json'),
    checks: read<RawRules['checks']>('checks.json'),
    packs: Object.fromEntries(files.map((f) => [f, read<RawPack>('packs', f)])),
  });
}
