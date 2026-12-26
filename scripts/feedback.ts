/** Lit ou met à jour le registre depuis le terminal : `npm run feedback`, puis `npm run feedback -- done <id> "réponse"`. */
import { join } from 'node:path';
import { FeedbackFile } from '../electron/feedback.ts';
import { NOTE_STATUSES, sortNotes, type NoteStatus } from '../src/app/feedback.ts';

const file = new FeedbackFile(process.env['FEEDBACK_DIR'] ?? join(import.meta.dirname, '..', 'feedback'));
const [status, id, answer] = process.argv.slice(2);
if (!status) {
  const open = sortNotes(file.read()).filter((n) => n.status === 'new' || n.status === 'planned');
  console.log(open.length === 0 ? 'Rien à traiter.' : open.map((n) => `[${n.status}] [${n.priority}] ${n.kind} ${n.area} x${n.count}${n.again ? ' (revenu)' : ''}\n  id: ${n.id}\n  ${n.text.fr.replaceAll('\n', '\n  ')}${n.detail ? `\n  ${n.detail.replaceAll('\n', '\n  ')}` : ''}`).join('\n\n'));
} else if (!NOTE_STATUSES.includes(status as NoteStatus) || !file.read().some((n) => n.id === id)) {
  console.error(`Usage : npm run feedback -- <${NOTE_STATUSES.join('|')}> <id existant> "réponse"`);
  process.exitCode = 1;
} else {
  file.change((notes) => notes.map((n) => {
    if (n.id !== id) return n;
    const { again: _again, ...rest } = n;
    return { ...rest, status: status as NoteStatus, ...(answer ? { answer } : {}) };
  }));
  console.log(`${id} : ${status}`);
}
