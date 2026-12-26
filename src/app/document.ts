/** Modèle neutre d'un document : la fenêtre le construit, le poste l'écrit en Word ou en PDF. */
import { isDate } from '../engine/dates.ts';
import { showDate, type Lang } from './format.ts';

export type Block =
  | { kind: 'title' | 'heading' | 'p' | 'note'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'sign'; items: string[] };

export interface Doc {
  title: string;
  lang: Lang;
  /** Date réelle de création, jamais choisie par l'utilisateur. */
  createdOn: string;
  draft: boolean;
  blocks: Block[];
}

const LIMIT = 200_000;
const isStr = (x: unknown): x is string => typeof x === 'string' && x.length <= LIMIT;
const isStrs = (x: unknown): x is string[] => Array.isArray(x) && x.length <= 5000 && x.every(isStr);
function isBlock(x: unknown): x is Block {
  const b = x as Partial<Record<string, unknown>> | null;
  switch (b?.['kind']) {
    case 'title': case 'heading': case 'p': case 'note': return isStr(b['text']);
    case 'list': case 'sign': return isStrs(b['items']);
    case 'table': return isStrs(b['head']) && Array.isArray(b['rows']) && b['rows'].every(isStrs);
    default: return false;
  }
}
export function isDoc(x: unknown): x is Doc {
  const d = x as Partial<Doc> | null;
  return typeof d === 'object' && d !== null && isStr(d.title) && (d.lang === 'ar' || d.lang === 'fr') && isStr(d.createdOn) && isDate(d.createdOn)
    && typeof d.draft === 'boolean' && Array.isArray(d.blocks) && d.blocks.length <= 5000 && d.blocks.every(isBlock);
}

export const draftMark = (lang: Lang): string => (lang === 'ar' ? 'مسودة - غير صالحة للاستعمال' : 'BROUILLON - ne pas utiliser');
export const stamp = (d: Doc): string => (d.lang === 'ar' ? `أُنشئت هذه الوثيقة في ${showDate(d.createdOn)}` : `Document créé le ${showDate(d.createdOn)}`);

export const escapeXml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`.replace('&#38;', '&amp;').replace('&#60;', '&lt;').replace('&#62;', '&gt;'))
  // Caractères de contrôle interdits en XML.
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

export function toHtml(d: Doc): string {
  const e = escapeXml;
  const body = d.blocks.map((b) => {
    switch (b.kind) {
      case 'title': return `<h1>${e(b.text)}</h1>`;
      case 'heading': return `<h2>${e(b.text)}</h2>`;
      case 'p': return `<p>${e(b.text)}</p>`;
      case 'note': return `<p class="note">${e(b.text)}</p>`;
      case 'list': return `<ul>${b.items.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`;
      case 'sign': return `<div class="sign">${b.items.map((x) => `<p>${e(x)}</p>`).join('')}</div>`;
      case 'table': return `<table>${b.head.length > 0 ? `<thead><tr>${b.head.map((x) => `<th>${e(x)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.rows.map((r) => `<tr>${r.map((x) => `<td>${e(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }
  }).join('\n');
  return `<!DOCTYPE html><html lang="${d.lang}" dir="${d.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${e(d.title)}</title><style>
body{font:12pt/1.7 Arial,Tahoma,sans-serif;color:#111;margin:0;overflow-wrap:anywhere}h1{font-size:17pt;text-align:center;margin:0 0 18pt}h2{font-size:13pt;margin:16pt 0 6pt;break-after:avoid}
p{margin:0 0 7pt;unicode-bidi:plaintext;text-align:start}[dir=rtl] p,[dir=rtl] li,[dir=rtl] td{unicode-bidi:isolate}ul{margin:0 0 8pt;padding-inline-start:18pt}.note{font-size:9.5pt;color:#444}
table{width:100%;border-collapse:collapse;margin:4pt 0 10pt;font-size:10pt}th,td{overflow-wrap:break-word;border:.6pt solid #888;padding:4pt 6pt;text-align:start;vertical-align:top}th{background:#eef1f5}tr{break-inside:avoid}
.sign{display:flex;justify-content:space-between;gap:24pt;margin-top:30pt;min-height:70pt;break-inside:avoid}.draft{border:1.2pt solid #a4291c;color:#a4291c;text-align:center;font-weight:bold;padding:4pt;margin-bottom:14pt}
</style></head><body>${d.draft ? `<p class="draft">${e(draftMark(d.lang))}</p>` : ''}
${body}</body></html>`;
}
