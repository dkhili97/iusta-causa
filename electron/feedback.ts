/** Fichier unique des erreurs et suggestions. Relu avant chaque écriture : l'application et le développement peuvent le modifier tour à tour. */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isNote, toMarkdown, type Note } from '../src/app/feedback.ts';

const ABOUT = 'Erreurs et suggestions de l\'application. status: new | planned | done | rejected. Pour répondre: npm run feedback -- done <id> "réponse".';

export class FeedbackFile {
  readonly path: string;
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
    this.path = join(dir, 'feedback.json');
  }

  read(): Note[] {
    if (!existsSync(this.path)) return [];
    let list: unknown[] = [];
    let whole = false;
    try {
      const x = JSON.parse(readFileSync(this.path, 'utf8')) as { notes?: unknown };
      if (Array.isArray(x.notes)) {
        list = x.notes;
        whole = list.every(isNote);
      }
    } catch {
      // Traité ci-dessous : copie de l'original avant toute réécriture.
    }
    if (!whole) {
      writeFileSync(join(this.dir, `feedback.illisible-${Date.now()}.json`), readFileSync(this.path));
      this.write(list.filter(isNote));
    }
    return list.filter(isNote);
  }

  change(fn: (notes: Note[]) => Note[]): Note[] {
    const before = this.read(), after = fn(before);
    if (after !== before && JSON.stringify(after) !== JSON.stringify(before)) this.write(after);
    return after;
  }

  private write(notes: Note[]): void {
    mkdirSync(this.dir, { recursive: true });
    this.put(this.path, `${JSON.stringify({ about: ABOUT, notes }, null, 2)}\n`);
    this.put(join(this.dir, 'feedback.md'), toMarkdown(notes));
  }
  /** Écriture puis renommage : jamais de fichier à moitié écrit. */
  private put(path: string, text: string): void {
    writeFileSync(`${path}.tmp`, text);
    renameSync(`${path}.tmp`, path);
  }
}
