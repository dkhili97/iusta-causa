/** Écrit les notes de la version en cours, pour la page de téléchargement. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notesOf } from './changelog.ts';

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };
console.log(notesOf(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version));
