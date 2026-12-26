/** Textes et règles de l'application, réunis dans un seul fichier lu par la version Android. Source unique : `rules/` et `src/app/`. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { EVIDENCE, GOALS } from '../src/app/chances.ts';
import { STAGES, VERDICTS } from '../src/app/court.ts';
import { computedColumns, defaultWorkspace } from '../src/app/database.ts';
import { LABEL, WORD } from '../src/app/history.ts';
import { DEFS } from '../src/app/path.ts';
import { QUESTIONS, SECTIONS } from '../src/app/questions.ts';
import { SANCTIONS } from '../src/app/sanctions.ts';
import { UI } from '../src/app/strings.ts';
import { GROUPS, IDENTITY, TEMPLATES } from '../src/app/templates.ts';
import { DEFAULT_RULES_DIR, loadRuleBook } from '../src/engine/node.ts';

const read = (f: string): unknown => JSON.parse(readFileSync(join(DEFAULT_RULES_DIR, f), 'utf8'));

export function appData(): string {
  return JSON.stringify({
    rules: { sources: read('sources.json'), checks: read('checks.json'), packs: Object.fromEntries(readdirSync(join(DEFAULT_RULES_DIR, 'packs')).filter((f) => f.endsWith('.json')).map((f) => [f, read(`packs/${f}`)])) },
    articles: read('articles.json'), caselaw: read('caselaw.json'), glossary: read('glossary.json'), open: read('open.json'),
    ui: UI, sections: SECTIONS, questions: QUESTIONS, steps: DEFS, evidence: EVIDENCE, goals: GOALS, stages: STAGES, verdicts: VERDICTS, sanctions: SANCTIONS,
    templates: TEMPLATES, groups: GROUPS, identity: IDENTITY, columns: computedColumns(loadRuleBook()), workspace: defaultWorkspace(), labels: LABEL, words: WORD,
  });
}
export function writeData(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, appData());
}
if (import.meta.main) writeData(process.argv[2] ?? join(import.meta.dirname, '..', 'build', 'parity', 'data.json'));
