import type { BBox, GlyphShape, GlyphSource } from '../glyphs/source';
import { ASCENDER, TAIL_VARIANT } from './chars';
import { toClusters, type Cluster } from './cluster';

export type Role = 'base' | 'upper' | 'top' | 'lower' | 'spacing';

export interface Placed {
  ch: string;
  role: Role;
  shape: GlyphShape;
  /** glyph origin in font units, y up, relative to line start */
  x: number;
  y: number;
}

export interface PlacedCluster {
  glyphs: Placed[];
  advance: number;
}

export function placedBox(p: Placed): BBox {
  const b = p.shape.bbox;
  return { x1: b.x1 + p.x, y1: b.y1 + p.y, x2: b.x2 + p.x, y2: b.y2 + p.y };
}

/** Leftmost x of the part of the base that rises above x-height (ป ฝ ฟ ฬ tails). */
function ascenderLeft(base: GlyphShape, xHeight: number, gap: number): number | null {
  let min = Infinity;
  for (const [x, y] of base.points) if (y > xHeight + gap * 2 && x < min) min = x;
  return min === Infinity ? null : min;
}

export function layoutCluster(c: Cluster, src: GlyphSource, penX: number): PlacedCluster {
  const gap = src.unitsPerEm * 0.03;
  const glyphs: Placed[] = [];
  const variant = c.lower.length ? TAIL_VARIANT[c.base] : undefined;
  const base = src.get(c.base, variant) ?? src.get(c.base);
  if (!base) return { glyphs, advance: 0 };
  glyphs.push({ ch: c.base, role: 'base', shape: base, x: penX, y: 0 });

  const isAsc = ASCENDER.has(c.base);
  const asc = isAsc ? ascenderLeft(base, src.xHeight, gap) : null;
  const rightLimit = penX + (asc != null ? asc - gap : base.bbox.x2);
  const baseTop = isAsc ? src.xHeight : base.bbox.y2;

  const place = (ch: string, role: Role, bottom: number | null, top: number | null): Placed | null => {
    const above = role !== 'lower';
    const narrow = isAsc && above ? src.get(ch, `${uniName(ch)}.narrow`) : null;
    const shape = narrow ?? src.get(ch);
    if (!shape) return null;
    const x = (above ? rightLimit : penX + base.bbox.x2) - shape.bbox.x2;
    const y = bottom != null ? bottom - shape.bbox.y1 : top! - shape.bbox.y2;
    const p: Placed = { ch, role, shape, x, y };
    glyphs.push(p);
    return p;
  };

  let level = baseTop + gap;
  for (const ch of c.upper) {
    const p = place(ch, 'upper', level, null);
    if (p) level = placedBox(p).y2 + gap;
  }
  for (const ch of c.top) {
    const p = place(ch, 'top', level, null);
    if (p) level = placedBox(p).y2 + gap;
  }
  let low = Math.min(0, base.bbox.y1) - gap;
  for (const ch of c.lower) {
    const p = place(ch, 'lower', null, low);
    if (p) low = placedBox(p).y1 - gap;
  }

  let advance = base.advance;
  for (const ch of c.trail) {
    const s = src.get(ch);
    if (!s) continue;
    glyphs.push({ ch, role: 'spacing', shape: s, x: penX + advance, y: 0 });
    advance += s.advance;
  }
  return { glyphs, advance };
}

function uniName(ch: string): string {
  return 'uni' + ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0');
}

export function layoutText(text: string, src: GlyphSource): PlacedCluster[] {
  let pen = 0;
  return toClusters(text).map((c) => {
    const pc = layoutCluster(c, src, pen);
    pen += pc.advance;
    return pc;
  });
}
