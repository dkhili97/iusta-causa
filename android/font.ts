/** Remet au format TrueType les polices WOFF2 du projet : Android ne lit pas le WOFF2. Dessins inchangés. Norme : W3C, WOFF File Format 2.0. */
import { brotliDecompressSync } from 'node:zlib';

const TAGS = 'cmap,head,hhea,hmtx,maxp,name,OS/2,post,cvt ,fpgm,glyf,loca,prep,CFF ,VORG,EBDT,EBLC,gasp,hdmx,kern,LTSH,PCLT,VDMX,vhea,vmtx,BASE,GDEF,GPOS,GSUB,EBSC,JSTF,MATH,CBDT,CBLC,COLR,CPAL,SVG ,sbix,acnt,avar,bdat,bloc,bsln,cvar,fdsc,feat,fmtx,fvar,gvar,hsty,just,lcar,mort,morx,opbd,prop,trak,Zapf,Silf,Glat,Gloc,Feat,Sill'.split(',');

class Reader {
  at = 0;
  readonly b: Buffer;
  constructor(b: Buffer) { this.b = b; }
  u8(): number { return this.b.readUInt8(this.at++); }
  u16(): number { this.at += 2; return this.b.readUInt16BE(this.at - 2); }
  i16(): number { this.at += 2; return this.b.readInt16BE(this.at - 2); }
  u32(): number { this.at += 4; return this.b.readUInt32BE(this.at - 4); }
  take(n: number): Buffer { if (this.at + n > this.b.length) throw new RangeError('police tronquée'); this.at += n; return this.b.subarray(this.at - n, this.at); }
  base128(): number { let v = 0; for (let i = 0; i < 5; i++) { const x = this.u8(); v = v * 128 + (x & 127); if (x < 128) return v; } throw new Error('longueur invalide'); }
  short255(): number { const x = this.u8(); return x === 253 ? this.u16() : x === 255 ? this.u8() + 253 : x === 254 ? this.u8() + 506 : x; }
}

const words = (list: number[]): Buffer => { const b = Buffer.alloc(list.length * 2); list.forEach((x, i) => b.writeUInt16BE(x & 0xffff, i * 2)); return b; };

function glyphs(data: Buffer): { glyf: Buffer; loca: Buffer; xMin: number[] } {
  const h = new Reader(data);
  h.u16();
  const options = h.u16(), n = h.u16();
  h.u16();
  const sizes = Array.from({ length: 7 }, () => h.u32());
  const [contours, points, flags, coords, composite, bbox, code] = sizes.map((s) => new Reader(h.take(s))) as [Reader, Reader, Reader, Reader, Reader, Reader, Reader];
  const boxed = bbox.take(Math.floor((n + 31) / 32) * 4), overlap = options & 1 ? h.take(Math.ceil(n / 8)) : null;
  const bit = (m: Buffer, i: number): boolean => (((m[i >> 3] as number) >> (7 - (i & 7))) & 1) === 1;
  const out: Buffer[] = [], offsets: number[] = [], xMin: number[] = [];
  let size = 0;
  for (let i = 0; i < n; i++) {
    offsets.push(size);
    const count = contours.i16(), explicit = bit(boxed, i) ? [bbox.i16(), bbox.i16(), bbox.i16(), bbox.i16()] : null;
    if (count === 0) { xMin.push(0); continue; }
    const parts: Buffer[] = [];
    let box = explicit;
    if (count < 0) {
      if (!explicit) throw new Error('glyphe composé sans cadre');
      let more = true, instructions = false;
      while (more) {
        const f = composite.b.readUInt16BE(composite.at);
        parts.push(composite.take(4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0)));
        more = (f & 0x20) !== 0;
        instructions ||= (f & 0x100) !== 0;
      }
      if (instructions) { const len = coords.short255(); parts.push(words([len]), code.take(len)); }
    } else {
      const ends: number[] = [], bits: number[] = [], dxs: number[] = [], dys: number[] = [];
      let total = 0, x = 0, y = 0;
      for (let c = 0; c < count; c++) { total += points.short255(); ends.push(total - 1); }
      const box2 = [Infinity, Infinity, -Infinity, -Infinity] as [number, number, number, number];
      for (let k = 0; k < total; k++) {
        const raw = flags.u8(), f = raw & 127, sign = (g: number, v: number): number => (g & 1 ? v : -v);
        let dx = 0, dy = 0;
        if (f < 10) dy = sign(f, ((f & 14) << 7) + coords.u8());
        else if (f < 20) dx = sign(f, (((f - 10) & 14) << 7) + coords.u8());
        else if (f < 84) { const a = f - 20, b = coords.u8(); dx = sign(f, 1 + (a & 0x30) + (b >> 4)); dy = sign(f >> 1, 1 + ((a & 0x0c) << 2) + (b & 15)); }
        else if (f < 120) { const a = f - 84; dx = sign(f, 1 + (Math.floor(a / 12) << 8) + coords.u8()); dy = sign(f >> 1, 1 + (((a % 12) >> 2) << 8) + coords.u8()); }
        else if (f < 124) { const a = coords.u8(), b = coords.u8(), c = coords.u8(); dx = sign(f, (a << 4) + (b >> 4)); dy = sign(f >> 1, ((b & 15) << 8) + c); }
        else { dx = sign(f, coords.u16()); dy = sign(f >> 1, coords.u16()); }
        x += dx; y += dy;
        box2[0] = Math.min(box2[0], x); box2[1] = Math.min(box2[1], y); box2[2] = Math.max(box2[2], x); box2[3] = Math.max(box2[3], y);
        bits.push((raw >> 7 ? 0 : 1) | (dx === 0 ? 0x10 : 0) | (dy === 0 ? 0x20 : 0) | (k === 0 && overlap && bit(overlap, i) ? 0x40 : 0));
        if (dx !== 0) dxs.push(dx);
        if (dy !== 0) dys.push(dy);
      }
      box ??= box2;
      const len = coords.short255();
      parts.push(words([...ends, len]), code.take(len), Buffer.from(bits), words(dxs), words(dys));
    }
    const g = Buffer.concat([words([count, ...(box as number[])]), ...parts]), pad = Buffer.alloc((4 - (g.length % 4)) % 4);
    xMin.push((box as number[])[0] as number);
    out.push(g, pad);
    size += g.length + pad.length;
  }
  offsets.push(size);
  const loca = Buffer.alloc(offsets.length * 4);
  offsets.forEach((o, i) => loca.writeUInt32BE(o, i * 4));
  return { glyf: Buffer.concat(out), loca, xMin };
}

