/** Fichier Word minimal, sans dépendance : une archive ZIP non compressée contenant du WordprocessingML. */
import { draftMark, escapeXml, stamp, type Block, type Doc } from './document.ts';

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = (CRC[(c ^ x) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: [name: string, text: string][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [], index: Uint8Array[] = [];
  let at = 0;
  const record = (size: number, fill: (v: DataView) => void, name = new Uint8Array()): Uint8Array => {
    const out = new Uint8Array(size + name.length);
    fill(new DataView(out.buffer));
    out.set(name, size);
    return out;
  };
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    // Date DOS neutre (1er janvier 1980) : la date réelle figure dans le document.
    const common = (v: DataView, o: number): void => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 8, 0x21, true);
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, n.length, true);
    };
    const offset = at;
    const local = record(30, (v) => { v.setUint32(0, 0x04034b50, true); common(v, 4); }, n);
    parts.push(local, data);
    at += local.length + data.length;
    index.push(record(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, offset, true); }, n));
  }
  const size = index.reduce((s, x) => s + x.length, 0);
  const end = record(22, (v) => {
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
  });
  const all = [...parts, ...index, end];
  const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** Nombres, dates et mots latins : segments lus de gauche à droite au sein d'un paragraphe arabe. */
const LTR = /([A-Za-z0-9À-ÿ](?:[A-Za-z0-9À-ÿ\u202f ./:°'’_-]*[A-Za-z0-9À-ÿ])?)/;

function runs(text: string, rtl: boolean, props = ''): string {
  const one = (s: string, right: boolean): string => (s ? `<w:r><w:rPr>${props}${right ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(s)}</w:t></w:r>` : '');
  return rtl ? text.split(LTR).map((s, i) => one(s, i % 2 === 0)).join('') : one(text, false);
}

export function toDocx(d: Doc): Uint8Array {
  const rtl = d.lang === 'ar';
  const bidi = rtl ? '<w:bidi/>' : '';
  // L'ordre des éléments de pPr est imposé par le schéma : style, bordures, bidi, espacement, retrait, alignement.
  const p = (text: string, o: { style?: string; next?: boolean; after?: string; run?: string } = {}): string => {
    // Une adresse se lit de gauche à droite, même dans un document arabe.
    const right = rtl && !/^https?:\/\//.test(text);
    return `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.next ? '<w:keepNext/>' : ''}${right ? bidi : ''}${o.after ?? ''}</w:pPr>${runs(text, right, o.run)}</w:p>`;
  };
  const cell = (text: string, bold: boolean, width: number, border = true): string =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${border ? '' : '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>'}${bold ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF1F5"/>' : ''}</w:tcPr>${p(text, { next: bold, after: '<w:spacing w:before="40" w:after="40"/>', run: bold ? '<w:b/><w:bCs/><w:sz w:val="20"/><w:szCs w:val="20"/>' : border ? '<w:sz w:val="20"/><w:szCs w:val="20"/>' : '' })}</w:tc>`;
  const table = (head: string[], rows: string[][], border = true): string => {
    const n = Math.max(head.length, ...rows.map((r) => r.length), 1), width = Math.floor(9354 / n);
    const row = (r: string[], bold: boolean): string => `<w:tr><w:trPr><w:cantSplit/>${bold ? '<w:tblHeader/>' : ''}</w:trPr>${Array.from({ length: n }, (_, i) => cell(r[i] ?? '', bold, width, border)).join('')}</w:tr>`;
    const line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="888888"/>`).join('');
    return `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${width * n}" w:type="dxa"/>${border ? `<w:tblBorders>${line}</w:tblBorders>` : ''}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(n)}</w:tblGrid>${head.length > 0 ? row(head, true) : ''}${rows.map((r) => row(r, false)).join('')}</w:tbl><w:p><w:pPr>${bidi}</w:pPr></w:p>`;
  };
  const block = (b: Block): string => {
    switch (b.kind) {
      case 'title': return p(b.text, { style: 'Title' });
      case 'heading': return p(b.text, { style: 'Heading1' });
      case 'p': return p(b.text);
      case 'note': return p(b.text, { run: '<w:color w:val="444444"/><w:sz w:val="19"/><w:szCs w:val="19"/>' });
      case 'list': return b.items.map((x) => p(`• ${x}`, { after: '<w:spacing w:after="60"/><w:ind w:start="284" w:hanging="200"/>' })).join('');
      case 'sign': return `<w:p><w:pPr>${bidi}</w:pPr></w:p>${table([], [b.items], false)}`;
      case 'table': return b.rows.length > 0 ? table(b.head, b.rows) : '';
    }
  };
  const mark = d.draft ? p(draftMark(d.lang), { after: '<w:jc w:val="center"/>', run: '<w:b/><w:bCs/><w:color w:val="A4291C"/>' }) : `<w:p><w:pPr>${bidi}</w:pPr></w:p>`;
  const small = '<w:rPr><w:color w:val="666666"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr>';
  const page = `<w:r>${small}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${small}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r>${small}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${small}<w:t>1</w:t></w:r><w:r>${small}<w:fldChar w:fldCharType="end"/></w:r>`;
  const footer = `<w:p><w:pPr>${bidi}<w:jc w:val="center"/></w:pPr>${runs(`${stamp(d)} - `, rtl, '<w:color w:val="666666"/><w:sz w:val="17"/><w:szCs w:val="17"/>')}${page}</w:p>`;
  const lang = `<w:lang w:val="fr-FR" w:bidi="ar-TN"/>`;
  const styles = `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/>${lang}</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="320"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style></w:styles>`;
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const document = `<w:document ${NS}><w:body>${d.blocks.map(block).join('')}<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1276" w:right="1276" w:bottom="1134" w:left="1276" w:header="567" w:footer="567" w:gutter="0"/>${rtl ? '<w:bidi/>' : ''}</w:sectPr></w:body></w:document>`;
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}.styles+xml"/><Override PartName="/word/header1.xml" ContentType="${type}.header+xml"/><Override PartName="/word/footer1.xml" ContentType="${type}.footer+xml"/></Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${rel}/header" Target="header1.xml"/><Relationship Id="rId3" Type="${rel}/footer" Target="footer1.xml"/></Relationships>`],
    ['word/document.xml', HEAD + document],
    ['word/styles.xml', HEAD + styles],
    ['word/header1.xml', `${HEAD}<w:hdr ${NS}>${mark}</w:hdr>`],
    ['word/footer1.xml', `${HEAD}<w:ftr ${NS}>${footer}</w:ftr>`],
  ]);
}
