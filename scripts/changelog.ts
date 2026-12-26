/** Notes de la version demandée, telles que l'utilisateur les lira avant d'accepter la mise à jour. */
export function notesOf(changelog: string, version: string): string {
  const parts = changelog.replaceAll('\r\n', '\n').split(/^## /m).slice(1);
  const part = parts.find((p) => p.split('\n', 1)[0]?.trim() === version);
  if (!part) throw new Error(`CHANGELOG.md ne décrit pas la version ${version}`);
  const text = part.slice(part.indexOf('\n')).trim();
  if (!/^### القانون$/m.test(text) || !/^### البرنامج$/m.test(text)) throw new Error('CHANGELOG.md: parties « القانون » et « البرنامج » obligatoires');
  return text.replace(/^### /gm, '');
}