export function toTrueType(woff2: Buffer): Buffer {
  const r = new Reader(woff2);
  if (r.take(4).toString('latin1') !== 'wOF2') throw new Error('WOFF2 attendu');
  const flavor = r.u32();
  r.u32();
  const n = r.u16();
  r.u16(); r.u32();
  const packed = r.u32();
  r.take(24);
  const list = Array.from({ length: n }, () => {
    const f = r.u8(), tag = (f & 63) === 63 ? r.take(4).toString('latin1') : (TAGS[f & 63] as string), version = f >> 6, length = r.base128();
    const changed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    return { tag, changed, length: changed ? r.base128() : length };
  });
  const body = new Reader(brotliDecompressSync(r.take(packed)));
  const tables = new Map(list.map((t) => [t.tag, { ...t, data: Buffer.from(body.take(t.length)) as Buffer }]));
  const get = (tag: string): Buffer => { const t = tables.get(tag); if (!t) throw new Error(`table absente: ${tag}`); return t.data; };
  const glyf = tables.get('glyf');
  if (glyf?.changed) {
    const g = glyphs(glyf.data);
    glyf.data = g.glyf;
    (tables.get('loca') as typeof glyf).data = g.loca;
    get('head').writeInt16BE(1, 50);
    const hmtx = tables.get('hmtx');
    if (hmtx?.changed) {
      const m = new Reader(hmtx.data), f = m.u8(), long = get('hhea').readUInt16BE(34), advances = Array.from({ length: long }, () => m.u16());
      const lsb = g.xMin.map((x, i) => ((i < long ? f & 1 : f & 2) ? x : m.i16()));
      hmtx.data = words(lsb.flatMap((x, i) => (i < long ? [advances[i] as number, x] : [x])));
    }
  }
  const sorted = [...tables.values()].sort((a, b) => (a.tag < b.tag ? -1 : 1)), power = 2 ** Math.floor(Math.log2(n)) * 16;
  const sum = (b: Buffer): number => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
  get('head').writeUInt32BE(0, 8);
  const head = Buffer.alloc(12 + n * 16);
  head.writeUInt32BE(flavor, 0);
  words([n, power, Math.log2(power / 16), n * 16 - power]).copy(head, 4);
  let at = head.length;
  sorted.forEach((t, i) => {
    head.write(t.tag, 12 + i * 16, 'latin1');
    [sum(t.data), at, t.data.length].forEach((x, k) => head.writeUInt32BE(x, 16 + i * 16 + k * 4));
    at += t.data.length + ((4 - (t.data.length % 4)) % 4);
  });
  const make = (): Buffer => Buffer.concat([head, ...sorted.flatMap((t) => [t.data, Buffer.alloc((4 - (t.data.length % 4)) % 4)])]);
  get('head').writeUInt32BE((0xb1b0afba - sum(make())) >>> 0, 8);
  return make();
}
