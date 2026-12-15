import opentype from 'opentype.js';

export interface BBox { x1: number; y1: number; x2: number; y2: number }

export interface GlyphShape {
  key: string;
  advance: number;
  bbox: BBox;
  /** outline points in font units, y up */
  points: Array<[number, number]>;
  path: opentype.Path;
}

/** Anything that can supply glyph outlines: a font today, the user's own strokes later. */
export interface GlyphSource {
  unitsPerEm: number;
  /** top of lowercase-height Thai consonants (e.g. ก) */
  xHeight: number;
  get(ch: string, variant?: string): GlyphShape | null;
  /** several hand-written versions of the same letter, picked at random when drawing */
  variants?(ch: string): GlyphShape[] | undefined;
}

function shapeOf(key: string, g: opentype.Glyph): GlyphShape {
  const path = g.path;
  const points: Array<[number, number]> = [];
  for (const c of g.path.commands) {
    if ('x' in c) points.push([c.x, c.y]);
    if ('x1' in c) points.push([c.x1, c.y1]);
    if ('x2' in c) points.push([c.x2, c.y2]);
  }
  const b = g.getBoundingBox();
  return { key, advance: g.advanceWidth ?? 0, bbox: { x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2 }, points, path };
}

/** Thai + Latin font files merged into one source (fontsource ships them split). */
export class FontSource implements GlyphSource {
  unitsPerEm: number;
  xHeight: number;
  private cache = new Map<string, GlyphShape | null>();
  private byName = new Map<string, opentype.Glyph>();

  constructor(private fonts: opentype.Font[]) {
    this.unitsPerEm = fonts[0].unitsPerEm;
    for (const f of fonts) {
      for (let i = 0; i < f.glyphs.length; i++) {
        const g = f.glyphs.get(i);
        if (g.name && !this.byName.has(g.name)) this.byName.set(g.name, g);
      }
    }
    this.xHeight = this.get('ก')?.bbox.y2 ?? this.unitsPerEm * 0.46;
  }

  static fromBuffers(buffers: ArrayBuffer[]): FontSource {
    return new FontSource(buffers.map((b) => opentype.parse(b)));
  }

  get(ch: string, variant?: string): GlyphShape | null {
    const key = variant ?? ch;
    if (this.cache.has(key)) return this.cache.get(key)!;
    let glyph: opentype.Glyph | undefined;
    if (variant) glyph = this.byName.get(variant);
    if (!glyph) {
      for (const f of this.fonts) {
        const g = f.charToGlyph(ch);
        if (g && g.index !== 0) { glyph = g; break; }
      }
    }
    const shape = glyph ? shapeOf(key, glyph) : null;
    this.cache.set(key, shape);
    return shape;
  }
}
