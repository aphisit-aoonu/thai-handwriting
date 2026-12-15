import { strokesToShape, type Guide, type Stroke } from '../hand/strokes';
import type { GlyphShape, GlyphSource } from './source';

/** Stored strokes are 0..1 of the pad; geometry helpers expect pixel-like units. */
const PAD = 1000;
export const toPx = (strokes: Stroke[]): Stroke[] => strokes.map((s) => s.map(([x, y, p]) => [x * PAD, y * PAD, p]));

/** The user's own letters on top of a base font: letters they wrote come from their strokes, the rest from the font. */
export class UserSource implements GlyphSource {
  unitsPerEm: number;
  xHeight: number;
  private shapes = new Map<string, GlyphShape[]>();

  /** `samples` and `guide` are in pad units 0..1 (fractions of the pad size). */
  constructor(private base: GlyphSource, samples: Record<string, Stroke[][]>, guide: Guide) {
    this.unitsPerEm = base.unitsPerEm;
    this.xHeight = base.xHeight;
    const pen = base.unitsPerEm * 0.07; // close to the base fonts' stroke so mixed text looks like one pen
    const g = { xLine: guide.xLine * PAD, baseline: guide.baseline * PAD };
    for (const [ch, list] of Object.entries(samples)) {
      const shapes = list
        .map((s, i) => strokesToShape(`${ch}#${i}`, toPx(s), g, base.xHeight, pen))
        .filter((x): x is GlyphShape => !!x);
      if (shapes.length) this.shapes.set(ch, shapes);
    }
  }

  get(ch: string, variant?: string): GlyphShape | null {
    if (!variant) {
      const own = this.shapes.get(ch);
      if (own) return own[0];
    }
    return this.base.get(ch, variant);
  }

  variants(ch: string): GlyphShape[] | undefined {
    return this.shapes.get(ch);
  }

  has(ch: string) {
    return this.shapes.has(ch);
  }
}
