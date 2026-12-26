/** Refuse un envoi qui contiendrait une clé, une base de dossiers ou un chemin personnel. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const SECRETS: [string, RegExp][] = [
  ['clé GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/], ['clé Anthropic ou OpenAI', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['clé AWS', /\bAKIA[0-9A-Z]{16}\b/], ['clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['mot de passe', /\b(?:password|passwd|secret|token)\s*[:=]\s*['"][^'"\s]{8,}['"]/i],
  ['chemin personnel', /[A-Za-z]:[\\/]+Users[\\/]+(?!someone\b)[\w.-]+/],
];
const FORBIDDEN = /(?:^|\/)(?:data|backups|attachments|feedback|release|build)\/|\.(?:db|sqlite3?|db-wal|db-shm|docx|pdf|pfx|p12|pem|jks|keystore|pass|apk)$|(?:^|\/)\.env/i;

export function problems(path: string, text: string): string[] {
  return [...(FORBIDDEN.test(path) ? [`${path}: fichier interdit`] : []), ...SECRETS.filter(([, re]) => re.test(text)).map(([name]) => `${path}: ${name}`)];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const list = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\0').filter((f) => f && existsSync(join(root, f)));
  const found = list.flatMap((f) => problems(f, statSync(join(root, f)).size < 5_000_000 ? readFileSync(join(root, f), 'latin1') : ''));
  console.log(found.length > 0 ? found.join('\n') : `${list.length} fichiers contrôlés : rien à signaler.`);
  if (found.length > 0) process.exitCode = 1;
}
